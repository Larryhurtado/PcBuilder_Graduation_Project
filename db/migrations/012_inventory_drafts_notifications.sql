-- Inventario del vendedor: borradores, existencias y SKU; y bandeja de notificaciones.

-- Un borrador es una oferta guardada sin publicar: no se ve en el catálogo ni exige comercio
-- verificado. (El valor nuevo no se usa en esta misma transacción.)
ALTER TYPE offers.offer_status ADD VALUE IF NOT EXISTS 'draft';

ALTER TABLE offers.offers
  ADD COLUMN sku   text    CHECK (sku IS NULL OR char_length(sku) BETWEEN 1 AND 60),
  -- NULL = el vendedor no lleva control de existencias; 0 = agotado (la oferta se oculta)
  ADD COLUMN stock integer CHECK (stock IS NULL OR stock BETWEEN 0 AND 1000000);

-- public_offers: las ofertas agotadas (existencias en 0) no se muestran. Las columnas no cambian.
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
 WHERE o.status = 'active' AND o.deleted_at IS NULL
   AND (o.stock IS NULL OR o.stock > 0);

-- Bandeja de notificaciones dentro de la plataforma (la campana del portal del vendedor)
CREATE TABLE notifications.inbox (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind ~ '^[a-z_]{3,40}$'),
  title      text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  body       text CHECK (body IS NULL OR char_length(body) <= 500),
  data       jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at    timestamptz
);
CREATE INDEX ix_inbox_user ON notifications.inbox(user_id, created_at DESC);
CREATE INDEX ix_inbox_unread ON notifications.inbox(user_id) WHERE read_at IS NULL;
GRANT SELECT, INSERT, UPDATE, DELETE ON notifications.inbox TO hw_app;
