import { describe, expect, it } from 'vitest';
import { offersQuerySchema, technicalFilterKeys } from './index.js';

const parse = (query) => offersQuerySchema.safeParse(query);

/** [categoría, parámetro, valor recibido en la URL, valor esperado tras validar] */
const VALID = [
  ['cpu', 'minCores', '6', 6],
  ['cpu', 'minThreads', '12', 12],
  ['cpu', 'minBaseClockGhz', '3.5', 3.5],
  ['cpu', 'minBoostClockGhz', '4.8', 4.8],
  ['cpu', 'maxTdpW', '105', 105],
  ['cpu', 'memoryTypes', 'DDR4,DDR5', ['DDR4', 'DDR5']],
  ['cpu', 'hasIntegratedGraphics', 'true', true],
  ['cpu', 'hasIntegratedGraphics', 'false', false],
  ['motherboard', 'chipset', 'B650, X670', ['B650', 'X670']],
  ['motherboard', 'minRamSlots', '4', 4],
  ['motherboard', 'minRamMaxGb', '128', 128],
  ['motherboard', 'minM2Slots', '2', 2],
  ['ram', 'minCapacityGb', '32', 32],
  ['ram', 'minSpeedMhz', '5200', 5200],
  ['ram', 'modulesQty', '2,4', [2, 4]],
  ['ram', 'maxCasLatency', '36', 36],
  ['gpu', 'minMemoryGb', '8', 8],
  ['gpu', 'maxSlotWidth', '2.5', 2.5],
  ['gpu', 'interface', 'PCIe 4.0 x16', ['PCIe 4.0 x16']],
  ['gpu', 'maxTdpW', '200', 200],
  ['psu', 'efficiencyRating', '80+ Gold', ['80+ Gold']],
  ['psu', 'modular', 'Full,Semi', ['Full', 'Semi']],
  ['cooler', 'waterCooled', 'true', true],
  ['cooler', 'radiatorMm', '240,360', [240, 360]],
  ['storage', 'storageType', 'SSD', ['SSD']],
  ['storage', 'interface', 'NVMe', ['NVMe']],
  ['storage', 'minCapacityGb', '1000', 1000],
];

describe('filtros técnicos nuevos de offersQuerySchema', () => {
  it.each(VALID)(
    '%s: %s=%s es válido y se convierte al tipo correcto',
    (category, key, raw, expected) => {
      const result = parse({ category, [key]: raw });
      expect(result.success, JSON.stringify(result.error?.issues)).toBe(true);
      expect(result.data[key]).toEqual(expected);
    },
  );

  it('los parámetros repetidos (?x=a&x=b) también funcionan', () => {
    expect(parse({ category: 'psu', modular: ['Full', 'Semi'] }).data.modular).toEqual([
      'Full',
      'Semi',
    ]);
    expect(parse({ category: 'ram', modulesQty: ['2', '4'] }).data.modulesQty).toEqual([2, 4]);
  });

  it.each([
    ['minCores', '0'],
    ['minCores', '-2'],
    ['minCores', '257'],
    ['minCores', 'muchos'],
    ['minCores', '2.5'],
    ['minBaseClockGhz', '0'],
    ['minBaseClockGhz', '11'],
    ['minBaseClockGhz', 'rapido'],
    ['maxTdpW', '1501'],
    ['minRamSlots', '17'],
    ['minM2Slots', '11'],
    ['minCapacityGb', '100001'],
    ['minSpeedMhz', '20001'],
    ['maxCasLatency', '101'],
    ['minMemoryGb', '257'],
    ['maxSlotWidth', '11'],
    ['hasIntegratedGraphics', 'si'],
    ['hasIntegratedGraphics', '1'],
    ['waterCooled', 'TRUE'],
    ['modulesQty', 'dos'],
    ['modulesQty', '2,x'],
    ['radiatorMm', '-240'],
  ])('rechaza %s=%s con 422', (key, raw) => {
    expect(parse({ category: 'cpu', [key]: raw }).success).toBe(false);
  });

  it('rechaza listas de más de 20 valores o con valores de más de 60 caracteres', () => {
    const many = Array.from({ length: 21 }, (_, i) => `v${i}`).join(',');
    expect(parse({ category: 'motherboard', chipset: many }).success).toBe(false);
    expect(parse({ category: 'motherboard', chipset: 'x'.repeat(61) }).success).toBe(false);
    expect(parse({ category: 'motherboard', chipset: 'x'.repeat(60) }).success).toBe(true);
    // la regla también cubre a los filtros que ya existían
    expect(parse({ category: 'motherboard', socket: many }).success).toBe(false);
  });

  it('todos los filtros técnicos nuevos exigen category', () => {
    const sample = {
      minCores: '6',
      minThreads: '12',
      minBaseClockGhz: '3',
      minBoostClockGhz: '4',
      maxTdpW: '65',
      memoryTypes: 'DDR5',
      hasIntegratedGraphics: 'true',
      chipset: 'B650',
      minRamSlots: '4',
      minRamMaxGb: '64',
      minM2Slots: '2',
      minCapacityGb: '16',
      minSpeedMhz: '3200',
      modulesQty: '2',
      maxCasLatency: '36',
      minMemoryGb: '8',
      maxSlotWidth: '2',
      interface: 'NVMe',
      efficiencyRating: 'Gold',
      modular: 'Full',
      waterCooled: 'true',
      radiatorMm: '240',
      storageType: 'SSD',
    };
    for (const key of Object.keys(sample)) expect(technicalFilterKeys, key).toContain(key);
    for (const [key, value] of Object.entries(sample)) {
      const without = parse({ [key]: value });
      expect(without.success, `${key} sin category`).toBe(false);
      expect(without.error.issues[0].path).toEqual(['category']);
      expect(parse({ category: 'cpu', [key]: value }).success, `${key} con category`).toBe(true);
    }
  });

  it('sin filtros la validación no cambia: solo quedan los valores por defecto', () => {
    const result = parse({});
    expect(result.success).toBe(true);
    expect(Object.keys(result.data).sort()).toEqual(['includeSpecs', 'limit', 'sort']);
  });
});
