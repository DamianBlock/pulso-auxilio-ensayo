ALTER TABLE prospects
  DROP CONSTRAINT prospects_zone_check,
  ADD CONSTRAINT prospects_zone_check CHECK (zone IN (
    'Lomas de Tafí','Tafí Viejo','Centro','Yerba Buena','Aguilares','Acheral',
    'Amaicha del Valle','Aráoz','Bella Vista','Benjamín Paz','Burruyacú','Colalao del Valle',
    'Colombres','Concepción','El Cadillal','El Chañar','El Mollar','El Puesto','Famaillá',
    'Gastona','Graneros','Ingenio La Corona','Juan Bautista Alberdi','La Cocha','La Madrid',
    'La Trinidad','Los Nogales','Los Sarmientos','Lules','Mancopa','Marapa','Monteros','Raco',
    'Ranchillos','Río Colorado','Río Seco','San Pablo','San Pedro de Colalao','Santa Ana',
    'Santa Rosa de Leales','Santa Rosa y Los Rojo','Simoca','Tafí del Valle','Tapia','Trancas',
    'Villa Belgrano','Villa de Leales','Villa Fiad','Villa Quinteros'
  ));
CREATE INDEX prospects_zone_category ON prospects(zone, category);
