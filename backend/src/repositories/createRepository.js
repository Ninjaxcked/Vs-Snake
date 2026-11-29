/**
 * Elección de la base de datos donde se guarda el historial de partidas.
 */
const path = require('path');
const { GameRepository } = require('./GameRepository');
const { PostgresGameRepository } = require('./PostgresGameRepository');

/** Carpeta backend/, desde donde se resuelve config.database.path. */
const BACKEND_DIR = path.join(__dirname, '..', '..');

/**
 * Objetivo: crear el repositorio según las variables de entorno.
 * Entradas: env (variables de entorno: DATABASE_URL, DATABASE_CA y DB_PATH), config (config.json).
 * Salidas: PostgresGameRepository si hay DATABASE_URL; si no, GameRepository (SQLite).
 * Restricciones: lanza error si DATABASE_URL no es válida.
 */
function createRepository(env, config) {
  if (env.DATABASE_URL?.trim()) {
    return PostgresGameRepository.fromUrl(env.DATABASE_URL, env.DATABASE_CA?.trim() || undefined);
  }
  return new GameRepository(env.DB_PATH || path.join(BACKEND_DIR, config.database.path));
}

module.exports = { createRepository };
