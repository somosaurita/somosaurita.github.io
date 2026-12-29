-- Lo que responde la API de POS Gold a cada consulta sobre las cajas y sus traslados.
CREATE TABLE lecturas (consulta TEXT PRIMARY KEY, visto INTEGER NOT NULL, estado INTEGER NOT NULL, respuesta TEXT NOT NULL);
UPDATE ajustes SET valor=valor+1 WHERE clave='version';
