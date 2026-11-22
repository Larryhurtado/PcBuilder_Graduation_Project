// El flujo de fotos con un almacenamiento externo (simulado en memoria, con direcciones tipo CDN)
// y la ciudad preferida contra la base real. Las cuentas (adaptertest-*) se borran al terminar.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApproveStoreSql } from '../../../../../tools/db-lib.mjs';
import { createApp } from '../../app.js';
import { loadConfig } from '../../kernel/config.js';
import { createDb, createPool } from '../../kernel/db.js';

const url = process.env.DATABASE_URL;
const stamp = Date.now();
const password = 'clave-segura-123';
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('foto'),
]);
const CDN = 'https://res.cloudinary.com/demo-nube/image/upload/f_auto,q_auto';

/** Almacenamiento externo de mentira: guarda en memoria y entrega direcciones de CDN. */
function fakeCdnStorage() {
  const files = new Map();
  return {
    files,
    root: undefined,
    url: (key) => `${CDN}/${key}`,
    put: async (key, buffer) => void files.set(key, buffer),
    exists: async (key) => files.has(key),
    read: async (key) => files.get(key),
    remove: async (key) => void files.delete(key),
  };
}

describe.skipIf(!url)('almacenamiento externo y ciudad preferida (PostgreSQL)', () => {
  let pool;
  let db;
  let app;
  let storage;
  const bearer = (token) => ({ Authorization: `Bearer ${token}` });

  async function newUser(label) {
    const email = `adaptertest-${label}-${stamp}@demo.test`;
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ email, password, fullName: `Adaptador ${label}`, acceptTerms: true });
    return { email, token: res.body.accessToken, id: res.body.user.id };
  }

  beforeAll(() => {
    pool = createPool(url);
    db = createDb(pool);
    storage = fakeCdnStorage();
    app = createApp({
      config: loadConfig({ NODE_ENV: 'test' }),
      pool,
      storage,
      rateLimits: { auth: { limit: 1000 } },
    });
  });

  afterAll(async () => {
    const owners = "(SELECT id FROM identity.users WHERE email LIKE 'adaptertest-%@demo.test')";
    await db.query(
      `DELETE FROM offers.offers WHERE store_id IN (SELECT id FROM stores.stores WHERE owner_user_id IN ${owners})`,
    );
    await db.query(`DELETE FROM stores.stores WHERE owner_user_id IN ${owners}`);
    await db.query("DELETE FROM identity.users WHERE email LIKE 'adaptertest-%@demo.test'");
    await pool.end();
  });

  it('las fotos van al almacenamiento externo y la API entrega sus direcciones de CDN', async () => {
    const seller = await newUser('vendedor');
    const converted = await request(app)
      .post('/api/v1/seller/convert')
      .set(bearer(seller.token))
      .send({ legalName: 'Adaptador SAS', tradeName: 'Adaptador Store' });
    seller.token = converted.body.accessToken;
    await pool.query(buildApproveStoreSql(`'${seller.email}'`));
    const component = (await request(app).get('/api/v1/offers?limit=1')).body.items[0].component;

    const presign = await request(app)
      .post('/api/v1/seller/offers/images/presign')
      .set(bearer(seller.token))
      .send({ fileName: 'a.png', mimeType: 'image/png', sizeBytes: PNG.length });
    const put = await request(app)
      .put(presign.body.uploadUrl)
      .set(bearer(seller.token))
      .set('Content-Type', 'image/png')
      .send(PNG);
    expect(put.status).toBe(204);
    expect(storage.files.has(presign.body.storageKey)).toBe(true);

    const created = await request(app)
      .post('/api/v1/seller/offers')
      .set(bearer(seller.token))
      .send({
        componentId: component.id,
        priceCop: 1234567,
        condition: 'used',
        imageKeys: [presign.body.storageKey],
      });
    expect(created.status).toBe(201);
    const expectedUrl = `${CDN}/${presign.body.storageKey}`;
    expect(created.body.offer.images[0].url).toBe(expectedUrl);

    const offerId = created.body.offer.offerId;
    expect((await request(app).get(`/api/v1/offers/${offerId}`)).body.images[0].url).toBe(
      expectedUrl,
    );
    const listed = await request(app).get(
      `/api/v1/offers?componentId=${component.id}&condition=used&limit=50`,
    );
    expect(listed.body.items.find((o) => o.offerId === offerId).coverImageUrl).toBe(expectedUrl);
    expect(
      (await request(app).get('/api/v1/seller/offers').set(bearer(seller.token))).body.items[0]
        .images[0].url,
    ).toBe(expectedUrl);
    // con almacenamiento externo la API ya no sirve /storage
    expect((await request(app).get(`/storage/${presign.body.storageKey}`)).status).toBe(404);
  });

  it('una foto que no está en el almacenamiento no se puede usar en una oferta', async () => {
    const seller = await newUser('sinfoto');
    const converted = await request(app)
      .post('/api/v1/seller/convert')
      .set(bearer(seller.token))
      .send({ legalName: 'Sin Foto SAS', tradeName: 'Sin Foto' });
    seller.token = converted.body.accessToken;
    await pool.query(buildApproveStoreSql(`'${seller.email}'`));
    const component = (await request(app).get('/api/v1/offers?limit=1')).body.items[0].component;
    const storeId = converted.body.store.id;
    const res = await request(app)
      .post('/api/v1/seller/offers')
      .set(bearer(seller.token))
      .send({
        componentId: component.id,
        priceCop: 1000,
        condition: 'new',
        imageKeys: [`offers/${storeId}/11111111-1111-4111-8111-111111111111.png`],
      });
    expect(res.status).toBe(422);
  });

  it('ciudad preferida: se guarda, aparece en /me, se quita con null y rechaza otras', async () => {
    const u = await newUser('ciudad');
    expect(
      (await request(app).get('/api/v1/me').set(bearer(u.token))).body.user.preferredCity,
    ).toBeNull();

    const set = await request(app)
      .patch('/api/v1/me')
      .set(bearer(u.token))
      .send({ preferredCity: 'Medellín' });
    expect(set.status).toBe(200);
    expect(set.body.user.preferredCity).toBe('Medellín');
    expect(
      (await request(app).get('/api/v1/me').set(bearer(u.token))).body.user.preferredCity,
    ).toBe('Medellín');

    const login = await request(app).post('/api/v1/auth/login').send({ email: u.email, password });
    expect(login.body.user.preferredCity).toBe('Medellín');

    const bad = await request(app)
      .patch('/api/v1/me')
      .set(bearer(u.token))
      .send({ preferredCity: 'Pasto' });
    expect(bad.status).toBe(422);
    expect(
      (await request(app).get('/api/v1/me').set(bearer(u.token))).body.user.preferredCity,
    ).toBe('Medellín');

    const cleared = await request(app)
      .patch('/api/v1/me')
      .set(bearer(u.token))
      .send({ preferredCity: null });
    expect(cleared.body.user.preferredCity).toBeNull();
  });

  it('cambiar solo el nombre no toca la ciudad, y eliminar la cuenta la borra', async () => {
    const u = await newUser('borrada');
    await request(app).patch('/api/v1/me').set(bearer(u.token)).send({ preferredCity: 'Cali' });
    const renamed = await request(app)
      .patch('/api/v1/me')
      .set(bearer(u.token))
      .send({ fullName: 'Nombre Nuevo' });
    expect(renamed.body.user).toMatchObject({ fullName: 'Nombre Nuevo', preferredCity: 'Cali' });

    expect(
      (await request(app).delete('/api/v1/me').set(bearer(u.token)).send({ password })).status,
    ).toBe(204);
    const { rows } = await db.query('SELECT preferred_city FROM identity.users WHERE id = $1', [
      u.id,
    ]);
    expect(rows[0].preferredCity).toBeNull();
    await db.query('DELETE FROM identity.users WHERE id = $1', [u.id]);
  });
});
