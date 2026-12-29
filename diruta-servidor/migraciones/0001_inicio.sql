-- «jefe» ve y cambia todo. «repartidor» solo ve los pedidos que lleva encima.
-- lat, lng, precision y cuando: su última ubicación. compartiendo = tiene la ubicación encendida ahora.
CREATE TABLE personas (id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, telefono TEXT NOT NULL DEFAULT '', rol TEXT NOT NULL, usuario TEXT UNIQUE, activo INTEGER NOT NULL DEFAULT 1,
  invitacion TEXT, invitacion_vence INTEGER, entro INTEGER, lat REAL, lng REAL, precision REAL, cuando INTEGER, compartiendo INTEGER NOT NULL DEFAULT 0, pedida INTEGER);
INSERT INTO personas (nombre, rol, usuario) VALUES ('Juan Pablo', 'jefe', 'juanpablo');
CREATE TABLE sesiones (llave TEXT PRIMARY KEY, persona INTEGER NOT NULL, creado INTEGER NOT NULL);

-- Estados: sin_asignar, por_recoger, en_camino, entregado, cancelado.
CREATE TABLE pedidos (id INTEGER PRIMARY KEY AUTOINCREMENT, marca TEXT UNIQUE NOT NULL, creado INTEGER NOT NULL, dia TEXT NOT NULL, estado TEXT NOT NULL DEFAULT 'sin_asignar', repartidor INTEGER,
  comercio TEXT NOT NULL, de_dir TEXT NOT NULL, de_lat REAL, de_lng REAL, para TEXT NOT NULL, telefono TEXT NOT NULL, para_dir TEXT NOT NULL, para_lat REAL, para_lng REAL,
  nota TEXT NOT NULL, precio REAL, cobrar REAL, km REAL, km_aprox INTEGER NOT NULL DEFAULT 0, recogido INTEGER, cerrado INTEGER);
CREATE INDEX pedidos_dia ON pedidos (dia);
CREATE INDEX pedidos_estado ON pedidos (estado, repartidor);
CREATE TABLE historia (id INTEGER PRIMARY KEY, pedido INTEGER NOT NULL, que TEXT NOT NULL, quien TEXT NOT NULL, cuando INTEGER NOT NULL, lat REAL, lng REAL);
CREATE INDEX historia_pedido ON historia (pedido);

-- El recorrido. Se borra solo a los 7 días.
CREATE TABLE puntos (repartidor INTEGER NOT NULL, cuando INTEGER NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, PRIMARY KEY (repartidor, cuando)) WITHOUT ROWID;
