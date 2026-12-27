-- La migración no inventa destinos, distancias, documentos ni identidad.
ALTER TABLE users ADD COLUMN dni_hash TEXT;
ALTER TABLE providers ADD COLUMN documentation TEXT;
ALTER TABLE jobs ADD COLUMN destination_address TEXT
  CHECK (destination_address IS NULL OR length(trim(destination_address)) BETWEEN 3 AND 200);
ALTER TABLE jobs ADD COLUMN destination_lat DOUBLE PRECISION
  CHECK (destination_lat IS NULL OR destination_lat BETWEEN -90 AND 90);
ALTER TABLE jobs ADD COLUMN destination_lon DOUBLE PRECISION
  CHECK (destination_lon IS NULL OR destination_lon BETWEEN -180 AND 180);
ALTER TABLE jobs ADD COLUMN route_m INTEGER
  CHECK (route_m IS NULL OR route_m BETWEEN 20 AND 500000)
  CHECK (
    (destination_address IS NULL AND destination_lat IS NULL AND destination_lon IS NULL AND route_m IS NULL)
    OR (service = 'tow' AND destination_address IS NOT NULL AND destination_lat IS NOT NULL
      AND destination_lon IS NOT NULL AND (lat <> destination_lat OR lon <> destination_lon))
  );

-- Distancia redondeada desde el prestador al encuentro al enviar la oferta.
ALTER TABLE quotes ADD COLUMN distance_km DOUBLE PRECISION CHECK (distance_km IS NULL OR distance_km >= 0);
