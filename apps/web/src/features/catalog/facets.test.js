import { componentCategories, offersQuerySchema } from '@hw/contracts';
import { describe, expect, it } from 'vitest';
import {
  activeChips,
  applyPatch,
  FACETS,
  parseFilters,
  toApiQuery,
  toSearchParams,
} from './filters.js';

const parse = (query) => parseFilters(new URLSearchParams(query));
const entries = Object.entries(FACETS).flatMap(([category, facets]) =>
  facets.map((facet) => ({ category, facet })),
);

describe('facetas de los atributos técnicos', () => {
  it('todas las categorías tienen al menos un atributo técnico', () => {
    for (const category of componentCategories) {
      expect(FACETS[category]?.length, category).toBeGreaterThan(0);
    }
  });

  it('en una categoría no se repite ningún atributo, y cada uno tiene opciones distintas', () => {
    for (const [category, facets] of Object.entries(FACETS)) {
      const keys = facets.map((facet) => facet.key);
      expect(new Set(keys).size, `${category}: claves repetidas`).toBe(keys.length);
      for (const facet of facets) {
        const values = facet.options.map(([value]) => value);
        const labels = facet.options.map(([, label]) => label);
        expect(values.length, `${category}/${facet.key}`).toBeGreaterThan(0);
        expect(new Set(values).size, `${category}/${facet.key}: valores`).toBe(values.length);
        expect(new Set(labels).size, `${category}/${facet.key}: textos`).toBe(labels.length);
        expect(labels.every((label) => label.trim().length > 0)).toBe(true);
      }
    }
  });

  it('un mismo atributo es de lista o de un solo valor igual en todas las categorías', () => {
    const kind = new Map();
    for (const { category, facet } of entries) {
      const multiple = Boolean(facet.multiple);
      expect(kind.get(facet.key) ?? multiple, `${category}/${facet.key}`).toBe(multiple);
      kind.set(facet.key, multiple);
    }
  });

  // Si un valor no pasa esta validación, la API respondería 422 al elegirlo en el panel
  it('todas las opciones de todas las facetas las acepta el contrato de la API', () => {
    for (const { category, facet } of entries) {
      for (const [value] of facet.options) {
        const result = offersQuerySchema.safeParse({ category, [facet.key]: value });
        expect(result.success, `${category}/${facet.key}=${value}`).toBe(true);
      }
    }
  });

  it('también cuando se eligen varias opciones de una lista a la vez', () => {
    for (const { category, facet } of entries.filter(({ facet: item }) => item.multiple)) {
      const values = facet.options.map(([value]) => value);
      const result = offersQuerySchema.safeParse({ category, [facet.key]: values });
      expect(result.success, `${category}/${facet.key}`).toBe(true);
    }
  });

  it('cada opción se puede escribir en la URL y se lee igual (ida y vuelta)', () => {
    for (const { category, facet } of entries) {
      const [value] = facet.options.at(-1);
      const filters = parse(`category=${category}`);
      const next = applyPatch(filters, { [facet.key]: facet.multiple ? [value] : value });
      const back = parseFilters(toSearchParams(next));
      expect(back[facet.key], `${category}/${facet.key}`).toEqual(facet.multiple ? [value] : value);
    }
  });

  it('un valor que no es una de las opciones se descarta', () => {
    expect(parse('category=cpu&minCores=3').minCores).toBeUndefined();
    expect(parse('category=cpu&minCores=abc').minCores).toBeUndefined();
    expect(parse('category=cpu&memoryTypes=DDR3').memoryTypes).toEqual([]);
    expect(parse('category=cpu&hasIntegratedGraphics=quizá').hasIntegratedGraphics).toBeUndefined();
  });

  it('un atributo de otra categoría se descarta', () => {
    expect(parse('category=gpu&minCores=8').minCores).toBeUndefined();
    expect(parse('category=cpu&minMemoryGb=8').minMemoryGb).toBeUndefined();
    expect(parse('minCores=8').minCores).toBeUndefined();
  });

  it('el mismo atributo con otro sentido según la categoría usa sus propias opciones', () => {
    // "Formato" y "Interfaz" existen en varias categorías con valores distintos en cada una
    expect(parse('category=storage&form_factor=M.2-2280').form_factor).toEqual(['M.2-2280']);
    expect(parse('category=ram&form_factor=M.2-2280').form_factor).toEqual([]);
    expect(parse('category=psu&form_factor=SFX').form_factor).toEqual(['SFX']);
    expect(parse('category=gpu&interface=NVMe').interface).toEqual([]);
    expect(parse('category=storage&interface=NVMe').interface).toEqual(['NVMe']);
  });

  it('los atributos nuevos viajan a la API con el nombre de su parámetro', () => {
    const query = toApiQuery(
      parse('category=cpu&minCores=8&maxTdpW=65&memoryTypes=DDR5&hasIntegratedGraphics=false'),
    );
    expect(query).toMatchObject({
      category: 'cpu',
      minCores: '8',
      maxTdpW: '65',
      memoryTypes: ['DDR5'],
      hasIntegratedGraphics: 'false',
    });
  });

  it('cambiar de categoría descarta los atributos nuevos de la anterior', () => {
    const cpu = parse('category=cpu&minCores=8&memoryTypes=DDR5&hasIntegratedGraphics=true');
    const gpu = applyPatch(cpu, { category: 'gpu' });
    expect(gpu).toMatchObject({
      minCores: undefined,
      memoryTypes: [],
      hasIntegratedGraphics: undefined,
    });
  });

  it('los filtros activos se leen bien: "Núcleos: 8 o más", "Gráficos integrados: Sin gráficos integrados"', () => {
    const labels = activeChips(
      parse('category=cpu&minCores=8&maxTdpW=65&hasIntegratedGraphics=false&memoryTypes=DDR5'),
    ).map((chip) => chip.label);
    expect(labels).toEqual(
      expect.arrayContaining([
        'Núcleos: 8 o más',
        'TDP: Hasta 65 W',
        'Gráficos integrados: Sin gráficos integrados',
        'Memoria compatible: DDR5',
      ]),
    );
  });

  it('quitar el chip de un atributo solo quita ese atributo', () => {
    const filters = parse('category=cpu&minCores=8&maxTdpW=65');
    const chip = activeChips(filters).find((item) => item.id === 'minCores:8');
    const next = applyPatch(filters, chip.patch);
    expect(next.minCores).toBeUndefined();
    expect(next.maxTdpW).toBe('65');
  });

  it('las opciones numéricas se dicen con decimales de coma y unidades', () => {
    const labels = (category, key) =>
      FACETS[category].find((facet) => facet.key === key).options.map(([, label]) => label);
    expect(labels('cpu', 'minBoostClockGhz')).toContain('4,5 GHz o más');
    expect(labels('gpu', 'maxSlotWidth')).toContain('Hasta 2,5 ranuras');
    expect(labels('storage', 'minCapacityGb')).toEqual(
      expect.arrayContaining(['500 GB o más', '1 TB o más', '2 TB o más']),
    );
  });
});
