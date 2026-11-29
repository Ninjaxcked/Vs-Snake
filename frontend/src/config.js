/** URL del servidor de juego (VITE_SERVER_URL, se fija al compilar), sin barra final. */
export const SERVER_URL = (import.meta.env.VITE_SERVER_URL || 'http://localhost:3001').replace(/\/+$/, '');
