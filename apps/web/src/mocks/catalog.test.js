import { offerListResponseSchema } from '@hw/contracts';
import { constraintsFor } from '@hw/compat-engine';
import { afterEach, describe, expect, it } from 'vitest';
import { featuredOffers, searchOffers } from './catalog.js';
import { findOffer, offers } from './data.js';

const search = (query) => searchOffers(new URLSearchParams(query));
const names = (result) => result.items.map((item) => item.component.displayName);

describe('searchOffers (imita GET /offers)', () => {
  it('cumple el contrato de @hw/contracts, con y sin especificaciones', () => {
    expect(offerListResponseSchema.safeParse(search({})).success).toBe(true);
    expect(offerListResponseSchema.safeParse(search({ includeSpecs: 'true' })).success).toBe(true);
  });

  it('solo trae las especificaciones con includeSpecs=true', () => {
    expect(search({ limit: 1 }).items[0].component.specs).toBeUndefined();
    expect(search({ limit: 1, includeSpecs: 'true' }).items[0].component.specs).toBeDefined();
  });

  it('filtra por categoría, condición, ciudad y texto', () => {
    expect(search({ category: 'cpu' }).items.every((i) => i.component.category === 'cpu')).toBe(
      true,
    );
    expect(names(search({ condition: 'used' }))).toEqual([
      expect.stringContaining('Kingston HyperX'),
    ]);
    expect(search({ city: 'bogotá' }).items.every((i) => i.store.city === 'Bogotá')).toBe(true);
    expect(names(search({ q: 'x3d' }))).toEqual(['AMD Ryzen 7 7800X3D']);
  });

  it('filtra por rango de precio y lo ordena', () => {
    const result = search({
      category: 'ram',
      minPrice: 200000,
      maxPrice: 480000,
      sort: 'price_desc',
    });
    expect(result.items.map((i) => i.priceCop)).toEqual([469000]);
    const asc = search({ category: 'gpu', sort: 'price_asc' }).items.map((i) => i.priceCop);
    expect(asc).toEqual([...asc].sort((a, b) => a - b));
  });

  it('ordena por más recientes por defecto', () => {
    const dates = search({}).items.map((i) => i.publishedAt);
    expect(dates).toEqual([...dates].sort().reverse());
  });

  it('pagina con cursor sin repetir ni perder ofertas', () => {
    const first = search({ limit: 5 });
    expect(first.items).toHaveLength(5);
    expect(first.nextCursor).not.toBeNull();
    const second = search({ limit: 5, cursor: first.nextCursor });
    const seen = new Set([...first.items, ...second.items].map((i) => i.offerId));
    expect(seen.size).toBe(10);
    const all = search({ limit: 50 });
    expect(all.nextCursor).toBeNull();
  });

  it('CP-06: los filtros de constraintsFor dejan solo las placas AM5', () => {
    const cpu = findOffer('AMD Ryzen 5 7600', 'TecnoPasarela Cali').component.specs;
    const query = {
      category: 'motherboard',
      includeSpecs: 'true',
      ...constraintsFor('motherboard', { cpu }),
    };
    const result = search(query);
    expect(result.items.length).toBeGreaterThan(0);
    expect(result.items.every((i) => i.component.specs.socket === 'AM5')).toBe(true);
  });

  it('los sockets se comparan sin importar espacios ni mayúsculas', () => {
    expect(names(search({ category: 'cpu', socket: 'lga1700' }))).toEqual([
      expect.stringContaining('12400F'),
    ]);
  });

  it('un dato desconocido no oculta la pieza (se mostrará como no verificable)', () => {
    // la H510 no declara altura máxima de disipador: pasa el filtro de altura
    const result = search({ category: 'case', min_cooler_height_mm: 200 });
    expect(names(result)).toEqual([expect.stringContaining('NZXT H510')]);
  });

  it('filtra cajas por la GPU que deben admitir y por el formato de placa', () => {
    expect(names(search({ category: 'case', min_gpu_length_mm: 338 }))).not.toContainEqual(
      expect.stringContaining('NR200P'),
    );
    expect(names(search({ category: 'case', supports_form_factor: 'Mini-ITX' })).length).toBe(3);
    expect(names(search({ category: 'case', supports_form_factor: 'EATX' }))).toEqual([
      expect.stringContaining('4000D'),
    ]);
  });

  it('filtra fuentes por potencia mínima, GPU por longitud y disipadores por socket y altura', () => {
    expect(search({ category: 'psu', min_wattage_w: 800 }).items).toHaveLength(0);
    expect(search({ category: 'psu', min_wattage_w: 750 }).items).toHaveLength(2);
    expect(names(search({ category: 'gpu', max_length_mm: 300 }))).toEqual([
      expect.stringContaining('RTX 4070 SUPER'),
    ]);
    expect(
      search({ category: 'cooler', cooler_socket: 'AM5', max_height_mm: 150 }).items,
    ).toHaveLength(0);
    expect(
      search({ category: 'cooler', cooler_socket: 'AM5', max_height_mm: 160 }).items,
    ).toHaveLength(2);
  });

  it('filtra placas por tipo de RAM y RAM por tipo', () => {
    expect(search({ category: 'ram', ram_type: 'DDR4' }).items).toHaveLength(1);
    expect(
      search({ category: 'motherboard', ram_type: 'DDR5', form_factor: 'ATX' }).items,
    ).toHaveLength(1);
  });

  it('acepta listas separadas por comas y parámetros repetidos', () => {
    const csv = search({ category: 'cpu', socket: 'AM4,LGA 1700' });
    const repeated = searchOffers(
      new URLSearchParams([
        ['category', 'cpu'],
        ['socket', 'AM4'],
        ['socket', 'LGA 1700'],
      ]),
    );
    expect(names(csv)).toEqual(names(repeated));
    expect(csv.items).toHaveLength(2);
  });

  it('filtra por tienda y por componente', () => {
    const offer = findOffer('Corsair 4000D');
    expect(
      search({ storeId: offer.store.id }).items.every((i) => i.store.id === offer.store.id),
    ).toBe(true);
    expect(search({ componentId: offer.component.id }).items).toHaveLength(1);
  });
});

describe('featuredOffers (imita GET /offers/featured)', () => {
  it('trae las más recientes, sin especificaciones, como la API', () => {
    const { items } = featuredOffers(3);
    expect(items).toHaveLength(3);
    expect(items[0].component.specs).toBeUndefined();
  });
});

const found = (query) =>
  searchOffers(new URLSearchParams({ limit: '50', ...query })).items.map(
    (offer) => offer.component.displayName,
  );
const cpu = (name) => offers.find((offer) => offer.component.displayName.includes(name));

// El mock imita a la API: estas pruebas fijan el comportamiento que las pantallas esperan de ella
describe('catálogo simulado: filtros técnicos', () => {
  const touched = [];
  afterEach(() => {
    while (touched.length) touched.pop()();
  });
  /** Cambia un dato de un componente y lo deja como estaba al terminar la prueba. */
  const setSpec = (offer, field, value) => {
    const previous = offer.component.specs[field];
    offer.component.specs[field] = value;
    touched.push(() => {
      offer.component.specs[field] = previous;
    });
  };

  it('mínimos y máximos numéricos', () => {
    expect(found({ category: 'cpu', minCores: '8' })).toEqual(['AMD Ryzen 7 7800X3D']);
    expect(found({ category: 'cpu', maxTdpW: '65' })).not.toContain('AMD Ryzen 7 7800X3D');
    expect(found({ category: 'cpu', minBoostClockGhz: '5.1' })).toEqual(
      expect.arrayContaining(['AMD Ryzen 5 7600']),
    );
    expect(found({ category: 'gpu', minMemoryGb: '12' })).toHaveLength(1);
    expect(found({ category: 'gpu', maxSlotWidth: '2' })).toHaveLength(0);
    expect(found({ category: 'ram', maxCasLatency: '16' })).toHaveLength(1);
  });

  it('listas de texto sin distinguir mayúsculas, espacios ni guiones', () => {
    expect(found({ category: 'motherboard', chipset: 'amd b650' })).toHaveLength(2);
    expect(found({ category: 'motherboard', chipset: 'AMD-B650,Intel B760' })).toHaveLength(3);
    expect(found({ category: 'gpu', interface: 'pcie 4.0 x8' })).toHaveLength(1);
    expect(found({ category: 'psu', modular: 'Non-Modular' })).toHaveLength(0);
  });

  it('"formato" se aplica al formato de cada categoría', () => {
    expect(found({ category: 'motherboard', form_factor: 'Micro ATX' })).toHaveLength(2);
    expect(found({ category: 'case', form_factor: 'Mini ITX Tower' })).toHaveLength(1);
    expect(found({ category: 'psu', form_factor: 'SFX' })).toHaveLength(0);
    expect(found({ category: 'storage', form_factor: 'M.2-2280' })).toHaveLength(1);
  });

  it('listas de enteros y sí/no', () => {
    expect(found({ category: 'ram', modulesQty: '2' }).length).toBeGreaterThan(0);
    expect(found({ category: 'ram', modulesQty: '4' })).toHaveLength(0);
    expect(found({ category: 'cooler', waterCooled: 'false' })).toHaveLength(2);
    expect(found({ category: 'cooler', waterCooled: 'true' })).toHaveLength(0);
  });

  it('la memoria de la CPU basta con que admita alguno de los tipos pedidos', () => {
    expect(found({ category: 'cpu', memoryTypes: 'DDR4' }).sort()).toEqual([
      'AMD Ryzen 5 5600',
      'Intel Core i5 12400F',
    ]);
    expect(found({ category: 'cpu', memoryTypes: 'DDR4,DDR5' })).toHaveLength(5);
  });

  it('un dato desconocido (null) no oculta la pieza', () => {
    const ryzen = cpu('Ryzen 7 7800X3D');
    setSpec(ryzen, 'cores', null);
    setSpec(ryzen, 'tdpW', null);
    setSpec(ryzen, 'memoryTypes', null);
    setSpec(ryzen, 'hasIntegratedGraphics', null);
    expect(found({ category: 'cpu', minCores: '16' })).toEqual(['AMD Ryzen 7 7800X3D']);
    expect(found({ category: 'cpu', maxTdpW: '35' })).toEqual(['AMD Ryzen 7 7800X3D']);
    expect(found({ category: 'cpu', memoryTypes: 'DDR3' })).toEqual(['AMD Ryzen 7 7800X3D']);
    expect(found({ category: 'cpu', hasIntegratedGraphics: 'false' })).toEqual([
      'AMD Ryzen 7 7800X3D',
    ]);
  });

  it('un filtro solo aplica a su categoría', () => {
    expect(found({ category: 'gpu', minCores: '64' })).toHaveLength(2);
    expect(found({ category: 'psu', minMemoryGb: '24' })).toHaveLength(2);
  });
});
