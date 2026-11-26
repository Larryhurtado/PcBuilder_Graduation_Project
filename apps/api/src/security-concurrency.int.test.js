// Peticiones simultáneas contra la base real: lo que solo puede pasar una vez pasa una vez, y
// ninguna carrera termina en un 500.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorld, PASSWORD } from './test/security-fixtures.js';

const url = process.env.DATABASE_URL;
const N = 8;
const times = (fn, n = N) => Promise.all(Array.from({ length: n }, (_, i) => fn(i)));
const count = (list, status) => list.filter((r) => r.status === status).length;

describe.skipIf(!url)('concurrencia (PostgreSQL)', () => {
  let world;
  let seller;
  let components;

  const post = (path, body, user) => {
    const req = request(world.app).post(world.api(path));
    if (user) req.set('Authorization', `Bearer ${user.token}`);
    return req.send(body);
  };
  const noCrash = (list) =>
    expect(
      list.filter((r) => r.status >= 500).map((r) => r.body),
      'sin errores 500',
    ).toEqual([]);

  beforeAll(async () => {
    world = await createWorld('sectest');
    seller = await world.seller('carreras');
    components = (
      await world.db.query(
        "SELECT id FROM catalog.components WHERE status = 'active' ORDER BY display_name LIMIT 3",
      )
    ).rows.map((r) => r.id);
  });

  afterAll(async () => {
    await world.destroy();
  });

  it('registrar el mismo correo a la vez crea una sola cuenta', async () => {
    const email = `sectest-doble-${world.stamp}@demo.test`;
    const res = await times(() =>
      post('/auth/register', { email, password: PASSWORD, fullName: 'Doble', acceptTerms: true }),
    );
    noCrash(res);
    expect(count(res, 201)).toBe(1);
    expect(count(res, 409)).toBe(N - 1);
  });

  it('publicar la misma oferta a la vez crea una sola', async () => {
    const body = { componentId: components[0], priceCop: 100000, condition: 'new', stock: 10 };
    const res = await times(() => post('/seller/offers', body, seller));
    noCrash(res);
    expect(count(res, 201)).toBe(1);
    expect(count(res, 409)).toBe(N - 1);
  });

  it('importar el mismo CSV a la vez no duplica ofertas', async () => {
    const csv = `componentId,priceCop,condition\n${components[1]},200000,new`;
    const res = await times(() =>
      request(world.app)
        .post(world.api('/seller/offers/import'))
        .set('Authorization', `Bearer ${seller.token}`)
        .set('Content-Type', 'text/csv')
        .send(csv),
    );
    noCrash(res);
    const { rows } = await world.db.query(
      'SELECT count(*)::int AS total FROM offers.offers WHERE store_id = $1 AND component_id = $2 AND deleted_at IS NULL',
      [seller.storeId, components[1]],
    );
    expect(rows[0].total).toBe(1);
  });

  it('convertir la cuenta en vendedora a la vez crea una sola tienda', async () => {
    const user = await world.register('convertir');
    const res = await times(() =>
      post('/seller/convert', { legalName: 'Carrera SAS', tradeName: 'Carrera' }, user),
    );
    noCrash(res);
    const { rows } = await world.db.query(
      'SELECT count(*)::int AS total FROM stores.stores WHERE owner_user_id = $1',
      [user.id],
    );
    expect(rows[0].total).toBe(1);
  });

  it('guardar el mismo favorito a la vez no falla', async () => {
    const user = await world.register('favorito');
    const res = await times(() =>
      request(world.app)
        .put(world.api(`/me/wishlist/${components[0]}`))
        .set('Authorization', `Bearer ${user.token}`),
    );
    noCrash(res);
    expect(count(res, 204)).toBe(N);
  });

  it('el enlace de recuperación sirve una sola vez aunque se use a la vez', async () => {
    const user = await world.register('enlace');
    const { createHash } = await import('node:crypto');
    const token = `token-de-carrera-${world.stamp}`;
    await world.db.query(
      `INSERT INTO identity.password_reset_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, now() + interval '10 minutes')`,
      [user.id, createHash('sha256').update(token).digest('hex')],
    );
    const res = await times(() => post('/auth/reset', { token, password: 'otraclave123' }));
    noCrash(res);
    expect(count(res, 204)).toBe(1);
    expect(count(res, 400)).toBe(N - 1);
  });

  it('un token de refresco usado a la vez entrega como máximo una sesión', async () => {
    const user = await world.register('refresco');
    const res = await times(() =>
      request(world.app).post(world.api('/auth/refresh')).set('Cookie', user.cookie),
    );
    noCrash(res);
    expect(count(res, 200)).toBeLessThanOrEqual(1);
    expect(count(res, 401)).toBeGreaterThanOrEqual(N - 1);
  });

  it('muchos cambios de existencias a la vez no rompen nada y queda uno de los valores enviados', async () => {
    const mine = await request(world.app)
      .get(world.api('/seller/offers'))
      .set('Authorization', `Bearer ${seller.token}`);
    const { offerId } = mine.body.items[0];
    const values = [11, 12, 13, 14, 15, 16, 17, 18];
    const res = await times((i) =>
      request(world.app)
        .patch(world.api(`/seller/offers/${offerId}`))
        .set('Authorization', `Bearer ${seller.token}`)
        .send({ stock: values[i] }),
    );
    noCrash(res);
    expect(count(res, 200)).toBe(N);
    const { rows } = await world.db.query('SELECT stock FROM offers.offers WHERE id = $1', [
      offerId,
    ]);
    // El stock se reemplaza (no se resta): gana la última escritura. El ajuste atómico está pendiente.
    expect(values).toContain(rows[0].stock);
  });
});
