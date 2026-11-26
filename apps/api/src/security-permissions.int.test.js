// Matriz de permisos contra la API y la base real: cada ruta protegida con cada tipo de usuario,
// y aislamiento entre cuentas (una tienda no toca lo de otra; un comprador no ve lo ajeno).
import { errorResponseSchema } from '@hw/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorld } from './test/security-fixtures.js';

const url = process.env.DATABASE_URL;
const ID = '11111111-1111-4111-8111-111111111111';
const IMAGE = `${ID}.png`;

/** Rutas que exigen sesión de vendedor: [método, ruta, cuerpo]. */
const SELLER_ROUTES = [
  ['get', '/seller/store'],
  ['patch', '/seller/store', { description: 'x' }],
  ['get', '/seller/verification/status'],
  [
    'post',
    '/seller/store/logo/presign',
    { fileName: 'a.png', mimeType: 'image/png', sizeBytes: 10 },
  ],
  ['put', `/seller/store/logo/${IMAGE}`],
  ['get', '/seller/offers'],
  ['get', '/seller/offers/export.csv'],
  ['post', '/seller/offers', { componentId: ID, priceCop: 1000, condition: 'new' }],
  ['post', '/seller/offers/import'],
  [
    'post',
    '/seller/offers/images/presign',
    { fileName: 'a.png', mimeType: 'image/png', sizeBytes: 10 },
  ],
  ['put', `/seller/offers/images/${IMAGE}`],
  ['patch', `/seller/offers/${ID}`, { priceCop: 2000 }],
  ['patch', `/seller/offers/${ID}/visibility`, { status: 'paused' }],
  ['delete', `/seller/offers/${ID}`],
  ['get', '/seller/analytics/summary'],
  ['get', '/seller/analytics/top-offers'],
  ['get', '/seller/analytics/by-hour'],
  ['get', '/seller/notifications'],
  ['post', '/seller/notifications/read-all'],
  ['post', `/seller/notifications/${ID}/read`],
  ['get', '/catalog/brands?category=cpu'],
  ['get', `/catalog/models?category=cpu&brandId=${ID}`],
];

/** Rutas que exigen cualquier sesión. */
const SESSION_ROUTES = [
  ['get', '/me'],
  ['patch', '/me', { fullName: 'Otro Nombre' }],
  ['post', '/me/password', { currentPassword: 'x', newPassword: 'otraclave123' }],
  ['delete', '/me', { password: 'x' }],
  ['get', '/me/builds'],
  ['put', `/me/builds/${ID}`, { items: [] }],
  ['delete', `/me/builds/${ID}`],
  ['get', '/me/wishlist'],
  ['put', `/me/wishlist/${ID}`],
  ['delete', `/me/wishlist/${ID}`],
  ['post', '/builds/AAAAAAAAAA/clone'],
  ['post', '/seller/convert', { legalName: 'Empresa SAS', tradeName: 'Empresa' }],
];

const label = ([method, path]) => `${method.toUpperCase()} ${path}`;

describe.skipIf(!url)('permisos de la API (PostgreSQL)', () => {
  let world;
  let buyer;
  let otherBuyer;
  let sellerA;
  let sellerB;
  let adminUser;

  const call = ([method, path, body], token) => {
    const req = request(world.app)[method](world.api(path));
    if (token) req.set('Authorization', `Bearer ${token}`);
    return body ? req.send(body) : req;
  };
  const expectError = (res, status, code, context) => {
    expect(res.status, `${context}: ${JSON.stringify(res.body)}`).toBe(status);
    errorResponseSchema.parse(res.body);
    if (code) expect(res.body.code, context).toBe(code);
  };

  beforeAll(async () => {
    world = await createWorld('sectest');
    buyer = await world.register('comprador');
    otherBuyer = await world.register('comprador2');
    sellerA = await world.seller('tienda-a');
    sellerB = await world.seller('tienda-b');
    adminUser = await world.admin('admin');
  });

  afterAll(async () => {
    await world.destroy();
  });

  describe('sin sesión válida: 401 en todas las rutas protegidas', () => {
    it.each([...SELLER_ROUTES, ...SESSION_ROUTES].map((r) => [label(r), r]))(
      '%s',
      async (name, route) => {
        expectError(await call(route), 401, 'UNAUTHENTICATED', `${name} anónimo`);
        expectError(await call(route, 'no-es-un-token'), 401, 'UNAUTHENTICATED', `${name} basura`);
        // firmado con otra clave
        const forged = [
          Buffer.from('{"alg":"none"}').toString('base64url'),
          Buffer.from(`{"sub":"${sellerA.id}","role":"seller"}`).toString('base64url'),
          '',
        ].join('.');
        expectError(await call(route, forged), 401, 'UNAUTHENTICATED', `${name} alg none`);
        expectError(
          await call(route, world.expiredToken(sellerA.id, 'seller')),
          401,
          'TOKEN_EXPIRED',
          `${name} vencido`,
        );
      },
    );
  });

  describe('rol equivocado: 403 en las rutas de vendedor', () => {
    it.each(SELLER_ROUTES.map((r) => [label(r), r]))('%s', async (name, route) => {
      expectError(await call(route, buyer.token), 403, 'ROLE_FORBIDDEN', `${name} comprador`);
      // el catálogo maestro (marcas y modelos) también lo consulta el administrador, a propósito
      if (!name.includes('/catalog/')) {
        expectError(await call(route, adminUser.token), 403, 'ROLE_FORBIDDEN', `${name} admin`);
      }
    });

    it('un vendedor o un admin no pueden volver a convertirse en vendedor', async () => {
      const body = { legalName: 'Empresa SAS', tradeName: 'Empresa' };
      for (const user of [sellerA, adminUser]) {
        const res = await call(['post', '/seller/convert', body], user.token);
        expect([403, 409]).toContain(res.status);
        errorResponseSchema.parse(res.body);
      }
    });
  });

  describe('una tienda no puede tocar lo de otra', () => {
    let offerId;
    let imageKey;
    let componentId;

    beforeAll(async () => {
      componentId = (
        await world.db.query(
          "SELECT id FROM catalog.components WHERE status = 'active' ORDER BY display_name LIMIT 1",
        )
      ).rows[0].id;
      const presign = await call(
        [
          'post',
          '/seller/offers/images/presign',
          { fileName: 'a.png', mimeType: 'image/png', sizeBytes: 20 },
        ],
        sellerA.token,
      );
      imageKey = presign.body.storageKey;
      const png = Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        Buffer.from('datos'),
      ]);
      await request(world.app)
        .put(presign.body.uploadUrl)
        .set('Authorization', `Bearer ${sellerA.token}`)
        .set('Content-Type', 'image/png')
        .send(png)
        .expect(204);
      const made = await call(
        [
          'post',
          '/seller/offers',
          { componentId, priceCop: 500000, condition: 'new', imageKeys: [imageKey] },
        ],
        sellerA.token,
      );
      expect(made.status).toBe(201);
      offerId = made.body.offer.offerId;
    });

    it('editar, pausar y borrar una oferta ajena responden 404 y no cambian nada', async () => {
      for (const route of [
        ['patch', `/seller/offers/${offerId}`, { priceCop: 1 }],
        ['patch', `/seller/offers/${offerId}/visibility`, { status: 'paused' }],
        ['delete', `/seller/offers/${offerId}`],
      ]) {
        expectError(await call(route, sellerB.token), 404, 'NOT_FOUND', label(route));
      }
      const mine = await call(['get', '/seller/offers'], sellerA.token);
      expect(mine.body.items.find((o) => o.offerId === offerId)).toMatchObject({
        priceCop: 500000,
        status: 'active',
      });
    });

    it('el inventario, el CSV y las métricas de otra tienda no incluyen lo ajeno', async () => {
      const list = await call(['get', '/seller/offers'], sellerB.token);
      expect(list.body.items).toEqual([]);
      const csv = await call(['get', '/seller/offers/export.csv'], sellerB.token);
      expect(csv.text).not.toContain(componentId);
      await request(world.app)
        .post(world.api('/events'))
        .send({ offerId, type: 'view' })
        .expect(204);
      const top = await call(['get', '/seller/analytics/top-offers'], sellerB.token);
      expect(top.body.items).toEqual([]);
    });

    it('no puede usar las fotos de otra tienda en sus ofertas ni como logo', async () => {
      const stolen = await call(
        [
          'post',
          '/seller/offers',
          { componentId, priceCop: 400000, condition: 'new', imageKeys: [imageKey] },
        ],
        sellerB.token,
      );
      expectError(stolen, 422, 'VALIDATION_ERROR', 'foto ajena');
      const logo = await call(['patch', '/seller/store', { logoKey: imageKey }], sellerB.token);
      expectError(logo, 422, 'VALIDATION_ERROR', 'logo ajeno');
    });

    it('el cuerpo no puede elegir otra tienda ni darse por verificado', async () => {
      for (const body of [
        { storeId: sellerA.storeId },
        { isVerified: true },
        { ownerUserId: sellerA.id },
      ]) {
        expectError(
          await call(['patch', '/seller/store', body], sellerB.token),
          422,
          'VALIDATION_ERROR',
          JSON.stringify(body),
        );
      }
      expectError(
        await call(
          [
            'post',
            '/seller/offers',
            { componentId, priceCop: 1000, condition: 'used', storeId: sellerA.storeId },
          ],
          sellerB.token,
        ),
        422,
        'VALIDATION_ERROR',
        'storeId en la oferta',
      );
    });

    it('las notificaciones de otra tienda no se ven ni se marcan', async () => {
      const mine = (await call(['get', '/seller/notifications'], sellerA.token)).body.items[0];
      expect(mine).toBeDefined();
      expectError(
        await call(['post', `/seller/notifications/${mine.id}/read`], sellerB.token),
        404,
        'NOT_FOUND',
        'notificación ajena',
      );
      const theirs = (await call(['get', '/seller/notifications'], sellerB.token)).body.items;
      expect(theirs.some((n) => n.id === mine.id)).toBe(false);
    });
  });

  describe('un comprador no ve ni cambia lo de otro', () => {
    let build;
    let componentId;
    let items;

    beforeAll(async () => {
      const { rows } = await world.db.query(
        "SELECT id, category::text AS category FROM catalog.components WHERE status = 'active' ORDER BY display_name LIMIT 1",
      );
      componentId = rows[0].id;
      items = [{ category: rows[0].category, componentId }];
      const saved = await call(
        ['post', '/builds', { name: 'sectest armado', items, draft: true }],
        buyer.token,
      );
      expect(saved.status).toBe(201);
      build = saved.body.build;
      await call(['put', `/me/wishlist/${componentId}`], buyer.token).expect(204);
    });

    it('la lista de armados y los favoritos son solo propios', async () => {
      expect((await call(['get', '/me/builds'], otherBuyer.token)).body.items).toEqual([]);
      expect((await call(['get', '/me/wishlist'], otherBuyer.token)).body.items).toEqual([]);
    });

    it('editar o borrar un armado ajeno responde 404 y sigue igual', async () => {
      expectError(
        await call(['put', `/me/builds/${build.id}`, { name: 'robado', items }], otherBuyer.token),
        404,
        'NOT_FOUND',
        'editar ajeno',
      );
      expectError(
        await call(['delete', `/me/builds/${build.id}`], otherBuyer.token),
        404,
        'NOT_FOUND',
        'borrar ajeno',
      );
      const mine = (await call(['get', '/me/builds'], buyer.token)).body.items;
      expect(mine.map((b) => b.name)).toEqual(['sectest armado']);
    });

    it('quitar un favorito solo afecta a quien lo pide', async () => {
      await call(['delete', `/me/wishlist/${componentId}`], otherBuyer.token);
      expect((await call(['get', '/me/wishlist'], buyer.token)).body.items).toHaveLength(1);
    });

    it('el enlace compartido se puede abrir, pero no dice que sea propio ni expone al dueño', async () => {
      const res = await call(['get', `/builds/${build.shareCode}`], otherBuyer.token);
      expect(res.status).toBe(200);
      expect(res.body.build.isOwner).toBe(false);
      const raw = JSON.stringify(res.body);
      expect(raw).not.toContain(buyer.id);
      expect(raw).not.toContain(buyer.email);
    });
  });

  describe('datos que no deben salir', () => {
    it('el directorio y las ofertas públicas no exponen razón social, NIT ni correo del dueño', async () => {
      for (const path of [
        '/stores',
        `/stores/${sellerA.storeId}`,
        `/offers?storeId=${sellerA.storeId}`,
      ]) {
        const res = await call(['get', path]);
        expect(res.status).toBe(200);
        const raw = JSON.stringify(res.body);
        expect(raw, path).not.toMatch(/legalName|"nit"|ownerUserId|passwordHash|password_hash/);
        expect(raw, path).not.toContain(sellerA.email);
      }
    });

    it('la sesión nunca devuelve la clave ni su hash', async () => {
      const res = await call(['get', '/me'], buyer.token);
      expect(JSON.stringify(res.body)).not.toMatch(/password|hash/i);
    });
  });

  describe('sesiones', () => {
    it('al eliminar la cuenta, su token de acceso y su cookie dejan de servir', async () => {
      const gone = await world.register('borrado');
      await call(['delete', '/me', { password: 'clave-segura-123' }], gone.token).expect(204);
      for (const route of [
        ['get', '/me'],
        ['get', '/me/builds'],
        ['get', '/me/wishlist'],
        ['post', '/seller/convert', { legalName: 'Empresa SAS', tradeName: 'Empresa' }],
      ]) {
        const res = await call(route, gone.token);
        expectError(res, 401, 'UNAUTHENTICATED', label(route));
      }
      const refresh = await request(world.app)
        .post(world.api('/auth/refresh'))
        .set('Cookie', gone.cookie);
      expect(refresh.status).toBe(401);
    });

    it('tras cerrar sesión la cookie de refresco no sirve', async () => {
      const user = await world.register('salida');
      await request(world.app)
        .post(world.api('/auth/logout'))
        .set('Cookie', user.cookie)
        .expect(204);
      const res = await request(world.app)
        .post(world.api('/auth/refresh'))
        .set('Cookie', user.cookie);
      expect(res.status).toBe(401);
    });
  });
});
