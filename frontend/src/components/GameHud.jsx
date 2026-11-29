import { formatSeconds } from '../hooks/useCountdown.js';
import { formatMode, formatTheme } from '../lobby/format.js';
import { noticesFor, playerStatus } from '../game/messages.js';

/**
 * Objetivo: mostrar la información de la partida junto al tablero.
 * Entradas: state (GameState), nickname (jugador de esta pestaña).
 * Salidas: cronómetro o largo objetivo, avisos del jugador y tabla de jugadores con su color,
 *          largo, comida, veneno y choques.
 * Restricciones: todos los datos vienen del servidor (game:state); aquí no se calcula nada del juego.
 */
export default function GameHud({ state, nickname }) {
  const me = state.players.find((player) => player.nickname === nickname);
  const notices = me && state.status === 'playing' ? noticesFor(me, state.tick) : [];

  return (
    <section className="game-hud" aria-label="Información de la partida">
      {state.mode.type === 'time' ? (
        <p className="hud-goal">
          Tiempo <strong role="timer" aria-live="off">{formatSeconds(state.timeLeftSeconds)}</strong>
        </p>
      ) : (
        <p className="hud-goal">Largo objetivo <strong>{state.mode.value}</strong></p>
      )}
      <p className="hint">Partida {state.code} · {formatTheme(state.theme)} · {formatMode(state.mode)}</p>

      <div className="notices" role="status">
        {notices.map(({ kind, text }) => (
          <p key={kind} className={`notice notice-${kind}`}>{text}</p>
        ))}
      </div>

      <div className="table-scroll">
        <table className="stats-table">
          <caption className="sr-only">Jugadores</caption>
          <thead>
            <tr>
              <th scope="col">Jugador</th>
              <th scope="col">Largo</th>
              <th scope="col">Comida</th>
              <th scope="col">Veneno</th>
              <th scope="col">Choques</th>
            </tr>
          </thead>
          <tbody>
            {state.players.map((player) => {
              const status = playerStatus(player, state.status);
              return (
                <tr key={player.nickname} className={player.connected ? undefined : 'muted'}>
                  <th scope="row">
                    <span className="player-chip">
                      <span className="dot" style={{ background: player.color }} aria-hidden="true" />
                      {player.nickname}
                      {player.nickname === nickname && <span className="tag">tú</span>}
                    </span>
                    {status && <span className="player-status">{status}</span>}
                  </th>
                  <td>{player.length}</td>
                  <td>{player.foodEaten}</td>
                  <td>{player.poisonEaten}</td>
                  <td>{player.collisions}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
