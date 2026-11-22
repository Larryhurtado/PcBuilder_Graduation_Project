// Ciudad preferida en PATCH /me y direcciones de las fotos según el almacenamiento.
import cookieParser from 'cookie-parser';
import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createAuthMiddleware } from '../../http/auth.js';
import { errorHandler, notFoundHandler } from '../../http/error-handler.js';
import { requestId } from '../../http/request-id.js';
import { createOffersService } from '../offers/service.js';
import { createStoresService } from '../stores/service.js';
import { createIdentityRouter } from './routes.js';

describe('PATCH /me con ciudad preferida', () => {
  function appWith() {
    const service = { updateProfile: vi.fn(async (_id, patch) => ({ id: 'u1', ...patch })) };
    const { requireAuth } = createAuthMiddleware(() => ({ userId: 'u1', role: 'buyer' }));
    const app = express();
    app.use(requestId);
    app.use(express.json());
    app.use(cookieParser());
    app.use('/api/v1', createIdentityRouter({ service, requireAuth }));
    app.use(notFoundHandler);
    app.use(errorHandler);
    return { app, service };
  }
  const as = { Authorization: 'Bearer ok' };

  it.each([['Cali'], ['Bogotá'], ['Barranquilla'], ['Medellín']])('acepta %s', async (city) => {
    const { app, service } = appWith();
    const res = await request(app).patch('/api/v1/me').set(as).send({ preferredCity: city });
    expect(res.status).toBe(200);
    expect(service.updateProfile).toHaveBeenCalledWith('u1', { preferredCity: city });
  });

  it('null la quita; nombre y ciudad pueden ir juntos', async () => {
    const { app, service } = appWith();
    await request(app).patch('/api/v1/me').set(as).send({ preferredCity: null });
    expect(service.updateProfile).toHaveBeenLastCalledWith('u1', { preferredCity: null });
    await request(app)
      .patch('/api/v1/me')
      .set(as)
      .send({ fullName: ' Ana ', preferredCity: 'Cali' });
    expect(service.updateProfile).toHaveBeenLastCalledWith('u1', {
      fullName: 'Ana',
      preferredCity: 'Cali',
    });
  });

  it.each([['Pasto'], ['cali'], ['Bogota'], [''], [7]])('rechaza %s con 422', async (city) => {
    const { app, service } = appWith();
    const res = await request(app).patch('/api/v1/me').set(as).send({ preferredCity: city });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(service.updateProfile).not.toHaveBeenCalled();
  });
});

describe('las direcciones de las fotos las decide el almacenamiento', () => {
  const cdn = (key) =>
    key ? `https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/${key}` : null;
  const row = {
    offerId: 'o1',
    priceCop: 100,
    itemCondition: 'new',
    warrantyMonths: 0,
    publishedAt: new Date('2026-11-01T00:00:00Z'),
    componentId: 'c1',
    category: 'gpu',
    brand: 'B',
    model: 'M',
    displayName: 'B M',
    storeId: 's1',
    storeName: 'Tienda',
    coverImageKey: 'offers/s1/a.png',
  };

  it('ofertas: portada y fotos del detalle usan la dirección inyectada (CDN)', async () => {
    const repository = {
      search: vi.fn(async () => [row]),
      findPublicById: vi.fn(async () => row),
      findImages: vi.fn(async () => [{ storageKey: 'offers/s1/a.png', position: 1 }]),
    };
    const service = createOffersService({ repository, catalog: {}, imageUrl: cdn });
    expect((await service.search({ sort: 'newest', limit: 5 })).items[0].coverImageUrl).toBe(
      cdn('offers/s1/a.png'),
    );
    expect((await service.featured(1)).items[0].coverImageUrl).toBe(cdn('offers/s1/a.png'));
    expect((await service.getOffer('o1')).images[0].url).toBe(cdn('offers/s1/a.png'));
  });

  it('ofertas: sin foto la portada es null aunque el almacenamiento sea externo', async () => {
    const repository = { search: vi.fn(async () => [{ ...row, coverImageKey: null }]) };
    const service = createOffersService({ repository, catalog: {}, imageUrl: cdn });
    expect((await service.featured(1)).items[0].coverImageUrl).toBeNull();
  });

  it('ofertas: sin almacenamiento inyectado conserva /storage (disco local)', async () => {
    const repository = { search: vi.fn(async () => [row]) };
    const service = createOffersService({ repository, catalog: {} });
    expect((await service.featured(1)).items[0].coverImageUrl).toBe('/storage/offers/s1/a.png');
  });

  it('comercios: el logo del perfil y del directorio usan la dirección inyectada', async () => {
    const store = {
      id: 's1',
      legalName: 'L',
      tradeName: 'T',
      logoKey: 'logos/s1/x.png',
      isVerified: true,
    };
    const repository = {
      findByOwner: vi.fn(async () => store),
      listVerified: vi.fn(async () => [{ ...store, offersCount: 1 }]),
      findVerifiedById: vi.fn(async () => ({ ...store, offersCount: 1 })),
    };
    const service = createStoresService({
      repository,
      identity: {},
      verification: {},
      imageUrl: cdn,
    });
    expect((await service.getStore('u1')).logoUrl).toBe(cdn('logos/s1/x.png'));
    expect((await service.listPublic({ limit: 5 }))[0].logoUrl).toBe(cdn('logos/s1/x.png'));
    expect((await service.getPublic('s1')).logoUrl).toBe(cdn('logos/s1/x.png'));
  });
});
