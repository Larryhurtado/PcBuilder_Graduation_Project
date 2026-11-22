// La razón social y el NIT no se cambian mientras la verificación está en revisión, aprobada o suspendida.
import { describe, expect, it, vi } from 'vitest';
import { LOCKED_STATUSES, createStoresService } from './service.js';

const STORE = {
  id: 's1',
  legalName: 'Tecno SAS',
  tradeName: 'Tecno',
  nit: '900123456-7',
  city: 'Cali',
  isVerified: false,
};

function setup(status) {
  const repository = {
    findByOwner: vi.fn(async () => STORE),
    update: vi.fn(async (_id, patch) => ({ ...STORE, ...patch })),
  };
  const verification = { getStatus: vi.fn(async () => ({ status })) };
  return {
    repository,
    verification,
    service: createStoresService({ repository, identity: {}, verification }),
  };
}

describe('bloqueo de razón social y NIT durante la verificación', () => {
  it('los estados bloqueados son revisión, aprobada y suspendida', () => {
    expect(LOCKED_STATUSES).toEqual(['pending_review', 'approved', 'suspended']);
  });

  it.each(LOCKED_STATUSES)(
    'en %s cambiar la razón social o el NIT da 409 STORE_FIELDS_LOCKED',
    async (status) => {
      for (const patch of [
        { legalName: 'Otra SAS' },
        { nit: '800111222-3' },
        { legalName: 'Otra SAS', nit: '800111222-3' },
      ]) {
        const { service, repository } = setup(status);
        await expect(service.updateStore('u1', patch)).rejects.toMatchObject({
          code: 'STORE_FIELDS_LOCKED',
          status: 409,
        });
        expect(repository.update).not.toHaveBeenCalled();
      }
    },
  );

  it.each(['not_submitted', 'correction_requested', 'rejected'])(
    'en %s sí se pueden cambiar',
    async (status) => {
      const { service, repository } = setup(status);
      await service.updateStore('u1', { legalName: 'Otra SAS', nit: '800111222-3' });
      expect(repository.update).toHaveBeenCalledWith('s1', {
        legalName: 'Otra SAS',
        nit: '800111222-3',
      });
    },
  );

  it.each(LOCKED_STATUSES)('en %s el resto del perfil se edita normalmente', async (status) => {
    const { service, repository, verification } = setup(status);
    await service.updateStore('u1', {
      city: 'Bogotá',
      tradeName: 'Tecno Nuevo',
      description: 'Hola',
    });
    expect(repository.update).toHaveBeenCalled();
    // sin tocar razón social ni NIT ni siquiera se consulta la verificación
    expect(verification.getStatus).not.toHaveBeenCalled();
  });

  it.each(LOCKED_STATUSES)(
    'en %s enviar el mismo valor que ya tienen no cuenta como cambio',
    async (status) => {
      const { service, repository } = setup(status);
      await service.updateStore('u1', {
        legalName: 'Tecno SAS',
        nit: '900123456-7',
        city: 'Bogotá',
      });
      expect(repository.update).toHaveBeenCalled();
    },
  );
});
