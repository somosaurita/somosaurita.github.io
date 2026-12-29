-- La API no entrega los traslados entre cajas (probado el 29-dic-2026 con el TRC 254): ya no hace falta guardar sus respuestas.
DROP TABLE lecturas;
UPDATE ajustes SET valor=valor+1 WHERE clave='version';
