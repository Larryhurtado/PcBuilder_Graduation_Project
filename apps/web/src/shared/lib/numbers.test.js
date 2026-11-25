import { describe, expect, it } from 'vitest';
import { maskWholeNumber, parseWholeNumber } from './numbers.js';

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

describe('maskWholeNumber (H-040)', () => {
  // Teclea carácter a carácter como lo hace el campo: cada tecla pasa por la máscara
  const type = (text) =>
    [...text].reduce((shown, char) => maskWholeNumber(shown + char, shown), '');

  it('agrupa los miles mientras se escribe', () => {
    expect(type('849000')).toBe('849.000');
    expect(type('1849000')).toBe('1.849.000');
    expect(type('1.849.000')).toBe('1.849.000');
  });

  it('un decimal escrito de más NO se borra en silencio: 10.5 queda a la vista', () => {
    expect(type('10.5')).toBe('10.5');
    expect(type('1.50')).toBe('1.50');
    expect(type('1849000.5')).toBe('1.849.000.5');
    expect(parseWholeNumber(type('1849000.5'))).toBeNull();
    expect(type('12,5')).toBe('12,5');
    for (const text of ['10.5', '1.50', '12,5']) expect(parseWholeNumber(type(text))).toBeNull();
  });

  it('quita letras y símbolos, y al borrar vuelve a agrupar', () => {
    expect(type('abc')).toBe('');
    expect(type('$ 1849000')).toBe('1.849.000');
    expect(maskWholeNumber('1.849.00', '1.849.000')).toBe('184.900');
    expect(maskWholeNumber('', '5')).toBe('');
  });

  it('pegar un número agrupado o con dígitos de más lo normaliza', () => {
    expect(maskWholeNumber('1.849.000')).toBe('1.849.000');
    expect(maskWholeNumber('1.849.0005', '1.849.000')).toBe('18.490.005');
  });
});
