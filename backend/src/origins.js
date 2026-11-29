/**
 * Sitios web que pueden usar el servidor (API REST y Socket.IO).
 */

/**
 * Objetivo: leer los sitios permitidos de CORS_ORIGIN.
 * Entradas: value (direcciones separadas por comas, '*' para todas, o vacío),
 *           fallback (valor que se usa si value está vacío).
 * Salidas: '*' o un arreglo de direcciones sin barra final.
 * Restricciones: una dirección es protocolo y dominio, sin ruta (https://usuario.github.io).
 */
function parseOrigins(value, fallback) {
  const origins = (value ?? '').split(',').map((origin) => origin.trim().replace(/\/+$/, '')).filter(Boolean);
  if (origins.length === 0) return fallback;
  return origins.includes('*') ? '*' : origins;
}

/**
 * Objetivo: crear las opciones de Socket.IO que limitan los sitios permitidos.
 * Entradas: allowed (resultado de parseOrigins).
 * Salidas: { cors, allowRequest } para new Server().
 * Restricciones: CORS no se aplica a WebSocket, por eso allowRequest también revisa el origen.
 *                Se aceptan conexiones sin origen, que no vienen de una página web.
 */
function socketOriginOptions(allowed) {
  return {
    cors: { origin: allowed },
    allowRequest: (req, callback) => {
      const { origin } = req.headers;
      callback(null, !origin || allowed === '*' || allowed.includes(origin));
    }
  };
}

module.exports = { parseOrigins, socketOriginOptions };
