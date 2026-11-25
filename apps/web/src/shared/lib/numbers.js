/**
 * Número entero escrito por una persona en Colombia: "1849000" o con puntos (o espacios) que
 * separan los miles, "1.849.000". El punto solo vale como separador de miles cuando agrupa de a
 * tres cifras: "10.5" o "1.50" no son enteros y NO se leen como 105 ni 150 (antes se quitaba el
 * punto sin mirar y un decimal escrito de más cambiaba el valor 10 veces o más).
 * Devuelve null si el texto no es un entero escrito así.
 * @param {string} text
 * @returns {number | null}
 */
export function parseWholeNumber(text) {
  const clean = String(text).trim();
  if (/^\d+$/.test(clean)) return Number(clean);
  if (/^\d{1,3}([. ]\d{3})+$/.test(clean)) return Number(clean.replace(/[. ]/g, ''));
  return null;
}
