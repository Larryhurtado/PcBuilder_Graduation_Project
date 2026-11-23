// Vendedor simulado: POST /seller/convert y PATCH /seller/store. Convertir exige una cuenta de
// comprador y deja la cuenta como vendedora; el comercio nace sin verificar, como en la API.
import {
  analyticsSummaryQuerySchema,
  convertBodySchema,
  presignBodySchema,
  topOffersQuerySchema,
  updateStoreBodySchema,
} from '@hw/contracts';
import { http, HttpResponse } from 'msw';
import { authResponseFor, demoUsers, updateMockUser, userFromRequest } from './auth.js';
import { stores as dataStores } from './data.js';
import {
  countOffers,
  createSellerOffersHandlers,
  ownOffers,
  resetMockSellerOffers,
} from './sellerOffers.js';

const api = (path) => `*/api/v1${path}`;

const error = (status, code, message) =>
  HttpResponse.json({ code, message, details: null, requestId: 'mock-request' }, { status });

const [, demoSeller] = demoUsers;

/** Número de soporte de ejemplo (no es real). */
export const MOCK_SUPPORT_NUMBER = '+573000000000';

/** El comercio de la cuenta de vendedor de demostración: TecnoPasarela Cali, ya verificado. */
function seed() {
  const [tecnoPasarela] = dataStores;
  return {
    [demoSeller.id]: {
      id: tecnoPasarela.id,
      ownerId: demoSeller.id,
      legalName: 'TecnoPasarela Cali SAS',
      tradeName: tecnoPasarela.name,
      nit: '900542189-1',
      description: tecnoPasarela.description,
      logoUrl: null,
      whatsappE164: tecnoPasarela.whatsappE164,
      department: tecnoPasarela.department,
      city: tecnoPasarela.city,
      address: tecnoPasarela.address,
      commercialCenter: tecnoPasarela.commercialCenter,
      latitude: null,
      longitude: null,
      openingHours: null,
      whatsappTemplate: null,
      contactEmail: null,
      website: null,
      catalogPaused: false,
      isVerified: true,
    },
  };
}

/** Comercios por id de usuario: el de demostración y los que se crean al convertirse. */
let stores = seed();

const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();

/** Notificaciones de ejemplo del vendedor de demostración (la campana). */
function seedNotifications() {
  const [one, two] = ownOffers(demoSeller.id);
  return {
    [demoSeller.id]: [
      {
        id: 'e0000000-0000-4000-8000-000000000001',
        kind: 'offer_low_stock',
        title: `Poco stock: ${one.component.displayName}`,
        body: 'Quedan 3 unidades. Repón existencias para no perder ventas.',
        data: { offerId: one.offerId, stock: 3 },
        createdAt: minutesAgo(12),
        read: false,
      },
      {
        id: 'e0000000-0000-4000-8000-000000000002',
        kind: 'offer_out_of_stock',
        title: `Agotada: ${two.component.displayName}`,
        body: 'Las existencias llegaron a 0, así que la oferta se ocultó del catálogo. Actualiza el stock para volver a mostrarla.',
        data: { offerId: two.offerId },
        createdAt: minutesAgo(60 * 5),
        read: false,
      },
      {
        id: 'e0000000-0000-4000-8000-000000000003',
        kind: 'store_approved',
        title: 'Tu tienda fue aprobada',
        body: 'Ya puedes publicar ofertas en el catálogo.',
        data: { storeId: dataStores[0].id },
        createdAt: minutesAgo(60 * 24 * 3),
        read: true,
      },
    ],
  };
}
let notifications = seedNotifications();

/** Vuelve al comercio de demostración y quita los creados durante la prueba. */
export function resetMockSeller() {
  stores = seed();
  notifications = seedNotifications();
  resetMockSellerOffers();
}

const newStore = ({ legalName, tradeName }, userId) => ({
  id: `f0000000-0000-4000-8000-${String(Object.keys(stores).length + 1).padStart(12, '0')}`,
  ownerId: userId,
  legalName,
  tradeName,
  nit: null,
  description: null,
  logoUrl: null,
  whatsappE164: null,
  department: null,
  city: null,
  address: null,
  commercialCenter: null,
  latitude: null,
  longitude: null,
  openingHours: null,
  whatsappTemplate: null,
  contactEmail: null,
  website: null,
  catalogPaused: false,
  isVerified: false,
});

const publicStore = ({ ownerId: _owner, ...store }) => store;

/** Exige sesión de vendedor y devuelve su comercio, o la respuesta de error que corresponde. */
function sellerGuard(request) {
  const user = userFromRequest(request);
  if (!user) {
    return { response: error(401, 'UNAUTHENTICATED', 'Debes iniciar sesión para continuar.') };
  }
  if (user.role !== 'seller') {
    return { response: error(403, 'ROLE_FORBIDDEN', 'No tienes permiso para esta acción.') };
  }
  return { user, store: stores[user.id] };
}

const DAY_MS = 86_400_000;
const bogotaToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
const addDays = (day, count) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + count * DAY_MS).toISOString().slice(0, 10);
const daysBetween = (from, to) => (Date.parse(to) - Date.parse(from)) / DAY_MS + 1;

/** Visitas y clics de un día; algunos días no tienen eventos (null), como en la API real. */
function statsFor(day) {
  const n = Math.floor(Date.parse(`${day}T00:00:00Z`) / DAY_MS);
  if (n % 9 === 0) return null;
  const views = 120 + ((n * 37) % 90);
  return { views, whatsappClicks: Math.round(views * (0.07 + ((n * 13) % 5) / 100)) };
}

export const sellerHandlers = [
  http.post(api('/seller/convert'), async ({ request }) => {
    const user = userFromRequest(request);
    if (!user) return error(401, 'UNAUTHENTICATED', 'Debes iniciar sesión para continuar.');
    if (user.role !== 'buyer') {
      return error(403, 'ROLE_FORBIDDEN', 'No tienes permiso para esta acción.');
    }
    const parsed = convertBodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return error(422, 'VALIDATION_ERROR', 'Hay datos que no son válidos.');
    const store = newStore(parsed.data, user.id);
    stores = { ...stores, [user.id]: store };
    const seller = updateMockUser(user.id, { role: 'seller' });
    return HttpResponse.json(
      { ...authResponseFor(seller), store: publicStore(store) },
      { status: 201 },
    );
  }),

  http.patch(api('/seller/store'), async ({ request }) => {
    const user = userFromRequest(request);
    if (!user) return error(401, 'UNAUTHENTICATED', 'Debes iniciar sesión para continuar.');
    if (user.role !== 'seller') {
      return error(403, 'ROLE_FORBIDDEN', 'No tienes permiso para esta acción.');
    }
    const parsed = updateStoreBodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return error(422, 'VALIDATION_ERROR', 'Hay datos que no son válidos.');
    const { logoKey, ...fields } = parsed.data;
    const store = {
      ...(stores[user.id] ?? newStore({ legalName: '—', tradeName: '—' }, user.id)),
      ...fields,
    };
    // El logo se sube antes (presign): su clave pasa a ser la dirección con la que se ve
    if (logoKey !== undefined) store.logoUrl = logoKey === null ? null : `/storage/${logoKey}`;
    stores = { ...stores, [user.id]: store };
    return HttpResponse.json({ store: publicStore(store) });
  }),

  // Logo de la tienda: igual que las fotos de ofertas, pero sin exigir comercio verificado
  http.post(api('/seller/store/logo/presign'), async ({ request }) => {
    const guard = sellerGuard(request);
    if (guard.response) return guard.response;
    const parsed = presignBodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return error(422, 'FILE_REJECTED', 'El archivo no es una imagen válida.');
    const name = `${crypto.randomUUID()}.${parsed.data.mimeType === 'image/png' ? 'png' : 'jpg'}`;
    return HttpResponse.json({
      uploadUrl: `/api/v1/seller/store/logo/${name}`,
      storageKey: `logos/${guard.store.id}/${name}`,
    });
  }),
  http.put(api('/seller/store/logo/:name'), async ({ request }) => {
    const guard = sellerGuard(request);
    if (guard.response) return guard.response;
    const type = request.headers.get('content-type')?.split(';')[0].trim();
    const bytes = await request.arrayBuffer();
    if (!['image/jpeg', 'image/png'].includes(type) || bytes.byteLength === 0) {
      return error(422, 'FILE_REJECTED', 'El archivo no es una imagen válida.');
    }
    return new HttpResponse(null, { status: 204 });
  }),

  // La campana: lista con contador de no leídas, y marcar una o todas como leídas
  http.get(api('/seller/notifications'), ({ request }) => {
    const guard = sellerGuard(request);
    if (guard.response) return guard.response;
    const params = new URL(request.url).searchParams;
    const limit = Math.min(Number(params.get('limit')) || 20, 50);
    const own = notifications[guard.user.id] ?? [];
    const visible = params.get('unread') === 'true' ? own.filter((item) => !item.read) : own;
    return HttpResponse.json({
      items: [...visible].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit),
      unreadCount: own.filter((item) => !item.read).length,
    });
  }),
  http.post(api('/seller/notifications/read-all'), ({ request }) => {
    const guard = sellerGuard(request);
    if (guard.response) return guard.response;
    notifications = {
      ...notifications,
      [guard.user.id]: (notifications[guard.user.id] ?? []).map((item) => ({
        ...item,
        read: true,
      })),
    };
    return new HttpResponse(null, { status: 204 });
  }),
  http.post(api('/seller/notifications/:id/read'), ({ params, request }) => {
    const guard = sellerGuard(request);
    if (guard.response) return guard.response;
    const own = notifications[guard.user.id] ?? [];
    if (!own.some((item) => item.id === params.id)) {
      return error(404, 'NOT_FOUND', 'No se encontró lo que buscas.');
    }
    notifications = {
      ...notifications,
      [guard.user.id]: own.map((item) => (item.id === params.id ? { ...item, read: true } : item)),
    };
    return new HttpResponse(null, { status: 204 });
  }),

  // Número de soporte de la plataforma: uno de ejemplo, hasta que haya el oficial
  http.get(api('/support'), () => HttpResponse.json({ whatsappE164: MOCK_SUPPORT_NUMBER })),

  http.get(api('/seller/store'), ({ request }) => {
    const guard = sellerGuard(request);
    return guard.response ?? HttpResponse.json({ store: publicStore(guard.store) });
  }),

  http.get(api('/seller/verification/status'), ({ request }) => {
    const guard = sellerGuard(request);
    if (guard.response) return guard.response;
    return HttpResponse.json({
      status: guard.store.isVerified ? 'approved' : 'not_submitted',
      submittedAt: guard.store.isVerified ? '2026-10-20T15:00:00.000Z' : null,
      reviewerNote: null,
      deadlineAt: null,
      canReapplyAt: null,
    });
  }),

  // Visitas y clics a WhatsApp por día (en hora de Colombia), más las ofertas activas y pausadas
  http.get(api('/seller/analytics/summary'), ({ request }) => {
    const guard = sellerGuard(request);
    if (guard.response) return guard.response;
    const params = Object.fromEntries(new URL(request.url).searchParams);
    const parsed = analyticsSummaryQuerySchema.safeParse(params);
    if (!parsed.success) return error(422, 'VALIDATION_ERROR', 'Hay datos que no son válidos.');
    const to = parsed.data.to ?? bogotaToday();
    const from = parsed.data.from ?? addDays(to, -6);
    if (daysBetween(from, to) > 90) {
      return error(422, 'VALIDATION_ERROR', 'Hay datos que no son válidos.');
    }
    const daily = [];
    for (let day = from; day <= to; day = addDays(day, 1)) {
      const stats = statsFor(day);
      if (stats) daily.push({ day, ...stats });
    }
    return HttpResponse.json({
      totals: {
        views: daily.reduce((sum, item) => sum + item.views, 0),
        whatsappClicks: daily.reduce((sum, item) => sum + item.whatsappClicks, 0),
        ...countOffers(guard.user.id),
      },
      daily,
    });
  }),

  // Ofertas con más clics del rango: visitas y clics repartidos de forma estable entre las ofertas
  http.get(api('/seller/analytics/top-offers'), ({ request }) => {
    const guard = sellerGuard(request);
    if (guard.response) return guard.response;
    const params = Object.fromEntries(new URL(request.url).searchParams);
    const parsed = topOffersQuerySchema.safeParse(params);
    if (!parsed.success) return error(422, 'VALIDATION_ERROR', 'Hay datos que no son válidos.');
    const to = parsed.data.to ?? bogotaToday();
    const from = parsed.data.from ?? addDays(to, -6);
    const days = daysBetween(from, to);
    const items = ownOffers(guard.user.id)
      .map((offer, index) => {
        const views = Math.round(days * (4 + ((index * 7) % 9)));
        return {
          offerId: offer.offerId,
          views,
          whatsappClicks: Math.round(views * (0.05 + ((index * 3) % 5) / 100)),
          displayName: offer.component.displayName,
          category: offer.component.category,
          priceCop: offer.priceCop,
          status: offer.status,
        };
      })
      .sort((a, b) => b.whatsappClicks - a.whatsappClicks || b.views - a.views)
      .slice(0, parsed.data.limit);
    return HttpResponse.json({ items });
  }),

  // Visitas y clics por hora del día (0 a 23, hora de Colombia): más actividad por la tarde y la noche
  http.get(api('/seller/analytics/by-hour'), ({ request }) => {
    const guard = sellerGuard(request);
    if (guard.response) return guard.response;
    const params = Object.fromEntries(new URL(request.url).searchParams);
    const parsed = analyticsSummaryQuerySchema.safeParse(params);
    if (!parsed.success) return error(422, 'VALIDATION_ERROR', 'Hay datos que no son válidos.');
    const to = parsed.data.to ?? bogotaToday();
    const from = parsed.data.from ?? addDays(to, -6);
    const days = daysBetween(from, to);
    const hours = Array.from({ length: 24 }, (_, hour) => {
      const weight = hour < 7 ? 0 : hour < 12 ? 2 : hour < 18 ? 3 : hour < 22 ? 5 : 1;
      const views = Math.round(days * weight * 2);
      return { hour, views, whatsappClicks: Math.round(views * 0.1) };
    });
    return HttpResponse.json({ hours });
  }),

  // Inventario: listar, editar, pausar y eliminar ofertas
  ...createSellerOffersHandlers(sellerGuard),
];
