-- «jefe» ve y cambia todo. «comenta» solo ve los pedidos (sin teléfono ni montos) y deja comentarios y fotos.
CREATE TABLE personas (usuario TEXT PRIMARY KEY, nombre TEXT NOT NULL, rol TEXT NOT NULL, visto INTEGER NOT NULL DEFAULT 0, invitacion TEXT, invitacion_vence INTEGER);
INSERT INTO personas (usuario, nombre, rol) VALUES ('juanpablo', 'Juan Pablo', 'jefe');
CREATE TABLE sesiones (llave TEXT PRIMARY KEY, usuario TEXT NOT NULL, creado INTEGER NOT NULL);
CREATE TABLE intentos (usuario TEXT NOT NULL, cuando INTEGER NOT NULL);
CREATE INDEX intentos_usuario ON intentos (usuario, cuando);

-- kg y paquetes: lo más que lleva en un pedido. Vacío = sin tope.
CREATE TABLE repartidores (id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, vehiculo TEXT NOT NULL, kg REAL, paquetes INTEGER, activo INTEGER NOT NULL DEFAULT 1);
INSERT INTO repartidores (nombre, vehiculo, kg, paquetes) VALUES ('Jesús', 'moto', 20, 5), ('Joshua', 'moto', 20, 5), ('Roibeth', 'camion', NULL, NULL);
CREATE TABLE libres (fecha TEXT NOT NULL, repartidor INTEGER NOT NULL, PRIMARY KEY (fecha, repartidor));

-- Los mismos estados de DI RUTA. «fijo» = lo asignó una persona: el reparto automático no lo toca.
CREATE TABLE pedidos (id INTEGER PRIMARY KEY, marca TEXT NOT NULL, documento TEXT NOT NULL, fecha TEXT NOT NULL, franja TEXT NOT NULL, cliente TEXT NOT NULL, telefono TEXT NOT NULL,
  direccion TEXT NOT NULL, notas TEXT NOT NULL, lat REAL, lng REAL, paquetes INTEGER, kg REAL, vehiculo TEXT NOT NULL DEFAULT '', cobrar INTEGER,
  estado TEXT NOT NULL DEFAULT 'pending', repartidor INTEGER REFERENCES repartidores (id), fijo INTEGER NOT NULL DEFAULT 0, orden INTEGER,
  asignado INTEGER, recogido INTEGER, entregado INTEGER, creado INTEGER NOT NULL);
CREATE UNIQUE INDEX pedidos_documento ON pedidos (marca, documento) WHERE documento<>'';
CREATE INDEX pedidos_fecha ON pedidos (fecha);

-- Kilómetros de cada quien en cada día: salir de la bodega, entregar todo y volver.
CREATE TABLE rutas (fecha TEXT NOT NULL, repartidor INTEGER NOT NULL, km REAL NOT NULL, estimado INTEGER NOT NULL, PRIMARY KEY (fecha, repartidor));
-- Distancias por calle ya consultadas, para no pedirlas otra vez.
CREATE TABLE tramos (a TEXT NOT NULL, b TEXT NOT NULL, km REAL NOT NULL, PRIMARY KEY (a, b)) WITHOUT ROWID;

CREATE TABLE comentarios (id INTEGER PRIMARY KEY, pedido INTEGER REFERENCES pedidos (id), por TEXT NOT NULL, nombre TEXT NOT NULL, texto TEXT NOT NULL, cuando INTEGER NOT NULL);
CREATE INDEX comentarios_pedido ON comentarios (pedido);
CREATE TABLE fotos (id INTEGER PRIMARY KEY, comentario INTEGER NOT NULL REFERENCES comentarios (id), datos BLOB NOT NULL);
CREATE INDEX fotos_comentario ON fotos (comentario);

CREATE TABLE ajustes (clave TEXT PRIMARY KEY, valor TEXT NOT NULL);
INSERT INTO ajustes VALUES ('bodega', '{"nombre":"Bodega La Yaguara","lat":10.4809,"lng":-66.9642}');
