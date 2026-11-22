import { describe, expect, it } from 'vitest';
import {
  alternativeCriterion,
  alternativeFilters,
  ALTERNATIVES_LIMIT,
  pickAlternatives,
} from './alternatives.js';

const offer = (offerId, componentId) => ({ offerId, component: { id: componentId } });

describe('alternativeFilters', () => {
  it('CPU y placa: el mismo socket', () => {
    expect(alternativeFilters({ category: 'cpu', specs: { socket: 'AM5' } })).toEqual({
      socket: ['AM5'],
    });
    expect(alternativeFilters({ category: 'motherboard', specs: { socket: 'LGA 1700' } })).toEqual({
      socket: ['LGA 1700'],
    });
  });

  it('RAM: el mismo tipo de memoria', () => {
    expect(alternativeFilters({ category: 'ram', specs: { ramType: 'DDR5' } })).toEqual({
      ram_type: ['DDR5'],
    });
  });

  it('disipador: los sockets que admite', () => {
    expect(alternativeFilters({ category: 'cooler', specs: { sockets: ['AM4', 'AM5'] } })).toEqual({
      cooler_socket: ['AM4', 'AM5'],
    });
  });

  it('sin un dato clave que la API filtre, solo la categoría', () => {
    for (const category of ['gpu', 'psu', 'case', 'storage']) {
      expect(alternativeFilters({ category, specs: { wattageW: 750 } })).toEqual({});
    }
  });

  it('un dato desconocido no genera un filtro vacío', () => {
    expect(alternativeFilters({ category: 'cpu', specs: { socket: null } })).toEqual({});
    expect(alternativeFilters({ category: 'cooler', specs: { sockets: [] } })).toEqual({});
  });
});

describe('alternativeCriterion', () => {
  it('dice qué comparten las alternativas', () => {
    expect(alternativeCriterion({ category: 'cpu', specs: { socket: 'AM5' } })).toContain('AM5');
    expect(alternativeCriterion({ category: 'ram', specs: { ramType: 'DDR4' } })).toContain('DDR4');
    expect(alternativeCriterion({ category: 'cooler', specs: { sockets: ['AM4', 'AM5'] } })).toBe(
      'Disipadores compatibles con AM4, AM5',
    );
    expect(alternativeCriterion({ category: 'gpu', specs: {} })).toBe(
      'Otras piezas de esta categoría',
    );
  });
});

describe('pickAlternatives', () => {
  it('excluye la pieza que se está viendo', () => {
    const result = pickAlternatives([offer('o1', 'a'), offer('o2', 'b')], 'a');
    expect(result.map((item) => item.offerId)).toEqual(['o2']);
  });

  it('deja una sola oferta por pieza: la primera, que es la más barata', () => {
    const result = pickAlternatives([offer('o1', 'b'), offer('o2', 'b'), offer('o3', 'c')], 'a');
    expect(result.map((item) => item.offerId)).toEqual(['o1', 'o3']);
  });

  it('muestra como máximo las que indica el límite', () => {
    const many = Array.from({ length: 10 }, (_, index) => offer(`o${index}`, `c${index}`));
    expect(pickAlternatives(many, 'a')).toHaveLength(ALTERNATIVES_LIMIT);
    expect(pickAlternatives(many, 'a', 2)).toHaveLength(2);
  });

  it('sin otras piezas devuelve una lista vacía', () => {
    expect(pickAlternatives([offer('o1', 'a')], 'a')).toEqual([]);
    expect(pickAlternatives([], 'a')).toEqual([]);
  });
});
