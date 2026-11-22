/**
 * CSV del inventario del vendedor: lectura tolerante (coma o punto y coma, comillas, saltos de línea
 * dentro de un campo, BOM) y escritura segura para abrir en Excel.
 */

/**
 * Marca de orden de bytes UTF-8: Excel la usa para respetar las tildes.
 */
export const BOM = String.fromCharCode(0xfeff);

/**
 * Lee un CSV (RFC 4180). Detecta el separador (`,` o `;`, que es el que usa Excel en español) por la
 * primera línea. Ignora las líneas vacías.
 * @param {string} text
 * @returns {{ headers: string[], records: { line: number, cells: string[] }[] }}
 */
export function parseCsv(text) {
  const source = text.startsWith(BOM) ? text.slice(1) : text;
  const firstLine = source.split(/\r?\n/, 1)[0] ?? '';
  const delimiter =
    (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';

  const records = [];
  let cells = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let recordLine = 1;
  let sawContent = false;

  const endCell = () => {
    cells.push(cell);
    cell = '';
  };
  const endRecord = () => {
    endCell();
    if (sawContent || cells.some((c) => c.trim() !== '')) records.push({ line: recordLine, cells });
    cells = [];
    sawContent = false;
  };

  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
      } else {
        if (char === '\n') line++;
        cell += char;
      }
      continue;
    }
    if (char === '"' && cell === '') {
      quoted = true;
      sawContent = true;
    } else if (char === delimiter) {
      endCell();
      sawContent = true;
    } else if (char === '\r' || char === '\n') {
      if (char === '\r' && source[i + 1] === '\n') i++;
      endRecord();
      line++;
      recordLine = line;
    } else {
      cell += char;
    }
  }
  if (cell !== '' || cells.length || sawContent) endRecord();

  const [header, ...rest] = records;
  return { headers: (header?.cells ?? []).map((h) => h.trim()), records: rest };
}

/** Evita la inyección de fórmulas: una celda que empieza por = + - @ se envía como texto. */
const safe = (value) => (/^[=+\-@\t\r]/.test(value) ? `'${value}` : value);

/** Escapa una celda (comillas si lleva separador, comillas o saltos de línea). */
function cell(value) {
  if (value === null || value === undefined) return '';
  const text = typeof value === 'number' ? String(value) : safe(String(value));
  return /[",;\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/**
 * @param {string[]} columns
 * @param {Record<string, unknown>[]} rows
 * @returns {string} CSV con BOM (para que Excel respete las tildes) y saltos de línea \r\n
 */
export function toCsv(columns, rows) {
  const lines = [
    columns.join(','),
    ...rows.map((row) => columns.map((c) => cell(row[c])).join(',')),
  ];
  return `${BOM}${lines.join('\r\n')}\r\n`;
}
