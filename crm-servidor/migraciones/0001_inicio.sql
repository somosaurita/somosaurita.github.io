CREATE TABLE usuarios (
  id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, marcas TEXT NOT NULL, admin INTEGER NOT NULL DEFAULT 0,
  llave_hash TEXT NOT NULL UNIQUE, activo INTEGER NOT NULL DEFAULT 1, creado INTEGER NOT NULL
);
CREATE TABLE canales (
  id INTEGER PRIMARY KEY, marca TEXT NOT NULL, tipo TEXT NOT NULL, nombre TEXT NOT NULL, ext_id TEXT NOT NULL,
  datos TEXT NOT NULL, activo INTEGER NOT NULL DEFAULT 1, creado INTEGER NOT NULL, UNIQUE (tipo, ext_id)
);
CREATE TABLE conversaciones (
  id INTEGER PRIMARY KEY, canal_id INTEGER NOT NULL REFERENCES canales(id), ext_id TEXT NOT NULL, nombre TEXT NOT NULL DEFAULT '',
  etapa TEXT NOT NULL DEFAULT 'nuevo', asignado TEXT NOT NULL DEFAULT '', notas TEXT NOT NULL DEFAULT '',
  sin_leer INTEGER NOT NULL DEFAULT 0, ultimo INTEGER NOT NULL, ultimo_texto TEXT NOT NULL DEFAULT '',
  cambio INTEGER NOT NULL, UNIQUE (canal_id, ext_id)
);
CREATE INDEX conv_ultimo ON conversaciones (ultimo DESC);
CREATE INDEX conv_cambio ON conversaciones (cambio DESC);
CREATE TABLE mensajes (
  id INTEGER PRIMARY KEY, conv_id INTEGER NOT NULL REFERENCES conversaciones(id), ext_id TEXT NOT NULL, entrante INTEGER NOT NULL,
  texto TEXT NOT NULL DEFAULT '', adjunto TEXT NOT NULL DEFAULT '', autor TEXT NOT NULL DEFAULT '', fecha INTEGER NOT NULL,
  UNIQUE (conv_id, ext_id)
);
CREATE INDEX msg_conv ON mensajes (conv_id, fecha DESC);
