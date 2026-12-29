-- Repartidor de prueba: nadie lo maneja. Al asignarle un pedido recorre la ruta solo, para ver cómo funciona todo.
ALTER TABLE personas ADD COLUMN prueba INTEGER NOT NULL DEFAULT 0;
INSERT INTO personas (nombre, vehiculo, rol, prueba, entro) VALUES ('Repartidor de prueba', 'Moto de prueba', 'repartidor', 1, CAST(strftime('%s','now') AS INTEGER) * 1000);
-- ruta: los puntos por calle y en qué parte del camino se recoge. visto: última vez que alguien la estaba mirando.
CREATE TABLE recorridos (pedido INTEGER PRIMARY KEY, inicio INTEGER NOT NULL, visto INTEGER NOT NULL, ruta TEXT NOT NULL);
