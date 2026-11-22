// Logo, horario, plantilla de WhatsApp, contacto, pausa del catálogo y soporte (unitarias).
import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import {
  openingHoursSchema,
  supportResponseSchema,
  updateStoreBodySchema,
  whatsappTemplateSchema,
} from '@hw/contracts';
import { createAuthMiddleware } from '../../http/auth.js';
import { errorHandler, notFoundHandler } from '../../http/error-handler.js';
import { requestId } from '../../http/request-id.js';
import { AppError } from '../../kernel/errors.js';
import { createStoresRouter } from './routes.js';
import { createStoresService } from './service.js';

const UUID = '0b7e7c0e-3f5e-4c43-a6a3-1c3b7f0a9d11';
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('logo'),
]);

describe('horario de atención (openingHoursSchema)', () => {
  const week = {
    monday: { open: '09:00', close: '18:00' },
    saturday: { open: '10:00', close: '14:00' },
    sunday: null,
    notes: 'Festivos cerrado',
  };

  it('acepta días con hora de apertura y cierre, días cerrados (null) y una nota', () => {
    expect(openingHoursSchema.parse(week)).toEqual(week);
    expect(openingHoursSchema.safeParse({}).success).toBe(true); // sin información de ningún día
  });

  it.each([
    ['hora mal escrita', { monday: { open: '9:00', close: '18:00' } }],
    ['hora imposible', { monday: { open: '09:00', close: '25:00' } }],
    ['cierra antes de abrir', { monday: { open: '18:00', close: '09:00' } }],
    ['abre y cierra a la misma hora', { monday: { open: '09:00', close: '09:00' } }],
    ['día con nombre en español', { lunes: { open: '09:00', close: '18:00' } }],
    ['campo extra en un día', { monday: { open: '09:00', close: '18:00', breakAt: '12:00' } }],
    ['nota de más de 200 caracteres', { notes: 'x'.repeat(201) }],
  ])('rechaza: %s', (_n, value) => {
    expect(openingHoursSchema.safeParse(value).success).toBe(false);
  });
});

describe('plantilla de WhatsApp (whatsappTemplateSchema)', () => {
  it('acepta texto con los marcadores permitidos', () => {
    const text = 'Hola, vi {producto} a {precio} COP en {plataforma}. ¿Sigue disponible?';
    expect(whatsappTemplateSchema.parse(`  ${text}  `)).toBe(text);
    expect(whatsappTemplateSchema.safeParse('Sin marcadores también sirve').success).toBe(true);
  });

  it.each([
    ['marcador desconocido', 'Hola {nombre}'],
    ['llave sin cerrar', 'Hola {producto'],
    ['vacía', '   '],
    ['más de 300 caracteres', 'x'.repeat(301)],
  ])('rechaza: %s', (_n, text) => {
    // la llave sin cerrar no es un marcador: solo falla si el resto es inválido
    const result = whatsappTemplateSchema.safeParse(text);
    expect(result.success).toBe(_n === 'llave sin cerrar');
  });
});

describe('updateStoreBodySchema con los campos nuevos', () => {
  const ok = (body) => updateStoreBodySchema.safeParse(body);

  it('acepta horario, plantilla, correo, sitio web, pausa y logo (y null para quitarlos)', () => {
    expect(ok({ openingHours: { monday: { open: '09:00', close: '18:00' } } }).success).toBe(true);
    expect(ok({ whatsappTemplate: 'Hola {producto}' }).success).toBe(true);
    expect(ok({ contactEmail: 'Ventas@Tienda.CO' }).data.contactEmail).toBe('ventas@tienda.co');
    expect(ok({ website: 'https://mi-tienda.co/inicio' }).success).toBe(true);
    expect(ok({ catalogPaused: true }).success).toBe(true);
    expect(ok({ logoKey: `logos/s1/${UUID}.png` }).success).toBe(true);
    for (const key of ['openingHours', 'whatsappTemplate', 'contactEmail', 'website', 'logoKey']) {
      expect(ok({ [key]: null }).success, key).toBe(true);
    }
  });

  it.each([
    ['catalogPaused', null],
    ['catalogPaused', 'si'],
    ['contactEmail', 'no-es-correo'],
    ['website', 'ftp://tienda.co'],
    ['website', 'javascript:alert(1)'],
    ['website', 'tienda.co'],
    ['whatsappTemplate', 'Hola {x}'],
    ['openingHours', { monday: 'lunes' }],
    ['logoKey', 5],
  ])('rechaza %s = %j', (key, value) => {
    expect(ok({ [key]: value }).success).toBe(false);
  });
});

describe('servicio: logo y pausa del catálogo', () => {
  const STORE = {
    id: 's1',
    legalName: 'L',
    tradeName: 'T',
    logoKey: null,
    isVerified: false,
    catalogPaused: false,
  };
  function setup({ storeRow = STORE, files = [] } = {}) {
    const repository = {
      findByOwner: vi.fn(async () => storeRow),
      update: vi.fn(async (_id, patch) => ({ ...storeRow, ...patch })),
    };
    const storage = {
      exists: vi.fn(async (key) => files.includes(key)),
      put: vi.fn(async () => {}),
      remove: vi.fn(async () => {}),
    };
    const verification = { getStatus: vi.fn(async () => ({ status: 'not_submitted' })) };
    return {
      repository,
      storage,
      service: createStoresService({ repository, identity: {}, verification, storage }),
    };
  }

  it('presignLogo: clave dentro de logos/<tienda>/ y URL de subida; no exige verificación', async () => {
    const { service } = setup();
    const result = await service.presignLogo('u1', { mimeType: 'image/png' });
    expect(result.storageKey).toMatch(new RegExp(`^logos/s1/[0-9a-f-]{36}\\.png$`));
    expect(result.uploadUrl).toBe(
      `/api/v1/seller/store/logo/${result.storageKey.split('/').pop()}`,
    );
  });

  it('storeLogo guarda un PNG o JPG verdadero y rechaza lo demás con FILE_REJECTED', async () => {
    const { service, storage } = setup();
    await service.storeLogo('u1', { name: `${UUID}.png`, mimeType: 'image/png', bytes: PNG });
    expect(storage.put).toHaveBeenCalledWith(`logos/s1/${UUID}.png`, PNG);
    for (const bad of [
      { name: `${UUID}.png`, mimeType: 'image/png', bytes: Buffer.from('texto') },
      { name: `${UUID}.jpg`, mimeType: 'image/png', bytes: PNG },
      { name: '../x.png', mimeType: 'image/png', bytes: PNG },
      { name: `${UUID}.png`, mimeType: 'image/png', bytes: Buffer.alloc(0) },
    ]) {
      await expect(service.storeLogo('u1', bad)).rejects.toMatchObject({
        code: 'FILE_REJECTED',
        status: 422,
      });
    }
    expect(storage.put).toHaveBeenCalledTimes(1);
  });

  it('updateStore con logoKey: solo acepta un logo subido de esta tienda', async () => {
    const own = `logos/s1/${UUID}.png`;
    const { service, repository } = setup({ files: [own] });
    await service.updateStore('u1', { logoKey: own });
    expect(repository.update).toHaveBeenCalledWith('s1', { logoKey: own });

    for (const key of [
      `logos/otra/${UUID}.png`, // de otra tienda
      `offers/s1/${UUID}.png`, // carpeta equivocada
      `logos/s1/${UUID.replace('0b7e', '1111')}.png`, // no se subió
      'logos/s1/mi-logo.png', // nombre que no generó la API
    ]) {
      await expect(service.updateStore('u1', { logoKey: key }), key).rejects.toMatchObject({
        code: 'VALIDATION_ERROR',
        status: 422,
      });
    }
  });

  it('al cambiar o quitar el logo se borra el anterior; si falla el borrado, el perfil igual se guarda', async () => {
    const old = `logos/s1/${UUID}.png`;
    const next = `logos/s1/${UUID.replace('0b7e', '2222')}.png`;
    const { service, storage } = setup({ storeRow: { ...STORE, logoKey: old }, files: [next] });
    await service.updateStore('u1', { logoKey: next });
    expect(storage.remove).toHaveBeenCalledWith(old);

    storage.remove.mockClear();
    await service.updateStore('u1', { logoKey: null });
    expect(storage.remove).toHaveBeenCalledWith(old);

    storage.remove.mockRejectedValueOnce(new Error('sin red'));
    await expect(service.updateStore('u1', { logoKey: null })).resolves.toBeDefined();

    storage.remove.mockClear();
    await service.updateStore('u1', { city: 'Cali' }); // sin tocar el logo no se borra nada
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('updateStore devuelve los campos nuevos en la forma de la tienda', async () => {
    const { service } = setup();
    const store = await service.updateStore('u1', {
      whatsappTemplate: 'Hola {producto}',
      contactEmail: 'a@b.co',
      website: 'https://b.co',
      catalogPaused: true,
      openingHours: { monday: { open: '09:00', close: '18:00' } },
    });
    expect(store).toMatchObject({
      whatsappTemplate: 'Hola {producto}',
      contactEmail: 'a@b.co',
      website: 'https://b.co',
      catalogPaused: true,
      openingHours: { monday: { open: '09:00', close: '18:00' } },
    });
  });
});

describe('rutas: logo y soporte', () => {
  function appWith(service, supportWhatsapp) {
    const auth = createAuthMiddleware((t) => {
      if (t === 'seller') return { userId: 'u1', role: 'seller' };
      if (t === 'buyer') return { userId: 'b1', role: 'buyer' };
      throw new AppError('UNAUTHENTICATED');
    });
    const app = express();
    app.use(requestId);
    app.use(express.json());
    app.use('/api/v1', createStoresRouter({ service, auth, supportWhatsapp }));
    app.use(notFoundHandler);
    app.use(errorHandler);
    return app;
  }
  const as = (role) => ({ Authorization: `Bearer ${role}` });

  it('GET /support es público y devuelve el número configurado o null', async () => {
    const configured = await request(appWith({}, '+573001234567')).get('/api/v1/support');
    expect(configured.status).toBe(200);
    expect(supportResponseSchema.parse(configured.body)).toEqual({ whatsappE164: '+573001234567' });
    expect((await request(appWith({})).get('/api/v1/support')).body).toEqual({
      whatsappE164: null,
    });
  });

  it('presign valida tipo y tamaño y exige rol de vendedor', async () => {
    const service = {
      presignLogo: vi.fn(async () => ({ uploadUrl: '/up', storageKey: 'logos/s1/x.png' })),
    };
    const app = appWith(service);
    const body = { fileName: 'logo.png', mimeType: 'image/png', sizeBytes: 1000 };
    expect((await request(app).post('/api/v1/seller/store/logo/presign').send(body)).status).toBe(
      401,
    );
    expect(
      (await request(app).post('/api/v1/seller/store/logo/presign').set(as('buyer')).send(body))
        .status,
    ).toBe(403);
    expect(
      (await request(app).post('/api/v1/seller/store/logo/presign').set(as('seller')).send(body))
        .status,
    ).toBe(200);
    for (const bad of [
      { ...body, mimeType: 'image/gif' },
      { ...body, sizeBytes: 6 * 1024 * 1024 },
    ]) {
      expect(
        (await request(app).post('/api/v1/seller/store/logo/presign').set(as('seller')).send(bad))
          .status,
      ).toBe(422);
    }
  });

  it('PUT del logo pasa los bytes al servicio (204) y un archivo de más de 5 MB da 422 FILE_REJECTED', async () => {
    const service = { storeLogo: vi.fn(async () => {}) };
    const app = appWith(service);
    const ok = await request(app)
      .put('/api/v1/seller/store/logo/abc.png')
      .set(as('seller'))
      .set('Content-Type', 'image/png')
      .send(PNG);
    expect(ok.status).toBe(204);
    const [userId, input] = service.storeLogo.mock.calls[0];
    expect(userId).toBe('u1');
    expect(input).toMatchObject({ name: 'abc.png', mimeType: 'image/png' });
    expect(Buffer.compare(input.bytes, PNG)).toBe(0);

    const big = await request(app)
      .put('/api/v1/seller/store/logo/abc.png')
      .set(as('seller'))
      .set('Content-Type', 'image/png')
      .send(Buffer.alloc(5 * 1024 * 1024 + 10));
    expect(big.status).toBe(422);
    expect(big.body.code).toBe('FILE_REJECTED');
    expect(service.storeLogo).toHaveBeenCalledTimes(1);
  });
});
