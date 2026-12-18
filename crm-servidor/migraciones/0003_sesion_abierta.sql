-- Cada sesión guarda las marcas que abrió. Las anteriores se cierran y vuelven a entrar solas.
ALTER TABLE sesiones ADD COLUMN marcas TEXT NOT NULL DEFAULT '';
UPDATE sesiones SET activa=0;
