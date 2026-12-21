-- Pedidos que vienen de DI RUTA. «externo» = allá ya tiene repartidor: estado, repartidor y horas los manda DI RUTA.
ALTER TABLE pedidos ADD COLUMN viaje TEXT;
ALTER TABLE pedidos ADD COLUMN externo INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX pedidos_viaje ON pedidos (viaje) WHERE viaje IS NOT NULL;
