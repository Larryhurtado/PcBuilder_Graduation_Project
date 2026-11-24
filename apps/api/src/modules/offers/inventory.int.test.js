// Inventario del vendedor contra la base real: borradores, stock y SKU, CSV, notificaciones y métricas.
// Las cuentas (invtest-*), sus ofertas y notificaciones se borran al terminar.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  importErrorSchema,
  featuredOffersResponseSchema,
  offerDetailSchema,
  offerListResponseSchema,
  importResponseSchema,
  notificationsResponseSchema,
  sellerOfferSchema,
  topOffersResponseSchema,
  byHourResponseSchema,
  analyticsSummarySchema,
} from '@hw/contracts';
import { buildApproveStoreSql } from '../../../../../tools/db-lib.mjs';
import { createApp } from '../../app.js';
import { loadConfig } from '../../kernel/config.js';
import { createDb, createPool } from '../../kernel/db.js';

const url = process.env.DATABASE_URL;
const stamp = Date.now();
const BOM = String.fromCharCode(0xfeff);

describe.skipIf(!url)('inventario del vendedor (PostgreSQL)', () => {
  let pool;
  let db;
  let app;
  let comps; // ids de componentes activos
  let seller; // verificado
  let rookie; // sin verificar

  const bearer = (u) => ({ Authorization: `Bearer ${u.token}` });
  const post = (u, path, body) => request(app).post(`/api/v1${path}`).set(bearer(u)).send(body);
  const patch = (u, path, body) => request(app).patch(`/api/v1${path}`).set(bearer(u)).send(body);
  const get = (u, path) => request(app).get(`/api/v1${path}`).set(bearer(u));
  const csvPost = (u, text, query = '') =>
    request(app)
      .post(`/api/v1/seller/offers/import${query}`)
      .set(bearer(u))
      .set('Content-Type', 'text/csv')
      .send(text);

  async function newSeller(label, approve) {
    const email = `invtest-${label}-${stamp}@demo.test`;
    const reg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        email,
        password: 'clave-segura-123',
        fullName: `Inventario ${label}`,
        acceptTerms: true,
      });
    const conv = await request(app)
      .post('/api/v1/seller/convert')
      .set({ Authorization: `Bearer ${reg.body.accessToken}` })
      .send({ legalName: `Inventario ${label} SAS`, tradeName: `Inventario ${label}` });
    if (approve) await pool.query(buildApproveStoreSql(`'${email}'`));
    return { email, token: conv.body.accessToken, storeId: conv.body.store.id };
  }

  beforeAll(async () => {
    pool = createPool(url);
    db = createDb(pool);
    app = createApp({
      config: loadConfig({ NODE_ENV: 'test' }),
      pool,
      rateLimits: { auth: { limit: 1000 } },
    });
    comps = (
      await db.query(
        "SELECT id FROM catalog.components WHERE status = 'active' ORDER BY display_name LIMIT 8",
      )
    ).rows.map((r) => r.id);
    seller = await newSeller('a', true);
    rookie = await newSeller('b', false);
  });

  afterAll(async () => {
    const owners = "(SELECT id FROM identity.users WHERE email LIKE 'invtest-%@demo.test')";
    await db.query(
      `DELETE FROM offers.offers WHERE store_id IN (SELECT id FROM stores.stores WHERE owner_user_id IN ${owners})`,
    );
    await db.query(`DELETE FROM stores.stores WHERE owner_user_id IN ${owners}`);
    await db.query("DELETE FROM identity.users WHERE email LIKE 'invtest-%@demo.test'");
    await pool.end();
  });

  describe('borradores', () => {
    let draftId;
    it('una tienda sin verificar guarda un borrador (no se publica ni se ve en el catálogo)', async () => {
      const res = await post(rookie, '/seller/offers', {
        componentId: comps[0],
        priceCop: 900000,
        condition: 'new',
        draft: true,
      });
      expect(res.status).toBe(201);
      sellerOfferSchema.parse(res.body.offer);
      expect(res.body.offer.status).toBe('draft');
      draftId = res.body.offer.offerId;
      expect((await request(app).get(`/api/v1/offers/${draftId}`)).status).toBe(404);
      const mine = await get(rookie, '/seller/offers');
      expect(mine.body.items.find((o) => o.offerId === draftId).status).toBe('draft');
      // publicar sin borrador sigue exigiendo verificación
      const live = await post(rookie, '/seller/offers', {
        componentId: comps[1],
        priceCop: 900000,
        condition: 'new',
      });
      expect(live.status).toBe(403);
      expect(live.body.code).toBe('STORE_NOT_VERIFIED');
    });

    it('se puede editar el borrador sin verificar, pero no publicarlo', async () => {
      const edited = await patch(rookie, `/seller/offers/${draftId}`, {
        priceCop: 850000,
        sku: 'BORR-1',
      });
      expect(edited.status).toBe(200);
      expect(edited.body.offer).toMatchObject({ priceCop: 850000, sku: 'BORR-1', status: 'draft' });
      const publish = await patch(rookie, `/seller/offers/${draftId}/visibility`, {
        status: 'active',
      });
      expect(publish.status).toBe(403);
      expect(publish.body.code).toBe('STORE_NOT_VERIFIED');
    });

    it('con la tienda verificada, activar el borrador lo publica; un borrador no se puede "pausar"', async () => {
      const draft = await post(seller, '/seller/offers', {
        componentId: comps[0],
        priceCop: 1000000,
        condition: 'used',
        draft: true,
      });
      const id = draft.body.offer.offerId;
      const paused = await patch(seller, `/seller/offers/${id}/visibility`, { status: 'paused' });
      expect(paused.status).toBe(422);
      expect(paused.body.code).toBe('VALIDATION_ERROR');
      expect((await request(app).get(`/api/v1/offers/${id}`)).status).toBe(404);

      const published = await patch(seller, `/seller/offers/${id}/visibility`, {
        status: 'active',
      });
      expect(published.status).toBe(200);
      expect(published.body.offer.status).toBe('active');
      expect((await request(app).get(`/api/v1/offers/${id}`)).status).toBe(200);
    });

    it('un borrador cuenta en el panel y ocupa la combinación producto + estado (409 al duplicar)', async () => {
      const summary = await get(rookie, '/seller/analytics/summary');
      expect(summary.body.totals).toMatchObject({
        draftOffers: 1,
        activeOffers: 0,
        pausedOffers: 0,
      });
      const dup = await post(rookie, '/seller/offers', {
        componentId: comps[0],
        priceCop: 1,
        condition: 'new',
        draft: true,
      });
      expect(dup.status).toBe(409);
      expect(dup.body.code).toBe('OFFER_DUPLICATE');
    });
  });

  describe('stock y SKU', () => {
    let offerId;
    it('se guardan al crear y salen en el inventario (sin control de existencias = null)', async () => {
      const res = await post(seller, '/seller/offers', {
        componentId: comps[2],
        priceCop: 1500000,
        condition: 'new',
        stock: 5,
        sku: 'SKU-001',
      });
      expect(res.status).toBe(201);
      offerId = res.body.offer.offerId;
      expect(res.body.offer).toMatchObject({ stock: 5, sku: 'SKU-001', outOfStock: false });
      const free = await post(seller, '/seller/offers', {
        componentId: comps[2],
        priceCop: 1400000,
        condition: 'used',
      });
      expect(free.body.offer).toMatchObject({ stock: null, sku: null, outOfStock: false });
    });

    it('stock o SKU inválidos dan 422', async () => {
      for (const body of [
        { stock: -1 },
        { stock: 1.5 },
        { stock: 1_000_001 },
        { sku: '' },
        { sku: 'x'.repeat(61) },
      ]) {
        expect(
          (await patch(seller, `/seller/offers/${offerId}`, body)).status,
          JSON.stringify(body),
        ).toBe(422);
      }
    });

    it('al llegar a 0 la oferta se oculta del catálogo y el vendedor recibe un aviso; al reponer vuelve', async () => {
      const zero = await patch(seller, `/seller/offers/${offerId}`, { stock: 0 });
      expect(zero.status).toBe(200);
      expect(zero.body.offer).toMatchObject({ stock: 0, outOfStock: true, status: 'active' });
      expect((await request(app).get(`/api/v1/offers/${offerId}`)).status).toBe(404);
      const list = await request(app).get(`/api/v1/offers?storeId=${seller.storeId}&limit=50`);
      expect(list.body.items.map((o) => o.offerId)).not.toContain(offerId);

      const notes = await get(seller, '/seller/notifications?unread=true');
      notificationsResponseSchema.parse(notes.body);
      const soldOut = notes.body.items.find(
        (n) => n.kind === 'offer_out_of_stock' && n.data.offerId === offerId,
      );
      expect(soldOut).toBeDefined();
      expect(soldOut.read).toBe(false);

      // repetir el 0 no genera otro aviso
      await patch(seller, `/seller/offers/${offerId}`, { stock: 0 });
      const again = await get(seller, '/seller/notifications?limit=50');
      expect(again.body.items.filter((n) => n.data.offerId === offerId)).toHaveLength(1);

      const restocked = await patch(seller, `/seller/offers/${offerId}`, { stock: 3 });
      expect(restocked.body.offer.outOfStock).toBe(false);
      expect((await request(app).get(`/api/v1/offers/${offerId}`)).status).toBe(200);
      // poner null = dejar de controlar existencias
      expect(
        (await patch(seller, `/seller/offers/${offerId}`, { stock: null })).body.offer.stock,
      ).toBeNull();
    });
  });

  describe('bajo stock y datos extra en los listados', () => {
    let offerId;
    const lowNotes = async () =>
      (await get(seller, '/seller/notifications?limit=50')).body.items.filter(
        (n) => n.kind === 'offer_low_stock' && n.data.offerId === offerId,
      );

    it('el umbral se guarda con PATCH /seller/store, se valida y se puede quitar', async () => {
      const setThreshold = (value) => patch(seller, '/seller/store', { lowStockThreshold: value });
      for (const bad of [0, -1, 1001, 2.5, 'x']) {
        expect((await setThreshold(bad)).status, String(bad)).toBe(422);
      }
      const ok = await setThreshold(5);
      expect(ok.status).toBe(200);
      expect(ok.body.store.lowStockThreshold).toBe(5);
      expect((await get(seller, '/seller/store')).body.store.lowStockThreshold).toBe(5);
    });

    it('avisa una sola vez al bajar al umbral, con offerId y stock; al reponer y volver a bajar, otra vez', async () => {
      const made = await post(seller, '/seller/offers', {
        componentId: comps[6],
        priceCop: 900000,
        condition: 'new',
        stock: 20,
      });
      offerId = made.body.offer.offerId;
      expect(await lowNotes()).toHaveLength(0); // crear no avisa

      await patch(seller, `/seller/offers/${offerId}`, { stock: 5 });
      let notes = await lowNotes();
      expect(notes).toHaveLength(1);
      expect(notes[0].data).toEqual({ offerId, stock: 5 });
      notificationsResponseSchema.parse((await get(seller, '/seller/notifications')).body);

      await patch(seller, `/seller/offers/${offerId}`, { stock: 3 }); // sigue en el rango
      expect(await lowNotes()).toHaveLength(1);

      await patch(seller, `/seller/offers/${offerId}`, { stock: 0 }); // agotada: otro aviso, no este
      expect(await lowNotes()).toHaveLength(1);

      await patch(seller, `/seller/offers/${offerId}`, { stock: 50 }); // repuesta
      await patch(seller, `/seller/offers/${offerId}`, { stock: 4 });
      expect(await lowNotes()).toHaveLength(2);
    });

    it('sin umbral (null) no hay aviso de bajo stock', async () => {
      expect(
        (await patch(seller, '/seller/store', { lowStockThreshold: null })).body.store
          .lowStockThreshold,
      ).toBeNull();
      await patch(seller, `/seller/offers/${offerId}`, { stock: 50 });
      await patch(seller, `/seller/offers/${offerId}`, { stock: 2 });
      expect(await lowNotes()).toHaveLength(2);
    });

    it('el CSV avisa al bajar al umbral', async () => {
      await patch(seller, '/seller/store', { lowStockThreshold: 10 });
      await patch(seller, `/seller/offers/${offerId}`, { stock: 100 });
      const header = 'componentId,condition,priceCop,stock,status\n';
      const res = await csvPost(seller, `${header}${comps[6]},new,900000,8,active\n`);
      expect(res.status).toBe(200);
      expect(await lowNotes()).toHaveLength(3);
    });

    it('los listados traen imagesCount y el logo de la tienda (null si no hay)', async () => {
      const find = async () => {
        const list = await request(app).get(`/api/v1/offers?storeId=${seller.storeId}&limit=50`);
        if (list.status !== 200) throw new Error(JSON.stringify(list.body));
        offersCheck(list.body);
        return list.body.items.find((o) => o.offerId === offerId);
      };
      const offersCheck = (body) => offerListResponseSchema.parse(body);

      await patch(seller, `/seller/offers/${offerId}`, { stock: null });
      const bare = await find();
      expect(bare.imagesCount).toBe(0);
      expect(bare.store.logoUrl).toBeNull();

      await db.query(
        `INSERT INTO offers.offer_images (offer_id, storage_key, position) VALUES ($1, 'offers/x/a.jpg', 1), ($1, 'offers/x/b.jpg', 2), ($1, 'offers/x/c.jpg', 3)`,
        [offerId],
      );
      await db.query('UPDATE stores.stores SET logo_key = $2 WHERE id = $1', [
        seller.storeId,
        `logos/${seller.storeId}/logo.png`,
      ]);
      const full = await find();
      expect(full.imagesCount).toBe(3);
      expect(full.coverImageUrl).toBe('/storage/offers/x/a.jpg');
      expect(full.store.logoUrl).toBe(`/storage/logos/${seller.storeId}/logo.png`);

      const detail = await request(app).get(`/api/v1/offers/${offerId}`);
      offerDetailSchema.parse(detail.body.offer ?? detail.body);
      expect((detail.body.offer ?? detail.body).imagesCount).toBe(3);
      expect((detail.body.offer ?? detail.body).store.logoUrl).toBe(full.store.logoUrl);

      const featured = await request(app).get('/api/v1/offers/featured');
      featuredOffersResponseSchema.parse(featured.body);
    });
  });

  describe('CSV', () => {
    it('exporta el inventario con BOM, encabezados y una fila por oferta', async () => {
      const res = await get(seller, '/seller/offers/export.csv');
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/text\/csv/);
      expect(res.headers['content-disposition']).toMatch(
        /attachment; filename="inventario-\d{4}-\d{2}-\d{2}\.csv"/,
      );
      const text = res.text;
      expect(text.startsWith(BOM)).toBe(true);
      const lines = text.slice(1).trim().split('\r\n');
      expect(lines[0]).toBe(
        'componentId,product,brand,category,condition,priceCop,warrantyMonths,stock,sku,status,description',
      );
      const mine = (await get(seller, '/seller/offers')).body.items;
      expect(lines.length - 1).toBe(mine.length);
    });

    it('un comprador o una tienda sin verificar no importan; sin cuerpo da 422', async () => {
      const header = 'componentId,condition,priceCop\n';
      expect((await csvPost(rookie, `${header}${comps[3]},new,1000`)).status).toBe(403);
      expect((await csvPost(seller, '')).status).toBe(422);
      const anon = await request(app)
        .post('/api/v1/seller/offers/import')
        .set('Content-Type', 'text/csv')
        .send(header);
      expect(anon.status).toBe(401);
    });

    it('importa filas nuevas y actualiza las existentes (todo en una transacción)', async () => {
      const before = (await get(seller, '/seller/offers')).body.items;
      const existing = before.find((o) => o.component.id === comps[2] && o.condition === 'new');
      const csv = [
        'componentId,product,condition,priceCop,warrantyMonths,stock,sku,status,description',
        `${existing.component.id},ignorado,new,1234000,6,10,CSV-1,active,"Con comillas, y coma"`,
        `${comps[3]},ignorado,new,2000000,12,,CSV-2,active,`,
        `${comps[4]},ignorado,used,750000,0,2,CSV-3,draft,Borrador desde CSV`,
      ].join('\r\n');

      const dry = await csvPost(seller, csv, '?dryRun=true');
      expect(dry.status).toBe(200);
      expect(importResponseSchema.parse(dry.body)).toEqual({
        dryRun: true,
        total: 3,
        created: 2,
        updated: 1,
        unchanged: 0,
      });
      expect((await get(seller, '/seller/offers')).body.items).toHaveLength(before.length); // no guardó nada

      const real = await csvPost(seller, csv);
      expect(real.status).toBe(200);
      expect(real.body).toEqual({
        dryRun: false,
        total: 3,
        created: 2,
        updated: 1,
        unchanged: 0,
      });

      const after = (await get(seller, '/seller/offers')).body.items;
      expect(after).toHaveLength(before.length + 2);
      const updated = after.find((o) => o.offerId === existing.offerId);
      expect(updated).toMatchObject({
        priceCop: 1234000,
        warrantyMonths: 6,
        stock: 10,
        sku: 'CSV-1',
        description: 'Con comillas, y coma',
      });
      const created = after.find((o) => o.component.id === comps[3] && o.condition === 'new');
      expect(created).toMatchObject({
        priceCop: 2000000,
        stock: null,
        sku: 'CSV-2',
        status: 'active',
      });
      expect(after.find((o) => o.component.id === comps[4]).status).toBe('draft');
      // lo activo se ve en el catálogo y el borrador no
      expect((await request(app).get(`/api/v1/offers/${created.offerId}`)).status).toBe(200);
    });

    it('el resumen separa lo que cambia (updated) de lo que ya estaba igual (unchanged), también en dryRun', async () => {
      const exported = (await get(seller, '/seller/offers/export.csv')).text;
      const lines = exported.replace(BOM, '').trimEnd().split('\r\n');
      const cols = lines[0].split(',');
      const priceAt = cols.indexOf('priceCop');
      // se cambia el precio de la primera fila con una celda simple (sin comillas)
      const edited = lines.map((line, i) => {
        if (i !== 1) return line;
        const cells = line.split(',');
        if (cells.length !== cols.length) return line;
        cells[priceAt] = String(Number(cells[priceAt]) + 1000);
        return cells.join(',');
      });
      const total = lines.length - 1;
      const dry = await csvPost(seller, edited.join('\r\n'), '?dryRun=true');
      expect(dry.body).toEqual({
        dryRun: true,
        total,
        created: 0,
        updated: 1,
        unchanged: total - 1,
      });
      const before = (await get(seller, '/seller/offers')).body.items;
      const real = await csvPost(seller, edited.join('\r\n'));
      expect(real.body).toEqual({
        dryRun: false,
        total,
        created: 0,
        updated: 1,
        unchanged: total - 1,
      });
      const after = (await get(seller, '/seller/offers')).body.items;
      const touched = after.filter(
        (o) => o.updatedAt !== before.find((b) => b.offerId === o.offerId).updatedAt,
      );
      expect(touched).toHaveLength(1); // las que no cambiaron ni siquiera se tocan
    });

    it('acepta punto y coma (Excel) y BOM', async () => {
      const csv = `${BOM}componentId;condition;priceCop;stock\r\n${comps[5]};new;3000000;4\r\n`;
      const res = await csvPost(seller, csv);
      expect(res.status).toBe(200);
      expect(res.body.created).toBe(1);
    });

    it('todo o nada: con errores no se guarda ninguna fila y se informan por línea', async () => {
      const before = (await get(seller, '/seller/offers')).body.items;
      const csv = [
        'componentId,condition,priceCop,stock',
        `${comps[0]},new,1000,1`, // válida
        `${comps[0]},new,2000,1`, // repetida (línea 3)
        'no-es-uuid,new,1000,', // id inválido (línea 4)
        `${comps[1]},refurbished,1000,`, // estado inválido (línea 5)
        `${comps[1]},new,-5,`, // precio inválido (línea 6)
        '99999999-9999-4999-8999-999999999999,new,1000,', // producto inexistente (línea 7)
      ].join('\n');
      const res = await csvPost(seller, csv);
      expect(res.status).toBe(422);
      expect(res.body.code).toBe('VALIDATION_ERROR');
      const errors = res.body.details.errors;
      expect(errors.map((e) => e.line)).toEqual(expect.arrayContaining([3, 4, 5, 6, 7]));
      expect(errors.find((e) => e.line === 3).message).toMatch(/línea 2/);
      expect(errors.find((e) => e.line === 7).message).toMatch(/catálogo/);
      expect(errors.every((e) => typeof e.message === 'string')).toBe(true);
      // códigos estables y mensajes en español (nada de "Invalid input: expected...")
      expect(importErrorSchema.array().parse(errors)).toHaveLength(errors.length);
      expect(errors.find((e) => e.line === 3).code).toBe('DUPLICATE_ROW');
      expect(errors.find((e) => e.line === 4).code).toBe('INVALID_COMPONENT_ID');
      expect(errors.find((e) => e.line === 5).code).toBe('INVALID_CONDITION');
      expect(errors.find((e) => e.line === 6)).toMatchObject({
        column: 'priceCop',
        code: 'INVALID_PRICE',
        message: 'El precio debe ser mayor que 0.',
      });
      expect(errors.find((e) => e.line === 7).code).toBe('UNKNOWN_COMPONENT');
      expect(errors.some((e) => /Invalid|expected|received/.test(e.message))).toBe(false);
      expect((await get(seller, '/seller/offers')).body.items).toHaveLength(before.length); // nada cambió
      expect(
        (await get(seller, '/seller/offers')).body.items.find((o) => o.priceCop === 1000),
      ).toBeUndefined();
    });

    it('rechaza archivos sin columnas obligatorias, vacíos o de más de 500 filas', async () => {
      const missing = await csvPost(seller, 'componentId,condition\nx,new\n');
      expect(missing.status).toBe(422);
      expect(missing.body.message).toMatch(/priceCop/);
      expect((await csvPost(seller, 'componentId,condition,priceCop\n')).status).toBe(422);
      const rows = Array.from({ length: 501 }, () => `${comps[0]},new,1000`).join('\n');
      const big = await csvPost(seller, `componentId,condition,priceCop\n${rows}`);
      expect(big.status).toBe(422);
      expect(big.body.message).toMatch(/501/);
    });

    it('lo exportado se puede volver a importar sin cambios (ida y vuelta)', async () => {
      const exported = (await get(seller, '/seller/offers/export.csv')).text;
      const before = (await get(seller, '/seller/offers')).body.items;
      const res = await csvPost(seller, exported);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ created: 0, updated: 0, unchanged: before.length });
      const after = (await get(seller, '/seller/offers')).body.items;
      const key = (o) => `${o.component.id}:${o.condition}`;
      const norm = (list) =>
        list.map((o) => [key(o), o.priceCop, o.stock, o.sku, o.status, o.description]).sort();
      expect(norm(after)).toEqual(norm(before));
    });

    it('una celda que parece fórmula se exporta como texto', async () => {
      const first = (await get(seller, '/seller/offers')).body.items[0];
      await patch(seller, `/seller/offers/${first.offerId}`, { description: '=SUM(A1:A9)' });
      const text = (await get(seller, '/seller/offers/export.csv')).text;
      expect(text).toContain("'=SUM(A1:A9)");
      expect(text).not.toContain(',=SUM(A1:A9)');
    });
  });

  describe('notificaciones', () => {
    it('la aprobación de la tienda deja un aviso en la bandeja', async () => {
      const notes = await get(seller, '/seller/notifications?limit=50');
      expect(
        notificationsResponseSchema
          .parse(notes.body)
          .items.some((n) => n.kind === 'store_approved'),
      ).toBe(true);
    });

    it('marcar una como leída baja el contador; marcar todas lo deja en 0; ordenadas de la más reciente', async () => {
      const first = await get(seller, '/seller/notifications?limit=50');
      expect(first.body.unreadCount).toBeGreaterThan(0);
      const dates = first.body.items.map((n) => n.createdAt);
      expect(dates).toEqual([...dates].sort().reverse());

      const target = first.body.items.find((n) => !n.read);
      expect((await post(seller, `/seller/notifications/${target.id}/read`, {})).status).toBe(204);
      const second = await get(seller, '/seller/notifications?limit=50');
      expect(second.body.unreadCount).toBe(first.body.unreadCount - 1);
      expect(second.body.items.find((n) => n.id === target.id).read).toBe(true);
      expect(
        (await get(seller, '/seller/notifications?unread=true')).body.items.some(
          (n) => n.id === target.id,
        ),
      ).toBe(false);

      expect((await post(seller, '/seller/notifications/read-all', {})).status).toBe(204);
      expect((await get(seller, '/seller/notifications')).body.unreadCount).toBe(0);
    });

    it('no se pueden leer ni marcar las de otra persona; un comprador no tiene campana', async () => {
      const mine = (await get(seller, '/seller/notifications?limit=50')).body.items[0];
      expect((await post(rookie, `/seller/notifications/${mine.id}/read`, {})).status).toBe(404);
      expect(
        (await get(rookie, '/seller/notifications')).body.items.some((n) => n.id === mine.id),
      ).toBe(false);
      const buyer = await request(app)
        .post('/api/v1/auth/register')
        .send({
          email: `invtest-buyer-${stamp}@demo.test`,
          password: 'clave-segura-123',
          fullName: 'Comprador',
          acceptTerms: true,
        });
      const denied = await request(app)
        .get('/api/v1/seller/notifications')
        .set({ Authorization: `Bearer ${buyer.body.accessToken}` });
      expect(denied.status).toBe(403);
      expect((await request(app).get('/api/v1/seller/notifications')).status).toBe(401);
      expect((await post(seller, '/seller/notifications/abc/read', {})).status).toBe(422);
    });
  });

  describe('métricas', () => {
    let a;
    let b;
    const event = (offerId, type, agent) =>
      request(app).post('/api/v1/events').set('User-Agent', agent).send({ offerId, type });

    beforeAll(async () => {
      const offers = (await get(seller, '/seller/offers')).body.items.filter(
        (o) => o.status === 'active' && !o.outOfStock,
      );
      [a, b] = offers;
      // a: 3 clics y 1 vista; b: 1 clic y 5 vistas (3 sesiones distintas por ofertas)
      for (const ua of ['m1', 'm2', 'm3']) await event(a.offerId, 'whatsapp_click', ua);
      await event(a.offerId, 'view', 'm1');
      await event(b.offerId, 'whatsapp_click', 'm1');
      for (const ua of ['m1', 'm2', 'm3', 'm4', 'm5']) await event(b.offerId, 'view', ua);
    });

    it('top-offers: ordena por clics y luego vistas, con nombre, precio y estado', async () => {
      const res = await get(seller, '/seller/analytics/top-offers');
      expect(res.status).toBe(200);
      topOffersResponseSchema.parse(res.body);
      const [first, second] = res.body.items;
      expect(first).toMatchObject({
        offerId: a.offerId,
        whatsappClicks: 3,
        views: 1,
        status: 'active',
      });
      expect(first.displayName).toBe(a.component.displayName);
      expect(first.priceCop).toBe(a.priceCop);
      expect(second).toMatchObject({ offerId: b.offerId, whatsappClicks: 1, views: 5 });
      const limited = await get(seller, '/seller/analytics/top-offers?limit=1');
      expect(limited.body.items).toHaveLength(1);
      expect((await get(seller, '/seller/analytics/top-offers?limit=21')).status).toBe(422);
      expect((await get(seller, '/seller/analytics/top-offers?limit=0')).status).toBe(422);
    });

    it('top-offers: una oferta dada de baja después de recibir eventos sale con estado deleted', async () => {
      const temp = (
        await post(seller, '/seller/offers', {
          componentId: comps[1],
          priceCop: 5000,
          condition: 'new',
        })
      ).body.offer;
      await event(temp.offerId, 'whatsapp_click', 'z1');
      await event(temp.offerId, 'whatsapp_click', 'z2');
      await event(temp.offerId, 'whatsapp_click', 'z3');
      await event(temp.offerId, 'whatsapp_click', 'z4');
      await request(app).delete(`/api/v1/seller/offers/${temp.offerId}`).set(bearer(seller));
      const res = await get(seller, '/seller/analytics/top-offers');
      expect(res.body.items[0]).toMatchObject({
        offerId: temp.offerId,
        whatsappClicks: 4,
        status: 'deleted',
      });
    });

    it('top-offers solo cuenta los eventos del rango y del comercio', async () => {
      const old = await get(seller, '/seller/analytics/top-offers?from=2020-01-01&to=2020-01-05');
      expect(old.body.items).toEqual([]);
      expect((await get(rookie, '/seller/analytics/top-offers')).body.items).toEqual([]);
    });

    it('by-hour: siempre 24 horas y los eventos de hoy caen en su hora (hora de Colombia)', async () => {
      const res = await get(seller, '/seller/analytics/by-hour');
      expect(res.status).toBe(200);
      byHourResponseSchema.parse(res.body);
      expect(res.body.hours.map((h) => h.hour)).toEqual(Array.from({ length: 24 }, (_, i) => i));
      const totalViews = res.body.hours.reduce((s, h) => s + h.views, 0);
      const totalClicks = res.body.hours.reduce((s, h) => s + h.whatsappClicks, 0);
      const summary = (await get(seller, '/seller/analytics/summary')).body.totals;
      expect(totalViews).toBe(summary.views);
      expect(totalClicks).toBe(summary.whatsappClicks);
      const nowHour = Number(
        new Date()
          .toLocaleString('en-US', { timeZone: 'America/Bogota', hour: 'numeric', hour12: false })
          .replace('24', '0'),
      );
      expect(res.body.hours[nowHour].whatsappClicks).toBeGreaterThan(0);
      expect(
        (await get(seller, '/seller/analytics/by-hour?from=2026-01-01&to=2026-11-16')).status,
      ).toBe(422);
    });

    it('summary trae el periodo anterior de la misma duración', async () => {
      // dos vistas hace 8 días: caen en el periodo anterior de los últimos 7 días
      await db.query(
        `INSERT INTO analytics.offer_events (offer_id, store_id, event_type, session_hash, occurred_at)
         SELECT $1::uuid, $2::uuid, 'view', repeat('a', 64), now() - interval '8 days'
         FROM generate_series(1, 2)`,
        [a.offerId, seller.storeId],
      );
      const res = await get(seller, '/seller/analytics/summary');
      analyticsSummarySchema.parse(res.body);
      expect(res.body.daily).toHaveLength(7);
      expect(res.body.previous.totals.views).toBe(2);
      expect(res.body.previous.totals.whatsappClicks).toBe(0);
      // el periodo anterior termina justo antes de que empiece el actual y dura lo mismo
      const prevDays =
        (Date.parse(res.body.previous.to) - Date.parse(res.body.previous.from)) / 86400000 + 1;
      expect(prevDays).toBe(7);
      expect(
        (Date.parse(res.body.daily[0].day) - Date.parse(res.body.previous.to)) / 86400000,
      ).toBe(1);

      const one = await get(
        seller,
        `/seller/analytics/summary?from=${res.body.daily[6].day}&to=${res.body.daily[6].day}`,
      );
      expect(one.body.previous.from).toBe(one.body.previous.to);
    });
  });
});
