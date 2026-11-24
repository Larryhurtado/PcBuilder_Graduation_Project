import { describe, expect, it } from 'vitest';
import { parseWholeNumber } from './numbers.js';

describe('parseWholeNumber (H-018)', () => {
  it('lee enteros sin puntos y con puntos o espacios que agrupan de a tres cifras', () => {
    expect(parseWholeNumber('0')).toBe(0);
    expect(parseWholeNumber('849000')).toBe(849000);
    expect(parseWholeNumber(' 849000 ')).toBe(849000);
    expect(parseWholeNumber('1.849.000')).toBe(1849000);
    expect(parseWholeNumber('2 500 000')).toBe(2500000);
    expect(parseWholeNumber('999.999.999.999')).toBe(999999999999);
  });

  it('un decimal escrito de más NO se lee como otro entero: 10.5 no es 105', () => {
    for (const text of ['10.5', '1.5', '1.50', '0.5', '10.55', '1849.5', '12.34.567']) {
      expect(parseWholeNumber(text)).toBeNull();
    }
  });

  it('un punto que agrupa mal tampoco se acepta', () => {
    for (const text of ['1.84', '1.8490', '1.849.00', '.849', '849.', '1..849']) {
      expect(parseWholeNumber(text)).toBeNull();
    }
  });

  it('coma, letras, signos y vacío no son enteros', () => {
    for (const text of ['12,5', 'abc', '-300', '+5', '1e5', '', '   ', '1 849 0']) {
      expect(parseWholeNumber(text)).toBeNull();
    }
  });

  it('"10.500" se lee como diez mil quinientos, como se escribe en Colombia', () => {
    expect(parseWholeNumber('10.500')).toBe(10500);
  });
});
