import { describe, expect, it } from 'vitest';
import { BOM, parseCsv, toCsv } from './csv.js';

describe('parseCsv', () => {
  it('lee encabezados y filas con coma, y guarda la línea de cada registro', () => {
    const { headers, records } = parseCsv('a,b,c\n1,2,3\n4,5,6\n');
    expect(headers).toEqual(['a', 'b', 'c']);
    expect(records).toEqual([
      { line: 2, cells: ['1', '2', '3'] },
      { line: 3, cells: ['4', '5', '6'] },
    ]);
  });

  it('detecta el punto y coma (Excel en español)', () => {
    const { headers, records } = parseCsv('a;b;c\r\n1;2;3\r\n');
    expect(headers).toEqual(['a', 'b', 'c']);
    expect(records[0].cells).toEqual(['1', '2', '3']);
  });

  it('respeta las comillas: separadores, comillas dobles y saltos de línea dentro de un campo', () => {
    const { records } = parseCsv('a,b\n"uno, dos","dijo ""hola"""\n"línea 1\nlínea 2",x\nfin,y\n');
    expect(records[0].cells).toEqual(['uno, dos', 'dijo "hola"']);
    expect(records[1].cells).toEqual(['línea 1\nlínea 2', 'x']);
    // la línea física sigue contándose bien después de un campo con salto de línea
    // (el registro de "línea 1 / línea 2" empieza en la línea 3 y ocupa la 4; el siguiente es la 5)
    expect(records[1].line).toBe(3);
    expect(records[2]).toEqual({ line: 5, cells: ['fin', 'y'] });
  });

  it('ignora el BOM, las líneas vacías y acepta \\r\\n, \\n y la última línea sin salto', () => {
    const { headers, records } = parseCsv(`${BOM}a,b\r\n\r\n1,2\r\n\r\n3,4`);
    expect(headers).toEqual(['a', 'b']);
    expect(records.map((r) => r.cells)).toEqual([
      ['1', '2'],
      ['3', '4'],
    ]);
  });

  it('conserva las celdas vacías y los campos vacíos entre comas', () => {
    expect(parseCsv('a,b,c\n1,,3\n,,\n').records.map((r) => r.cells)).toEqual([
      ['1', '', '3'],
      ['', '', ''],
    ]);
  });

  it('un archivo vacío o solo con encabezados no tiene registros', () => {
    expect(parseCsv('')).toEqual({ headers: [], records: [] });
    expect(parseCsv('a,b\n').records).toEqual([]);
  });
});

describe('toCsv', () => {
  it('escribe con BOM, encabezados, \\r\\n y escapa comas, comillas y saltos de línea', () => {
    const csv = toCsv(
      ['a', 'b'],
      [
        { a: 'uno, dos', b: 'dijo "hola"' },
        { a: 'línea 1\nlínea 2', b: null },
        { a: 5, b: undefined },
      ],
    );
    expect(csv.startsWith(BOM)).toBe(true);
    expect(csv.endsWith('\r\n')).toBe(true);
    expect(csv.slice(1)).toBe('a,b\r\n"uno, dos","dijo ""hola"""\r\n"línea 1\nlínea 2",\r\n5,\r\n');
  });

  it('evita la inyección de fórmulas: =, +, - y @ al inicio se envían como texto', () => {
    const csv = toCsv(
      ['a'],
      [{ a: '=HYPERLINK("http://x")' }, { a: '+1+1' }, { a: '-2' }, { a: '@cmd' }, { a: 'normal' }],
    );
    const lines = csv.slice(1).trim().split('\r\n');
    expect(lines.slice(1)).toEqual([
      '"\'=HYPERLINK(""http://x"")"',
      "'+1+1",
      "'-2",
      "'@cmd",
      'normal',
    ]);
  });

  it('los números (incluso negativos) no se alteran', () => {
    expect(toCsv(['a'], [{ a: -5 }, { a: 0 }]).slice(1)).toBe('a\r\n-5\r\n0\r\n');
  });

  it('lo que se escribe se vuelve a leer igual (ida y vuelta)', () => {
    const rows = [
      { a: 'uno, dos', b: 'dijo "hola"', c: 'línea 1\nlínea 2' },
      { a: '', b: 'x', c: 'ñandú' },
    ];
    const { headers, records } = parseCsv(toCsv(['a', 'b', 'c'], rows));
    expect(headers).toEqual(['a', 'b', 'c']);
    expect(records.map((r) => Object.fromEntries(r.cells.map((v, i) => [headers[i], v])))).toEqual(
      rows,
    );
  });
});
