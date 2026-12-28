-- Quién cambió por última vez algo anotado a mano, y cuándo.
ALTER TABLE anotados ADD COLUMN editado TEXT NOT NULL DEFAULT '';
