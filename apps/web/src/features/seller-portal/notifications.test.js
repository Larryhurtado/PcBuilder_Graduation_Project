import { describe, expect, it } from 'vitest';
import { badgeText, describeNotification, timeAgo } from './notifications.js';

const NOW = Date.parse('2026-11-23T15:00:00.000Z');
const ago = (minutes) => new Date(NOW - minutes * 60_000).toISOString();

describe('timeAgo', () => {
  it('dice qué tan reciente es', () => {
    expect(timeAgo(ago(0), NOW)).toBe('ahora');
    expect(timeAgo(ago(5), NOW)).toBe('hace 5 min');
    expect(timeAgo(ago(59), NOW)).toBe('hace 59 min');
    expect(timeAgo(ago(60), NOW)).toBe('hace 1 h');
    expect(timeAgo(ago(60 * 23), NOW)).toBe('hace 23 h');
    expect(timeAgo(ago(60 * 24), NOW)).toBe('ayer');
    expect(timeAgo(ago(60 * 24 * 3), NOW)).toBe('hace 3 días');
  });

  it('pasada una semana muestra la fecha, y una fecha inválida no muestra nada', () => {
    expect(timeAgo(ago(60 * 24 * 10), NOW)).toMatch(/\d/);
    expect(timeAgo('no es fecha', NOW)).toBe('');
  });

  it('una fecha futura (reloj desfasado) cuenta como ahora', () => {
    expect(timeAgo(ago(-10), NOW)).toBe('ahora');
  });
});

describe('badgeText', () => {
  it('muestra el número y "9+" desde 10', () => {
    expect(badgeText(1)).toBe('1');
    expect(badgeText(9)).toBe('9');
    expect(badgeText(10)).toBe('9+');
    expect(badgeText(250)).toBe('9+');
  });
});

describe('describeNotification', () => {
  it('agotada y poco stock llevan a editar esa oferta', () => {
    const data = { offerId: 'abc' };
    for (const kind of ['offer_out_of_stock', 'offer_low_stock']) {
      const view = describeNotification({ kind, data });
      expect(view.to).toBe('/vendedor/publicar?editar=abc');
      expect(view.cta).toBe('Actualizar existencias');
    }
  });

  it('sin oferta en los datos lleva al inventario', () => {
    expect(describeNotification({ kind: 'offer_low_stock', data: {} }).to).toBe(
      '/vendedor/inventario',
    );
  });

  it('tienda aprobada lleva a la verificación', () => {
    expect(describeNotification({ kind: 'store_approved', data: { storeId: 's' } }).to).toBe(
      '/vendedor/verificacion',
    );
  });

  it('un tipo desconocido se muestra igual, sin enlace', () => {
    const view = describeNotification({ kind: 'algo_nuevo', data: {} });
    expect(view.to).toBeNull();
    expect(view.icon).toBe('notifications');
  });
});
