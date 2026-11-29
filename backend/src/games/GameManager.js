/**
 * Registro de las partidas en juego y puente entre cada Game y Socket.IO.
 *
 * Game no conoce sockets ni la base de datos: solo emite 'tick' y 'over'.
 * GameManager escucha esos eventos y los reparte a la room de la partida (cuyo nombre es el
 * código de la partida, la misma room a la que los jugadores entraron en el lobby):
 *   Game 'tick' → io.to(code).emit('game:state', GameState)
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
    this.games = new Map(); // code -> Game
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

    game.on('tick', (events, state) => {
      this.io.to(code).emit(EVENTS.GAME_STATE, state);
    });

    game.on('over', (result) => {
      this.io.to(code).emit(EVENTS.GAME_OVER, result);
      this.games.delete(code);
      this.save(result);
    });

    this.games.set(code, game);
    return game;
  }

  /**
   * Objetivo: guardar el resultado de una partida sin que un error de la base tumbe el servidor.
   * Entradas: result (GameResult).
   * Salidas: ninguna.
   * Restricciones: el error se escribe en la consola; el evento game:over ya se envió.
   */
  save(result) {
    try {
      this.repository.saveResult(result);
    } catch (error) {
      console.error(`No se pudo guardar el resultado de la partida ${result.code}:`, error);
    }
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
    this.games.delete(code);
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
