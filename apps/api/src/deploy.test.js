import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { loadConfig } from './kernel/config.js';

const production = {
  NODE_ENV: 'production',
  JWT_SECRET: 'x'.repeat(40),
  WEB_URL: 'https://pcbuilder.example',
};

describe('configuración de despliegue', () => {
  it('en producción son obligatorios JWT_SECRET y WEB_URL', () => {
    expect(() => loadConfig({ ...production, WEB_URL: '' })).toThrow(/WEB_URL/);
    expect(() => loadConfig({ ...production, JWT_SECRET: '' })).toThrow(/JWT_SECRET/);
    expect(loadConfig(production).WEB_URL).toBe('https://pcbuilder.example');
  });

  it('TRUST_PROXY está apagado por defecto y se aplica cuando se configura', () => {
    expect(createApp({ config: loadConfig({}) }).get('trust proxy')).toBe(false);
    const app = createApp({ config: loadConfig({ TRUST_PROXY: '1' }) });
    expect(app.get('trust proxy')).toBe(1);
    expect(() => loadConfig({ TRUST_PROXY: '-1' })).toThrow();
  });

  it('un error inesperado no expone detalles internos', async () => {
    const pool = {
      query: async () => {
        throw new Error('contraseña de la base: secreto en /ruta/interna');
      },
    };
    const res = await request(createApp({ config: loadConfig({ NODE_ENV: 'test' }), pool })).get(
      '/api/v1/offers',
    );
    expect(res.status).toBe(500);
    expect(res.body).toMatchObject({ code: 'INTERNAL_ERROR', details: null });
    expect(JSON.stringify(res.body)).not.toMatch(/secreto|ruta|stack/);
  });
});
