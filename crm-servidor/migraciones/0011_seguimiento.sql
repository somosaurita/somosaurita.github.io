-- Lo que se tomó de Kommo, Odoo y Bitrix24: tareas por cliente, tiempo de cada respuesta, por qué se pierde una venta y avisos al equipo.
CREATE TABLE tareas (
  id INTEGER PRIMARY KEY, conv_id INTEGER NOT NULL REFERENCES conversaciones(id), texto TEXT NOT NULL, vence INTEGER NOT NULL,
  creo TEXT NOT NULL, creado INTEGER NOT NULL, hecha INTEGER NOT NULL DEFAULT 0, hizo TEXT NOT NULL DEFAULT ''
);
CREATE INDEX tar_pendientes ON tareas (vence) WHERE hecha=0;
CREATE INDEX tar_conv ON tareas (conv_id, hecha);
CREATE INDEX tar_hechas ON tareas (hecha) WHERE hecha>0;

-- Una fila por cada vez que se le contestó a un cliente que esperaba.
CREATE TABLE respuestas (id INTEGER PRIMARY KEY, conv_id INTEGER NOT NULL, fecha INTEGER NOT NULL, tardo INTEGER NOT NULL);
CREATE INDEX resp_fecha ON respuestas (fecha);
-- Las de los últimos 30 días salen de los mensajes que ya están.
INSERT INTO respuestas (conv_id, fecha, tardo)
  SELECT conv_id, fin, fin-ini FROM (
    SELECT conv_id, MIN(CASE WHEN entrante=1 THEN fecha END) AS ini, MAX(CASE WHEN entrante=0 THEN fecha END) AS fin FROM (
      SELECT conv_id, entrante, fecha, SUM(entrante=0) OVER (PARTITION BY conv_id ORDER BY fecha, id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS tramo
      FROM mensajes WHERE fecha > unixepoch()*1000 - 2592000000
    ) GROUP BY conv_id, IFNULL(tramo,0)
  ) WHERE ini IS NOT NULL AND fin > ini;

ALTER TABLE conversaciones ADD COLUMN motivo TEXT NOT NULL DEFAULT '';     -- por qué se perdió
ALTER TABLE conversaciones ADD COLUMN cerrado INTEGER NOT NULL DEFAULT 0;  -- cuándo se ganó o se perdió
UPDATE conversaciones SET cerrado=ultimo WHERE estado<>'abierto';
CREATE INDEX conv_espera ON conversaciones (espera) WHERE espera>0;
CREATE INDEX conv_etapa ON conversaciones (etapa, ultimo);
CREATE INDEX conv_cerrado ON conversaciones (cerrado) WHERE cerrado>0;

-- Teléfonos y computadoras que pidieron avisos.
CREATE TABLE equipos_aviso (punto TEXT PRIMARY KEY, usuario TEXT NOT NULL, creado INTEGER NOT NULL, avisado INTEGER NOT NULL DEFAULT 0) WITHOUT ROWID;
