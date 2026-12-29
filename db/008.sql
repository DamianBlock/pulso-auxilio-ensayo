-- Agenda comercial independiente. Ninguna relación con cuentas ni pedidos.
CREATE TABLE prospects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 2 AND 120),
  zone TEXT NOT NULL CHECK (zone IN ('Lomas de Tafí','Tafí Viejo','Centro','Yerba Buena')),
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
  updated_at TEXT NOT NULL
);
