import { useEffect } from 'react';
import { EVENTS } from '../protocol/events.js';

/** Dirección que corresponde a cada flecha del teclado. */
export const ARROW_DIRECTIONS = Object.freeze({
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right'
});

/**
 * Objetivo: enviar al servidor lo que el jugador presiona en el teclado.
 * Entradas: socket (socket de la sesión), status (estado de la partida, o null si no ha cargado),
 *           startKey (tecla para estar listo, de config.lobby.startKey).
 * Salidas: ninguna; emite game:ready o game:direction.
 * Restricciones: startKey solo sirve en 'waiting' y las flechas solo en 'playing'. Las flechas no
 *                desplazan la página. Ignora la repetición de una tecla sostenida.
 */
export default function useGameKeys(socket, status, startKey) {
  useEffect(() => {
    if (!socket || !status || status === 'finished') return undefined;

    /**
     * Objetivo: traducir una tecla a un evento del protocolo.
     * Entradas: event (KeyboardEvent).
     * Salidas: ninguna.
     * Restricciones: ignora los atajos con Ctrl, Alt o Meta.
     */
    const handleKeyDown = (event) => {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      const direction = Object.hasOwn(ARROW_DIRECTIONS, event.key) ? ARROW_DIRECTIONS[event.key] : null;
      if (direction) event.preventDefault();
      if (event.repeat) return;
      if (direction && status === 'playing') {
        socket.emit(EVENTS.GAME_DIRECTION, { direction });
      } else if (status === 'waiting' && event.key.toLowerCase() === startKey.toLowerCase()) {
        socket.emit(EVENTS.GAME_READY, {});
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [socket, status, startKey]);
}
