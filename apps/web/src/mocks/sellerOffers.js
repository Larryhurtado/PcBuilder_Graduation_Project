// Ofertas del vendedor simuladas (GET, PATCH y DELETE /seller/offers y su visibilidad). Cada
// vendedor ve solo las suyas; editar y pausar exigen un comercio verificado (STORE_NOT_VERIFIED),
// mientras que ver y eliminar funcionan siempre, como en la API.
import {
  createOfferBodySchema,
  errorCodes,
  importRowSchema,
  inventoryCsvColumns,
  MAX_IMPORT_ROWS,
  imageMimeTypes,
  MAX_IMAGE_BYTES,
  presignBodySchema,
  updateOfferBodySchema,
  visibilityBodySchema,
} from '@hw/contracts';
import { http, HttpResponse } from 'msw';
import { demoUsers } from './auth.js';
import { components, offers as dataOffers, stores as dataStores } from './data.js';

const api = (path) => `*/api/v1${path}`;

const error = (status, code, message) =>
  HttpResponse.json({ code, message, details: null, requestId: 'mock-request' }, { status });

const [, demoSeller] = demoUsers;

/** Las ofertas de TecnoPasarela Cali: la cuarta está pausada y el resto activas. */
function seed() {
  const [tecnoPasarela] = dataStores;
  return dataOffers
    .filter((offer) => offer.store.id === tecnoPasarela.id)
    .map((offer, index) => ({
      ownerId: demoSeller.id,
      offerId: offer.offerId,
      status: index === 3 ? 'paused' : 'active',
      priceCop: offer.priceCop,
      condition: offer.condition,
      warrantyMonths: offer.warrantyMonths,
      description: null,
      sku: null,
      stock: null,
      outOfStock: false,
      publishedAt: offer.publishedAt,
      updatedAt: offer.publishedAt,
      component: {
        id: offer.component.id,
        category: offer.component.category,
        brand: offer.component.brand,
        model: offer.component.model,
        displayName: offer.component.displayName,
      },
      images: [],
    }));
}

let offers = seed();
/** Claves de las fotos que ya se subieron (paso 2 de la subida). */
let uploaded = new Set();

/** Vuelve a las ofertas de ejemplo (para pruebas). */
export function resetMockSellerOffers() {
  offers = seed();
  uploaded = new Set();
}

/** Cantidad de ofertas activas y pausadas de un vendedor (para el resumen del dashboard). */
export function countOffers(userId) {
  const own = offers.filter((offer) => offer.ownerId === userId);
  return {
    activeOffers: own.filter((offer) => offer.status === 'active').length,
    pausedOffers: own.filter((offer) => offer.status === 'paused').length,
    draftOffers: own.filter((offer) => offer.status === 'draft').length,
  };
}

/** Las ofertas de un vendedor (para las métricas por producto). */
export function ownOffers(userId) {
  return offers.filter((offer) => offer.ownerId === userId);
}

/** Marcas con componentes en la categoría; el id es la posición alfabética (el backend usa su id). */
const brandsOf = (category) =>
  [...new Set(components.filter((item) => item.category === category).map((item) => item.brand))]
    .sort((a, b) => a.localeCompare(b))
    .map((name, index) => ({ id: index + 1, name }));

const publicOffer = ({ ownerId: _owner, ...offer }) => offer;

/**
 * @param {(request: Request) => { response?: Response, user?: any, store?: any }} guard exige sesión de
 *   vendedor y devuelve su comercio (lo aporta seller.js)
 */
export function createSellerOffersHandlers(guard) {
  /** Busca una oferta del vendedor o responde 404 (también cuando es de otro comercio). */
  const ownOffer = (user, id) =>
    offers.find((offer) => offer.offerId === id && offer.ownerId === user.id);
  const notFound = () => error(404, 'NOT_FOUND', 'No se encontró lo que buscas.');
  const notVerified = () => error(403, 'STORE_NOT_VERIFIED', errorCodes.STORE_NOT_VERIFIED.message);

  const replace = (offer, patch) => {
    const next = { ...offer, ...patch, updatedAt: new Date().toISOString() };
    next.outOfStock = next.stock === 0;
    offers = offers.map((item) => (item === offer ? next : item));
    return next;
  };

  return [
    // Cascada de publicación: marcas y modelos activos del catálogo maestro
    http.get(api('/catalog/brands'), ({ request }) => {
      const ctx = guard(request);
      if (ctx.response) return ctx.response;
      const category = new URL(request.url).searchParams.get('category');
      return HttpResponse.json({ items: brandsOf(category) });
    }),

    http.get(api('/catalog/models'), ({ request }) => {
      const ctx = guard(request);
      if (ctx.response) return ctx.response;
      const params = new URL(request.url).searchParams;
      const brand = brandsOf(params.get('category')).find(
        (item) => item.id === Number(params.get('brandId')),
      );
      const items = components
        .filter((item) => item.category === params.get('category') && item.brand === brand?.name)
        .sort((a, b) => a.model.localeCompare(b.model))
        .map((item) => ({
          componentId: item.id,
          model: item.model,
          displayName: item.displayName,
        }));
      return HttpResponse.json({ items });
    }),

    // Subida de fotos: primero se pide dónde enviarlas y luego se envía el archivo crudo
    http.post(api('/seller/offers/images/presign'), async ({ request }) => {
      const ctx = guard(request);
      if (ctx.response) return ctx.response;
      if (!ctx.store.isVerified) return notVerified();
      const parsed = presignBodySchema.safeParse(await request.json().catch(() => null));
      if (!parsed.success) return error(422, 'FILE_REJECTED', errorCodes.FILE_REJECTED.message);
      const name = `${crypto.randomUUID()}.${parsed.data.mimeType === 'image/png' ? 'png' : 'jpg'}`;
      return HttpResponse.json({
        uploadUrl: `/api/v1/seller/offers/images/${name}`,
        storageKey: `offers/${ctx.store.id}/${name}`,
      });
    }),

    http.put(api('/seller/offers/images/:name'), async ({ params, request }) => {
      const ctx = guard(request);
      if (ctx.response) return ctx.response;
      if (!ctx.store.isVerified) return notVerified();
      const type = request.headers.get('content-type')?.split(';')[0].trim();
      const bytes = await request.arrayBuffer();
      if (
        !imageMimeTypes.includes(type) ||
        bytes.byteLength === 0 ||
        bytes.byteLength > MAX_IMAGE_BYTES
      ) {
        return error(422, 'FILE_REJECTED', errorCodes.FILE_REJECTED.message);
      }
      uploaded.add(`offers/${ctx.store.id}/${params.name}`);
      return new HttpResponse(null, { status: 204 });
    }),

    http.post(api('/seller/offers'), async ({ request }) => {
      const ctx = guard(request);
      if (ctx.response) return ctx.response;
      if (!ctx.store.isVerified) return notVerified();
      const parsed = createOfferBodySchema.safeParse(await request.json().catch(() => null));
      if (!parsed.success) return error(422, 'VALIDATION_ERROR', 'Hay datos que no son válidos.');
      const body = parsed.data;
      const component = components.find((item) => item.id === body.componentId);
      if (!component) {
        return error(404, 'COMPONENT_NOT_FOUND', errorCodes.COMPONENT_NOT_FOUND.message);
      }
      const duplicate = offers.some(
        (offer) =>
          offer.ownerId === ctx.user.id &&
          offer.component.id === component.id &&
          offer.condition === body.condition,
      );
      if (duplicate) return error(409, 'OFFER_DUPLICATE', errorCodes.OFFER_DUPLICATE.message);
      const ownPrefix = `offers/${ctx.store.id}/`;
      const badKey = body.imageKeys.find((key) => !key.startsWith(ownPrefix) || !uploaded.has(key));
      if (badKey || new Set(body.imageKeys).size !== body.imageKeys.length) {
        return error(422, 'VALIDATION_ERROR', 'Una de las fotos no existe o no es tuya.');
      }
      const now = new Date().toISOString();
      const offer = {
        ownerId: ctx.user.id,
        offerId: crypto.randomUUID(),
        status: body.draft ? 'draft' : 'active',
        priceCop: body.priceCop,
        condition: body.condition,
        warrantyMonths: body.warrantyMonths,
        description: body.description,
        sku: body.sku,
        stock: body.stock,
        outOfStock: body.stock === 0,
        publishedAt: now,
        updatedAt: now,
        component: {
          id: component.id,
          category: component.category,
          brand: component.brand,
          model: component.model,
          displayName: component.displayName,
        },
        images: body.imageKeys.map((key, position) => ({ key, url: `/storage/${key}`, position })),
      };
      offers = [offer, ...offers];
      return HttpResponse.json({ offer: publicOffer(offer) }, { status: 201 });
    }),

    // CSV de inventario: exportar todo y volver a importarlo (todo o nada, con dryRun)
    http.get(api('/seller/offers/export.csv'), ({ request }) => {
      const ctx = guard(request);
      if (ctx.response) return ctx.response;
      const rows = offers
        .filter((offer) => offer.ownerId === ctx.user.id)
        .map((offer) =>
          [
            offer.component.id,
            offer.component.displayName,
            offer.component.brand,
            offer.component.category,
            offer.condition,
            offer.priceCop,
            offer.warrantyMonths,
            offer.stock ?? '',
            offer.sku ?? '',
            offer.status,
            offer.description ?? '',
          ].map(csvCell),
        );
      const text = [inventoryCsvColumns, ...rows].map((row) => row.join(',')).join('\r\n');
      return new HttpResponse(`\uFEFF${text}\r\n`, {
        headers: { 'Content-Type': 'text/csv; charset=utf-8' },
      });
    }),

    http.post(api('/seller/offers/import'), async ({ request }) => {
      const ctx = guard(request);
      if (ctx.response) return ctx.response;
      if (!ctx.store.isVerified) return notVerified();
      const dryRun = new URL(request.url).searchParams.get('dryRun') === 'true';
      const parsed = parseImport(await request.text());
      if (parsed.errors.length > 0) {
        return HttpResponse.json(
          {
            code: 'VALIDATION_ERROR',
            message: 'Hay datos que no son válidos.',
            details: { errors: parsed.errors.slice(0, 50) },
            requestId: 'mock-request',
          },
          { status: 422 },
        );
      }
      let created = 0;
      let updated = 0;
      let unchanged = 0;
      const now = new Date().toISOString();
      for (const row of parsed.rows) {
        const existing = offers.find(
          (offer) =>
            offer.ownerId === ctx.user.id &&
            offer.component.id === row.componentId &&
            offer.condition === row.condition,
        );
        const fields = {
          priceCop: row.priceCop,
          warrantyMonths: row.warrantyMonths,
          stock: row.stock,
          sku: row.sku,
          status: row.status,
          description: row.description,
        };
        if (!existing) created += 1;
        else if (
          Object.entries(fields).every(([key, value]) => (existing[key] ?? null) === value)
        ) {
          unchanged += 1;
        } else updated += 1;
        if (dryRun) continue;
        if (existing) replace(existing, fields);
        else {
          const component = components.find((item) => item.id === row.componentId);
          offers = [
            {
              ownerId: ctx.user.id,
              offerId: crypto.randomUUID(),
              condition: row.condition,
              publishedAt: now,
              updatedAt: now,
              outOfStock: row.stock === 0,
              component: {
                id: component.id,
                category: component.category,
                brand: component.brand,
                model: component.model,
                displayName: component.displayName,
              },
              images: [],
              ...fields,
            },
            ...offers,
          ];
        }
      }
      return HttpResponse.json({ dryRun, total: parsed.rows.length, created, updated, unchanged });
    }),

    http.get(api('/seller/offers'), ({ request }) => {
      const ctx = guard(request);
      if (ctx.response) return ctx.response;
      const items = offers
        .filter((offer) => offer.ownerId === ctx.user.id)
        .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
        .map(publicOffer);
      return HttpResponse.json({ items });
    }),

    http.patch(api('/seller/offers/:id/visibility'), async ({ params, request }) => {
      const ctx = guard(request);
      if (ctx.response) return ctx.response;
      if (!ctx.store.isVerified) return notVerified();
      const offer = ownOffer(ctx.user, params.id);
      if (!offer) return notFound();
      const parsed = visibilityBodySchema.safeParse(await request.json().catch(() => null));
      if (!parsed.success) return error(422, 'VALIDATION_ERROR', 'Hay datos que no son válidos.');
      return HttpResponse.json({
        offer: publicOffer(replace(offer, { status: parsed.data.status })),
      });
    }),

    http.patch(api('/seller/offers/:id'), async ({ params, request }) => {
      const ctx = guard(request);
      if (ctx.response) return ctx.response;
      if (!ctx.store.isVerified) return notVerified();
      const offer = ownOffer(ctx.user, params.id);
      if (!offer) return notFound();
      const parsed = updateOfferBodySchema.safeParse(await request.json().catch(() => null));
      if (!parsed.success) return error(422, 'VALIDATION_ERROR', 'Hay datos que no son válidos.');
      const { imageKeys, ...fields } = parsed.data;
      if (imageKeys) {
        const known = new Set(offer.images.map((image) => image.key));
        const ownPrefix = `offers/${ctx.store.id}/`;
        const bad = imageKeys.find(
          (key) => !known.has(key) && !(key.startsWith(ownPrefix) && uploaded.has(key)),
        );
        if (bad || new Set(imageKeys).size !== imageKeys.length) {
          return error(422, 'VALIDATION_ERROR', 'Una de las fotos no existe o no es tuya.');
        }
        fields.images = imageKeys.map((key, position) => ({
          key,
          url: `/storage/${key}`,
          position,
        }));
      }
      return HttpResponse.json({ offer: publicOffer(replace(offer, fields)) });
    }),

    http.delete(api('/seller/offers/:id'), ({ params, request }) => {
      const ctx = guard(request);
      if (ctx.response) return ctx.response;
      const offer = ownOffer(ctx.user, params.id);
      if (!offer) return notFound();
      offers = offers.filter((item) => item !== offer);
      return new HttpResponse(null, { status: 204 });
    }),
  ];
}

/** Códigos y mensajes en español por columna, como los de la API (import-errors.js). */
const ISSUES = {
  componentId: [
    'INVALID_COMPONENT_ID',
    'El identificador del producto no es válido (debe ser el componentId del catálogo).',
  ],
  condition: ['INVALID_CONDITION', 'El estado debe ser "new" (nuevo) o "used" (usado).'],
  warrantyMonths: [
    'INVALID_WARRANTY',
    'La garantía debe ser un número entero de meses entre 0 y 120.',
  ],
  stock: [
    'INVALID_STOCK',
    'Las existencias deben ser un número entero entre 0 y 1.000.000 (vacío = sin control).',
  ],
  sku: ['INVALID_SKU', 'El SKU debe tener entre 1 y 60 caracteres.'],
  status: ['INVALID_STATUS', 'El estado de publicación debe ser "active", "paused" o "draft".'],
  description: ['INVALID_DESCRIPTION', 'La descripción admite hasta 1000 caracteres.'],
};

function describeIssue(column, raw) {
  if (raw[column] === undefined && column) {
    return {
      column,
      code: 'REQUIRED',
      message: `Falta el dato obligatorio de la columna ${column}.`,
    };
  }
  if (column === 'priceCop') {
    return {
      column,
      code: 'INVALID_PRICE',
      message:
        typeof raw.priceCop === 'number' && raw.priceCop <= 0
          ? 'El precio debe ser mayor que 0.'
          : 'El precio debe ser un número entero en pesos, sin puntos, comas ni símbolos.',
    };
  }
  const known = ISSUES[column];
  if (known) return { column, code: known[0], message: known[1] };
  return { column: column || null, code: 'INVALID_VALUE', message: 'El valor no es válido.' };
}

/** Una celda del CSV: entre comillas si lleva coma, comillas o saltos de línea. */
const csvCell = (value) => {
  const text = String(value ?? '');
  return /[",;\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** Divide un CSV en filas de celdas (comillas; coma o punto y coma como separador). */
function splitCsv(text) {
  const clean = text.replace(/^\uFEFF/, '');
  const first = clean.split(/\r?\n/)[0];
  const delimiter = (first.match(/;/g) ?? []).length > (first.match(/,/g) ?? []).length ? ';' : ',';
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < clean.length; i += 1) {
    const char = clean[i];
    if (quoted) {
      if (char === '"' && clean[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === delimiter) {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && clean[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += char;
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((value) => value.trim() !== ''));
}

/** Lee y valida el CSV; los errores llevan la línea del archivo, la columna y el motivo. */
function parseImport(text) {
  const [header, ...body] = splitCsv(text);
  const errors = [];
  if (!header) {
    return {
      rows: [],
      errors: [{ line: 1, column: null, code: 'REQUIRED', message: 'El archivo está vacío.' }],
    };
  }
  const names = header.map((name) => name.trim());
  for (const required of ['componentId', 'condition', 'priceCop']) {
    if (!names.includes(required)) {
      errors.push({
        line: 1,
        column: required,
        code: 'REQUIRED',
        message: `Falta la columna ${required}.`,
      });
    }
  }
  if (body.length > MAX_IMPORT_ROWS) {
    errors.push({
      line: 1,
      column: null,
      code: 'INVALID_VALUE',
      message: `Máximo ${MAX_IMPORT_ROWS} filas.`,
    });
  }
  if (errors.length > 0) return { rows: [], errors };
  const rows = [];
  body.forEach((cells, index) => {
    const line = index + 2;
    const raw = {};
    names.forEach((name, position) => {
      if (['product', 'brand', 'category', ''].includes(name)) return;
      const value = (cells[position] ?? '').trim();
      if (value === '') return;
      raw[name] = ['priceCop', 'warrantyMonths', 'stock'].includes(name) ? Number(value) : value;
    });
    const result = importRowSchema.safeParse(raw);
    if (result.success) rows.push(result.data);
    else {
      for (const issue of result.error.issues) {
        errors.push({ line, ...describeIssue(String(issue.path[0] ?? ''), raw) });
      }
    }
  });
  return { rows, errors };
}
