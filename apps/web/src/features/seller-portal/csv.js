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
          message: row.message,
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
