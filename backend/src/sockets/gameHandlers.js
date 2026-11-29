/**
 * Eventos game:* que envía el cliente: entrar al tablero, estar listo y cambiar de dirección.
 * Los eventos que envía el servidor (game:state, game:over, etc.) salen de GameManager.
 */
const { EVENTS, ERROR_CODES, DIRECTIONS } = require('../protocol/events');
const { isValidGameCode } = require('../protocol/gameCode');
const { safeAck, errorResponse, isPlainObject, INVALID } = require('./respond');

/**
 * Objetivo: pasar una partida completa del lobby al juego.
 * Entradas: nickname (quien presionó "Entrar" primero), code, deps { lobby, games }.
 * Salidas: null si se creó, o la respuesta de error.
 * Restricciones: solo un jugador de esa partida puede arrancarla, y debe estar completa.
 *                Si no se puede crear, la partida sigue en el lobby y el servidor no se cae.
 */
function startFromLobby(nickname, code, { lobby, games }) {
  if (lobby.roomCodeOf(nickname) !== code) {
    return errorResponse(ERROR_CODES.GAME_NOT_FOUND, 'La partida no existe, ya terminó o no estás en ella');
  }
  const room = lobby.get(code);
  if (!room.isFull()) return errorResponse(ERROR_CODES.INVALID_DATA, 'La partida todavía no está completa');
  try {
    games.create(room.toSummary());
  } catch (error) {
    console.error(`No se pudo crear la partida ${code}:`, error);
    return errorResponse(ERROR_CODES.SERVER_ERROR, 'No se pudo crear la partida. Intenta de nuevo');
  }
  lobby.start(code);
  return null;
}

/**
 * Objetivo: registrar los eventos game:* de un socket.
 * Entradas: socket (socket de Socket.IO), deps { lobby (Lobby), games (GameManager) }.
 * Salidas: ninguna.
 * Restricciones: todos los eventos requieren haber hecho auth:login (socket.data.nickname).
 */
function registerGameHandlers(socket, { lobby, games }) {
  /**
   * Objetivo: entrar al tablero de la partida.
   * Entradas: payload { code }, ack.
   * Salidas: ack({ ok: true, state: GameState }) o error.
   * Restricciones: el primero en entrar crea la partida en juego. Se puede repetir, y sirve para
   *                volver a una partida después de desconectarse.
   */
  socket.on(EVENTS.GAME_ENTER, (payload, ack) => {
    const reply = safeAck(ack);
    const { nickname } = socket.data;
    if (!nickname) return reply(errorResponse(ERROR_CODES.NOT_LOGGED_IN, 'Primero elige un nickname'));
    if (!isPlainObject(payload) || typeof payload.code !== 'string') return reply(INVALID);
    const code = payload.code.trim().toUpperCase();
    if (!isValidGameCode(code)) return reply(INVALID);

    const current = games.codeOf(nickname) ?? lobby.roomCodeOf(nickname);
    if (current && current !== code) {
      return reply(errorResponse(ERROR_CODES.ALREADY_IN_GAME, 'Ya estás en otra partida'));
    }
    if (!games.has(code)) {
      const error = startFromLobby(nickname, code, { lobby, games });
      if (error) return reply(error);
    }
    if (!games.enter(code, nickname)) {
      return reply(errorResponse(ERROR_CODES.GAME_ALREADY_STARTED, 'Esa partida ya empezó'));
    }
    socket.join(code);
    return reply({ ok: true, state: games.get(code).toState() });
  });

  /**
   * Objetivo: marcar que el jugador presionó la tecla para empezar.
   * Entradas: ninguna (se usa la partida del jugador).
   * Salidas: ninguna.
   * Restricciones: se ignora sin sesión o sin partida (ver Game.setReady).
   */
  socket.on(EVENTS.GAME_READY, () => {
    const { nickname } = socket.data;
    if (nickname) games.gameOf(nickname)?.setReady(nickname);
  });

  /**
   * Objetivo: cambiar la dirección de la serpiente del jugador.
   * Entradas: payload { direction: 'up' | 'down' | 'left' | 'right' }.
   * Salidas: ninguna.
   * Restricciones: se ignora sin sesión, sin partida o con datos inválidos (ver Game.changeDirection).
   */
  socket.on(EVENTS.GAME_DIRECTION, (payload) => {
    const { nickname } = socket.data;
    if (!nickname || !isPlainObject(payload) || !DIRECTIONS.includes(payload.direction)) return;
    games.gameOf(nickname)?.changeDirection(nickname, payload.direction);
  });
}

/**
 * Objetivo: avisar a la partida en juego que un jugador se desconectó.
 * Entradas: socket (socket que se desconecta), games (GameManager).
 * Salidas: ninguna.
 * Restricciones: ninguna.
 */
function handleGameDisconnect(socket, games) {
  const { nickname } = socket.data;
  if (nickname) games.leave(nickname);
}

module.exports = { registerGameHandlers, handleGameDisconnect };
