/**
 * Pruebas de B6: el dibujo del tablero a partir del GameState (sin navegador real:
 * se usa un contexto falso que anota cada llamada).
 */
import { describe, expect, test } from 'vitest';
import { BOARD_COLORS, cellSizeFor, drawBoard } from '../game/drawBoard.js';

/**
 * Objetivo: crear un contexto de canvas falso que anota las llamadas de dibujo.
 * Entradas: ninguna.
 * Salidas: { ctx, calls } donde cada llamada guarda { name, args, fillStyle, alpha }.
 * Restricciones: solo implementa los métodos que usa drawBoard.
 */
function fakeContext() {
  const calls = [];
  const ctx = { fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1 };
  for (const name of ['fillRect', 'beginPath', 'moveTo', 'lineTo', 'stroke', 'arc', 'fill']) {
    ctx[name] = (...args) => calls.push({ name, args, fillStyle: ctx.fillStyle, alpha: ctx.globalAlpha });
  }
  return { ctx, calls };
}

/**
 * Objetivo: armar un GameState de prueba.
 * Entradas: overrides (campos que reemplazan a los de por defecto).
 * Salidas: GameState con tablero de 22×22, 2 serpientes, 1 comida y 1 veneno.
 * Restricciones: ninguna.
 */
function makeState(overrides = {}) {
  return {
    code: 'ABC123',
    theme: 'standard',
    mode: { type: 'time', value: 1 },
    status: 'playing',
    tick: 5,
    board: { width: 22, height: 22 },
    timeLeftSeconds: 50,
    players: [
      {
        nickname: 'ana', color: '#e53935', frozenSecondsLeft: 0,
        body: [{ x: 3, y: 4, color: '#e53935' }, { x: 2, y: 4, color: '#e53935' }]
      },
      {
        nickname: 'beto', color: '#1e88e5', frozenSecondsLeft: 0,
        body: [{ x: 10, y: 10, color: '#1e88e5' }]
      }
    ],
    food: [{ x: 7, y: 8, color: null }],
    poison: [{ x: 15, y: 16 }],
    ...overrides
  };
}

describe('cellSizeFor', () => {
  test('hace que el tablero quepa en el máximo de píxeles', () => {
    expect(cellSizeFor({ width: 22, height: 22 }, 640)).toBe(29);
    expect(cellSizeFor({ width: 33, height: 33 }, 640)).toBe(19);
  });

  test('nunca baja de 6 píxeles por celda', () => {
    expect(cellSizeFor({ width: 88, height: 88 }, 200)).toBe(6);
  });
});

describe('drawBoard', () => {
  test('pinta primero el fondo del tamaño exacto del tablero', () => {
    const { ctx, calls } = fakeContext();
    drawBoard(ctx, makeState(), 10);
    expect(calls[0]).toMatchObject({ name: 'fillRect', args: [0, 0, 220, 220], fillStyle: BOARD_COLORS.background });
  });

  test('dibuja la cuadrícula con una línea más que celdas en cada eje', () => {
    const { ctx, calls } = fakeContext();
    drawBoard(ctx, makeState({ poison: [] }), 10); // sin veneno, para contar solo la cuadrícula
    expect(calls.filter((c) => c.name === 'moveTo').length).toBe(23 + 23); // 23 verticales + 23 horizontales
  });

  test('dibuja un cuadrado por segmento con el color de la serpiente', () => {
    const { ctx, calls } = fakeContext();
    drawBoard(ctx, makeState(), 10);
    const rects = calls.filter((c) => c.name === 'fillRect').slice(1); // sin el fondo
    expect(rects.filter((c) => c.fillStyle === '#e53935')).toHaveLength(2);
    expect(rects.filter((c) => c.fillStyle === '#1e88e5')).toHaveLength(1);
    expect(rects.find((c) => c.fillStyle === '#1e88e5').args).toEqual([101, 101, 8, 8]);
  });

  test('cada segmento usa su propio color (Fruit Mix)', () => {
    const { ctx, calls } = fakeContext();
    const state = makeState();
    state.players[0].body = [
      { x: 1, y: 1, color: '#fdd835' },
      { x: 0, y: 1, color: '#8e24aa' }
    ];
    drawBoard(ctx, state, 10);
    const colors = calls.filter((c) => c.name === 'fillRect').slice(1).map((c) => c.fillStyle);
    expect(colors).toContain('#fdd835');
    expect(colors).toContain('#8e24aa');
  });

  test('una serpiente congelada se dibuja semitransparente y la otra no', () => {
    const { ctx, calls } = fakeContext();
    const state = makeState();
    state.players[0].frozenSecondsLeft = 2;
    drawBoard(ctx, state, 10);
    const rects = calls.filter((c) => c.name === 'fillRect').slice(1);
    expect(rects.filter((c) => c.fillStyle === '#e53935').every((c) => c.alpha === 0.5)).toBe(true);
    expect(rects.find((c) => c.fillStyle === '#1e88e5').alpha).toBe(1);
    expect(ctx.globalAlpha).toBe(1);
  });

  test('la comida usa su color si lo trae y blanco si es null', () => {
    const { ctx, calls } = fakeContext();
    drawBoard(ctx, makeState({ food: [{ x: 1, y: 1, color: null }, { x: 2, y: 2, color: '#43a047' }] }), 10);
    const foodDots = calls.filter((c) => c.name === 'arc' && c.args[2] === 3.2);
    expect(foodDots.map((c) => c.fillStyle)).toEqual([BOARD_COLORS.food, '#43a047']);
  });

  test('el veneno se dibuja distinto a la comida (círculo oscuro con X)', () => {
    const { ctx, calls } = fakeContext();
    drawBoard(ctx, makeState(), 10);
    const poisonDot = calls.find((c) => c.name === 'arc' && c.fillStyle === BOARD_COLORS.poison);
    expect(poisonDot.args.slice(0, 2)).toEqual([155, 165]);
    const lineEnds = calls.filter((c) => c.name === 'lineTo').length;
    expect(lineEnds).toBe(23 + 23 + 2); // cuadrícula + los dos trazos de la X
  });
});
