/**
 * PostgreSQL real dentro de Node (PGlite) para las pruebas, sin usar la base publicada.
 */
const fs = require('fs');
const path = require('path');
const { PGlite } = require('@electric-sql/pglite');

const SCHEMA = fs.readFileSync(path.join(__dirname, '..', 'db', 'supabase.sql'), 'utf-8');

/**
 * Objetivo: crear una base PostgreSQL temporal con las tablas de db/supabase.sql.
 * Entradas: options.setup (opcional; SQL que se ejecuta antes de crear las tablas).
 * Salidas: promesa con { db (PGlite), createPool, clear, close }. createPool() da un objeto con la
 *          misma interfaz que usa PostgresGameRepository de Pool (pg); clear() vacía las tablas.
 * Restricciones: es una sola conexión, así que las transacciones no pueden correr a la vez.
 */
async function startTestPostgres({ setup = '' } = {}) {
  const db = new PGlite();
  await db.exec(setup);
  await db.exec(SCHEMA);
  return {
    db,
    createPool: () => ({
      released: [],
      query: (sql, params) => db.query(sql, params),
      async connect() {
        return { query: (sql, params) => db.query(sql, params), release: (error) => this.released.push(error) };
      },
      on: () => {},
      end: async () => {}
    }),
    clear: () => db.exec('TRUNCATE public.games CASCADE'),
    close: () => db.close()
  };
}

module.exports = { startTestPostgres, SCHEMA };
