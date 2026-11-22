/**
 * Abre el diálogo de impresión del navegador. Desde ahí también se guarda como PDF. Devuelve false
 * si el navegador no puede imprimir.
 */
export function printPage() {
  try {
    window.print();
    return true;
  } catch {
    return false;
  }
}
