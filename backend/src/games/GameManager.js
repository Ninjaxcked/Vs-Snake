/**
 * Registro de las partidas en juego y puente entre cada Game y Socket.IO.
 *
 * Game no conoce sockets ni la base de datos: solo emite eventos.
 * GameManager escucha esos eventos y los reparte a la room de la partida (cuyo nombre es el
 * código de la partida, la misma room a la que los jugadores entraron en el lobby):
 *   Game 'change' y 'tick' → io.to(code).emit('game:state', GameState)
 *   Game 'countdown' → io.to(code).emit('game:countdown', { secondsLeft })
 *   Game 'start' → io.to(code).emit('game:start', { startedAt })
 *   Game 'over' → repository.saveResult(GameResult) y io.to(code).emit('game:over', GameResult)
 */
const { Game } = require('../modules/Game');
const { EVENTS } = require('../protocol/events');

class GameManager {
  /**
   * Objetivo: crear un registro de partidas vacío.
   * Entradas: options { io (servidor de Socket.IO), config (config.json),
   *           repository (donde se guarda el resultado al terminar cada partida) }.
   * Salidas: instancia de GameManager.
   * Restricciones: llamar dispose() al apagar el servidor (o al terminar una prueba) para detener
   *                los ciclos de juego que sigan activos.
   */
  constructor({ io, config, repository }) {
    this.io = io;
    this.config = config;
    this.repository = repository;
    this.games = new Map();        // code -> Game
    this.gameOfPlayer = new Map(); // nickname -> code
    this.pendingSaves = new Set(); // promesas de los resultados que se están guardando
  }

  /**
   * Objetivo: obtener una partida en juego por su código.
   * Entradas: code (string).
   * Salidas: Game o null si no existe (o ya terminó).
   * Restricciones: ninguna.
   */
  get(code) {
    return this.games.get(code) ?? null;
  }

  /**
   * Objetivo: obtener el código de la partida en juego de un jugador.
   * Entradas: nickname (string).
   * Salidas: código o null si no está en ninguna.
   * Restricciones: ninguna.
   */
  codeOf(nickname) {
    return this.gameOfPlayer.get(nickname) ?? null;
  }

  /**
   * Objetivo: obtener la partida en juego de un jugador.
   * Entradas: nickname (string).
   * Salidas: Game o null si no está en ninguna.
   * Restricciones: ninguna.
   */
  gameOf(nickname) {
    return this.get(this.codeOf(nickname));
  }

  /**
   * Objetivo: marcar que un jugador entró al tablero, o que volvió después de desconectarse.
   * Entradas: code (string), nickname (string).
   * Salidas: true si el jugador pertenece a esa partida.
   * Restricciones: quien llama verifica antes que el jugador no esté en otra partida.
   */
  enter(code, nickname) {
    const game = this.get(code);
    if (!game || !game.enter(nickname)) return false;
    this.gameOfPlayer.set(nickname, code);
    return true;
  }

  /**
   * Objetivo: sacar a un jugador de su partida en juego (porque salió o se desconectó).
   * Entradas: nickname (string).
   * Salidas: código de la partida que dejó, o null si no estaba en ninguna.
   * Restricciones: la partida sigue con los demás; si no queda nadie conectado se elimina
   *                sin guardar resultado.
   */
  leave(nickname) {
    const code = this.codeOf(nickname);
    if (!code) return null;
    this.gameOfPlayer.delete(nickname);
    const game = this.get(code);
    game.disconnect(nickname);
    if (!game.hasConnectedPlayers()) this.remove(code);
    return code;
  }

  /**
   * Objetivo: quitar una partida del registro y liberar a sus jugadores.
   * Entradas: code (string).
   * Salidas: ninguna.
   * Restricciones: no detiene el Game (ver remove()).
   */
  forget(code) {
    this.games.delete(code);
    for (const [nickname, playerCode] of this.gameOfPlayer) {
      if (playerCode === code) this.gameOfPlayer.delete(nickname);
    }
  }

  /**
   * Objetivo: saber si hay una partida en juego con ese código.
   * Entradas: code (string).
   * Salidas: true si existe.
   * Restricciones: ninguna.
   */
  has(code) {
    return this.games.has(code);
  }

  /**
   * Objetivo: crear una partida y conectar sus eventos con la room de Socket.IO.
   * Entradas: options { code, theme, mode ({ type, value }), players ([{ nickname, color }]) }.
   * Salidas: el Game creado (en estado 'waiting'; quien lo creó decide cuándo llamar a start()).
   * Restricciones: lanza error si ya hay una partida con ese código. Al terminar la partida se
   *                guarda su resultado y se borra del registro.
   */
  create({ code, theme, mode, players }) {
    if (this.games.has(code)) throw new Error(`Ya existe una partida con el código ${code}`);
    const game = new Game({ code, theme, mode, players, config: this.config });

    game.on('change', (state) => {
      this.io.to(code).emit(EVENTS.GAME_STATE, state);
    });

    game.on('countdown', (secondsLeft) => {
      this.io.to(code).emit(EVENTS.GAME_COUNTDOWN, { secondsLeft });
    });

    game.on('start', ({ startedAt }) => {
      this.io.to(code).emit(EVENTS.GAME_START, { startedAt });
    });

    game.on('tick', (events, state) => {
      this.io.to(code).emit(EVENTS.GAME_STATE, state);
    });

    game.on('over', (result) => {
      this.io.to(code).emit(EVENTS.GAME_OVER, result);
      this.forget(code);
      const pending = this.save(result).finally(() => this.pendingSaves.delete(pending));
      this.pendingSaves.add(pending);
    });

    this.games.set(code, game);
    players.forEach(({ nickname }) => this.gameOfPlayer.set(nickname, code));
    return game;
  }

  /**
   * Objetivo: guardar el resultado de una partida sin que un error de la base tumbe el servidor.
   * Entradas: result (GameResult).
   * Salidas: promesa con true si se guardó, o false si fallaron todos los intentos.
   * Restricciones: nunca rechaza la promesa. Si falla, espera los segundos de
   *                config.database.saveRetrySeconds antes de cada nuevo intento. Los errores se
   *                escriben en la consola; el evento game:over ya se envió.
   */
  async save(result) {
    const waits = this.config.database?.saveRetrySeconds ?? [];
    for (let attempt = 0; attempt <= waits.length; attempt += 1) {
      try {
        await this.repository.saveResult(result);
        return true;
      } catch (error) {
        console.error(
          `No se pudo guardar la partida ${result.code} (intento ${attempt + 1} de ${waits.length + 1}):`,
          error.message
        );
      }
      if (attempt < waits.length) {
        // unref: un reintento pendiente no impide que el proceso termine.
        await new Promise((resolve) => { setTimeout(resolve, waits[attempt] * 1000).unref(); });
      }
    }
    return false;
  }

  /**
   * Objetivo: esperar a que se guarden los resultados pendientes (al apagar el servidor).
   * Entradas: timeoutMs (espera máxima).
   * Salidas: promesa que termina al guardarse todos o al acabarse el tiempo.
   * Restricciones: ninguna.
   */
  async waitForSaves(timeoutMs) {
    let timer;
    const timeout = new Promise((resolve) => { timer = setTimeout(resolve, timeoutMs); });
    await Promise.race([Promise.all(this.pendingSaves), timeout]);
    clearTimeout(timer);
  }

  /**
   * Objetivo: detener una partida y sacarla del registro sin guardar resultado.
   * Entradas: code (string).
   * Salidas: true si la partida existía.
   * Restricciones: ninguna.
   */
  remove(code) {
    const game = this.games.get(code);
    if (!game) return false;
    game.stop();
    game.removeAllListeners();
    this.forget(code);
    return true;
  }

  /**
   * Objetivo: detener todas las partidas (al apagar el servidor o en pruebas).
   * Entradas: ninguna.
   * Salidas: ninguna.
   * Restricciones: el registro no debe usarse después.
   */
  dispose() {
    [...this.games.keys()].forEach((code) => this.remove(code));
  }
}

module.exports = { GameManager };
