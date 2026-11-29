/**
 * Pruebas de B6: la pantalla del tablero contra el servidor real de Socket.IO del backend.
 * Una partida de prueba creada por un cliente se ve igual en un segundo cliente.
 */
import { createRequire } from 'node:module';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { io } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import App, { ROUTER_FUTURE } from '../App.jsx';
import { NICKNAME_STORAGE_KEY, SessionProvider } from '../session/SessionContext.jsx';

const require = createRequire(import.meta.url);
const { startSocketTestServer, request, nextEvent } = require('../../../backend/test-utils/server.js');
const backendConfig = require('../../../backend/config/config.json');

const [RED, BLUE] = backendConfig.colorPalette;
let server;
let drawn;

beforeEach(() => {
  // jsdom no dibuja: se reemplaza getContext por un contexto que anota los colores usados.
  drawn = [];
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    setTransform: () => {},
    fillRect() { drawn.push(this.fillStyle); },
    beginPath: () => {}, moveTo: () => {}, lineTo: () => {}, stroke: () => {}, arc: () => {}, fill: () => {}
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
});

afterEach(async () => {
  vi.restoreAllMocks();
  if (server) await server.close();
  server = null;
});

/**
 * Objetivo: levantar el servidor y montar la app con el nickname 'ana' ya iniciado.
 * Entradas: path (ruta inicial).
 * Salidas: promesa que termina cuando la app está montada.
 * Restricciones: ninguna.
 */
async function renderApp(path) {
  server = await startSocketTestServer({ devRoutes: true });
  sessionStorage.setItem(NICKNAME_STORAGE_KEY, 'ana');
  const createSocket = () => io(server.url, { transports: ['websocket'], forceNew: true });
  render(
    <MemoryRouter initialEntries={[path]} future={ROUTER_FUTURE}>
      <SessionProvider createSocket={createSocket}>
        <App />
      </SessionProvider>
    </MemoryRouter>
  );
}

describe('pantalla del tablero (B6)', () => {
  test('crear una partida de prueba dibuja el tablero con las serpientes de cada color', async () => {
    await renderApp('/dev/tablero');
    await userEvent.click(await screen.findByRole('button', { name: 'Crear partida de prueba' }));

    const board = await screen.findByRole('img', { name: /Tablero de 22 por 22 casillas con 2 serpientes/ });
    expect(board.tagName).toBe('CANVAS');
    await waitFor(() => {
      expect(drawn).toContain(RED);
      expect(drawn).toContain(BLUE);
    });
    expect(await screen.findByRole('status')).toHaveTextContent(/Partida [A-Z0-9]{6} · playing/);
  });

  test('el tablero se redibuja con cada game:state que llega', async () => {
    await renderApp('/dev/tablero');
    await userEvent.click(await screen.findByRole('button', { name: 'Crear partida de prueba' }));
    await screen.findByRole('img', { name: /Tablero/ });

    await waitFor(() => {
      const status = screen.getByRole('status').textContent;
      expect(Number(/tick (\d+)/.exec(status)?.[1])).toBeGreaterThanOrEqual(2);
    }, { timeout: 3000 });
  });

  test('otro cliente ve la misma partida y recibe el mismo estado', async () => {
    await renderApp('/dev/tablero');
    await userEvent.click(await screen.findByRole('button', { name: 'Crear partida de prueba' }));
    const status = await screen.findByRole('status');
    const code = /Partida ([A-Z0-9]{6})/.exec(status.textContent)[1];

    const other = await server.connect();
    const watched = await request(other, 'dev:watchGame', { code });
    expect(watched.ok).toBe(true);
    const next = await nextEvent(other, 'game:state');

    expect(next.code).toBe(code);
    expect(next.board).toEqual({ width: 22, height: 22 });
    expect(next.players.map((p) => p.nickname)).toEqual(['ana', 'bot2']);
    expect(next.players.map((p) => p.color)).toEqual([RED, BLUE]);
  });

  test('abrir una partida por el enlace con el código la muestra', async () => {
    await renderApp('/dev/tablero');
    const creator = await server.connect();
    const created = await request(creator, 'dev:createGame', { players: 3 });

    await userEvent.type(await screen.findByLabelText('Ver una partida por su código'), created.code.toLowerCase());
    await userEvent.click(screen.getByRole('button', { name: 'Ver partida' }));

    expect(await screen.findByRole('img', { name: /Tablero de 33 por 33 casillas con 3 serpientes/ })).toBeInTheDocument();
  });

  test('un código que no existe muestra el error', async () => {
    await renderApp('/dev/tablero/ZZZZZZ');
    expect(await screen.findByRole('alert')).toHaveTextContent('La partida no existe o ya terminó');
    expect(screen.queryByRole('img', { name: /Tablero/ })).not.toBeInTheDocument();
  });
});
