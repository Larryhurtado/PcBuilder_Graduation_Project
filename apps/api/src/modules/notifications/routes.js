import { notificationsQuerySchema, offerIdParamsSchema } from '@hw/contracts';
import { Router } from 'express';
import { validate } from '../../http/validate.js';

/**
 * Notificaciones del vendedor (cuelgan de /api/v1/seller).
 * @param {{ service: ReturnType<import('./service.js').createNotificationsService>,
 *   auth: { requireAuth: Function, requireRole: Function } }} deps
 */
export function createNotificationsRouter({ service, auth }) {
  const router = Router();
  const seller = [auth.requireAuth, auth.requireRole('seller')];

  router.get(
    '/seller/notifications',
    ...seller,
    validate({ query: notificationsQuerySchema }),
    async (req, res) => {
      res.json(await service.list(req.user.userId, req.valid.query));
    },
  );

  // Va antes de /:id/read para que "read-all" no se interprete como un id
  router.post('/seller/notifications/read-all', ...seller, async (req, res) => {
    await service.markAllRead(req.user.userId);
    res.status(204).end();
  });

  router.post(
    '/seller/notifications/:id/read',
    ...seller,
    validate({ params: offerIdParamsSchema }),
    async (req, res) => {
      await service.markRead(req.user.userId, req.valid.params.id);
      res.status(204).end();
    },
  );

  return router;
}
