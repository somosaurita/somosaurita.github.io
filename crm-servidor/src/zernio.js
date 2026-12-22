// TikTok a través de Zernio, una empresa que ya tiene la app aprobada por TikTok (docs.zernio.com, API v2).
// La clave la pega un administrador en Configuración y queda cifrada. TikTok solo deja responder a quien escribió, hasta 48 horas después.
import { hmac, iguales, cifrar, descifrar } from './cripto.js';
import { guardarMensaje, guardarHistoria, contarFaltan, guardarCanal, canalPor } from './datos.js';

const api = (env) => env.ZERNIO_API || 'https://api.zernio.com/v2';
const ANTES = 'tt:'; // chat que solo está en la copia: Zernio todavía no lo conoce
const EVENTOS = ['message.received', 'message.sent', 'account.disconnected'];

async function pedir(env, clave, metodo, ruta, cuerpo) {
  const r = await fetch(api(env) + ruta, {
    method: metodo, body: cuerpo && JSON.stringify(cuerpo),
    headers: { authorization: 'Bearer ' + clave, 'content-type': 'application/json', ...(metodo === 'POST' ? { 'idempotency-key': crypto.randomUUID() } : {}) },
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && !/reconnect/.test(j.error?.code)) throw new Error('TikTok: Zernio no acepta esa clave. Copia una nueva en Zernio y pégala aquí.');
  if (!r.ok) throw new Error('TikTok: ' + (j.error?.message || 'error ' + r.status));
  return j;
}

const guardada = async (env, marca) => {
  const x = await env.DB.prepare('SELECT valor FROM ajustes WHERE clave=?').bind('zernio_' + marca).first();
  return x && (await descifrar(env.CRM_SECRETO, x.valor)).zernio;
};
const secreto = (env) => hmac(env.CRM_SECRETO, 'zernio:avisos');
const sellar = (env, base) => hmac(env.CRM_SECRETO, 'zernio:' + base);

/** Deja listos los avisos y devuelve la dirección donde se inicia sesión con TikTok. */
export async function enlace(env, marca, origen, clave, elegida) {
  clave = clave || (await guardada(env, marca));
  if (!clave) throw new Error('Falta la clave de Zernio.');
  const perfiles = (await pedir(env, clave, 'GET', '/profiles?limit=100')).data, propio = 'somos-aurita-' + marca;
  await env.DB.prepare('INSERT INTO ajustes (clave, valor) VALUES (?,?) ON CONFLICT (clave) DO UPDATE SET valor=excluded.valor')
    .bind('zernio_' + marca, await cifrar(env.CRM_SECRETO, { zernio: clave })).run();
  // Cuentas de TikTok que ya se conectaron dentro de Zernio. Las que usa la otra marca no se ofrecen.
  const cuentas = [];
  for (const c of (await pedir(env, clave, 'GET', '/accounts?limit=100&platform=tiktok')).data) {
    const canal = await canalPor(env, 'tiktok', c.id);
    if (!canal || canal.marca === marca) cuentas.push({ ...c, sana: c.status === 'connected' && !c.needsReconnection, mia: !!canal });
  }
  const sanas = cuentas.filter((c) => c.sana), toca = sanas.find((c) => c.id === elegida), rota = cuentas.find((c) => !c.sana && c.mia);
  if (!toca && elegida !== 'otra' && !rota && sanas.length) return { elegir: sanas.map((c) => ({ id: c.id, nombre: arroba(c) })) };
  // Un perfil por marca, para que AURA e Italiana nunca se mezclen aunque usen la misma cuenta de Zernio.
  const perfil = (toca || rota ? { id: (toca || rota).profileId } : perfiles.find((p) => p.externalId === propio))
    || (await pedir(env, clave, 'POST', '/profiles', { name: marca === 'aura' ? 'AURA MARKET' : 'Italiana de Fragancias', externalId: propio }));
  const url = origen + '/entrada/zernio', aviso = { name: 'CRM Somos Aurita', url, events: EVENTOS, secret: await secreto(env) };
  const ya = (await pedir(env, clave, 'GET', '/webhooks?limit=100')).data.find((w) => w.url === url && w.payloadVersion === 2);
  await (ya ? pedir(env, clave, 'PATCH', '/webhooks/' + ya.id, { events: EVENTOS, secret: aviso.secret, isActive: true }) : pedir(env, clave, 'POST', '/webhooks', aviso));
  if (toca) { await guardarCuenta(env, marca, clave, toca); return { conectado: arroba(toca) }; }
  // El inicio de sesión de Zernio dura 3 horas.
  const base = [marca, Date.now() + 3 * 3600000, perfil.id].join('.');
  const c = await pedir(env, clave, 'POST', '/connections', { platform: 'tiktok', profileId: perfil.id, ...(rota ? { reconnectAccountId: rota.id } : {}), redirectUrl: origen + '/zernio/vuelta?estado=' + base + '.' + (await sellar(env, base)) });
  if (c.status === 'connected') { await guardar(env, marca, clave, c, perfil.id); return { url: env.ORIGEN + '/' }; }
  if (!/^https:/.test(c.authUrl || '')) throw new Error('TikTok: Zernio no abrió el inicio de sesión. Prueba otra vez.');
  return { url: c.authUrl };
}

const arroba = (c) => '@' + String(c.username || c.displayName).replace(/^@/, '');

async function guardar(env, marca, clave, c, perfil) {
  if (c.platform !== 'tiktok' || c.status !== 'connected' || !c.accountIds?.length || c.profileId !== perfil) throw new Error('TikTok: la cuenta no quedó conectada. Prueba otra vez.');
  await guardarCuenta(env, marca, clave, await pedir(env, clave, 'GET', '/accounts/' + encodeURIComponent(c.accountIds[0])));
}

async function guardarCuenta(env, marca, clave, cuenta) {
  await guardarCanal(env, marca, 'tiktok', arroba(cuenta), cuenta.id, await cifrar(env.CRM_SECRETO, { zernio: clave }));
  const canal = await canalPor(env, 'tiktok', cuenta.id);
  await repasar(env, canal).catch((e) => console.error('zernio', e.message)); // los chats anteriores, si TikTok los entrega
}

const texto = (t, status) => new Response(t, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });

export async function vuelta(env, url) {
  const p = url.searchParams, [marca, vence, perfil, sello] = (p.get('estado') || '').split('.');
  if (!iguales(sello, await sellar(env, [marca, vence, perfil].join('.'))) || Number(vence) < Date.now()) return texto('El enlace venció. Vuelve al CRM y toca Conectar TikTok otra vez.', 400);
  if (p.get('error') || !p.get('connectionId')) return texto('TikTok no dio el permiso. Vuelve al CRM y toca Conectar TikTok otra vez, aceptando todos los permisos.', 400);
  const clave = await guardada(env, marca);
  const c = await pedir(env, clave, 'GET', '/connections/' + encodeURIComponent(p.get('connectionId')));
  // La conexión tiene que ser del perfil con que empezó esta marca: así un enlace cambiado no mete la cuenta en la otra.
  await guardar(env, marca, clave, c, perfil);
  return new Response(null, { status: 302, headers: { location: env.ORIGEN + '/' } });
}

const adjuntos = (l) => (l || []).map((a) => {
  if (!/^https:/.test(a.url || '')) return 'nota:TikTok no deja ver este archivo desde aquí. Ábrelo en la app de TikTok';
  const t = a.type === 'sticker' ? 'image' : a.type;
  return a.url.split('#')[0] + '#' + (['image', 'video', 'audio', 'file'].includes(t) ? t : 'enlace');
}).join('\n');

const traducir = (m, chat, nombre) => ({
  id: m.id, contacto: chat, entrante: m.direction === 'incoming', fecha: Date.parse(m.sentAt || m.createdAt) || Date.now(),
  nombre: nombre || (m.direction === 'incoming' && m.senderName) || '', texto: m.message || '', adjunto: adjuntos(m.attachments),
});

export async function recibir(env, req) {
  const crudo = await req.text(), id = req.headers.get('webhook-id'), t = req.headers.get('webhook-timestamp');
  const bien = await hmac(await secreto(env), id + '.' + t + '.' + crudo);
  const firmado = (req.headers.get('webhook-signature') || '').split(' ').some((x) => {
    try { return iguales([...atob(x.replace(/^v1,/, ''))].map((l) => l.charCodeAt(0).toString(16).padStart(2, '0')).join(''), bien); } catch { return false; }
  });
  if (!firmado || !(Math.abs(Date.now() / 1000 - Number(t)) <= 300)) return new Response('firma', { status: 401 });
  const a = JSON.parse(crudo), o = a.data?.object;
  if (a.test || !o) return new Response('ok');
  if (a.type === 'account.disconnected') {
    await env.DB.prepare("UPDATE canales SET falla='TikTok cerró la conexión. Vuelve a conectarlo.' WHERE tipo='tiktok' AND ext_id=?").bind(String(o.id)).run();
    return new Response('ok');
  }
  if (!['message.received', 'message.sent'].includes(a.type)) return new Response('ok');
  const canal = await canalPor(env, 'tiktok', o.accountId);
  if (!canal) return new Response('ok');
  let m = o;
  if (a.dataTruncated) {
    const { zernio } = await descifrar(env.CRM_SECRETO, canal.datos);
    m = (await pedir(env, zernio, 'GET', '/conversations/' + encodeURIComponent(o.conversationId) + '/messages?limit=50&sort=sent-desc')).data.find((x) => x.id === o.id);
    if (!m) return new Response('todavía no', { status: 503 }); // Zernio lo vuelve a mandar
  }
  const sabe = await env.DB.prepare('SELECT nombre FROM conversaciones WHERE canal_id=? AND ext_id=?').bind(canal.id, o.conversationId).first();
  let nombre = sabe?.nombre;
  if (!nombre) {
    const { zernio } = await descifrar(env.CRM_SECRETO, canal.datos);
    const c = await pedir(env, zernio, 'GET', '/conversations/' + encodeURIComponent(o.conversationId)).catch(() => ({}));
    const usuario = String(c.participantUsername || c.participantName || m.senderName || '').replace(/^@/, '').toLowerCase();
    nombre = c.participantUsername ? '@' + usuario : c.participantName || '';
    // Si ese cliente ya estaba por la copia de TikTok, sigue en el mismo chat.
    if (!sabe && usuario) await env.DB.prepare('UPDATE OR IGNORE conversaciones SET ext_id=? WHERE canal_id=? AND ext_id=?').bind(o.conversationId, canal.id, ANTES + usuario).run();
  }
  await guardarMensaje(env, canal, traducir(m, o.conversationId, nombre));
  return new Response('ok');
}

/** Compara con Zernio los 30 chats más recientes y guarda lo que falte. No escribe a ningún cliente. */
export async function repasar(env, canal) {
  const { zernio } = await descifrar(env.CRM_SECRETO, canal.datos);
  const chats = (await pedir(env, zernio, 'GET', '/conversations?limit=30&accountId=' + encodeURIComponent(canal.ext_id))).data.filter((c) => c.id);
  const lista = (await Promise.all(chats.map(async (c) => (await pedir(env, zernio, 'GET', '/conversations/' + encodeURIComponent(c.id) + '/messages?limit=50&sort=sent-desc')).data
    .map((m) => traducir(m, c.id, c.participantUsername ? '@' + c.participantUsername.replace(/^@/, '') : c.participantName))))).flat();
  if (!lista.length) return { vistos: 0, faltaban: 0 };
  const cuenta = await contarFaltan(env, canal, lista);
  await guardarHistoria(env, canal, lista.map((m) => ({ ...m, entrante: m.entrante ? 1 : 0 })));
  return cuenta;
}

/** Guarda una tanda de la copia de TikTok. Repetir el archivo no duplica nada. */
export async function subirHistoria(env, canal, mensajes) {
  const ya = new Map((await env.DB.prepare("SELECT ext_id, lower(nombre) AS n FROM conversaciones WHERE canal_id=? AND nombre LIKE '@%'").bind(canal.id).all()).results.map((c) => [c.n, c.ext_id]));
  const lista = [];
  for (const m of mensajes) {
    const u = String(m.de || '').toLowerCase(), fecha = Number(m.fecha);
    // Desde que se conectó, los mensajes entran solos: los de la copia saldrían dos veces.
    if (!/^[\w.]{1,40}$/.test(u) || !(fecha > 1400000000000) || fecha >= canal.creado) continue;
    lista.push({ id: ['tt', u, fecha, m.entrante ? 1 : 0, Number(m.n) || 0].join(':'), contacto: ya.get('@' + u) || ANTES + u, nombre: '@' + u, entrante: m.entrante ? 1 : 0, fecha, texto: String(m.texto || '').slice(0, 4000) || '[sin texto]', adjunto: '' });
  }
  if (lista.length) await guardarHistoria(env, canal, lista);
  return { guardados: lista.length };
}

export async function enviar(env, datos, contacto, mensaje, canal, foto) {
  if (contacto.startsWith(ANTES)) throw new Error('TikTok: este chat es anterior a la conexión. Podrás responder desde aquí cuando el cliente vuelva a escribir; mientras tanto, hazlo en la app de TikTok.');
  const j = await pedir(env, datos.zernio, 'POST', '/messages', { conversationId: contacto, accountId: canal.ext_id, ...(foto ? { attachmentUrl: foto.url, attachmentType: 'image' } : { message: mensaje }) })
    .catch((e) => { throw new Error(e.message + ' Recuerda que TikTok solo deja responder hasta 48 horas después del último mensaje del cliente, y 10 mensajes como máximo.'); });
  return j.messageId || j.messageIds?.[0] || 'zernio-' + crypto.randomUUID();
}
