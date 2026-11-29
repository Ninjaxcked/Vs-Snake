import { Link } from 'react-router-dom';
import { formatMode, formatTheme } from '../lobby/format.js';
import { resultTitle } from '../game/messages.js';

/**
 * Objetivo: pantalla de fin de partida con las estadísticas de todos los jugadores.
 * Entradas: result (GameResult de game:over o de GET /api/games/:id/stats),
 *           nickname (jugador de esta pestaña).
 * Salidas: ganador o empate, código, temática, tipo y la tabla ordenada por largo final.
 * Restricciones: muestra los jugadores en el orden en que los envía el servidor.
 */
export default function GameResult({ result, nickname }) {
  return (
    <main className="card card-result">
      <p className="muted result-kicker">Partida terminada</p>
      <h1>{resultTitle(result, nickname)}</h1>

      <dl className="game-info">
        <dt>Código</dt><dd>{result.code}</dd>
        <dt>Temática</dt><dd>{formatTheme(result.theme)}</dd>
        <dt>Tipo</dt><dd>{formatMode(result.mode)}</dd>
      </dl>

      <div className="table-scroll">
        <table className="stats-table">
          <caption className="sr-only">Estadísticas de la partida</caption>
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">Jugador</th>
              <th scope="col">Largo</th>
              <th scope="col">Comida</th>
              <th scope="col">Veneno</th>
              <th scope="col">Choques</th>
            </tr>
          </thead>
          <tbody>
            {result.players.map((player) => (
              <tr
                key={player.nickname}
                className={result.winners.includes(player.nickname) ? 'row-winner' : undefined}
              >
                <td>{player.position}</td>
                <th scope="row">
                  <span className="player-chip">
                    <span className="dot" style={{ background: player.color }} aria-hidden="true" />
                    {player.nickname}
                    {player.nickname === nickname && <span className="tag">tú</span>}
                  </span>
                </th>
                <td>{player.length}</td>
                <td>{player.foodEaten}</td>
                <td>{player.poisonEaten}</td>
                <td>{player.collisions}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="menu result-actions">
        <Link className="button" to="/">Volver al menú</Link>
        <Link className="button button-secondary" to="/ranking">Ver ranking</Link>
      </div>
    </main>
  );
}
