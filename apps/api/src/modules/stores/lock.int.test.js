// El bloqueo de razón social y NIT contra la base real. Las cuentas (locktest-*) se borran al terminar.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApproveStoreSql } from '../../../../../tools/db-lib.mjs';
import { createApp } from '../../app.js';
import { loadConfig } from '../../kernel/config.js';
import { createDb, createPool } from '../../kernel/db.js';

const url = process.env.DATABASE_URL;
const email = `locktest-${Date.now()}@demo.test`;

describe.skipIf(!url)('razón social y NIT durante la verificación (PostgreSQL)', () => {
  let pool;
  let db;
  let app;
  let token;

  const patch = (body) =>
    request(app)
      .patch('/api/v1/seller/store')
      .set({ Authorization: `Bearer ${token}` })
      .send(body);
  const setStatus = (status) =>
    db.query(
      `UPDATE verification.requests SET status = $2::verification.status,
              submitted_at = COALESCE(submitted_at, now()),
              deadline_at = CASE WHEN $2 IN ('correction_requested','rejected') THEN now() + interval '10 days' END,
              suspended_at = CASE WHEN $2 = 'suspended' THEN now() END,
              can_reapply_at = CASE WHEN $2 = 'suspended' THEN now() + interval '30 days' END,
              reviewed_at = CASE WHEN $2 IN ('approved') THEN now() END,
              reviewed_by = CASE WHEN $2 IN ('approved') THEN (SELECT id FROM identity.users WHERE email = 'admin@demo.test') END
        WHERE store_id = (SELECT s.id FROM stores.stores s JOIN identity.users u ON u.id = s.owner_user_id WHERE u.email = $1)`,
      [email, status],
    );

  beforeAll(async () => {
    pool = createPool(url);
    db = createDb(pool);
    app = createApp({
      config: loadConfig({ NODE_ENV: 'test' }),
      pool,
      rateLimits: { auth: { limit: 1000 } },
    });
    const reg = await request(app)
      .post('/api/v1/auth/register')
      .send({ email, password: 'clave-segura-123', fullName: 'Lock Test', acceptTerms: true });
    const conv = await request(app)
      .post('/api/v1/seller/convert')
      .set({ Authorization: `Bearer ${reg.body.accessToken}` })
      .send({ legalName: 'Lock SAS', tradeName: 'Lock Store' });
    token = conv.body.accessToken;
  });

  afterAll(async () => {
    await db.query(
      "DELETE FROM stores.stores WHERE owner_user_id IN (SELECT id FROM identity.users WHERE email LIKE 'locktest-%@demo.test')",
    );
    await db.query("DELETE FROM identity.users WHERE email LIKE 'locktest-%@demo.test'");
    await pool.end();
  });

  it('sin verificación enviada se pueden cambiar la razón social y el NIT', async () => {
    const res = await patch({ legalName: 'Lock Nueva SAS', nit: '900123456-7' });
    expect(res.status).toBe(200);
    expect(res.body.store).toMatchObject({ legalName: 'Lock Nueva SAS', nit: '900123456-7' });
  });

  it.each(['pending_review', 'approved', 'suspended'])(
    'en %s la API los bloquea con 409 STORE_FIELDS_LOCKED',
    async (status) => {
      if (status === 'approved') await pool.query(buildApproveStoreSql(`'${email}'`));
      else await setStatus(status);

      const legal = await patch({ legalName: 'Otro Nombre SAS' });
      expect(legal.status).toBe(409);
      expect(legal.body.code).toBe('STORE_FIELDS_LOCKED');
      const nit = await patch({ nit: '800111222-3' });
      expect(nit.status).toBe(409);
      expect(nit.body.code).toBe('STORE_FIELDS_LOCKED');

      // el resto del perfil sí se edita, y repetir el mismo valor no cuenta como cambio
      const ok = await patch({ city: 'Medellín', legalName: 'Lock Nueva SAS', nit: '900123456-7' });
      expect(ok.status).toBe(200);
      expect(ok.body.store.city).toBe('Medellín');
      // y nada cambió en la base
      const { rows } = await db.query(
        `SELECT legal_name, nit FROM stores.stores s JOIN identity.users u ON u.id = s.owner_user_id WHERE u.email = $1`,
        [email],
      );
      expect(rows[0]).toEqual({ legalName: 'Lock Nueva SAS', nit: '900123456-7' });
    },
  );

  it.each(['correction_requested', 'rejected'])(
    'en %s se pueden corregir otra vez',
    async (status) => {
      await db.query(
        'UPDATE stores.stores SET is_verified = false WHERE owner_user_id IN (SELECT id FROM identity.users WHERE email = $1)',
        [email],
      );
      await setStatus(status);
      const res = await patch({ legalName: `Lock ${status} SAS`, nit: '700555666-1' });
      expect(res.status).toBe(200);
      expect(res.body.store.legalName).toBe(`Lock ${status} SAS`);
    },
  );
});
