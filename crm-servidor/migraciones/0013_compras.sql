-- Cada compra del cliente es su propia oportunidad. «vez» es su número dentro del chat: 1, 2, 3…
-- La más nueva vive en «conversaciones»; al empezar otra, la anterior pasa a «ventas» con lo que tenía. Lo de antes queda como la compra 1.
CREATE TABLE ventas (
  conv_id INTEGER NOT NULL REFERENCES conversaciones(id), vez INTEGER NOT NULL, etapa TEXT NOT NULL, estado TEXT NOT NULL,
  valor REAL NOT NULL DEFAULT 0, motivo TEXT NOT NULL DEFAULT '', cerrado INTEGER NOT NULL DEFAULT 0, empezo INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (conv_id, vez)
) WITHOUT ROWID;
CREATE INDEX ventas_cerrado ON ventas (cerrado) WHERE cerrado>0;
ALTER TABLE conversaciones ADD COLUMN vez INTEGER NOT NULL DEFAULT 1;
ALTER TABLE conversaciones ADD COLUMN empezo INTEGER NOT NULL DEFAULT 0;  -- cuándo empezó esta compra; 0 = cuando llegó el cliente
ALTER TABLE tareas ADD COLUMN vez INTEGER NOT NULL DEFAULT 1;
ALTER TABLE notas ADD COLUMN vez INTEGER NOT NULL DEFAULT 1;
ALTER TABLE tarjetas ADD COLUMN vez INTEGER NOT NULL DEFAULT 1;
ALTER TABLE pagos ADD COLUMN vez INTEGER NOT NULL DEFAULT 1;
