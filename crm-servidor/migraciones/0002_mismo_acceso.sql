-- El equipo entra con su usuario de Somos Aurita. Cada lead guarda de dónde llegó, quién lo atiende y cuánto vale.
CREATE TABLE personas (
  usuario TEXT PRIMARY KEY, nombre TEXT NOT NULL, marcas TEXT NOT NULL, admin INTEGER NOT NULL DEFAULT 0, activo INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE sesiones (
  llave_hash TEXT PRIMARY KEY, usuario TEXT NOT NULL REFERENCES personas(usuario), equipo TEXT NOT NULL DEFAULT '',
  creado INTEGER NOT NULL, visto INTEGER NOT NULL, activa INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX ses_usuario ON sesiones (usuario, creado DESC);
DROP TABLE usuarios;

ALTER TABLE canales ADD COLUMN abrio TEXT NOT NULL DEFAULT '';    -- quién conectó la cuenta
ALTER TABLE canales ADD COLUMN atiende TEXT NOT NULL DEFAULT '';  -- usuarios que reciben sus leads, por turnos
ALTER TABLE canales ADD COLUMN turno INTEGER NOT NULL DEFAULT 0;

ALTER TABLE conversaciones ADD COLUMN creado INTEGER NOT NULL DEFAULT 0;
ALTER TABLE conversaciones ADD COLUMN valor REAL NOT NULL DEFAULT 0;
ALTER TABLE conversaciones ADD COLUMN anuncio TEXT NOT NULL DEFAULT '';        -- anuncio de Meta que lo trajo
ALTER TABLE conversaciones ADD COLUMN estado TEXT NOT NULL DEFAULT 'abierto';  -- abierto, ganado, perdido o abandonado
ALTER TABLE conversaciones ADD COLUMN telefono TEXT NOT NULL DEFAULT '';
ALTER TABLE conversaciones ADD COLUMN correo TEXT NOT NULL DEFAULT '';
ALTER TABLE conversaciones ADD COLUMN espera INTEGER NOT NULL DEFAULT 0;       -- desde cuándo espera respuesta
ALTER TABLE conversaciones ADD COLUMN respuesta INTEGER NOT NULL DEFAULT 0;    -- cuánto tardó la primera respuesta
ALTER TABLE conversaciones DROP COLUMN notas;
UPDATE conversaciones SET creado=ultimo, asignado='', etapa='Lead entrante';
CREATE INDEX conv_creado ON conversaciones (creado DESC);

-- Cruce de pagos y logística.
CREATE TABLE tarjetas (
  id INTEGER PRIMARY KEY, marca TEXT NOT NULL, embudo TEXT NOT NULL, etapa TEXT NOT NULL, conv_id INTEGER REFERENCES conversaciones(id),
  nombre TEXT NOT NULL, op TEXT NOT NULL DEFAULT '', tipo_pago TEXT NOT NULL DEFAULT '', metodo TEXT NOT NULL DEFAULT '',
  valor REAL NOT NULL DEFAULT 0, tasa REAL NOT NULL DEFAULT 0, monto_bs REAL NOT NULL DEFAULT 0, referencia TEXT NOT NULL DEFAULT '',
  asesor TEXT NOT NULL DEFAULT '', recibo TEXT NOT NULL DEFAULT '', comision REAL NOT NULL DEFAULT 0,
  activa INTEGER NOT NULL DEFAULT 1, creado INTEGER NOT NULL, cambio INTEGER NOT NULL
);
CREATE INDEX tar_embudo ON tarjetas (marca, embudo, cambio DESC);
CREATE INDEX tar_cambio ON tarjetas (cambio DESC);
CREATE TABLE comprobantes (tarjeta_id INTEGER PRIMARY KEY REFERENCES tarjetas(id), imagen TEXT NOT NULL);

-- Notas con autor y hora, y cada cambio de etapa.
CREATE TABLE notas (
  id INTEGER PRIMARY KEY, de TEXT NOT NULL, ref INTEGER NOT NULL, autor TEXT NOT NULL, texto TEXT NOT NULL, auto INTEGER NOT NULL DEFAULT 0, fecha INTEGER NOT NULL
);
CREATE INDEX notas_ref ON notas (de, ref, fecha DESC);
