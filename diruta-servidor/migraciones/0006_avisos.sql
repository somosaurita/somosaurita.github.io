-- Los teléfonos y computadoras que pidieron avisos. Uno solo puede servir a más de una persona.
CREATE TABLE equipos (punto TEXT NOT NULL, persona INTEGER NOT NULL, llave TEXT NOT NULL DEFAULT '', auth TEXT NOT NULL DEFAULT '', creado INTEGER NOT NULL, PRIMARY KEY (punto, persona));
CREATE INDEX equipos_persona ON equipos (persona);
CREATE TABLE ajustes (clave TEXT PRIMARY KEY, valor TEXT NOT NULL);
