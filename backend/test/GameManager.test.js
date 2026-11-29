/**
 * Pruebas de GameManager: reparto de game:state y game:over a la room de la partida (B6).
 */
const { describe, test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const config = require('../config/config.json');
const { GameManager } = require('../src/games/GameManager');
const { InMemoryGameRepository } = require('../src/repositories/InMemoryGameRepository');

const PLAYERS = [
  { nickname: 'ana', color: config.colorPalette[0] },
  { nickname: 'beto', color: config.colorPalette[1] }
];

/**
 * Objetivo: crear un io falso que guarda lo que se emite a cada room.
 * Entradas: ninguna.
 * Salidas: { io, sent } donde sent es un arreglo de { room, event, payload }.
 * Restricciones: solo implementa io.to(room).emit(event, payload).
 */
function fakeIo() {
  const sent = [];
  const io = { to: (room) => ({ emit: (event, payload) => sent.push({ room, event, payload }) }) };
  return { io, sent };
}

describe('GameManager', () => {
  let manager;
  let sent;
  let repository;

  beforeEach(() => {
    const fake = fakeIo();
    sent = fake.sent;
    repository = new InMemoryGameRepository();
    manager = new GameManager({ io: fake.io, config, repository });
  });

  afterEach(() => manager.dispose());

  test('cada tick envía game:state a la room con el código de la partida', () => {
    const game = manager.create({ code: 'ABC123', theme: 'standard', mode: { type: 'time', value: 2 }, players: PLAYERS });
    game.status = 'playing';
    game.eventPerTick();
    game.eventPerTick();

    const states = sent.filter((m) => m.event === 'game:state');
    assert.equal(states.length, 2);
    assert.ok(states.every((m) => m.room === 'ABC123'));
    assert.deepEqual(states.map((m) => m.payload.tick), [1, 2]);
    assert.equal(states[0].payload.board.width, config.board.cellsPerPlayer * PLAYERS.length);
  });

  test('no se puede crear dos partidas con el mismo código', () => {
    manager.create({ code: 'ABC123', theme: 'standard', mode: { type: 'time', value: 2 }, players: PLAYERS });
    assert.throws(() => manager.create({
      code: 'ABC123', theme: 'standard', mode: { type: 'time', value: 2 }, players: PLAYERS
    }));
  });

  test('al terminar envía game:over, guarda el resultado y borra la partida', () => {
    const game = manager.create({ code: 'END123', theme: 'standard', mode: { type: 'length', value: 5 }, players: PLAYERS });
    game.status = 'playing';
    game.map.snakes.get('ana').body = Array.from({ length: 5 }, (_, i) => ({ x: i, y: 0 }));
    game.map.snakes.get('ana').resetMovement();
    game.eventPerTick();

    const over = sent.filter((m) => m.event === 'game:over');
    assert.equal(over.length, 1);
    assert.equal(over[0].room, 'END123');
    assert.deepEqual(over[0].payload.winners, ['ana']);
    assert.equal(manager.has('END123'), false);
    assert.deepEqual(repository.getGameStats('END123').winners, ['ana']);
  });

  test('si falla el guardado, game:over ya salió y el servidor no se cae', () => {
    const failing = { saveResult: () => { throw new Error('disco lleno'); } };
    const { io, sent: log } = fakeIo();
    const broken = new GameManager({ io, config, repository: failing });
    const originalError = console.error;
    console.error = () => {};
    try {
      const game = broken.create({ code: 'BAD123', theme: 'standard', mode: { type: 'length', value: 5 }, players: PLAYERS });
      game.status = 'playing';
      game.map.snakes.get('ana').body = Array.from({ length: 5 }, (_, i) => ({ x: i, y: 0 }));
      game.map.snakes.get('ana').resetMovement();
      assert.doesNotThrow(() => game.eventPerTick());
      assert.equal(log.filter((m) => m.event === 'game:over').length, 1);
    } finally {
      console.error = originalError;
      broken.dispose();
    }
  });

  test('si la base falla un momento, reintenta hasta guardar', async () => {
    const { io } = fakeIo();
    let calls = 0;
    const flaky = {
      saveResult: async () => {
        calls += 1;
        if (calls < 3) throw new Error('sin conexión');
      }
    };
    const errors = mock.method(console, 'error', () => {});
    const retrying = new GameManager({ io, config: { ...config, database: { saveRetrySeconds: [0.01, 0.01] } }, repository: flaky });
    try {
      // El temporizador de los reintentos no mantiene vivo el proceso: la prueba espera con otro.
      const keepAlive = setTimeout(() => {}, 2000);
      assert.equal(await retrying.save({ code: 'RETRY1' }), true);
      assert.equal(calls, 3);
      assert.equal(errors.mock.callCount(), 2);

      flaky.saveResult = async () => { throw new Error('sin conexión'); };
      assert.equal(await retrying.save({ code: 'RETRY2' }), false);
      clearTimeout(keepAlive);
    } finally {
      errors.mock.restore();
    }
  });

  test('waitForSaves espera los resultados pendientes, pero no más del límite', async () => {
    let finishSave;
    const slow = { saveResult: () => new Promise((resolve) => { finishSave = resolve; }) };
    const { io } = fakeIo();
    const saving = new GameManager({ io, config, repository: slow });
    const game = saving.create({ code: 'SLOW01', theme: 'standard', mode: { type: 'length', value: 5 }, players: PLAYERS });
    game.status = 'playing';
    game.map.snakes.get('ana').body = Array.from({ length: 5 }, (_, i) => ({ x: i, y: 0 }));
    game.map.snakes.get('ana').resetMovement();
    game.eventPerTick();
    assert.equal(saving.pendingSaves.size, 1);

    await saving.waitForSaves(20);
    assert.equal(saving.pendingSaves.size, 1);

    setTimeout(finishSave, 20);
    await saving.waitForSaves(2000);
    assert.equal(saving.pendingSaves.size, 0);
  });

  test('dispose detiene los ciclos de juego', () => {
    const game = manager.create({ code: 'RUN123', theme: 'standard', mode: { type: 'time', value: 2 }, players: PLAYERS });
    game.start();
    assert.ok(game.timer);
    manager.dispose();
    assert.equal(game.timer, null);
    assert.equal(manager.has('RUN123'), false);
  });
});
