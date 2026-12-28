-- Para responder a tiempo: avisos con cifras, respuestas rápidas del equipo y archivos que se mandan desde el CRM.
ALTER TABLE equipos_aviso ADD COLUMN llave TEXT NOT NULL DEFAULT '';        -- con esto se cifra el aviso para ese navegador
ALTER TABLE equipos_aviso ADD COLUMN auth TEXT NOT NULL DEFAULT '';
ALTER TABLE equipos_aviso ADD COLUMN nuevo INTEGER NOT NULL DEFAULT 0;      -- último aviso de mensaje nuevo
ALTER TABLE equipos_aviso ADD COLUMN supervisa INTEGER NOT NULL DEFAULT 0;  -- último aviso a quien administra
ALTER TABLE fotos ADD COLUMN mime TEXT NOT NULL DEFAULT 'image/jpeg';

-- Con usuario es solo de esa persona; sin usuario, de todo el equipo de la marca.
CREATE TABLE rapidas (id INTEGER PRIMARY KEY, marca TEXT NOT NULL, usuario TEXT NOT NULL DEFAULT '', titulo TEXT NOT NULL, texto TEXT NOT NULL, creado INTEGER NOT NULL);
CREATE INDEX rap_marca ON rapidas (marca, usuario);
INSERT INTO rapidas (marca, titulo, texto, creado)
  SELECT m.column1, t.column1, t.column2, 1 FROM (VALUES ('aura'), ('italiana')) m CROSS JOIN (VALUES
    ('Saludo', '¡Hola, {nombre}! Soy {asesor}. Gracias por escribirnos. ¿En qué te ayudo?'),
    ('Disculpa la demora', 'Hola, {nombre}. Disculpa la demora, ya estoy contigo. ¿Todavía te interesa?'),
    ('Ya te reviso', 'Dame unos minutos, lo reviso y te confirmo por aquí.'),
    ('Ciudad y entrega', '¿Para qué ciudad sería y cómo prefieres recibirlo?'),
    ('Recibí tu comprobante', 'Recibí tu comprobante. Lo reviso y te confirmo.'),
    ('¿Qué decidiste?', 'Hola, {nombre}. ¿Pudiste decidir? Si tienes alguna duda, te ayudo.')) t;
