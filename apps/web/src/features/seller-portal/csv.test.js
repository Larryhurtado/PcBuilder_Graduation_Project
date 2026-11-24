import { describe, expect, it } from 'vitest';
import { translateCsvIssue } from './csv.js';

describe('translateCsvIssue', () => {
  it('cambia los textos técnicos por lo que se espera en cada columna', () => {
    for (const column of [
      'componentId',
      'condition',
      'priceCop',
      'warrantyMonths',
      'stock',
      'sku',
      'status',
      'description',
    ]) {
      const text = translateCsvIssue(column, 'Invalid input: expected number, received string');
      expect(text).not.toMatch(/Invalid|expected|received/);
      expect(text.length).toBeGreaterThan(20);
    }
    expect(translateCsvIssue('priceCop', 'Too small: expected number to be >0')).toMatch(
      /mayor que 0/,
    );
    expect(translateCsvIssue('sku', 'Too big: expected string to have <=60 characters')).toMatch(
      /60 caracteres/,
    );
  });

  it('una columna desconocida recibe un mensaje general en español', () => {
    expect(translateCsvIssue('otra', 'Invalid input')).toBe(
      'El valor de esta columna no es válido.',
    );
  });

  it('un mensaje ya escrito en español no se toca', () => {
    expect(translateCsvIssue('priceCop', 'Falta la columna priceCop.')).toBe(
      'Falta la columna priceCop.',
    );
  });
});
