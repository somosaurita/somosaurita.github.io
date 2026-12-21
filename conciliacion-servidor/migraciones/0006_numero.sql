-- Para abrir un aparato nuevo sin clave ni cámara: un número corto que da la computadora. Vence en 10 minutos y sirve una vez.
ALTER TABLE personas ADD COLUMN numero TEXT;
ALTER TABLE personas ADD COLUMN numero_vence INTEGER;
