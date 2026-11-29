/**
 * Pruebas de los textos del juego (B7 y B8).
 */
import { describe, expect, test } from 'vitest';
import {
  COLLISION_NOTICE_TICKS, describeCollision, joinNames, noticesFor, playerStatus, resultTitle
} from '../game/messages.js';

const PLAYER = {
  nickname: 'ana', connected: true, entered: true, ready: true, stopped: false, frozenSecondsLeft: 0, lastCollision: null
};

describe('avisos del jugador', () => {
  test('sin choques ni veneno no hay avisos', () => {
    expect(noticesFor(PLAYER, 10)).toEqual([]);
  });

  test('congelado muestra los segundos que faltan', () => {
    expect(noticesFor({ ...PLAYER, frozenSecondsLeft: 2 }, 10)).toEqual([
      { kind: 'frozen', text: 'Comiste veneno: congelado 2 s' }
    ]);
  });

  test('el aviso de choque dura mientras está detenida y un momento después', () => {
    const crashed = { ...PLAYER, lastCollision: { type: 'snake', with: 'beto', tick: 5 } };
    expect(noticesFor({ ...crashed, stopped: true }, 500)[0].text)
      .toBe('¡Chocaste contra beto! Presiona una flecha para seguir.');
    expect(noticesFor(crashed, 5 + COLLISION_NOTICE_TICKS - 1)[0].text).toBe('¡Chocaste contra beto!');
    expect(noticesFor(crashed, 5 + COLLISION_NOTICE_TICKS)).toEqual([]);
  });

  test('detenida sin choque (volvió de una desconexión) pide una flecha, sin decir que chocó', () => {
    expect(noticesFor({ ...PLAYER, stopped: true }, 10)).toEqual([
      { kind: 'paused', text: 'Tu serpiente está detenida. Presiona una flecha para seguir.' }
    ]);
    expect(playerStatus({ ...PLAYER, stopped: true }, 'playing')).toBe('En pausa');
  });

  test('cada tipo de choque tiene su texto', () => {
    expect(describeCollision({ type: 'wall', with: null })).toBe('contra el borde');
    expect(describeCollision({ type: 'self', with: null })).toBe('contra tu propio cuerpo');
    expect(describeCollision({ type: 'headOn', with: 'beto' })).toBe('de frente con beto');
    expect(describeCollision({ type: 'headOn', with: null })).toBe('de frente con otra serpiente');
  });
});

describe('estado de un jugador', () => {
  test('antes de empezar dice quién falta', () => {
    expect(playerStatus({ ...PLAYER, entered: false, ready: false }, 'waiting')).toBe('Sin entrar');
    expect(playerStatus({ ...PLAYER, ready: false }, 'waiting')).toBe('Esperando');
    expect(playerStatus(PLAYER, 'waiting')).toBe('Listo');
  });

  test('jugando muestra congelado, choque o desconexión', () => {
    expect(playerStatus(PLAYER, 'playing')).toBeNull();
    expect(playerStatus({ ...PLAYER, frozenSecondsLeft: 1 }, 'playing')).toBe('Congelado 1 s');
    const collision = { type: 'wall', with: null, tick: 3 };
    expect(playerStatus({ ...PLAYER, stopped: true, lastCollision: collision }, 'playing')).toBe('Chocó');
    expect(playerStatus({ ...PLAYER, connected: false, stopped: true }, 'playing')).toBe('Desconectado');
  });
});

describe('resultado', () => {
  test('distingue ganar, perder y empatar', () => {
    expect(resultTitle({ isDraw: false, winners: ['ana'] }, 'ana')).toBe('¡Ganaste!');
    expect(resultTitle({ isDraw: false, winners: ['ana'] }, 'beto')).toBe('Ganó ana');
    expect(resultTitle({ isDraw: true, winners: ['ana', 'beto', 'carla'] }, 'ana'))
      .toBe('Empate entre ana, beto y carla');
  });

  test('joinNames con uno y dos nombres', () => {
    expect(joinNames(['ana'])).toBe('ana');
    expect(joinNames(['ana', 'beto'])).toBe('ana y beto');
  });
});
