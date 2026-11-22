import { AppError } from '../../kernel/errors.js';

/**
 * Ventana de descarte de eventos repetidos de la misma sesión sobre la misma oferta.
 * Evita métricas infladas por recargas o doble clic (Diseño Integral, 10.3).
 */
export const DEDUPE_WINDOW_SECONDS = {
  view: 30 * 60,
  whatsapp_click: 10 * 60,
};

export const MAX_RANGE_DAYS = 90;
const DAY_MS = 86_400_000;

/** Día calendario en Colombia (AAAA-MM-DD). */
const bogotaDay = (date) => date.toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
const toMs = (day) => Date.parse(`${day}T00:00:00Z`);
const fromMs = (ms) => new Date(ms).toISOString().slice(0, 10);

/**
 * @param {{
 *   repository: ReturnType<import('./repository.js').createAnalyticsRepository>,
 *   offers: { getOffer: (id: string) => Promise<{ store: { id: string } }>,
 *             countByStatus?: (storeId: string) => Promise<{ active: number, paused: number }> },
 *   stores?: { getStoreByOwner: (userId: string) => Promise<{ id: string } | null> },
 *   hashSession: (ip?: string, userAgent?: string) => string,
 * }} deps `offers` y `stores` son las fachadas públicas de esos módulos (regla M-1)
 */
export function createAnalyticsService({ repository, offers, stores, hashSession }) {
  async function requireStore(userId) {
    const store = await stores.getStoreByOwner(userId);
    if (!store)
      throw new AppError('NOT_FOUND', { message: 'Aún no tienes un negocio registrado.' });
    return store;
  }

  /** Rango en días de Colombia: por defecto los últimos 7 terminando hoy; de 1 a 90 días. */
  function resolveRange({ from, to } = {}, now) {
    const toDay = to ?? bogotaDay(now);
    const fromDay = from ?? fromMs(toMs(toDay) - 6 * DAY_MS);
    const days = (toMs(toDay) - toMs(fromDay)) / DAY_MS + 1;
    if (days < 1 || days > MAX_RANGE_DAYS) {
      throw new AppError('VALIDATION_ERROR', {
        message: `El rango debe ser de 1 a ${MAX_RANGE_DAYS} días.`,
      });
    }
    return { fromDay, toDay, days };
  }

  return {
    /**
     * Resumen del panel del vendedor (HU-17): totales y serie diaria del rango, en hora de Colombia.
     * Por defecto, los últimos 7 días. Las ofertas activas y pausadas son las de hoy, no las del rango.
     */
    async getSellerSummary(userId, query = {}, now = new Date()) {
      const store = await requireStore(userId);
      const { fromDay, toDay, days } = resolveRange(query, now);
      // El periodo anterior dura lo mismo y termina el día antes de que empiece el actual
      const prevTo = fromMs(toMs(fromDay) - DAY_MS);
      const prevFrom = fromMs(toMs(prevTo) - (days - 1) * DAY_MS);

      const [rows, previousRows, counts] = await Promise.all([
        repository.dailyCounts(store.id, fromDay, toDay),
        repository.dailyCounts(store.id, prevFrom, prevTo),
        offers.countByStatus(store.id),
      ]);
      const byDay = new Map(rows.map((row) => [row.day, row]));
      const daily = Array.from({ length: days }, (_, i) => {
        const day = fromMs(toMs(fromDay) + i * DAY_MS);
        const row = byDay.get(day);
        return { day, views: row?.views ?? 0, whatsappClicks: row?.whatsappClicks ?? 0 };
      });
      const sum = (list, key) => list.reduce((total, item) => total + (item[key] ?? 0), 0);
      return {
        totals: {
          views: sum(daily, 'views'),
          whatsappClicks: sum(daily, 'whatsappClicks'),
          activeOffers: counts.active,
          pausedOffers: counts.paused,
          draftOffers: counts.draft ?? 0,
        },
        daily,
        previous: {
          from: prevFrom,
          to: prevTo,
          totals: {
            views: sum(previousRows, 'views'),
            whatsappClicks: sum(previousRows, 'whatsappClicks'),
          },
        },
      };
    },

    /**
     * Las ofertas con más clics a WhatsApp (y luego más vistas) del rango, con su nombre y estado
     * actuales. Las dadas de baja después de recibir eventos salen con estado `deleted`.
     */
    async getTopOffers(userId, query = {}, now = new Date()) {
      const store = await requireStore(userId);
      const { fromDay, toDay } = resolveRange(query, now);
      const rows = await repository.topOffers(store.id, fromDay, toDay, query.limit ?? 5);
      const details = await offers.describeOffers(
        store.id,
        rows.map((row) => row.offerId),
      );
      return {
        items: rows.map((row) => {
          const detail = details.get(row.offerId);
          return {
            offerId: row.offerId,
            views: row.views,
            whatsappClicks: row.whatsappClicks,
            displayName: detail?.displayName ?? null,
            category: detail?.category ?? null,
            priceCop: detail?.priceCop ?? null,
            status: detail?.status ?? null,
          };
        }),
      };
    },

    /** Vistas y clics por hora del día (0 a 23, hora de Colombia) del rango; las 24 horas siempre salen. */
    async getByHour(userId, query = {}, now = new Date()) {
      const store = await requireStore(userId);
      const { fromDay, toDay } = resolveRange(query, now);
      const rows = await repository.byHour(store.id, fromDay, toDay);
      const byHour = new Map(rows.map((row) => [row.hour, row]));
      return {
        hours: Array.from({ length: 24 }, (_, hour) => ({
          hour,
          views: byHour.get(hour)?.views ?? 0,
          whatsappClicks: byHour.get(hour)?.whatsappClicks ?? 0,
        })),
      };
    },

    /**
     * Registra una vista o un clic a WhatsApp. La oferta debe ser pública: si no existe, está
     * pausada o es de un comercio sin verificar, `offers.getOffer` lanza 404 y no se guarda nada.
     * Del visitante solo se conserva un hash anónimo: la IP y el agente de usuario no se guardan.
     * @returns {Promise<{ recorded: boolean }>}
     */
    async record({ offerId, type }, { ip, userAgent } = {}) {
      const offer = await offers.getOffer(offerId);
      const recorded = await repository.insertEvent({
        offerId,
        storeId: offer.store.id,
        type,
        sessionHash: hashSession(ip, userAgent),
        windowSeconds: DEDUPE_WINDOW_SECONDS[type],
      });
      return { recorded };
    },

    /** Crea las particiones del mes actual y del siguiente (se llama al arrancar la API). */
    async ensurePartitions(now = new Date()) {
      const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
      for (const month of [first, next]) {
        await repository.ensureMonthPartition(month.toISOString().slice(0, 10));
      }
    },
  };
}
