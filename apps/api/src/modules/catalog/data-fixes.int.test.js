// Correcciones de datos del catálogo y datos nuevos, contra la base real.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { componentSchema } from '@hw/contracts';
import { createApp } from '../../app.js';
import { loadConfig } from '../../kernel/config.js';
import { createDb, createPool } from '../../kernel/db.js';

const url = process.env.DATABASE_URL;

describe.skipIf(!url)('datos del catálogo (PostgreSQL)', () => {
  let pool;
  let db;
  let app;

  beforeAll(() => {
    pool = createPool(url);
    db = createDb(pool);
    app = createApp({ config: loadConfig({ NODE_ENV: 'test' }), pool });
  });
  afterAll(() => pool.end());

  const cpu = async (displayName) => {
    const { rows } = await db.query(
      `SELECT c.id, s.has_integrated_graphics, c.version FROM catalog.components c
         JOIN catalog.cpu_specs s ON s.component_id = c.id WHERE c.display_name = $1`,
      [displayName],
    );
    return rows[0];
  };

  it('Ryzen 5 5600 y Core i5-12400F no tienen gráficos integrados; el 7600 y el 7800X3D sí', async () => {
    expect((await cpu('AMD Ryzen 5 5600')).hasIntegratedGraphics).toBe(false);
    expect((await cpu('Intel Core i5 12400F')).hasIntegratedGraphics).toBe(false);
    expect((await cpu('AMD Ryzen 5 7600')).hasIntegratedGraphics).toBe(true);
    expect((await cpu('AMD Ryzen 7 7800X3D')).hasIntegratedGraphics).toBe(true);
  });

  it('la corrección quedó versionada en la Base de Datos Maestra (una sola vez por CPU)', async () => {
    for (const name of ['AMD Ryzen 5 5600', 'Intel Core i5 12400F']) {
      const { id, version } = await cpu(name);
      const { rows } = await db.query(
        `SELECT count(*)::int AS n FROM catalog.component_versions
          WHERE component_id = $1 AND change_reason = 'Corrección: la CPU no tiene gráficos integrados'`,
        [id],
      );
      expect(rows[0].n).toBe(1);
      expect(version).toBeGreaterThanOrEqual(2);
    }
  });

  it('el filtro "sin gráficos integrados" ahora devuelve CPU, y "con" devuelve las que sí tienen', async () => {
    const without = await request(app).get(
      '/api/v1/offers?category=cpu&hasIntegratedGraphics=false&includeSpecs=true&limit=50',
    );
    const names = without.body.items.map((o) => o.component.displayName);
    expect(names.length).toBeGreaterThan(0);
    expect(names.some((n) => n.includes('5600') || n.includes('12400F'))).toBe(true);
    expect(without.body.items.every((o) => o.component.specs.hasIntegratedGraphics !== true)).toBe(
      true,
    );

    const withIgpu = await request(app).get(
      '/api/v1/offers?category=cpu&hasIntegratedGraphics=true&includeSpecs=true&limit=50',
    );
    expect(
      withIgpu.body.items.every((o) => o.component.specs.hasIntegratedGraphics !== false),
    ).toBe(true);
    expect(withIgpu.body.items.map((o) => o.component.displayName).join()).toMatch(/7600|7800X3D/);
  });

  it('la ficha del componente trae la serie del fabricante y cumple el contrato', async () => {
    const { id } = await cpu('AMD Ryzen 5 7600');
    const res = await request(app).get(`/api/v1/components/${id}`);
    expect(res.status).toBe(200);
    expect(res.body.series).toBe('AMD Ryzen 5 7000');
    componentSchema.parse(res.body);
  });

  it('GET /stores filtra por centro comercial sin distinguir mayúsculas', async () => {
    const { rows } = await db.query(
      `SELECT commercial_center FROM stores.stores WHERE is_verified AND commercial_center IS NOT NULL LIMIT 1`,
    );
    expect(rows.length, 'el seed tiene una tienda verificada en un centro comercial').toBe(1);
    const center = rows[0].commercialCenter;
    const res = await request(app).get(
      `/api/v1/stores?commercialCenter=${encodeURIComponent(center.toUpperCase())}`,
    );
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBeGreaterThan(0);
    expect(res.body.items.every((s) => s.commercialCenter === center)).toBe(true);
    const none = await request(app).get('/api/v1/stores?commercialCenter=Centro%20Inexistente');
    expect(none.body.items).toEqual([]);
  });

  it('todas las categorías devuelven la serie (o null) sin romper el contrato', async () => {
    const { rows } = await db.query(
      'SELECT DISTINCT ON (category) id FROM catalog.components WHERE status = $1',
      ['active'],
    );
    for (const { id } of rows) {
      const res = await request(app).get(`/api/v1/components/${id}`);
      expect(res.status).toBe(200);
      componentSchema.parse(res.body);
      expect(res.body.series === null || typeof res.body.series === 'string').toBe(true);
    }
  });
});
