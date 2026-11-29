import { useEffect, useState } from 'react';

/** Cuánto esperar antes de explicar la demora (ms). */
export const SLOW_CONNECTION_MS = 4000;

/**
 * Objetivo: avisar que se está conectando con el servidor y, si tarda, explicar por qué.
 * Entradas: className (clases CSS del aviso).
 * Salidas: aviso de conexión.
 * Restricciones: mostrarlo solo mientras no hay conexión. El plan gratis de Render apaga el
 *                servidor cuando no se usa, y tarda cerca de un minuto en volver a arrancar.
 */
export default function ConnectingMessage({ className }) {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_CONNECTION_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className={className} role="status">
      <p className="connecting-line">Conectando con el servidor…</p>
      {slow && (
        <p className="connecting-line">
          El servidor puede estar arrancando. Esto puede tardar cerca de un minuto; no cierres la página.
        </p>
      )}
    </div>
  );
}
