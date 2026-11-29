import { useEffect, useRef } from 'react';
import { MAX_BOARD_PIXELS, cellSizeFor, drawBoard } from '../game/drawBoard.js';

/**
 * Objetivo: mostrar el tablero del juego en un <canvas> y redibujarlo cada vez que cambia el estado.
 * Entradas: state (GameState de game:state, o null mientras no llega), maxSize (lado máximo en píxeles).
 * Salidas: el <canvas> (o nada si todavía no hay estado).
 * Restricciones: solo dibuja; no envía nada al servidor. B7 reutiliza este componente.
 */
export default function BoardCanvas({ state, maxSize = MAX_BOARD_PIXELS }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !state) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const cell = cellSizeFor(state.board, maxSize);
    const cssWidth = cell * state.board.width;
    const cssHeight = cell * state.board.height;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(cssWidth * ratio);
    canvas.height = Math.round(cssHeight * ratio);
    canvas.style.width = `${cssWidth}px`;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    drawBoard(ctx, state, cell);
  }, [state, maxSize]);

  if (!state) return null;
  return (
    <canvas
      ref={canvasRef}
      className="board-canvas"
      role="img"
      aria-label={`Tablero de ${state.board.width} por ${state.board.height} casillas con ${state.players.length} serpientes`}
    />
  );
}
