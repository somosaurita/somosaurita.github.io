-- CRM de DI RUTA. Los chats viven aquí, nunca en el CRM de AURA e Italiana.
-- clave: con ella firma el servicio de WhatsApp cada aviso de ese número.
CREATE TABLE numeros (id INTEGER PRIMARY KEY, sesion TEXT UNIQUE NOT NULL, clave TEXT NOT NULL, estado TEXT NOT NULL DEFAULT 'esperando', creado INTEGER NOT NULL, activo INTEGER NOT NULL DEFAULT 1);
-- oculto: un contacto que se sacó del CRM. No se vuelve a guardar nada suyo.
CREATE TABLE chats (id INTEGER PRIMARY KEY AUTOINCREMENT, contacto TEXT UNIQUE NOT NULL, nombre TEXT NOT NULL DEFAULT '', telefono TEXT NOT NULL DEFAULT '', tel10 TEXT NOT NULL DEFAULT '', etapa TEXT NOT NULL DEFAULT 'Nuevo', nota TEXT NOT NULL DEFAULT '',
  creado INTEGER NOT NULL, ultimo INTEGER NOT NULL DEFAULT 0, ultimo_texto TEXT NOT NULL DEFAULT '', ultimo_mio INTEGER NOT NULL DEFAULT 0, sin_leer INTEGER NOT NULL DEFAULT 0, oculto INTEGER NOT NULL DEFAULT 0);
CREATE INDEX chats_ultimo ON chats (oculto, ultimo);
CREATE TABLE mensajes (id INTEGER PRIMARY KEY AUTOINCREMENT, chat INTEGER NOT NULL, ext_id TEXT NOT NULL, sesion TEXT NOT NULL, mio INTEGER NOT NULL, texto TEXT NOT NULL, adjunto TEXT NOT NULL DEFAULT '', fecha INTEGER NOT NULL, quien TEXT NOT NULL DEFAULT '', UNIQUE (chat, ext_id));
CREATE INDEX mensajes_chat ON mensajes (chat, fecha);

-- Mensajes predeterminados. paso y para: cuándo y a quién va. solo = sale sin que nadie toque nada.
CREATE TABLE listos (id INTEGER PRIMARY KEY AUTOINCREMENT, titulo TEXT NOT NULL, texto TEXT NOT NULL, paso TEXT NOT NULL DEFAULT '', para TEXT NOT NULL DEFAULT '', solo INTEGER NOT NULL DEFAULT 0);
INSERT INTO listos (titulo, texto, paso, para) VALUES
  ('Recibimos tu pedido', 'Hola, {nombre}. DI RUTA recibió tu pedido de {comercio}. Aquí puedes ver en qué va: {enlace}', 'creado', 'cliente'),
  ('Va en camino', 'Hola, {nombre}. Tu pedido de {comercio} va en camino con {repartidor}. Míralo en el mapa: {enlace} {cobrar}', 'en_camino', 'cliente'),
  ('Entregado', 'Hola, {nombre}. Tu pedido de {comercio} ya fue entregado. ¡Gracias por recibirlo con DI RUTA!', 'entregado', 'cliente'),
  ('Vamos a recoger', 'Hola, {comercio}. {repartidor} va a recoger el pedido de {nombre}. Por favor, tenlo listo.', 'voy', 'comercio'),
  ('Tu cliente ya lo recibió', 'Hola, {comercio}. El pedido de {nombre} ya fue entregado.', 'entregado', 'comercio'),
  ('Saludo', 'Hola, {nombre}. Te escribe DI RUTA. ¿En qué te podemos ayudar?', '', ''),
  ('Qué necesitamos para tu envío', 'Para hacer tu envío necesitamos: la dirección donde se recoge, la dirección de entrega, el nombre y teléfono de quien recibe, y cuántos paquetes son.', '', ''),
  ('Para un comercio nuevo', 'Hola, {nombre}. En DI RUTA recogemos en tu negocio y entregamos a tus clientes, y tú y ellos ven en el mapa por dónde va cada pedido. ¿Cuántos envíos haces por semana?', '', '');
CREATE TABLE avisados (pedido INTEGER NOT NULL, listo INTEGER NOT NULL, PRIMARY KEY (pedido, listo)) WITHOUT ROWID;

-- Los últimos 10 números del teléfono, para saber de quién es un chat.
ALTER TABLE personas ADD COLUMN tel10 TEXT GENERATED ALWAYS AS (substr(replace(replace(replace(replace(replace(telefono,' ',''),'-',''),'.',''),'(',''),')',''),-10)) VIRTUAL;
ALTER TABLE pedidos ADD COLUMN tel10 TEXT GENERATED ALWAYS AS (substr(replace(replace(replace(replace(replace(telefono,' ',''),'-',''),'.',''),'(',''),')',''),-10)) VIRTUAL;
CREATE INDEX personas_tel ON personas (tel10);
CREATE INDEX pedidos_tel ON pedidos (tel10, id);
