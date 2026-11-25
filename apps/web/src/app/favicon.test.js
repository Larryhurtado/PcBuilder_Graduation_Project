import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path) => readFileSync(join(import.meta.dirname, '../..', path), 'utf8');

describe('Ícono de la pestaña (H-001)', () => {
  it('index.html enlaza un favicon y el archivo existe', () => {
    const html = read('index.html');
    expect(html).toContain('<link rel="icon" type="image/svg+xml" href="/favicon.svg" />');
    const svg = read('public/favicon.svg');
    expect(svg.trimStart().startsWith('<svg')).toBe(true);
    expect(svg).toContain('viewBox="0 0 24 24"');
  });
});
