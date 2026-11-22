import { componentSchema, offerDetailSchema, offerListResponseSchema } from '@hw/contracts';
import { apiFetch } from '../../shared/api/client.js';

/** Ficha del componente con sus especificaciones (GET /components/{id}). */
export async function getComponent({ id, signal }) {
  return componentSchema.parse(await apiFetch(`/components/${id}`, { signal }));
}

/** Ofertas vigentes de un componente, de la más barata a la más cara (GET /offers?componentId). */
export async function getComponentOffers({ id, signal }) {
  const data = await apiFetch('/offers', {
    query: { componentId: id, sort: 'price_asc', limit: 50 },
    signal,
  });
  return offerListResponseSchema.parse(data);
}

/**
 * Ofertas de otras piezas de la misma categoría que comparten el dato clave (socket, tipo de
 * memoria…), de la más barata a la más cara y con especificaciones (GET /offers).
 */
export async function getAlternativeOffers({ category, filters, signal }) {
  const data = await apiFetch('/offers', {
    query: { category, ...filters, sort: 'price_asc', limit: 50, includeSpecs: true },
    signal,
  });
  return offerListResponseSchema.parse(data);
}

/** Detalle de una oferta con todas sus fotos y su descripción (GET /offers/{id}). */
export async function getOfferDetail({ id, signal }) {
  return offerDetailSchema.parse(await apiFetch(`/offers/${id}`, { signal }));
}
