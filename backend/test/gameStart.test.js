/**
 * Pruebas del arranque de la partida (A7): entrar, estar listo y cuenta regresiva.
 */
const { describe, test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const config = require('../config/config.json');
const { Game } = require('../src/modules/Game');

describe('arranque de la partida', () => {
  let game;
  let log;

  beforeEach(() => {
    mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    game = new Game({
      code: 'START1',
      theme: 'standard',
      mode: { type: 'time', value: 1 },
      players: ['ana', 'beto'].map((nickname, i) => ({ nickname, color: config.colorPalette[i] })),
      config
    });
    log = [];
    game.on('countdown', (seconds) => log.push(seconds));
    game.on('start', ({ startedAt }) => log.push(`start ${startedAt}`));
  });

  afterEach(() => {
    game.stop();
    mock.timers.reset();
  });

  test('la cuenta regresiva empieza cuando todos presionaron u, y al terminar empieza el juego', () => {
    game.enter('ana');
    game.enter('beto');
    assert.equal(game.setReady('ana'), true);
    assert.equal(game.status, 'waiting');
    assert.equal(game.setReady('beto'), true);
    assert.equal(game.status, 'countdown');
    assert.deepEqual(log, [3]);

    mock.timers.tick(1000);
    mock.timers.tick(1000);
    assert.deepEqual(log, [3, 2, 1]);
    assert.equal(game.status, 'countdown');
    mock.timers.tick(1000);
    assert.equal(game.status, 'playing');
    assert.equal(log[3], `start ${game.dateStart}`);
  });

  test('no se puede estar listo sin entrar, dos veces ni sin ser de la partida', () => {
    assert.equal(game.setReady('ana'), false);
    game.enter('ana');
    assert.equal(game.setReady('ana'), true);
    assert.equal(game.setReady('ana'), false);
    assert.equal(game.setReady('carla'), false);
    assert.equal(game.enter('carla'), false);
  });

  test('las flechas no hacen nada antes de empezar', () => {
    game.enter('ana');
    assert.equal(game.changeDirection('ana', 'up'), false);
    game.enter('beto');
    game.setReady('ana');
    game.setReady('beto');
    assert.equal(game.changeDirection('ana', 'up'), false);
  });

  test('un jugador que se va antes de empezar no bloquea a los demás', () => {
    game.enter('ana');
    game.setReady('ana');
    assert.equal(game.status, 'waiting');
    game.disconnect('beto');
    assert.equal(game.status, 'countdown');
  });

  test('si se va y vuelve antes de empezar, tiene que presionar u otra vez', () => {
    game.enter('ana');
    game.enter('beto');
    game.setReady('ana');
    game.disconnect('ana');
    assert.equal(game.status, 'waiting');
    game.enter('ana');
    const ana = game.toState().players[0];
    assert.equal(ana.connected, true);
    assert.equal(ana.ready, false);
  });

  test('la serpiente de quien se desconecta se detiene y vuelve a moverse con una flecha', () => {
    ['ana', 'beto'].forEach((nickname) => { game.enter(nickname); game.setReady(nickname); });
    for (let i = 0; i < 3; i += 1) mock.timers.tick(1000);
    assert.equal(game.status, 'playing');
    const snake = game.map.snakes.get('beto');
    snake.body = [{ x: 10, y: 10 }];
    snake.lastCollision = { type: 'wall', with: null, tick: 1 };

    game.disconnect('beto');
    game.eventPerTick();
    game.eventPerTick();
    assert.deepEqual(snake.head, { x: 10, y: 10 });
    const beto = game.toState().players[1];
    assert.deepEqual([beto.connected, beto.stopped, beto.collisions, beto.lastCollision], [false, true, 0, null]);

    game.enter('beto');
    game.eventPerTick();
    assert.deepEqual(snake.head, { x: 10, y: 10 });
    assert.equal(game.changeDirection('beto', 'up'), true);
    game.map.snakes.get('ana').resetMovement();
    game.eventPerTick();
    assert.deepEqual(snake.head, { x: 10, y: 9 });
  });

  test('si ya estaba detenida por un choque, al desconectarse conserva ese aviso', () => {
    const snake = game.map.snakes.get('beto');
    game.status = 'playing';
    snake.lastCollision = { type: 'wall', with: null, tick: 1 };
    snake.resetMovement();
    game.disconnect('beto');
    assert.equal(snake.lastCollision.type, 'wall');
  });

  test('quien se va durante la cuenta regresiva empieza con la serpiente detenida', () => {
    ['ana', 'beto'].forEach((nickname) => { game.enter(nickname); game.setReady(nickname); });
    game.disconnect('beto');
    for (let i = 0; i < 3; i += 1) mock.timers.tick(1000);
    assert.equal(game.status, 'playing');
    assert.equal(game.map.snakes.get('beto').waiting, true);
    assert.equal(game.map.snakes.get('ana').waiting, false);
  });

  test('la partida termina bien aunque alguien se haya ido', () => {
    ['ana', 'beto'].forEach((nickname) => { game.enter(nickname); game.setReady(nickname); });
    for (let i = 0; i < 3; i += 1) mock.timers.tick(1000);
    game.disconnect('beto');
    game.tickCount = 60 * game.movesPerSecond - 1;
    game.eventPerTick();
    assert.equal(game.status, 'finished');
    assert.deepEqual(game.result.players.map((p) => p.nickname).sort(), ['ana', 'beto']);
  });

  test('stop() cancela la cuenta regresiva', () => {
    ['ana', 'beto'].forEach((nickname) => { game.enter(nickname); game.setReady(nickname); });
    game.stop();
    mock.timers.tick(5000);
    assert.deepEqual(log, [3]);
    assert.equal(game.status, 'finished');
  });
});
