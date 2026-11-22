/**
 * Alternativas directas de una pieza: otras piezas de su categoría que comparten el dato clave de
 * la que se está viendo (socket, tipo de memoria…). Para las categorías sin un dato que la API
 * filtre (GPU, fuente, gabinete, almacenamiento) son simplemente las otras de la categoría.
 */

/** Cuántas alternativas se muestran. */
export const ALTERNATIVES_LIMIT = 3;

/**
 * Filtros de GET /offers que deja a las piezas con el mismo dato clave.
 * @param {{ category: string, specs: Record<string, any> }} component
 * @returns {Record<string, string[]>}
 */
export function alternativeFilters({ category, specs }) {
  switch (category) {
    case 'cpu':
    case 'motherboard':
      return specs.socket ? { socket: [specs.socket] } : {};
    case 'ram':
      return specs.ramType ? { ram_type: [specs.ramType] } : {};
    case 'cooler':
      return specs.sockets?.length ? { cooler_socket: specs.sockets } : {};
    default:
      return {};
  }
}

/** Qué comparten las alternativas con la pieza, para decírselo a la persona. */
export function alternativeCriterion({ category, specs }) {
  const filters = alternativeFilters({ category, specs });
  if (filters.socket)
    return `Piezas de la misma categoría con el mismo socket (${filters.socket[0]})`;
  if (filters.ram_type) return `Memorias del mismo tipo (${filters.ram_type[0]})`;
  if (filters.cooler_socket) {
    return `Disipadores compatibles con ${filters.cooler_socket.join(', ')}`;
  }
  return 'Otras piezas de esta categoría';
}

/**
 * Deja una oferta por pieza (la más barata, porque llegan ordenadas por precio) sin incluir la pieza
 * que se está viendo.
 * @param {{ offerId: string, component: { id: string } }[]} offers
 * @param {string} componentId
 */
export function pickAlternatives(offers, componentId, max = ALTERNATIVES_LIMIT) {
  const seen = new Set([componentId]);
  const result = [];
  for (const offer of offers) {
    if (seen.has(offer.component.id)) continue;
    seen.add(offer.component.id);
    result.push(offer);
    if (result.length === max) break;
  }
  return result;
}
