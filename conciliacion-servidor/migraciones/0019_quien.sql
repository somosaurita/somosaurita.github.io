-- Para saber quién cambió un recibo o un pago en POS Gold: entre qué dos lecturas pasó. «bueno» es la última lectura entendida y «previo» la anterior.
ALTER TABLE api ADD COLUMN bueno INTEGER;
ALTER TABLE api ADD COLUMN previo INTEGER;
ALTER TABLE historial ADD COLUMN desde INTEGER;
