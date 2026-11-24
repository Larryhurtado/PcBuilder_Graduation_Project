import { ApiError } from '../../shared/api/client.js';

/** El API acepta hasta 1 MB y 500 filas por archivo. */
export const MAX_CSV_BYTES = 1024 * 1024;

const BOM = '﻿';

/** Nombre del archivo exportado, con la fecha de hoy (hora local). */
export function exportFileName(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `inventario-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.csv`;
}

/** El navegador quita el BOM al leer texto; Excel lo necesita para mostrar bien las tildes. */
export const withBom = (text) => (text.startsWith(BOM) ? text : BOM + text);

/** Por qué no se puede usar un archivo elegido, o null si está bien. */
export function fileProblem(file) {
  if (!/\.csv$/i.test(file.name) && !/csv|excel|text\/plain/i.test(file.type)) {
    return 'El archivo debe ser un CSV (.csv). En Excel: Guardar como → CSV UTF-8.';
  }
  if (file.size === 0) return 'El archivo está vacío.';
  if (file.size > MAX_CSV_BYTES) return 'El archivo pesa más de 1 MB. Divídelo en partes.';
  return null;
}

/** Qué se espera en cada columna, en palabras de quien edita el archivo en Excel. */
const COLUMN_RULES = {
  componentId: 'El componentId no es válido: usa el que trae el archivo que descargaste.',
  condition: 'La condición debe ser new (nuevo) o used (usado).',
  priceCop: 'El precio debe ser un número entero mayor que 0, sin puntos ni decimales.',
  warrantyMonths: 'La garantía debe ser un número entero de meses, de 0 a 120.',
  stock: 'Las existencias deben ser un número entero de 0 a 1.000.000, o dejarse vacías.',
  sku: 'El SKU no puede pasar de 60 caracteres.',
  status: 'El estado debe ser active (activa), paused (pausada) o draft (borrador).',
  description: 'La descripción no puede pasar de 1.000 caracteres.',
};

/** Los textos técnicos de la validación llegan en inglés: "Invalid input: expected number…". */
const TECHNICAL =
  /^(invalid|too (small|big)|required|expected|unrecognized|string must|number must)/i;

/**
 * El motivo de una fila del CSV en español. Si el servidor ya lo mandó en español se respeta; si
 * llega el texto técnico de la validación (en inglés) se cambia por lo que se espera en esa
 * columna, que es lo que el vendedor puede corregir.
 * @param {string} column
 * @param {string} message
 */
export function translateCsvIssue(column, message) {
  if (!TECHNICAL.test(message.trim())) return message;
  return COLUMN_RULES[column] ?? 'El valor de esta columna no es válido.';
}

/**
 * Qué mostrar cuando falla una importación: las filas con error que reporta la API (línea, columna
 * y motivo) o un mensaje general.
 * @param {unknown} error
 * @returns {{ message: string, rows: { line: number, column: string, message: string }[] }}
 */
export function describeImportError(error) {
  if (!(error instanceof ApiError)) {
    return { message: 'No pudimos revisar el archivo. Inténtalo de nuevo.', rows: [] };
  }
  const raw = error.details?.errors;
  const rows = Array.isArray(raw)
    ? raw
        .filter((row) => row && typeof row.message === 'string')
        .map((row) => ({
          line: Number(row.line) || 0,
          column: typeof row.column === 'string' ? row.column : '',
          message: translateCsvIssue(typeof row.column === 'string' ? row.column : '', row.message),
        }))
    : [];
  if (rows.length > 0) {
    return {
      message: `El archivo tiene ${rows.length === 1 ? 'un error' : `${rows.length} errores`}. No se guardó nada: corrígelos y vuelve a subirlo.`,
      rows,
    };
  }
  return { message: error.userMessage, rows: [] };
}
