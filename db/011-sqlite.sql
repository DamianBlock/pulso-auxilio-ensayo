-- SQLite no admite modificar el CHECK de zona en el lugar. Mantener activas las
-- claves foráneas y copiar también la relación que apunta a la agenda anterior.
ALTER TABLE prospect_permissions RENAME TO prospect_permissions_010;
ALTER TABLE prospects RENAME TO prospects_010;

CREATE TABLE prospects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 2 AND 120),
  zone TEXT NOT NULL CHECK (zone IN (
    'Lomas de Tafí','Tafí Viejo','Centro','Yerba Buena','Aguilares','Acheral',
    'Amaicha del Valle','Aráoz','Bella Vista','Benjamín Paz','Burruyacú','Colalao del Valle',
    'Colombres','Concepción','El Cadillal','El Chañar','El Mollar','El Puesto','Famaillá',
    'Gastona','Graneros','Ingenio La Corona','Juan Bautista Alberdi','La Cocha','La Madrid',
    'La Trinidad','Los Nogales','Los Sarmientos','Lules','Mancopa','Marapa','Monteros','Raco',
    'Ranchillos','Río Colorado','Río Seco','San Pablo','San Pedro de Colalao','Santa Ana',
    'Santa Rosa de Leales','Santa Rosa y Los Rojo','Simoca','Tafí del Valle','Tapia','Trancas',
    'Villa Belgrano','Villa de Leales','Villa Fiad','Villa Quinteros'
  )),
  category TEXT NOT NULL CHECK (category IN ('gomeria','bateria','mecanica','electricidad','motos','auxilio')),
  address TEXT NOT NULL DEFAULT '' CHECK (length(address)<=200),
  phone TEXT NOT NULL UNIQUE CHECK (length(phone)=10),
  source TEXT NOT NULL DEFAULT '' CHECK (length(source)<=1024),
  wa INTEGER NOT NULL CHECK (wa IN (0,1)),
  stage TEXT NOT NULL DEFAULT 'nuevo' CHECK (stage IN ('nuevo','contactado','interesado','entrevistado','registrado','verificado','descartado','no_contactar')),
  notes TEXT NOT NULL DEFAULT '' CHECK (length(notes)<=1200),
  followup TEXT NOT NULL DEFAULT '' CHECK (followup='' OR (length(followup)=10 AND stage NOT IN ('no_contactar','descartado'))),
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision>0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  mobile_since TEXT NOT NULL DEFAULT '' CHECK (mobile_since='' OR (length(mobile_since)=24 AND stage='verificado'))
) STRICT;

CREATE TABLE prospect_permissions (
  prospect_id TEXT NOT NULL REFERENCES prospects(id),
  revision INTEGER NOT NULL CHECK (revision>1),
  channel TEXT NOT NULL CHECK (channel IN ('ninguno','whatsapp','llamada','ambos')),
  origin TEXT NOT NULL CHECK (origin IN ('visita','facebook','consulta','formulario','retiro')),
  authorized_on TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  actor_id TEXT NOT NULL REFERENCES users(id),
  purpose TEXT NOT NULL CHECK (purpose='piloto_prestadores'),
  CHECK ((channel='ninguno' AND origin='retiro') OR (channel<>'ninguno' AND origin<>'retiro')),
  PRIMARY KEY (prospect_id,revision)
) STRICT;

INSERT INTO prospects (id,name,zone,category,address,phone,source,wa,stage,notes,followup,revision,created_at,updated_at,mobile_since)
  SELECT id,name,zone,category,address,phone,source,wa,stage,notes,followup,revision,created_at,updated_at,mobile_since FROM prospects_010;
INSERT INTO prospect_permissions (prospect_id,revision,channel,origin,authorized_on,recorded_at,actor_id,purpose)
  SELECT prospect_id,revision,channel,origin,authorized_on,recorded_at,actor_id,purpose FROM prospect_permissions_010;
DROP TABLE prospect_permissions_010;
DROP TABLE prospects_010;

CREATE INDEX prospects_stage_followup ON prospects(stage, followup);
CREATE INDEX prospects_zone_category ON prospects(zone, category);
CREATE TRIGGER prospects_phone_insert BEFORE INSERT ON prospects
  WHEN NEW.phone GLOB '*[^0-9]*' BEGIN SELECT RAISE(ABORT, 'Teléfono inválido'); END;
CREATE TRIGGER prospects_phone_update BEFORE UPDATE OF phone ON prospects
  WHEN NEW.phone GLOB '*[^0-9]*' BEGIN SELECT RAISE(ABORT, 'Teléfono inválido'); END;
CREATE TRIGGER prospect_permissions_update BEFORE UPDATE ON prospect_permissions
BEGIN SELECT RAISE(ABORT,'El registro es inmutable'); END;
CREATE TRIGGER prospect_permissions_delete BEFORE DELETE ON prospect_permissions
BEGIN SELECT RAISE(ABORT,'El registro es inmutable'); END;
