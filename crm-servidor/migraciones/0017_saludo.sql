-- El saludo automático de WhatsApp ya no cuenta como respuesta: esos clientes de los últimos 7 días vuelven a «Por responder».
UPDATE conversaciones SET espera=falta, sin_leer=MAX(sin_leer,1), cambio=unixepoch()*1000
  WHERE espera=0 AND falta > unixepoch()*1000 - 604800000 AND canal_id IN (SELECT id FROM canales WHERE tipo='whatsapp')
    AND NOT EXISTS (SELECT 1 FROM notas n WHERE n.de='lead' AND n.ref=conversaciones.id AND n.texto='Marcó que no necesita respuesta' AND n.fecha>=conversaciones.falta);
