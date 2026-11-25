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

const group = (digits) => (digits ? Number(digits).toLocaleString('es-CO') : '');

/**
 * Máscara de un campo de pesos mientras se escribe: "849000" pasa a "849.000". Solo borra lo que
 * no es número ni separador; un punto o una coma que NO agrupan de a tres cifras ("10.5", "12,5")
 * se dejan a la vista para que la validación los rechace con su mensaje, en vez de borrarlos en
 * silencio y guardar otro valor (10.5 → 105). Mientras se escribe unos miles ("1.8", "1.84") el
 * texto queda tal cual hasta completar las tres cifras. Al borrar siempre se vuelve a agrupar.
 * @param {string} text lo que quedó en el campo tras la tecla
 * @param {string} [previous] el texto que había antes de la tecla
 * @returns {string}
 */
export function maskWholeNumber(text, previous = '') {
  const clean = String(text).replace(/[^\d.,]/g, '');
  const digits = clean.replace(/\D/g, '');
  if (!/[.,]/.test(clean) || clean.length < previous.length) return group(digits);
  if (clean.includes(',')) return clean;
  const parts = clean.split('.');
  const last = parts[parts.length - 1];
  const head = parts.slice(0, -1);
  const groupedHead = head.every((part, index) =>
    index === 0 ? /^\d{1,3}$/.test(part) : part.length === 3,
  );
  // Agrupación completa (o dígitos pegados detrás de un número ya agrupado): se normaliza
  if (groupedHead && last.length >= 3 && /^\d+$/.test(last)) return group(digits);
  return clean;
}
