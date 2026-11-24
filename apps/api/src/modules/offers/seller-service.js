import { randomUUID } from 'node:crypto';
import { MAX_IMPORT_ROWS, importRowSchema, inventoryCsvColumns } from '@hw/contracts';
import { AppError } from '../../kernel/errors.js';
import { EXTENSIONS, UPLOAD_NAME, isValidImage } from '../../kernel/images.js';
import { parseCsv, toCsv } from './csv.js';
import { isUnchanged } from './import-diff.js';
import { describeIssue } from './import-errors.js';
import { enteredLowStock } from './low-stock.js';

const iso = (value) => new Date(value).toISOString();

/** Dirección pública por defecto de una foto guardada (almacenamiento local). */
const defaultImageUrl = (key) => `/storage/${key}`;

function toSellerOffer(row, imageUrl) {
  return {
    offerId: row.offerId,
    status: row.status,
    priceCop: row.priceCop,
    condition: row.itemCondition,
    warrantyMonths: row.warrantyMonths,
    description: row.description ?? null,
    sku: row.sku ?? null,
    stock: row.stock ?? null,
    outOfStock: row.stock === 0,
    publishedAt: iso(row.publishedAt),
    updatedAt: iso(row.updatedAt),
    component: {
      id: row.componentId,
      category: row.category,
      brand: row.brand,
      model: row.model,
      displayName: row.displayName,
    },
    images: row.images.map((image) => ({
      key: image.key,
      url: imageUrl(image.key),
      position: image.position,
    })),
  };
}

/**
 * Casos de uso del vendedor sobre sus ofertas (HU-18 a HU-21).
 * @param {{
 *   repository: ReturnType<import('./seller-repository.js').createSellerOffersRepository>,
 *   catalog: { exists: (id: string) => Promise<boolean> },
 *   stores: { getStoreByOwner: (userId: string) => Promise<{ id: string, isVerified: boolean } | null> },
 *   storage: ReturnType<import('../../kernel/storage.js').createLocalStorage>,
 * }} deps `catalog` y `stores` son las fachadas públicas de esos módulos (regla M-1)
 */
export function createSellerOffersService({ repository, catalog, stores, storage, notifications }) {
  // Cada almacenamiento sabe cómo se ve la dirección pública de sus fotos
  const imageUrl = storage.url ?? defaultImageUrl;

  /** Avisa al vendedor (en la campana) que una oferta se agotó y se ocultó del catálogo. */
  async function notifySoldOut(userId, offerId, displayName) {
    await notifications?.notify(userId, {
      kind: 'offer_out_of_stock',
      title: `Oferta agotada${displayName ? `: ${displayName}` : ''}`,
      body: 'Las existencias llegaron a 0, así que la oferta se ocultó del catálogo. Actualiza el stock para volver a mostrarla.',
      data: { offerId },
    });
  }
  /** Avisa al vendedor que una oferta bajó al umbral de bajo stock que configuró en su tienda. */
  async function notifyLowStock(userId, offerId, displayName, stock) {
    await notifications?.notify(userId, {
      kind: 'offer_low_stock',
      title: `Poco stock${displayName ? `: ${displayName}` : ''}`,
      body: `Quedan ${stock} ${stock === 1 ? 'unidad' : 'unidades'}. Repón las existencias para no quedarte sin esta oferta.`,
      data: { offerId, stock },
    });
  }
  async function requireStore(userId, { verified }) {
    const store = await stores.getStoreByOwner(userId);
    if (!store)
      throw new AppError('NOT_FOUND', { message: 'Aún no tienes un negocio registrado.' });
    if (verified && !store.isVerified) throw new AppError('STORE_NOT_VERIFIED');
    return store;
  }

  const notFound = () => new AppError('NOT_FOUND', { message: 'No encontramos esa oferta.' });

  /** Las fotos deben ser de este comercio y estar ya subidas. */
  async function checkImageKeys(storeId, keys) {
    if (new Set(keys).size !== keys.length) {
      throw new AppError('VALIDATION_ERROR', { message: 'Hay fotos repetidas.' });
    }
    for (const key of keys) {
      const ownKey = key.startsWith(`offers/${storeId}/`) && UPLOAD_NAME.test(key.split('/').pop());
      if (!ownKey || !(await storage.exists(key))) {
        throw new AppError('VALIDATION_ERROR', {
          message: 'Una de las fotos no existe o no es tuya. Súbela de nuevo.',
          details: { imageKey: key },
        });
      }
    }
  }

  async function loadOwned(offerId, storeId) {
    const row = await repository.findOwned(offerId, storeId);
    if (!row) throw notFound();
    return toSellerOffer(row, imageUrl);
  }

  return {
    /** Paso 1 de la subida: el cliente recibe a dónde enviar el archivo y la clave que usará al publicar. */
    async presignImage(userId, { mimeType }) {
      const store = await requireStore(userId, { verified: true });
      const name = `${randomUUID()}.${EXTENSIONS[mimeType]}`;
      return {
        uploadUrl: `/api/v1/seller/offers/images/${name}`,
        storageKey: `offers/${store.id}/${name}`,
      };
    },

    /** Paso 2: guarda el archivo. Valida que el contenido sea de verdad JPG o PNG (no solo la cabecera HTTP). */
    async storeImage(userId, { name, mimeType, bytes }) {
      const store = await requireStore(userId, { verified: true });
      if (!isValidImage({ name, mimeType, bytes })) throw new AppError('FILE_REJECTED');
      await storage.put(`offers/${store.id}/${name}`, bytes);
    },

    async list(userId) {
      const store = await requireStore(userId, { verified: false });
      return (await repository.listByStore(store.id)).map((row) => toSellerOffer(row, imageUrl));
    },

    async create(userId, body) {
      // Un borrador se puede guardar sin comercio verificado; publicar sí lo exige
      const store = await requireStore(userId, { verified: !body.draft });
      if (!(await catalog.exists(body.componentId))) throw new AppError('COMPONENT_NOT_FOUND');
      await checkImageKeys(store.id, body.imageKeys);
      const id = await repository.createWithImages({ storeId: store.id, ...body });
      return loadOwned(id, store.id);
    },

    async update(userId, offerId, patch) {
      const store = await requireStore(userId, { verified: false });
      const current = await repository.findOwned(offerId, store.id);
      if (!current) throw notFound();
      // Editar una oferta publicada exige comercio verificado; un borrador no
      if (current.status !== 'draft' && !store.isVerified) throw new AppError('STORE_NOT_VERIFIED');
      if (patch.imageKeys) await checkImageKeys(store.id, patch.imageKeys);
      if (!(await repository.updateWithImages(offerId, store.id, patch))) throw notFound();
      if (patch.stock === 0 && current.stock !== 0 && current.status === 'active') {
        await notifySoldOut(userId, offerId, current.displayName);
      } else if (
        current.status === 'active' &&
        Object.hasOwn(patch, 'stock') &&
        enteredLowStock(current.stock, patch.stock, store.lowStockThreshold)
      ) {
        await notifyLowStock(userId, offerId, current.displayName, patch.stock);
      }
      return loadOwned(offerId, store.id);
    },

    /**
     * Interruptor activo/pausado. Activar un borrador lo publica. Siempre exige comercio verificado
     * (también lo exige un disparador de la base).
     */
    async setVisibility(userId, offerId, status) {
      const store = await requireStore(userId, { verified: true });
      const current = await repository.findOwned(offerId, store.id);
      if (!current) throw notFound();
      if (current.status === 'draft' && status !== 'active') {
        throw new AppError('VALIDATION_ERROR', { message: 'Un borrador solo se puede publicar.' });
      }
      if (!(await repository.setStatus(offerId, store.id, status))) throw notFound();
      return loadOwned(offerId, store.id);
    },

    /** Baja lógica. No exige verificación: un comercio suspendido también puede retirar lo que tenía publicado. */
    async remove(userId, offerId) {
      const store = await requireStore(userId, { verified: false });
      if (!(await repository.softDelete(offerId, store.id))) throw notFound();
    },

    /** Inventario completo en CSV (las columnas de `inventoryCsvColumns`). */
    async exportCsv(userId) {
      const store = await requireStore(userId, { verified: false });
      const rows = await repository.listByStore(store.id);
      return toCsv(
        inventoryCsvColumns,
        rows.map((row) => ({
          componentId: row.componentId,
          product: row.displayName,
          brand: row.brand,
          category: row.category,
          condition: row.itemCondition,
          priceCop: row.priceCop,
          warrantyMonths: row.warrantyMonths,
          stock: row.stock,
          sku: row.sku,
          status: row.status,
          description: row.description,
        })),
      );
    },

    /**
     * Importa un CSV: crea las ofertas nuevas y actualiza las que ya existen (mismo producto y
     * estado nuevo/usado). Todo o nada: si alguna fila tiene errores no se guarda ninguna y se
     * devuelven los errores por línea. Con `dryRun` solo se valida y se cuenta.
     */
    async importCsv(userId, text, { dryRun = false } = {}) {
      const store = await requireStore(userId, { verified: true });
      const { headers, records } = parseCsv(text);
      const fail = (message, errors = []) =>
        new AppError('VALIDATION_ERROR', { message, details: { errors } });

      const missing = ['componentId', 'condition', 'priceCop'].filter((h) => !headers.includes(h));
      if (missing.length) {
        throw fail(`Al archivo le faltan columnas obligatorias: ${missing.join(', ')}.`);
      }
      if (records.length === 0) throw fail('El archivo no tiene filas para importar.');
      if (records.length > MAX_IMPORT_ROWS) {
        throw fail(`El archivo tiene ${records.length} filas; el máximo es ${MAX_IMPORT_ROWS}.`);
      }

      const errors = [];
      const rows = [];
      const seen = new Map();
      for (const { line, cells } of records) {
        const raw = {};
        headers.forEach((header, i) => {
          if (
            !inventoryCsvColumns.includes(header) ||
            ['product', 'brand', 'category'].includes(header)
          )
            return;
          const value = (cells[i] ?? '').trim();
          if (value === '') return;
          raw[header] =
            ['priceCop', 'warrantyMonths', 'stock'].includes(header) &&
            /^-?\d+(\.\d+)?$/.test(value)
              ? Number(value)
              : value;
        });
        const parsed = importRowSchema.safeParse(raw);
        if (!parsed.success) {
          for (const issue of parsed.error.issues) {
            const column = issue.path.join('.') || null;
            errors.push({ line, column, ...describeIssue(column, issue, raw[column]) });
          }
          continue;
        }
        const key = `${parsed.data.componentId}:${parsed.data.condition}`;
        if (seen.has(key)) {
          errors.push({
            line,
            column: 'componentId',
            code: 'DUPLICATE_ROW',
            message: `Repetida: ya aparece en la línea ${seen.get(key)} con el mismo estado.`,
          });
          continue;
        }
        seen.set(key, line);
        rows.push({ line, ...parsed.data });
      }

      const known = await repository.existingComponentIds([
        ...new Set(rows.map((r) => r.componentId)),
      ]);
      for (const row of rows) {
        if (!known.has(row.componentId)) {
          errors.push({
            line: row.line,
            column: 'componentId',
            code: 'UNKNOWN_COMPONENT',
            message: 'Ese producto no está en el catálogo.',
          });
        }
      }
      if (errors.length) {
        errors.sort((a, b) => a.line - b.line);
        throw fail(
          `El archivo tiene ${errors.length} error(es); no se importó nada.`,
          errors.slice(0, 50),
        );
      }

      if (dryRun) {
        const live = await repository.existingKeys(
          store.id,
          rows.map((r) => r.componentId),
        );
        let updated = 0;
        let unchanged = 0;
        for (const r of rows) {
          const current = live.get(`${r.componentId}:${r.condition}`);
          if (!current) continue;
          if (isUnchanged(current, r)) unchanged++;
          else updated++;
        }
        return {
          dryRun: true,
          total: rows.length,
          created: rows.length - updated - unchanged,
          updated,
          unchanged,
        };
      }
      const result = await repository.importRows(store.id, rows, store.lowStockThreshold);
      for (const sold of result.soldOut) {
        await notifySoldOut(userId, sold.offerId, sold.displayName);
      }
      for (const low of result.lowStock ?? []) {
        await notifyLowStock(userId, low.offerId, low.displayName, low.stock);
      }
      return {
        dryRun: false,
        total: rows.length,
        created: result.created,
        updated: result.updated,
        unchanged: result.unchanged,
      };
    },

    /** Conteo por estado, para el resumen del panel (lo usa el módulo analytics vía fachada). */
    countByStatus: (storeId) => repository.countByStatus(storeId),

    /** Datos para mostrar de varias ofertas del comercio (lo usa el módulo analytics vía fachada). */
    async describeOffers(storeId, offerIds) {
      const rows = await repository.describeForStore(storeId, offerIds);
      return new Map(
        rows.map((row) => [
          row.offerId,
          {
            displayName: row.displayName,
            category: row.category,
            priceCop: row.priceCop,
            status: row.status,
          },
        ]),
      );
    },
  };
}
