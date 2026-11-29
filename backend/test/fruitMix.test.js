/**
 * Pruebas de la temática Fruit Mix (B10): comida de colores y segmentos con el color de la comida.
 */
const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const config = require('../config/config.json');
const { Game } = require('../src/modules/Game');

const [RED, BLUE] = config.colorPalette;

/**
 * Objetivo: crear una partida en 'playing' con la serpiente de p1 en (5, 5) hacia la derecha.
 * Entradas: theme ('standard' | 'fruitMix').
 * Salidas: { game, snake, feed }; feed(color) pone comida delante de p1 y avanza un movimiento.
 * Restricciones: la serpiente de p2 queda detenida lejos.
 */
function makeGame(theme) {
  const game = new Game({
    code: 'FRUIT1',
    theme,
    mode: { type: 'time', value: 2 },
    players: [{ nickname: 'p1', color: RED }, { nickname: 'p2', color: BLUE }],
    config
  });
  game.status = 'playing';
  game.map.snakes.get('p2').body = [{ x: 20, y: 20 }];
  game.map.snakes.get('p2').resetMovement();
  const snake = game.map.snakes.get('p1');
  snake.body = [{ x: 5, y: 5 }];
  snake.setDirection('right');
  const feed = (color) => {
    game.map.food = [{ x: snake.head.x + 1, y: 5, color }, { x: 0, y: 21, color }];
    game.eventPerTick();
  };
  return { game, snake, feed };
}

/** Objetivo: colores de los segmentos de p1 en el estado. Entradas: game. Salidas: arreglo. */
const bodyColors = (game) => game.toState().players[0].body.map((segment) => segment.color);

describe('temática Fruit Mix', () => {
  test('toda la comida usa colores de fruitColors', () => {
    const { game } = makeGame('fruitMix');
    const seen = new Set();
    for (let i = 0; i < 200; i += 1) {
      game.map.food = [];
      game.map.addFood();
      const { food } = game.toState();
      assert.equal(food.length, 2);
      food.forEach((f) => seen.add(f.color));
    }
    assert.deepEqual([...seen].sort(), [...config.fruitColors].sort());
  });

  test('cada segmento nuevo toma el color de la comida y la cabeza conserva el del jugador', () => {
    const { game, snake, feed } = makeGame('fruitMix');
    const [a, b, c] = config.fruitColors.slice(1);
    feed(a);
    assert.deepEqual(bodyColors(game), [RED, a]);
    feed(b);
    feed(c);
    assert.deepEqual(bodyColors(game), [RED, c, b, a]);

    // Al avanzar sin comer, cada segmento conserva su color.
    game.map.food = [{ x: 0, y: 21, color: a }, { x: 1, y: 21, color: a }];
    const headBefore = { ...snake.head };
    game.eventPerTick();
    assert.equal(snake.head.x, headBefore.x + 1);
    assert.deepEqual(bodyColors(game), [RED, c, b, a]);
  });

  test('al perder segmentos se pierden sus colores, y los nuevos siguen bien', () => {
    const { game, snake, feed } = makeGame('fruitMix');
    const [a, b, c] = config.fruitColors.slice(1);
    [a, b, c].forEach(feed);
    snake.applyPenalty(2);
    assert.deepEqual(bodyColors(game), [RED, c]);
    feed(a);
    assert.deepEqual(bodyColors(game), [RED, a, c]);
    snake.applyPenalty(10);
    assert.deepEqual(bodyColors(game), [RED]);
    feed(b);
    assert.deepEqual(bodyColors(game), [RED, b]);
    assert.equal(snake.colors.length, snake.body.length);
  });

  test('comida y veneno en la misma celda: crece y pierde 1 sin desordenar los colores', () => {
    const { game, snake } = makeGame('fruitMix');
    const [a] = config.fruitColors.slice(1);
    game.map.food = [{ x: 6, y: 5, color: a }];
    game.map.poison = [{ x: 6, y: 5 }];
    game.eventPerTick();
    assert.deepEqual(bodyColors(game), [RED]);
    assert.equal(snake.colors.length, snake.body.length);
  });

  test('los colores y el cuerpo siempre miden lo mismo en una partida al azar', () => {
    const game = new Game({
      code: 'FRUIT2', theme: 'fruitMix', mode: { type: 'time', value: 10 },
      players: ['p1', 'p2', 'p3'].map((nickname, i) => ({ nickname, color: config.colorPalette[i] })), config
    });
    game.status = 'playing';
    const keys = ['up', 'right', 'down', 'left'];
    for (let t = 0; t < 1500; t += 1) {
      for (const id of ['p1', 'p2', 'p3']) game.changeDirection(id, keys[Math.floor(Math.random() * 4)]);
      game.eventPerTick();
      for (const snake of game.map.snakes.values()) {
        assert.equal(snake.colors.length, snake.body.length);
        assert.equal(snake.colors[0], snake.color);
      }
    }
  });
});

describe('temática estándar', () => {
  test('la comida no tiene color y toda la serpiente es del color del jugador', () => {
    const { game, snake } = makeGame('standard');
    assert.ok(game.toState().food.every((f) => f.color === null));
    game.map.food = [{ x: snake.head.x + 1, y: 5, color: null }];
    game.eventPerTick();
    assert.deepEqual(bodyColors(game), [RED, RED]);
  });
});
