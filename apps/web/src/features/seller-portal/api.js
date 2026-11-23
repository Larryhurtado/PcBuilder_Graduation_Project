import {
  analyticsSummarySchema,
  byHourResponseSchema,
  importResponseSchema,
  notificationsResponseSchema,
  presignResponseSchema,
  sellerOfferResponseSchema,
  sellerOffersResponseSchema,
  storeResponseSchema,
  supportResponseSchema,
  topOffersResponseSchema,
  verificationStatusSchema,
} from '@hw/contracts';
import { apiFetch } from '../../shared/api/client.js';

/** El comercio del vendedor (GET /seller/store). */
export async function getMyStore({ signal } = {}) {
  return storeResponseSchema.parse(await apiFetch('/seller/store', { signal })).store;
}

/** Estado de la verificación del comercio (GET /seller/verification/status). */
export async function getVerificationStatus({ signal } = {}) {
  return verificationStatusSchema.parse(await apiFetch('/seller/verification/status', { signal }));
}

/** Todas las ofertas del comercio (GET /seller/offers), activas y pausadas. */
export async function getSellerOffers({ signal } = {}) {
  return sellerOffersResponseSchema.parse(await apiFetch('/seller/offers', { signal })).items;
}

/** Cambia precio, garantía o descripción de una oferta (PATCH /seller/offers/{id}). */
export async function updateSellerOffer(id, body) {
  return sellerOfferResponseSchema.parse(
    await apiFetch(`/seller/offers/${id}`, { method: 'PATCH', body }),
  ).offer;
}

/** Activa o pausa una oferta (PATCH /seller/offers/{id}/visibility). */
export async function setSellerOfferStatus(id, status) {
  return sellerOfferResponseSchema.parse(
    await apiFetch(`/seller/offers/${id}/visibility`, { method: 'PATCH', body: { status } }),
  ).offer;
}

/** Elimina una oferta (DELETE /seller/offers/{id}); es una baja lógica. */
export async function deleteSellerOffer(id) {
  await apiFetch(`/seller/offers/${id}`, { method: 'DELETE' });
}

/** Visitas, clics a WhatsApp y ofertas del rango `from`–`to` (GET /seller/analytics/summary). */
export async function getAnalyticsSummary({ from, to, signal }) {
  return analyticsSummarySchema.parse(
    await apiFetch('/seller/analytics/summary', { query: { from, to }, signal }),
  );
}

/** Marcas con componentes activos en una categoría (GET /catalog/brands), para el paso 1. */
export async function getCatalogBrands(category, { signal } = {}) {
  const data = await apiFetch('/catalog/brands', { query: { category }, signal });
  return data.items;
}

/** Modelos activos de una marca en una categoría (GET /catalog/models), para el paso 1. */
export async function getCatalogModels(category, brandId, { signal } = {}) {
  const data = await apiFetch('/catalog/models', { query: { category, brandId }, signal });
  return data.items;
}

/** Publica una oferta (POST /seller/offers). */
export async function createSellerOffer(body) {
  return sellerOfferResponseSchema.parse(await apiFetch('/seller/offers', { method: 'POST', body }))
    .offer;
}

/**
 * Sube una foto en dos pasos, como en producción: pide a dónde enviarla (presign) y la envía cruda.
 * Devuelve la clave que luego va en `imageKeys` al publicar.
 * @param {File} file
 */
export async function uploadOfferImage(file) {
  const { uploadUrl, storageKey } = presignResponseSchema.parse(
    await apiFetch('/seller/offers/images/presign', {
      method: 'POST',
      body: { fileName: file.name, mimeType: file.type, sizeBytes: file.size },
    }),
  );
  await apiFetch(uploadUrl.replace(/^\/api\/v1/, ''), { method: 'PUT', rawBody: file });
  return storageKey;
}

/**
 * Sube el logo de la tienda en dos pasos (presign y envío crudo) y devuelve la clave que luego va
 * en `logoKey` de PATCH /seller/store. No exige negocio verificado.
 * @param {File} file
 */
export async function uploadStoreLogo(file) {
  const { uploadUrl, storageKey } = presignResponseSchema.parse(
    await apiFetch('/seller/store/logo/presign', {
      method: 'POST',
      body: { fileName: file.name, mimeType: file.type, sizeBytes: file.size },
    }),
  );
  await apiFetch(uploadUrl.replace(/^\/api\/v1/, ''), { method: 'PUT', rawBody: file });
  return storageKey;
}

/** Número de WhatsApp de soporte de la plataforma (GET /support); `null` si no está configurado. */
export async function getSupportNumber({ signal } = {}) {
  return supportResponseSchema.parse(await apiFetch('/support', { signal })).whatsappE164;
}

/** Todo el inventario como CSV (GET /seller/offers/export.csv): texto UTF-8 con BOM, para Excel. */
export async function exportInventoryCsv() {
  return apiFetch('/seller/offers/export.csv', { as: 'text' });
}

/**
 * Importa un CSV de inventario (POST /seller/offers/import). Con `dryRun` solo valida y cuenta, sin
 * guardar. Es todo o nada: si hay filas con errores responde 422 con `details.errors`.
 * @param {string} text contenido del archivo
 */
export async function importInventoryCsv(text, { dryRun = false } = {}) {
  return importResponseSchema.parse(
    await apiFetch('/seller/offers/import', {
      method: 'POST',
      query: { dryRun: dryRun ? 'true' : undefined },
      rawBody: new Blob([text], { type: 'text/csv' }),
    }),
  );
}

/** Las ofertas con más clics y visitas del rango (GET /seller/analytics/top-offers). */
export async function getTopOffers({ from, to, limit = 5, signal }) {
  return topOffersResponseSchema.parse(
    await apiFetch('/seller/analytics/top-offers', { query: { from, to, limit }, signal }),
  ).items;
}

/** Visitas y clics por hora del día en el rango (GET /seller/analytics/by-hour). */
export async function getByHour({ from, to, signal }) {
  return byHourResponseSchema.parse(
    await apiFetch('/seller/analytics/by-hour', { query: { from, to }, signal }),
  ).hours;
}

/** Notificaciones del vendedor, de la más reciente a la más antigua (GET /seller/notifications). */
export async function getNotifications({ limit = 20, signal } = {}) {
  return notificationsResponseSchema.parse(
    await apiFetch('/seller/notifications', { query: { limit }, signal }),
  );
}

/** Marca una notificación como leída (POST /seller/notifications/{id}/read). */
export async function markNotificationRead(id) {
  await apiFetch(`/seller/notifications/${id}/read`, { method: 'POST' });
}

/** Marca todas como leídas (POST /seller/notifications/read-all). */
export async function markAllNotificationsRead() {
  await apiFetch('/seller/notifications/read-all', { method: 'POST' });
}
