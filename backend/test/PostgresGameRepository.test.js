/**
 * Pruebas de PostgresGameRepository y db/supabase.sql con PostgreSQL real (PGlite).
 */
const { describe, test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const path = require('path');
const config = require('../src/config');
const { PostgresGameRepository, poolOptions } = require('../src/repositories/PostgresGameRepository');
const { GameRepository } = require('../src/repositories/GameRepository');
const { createRepository } = require('../src/repositories/createRepository');
const { startTestPostgres, SCHEMA } = require('../test-utils/postgres');

/**
 * Objetivo: construir un GameResult con un empate entre 'Zoe' y 'ana'.
 * Entradas: overrides (campos a reemplazar).
 * Salidas: objeto GameResult.
 * Restricciones: 'Zoe' va antes que 'ana', como las ordenan el juego y SQLite.
 */
function sampleResult(overrides = {}) {
  return {
    code: 'ABC123',
    theme: 'fruitMix',
    mode: { type: 'length', value: 15 },
    isDraw: true,
    winners: ['Zoe', 'ana'],
    players: [
      { position: 1, nickname: 'Zoe', color: '#e53935', length: 15, foodEaten: 14, poisonEaten: 1, collisions: 0 },
      { position: 1, nickname: 'ana', color: '#1e88e5', length: 15, foodEaten: 16, poisonEaten: 2, collisions: 1 },
      { position: 3, nickname: 'beto', color: '#43a047', length: 2, foodEaten: 2, poisonEaten: 0, collisions: 3 }
    ],
    startedAt: '2026-11-24T20:00:00.123Z',
    endedAt: '2026-11-24T20:02:00.456Z',
    ...overrides
  };
}

describe('PostgresGameRepository', () => {
  let postgres;
  let pool;
  let repository;

  before(async () => {
    // Los mismos roles públicos y permisos que trae Supabase.
    postgres = await startTestPostgres({
      setup: `
        CREATE ROLE anon; CREATE ROLE authenticated;
        GRANT USAGE ON SCHEMA public TO anon, authenticated;
        ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
      `
    });
  });

  beforeEach(async () => {
    await postgres.clear();
    pool = postgres.createPool();
    repository = new PostgresGameRepository(pool);
  });

  after(() => postgres.close());

  test('devuelve lo mismo que SQLite: estadísticas, empate, orden y fechas', async () => {
    const sqlite = new GameRepository(':memory:');
    try {
      const results = [
        sampleResult(),
        sampleResult({ code: 'NEW222', endedAt: '2026-11-25T00:00:00.000Z', isDraw: false, winners: ['Zoe'] }),
        sampleResult({ code: 'SAME33', endedAt: '2026-11-25T00:00:00.000Z' })
      ];
      for (const result of results) {
        await repository.saveResult(result);
        sqlite.saveResult(result);
      }
      assert.deepEqual(await repository.getGameStats('ABC123'), sampleResult());
      assert.deepEqual(await repository.getGameStats('ABC123'), sqlite.getGameStats('ABC123'));
      assert.deepEqual(await repository.getRanking(), sqlite.getRanking());
      assert.deepEqual((await repository.getRanking()).map((e) => e.code), ['SAME33', 'NEW222', 'ABC123']);
    } finally {
      sqlite.close();
    }
  });

  test('sin datos devuelve un arreglo vacío y null', async () => {
    assert.deepEqual(await repository.getRanking(), []);
    assert.equal(await repository.getGameStats('ZZZ999'), null);
  });

  test('guardar dos veces el mismo código reemplaza la partida (se puede reintentar)', async () => {
    await repository.saveResult(sampleResult());
    await repository.saveResult(sampleResult({ theme: 'standard' }));
    assert.equal((await repository.getRanking()).length, 1);
    assert.deepEqual(await repository.getGameStats('ABC123'), sampleResult({ theme: 'standard' }));
  });

  test('si falla un jugador no se guarda nada, se conserva lo anterior y se descarta la conexión', async () => {
    await repository.saveResult(sampleResult());
    const broken = sampleResult({ theme: 'standard' });
    broken.players[2] = { ...broken.players[2], color: null };
    await assert.rejects(repository.saveResult(broken));
    assert.deepEqual(await repository.getGameStats('ABC123'), sampleResult());
    assert.equal(pool.released[0], undefined);
    assert.ok(pool.released[1] instanceof Error);
  });

  test('guarda texto peligroso como texto (sin inyección SQL)', async () => {
    const result = sampleResult({ theme: "x'); DROP TABLE games; --" });
    await repository.saveResult(result);
    assert.equal((await repository.getGameStats('ABC123')).theme, result.theme);
    assert.equal(await repository.getGameStats("' OR '1'='1"), null);
  });

  test('check() comprueba que existan las tablas', async () => {
    await repository.check();
    const empty = new PostgresGameRepository({ on: () => {}, query: async () => { throw new Error('no existe la tabla'); } });
    await assert.rejects(empty.check(), /no existe la tabla/);
  });

  test('supabase.sql se puede repetir sin borrar datos', async () => {
    await repository.saveResult(sampleResult());
    await postgres.db.exec(SCHEMA);
    assert.deepEqual(await repository.getGameStats('ABC123'), sampleResult());
  });

  test('los roles públicos de Supabase no pueden leer ni cambiar las tablas', async () => {
    await repository.saveResult(sampleResult());
    const { rows } = await postgres.db.query(
      "SELECT relname, relrowsecurity FROM pg_class WHERE relname IN ('games', 'game_players') ORDER BY relname"
    );
    assert.deepEqual(rows, [
      { relname: 'game_players', relrowsecurity: true },
      { relname: 'games', relrowsecurity: true }
    ]);
    for (const role of ['anon', 'authenticated']) {
      await postgres.db.exec(`SET ROLE ${role}`);
      try {
        for (const sql of ['SELECT * FROM public.games', 'SELECT * FROM public.game_players', 'DELETE FROM public.games']) {
          await assert.rejects(postgres.db.query(sql), /permission denied/, `${role}: ${sql}`);
        }
      } finally {
        await postgres.db.exec('RESET ROLE');
      }
    }
  });
});

describe('conexión con la base', () => {
  const URL_OK = 'postgresql://postgres.abc:clave%40larga@aws-0-us-east-1.pooler.supabase.com:5432/postgres';

  test('en la nube va cifrada; con certificado, además se verifica el servidor', () => {
    assert.deepEqual(poolOptions(URL_OK).ssl, { rejectUnauthorized: false });
    assert.deepEqual(poolOptions(URL_OK, 'CERT').ssl, { ca: 'CERT', rejectUnauthorized: true });
    assert.equal(poolOptions('postgres://u:p@localhost:5432/x').ssl, false);
  });

  test('sslmode en la dirección no cambia esa configuración', () => {
    const options = poolOptions(` ${URL_OK}?sslmode=disable&application_name=snake `);
    assert.equal(options.connectionString, `${URL_OK}?application_name=snake`);
    assert.deepEqual(options.ssl, { rejectUnauthorized: false });
  });

  test('una dirección inválida da un error claro sin mostrar la contraseña', () => {
    for (const bad of ['secreto', 'https://u:secreto@host/x', 'postgres://u:secreto%@host/x', 'postgres://u:sec#secreto@host:5432/x']) {
      assert.throws(() => poolOptions(bad), (error) => (
        error.message.startsWith('DATABASE_URL no es válida') && !error.message.includes('secreto')
      ), bad);
    }
  });

  test('con DATABASE_URL se usa PostgreSQL; sin ella o vacía, SQLite', async () => {
    const remote = createRepository({ DATABASE_URL: URL_OK }, config);
    assert.ok(remote instanceof PostgresGameRepository);
    await remote.close();

    for (const DATABASE_URL of [undefined, '', '  ']) {
      const local = createRepository({ DATABASE_URL, DB_PATH: ':memory:' }, config);
      assert.ok(local instanceof GameRepository);
      local.close();
    }
    const dbPath = path.join(os.tmpdir(), `vs-snake-${process.pid}.sqlite`);
    const onDisk = createRepository({ DB_PATH: dbPath }, config);
    assert.equal(onDisk.db.name, dbPath);
    onDisk.close();
    for (const suffix of ['', '-wal', '-shm']) require('fs').rmSync(dbPath + suffix, { force: true });
  });
});
