import { useQuery } from '@tanstack/react-query';
import { ApiError } from '../../shared/api/client.js';
import { alternativeFilters, pickAlternatives } from './alternatives.js';
import { getAlternativeOffers, getComponent, getComponentOffers, getOfferDetail } from './api.js';

/** Un producto inexistente (404) no se reintenta: el resultado no va a cambiar. */
const retryUnlessNotFound = (count, error) =>
  !(error instanceof ApiError && error.status === 404) && count < 1;

export function useComponent(id) {
  return useQuery({
    queryKey: ['component', id],
    queryFn: ({ signal }) => getComponent({ id, signal }),
    // Sin identificador (por ejemplo, en el paso 1 de Publicar, antes de elegir el modelo) no hay
    // nada que pedir: antes se llamaba a /components/ y daba 404.
    enabled: Boolean(id),
    retry: retryUnlessNotFound,
  });
}

export function useComponentOffers(id) {
  return useQuery({
    queryKey: ['offers', 'component', id],
    queryFn: ({ signal }) => getComponentOffers({ id, signal }),
    enabled: Boolean(id),
  });
}

/** Alternativas directas de un componente ya cargado (ver alternatives.js). */
export function useAlternatives(component) {
  return useQuery({
    queryKey: ['offers', 'alternatives', component?.id],
    queryFn: ({ signal }) =>
      getAlternativeOffers({
        category: component.category,
        filters: alternativeFilters(component),
        signal,
      }),
    select: (data) => pickAlternatives(data.items, component.id),
    enabled: Boolean(component),
  });
}

/** Detalle de una oferta (sus fotos y su descripción); solo se pide la que se está viendo. */
export function useOfferDetail(offerId) {
  return useQuery({
    queryKey: ['offer', offerId],
    queryFn: ({ signal }) => getOfferDetail({ id: offerId, signal }),
    enabled: Boolean(offerId),
    retry: retryUnlessNotFound,
  });
}
