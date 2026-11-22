// Ciudad preferida en GET /offers: las ofertas de esa ciudad van primero, solo con el orden por defecto.
import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createAuthMiddleware } from '../../http/auth.js';
import { errorHandler, notFoundHandler } from '../../http/error-handler.js';
import { requestId } from '../../http/request-id.js';
import { AppError } from '../../kernel/errors.js';
import { decodeCursor, encodeCursor } from './cursor.js';
import { buildSearchQuery, usesCityFirst } from './repository.js';
import { createOffersRouter } from './routes.js';
import { createOffersService } from './service.js';

const ID = '6b03b443-7b22-491c-b301-7e2a285359df';
const ROW = {
  offerId: ID,
  priceCop: 100,
  publishedAtRaw: '2026-11-01 10:00:00.123456+00',
  inPreferredCity: true,
};

describe('usesCityFirst', () => {
  it('solo con ciudad preferida, orden newest y sin filtro de ciudad', () => {
    expect(usesCityFirst({ sort: 'newest', preferredCity: 'Cali' })).toBe(true);
    expect(usesCityFirst({ sort: 'newest', filters: {}, preferredCity: 'Cali' })).toBe(true);
    expect(usesCityFirst({ sort: 'price_asc', preferredCity: 'Cali' })).toBe(false);
    expect(usesCityFirst({ sort: 'price_desc', preferredCity: 'Cali' })).toBe(false);
    expect(usesCityFirst({ sort: 'newest' })).toBe(false);
    expect(usesCityFirst({ sort: 'newest', preferredCity: null })).toBe(false);
    expect(
      usesCityFirst({ sort: 'newest', filters: { city: 'Bogotá' }, preferredCity: 'Cali' }),
    ).toBe(false);
  });
});

describe('buildSearchQuery con ciudad preferida', () => {
  const build = (input) => buildSearchQuery({ sort: 'newest', limit: 21, ...input });

  it('ordena primero las de la ciudad (sin distinguir mayúsculas) y luego por fecha, con la ciudad como parámetro', () => {
    const { text, params } = build({ preferredCity: 'Cali', filters: {} });
    expect(text).toContain('COALESCE(lower(po.city) = lower($1), false) AS in_preferred_city');
    expect(text).toContain(
      'ORDER BY COALESCE(lower(po.city) = lower($1), false) DESC, po.published_at DESC, po.offer_id DESC',
    );
    expect(params[0]).toBe('Cali');
    expect(text).not.toContain("'Cali'");
  });

  it('la página siguiente compara (en ciudad, fecha, id) como una sola fila', () => {
    const { text, params } = build({
      preferredCity: 'Cali',
      filters: { category: 'gpu' },
      cursor: { value: '2026-11-01 10:00:00.123456+00', id: ID, inCity: false },
    });
    expect(text).toContain(
      '(COALESCE(lower(po.city) = lower($1), false), po.published_at, po.offer_id) < ($3::boolean, $4::timestamptz, $5::uuid)',
    );
    expect(params).toEqual(['Cali', 'gpu', false, '2026-11-01 10:00:00.123456+00', ID, 21]);
  });

  it('sin ciudad preferida la consulta es la de siempre (sin columna ni orden extra)', () => {
    const { text, params } = build({ filters: {} });
    expect(text).not.toContain('in_preferred_city');
    expect(text).toContain('ORDER BY po.published_at DESC, po.offer_id DESC');
    expect(params).toEqual([21]);
  });

  it('con orden por precio o con filtro de ciudad se ignora la preferencia', () => {
    expect(build({ preferredCity: 'Cali', sort: 'price_asc', filters: {} }).text).not.toContain(
      'in_preferred_city',
    );
    const withCity = build({ preferredCity: 'Cali', filters: { city: 'Bogotá' } });
    expect(withCity.text).not.toContain('in_preferred_city');
    expect(withCity.params).toEqual(['Bogotá', 21]);
  });
});

describe('cursor con ciudad preferida', () => {
  it('guarda si la última oferta era de la ciudad y vuelve a leerlo', () => {
    for (const inPreferredCity of [true, false]) {
      const cursor = encodeCursor('newest', { ...ROW, inPreferredCity }, { cityFirst: true });
      expect(decodeCursor(cursor, 'newest', { cityFirst: true })).toEqual({
        value: ROW.publishedAtRaw,
        id: ID,
        inCity: inPreferredCity,
      });
    }
  });

  it('un cursor de una consulta sin ciudad no sirve con ciudad, ni al revés (422)', () => {
    const plain = encodeCursor('newest', ROW);
    const withCity = encodeCursor('newest', ROW, { cityFirst: true });
    expect(() => decodeCursor(plain, 'newest', { cityFirst: true })).toThrowError(
      expect.objectContaining({ status: 422 }),
    );
    expect(() => decodeCursor(withCity, 'newest')).toThrowError(
      expect.objectContaining({ status: 422 }),
    );
    expect(decodeCursor(plain, 'newest')).toEqual({ value: ROW.publishedAtRaw, id: ID });
  });

  it('rechaza un valor de ciudad que no sea 0 o 1', () => {
    const forged = Buffer.from(
      JSON.stringify({ s: 'newest', v: ROW.publishedAtRaw, id: ID, c: 7 }),
    ).toString('base64url');
    expect(() => decodeCursor(forged, 'newest', { cityFirst: true })).toThrow();
  });
});

describe('servicio con ciudad preferida', () => {
  const setup = (rows) => {
    const repository = { search: vi.fn(async () => rows) };
    return { repository, service: createOffersService({ repository, catalog: {} }) };
  };
  const row = (n, inPreferredCity) => ({
    offerId: `00000000-0000-4000-8000-00000000000${n}`,
    priceCop: 100 * n,
    itemCondition: 'new',
    warrantyMonths: 0,
    publishedAt: new Date('2026-11-01T00:00:00Z'),
    publishedAtRaw: `2026-11-0${n} 10:00:00+00`,
    componentId: 'c',
    category: 'gpu',
    brand: 'B',
    model: 'M',
    displayName: 'B M',
    storeId: 's',
    storeName: 'T',
    inPreferredCity,
  });

  it('pasa la ciudad al repositorio y el cursor siguiente recuerda si la última era de la ciudad', async () => {
    const { service, repository } = setup([row(3, true), row(2, false), row(1, false)]);
    const page = await service.search({ sort: 'newest', limit: 2 }, { preferredCity: 'Cali' });
    expect(repository.search.mock.calls[0][0]).toMatchObject({ preferredCity: 'Cali', limit: 3 });
    expect(page.items).toHaveLength(2);
    expect(decodeCursor(page.nextCursor, 'newest', { cityFirst: true }).inCity).toBe(false);
  });

  it('con orden por precio no usa la ciudad y el cursor es el normal', async () => {
    const { service, repository } = setup([row(1, true), row(2, true)]);
    const page = await service.search({ sort: 'price_asc', limit: 1 }, { preferredCity: 'Cali' });
    expect(repository.search.mock.calls[0][0].preferredCity).toBeUndefined();
    expect(decodeCursor(page.nextCursor, 'price_asc')).toEqual({
      value: 100,
      id: expect.any(String),
    });
  });

  it('sin preferencia todo funciona como antes', async () => {
    const { service, repository } = setup([row(1, false)]);
    await service.search({ sort: 'newest', limit: 5 });
    expect(repository.search.mock.calls[0][0].preferredCity).toBeUndefined();
  });
});

describe('GET /offers con sesión', () => {
  const TOKENS = { ana: { userId: 'u1', role: 'buyer' } };
  function appWith(getPreferredCity) {
    const service = { search: vi.fn(async () => ({ items: [], nextCursor: null })) };
    const { softAuth } = createAuthMiddleware((token) => {
      if (token === 'vencido') throw new AppError('TOKEN_EXPIRED');
      if (!TOKENS[token]) throw new AppError('UNAUTHENTICATED');
      return TOKENS[token];
    });
    const app = express();
    app.use(requestId);
    app.use('/api/v1', createOffersRouter({ service, softAuth, getPreferredCity }));
    app.use(notFoundHandler);
    app.use(errorHandler);
    return { app, service };
  }
  const as = (token) => ({ Authorization: `Bearer ${token}` });

  it('con sesión pasa la ciudad preferida de la persona al servicio', async () => {
    const getPreferredCity = vi.fn(async () => 'Medellín');
    const { app, service } = appWith(getPreferredCity);
    const res = await request(app).get('/api/v1/offers').set(as('ana'));
    expect(res.status).toBe(200);
    expect(getPreferredCity).toHaveBeenCalledWith('u1');
    expect(service.search.mock.calls[0][1]).toEqual({ preferredCity: 'Medellín' });
  });

  it('sin sesión, sin ciudad elegida o con la lectura fallida responde igual, sin preferencia', async () => {
    const none = appWith(vi.fn(async () => null));
    await request(none.app).get('/api/v1/offers').set(as('ana'));
    expect(none.service.search.mock.calls[0][1]).toEqual({ preferredCity: undefined });

    const visitor = appWith(vi.fn());
    expect((await request(visitor.app).get('/api/v1/offers')).status).toBe(200);
    expect(visitor.service.search.mock.calls[0][1]).toEqual({ preferredCity: undefined });

    const broken = appWith(
      vi.fn(async () => {
        throw new Error('caída');
      }),
    );
    const res = await request(broken.app).get('/api/v1/offers').set(as('ana'));
    expect(res.status).toBe(200);
    expect(broken.service.search.mock.calls[0][1]).toEqual({ preferredCity: undefined });
  });

  it('un token vencido o inválido NO rompe el catálogo público: se trata como visitante', async () => {
    const { app, service } = appWith(vi.fn(async () => 'Cali'));
    for (const token of ['vencido', 'basura']) {
      const res = await request(app).get('/api/v1/offers').set(as(token));
      expect(res.status, token).toBe(200);
    }
    expect(service.search.mock.calls.every((c) => c[1].preferredCity === undefined)).toBe(true);
    // y un encabezado con otro esquema también se ignora
    expect(
      (await request(app).get('/api/v1/offers').set({ Authorization: 'Basic abc' })).status,
    ).toBe(200);
  });
});
