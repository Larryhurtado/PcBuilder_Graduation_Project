// Ciudad preferida en GET /offers contra la base real. Las cuentas (cityfirst-*) se borran al terminar.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import { loadConfig } from '../../kernel/config.js';
import { createDb, createPool } from '../../kernel/db.js';

const url = process.env.DATABASE_URL;
const stamp = Date.now();

describe.skipIf(!url)('ciudad preferida en el catálogo (PostgreSQL)', () => {
  let pool;
  let db;
  let app;
  let everything; // todas las ofertas en el orden normal
  const tokens = {};

  const bearer = (city) => ({ Authorization: `Bearer ${tokens[city]}` });
  async function fetchAll(query, headers = {}) {
    const items = [];
    let cursor;
    let pages = 0;
    do {
      const res = await request(app)
        .get(`/api/v1/offers?${query}&limit=3${cursor ? `&cursor=${cursor}` : ''}`)
        .set(headers);
      expect(res.status).toBe(200);
      items.push(...res.body.items);
      cursor = res.body.nextCursor;
      pages++;
    } while (cursor && pages < 50);
    return items;
  }
  const ids = (items) => items.map((i) => i.offerId);

  beforeAll(async () => {
    pool = createPool(url);
    db = createDb(pool);
    app = createApp({
      config: loadConfig({ NODE_ENV: 'test' }),
      pool,
      rateLimits: { auth: { limit: 1000 } },
    });
    everything = await fetchAll('');
    const cities = [...new Set(everything.map((o) => o.store.city))];
    for (const city of cities) {
      const reg = await request(app)
        .post('/api/v1/auth/register')
        .send({
          email: `cityfirst-${cities.indexOf(city)}-${stamp}@demo.test`,
          password: 'clave-segura-123',
          fullName: 'Ciudad',
          acceptTerms: true,
        });
      tokens[city] = reg.body.accessToken;
      await db.query('UPDATE identity.users SET preferred_city = $2 WHERE id = $1', [
        reg.body.user.id,
        city,
      ]);
    }
  });

  afterAll(async () => {
    await db.query("DELETE FROM identity.users WHERE email LIKE 'cityfirst-%@demo.test'");
    await pool.end();
  });

  it('el seed tiene ofertas en más de una ciudad (si no, esta prueba no demuestra nada)', () => {
    expect(new Set(everything.map((o) => o.store.city)).size).toBeGreaterThan(1);
  });

  it('con sesión, las de la ciudad preferida van primero y el resto sigue por fecha; recorriendo todas las páginas no falta ni se repite ninguna', async () => {
    for (const city of Object.keys(tokens)) {
      const ordered = await fetchAll('', bearer(city));
      expect(ids(ordered).length, city).toBe(ids(everything).length);
      expect(new Set(ids(ordered)).size).toBe(ids(everything).length); // sin repetidas
      expect([...ids(ordered)].sort()).toEqual([...ids(everything)].sort()); // sin faltantes

      const inCity = ordered.filter((o) => o.store.city === city);
      // primero todas las de la ciudad...
      expect(ids(ordered.slice(0, inCity.length))).toEqual(ids(inCity));
      // ...y dentro de cada grupo se conserva el orden de más reciente a más antigua
      const normal = (group) => ids(everything.filter((o) => group.has(o.offerId)));
      expect(ids(inCity)).toEqual(normal(new Set(ids(inCity))));
      const rest = ordered.slice(inCity.length);
      expect(ids(rest)).toEqual(normal(new Set(ids(rest))));
    }
  });

  it('sin sesión, o con un token inválido, el orden es el de siempre', async () => {
    expect(ids(await fetchAll(''))).toEqual(ids(everything));
    expect(ids(await fetchAll('', { Authorization: 'Bearer basura' }))).toEqual(ids(everything));
  });

  it('si la persona ordena por precio, se respeta ese orden aunque tenga ciudad preferida', async () => {
    const city = Object.keys(tokens)[0];
    const asVisitor = await fetchAll('sort=price_asc');
    const asBuyer = await fetchAll('sort=price_asc', bearer(city));
    expect(ids(asBuyer)).toEqual(ids(asVisitor));
    const desc = await fetchAll('sort=price_desc', bearer(city));
    expect(ids(desc)).toEqual(ids(await fetchAll('sort=price_desc')));
  });

  it('si filtra por una ciudad, el resultado es el mismo con o sin preferencia', async () => {
    const [preferred, other] = Object.keys(tokens);
    const withPref = await fetchAll(`city=${encodeURIComponent(other)}`, bearer(preferred));
    const without = await fetchAll(`city=${encodeURIComponent(other)}`);
    expect(ids(withPref)).toEqual(ids(without));
  });

  it('funciona junto a los filtros técnicos y de categoría', async () => {
    const city = Object.keys(tokens)[0];
    const filtered = await fetchAll('category=gpu&includeSpecs=true', bearer(city));
    const plain = await fetchAll('category=gpu&includeSpecs=true');
    expect([...ids(filtered)].sort()).toEqual([...ids(plain)].sort());
    const firstOther = filtered.findIndex((o) => o.store.city !== city);
    if (firstOther !== -1) {
      expect(filtered.slice(firstOther).every((o) => o.store.city !== city)).toBe(true);
    }
  });

  it('un cursor de una consulta sin ciudad no se puede usar con ciudad preferida (422)', async () => {
    const city = Object.keys(tokens)[0];
    const first = await request(app).get('/api/v1/offers?limit=2');
    expect(first.body.nextCursor).toBeTruthy();
    const mixed = await request(app)
      .get(`/api/v1/offers?limit=2&cursor=${first.body.nextCursor}`)
      .set(bearer(city));
    expect(mixed.status).toBe(422);
    expect(mixed.body.code).toBe('VALIDATION_ERROR');
  });
});
