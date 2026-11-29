/**
 * Pruebas del ranking (A9) contra la API real del backend, con una base SQLite en memoria.
 */
import { createRequire } from 'node:module';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { io } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import App, { ROUTER_FUTURE } from '../App.jsx';
import { SERVER_URL } from '../config.js';
import { NICKNAME_STORAGE_KEY, SessionProvider } from '../session/SessionContext.jsx';

const require = createRequire(import.meta.url);
const { startSocketTestServer, startTestServer } = require('../../../backend/test-utils/server.js');
const { createApp } = require('../../../backend/src/app.js');
const { GameRepository } = require('../../../backend/src/repositories/GameRepository.js');

let repository;
let api;
let sockets;
let apiDown;

beforeEach(async () => {
  repository = new GameRepository(':memory:');
  api = await startTestServer(createApp({ repository }));
  sockets = await startSocketTestServer({ repository });
  apiDown = false;
  const realFetch = globalThis.fetch;
  vi.stubGlobal('fetch', (url) => (
    apiDown ? Promise.reject(new Error('sin red')) : realFetch(url.replace(SERVER_URL, api.baseUrl))
  ));
  sessionStorage.setItem(NICKNAME_STORAGE_KEY, 'zoe');
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await sockets.close();
  await api.close();
  repository.close();
});

/**
 * Objetivo: guardar una partida terminada.
 * Entradas: code, winners (nicknames), options ({ theme, mode, length, endedAt }).
 * Salidas: ninguna.
 * Restricciones: agrega un jugador 'perdedor' que nunca gana.
 */
function saveGame(code, winners, {
  theme = 'standard', mode = { type: 'time', value: 2 }, length = 7, endedAt = '2026-11-28T20:00:00.000Z'
} = {}) {
  const stats = { foodEaten: 3, poisonEaten: 0, collisions: 0 };
  repository.saveResult({
    code, theme, mode, isDraw: winners.length > 1, winners,
    players: [
      ...winners.map((nickname) => ({ position: 1, nickname, color: '#e53935', length, ...stats })),
      { position: winners.length + 1, nickname: 'perdedor', color: '#1e88e5', length: 1, ...stats }
    ],
    startedAt: '2026-11-28T19:00:00.000Z', endedAt
  });
}

/**
 * Objetivo: abrir el ranking con la sesión de 'zoe'.
 * Entradas: ninguna.
 * Salidas: ninguna.
 * Restricciones: ninguna.
 */
function renderRanking() {
  const createSocket = () => io(sockets.url, { transports: ['websocket'], forceNew: true });
  render(
    <MemoryRouter initialEntries={['/ranking']} future={ROUTER_FUTURE}>
      <SessionProvider createSocket={createSocket}>
        <App />
      </SessionProvider>
    </MemoryRouter>
  );
}

/**
 * Objetivo: leer la tabla del ranking.
 * Entradas: ninguna.
 * Salidas: promesa con una fila por partida; cada fila es un arreglo con los textos de sus celdas.
 * Restricciones: debe haber al menos una partida.
 */
async function readRows() {
  const table = await screen.findByRole('table', { name: 'Historial de ganadores' });
  return within(table).getAllByRole('row').slice(1)
    .map((row) => [...row.children].map((cell) => cell.textContent));
}

describe('ranking', () => {
  test('muestra ganador, largo, temática, tipo y código de todas las partidas, la más reciente primero', async () => {
    saveGame('AAA111', ['ana'], { endedAt: '2026-11-28T10:00:00.000Z' });
    saveGame('BBB222', ['beto'], {
      theme: 'fruitMix', mode: { type: 'length', value: 15 }, length: 15, endedAt: '2026-11-28T12:00:00.000Z'
    });
    renderRanking();
    expect(await readRows()).toEqual([
      ['beto', '15', 'Fruit Mix', 'Largo (15)', 'BBB222'],
      ['ana', '7', 'Estándar', 'Tiempo (2 min)', 'AAA111']
    ]);
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent))
      .toEqual(['Ganador', 'Largo', 'Temática', 'Tipo', 'Código']);
    expect(screen.queryByText('perdedor')).not.toBeInTheDocument();
  });

  test('en un empate aparecen todos los ganadores', async () => {
    saveGame('DRAW11', ['ana', 'beto', 'carla']);
    renderRanking();
    const [[winners]] = await readRows();
    expect(winners).toBe('anabetocarlaempate');
  });

  test('el código abre las estadísticas de esa partida', async () => {
    saveGame('AAA111', ['ana']);
    renderRanking();
    await userEvent.click(await screen.findByRole('link', { name: 'AAA111' }));
    expect(await screen.findByRole('heading', { name: 'Ganó ana' })).toBeInTheDocument();
    expect(screen.getByText('perdedor')).toBeInTheDocument();
  });

  test('sin partidas lo dice, y "Actualizar" trae las nuevas', async () => {
    renderRanking();
    expect(await screen.findByText('Todavía no hay partidas terminadas.')).toBeInTheDocument();
    saveGame('NEW333', ['ana']);
    await userEvent.click(screen.getByRole('button', { name: 'Actualizar' }));
    expect((await readRows())[0][4]).toBe('NEW333');
  });

  test('si la API falla, avisa y se puede reintentar', async () => {
    saveGame('AAA111', ['ana']);
    apiDown = true;
    renderRanking();
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cargar el ranking.');
    apiDown = false;
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect((await readRows())[0][0]).toBe('ana');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
