/**
 * Traduce los errores de validación de una fila del CSV a un código estable y un mensaje en
 * español. Los códigos están en `importErrorCodes` (@hw/contracts) para que el frontend pueda
 * traducirlos o mostrar su propio texto sin depender del mensaje.
 */
const BY_COLUMN = {
  componentId: [
    'INVALID_COMPONENT_ID',
    'El identificador del producto no es válido (debe ser el componentId del catálogo).',
  ],
  condition: ['INVALID_CONDITION', 'El estado debe ser "new" (nuevo) o "used" (usado).'],
  warrantyMonths: [
    'INVALID_WARRANTY',
    'La garantía debe ser un número entero de meses entre 0 y 120.',
  ],
  stock: [
    'INVALID_STOCK',
    'Las existencias deben ser un número entero entre 0 y 1.000.000 (vacío = sin control).',
  ],
  sku: ['INVALID_SKU', 'El SKU debe tener entre 1 y 60 caracteres.'],
  status: ['INVALID_STATUS', 'El estado de publicación debe ser "active", "paused" o "draft".'],
  description: ['INVALID_DESCRIPTION', 'La descripción admite hasta 1000 caracteres.'],
};

function priceMessage(raw) {
  if (typeof raw === 'string') {
    return 'El precio debe ser un número entero en pesos, sin puntos, comas ni símbolos.';
  }
  if (!Number.isInteger(raw)) return 'El precio debe ser un número entero en pesos.';
  if (raw <= 0) return 'El precio debe ser mayor que 0.';
  return 'El precio supera el máximo de 12 dígitos.';
}

/**
 * @param {string | null} column columna con el problema
 * @param {unknown} _issue incidencia de Zod (el mensaje en inglés no se usa)
 * @param {unknown} raw valor leído del archivo (undefined si la celda venía vacía o faltaba)
 * @returns {{ code: string, message: string }}
 */
export function describeIssue(column, _issue, raw) {
  if (raw === undefined && column) {
    return { code: 'REQUIRED', message: `Falta el dato obligatorio de la columna ${column}.` };
  }
  if (column === 'priceCop') return { code: 'INVALID_PRICE', message: priceMessage(raw) };
  const known = BY_COLUMN[column];
  if (known) return { code: known[0], message: known[1] };
  return { code: 'INVALID_VALUE', message: 'El valor no es válido.' };
}
