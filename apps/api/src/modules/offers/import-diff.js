/**
 * ¿La fila del CSV dejaría la oferta exactamente como ya está? Compara solo lo que el CSV puede
 * cambiar (precio, garantía, existencias, SKU, descripción y estado de publicación).
 * @param {{ priceCop: number|string, warrantyMonths: number, stock: number|null, sku: string|null, description: string|null, status: string }} current
 * @param {{ priceCop: number, warrantyMonths: number, stock: number|null, sku: string|null, description: string|null, status: string }} row
 */
export function isUnchanged(current, row) {
  return (
    Number(current.priceCop) === row.priceCop &&
    Number(current.warrantyMonths) === row.warrantyMonths &&
    (current.stock ?? null) === (row.stock ?? null) &&
    (current.sku ?? null) === (row.sku ?? null) &&
    (current.description ?? null) === (row.description ?? null) &&
    current.status === row.status
  );
}
