-- Listados: cantidad de fotos y logo de la tienda; tienda: umbral de alerta de bajo stock.

-- NULL = sin alerta. Cuando una oferta con control de existencias baja a este número o menos
-- (sin llegar a 0) el vendedor recibe una notificación.
ALTER TABLE stores.stores
  ADD COLUMN low_stock_threshold integer
    CHECK (low_stock_threshold IS NULL OR low_stock_threshold BETWEEN 1 AND 1000);

-- public_offers: se agregan images_count y logo_key al final (para no romper a quien ya lee la vista).
CREATE OR REPLACE VIEW readmodel.public_offers AS
SELECT o.id                AS offer_id,
       o.price_cop,
       o.item_condition,
       o.warranty_months,
       o.published_at,
       c.id                AS component_id,
       c.category,
       c.display_name,
       c.model,
       b.name              AS brand,
       s.id                AS store_id,
       s.trade_name        AS store_name,
       s.city, s.department, s.commercial_center,
       s.whatsapp_e164,
       (SELECT i.storage_key FROM offers.offer_images i WHERE i.offer_id = o.id ORDER BY i.position LIMIT 1) AS cover_image_key,
       o.description,
       s.address,
       s.latitude,
       s.longitude,
       c.brand_id,
       s.whatsapp_template,
       (SELECT count(*)::int FROM offers.offer_images i WHERE i.offer_id = o.id) AS images_count,
       s.logo_key
  FROM offers.offers o
  JOIN stores.stores s     ON s.id = o.store_id AND s.is_verified AND NOT s.catalog_paused
  JOIN catalog.components c ON c.id = o.component_id AND c.status = 'active'
  JOIN catalog.brands b     ON b.id = c.brand_id
 WHERE o.status = 'active' AND o.deleted_at IS NULL
   AND (o.stock IS NULL OR o.stock > 0);
