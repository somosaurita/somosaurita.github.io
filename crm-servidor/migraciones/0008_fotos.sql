-- Fotos que el equipo manda desde el CRM. La clave es larga y al azar: es la dirección con la que la ven el cliente y las redes.
CREATE TABLE fotos (clave TEXT PRIMARY KEY, imagen TEXT NOT NULL, fecha INTEGER NOT NULL) WITHOUT ROWID;
