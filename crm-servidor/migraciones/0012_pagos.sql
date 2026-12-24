-- Pagos que Conciliación cruzó con un chat. «documento» es el recibo de POS Gold; los montos van en centavos.
-- confirmado=0: otro pago del mismo cliente que ya estaba en POS Gold; cuenta en su historial, pero nadie lo ha cruzado.
CREATE TABLE pagos (documento TEXT PRIMARY KEY, conv_id INTEGER NOT NULL REFERENCES conversaciones(id), fecha TEXT NOT NULL,
  bs INTEGER NOT NULL DEFAULT 0, usd INTEGER NOT NULL, referencia TEXT NOT NULL DEFAULT '', factura TEXT NOT NULL DEFAULT '',
  confirmado INTEGER NOT NULL DEFAULT 0, por TEXT NOT NULL DEFAULT '') WITHOUT ROWID;
CREATE INDEX pagos_conv ON pagos (conv_id, fecha DESC);
