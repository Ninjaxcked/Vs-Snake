import { useCallback, useEffect, useState } from 'react';
import { EVENTS } from '../protocol/events.js';

/**
 * Objetivo: escuchar game:state y game:over de una partida.
 * Entradas: socket (socket de la sesión), code (código de la partida, o null para no escuchar).
 * Salidas: { state (último GameState o null), result (GameResult al terminar o null),
 *          acceptState (función para guardar un estado recibido por otra vía, como el ack) }.
 * Restricciones: ignora los mensajes de otras partidas. Un estado más viejo (tick menor) nunca
 *                reemplaza a uno más nuevo, por si el ack llega después de un game:state.
 */
export default function useGameState(socket, code) {
  const [state, setState] = useState(null);
  const [result, setResult] = useState(null);

  const acceptState = useCallback((next) => {
    setState((current) => (current && current.tick > next.tick ? current : next));
  }, []);

  useEffect(() => {
    setState(null);
    setResult(null);
    if (!socket || !code) return undefined;

    /**
     * Objetivo: guardar el estado que llega en cada tick.
     * Entradas: next (GameState).
     * Salidas: ninguna.
     * Restricciones: ignora otras partidas.
     */
    const handleState = (next) => {
      if (next?.code === code) acceptState(next);
    };

    /**
     * Objetivo: guardar el resultado al terminar la partida.
     * Entradas: finished (GameResult).
     * Salidas: ninguna.
     * Restricciones: ignora otras partidas.
     */
    const handleOver = (finished) => {
      if (finished?.code === code) setResult(finished);
    };

    socket.on(EVENTS.GAME_STATE, handleState);
    socket.on(EVENTS.GAME_OVER, handleOver);
    return () => {
      socket.off(EVENTS.GAME_STATE, handleState);
      socket.off(EVENTS.GAME_OVER, handleOver);
    };
  }, [socket, code, acceptState]);

  return { state, result, acceptState };
}
