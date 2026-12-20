// Archivos que llegan por WhatsApp. No se guardan aquí: se guarda cómo abrirlos, y se descifran mientras pasan hacia la pantalla.
import { createDecipheriv } from 'node:crypto';
import { getMediaKeys } from '@whiskeysockets/baileys';

const TIPOS = {
  imageMessage: ['image', 'image', 'image/jpeg'], videoMessage: ['video', 'video', 'video/mp4'], ptvMessage: ['video', 'ptv', 'video/mp4'],
  audioMessage: ['audio', 'audio', 'audio/ogg'], documentMessage: ['file', 'document', 'application/octet-stream'], stickerMessage: ['sticker', 'sticker', 'image/webp'],
};
export const ARCHIVOS = Object.keys(TIPOS);

/** Lo que el CRM muestra (aviso) y lo que hace falta para abrirlo después (ficha). Nada si WhatsApp no mandó la clave, como en las fotos de «ver una vez». */
export function fichaDe(tipo, a, key) {
  const [clase, llave, comun] = TIPOS[tipo], peso = Number(a.fileLength) || 0;
  if (!a.mediaKey?.length || !a.directPath || !peso) return null;
  const aviso = { t: clase, m: String(a.mimetype || comun).slice(0, 100), p: peso, ...(a.fileName && { n: String(a.fileName).slice(0, 120) }), ...(a.seconds > 0 && { s: Number(a.seconds) }), ...(a.ptt && { v: 1 }) };
  return { aviso: 'wa:' + JSON.stringify(aviso), ficha: { id: key.id, de: key.remoteJid, mio: !!key.fromMe, t: llave, k: Buffer.from(a.mediaKey).toString('base64'), d: a.directPath, p: peso } };
}

/** «bytes=a-b» de un archivo de «total» bytes. Sin pedido, va entero; si no se entiende o se pasa, nada. */
export function tramo(pedido, total) {
  if (!pedido) return [0, total - 1];
  const m = /^bytes=(\d*)-(\d*)$/.exec(pedido);
  if (!m || (!m[1] && !m[2])) return null;
  const a = m[1] ? Number(m[1]) : Math.max(0, total - Number(m[2])), b = m[1] && m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
  return a <= b ? [a, b] : null;
}

/**
 * Trae de WhatsApp el pedazo pedido y lo entrega descifrado. Un iPhone no reproduce audio ni video si no puede pedir pedazos.
 * Devuelve «vencido» cuando WhatsApp ya borró su copia y hay que pedírsela de nuevo al teléfono.
 */
export async function abrirArchivo(f, rango, pedir = fetch) {
  const t = tramo(rango, f.p);
  if (!t) return new Response(null, { status: 416, headers: { 'content-range': 'bytes */' + f.p } });
  const [a, b] = t, bloque = a - (a % 16), desde = bloque ? bloque - 16 : 0, hasta = b - (b % 16) + 15;
  const url = new URL(f.d, 'https://mmg.whatsapp.net');
  if (url.hostname !== 'mmg.whatsapp.net') throw new Error('Dirección de archivo desconocida.');
  const r = await pedir(url.href, { headers: { range: `bytes=${desde}-${hasta}`, origin: 'https://web.whatsapp.com' } });
  if (!r.ok || (desde && r.status !== 206)) {
    await r.body?.cancel();
    if ([403, 404, 410].includes(r.status)) return 'vencido';
    throw new Error('WhatsApp respondió ' + r.status + '.');
  }
  const { cipherKey, iv } = await getMediaKeys(Buffer.from(f.k, 'base64'), f.t);
  const abridor = (inicio) => { const d = createDecipheriv('aes-256-cbc', cipherKey, inicio); d.setAutoPadding(false); return d; };
  let aes = bloque ? null : abridor(iv);
  let cabeza = Buffer.alloc(0), porLeer = hasta - desde + 1, saltar = a - bloque, faltan = b - a + 1;
  const abrir = new TransformStream({
    transform(trozo, c) {
      let x = Buffer.from(trozo.buffer, trozo.byteOffset, Math.min(trozo.byteLength, porLeer));
      porLeer -= x.length;
      if (!aes) {
        // En medio del archivo, el bloque anterior hace de vector inicial.
        cabeza = Buffer.concat([cabeza, x]);
        if (cabeza.length < 16) return;
        aes = abridor(cabeza.subarray(0, 16));
        x = cabeza.subarray(16);
      }
      let claro = aes.update(x);
      const s = Math.min(saltar, claro.length);
      saltar -= s;
      claro = claro.subarray(s, s + faltan);
      faltan -= claro.length;
      if (claro.length) c.enqueue(new Uint8Array(claro));
    },
  });
  let cuerpo = r.body.pipeThrough(abrir);
  if (globalThis.FixedLengthStream) cuerpo = cuerpo.pipeThrough(new FixedLengthStream(b - a + 1));
  return new Response(cuerpo, { status: rango ? 206 : 200, headers: { 'accept-ranges': 'bytes', 'content-length': String(b - a + 1), ...(rango && { 'content-range': `bytes ${a}-${b}/${f.p}` }) } });
}
