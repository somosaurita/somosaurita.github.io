-- Copia de cada pedido de DI RUTA, para tener el historial completo aunque allá no respondan.
-- «gold» = de quién es según POS Gold: se guarda porque la lista de POS Gold solo alcanza unos días.
CREATE TABLE viajes (id TEXT PRIMARY KEY, creado INTEGER NOT NULL, estado TEXT NOT NULL, datos TEXT NOT NULL, gold TEXT);
CREATE INDEX viajes_creado ON viajes (creado);
