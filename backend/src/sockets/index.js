/**
 * Conexión de todos los eventos de Socket.IO del servidor.
 */
const defaultConfig = require('../config');
const { PlayerRegistry } = require('../players/PlayerRegistry');
const { Lobby } = require('../lobby/Lobby');
const { InMemoryGameRepository } = require('../repositories/InMemoryGameRepository');
const { GameManager } = require('../games/GameManager');
const { registerAuthHandlers } = require('./authHandlers');
const { registerDevHandlers } = require('./devHandlers');
const {
  AUTHENTICATED_ROOM,
  broadcastLobbyChanges,
  registerLobbyHandlers,
  handleLobbyDisconnect
} = require('./lobbyHandlers');

/**
 * Objetivo: configurar los eventos de cada cliente que se conecta.
 * Entradas: io (servidor de Socket.IO),
 *           options.config (opcional; por defecto config.json),
 *           options.registry (opcional; PlayerRegistry compartido),
 *           options.lobby (opcional; Lobby compartido),
 *           options.repository (opcional; donde se guardan los resultados al terminar cada partida),
 *           options.games (opcional; GameManager con las partidas en juego),
 *           options.devRoutes (opcional; activa los eventos dev:* de B6, por defecto solo si
 *           NODE_ENV no es 'production').
 * Salidas: objeto { registry, lobby, repository, games } con las dependencias usadas.
 * Restricciones: llamar una sola vez por servidor.
 */
function setupSockets(io, {
  config = defaultConfig,
  registry = new PlayerRegistry(),
  lobby = new Lobby({ config }),
  repository = new InMemoryGameRepository(),
  games = new GameManager({ io, config, repository }),
  devRoutes = process.env.NODE_ENV !== 'production'
} = {}) {
  broadcastLobbyChanges(io, lobby);

  io.on('connection', (socket) => {
    registerAuthHandlers(socket, registry, {
      onLogin: () => socket.join(AUTHENTICATED_ROOM)
    });
    registerLobbyHandlers(socket, lobby);
    if (devRoutes) registerDevHandlers(socket, { games, lobby, config });

    socket.on('disconnect', () => {
      handleLobbyDisconnect(socket, lobby);
      registry.unregister(socket.id);
    });
  });

  return { registry, lobby, repository, games };
}

module.exports = { setupSockets };
