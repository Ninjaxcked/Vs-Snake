/**
 * Pruebas de los errores de la API (B9): siempre en JSON y sin mostrar detalles internos.
 */
const { describe, test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');
const { startTestServer } = require('../test-utils/server');

describe('errores de la API', () => {
  let server;

  beforeEach(async () => {
    mock.method(console, 'error', () => {});
    const repository = {
      getRanking: () => { throw new Error('fallo secreto de la base'); },
      getGameStats: () => null
    };
    server = await startTestServer(createApp({ repository }));
  });

  afterEach(async () => {
    mock.restoreAll();
    await server.close();
  });

  test('un error interno responde 500 sin detalles y queda en la consola', async () => {
    const res = await fetch(`${server.baseUrl}/api/ranking`);
    const text = await res.text();
    assert.equal(res.status, 500);
    assert.equal(JSON.parse(text).error.code, 'SERVER_ERROR');
    assert.ok(!text.includes('secreto'));
    assert.equal(console.error.mock.callCount(), 1);
  });

  test('si falla una consulta asíncrona (base en la nube), también responde 500 y no se cae', async () => {
    const repository = {
      getRanking: async () => { throw new Error('fallo secreto'); },
      getGameStats: async () => { throw new Error('fallo secreto'); }
    };
    const remote = await startTestServer(createApp({ repository }));
    try {
      for (const route of ['/api/ranking', '/api/games/ABC123/stats', '/api/ranking']) {
        const res = await fetch(remote.baseUrl + route);
        assert.equal(res.status, 500);
        assert.equal((await res.json()).error.code, 'SERVER_ERROR');
      }
    } finally {
      await remote.close();
    }
  });

  test('una ruta que no existe responde 404', async () => {
    const res = await fetch(`${server.baseUrl}/api/nada`);
    assert.equal(res.status, 404);
    assert.equal((await res.json()).error.code, 'NOT_FOUND');
  });

  test('una petición mal formada responde 400', async () => {
    const badUrl = await fetch(`${server.baseUrl}/api/games/%E0%A4%A/stats`);
    assert.equal(badUrl.status, 400);
    assert.equal((await badUrl.json()).error.code, 'INVALID_DATA');

    const badJson = await fetch(`${server.baseUrl}/api/ranking`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: '{mal'
    });
    assert.equal(badJson.status, 400);
    assert.equal((await badJson.json()).error.code, 'INVALID_DATA');
  });
});
