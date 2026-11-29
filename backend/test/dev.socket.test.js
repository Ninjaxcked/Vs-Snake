/**
 * Pruebas de la ruta de desarrollo de B6 (dev:createGame y dev:watchGame) por Socket.IO.
 * Esta prueba se elimina junto con devHandlers.js en A7.
 */
const { describe, test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { startSocketTestServer, request, nextEvent } = require('../test-utils/server');

describe('ruta de desarrollo: partida de prueba', () => {
  let server;

  beforeEach(async () => {
    server = await startSocketTestServer({ devRoutes: true });
  });

  afterEach(async () => {
    await server.close();
  });

  test('dos clientes ven la misma partida y reciben el mismo game:state', async () => {
    const first = await server.connect();
    const second = await server.connect();

    const created = await request(first, 'dev:createGame', { players: 3 });
    assert.equal(created.ok, true);
    assert.match(created.code, /^[A-Z0-9]{6}$/);
    assert.equal(created.state.players.length, 3);
    assert.equal(created.state.board.width, 33);

    const watched = await request(second, 'dev:watchGame', { code: created.code.toLowerCase() });
    assert.equal(watched.ok, true);
    assert.equal(watched.state.code, created.code);

    const [a, b] = await Promise.all([nextEvent(first, 'game:state'), nextEvent(second, 'game:state')]);
    assert.equal(a.code, created.code);
    assert.equal(b.code, created.code);
    assert.equal(a.tick >= 0, true);
    assert.deepEqual(a.board, b.board);
    assert.deepEqual(a.players.map((p) => p.nickname), b.players.map((p) => p.nickname));
  });

  test('usa el nickname del jugador con sesión como primer jugador', async () => {
    const ana = await server.connect();
    await request(ana, 'auth:login', { nickname: 'ana' });
    const created = await request(ana, 'dev:createGame', {});
    assert.equal(created.state.players[0].nickname, 'ana');
    assert.equal(created.state.players.length, 2);
  });

  test('valida los datos', async () => {
    const client = await server.connect();
    assert.equal((await request(client, 'dev:createGame', null)).error.code, 'INVALID_DATA');
    assert.equal((await request(client, 'dev:createGame', { players: 1 })).error.code, 'INVALID_DATA');
    assert.equal((await request(client, 'dev:createGame', { players: 9 })).error.code, 'INVALID_DATA');
    assert.equal((await request(client, 'dev:watchGame', { code: 'x' })).error.code, 'INVALID_DATA');
    assert.equal((await request(client, 'dev:watchGame', { code: 'ZZZZZZ' })).error.code, 'GAME_NOT_FOUND');
  });

  test('con devRoutes desactivado los eventos dev:* no existen', async () => {
    await server.close();
    server = await startSocketTestServer({ devRoutes: false });
    const client = await server.connect();
    await assert.rejects(request(client, 'dev:createGame', {}));
  });
});
