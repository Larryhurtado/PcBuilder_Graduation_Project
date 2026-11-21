import {
  offerListResponseSchema,
  publicStoreSchema,
  publicStoresResponseSchema,
} from '@hw/contracts';
import { apiFetch } from '../../shared/api/client.js';

/** La API devuelve como máximo 50 comercios por consulta. */
export const STORES_LIMIT = 50;

/**
 * Comercios verificados (GET /stores). `q` y `city` son opcionales; la respuesta trae solo lo
 * público de cada tienda, con su cantidad de ofertas activas.
 */
export async function getPublicStores({ limit = 12, q, city, signal } = {}) {
  const data = await apiFetch('/stores', { query: { limit, q, city }, signal });
  return publicStoresResponseSchema.parse(data);
}

/** Un comercio verificado por su id (GET /stores/{id}); 404 si no existe o no está verificado. */
export async function getPublicStore({ id, signal }) {
  return publicStoreSchema.parse(await apiFetch(`/stores/${id}`, { signal }));
}

/** Una página de las ofertas de un comercio (GET /offers?storeId=…), con especificaciones. */
export async function getStoreOffersPage({ storeId, category, q, sort, cursor, signal }) {
  const data = await apiFetch('/offers', {
    query: { storeId, category, q, sort, cursor, limit: 12, includeSpecs: true },
    signal,
  });
  return offerListResponseSchema.parse(data);
}
