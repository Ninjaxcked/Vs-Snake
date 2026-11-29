/**
 * Pruebas de los eventos game:* por Socket.IO (A7), con clientes reales.
 */
const { describe, test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const baseConfig = require('../src/config');
const { startSocketTestServer, request, waitFor, nextEvent } = require('../test-utils/server');

const [RED, BLUE, GREEN] = baseConfig.colorPalette;

/** Cuenta regresiva corta para no esperar 3 s reales en cada prueba. */
const config = { ...baseConfig, lobby: { ...baseConfig.lobby, startCountdownSeconds: 1 } };

describe('eventos game:* por Socket.IO', () => {
  let server;
  let ana;
  let beto;
  let code;

  /**
   * Objetivo: conectar un cliente y hacer login.
   * Entradas: nickname (string).
   * Salidas: promesa con el socket cliente.
   * Restricciones: ninguna.
   */
  async function player(nickname) {
    const client = await server.connect();
    assert.equal((await request(client, 'auth:login', { nickname })).ok, true);
    return client;
  }

  /**
   * Objetivo: llevar la partida de ana y beto hasta que empieza.
   * Entradas: ninguna.
   * Salidas: promesa que termina al recibir game:start.
   * Restricciones: la partida debe estar completa.
   */
  async function play() {
    await request(ana, 'game:enter', { code });
    await request(beto, 'game:enter', { code });
    const started = nextEvent(ana, 'game:start', 3000);
    ana.emit('game:ready', {});
    beto.emit('game:ready', {});
    return started;
  }

  beforeEach(async () => {
    server = await startSocketTestServer({ config });
    ana = await player('ana');
    beto = await player('beto');
    const created = await request(ana, 'lobby:create', {
      mode: { type: 'length', value: 5 }, theme: 'standard', maxPlayers: 2, color: RED
    });
    code = created.game.code;
  });

  afterEach(async () => {
    await server.close();
  });

  test('partida completa: entrar, u, cuenta regresiva, flechas, fin y resultado guardado', async () => {
    await request(beto, 'lobby:join', { code, color: BLUE });

    const entered = await request(ana, 'game:enter', { code: code.toLowerCase() });
    assert.equal(entered.ok, true);
    assert.equal(entered.state.status, 'waiting');
    assert.deepEqual(entered.state.players.map((p) => [p.nickname, p.color, p.entered]), [
      ['ana', RED, true],
      ['beto', BLUE, false]
    ]);
    assert.deepEqual((await request(ana, 'lobby:list', {})).games, []);
    assert.equal((await request(beto, 'game:enter', { code })).state.players[1].entered, true);

    const countdowns = [nextEvent(ana, 'game:countdown'), nextEvent(beto, 'game:countdown')];
    const starts = [nextEvent(ana, 'game:start', 3000), nextEvent(beto, 'game:start', 3000)];
    ana.emit('game:ready', {});
    beto.emit('game:ready', {});
    assert.deepEqual(await Promise.all(countdowns), [{ secondsLeft: 1 }, { secondsLeft: 1 }]);
    const [a, b] = await Promise.all(starts);
    assert.equal(a.startedAt, b.startedAt);

    const game = server.deps.games.get(code);
    const snake = game.map.snakes.get('ana');
    const turn = snake.direction.x === 0 ? 'left' : 'up';
    ana.emit('game:direction', { direction: turn });
    await waitFor(() => snake.directionName === turn || snake.nextDirectionName === turn);

    const overs = [nextEvent(ana, 'game:over', 3000), nextEvent(beto, 'game:over', 3000)];
    snake.body = Array.from({ length: 5 }, (_, i) => ({ x: 10 + i, y: 10 }));
    snake.resetMovement();
    const [overA, overB] = await Promise.all(overs);
    assert.deepEqual(overA, overB);
    assert.deepEqual(overA.winners, ['ana']);
    assert.deepEqual(server.deps.repository.getGameStats(code), overA);

    // Al terminar, los jugadores quedan libres para otra partida.
    const again = await request(ana, 'lobby:create', {
      mode: { type: 'time', value: 1 }, theme: 'standard', maxPlayers: 2, color: RED
    });
    assert.equal(again.ok, true);
  });

  test('game:enter valida la sesión, los datos y la partida', async () => {
    const guest = await server.connect();
    assert.equal((await request(guest, 'game:enter', { code })).error.code, 'NOT_LOGGED_IN');
    assert.equal((await request(ana, 'game:enter', null)).error.code, 'INVALID_DATA');
    assert.equal((await request(ana, 'game:enter', { code: 5 })).error.code, 'INVALID_DATA');
    assert.equal((await request(beto, 'game:enter', { code })).error.code, 'GAME_NOT_FOUND');
    assert.equal((await request(ana, 'game:enter', { code: 'ZZZZZZ' })).error.code, 'ALREADY_IN_GAME');
    // Incompleta: no arranca, y la sala sigue en el lobby.
    assert.equal((await request(ana, 'game:enter', { code })).error.code, 'INVALID_DATA');
    assert.equal((await request(ana, 'lobby:list', {})).games.length, 1);
  });

  test('alguien de afuera no puede entrar a una partida que ya arrancó', async () => {
    await request(beto, 'lobby:join', { code, color: BLUE });
    await request(ana, 'game:enter', { code });
    const carla = await player('carla');
    assert.equal((await request(carla, 'game:enter', { code })).error.code, 'GAME_ALREADY_STARTED');
  });

  test('mientras se juega no se puede crear ni unirse a otra partida', async () => {
    await request(beto, 'lobby:join', { code, color: BLUE });
    await request(ana, 'game:enter', { code });
    const carla = await player('carla');
    const data = { mode: { type: 'time', value: 1 }, theme: 'standard', maxPlayers: 2, color: GREEN };
    const other = await request(carla, 'lobby:create', data);
    for (const client of [ana, beto]) {
      assert.equal((await request(client, 'lobby:create', data)).error.code, 'ALREADY_IN_GAME');
      const joined = await request(client, 'lobby:join', { code: other.game.code, color: RED });
      assert.equal(joined.error.code, 'ALREADY_IN_GAME');
    }
  });

  test('datos inválidos en game:ready y game:direction no tumban el servidor', async () => {
    await request(beto, 'lobby:join', { code, color: BLUE });
    const guest = await server.connect();
    guest.emit('game:ready');
    guest.emit('game:direction', { direction: 'up' });
    await play();
    for (const payload of [undefined, null, 'up', [], {}, { direction: 'diagonal' },
      { direction: { toString: 1, valueOf: 1 } }, { direction: '__proto__' }]) {
      ana.emit('game:direction', payload);
    }
    assert.equal((await request(ana, 'lobby:list', {})).ok, true);
  });

  test('si no se puede crear el tablero, responde con error y la partida sigue en el lobby', async () => {
    await request(beto, 'lobby:join', { code, color: BLUE });
    const original = server.deps.games.create;
    const originalError = console.error;
    console.error = () => {};
    try {
      server.deps.games.create = () => { throw new Error('No hay lugar'); };
      assert.equal((await request(ana, 'game:enter', { code })).error.code, 'SERVER_ERROR');
    } finally {
      server.deps.games.create = original;
      console.error = originalError;
    }
    assert.equal((await request(ana, 'lobby:list', {})).games.length, 1);
    assert.equal((await request(ana, 'game:enter', { code })).ok, true);
  });

  test('cualquier dato inválido en cualquier evento no tumba el servidor ni la partida', async () => {
    await request(beto, 'lobby:join', { code, color: BLUE });
    await play();
    const guest = await server.connect();
    const carla = await player('carla');
    const junk = [undefined, null, 0, -1, 1.5, '', 'texto', true, [], [1], {}, { code: null }, { code: {} },
      { code: 'ZZZZZZ' }, { code: '<script>' }, { nickname: {} }, { direction: [] },
      { color: {}, code: 'ABC123' }, { color: 5, code: 'ABC123' },
      { mode: null }, { mode: [] }, { mode: 'time', theme: {}, maxPlayers: '2', color: [] },
      { mode: { type: 'time', value: '2' }, theme: 'standard', maxPlayers: 2, color: RED },
      { mode: { type: 'time', value: 1e9 }, theme: 'standard', maxPlayers: 2, color: RED },
      { mode: { type: 'length', value: 10 }, theme: 'otra', maxPlayers: 2, color: RED },
      { mode: { type: 'length', value: 10 }, theme: 'standard', maxPlayers: 99, color: RED },
      JSON.parse('{"__proto__": {"a": 1}, "toString": 1, "code": {"trim": 1}, "nickname": ["x"]}')];
    const events = ['auth:check', 'auth:login', 'lobby:list', 'lobby:create', 'lobby:join', 'lobby:leave',
      'game:enter', 'game:ready', 'game:direction'];

    for (const client of [guest, carla]) {
      for (const event of events) {
        for (const payload of junk) {
          client.emit(event, payload);                    // sin callback
          client.emit(event, payload, 'no es función');   // algo que no es callback
          client.emit(event, payload, () => {});
        }
        client.emit(event);
      }
    }
    for (const event of ['lobby:create', 'lobby:join', 'game:enter', 'auth:login']) {
      for (const payload of junk) {
        assert.equal((await request(carla, event, payload)).ok, false, `${event} ${JSON.stringify(payload)}`);
      }
    }

    assert.deepEqual((await request(carla, 'lobby:list', {})).games, []);
    assert.equal(server.deps.games.get(code).status, 'playing');
    assert.equal((await nextEvent(ana, 'game:state')).code, code);
  });

  test('si alguien cierra la pestaña a mitad del juego, los demás terminan la partida', async () => {
    await request(beto, 'lobby:join', { code, color: BLUE });
    await play();
    const game = server.deps.games.get(code);
    beto.disconnect();
    await waitFor(() => game.map.snakes.get('beto').waiting);

    const over = nextEvent(ana, 'game:over', 3000);
    game.map.snakes.get('ana').body = Array.from({ length: 5 }, (_, i) => ({ x: 10 + i, y: 10 }));
    game.map.snakes.get('ana').resetMovement();
    const result = await over;
    assert.deepEqual(result.players.map((p) => p.nickname), ['ana', 'beto']);
    assert.deepEqual(server.deps.repository.getGameStats(code), result);
  });

  test('si alguien sale antes de entrar, los demás pueden empezar', async () => {
    await request(beto, 'lobby:join', { code, color: BLUE });
    await request(ana, 'game:enter', { code });
    const countdown = nextEvent(ana, 'game:countdown');
    ana.emit('game:ready', {});
    assert.equal((await request(beto, 'lobby:leave', { code })).ok, true);
    assert.equal((await countdown).secondsLeft, 1);
    assert.equal(server.deps.games.codeOf('beto'), null);
  });

  test('al desconectarse sigue en la partida como desconectado y puede volver', async () => {
    await request(beto, 'lobby:join', { code, color: BLUE });
    await play();
    beto.close();
    const game = server.deps.games.get(code);
    await waitFor(() => game.players.get('beto').connected === false);
    assert.equal(game.status, 'playing');

    const back = await player('beto');
    const res = await request(back, 'game:enter', { code });
    assert.equal(res.ok, true);
    assert.equal(res.state.players[1].connected, true);
    assert.equal((await nextEvent(back, 'game:state')).code, code);
  });

  test('si todos se van, la partida se elimina sin guardar resultado', async () => {
    await request(beto, 'lobby:join', { code, color: BLUE });
    await play();
    await request(ana, 'lobby:leave', { code });
    beto.close();
    await waitFor(() => !server.deps.games.has(code));
    assert.equal(server.deps.repository.getGameStats(code), null);
  });
});
