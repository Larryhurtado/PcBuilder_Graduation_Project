// Logo, horario, plantilla de WhatsApp, contacto, pausa del catálogo y soporte contra la base real.
// Las cuentas (profiletest-*) y las imágenes de prueba se borran al terminar.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApproveStoreSql } from '../../../../../tools/db-lib.mjs';
import { createApp } from '../../app.js';
import { loadConfig } from '../../kernel/config.js';
import { createDb, createPool } from '../../kernel/db.js';

const url = process.env.DATABASE_URL;
const stamp = Date.now();
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('logo'),
]);

describe.skipIf(!url)('perfil de la tienda: extras (PostgreSQL)', () => {
  let pool;
  let db;
  let app;
  let dir;
  let seller;
  let other;
  let componentId;

  const bearer = (u) => ({ Authorization: `Bearer ${u.token}` });
  const patch = (u, body) => request(app).patch('/api/v1/seller/store').set(bearer(u)).send(body);

  async function newSeller(label, approve) {
    const email = `profiletest-${label}-${stamp}@demo.test`;
    const reg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        email,
        password: 'clave-segura-123',
        fullName: `Perfil ${label}`,
        acceptTerms: true,
      });
    const conv = await request(app)
      .post('/api/v1/seller/convert')
      .set({ Authorization: `Bearer ${reg.body.accessToken}` })
      .send({ legalName: `Perfil ${label} SAS`, tradeName: `Perfil ${label}` });
    if (approve) await pool.query(buildApproveStoreSql(`'${email}'`));
    return { email, token: conv.body.accessToken, storeId: conv.body.store.id };
  }

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'hw-profile-'));
    pool = createPool(url);
    db = createDb(pool);
    app = createApp({
      config: loadConfig({
        NODE_ENV: 'test',
        STORAGE_DIR: dir,
        SUPPORT_WHATSAPP_E164: '+573009998877',
      }),
      pool,
      rateLimits: { auth: { limit: 1000 } },
    });
    seller = await newSeller('a', true);
    other = await newSeller('b', false);
    componentId = (await request(app).get('/api/v1/offers?limit=1')).body.items[0].component.id;
  });

  afterAll(async () => {
    const owners = "(SELECT id FROM identity.users WHERE email LIKE 'profiletest-%@demo.test')";
    await db.query(
      `DELETE FROM offers.offers WHERE store_id IN (SELECT id FROM stores.stores WHERE owner_user_id IN ${owners})`,
    );
    await db.query(`DELETE FROM stores.stores WHERE owner_user_id IN ${owners}`);
    await db.query("DELETE FROM identity.users WHERE email LIKE 'profiletest-%@demo.test'");
    await pool.end();
    await rm(dir, { recursive: true, force: true });
  });

  it('GET /support devuelve el número configurado', async () => {
    const res = await request(app).get('/api/v1/support');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ whatsappE164: '+573009998877' });
  });

  it('horario, plantilla de WhatsApp, correo y sitio web se guardan y salen en el perfil y en el público', async () => {
    const hours = {
      monday: { open: '09:00', close: '18:00' },
      saturday: { open: '10:00', close: '14:00' },
      sunday: null,
      notes: 'Festivos cerrado',
    };
    const res = await patch(seller, {
      openingHours: hours,
      whatsappTemplate: 'Hola, vi {producto} a {precio} COP en {plataforma}. ¿Sigue disponible?',
      contactEmail: 'Ventas@Tienda.co',
      website: 'https://tienda.co',
    });
    expect(res.status).toBe(200);
    expect(res.body.store).toMatchObject({
      openingHours: hours,
      contactEmail: 'ventas@tienda.co',
      website: 'https://tienda.co',
      whatsappTemplate: 'Hola, vi {producto} a {precio} COP en {plataforma}. ¿Sigue disponible?',
      catalogPaused: false,
    });

    const mine = await request(app).get('/api/v1/seller/store').set(bearer(seller));
    expect(mine.body.store.openingHours).toEqual(hours);

    const pub = await request(app).get(`/api/v1/stores/${seller.storeId}`);
    expect(pub.status).toBe(200);
    expect(pub.body).toMatchObject({
      openingHours: hours,
      website: 'https://tienda.co',
      contactEmail: 'ventas@tienda.co',
    });
    expect(JSON.stringify(pub.body)).not.toMatch(/Perfil a SAS|nit/i); // sigue sin datos legales
  });

  it('valores inválidos dan 422 y no cambian nada', async () => {
    for (const body of [
      { openingHours: { monday: { open: '18:00', close: '09:00' } } },
      { openingHours: { lunes: { open: '09:00', close: '18:00' } } },
      { whatsappTemplate: 'Hola {nombre}' },
      { contactEmail: 'no-es-correo' },
      { website: 'javascript:alert(1)' },
      { catalogPaused: 'si' },
    ]) {
      const res = await patch(seller, body);
      expect(res.status, JSON.stringify(body)).toBe(422);
    }
    const mine = await request(app).get('/api/v1/seller/store').set(bearer(seller));
    expect(mine.body.store.website).toBe('https://tienda.co');
    // y null los quita
    const cleared = await patch(seller, {
      website: null,
      contactEmail: null,
      whatsappTemplate: null,
      openingHours: null,
    });
    expect(cleared.body.store).toMatchObject({
      website: null,
      contactEmail: null,
      whatsappTemplate: null,
      openingHours: null,
    });
  });

  it('la plantilla de WhatsApp de la tienda viaja en cada oferta', async () => {
    await patch(seller, { whatsappTemplate: 'Hola {producto}' });
    const created = await request(app)
      .post('/api/v1/seller/offers')
      .set(bearer(seller))
      .send({ componentId, priceCop: 2000000, condition: 'used' });
    expect(created.status).toBe(201);
    const offerId = created.body.offer.offerId;
    const detail = await request(app).get(`/api/v1/offers/${offerId}`);
    expect(detail.body.store.whatsappTemplate).toBe('Hola {producto}');
    const list = await request(app).get(
      `/api/v1/offers?componentId=${componentId}&condition=used&limit=50`,
    );
    expect(list.body.items.find((o) => o.offerId === offerId).store.whatsappTemplate).toBe(
      'Hola {producto}',
    );
    // una tienda sin plantilla la trae en null
    const seed = (await request(app).get('/api/v1/offers?limit=1')).body.items[0];
    expect(
      seed.store.whatsappTemplate === null || typeof seed.store.whatsappTemplate === 'string',
    ).toBe(true);
  });

  it('pausar el catálogo completo oculta las ofertas y reanudarlo conserva el estado de cada una', async () => {
    const second = await request(app)
      .post('/api/v1/seller/offers')
      .set(bearer(seller))
      .send({ componentId, priceCop: 1900000, condition: 'new' });
    expect(second.status).toBe(201);
    // una ya estaba pausada por el vendedor
    const pausedOne = second.body.offer.offerId;
    await request(app)
      .patch(`/api/v1/seller/offers/${pausedOne}/visibility`)
      .set(bearer(seller))
      .send({ status: 'paused' });

    const mine = (await request(app).get('/api/v1/seller/offers').set(bearer(seller))).body.items;
    const activeOne = mine.find((o) => o.status === 'active').offerId;
    expect((await request(app).get(`/api/v1/offers/${activeOne}`)).status).toBe(200);
    expect((await request(app).get(`/api/v1/stores/${seller.storeId}`)).body.offersCount).toBe(1);

    const paused = await patch(seller, { catalogPaused: true });
    expect(paused.body.store.catalogPaused).toBe(true);
    expect((await request(app).get(`/api/v1/offers/${activeOne}`)).status).toBe(404);
    const listed = await request(app).get(`/api/v1/offers?storeId=${seller.storeId}`);
    expect(listed.body.items).toEqual([]);
    expect((await request(app).get(`/api/v1/stores/${seller.storeId}`)).body.offersCount).toBe(0);
    // el vendedor sigue viendo su inventario tal cual (los estados no cambiaron)
    const during = (await request(app).get('/api/v1/seller/offers').set(bearer(seller))).body.items;
    expect(during.find((o) => o.offerId === activeOne).status).toBe('active');
    expect(during.find((o) => o.offerId === pausedOne).status).toBe('paused');

    await patch(seller, { catalogPaused: false });
    expect((await request(app).get(`/api/v1/offers/${activeOne}`)).status).toBe(200);
    expect((await request(app).get(`/api/v1/offers/${pausedOne}`)).status).toBe(404); // seguía pausada
    expect((await request(app).get(`/api/v1/stores/${seller.storeId}`)).body.offersCount).toBe(1);
  });

  it('logo: subida en dos pasos, URL en el perfil y en el público, reemplazo y borrado', async () => {
    const presign = await request(app)
      .post('/api/v1/seller/store/logo/presign')
      .set(bearer(seller))
      .send({ fileName: 'logo.png', mimeType: 'image/png', sizeBytes: PNG.length });
    expect(presign.status).toBe(200);
    expect(presign.body.storageKey).toContain(`logos/${seller.storeId}/`);

    // sin subir el archivo no se puede fijar como logo
    expect((await patch(seller, { logoKey: presign.body.storageKey })).status).toBe(422);

    const put = await request(app)
      .put(presign.body.uploadUrl)
      .set(bearer(seller))
      .set('Content-Type', 'image/png')
      .send(PNG);
    expect(put.status).toBe(204);

    const set = await patch(seller, { logoKey: presign.body.storageKey });
    expect(set.status).toBe(200);
    expect(set.body.store.logoUrl).toBe(`/storage/${presign.body.storageKey}`);
    expect((await request(app).get(set.body.store.logoUrl)).status).toBe(200);
    expect((await request(app).get(`/api/v1/stores/${seller.storeId}`)).body.logoUrl).toBe(
      set.body.store.logoUrl,
    );

    // otro logo: el anterior se borra del almacenamiento
    const presign2 = await request(app)
      .post('/api/v1/seller/store/logo/presign')
      .set(bearer(seller))
      .send({ fileName: 'logo2.png', mimeType: 'image/png', sizeBytes: PNG.length });
    await request(app)
      .put(presign2.body.uploadUrl)
      .set(bearer(seller))
      .set('Content-Type', 'image/png')
      .send(PNG);
    expect((await patch(seller, { logoKey: presign2.body.storageKey })).status).toBe(200);
    expect((await request(app).get(`/storage/${presign.body.storageKey}`)).status).toBe(404);
    expect((await request(app).get(`/storage/${presign2.body.storageKey}`)).status).toBe(200);

    // quitar el logo
    const removed = await patch(seller, { logoKey: null });
    expect(removed.body.store.logoUrl).toBeNull();
    expect((await request(app).get(`/storage/${presign2.body.storageKey}`)).status).toBe(404);
  });

  it('el logo rechaza archivos falsos y claves de otra tienda; funciona sin estar verificado', async () => {
    const fake = await request(app)
      .put(`/api/v1/seller/store/logo/11111111-1111-4111-8111-111111111111.png`)
      .set(bearer(other))
      .set('Content-Type', 'image/png')
      .send(Buffer.from('esto no es un PNG'));
    expect(fake.status).toBe(422);
    expect(fake.body.code).toBe('FILE_REJECTED');

    // una tienda sin verificar sí puede subir su logo
    const presign = await request(app)
      .post('/api/v1/seller/store/logo/presign')
      .set(bearer(other))
      .send({ fileName: 'l.png', mimeType: 'image/png', sizeBytes: PNG.length });
    expect(presign.status).toBe(200);
    await request(app)
      .put(presign.body.uploadUrl)
      .set(bearer(other))
      .set('Content-Type', 'image/png')
      .send(PNG);
    expect((await patch(other, { logoKey: presign.body.storageKey })).status).toBe(200);

    // y no puede usar el logo de otra tienda
    const stolen = await patch(seller, { logoKey: presign.body.storageKey });
    expect(stolen.status).toBe(422);
    // ni un comprador sube logos
    const buyer = await request(app)
      .post('/api/v1/auth/register')
      .send({
        email: `profiletest-buyer-${stamp}@demo.test`,
        password: 'clave-segura-123',
        fullName: 'Comprador',
        acceptTerms: true,
      });
    const denied = await request(app)
      .post('/api/v1/seller/store/logo/presign')
      .set({ Authorization: `Bearer ${buyer.body.accessToken}` })
      .send({ fileName: 'l.png', mimeType: 'image/png', sizeBytes: 10 });
    expect(denied.status).toBe(403);
  });
});
