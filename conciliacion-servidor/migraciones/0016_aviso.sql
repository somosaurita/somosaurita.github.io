-- Un aviso para quienes pasan del Excel a la plataforma: 1 = por leer; si no, cuándo tocó «Entendido» (0 = no le toca).
ALTER TABLE personas ADD COLUMN aviso INTEGER NOT NULL DEFAULT 0;
UPDATE personas SET aviso=1 WHERE usuario IN ('kelwin', 'gabriela', 'miller');
