// Sube una foto cifrada a WhatsApp. Baileys lo hace pasando por archivos en disco, y aquí no hay disco: se hace en memoria.
import { createCipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import { getMediaKeys } from '@whiskeysockets/baileys';

export async function cifrarFoto(foto, mediaKey = randomBytes(32)) {
  const { cipherKey, iv, macKey } = await getMediaKeys(mediaKey, 'image');
  const aes = createCipheriv('aes-256-cbc', cipherKey, iv), cifrada = Buffer.concat([aes.update(foto), aes.final()]);
  const cuerpo = Buffer.concat([cifrada, createHmac('sha256', macKey).update(iv).update(cifrada).digest().subarray(0, 10)]);
  const huella = (b) => createHash('sha256').update(b).digest();
  return { cuerpo, mediaKey, fileSha256: huella(foto), fileEncSha256: huella(cuerpo) };
}

/** Devuelve el «imageMessage» listo para mandar. */
export async function subirFoto(sock, { datos, mini, ancho, alto }, texto, pedir = fetch) {
  const foto = Buffer.from(datos, 'base64'), { cuerpo, ...claves } = await cifrarFoto(foto);
  const ficha = claves.fileEncSha256.toString('base64url');
  let falla = '';
  for (const otra of [false, true]) {
    const con = await sock.refreshMediaConn(otra);
    for (const { hostname } of con.hosts) {
      try {
        const r = await pedir(`https://${hostname}/mms/image/${ficha}?auth=${encodeURIComponent(con.auth)}&token=${ficha}`, {
          method: 'POST', body: cuerpo, headers: { 'content-type': 'application/octet-stream', origin: 'https://web.whatsapp.com' }, signal: AbortSignal.timeout(20000),
        });
        const j = await r.json().catch(() => ({}));
        if (j.url && j.direct_path) {
          return {
            ...claves, url: j.url, directPath: j.direct_path, mimetype: 'image/jpeg', fileLength: foto.length, mediaKeyTimestamp: Math.floor(Date.now() / 1000),
            ...(texto && { caption: texto }), ...(ancho > 0 && alto > 0 && { width: Math.round(ancho), height: Math.round(alto) }), ...(mini && { jpegThumbnail: Buffer.from(mini, 'base64') }),
          };
        }
        falla = 'respondió ' + r.status;
      } catch (e) { falla = e.name; }
    }
  }
  console.error('foto', falla);
  throw new Error('no se pudo subir la foto. Intenta de nuevo.');
}
