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
2. **Llave de administrador.** Secreto `CRM_ADMIN`: 32 letras y números o más, sin espacios. Con ella se entra la primera vez.
3. En Actions, correr «Publicar servidor del CRM». Al terminar, el botón CRM aparece en el hub.
4. Entrar con la llave y crear en «Canales y equipo» un enlace para cada persona.

Si se cambia un secreto, hay que volver a correr ese flujo.

## Conectar las redes

La dirección del servidor queda en `crm/config.json`.

- **Instagram y Facebook.** Secretos `META_APP`, `META_SECRETO` y `META_VERIFICACION` (una palabra inventada). En la app de Meta, webhooks de Página e Instagram hacia `<servidor>/entrada/meta` con esa misma palabra y los campos `messages` y `message_echoes`. La app debe estar en modo Activo. Luego se pega la clave de la página en el CRM.
- **WhatsApp.** En el servidor Ubuntu, con las puertas 80 y 443 abiertas en la red de la nube: clonar este repositorio y correr `bash crm-whatsapp/instalar.sh`. Muestra los valores de `WAHA_URL` y `WAHA_CLAVE`. Después, cada número se agrega desde el CRM con su QR.
- **TikTok.** Requiere una app aprobada con Business Messaging. Dirección de vuelta: `<servidor>/tiktok/vuelta`. Secretos `TIKTOK_APP` y `TIKTOK_SECRETO`.

WhatsApp por QR no es una conexión oficial y WhatsApp puede bloquear un número. El CRM reduce el riesgo: solo responde a quien ya escribió, no hace envíos masivos e ignora grupos. Conviene empezar con un número secundario.

## Probar

`node pruebas/probar.mjs` corre todo con redes de mentira. Con `--dejar` queda encendido, con datos inventados, en http://localhost:8788/crm/.
