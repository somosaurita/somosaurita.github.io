-- La ficha de cada cliente: su nombre, su usuario de la red, si es hombre o mujer y por dónde prefiere hablar.
-- Los chats de una marca con el mismo teléfono son del mismo cliente.
ALTER TABLE conversaciones ADD COLUMN persona TEXT NOT NULL DEFAULT '';
ALTER TABLE conversaciones ADD COLUMN usuario TEXT NOT NULL DEFAULT '';
ALTER TABLE conversaciones ADD COLUMN genero TEXT NOT NULL DEFAULT '';
ALTER TABLE conversaciones ADD COLUMN red TEXT NOT NULL DEFAULT '';
UPDATE conversaciones SET telefono='+58'||substr(telefono,2) WHERE telefono GLOB '04[12][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]';
CREATE INDEX conv_telefono ON conversaciones (telefono) WHERE telefono<>'';
-- Otra vía para un chat que ya existe: el cliente de Instagram que sigue por WhatsApp. Sus mensajes entran en el mismo chat.
CREATE TABLE rutas (
  id INTEGER PRIMARY KEY, canal_id INTEGER NOT NULL REFERENCES canales(id), ext_id TEXT NOT NULL,
  conv_id INTEGER NOT NULL REFERENCES conversaciones(id), creado INTEGER NOT NULL, UNIQUE (canal_id, ext_id)
);
CREATE INDEX rutas_conv ON rutas (conv_id);
ALTER TABLE mensajes ADD COLUMN via INTEGER NOT NULL DEFAULT 0;  -- la ruta por la que entró o salió; 0 = la red donde empezó el chat
