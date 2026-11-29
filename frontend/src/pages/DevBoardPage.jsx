import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { request, useSession } from '../session/SessionContext.jsx';
import { DEV_EVENTS } from '../protocol/devEvents.js';
import useGameState from '../hooks/useGameState.js';
import BoardCanvas from '../components/BoardCanvas.jsx';

/**
 * Objetivo: pantalla de PRUEBA para ver el tablero sin pasar por el lobby (B6). A7 la elimina.
 * Entradas: ruta /dev/tablero o /dev/tablero/:code (usa la sesión y los eventos dev:*).
 * Salidas: botones para crear una partida de prueba o mirar una existente por su código, el tablero
 *          dibujado en un <canvas> y una línea con el estado de la partida.
 * Restricciones: requiere sesión (ruta protegida). Solo se registra en modo desarrollo (ver App.jsx).
 *                Para ver lo mismo en 2 navegadores, abrir el enlace con el código en el segundo.
 */
export default function DevBoardPage() {
  const { code: codeParam } = useParams();
  const code = codeParam ? codeParam.toUpperCase() : null;
  const navigate = useNavigate();
  const { socket } = useSession();
  const { state, result, acceptState } = useGameState(socket, code);

  const [players, setPlayers] = useState(2);
  const [codeInput, setCodeInput] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Al abrir una partida por su código, el socket entra a su room y recibe el estado actual.
  useEffect(() => {
    if (!socket || !code) return undefined;
    let active = true;
    request(socket, DEV_EVENTS.WATCH_GAME, { code }).then((res) => {
      if (!active) return;
      if (res.ok) {
        setError('');
        acceptState(res.state);
      } else {
        setError(res.error?.message || 'No se pudo ver la partida');
      }
    });
    return () => {
      active = false;
    };
  }, [socket, code, acceptState]);

  /**
   * Objetivo: crear una partida de prueba y abrirla.
   * Entradas: ninguna.
   * Salidas: ninguna; navega a /dev/tablero/:code o muestra el error del servidor.
   * Restricciones: requiere socket.
   */
  const handleCreate = async () => {
    setBusy(true);
    setError('');
    const res = await request(socket, DEV_EVENTS.CREATE_GAME, { players });
    setBusy(false);
    if (res.ok) {
      navigate(`/dev/tablero/${res.code}`);
    } else {
      setError(res.error?.message || 'No se pudo crear la partida de prueba');
    }
  };

  /**
   * Objetivo: abrir una partida existente por su código.
   * Entradas: event (submit del formulario).
   * Salidas: ninguna; navega a /dev/tablero/:code.
   * Restricciones: ignora un código vacío.
   */
  const handleWatch = (event) => {
    event.preventDefault();
    const typed = codeInput.trim().toUpperCase();
    if (typed) navigate(`/dev/tablero/${typed}`);
  };

  return (
    <main className="card card-wide">
      <h1>Tablero (prueba de desarrollo)</h1>
      <p className="hint">Pantalla temporal: se elimina cuando el lobby arranca las partidas (A7).</p>

      <div className="menu">
        <label className="field-label" htmlFor="dev-players">Serpientes de la partida de prueba</label>
        <select id="dev-players" value={players} onChange={(e) => setPlayers(Number(e.target.value))}>
          {[2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
        <button type="button" onClick={handleCreate} disabled={busy}>
          {busy ? 'Creando…' : 'Crear partida de prueba'}
        </button>
      </div>

      <form className="join-form" onSubmit={handleWatch}>
        <label className="field-label" htmlFor="dev-code">Ver una partida por su código</label>
        <input
          id="dev-code"
          value={codeInput}
          onChange={(e) => setCodeInput(e.target.value)}
          maxLength={6}
          autoComplete="off"
        />
        <button type="submit" className="button-secondary" disabled={!codeInput.trim()}>Ver partida</button>
      </form>

      {error && <p className="hint hint-error" role="alert">{error}</p>}

      {code && (
        <p className="hint" role="status">
          Partida {code}
          {state && ` · ${state.status} · tick ${state.tick}`}
          {state?.timeLeftSeconds != null && ` · quedan ${state.timeLeftSeconds} s`}
        </p>
      )}
      {code && !state && !error && <p className="status">Conectando con la partida…</p>}

      <BoardCanvas state={state} />

      {result && (
        <p className="hint" role="status">
          Partida terminada. {result.isDraw ? 'Empate entre' : 'Ganador:'} {result.winners.join(', ')}.
        </p>
      )}

      <Link className="back-link" to="/">Volver al menú</Link>
    </main>
  );
}
