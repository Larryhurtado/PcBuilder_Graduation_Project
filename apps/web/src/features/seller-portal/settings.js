import { weekdayKeys, whatsappTemplatePlaceholders } from '@hw/contracts';
import { LOCATIONS, OTHER_LOCATION, resolveLocation } from '../seller/locations.js';

const NIT_PATTERN = /^[0-9]{8,10}-[0-9]$/;

/** Razón social y NIT no se editan mientras la verificación está en curso, aprobada o suspendida. */
export function identityLocked(status) {
  return ['pending_review', 'approved', 'suspended'].includes(status);
}

/** Qué ubicación del selector corresponde a lo guardado en la tienda ('' si aún no hay ciudad). */
function locationOf(store) {
  if (!store.city) return '';
  const found = LOCATIONS.find(
    (item) =>
      item.city === store.city &&
      item.department === store.department &&
      item.commercialCenter === store.commercialCenter,
  );
  return found ? found.id : OTHER_LOCATION;
}

export const TEMPLATE_MAX = 300;
export const LOW_STOCK_MIN = 1;
export const LOW_STOCK_MAX = 1000;
/** Umbral sugerido al activar la alerta de bajo stock. */
export const LOW_STOCK_DEFAULT = 5;

/** Umbral de bajo stock como entero de 1 a 1000, o null si el texto no sirve. */
export function parseLowStock(text) {
  const clean = String(text).trim();
  if (!/^\d+$/.test(clean)) return null;
  const value = Number(clean);
  return value >= LOW_STOCK_MIN && value <= LOW_STOCK_MAX ? value : null;
}
const DEFAULT_OPEN = '09:00';
const DEFAULT_CLOSE = '18:00';

/** Los días de la semana, en el orden y con los nombres que ve el vendedor. */
export const WEEKDAYS = weekdayKeys.map((key, index) => ({
  key,
  label: ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'][index],
}));

/**
 * El horario guardado como lo edita el formulario: por día, abierto o cerrado y las horas. Un día
 * sin información (ausente) se muestra cerrado, con las horas habituales listas por si se abre.
 */
export function hoursDraft(openingHours) {
  const days = {};
  for (const { key } of WEEKDAYS) {
    const day = openingHours?.[key];
    days[key] = day
      ? { open: true, from: day.open, to: day.close }
      : { open: false, from: DEFAULT_OPEN, to: DEFAULT_CLOSE };
  }
  const notes = typeof openingHours?.notes === 'string' ? openingHours.notes : '';
  return { days, notes };
}

/** El horario del formulario como lo recibe la API: cada día { open, close } o null (cerrado). */
export function hoursPayload(hours) {
  const payload = {};
  for (const { key } of WEEKDAYS) {
    const day = hours.days[key];
    payload[key] = day.open ? { open: day.from, close: day.to } : null;
  }
  const notes = hours.notes.trim();
  if (notes) payload.notes = notes;
  return payload;
}

/** Texto de cada día para mostrar el horario guardado, p. ej. "9:00 a. m. – 6:00 p. m." o "Cerrado". */
export function describeHours(openingHours) {
  if (!openingHours) return null;
  const rows = WEEKDAYS.flatMap(({ key, label }) => {
    const day = openingHours[key];
    if (day === undefined) return [];
    return [{ key, label, text: day ? `${day.open} – ${day.close}` : 'Cerrado' }];
  });
  const notes = typeof openingHours.notes === 'string' ? openingHours.notes.trim() : '';
  return rows.length > 0 || notes ? { rows, notes } : null;
}

/**
 * Si la tienda está abierta en este momento, según su horario y la hora de Colombia. Devuelve el
 * estado (`open`, `opens-later`, `closed`, `closed-today` o `unknown` si ese día no tiene
 * información), la clave del día y las horas de hoy; null si no hay horario.
 * @param {Record<string, any> | null | undefined} openingHours
 * @param {Date} [now]
 */
export function openStatus(openingHours, now = new Date()) {
  if (!openingHours) return null;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Bogota',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type) => parts.find((part) => part.type === type)?.value ?? '';
  const key = get('weekday').toLowerCase();
  const time = `${get('hour')}:${get('minute')}`;
  const day = openingHours[key];
  if (day === undefined) return { state: 'unknown', key };
  if (day === null) return { state: 'closed-today', key };
  const hours = { key, open: day.open, close: day.close };
  if (time < day.open) return { state: 'opens-later', ...hours };
  if (time >= day.close) return { state: 'closed', ...hours };
  return { state: 'open', ...hours };
}

const sameHours = (a, b) => JSON.stringify(hoursPayload(a)) === JSON.stringify(hoursPayload(b));

/** Borrador del formulario con lo que hoy tiene guardado la tienda. */
export function draftFromStore(store) {
  const location = locationOf(store);
  return {
    tradeName: store.tradeName ?? '',
    legalName: store.legalName ?? '',
    nit: store.nit ?? '',
    description: store.description ?? '',
    // Los 10 dígitos del celular, sin el +57
    whatsapp: store.whatsappE164 ? store.whatsappE164.replace(/^\+57/, '') : '',
    location,
    otherCity: location === OTHER_LOCATION ? (store.city ?? '') : '',
    otherDepartment: location === OTHER_LOCATION ? (store.department ?? '') : '',
    address: store.address ?? '',
    whatsappTemplate: store.whatsappTemplate ?? '',
    contactEmail: store.contactEmail ?? '',
    website: store.website ?? '',
    catalogPaused: store.catalogPaused === true,
    lowStockOn: store.lowStockThreshold != null,
    lowStock: String(store.lowStockThreshold ?? LOW_STOCK_DEFAULT),
    hours: hoursDraft(store.openingHours),
  };
}

const clean = (text) => text.trim();
const normalizeNit = (text) => text.trim().replace(/[.\s]/g, '');
const normalizePhone = (text) => text.trim().replace(/[\s-]/g, '');

/** Marcadores {entre llaves} de la plantilla que la plataforma no reconoce. */
function unknownMarkers(text) {
  return [...text.matchAll(/\{([^{}]*)\}/g)]
    .map((match) => match[1])
    .filter((name) => !whatsappTemplatePlaceholders.includes(name));
}

function isWebAddress(text) {
  if (text.length > 300 || !/^https?:\/\//i.test(text)) return false;
  try {
    return Boolean(new URL(text).hostname.includes('.'));
  } catch {
    return false;
  }
}

/**
 * Errores de cada campo (objeto vacío = se puede guardar). Mismas reglas del contrato de la API.
 * @param {ReturnType<typeof draftFromStore>} draft
 * @param {{ lockedIdentity: boolean }} options con la identidad bloqueada no se validan razón social ni NIT
 */
export function validateDraft(draft, { lockedIdentity }) {
  const errors = {};
  const trade = clean(draft.tradeName);
  if (trade.length < 2) errors.tradeName = 'Escribe el nombre comercial de tu tienda';
  else if (trade.length > 120) errors.tradeName = 'Máximo 120 caracteres';

  if (!lockedIdentity) {
    const legal = clean(draft.legalName);
    if (legal.length < 2) errors.legalName = 'Escribe la razón social de la empresa';
    else if (legal.length > 200) errors.legalName = 'Máximo 200 caracteres';
    const nit = normalizeNit(draft.nit);
    // El NIT es opcional hasta que se llene: se exige solo si el negocio ya lo tenía o se escribe algo
    if (nit !== '' && !NIT_PATTERN.test(nit)) {
      errors.nit = 'NIT con dígito de verificación, p. ej. 900234567-8';
    }
  }

  if (clean(draft.description).length > 1000) errors.description = 'Máximo 1000 caracteres';

  const phone = normalizePhone(draft.whatsapp);
  if (phone !== '' && !/^3[0-9]{9}$/.test(phone)) {
    errors.whatsapp = 'Celular colombiano: 10 dígitos que empiezan en 3';
  }

  const address = clean(draft.address);
  if (address !== '' && (address.length < 3 || address.length > 200)) {
    errors.address = 'Escribe la dirección o el número de local (3 a 200 caracteres)';
  }

  const template = clean(draft.whatsappTemplate);
  if (template.length > TEMPLATE_MAX) errors.whatsappTemplate = `Máximo ${TEMPLATE_MAX} caracteres`;
  else if (unknownMarkers(template).length > 0) {
    errors.whatsappTemplate = `Solo puedes usar ${whatsappTemplatePlaceholders
      .map((name) => `{${name}}`)
      .join(', ')}. No reconozco: ${unknownMarkers(template)
      .map((name) => `{${name}}`)
      .join(', ')}`;
  }

  if (draft.lowStockOn && parseLowStock(draft.lowStock) === null) {
    errors.lowStock = `Un número entero de ${LOW_STOCK_MIN} a ${LOW_STOCK_MAX}`;
  }

  const email = clean(draft.contactEmail);
  if (email !== '' && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    errors.contactEmail = 'Escribe un correo válido, p. ej. ventas@tutienda.com';
  }

  const website = clean(draft.website);
  if (website !== '' && !isWebAddress(website)) {
    errors.website = 'Debe empezar por http:// o https://, p. ej. https://tutienda.com';
  }

  for (const { key } of WEEKDAYS) {
    const day = draft.hours.days[key];
    if (!day.open) continue;
    if (!day.from || !day.to) errors[`hours.${key}`] = 'Indica la hora de apertura y la de cierre';
    else if (day.from >= day.to)
      errors[`hours.${key}`] = 'El cierre debe ser después de la apertura';
  }
  if (draft.hours.notes.trim().length > 200) errors.hoursNotes = 'Máximo 200 caracteres';

  if (draft.location === OTHER_LOCATION) {
    if (clean(draft.otherCity).length < 2) errors.otherCity = 'Escribe la ciudad';
    if (clean(draft.otherDepartment).length < 2) errors.otherDepartment = 'Escribe el departamento';
  }
  return errors;
}

/**
 * Solo los campos que cambiaron respecto de la tienda guardada, listos para PATCH /seller/store.
 * Los datos que la API no acepta vacíos (NIT, WhatsApp, dirección, ciudad…) no se envían si están
 * en blanco.
 */
export function toPatch(draft, store, { lockedIdentity }) {
  const patch = {};
  const trade = clean(draft.tradeName);
  if (trade !== store.tradeName) patch.tradeName = trade;

  if (!lockedIdentity) {
    const legal = clean(draft.legalName);
    if (legal !== store.legalName) patch.legalName = legal;
    const nit = normalizeNit(draft.nit);
    if (nit !== '' && nit !== (store.nit ?? '')) patch.nit = nit;
  }

  const description = clean(draft.description) || null;
  if (description !== (store.description ?? null)) patch.description = description;

  const phone = normalizePhone(draft.whatsapp);
  if (phone !== '' && `+57${phone}` !== store.whatsappE164) patch.whatsappE164 = `+57${phone}`;

  const address = clean(draft.address);
  if (address !== '' && address !== (store.address ?? '')) patch.address = address;

  if (draft.location !== '') {
    const place = resolveLocation(draft);
    if (place.city !== (store.city ?? '')) patch.city = place.city;
    if (place.department !== (store.department ?? '')) patch.department = place.department;
    // Solo si cambió la ubicación elegida: una tienda con un centro comercial que no está en la
    // lista (se guardó por otra vía) lo conserva mientras no se toque el selector.
    const moved = draft.location !== locationOf(store);
    if (moved && place.commercialCenter !== (store.commercialCenter ?? null)) {
      patch.commercialCenter = place.commercialCenter;
    }
  }

  // Estos se pueden vaciar: null los quita
  const template = clean(draft.whatsappTemplate) || null;
  if (template !== (store.whatsappTemplate ?? null)) patch.whatsappTemplate = template;
  const email = clean(draft.contactEmail).toLowerCase() || null;
  if (email !== (store.contactEmail ?? null)) patch.contactEmail = email;
  const website = clean(draft.website) || null;
  if (website !== (store.website ?? null)) patch.website = website;
  if (draft.catalogPaused !== (store.catalogPaused === true))
    patch.catalogPaused = draft.catalogPaused;
  const threshold = draft.lowStockOn ? parseLowStock(draft.lowStock) : null;
  if (
    threshold !== (store.lowStockThreshold ?? null) &&
    (!draft.lowStockOn || threshold !== null)
  ) {
    patch.lowStockThreshold = threshold;
  }
  if (!sameHours(draft.hours, hoursDraft(store.openingHours))) {
    patch.openingHours = hoursPayload(draft.hours);
  }
  return patch;
}

/** Datos que la verificación exige y todavía faltan en la tienda. */
export function missingForVerification(store) {
  const missing = [];
  if (!store.nit) missing.push('NIT');
  if (!store.whatsappE164) missing.push('WhatsApp de ventas');
  if (!store.city || !store.department) missing.push('Ciudad y departamento');
  if (!store.address) missing.push('Dirección');
  return missing;
}
