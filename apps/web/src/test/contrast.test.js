import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(import.meta.dirname, '../index.css'), 'utf8');
const token = (name) => css.match(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})`))?.[1];

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('Contraste del tema (H-028, WCAG 1.4.3: 4,5:1 para texto normal)', () => {
  it('el rojo de "incompatible" se lee sobre las superficies oscuras y sobre el fondo de un conflicto', () => {
    const red = token('incompatible');
    // El fondo de un conflicto mezcla el rojo al 10 % con la superficie de las tarjetas
    const conflictBg = '#312328';
    // El aviso legal de "Ser vendedor" (H-034) usa la misma mezcla sobre otra superficie
    const legalNoticeBg = '#36262a';
    // Las superficies donde axe midió ese rojo como texto: la página, las tarjetas y los conflictos
    for (const surface of [
      token('surface'),
      token('surface-container'),
      conflictBg,
      legalNoticeBg,
    ]) {
      expect(contrast(red, surface), `${red} sobre ${surface}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('el texto secundario sobre las pastillas gris (variante de superficie) se lee', () => {
    expect(contrast(token('on-surface-variant'), token('surface-variant'))).toBeGreaterThanOrEqual(
      4.5,
    );
  });
});

describe('Contraste del texto "incompatible" sobre su tinte (H-043)', () => {
  it('el sello y la línea de conflicto del Asistente usan un rojo claro que se lee sobre el tinte', () => {
    const error = token('error');
    // Tinte del rojo al 15 % sobre las superficies donde axe midió el sello y la línea de la lista
    for (const tint of ['#583438', '#452d31']) {
      expect(contrast(error, tint), `${error} sobre ${tint}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
