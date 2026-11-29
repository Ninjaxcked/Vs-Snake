/**
 * Pruebas de la condicion de victoria (B5): fin por tiempo, fin por largo y empate.
 *
 * Nombres que usa Game en esta version:
 *   eventPerTick()  avanza un movimiento del juego.
 *   dateStart / dateEnding  hora de inicio y de fin de la partida.
 *   result  objeto de toResults(): { code, theme, mode, dateStart, dateEnding, isDraw, winners, tier }.
 *           tier es la lista de jugadores ordenada por largo, de mayor a menor.
 */
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const baseConfig = require('../config/config.json');
const { Game } = require('../src/modules/Game');

/**
 * Objetivo: crear una partida en 'playing' con serpientes quietas (para que el largo no cambie).
 * Entradas: mode ({ type, value }), lengths (largo de cada jugador, en orden: p1, p2, ...).
 * Salidas: Game sin setInterval; se avanza con eventPerTick().
 * Restricciones: el cuerpo se rellena con celdas ficticias, solo importa el largo.
 */
function makeGame(mode, lengths) {
  const game = new Game({
    code: 'END001',
    theme: 'standard',
    mode,
    players: lengths.map((_, i) => ({ nickname: `p${i + 1}`, color: baseConfig.colorPalette[i] })),
    config: structuredClone(baseConfig)
  });
  game.status = 'playing';
  game.dateStart = new Date().toISOString();
  lengths.forEach((length, i) => {
    const snake = game.map.snakes.get(`p${i + 1}`);
    snake.body = Array.from({ length }, (_, k) => ({ x: k, y: i }));
    snake.resetMovement(); // detenida: no se mueve ni cambia de largo en el tick
  });
  return game;
}

/** Objetivo: dejar la partida a un tick de acabarse el tiempo. Entradas: game. Salidas: ninguna. */
function almostOutOfTime(game) {
  game.tickCount = game.mode.value * 60 * game.movesPerSecond - 1;
}

describe('condicion de victoria', () => {
  test('por tiempo: termina al agotarse y gana el de mayor largo', () => {
    const game = makeGame({ type: 'time', value: 1 }, [3, 5]);
    const results = [];
    game.on('over', (result) => results.push(result));

    game.eventPerTick();
    assert.equal(results.length, 0);
    assert.equal(game.status, 'playing');

    almostOutOfTime(game);
    game.eventPerTick();

    assert.equal(game.status, 'finished');
    assert.equal(results.length, 1);
    assert.equal(results[0].isDraw, false);
    assert.deepEqual(results[0].winners, ['p2']);
    assert.deepEqual(results[0].tier.map((p) => p.nickname), ['p2', 'p1']);
    assert.deepEqual(results[0].tier.map((p) => p.position), [1, 2]);
    assert.ok(results[0].dateEnding);
  });

  test('por largo: termina cuando alguien alcanza el objetivo', () => {
    const game = makeGame({ type: 'length', value: 5 }, [2, 5]);
    const results = [];
    game.on('over', (result) => results.push(result));

    game.eventPerTick();

    assert.equal(game.status, 'finished');
    assert.deepEqual(results[0].winners, ['p2']);
    assert.equal(results[0].tier[0].length, 5);
  });

  test('por largo: no termina si nadie llega al objetivo', () => {
    const game = makeGame({ type: 'length', value: 5 }, [2, 4]);
    game.eventPerTick();
    assert.equal(game.status, 'playing');
    assert.equal(game.result, null);
  });

  test('empate: si los de mayor largo son varios, todos ganan e isDraw es true', () => {
    const game = makeGame({ type: 'time', value: 1 }, [4, 4, 2]);
    almostOutOfTime(game);
    game.eventPerTick();

    const { isDraw, winners } = game.result;
    assert.equal(isDraw, true);
    assert.deepEqual(winners, ['p1', 'p2']);
  });

  test('el resultado trae las estadisticas de cada jugador', () => {
    const game = makeGame({ type: 'length', value: 3 }, [3, 1]);
    game.map.snakes.get('p1').foodEaten = 2;
    game.map.snakes.get('p1').poisonEaten = 1;
    game.map.snakes.get('p1').collisions = 4;
    game.eventPerTick();

    const [first] = game.result.tier;
    assert.equal(first.nickname, 'p1');
    assert.equal(first.foodEaten, 2);
    assert.equal(first.poisonEaten, 1);
    assert.equal(first.collisions, 4);
  });

  test("'over' se emite una sola vez y despues ya no hay ticks", () => {
    const game = makeGame({ type: 'length', value: 3 }, [3, 1]);
    let count = 0;
    game.on('over', () => { count += 1; });
    game.eventPerTick();
    game.eventPerTick();
    game.eventPerTick();
    assert.equal(count, 1);
  });

  test('el ultimo game:state ya sale con status finished', () => {
    const game = makeGame({ type: 'length', value: 3 }, [3, 1]);
    let lastState = null;
    game.on('tick', (events, state) => { lastState = state; });
    game.eventPerTick();
    assert.equal(lastState.status, 'finished');
  });
});