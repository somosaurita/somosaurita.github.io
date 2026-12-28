-- El tiempo de respuesta cuenta solo lo que escribe una persona, y se sabe desde cuándo está caída una cuenta.
ALTER TABLE conversaciones ADD COLUMN falta INTEGER NOT NULL DEFAULT 0;  -- desde cuándo espera a una persona, aunque ya le haya contestado un mensaje automático
ALTER TABLE canales ADD COLUMN cayo INTEGER NOT NULL DEFAULT 0;          -- desde cuándo no funciona; 0 = funciona
ALTER TABLE canales ADD COLUMN aviso INTEGER NOT NULL DEFAULT 0;         -- cuándo se avisó por última vez al teléfono
ALTER TABLE canales ADD COLUMN visto INTEGER NOT NULL DEFAULT 0;         -- última vez que WhatsApp dijo que ese número está conectado
UPDATE canales SET visto=1 WHERE tipo='whatsapp' AND activo=1 AND falla='';
UPDATE canales SET cayo=IFNULL((SELECT MAX(ultimo) FROM conversaciones v WHERE v.canal_id=canales.id), unixepoch()*1000) WHERE activo=1 AND falla<>'';

-- Se vuelven a medir los últimos 40 días con la regla de «automatico» (datos.js).
CREATE TABLE tramos AS
  WITH m AS (
    SELECT m.id, m.conv_id, m.entrante, m.fecha, m.autor, m.texto, c.tipo,
      MAX(CASE WHEN m.entrante=1 THEN m.fecha END) OVER (PARTITION BY m.conv_id ORDER BY m.fecha, m.id) AS ult
    FROM mensajes m JOIN conversaciones v ON v.id=m.conv_id JOIN canales c ON c.id=v.canal_id WHERE m.fecha > unixepoch()*1000 - 3456000000
  ), a AS (
    SELECT id, conv_id, entrante, fecha, entrante=0 AND autor='' AND (
      (tipo IN ('facebook','instagram') AND (IFNULL(fecha-ult,99999999)<60000 OR texto LIKE 'Estás respondiendo % comentario de un usuario%' OR texto LIKE '%Gracias por comentar%' OR texto LIKE 'Etiqueta automática agregada%'))
      OR (tipo='whatsapp' AND IFNULL(fecha-ult,99999999)<60000 AND (texto LIKE '¡Bienvenid%' OR texto LIKE '%Gracias por contactar a %'))) AS auto FROM m
  ), t AS (
    SELECT conv_id, entrante, fecha, auto, IFNULL(SUM(entrante=0 AND auto=0) OVER (PARTITION BY conv_id ORDER BY fecha, id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) AS tramo FROM a
  )
  SELECT conv_id, MIN(CASE WHEN entrante=1 THEN fecha END) AS ini, MAX(CASE WHEN entrante=0 AND auto=0 THEN fecha END) AS fin, MAX(CASE WHEN entrante=0 AND auto=1 THEN 1 ELSE 0 END) AS hubo FROM t GROUP BY conv_id, tramo;
DELETE FROM respuestas;
INSERT INTO respuestas (conv_id, fecha, tardo) SELECT conv_id, fin, fin-ini FROM tramos WHERE ini IS NOT NULL AND fin>ini AND (hubo=0 OR fin-ini<=604800000);
CREATE INDEX resp_conv ON respuestas (conv_id, fecha);
UPDATE conversaciones SET respuesta=IFNULL((SELECT tardo FROM respuestas r WHERE r.conv_id=conversaciones.id ORDER BY r.fecha LIMIT 1),0) WHERE creado > unixepoch()*1000 - 3456000000;
CREATE INDEX tramos_conv ON tramos (conv_id) WHERE fin IS NULL AND ini IS NOT NULL;
UPDATE conversaciones SET falta=espera WHERE espera>0;
-- Quien solo dio las gracias ya se marcó como atendido: ese no espera a nadie.
UPDATE conversaciones SET falta=IFNULL((SELECT ini FROM tramos t WHERE t.conv_id=conversaciones.id AND t.fin IS NULL AND t.ini IS NOT NULL AND t.hubo=1),0) WHERE espera=0 AND ultimo > unixepoch()*1000 - 3456000000;
DROP TABLE tramos;
