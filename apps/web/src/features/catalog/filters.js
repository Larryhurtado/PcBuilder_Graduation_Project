import { componentCategories } from '@hw/contracts';
import { formatCOPAmount } from '../../shared/lib/format.js';
import { categoryLabels } from '../../shared/lib/specs.js';

/**
 * Filtros del catálogo. Viven en la URL (se pueden compartir y funcionan con "atrás") y usan los
 * mismos nombres que los parámetros de GET /offers. Un valor sin definir significa "sin filtro".
 */

export const PAGE_SIZE = 12;
export const DEFAULT_SORT = 'newest';

export const SORTS = [
  ['newest', 'Más reciente'],
  ['price_asc', 'Menor precio'],
  ['price_desc', 'Mayor precio'],
];

export const CONDITIONS = [
  ['new', 'Nuevo'],
  ['used', 'Usado'],
];

const sameOptions = (values) => values.map((value) => [value, value]);
const SOCKETS = sameOptions(['AM5', 'AM4', 'LGA 1700', 'LGA 1851']);
const DDR = sameOptions(['DDR5', 'DDR4']);

// Etiquetas de las opciones numéricas: "6 o más", "Hasta 65 W"…
const number = (value) => String(value).replace('.', ',');
const atLeast = (values, unit = '') =>
  values.map((value) => [String(value), `${number(value)}${unit && ` ${unit}`} o más`]);
const atMost = (values, unit = '') =>
  values.map((value) => [String(value), `Hasta ${number(value)}${unit && ` ${unit}`}`]);
const capacity = (values) =>
  values.map((gb) => [String(gb), gb >= 1000 ? `${number(gb / 1000)} TB o más` : `${gb} GB o más`]);

/**
 * Atributos técnicos que GET /offers sabe filtrar, por categoría, en el orden en que se muestran
 * (los más usados primero). `key` es el nombre del parámetro de la API. `multiple` permite varios
 * valores a la vez (lista); sin él es un solo valor: un mínimo, un máximo o un sí/no. Los textos de
 * las opciones de lista deben ser los valores de la base de datos (la API compara sin distinguir
 * mayúsculas, espacios ni guiones). Un componente con el dato desconocido nunca se oculta.
 */
export const FACETS = {
  cpu: [
    { key: 'socket', label: 'Socket de la placa base', multiple: true, options: SOCKETS },
    { key: 'minCores', label: 'Núcleos', options: atLeast([4, 6, 8, 12, 16]) },
    { key: 'maxTdpW', label: 'TDP', options: atMost([65, 95, 125, 170], 'W') },
    {
      key: 'minBoostClockGhz',
      label: 'Frecuencia turbo',
      options: atLeast([4, 4.5, 5, 5.5], 'GHz'),
    },
    { key: 'memoryTypes', label: 'Memoria compatible', multiple: true, options: DDR },
    {
      key: 'hasIntegratedGraphics',
      label: 'Gráficos integrados',
      options: [
        ['true', 'Con gráficos integrados'],
        ['false', 'Sin gráficos integrados'],
      ],
    },
    { key: 'minThreads', label: 'Hilos', options: atLeast([8, 12, 16, 24, 32]) },
    { key: 'minBaseClockGhz', label: 'Frecuencia base', options: atLeast([3, 3.5, 4], 'GHz') },
  ],
  motherboard: [
    { key: 'socket', label: 'Socket', multiple: true, options: SOCKETS },
    { key: 'ram_type', label: 'Tipo de memoria', multiple: true, options: DDR },
    {
      key: 'form_factor',
      label: 'Formato',
      multiple: true,
      options: sameOptions(['ATX', 'Micro ATX', 'Mini-ITX', 'EATX']),
    },
    {
      key: 'chipset',
      label: 'Chipset',
      multiple: true,
      options: sameOptions([
        'AMD A620',
        'AMD B550',
        'AMD B650',
        'AMD X670',
        'Intel H610',
        'Intel B760',
        'Intel Z790',
        'Intel Z890',
      ]),
    },
    { key: 'minM2Slots', label: 'Ranuras M.2', options: atLeast([2, 3, 4]) },
    { key: 'minRamSlots', label: 'Ranuras de memoria', options: atLeast([4]) },
    { key: 'minRamMaxGb', label: 'Memoria máxima', options: atLeast([64, 128, 192, 256], 'GB') },
  ],
  ram: [
    { key: 'ram_type', label: 'Tipo de memoria', multiple: true, options: DDR },
    { key: 'minCapacityGb', label: 'Capacidad total', options: atLeast([8, 16, 32, 64], 'GB') },
    {
      key: 'minSpeedMhz',
      label: 'Velocidad',
      options: atLeast([3200, 4800, 5600, 6000, 6400], 'MHz'),
    },
    {
      key: 'modulesQty',
      label: 'Módulos',
      multiple: true,
      options: [
        ['1', '1 módulo'],
        ['2', '2 módulos'],
        ['4', '4 módulos'],
      ],
    },
    {
      key: 'maxCasLatency',
      label: 'Latencia CAS',
      options: [16, 18, 30, 36].map((value) => [String(value), `CL ${value} o menos`]),
    },
    {
      key: 'form_factor',
      label: 'Formato',
      multiple: true,
      options: sameOptions(['DIMM', 'SO-DIMM']),
    },
  ],
  gpu: [
    {
      key: 'minMemoryGb',
      label: 'Memoria de video',
      options: atLeast([4, 6, 8, 12, 16, 24], 'GB'),
    },
    { key: 'maxTdpW', label: 'Consumo (TDP)', options: atMost([150, 200, 250, 300, 350], 'W') },
    {
      key: 'max_length_mm',
      label: 'Cabe en un gabinete de hasta',
      options: [
        ['250', '250 mm'],
        ['300', '300 mm'],
        ['330', '330 mm'],
        ['360', '360 mm'],
      ],
    },
    { key: 'maxSlotWidth', label: 'Ancho en ranuras', options: atMost([2, 2.5, 3], 'ranuras') },
    {
      key: 'interface',
      label: 'Interfaz',
      multiple: true,
      options: sameOptions(['PCIe 5.0 x16', 'PCIe 4.0 x16', 'PCIe 4.0 x8', 'PCIe 3.0 x16']),
    },
  ],
  psu: [
    {
      key: 'min_wattage_w',
      label: 'Potencia mínima',
      options: atLeast([450, 550, 650, 750, 850, 1000], 'W'),
    },
    {
      key: 'efficiencyRating',
      label: 'Certificación 80 PLUS',
      multiple: true,
      options: sameOptions([
        '80+ Bronze',
        '80+ Silver',
        '80+ Gold',
        '80+ Platinum',
        '80+ Titanium',
      ]),
    },
    {
      key: 'modular',
      label: 'Modularidad',
      multiple: true,
      options: [
        ['Full', 'Modular completa'],
        ['Semi-Modular', 'Semimodular'],
        ['Non-Modular', 'No modular'],
      ],
    },
    {
      key: 'form_factor',
      label: 'Formato',
      multiple: true,
      options: sameOptions(['ATX', 'SFX', 'SFX-L']),
    },
  ],
  case: [
    {
      key: 'supports_form_factor',
      label: 'Admite placas',
      options: sameOptions(['ATX', 'Micro ATX', 'Mini-ITX', 'EATX']),
    },
    {
      key: 'form_factor',
      label: 'Tipo de gabinete',
      multiple: true,
      options: sameOptions(['ATX Full Tower', 'ATX Mid Tower', 'ATX Mini Tower', 'Mini ITX Tower']),
    },
    {
      key: 'min_gpu_length_mm',
      label: 'Admite tarjeta gráfica de',
      options: atLeast([300, 330, 360, 400], 'mm'),
    },
    {
      key: 'min_cooler_height_mm',
      label: 'Admite disipador de',
      options: atLeast([150, 160, 170, 180], 'mm'),
    },
  ],
  cooler: [
    { key: 'cooler_socket', label: 'Socket compatible', multiple: true, options: SOCKETS },
    {
      key: 'waterCooled',
      label: 'Tipo',
      options: [
        ['false', 'Aire'],
        ['true', 'Líquida'],
      ],
    },
    { key: 'max_height_mm', label: 'Altura', options: atMost([140, 150, 160, 170], 'mm') },
    {
      key: 'radiatorMm',
      label: 'Radiador',
      multiple: true,
      options: [120, 240, 280, 360].map((value) => [String(value), `${value} mm`]),
    },
  ],
  storage: [
    { key: 'storageType', label: 'Tipo', multiple: true, options: sameOptions(['SSD', 'HDD']) },
    { key: 'interface', label: 'Interfaz', multiple: true, options: sameOptions(['NVMe', 'SATA']) },
    { key: 'minCapacityGb', label: 'Capacidad', options: capacity([250, 500, 1000, 2000, 4000]) },
    {
      key: 'form_factor',
      label: 'Formato',
      multiple: true,
      options: sameOptions(['M.2-2280', '2.5"', '3.5"']),
    },
  ],
};

/** Parámetros de los atributos técnicos (los mismos que acepta GET /offers). */
const TECHNICAL_KEYS = [
  ...new Set(Object.values(FACETS).flatMap((facets) => facets.map((facet) => facet.key))),
];
/** Los que admiten varios valores a la vez. */
const LIST_KEYS = [
  ...new Set(
    Object.values(FACETS).flatMap((facets) =>
      facets.filter((facet) => facet.multiple).map((facet) => facet.key),
    ),
  ),
];

const facetFor = (category, key) => FACETS[category]?.find((facet) => facet.key === key);

const unique = (values) => [...new Set(values)];
const isMoney = (value) => /^\d{1,12}$/.test(value ?? '');

/** Deja solo los atributos técnicos que existen para la categoría elegida. */
function sanitize(filters) {
  const result = { ...filters };
  for (const key of TECHNICAL_KEYS) {
    const facet = filters.category ? facetFor(filters.category, key) : undefined;
    const allowed = facet?.options.map(([value]) => value) ?? [];
    if (LIST_KEYS.includes(key)) {
      // los atributos en lista son siempre una lista (vacía si no hay ninguno)
      result[key] = (filters[key] ?? []).filter((value) => allowed.includes(value));
    } else {
      result[key] = allowed.includes(filters[key]) ? filters[key] : undefined;
    }
  }
  if (isMoney(result.minPrice) && isMoney(result.maxPrice) && +result.minPrice > +result.maxPrice) {
    result.maxPrice = undefined; // la API rechaza un rango invertido
  }
  return result;
}

/** @param {URLSearchParams} params */
export function parseFilters(params) {
  const sort = params.get('sort');
  const condition = params.get('condition');
  const category = params.get('category');
  const filters = {
    q: params.get('q')?.trim().slice(0, 80) || undefined,
    category: componentCategories.includes(category) ? category : undefined,
    minPrice: isMoney(params.get('minPrice')) ? params.get('minPrice') : undefined,
    maxPrice: isMoney(params.get('maxPrice')) ? params.get('maxPrice') : undefined,
    condition: CONDITIONS.some(([value]) => value === condition) ? condition : undefined,
    city: params.get('city')?.trim() || undefined,
    sort: SORTS.some(([value]) => value === sort) ? sort : DEFAULT_SORT,
  };
  for (const key of TECHNICAL_KEYS) {
    if (LIST_KEYS.includes(key)) {
      filters[key] = unique(
        params
          .getAll(key)
          .flatMap((value) => value.split(','))
          .map((v) => v.trim())
          .filter(Boolean),
      );
    } else {
      filters[key] = params.get(key) || undefined;
    }
  }
  return sanitize(filters);
}

const SIMPLE_KEYS = ['q', 'category', 'minPrice', 'maxPrice', 'condition', 'city'];

/** Filtros → parámetros de la URL (sin los valores por defecto ni los vacíos). */
export function toSearchParams(filters) {
  const params = new URLSearchParams();
  for (const key of SIMPLE_KEYS) if (filters[key]) params.set(key, filters[key]);
  if (filters.sort && filters.sort !== DEFAULT_SORT) params.set('sort', filters.sort);
  for (const key of TECHNICAL_KEYS) {
    if (LIST_KEYS.includes(key)) for (const value of filters[key] ?? []) params.append(key, value);
    else if (filters[key]) params.set(key, filters[key]);
  }
  return params;
}

/** Aplica un cambio; si cambia la categoría se descartan los atributos técnicos de la anterior. */
export function applyPatch(filters, patch) {
  const next = { ...filters, ...patch };
  if ('category' in patch && patch.category !== filters.category) {
    for (const key of TECHNICAL_KEYS) next[key] = LIST_KEYS.includes(key) ? [] : undefined;
  }
  return sanitize(next);
}

/**
 * Quita todos los filtros. Conserva el orden y, salvo con `includeSearch`, también la búsqueda.
 * @param {{ includeSearch?: boolean }} [options]
 */
export function clearFilters(filters, { includeSearch = false } = {}) {
  return { q: includeSearch ? undefined : filters.q, sort: filters.sort };
}

/** Filtros → consulta de GET /offers: siempre con orden, especificaciones y tamaño de página. */
export function toApiQuery(filters) {
  const query = {
    category: filters.category,
    q: filters.q,
    minPrice: filters.minPrice,
    maxPrice: filters.maxPrice,
    condition: filters.condition,
    city: filters.city,
    sort: filters.sort,
    includeSpecs: true,
    limit: PAGE_SIZE,
  };
  for (const key of TECHNICAL_KEYS) {
    const value = filters[key];
    if (Array.isArray(value) ? value.length : value) query[key] = value;
  }
  return query;
}

/** Cantidad de filtros activos (sin contar la búsqueda ni el orden). */
export function countFilters(filters) {
  return activeChips(filters).length;
}

const money = (value) => `$ ${formatCOPAmount(Number(value))}`;

/**
 * Chips de filtros activos. `patch` es el cambio que quita ese filtro; `id` es estable.
 * @returns {{ id: string, label: string, patch: Record<string, unknown> }[]}
 */
export function activeChips(filters) {
  const chips = [];
  if (filters.category) {
    chips.push({
      id: 'category',
      label: `Categoría: ${categoryLabels[filters.category]}`,
      patch: { category: undefined },
    });
  }
  if (filters.city)
    chips.push({ id: 'city', label: `Ciudad: ${filters.city}`, patch: { city: undefined } });
  if (filters.condition) {
    const label = CONDITIONS.find(([value]) => value === filters.condition)[1];
    chips.push({ id: 'condition', label: `Condición: ${label}`, patch: { condition: undefined } });
  }
  if (filters.minPrice || filters.maxPrice) {
    const label =
      filters.minPrice && filters.maxPrice
        ? `${money(filters.minPrice)} – ${money(filters.maxPrice)}`
        : filters.minPrice
          ? `Desde ${money(filters.minPrice)}`
          : `Hasta ${money(filters.maxPrice)}`;
    chips.push({
      id: 'price',
      label: `Precio: ${label}`,
      patch: { minPrice: undefined, maxPrice: undefined },
    });
  }
  for (const facet of FACETS[filters.category] ?? []) {
    const values = LIST_KEYS.includes(facet.key)
      ? (filters[facet.key] ?? [])
      : [filters[facet.key]].filter(Boolean);
    for (const value of values) {
      const optionLabel = facet.options.find(([option]) => option === value)?.[1] ?? value;
      chips.push({
        id: `${facet.key}:${value}`,
        label: `${facet.label}: ${optionLabel}`,
        patch: {
          [facet.key]: LIST_KEYS.includes(facet.key)
            ? (filters[facet.key] ?? []).filter((item) => item !== value)
            : undefined,
        },
      });
    }
  }
  return chips;
}
