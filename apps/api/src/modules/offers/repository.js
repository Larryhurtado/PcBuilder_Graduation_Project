/**
 * SQL del módulo offers (lectura pública). Lee solo del esquema readmodel (regla M-3):
 *  - readmodel.public_offers: ofertas activas de comercios verificados.
 *  - readmodel.component_filter_attrs: atributos de los componentes para los filtros técnicos.
 * Las columnas llegan en camelCase porque `db.query` convierte el primer nivel de cada fila.
 */
import { createWhere, escapeLike, normSql, normValue } from '../../kernel/sql.js';

const LIST_COLUMNS = `
  po.offer_id, po.price_cop, po.item_condition, po.warranty_months, po.published_at,
  po.published_at::text AS published_at_raw,
  po.component_id, po.category, po.brand, po.model, po.display_name,
  po.store_id, po.store_name, po.city, po.department, po.commercial_center,
  po.whatsapp_e164, po.whatsapp_template, po.logo_key`;

/**
 * Columnas de las fotos: la vista las calcula con una subconsulta por oferta. Por eso el listado
 * las pide solo para las filas de la página (después de ordenar y cortar), no para todo el catálogo.
 */
const MEDIA_COLUMNS = 'cover_image_key, images_count';

const ORDER_BY = {
  price_asc: 'po.price_cop ASC, po.offer_id ASC',
  price_desc: 'po.price_cop DESC, po.offer_id DESC',
  newest: 'po.published_at DESC, po.offer_id DESC',
};

/**
 * La ciudad preferida de la persona solo reordena el orden por defecto (`newest`): si ordena por
 * precio se respeta ese orden, y si ya filtra por una ciudad no hay nada que reordenar.
 * @param {{ sort: string, filters?: { city?: string }, preferredCity?: string | null }} input
 */
export function usesCityFirst({ sort, filters = {}, preferredCity }) {
  return Boolean(preferredCity) && sort === 'newest' && !filters.city;
}

/** Condiciones de la página siguiente (paginación por claves). */
function addCursor(where, sort, cursor) {
  if (sort === 'price_asc')
    where.add('(po.price_cop, po.offer_id) > (?::numeric, ?::uuid)', cursor.value, cursor.id);
  else if (sort === 'price_desc')
    where.add('(po.price_cop, po.offer_id) < (?::numeric, ?::uuid)', cursor.value, cursor.id);
  else
    where.add(
      '(po.published_at, po.offer_id) < (?::timestamptz, ?::uuid)',
      cursor.value,
      cursor.id,
    );
}

/** Atributo de "formato" de cada categoría (placa, RAM, fuente, caja, almacenamiento). */
const FORM_FACTOR_COLUMN = {
  motherboard: 'board_form_factor',
  ram: 'ram_form_factor',
  psu: 'psu_form_factor',
  case: 'case_form_factor',
  storage: 'storage_form_factor',
};

/** [parámetro, categoría, columna, operador]: rangos. Un dato desconocido (NULL) no oculta la pieza. */
const RANGE_FILTERS = [
  ['minCores', 'cpu', 'cpu_cores', '>='],
  ['minThreads', 'cpu', 'cpu_threads', '>='],
  ['minBaseClockGhz', 'cpu', 'cpu_base_clock_ghz', '>='],
  ['minBoostClockGhz', 'cpu', 'cpu_boost_clock_ghz', '>='],
  ['maxTdpW', 'cpu', 'cpu_tdp_w', '<='],
  ['maxTdpW', 'gpu', 'gpu_tdp_w', '<='],
  ['minRamSlots', 'motherboard', 'board_ram_slots', '>='],
  ['minRamMaxGb', 'motherboard', 'board_ram_max_gb', '>='],
  ['minM2Slots', 'motherboard', 'board_m2_slots', '>='],
  ['minCapacityGb', 'ram', 'ram_capacity_gb', '>='],
  ['minCapacityGb', 'storage', 'storage_capacity_gb', '>='],
  ['minSpeedMhz', 'ram', 'ram_speed_mhz', '>='],
  ['maxCasLatency', 'ram', 'ram_cas_latency', '<='],
  ['minMemoryGb', 'gpu', 'gpu_memory_gb', '>='],
  ['maxSlotWidth', 'gpu', 'gpu_slot_width', '<='],
];

/** [parámetro, categoría, columna]: listas de texto (sin distinguir mayúsculas, espacios ni guiones). */
const TEXT_LIST_FILTERS = [
  ['chipset', 'motherboard', 'board_chipset'],
  ['interface', 'gpu', 'gpu_interface'],
  ['interface', 'storage', 'storage_interface'],
  ['efficiencyRating', 'psu', 'psu_efficiency_rating'],
  ['modular', 'psu', 'psu_modular'],
  ['storageType', 'storage', 'storage_type'],
];

/** [parámetro, categoría, columna]: listas de enteros. */
const INT_LIST_FILTERS = [
  ['modulesQty', 'ram', 'ram_modules_qty'],
  ['radiatorMm', 'cooler', 'cooler_radiator_mm'],
];

/** [parámetro, categoría, columna]: sí/no. */
const FLAG_FILTERS = [
  ['hasIntegratedGraphics', 'cpu', 'cpu_has_integrated_graphics'],
  ['waterCooled', 'cooler', 'cooler_water_cooled'],
];

/**
 * Filtros de los atributos técnicos de GET /offers (se suman a los de compatibilidad).
 * Cada uno solo aplica a su categoría y un dato desconocido (NULL) deja pasar la pieza.
 */
function addSpecFilters(where, category, f, A) {
  for (const [param, cat, column, op] of RANGE_FILTERS) {
    if (category === cat && f[param] !== undefined) {
      where.add(`(${A}.${column} IS NULL OR ${A}.${column} ${op} ?)`, f[param]);
    }
  }
  for (const [param, cat, column] of TEXT_LIST_FILTERS) {
    if (category === cat && f[param]?.length) {
      where.add(
        `(${A}.${column} IS NULL OR ${normSql(`${A}.${column}`)} = ANY(?::text[]))`,
        f[param].map(normValue),
      );
    }
  }
  for (const [param, cat, column] of INT_LIST_FILTERS) {
    if (category === cat && f[param]?.length) {
      where.add(`(${A}.${column} IS NULL OR ${A}.${column} = ANY(?::int[]))`, f[param]);
    }
  }
  for (const [param, cat, column] of FLAG_FILTERS) {
    if (category === cat && f[param] !== undefined) {
      where.add(`(${A}.${column} IS NULL OR ${A}.${column} = ?::boolean)`, f[param]);
    }
  }
  // Tipos de memoria que admite la CPU: basta con que admita alguno de los pedidos
  if (category === 'cpu' && f.memoryTypes?.length) {
    where.add(
      `(${A}.cpu_memory_types IS NULL OR EXISTS (SELECT 1 FROM unnest(${A}.cpu_memory_types) m WHERE ${normSql('m')} = ANY(?::text[])))`,
      f.memoryTypes.map(normValue),
    );
  }
}

/**
 * Filtros técnicos, solo para la categoría a la que aplican. Un dato desconocido (NULL) deja
 * pasar la pieza: se mostrará como "no verificable" en vez de ocultarse.
 */
function addTechnicalFilters(where, category, f) {
  const norms = (values) => values.map(normValue);
  const A = 'a';

  if ((category === 'cpu' || category === 'motherboard') && f.socket) {
    where.add(`${normSql(`${A}.socket`)} = ANY(?::text[])`, norms(f.socket));
  }
  if ((category === 'motherboard' || category === 'ram') && f.ram_type) {
    where.add(`${normSql(`${A}.ram_type`)} = ANY(?::text[])`, norms(f.ram_type));
  }
  // `form_factor` se aplica al formato propio de la categoría (placa, RAM, fuente, caja, almacenamiento)
  if (f.form_factor?.length && FORM_FACTOR_COLUMN[category]) {
    const column = `${A}.${FORM_FACTOR_COLUMN[category]}`;
    where.add(`(${column} IS NULL OR ${normSql(column)} = ANY(?::text[]))`, norms(f.form_factor));
  }
  addSpecFilters(where, category, f, A);
  if (category === 'cooler') {
    if (f.cooler_socket) {
      where.add(
        `(${A}.cooler_sockets IS NULL OR EXISTS (SELECT 1 FROM unnest(${A}.cooler_sockets) s WHERE ${normSql('s')} = ANY(?::text[])))`,
        norms(f.cooler_socket),
      );
    }
    if (f.max_height_mm)
      where.add(`(${A}.cooler_height_mm IS NULL OR ${A}.cooler_height_mm <= ?)`, f.max_height_mm);
  }
  if (category === 'gpu' && f.max_length_mm) {
    where.add(`(${A}.gpu_length_mm IS NULL OR ${A}.gpu_length_mm <= ?)`, f.max_length_mm);
  }
  if (category === 'case') {
    if (f.supports_form_factor) {
      where.add(
        `EXISTS (SELECT 1 FROM unnest(${A}.case_mb_form_factors) ff WHERE ${normSql('ff')} = ?)`,
        normValue(f.supports_form_factor),
      );
    }
    if (f.min_gpu_length_mm) {
      where.add(
        `(${A}.max_gpu_length_mm IS NULL OR ${A}.max_gpu_length_mm >= ?)`,
        f.min_gpu_length_mm,
      );
    }
    if (f.min_cooler_height_mm) {
      where.add(
        `(${A}.max_cooler_height_mm IS NULL OR ${A}.max_cooler_height_mm >= ?)`,
        f.min_cooler_height_mm,
      );
    }
  }
  if (category === 'psu' && f.min_wattage_w) {
    where.add(`${A}.psu_wattage_w >= ?`, f.min_wattage_w);
  }
}

/**
 * Construye la consulta del listado. Función pura (se prueba sin base de datos).
 * @param {{ filters: Record<string, any>, sort: keyof typeof ORDER_BY, limit: number, cursor?: { value: string | number, id: string } | null }} input
 * @returns {{ text: string, params: unknown[] }}
 */
export function buildSearchQuery({ filters = {}, sort, limit, cursor = null, preferredCity }) {
  const where = createWhere();
  const f = filters;
  // Ciudad preferida: las ofertas de esa ciudad van primero (ver usesCityFirst)
  const cityFirst = usesCityFirst({ sort, filters, preferredCity });
  const cityMark = cityFirst ? where.param(preferredCity) : null;
  const inCity = cityFirst ? `COALESCE(lower(po.city) = lower(${cityMark}), false)` : null;

  if (f.category) where.add('po.category::text = ?', f.category);
  if (f.brandId) where.add('po.brand_id = ?', f.brandId);
  if (f.componentId) where.add('po.component_id = ?::uuid', f.componentId);
  if (f.q) {
    const pattern = `%${escapeLike(f.q)}%`;
    where.add(
      '(po.display_name ILIKE ? OR po.model ILIKE ? OR po.brand::text ILIKE ?)',
      pattern,
      pattern,
      pattern,
    );
  }
  if (f.minPrice !== undefined) where.add('po.price_cop >= ?', f.minPrice);
  if (f.maxPrice !== undefined) where.add('po.price_cop <= ?', f.maxPrice);
  if (f.condition) where.add('po.item_condition::text = ?', f.condition);
  if (f.city) where.add('lower(po.city) = lower(?)', f.city);
  if (f.commercialCenter) where.add('lower(po.commercial_center) = lower(?)', f.commercialCenter);
  if (f.storeId) where.add('po.store_id = ?::uuid', f.storeId);
  addTechnicalFilters(where, f.category, f);
  if (cursor && cityFirst) {
    // Todas las columnas van de mayor a menor: la comparación de filas sirve como página siguiente
    where.add(
      `(${inCity}, po.published_at, po.offer_id) < (?::boolean, ?::timestamptz, ?::uuid)`,
      cursor.inCity,
      cursor.value,
      cursor.id,
    );
  } else if (cursor) {
    addCursor(where, sort, cursor);
  }

  const limitMark = where.param(limit);
  const order = cityFirst ? `${inCity} DESC, ${ORDER_BY.newest}` : ORDER_BY[sort];
  // El orden se repite afuera sobre las columnas de la página ya cortada
  const pageOrder = (
    cityFirst ? `in_preferred_city DESC, ${ORDER_BY.newest}` : ORDER_BY[sort]
  ).replaceAll('po.', 'page.');
  const text = `SELECT page.*, media.*
  FROM (
SELECT ${LIST_COLUMNS}${cityFirst ? `,\n  ${inCity} AS in_preferred_city` : ''}
  FROM readmodel.public_offers po
  JOIN readmodel.component_filter_attrs a ON a.component_id = po.component_id
  ${where.toSql()}
 ORDER BY ${order}
 LIMIT ${limitMark}
  ) page
 CROSS JOIN LATERAL (
   SELECT ${MEDIA_COLUMNS} FROM readmodel.public_offers m WHERE m.offer_id = page.offer_id
 ) media
 ORDER BY ${pageOrder}`;
  return { text, params: where.params };
}

/** @param {{ query: Function }} db */
export function createOffersRepository(db) {
  return {
    /** Ofertas públicas con filtros, orden y cursor. Pide una fila de más para saber si hay otra página. */
    async search(input) {
      const { text, params } = buildSearchQuery(input);
      const { rows } = await db.query(text, params);
      return rows;
    },

    /** Una oferta pública con los datos del detalle (descripción y ubicación del local). */
    async findPublicById(id) {
      const { rows } = await db.query(
        `SELECT ${LIST_COLUMNS}, po.cover_image_key, po.images_count, po.description,
                po.address, po.latitude, po.longitude
           FROM readmodel.public_offers po
          WHERE po.offer_id = $1::uuid`,
        [id],
      );
      return rows[0] ?? null;
    },

    /** Fotos de una oferta, en orden. */
    async findImages(offerId) {
      const { rows } = await db.query(
        'SELECT storage_key, position, alt_text FROM offers.offer_images WHERE offer_id = $1::uuid ORDER BY position',
        [offerId],
      );
      return rows;
    },
  };
}
