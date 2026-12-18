// WhatsApp por QR con WAHA (código abierto): varios números, sin costo por mensaje.
// No es una conexión oficial: el CRM solo responde a quien ya escribió y no hace envíos masivos.
import { hmac, iguales, cifrar, aleatoria } from './cripto.js';
import { guardarMensaje, guardarCanal, canalPor } from './datos.js';

const firma = (env) => hmac(env.CRM_SECRETO, 'waha');

async function waha(env, ruta, metodo = 'GET', cuerpo) {
  if (!env.WAHA_URL || !env.WAHA_CLAVE) throw new Error('Falta encender el servidor de WhatsApp.');
  const r = await fetch(env.WAHA_URL.replace(/\/$/, '') + ruta, {
    method: metodo,
    headers: { 'x-api-key': env.WAHA_CLAVE, 'content-type': 'application/json', accept: 'application/json' },
    body: cuerpo && JSON.stringify(cuerpo),
  });
  if (!r.ok) throw new Error('WhatsApp respondió ' + r.status + '.');
  return r.json().catch(() => ({}));
}

export async function agregar(env, marca, nombre, origen) {
  const sesion = marca + '_' + aleatoria().slice(0, 10);
  await waha(env, '/api/sessions', 'POST', {
    name: sesion,
    start: true,
    config: {
      webhooks: [{
        url: origen + '/entrada/whatsapp',
        events: ['message.any'],
        hmac: { key: await firma(env) },
        retries: { policy: 'linear', delaySeconds: 2, attempts: 15 },
      }],
    },
  });
  await guardarCanal(env, marca, 'whatsapp', nombre, sesion, await cifrar(env.CRM_SECRETO, { sesion }));
  return { sesion };
}

/** Estado del número; mientras espera el teléfono, devuelve también el QR. */
export async function estado(env, sesion) {
  const s = await waha(env, '/api/sessions/' + sesion);
  const q = s.status === 'SCAN_QR_CODE' ? await waha(env, '/api/' + sesion + '/auth/qr').catch(() => null) : null;
  return { estado: s.status, qr: q && q.data ? 'data:' + (q.mimetype || 'image/png') + ';base64,' + q.data : '' };
}

export const quitar = (env, sesion) => waha(env, '/api/sessions/' + sesion, 'DELETE');

export async function recibir(env, req) {
  const crudo = await req.text();
  if (!iguales((req.headers.get('x-webhook-hmac') || '').toLowerCase(), await hmac(await firma(env), crudo, 'SHA-512')))
    return new Response('firma', { status: 401 });
  const a = JSON.parse(crudo), p = a.payload || {};
  const contacto = p.fromMe ? p.to || p.from : p.from;
  // Solo chats de persona a persona: ni grupos, ni estados, ni canales.
  if (a.event !== 'message.any' || !p.id || !/@(c\.us|s\.whatsapp\.net|lid)$/.test(contacto || '')) return new Response('ok');
  const canal = await canalPor(env, 'whatsapp', a.session);
  if (!canal) return new Response('ok');
  const d = p._data || {};
  const tel = contacto.endsWith('@lid') ? '' : '+' + contacto.split('@')[0].split(':')[0];
  const alias = p.fromMe ? '' : d.notifyName || d.pushName || (d.Info && d.Info.PushName);
  await guardarMensaje(env, canal, {
    id: String(p.id), contacto, entrante: !p.fromMe, fecha: Math.round(Number(p.timestamp) * 1000) || 0, texto: p.body,
    nombre: [alias, tel].filter(Boolean).join(' · '),
    telefono: tel,
    adjunto: p.hasMedia ? 'telefono' : '',
  });
  return new Response('ok');
}

export async function enviar(env, datos, contacto, texto) {
  const j = await waha(env, '/api/sendText', 'POST', { session: datos.sesion, chatId: contacto, text: texto });
  const id = j.id && typeof j.id === 'object' ? j.id._serialized : j.id;
  return id || 'env-' + aleatoria().slice(0, 16);
}
