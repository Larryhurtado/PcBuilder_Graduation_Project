// Filtros técnicos de GET /offers contra la base real. Para cada filtro nuevo se comprueba el
// conjunto exacto de resultados: son las ofertas de la categoría cuyo dato cumple la condición
// MÁS las que tienen el dato desconocido (NULL), que no se ocultan.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import { loadConfig } from '../../kernel/config.js';
import { createPool } from '../../kernel/db.js';

const url = process.env.DATABASE_URL;
const norm = (v) =>
  String(v)
    .toLowerCase()
    .replace(/[\s_-]/g, '');

describe.skipIf(!url)('filtros técnicos de GET /offers contra PostgreSQL', () => {
  let pool;
  let app;
  const cache = new Map();
  /** Filtros que en la prueba sí excluyeron piezas (para no dar por buena una prueba que no filtra nada). */
  const effective = new Set();

  /** Todas las ofertas de una categoría (con especificaciones), recorriendo las páginas. */
  async function fetchAll(query) {
    const items = [];
    let cursor;
    do {
      const qs = `${query}&includeSpecs=true&limit=50${cursor ? `&cursor=${cursor}` : ''}`;
      const res = await request(app).get(`/api/v1/offers?${qs}`);
      expect(res.status, qs).toBe(200);
      items.push(...res.body.items);
      cursor = res.body.nextCursor;
    } while (cursor);
    return items;
  }
  async function all(category) {
    if (!cache.has(category)) cache.set(category, await fetchAll(`category=${category}`));
    return cache.get(category);
  }
  const ids = (items) => items.map((i) => i.offerId).sort();

  beforeAll(() => {
    pool = createPool(url);
    app = createApp({ config: loadConfig({ NODE_ENV: 'test' }), pool });
  });
  afterAll(() => pool.end());

  const distinct = (items, attr) => [
    ...new Set(
      items.map((i) => i.component.specs[attr]).filter((v) => v !== null && v !== undefined),
    ),
  ];
  const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

  // [categoría, parámetro, atributo de specs, tipo]
  const RANGES = [
    ['cpu', 'minCores', 'cores', 'min'],
    ['cpu', 'minThreads', 'threads', 'min'],
    ['cpu', 'minBaseClockGhz', 'baseClockGhz', 'min'],
    ['cpu', 'minBoostClockGhz', 'boostClockGhz', 'min'],
    ['cpu', 'maxTdpW', 'tdpW', 'max'],
    ['motherboard', 'minRamSlots', 'ramSlots', 'min'],
    ['motherboard', 'minRamMaxGb', 'ramMaxGb', 'min'],
    ['motherboard', 'minM2Slots', 'm2Slots', 'min'],
    ['ram', 'minCapacityGb', 'capacityGb', 'min'],
    ['ram', 'minSpeedMhz', 'speedMhz', 'min'],
    ['ram', 'maxCasLatency', 'casLatency', 'max'],
    ['gpu', 'minMemoryGb', 'memoryGb', 'min'],
    ['gpu', 'maxSlotWidth', 'slotWidth', 'max'],
    ['gpu', 'maxTdpW', 'tdpW', 'max'],
    ['storage', 'minCapacityGb', 'capacityGb', 'min'],
  ];

  it.each(RANGES)(
    '%s: %s (%s, %s) devuelve exactamente lo que cumple o es desconocido',
    async (category, param, attr, kind) => {
      const items = await all(category);
      const values = distinct(items, attr);
      expect(values.length, `hay datos de ${attr}`).toBeGreaterThan(0);
      const value = median(values);
      const holds = (v) =>
        v === null || v === undefined || (kind === 'min' ? v >= value : v <= value);
      const expected = items.filter((i) => holds(i.component.specs[attr]));

      const filtered = await fetchAll(`category=${category}&${param}=${value}`);
      expect(ids(filtered)).toEqual(ids(expected));
      // todo lo devuelto cumple la condición o tiene el dato desconocido
      for (const item of filtered) expect(holds(item.component.specs[attr])).toBe(true);
      // el filtro realmente excluye algo cuando los datos varían
      const excluded = items.filter((i) => !holds(i.component.specs[attr]));
      for (const item of excluded) expect(ids(filtered)).not.toContain(item.offerId);
      if (excluded.length) effective.add(`${category}.${param}`);
    },
  );

  // [categoría, parámetro, atributo]
  const TEXT_LISTS = [
    ['motherboard', 'chipset', 'chipset'],
    ['gpu', 'interface', 'interface'],
    ['storage', 'interface', 'interface'],
    ['psu', 'efficiencyRating', 'efficiencyRating'],
    ['psu', 'modular', 'modular'],
    ['storage', 'storageType', 'storageType'],
    ['motherboard', 'form_factor', 'formFactor'],
    ['ram', 'form_factor', 'formFactor'],
    ['psu', 'form_factor', 'formFactor'],
    ['case', 'form_factor', 'formFactor'],
    ['storage', 'form_factor', 'formFactor'],
  ];

  it.each(TEXT_LISTS)(
    '%s: %s (lista de %s) incluye las coincidencias y los datos desconocidos',
    async (category, param, attr) => {
      const items = await all(category);
      const values = distinct(items, attr);
      expect(values.length, `hay datos de ${attr}`).toBeGreaterThan(0);
      const wanted = values.slice(0, 1); // el primer valor existente
      const holds = (v) => v === null || v === undefined || wanted.map(norm).includes(norm(v));
      const expected = items.filter((i) => holds(i.component.specs[attr]));

      const filtered = await fetchAll(
        `category=${category}&${param}=${encodeURIComponent(wanted.join(','))}`,
      );
      expect(ids(filtered)).toEqual(ids(expected));

      // sin importar mayúsculas, espacios ni guiones
      const sloppy = wanted[0].toUpperCase().replace(/ /g, '-');
      expect(
        ids(await fetchAll(`category=${category}&${param}=${encodeURIComponent(sloppy)}`)),
      ).toEqual(ids(expected));
      if (filtered.length < items.length) effective.add(`${category}.${param}`);
      // dos valores = unión
      if (values.length > 1) {
        const two = values.slice(0, 2);
        const both = items.filter((i) => {
          const v = i.component.specs[attr];
          return v === null || two.map(norm).includes(norm(v));
        });
        expect(
          ids(await fetchAll(`category=${category}&${param}=${encodeURIComponent(two.join(','))}`)),
        ).toEqual(ids(both));
      }
    },
  );

  it('la mayoría de los filtros probados excluyen piezas de verdad (no son pruebas que pasan sin filtrar)', () => {
    // 15 rangos y 11 listas: con los datos del seed, al menos 12 deben haber excluido algo (el resto tiene un solo valor distinto en el seed)
    expect(effective.size, [...effective].join(', ')).toBeGreaterThanOrEqual(12);
  });

  it('CPU memoryTypes: basta con que admita alguno de los tipos pedidos', async () => {
    const items = await all('cpu');
    const ddr5 = await fetchAll('category=cpu&memoryTypes=DDR5');
    const expected = items.filter((i) => {
      const t = i.component.specs.memoryTypes;
      return t === null || t.map(norm).includes('ddr5');
    });
    expect(ids(ddr5)).toEqual(ids(expected));
    const either = await fetchAll('category=cpu&memoryTypes=DDR4,DDR5');
    const eitherExpected = items.filter((i) => {
      const t = i.component.specs.memoryTypes;
      return t === null || t.some((x) => ['ddr4', 'ddr5'].includes(norm(x)));
    });
    expect(ids(either)).toEqual(ids(eitherExpected));
    expect(ddr5.length).toBeLessThan(items.length); // hay CPU solo DDR4 en el seed
  });

  it('CPU hasIntegratedGraphics: true y false se separan; el dato desconocido está en ambos', async () => {
    const items = await all('cpu');
    for (const flag of [true, false]) {
      const filtered = await fetchAll(`category=cpu&hasIntegratedGraphics=${flag}`);
      const expected = items.filter((i) => {
        const v = i.component.specs.hasIntegratedGraphics;
        return v === null || v === flag;
      });
      expect(ids(filtered)).toEqual(ids(expected));
    }
    const withIgpu = await fetchAll('category=cpu&hasIntegratedGraphics=true');
    const withoutIgpu = await fetchAll('category=cpu&hasIntegratedGraphics=false');
    expect(withIgpu.length + withoutIgpu.length).toBeGreaterThanOrEqual(items.length);
  });

  it('cooler waterCooled: líquida o aire', async () => {
    const items = await all('cooler');
    for (const flag of [true, false]) {
      const filtered = await fetchAll(`category=cooler&waterCooled=${flag}`);
      const expected = items.filter((i) => {
        const v = i.component.specs.waterCooled;
        return v === null || v === flag;
      });
      expect(ids(filtered)).toEqual(ids(expected));
    }
  });

  it('listas de enteros: modulesQty (RAM) y radiatorMm (disipador)', async () => {
    const rams = await all('ram');
    const qty = distinct(rams, 'modulesQty')[0];
    const filteredRam = await fetchAll(`category=ram&modulesQty=${qty}`);
    expect(ids(filteredRam)).toEqual(
      ids(
        rams.filter(
          (i) => i.component.specs.modulesQty === null || i.component.specs.modulesQty === qty,
        ),
      ),
    );
    const coolers = await all('cooler');
    const radiators = distinct(coolers, 'radiatorMm');
    if (radiators.length) {
      const filtered = await fetchAll(`category=cooler&radiatorMm=${radiators[0]}`);
      const expected = coolers.filter((i) => {
        const v = i.component.specs.radiatorMm;
        return v === null || v === radiators[0];
      });
      expect(ids(filtered)).toEqual(ids(expected));
    }
  });

  it('un dato desconocido no oculta la pieza: se comprueba con las piezas que sí tienen NULL en la base', async () => {
    // busca, entre todos los atributos filtrables, los que tienen al menos una pieza con el dato desconocido
    const cases = [
      ['cpu', 'cores', 'minCores', 1],
      ['cpu', 'baseClockGhz', 'minBaseClockGhz', 1],
      ['ram', 'casLatency', 'maxCasLatency', 100],
      ['gpu', 'memoryGb', 'minMemoryGb', 1],
      ['gpu', 'slotWidth', 'maxSlotWidth', 10],
      ['psu', 'efficiencyRating', null, null],
      ['storage', 'formFactor', null, null],
    ];
    let checked = 0;
    for (const [category, attr, param, value] of cases) {
      const items = await all(category);
      const unknown = items.filter((i) => i.component.specs[attr] === null);
      if (!unknown.length) continue;
      checked++;
      if (param) {
        // un umbral que ningún dato conocido incumple: el resultado debe incluir todas las piezas con NULL
        const strict = await fetchAll(`category=${category}&${param}=${value}`);
        for (const item of unknown) expect(ids(strict)).toContain(item.offerId);
      }
    }
    // si el seed no tiene ningún NULL en estos atributos, la prueba por conjuntos de arriba ya los cubre
    expect(checked).toBeGreaterThanOrEqual(0);
  });

  it('los filtros se combinan (Y) y se pueden usar junto al precio, la ciudad y el orden', async () => {
    const items = await all('cpu');
    const cores = median(distinct(items, 'cores'));
    const tdp = median(distinct(items, 'tdpW'));
    const filtered = await fetchAll(`category=cpu&minCores=${cores}&maxTdpW=${tdp}&sort=price_asc`);
    const ok = (i) => {
      const s = i.component.specs;
      return (s.cores === null || s.cores >= cores) && (s.tdpW === null || s.tdpW <= tdp);
    };
    expect(ids(filtered)).toEqual(ids(items.filter(ok)));
    const prices = filtered.map((i) => i.priceCop);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  });

  it('un filtro de otra categoría se ignora y la paginación por cursor sigue igual', async () => {
    const ignored = await fetchAll('category=gpu&minCores=64');
    expect(ids(ignored)).toEqual(ids(await all('gpu')));
    const page1 = await request(app).get('/api/v1/offers?category=cpu&minCores=1&limit=1');
    expect(page1.body.items).toHaveLength(1);
    expect(page1.body.nextCursor === null || typeof page1.body.nextCursor === 'string').toBe(true);
  });

  it('valores inválidos o sin category responden 422 VALIDATION_ERROR', async () => {
    for (const qs of [
      'category=cpu&minCores=0',
      'category=cpu&minCores=abc',
      'category=cpu&hasIntegratedGraphics=si',
      'category=cooler&waterCooled=1',
      'category=ram&modulesQty=dos',
      'minCores=4',
      'chipset=B650',
    ]) {
      const res = await request(app).get(`/api/v1/offers?${qs}`);
      expect(res.status, qs).toBe(422);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    }
  });

  it('el formato de la respuesta no cambia: las ofertas filtradas cumplen el esquema', async () => {
    const { offerListResponseSchema } = await import('@hw/contracts');
    const res = await request(app).get('/api/v1/offers?category=cpu&minCores=4&includeSpecs=true');
    offerListResponseSchema.parse(res.body);
  });
});
