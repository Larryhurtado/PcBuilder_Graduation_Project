/**
 * ¿La oferta acaba de "entrar" en bajo stock? Es cierto cuando las existencias nuevas quedan entre
 * 1 y el umbral y antes estaban por encima (o sin control). Así el aviso sale una sola vez: mientras
 * siga en el rango no se repite, y vuelve a salir cuando se repone por encima del umbral y baja otra vez.
 * Llegar a 0 no cuenta: eso tiene su propio aviso ("agotada").
 * @param {number | null | undefined} previous existencias antes del cambio (null = sin control)
 * @param {number | null | undefined} next existencias después del cambio
 * @param {number | null | undefined} threshold umbral de la tienda (null = sin alerta)
 */
export function enteredLowStock(previous, next, threshold) {
  if (threshold == null || next == null || next <= 0 || next > threshold) return false;
  return previous == null || previous > threshold;
}
