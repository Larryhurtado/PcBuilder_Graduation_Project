// Handlers de MSW: se usan tanto en el navegador (desarrollo con VITE_USE_MOCKS=true) como en las
// pruebas. Todo dato simulado debe cumplir los esquemas de @hw/contracts.
//
// Cuando un endpoint real esté listo, se borra su handler de aquí (o se apaga VITE_USE_MOCKS):
// las pantallas no cambian, porque llaman a la API siempre por /api/v1.
import { http, HttpResponse } from 'msw';
import { featuredOffers, searchComponents, searchOffers } from './catalog.js';
import { authHandlers } from './auth.js';
import { buildsHandlers } from './builds.js';
import { components, offers, publicStores } from './data.js';
import { sellerHandlers } from './seller.js';
import { wishlistHandlers } from './wishlist.js';

// El prefijo `*` hace que los handlers funcionen igual en el navegador y en jsdom (URL absoluta).
const api = (path) => `*/api/v1${path}`;

export const handlers = [
  // Sesión: login, refresco, cierre y usuario actual
  ...authHandlers,
  // Cuenta: favoritos
  ...wishlistHandlers,
  // Vendedor: convertirse y completar el perfil del negocio
  ...sellerHandlers,
  // Armados guardados: guardar, abrir por enlace, listar y eliminar
  ...buildsHandlers,

  // Catálogo y ofertas con filtros, orden, paginación y filtros técnicos del motor (HU-02, 06, 09)
  http.get(api('/offers/featured'), ({ request }) => {
    const limit = Number(new URL(request.url).searchParams.get('limit')) || 8;
    return HttpResponse.json(featuredOffers(limit));
  }),
  http.get(api('/offers'), ({ request }) =>
    HttpResponse.json(searchOffers(new URL(request.url).searchParams)),
  ),
  // Buscador global: sugerencias de piezas mientras se escribe
  http.get(api('/catalog/search'), ({ request }) =>
    HttpResponse.json(searchComponents(new URL(request.url).searchParams)),
  ),

  // Detalle de una oferta con todas sus fotos y su descripción (GET /offers/{id}). Una oferta
  // simulada trae como fotos solo su portada, salvo que tenga `images`.
  http.get(api('/offers/:id'), ({ params }) => {
    const offer = offers.find((item) => item.offerId === params.id);
    if (!offer) {
      return HttpResponse.json(
        {
          code: 'NOT_FOUND',
          message: 'La oferta no está disponible.',
          details: null,
          requestId: 'mock-request',
        },
        { status: 404 },
      );
    }
    const { component, store } = offer;
    return HttpResponse.json({
      offerId: offer.offerId,
      priceCop: offer.priceCop,
      condition: offer.condition,
      warrantyMonths: offer.warrantyMonths,
      publishedAt: offer.publishedAt,
      coverImageUrl: offer.coverImageUrl,
      imagesCount: offer.images?.length ?? (offer.coverImageUrl ? 1 : 0),
      description: offer.description ?? null,
      images:
        offer.images ??
        (offer.coverImageUrl ? [{ url: offer.coverImageUrl, position: 1, altText: null }] : []),
      component: {
        id: component.id,
        category: component.category,
        brand: component.brand,
        model: component.model,
        displayName: component.displayName,
      },
      store: {
        id: store.id,
        name: store.name,
        city: store.city ?? null,
        department: store.department ?? null,
        commercialCenter: store.commercialCenter ?? null,
        whatsappE164: store.whatsappE164 ?? null,
        logoUrl: store.logoUrl ?? null,
        address: store.address ?? null,
        latitude: null,
        longitude: null,
      },
    });
  }),

  // HU-08: ficha del componente con sus especificaciones (GET /components/{id})
  http.get(api('/components/:id'), ({ params }) => {
    const component = components.find((item) => item.id === params.id);
    return component
      ? HttpResponse.json(component)
      : HttpResponse.json(
          {
            code: 'COMPONENT_NOT_FOUND',
            message: 'Componente no encontrado.',
            details: { componentId: params.id },
            requestId: 'mock-request',
          },
          { status: 404 },
        );
  }),

  // HU-15: comercios verificados (GET /stores), con q, city y limit como en la API
  http.get(api('/stores'), ({ request }) => {
    const params = new URL(request.url).searchParams;
    const q = params.get('q')?.toLowerCase();
    const city = params.get('city')?.toLowerCase();
    const limit = Number(params.get('limit')) || 12;
    const items = publicStores
      .filter((store) => !city || store.city?.toLowerCase() === city)
      .filter(
        (store) =>
          !q || `${store.name} ${store.description ?? ''} ${store.city}`.toLowerCase().includes(q),
      )
      .slice(0, limit);
    return HttpResponse.json({ items });
  }),

  // Un comercio verificado por id (GET /stores/{id}); 404 con el formato de error de la API
  http.get(api('/stores/:id'), ({ params }) => {
    const store = publicStores.find((item) => item.id === params.id);
    return store
      ? HttpResponse.json(store)
      : HttpResponse.json(
          {
            code: 'STORE_NOT_FOUND',
            message: 'No encontramos ese comercio.',
            details: null,
            requestId: 'mock-request',
          },
          { status: 404 },
        );
  }),

  // HU-08: vistas y clics a WhatsApp
  http.post(api('/events'), () => new HttpResponse(null, { status: 204 })),
];
