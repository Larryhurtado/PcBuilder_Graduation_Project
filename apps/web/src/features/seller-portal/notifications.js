/** Cada tipo de notificación: su icono, su color y a dónde lleva al tocarla. */
const KINDS = {
  offer_out_of_stock: {
    icon: 'production_quantity_limits',
    tone: 'text-incompatible',
    target: (data) =>
      data.offerId ? `/vendedor/publicar?editar=${data.offerId}` : '/vendedor/inventario',
    cta: 'Actualizar existencias',
  },
  offer_low_stock: {
    icon: 'inventory_2',
    tone: 'text-unverifiable',
    target: (data) =>
      data.offerId ? `/vendedor/publicar?editar=${data.offerId}` : '/vendedor/inventario',
    cta: 'Actualizar existencias',
  },
  store_approved: {
    icon: 'verified',
    tone: 'text-compatible',
    target: () => '/vendedor/verificacion',
    cta: 'Ver verificación',
  },
};

const FALLBACK = {
  icon: 'notifications',
  tone: 'text-primary',
  target: () => null,
  cta: null,
};

/** Datos de presentación de una notificación; un tipo que el portal no conoce se muestra igual. */
export function describeNotification(notification) {
  const kind = KINDS[notification.kind] ?? FALLBACK;
  const target = kind.target(notification.data ?? {});
  // Solo se lleva a rutas internas del portal
  return {
    icon: kind.icon,
    tone: kind.tone,
    to: typeof target === 'string' && target.startsWith('/vendedor') ? target : null,
    cta: kind.cta,
  };
}

/**
 * "ahora", "hace 5 min", "hace 3 h", "ayer" o la fecha, para saber qué tan reciente es.
 * @param {string} iso
 * @param {number} [now] milisegundos (para pruebas)
 */
export function timeAgo(iso, now = Date.now()) {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return '';
  const minutes = Math.max(0, Math.floor((now - time) / 60_000));
  if (minutes < 1) return 'ahora';
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'ayer';
  if (days < 7) return `hace ${days} días`;
  return new Date(time).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });
}

/** Cuántas no leídas se muestran en la insignia: "9+" desde 10. */
export const badgeText = (count) => (count > 9 ? '9+' : String(count));
