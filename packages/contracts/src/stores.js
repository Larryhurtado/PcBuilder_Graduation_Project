import { z } from 'zod';
import { authResponseSchema } from './auth.js';

/** Celular colombiano en formato E.164: +57 seguido de 10 dígitos que empiezan en 3. */
export const whatsappE164Schema = z
  .string()
  .regex(/^\+573\d{9}$/, 'Debe ser un celular colombiano: +57 y 10 dígitos que empiezan en 3');

const legalName = z.string().trim().min(2).max(200);
const tradeName = z.string().trim().min(2).max(120);

/** Marcadores que se pueden usar en la plantilla del mensaje de WhatsApp. */
export const whatsappTemplatePlaceholders = ['producto', 'precio', 'plataforma'];

/**
 * Plantilla del mensaje prellenado de WhatsApp de una tienda (hasta 300 caracteres). Puede usar
 * {producto}, {precio} y {plataforma}; cualquier otro marcador entre llaves se rechaza.
 */
export const whatsappTemplateSchema = z
  .string()
  .trim()
  .min(1)
  .max(300)
  .refine(
    (text) =>
      [...text.matchAll(/\{([^{}]*)\}/g)].every((m) => whatsappTemplatePlaceholders.includes(m[1])),
    { message: 'Solo se permiten los marcadores {producto}, {precio} y {plataforma}' },
  );

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora en formato HH:MM (24 horas)');

/** Un día de atención: hora de apertura y de cierre, o `null` si ese día no abre. */
const openingDay = z
  .strictObject({ open: hhmm, close: hhmm })
  .refine((day) => day.open < day.close, {
    message: 'La hora de cierre debe ser después de la de apertura',
  })
  .nullable();

export const weekdayKeys = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
];

/**
 * Horario de atención: un objeto con los días de la semana en inglés (`monday` … `sunday`). Cada
 * día es `{ open: "09:00", close: "18:00" }` o `null` (cerrado); un día ausente se muestra como
 * "sin información". `notes` es un texto libre opcional (p. ej. "Festivos cerrado").
 * Ejemplo: `{ "monday": { "open": "09:00", "close": "18:00" }, "sunday": null, "notes": "..." }`.
 */
export const openingHoursSchema = z.strictObject({
  monday: openingDay.optional(),
  tuesday: openingDay.optional(),
  wednesday: openingDay.optional(),
  thursday: openingDay.optional(),
  friday: openingDay.optional(),
  saturday: openingDay.optional(),
  sunday: openingDay.optional(),
  notes: z.string().trim().max(200).optional(),
});

/** Lo que se lee del horario guardado: tolerante, para no romper pantallas si cambia la forma. */
const openingHoursRead = z.record(z.string(), z.unknown());

const contactEmail = z.string().trim().toLowerCase().email().max(254);
const website = z
  .string()
  .trim()
  .max(300)
  .url()
  .refine((url) => /^https?:\/\//i.test(url), {
    message: 'La dirección debe empezar por http:// o https://',
  });

export const verificationStatusValues = [
  'not_submitted',
  'pending_review',
  'correction_requested',
  'approved',
  'rejected',
  'suspended',
];

export const convertBodySchema = z.strictObject({ legalName, tradeName });

/** Todos los campos son opcionales, pero debe venir al menos uno. Los que exige la verificación no aceptan null. */
export const updateStoreBodySchema = z
  .strictObject({
    legalName,
    tradeName,
    nit: z
      .string()
      .regex(/^[0-9]{8,10}-[0-9]$/, 'NIT con dígito de verificación, p. ej. 900123456-7'),
    description: z.string().trim().max(1000).nullable(),
    whatsappE164: whatsappE164Schema,
    department: z.string().trim().min(2).max(80),
    city: z.string().trim().min(2).max(80),
    address: z.string().trim().min(3).max(200),
    commercialCenter: z.string().trim().max(120).nullable(),
    latitude: z.number().min(-90).max(90).nullable(),
    longitude: z.number().min(-180).max(180).nullable(),
    openingHours: openingHoursSchema.nullable(),
    whatsappTemplate: whatsappTemplateSchema.nullable(),
    contactEmail: contactEmail.nullable(),
    website: website.nullable(),
    /** `true` pausa todo el catálogo de la tienda; al reanudarlo cada oferta conserva su estado. */
    catalogPaused: z.boolean(),
    /** Avisa cuando una oferta con control de existencias baja a este número o menos; `null` = sin alerta. */
    lowStockThreshold: z.number().int().min(1).max(1000).nullable(),
    /** Clave del logo ya subido (paso 2 de la subida); `null` lo quita. */
    logoKey: z.string().max(300).nullable(),
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, { message: 'Envía al menos un campo' });

export const storeSchema = z.object({
  id: z.guid(),
  legalName: z.string(),
  tradeName: z.string(),
  nit: z.string().nullable(),
  description: z.string().nullable(),
  logoUrl: z.string().nullable(),
  whatsappE164: z.string().nullable(),
  department: z.string().nullable(),
  city: z.string().nullable(),
  address: z.string().nullable(),
  commercialCenter: z.string().nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  openingHours: openingHoursRead.nullable(),
  /** Los campos nuevos son opcionales para no romper respuestas anteriores. */
  whatsappTemplate: z.string().nullish(),
  contactEmail: z.string().nullish(),
  website: z.string().nullish(),
  catalogPaused: z.boolean().optional(),
  lowStockThreshold: z.number().int().nullish(),
  isVerified: z.boolean(),
});

export const storeResponseSchema = z.object({ store: storeSchema });

/** Respuesta de POST /seller/convert: la tienda y la sesión nueva (token con rol vendedor). */
export const convertResponseSchema = authResponseSchema.extend({ store: storeSchema });

/** GET /stores: filtros opcionales sobre los comercios verificados. */
export const publicStoresQuerySchema = z.object({
  q: z.string().trim().min(2).max(80).optional(),
  city: z.string().trim().min(2).max(80).optional(),
  /** Centro comercial (sin distinguir mayúsculas), p. ej. "C.C. Pasarela". */
  commercialCenter: z.string().trim().min(2).max(120).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

/** GET /stores/{id} */
export const publicStoreParamsSchema = z.object({ id: z.guid() });

/** Lo que se muestra de un comercio verificado: nunca la razón social ni el NIT. */
export const publicStoreSchema = z.object({
  id: z.guid(),
  name: z.string(),
  description: z.string().nullable(),
  logoUrl: z.string().nullable(),
  department: z.string().nullable(),
  city: z.string().nullable(),
  commercialCenter: z.string().nullable(),
  address: z.string().nullable(),
  whatsappE164: z.string().nullable(),
  offersCount: z.number(),
  /** Opcionales para no romper respuestas anteriores. */
  openingHours: openingHoursRead.nullish(),
  website: z.string().nullish(),
  contactEmail: z.string().nullish(),
  whatsappTemplate: z.string().nullish(),
});

/** GET /support: número de soporte por WhatsApp de la plataforma (o `null` si no está configurado). */
export const supportResponseSchema = z.object({ whatsappE164: z.string().nullable() });

export const publicStoresResponseSchema = z.object({ items: z.array(publicStoreSchema) });

export const verificationStatusSchema = z.object({
  status: z.enum(verificationStatusValues),
  submittedAt: z.string().nullable(),
  reviewerNote: z.string().nullable(),
  deadlineAt: z.string().nullable(),
  canReapplyAt: z.string().nullable(),
});
