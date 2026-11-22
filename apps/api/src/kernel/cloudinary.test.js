import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { createCloudinaryStorage, signParams } from './cloudinary.js';

const CREDENTIALS = {
  cloudName: 'demo-nube',
  apiKey: '123456789012345',
  apiSecret: 'secreto-super-privado',
};
const NOW = Date.UTC(2026, 10, 22, 12, 0, 0); // 22 de noviembre de 2026
const TIMESTAMP = Math.floor(NOW / 1000);
const KEY = 'offers/11111111-1111-4111-8111-111111111111/0b7e7c0e-3f5e-4c43-a6a3-1c3b7f0a9d11.png';
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

function setup(fetchImpl) {
  const fetchMock = vi.fn(fetchImpl ?? (async () => json({ public_id: 'x' })));
  return {
    fetchMock,
    storage: createCloudinaryStorage({ ...CREDENTIALS, fetchImpl: fetchMock, now: () => NOW }),
  };
}

describe('signParams', () => {
  it('es el SHA-1 de los parámetros ordenados por nombre más el secreto', () => {
    const expected = createHash('sha1')
      .update('overwrite=true&public_id=carpeta/foto&timestamp=1700000000clave')
      .digest('hex');
    expect(
      signParams({ timestamp: 1700000000, public_id: 'carpeta/foto', overwrite: 'true' }, 'clave'),
    ).toBe(expected);
  });

  it('ignora los parámetros vacíos y cambia con cualquier dato o con el secreto', () => {
    const base = signParams({ public_id: 'a', timestamp: 1 }, 's');
    expect(signParams({ public_id: 'a', timestamp: 1, extra: '' }, 's')).toBe(base);
    expect(signParams({ public_id: 'b', timestamp: 1 }, 's')).not.toBe(base);
    expect(signParams({ public_id: 'a', timestamp: 2 }, 's')).not.toBe(base);
    expect(signParams({ public_id: 'a', timestamp: 1 }, 'otro')).not.toBe(base);
    expect(base).toMatch(/^[0-9a-f]{40}$/);
  });
});

describe('createCloudinaryStorage', () => {
  it('url: dirección del CDN con formato y calidad automáticos; no hay carpeta local', () => {
    const { storage } = setup();
    expect(storage.url(KEY)).toBe(
      `https://res.cloudinary.com/demo-nube/image/upload/f_auto,q_auto/${KEY}`,
    );
    expect(storage.root).toBeUndefined();
  });

  it('put: sube la foto firmada, con el public_id sin extensión y sin enviar el secreto', async () => {
    const { storage, fetchMock } = setup();
    await storage.put(KEY, PNG);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.cloudinary.com/v1_1/demo-nube/image/upload');
    expect(init.method).toBe('POST');
    const form = init.body;
    const publicId = KEY.slice(0, KEY.lastIndexOf('.'));
    expect(form.get('public_id')).toBe(publicId);
    expect(form.get('overwrite')).toBe('true');
    expect(form.get('timestamp')).toBe(String(TIMESTAMP));
    expect(form.get('api_key')).toBe(CREDENTIALS.apiKey);
    expect(form.get('signature')).toBe(
      signParams(
        { overwrite: 'true', public_id: publicId, timestamp: TIMESTAMP },
        CREDENTIALS.apiSecret,
      ),
    );
    const file = form.get('file');
    expect(file.type).toBe('image/png');
    expect(Buffer.from(await file.arrayBuffer())).toEqual(PNG);
    // el secreto nunca viaja: solo la firma
    expect(
      [...form.values()].some((v) => typeof v === 'string' && v.includes(CREDENTIALS.apiSecret)),
    ).toBe(false);
  });

  it('put con un JPG manda image/jpeg', async () => {
    const { storage, fetchMock } = setup();
    await storage.put('offers/s/a.jpg', Buffer.from([0xff, 0xd8, 0xff]));
    expect(fetchMock.mock.calls[0][1].body.get('file').type).toBe('image/jpeg');
  });

  it('put: un error de Cloudinary lanza con el mensaje y sin filtrar credenciales', async () => {
    const { storage } = setup(async () => json({ error: { message: 'Invalid Signature' } }, 401));
    const error = await storage.put(KEY, PNG).catch((e) => e);
    expect(error.message).toBe('Cloudinary respondió 401: Invalid Signature');
    expect(error.message).not.toContain(CREDENTIALS.apiSecret);
  });

  it('exists: HEAD a la dirección pública; 200 = existe, 404 o caída de red = no', async () => {
    const found = setup(async () => ({ ok: true, status: 200 }));
    expect(await found.storage.exists(KEY)).toBe(true);
    expect(found.fetchMock.mock.calls[0][0]).toBe(
      `https://res.cloudinary.com/demo-nube/image/upload/${KEY}`,
    );
    expect(found.fetchMock.mock.calls[0][1].method).toBe('HEAD');

    expect(await setup(async () => ({ ok: false, status: 404 })).storage.exists(KEY)).toBe(false);
    expect(
      await setup(async () => {
        throw new Error('sin red');
      }).storage.exists(KEY),
    ).toBe(false);
  });

  it('remove: llama a destroy con el public_id firmado', async () => {
    const { storage, fetchMock } = setup();
    await storage.remove(KEY);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.cloudinary.com/v1_1/demo-nube/image/destroy');
    const publicId = KEY.slice(0, KEY.lastIndexOf('.'));
    expect(init.body.get('public_id')).toBe(publicId);
    expect(init.body.get('signature')).toBe(
      signParams({ public_id: publicId, timestamp: TIMESTAMP }, CREDENTIALS.apiSecret),
    );
  });

  it('read: descarga los bytes y falla si el CDN no responde 200', async () => {
    const ok = setup(async () => ({
      ok: true,
      status: 200,
      arrayBuffer: async () => PNG.buffer.slice(PNG.byteOffset, PNG.byteOffset + PNG.length),
    }));
    expect(Buffer.compare(await ok.storage.read(KEY), PNG)).toBe(0);
    await expect(setup(async () => ({ ok: false, status: 404 })).storage.read(KEY)).rejects.toThrow(
      /404/,
    );
  });

  it('rechaza claves que se salen del formato (nunca llegan a Cloudinary)', async () => {
    const { storage, fetchMock } = setup();
    for (const bad of ['../x.png', 'Mayusculas/a.png', 'con espacio.png', '/abs.png', '']) {
      await expect(storage.put(bad, PNG), bad).rejects.toThrow(/no válida/);
      await expect(storage.exists(bad), bad).rejects.toThrow(/no válida/);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
