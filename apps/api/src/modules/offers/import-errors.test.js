import { importErrorCodes, importRowSchema } from '@hw/contracts';
import { describe, expect, it } from 'vitest';
import { describeIssue } from './import-errors.js';

const ID = '6b03b443-7b22-491c-b301-7e2a285359df';
const errorsFor = (raw) => {
  const parsed = importRowSchema.safeParse(raw);
  if (parsed.success) return [];
  return parsed.error.issues.map((issue) => {
    const column = issue.path.join('.') || null;
    return { column, ...describeIssue(column, issue, raw[column]) };
  });
};

describe('describeIssue', () => {
  it('un dato obligatorio ausente es REQUIRED, en español', () => {
    const errors = errorsFor({ condition: 'new', priceCop: 1000 });
    expect(errors).toEqual([
      { column: 'componentId', code: 'REQUIRED', message: expect.stringContaining('componentId') },
    ]);
  });

  it('el precio negativo, cero o con texto da INVALID_PRICE con el motivo correcto', () => {
    const msg = (priceCop) => errorsFor({ componentId: ID, condition: 'new', priceCop })[0];
    expect(msg(-5)).toMatchObject({
      code: 'INVALID_PRICE',
      message: 'El precio debe ser mayor que 0.',
    });
    expect(msg(0).code).toBe('INVALID_PRICE');
    expect(msg(1.5).message).toMatch(/entero/);
    expect(msg('1.500.000').message).toMatch(/sin puntos/);
    expect(msg(10 ** 13).message).toMatch(/máximo/);
  });

  it('cada columna tiene su código', () => {
    const base = { componentId: ID, condition: 'new', priceCop: 1000 };
    const code = (extra) => errorsFor({ ...base, ...extra })[0]?.code;
    expect(code({ componentId: 'x' })).toBe('INVALID_COMPONENT_ID');
    expect(code({ condition: 'refurbished' })).toBe('INVALID_CONDITION');
    expect(code({ status: 'oculto' })).toBe('INVALID_STATUS');
    expect(code({ stock: -1 })).toBe('INVALID_STOCK');
    expect(code({ warrantyMonths: 500 })).toBe('INVALID_WARRANTY');
    expect(code({ sku: 'x'.repeat(61) })).toBe('INVALID_SKU');
    expect(code({ description: 'x'.repeat(1001) })).toBe('INVALID_DESCRIPTION');
  });

  it('ningún mensaje queda en inglés técnico y todos los códigos están en el contrato', () => {
    const base = { componentId: ID, condition: 'new', priceCop: 1000 };
    for (const extra of [{ status: 'x' }, { stock: 'a' }, { condition: 'z' }, { priceCop: 'a' }]) {
      for (const e of errorsFor({ ...base, ...extra })) {
        expect(e.message).not.toMatch(/Invalid|expected|received/);
        expect(importErrorCodes).toContain(e.code);
      }
    }
  });
});
