// Prueba de rendimiento sobre una base desechable cuyo nombre termina en `_perf`:
// carga muchas ofertas de relleno, levanta la API en un puerto libre y mide los listados.
//   DATABASE_URL=…/hardware_validator_perf npm run db:reset
//   DATABASE_URL=…/hardware_validator_perf node tools/perf.mjs [tiendas=500] [ofertasPorTienda=100]
import { createApp } from '../apps/api/src/app.js';
import { loadConfig } from '../apps/api/src/kernel/config.js';
import { createPool } from '../apps/api/src/kernel/db.js';

const url = process.env.DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith('_perf')) {
  console.error('DATABASE_URL debe apuntar a una base desechable cuyo nombre termine en _perf.');
  process.exit(1);
}
const STORES = Number(process.argv[2] ?? 500);
const PER_STORE = Number(process.argv[3] ?? 100);
const pool = createPool(url);

async function seed() {
  const { rows } = await pool.query(
    "SELECT count(*)::int AS total FROM identity.users WHERE email LIKE 'perf-%@demo.test'",
  );
  if (rows[0].total > 0) return;
  console.log(`Cargando ${STORES} tiendas con hasta ${PER_STORE} ofertas cada una…`);
  await pool.query(
    `INSERT INTO identity.users (email, password_hash, full_name, role, terms_accepted_at, privacy_policy_version)
     SELECT 'perf-' || n || '@demo.test', 'sin-clave', 'Perf ' || n, 'seller', now(), '2026-01'
       FROM generate_series(1, $1) n`,
    [STORES],
  );
  await pool.query(
    `INSERT INTO stores.stores (owner_user_id, legal_name, trade_name, nit, whatsapp_e164, department, city, address, is_verified)
     SELECT id, 'Perf SAS ' || n, 'Perf Tienda ' || n, (800000000 + n)::text || '-1', '+573000000000',
            'Valle del Cauca', (ARRAY['Cali','Bogotá','Barranquilla','Medellín'])[1 + n % 4], 'Calle ' || n, true
       FROM (SELECT id, row_number() OVER () AS n FROM identity.users WHERE email LIKE 'perf-%@demo.test') u`,
  );
  await pool.query(
    `INSERT INTO offers.offers (store_id, component_id, price_cop, item_condition, warranty_months, published_at)
     SELECT s.id, c.component_id, 50000 + (random() * 5000000)::int, c.cond::offers.item_condition, 12,
            now() - random() * interval '300 days'
       FROM stores.stores s
      CROSS JOIN LATERAL (
        SELECT x.id AS component_id, k.cond
          FROM catalog.components x CROSS JOIN (VALUES ('new'), ('used')) k(cond)
         WHERE x.status = 'active'
         ORDER BY md5(x.id::text || k.cond || s.id::text)
         LIMIT $1
      ) c
      WHERE s.trade_name LIKE 'Perf Tienda %'`,
    [PER_STORE],
  );
  await pool.query('ANALYZE');
}

async function measure(base, path, { requests = 200, concurrency = 20 } = {}) {
  const times = [];
  let errors = 0;
  let next = 0;
  const started = performance.now();
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (next++ < requests) {
        const t = performance.now();
        const res = await fetch(base + path);
        await res.arrayBuffer();
        if (!res.ok) errors++;
        times.push(performance.now() - t);
      }
    }),
  );
  times.sort((a, b) => a - b);
  const at = (p) => Math.round(times[Math.min(times.length - 1, Math.floor(times.length * p))]);
  return {
    ruta: path.slice(0, 70),
    'p50 ms': at(0.5),
    'p95 ms': at(0.95),
    'por segundo': Math.round(times.length / ((performance.now() - started) / 1000)),
    errores: errors,
  };
}

await seed();
const totals = await pool.query(
  'SELECT (SELECT count(*) FROM readmodel.public_offers) AS ofertas, (SELECT count(*) FROM catalog.components) AS componentes',
);
console.log('Datos:', totals.rows[0]);

const app = createApp({ config: loadConfig({ NODE_ENV: 'test' }), pool });
const server = app.listen(0);
const base = `http://127.0.0.1:${server.address().port}/api/v1`;
const first = await (await fetch(`${base}/offers`)).json();
const store = first.items[0].store.id;

// Los listados de tiendas tienen un límite de 120 peticiones por minuto: se miden con menos
const results = [];
for (const [path, options] of [
  ['/offers'],
  [`/offers?cursor=${first.nextCursor}`],
  ['/offers?sort=price_asc'],
  ['/offers?sort=price_desc&category=gpu'],
  ['/offers?category=cpu&socket=AM5&sort=price_asc'],
  ['/offers?city=Cali&minPrice=100000&maxPrice=900000'],
  ['/offers?q=ryzen'],
  ['/offers/featured'],
  [`/offers?storeId=${store}`],
  [`/offers/${first.items[0].offerId}`],
  ['/catalog/search?q=ryzen'],
  ['/stores', { requests: 50, concurrency: 5 }],
]) {
  results.push(await measure(base, path, options));
}
console.table(results);
server.close();
await pool.end();
