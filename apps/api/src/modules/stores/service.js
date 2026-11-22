import { randomUUID } from 'node:crypto';
import { AppError } from '../../kernel/errors.js';
import { EXTENSIONS, UPLOAD_NAME, isValidImage } from '../../kernel/images.js';

const defaultImageUrl = (key) => (key ? `/storage/${key}` : null);

export function toStore(row, imageUrl = defaultImageUrl) {
  return {
    id: row.id,
    legalName: row.legalName,
    tradeName: row.tradeName,
    nit: row.nit ?? null,
    description: row.description ?? null,
    logoUrl: imageUrl(row.logoKey),
    whatsappE164: row.whatsappE164 ?? null,
    department: row.department ?? null,
    city: row.city ?? null,
    address: row.address ?? null,
    commercialCenter: row.commercialCenter ?? null,
    latitude: row.latitude ?? null,
    longitude: row.longitude ?? null,
    openingHours: row.openingHours ?? null,
    whatsappTemplate: row.whatsappTemplate ?? null,
    contactEmail: row.contactEmail ?? null,
    website: row.website ?? null,
    catalogPaused: row.catalogPaused ?? false,
    lowStockThreshold: row.lowStockThreshold ?? null,
    isVerified: row.isVerified,
  };
}

/** Estados de verificación en los que la razón social y el NIT no se pueden cambiar. */
export const LOCKED_STATUSES = ['pending_review', 'approved', 'suspended'];

/** Lo que se muestra de un comercio verificado: nunca la razón social ni el NIT. */
function toPublicStore(row, imageUrl = defaultImageUrl) {
  return {
    id: row.id,
    name: row.tradeName,
    description: row.description ?? null,
    logoUrl: imageUrl(row.logoKey),
    department: row.department ?? null,
    city: row.city ?? null,
    commercialCenter: row.commercialCenter ?? null,
    address: row.address ?? null,
    whatsappE164: row.whatsappE164 ?? null,
    offersCount: row.offersCount,
    openingHours: row.openingHours ?? null,
    website: row.website ?? null,
    contactEmail: row.contactEmail ?? null,
    whatsappTemplate: row.whatsappTemplate ?? null,
  };
}

/**
 * @param {{
 *   repository: ReturnType<import('./repository.js').createStoresRepository>,
 *   identity: { setRole: Function, issueAccessToken: Function },
 *   verification: { openRequest: Function, getStatus: Function },
 * }} deps `identity` y `verification` son las fachadas públicas de esos módulos (regla M-1)
 */
export function createStoresService({
  repository,
  identity,
  verification,
  imageUrl = defaultImageUrl,
  storage,
}) {
  async function requireStore(userId) {
    const store = await repository.findByOwner(userId);
    if (!store)
      throw new AppError('NOT_FOUND', { message: 'Aún no tienes un negocio registrado.' });
    return store;
  }

  return {
    /**
     * Convierte a un comprador en vendedor. Cada paso es idempotente: si algo falla a la mitad,
     * repetir la petición termina el trabajo sin duplicar nada.
     */
    async convert(userId, { legalName, tradeName }) {
      const current = await identity.getUser(userId);
      if (current.role === 'seller' || current.role === 'admin') {
        throw new AppError('VALIDATION_ERROR', {
          status: 409,
          message: 'Esta cuenta ya es de vendedor.',
        });
      }
      const store =
        (await repository.insert({ ownerUserId: userId, legalName, tradeName })) ??
        (await repository.findByOwner(userId));
      await verification.openRequest(store.id);
      await identity.setRole(userId, 'seller');
      const session = await identity.issueAccessToken(userId);
      return { ...session, store: toStore(store, imageUrl) };
    },

    /** Directorio público: solo comercios verificados y solo datos de contacto comercial. */
    async listPublic(query) {
      return (await repository.listVerified(query)).map((row) => toPublicStore(row, imageUrl));
    },

    /** Un comercio verificado. Inexistente, sin verificar o suspendido dan el mismo 404. */
    async getPublic(id) {
      const row = await repository.findVerifiedById(id);
      if (!row) throw new AppError('STORE_NOT_FOUND');
      return toPublicStore(row, imageUrl);
    },

    async getStore(userId) {
      return toStore(await requireStore(userId), imageUrl);
    },

    /**
     * Actualiza el perfil. La razón social y el NIT identifican al comercio ante la verificación:
     * mientras esté en revisión, aprobada o suspendida no se pueden cambiar (escribir el mismo
     * valor que ya tienen no cuenta como cambio). Se pueden editar sin verificación enviada, con
     * correcciones solicitadas o rechazada.
     */
    async updateStore(userId, patch) {
      const store = await requireStore(userId);
      const changesIdentity =
        (patch.legalName !== undefined && patch.legalName !== store.legalName) ||
        (patch.nit !== undefined && patch.nit !== store.nit);
      if (changesIdentity) {
        const { status } = await verification.getStatus(store.id);
        if (LOCKED_STATUSES.includes(status)) throw new AppError('STORE_FIELDS_LOCKED');
      }
      // El logo debe ser un archivo ya subido de esta tienda (o null para quitarlo)
      if (patch.logoKey) {
        const own = patch.logoKey.startsWith(`logos/${store.id}/`);
        const name = patch.logoKey.split('/').pop();
        if (!own || !UPLOAD_NAME.test(name) || !(await storage?.exists(patch.logoKey))) {
          throw new AppError('VALIDATION_ERROR', {
            message: 'El logo no existe o no es de tu tienda. Súbelo de nuevo.',
            details: { logoKey: patch.logoKey },
          });
        }
      }
      const updated = await repository.update(store.id, patch);
      // El logo anterior ya no se usa: se borra del almacenamiento (si falla, no afecta al perfil)
      if (patch.logoKey !== undefined && store.logoKey && store.logoKey !== patch.logoKey) {
        await storage?.remove(store.logoKey).catch(() => {});
      }
      return toStore(updated, imageUrl);
    },

    /** Subida del logo, paso 1 (mismo flujo que las fotos de ofertas). No exige verificación. */
    async presignLogo(userId, { mimeType }) {
      const store = await requireStore(userId);
      const name = `${randomUUID()}.${EXTENSIONS[mimeType]}`;
      return {
        uploadUrl: `/api/v1/seller/store/logo/${name}`,
        storageKey: `logos/${store.id}/${name}`,
      };
    },

    /** Subida del logo, paso 2: valida que el contenido sea de verdad JPG o PNG y lo guarda. */
    async storeLogo(userId, { name, mimeType, bytes }) {
      const store = await requireStore(userId);
      if (!isValidImage({ name, mimeType, bytes })) throw new AppError('FILE_REJECTED');
      await storage.put(`logos/${store.id}/${name}`, bytes);
    },

    async getVerificationStatus(userId) {
      const store = await requireStore(userId);
      return verification.getStatus(store.id);
    },

    /** Para otros módulos: el comercio del vendedor con el dato que importa para publicar. */
    async getStoreByOwner(userId) {
      const store = await repository.findByOwner(userId);
      return store
        ? {
            id: store.id,
            isVerified: store.isVerified,
            lowStockThreshold: store.lowStockThreshold ?? null,
          }
        : null;
    },
  };
}
