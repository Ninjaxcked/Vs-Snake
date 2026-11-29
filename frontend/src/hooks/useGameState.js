import { useCallback, useEffect, useState } from 'react';
import { EVENTS } from '../protocol/events.js';

/**
 * Objetivo: escuchar game:state, game:countdown, game:start y game:over de una partida.
 * Entradas: socket (socket de la sesión), code (código de la partida, o null para no escuchar).
 * Salidas: { state (último GameState o null), result (GameResult al terminar o null),
 *          countdown (segundos de la cuenta regresiva, o null si no está corriendo),
 *          acceptState (función para guardar un estado recibido por otra vía, como el ack) }.
 * Restricciones: ignora los mensajes de otras partidas. Un estado más viejo (tick menor) nunca
 *                reemplaza a uno más nuevo, por si el ack llega después de un game:state.
 */
export default function useGameState(socket, code) {
  const [state, setState] = useState(null);
  const [result, setResult] = useState(null);
  const [countdown, setCountdown] = useState(null);

  const acceptState = useCallback((next) => {
    setState((current) => (current && current.tick > next.tick ? current : next));
  }, []);

  useEffect(() => {
    setState(null);
    setResult(null);
    setCountdown(null);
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

    /**
     * Objetivo: mostrar los segundos que faltan para empezar.
     * Entradas: { secondsLeft }.
     * Salidas: ninguna.
     * Restricciones: el servidor controla la cuenta regresiva.
     */
    const handleCountdown = ({ secondsLeft }) => setCountdown(secondsLeft);

    /**
     * Objetivo: quitar la cuenta regresiva cuando empieza la partida.
     * Entradas: ninguna.
     * Salidas: ninguna.
     * Restricciones: ninguna.
     */
    const handleStart = () => setCountdown(null);

    socket.on(EVENTS.GAME_STATE, handleState);
    socket.on(EVENTS.GAME_COUNTDOWN, handleCountdown);
    socket.on(EVENTS.GAME_START, handleStart);
    socket.on(EVENTS.GAME_OVER, handleOver);
    return () => {
      socket.off(EVENTS.GAME_STATE, handleState);
      socket.off(EVENTS.GAME_COUNTDOWN, handleCountdown);
      socket.off(EVENTS.GAME_START, handleStart);
      socket.off(EVENTS.GAME_OVER, handleOver);
    };
  }, [socket, code, acceptState]);

  return { state, result, countdown, acceptState };
}
