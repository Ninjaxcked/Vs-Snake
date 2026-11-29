import { useCallback, useEffect, useState } from 'react';

/**
 * Objetivo: cargar datos del servidor al abrir una pantalla.
 * Entradas: load (función que devuelve una promesa con los datos).
 * Salidas: { data, loading, error, retry }. data es null hasta la primera carga exitosa;
 *          error es true si la última carga falló; retry() vuelve a cargar.
 * Restricciones: load debe ser siempre la misma función (por ejemplo, una de api.js).
 */
export default function useFetch(load) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    load()
      .then((result) => { if (!cancelled) setData(result); })
      .catch(() => { if (!cancelled) setError(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [load, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  return { data, loading, error, retry };
}
