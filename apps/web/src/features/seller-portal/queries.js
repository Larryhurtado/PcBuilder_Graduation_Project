import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getErrorMessage } from '../../shared/api/client.js';
import { notify } from '../../shared/notices.js';
import { updateMyStore } from '../seller/api.js';
import {
  createSellerOffer,
  deleteSellerOffer,
  exportInventoryCsv,
  getCatalogBrands,
  getCatalogModels,
  getAnalyticsSummary,
  getByHour,
  getMyStore,
  getNotifications,
  getSellerOffers,
  importInventoryCsv,
  markAllNotificationsRead,
  markNotificationRead,
  getSupportNumber,
  getTopOffers,
  getVerificationStatus,
  setSellerOfferStatus,
  updateSellerOffer,
  uploadOfferImage,
  uploadStoreLogo,
} from './api.js';

// Las claves llevan el id del usuario: al cambiar de cuenta nunca se ven datos de la anterior.

export function useMyStore(userId) {
  return useQuery({
    queryKey: ['seller', userId, 'store'],
    queryFn: ({ signal }) => getMyStore({ signal }),
    enabled: Boolean(userId),
  });
}

export function useVerificationStatus(userId) {
  return useQuery({
    queryKey: ['seller', userId, 'verification'],
    queryFn: ({ signal }) => getVerificationStatus({ signal }),
    enabled: Boolean(userId),
  });
}

/** Resumen de un rango. Al cambiar de rango conserva el anterior mientras llega el nuevo. */
export function useAnalytics(userId, range) {
  return useQuery({
    queryKey: ['seller', userId, 'analytics', range.from, range.to],
    queryFn: ({ signal }) => getAnalyticsSummary({ ...range, signal }),
    enabled: Boolean(userId),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

/** Todas las ofertas del comercio (activas y pausadas). */
export function useSellerOffers(userId) {
  return useQuery({
    queryKey: ['seller', userId, 'offers'],
    queryFn: ({ signal }) => getSellerOffers({ signal }),
    enabled: Boolean(userId),
  });
}

/**
 * Acciones sobre el inventario. Pausar o activar se ve de inmediato y se revierte con un aviso si
 * falla; editar y eliminar esperan la respuesta y dejan el error a quien las llama (para mostrarlo
 * junto al campo). Todas actualizan el resumen del dashboard, que cuenta activas y pausadas.
 */
export function useOfferActions(userId) {
  const queryClient = useQueryClient();
  const key = ['seller', userId, 'offers'];
  const settle = () => {
    queryClient.invalidateQueries({ queryKey: key });
    queryClient.invalidateQueries({ queryKey: ['seller', userId, 'analytics'] });
    // Bajar las existencias puede generar un aviso de poco stock o de agotada: se pide ya, sin
    // esperar el sondeo de cada minuto
    queryClient.invalidateQueries({ queryKey: ['seller', userId, 'notifications'] });
  };

  const status = useMutation({
    mutationFn: ({ id, status: next }) => setSellerOfferStatus(id, next),
    onMutate: async ({ id, status: next }) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData(key);
      queryClient.setQueryData(key, (items) =>
        items?.map((item) => (item.offerId === id ? { ...item, status: next } : item)),
      );
      return { previous };
    },
    onSuccess: (offer, { previousStatus }) => {
      const name = offer.component.displayName;
      notify({
        message:
          offer.status === 'paused'
            ? `${name} se pausó: ya no aparece en el catálogo.`
            : previousStatus === 'draft'
              ? `${name} se publicó en el catálogo.`
              : offer.outOfStock
                ? `${name} se activó, pero sigue oculta porque no tiene existencias.`
                : `${name} se activó: ya aparece en el catálogo.`,
      });
    },
    onError: (error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
      notify({ tone: 'error', message: getErrorMessage(error) });
    },
    onSettled: settle,
  });

  const update = useMutation({
    mutationFn: ({ id, body }) => updateSellerOffer(id, body),
    onSuccess: (offer) =>
      queryClient.setQueryData(key, (items) =>
        items?.map((item) => (item.offerId === offer.offerId ? offer : item)),
      ),
    onSettled: settle,
  });

  const remove = useMutation({
    mutationFn: (id) => deleteSellerOffer(id),
    onSuccess: (_data, id) =>
      queryClient.setQueryData(key, (items) => items?.filter((item) => item.offerId !== id)),
    onSettled: settle,
  });

  return { status, update, remove };
}

/** Marcas de una categoría para la cascada de publicación. */
export function useBrands(category) {
  return useQuery({
    queryKey: ['catalog', 'brands', category],
    queryFn: ({ signal }) => getCatalogBrands(category, { signal }),
    enabled: Boolean(category),
    staleTime: 300_000,
  });
}

/** Modelos de una marca en una categoría. */
export function useModels(category, brandId) {
  return useQuery({
    queryKey: ['catalog', 'models', category, brandId],
    queryFn: ({ signal }) => getCatalogModels(category, brandId, { signal }),
    enabled: Boolean(category && brandId),
    staleTime: 300_000,
  });
}

/**
 * Publica una oferta (o, con `original`, guarda los cambios de una publicada): sube las fotos
 * nuevas y luego crea o actualiza la oferta. Si algo falla a mitad de camino,
 * las fotos ya subidas conservan su clave (`photo.key`) para no repetirse al reintentar.
 * `onPhoto(id, patch)` informa el avance de cada foto.
 */
export function usePublishOffer(userId) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ body, photos, onPhoto, original, activate = false }) => {
      const keys = [];
      for (const photo of photos) {
        let key = photo.key;
        if (!key) {
          onPhoto(photo.id, { status: 'uploading', error: null });
          try {
            key = await uploadOfferImage(photo.file);
          } catch (error) {
            onPhoto(photo.id, { status: 'error', error: getErrorMessage(error) });
            throw error;
          }
          onPhoto(photo.id, { status: 'done', key });
        }
        keys.push(key);
      }
      if (!original) return createSellerOffer({ ...body, imageKeys: keys });
      // Un borrador que se publica: primero se guardan los cambios y luego se activa
      const publishDraft = async (saved) =>
        activate ? setSellerOfferStatus(saved.offerId, 'active') : saved;
      // Editar: solo se envía lo que cambió; sin cambios no se llama a la API
      const current = [...original.images]
        .sort((a, b) => a.position - b.position)
        .map((i) => i.key);
      const patch = { ...body };
      if (keys.length !== current.length || keys.some((key, index) => key !== current[index])) {
        patch.imageKeys = keys;
      }
      if (Object.keys(patch).length === 0) return publishDraft(original);
      return publishDraft(await updateSellerOffer(original.offerId, patch));
    },
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['seller', userId, 'offers'] });
      client.invalidateQueries({ queryKey: ['seller', userId, 'analytics'] });
      client.invalidateQueries({ queryKey: ['seller', userId, 'notifications'] });
    },
  });
}

/** Guarda los cambios del negocio (PATCH /seller/store) y deja la tienda guardada en la caché. */
export function useUpdateStore(userId) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body) => updateMyStore(body),
    onSuccess: (store) => client.setQueryData(['seller', userId, 'store'], store),
  });
}

/** Número de soporte de la plataforma (público); cambia muy poco. */
export function useSupportNumber() {
  return useQuery({
    queryKey: ['support'],
    queryFn: ({ signal }) => getSupportNumber({ signal }),
    staleTime: 600_000,
  });
}

/** Cambia el logo: sube el archivo y guarda su clave en la tienda. */
export function useChangeLogo(userId) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (file) => updateMyStore({ logoKey: await uploadStoreLogo(file) }),
    onSuccess: (store) => client.setQueryData(['seller', userId, 'store'], store),
  });
}

/** Quita el logo (logoKey: null). */
export function useRemoveLogo(userId) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => updateMyStore({ logoKey: null }),
    onSuccess: (store) => client.setQueryData(['seller', userId, 'store'], store),
  });
}

/** Baja el inventario completo como CSV. */
export function useExportCsv() {
  return useMutation({ mutationFn: exportInventoryCsv });
}

/**
 * Importa un CSV. `dryRun` solo valida y cuenta; una importación real renueva el inventario y el
 * resumen del dashboard.
 */
export function useImportCsv(userId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ text, dryRun }) => importInventoryCsv(text, { dryRun }),
    onSuccess: (result) => {
      if (result.dryRun) return;
      queryClient.invalidateQueries({ queryKey: ['seller', userId, 'offers'] });
      queryClient.invalidateQueries({ queryKey: ['seller', userId, 'analytics'] });
      queryClient.invalidateQueries({ queryKey: ['seller', userId, 'notifications'] });
    },
  });
}

/** Las ofertas con más clics y visitas de un rango. */
export function useTopOffers(userId, range) {
  return useQuery({
    queryKey: ['seller', userId, 'analytics', 'top', range.from, range.to],
    queryFn: ({ signal }) => getTopOffers({ ...range, limit: 5, signal }),
    enabled: Boolean(userId),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

/** Visitas y clics por hora del día de un rango. */
export function useByHour(userId, range) {
  return useQuery({
    queryKey: ['seller', userId, 'analytics', 'hours', range.from, range.to],
    queryFn: ({ signal }) => getByHour({ ...range, signal }),
    enabled: Boolean(userId),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

/** Cada cuánto se revisan las notificaciones nuevas mientras el vendedor está en el portal. */
export const NOTIFICATIONS_REFRESH_MS = 60_000;

/** Notificaciones del vendedor; se renuevan solas cada minuto (sin avisos del navegador). */
export function useNotifications(userId) {
  return useQuery({
    queryKey: ['seller', userId, 'notifications'],
    queryFn: ({ signal }) => getNotifications({ signal }),
    enabled: Boolean(userId),
    refetchInterval: NOTIFICATIONS_REFRESH_MS,
    staleTime: 30_000,
  });
}

/** Marcar una o todas como leídas: se ve de inmediato y se revierte si falla. */
export function useNotificationActions(userId) {
  const queryClient = useQueryClient();
  const key = ['seller', userId, 'notifications'];
  const optimistic = (change) => async () => {
    await queryClient.cancelQueries({ queryKey: key });
    const previous = queryClient.getQueryData(key);
    if (previous) queryClient.setQueryData(key, change(previous));
    return { previous };
  };
  const rollback = (_error, _variables, context) => {
    if (context?.previous) queryClient.setQueryData(key, context.previous);
  };
  const settle = () => queryClient.invalidateQueries({ queryKey: key });

  const markRead = useMutation({
    mutationFn: markNotificationRead,
    onMutate: (id) =>
      optimistic((data) => {
        const target = data.items.find((item) => item.id === id);
        return {
          items: data.items.map((item) => (item.id === id ? { ...item, read: true } : item)),
          unreadCount: Math.max(0, data.unreadCount - (target && !target.read ? 1 : 0)),
        };
      })(),
    onError: rollback,
    onSettled: settle,
  });
  const markAll = useMutation({
    mutationFn: markAllNotificationsRead,
    onMutate: () =>
      optimistic((data) => ({
        items: data.items.map((item) => ({ ...item, read: true })),
        unreadCount: 0,
      }))(),
    onError: rollback,
    onSettled: settle,
  });
  return { markRead, markAll };
}
