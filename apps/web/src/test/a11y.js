/**
 * Ayudantes de accesibilidad para las pruebas. Imitan tres reglas de axe que la revisión de la
 * ronda 2 encontró rotas: `label-content-name-mismatch` (el nombre accesible debe contener el texto
 * visible), `heading-order` (los títulos no se saltan niveles) y `landmark-unique` (cada región
 * tiene un nombre distinto).
 */

const norm = (text) => text.replace(/\s+/g, ' ').trim().toLowerCase();

/** El texto que ve una persona en el elemento: sin íconos (aria-hidden) ni texto solo para lectores. */
export function visibleText(element) {
  const clone = element.cloneNode(true);
  for (const hidden of clone.querySelectorAll('[aria-hidden="true"], .sr-only')) hidden.remove();
  return norm(clone.textContent ?? '');
}

/**
 * El `aria-label` de un control debe contener su texto visible (WCAG 2.5.3): quien usa control por
 * voz dice lo que ve. Devuelve un mensaje con el problema, o null si está bien.
 * @param {Element} element
 */
export function nameMismatch(element) {
  const label = element.getAttribute('aria-label');
  if (!label) return null;
  const visible = visibleText(element);
  if (!visible || norm(label).includes(visible)) return null;
  return `El nombre accesible "${label}" no contiene el texto visible "${visible}"`;
}

/**
 * Controles a los que aplica la regla: los que toman su nombre de su contenido (no regiones ni
 * grupos). Los interruptores quedan fuera: su texto visible es el estado que muestran ("Visible"),
 * no su nombre, y axe tampoco los revisa.
 */
const CONTROLS =
  'button:not([role="switch"]), a[href], [role="button"], [role="link"], [role="tab"], [role="checkbox"], [role="radio"], [role="menuitem"], [role="option"]';

/** Todos los controles de un contenedor cuyo nombre accesible no contiene su texto visible. */
export function nameMismatches(container) {
  return [...container.querySelectorAll(CONTROLS)]
    .map((element) => nameMismatch(element))
    .filter(Boolean);
}

/** Saltos de nivel entre títulos consecutivos (por ejemplo h1 → h3), en el orden del documento. */
export function headingSkips(container) {
  const levels = [...container.querySelectorAll('h1, h2, h3, h4, h5, h6')].map((heading) =>
    Number(heading.tagName[1]),
  );
  const skips = [];
  levels.forEach((level, index) => {
    if (index > 0 && level > levels[index - 1] + 1) {
      skips.push(`h${levels[index - 1]} → h${level}`);
    }
  });
  return skips;
}

/** Nombres repetidos entre las regiones de un mismo tipo (por ejemplo, dos buscadores sin nombre). */
export function duplicateLandmarks(container, selector) {
  const names = [...container.querySelectorAll(selector)].map(
    (element) =>
      element.getAttribute('aria-label') ??
      document.getElementById(element.getAttribute('aria-labelledby') ?? '')?.textContent ??
      '',
  );
  return names.filter((name, index) => names.indexOf(name) !== index);
}
