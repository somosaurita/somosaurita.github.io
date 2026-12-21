-- Qué pedido de POS Gold salió en cada viaje de DI RUTA, cuando lo elige una persona. «pedidos» guarda también cliente y asesor,
-- porque la lista de POS Gold solo alcanza unos días.
CREATE TABLE diruta (viaje TEXT PRIMARY KEY, pedidos TEXT NOT NULL, cuando INTEGER NOT NULL);
