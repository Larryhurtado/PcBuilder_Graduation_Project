// Entradas que la interfaz nunca enviaría, contra la API y la base real: nada puede responder 500,
// los errores salen con la forma acordada y los decimales o valores fuera de rango se rechazan.
import { errorResponseSchema } from '@hw/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorld, PASSWORD } from './test/security-fixtures.js';

const url = process.env.DATABASE_URL;
const ID = '11111111-1111-4111-8111-111111111111';
const HUGE = 'x'.repeat(100_000);
const NUL = String.fromCharCode(0);

describe.skipIf(!url)('entradas hostiles (PostgreSQL)', () => {
  let world;
  let buyer;
  let seller;
  let componentId;
  let category;
  let offerId;

  const send = (method, path, body, user) => {
    const req = request(world.app)[method](world.api(path));
    if (user) req.set('Authorization', `Bearer ${user.token}`);
    if (body === undefined) return req;
    return req.set('Content-Type', 'application/json').send(JSON.stringify(body));
  };

  /** Rechazo correcto: 4xx con el formato de error; nunca 500 ni detalles internos. */
  const expectRejected = (res, context) => {
    const text = `${context}: ${res.status} ${JSON.stringify(res.body).slice(0, 300)}`;
    expect(res.status, text).toBeGreaterThanOrEqual(400);
    expect(res.status, text).toBeLessThan(500);
    errorResponseSchema.parse(res.body);
    expect(JSON.stringify(res.body), text).not.toMatch(
      /stack|node_modules|syntax error|relation "|violates|pg_/i,
    );
  };
  const expectNoCrash = (res, context) => {
    expect(res.status, `${context}: ${JSON.stringify(res.body).slice(0, 300)}`).toBeLessThan(500);
    if (res.status >= 400) errorResponseSchema.parse(res.body);
  };

  beforeAll(async () => {
    world = await createWorld('sectest');
    buyer = await world.register('entradas');
    seller = await world.seller('entradas-tienda');
    const { rows } = await world.db.query(
      "SELECT id, category::text AS category FROM catalog.components WHERE status = 'active' ORDER BY display_name LIMIT 1",
    );
    componentId = rows[0].id;
    category = rows[0].category;
    const made = await send(
      'post',
      '/seller/offers',
      { componentId, priceCop: 100000, condition: 'new', stock: 5 },
      seller,
    );
    offerId = made.body.offer.offerId;
  });

  afterAll(async () => {
    await world.destroy();
  });

  describe('precios, existencias y garantía (H-040 / H-018)', () => {
    const bad = {
      priceCop: [10.5, 0, -1, 1e15, '1000', null, true, [1000], {}],
      stock: [10.5, -1, 1_000_001, '5', true, [], {}],
      warrantyMonths: [1.5, -1, 121, '12', null, true],
    };
    for (const [field, values] of Object.entries(bad)) {
      it(`rechaza ${field} no válido al crear y al editar`, async () => {
        for (const value of values) {
          const create = await send(
            'post',
            '/seller/offers',
            { componentId, priceCop: 100000, condition: 'used', [field]: value },
            seller,
          );
          expectRejected(create, `crear ${field}=${JSON.stringify(value)}`);
          const edit = await send('patch', `/seller/offers/${offerId}`, { [field]: value }, seller);
          expectRejected(edit, `editar ${field}=${JSON.stringify(value)}`);
        }
        const list = await send('get', '/seller/offers', undefined, seller);
        expect(list.body.items).toHaveLength(1);
        expect(list.body.items[0]).toMatchObject({ priceCop: 100000, stock: 5 });
      });
    }

    it('rechaza decimales y negativos también por CSV', async () => {
      for (const row of ['100.5,1', '-100,1', '1000,2.5', '1000,-3', '1e3,1', '1000,0x10']) {
        const res = await request(world.app)
          .post(world.api('/seller/offers/import'))
          .set('Authorization', `Bearer ${seller.token}`)
          .set('Content-Type', 'text/csv')
          .send(`componentId,priceCop,stock,condition\n${componentId},${row},used`);
        expectRejected(res, `csv ${row}`);
      }
    });

    it('rechaza el umbral de bajo stock y las coordenadas no válidas', async () => {
      for (const body of [
        { lowStockThreshold: 2.5 },
        { lowStockThreshold: '5' },
        { latitude: 91 },
        { latitude: '3.4' },
        { longitude: -181 },
      ]) {
        expectRejected(await send('patch', '/seller/store', body, seller), JSON.stringify(body));
      }
    });
  });

  describe('cuerpos raros en todas las rutas que escriben: nunca 500', () => {
    const routes = () => [
      ['post', '/auth/register'],
      ['post', '/auth/login'],
      ['post', '/auth/forgot'],
      ['post', '/auth/reset'],
      ['patch', '/me', buyer],
      ['post', '/me/password', buyer],
      ['delete', '/me', buyer],
      ['post', '/builds'],
      ['put', `/me/builds/${ID}`, buyer],
      ['post', '/compat/validate'],
      ['post', '/compat/constraints'],
      ['post', '/events'],
      ['post', '/seller/convert', buyer],
      ['patch', '/seller/store', seller],
      ['post', '/seller/store/logo/presign', seller],
      ['post', '/seller/offers', seller],
      ['patch', `/seller/offers/${offerId}`, seller],
      ['patch', `/seller/offers/${offerId}/visibility`, seller],
      ['post', '/seller/offers/images/presign', seller],
    ];

    it('vacío, tipos equivocados, textos enormes, campos extra y prototipos', async () => {
      const bodies = [
        {},
        [],
        'texto',
        123,
        null,
        { extra: 'campo' },
        { email: HUGE, password: HUGE, fullName: HUGE, name: HUGE, description: HUGE },
        { email: ['a@b.co'], password: { a: 1 }, items: 'x', offerId: 5, priceCop: {} },
        JSON.parse('{"__proto__":{"role":"admin"},"constructor":{"prototype":{"x":1}}}'),
        { items: Array.from({ length: 5000 }, () => ({ category: 'cpu', componentId: ID })) },
      ];
      for (const [method, path, user] of routes()) {
        for (const body of bodies) {
          const res = await send(method, path, body, user);
          expectNoCrash(res, `${method} ${path} ${JSON.stringify(body).slice(0, 60)}`);
        }
      }
      expect({}.role).toBeUndefined();
      expect((await send('get', '/me', undefined, buyer)).body.user.role, 'el rol no cambia').toBe(
        'buyer',
      );
    });

    it('JSON mal formado: 400; cuerpo de más de 1 MB: 413', async () => {
      const broken = await request(world.app)
        .post(world.api('/auth/login'))
        .set('Content-Type', 'application/json')
        .send('{"email":');
      expect(broken.status).toBe(400);
      errorResponseSchema.parse(broken.body);
      const big = await send('post', '/auth/login', { email: 'x'.repeat(2_000_000) });
      expect(big.status).toBe(413);
      errorResponseSchema.parse(big.body);
    });

    it('el carácter nulo en cualquier texto se rechaza o se ignora, nunca rompe la base', async () => {
      const text = `a${NUL}b`;
      const cases = [
        ['post', '/auth/login', { email: `${text}@b.co`, password: PASSWORD }],
        ['post', '/auth/login', { email: 'a@b.co', password: text }],
        [
          'post',
          '/auth/register',
          { email: 'nulo@demo.test', password: PASSWORD, fullName: text, acceptTerms: true },
        ],
        ['post', '/auth/forgot', { email: `${text}@b.co` }],
        ['post', '/auth/reset', { token: text, password: PASSWORD }],
        ['patch', '/me', { fullName: text }, buyer],
        [
          'post',
          '/builds',
          { name: `sectest ${text}`, items: [{ category, componentId }], draft: true },
        ],
        ['patch', '/seller/store', { description: text }, seller],
        ['patch', '/seller/store', { city: text }, seller],
        ['patch', `/seller/offers/${offerId}`, { description: text }, seller],
        ['patch', `/seller/offers/${offerId}`, { sku: text }, seller],
        [
          'post',
          '/seller/offers/images/presign',
          { fileName: text, mimeType: 'image/png', sizeBytes: 1 },
          seller,
        ],
      ];
      for (const [method, path, body, user] of cases) {
        expectNoCrash(await send(method, path, body, user), `${method} ${path}`);
      }
      const csv = await request(world.app)
        .post(world.api('/seller/offers/import'))
        .set('Authorization', `Bearer ${seller.token}`)
        .set('Content-Type', 'text/csv')
        .send(`componentId,priceCop,condition,description\n${componentId},1000,used,${text}`);
      expectNoCrash(csv, 'csv con nulo');
    });
  });

  describe('parámetros de la URL: nunca 500', () => {
    const queries = [
      '/offers?limit=-1',
      '/offers?limit=10.5',
      '/offers?limit=999999',
      '/offers?minPrice=abc',
      '/offers?minPrice=-5',
      '/offers?minPrice=1e999',
      '/offers?maxPrice=99999999999999999999',
      '/offers?cursor=basura',
      `/offers?cursor=${Buffer.from('{"v":"x","id":"y"}').toString('base64url')}`,
      `/offers?cursor=${Buffer.from('null').toString('base64url')}`,
      `/offers?q=${'a'.repeat(5000)}`,
      '/offers?q=%00',
      "/offers?q=' OR 1=1 --",
      '/offers?q=%25%25%25',
      '/offers?brandId=1;DROP TABLE x',
      '/offers?brandId=99999999999999999999',
      '/offers?city=%00',
      '/offers?category=cpu&socket=%00',
      '/offers?category=cpu&socket[]=a&socket[b]=c',
      '/offers?category=cpu&minCores=99999999999999999999',
      '/offers?storeId=abc',
      '/offers?sort=drop',
      '/offers?q=a&q=b',
      '/offers/featured?limit=-3',
      '/offers/abc',
      '/offers/%00',
      '/stores?q=%00',
      '/stores?city=%00',
      '/stores?commercialCenter=%00',
      '/stores?limit=0',
      '/stores/abc',
      '/components/abc',
      '/components/%00',
      '/catalog/search?q=%00',
      `/catalog/search?q=${'a'.repeat(5000)}`,
      '/builds/%00',
      '/builds/../../etc',
      '/no-existe',
    ];
    it.each(queries)('GET %s', async (path) => {
      expectNoCrash(await send('get', encodeURI(path).replace(/%25(?=[0-9A-F]{2})/g, '%')), path);
    });

    it('rutas del vendedor con valores raros', async () => {
      for (const path of [
        '/seller/analytics/summary?from=ayer',
        '/seller/analytics/summary?from=2026-13-45&to=2026-01-01',
        '/seller/analytics/summary?from=0000-01-01&to=9999-12-31',
        '/seller/analytics/top-offers?limit=1.5',
        '/seller/analytics/by-hour?from=%00',
        '/seller/notifications?limit=-1',
        '/seller/notifications?unread=quizas',
        '/catalog/brands?category=%00',
        '/catalog/models?category=cpu&brandId=99999999999999999999',
      ]) {
        expectNoCrash(await send('get', path, undefined, seller), path);
      }
    });
  });

  it('las cabeceras de seguridad están y no se anuncia el servidor', async () => {
    const res = await send('get', '/offers');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toBeDefined();
    expect(res.headers['strict-transport-security']).toBeDefined();
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('CORS no autoriza orígenes desconocidos', async () => {
    const res = await send('get', '/offers').set('Origin', 'https://sitio-malicioso.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  describe('subida de imágenes', () => {
    const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    const presign = async (path, mimeType = 'image/png') =>
      (await send('post', path, { fileName: 'a.png', mimeType, sizeBytes: 100 }, seller)).body;
    const put = (uploadUrl, type, body) =>
      request(world.app)
        .put(uploadUrl)
        .set('Authorization', `Bearer ${seller.token}`)
        .set('Content-Type', type)
        .send(body);

    for (const path of ['/seller/offers/images/presign', '/seller/store/logo/presign']) {
      it(`${path}: solo JPG o PNG reales de hasta 5 MB`, async () => {
        for (const mimeType of ['image/svg+xml', 'application/pdf', 'text/html', 'image/gif']) {
          expectRejected(
            await send('post', path, { fileName: 'a', mimeType, sizeBytes: 1 }, seller),
            mimeType,
          );
        }
        expectRejected(
          await send(
            'post',
            path,
            { fileName: 'a.png', mimeType: 'image/png', sizeBytes: 6_000_000 },
            seller,
          ),
          'demasiado grande',
        );
        const { uploadUrl } = await presign(path);
        const html = Buffer.from('<script>alert(1)</script>');
        expectRejected(await put(uploadUrl, 'image/png', html), 'html disfrazado');
        expectRejected(await put(uploadUrl, 'image/jpeg', PNG), 'tipo distinto');
        expectRejected(await put(uploadUrl, 'text/html', html), 'tipo no admitido');
        expectRejected(await put(uploadUrl, 'image/png', Buffer.alloc(0)), 'vacío');
        const big = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]);
        expectRejected(await put(uploadUrl, 'image/png', big), 'más de 5 MB');
        const base = uploadUrl.slice(0, uploadUrl.lastIndexOf('/'));
        for (const name of ['..%2F..%2Fserver.js', 'a.png', `${ID}.svg`]) {
          expectRejected(await put(`${base}/${name}`, 'image/png', PNG), `nombre ${name}`);
        }
        expect([...world.storage.files.keys()]).toEqual([]);
      });
    }
  });
});
