import { describe, expect, it, vi } from 'vitest';
import { createBrevoEmail } from './brevo.js';

const OPTIONS = {
  apiKey: 'xkeysib-secreta-123',
  fromEmail: 'avisos@mi-proyecto.co',
  fromName: 'PcBuilder',
};
const json = (body, status = 201) => ({ ok: status < 400, status, json: async () => body });

describe('createBrevoEmail', () => {
  it('envía el correo a la API de Brevo con la clave en el encabezado y el remitente configurado', async () => {
    const fetchImpl = vi.fn(async () => json({ messageId: '<1@brevo>' }));
    await createBrevoEmail({ ...OPTIONS, fetchImpl }).send({
      to: 'ana@correo.co',
      subject: 'Restablece tu contraseña',
      text: 'Hola Ana\nhttp://localhost:5173/restablecer?token=abc',
    });

    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init.method).toBe('POST');
    expect(init.headers['api-key']).toBe(OPTIONS.apiKey);
    expect(init.headers['content-type']).toBe('application/json');
    expect(JSON.parse(init.body)).toEqual({
      sender: { name: 'PcBuilder', email: 'avisos@mi-proyecto.co' },
      to: [{ email: 'ana@correo.co' }],
      subject: 'Restablece tu contraseña',
      textContent: 'Hola Ana\nhttp://localhost:5173/restablecer?token=abc',
    });
    // la clave va solo en el encabezado, no en el cuerpo
    expect(init.body).not.toContain(OPTIONS.apiKey);
  });

  it('usa "PcBuilder" como nombre de remitente por defecto', async () => {
    const fetchImpl = vi.fn(async () => json({}));
    await createBrevoEmail({ apiKey: 'k', fromEmail: 'a@b.co', fetchImpl }).send({
      to: 'x@y.co',
      subject: 's',
      text: 't',
    });
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body).sender.name).toBe('PcBuilder');
  });

  it('un error de Brevo lanza con el estado y el mensaje, sin la clave', async () => {
    const fetchImpl = vi.fn(async () =>
      json({ code: 'unauthorized', message: 'Key not found' }, 401),
    );
    const error = await createBrevoEmail({ ...OPTIONS, fetchImpl })
      .send({ to: 'x@y.co', subject: 's', text: 't' })
      .catch((e) => e);
    expect(error.message).toBe('Brevo respondió 401: Key not found');
    expect(error.message).not.toContain(OPTIONS.apiKey);
  });

  it('una respuesta de error sin JSON también lanza', async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: false,
      status: 502,
      json: async () => {
        throw new Error('no json');
      },
    }));
    await expect(
      createBrevoEmail({ ...OPTIONS, fetchImpl }).send({ to: 'x@y.co', subject: 's', text: 't' }),
    ).rejects.toThrow('Brevo respondió 502: sin detalle');
  });
});
