// GET /me/builds con el resumen de la evaluación y la vista previa de las piezas.
import { describe, expect, it, vi } from 'vitest';
import { createCompatService } from '../compat/service.js';
import { createBuildsService } from './service.js';

const NOW = new Date('2026-11-16T15:00:00Z');
const CPU = '00000000-0000-4000-8000-000000000001';
const MB = '00000000-0000-4000-8000-000000000002';
const GPU = '00000000-0000-4000-8000-000000000003';

const buildRow = (id, extra = {}) => ({
  id,
  name: `Armado ${id}`,
  shareCode: `Codigo0000${id}`.slice(0, 10),
  estimatedWatts: 300,
  totalPriceCop: 1000,
  itemCount: 2,
  createdAt: NOW,
  updatedAt: NOW,
  ...extra,
});

function setup({ builds, items, evaluations }) {
  const repository = {
    listByUser: vi.fn(async () => builds),
    findItemsForBuilds: vi.fn(async () => items),
  };
  const compat = { validateMany: vi.fn(async () => evaluations) };
  return {
    repository,
    compat,
    service: createBuildsService({ repository, compat, offers: {}, catalog: {} }),
  };
}

describe('builds service: list con resumen y vista previa', () => {
  it('agrega el resumen, la fuente recomendada y las piezas, con una sola llamada de validación', async () => {
    const { service, compat, repository } = setup({
      builds: [buildRow('a'), buildRow('b')],
      items: [
        { buildId: 'a', category: 'cpu', componentId: CPU },
        { buildId: 'a', category: 'motherboard', componentId: MB },
        { buildId: 'b', category: 'gpu', componentId: GPU },
      ],
      evaluations: [
        {
          summary: { incompatible: 1, unknown: 0, ok: 2 },
          recommendedPsuW: 450,
          items: [
            { category: 'cpu', displayName: 'Ryzen 5 7600', brand: 'AMD' },
            { category: 'motherboard', displayName: 'B650M', brand: 'MSI' },
          ],
        },
        {
          summary: { incompatible: 0, unknown: 1, ok: 0 },
          recommendedPsuW: 400,
          items: [{ category: 'gpu', displayName: 'RTX 4060' }],
        },
      ],
    });
    const list = await service.list('u1');

    expect(repository.findItemsForBuilds).toHaveBeenCalledWith(['a', 'b']); // una consulta para todos
    expect(compat.validateMany).toHaveBeenCalledTimes(1);
    expect(compat.validateMany).toHaveBeenCalledWith([
      [
        { category: 'cpu', componentId: CPU },
        { category: 'motherboard', componentId: MB },
      ],
      [{ category: 'gpu', componentId: GPU }],
    ]);
    expect(list[0]).toMatchObject({
      id: 'a',
      summary: { incompatible: 1, unknown: 0, ok: 2 },
      recommendedPsuW: 450,
      parts: [
        { category: 'cpu', displayName: 'Ryzen 5 7600' },
        { category: 'motherboard', displayName: 'B650M' },
      ],
    });
    expect(list[1].parts).toEqual([{ category: 'gpu', displayName: 'RTX 4060' }]);
    // la vista previa solo lleva categoría y nombre
    expect(Object.keys(list[0].parts[0]).sort()).toEqual(['category', 'displayName']);
  });

  it('si un componente ya no existe, ese armado sale con summary null y sin piezas, y los demás no se afectan', async () => {
    const { service } = setup({
      builds: [buildRow('a'), buildRow('b')],
      items: [],
      evaluations: [
        null,
        { summary: { incompatible: 0, unknown: 0, ok: 1 }, recommendedPsuW: 300, items: [] },
      ],
    });
    const list = await service.list('u1');
    expect(list[0]).toMatchObject({ summary: null, recommendedPsuW: null, parts: [] });
    expect(list[1].summary).toEqual({ incompatible: 0, unknown: 0, ok: 1 });
  });

  it('sin armados no consulta nada más', async () => {
    const { service } = setup({ builds: [], items: [], evaluations: [] });
    expect(await service.list('u1')).toEqual([]);
  });
});

describe('compat service: validateMany', () => {
  const component = (id, category, specs, name) => ({
    id,
    category,
    brand: 'M',
    model: name,
    displayName: name,
    specs,
  });
  const catalog = {
    getSpecs: vi.fn(
      async (ids) =>
        new Map(
          [
            component(CPU, 'cpu', { socket: 'AM5', tdpW: 65, memoryTypes: ['DDR5'] }, 'CPU'),
            component(
              MB,
              'motherboard',
              { socket: 'AM4', ramType: 'DDR4', formFactor: 'ATX' },
              'MB',
            ),
          ]
            .filter((c) => ids.includes(c.id))
            .map((c) => [c.id, c]),
        ),
    ),
  };
  const service = createCompatService({ catalog });

  it('evalúa cada armado con una sola lectura del catálogo para todos', async () => {
    catalog.getSpecs.mockClear();
    const results = await service.validateMany([
      [
        { category: 'cpu', componentId: CPU },
        { category: 'motherboard', componentId: MB },
      ],
      [{ category: 'cpu', componentId: CPU }],
    ]);
    expect(catalog.getSpecs).toHaveBeenCalledTimes(1);
    expect(catalog.getSpecs.mock.calls[0][0].sort()).toEqual([CPU, MB].sort()); // ids sin repetir
    expect(results[0].summary.incompatible).toBeGreaterThan(0); // AM5 con una placa AM4
    expect(results[1].summary.incompatible).toBe(0);
    expect(results[0].items.map((i) => i.displayName)).toEqual(['CPU', 'MB']);
  });

  it('un componente inexistente o en otra categoría da null para ese armado, sin lanzar error', async () => {
    const results = await service.validateMany([
      [{ category: 'cpu', componentId: GPU }], // no existe
      [{ category: 'gpu', componentId: CPU }], // categoría equivocada
      [{ category: 'cpu', componentId: CPU }],
    ]);
    expect(results[0]).toBeNull();
    expect(results[1]).toBeNull();
    expect(results[2]).not.toBeNull();
  });

  it('una lista vacía o armados vacíos no consultan el catálogo', async () => {
    catalog.getSpecs.mockClear();
    expect(await service.validateMany([])).toEqual([]);
    const empty = await service.validateMany([[]]);
    expect(empty[0].items).toEqual([]);
    expect(catalog.getSpecs).not.toHaveBeenCalled();
  });
});
