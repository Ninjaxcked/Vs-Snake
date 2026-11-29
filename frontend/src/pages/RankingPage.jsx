import { Link } from 'react-router-dom';
import { fetchRanking } from '../api.js';
import useFetch from '../hooks/useFetch.js';
import { formatModeShort, formatTheme } from '../lobby/format.js';

/**
 * Objetivo: mostrar el historial de ganadores de todas las partidas jugadas.
 * Entradas: ninguna (GET /api/ranking).
 * Salidas: tabla con ganador, largo, temática, tipo y código, de la partida más reciente a la más
 *          antigua. En un empate aparecen todos los ganadores. El código abre las estadísticas.
 * Restricciones: requiere sesión (ver RequireSession).
 */
export default function RankingPage() {
  const { data: ranking, loading, error, retry } = useFetch(fetchRanking);

  return (
    <main className="card card-ranking">
      <h1>Ranking</h1>

      {loading && !ranking && <p className="status">Cargando el ranking…</p>}
      {error && <p className="hint hint-error" role="alert">No se pudo cargar el ranking.</p>}
      {ranking?.length === 0 && <p className="muted">Todavía no hay partidas terminadas.</p>}

      {ranking?.length > 0 && (
        <div className="table-scroll ranking-scroll">
          <table className="stats-table ranking-table">
            <caption className="sr-only">Historial de ganadores</caption>
            <thead>
              <tr>
                <th scope="col">Ganador</th>
                <th scope="col">Largo</th>
                <th scope="col">Temática</th>
                <th scope="col">Tipo</th>
                <th scope="col">Código</th>
              </tr>
            </thead>
            <tbody>
              {ranking.map((game) => (
                <tr key={game.code}>
                  <th scope="row">
                    <span className="ranking-winners">
                      {game.winners.map((winner) => (
                        <span key={winner.nickname} className="player-chip">
                          <span className="dot" style={{ background: winner.color }} aria-hidden="true" />
                          {winner.nickname}
                        </span>
                      ))}
                      {game.isDraw && <span className="tag">empate</span>}
                    </span>
                  </th>
                  {/* Los ganadores de un empate tienen el mismo largo. */}
                  <td>{game.winners[0]?.length}</td>
                  <td>{formatTheme(game.theme)}</td>
                  <td>{formatModeShort(game.mode)}</td>
                  <td><Link to={`/juego/${game.code}`}>{game.code}</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="menu result-actions">
        <button type="button" onClick={retry} disabled={loading}>
          {error ? 'Reintentar' : 'Actualizar'}
        </button>
        <Link className="button button-secondary" to="/">Volver al menú</Link>
      </div>
    </main>
  );
}
