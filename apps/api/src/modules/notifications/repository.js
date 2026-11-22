/** SQL de la bandeja de notificaciones (notifications.inbox). @param {{ query: Function }} db */
export function createNotificationsRepository(db) {
  return {
    async insert({ userId, kind, title, body, data }) {
      await db.query(
        `INSERT INTO notifications.inbox (user_id, kind, title, body, data)
         VALUES ($1, $2, $3, $4, $5::jsonb)`,
        [userId, kind, title, body ?? null, JSON.stringify(data ?? {})],
      );
    },

    async list(userId, { unreadOnly, limit }) {
      const { rows } = await db.query(
        `SELECT id, kind, title, body, data, created_at, read_at
           FROM notifications.inbox
          WHERE user_id = $1 ${unreadOnly ? 'AND read_at IS NULL' : ''}
          ORDER BY created_at DESC, id DESC
          LIMIT $2`,
        [userId, limit],
      );
      return rows;
    },

    async countUnread(userId) {
      const { rows } = await db.query(
        'SELECT count(*)::int AS n FROM notifications.inbox WHERE user_id = $1 AND read_at IS NULL',
        [userId],
      );
      return rows[0].n;
    },

    /** Marca una como leída. Devuelve false si no existe o no es del usuario. */
    async markRead(userId, id) {
      const { rowCount } = await db.query(
        `UPDATE notifications.inbox SET read_at = COALESCE(read_at, now())
          WHERE id = $1 AND user_id = $2`,
        [id, userId],
      );
      return rowCount > 0;
    },

    async markAllRead(userId) {
      await db.query(
        'UPDATE notifications.inbox SET read_at = now() WHERE user_id = $1 AND read_at IS NULL',
        [userId],
      );
    },
  };
}
