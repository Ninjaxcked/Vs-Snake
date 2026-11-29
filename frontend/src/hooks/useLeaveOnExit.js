import { useEffect, useRef } from 'react';
import { request } from '../session/SessionContext.jsx';
import { EVENTS } from '../protocol/events.js';

/**
 * Objetivo: avisar al servidor que el jugador salió de la partida cuando deja la pantalla.
 * Entradas: socket (socket de la sesión), code (código de la partida),
 *           inGame (ref: true mientras el jugador sigue en la partida en el servidor).
 * Salidas: ninguna.
 * Restricciones: se espera un instante antes de enviarlo porque React.StrictMode (en desarrollo)
 *                desmonta y vuelve a montar el componente. Sin conexión no se envía: el servidor
 *                ya se enteró por la desconexión.
 */
export default function useLeaveOnExit(socket, code, inGame) {
  const pendingLeave = useRef(null);

  useEffect(() => {
    clearTimeout(pendingLeave.current);
    return () => {
      pendingLeave.current = setTimeout(() => {
        if (socket?.connected && inGame.current) {
          inGame.current = false;
          request(socket, EVENTS.LOBBY_LEAVE, { code });
        }
      }, 0);
    };
  }, [socket, code, inGame]);
}
