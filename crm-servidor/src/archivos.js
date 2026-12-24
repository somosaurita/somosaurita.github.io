// Fotos, audios, videos y documentos de los chats. No se guardan en el CRM: se piden a su red en el momento de abrirlos.
// La pantalla los pide con una dirección firmada que vence, porque una foto o un audio no puede mandar la sesión de quien mira.
import { hmac, iguales, descifrar } from './cripto.js';
import { exigir } from './falla.js';
import * as whatsapp from './whatsapp.js';
import * as meta from './meta.js';

const DIA = 86400000;
const firma = (env, id, n, vence) => hmac(env.CRM_SECRETO, ['archivo', id, n, vence].join(':'));

/** Añade a cada mensaje sus archivos con la dirección para abrirlos. La misma durante un día, para que el navegador no los baje dos veces. */
export async function conArchivos(env, origen, tipo, mensajes) {
  const vence = (Math.floor(Date.now() / DIA) + 2) * DIA, conLista = ['instagram', 'facebook', 'tiktok'].includes(tipo);
  const url = async (id, n) => `${origen}/archivo/${id}/${n}/${vence}/${await firma(env, id, n, vence)}`;
  return Promise.all(mensajes.map(async (m) => {
    const a = m.adjunto;
    let archivos = [];
    if (a.startsWith('wa:')) {
      const x = JSON.parse(a.slice(3));
      archivos = [{ tipo: x.t, url: await url(m.id, 0), nombre: x.n || '', peso: x.p, segundos: x.s || 0, voz: !!x.v }];
    } else if (a === 'telefono') archivos = [{ tipo: 'telefono' }];
    else if (a.startsWith(origen + '/foto/')) archivos = [{ tipo: 'image', url: a }];
    else if ((conLista || a.startsWith('nota:')) && a) archivos = await Promise.all(a.split('\n').map(async (x, n) => (x.startsWith('nota:') ? { tipo: 'nota', nombre: x.slice(5) } : x.endsWith('#enlace') ? { tipo: 'enlace', url: x.slice(0, -7) } : { tipo: x.split('#')[1] || '', url: await url(m.id, n) })));
    return { ...m, adjunto: a.startsWith('wa:') ? 'telefono' : a, archivos };
  }));
}

// Lo que el navegador puede mostrar sin peligro. Cualquier otra cosa se descarga y no se abre.
const MOSTRAR = /^(image\/(jpeg|png|webp|gif)|audio\/[\w.+-]+|video\/[\w.+-]+|application\/pdf)$/;

export async function servir(env, [, id, n, vence, clave], req) {
  exigir(iguales(clave, await firma(env, id, n, vence)) && Number(vence) > Date.now(), 404, 'Este enlace venció. Abre el chat otra vez.');
  const m = await env.DB.prepare(`SELECT m.id, m.ext_id, m.adjunto, c.tipo, c.datos, c.ext_id AS canal FROM mensajes m
    JOIN conversaciones v ON v.id=m.conv_id LEFT JOIN rutas r ON r.id=m.via AND m.via>0 JOIN canales c ON c.id=IFNULL(r.canal_id,v.canal_id) WHERE m.id=? AND c.activo=1`).bind(Number(id)).first();
  exigir(m, 404, 'No existe.');
  const rango = req.headers.get('range');
  let r, mime, nombre = '';
  if (m.adjunto.startsWith('wa:')) {
    const x = JSON.parse(m.adjunto.slice(3));
    r = await whatsapp.archivo(env, m.canal, m.ext_id, rango);
    mime = x.m; nombre = x.n || '';
  } else {
    r = await meta.archivo(env, m, Number(n), rango);
    mime = (r.headers.get('content-type') || '').toLowerCase();
  }
  exigir(r.ok || r.status === 416, 404, 'Ese archivo ya no está disponible. Míralo en el teléfono.');
  const limpio = mime.split(';')[0].trim(), ver = MOSTRAR.test(limpio);
  const h = new Headers({
    'content-type': ver ? (/^audio\/ogg/.test(mime) ? 'audio/ogg; codecs=opus' : limpio) : 'application/octet-stream',
    'content-disposition': (ver ? 'inline' : 'attachment') + (nombre ? "; filename*=UTF-8''" + encodeURIComponent(nombre.toWellFormed()).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16)) : ''),
    'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex', 'accept-ranges': 'bytes', 'cache-control': r.ok ? 'private, max-age=86400' : 'no-store',
  });
  for (const k of ['content-length', 'content-range']) if (r.headers.get(k)) h.set(k, r.headers.get(k));
  return new Response(r.body, { status: r.status, headers: h });
}
