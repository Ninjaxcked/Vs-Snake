/**
 * Pruebas de la partida completa (A7, B6, B7 y B8) contra el servidor real de Socket.IO del backend:
 * 'ana' juega desde la interfaz y 'beto' desde otro cliente.
 */
import { createRequire } from 'node:module';
import { StrictMode } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { io } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import App, { ROUTER_FUTURE } from '../App.jsx';
import { NICKNAME_STORAGE_KEY, SessionProvider } from '../session/SessionContext.jsx';

const require = createRequire(import.meta.url);
const { startSocketTestServer, request } = require('../../../backend/test-utils/server.js');
const backendConfig = require('../../../backend/config/config.json');

const [RED, BLUE] = backendConfig.colorPalette;

/** Cuenta regresiva corta y sin veneno al azar, para controlar lo que pasa en cada prueba. */
const config = {
  ...backendConfig,
  lobby: { ...backendConfig.lobby, startCountdownSeconds: 1 },
  poison: { ...backendConfig.poison, spawnIntervalSeconds: 10000, relocateIntervalSeconds: 10000 }
};

/** Lo que devolvería GET /api/config (ver backend/src/routes/api.js). */
const PUBLIC_CONFIG = {
  themes: config.themes,
  colorPalette: config.colorPalette,
  minPlayers: config.lobby.minPlayers,
  maxPlayers: config.lobby.maxPlayers,
  gameExpirationSeconds: config.lobby.gameExpirationSeconds,
  startKey: config.lobby.startKey,
  startCountdownSeconds: config.lobby.startCountdownSeconds,
  gameModes: config.gameModes
};

let server;
let beto;
let drawn;
let anaSocket;

beforeEach(async () => {
  // jsdom no dibuja: se reemplaza getContext por un contexto que anota los colores usados.
  drawn = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    fillStyle: '',
    setTransform: () => {},
    fillRect() { drawn.push(this.fillStyle); },
    beginPath: () => {}, moveTo: () => {}, lineTo: () => {}, stroke: () => {}, arc: () => {}, fill: () => {}
  });
  server = await startSocketTestServer({ config });
  // API simulada: la configuración y los resultados guardados en el servidor de la prueba.
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    const code = /\/games\/(\w+)\/stats$/.exec(url)?.[1];
    const body = code ? server.deps.repository.getGameStats(code) : PUBLIC_CONFIG;
    return { ok: Boolean(body), status: body ? 200 : 404, json: async () => body };
  }));
  beto = await server.connect();
  await request(beto, 'auth:login', { nickname: 'beto' });
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await server.close();
});

/**
 * Objetivo: montar la app con el nickname 'ana' ya iniciado.
 * Entradas: path (ruta inicial), options.strict (envolver en React.StrictMode).
 * Salidas: lo que devuelve render().
 * Restricciones: ninguna.
 */
function renderApp(path, { strict = false } = {}) {
  sessionStorage.setItem(NICKNAME_STORAGE_KEY, 'ana');
  const createSocket = () => {
    anaSocket = io(server.url, { transports: ['websocket'], forceNew: true, reconnectionDelay: 50 });
    return anaSocket;
  };
  const app = (
    <MemoryRouter initialEntries={[path]} future={ROUTER_FUTURE}>
      <SessionProvider createSocket={createSocket}>
        <App />
      </SessionProvider>
    </MemoryRouter>
  );
  return render(strict ? <StrictMode>{app}</StrictMode> : app);
}

/**
 * Objetivo: beto crea una partida, ana se une desde la interfaz y la sala queda completa.
 * Entradas: mode (tipo de partida), options ({ theme } y las de renderApp).
 * Salidas: promesa con el código de la partida.
 * Restricciones: ninguna.
 */
async function fillRoom(mode, { theme = 'standard', ...options } = {}) {
  const { game } = await request(beto, 'lobby:create', { mode, theme, maxPlayers: 2, color: RED });
  renderApp('/unirse', options);
  await userEvent.click(await screen.findByRole('button', { name: new RegExp(game.code) }));
  await userEvent.click(screen.getByRole('button', { name: 'Unirse' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Entrar' })).toBeEnabled());
  return game.code;
}

/**
 * Objetivo: llevar la partida hasta que empieza, como lo harían los jugadores.
 * Entradas: mode, options (ver fillRoom).
 * Salidas: promesa con el Game del servidor, ya en 'playing'.
 * Restricciones: ninguna.
 */
async function startGame(mode, options) {
  const code = await fillRoom(mode, options);
  await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
  await screen.findByText(/para empezar/);
  await request(beto, 'game:enter', { code });
  beto.emit('game:ready', {});
  fireEvent.keyDown(window, { key: 'u' });
  const game = server.deps.games.get(code);
  await waitFor(() => expect(game.status).toBe('playing'), { timeout: 3000 });
  await waitFor(() => expect(screen.queryByText('Prepárate')).not.toBeInTheDocument());
  return game;
}

/**
 * Objetivo: leer la fila de un jugador en la tabla de la pantalla.
 * Entradas: nickname.
 * Salidas: arreglo con los textos de las celdas (sin el encabezado de la fila).
 * Restricciones: la tabla debe estar en pantalla.
 */
function rowValues(nickname) {
  const row = screen.getByRole('rowheader', { name: new RegExp(nickname) }).closest('tr');
  return within(row).getAllByRole('cell').map((cell) => cell.textContent);
}

/**
 * Objetivo: dejar quieta una serpiente del servidor en una posición y con un largo.
 * Entradas: game (Game), nickname, length, y (fila).
 * Salidas: la Snake.
 * Restricciones: ninguna.
 */
function park(game, nickname, length, y) {
  const snake = game.map.snakes.get(nickname);
  snake.body = Array.from({ length }, (_, i) => ({ x: 5 + i, y }));
  snake.resetMovement();
  return snake;
}

describe('del lobby al juego (A7)', () => {
  test('Entrar abre el tablero; la cuenta regresiva empieza cuando todos presionan u', async () => {
    const code = await fillRoom({ type: 'time', value: 2 });
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByRole('img', { name: /Tablero de 22 por 22 casillas con 2 serpientes/ }))
      .toBeInTheDocument();
    expect(drawn).toEqual(expect.arrayContaining([RED, BLUE]));
    expect(screen.getByText('0 de 2 listos')).toBeInTheDocument();
    expect(screen.getByText('Sin entrar')).toBeInTheDocument();

    // Las flechas no empiezan la partida ni mueven nada.
    fireEvent.keyDown(window, { key: 'ArrowUp' });
    fireEvent.keyDown(window, { key: 'U' });
    expect(await screen.findByText(/Esperando a los demás/)).toBeInTheDocument();
    expect(server.deps.games.get(code).status).toBe('waiting');

    await request(beto, 'game:enter', { code });
    beto.emit('game:ready', {});
    expect(await screen.findByText('Prepárate')).toBeInTheDocument();
    expect(await screen.findByText('1', { selector: '.countdown' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Prepárate')).not.toBeInTheDocument(), { timeout: 3000 });
    expect(server.deps.games.get(code).status).toBe('playing');
  });

  test('en la sala, si otro ya entró, avisa y deja de mostrar la expiración', async () => {
    const code = await fillRoom({ type: 'time', value: 2 });
    expect(screen.getByText(/Expira en/)).toBeInTheDocument();
    await request(beto, 'game:enter', { code });
    expect(await screen.findByText(/Ya hay jugadores en el tablero/)).toBeInTheDocument();
    expect(screen.queryByText(/Expira en/)).not.toBeInTheDocument();
  });

  test('con React.StrictMode, entrar al tablero no saca al jugador', async () => {
    const game = await startGame({ type: 'time', value: 2 }, { strict: true });
    await new Promise((r) => setTimeout(r, 100));
    expect(game.players.get('ana').connected).toBe(true);
  });

  test('"Salir de la partida" vuelve al menú y avisa a los demás', async () => {
    const game = await startGame({ type: 'time', value: 2 });
    await userEvent.click(screen.getByRole('button', { name: 'Salir de la partida' }));
    expect(await screen.findByRole('link', { name: 'Unirse a partida' })).toBeInTheDocument();
    await waitFor(() => expect(game.players.get('ana').connected).toBe(false));
    expect(game.status).toBe('playing');
  });

  test('si se cae la conexión, al volver entra otra vez a la misma partida', async () => {
    const game = await startGame({ type: 'time', value: 2 });
    anaSocket.io.engine.close();
    await waitFor(() => expect(game.players.get('ana').connected).toBe(false));
    await waitFor(() => expect(game.players.get('ana').connected).toBe(true), { timeout: 3000 });
    expect(await screen.findByRole('img', { name: /Tablero/ })).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 100));
    expect(game.players.get('ana').connected).toBe(true);

    // Su serpiente quedó detenida; una flecha la vuelve a mover.
    expect(await screen.findByText(/Tu serpiente está detenida/)).toBeInTheDocument();
    const snake = game.map.snakes.get('ana');
    snake.body = [{ x: 10, y: 10 }];
    fireEvent.keyDown(window, { key: 'ArrowUp' });
    await waitFor(() => expect(screen.queryByText(/Tu serpiente está detenida/)).not.toBeInTheDocument());
    expect(snake.waiting).toBe(false);
  });

  test('si otro jugador cierra la pestaña, se ve como desconectado y la partida sigue', async () => {
    const game = await startGame({ type: 'time', value: 2 });
    beto.disconnect();
    expect(await screen.findByText('Desconectado')).toBeInTheDocument();
    const { tickCount } = game;
    await waitFor(() => expect(game.tickCount).toBeGreaterThan(tickCount));
    expect(screen.getByRole('img', { name: /Tablero/ })).toBeInTheDocument();
  });

  test('una partida que no existe muestra el error', async () => {
    renderApp('/juego/ZZZZZZ');
    expect(await screen.findByRole('alert')).toHaveTextContent('La partida no existe');
    expect(screen.getByRole('link', { name: 'Volver al menú' })).toBeInTheDocument();
  });
});

describe('información durante el juego (B7)', () => {
  test('las flechas mueven la serpiente y no desplazan la página', async () => {
    const game = await startGame({ type: 'time', value: 2 });
    const snake = park(game, 'ana', 1, 10);
    for (const [key, direction] of [['ArrowUp', 'up'], ['ArrowLeft', 'left'], ['ArrowDown', 'down'], ['ArrowRight', 'right']]) {
      // fireEvent devuelve false cuando se llamó a preventDefault().
      expect(fireEvent.keyDown(window, { key })).toBe(false);
      await waitFor(() => expect(snake.nextDirectionName).toBe(direction));
    }
    fireEvent.keyDown(window, { key: 'ArrowUp', repeat: true });
    await new Promise((r) => setTimeout(r, 50));
    expect(snake.nextDirectionName).toBe('right');
  });

  test('el cronómetro y los contadores coinciden con el servidor', async () => {
    const game = await startGame({ type: 'time', value: 2 });
    Object.assign(park(game, 'ana', 4, 10), { foodEaten: 3, poisonEaten: 1, collisions: 2 });
    park(game, 'beto', 2, 15);
    game.tickCount = 60 * game.movesPerSecond; // falta 1 minuto

    await waitFor(() => expect(rowValues('ana')).toEqual(['4', '3', '1', '2']));
    expect(rowValues('beto')).toEqual(['2', '0', '0', '0']);
    expect(screen.getByRole('timer')).toHaveTextContent(/^(1:00|0:5\d)$/);
  });

  test('en una partida por largo muestra el largo objetivo', async () => {
    await startGame({ type: 'length', value: 25 });
    expect(screen.getByText('Largo objetivo')).toHaveTextContent('Largo objetivo 25');
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
  });

  test('al chocar con el borde avisa hasta que el jugador elige otra dirección', async () => {
    const game = await startGame({ type: 'time', value: 2 });
    const snake = park(game, 'ana', 1, 10);
    snake.body = [{ x: 0, y: 10 }];
    fireEvent.keyDown(window, { key: 'ArrowLeft' });

    expect(await screen.findByText('¡Chocaste contra el borde! Presiona una flecha para seguir.'))
      .toBeInTheDocument();
    expect(screen.getByText('Chocó')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await waitFor(() => expect(screen.queryByText(/Presiona una flecha/)).not.toBeInTheDocument());
    expect(snake.head.x).toBeGreaterThan(0);
  });

  test('al comer veneno avisa que está congelado y el aviso se quita solo', async () => {
    const game = await startGame({ type: 'time', value: 2 });
    const snake = park(game, 'ana', 1, 10);
    game.map.food = game.map.food.filter((food) => food.y !== 10);
    game.map.poison = [{ x: 6, y: 10 }];
    fireEvent.keyDown(window, { key: 'ArrowRight' });

    expect(await screen.findByText(/Comiste veneno: congelado \d s/)).toBeInTheDocument();
    expect(rowValues('ana')[2]).toBe('1');
    expect(snake.stunned).toBe(true);
    await waitFor(() => expect(screen.queryByText(/Comiste veneno/)).not.toBeInTheDocument(), { timeout: 4000 });
  });
});

describe('temática Fruit Mix (B10)', () => {
  test('la serpiente se dibuja con el color de la comida que se comió', async () => {
    const game = await startGame({ type: 'time', value: 2 }, { theme: 'fruitMix' });
    const snake = park(game, 'ana', 1, 10);
    const fruit = '#123456'; // color que no usa nadie más, para reconocerlo en el dibujo
    game.map.poison = [];
    game.map.food = [{ x: 6, y: 10, color: fruit }, { x: 0, y: 0, color: fruit }];
    fireEvent.keyDown(window, { key: 'ArrowRight' });

    await waitFor(() => expect(snake.colors).toEqual([snake.color, fruit]));
    await waitFor(() => expect(drawn).toContain(fruit));
  });
});

describe('pantalla de fin de partida (B8)', () => {
  test('muestra el ganador, la tabla por largo, la temática y el código, igual que lo guardado', async () => {
    const game = await startGame({ type: 'length', value: 5 });
    Object.assign(park(game, 'beto', 2, 15), { foodEaten: 1, collisions: 3 });
    Object.assign(park(game, 'ana', 5, 10), { foodEaten: 4, poisonEaten: 1 });

    expect(await screen.findByRole('heading', { name: '¡Ganaste!' })).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /Tablero/ })).not.toBeInTheDocument();
    expect(screen.getByText(game.code)).toBeInTheDocument();
    expect(screen.getByText('Estándar')).toBeInTheDocument();
    expect(screen.getByText('Por largo · 5 segmentos')).toBeInTheDocument();

    const saved = server.deps.repository.getGameStats(game.code);
    expect(saved.players.map((p) => p.nickname)).toEqual(['ana', 'beto']);
    expect(screen.getAllByRole('rowheader').map((cell) => cell.textContent)).toEqual(['anatú', 'beto']);
    for (const p of saved.players) {
      expect(rowValues(p.nickname)).toEqual(
        [p.position, p.length, p.foodEaten, p.poisonEaten, p.collisions].map(String)
      );
    }
    expect(screen.getByRole('link', { name: 'Ver ranking' })).toHaveAttribute('href', '/ranking');
  });

  test('en un empate muestra a todos los ganadores', async () => {
    const game = await startGame({ type: 'time', value: 1 });
    park(game, 'ana', 3, 10);
    park(game, 'beto', 3, 15);
    game.tickCount = 60 * game.movesPerSecond - 1;

    expect(await screen.findByRole('heading', { name: 'Empate entre ana y beto' })).toBeInTheDocument();
    expect(rowValues('ana')[0]).toBe('1');
    expect(rowValues('beto')[0]).toBe('1');
  });

  test('al abrir una partida ya terminada muestra el resultado guardado', async () => {
    server.deps.repository.saveResult({
      code: 'OLD123', theme: 'fruitMix', mode: { type: 'time', value: 3 }, isDraw: false, winners: ['beto'],
      players: [{ position: 1, nickname: 'beto', color: RED, length: 9, foodEaten: 8, poisonEaten: 0, collisions: 1 }],
      startedAt: '2026-11-24T20:00:00.000Z', endedAt: '2026-11-24T20:03:00.000Z'
    });
    renderApp('/juego/OLD123');
    expect(await screen.findByRole('heading', { name: 'Ganó beto' })).toBeInTheDocument();
    expect(screen.getByText('Fruit Mix')).toBeInTheDocument();
  });
});
