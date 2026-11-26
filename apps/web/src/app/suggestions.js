import { componentSearchResponseSchema } from '@hw/contracts';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { apiFetch } from '../shared/api/client.js';

/** La API pide al menos 2 letras para buscar (GET /catalog/search). */
export const MIN_CHARS = 2;
/** Cuántas sugerencias se muestran bajo el buscador. */
export const MAX_SUGGESTIONS = 6;
const DEBOUNCE_MS = 250;

/**
 * HU-03: sugerencias del buscador global. Piezas de la Base de Datos Maestra cuyo nombre contiene
 * el texto o se parece a él (tolera errores de escritura), con el precio más bajo publicado.
 * @param {string} term
 * @param {{ signal?: AbortSignal, limit?: number }} [options]
 */
export async function searchComponents(term, { signal, limit = MAX_SUGGESTIONS } = {}) {
  const data = await apiFetch('/catalog/search', { query: { q: term, limit }, signal });
  return componentSearchResponseSchema.parse(data).items;
}

/** El valor, pero solo después de que deja de cambiar durante `delay` ms. */
function useDebounced(value, delay) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/**
 * Sugerencias para lo que la persona va escribiendo. Espera a que deje de teclear (así no se pide
 * una búsqueda por cada letra) y no pide nada con menos de 2 letras.
 * @param {string} text
 */
export function useSearchSuggestions(text) {
  const typed = text.trim();
  const term = useDebounced(typed, DEBOUNCE_MS);
  // Mientras el texto siga cambiando, o sea corto, no hay sugerencias vigentes
  const enabled = typed.length >= MIN_CHARS && term === typed;
  const query = useQuery({
    queryKey: ['catalog', 'search', term],
    queryFn: ({ signal }) => searchComponents(term, { signal }),
    enabled,
    staleTime: 30_000,
    retry: false,
  });
  const waiting = typed.length >= MIN_CHARS && !enabled;
  return {
    items: enabled && query.isSuccess ? query.data : [],
    loading: waiting || (enabled && query.isFetching && !query.isSuccess),
    failed: enabled && query.isError,
    ready: enabled && query.isSuccess,
  };
}
