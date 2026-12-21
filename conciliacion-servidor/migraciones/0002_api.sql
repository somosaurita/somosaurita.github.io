-- Lo que se lee por la API de POS Gold, tal como vino. «aplicado» = la versión que ya pasó a «pos».
CREATE TABLE api (documento TEXT PRIMARY KEY, tipo TEXT NOT NULL, numero INTEGER NOT NULL, visto INTEGER NOT NULL, faltas INTEGER NOT NULL DEFAULT 0,
  fecha TEXT, crudo TEXT, aplicado TEXT, conector TEXT);
CREATE INDEX api_tipo ON api (tipo, numero);
CREATE INDEX api_visto ON api (fecha, visto);
-- El lector de la nube también envía datos, con su propia llave. De ella aquí solo está la huella.
ALTER TABLE conectores ADD COLUMN via TEXT NOT NULL DEFAULT 'navegador';
-- api_activa: 0 = solo compara; 1 = lo leído también entra en los movimientos.
INSERT INTO ajustes VALUES ('api_activa', 0), ('api_revisado', 0);
INSERT INTO conectores (llave, por, creado, via) VALUES ('cb1eab62add01e17ba563213176ed1171f856a9bf18f1db54f2c5f6a59fbf77b', 'Lector de la nube', 1797864200000, 'nube');
