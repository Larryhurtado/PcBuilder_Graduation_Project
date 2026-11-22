-- Perfil de la tienda: contacto, plantilla de WhatsApp y pausa del catálogo completo.
ALTER TABLE stores.stores
  ADD COLUMN contact_email     text    CHECK (contact_email IS NULL OR char_length(contact_email) <= 254),
  ADD COLUMN website           text    CHECK (website IS NULL OR char_length(website) <= 300),
  ADD COLUMN whatsapp_template text    CHECK (whatsapp_template IS NULL OR char_length(whatsapp_template) <= 300),
  -- true = el vendedor pausó todo su catálogo: ninguna oferta suya se ve, y al reanudar cada
  -- oferta conserva el estado que tenía (no se pierden las que ya estaban pausadas)
  ADD COLUMN catalog_paused    boolean NOT NULL DEFAULT false;

-- public_offers: se agrega la plantilla de WhatsApp de la tienda (al final, para no romper a quien
-- ya lee la vista) y se ocultan las ofertas de tiendas con el catálogo pausado.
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
       s.whatsapp_template
  FROM offers.offers o
  JOIN stores.stores s     ON s.id = o.store_id AND s.is_verified AND NOT s.catalog_paused
  JOIN catalog.components c ON c.id = o.component_id AND c.status = 'active'
  JOIN catalog.brands b     ON b.id = c.brand_id
 WHERE o.status = 'active' AND o.deleted_at IS NULL;
