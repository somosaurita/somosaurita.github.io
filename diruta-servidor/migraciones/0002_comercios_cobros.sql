-- Un comercio es una persona con rol «comercio». clave = su nombre sin espacios ni acentos, para no repetirlo.
ALTER TABLE personas ADD COLUMN clave TEXT;
ALTER TABLE personas ADD COLUMN dir TEXT NOT NULL DEFAULT '';
ALTER TABLE personas ADD COLUMN dir_lat REAL;
ALTER TABLE personas ADD COLUMN dir_lng REAL;
ALTER TABLE personas ADD COLUMN vehiculo TEXT NOT NULL DEFAULT '';
CREATE UNIQUE INDEX personas_clave ON personas (clave);

-- codigo: el enlace del cliente. pago: efectivo, pago_movil o no_pago. rendicion y liquidacion: la cuenta que lo cerró.
ALTER TABLE pedidos ADD COLUMN codigo TEXT;
ALTER TABLE pedidos ADD COLUMN comercio_id INTEGER;
ALTER TABLE pedidos ADD COLUMN pago TEXT;
ALTER TABLE pedidos ADD COLUMN referencia TEXT NOT NULL DEFAULT '';
ALTER TABLE pedidos ADD COLUMN cobrado REAL;
ALTER TABLE pedidos ADD COLUMN recibe TEXT NOT NULL DEFAULT '';
ALTER TABLE pedidos ADD COLUMN foto INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pedidos ADD COLUMN rendicion INTEGER;
ALTER TABLE pedidos ADD COLUMN liquidacion INTEGER;
UPDATE pedidos SET codigo=lower(hex(randomblob(16)));
CREATE UNIQUE INDEX pedidos_codigo ON pedidos (codigo);
INSERT INTO personas (nombre, rol, clave, dir, dir_lat, dir_lng) SELECT comercio, 'comercio', replace(lower(comercio), ' ', ''), de_dir, de_lat, de_lng FROM pedidos GROUP BY replace(lower(comercio), ' ', '');
UPDATE pedidos SET comercio_id=(SELECT id FROM personas WHERE clave=replace(lower(pedidos.comercio), ' ', ''));
CREATE INDEX pedidos_comercio ON pedidos (comercio_id, dia);

-- La foto de la entrega se borra sola a los 90 días.
CREATE TABLE fotos (pedido INTEGER PRIMARY KEY, jpg TEXT NOT NULL, cuando INTEGER NOT NULL);
-- rendicion = el repartidor entregó el efectivo. liquidacion = se le pagó al comercio. Solo es el registro: aquí no se mueve dinero.
CREATE TABLE cuentas (id INTEGER PRIMARY KEY AUTOINCREMENT, marca TEXT UNIQUE NOT NULL, tipo TEXT NOT NULL, persona INTEGER NOT NULL, monto REAL NOT NULL, cuantos INTEGER NOT NULL, cuando INTEGER NOT NULL, quien TEXT NOT NULL, deshecha INTEGER);

-- Como en el panel de DI RUTA: quién entrega el paquete, horarios (manana o tarde), paquetes y envío pagado.
-- voy: el repartidor salió a recogerlo. Mientras está vacío, el pedido se muestra «Asignado».
ALTER TABLE pedidos ADD COLUMN de_nota TEXT NOT NULL DEFAULT '';
ALTER TABLE pedidos ADD COLUMN de_contacto TEXT NOT NULL DEFAULT '';
ALTER TABLE pedidos ADD COLUMN de_tel TEXT NOT NULL DEFAULT '';
ALTER TABLE pedidos ADD COLUMN de_horario TEXT NOT NULL DEFAULT '';
ALTER TABLE pedidos ADD COLUMN para_horario TEXT NOT NULL DEFAULT '';
ALTER TABLE pedidos ADD COLUMN paquetes INTEGER NOT NULL DEFAULT 1;
ALTER TABLE pedidos ADD COLUMN peso REAL;
ALTER TABLE pedidos ADD COLUMN valor REAL;
ALTER TABLE pedidos ADD COLUMN envio_pagado INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pedidos ADD COLUMN voy INTEGER;
