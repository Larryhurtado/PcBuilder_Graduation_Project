import { describe, expect, it } from 'vitest';
import { enteredLowStock } from './low-stock.js';

describe('enteredLowStock', () => {
  it('avisa cuando baja de por encima del umbral al umbral o menos (sin llegar a 0)', () => {
    expect(enteredLowStock(10, 5, 5)).toBe(true);
    expect(enteredLowStock(10, 1, 5)).toBe(true);
    expect(enteredLowStock(null, 3, 5)).toBe(true); // empezó a llevar control
  });

  it('no avisa mientras siga en el rango (una sola vez hasta que se reponga)', () => {
    expect(enteredLowStock(5, 4, 5)).toBe(false);
    expect(enteredLowStock(3, 3, 5)).toBe(false);
  });

  it('vuelve a avisar tras reponer por encima del umbral y volver a bajar', () => {
    expect(enteredLowStock(3, 20, 5)).toBe(false);
    expect(enteredLowStock(20, 4, 5)).toBe(true);
  });

  it('no avisa al llegar a 0, por encima del umbral, sin control ni sin alerta configurada', () => {
    expect(enteredLowStock(10, 0, 5)).toBe(false);
    expect(enteredLowStock(10, 6, 5)).toBe(false);
    expect(enteredLowStock(10, null, 5)).toBe(false);
    expect(enteredLowStock(10, 2, null)).toBe(false);
    expect(enteredLowStock(10, 2, undefined)).toBe(false);
  });

  it('reponer desde 0 a una cifra baja no vuelve a avisar', () => {
    expect(enteredLowStock(0, 3, 5)).toBe(false);
  });
});
