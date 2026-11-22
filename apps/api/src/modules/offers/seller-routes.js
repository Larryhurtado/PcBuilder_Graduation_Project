import {
  MAX_IMAGE_BYTES,
  createOfferBodySchema,
  imageMimeTypes,
  offerIdParamsSchema,
  presignBodySchema,
  updateOfferBodySchema,
  visibilityBodySchema,
} from '@hw/contracts';
import express, { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { validate } from '../../http/validate.js';
import { AppError } from '../../kernel/errors.js';

/** Convierte los errores del lector de cuerpo (archivo demasiado grande) en FILE_REJECTED. */
function rejectBadUpload(error, _req, _res, next) {
  if (error?.type === 'entity.too.large') return next(new AppError('FILE_REJECTED'));
  next(error);
}

/**
 * Rutas del vendedor sobre sus ofertas (cuelgan de /api/v1/seller/offers).
 * @param {{ service: ReturnType<import('./seller-service.js').createSellerOffersService>,
 *   auth: { requireAuth: Function, requireRole: Function } }} deps
 */
export function createSellerOffersRouter({ service, auth, importRateLimitOptions = {} }) {
  const router = Router();
  // La carga masiva toca muchas filas: máximo 20 por hora por IP
  const importLimiter = rateLimit({
    windowMs: 60 * 60_000,
    limit: 20,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new AppError('RATE_LIMITED')),
    ...importRateLimitOptions,
  });
  const seller = [auth.requireAuth, auth.requireRole('seller')];
  const idParams = validate({ params: offerIdParamsSchema });

  // Subida de fotos en dos pasos (mismo flujo que tendrá producción con almacenamiento de objetos)
  router.post(
    '/seller/offers/images/presign',
    ...seller,
    validate({ body: presignBodySchema }),
    async (req, res) => {
      res.json(await service.presignImage(req.user.userId, req.valid.body));
    },
  );

  router.put(
    '/seller/offers/images/:name',
    ...seller,
    express.raw({ type: imageMimeTypes, limit: MAX_IMAGE_BYTES }),
    rejectBadUpload,
    async (req, res) => {
      await service.storeImage(req.user.userId, {
        name: req.params.name,
        mimeType: req.get('content-type')?.split(';')[0].trim(),
        bytes: req.body,
      });
      res.status(204).end();
    },
  );

  router.post(
    '/seller/offers',
    ...seller,
    validate({ body: createOfferBodySchema }),
    async (req, res) => {
      res.status(201).json({ offer: await service.create(req.user.userId, req.valid.body) });
    },
  );

  router.get('/seller/offers', ...seller, async (req, res) => {
    res.json({ items: await service.list(req.user.userId) });
  });

  // Inventario en CSV (UTF-8 con BOM, para abrir en Excel con las tildes bien)
  router.get('/seller/offers/export.csv', ...seller, async (req, res) => {
    const csv = await service.exportCsv(req.user.userId);
    const day = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
    res
      .status(200)
      .set({
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="inventario-${day}.csv"`,
      })
      .send(csv);
  });

  // Carga masiva: el cuerpo es el CSV como texto. Con ?dryRun=true solo se valida y se cuenta.
  router.post(
    '/seller/offers/import',
    importLimiter,
    ...seller,
    express.text({ type: ['text/csv', 'text/plain', 'application/csv'], limit: '1mb' }),
    async (req, res) => {
      if (typeof req.body !== 'string' || req.body.trim() === '') {
        throw new AppError('VALIDATION_ERROR', {
          message: 'Envía el contenido del CSV como texto (Content-Type: text/csv).',
        });
      }
      const dryRun = req.query.dryRun === 'true';
      res.json(await service.importCsv(req.user.userId, req.body, { dryRun }));
    },
  );

  router.patch(
    '/seller/offers/:id/visibility',
    ...seller,
    validate({ params: offerIdParamsSchema, body: visibilityBodySchema }),
    async (req, res) => {
      const offer = await service.setVisibility(
        req.user.userId,
        req.valid.params.id,
        req.valid.body.status,
      );
      res.json({ offer });
    },
  );

  router.patch(
    '/seller/offers/:id',
    ...seller,
    validate({ params: offerIdParamsSchema, body: updateOfferBodySchema }),
    async (req, res) => {
      res.json({
        offer: await service.update(req.user.userId, req.valid.params.id, req.valid.body),
      });
    },
  );

  router.delete('/seller/offers/:id', ...seller, idParams, async (req, res) => {
    await service.remove(req.user.userId, req.valid.params.id);
    res.status(204).end();
  });

  return router;
}
