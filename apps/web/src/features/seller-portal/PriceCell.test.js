import { describe, expect, it } from 'vitest';
import { parsePrice, priceProblem } from './PriceCell.jsx';

describe('priceProblem', () => {
  it('un precio válido no tiene problema', () => {
    for (const text of ['1', '849000', '1.849.000', ' 2 500 000 ', '999.999.999.999']) {
      expect(priceProblem(text)).toBeNull();
      expect(parsePrice(text)).not.toBeNull();
    }
  });

  it('cada problema dice qué corregir', () => {
    expect(priceProblem('')).toMatch(/Escribe el precio en pesos/);
    expect(priceProblem('   ')).toMatch(/Escribe el precio en pesos/);
    expect(priceProblem('abc')).toMatch(/solo números enteros/);
    expect(priceProblem('12,5')).toMatch(/solo números enteros/);
    expect(priceProblem('-300')).toMatch(/solo números enteros/);
    expect(priceProblem('0')).toBe('El precio debe ser mayor que 0');
    expect(priceProblem('1.000.000.000.000')).toBe('El precio máximo es $ 999.999.999.999 COP');
  });

  it('coincide con parsePrice: hay problema exactamente cuando el precio no se puede leer', () => {
    for (const text of ['', '0', 'abc', '12,5', '-300', '1000000000000', '5', '1.849.000']) {
      expect(priceProblem(text) === null).toBe(parsePrice(text) !== null);
    }
  });
});
