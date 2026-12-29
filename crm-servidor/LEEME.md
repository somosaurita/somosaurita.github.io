# CRM de Somos Aurita

Una sola bandeja para WhatsApp (varios números), Instagram, Facebook y TikTok, con AURA e Italiana separadas por persona.

| Parte | Carpeta | Dónde corre |
|---|---|---|
| Pantalla | `crm/` | GitHub Pages, dentro del hub |
| Servidor y base de datos | `crm-servidor/` | Cloudflare Workers + D1, plan gratis |
| WhatsApp por QR | `crm-whatsapp/` | Un Ubuntu en la nube con Docker |

GitHub guarda y publica todo, pero no puede recibir mensajes: Pages solo entrega archivos y sus reglas no permiten usar Actions como servidor. De eso se encarga Cloudflare.

Este repositorio es público: las claves van solo en los secretos de GitHub, nunca en un archivo.

## Encenderlo

Los secretos se agregan en GitHub: Settings, Secrets and variables, Actions.

1. **Cloudflare.** Crear la cuenta, abrir Workers una vez para elegir el subdominio `workers.dev` y crear una clave con permiso de edición en Workers Scripts, D1 y lectura de la cuenta. Secretos: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.
2. **Llave de emergencia.** Secreto `CRM_ADMIN`: 64 letras (a-f) y números. Abre el CRM si fallara el acceso normal.
3. En Actions, correr «Publicar servidor del CRM». Al terminar, el botón CRM aparece en el hub.
4. Quien ya entró a Somos Aurita abre el CRM sin escribir nada; la primera vez queda registrado solo, con sus marcas. Quien sale de `llaves.json` pierde el CRM en unos 10 minutos.

Quien administra ve todos los leads, a qué hora entra cada persona y desde qué equipo. Los demás ven sus leads y los que nadie atiende. Cada cuenta puede tener una o varias personas que la atienden: los leads nuevos se reparten por turnos. Cada quien puede conectar su propio WhatsApp y lo que llegue ahí es suyo.

Hay tres embudos: ventas, cruce de pagos y logística. Cuando un lead pasa a «Pago reportado» nace su tarjeta en el cruce de pagos, y cuando pasa a «Preparación y logística», su tarjeta de logística; todo el equipo de la marca las ve. Para marcar un pago como «Cruzado» hace falta el N° de recibo, y el CRM avisa si la referencia ya está en otro pago. Cada cambio queda con quién y cuándo.

Para reconocer la sesión, el navegador envía la llave del panel y el servidor comprueba que abre el candado de esa marca (`candados/`, que arma `armar.js`). Si alguien abre el CRM sin sesión, entra con usuario y clave; la clave no sale del navegador.

Si se cambia un secreto, hay que volver a correr ese flujo.

## Conectar las redes

La dirección del servidor queda en `crm/config.json`.

- **Instagram y Facebook.** Secreto `META_SECRETO` (la clave secreta de la app «AURA CRM») y pegar en el CRM la clave de cada red: la de Facebook sale del Explorador de la API Graph; la de Instagram, de «API setup with Unified login» en la app (por la vía de Facebook, Meta no entrega chats de Instagram sin verificar la app). Cada minuto el servidor pregunta por los chats nuevos y copia una página de los anteriores (20 chats con sus últimos 10 mensajes) hasta tenerlos todos; no hace falta publicar ni verificar la app. En Instagram hay que permitir el acceso a los mensajes. Para recibirlos al instante, con la app verificada: secreto `META_VERIFICACION` (una palabra inventada) y, en la app de Meta, webhooks de Página e Instagram hacia `<servidor>/entrada/meta` con esa misma palabra y los campos `messages` y `message_echoes`.
- **WhatsApp.** En el servidor Ubuntu, con las puertas 80 y 443 abiertas en la red de la nube: clonar este repositorio y correr `bash crm-whatsapp/instalar.sh`. Muestra los valores de `WAHA_URL` y `WAHA_CLAVE`. Después, cada número se agrega desde el CRM con su QR.
- **TikTok por Zernio** (la vía en uso, `src/zernio.js`). Zernio ya tiene la app aprobada por TikTok. Un administrador crea la cuenta en zernio.com, copia una clave de API y la pega en Configuración; el CRM crea el perfil de la marca y los avisos firmados (`<servidor>/entrada/zernio`) y abre el inicio de sesión de TikTok. La clave queda cifrada en la base. La cuenta de TikTok debe tener acceso avanzado o ser empresa verificada. TikTok solo deja responder a quien escribió, hasta 48 horas después y con 10 mensajes como máximo.
- **TikTok con app propia.** Requiere una app aprobada con Business Messaging. Dirección de vuelta: `<servidor>/tiktok/vuelta`. Secretos `TIKTOK_APP` y `TIKTOK_SECRETO`.

WhatsApp por QR no es una conexión oficial y WhatsApp puede bloquear un número. El CRM reduce el riesgo: solo responde a quien ya escribió, no hace envíos masivos e ignora grupos. Conviene empezar con un número secundario.

## Probar

`node pruebas/probar.mjs` corre todo con redes de mentira. Con `--dejar` queda encendido, con datos inventados, en http://localhost:8788/crm/.

## Seguimiento (22-dic-2026, tomado de Kommo, Odoo y Bitrix24)
- `src/seguimiento.js`: sección «Hoy» (esperan respuesta, tareas, por retomar), motivos de pérdida y reporte de la semana. Los días en que se enfría cada etapa están en `ENFRIA`; los motivos, en `MOTIVOS`. Nada de esto le escribe a un cliente.
- `respuestas`: una fila por cada vez que se contesta a quien esperaba. De ahí sale cuánto tarda cada persona (mediana). «No necesita respuesta» quita la espera sin contar como respuesta.
- Los índices de `espera`, `cerrado` y `hecha` son parciales: la consulta debe decir `espera>0` tal cual, además del parámetro, o la base recorre todos los chats.
- `src/avisos.js`: avisos al teléfono con la página cerrada (Web Push). Van cifrados para cada navegador (RFC 8291) y solo llevan cifras y el número interno del chat: ni el nombre ni el mensaje del cliente. De 8 a. m. a 8 p. m.: mensaje nuevo (máximo cada 2 minutos), 15 minutos esperando (máximo cada media hora), recordatorio a las 2 horas, tarea a su hora, y a quien administra cuando un cliente del equipo pasa 1 hora (máximo cada hora). Las llaves se crean solas y quedan cifradas en `ajustes`. En iPhone hay que agregar la página a inicio.
- Copias: la base de Cloudflare guarda 30 días de historia (Time Travel). Para volver atrás: `wrangler d1 time-travel restore aurita-crm --timestamp=...`. Reescribe toda la base: solo con orden de Juan Pablo.

## Responder a tiempo (28-dic-2026)
- `GET novedades`: lo que la pantalla abierta consulta cada 20 segundos, también con la pestaña atrás. Suena, muestra un cartel y pone el número en la pestaña.
- `GET siguiente`: la cola «Responder uno por uno». Primero los del último día, por orden de llegada; después los demás, del más nuevo al más viejo.
- `src/rapidas.js`: respuestas rápidas del equipo (las cambia quien administra) y propias. Se ponen en la caja con «/» o el botón; siempre las envía una persona. `{nombre}` y `{asesor}` se llenan solos.
- `POST despedidos`: quita juntos los chats donde el cliente solo dio las gracias. Un «ok» o un 👍 no cuentan: pueden ser un «sí».
- `GET atrasos` y `POST recordar`: solo administradores. El recordatorio le llega a la persona del equipo, nunca a un cliente.
- Archivos que se mandan (`salida` en `src/archivos.js`): WhatsApp hasta 8 MB, audios, video MP4 y documentos; Facebook 1,3 MB, audios y documentos; Instagram 1,3 MB, solo audios; TikTok solo fotos. Las notas de voz de Chrome salen en WebM y `crm/audio.js` las pasa a Ogg. Si cambia `/api/sendArchivo`, publicar whatsapp-nube primero.

## Recuperar los chats de un WhatsApp quitado
«Quitar» no borra: esconde la cuenta con sus chats. Solo administradores:
- `GET /api/quitados`: qué cuentas quitadas guardan chats.
- `POST /api/recuperar {de, a, probar:true}`: cuántos clientes y mensajes coinciden, sin mover nada. Si no coincide ninguno, puede ser otro número.
- `POST /api/recuperar {de, a}`: pasa los chats a la cuenta nueva del mismo número y une a los clientes repetidos.
- `POST /api/recuperar {de}`: vuelve la misma cuenta; «Ver estado» prepara su código.
