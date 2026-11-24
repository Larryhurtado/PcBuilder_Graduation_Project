import cookieParser from 'cookie-parser';
import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createAuthMiddleware } from '../../http/auth.js';
import { errorHandler, notFoundHandler } from '../../http/error-handler.js';
import { requestId } from '../../http/request-id.js';
import { AppError } from '../../kernel/errors.js';
import { createIdentityRouter } from './routes.js';

const USER = { id: 'u1', email: 'ana@correo.co', fullName: 'Ana', role: 'buyer' };
const session = (extra = {}) => ({
  accessToken: 'jwt',
  expiresIn: 900,
  user: USER,
  refreshToken: 'refresco-1',
  ...extra,
});

function setup({
  rateLimitOptions,
  secureCookie,
  loginRateLimitOptions,
  refreshRateLimitOptions,
} = {}) {
  const service = {
    register: vi.fn(async () => session()),
    login: vi.fn(async () => session()),
    refresh: vi.fn(async () => session({ refreshToken: 'refresco-2' })),
    logout: vi.fn(async () => {}),
    getMe: vi.fn(async () => USER),
  };
  const { requireAuth } = createAuthMiddleware((t) => {
    if (t !== 'bueno') throw new AppError('UNAUTHENTICATED');
    return { userId: 'u1', role: 'buyer' };
  });
  const app = express();
  app.use(requestId);
  app.use(express.json());
  app.use(cookieParser());
  app.use(
    '/api/v1',
    createIdentityRouter({
      service,
      requireAuth,
      rateLimitOptions,
      secureCookie,
      loginRateLimitOptions,
      refreshRateLimitOptions,
    }),
  );
  app.use(notFoundHandler);
  app.use(errorHandler);
  return { app, service };
}

const valid = {
  email: 'ANA@Correo.co ',
  password: 'clave1234',
  fullName: 'Ana Pérez',
  acceptTerms: true,
};
const cookieOf = (res) =>
  (res.headers['set-cookie'] ?? []).find((c) => c.startsWith('refresh_token='));

describe('POST /auth/register', () => {
  it('201: devuelve el token de acceso y el usuario, y el de refresco solo en cookie HttpOnly', async () => {
    const { app, service } = setup();
    const res = await request(app).post('/api/v1/auth/register').send(valid);
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ accessToken: 'jwt', expiresIn: 900, user: USER });
    expect(JSON.stringify(res.body)).not.toContain('refresco-1');
    const cookie = cookieOf(res);
    expect(cookie).toContain('refresco-1');
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).toContain('Path=/api/v1/auth');
    expect(cookie).toMatch(/Max-Age=604800/);
    expect(cookie).not.toMatch(/Secure/i);
    // el correo llega normalizado al servicio
    expect(service.register.mock.calls[0][0].email).toBe('ana@correo.co');
  });

  it('en producción la cookie es Secure', async () => {
    const { app } = setup({ secureCookie: true });
    const res = await request(app).post('/api/v1/auth/register').send(valid);
    expect(cookieOf(res)).toMatch(/Secure/i);
  });

  it.each([
    ['sin aceptar el tratamiento de datos', { acceptTerms: false }],
    ['sin el campo acceptTerms', { acceptTerms: undefined }],
    ['clave corta', { password: 'a1' }],
    ['clave sin número', { password: 'solo-letras' }],
    ['clave sin letra', { password: '12345678' }],
    ['correo inválido', { email: 'no-es-correo' }],
    ['nombre muy corto', { fullName: 'A' }],
    ['rol enviado por el cliente', { role: 'admin' }],
  ])('422: %s', async (_n, patch) => {
    const { app, service } = setup();
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ ...valid, ...patch });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(service.register).not.toHaveBeenCalled();
  });

  it('correo repetido: 409 EMAIL_TAKEN y no deja cookie', async () => {
    const { app, service } = setup();
    service.register.mockRejectedValueOnce(new AppError('EMAIL_TAKEN'));
    const res = await request(app).post('/api/v1/auth/register').send(valid);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('EMAIL_TAKEN');
    expect(cookieOf(res)).toBeUndefined();
  });
});

describe('POST /auth/login', () => {
  it('200 con sesión y cookie', async () => {
    const { app, service } = setup();
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'ana@correo.co', password: 'cualquiera' });
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBe('jwt');
    expect(cookieOf(res)).toContain('refresco-1');
    expect(service.login).toHaveBeenCalledWith({ email: 'ana@correo.co', password: 'cualquiera' });
  });

  it('credenciales incorrectas: 401 INVALID_CREDENTIALS', async () => {
    const { app, service } = setup();
    service.login.mockRejectedValueOnce(new AppError('INVALID_CREDENTIALS'));
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'ana@correo.co', password: 'x' });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('cuerpo incompleto: 422', async () => {
    const { app } = setup();
    expect(
      (await request(app).post('/api/v1/auth/login').send({ email: 'ana@correo.co' })).status,
    ).toBe(422);
  });

  it('el límite de registros responde 429 RATE_LIMITED', async () => {
    const { app } = setup({ rateLimitOptions: { limit: 2 } });
    const go = () => request(app).post('/api/v1/auth/register').send(valid);
    expect((await go()).status).toBe(201);
    expect((await go()).status).toBe(201);
    const limited = await go();
    expect(limited.status).toBe(429);
    expect(limited.body.code).toBe('RATE_LIMITED');
  });
});

describe('POST /auth/refresh', () => {
  it('lee la cookie, entrega sesión nueva y rota la cookie', async () => {
    const { app, service } = setup();
    const res = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', 'refresh_token=refresco-1');
    expect(res.status).toBe(200);
    expect(service.refresh).toHaveBeenCalledWith('refresco-1');
    expect(cookieOf(res)).toContain('refresco-2');
  });

  it('con cookie inválida: 401 y se borra la cookie', async () => {
    const { app, service } = setup();
    service.refresh.mockRejectedValueOnce(new AppError('UNAUTHENTICATED'));
    const res = await request(app).post('/api/v1/auth/refresh').set('Cookie', 'refresh_token=mala');
    expect(res.status).toBe(401);
    expect(cookieOf(res)).toMatch(/refresh_token=;/);
  });

  it('sin cookie el servicio recibe undefined', async () => {
    const { app, service } = setup();
    await request(app).post('/api/v1/auth/refresh');
    expect(service.refresh).toHaveBeenCalledWith(undefined);
  });
});

describe('POST /auth/logout', () => {
  it('204, revoca el token y borra la cookie', async () => {
    const { app, service } = setup();
    const res = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', 'refresh_token=refresco-1');
    expect(res.status).toBe(204);
    expect(service.logout).toHaveBeenCalledWith('refresco-1');
    expect(cookieOf(res)).toMatch(/refresh_token=;/);
  });

  it('sin sesión también responde 204', async () => {
    const { app } = setup();
    expect((await request(app).post('/api/v1/auth/logout')).status).toBe(204);
  });
});

describe('GET /me', () => {
  it('con token válido devuelve el usuario', async () => {
    const { app, service } = setup();
    const res = await request(app).get('/api/v1/me').set('Authorization', 'Bearer bueno');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ user: USER });
    expect(service.getMe).toHaveBeenCalledWith('u1');
  });

  it('sin token: 401', async () => {
    const { app } = setup();
    expect((await request(app).get('/api/v1/me')).status).toBe(401);
  });
});

describe('límites de login y refresh', () => {
  const credentials = (email) => ({ email, password: 'clave1234' });
  const wrong = () => new AppError('INVALID_CREDENTIALS');

  it('login: solo cuentan los intentos fallidos; iniciar sesión bien no gasta cupo', async () => {
    const { app } = setup({ loginRateLimitOptions: { ipLimit: 2, emailLimit: 2 } });
    for (let i = 0; i < 6; i++) {
      expect(
        (await request(app).post('/api/v1/auth/login').send(credentials('a@b.co'))).status,
      ).toBe(200);
    }
  });

  it('login: tras fallar el máximo con un correo se bloquea ese correo, no los demás', async () => {
    const { app, service } = setup({ loginRateLimitOptions: { ipLimit: 50 } });
    service.login.mockRejectedValue(wrong());
    const go = (email) => request(app).post('/api/v1/auth/login').send(credentials(email));
    for (let i = 0; i < 10; i++) expect((await go('Ana@Correo.co')).status).toBe(401);
    const blocked = await go(' ana@correo.co'); // mismo correo con otro formato
    expect(blocked.status).toBe(429);
    expect(blocked.body.code).toBe('RATE_LIMITED');
    expect((await go('otra@persona.co')).status).toBe(401);
  });

  it('login: el límite por IP se agota con fallos de correos distintos', async () => {
    const { app, service } = setup({ loginRateLimitOptions: { ipLimit: 3 } });
    service.login.mockRejectedValue(wrong());
    const go = (n) =>
      request(app)
        .post('/api/v1/auth/login')
        .send(credentials(`u${n}@b.co`));
    for (let i = 0; i < 3; i++) expect((await go(i)).status).toBe(401);
    expect((await go(9)).status).toBe(429);
  });

  it('refresh: restaurar la sesión muchas veces nunca se bloquea, ni sin cookie', async () => {
    const { app, service } = setup({ refreshRateLimitOptions: { limit: 2 } });
    for (let i = 0; i < 30; i++) {
      const ok = await request(app).post('/api/v1/auth/refresh').set('Cookie', 'refresh_token=abc');
      expect(ok.status).toBe(200);
    }
    service.refresh.mockRejectedValue(new AppError('UNAUTHENTICATED'));
    for (let i = 0; i < 30; i++) {
      expect((await request(app).post('/api/v1/auth/refresh')).status).toBe(401);
    }
  });

  it('refresh: los intentos con cookie inválida sí se frenan, y el 429 no borra la cookie', async () => {
    const { app, service } = setup({ refreshRateLimitOptions: { limit: 2 } });
    service.refresh.mockRejectedValue(new AppError('UNAUTHENTICATED'));
    const go = () => request(app).post('/api/v1/auth/refresh').set('Cookie', 'refresh_token=mala');
    expect((await go()).status).toBe(401);
    expect((await go()).status).toBe(401);
    const limited = await go();
    expect(limited.status).toBe(429);
    expect(cookieOf(limited)).toBeUndefined(); // no se pide borrar la cookie
  });
});
