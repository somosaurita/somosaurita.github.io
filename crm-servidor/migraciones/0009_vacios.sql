-- Para encontrar rápido los mensajes que Meta avisó sin decir qué traen, y completarlos.
CREATE INDEX msg_vacio ON mensajes (id) WHERE texto='' AND adjunto='';
