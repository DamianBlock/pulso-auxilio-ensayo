-- No se infiere el tipo a partir del modelo escrito en un pedido anterior.
ALTER TABLE jobs ADD COLUMN vehicle_type TEXT NOT NULL DEFAULT 'unspecified'
  CHECK (vehicle_type IN ('car','moto','unspecified'));

-- El catálogo anterior queda disponible para autos. Atender motos requiere
-- declaración y aprobación. La movilidad del prestador es independiente.
ALTER TABLE providers ADD COLUMN vehicle_types TEXT NOT NULL DEFAULT '["car"]'
  CHECK (vehicle_types IN ('["car"]','["moto"]','["car","moto"]'));
ALTER TABLE providers ADD COLUMN transport TEXT NOT NULL DEFAULT 'unspecified'
  CHECK (transport IN ('moto','car','van','tow','other','unspecified'));

-- Se registra cómo iba a llegar el prestador al momento de cotizar.
ALTER TABLE quotes ADD COLUMN transport TEXT NOT NULL DEFAULT 'unspecified'
  CHECK (transport IN ('moto','car','van','tow','other','unspecified'));
