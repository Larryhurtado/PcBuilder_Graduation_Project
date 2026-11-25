import { describe, expect, it } from 'vitest';
import {
  deltaVsAverage,
  draftFromOffer,
  emptyDraft,
  formatBytes,
  parseStock,
  parseWarranty,
  photoProblem,
  priceReference,
  progressPercent,
  STEPS,
  stepErrors,
  toEditBody,
  toOfferBody,
} from './publish.js';

const file = (type, size) => ({ type, size, name: 'f' });

describe('progressPercent', () => {
  it('va de 0 a 100 según el paso', () => {
    expect(STEPS).toHaveLength(4);
    expect([0, 1, 2, 3].map(progressPercent)).toEqual([0, 33, 67, 100]);
  });
});

describe('parseWarranty', () => {
  it.each([
    ['0', 0],
    ['12', 12],
    [' 120 ', 120],
  ])('acepta "%s"', (text, value) => expect(parseWarranty(text)).toBe(value));

  it.each(['', 'abc', '-1', '1.5', '121'])('rechaza "%s"', (text) =>
    expect(parseWarranty(text)).toBeNull(),
  );
});

describe('stepErrors', () => {
  it('el paso 1 pide categoría, luego marca y luego modelo', () => {
    expect(stepErrors(0, emptyDraft)).toEqual({ category: expect.any(String) });
    expect(stepErrors(0, { ...emptyDraft, category: 'cpu' })).toEqual({
      brand: expect.any(String),
    });
    expect(stepErrors(0, { ...emptyDraft, category: 'cpu', brandId: '1' })).toEqual({
      model: expect.any(String),
    });
    expect(
      stepErrors(0, { ...emptyDraft, category: 'cpu', brandId: '1', componentId: 'x' }),
    ).toEqual({});
  });

  it('el paso 2 valida precio, garantía y notas', () => {
    expect(stepErrors(1, { ...emptyDraft, price: '849.000' })).toEqual({});
    expect(Object.keys(stepErrors(1, { ...emptyDraft, price: '0', warranty: '200' }))).toEqual([
      'price',
      'warranty',
    ]);
    expect(stepErrors(1, { ...emptyDraft, price: '1000', notes: 'x'.repeat(1001) })).toEqual({
      notes: expect.any(String),
    });
  });

  it('los pasos de fotos y resumen no exigen nada', () => {
    expect(stepErrors(2, emptyDraft)).toEqual({});
    expect(stepErrors(3, emptyDraft)).toEqual({});
  });
});

describe('toOfferBody', () => {
  it('convierte el borrador al cuerpo de la API', () => {
    expect(
      toOfferBody({
        ...emptyDraft,
        componentId: 'c1',
        price: '1.849.000',
        warranty: '24',
        notes: ' Hola ',
      }),
    ).toEqual({
      componentId: 'c1',
      priceCop: 1_849_000,
      condition: 'new',
      warrantyMonths: 24,
      stock: null,
      sku: null,
      description: 'Hola',
    });
  });

  it('sin notas envía null', () => {
    expect(toOfferBody({ ...emptyDraft, price: '5', notes: '   ' }).description).toBeNull();
  });
});

describe('priceReference', () => {
  it('con menos de 2 ofertas no hay referencia', () => {
    expect(priceReference([])).toBeNull();
    expect(priceReference([{ priceCop: 100 }])).toBeNull();
  });

  it('calcula mínimo, promedio y máximo', () => {
    expect(priceReference([{ priceCop: 100 }, { priceCop: 300 }, { priceCop: 200 }])).toEqual({
      count: 3,
      min: 100,
      max: 300,
      average: 200,
    });
  });
});

describe('deltaVsAverage', () => {
  it('da el porcentaje contra el promedio con un decimal', () => {
    expect(deltaVsAverage(980, 1000)).toBe(-2);
    expect(deltaVsAverage(1100, 1000)).toBe(10);
    expect(deltaVsAverage(1000, 1000)).toBe(0);
    expect(deltaVsAverage(1849, 1890)).toBe(-2.2);
  });
});

describe('photoProblem', () => {
  it('acepta JPG y PNG de hasta 5 MB', () => {
    expect(photoProblem(file('image/jpeg', 1000))).toBeNull();
    expect(photoProblem(file('image/png', 5 * 1024 * 1024))).toBeNull();
  });

  it('rechaza otros formatos, archivos grandes y vacíos', () => {
    expect(photoProblem(file('image/webp', 1000))).toMatch(/JPG o PNG/);
    expect(photoProblem(file('application/pdf', 1000))).toMatch(/JPG o PNG/);
    expect(photoProblem(file('image/png', 5 * 1024 * 1024 + 1))).toMatch(/5 MB/);
    expect(photoProblem(file('image/png', 0))).toMatch(/vacío/);
  });
});

describe('formatBytes', () => {
  it('muestra KB o MB', () => {
    expect(formatBytes(500)).toBe('1 KB');
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(2.4 * 1024 * 1024)).toBe('2,4 MB');
  });
});

describe('existencias y SKU', () => {
  it('parseStock: vacío es sin control, enteros de 0 a 1.000.000 y lo demás no sirve', () => {
    expect(parseStock('')).toBeNull();
    expect(parseStock('   ')).toBeNull();
    expect(parseStock('0')).toBe(0);
    expect(parseStock('12')).toBe(12);
    expect(parseStock('1.000')).toBe(1000);
    expect(parseStock('1000000')).toBe(1_000_000);
    expect(parseStock('1000001')).toBeUndefined();
    expect(parseStock('-1')).toBeUndefined();
    expect(parseStock('2,5')).toBeUndefined();
    expect(parseStock('mucho')).toBeUndefined();
  });

  it('el paso 2 valida las existencias y el largo del SKU', () => {
    const ok = { ...emptyDraft, price: '5', stock: '10', sku: 'ABC-1' };
    expect(stepErrors(1, ok)).toEqual({});
    expect(stepErrors(1, { ...ok, stock: 'x' }).stock).toMatch(/1\.000\.000/);
    expect(stepErrors(1, { ...ok, sku: 'x'.repeat(61) }).sku).toMatch(/60/);
    expect(stepErrors(1, { ...ok, stock: '' })).toEqual({});
  });

  it('toOfferBody envía las existencias y el SKU, o null si van vacíos', () => {
    const body = toOfferBody({ ...emptyDraft, price: '5', stock: '7', sku: ' A-1 ' });
    expect(body.stock).toBe(7);
    expect(body.sku).toBe('A-1');
    const blank = toOfferBody({ ...emptyDraft, price: '5' });
    expect(blank.stock).toBeNull();
    expect(blank.sku).toBeNull();
  });

  it('draftFromOffer lee existencias y SKU, y toEditBody envía solo lo que cambió', () => {
    const offer = {
      component: { id: 'c1' },
      priceCop: 100,
      condition: 'new',
      warrantyMonths: 12,
      description: null,
      stock: 5,
      sku: 'A-1',
    };
    const draft = draftFromOffer(offer);
    expect(draft.stock).toBe('5');
    expect(draft.sku).toBe('A-1');
    expect(toEditBody(draft, offer)).toEqual({});
    expect(toEditBody({ ...draft, stock: '0' }, offer)).toEqual({ stock: 0 });
    expect(toEditBody({ ...draft, stock: '', sku: '' }, offer)).toEqual({ stock: null, sku: null });
    // Una oferta sin los campos (respuesta anterior) se lee como sin control
    const old = { ...offer, stock: undefined, sku: undefined };
    expect(draftFromOffer(old)).toMatchObject({ stock: '', sku: '' });
    expect(toEditBody(draftFromOffer(old), old)).toEqual({});
  });
});

describe('H-018: existencias con punto', () => {
  it('un decimal no se lee como otro número; los miles con punto sí', () => {
    expect(parseStock('1.5')).toBeUndefined();
    expect(parseStock('10.5')).toBeUndefined();
    expect(parseStock('1.000')).toBe(1000);
    expect(parseStock('25')).toBe(25);
    expect(parseStock('')).toBeNull();
  });
});
