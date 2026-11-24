import { isUnchanged } from './import-diff.js';
import { enteredLowStock } from './low-stock.js';

/**
 * SQL del inventario del vendedor (escritura de `offers.offers` y `offers.offer_images`).
 * El nombre de cada producto sale de readmodel.component_summary (regla M-3).
 */
const OFFER_SELECT = `
  SELECT o.id AS offer_id, o.status::text AS status, o.price_cop, o.item_condition::text AS item_condition,
         o.warranty_months, o.description, o.sku, o.stock, o.published_at, o.updated_at,
         cs.component_id, cs.category, cs.brand, cs.model, cs.display_name,
         COALESCE((SELECT json_agg(json_build_object('key', i.storage_key, 'position', i.position)
                                   ORDER BY i.position)
                     FROM offers.offer_images i WHERE i.offer_id = o.id), '[]'::json) AS images
    FROM offers.offers o
    JOIN readmodel.component_summary cs ON cs.component_id = o.component_id`;

/** Campos editables → columna. Lista cerrada: nada más llega al SQL. */
const UPDATABLE = {
  priceCop: 'price_cop',
  warrantyMonths: 'warranty_months',
  description: 'description',
  sku: 'sku',
  stock: 'stock',
};

async function replaceImages(tx, offerId, keys) {
  await tx.query('DELETE FROM offers.offer_images WHERE offer_id = $1', [offerId]);
  for (const [index, key] of keys.entries()) {
    await tx.query(
      'INSERT INTO offers.offer_images (offer_id, storage_key, position) VALUES ($1, $2, $3)',
      [offerId, key, index + 1],
    );
  }
}

/** @param {{ query: Function, transaction: Function }} db */
export function createSellerOffersRepository(db) {
  return {
    async listByStore(storeId) {
      const { rows } = await db.query(
        `${OFFER_SELECT} WHERE o.store_id = $1 AND o.deleted_at IS NULL
          ORDER BY o.updated_at DESC, o.id DESC`,
        [storeId],
      );
      return rows;
    },

    /** Una oferta del comercio (que no esté dada de baja), o null. */
    async findOwned(offerId, storeId, executor = db) {
      const { rows } = await executor.query(
        `${OFFER_SELECT} WHERE o.id = $1 AND o.store_id = $2 AND o.deleted_at IS NULL`,
        [offerId, storeId],
      );
      return rows[0] ?? null;
    },

    /** Crea la oferta (activa o borrador) y sus fotos en una sola transacción. Devuelve el id. */
    async createWithImages({
      storeId,
      componentId,
      priceCop,
      condition,
      warrantyMonths,
      description,
      imageKeys,
      stock = null,
      sku = null,
      draft = false,
    }) {
      return db.transaction(async (tx) => {
        const { rows } = await tx.query(
          `INSERT INTO offers.offers (store_id, component_id, price_cop, item_condition, warranty_months,
                                      description, stock, sku, status)
           VALUES ($1, $2, $3, $4::offers.item_condition, $5, $6, $7, $8, $9::offers.offer_status)
           RETURNING id`,
          [
            storeId,
            componentId,
            priceCop,
            condition,
            warrantyMonths,
            description,
            stock,
            sku,
            draft ? 'draft' : 'active',
          ],
        );
        await replaceImages(tx, rows[0].id, imageKeys);
        return rows[0].id;
      });
    },

    /** Actualiza campos y/o fotos. Devuelve false si la oferta no es del comercio. */
    async updateWithImages(offerId, storeId, patch) {
      return db.transaction(async (tx) => {
        const params = [offerId, storeId];
        const sets = [];
        for (const [field, column] of Object.entries(UPDATABLE)) {
          if (!Object.hasOwn(patch, field)) continue;
          params.push(patch[field]);
          sets.push(`${column} = $${params.length}`);
        }
        // Siempre se actualiza algo (updated_at) para confirmar que la oferta existe y es del comercio
        const { rowCount } = await tx.query(
          `UPDATE offers.offers SET ${[...sets, 'updated_at = now()'].join(', ')}
            WHERE id = $1 AND store_id = $2 AND deleted_at IS NULL`,
          params,
        );
        if (rowCount === 0) return false;
        if (patch.imageKeys) await replaceImages(tx, offerId, patch.imageKeys);
        return true;
      });
    },

    async setStatus(offerId, storeId, status) {
      const { rowCount } = await db.query(
        `UPDATE offers.offers SET status = $3::offers.offer_status
          WHERE id = $1 AND store_id = $2 AND deleted_at IS NULL`,
        [offerId, storeId, status],
      );
      return rowCount > 0;
    },

    /** Baja lógica (HU-19): la oferta deja de existir para todos y libera la combinación única. */
    async softDelete(offerId, storeId) {
      const { rowCount } = await db.query(
        `UPDATE offers.offers SET deleted_at = now()
          WHERE id = $1 AND store_id = $2 AND deleted_at IS NULL`,
        [offerId, storeId],
      );
      return rowCount > 0;
    },

    async countByStatus(storeId) {
      const { rows } = await db.query(
        `SELECT status::text AS status, count(*)::int AS total
           FROM offers.offers WHERE store_id = $1 AND deleted_at IS NULL GROUP BY 1`,
        [storeId],
      );
      const counts = { active: 0, paused: 0, draft: 0 };
      for (const row of rows) counts[row.status] = row.total;
      return counts;
    },

    /** Datos para mostrar de varias ofertas del comercio (también las dadas de baja). */
    async describeForStore(storeId, offerIds) {
      if (offerIds.length === 0) return [];
      const { rows } = await db.query(
        `SELECT o.id AS offer_id, o.price_cop, cs.display_name, cs.category::text AS category,
                CASE WHEN o.deleted_at IS NOT NULL THEN 'deleted' ELSE o.status::text END AS status
           FROM offers.offers o
           JOIN readmodel.component_summary cs ON cs.component_id = o.component_id
          WHERE o.store_id = $1 AND o.id = ANY($2::uuid[])`,
        [storeId, offerIds],
      );
      return rows;
    },

    /**
     * Ofertas que el comercio ya tiene de esos productos, por `componentId:condition`, con los
     * campos que un CSV puede cambiar (para saber qué filas no modificarían nada).
     */
    async existingKeys(storeId, componentIds) {
      if (componentIds.length === 0) return new Map();
      const { rows } = await db.query(
        `SELECT component_id, item_condition::text AS item_condition, price_cop, warranty_months,
                stock, sku, description, status::text AS status
           FROM offers.offers
          WHERE store_id = $1 AND component_id = ANY($2::uuid[]) AND deleted_at IS NULL`,
        [storeId, componentIds],
      );
      return new Map(rows.map((r) => [`${r.componentId}:${r.itemCondition}`, r]));
    },

    /** Componentes que existen y están activos (para validar un CSV de una sola vez). */
    async existingComponentIds(componentIds) {
      if (componentIds.length === 0) return new Set();
      const { rows } = await db.query(
        `SELECT component_id FROM readmodel.component_summary
          WHERE component_id = ANY($1::uuid[]) AND status = 'active'`,
        [componentIds],
      );
      return new Set(rows.map((r) => r.componentId));
    },

    /**
     * Importa filas de un CSV en una sola transacción: si el producto ya está publicado (misma
     * combinación producto + estado) se actualiza; si no, se crea. Todo o nada.
     * @returns {{ created: number, updated: number, soldOut: { offerId: string, displayName: string }[] }}
     */
    async importRows(storeId, rows, lowStockThreshold = null) {
      return db.transaction(async (tx) => {
        let created = 0;
        let updated = 0;
        let unchanged = 0;
        const soldOut = [];
        const lowStock = [];
        for (const row of rows) {
          const { rows: existing } = await tx.query(
            `SELECT o.id, o.stock, o.status::text AS status, cs.display_name, o.price_cop,
                    o.warranty_months, o.sku, o.description
               FROM offers.offers o JOIN readmodel.component_summary cs ON cs.component_id = o.component_id
              WHERE o.store_id = $1 AND o.component_id = $2 AND o.item_condition = $3::offers.item_condition
                AND o.deleted_at IS NULL FOR UPDATE OF o`,
            [storeId, row.componentId, row.condition],
          );
          if (existing[0] && isUnchanged(existing[0], row)) {
            unchanged++;
          } else if (existing[0]) {
            await tx.query(
              `UPDATE offers.offers
                  SET price_cop = $2, warranty_months = $3, stock = $4, sku = $5, description = $6,
                      status = $7::offers.offer_status, updated_at = now()
                WHERE id = $1`,
              [
                existing[0].id,
                row.priceCop,
                row.warrantyMonths,
                row.stock,
                row.sku,
                row.description,
                row.status,
              ],
            );
            updated++;
            if (row.stock === 0 && existing[0].stock !== 0 && row.status === 'active') {
              soldOut.push({ offerId: existing[0].id, displayName: existing[0].displayName });
            } else if (
              row.status === 'active' &&
              enteredLowStock(existing[0].stock, row.stock, lowStockThreshold)
            ) {
              lowStock.push({
                offerId: existing[0].id,
                displayName: existing[0].displayName,
                stock: row.stock,
              });
            }
          } else {
            const { rows: made } = await tx.query(
              `INSERT INTO offers.offers (store_id, component_id, price_cop, item_condition, warranty_months,
                                          description, stock, sku, status)
               VALUES ($1, $2, $3, $4::offers.item_condition, $5, $6, $7, $8, $9::offers.offer_status)
               RETURNING id`,
              [
                storeId,
                row.componentId,
                row.priceCop,
                row.condition,
                row.warrantyMonths,
                row.description,
                row.stock,
                row.sku,
                row.status,
              ],
            );
            created++;
            if (row.stock === 0 && row.status === 'active')
              soldOut.push({ offerId: made[0].id, displayName: null });
          }
        }
        return { created, updated, unchanged, soldOut, lowStock };
      });
    },
  };
}
