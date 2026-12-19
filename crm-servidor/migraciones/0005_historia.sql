-- Por dónde va la copia de los chats anteriores de cada cuenta: {despues, dia, filas} mientras copia, {fin:1} al terminar.
ALTER TABLE canales ADD COLUMN historia TEXT NOT NULL DEFAULT '';
