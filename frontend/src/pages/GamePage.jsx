import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { request, useSession } from '../session/SessionContext.jsx';
import { EVENTS, ERROR_CODES } from '../protocol/events.js';
import { fetchGameStats } from '../api.js';
import useGameState from '../hooks/useGameState.js';
import useGameKeys from '../hooks/useGameKeys.js';
import useLeaveOnExit from '../hooks/useLeaveOnExit.js';
import useServerConfig from '../hooks/useServerConfig.js';
import BoardCanvas from '../components/BoardCanvas.jsx';
import GameHud from '../components/GameHud.jsx';
import GameResult from '../components/GameResult.jsx';

/** Tecla para estar listo mientras carga la configuración del servidor. */
const DEFAULT_START_KEY = 'u';

/**
 * Objetivo: entrar a una partida y, si ya terminó, buscar su resultado guardado.
 * Entradas: socket (socket de la sesión), code (código de la partida).
 * Salidas: promesa con { state }, { result } o { error (texto) }.
 * Restricciones: nunca rechaza la promesa.
 */
async function enterGame(socket, code) {
  const res = await request(socket, EVENTS.GAME_ENTER, { code });
  if (res.ok) return { state: res.state };
  if (res.error?.code === ERROR_CODES.GAME_NOT_FOUND) {
    try {
      return { result: await fetchGameStats(code) };
    } catch {
      // No hay resultado guardado: se muestra el error de game:enter.
    }
  }
  return { error: res.error?.message || 'No se pudo entrar a la partida' };
}

/**
 * Objetivo: mensaje sobre el tablero antes de que empiece la partida.
 * Entradas: state (GameState), countdown (segundos o null), nickname, startKey.
 * Salidas: instrucción de la tecla, espera de los demás o cuenta regresiva; nada si ya empezó.
 * Restricciones: la cuenta regresiva la controla el servidor.
 */
function StartOverlay({ state, countdown, nickname, startKey }) {
  if (state.status === 'countdown') {
    return (
      <div className="board-overlay" role="alert">
        <span>Prepárate</span>
        {countdown !== null && <strong className="countdown">{countdown}</strong>}
      </div>
    );
  }
  if (state.status !== 'waiting') return null;

  const me = state.players.find((player) => player.nickname === nickname);
  const connected = state.players.filter((player) => player.connected);
  const ready = connected.filter((player) => player.ready).length;
  return (
    <div className="board-overlay" role="status">
      {me?.ready
        ? <span>Listo. Esperando a los demás…</span>
        : <span>Presiona <kbd>{startKey}</kbd> para empezar</span>}
      <span className="hint">{ready} de {connected.length} listos</span>
    </div>
  );
}

/**
 * Objetivo: pantalla del juego: tablero, información de la partida y, al terminar, el resultado.
 * Entradas: ruta /juego/:code.
 * Salidas: el tablero con la información del juego, la pantalla de fin, o un error con salida al menú.
 * Restricciones: requiere sesión y pertenecer a la partida. Al recargar o reconectarse vuelve a
 *                entrar sola. Al salir de la pantalla, el jugador sale de la partida.
 */
export default function GamePage() {
  const { code: codeParam } = useParams();
  const code = codeParam.toUpperCase();
  const navigate = useNavigate();
  const { socket, nickname } = useSession();
  const { config } = useServerConfig();
  const { state, result: liveResult, countdown, acceptState } = useGameState(socket, code);
  const [savedResult, setSavedResult] = useState(null);
  const [error, setError] = useState('');
  const inGame = useRef(false); // el jugador sigue en la partida en el servidor

  const startKey = config?.startKey ?? DEFAULT_START_KEY;
  const result = liveResult ?? savedResult;

  useGameKeys(socket, result ? null : state?.status, startKey);
  useLeaveOnExit(socket, code, inGame);

  useEffect(() => {
    if (!socket) return undefined;
    let active = true;
    setError('');
    setSavedResult(null);
    inGame.current = true;
    enterGame(socket, code).then((entered) => {
      if (!active) return;
      if (entered.state) {
        acceptState(entered.state);
        return;
      }
      inGame.current = false;
      if (entered.result) setSavedResult(entered.result);
      else setError(entered.error);
    });
    return () => {
      active = false;
    };
  }, [socket, code, acceptState]);

  useEffect(() => {
    if (liveResult) inGame.current = false;
  }, [liveResult]);

  if (result) {
    return (
      <div className="game-layout">
        <GameResult result={result} nickname={nickname} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="game-layout">
        <main className="card">
          <h1>No se pudo entrar</h1>
          <p role="alert">{error}</p>
          <Link className="button" to="/">Volver al menú</Link>
        </main>
      </div>
    );
  }

  if (!state) {
    return <div className="game-layout"><p className="status">Cargando la partida…</p></div>;
  }

  return (
    <div className="game-layout">
      <main className="game-screen">
        <h1 className="sr-only">Partida {code}</h1>
        <div className="board-area">
          <BoardCanvas state={state} />
          <StartOverlay state={state} countdown={countdown} nickname={nickname} startKey={startKey} />
        </div>
        <aside className="game-side">
          <GameHud state={state} nickname={nickname} />
          <p className="hint">Mueve tu serpiente con las flechas del teclado.</p>
          <button type="button" className="button-secondary" onClick={() => navigate('/', { replace: true })}>
            Salir de la partida
          </button>
        </aside>
      </main>
    </div>
  );
}
