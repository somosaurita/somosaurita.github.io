-- Una diferencia cambiaria no mueve bolívares: en cinco se había leído como pago el saldo que venía copiado de la hoja.
-- Todas son de antes del 21-dic, así que lo que hay hoy en el banco no cambia.
UPDATE cajas SET ajuste_bs=ajuste_bs-(SELECT COALESCE(SUM(bolivares),0) FROM pos WHERE caja=51 AND nat='C' AND detalle LIKE 'DIFERENCIA CAMBIARIA%' AND bolivares IS NOT NULL AND fecha<'2026-12-01') WHERE id=51 AND ajuste_bs IS NOT NULL;
UPDATE pos SET bolivares=NULL, tasa=NULL WHERE caja=51 AND nat='C' AND detalle LIKE 'DIFERENCIA CAMBIARIA%' AND bolivares IS NOT NULL AND fecha<'2026-12-01';
UPDATE ajustes SET valor=valor+1 WHERE clave='version';
