/**
 * Pruebas de los sitios permitidos (CORS_ORIGIN) en la API y en Socket.IO.
 */
const { describe, test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { Server } = require('socket.io');
const { io: connectClient } = require('socket.io-client');
const config = require('../src/config');
const { createApp } = require('../src/app');
const { parseOrigins, socketOriginOptions } = require('../src/origins');

const PAGES = 'https://ninjaxcked.github.io';
const LOCAL = 'http://localhost:5173';

describe('parseOrigins', () => {
  test('lee una o varias direcciones, sin espacios ni barra final', () => {
    assert.deepEqual(parseOrigins(PAGES, '*'), [PAGES]);
    assert.deepEqual(parseOrigins(` ${PAGES}/ , ${LOCAL}, `, '*'), [PAGES, LOCAL]);
  });

  test('vacío usa el valor por defecto, y * permite todas', () => {
    assert.equal(parseOrigins(undefined, '*'), '*');
    assert.equal(parseOrigins(' , ', '*'), '*');
    assert.equal(parseOrigins(`${PAGES},*`, 'x'), '*');
  });
});

describe('sitios permitidos en el servidor', () => {
  let httpServer;
  let io;
  let url;

  beforeEach(async () => {
    const corsOrigin = parseOrigins(`${PAGES},${LOCAL}`, '*');
    httpServer = http.createServer(createApp({ config: { ...config, server: { ...config.server, corsOrigin } } }));
    io = new Server(httpServer, socketOriginOptions(corsOrigin));
    await new Promise((resolve) => { httpServer.listen(0, resolve); });
    url = `http://127.0.0.1:${httpServer.address().port}`;
  });

  afterEach(() => new Promise((resolve) => { io.close(resolve); }));

  /**
   * Objetivo: intentar conectarse por Socket.IO desde un sitio.
   * Entradas: origin (dirección del sitio, o undefined), transport ('websocket' | 'polling').
   * Salidas: promesa con true si el servidor aceptó la conexión.
   * Restricciones: ninguna.
   */
  function canConnect(origin, transport) {
    return new Promise((resolve) => {
      const client = connectClient(url, {
        transports: [transport], forceNew: true, reconnection: false, extraHeaders: origin ? { origin } : {}
      });
      const finish = (result) => { client.close(); resolve(result); };
      client.on('connect', () => finish(true));
      client.on('connect_error', () => finish(false));
    });
  }

  test('la API solo da permiso a los sitios de la lista', async () => {
    for (const [origin, expected] of [[PAGES, PAGES], [LOCAL, LOCAL], ['https://otro.com', null]]) {
      const res = await fetch(`${url}/api/health`, { headers: { origin } });
      assert.equal(res.headers.get('access-control-allow-origin'), expected);
    }
  });

  test('Socket.IO rechaza otros sitios, también por WebSocket', async () => {
    for (const transport of ['websocket', 'polling']) {
      assert.equal(await canConnect(PAGES, transport), true, transport);
      assert.equal(await canConnect(undefined, transport), true, transport);
      assert.equal(await canConnect('https://otro.com', transport), false, transport);
      assert.equal(await canConnect(`${PAGES}.otro.com`, transport), false, transport);
    }
  });
});
