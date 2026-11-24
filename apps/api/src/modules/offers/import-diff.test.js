import { describe, expect, it } from 'vitest';
import { isUnchanged } from './import-diff.js';

const stored = {
  priceCop: '1500000', // numeric de PostgreSQL llega como texto
  warrantyMonths: 12,
  stock: 5,
  sku: 'A-1',
  description: null,
  status: 'active',
};
const row = {
  priceCop: 1500000,
  warrantyMonths: 12,
  stock: 5,
  sku: 'A-1',
  description: null,
  status: 'active',
};

describe('isUnchanged', () => {
  it('es cierto cuando todo coincide (el precio guardado como texto o número)', () => {
    expect(isUnchanged(stored, row)).toBe(true);
    expect(isUnchanged({ ...stored, priceCop: 1500000 }, row)).toBe(true);
  });

  it('un solo campo distinto basta para que cuente como cambio', () => {
    for (const patch of [
      { priceCop: 1400000 },
      { warrantyMonths: 6 },
      { stock: 4 },
      { stock: null },
      { sku: null },
      { description: 'nueva' },
      { status: 'paused' },
    ]) {
      expect(isUnchanged(stored, { ...row, ...patch }), JSON.stringify(patch)).toBe(false);
    }
  });

  it('null y ausente se tratan igual', () => {
    expect(isUnchanged({ ...stored, sku: undefined }, { ...row, sku: null })).toBe(true);
  });
});
