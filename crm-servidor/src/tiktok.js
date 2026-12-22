// TikTok Business Messaging (oficial). TikTok tiene que aprobar la app antes de usarlo.
// Direcciones y firma según la integración de Chatwoot (github.com/chatwoot/chatwoot, licencia MIT).
import { hmac, iguales, cifrar } from './cripto.js';
import { guardarMensaje, guardarCanal, canalPor } from './datos.js';

const PERMISOS = 'user.info.basic,user.info.username,user.info.stats,user.info.profile,user.account.type,user.insights,message.list.read,message.list.send,message.list.manage';
const api = (env) => env.TIKTOK_API || 'https://business-api.tiktok.com/open_api/v1.3';

async function pedir(env, ruta, cuerpo, token) {
  const r = await fetch(api(env) + ruta, {
    method: cuerpo ? 'POST' : 'GET',
    body: cuerpo && JSON.stringify(cuerpo),
    headers: { 'content-type': 'application/json', accept: 'application/json', ...(token ? { 'access-token': token } : {}) },
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.code !== 0) throw new Error('TikTok: ' + (j.message || 'error ' + r.status));
  return j.data || {};
}

const comoDatos = (d) => ({ token: d.access_token, refresco: d.refresh_token, vence: Date.now() + d.expires_in * 1000 });

export async function enlace(env, marca, origen) {
  if (!env.TIKTOK_APP || !env.TIKTOK_SECRETO) throw new Error('Falta la app de TikTok aprobada.');
  const base = marca + '.' + (Date.now() + 600000);
  const q = new URLSearchParams({
    response_type: 'code', client_key: env.TIKTOK_APP, redirect_uri: origen + '/tiktok/vuelta', scope: PERMISOS,
    state: base + '.' + (await hmac(env.CRM_SECRETO, 'tiktok:' + base)),
  });
  return { url: 'https://www.tiktok.com/v2/auth/authorize?' + q };
}

export async function vuelta(env, url) {
  const [marca, vence, sello] = (url.searchParams.get('state') || '').split('.');
  if (!iguales(sello, await hmac(env.CRM_SECRETO, 'tiktok:' + marca + '.' + vence)) || Number(vence) < Date.now())
    return new Response('El enlace venció. Vuelve a intentarlo desde el CRM.', { status: 400 });
  const d = await pedir(env, '/tt_user/oauth2/token/', {
    client_id: env.TIKTOK_APP, client_secret: env.TIKTOK_SECRETO, grant_type: 'authorization_code',
    auth_code: url.searchParams.get('code'), redirect_uri: url.origin + '/tiktok/vuelta',
  });
  const c = await pedir(env, '/business/get/?business_id=' + d.open_id + '&fields=' + encodeURIComponent('["username","display_name"]'), null, d.access_token);
  await pedir(env, '/business/webhook/update/', {
    app_id: env.TIKTOK_APP, secret: env.TIKTOK_SECRETO, event_type: 'DIRECT_MESSAGE', callback_url: url.origin + '/entrada/tiktok',
  });
  await guardarCanal(env, marca, 'tiktok', '@' + (c.username || c.display_name), d.open_id, await cifrar(env.CRM_SECRETO, comoDatos(d)));
  return new Response(null, { status: 302, headers: { location: env.ORIGEN + '/' } });
}

export async function recibir(env, req) {
  const crudo = await req.text();
  const f = Object.fromEntries((req.headers.get('tiktok-signature') || '').split(',').map((x) => x.trim().split('=')));
  const firmado = env.TIKTOK_SECRETO && iguales(f.s || '', await hmac(env.TIKTOK_SECRETO, f.t + '.' + crudo));
  if (!firmado || Math.abs(Date.now() / 1000 - Number(f.t)) > 300) return new Response('firma', { status: 401 });
  const a = JSON.parse(crudo);
  if (!['im_receive_msg', 'im_send_msg'].includes(a.event)) return new Response('ok');
  const canal = await canalPor(env, 'tiktok', a.user_openid);
  if (!canal) return new Response('ok');
  const c = JSON.parse(a.content);
  const entrante = !!c.to_user && c.to_user.id === canal.ext_id;
  await guardarMensaje(env, canal, {
    id: c.message_id, contacto: c.conversation_id, entrante, fecha: c.timestamp, nombre: '@' + (entrante ? c.from : c.to),
    texto: c.text && c.text.body, adjunto: c.share_post ? c.share_post.embed_url + '#enlace' : c.image ? 'telefono' : '',
  });
  return new Response('ok');
}

export async function enviar(env, datos, contacto, texto, canal, foto) {
  if (foto) throw new Error('TikTok: por aquí todavía no se pueden mandar fotos.');
  if (datos.vence < Date.now() + 60000) {
    datos = comoDatos(await pedir(env, '/tt_user/oauth2/refresh_token/', {
      client_id: env.TIKTOK_APP, client_secret: env.TIKTOK_SECRETO, grant_type: 'refresh_token', refresh_token: datos.refresco,
    }));
    await env.DB.prepare('UPDATE canales SET datos=? WHERE id=?').bind(await cifrar(env.CRM_SECRETO, datos), canal.id).run();
  }
  const j = await pedir(env, '/business/message/send/', {
    business_id: canal.ext_id, recipient_type: 'CONVERSATION', recipient: contacto, message_type: 'TEXT', text: { body: texto },
  }, datos.token);
  return j.message.message_id;
}
