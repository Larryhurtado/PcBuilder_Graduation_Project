import {
  MAX_IMAGE_BYTES,
  convertBodySchema,
  imageMimeTypes,
  presignBodySchema,
  publicStoreParamsSchema,
  publicStoresQuerySchema,
  updateStoreBodySchema,
} from '@hw/contracts';
import express, { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { validate } from '../../http/validate.js';
import { AppError } from '../../kernel/errors.js';

/**
 * Rutas del vendedor sobre su negocio (cuelgan de /api/v1/seller).
 * @param {{ service: ReturnType<import('./service.js').createStoresService>,
 *   auth: { requireAuth: Function, requireRole: Function } }} deps
 */
export function createStoresRouter({
  service,
  auth,
  rateLimitOptions = {},
  supportWhatsapp = null,
}) {
  const router = Router();
  const { requireAuth, requireRole } = auth;

  // El directorio es público: se limita por IP (un solo contador para el listado y el detalle)
  const publicLimiter = rateLimit({
    windowMs: 60_000,
    limit: 120,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new AppError('RATE_LIMITED')),
    ...rateLimitOptions,
  });

  // Directorio público de comercios verificados ("Comercios verificados" del inicio)
  router.get(
    '/stores',
    publicLimiter,
    validate({ query: publicStoresQuerySchema }),
    async (req, res) => {
      res.json({ items: await service.listPublic(req.valid.query) });
    },
  );

  router.get(
    '/stores/:id',
    publicLimiter,
    validate({ params: publicStoreParamsSchema }),
    async (req, res) => {
      res.json(await service.getPublic(req.valid.params.id));
    },
  );

  // Número de soporte por WhatsApp de la plataforma (viene de la configuración)
  router.get('/support', (_req, res) => {
    res.json({ whatsappE164: supportWhatsapp });
  });

  // Logo de la tienda: mismo flujo en dos pasos que las fotos de ofertas
  router.post(
    '/seller/store/logo/presign',
    requireAuth,
    requireRole('seller'),
    validate({ body: presignBodySchema }),
    async (req, res) => {
      res.json(await service.presignLogo(req.user.userId, req.valid.body));
    },
  );

  router.put(
    '/seller/store/logo/:name',
    requireAuth,
    requireRole('seller'),
    express.raw({ type: imageMimeTypes, limit: MAX_IMAGE_BYTES }),
    // un archivo de más de 5 MB se rechaza como cualquier otro archivo no válido
    (error, _req, _res, next) =>
      next(error?.type === 'entity.too.large' ? new AppError('FILE_REJECTED') : error),
    async (req, res) => {
      await service.storeLogo(req.user.userId, {
        name: req.params.name,
        mimeType: req.get('content-type')?.split(';')[0].trim(),
        bytes: req.body,
      });
      res.status(204).end();
    },
  );

  router.post(
    '/seller/convert',
    requireAuth,
    requireRole('buyer'),
    validate({ body: convertBodySchema }),
    async (req, res) => {
      res.status(201).json(await service.convert(req.user.userId, req.valid.body));
    },
  );

  router.get('/seller/store', requireAuth, requireRole('seller'), async (req, res) => {
    res.json({ store: await service.getStore(req.user.userId) });
  });

  router.patch(
    '/seller/store',
    requireAuth,
    requireRole('seller'),
    validate({ body: updateStoreBodySchema }),
    async (req, res) => {
      res.json({ store: await service.updateStore(req.user.userId, req.valid.body) });
    },
  );

  router.get(
    '/seller/verification/status',
    requireAuth,
    requireRole('seller'),
    async (req, res) => {
      res.json(await service.getVerificationStatus(req.user.userId));
    },
  );

  return router;
}
