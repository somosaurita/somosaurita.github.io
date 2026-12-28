-- Trazabilidad: lo que alguien cambia dentro de POS Gold también queda en el historial. efecto = [[caja, centavos que la movió]].
ALTER TABLE historial ADD COLUMN origen TEXT NOT NULL DEFAULT '';
ALTER TABLE historial ADD COLUMN efecto TEXT NOT NULL DEFAULT '[]';
