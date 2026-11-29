import { fetchPublicConfig } from '../api.js';
import useFetch from './useFetch.js';

/**
 * Objetivo: cargar la configuración pública del servidor (GET /api/config).
 * Entradas: ninguna.
 * Salidas: { config, error, retry }. config es null mientras carga o si falló;
 *          error es true si falló; retry() vuelve a intentarlo.
 * Restricciones: ninguna.
 */
export default function useServerConfig() {
  const { data: config, error, retry } = useFetch(fetchPublicConfig);
  return { config, error, retry };
}
