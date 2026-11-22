// Filtros técnicos de todas las categorías: la consulta se arma con parámetros y un dato
// desconocido (NULL) nunca oculta la pieza.
import { describe, expect, it } from 'vitest';
import { buildSearchQuery } from './repository.js';

const build = (input) => buildSearchQuery({ sort: 'newest', limit: 21, ...input });

describe('buildSearchQuery: atributos técnicos (todas las categorías)', () => {
  // [parámetro, categoría, columna, operador, valor]
  it.each([
    ['minCores', 'cpu', 'cpu_cores', '>=', 6],
    ['minThreads', 'cpu', 'cpu_threads', '>=', 12],
    ['minBaseClockGhz', 'cpu', 'cpu_base_clock_ghz', '>=', 3.5],
    ['minBoostClockGhz', 'cpu', 'cpu_boost_clock_ghz', '>=', 4.5],
    ['maxTdpW', 'cpu', 'cpu_tdp_w', '<=', 65],
    ['maxTdpW', 'gpu', 'gpu_tdp_w', '<=', 200],
    ['minRamSlots', 'motherboard', 'board_ram_slots', '>=', 4],
    ['minRamMaxGb', 'motherboard', 'board_ram_max_gb', '>=', 128],
    ['minM2Slots', 'motherboard', 'board_m2_slots', '>=', 2],
    ['minCapacityGb', 'ram', 'ram_capacity_gb', '>=', 32],
    ['minCapacityGb', 'storage', 'storage_capacity_gb', '>=', 1000],
    ['minSpeedMhz', 'ram', 'ram_speed_mhz', '>=', 5200],
    ['maxCasLatency', 'ram', 'ram_cas_latency', '<=', 36],
    ['minMemoryGb', 'gpu', 'gpu_memory_gb', '>=', 8],
    ['maxSlotWidth', 'gpu', 'gpu_slot_width', '<=', 2.5],
  ])(
    'rango %s en %s: el dato desconocido no oculta la pieza',
    (param, category, column, op, value) => {
      const { text, params } = build({ filters: { category, [param]: value } });
      expect(text).toContain(`(a.${column} IS NULL OR a.${column} ${op} $2)`);
      expect(params[1]).toBe(value);
    },
  );

  it.each([
    ['chipset', 'motherboard', 'board_chipset'],
    ['interface', 'gpu', 'gpu_interface'],
    ['interface', 'storage', 'storage_interface'],
    ['efficiencyRating', 'psu', 'psu_efficiency_rating'],
    ['modular', 'psu', 'psu_modular'],
    ['storageType', 'storage', 'storage_type'],
  ])('lista de texto %s en %s: normalizada y con NULL permitido', (param, category, column) => {
    const { text, params } = build({ filters: { category, [param]: ['Semi Modular', 'NVMe'] } });
    expect(text).toContain(
      `(a.${column} IS NULL OR lower(regexp_replace(a.${column}::text, '[\\s_-]', '', 'g')) = ANY($2::text[]))`,
    );
    expect(params[1]).toEqual(['semimodular', 'nvme']);
  });

  it.each([
    ['modulesQty', 'ram', 'ram_modules_qty'],
    ['radiatorMm', 'cooler', 'cooler_radiator_mm'],
  ])('lista de enteros %s en %s', (param, category, column) => {
    const { text, params } = build({ filters: { category, [param]: [2, 4] } });
    expect(text).toContain(`(a.${column} IS NULL OR a.${column} = ANY($2::int[]))`);
    expect(params[1]).toEqual([2, 4]);
  });

  it.each([
    ['hasIntegratedGraphics', 'cpu', 'cpu_has_integrated_graphics'],
    ['waterCooled', 'cooler', 'cooler_water_cooled'],
  ])('sí/no %s en %s (también false)', (param, category, column) => {
    for (const value of [true, false]) {
      const { text, params } = build({ filters: { category, [param]: value } });
      expect(text).toContain(`(a.${column} IS NULL OR a.${column} = $2::boolean)`);
      expect(params[1]).toBe(value);
    }
  });

  it('memoryTypes de la CPU: basta con que admita alguno de los pedidos', () => {
    const { text, params } = build({ filters: { category: 'cpu', memoryTypes: ['DDR5', 'ddr4'] } });
    expect(text).toContain(
      'a.cpu_memory_types IS NULL OR EXISTS (SELECT 1 FROM unnest(a.cpu_memory_types) m',
    );
    expect(params[1]).toEqual(['ddr5', 'ddr4']);
  });

  it('form_factor se aplica al formato de la categoría consultada', () => {
    const columns = {
      motherboard: 'board_form_factor',
      ram: 'ram_form_factor',
      psu: 'psu_form_factor',
      case: 'case_form_factor',
      storage: 'storage_form_factor',
    };
    for (const [category, column] of Object.entries(columns)) {
      const { text, params } = build({ filters: { category, form_factor: ['ATX'] } });
      expect(text).toContain(`(a.${column} IS NULL OR`);
      expect(params[1]).toEqual(['atx']);
    }
    // CPU, GPU y disipador no tienen formato: el filtro no agrega nada
    for (const category of ['cpu', 'gpu', 'cooler']) {
      expect(build({ filters: { category, form_factor: ['ATX'] } }).params).toHaveLength(2);
    }
  });

  it('un filtro de otra categoría no se aplica (minCores en una GPU)', () => {
    const { text, params } = build({
      filters: { category: 'gpu', minCores: 8, hasIntegratedGraphics: true },
    });
    expect(text).not.toContain('cpu_cores');
    expect(text).not.toContain('cpu_has_integrated_graphics');
    expect(params).toHaveLength(2); // solo la categoría y el límite
  });

  it('combina varios filtros con parámetros numerados y nunca concatena valores', () => {
    const { text, params } = build({
      filters: {
        category: 'cpu',
        socket: ['AM5'],
        minCores: 6,
        maxTdpW: 105,
        hasIntegratedGraphics: true,
        memoryTypes: ['DDR5'],
      },
    });
    expect(params).toEqual(['cpu', ['am5'], 6, 105, true, ['ddr5'], 21]);
    expect(text).not.toMatch(/AM5|DDR5/);
  });

  it('valores con comillas o SQL viajan como parámetros', () => {
    const evil = ["'; DROP TABLE offers.offers; --"];
    const { text, params } = build({ filters: { category: 'motherboard', chipset: evil } });
    expect(text).not.toContain('DROP');
    expect(params[1]).toHaveLength(1);
  });
});
