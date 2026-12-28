-- Para dejar el Excel: quién cambió qué y qué decía antes, los meses cerrados y cuándo se cuadraron las cajas con POS Gold.
CREATE TABLE historial (id INTEGER PRIMARY KEY, cuando INTEGER NOT NULL, por TEXT NOT NULL, clave TEXT NOT NULL, que TEXT NOT NULL, cambios TEXT NOT NULL DEFAULT '[]');
CREATE INDEX historial_clave ON historial (clave, id);
CREATE TABLE cierres (mes TEXT PRIMARY KEY, por TEXT NOT NULL, cuando INTEGER NOT NULL);
CREATE TABLE cuadradas (cuando INTEGER PRIMARY KEY, por TEXT NOT NULL, mal INTEGER NOT NULL);
