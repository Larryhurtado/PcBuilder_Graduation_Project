import { describe, expect, it, vi } from 'vitest';
import { defaultEmail, defaultStorage } from './adapters.js';
import { loadConfig } from './config.js';

const cloudinary = {
  CLOUDINARY_CLOUD_NAME: 'demo-nube',
  CLOUDINARY_API_KEY: '123456789012345',
  CLOUDINARY_API_SECRET: 'secreto',
};
const brevo = { BREVO_API_KEY: 'xkeysib-1', MAIL_FROM_EMAIL: 'avisos@mi-proyecto.co' };

describe('defaultStorage', () => {
  it('sin variables de Cloudinary guarda en disco y sirve /storage', () => {
    const storage = defaultStorage(loadConfig({ NODE_ENV: 'test' }));
    expect(storage.root).toEqual(expect.any(String));
    expect(storage.url('offers/a/b.png')).toBe('/storage/offers/a/b.png');
  });

  it('con las tres variables de Cloudinary usa su CDN (sin carpeta local)', () => {
    const storage = defaultStorage(loadConfig({ NODE_ENV: 'test', ...cloudinary }));
    expect(storage.root).toBeUndefined();
    expect(storage.url('offers/a/b.png')).toBe(
      'https://res.cloudinary.com/demo-nube/image/upload/f_auto,q_auto/offers/a/b.png',
    );
  });
});

describe('defaultEmail', () => {
  it('en pruebas guarda los mensajes en memoria', async () => {
    const email = defaultEmail(loadConfig({ NODE_ENV: 'test' }));
    await email.send({ to: 'a@b.co', subject: 's', text: 't' });
    expect(email.sent).toHaveLength(1);
  });

  it('en desarrollo sin Brevo imprime el mensaje en la consola de la API', async () => {
    const logger = { info: vi.fn() };
    await defaultEmail(loadConfig({ NODE_ENV: 'development' }), logger).send({
      to: 'a@b.co',
      subject: 'Asunto',
      text: 'enlace',
    });
    expect(logger.info.mock.calls[0][0]).toContain('Asunto: Asunto');
  });

  it('con BREVO_API_KEY usa Brevo (aunque sea en pruebas) y manda desde el remitente configurado', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue({ ok: true, status: 201, json: async () => ({}) });
    const email = defaultEmail(
      loadConfig({ NODE_ENV: 'test', ...brevo, MAIL_FROM_NAME: 'Mi Tienda' }),
    );
    expect(email.sent).toBeUndefined();
    await email.send({ to: 'a@b.co', subject: 's', text: 't' });
    const body = JSON.parse(fetchSpy.mock.calls[0][1].body);
    expect(body.sender).toEqual({ name: 'Mi Tienda', email: 'avisos@mi-proyecto.co' });
    fetchSpy.mockRestore();
  });
});

describe('configuración de Cloudinary y Brevo', () => {
  it('Cloudinary exige las tres variables juntas', () => {
    for (const missing of Object.keys(cloudinary)) {
      const partial = { ...cloudinary };
      delete partial[missing];
      expect(() => loadConfig(partial), missing).toThrow(/Cloudinary necesita/);
    }
    expect(loadConfig(cloudinary).CLOUDINARY_CLOUD_NAME).toBe('demo-nube');
    expect(loadConfig({}).CLOUDINARY_CLOUD_NAME).toBeUndefined();
  });

  it('Brevo exige un remitente con formato de correo', () => {
    expect(() => loadConfig({ BREVO_API_KEY: 'k' })).toThrow(/MAIL_FROM_EMAIL/);
    expect(() => loadConfig({ BREVO_API_KEY: 'k', MAIL_FROM_EMAIL: 'no-es-correo' })).toThrow();
    expect(loadConfig(brevo).MAIL_FROM_NAME).toBe('PcBuilder');
    expect(loadConfig({}).BREVO_API_KEY).toBeUndefined();
  });

  it('las variables vacías del .env ("CLAVE=") cuentan como no definidas', () => {
    const config = loadConfig({
      BREVO_API_KEY: '',
      MAIL_FROM_EMAIL: '',
      CLOUDINARY_CLOUD_NAME: '',
      CLOUDINARY_API_KEY: '',
      CLOUDINARY_API_SECRET: '',
      PORT: '',
    });
    expect(config.BREVO_API_KEY).toBeUndefined();
    expect(config.CLOUDINARY_CLOUD_NAME).toBeUndefined();
    expect(config.PORT).toBe(3000);
    // y no activan el servicio a medias: se usa disco y consola
    expect(defaultStorage(config).root).toEqual(expect.any(String));
  });
});
