/**
 * RUTA SOLO PARA DESARROLLO (B6). A7 (feature/arranque-partida) elimina este archivo.
 *
 * Permite probar el tablero sin pasar por el lobby: crea una partida directamente y deja que
 * cualquier cliente la mire. No forma parte del protocolo de docs/protocolo.md (ver su sección 7).
 * No se registra cuando NODE_ENV es 'production' (ver sockets/index.js).
 */
const { ERROR_CODES } = require('../protocol/events');
const { isValidGameCode } = require('../protocol/gameCode');
const { randomGameCode } = require('../lobby/Lobby');
const { safeAck, errorResponse, isPlainObject, INVALID } = require('./respond');

/** Eventos de desarrollo (frontend/src/protocol/devEvents.js tiene los mismos nombres). */
const DEV_EVENTS = Object.freeze({
  CREATE_GAME: 'dev:createGame',
  WATCH_GAME: 'dev:watchGame'
});

/** Partida de prueba: 1 minuto, temática estándar. */
const DEV_MODE = Object.freeze({ type: 'time', value: 1 });
const MIN_DEV_PLAYERS = 2;
const MAX_DEV_PLAYERS = 4;

/**
 * Objetivo: generar un código que no use otra partida en juego ni en espera.
 * Entradas: games (GameManager), lobby (Lobby).
 * Salidas: código de 6 caracteres A-Z0-9.
 * Restricciones: reintenta hasta 100 veces; lanza error si no logra uno libre.
 */
function freeCode(games, lobby) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const code = randomGameCode();
    if (!games.has(code) && !lobby.get(code)) return code;
  }
  throw new Error('No se pudo generar un código de partida libre');
}

/**
 * Objetivo: registrar los eventos de desarrollo de un socket.
 * Entradas: socket (socket de Socket.IO), deps { games (GameManager), lobby (Lobby),
 *           config (config.json) }.
 * Salidas: ninguna.
 * Restricciones: no exige auth:login; si el socket tiene nickname, ese es el del primer jugador.
 */
function registerDevHandlers(socket, { games, lobby, config }) {
  /**
   * Objetivo: crear una partida de prueba con N serpientes y empezarla de inmediato.
   * Entradas: payload { players (opcional, entero de 2 a 4; por defecto 2) }, ack.
   * Salidas: ack({ ok: true, code, state: GameState }) o error INVALID_DATA.
   * Restricciones: el socket entra a la room de la partida para recibir game:state.
   */
  socket.on(DEV_EVENTS.CREATE_GAME, (payload, ack) => {
    const reply = safeAck(ack);
    if (!isPlainObject(payload)) return reply(INVALID);
    const count = payload.players ?? MIN_DEV_PLAYERS;
    if (!Number.isInteger(count) || count < MIN_DEV_PLAYERS || count > MAX_DEV_PLAYERS) {
      return reply(errorResponse(
        ERROR_CODES.INVALID_DATA,
        `Los jugadores de prueba deben ser de ${MIN_DEV_PLAYERS} a ${MAX_DEV_PLAYERS}`
      ));
    }

    const first = socket.data.nickname ?? 'dev1';
    const players = Array.from({ length: count }, (_, i) => ({
      nickname: i === 0 ? first : `bot${i + 1}`,
      color: config.colorPalette[i]
    }));
    const code = freeCode(games, lobby);
    const game = games.create({ code, theme: 'standard', mode: { ...DEV_MODE }, players });
    socket.join(code);
    game.start();
    return reply({ ok: true, code, state: game.toState() });
  });

  /**
   * Objetivo: mirar una partida en juego (el socket entra a su room).
   * Entradas: payload { code }, ack.
   * Salidas: ack({ ok: true, state: GameState }) o error INVALID_DATA / GAME_NOT_FOUND.
   * Restricciones: la partida debe estar en juego.
   */
  socket.on(DEV_EVENTS.WATCH_GAME, (payload, ack) => {
    const reply = safeAck(ack);
    if (!isPlainObject(payload)) return reply(INVALID);
    const code = typeof payload.code === 'string' ? payload.code.trim().toUpperCase() : '';
    if (!isValidGameCode(code)) return reply(INVALID);
    const game = games.get(code);
    if (!game) return reply(errorResponse(ERROR_CODES.GAME_NOT_FOUND, 'La partida no existe o ya terminó'));
    socket.join(code);
    return reply({ ok: true, state: game.toState() });
  });
}

module.exports = { DEV_EVENTS, registerDevHandlers };