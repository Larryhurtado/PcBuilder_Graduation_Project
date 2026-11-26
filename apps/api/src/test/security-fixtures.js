// Cuentas y datos para las pruebas de seguridad contra la base real. Todo se crea con el prefijo
// que recibe `createWorld` y se borra con `destroy()`.
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { buildApproveStoreSql } from '../../../../tools/db-lib.mjs';
import { createApp } from '../app.js';
import { loadConfig } from '../kernel/config.js';
import { createDb, createPool } from '../kernel/db.js';
import { createMemoryStorage } from './memory-storage.js';

export const JWT_SECRET = 'secreto-solo-para-pruebas-de-seguridad-1234567890';
export const PASSWORD = 'clave-segura-123';
const HIGH = { limit: 100000 };

export async function createWorld(prefix) {
  const stamp = Date.now();
  const pool = createPool(process.env.DATABASE_URL);
  const db = createDb(pool);
  const storage = createMemoryStorage();
  const app = createApp({
    config: loadConfig({ NODE_ENV: 'test', JWT_SECRET }),
    pool,
    storage,
    rateLimits: { auth: HIGH, forgot: HIGH, login: { ipLimit: 100000, emailLimit: 100000 } },
  });
  const api = (path) => `/api/v1${path}`;
  const ids = [];

  async function register(label) {
    const email = `${prefix}-${label}-${stamp}@demo.test`;
    const res = await request(app)
      .post(api('/auth/register'))
      .send({ email, password: PASSWORD, fullName: `Prueba ${label}`, acceptTerms: true });
    if (res.status !== 201) throw new Error(`registro ${label}: ${res.status}`);
    ids.push(res.body.user.id);
    return {
      email,
      id: res.body.user.id,
      token: res.body.accessToken,
      cookie: res.headers['set-cookie'][0].split(';')[0],
    };
  }

  async function seller(label) {
    const user = await register(label);
    const res = await request(app)
      .post(api('/seller/convert'))
      .set('Authorization', `Bearer ${user.token}`)
      .send({ legalName: `${prefix} ${label} SAS`, tradeName: `${prefix} ${label}` });
    if (res.status >= 300) throw new Error(`convertir ${label}: ${res.status}`);
    await pool.query(buildApproveStoreSql(`'${user.email}'`));
    return { ...user, token: res.body.accessToken, storeId: res.body.store.id };
  }

  async function admin(label) {
    const user = await register(label);
    await db.query("UPDATE identity.users SET role = 'admin' WHERE id = $1", [user.id]);
    const res = await request(app)
      .post(api('/auth/login'))
      .send({ email: user.email, password: PASSWORD });
    return { ...user, token: res.body.accessToken };
  }

  async function destroy() {
    const owners = `(SELECT id FROM identity.users WHERE email LIKE '${prefix}-%@demo.test')`;
    const stores = `(SELECT id FROM stores.stores WHERE owner_user_id IN ${owners})`;
    await db.query(`DELETE FROM offers.offers WHERE store_id IN ${stores}`);
    await db.query(`DELETE FROM builds.builds WHERE user_id IN ${owners}`);
    await db.query(`DELETE FROM builds.builds WHERE name LIKE '${prefix}%'`);
    await db.query(`DELETE FROM verification.requests WHERE store_id IN ${stores}`);
    await db.query(`DELETE FROM stores.stores WHERE owner_user_id IN ${owners}`);
    await db.query(`DELETE FROM identity.users WHERE email LIKE '${prefix}-%@demo.test'`);
    // Las cuentas que una prueba elimina quedan anonimizadas (cambia el correo): se borran por id
    await db.query('DELETE FROM identity.users WHERE id = ANY($1::uuid[])', [ids]);
    await pool.end();
  }

  /** Token con la firma correcta pero ya vencido. */
  const expiredToken = (userId, role) =>
    jwt.sign({ role, exp: Math.floor(Date.now() / 1000) - 60 }, JWT_SECRET, { subject: userId });

  return { app, pool, db, storage, api, register, seller, admin, destroy, expiredToken, stamp };
}
