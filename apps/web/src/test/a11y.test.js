import { describe, expect, it } from 'vitest';
import { duplicateLandmarks, headingSkips, nameMismatch, nameMismatches } from './a11y.js';

const html = (markup) => {
  const container = document.createElement('div');
  container.innerHTML = markup;
  return container;
};

describe('nameMismatch', () => {
  it('detecta un nombre accesible que no contiene el texto visible', () => {
    const el = html(
      '<button aria-label="Agregar al armado X"><span>Al ensamble</span></button>',
    ).firstElementChild;
    expect(nameMismatch(el)).toMatch(/no contiene el texto visible "al ensamble"/);
  });

  it('acepta un nombre que contiene el texto visible, aunque sea más largo', () => {
    const el = html(
      '<button aria-label="Al ensamble: X"><span>Al ensamble</span></button>',
    ).firstElementChild;
    expect(nameMismatch(el)).toBeNull();
  });

  it('ignora los íconos y el texto solo para lectores de pantalla', () => {
    const el = html(
      '<a aria-label="Ver tienda: X"><span aria-hidden="true">storefront</span>Ver tienda<span class="sr-only"> (abre otra página)</span></a>',
    ).firstElementChild;
    expect(nameMismatch(el)).toBeNull();
  });

  it('sin aria-label o sin texto visible (solo un ícono) no hay nada que comparar', () => {
    expect(nameMismatch(html('<button>Texto</button>').firstElementChild)).toBeNull();
    expect(
      nameMismatch(
        html('<button aria-label="Cerrar"><span aria-hidden="true">x</span></button>')
          .firstElementChild,
      ),
    ).toBeNull();
  });

  it('nameMismatches lista todos los incumplimientos de un contenedor', () => {
    const c = html(
      '<button aria-label="A">B</button><button aria-label="C">C</button><a href="#" aria-label="D">E</a>',
    );
    expect(nameMismatches(c)).toHaveLength(2);
  });
});

describe('headingSkips', () => {
  it('detecta un salto de h1 a h3 pero no uno hacia arriba', () => {
    expect(headingSkips(html('<h1>a</h1><h3>b</h3>'))).toEqual(['h1 → h3']);
    expect(headingSkips(html('<h1>a</h1><h2>b</h2><h3>c</h3><h2>d</h2>'))).toEqual([]);
    expect(headingSkips(html('<h3>a</h3><h1>b</h1>'))).toEqual([]);
  });
});

describe('duplicateLandmarks', () => {
  it('detecta dos regiones con el mismo nombre o ambas sin nombre', () => {
    const c = html('<form role="search"></form><form role="search"></form>');
    expect(duplicateLandmarks(c, '[role="search"]')).toEqual(['']);
    const named = html(
      '<form role="search" aria-label="a"></form><form role="search" aria-label="b"></form>',
    );
    expect(duplicateLandmarks(named, '[role="search"]')).toEqual([]);
  });
});
