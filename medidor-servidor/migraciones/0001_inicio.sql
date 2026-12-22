-- Contador de la web de AURA. Sin nombres, teléfonos, correos ni direcciones IP.
-- «visitante» solo existe si la persona aceptó las cookies. «interno» = aparato del equipo.
CREATE TABLE visitas (id TEXT PRIMARY KEY, visitante TEXT, dia TEXT NOT NULL, inicio INTEGER NOT NULL, fin INTEGER NOT NULL,
  canal TEXT NOT NULL, campana TEXT NOT NULL DEFAULT '', anuncio TEXT NOT NULL DEFAULT '', lugar TEXT NOT NULL DEFAULT '', entrada TEXT NOT NULL DEFAULT '',
  movil INTEGER NOT NULL DEFAULT 0, interno INTEGER NOT NULL DEFAULT 0, segundos INTEGER NOT NULL DEFAULT 0, baja INTEGER NOT NULL DEFAULT 0,
  paginas INTEGER NOT NULL DEFAULT 0, toques INTEGER NOT NULL DEFAULT 0, productos INTEGER NOT NULL DEFAULT 0, carritos INTEGER NOT NULL DEFAULT 0,
  pedido INTEGER NOT NULL DEFAULT 0, whatsapp INTEGER NOT NULL DEFAULT 0, cotizo INTEGER NOT NULL DEFAULT 0, monto INTEGER NOT NULL DEFAULT 0, eventos INTEGER NOT NULL DEFAULT 0) WITHOUT ROWID;
CREATE INDEX visitas_dia ON visitas (dia);
-- pagina, producto, carrito, busca, toca, pedido, whatsapp, cotiza
CREATE TABLE eventos (id INTEGER PRIMARY KEY, visita TEXT NOT NULL, dia TEXT NOT NULL, tipo TEXT NOT NULL, que TEXT NOT NULL);
CREATE INDEX eventos_dia ON eventos (dia, tipo);
CREATE TABLE secciones (visita TEXT NOT NULL, seccion TEXT NOT NULL, dia TEXT NOT NULL, segundos INTEGER NOT NULL, PRIMARY KEY (visita, seccion)) WITHOUT ROWID;
CREATE INDEX secciones_dia ON secciones (dia);
