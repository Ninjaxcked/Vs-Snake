/**
 * Textos que se muestran durante la partida y al terminarla. No dependen de React.
 */

/** Cuántos movimientos se sigue mostrando "chocaste" si la serpiente ya volvió a moverse. */
export const COLLISION_NOTICE_TICKS = 6;

/**
 * Objetivo: describir contra qué chocó una serpiente.
 * Entradas: collision ({ type: 'wall' | 'self' | 'snake' | 'headOn', with }).
 * Salidas: por ejemplo 'contra el borde' o 'contra beto'.
 * Restricciones: ninguna.
 */
export function describeCollision(collision) {
  switch (collision.type) {
    case 'wall': return 'contra el borde';
    case 'self': return 'contra tu propio cuerpo';
    case 'headOn': return collision.with ? `de frente con ${collision.with}` : 'de frente con otra serpiente';
    default: return collision.with ? `contra ${collision.with}` : 'contra otra serpiente';
  }
}

/**
 * Objetivo: obtener los avisos para el jugador durante la partida.
 * Entradas: player (jugador del GameState), tick (movimiento actual).
 * Salidas: arreglo de { kind: 'frozen' | 'collision' | 'paused', text }; vacío si no hay avisos.
 * Restricciones: usa solo datos que envía el servidor.
 */
export function noticesFor(player, tick) {
  const notices = [];
  if (player.frozenSecondsLeft > 0) {
    notices.push({ kind: 'frozen', text: `Comiste veneno: congelado ${player.frozenSecondsLeft} s` });
  }
  const collision = player.lastCollision;
  if (collision && (player.stopped || tick - collision.tick < COLLISION_NOTICE_TICKS)) {
    const help = player.stopped ? ' Presiona una flecha para seguir.' : '';
    notices.push({ kind: 'collision', text: `¡Chocaste ${describeCollision(collision)}!${help}` });
  } else if (player.stopped) {
    // Detenida sin choque: el jugador se desconectó y volvió.
    notices.push({ kind: 'paused', text: 'Tu serpiente está detenida. Presiona una flecha para seguir.' });
  }
  return notices;
}

/**
 * Objetivo: describir en pocas palabras cómo está un jugador.
 * Entradas: player (jugador del GameState), status (estado de la partida).
 * Salidas: texto corto, o null si está jugando normalmente.
 * Restricciones: ninguna.
 */
export function playerStatus(player, status) {
  if (!player.connected) return 'Desconectado';
  if (status === 'waiting') {
    if (!player.entered) return 'Sin entrar';
    return player.ready ? 'Listo' : 'Esperando';
  }
  if (player.frozenSecondsLeft > 0) return `Congelado ${player.frozenSecondsLeft} s`;
  if (player.stopped) return player.lastCollision ? 'Chocó' : 'En pausa';
  return null;
}

/**
 * Objetivo: unir nombres en una frase.
 * Entradas: names (arreglo de strings).
 * Salidas: por ejemplo 'ana, beto y carla'.
 * Restricciones: ninguna.
 */
export function joinNames(names) {
  if (names.length < 2) return names.join('');
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`;
}

/**
 * Objetivo: título de la pantalla de fin de partida.
 * Entradas: result (GameResult), nickname (jugador que mira la pantalla).
 * Salidas: 'Empate entre …', '¡Ganaste!' o 'Ganó …'.
 * Restricciones: ninguna.
 */
export function resultTitle(result, nickname) {
  if (result.isDraw) return `Empate entre ${joinNames(result.winners)}`;
  return result.winners[0] === nickname ? '¡Ganaste!' : `Ganó ${result.winners[0]}`;
}
