import { AppError } from '../../kernel/errors.js';

const iso = (value) => new Date(value).toISOString();

/**
 * Notificaciones dentro de la plataforma (la campana del portal del vendedor).
 * @param {{ repository: ReturnType<import('./repository.js').createNotificationsRepository> }} deps
 */
export function createNotificationsService({ repository }) {
  return {
    /**
     * Deja una notificación al usuario. Nunca interrumpe a quien la origina: un fallo al guardarla
     * se descarta (la operación que la causó ya ocurrió).
     * @param {string} userId
     * @param {{ kind: string, title: string, body?: string | null, data?: Record<string, unknown> }} notification
     */
    async notify(userId, notification) {
      try {
        await repository.insert({ userId, ...notification });
      } catch {
        // la notificación es informativa: no debe romper la acción del vendedor
      }
    },

    async list(userId, { unread, limit }) {
      const [rows, unreadCount] = await Promise.all([
        repository.list(userId, { unreadOnly: unread, limit }),
        repository.countUnread(userId),
      ]);
      return {
        items: rows.map((row) => ({
          id: row.id,
          kind: row.kind,
          title: row.title,
          body: row.body ?? null,
          data: row.data ?? {},
          createdAt: iso(row.createdAt),
          read: Boolean(row.readAt),
        })),
        unreadCount,
      };
    },

    async markRead(userId, id) {
      if (!(await repository.markRead(userId, id))) {
        throw new AppError('NOT_FOUND', { message: 'No encontramos esa notificación.' });
      }
    },

    async markAllRead(userId) {
      await repository.markAllRead(userId);
    },
  };
}
