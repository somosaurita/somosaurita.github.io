-- Solo estas cuatro personas. «hub» entra con su clave de Somos Aurita; «propia» crea la suya con una invitación.
CREATE TABLE personas (usuario TEXT PRIMARY KEY, nombre TEXT NOT NULL, via TEXT NOT NULL, invita INTEGER NOT NULL DEFAULT 0, clave TEXT,
  invitacion TEXT, invitacion_vence INTEGER);
INSERT INTO personas (usuario, nombre, via, invita) VALUES
  ('juanpablo', 'Juan Pablo', 'hub', 1), ('miller', 'Miller', 'hub', 1), ('kelwin', 'Kelwin', 'propia', 0), ('gabriela', 'Gabriela', 'propia', 0);
CREATE TABLE sesiones (llave TEXT PRIMARY KEY, usuario TEXT NOT NULL, creado INTEGER NOT NULL);
CREATE TABLE intentos (usuario TEXT NOT NULL, cuando INTEGER NOT NULL);
CREATE INDEX intentos_usuario ON intentos (usuario, cuando);
-- Navegadores con el conector, que envían lo que POS Gold muestra. Su llave solo sirve para eso.
CREATE TABLE conectores (llave TEXT PRIMARY KEY, por TEXT NOT NULL, creado INTEGER NOT NULL, ultimo INTEGER);

-- Los montos van en centavos. El número de cada caja es el de POS Gold.
-- «ajuste_bs» es lo que falta sumar a los movimientos para dar el saldo real del banco; vacío = nadie lo ha puesto.
CREATE TABLE cajas (id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, bolivares INTEGER NOT NULL DEFAULT 0, saldo INTEGER NOT NULL DEFAULT 0, ajuste_bs INTEGER, orden INTEGER);
INSERT INTO cajas (id, nombre, bolivares, orden) VALUES (51, 'SURAMERICANA BANESCO 6727', 1, 0);

-- Copia de lo que dice POS Gold. Aquí nadie escribe a mano.
CREATE TABLE pos (id TEXT PRIMARY KEY, caja INTEGER NOT NULL, documento TEXT NOT NULL, tipo TEXT NOT NULL, nat TEXT NOT NULL, fecha TEXT NOT NULL,
  tercero TEXT NOT NULL, valor INTEGER NOT NULL, asesor TEXT NOT NULL, detalle TEXT NOT NULL, factura TEXT NOT NULL, referencia TEXT NOT NULL,
  tasa REAL, bolivares INTEGER, comision INTEGER, linea TEXT NOT NULL, huella TEXT NOT NULL);
CREATE INDEX pos_fecha ON pos (caja, fecha);
CREATE INDEX pos_documento ON pos (documento);

-- Lo que el equipo añade o corrige de un documento de POS Gold. Vacío = vale lo que dice POS Gold.
-- (El banco suele cobrar la comisión después, cuando el recibo ya está hecho.)
CREATE TABLE notas (documento TEXT PRIMARY KEY, tasa_tipo TEXT NOT NULL, nota TEXT NOT NULL, linea TEXT, tasa REAL, bolivares INTEGER, comision INTEGER,
  por TEXT NOT NULL, cuando INTEGER NOT NULL);

-- Cuadre de caja: lo que dice el sistema contra lo que hay de verdad. Uno por caja y día; el último vale.
CREATE TABLE cuadres (caja INTEGER NOT NULL REFERENCES cajas (id), fecha TEXT NOT NULL, sistema INTEGER NOT NULL, contado INTEGER NOT NULL,
  por TEXT NOT NULL, cuando INTEGER NOT NULL, PRIMARY KEY (caja, fecha));

-- Movimientos anotados aquí que todavía no están en POS Gold. «documento» se llena cuando aparecen allá.
CREATE TABLE anotados (id INTEGER PRIMARY KEY, pedido TEXT NOT NULL UNIQUE, tipo TEXT NOT NULL, sentido TEXT NOT NULL, fecha TEXT NOT NULL,
  caja INTEGER NOT NULL REFERENCES cajas (id), destino INTEGER REFERENCES cajas (id), moneda TEXT NOT NULL, monto INTEGER NOT NULL CHECK (monto > 0),
  tasa REAL NOT NULL, tasa_tipo TEXT NOT NULL, comision INTEGER NOT NULL DEFAULT 0, dolares INTEGER NOT NULL,
  quien TEXT NOT NULL, banco TEXT NOT NULL, asesor TEXT NOT NULL, factura TEXT NOT NULL, referencia TEXT NOT NULL, nota TEXT NOT NULL,
  creado INTEGER NOT NULL, por TEXT NOT NULL, documento TEXT, anulado TEXT);

-- «version» sube con cada cambio: la pantalla pregunta cada 15 segundos y solo baja datos si cambió.
CREATE TABLE ajustes (clave TEXT PRIMARY KEY, valor INTEGER NOT NULL);
INSERT INTO ajustes VALUES ('version', 1), ('revisado', 0);
