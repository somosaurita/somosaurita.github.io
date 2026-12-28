// Sube fotos, audios, videos y documentos cifrados a WhatsApp. Baileys lo hace pasando por archivos en disco, y aquí no hay disco: se hace en memoria.
import { createCipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import { getMediaKeys } from '@whiskeysockets/baileys';

const RUTA = { image: 'image', audio: 'audio', video: 'video', file: 'document' };

export async function cifrarFoto(foto, mediaKey = randomBytes(32), llave = 'image') {
  const { cipherKey, iv, macKey } = await getMediaKeys(mediaKey, llave);
  const aes = createCipheriv('aes-256-cbc', cipherKey, iv), cifrada = Buffer.concat([aes.update(foto), aes.final()]);
  const cuerpo = Buffer.concat([cifrada, createHmac('sha256', macKey).update(iv).update(cifrada).digest().subarray(0, 10)]);
  const huella = (b) => createHash('sha256').update(b).digest();
  return { cuerpo, mediaKey, fileSha256: huella(foto), fileEncSha256: huella(cuerpo) };
}

/** Lo cifra, lo sube y devuelve lo que es igual en todos los tipos de archivo. */
async function subir(sock, claro, llave, pedir) {
  const { cuerpo, ...claves } = await cifrarFoto(claro, undefined, llave);
  const ficha = claves.fileEncSha256.toString('base64url');
  let falla = '';
  for (const otra of [false, true]) {
    const con = await sock.refreshMediaConn(otra);
    for (const { hostname } of con.hosts) {
      try {
        const r = await pedir(`https://${hostname}/mms/${llave}/${ficha}?auth=${encodeURIComponent(con.auth)}&token=${ficha}`, {
          method: 'POST', body: cuerpo, headers: { 'content-type': 'application/octet-stream', origin: 'https://web.whatsapp.com' }, signal: AbortSignal.timeout(llave === 'image' ? 20000 : 60000),
        });
        const j = await r.json().catch(() => ({}));
        if (j.url && j.direct_path) return { ...claves, url: j.url, directPath: j.direct_path, fileLength: claro.length, mediaKeyTimestamp: Math.floor(Date.now() / 1000) };
        falla = 'respondió ' + r.status;
      } catch (e) { falla = e.name; }
    }
  }
  console.error('archivo', falla);
  throw new Error(llave === 'image' ? 'no se pudo subir la foto. Intenta de nuevo.' : 'no se pudo subir el archivo. Intenta de nuevo.');
}

/** Devuelve el «imageMessage» listo para mandar. */
export const subirFoto = async (sock, { datos, mini, ancho, alto }, texto, pedir = fetch) => ({
  ...await subir(sock, Buffer.from(datos, 'base64'), 'image', pedir), mimetype: 'image/jpeg',
  ...(texto && { caption: texto }), ...(ancho > 0 && alto > 0 && { width: Math.round(ancho), height: Math.round(alto) }), ...(mini && { jpegThumbnail: Buffer.from(mini, 'base64') }),
});

/** Un audio, un video o un documento: el mensaje completo, con el nombre que usa WhatsApp para cada uno. */
export async function subirArchivo(sock, { clase, mime, datos, nombre, voz, segundos }, texto, pedir = fetch) {
  const base = { ...await subir(sock, Buffer.from(datos, 'base64'), RUTA[clase], pedir), mimetype: mime };
  if (clase === 'audio') return { audioMessage: { ...base, ptt: !!voz, ...(segundos > 0 && { seconds: segundos }) } };
  if (clase === 'video') return { videoMessage: { ...base, ...(segundos > 0 && { seconds: segundos }), ...(texto && { caption: texto }) } };
  return { documentMessage: { ...base, fileName: nombre, title: nombre, ...(texto && { caption: texto }) } };
}
