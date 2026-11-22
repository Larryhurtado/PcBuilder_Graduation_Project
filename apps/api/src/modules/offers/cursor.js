import { AppError } from '../../kernel/errors.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}/;

const invalid = () => new AppError('VALIDATION_ERROR', { message: 'El cursor no es válido.' });

/**
 * Cursor opaco de paginación por claves (keyset): guarda el orden, el valor del último elemento
 * y su id. Para `newest` el valor es la fecha como texto de PostgreSQL (conserva los
 * microsegundos; una fecha de JavaScript los perdería y saltaría o repetiría ofertas).
 *
 * Con la ciudad preferida (`cityFirst`) el orden es "primero las de la ciudad, luego las más
 * recientes", y el cursor guarda también si la última oferta era de esa ciudad (`c`).
 * @param {'price_asc' | 'price_desc' | 'newest'} sort
 * @param {{ offerId: string, priceCop: number, publishedAtRaw: string, inPreferredCity?: boolean }} row
 * @param {{ cityFirst?: boolean }} [options]
 */
export function encodeCursor(sort, row, { cityFirst = false } = {}) {
  const value = sort === 'newest' ? row.publishedAtRaw : row.priceCop;
  const data = { s: sort, v: value, id: row.offerId };
  if (cityFirst) data.c = row.inPreferredCity ? 1 : 0;
  return Buffer.from(JSON.stringify(data)).toString('base64url');
}

/**
 * Un cursor solo vale con el mismo orden y el mismo modo: el de una consulta sin ciudad
 * preferida no sirve para una con ella (y al revés), porque el orden de las filas es distinto.
 * @param {string} text
 * @param {'price_asc' | 'price_desc' | 'newest'} sort
 * @param {{ cityFirst?: boolean }} [options]
 * @returns {{ value: string | number, id: string, inCity?: boolean }}
 */
export function decodeCursor(text, sort, { cityFirst = false } = {}) {
  let data;
  try {
    data = JSON.parse(Buffer.from(text, 'base64url').toString('utf8'));
  } catch {
    throw invalid();
  }
  if (!data || data.s !== sort || typeof data.id !== 'string' || !UUID.test(data.id))
    throw invalid();
  const valueOk =
    sort === 'newest'
      ? typeof data.v === 'string' && TIMESTAMP.test(data.v)
      : Number.isFinite(data.v);
  if (!valueOk) throw invalid();
  if (cityFirst !== (data.c !== undefined)) throw invalid();
  if (cityFirst) {
    if (data.c !== 0 && data.c !== 1) throw invalid();
    return { value: data.v, id: data.id, inCity: data.c === 1 };
  }
  return { value: data.v, id: data.id };
}
