import { z } from 'zod';
import { componentCategorySchema } from './catalog.js';

const MAX_IMAGES = 5;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const imageMimeTypes = ['image/jpeg', 'image/png'];

const priceCop = z
  .number()
  .int('El precio debe ser un número entero')
  .positive('El precio debe ser mayor que 0')
  .max(999_999_999_999, 'Máximo 12 dígitos');
const warrantyMonths = z.number().int().min(0).max(120);
const description = z.string().trim().max(1000).nullable();
const imageKeys = z.array(z.string().min(1).max(300)).max(MAX_IMAGES, 'Máximo 5 fotos');
/** Existencias: `null` = sin control de existencias; 0 = agotado (la oferta se oculta del catálogo). */
const stock = z.number().int().min(0).max(1_000_000).nullable();
const sku = z.string().trim().min(1).max(60).nullable();

/** Crear oferta: el vendedor solo completa precio, estado, garantía, descripción y fotos. */
export const createOfferBodySchema = z.strictObject({
  componentId: z.guid(),
  priceCop,
  condition: z.enum(['new', 'used']),
  warrantyMonths: warrantyMonths.default(0),
  description: description.default(null),
  imageKeys: imageKeys.default([]),
  stock: stock.default(null),
  sku: sku.default(null),
  /** `true` la guarda como borrador: no se publica ni exige comercio verificado. */
  draft: z.boolean().default(false),
});

/** Editar oferta: el producto y su estado (nuevo/usado) no cambian; para eso se publica otra. */
export const updateOfferBodySchema = z
  .strictObject({ priceCop, warrantyMonths, description, imageKeys, stock, sku })
  .partial()
  .refine((body) => Object.keys(body).length > 0, { message: 'Envía al menos un campo' });

/** Activar o pausar. Activar un borrador lo publica (exige comercio verificado). */
export const visibilityBodySchema = z.strictObject({ status: z.enum(['active', 'paused']) });

export const offerIdParamsSchema = z.object({ id: z.guid() });

export const presignBodySchema = z.strictObject({
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.enum(imageMimeTypes, { error: 'La foto debe ser JPG o PNG' }),
  sizeBytes: z.number().int().positive().max(MAX_IMAGE_BYTES, 'Cada foto puede pesar hasta 5 MB'),
});

export const presignResponseSchema = z.object({
  uploadUrl: z.string(),
  storageKey: z.string(),
});

export const sellerOfferSchema = z.object({
  offerId: z.guid(),
  status: z.enum(['active', 'paused', 'draft']),
  priceCop: z.number(),
  condition: z.enum(['new', 'used']),
  warrantyMonths: z.number(),
  description: z.string().nullable(),
  /** Opcionales para no romper respuestas anteriores. */
  sku: z.string().nullish(),
  /** `null` = sin control de existencias. */
  stock: z.number().nullish(),
  /** `true` si las existencias llegaron a 0: la oferta está oculta del catálogo aunque esté activa. */
  outOfStock: z.boolean().optional(),
  publishedAt: z.string(),
  updatedAt: z.string(),
  component: z.object({
    id: z.guid(),
    category: componentCategorySchema,
    brand: z.string(),
    model: z.string(),
    displayName: z.string(),
  }),
  images: z.array(z.object({ key: z.string(), url: z.string(), position: z.number() })),
});

export const sellerOfferResponseSchema = z.object({ offer: sellerOfferSchema });
export const sellerOffersResponseSchema = z.object({ items: z.array(sellerOfferSchema) });

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha en formato AAAA-MM-DD');

/** Rango del panel (días en hora de Colombia). Por defecto, los últimos 7 días; máximo 90. */
export const analyticsSummaryQuerySchema = z
  .object({ from: day.optional(), to: day.optional() })
  .refine((q) => !q.from || !q.to || q.from <= q.to, {
    message: '"from" no puede ser posterior a "to"',
  });

export const analyticsSummarySchema = z.object({
  totals: z.object({
    views: z.number(),
    whatsappClicks: z.number(),
    activeOffers: z.number(),
    pausedOffers: z.number(),
    /** Borradores sin publicar; opcional para no romper respuestas anteriores. */
    draftOffers: z.number().optional(),
  }),
  daily: z.array(z.object({ day: day, views: z.number(), whatsappClicks: z.number() })),
  /** El periodo inmediatamente anterior, de la misma duración (para comparar sin una segunda llamada). */
  previous: z
    .object({
      from: day,
      to: day,
      totals: z.object({ views: z.number(), whatsappClicks: z.number() }),
    })
    .optional(),
});

/** GET /seller/analytics/top-offers: mismo rango que el resumen y un tope de ofertas (1 a 20, por defecto 5). */
export const topOffersQuerySchema = z
  .object({
    from: day.optional(),
    to: day.optional(),
    limit: z.coerce.number().int().min(1).max(20).default(5),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, {
    message: '"from" no puede ser posterior a "to"',
  });

export const topOfferSchema = z.object({
  offerId: z.guid(),
  views: z.number(),
  whatsappClicks: z.number(),
  displayName: z.string().nullable(),
  category: z.string().nullable(),
  priceCop: z.number().nullable(),
  /** `deleted` si la oferta se dio de baja después de recibir eventos. */
  status: z.enum(['active', 'paused', 'draft', 'deleted']).nullable(),
});

export const topOffersResponseSchema = z.object({ items: z.array(topOfferSchema) });

/** GET /seller/analytics/by-hour: vistas y clics por hora del día (0 a 23, hora de Colombia). */
export const byHourResponseSchema = z.object({
  hours: z.array(
    z.object({
      hour: z.number().int().min(0).max(23),
      views: z.number(),
      whatsappClicks: z.number(),
    }),
  ),
});

/** Columnas del CSV de inventario (exportación e importación). */
export const inventoryCsvColumns = [
  'componentId',
  'product',
  'brand',
  'category',
  'condition',
  'priceCop',
  'warrantyMonths',
  'stock',
  'sku',
  'status',
  'description',
];

/** Una fila del CSV de importación. `product`, `brand` y `category` son informativas: se ignoran. */
export const importRowSchema = z.strictObject({
  componentId: z.guid(),
  condition: z.enum(['new', 'used']),
  priceCop,
  warrantyMonths: warrantyMonths.default(0),
  stock: stock.default(null),
  sku: sku.default(null),
  status: z.enum(['active', 'paused', 'draft']).default('active'),
  description: description.default(null),
});

export const MAX_IMPORT_ROWS = 500;

export const importResponseSchema = z.object({
  dryRun: z.boolean(),
  total: z.number(),
  created: z.number(),
  /** Filas que cambian algo de una oferta que ya existía. */
  updated: z.number(),
  /** Filas que coinciden con lo ya guardado y no modifican nada. */
  unchanged: z.number(),
});

/** Códigos estables de los errores por fila de la importación (`details.errors[].code`). */
export const importErrorCodes = [
  'REQUIRED',
  'INVALID_COMPONENT_ID',
  'INVALID_CONDITION',
  'INVALID_PRICE',
  'INVALID_WARRANTY',
  'INVALID_STOCK',
  'INVALID_SKU',
  'INVALID_STATUS',
  'INVALID_DESCRIPTION',
  'INVALID_VALUE',
  'DUPLICATE_ROW',
  'UNKNOWN_COMPONENT',
];

export const importErrorSchema = z.object({
  line: z.number().int(),
  column: z.string().nullable(),
  code: z.enum(importErrorCodes),
  message: z.string(),
});

/** Notificaciones del vendedor (la campana). */
export const notificationSchema = z.object({
  id: z.guid(),
  kind: z.string(),
  title: z.string(),
  body: z.string().nullable(),
  data: z.record(z.string(), z.unknown()),
  createdAt: z.string(),
  read: z.boolean(),
});

export const notificationsQuerySchema = z.object({
  unread: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .default(false),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const notificationsResponseSchema = z.object({
  items: z.array(notificationSchema),
  unreadCount: z.number(),
});
