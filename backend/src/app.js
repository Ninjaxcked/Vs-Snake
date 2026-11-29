/**
 * Construcción de la aplicación Express (API REST).
 * Se separa de server.js para poder probarla sin abrir Socket.IO.
 */
const express = require('express');
const cors = require('cors');
const defaultConfig = require('./config');
const { ERROR_CODES } = require('./protocol/events');
const { createApiRouter } = require('./routes/api');
const { InMemoryGameRepository } = require('./repositories/InMemoryGameRepository');

/**
 * Objetivo: responder a una ruta que no existe.
 * Entradas: req, res (Express).
 * Salidas: 404 con { error: { code: 'NOT_FOUND', message } }.
 * Restricciones: registrar después de todas las rutas.
 */
function handleNotFound(req, res) {
  res.status(404).json({ error: { code: ERROR_CODES.NOT_FOUND, message: 'La ruta no existe' } });
}

/**
 * Objetivo: responder a un error de una ruta en JSON, sin mostrar detalles internos del servidor.
 * Entradas: err (error), req, res, next (Express).
 * Salidas: 4xx con INVALID_DATA si la petición es inválida, o 500 con SERVER_ERROR.
 * Restricciones: registrar de último. Express la reconoce porque tiene 4 parámetros.
 */
function handleError(err, req, res, next) {
  if (res.headersSent) return next(err);
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status < 500) {
    return res.status(status).json({ error: { code: ERROR_CODES.INVALID_DATA, message: 'Petición inválida' } });
  }
  console.error('Error en la API:', err);
  return res.status(500).json({ error: { code: ERROR_CODES.SERVER_ERROR, message: 'Error interno del servidor' } });
}

/**
 * Objetivo: crear la aplicación Express con sus middlewares y rutas.
 * Entradas: options.repository (opcional; por defecto un InMemoryGameRepository),
 *           options.config (opcional; por defecto backend/config/config.json).
 * Salidas: instancia de Express lista para montarse en un servidor HTTP.
 * Restricciones: ninguna.
 */
function createApp({ repository = new InMemoryGameRepository(), config = defaultConfig } = {}) {
  const app = express();
  app.use(cors({ origin: config.server.corsOrigin }));
  app.use(express.json());
  app.use('/api', createApiRouter({ repository, config }));
  app.use(handleNotFound);
  app.use(handleError);
  return app;
}

module.exports = { createApp };
