-- Qué pago es de qué chat del CRM. Un pago repartido en varios recibos se cruza completo: todos llevan el mismo «principal».
CREATE TABLE cruces (documento TEXT PRIMARY KEY, principal TEXT NOT NULL, conv_id INTEGER NOT NULL, chat TEXT NOT NULL, por TEXT NOT NULL, cuando INTEGER NOT NULL) WITHOUT ROWID;
CREATE INDEX cruces_principal ON cruces (principal);
-- El chat de cada cliente de POS Gold: se confirma una vez y después se propone solo.
CREATE TABLE clientes (tercero TEXT PRIMARY KEY, conv_id INTEGER NOT NULL, chat TEXT NOT NULL, por TEXT NOT NULL, cuando INTEGER NOT NULL) WITHOUT ROWID;
