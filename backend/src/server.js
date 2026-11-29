/**
 * Punto de entrada del servidor de juego Vs Snake.
 * Expone la API REST (Express) y el canal de tiempo real (Socket.IO).
 *
 * Variables de entorno (todas opcionales; ver README.md):
 *   PORT, CORS_ORIGIN, DATABASE_URL, DATABASE_CA y DB_PATH.
 */
const http = require('http');
const { Server } = require('socket.io');
const baseConfig = require('./config');
const { createApp } = require('./app');
const { parseOrigins, socketOriginOptions } = require('./origins');
const { setupSockets } = require('./sockets');
const { createRepository } = require('./repositories/createRepository');

/** Espera máxima para guardar los resultados pendientes al apagar el servidor. */
const SHUTDOWN_SAVE_MS = 5000;

const corsOrigin = parseOrigins(process.env.CORS_ORIGIN, baseConfig.server.corsOrigin);
const config = { ...baseConfig, server: { ...baseConfig.server, corsOrigin } };
const repository = createRepository(process.env, config);

const app = createApp({ repository, config });
const httpServer = http.createServer(app);
const io = new Server(httpServer, socketOriginOptions(corsOrigin));

const { games } = setupSockets(io, { repository, config });

/**
 * Objetivo: avisar en la consola si la base de datos en la nube está lista.
 * Entradas: ninguna.
 * Salidas: promesa que nunca se rechaza.
 * Restricciones: si falla, el juego sigue funcionando, pero no se guardan resultados.
 */
async function reportDatabase() {
  if (!repository.check) {
    console.log('Historial guardado en SQLite');
    return;
  }
  try {
    await repository.check();
    console.log('Historial guardado en PostgreSQL (conexión correcta)');
  } catch (error) {
    console.error('PostgreSQL no está listo. Revisa DATABASE_URL y que se haya ejecutado db/supabase.sql:', error.message);
  }
}

let shuttingDown = false;

/**
 * Objetivo: apagar el servidor deteniendo las partidas, guardando los resultados pendientes
 *           y cerrando la base de datos.
 * Entradas: ninguna.
 * Salidas: promesa; termina el proceso.
 * Restricciones: se llama con Ctrl+C (SIGINT) o cuando el hosting detiene el proceso (SIGTERM).
 */
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  games.dispose();
  io.close();
  try {
    await games.waitForSaves(SHUTDOWN_SAVE_MS);
    // Con una conexión colgada, close() podría no terminar: por eso también tiene un límite.
    await Promise.race([
      repository.close(),
      new Promise((resolve) => { setTimeout(resolve, SHUTDOWN_SAVE_MS); })
    ]);
  } catch (error) {
    console.error('Error al cerrar la base de datos:', error.message);
  }
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

const PORT = process.env.PORT || config.server.port;
httpServer.listen(PORT, () => {
  console.log(`Servidor Vs Snake escuchando en el puerto ${PORT}`);
  reportDatabase();
});
