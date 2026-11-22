import { describe, expect, it } from 'vitest';
import { splitLines } from './db-lib.mjs';

describe('splitLines (salida de psql)', () => {
  it('separa por \\n y por \\r\\n sin dejar el \\r pegado al nombre', () => {
    expect(splitLines('006_a.sql\r\n007_b.sql\r\n')).toEqual(['006_a.sql', '007_b.sql']);
    expect(splitLines('006_a.sql\n007_b.sql\n')).toEqual(['006_a.sql', '007_b.sql']);
  });

  it('ignora líneas vacías y espacios sobrantes', () => {
    expect(splitLines('\r\n  x.sql \r\n\r\n')).toEqual(['x.sql']);
    expect(splitLines('')).toEqual([]);
  });
});
