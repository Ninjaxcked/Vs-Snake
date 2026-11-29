/**
 * Repositorio de resultados de partidas guardado en PostgreSQL (Supabase).
 * Tiene los mismos métodos que GameRepository (SQLite), pero devuelven promesas:
 *   saveResult(result), getRanking(), getGameStats(code), close().
 * Las tablas se crean con backend/db/supabase.sql.
 */
const { Pool } = require('pg');

/** Tiempo máximo para conectarse o para que responda una consulta (ms). */
const TIMEOUT_MS = 10000;

/** Conexiones abiertas a la vez: alcanzan porque solo se usan para el historial. */
const MAX_CONNECTIONS = 5;

/** Parámetros de la dirección que reemplazarían la opción ssl de pg. */
const SSL_PARAMS = ['sslmode', 'sslcert', 'sslkey', 'sslrootcert', 'uselibpqcompat'];

/**
 * Objetivo: armar las opciones de conexión a partir de la dirección de la base.
 * Entradas: databaseUrl (postgresql://usuario:clave@servidor:puerto/base),
 *           ca (opcional; certificado de la base en formato PEM).
 * Salidas: opciones para new Pool().
 * Restricciones: lanza error si la dirección no es válida, sin mostrarla (contiene la contraseña).
 *                Fuera de la misma computadora la conexión siempre va cifrada; con ca, además se
 *                verifica la identidad del servidor (el certificado de Supabase no es público).
 */
function poolOptions(databaseUrl, ca) {
  let url;
  try {
    url = new URL(databaseUrl.trim());
    decodeURIComponent(url.password);
  } catch {
    url = null;
  }
  if (!url || !['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname) {
    throw new Error('DATABASE_URL no es válida. Si la contraseña tiene símbolos, hay que codificarlos (por ejemplo, @ es %40)');
  }
  SSL_PARAMS.forEach((param) => url.searchParams.delete(param));
  const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  const ssl = ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: false };
  return {
    connectionString: url.toString(),
    ssl: isLocal ? false : ssl,
    max: MAX_CONNECTIONS,
    connectionTimeoutMillis: TIMEOUT_MS,
    query_timeout: TIMEOUT_MS
  };
}

class PostgresGameRepository {
  /**
   * Objetivo: crear el repositorio sobre un grupo de conexiones.
   * Entradas: pool (Pool de pg, u otro objeto con query(), connect(), on() y end()).
   * Salidas: instancia de PostgresGameRepository.
   * Restricciones: no se conecta hasta la primera consulta. Llamar close() al apagar el servidor.
   */
  constructor(pool) {
    this.pool = pool;
    // Sin este manejador, si se corta una conexión que no está en uso, se caería el servidor.
    this.pool.on('error', (error) => {
      console.error('Se cortó una conexión con la base de datos:', error.message);
    });
  }

  /**
   * Objetivo: crear el repositorio a partir de la dirección de la base.
   * Entradas: databaseUrl, ca (ver poolOptions).
   * Salidas: instancia de PostgresGameRepository.
   * Restricciones: lanza error si la dirección no es válida.
   */
  static fromUrl(databaseUrl, ca) {
    return new PostgresGameRepository(new Pool(poolOptions(databaseUrl, ca)));
  }

  /**
   * Objetivo: comprobar que hay conexión y que las tablas existen.
   * Entradas: ninguna.
   * Salidas: promesa que termina si todo está bien.
   * Restricciones: rechaza la promesa si no hay conexión o falta ejecutar supabase.sql.
   */
  async check() {
    await this.pool.query('SELECT 1 FROM public.games, public.game_players LIMIT 1');
  }

  /**
   * Objetivo: guardar el resultado de una partida terminada.
   * Entradas: result (objeto GameResult descrito en docs/protocolo.md).
   * Salidas: promesa que termina cuando quedó guardado.
   * Restricciones: si el código ya existe se reemplaza. Es una transacción: se guardan la partida y
   *                todos sus jugadores, o nada. Se puede repetir si falla.
   */
  async saveResult(result) {
    const winners = new Set(result.winners);
    const client = await this.pool.connect();
    let failure = null;
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM public.games WHERE code = $1', [result.code]);
      await client.query(
        `INSERT INTO public.games (code, theme, mode_type, mode_value, is_draw, started_at, ended_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [result.code, result.theme, result.mode.type, result.mode.value, result.isDraw,
          result.startedAt, result.endedAt]
      );
      for (const player of result.players) {
        await client.query(
          `INSERT INTO public.game_players
             (game_code, position, nickname, color, length, food_eaten, poison_eaten, collisions, is_winner)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [result.code, player.position, player.nickname, player.color, player.length,
            player.foodEaten, player.poisonEaten, player.collisions, winners.has(player.nickname)]
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      failure = error;
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      // Si algo falló, se descarta la conexión en lugar de volver a usarla.
      client.release(failure ?? undefined);
    }
  }

  /**
   * Objetivo: obtener el historial de ganadores de todas las partidas jugadas.
   * Entradas: ninguna.
   * Salidas: promesa con un arreglo de RankingEntry, de la partida más reciente a la más antigua.
   * Restricciones: en un empate, winners contiene a todos los ganadores. COLLATE "C" ordena los
   *                nicknames igual que SQLite y que el juego.
   */
  async getRanking() {
    const { rows } = await this.pool.query(
      `SELECT g.*, p.nickname, p.color, p.length
       FROM public.games g
       LEFT JOIN public.game_players p ON p.game_code = g.code AND p.is_winner
       ORDER BY g.ended_at DESC, g.id DESC, p.position, p.nickname COLLATE "C"`
    );
    const entries = new Map();
    for (const row of rows) {
      if (!entries.has(row.code)) {
        entries.set(row.code, {
          code: row.code,
          theme: row.theme,
          mode: { type: row.mode_type, value: row.mode_value },
          isDraw: row.is_draw,
          winners: [],
          endedAt: row.ended_at.toISOString()
        });
      }
      if (row.nickname !== null) {
        entries.get(row.code).winners.push({ nickname: row.nickname, color: row.color, length: row.length });
      }
    }
    return [...entries.values()];
  }

  /**
   * Objetivo: obtener las estadísticas completas de una partida.
   * Entradas: code (string, código de la partida).
   * Salidas: promesa con el GameResult, o null si la partida no existe.
   * Restricciones: una sola consulta, para no mezclar datos si la partida se reemplaza a la vez.
   */
  async getGameStats(code) {
    const { rows } = await this.pool.query(
      `SELECT g.*, p.position, p.nickname, p.color, p.length,
              p.food_eaten, p.poison_eaten, p.collisions, p.is_winner
       FROM public.games g
       JOIN public.game_players p ON p.game_code = g.code
       WHERE g.code = $1
       ORDER BY p.position, p.nickname COLLATE "C"`,
      [code]
    );
    if (rows.length === 0) return null;
    const [game] = rows;
    return {
      code: game.code,
      theme: game.theme,
      mode: { type: game.mode_type, value: game.mode_value },
      isDraw: game.is_draw,
      winners: rows.filter((p) => p.is_winner).map((p) => p.nickname),
      players: rows.map((p) => ({
        position: p.position,
        nickname: p.nickname,
        color: p.color,
        length: p.length,
        foodEaten: p.food_eaten,
        poisonEaten: p.poison_eaten,
        collisions: p.collisions
      })),
      startedAt: game.started_at.toISOString(),
      endedAt: game.ended_at.toISOString()
    };
  }

  /**
   * Objetivo: cerrar las conexiones con la base de datos.
   * Entradas: ninguna.
   * Salidas: promesa que termina cuando se cerraron.
   * Restricciones: después de close() el repositorio ya no se puede usar.
   */
  async close() {
    await this.pool.end();
  }
}

module.exports = { PostgresGameRepository, poolOptions };
