-- La IA mueve las oportunidades: hasta qué mensaje leyó cada chat, y cuándo movió la etapa una persona (eso manda).
ALTER TABLE conversaciones ADD COLUMN leyo INTEGER NOT NULL DEFAULT 0;
ALTER TABLE conversaciones ADD COLUMN fijo INTEGER NOT NULL DEFAULT 0;
CREATE TABLE ajustes (clave TEXT PRIMARY KEY, valor TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE ia_uso (dia TEXT PRIMARY KEY, neuronas REAL NOT NULL, chats INTEGER NOT NULL) WITHOUT ROWID;
