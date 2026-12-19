-- Las etiquetas de WhatsApp Business de cada chat, y la lista con color y cuántos chats tiene cada una en su cuenta.
ALTER TABLE conversaciones ADD COLUMN etiquetas TEXT NOT NULL DEFAULT '[]';
ALTER TABLE canales ADD COLUMN etiquetas TEXT NOT NULL DEFAULT '[]';
