import { describe, expect, it, vi } from 'vitest';
import { defaultEmail } from './adapters.js';
import { loadConfig } from './config.js';
import { createSmtpEmail } from './smtp.js';

const gmail = {
  SMTP_HOST: 'smtp.gmail.com',
  SMTP_USER: 'erick@gmail.com',
  SMTP_PASS: 'abcd efgh ijkl mnop',
};

describe('createSmtpEmail', () => {
  const options = { host: 'smtp.x.co', user: 'u@x.co', pass: 'p', fromEmail: 'u@x.co' };

  it('envía con el remitente configurado y solo texto', async () => {
    const transport = { sendMail: vi.fn(async () => ({})), verify: vi.fn() };
    const email = createSmtpEmail({ ...options, fromName: 'Mi Tienda', transport });
    await email.send({ to: 'a@b.co', subject: 'Hola', text: 'Cuerpo' });
    expect(transport.sendMail).toHaveBeenCalledWith({
      from: { name: 'Mi Tienda', address: 'u@x.co' },
      to: 'a@b.co',
      subject: 'Hola',
      text: 'Cuerpo',
    });
  });

  it('si el servidor falla, el error se propaga (el servicio lo registra sin romper la petición)', async () => {
    const transport = {
      sendMail: vi.fn(async () => {
        throw new Error('535 credenciales rechazadas');
      }),
      verify: vi.fn(),
    };
    const email = createSmtpEmail({ ...options, transport });
    await expect(email.send({ to: 'a@b.co', subject: 's', text: 't' })).rejects.toThrow(/535/);
  });

  it('verify() delega en el transporte', async () => {
    const transport = { sendMail: vi.fn(), verify: vi.fn(async () => true) };
    await createSmtpEmail({ ...options, transport }).verify();
    expect(transport.verify).toHaveBeenCalledTimes(1);
  });
});

describe('configuración SMTP', () => {
  it('exige host, usuario y clave juntos, y un remitente (o un usuario que sea correo)', () => {
    expect(() => loadConfig({ SMTP_HOST: 'smtp.gmail.com' })).toThrow(/SMTP_HOST, SMTP_USER/);
    expect(() => loadConfig({ SMTP_HOST: 'h', SMTP_USER: 'usuario', SMTP_PASS: 'p' })).toThrow(
      /MAIL_FROM_EMAIL/,
    );
    const config = loadConfig(gmail);
    expect(config.SMTP_PORT).toBe(465);
    expect(loadConfig({ ...gmail, SMTP_PORT: '587', MAIL_FROM_EMAIL: 'otro@x.co' }).SMTP_PORT).toBe(
      587,
    );
    expect(loadConfig({}).SMTP_HOST).toBeUndefined();
  });

  it('con SMTP_HOST el correo sale por SMTP (gana a Brevo) y sin nada se imprime/guarda', () => {
    const smtp = defaultEmail(
      loadConfig({ NODE_ENV: 'test', ...gmail, BREVO_API_KEY: 'k', MAIL_FROM_EMAIL: 'a@b.co' }),
    );
    expect(typeof smtp.verify).toBe('function'); // solo el adaptador SMTP lo tiene
    expect(defaultEmail(loadConfig({ NODE_ENV: 'test' })).sent).toEqual([]);
  });
});
