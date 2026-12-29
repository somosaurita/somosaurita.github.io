-- 1 cuando lo pidió un comercio desde su pantalla: DI RUTA tiene que elegir quién lo lleva.
ALTER TABLE pedidos ADD COLUMN solicitud INTEGER NOT NULL DEFAULT 0;
