// Instagram y Facebook Messenger por la vía oficial de Meta.
import { hmac, iguales, cifrar, descifrar } from './cripto.js';
import { guardarMensaje, guardarCanal, canalPor } from './datos.js';

const api = (env) => env.META_API || 'https://graph.facebook.com/v23.0';

async function pedir(env, ruta, token, cuerpo) {
  const r = await fetch(api(env) + ruta, {
    method: cuerpo ? 'POST' : 'GET',
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: cuerpo && JSON.stringify(cuerpo),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error('Meta: ' + ((j.error && j.error.message) || 'error ' + r.status));
  return j;
}

export function verificar(env, url) {
  const p = url.searchParams;
  const ok = p.get('hub.mode') === 'subscribe' && env.META_VERIFICACION && iguales(p.get('hub.verify_token') || '', env.META_VERIFICACION);
  return ok ? new Response(p.get('hub.challenge')) : new Response('no', { status: 403 });
}

const deAnuncio = (r) => (!r || r.source !== 'ADS' ? '' : String((r.ads_context_data && r.ads_context_data.ad_title) || (r.ad_id ? 'Anuncio ' + r.ad_id : 'Anuncio')).slice(0, 120));

export async function recibir(env, ctx, req) {
  const crudo = await req.text();
  if (!env.META_SECRETO || !iguales(req.headers.get('x-hub-signature-256') || '', 'sha256=' + (await hmac(env.META_SECRETO, crudo))))
    return new Response('firma', { status: 401 });
  const aviso = JSON.parse(crudo);
  const tipo = { instagram: 'instagram', page: 'facebook' }[aviso.object];
  for (const e of tipo ? aviso.entry || [] : []) {
    const canal = await canalPor(env, tipo, e.id);
    if (!canal) continue;
    for (const ev of e.messaging || []) {
      const m = ev.message;
      if (!m || !m.mid || m.is_deleted) continue;
      const contacto = m.is_echo ? ev.recipient.id : ev.sender.id;
      const adj = (m.attachments || [])[0];
      const r = await guardarMensaje(env, canal, {
        id: m.mid, contacto, entrante: !m.is_echo, fecha: ev.timestamp, texto: m.text,
        adjunto: (adj && adj.payload && adj.payload.url) || '',
        anuncio: deAnuncio(m.referral || ev.referral),
      });
      if (r.sinNombre) ctx.waitUntil(ponerNombre(env, canal, contacto, r.conv).catch((x) => console.error(x.message)));
    }
  }
  return new Response('ok');
}

async function ponerNombre(env, canal, contacto, conv) {
  const { token } = await descifrar(env.CRM_SECRETO, canal.datos);
  const j = await pedir(env, '/' + contacto + '?fields=' + (canal.tipo === 'instagram' ? 'name,username' : 'first_name,last_name'), token);
  const nombre = j.username ? '@' + j.username : [j.first_name, j.last_name].filter(Boolean).join(' ') || j.name;
  if (nombre) await env.DB.prepare("UPDATE conversaciones SET nombre=?, cambio=? WHERE id=? AND nombre=''").bind(nombre, Date.now(), conv).run();
}

export async function enviar(env, datos, contacto, texto) {
  const j = await pedir(env, '/me/messages', datos.token, { recipient: { id: contacto }, messaging_type: 'RESPONSE', message: { text: texto } });
  return j.message_id;
}

/**
 * Con una sola clave conecta la página y su Instagram. Acepta clave de usuario o de página.
 * Si la clave abre varias páginas y no se eligió ninguna, devuelve la lista para elegir.
 */
export async function conectar(env, marca, token, pagina) {
  if (env.META_APP && env.META_SECRETO) {
    const q = new URLSearchParams({ grant_type: 'fb_exchange_token', client_id: env.META_APP, client_secret: env.META_SECRETO, fb_exchange_token: token });
    const j = await pedir(env, '/oauth/access_token?' + q, token).catch(() => null);
    if (j && j.access_token) token = j.access_token;
  }
  const campos = 'id,name,instagram_business_account{id,username}';
  const lista = await pedir(env, '/me/accounts?limit=100&fields=access_token,' + campos, token).catch(() => null);
  const paginas = lista && lista.data && lista.data.length
    ? lista.data
    : [{ ...(await pedir(env, '/me?fields=' + campos, token)), access_token: token }];
  const p = paginas.length === 1 ? paginas[0] : paginas.find((x) => x.id === pagina);
  if (!p) return { elegir: paginas.map((x) => ({ id: x.id, nombre: x.name })) };
  await pedir(env, '/' + p.id + '/subscribed_apps', p.access_token, { subscribed_fields: 'messages,message_echoes' });
  const ig = p.instagram_business_account;
  const nuevos = [['facebook', p.id, p.name]];
  if (ig) nuevos.push(['instagram', ig.id, '@' + (ig.username || p.name)]);
  const datos = await cifrar(env.CRM_SECRETO, { token: p.access_token });
  for (const [tipo, ext, nombre] of nuevos) await guardarCanal(env, marca, tipo, nombre, ext, datos);
  return { conectados: nuevos.map((x) => x[2]), sinInstagram: !ig };
}
