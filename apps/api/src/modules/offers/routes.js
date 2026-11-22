import { offersQuerySchema } from '@hw/contracts';
import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../http/validate.js';

const idParams = z.object({ id: z.guid() });
const featuredQuery = z.object({
  limit: z.coerce.number().int().min(1).max(20).default(8),
  /** Igual que en GET /offers: `true` agrega `component.specs` a cada oferta. */
  includeSpecs: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .default(false),
});

/**
 * Rutas públicas de ofertas (cuelgan de /api/v1).
 * @param {{ service: object, softAuth?: Function, getPreferredCity?: (userId: string) => Promise<string | null> }} deps
 *   `softAuth` y `getPreferredCity` son opcionales: con ellos, quien tiene sesión ve primero las
 *   ofertas de su ciudad preferida (solo con el orden por defecto).
 */
export function createOffersRouter({ service, softAuth, getPreferredCity }) {
  const router = Router();

  router.get(
    '/offers',
    softAuth ?? ((_req, _res, next) => next()),
    validate({ query: offersQuerySchema }),
    async (req, res) => {
      let preferredCity;
      if (req.user && getPreferredCity) {
        // Si no se puede leer la preferencia, el catálogo responde igual con el orden normal
        preferredCity = await getPreferredCity(req.user.userId).catch(() => undefined);
      }
      res.json(
        await service.search(req.valid.query, { preferredCity: preferredCity ?? undefined }),
      );
    },
  );

  // Va antes de /offers/:id para que "featured" no se interprete como un id
  router.get('/offers/featured', validate({ query: featuredQuery }), async (req, res) => {
    const { limit, includeSpecs } = req.valid.query;
    res.json(await service.featured(limit, { includeSpecs }));
  });

  router.get('/offers/:id', validate({ params: idParams }), async (req, res) => {
    res.json(await service.getOffer(req.valid.params.id));
  });

  return router;
}
