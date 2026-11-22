-- Ciudad preferida del comprador (perfil). Es opcional; la lista de ciudades válidas vive en
-- @hw/contracts (preferredCities) para poder ampliarla sin migrar la base.
ALTER TABLE identity.users ADD COLUMN preferred_city text
  CHECK (preferred_city IS NULL OR char_length(preferred_city) BETWEEN 2 AND 80);
