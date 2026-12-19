-- El CRM pregunta a Meta cada minuto: busca rápido qué mensajes ya tiene y anota si una cuenta dejó de responder.
CREATE INDEX msg_ext ON mensajes (ext_id);
ALTER TABLE canales ADD COLUMN falla TEXT NOT NULL DEFAULT '';
