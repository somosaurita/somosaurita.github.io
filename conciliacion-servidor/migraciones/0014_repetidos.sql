-- Septiembre a noviembre, comparado con la hoja del equipo (28-dic-2026). Nada de esto cambia lo que hay hoy en el banco: el ajuste compensa.
-- 1) Dos pagos distintos del mismo monto quedaron con la misma referencia y contaban como uno: la del segundo es 7573.
UPDATE cajas SET ajuste_bs=ajuste_bs-394000000 WHERE id=51 AND ajuste_bs IS NOT NULL AND EXISTS (SELECT 1 FROM pos WHERE documento='RCBS 3351' AND referencia='2119');
UPDATE pos SET referencia='7573' WHERE documento='RCBS 3351' AND referencia='2119';
-- 2) Traslados hechos y devueltos el mismo día: por el banco no pasó nada.
UPDATE cajas SET ajuste_bs=ajuste_bs+2396070000 WHERE id=51 AND ajuste_bs IS NOT NULL AND EXISTS (SELECT 1 FROM pos WHERE documento='TRC 195' AND bolivares=2396070000);
UPDATE pos SET bolivares=NULL, tasa=NULL, comision=NULL WHERE documento IN ('TRC 81','TRC 82','TRC 194','TRC 195');
UPDATE ajustes SET valor=valor+1 WHERE clave='version';
