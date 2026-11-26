// Búsqueda de ofertas simulada: imita GET /offers de la API (apps/api/src/modules/offers/repository.js)
// con sus mismos filtros. Un dato desconocido (null) NO oculta la pieza: se mostrará como
// "no verificable". Es una función pura para poder usarla en el navegador, en las pruebas y en
// una API simulada local.
import { components, offers } from './data.js';

/** Normaliza para comparar: "LGA 1700" y "lga1700" son el mismo socket. */
const norm = (value) =>
  String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

const listParam = (params, key) =>
  params
    .getAll(key)
    .flatMap((value) => value.split(','))
    .map((value) => value.trim())
    .filter(Boolean);

const number = (params, key) => {
  const value = params.get(key);
  return value === null || value === '' ? undefined : Number(value);
};

// Filtros por atributos técnicos: la misma tabla que usa la API (repository.js). Cada fila dice qué
// parámetro de la consulta se compara con qué campo de `specs`, y solo aplica a su categoría. Un
// dato desconocido (null) deja pasar la pieza.

/** [parámetro, categoría, campo de specs, operador] */
const RANGE_FILTERS = [
  ['minCores', 'cpu', 'cores', '>='],
  ['minThreads', 'cpu', 'threads', '>='],
  ['minBaseClockGhz', 'cpu', 'baseClockGhz', '>='],
  ['minBoostClockGhz', 'cpu', 'boostClockGhz', '>='],
  ['maxTdpW', 'cpu', 'tdpW', '<='],
  ['maxTdpW', 'gpu', 'tdpW', '<='],
  ['minRamSlots', 'motherboard', 'ramSlots', '>='],
  ['minRamMaxGb', 'motherboard', 'ramMaxGb', '>='],
  ['minM2Slots', 'motherboard', 'm2Slots', '>='],
  ['minCapacityGb', 'ram', 'capacityGb', '>='],
  ['minCapacityGb', 'storage', 'capacityGb', '>='],
  ['minSpeedMhz', 'ram', 'speedMhz', '>='],
  ['maxCasLatency', 'ram', 'casLatency', '<='],
  ['minMemoryGb', 'gpu', 'memoryGb', '>='],
  ['maxSlotWidth', 'gpu', 'slotWidth', '<='],
];

/** [parámetro, categoría, campo de specs]: listas de texto (sin distinguir mayúsculas ni símbolos). */
const TEXT_LIST_FILTERS = [
  ['chipset', 'motherboard', 'chipset'],
  ['interface', 'gpu', 'interface'],
  ['interface', 'storage', 'interface'],
  ['efficiencyRating', 'psu', 'efficiencyRating'],
  ['modular', 'psu', 'modular'],
  ['storageType', 'storage', 'storageType'],
  ['form_factor', 'motherboard', 'formFactor'],
  ['form_factor', 'ram', 'formFactor'],
  ['form_factor', 'psu', 'formFactor'],
  ['form_factor', 'case', 'formFactor'],
  ['form_factor', 'storage', 'formFactor'],
];

/** [parámetro, categoría, campo de specs]: listas de enteros. */
const INT_LIST_FILTERS = [
  ['modulesQty', 'ram', 'modulesQty'],
  ['radiatorMm', 'cooler', 'radiatorMm'],
];

/** [parámetro, categoría, campo de specs]: sí/no. */
const FLAG_FILTERS = [
  ['hasIntegratedGraphics', 'cpu', 'hasIntegratedGraphics'],
  ['waterCooled', 'cooler', 'waterCooled'],
];

function matchesSpecFilters(specs, category, params) {
  const unknown = (value) => value === null || value === undefined;
  for (const [param, cat, field, op] of RANGE_FILTERS) {
    const wanted = number(params, param);
    if (category !== cat || wanted === undefined || unknown(specs[field])) continue;
    if (op === '>=' ? specs[field] < wanted : specs[field] > wanted) return false;
  }
  for (const [param, cat, field] of TEXT_LIST_FILTERS) {
    const wanted = listParam(params, param).map(norm);
    if (category !== cat || wanted.length === 0 || unknown(specs[field])) continue;
    if (!wanted.includes(norm(specs[field]))) return false;
  }
  for (const [param, cat, field] of INT_LIST_FILTERS) {
    const wanted = listParam(params, param).map(Number);
    if (category !== cat || wanted.length === 0 || unknown(specs[field])) continue;
    if (!wanted.includes(specs[field])) return false;
  }
  for (const [param, cat, field] of FLAG_FILTERS) {
    const wanted = params.get(param);
    if (category !== cat || wanted === null || unknown(specs[field])) continue;
    if (specs[field] !== (wanted === 'true')) return false;
  }
  // Tipos de memoria que admite la CPU: basta con que admita alguno de los pedidos
  const memoryTypes = listParam(params, 'memoryTypes').map(norm);
  if (category === 'cpu' && memoryTypes.length && !unknown(specs.memoryTypes)) {
    if (!specs.memoryTypes.map(norm).some((type) => memoryTypes.includes(type))) return false;
  }
  return true;
}

/** Filtros técnicos por categoría (los mismos que devuelve constraintsFor del motor). */
function matchesTechnical(specs, category, params) {
  const anyOf = (value, wanted) => wanted.map(norm).includes(norm(value));
  const sockets = listParam(params, 'socket');
  const ramTypes = listParam(params, 'ram_type');
  const coolerSockets = listParam(params, 'cooler_socket');
  const maxHeight = number(params, 'max_height_mm');
  const maxLength = number(params, 'max_length_mm');
  const supportsForm = params.get('supports_form_factor');
  const minGpuLength = number(params, 'min_gpu_length_mm');
  const minCoolerHeight = number(params, 'min_cooler_height_mm');
  const minWattage = number(params, 'min_wattage_w');

  if ((category === 'cpu' || category === 'motherboard') && sockets.length) {
    if (!anyOf(specs.socket, sockets)) return false;
  }
  if ((category === 'motherboard' || category === 'ram') && ramTypes.length) {
    if (!anyOf(specs.ramType, ramTypes)) return false;
  }
  if (category === 'cooler') {
    if (
      coolerSockets.length &&
      specs.sockets &&
      !specs.sockets.some((s) => anyOf(s, coolerSockets))
    )
      return false;
    if (maxHeight && specs.heightMm != null && specs.heightMm > maxHeight) return false;
  }
  if (category === 'gpu' && maxLength && specs.lengthMm != null && specs.lengthMm > maxLength) {
    return false;
  }
  if (category === 'case') {
    if (supportsForm && !specs.supportedMbFormFactors.map(norm).includes(norm(supportsForm)))
      return false;
    if (minGpuLength && specs.maxGpuLengthMm != null && specs.maxGpuLengthMm < minGpuLength)
      return false;
    if (
      minCoolerHeight &&
      specs.maxCoolerHeightMm != null &&
      specs.maxCoolerHeightMm < minCoolerHeight
    )
      return false;
  }
  if (category === 'psu' && minWattage && specs.wattageW < minWattage) return false;
  return matchesSpecFilters(specs, category, params);
}

const sorters = {
  newest: (a, b) => b.publishedAt.localeCompare(a.publishedAt),
  price_asc: (a, b) => a.priceCop - b.priceCop || a.offerId.localeCompare(b.offerId),
  price_desc: (a, b) => b.priceCop - a.priceCop || b.offerId.localeCompare(a.offerId),
};

/**
 * Forma de un listado: sin especificaciones, `images` ni `description` (solo van en GET /offers/{id}),
 * y con `imagesCount`, el total de fotos (la portada cuenta como una si no hay lista).
 */
const listShape = ({ images, description: _description, ...offer }) => ({
  ...offer,
  imagesCount: images?.length ?? (offer.coverImageUrl ? 1 : 0),
});
const withoutSpecs = ({ component: { specs: _specs, ...component }, ...offer }) =>
  listShape({ ...offer, component });

/**
 * @param {URLSearchParams} params parámetros de consulta de GET /offers
 * @returns {{ items: object[], nextCursor: string | null }}
 */
export function searchOffers(params = new URLSearchParams()) {
  const category = params.get('category');
  const q = params.get('q')?.trim().toLowerCase();
  const minPrice = number(params, 'minPrice');
  const maxPrice = number(params, 'maxPrice');
  const condition = params.get('condition');
  const city = params.get('city')?.toLowerCase();
  const center = params.get('commercialCenter')?.toLowerCase();
  const storeId = params.get('storeId');
  const componentId = params.get('componentId');
  const sort = params.get('sort') in sorters ? params.get('sort') : 'newest';
  const limit = Math.min(Math.max(number(params, 'limit') ?? 20, 1), 50);
  const includeSpecs = params.get('includeSpecs') === 'true';
  const offset = params.get('cursor') ? JSON.parse(atob(params.get('cursor'))).offset : 0;

  const matches = offers
    .filter(({ component, store, ...offer }) => {
      if (category && component.category !== category) return false;
      if (componentId && component.id !== componentId) return false;
      if (
        q &&
        !`${component.displayName} ${component.model} ${component.brand}`.toLowerCase().includes(q)
      )
        return false;
      if (minPrice !== undefined && offer.priceCop < minPrice) return false;
      if (maxPrice !== undefined && offer.priceCop > maxPrice) return false;
      if (condition && offer.condition !== condition) return false;
      if (city && store.city?.toLowerCase() !== city) return false;
      if (center && store.commercialCenter?.toLowerCase() !== center) return false;
      if (storeId && store.id !== storeId) return false;
      return category ? matchesTechnical(component.specs, category, params) : true;
    })
    .sort(sorters[sort]);

  const page = matches.slice(offset, offset + limit);
  const next = offset + limit;
  return {
    items: includeSpecs ? page.map(listShape) : page.map(withoutSpecs),
    nextCursor: next < matches.length ? btoa(JSON.stringify({ offset: next })) : null,
  };
}

/** GET /offers/featured: las más recientes, sin especificaciones (igual que la API). */
export function featuredOffers(limit = 8) {
  return { items: searchOffers(new URLSearchParams({ limit: String(limit) })).items };
}

/**
 * GET /catalog/search: buscador global (sugerencias de la barra superior). Piezas cuyo nombre,
 * modelo o marca contiene el texto, con su precio más bajo publicado; primero las que tienen ofertas.
 * @param {URLSearchParams} params parámetros de consulta (q y limit)
 * @returns {{ items: object[] }}
 */
export function searchComponents(params = new URLSearchParams()) {
  const q = params.get('q')?.trim().toLowerCase() ?? '';
  const limit = Math.min(Math.max(number(params, 'limit') ?? 8, 1), 20);
  const items = components
    .filter((component) =>
      `${component.displayName} ${component.model} ${component.brand}`.toLowerCase().includes(q),
    )
    .map((component) => {
      const prices = offers
        .filter((offer) => offer.component.id === component.id)
        .map((offer) => offer.priceCop);
      return {
        id: component.id,
        category: component.category,
        brand: component.brand,
        model: component.model,
        displayName: component.displayName,
        minPriceCop: prices.length > 0 ? Math.min(...prices) : null,
        offersCount: prices.length,
      };
    })
    .sort(
      (a, b) =>
        Number(b.offersCount > 0) - Number(a.offersCount > 0) ||
        a.displayName.localeCompare(b.displayName),
    );
  return { items: items.slice(0, limit) };
}
