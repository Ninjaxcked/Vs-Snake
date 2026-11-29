/**
 * Dibujo del tablero en un <canvas> a partir del GameState que envía el servidor (game:state).
 * El cliente solo dibuja lo que recibe: no calcula movimientos ni choques.
 */

/** Colores fijos del tablero (los de las serpientes vienen en el estado). */
export const BOARD_COLORS = Object.freeze({
  background: '#161a23',
  grid: '#232a38',
  food: '#ffffff',
  poison: '#37474f',
  poisonMark: '#ffffff',
  head: '#ffffff'
});

/** Tamaño máximo del tablero en píxeles (por lado). */
export const MAX_BOARD_PIXELS = 640;

/** Tamaño mínimo de una celda en píxeles. */
const MIN_CELL_PIXELS = 6;

/** Transparencia de una serpiente congelada por veneno. */
const FROZEN_ALPHA = 0.5;

/**
 * Objetivo: calcular el tamaño en píxeles de cada celda para que el tablero quepa en maxPixels.
 * Entradas: board ({ width, height } en celdas), maxPixels (lado máximo del tablero).
 * Salidas: entero >= 6.
 * Restricciones: board.width y board.height deben ser enteros positivos.
 */
export function cellSizeFor(board, maxPixels = MAX_BOARD_PIXELS) {
  return Math.max(MIN_CELL_PIXELS, Math.floor(maxPixels / Math.max(board.width, board.height)));
}

/**
 * Objetivo: dibujar la cuadrícula.
 * Entradas: ctx (CanvasRenderingContext2D), width, height (en celdas), cell (píxeles por celda).
 * Salidas: ninguna.
 * Restricciones: ninguna.
 */
function drawGrid(ctx, width, height, cell) {
  ctx.strokeStyle = BOARD_COLORS.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= width; x += 1) {
    ctx.moveTo(x * cell, 0);
    ctx.lineTo(x * cell, height * cell);
  }
  for (let y = 0; y <= height; y += 1) {
    ctx.moveTo(0, y * cell);
    ctx.lineTo(width * cell, y * cell);
  }
  ctx.stroke();
}

/**
 * Objetivo: dibujar un círculo centrado en una celda.
 * Entradas: ctx, cellPosition ({ x, y } en celdas), cell (píxeles por celda),
 *           radius (fracción de la celda), color (CSS).
 * Salidas: ninguna.
 * Restricciones: ninguna.
 */
function drawDot(ctx, cellPosition, cell, radius, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc((cellPosition.x + 0.5) * cell, (cellPosition.y + 0.5) * cell, radius * cell, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Objetivo: dibujar un veneno (círculo gris oscuro con una X blanca, para distinguirlo de la comida
 *           sin depender solo del color).
 * Entradas: ctx, position ({ x, y } en celdas), cell (píxeles por celda).
 * Salidas: ninguna.
 * Restricciones: ninguna.
 */
function drawPoison(ctx, position, cell) {
  drawDot(ctx, position, cell, 0.38, BOARD_COLORS.poison);
  const cx = (position.x + 0.5) * cell;
  const cy = (position.y + 0.5) * cell;
  const arm = 0.18 * cell;
  ctx.strokeStyle = BOARD_COLORS.poisonMark;
  ctx.lineWidth = Math.max(1.5, cell * 0.08);
  ctx.beginPath();
  ctx.moveTo(cx - arm, cy - arm);
  ctx.lineTo(cx + arm, cy + arm);
  ctx.moveTo(cx + arm, cy - arm);
  ctx.lineTo(cx - arm, cy + arm);
  ctx.stroke();
}

/**
 * Objetivo: dibujar una serpiente: un cuadrado por segmento y un punto blanco en la cabeza.
 * Entradas: ctx, player (jugador del GameState con body, color y frozenSecondsLeft), cell.
 * Salidas: ninguna.
 * Restricciones: cada segmento usa su propio color (en 'fruitMix' son distintos); una serpiente
 *                congelada se dibuja semitransparente.
 */
function drawSnake(ctx, player, cell) {
  ctx.globalAlpha = player.frozenSecondsLeft > 0 ? FROZEN_ALPHA : 1;
  for (let i = player.body.length - 1; i >= 0; i -= 1) {
    const segment = player.body[i];
    ctx.fillStyle = segment.color ?? player.color;
    ctx.fillRect(segment.x * cell + 1, segment.y * cell + 1, cell - 2, cell - 2);
  }
  if (player.body.length > 0) drawDot(ctx, player.body[0], cell, 0.16, BOARD_COLORS.head);
  ctx.globalAlpha = 1;
}

/**
 * Objetivo: dibujar todo el tablero: fondo, cuadrícula, veneno, comida y serpientes.
 * Entradas: ctx (CanvasRenderingContext2D ya escalado a píxeles CSS), state (GameState),
 *           cell (píxeles por celda, ver cellSizeFor).
 * Salidas: ninguna.
 * Restricciones: borra todo lo anterior; el canvas debe medir board.width·cell × board.height·cell.
 */
export function drawBoard(ctx, state, cell) {
  const { width, height } = state.board;
  ctx.globalAlpha = 1;
  ctx.fillStyle = BOARD_COLORS.background;
  ctx.fillRect(0, 0, width * cell, height * cell);
  drawGrid(ctx, width, height, cell);

  for (const poison of state.poison) drawPoison(ctx, poison, cell);
  for (const food of state.food) drawDot(ctx, food, cell, 0.32, food.color ?? BOARD_COLORS.food);
  for (const player of state.players) drawSnake(ctx, player, cell);
}
