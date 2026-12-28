// Instagram y Facebook Messenger por la vía oficial de Meta.
import { hmac, iguales, cifrar, descifrar } from './cripto.js';
import { guardarMensaje, guardarHistoria, contarFaltan, sumar, guardarCanal, canalPor, queEs, FILAS_DIA, filasDeHoy, hoy } from './datos.js';

const api = (env) => env.META_API || 'https://graph.facebook.com/v27.0';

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
      const r = await guardarMensaje(env, canal, {
        id: m.mid, contacto, entrante: !m.is_echo, fecha: ev.timestamp, texto: m.text,
        adjunto: (m.attachments || []).filter((x) => x.payload && x.payload.url).map((x) => conTipo(x.payload.url, x.type)).join('\n'),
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

const CAMPOS = (n) => encodeURIComponent(`messages.limit(${n}){id,message,created_time,from,to,${CAMPOS_ADJUNTOS}}`);
// Mensajes nuevos que se guardan por minuto entre todas las cuentas. Con el plan gratis eran 5 y en horas movidas se quedaban mensajes fuera.
const POR_VUELTA = 160;
const POR_CHAT = 5;

/** Cada minuto pregunta por los chats más recientes y guarda solo lo que falta. */
export async function revisar(env) {
  await completarVacios(env).catch((e) => console.error('vacíos', e.message));
  const canales = (await env.DB.prepare("SELECT * FROM canales WHERE activo=1 AND tipo IN ('facebook','instagram') ORDER BY id LIMIT 4").all()).results;
  const cupo = Math.max(1, Math.floor(POR_VUELTA / (canales.length || 1)));
  const dia = hoy();
  // Cada día repasa los 100 chats más recientes, por si algo no se pudo guardar el día anterior.
  for (const c of canales) {
    const h = JSON.parse(c.historia || '{}');
    if (h.fin && h.dia !== dia) c.historia = JSON.stringify({ hojas: 5 });
  }
  const copias = canales.map((canal) => ({ canal, h: JSON.parse(canal.historia || '{}') }));
  // Primero la cuenta recién conectada; después, una página de cada cuenta por turnos.
  const atrasado = (await filasDeHoy(env)) < FILAS_DIA && (copias.filter(({ canal, h }) => !canal.falla && !h.fin)
    .sort((a, b) => (a.h.vez || 0) - (b.h.vez || 0))[0] || {}).canal;
  await Promise.all(canales.map(async (canal) => {
    let falla = '';
    try {
      await leerCanal(env, canal, cupo);
      if (canal === atrasado) await copiarHistoria(env, canal, dia);
    } catch (e) { falla = e.message.slice(0, 200); console.error(canal.nombre, falla); }
    if (falla !== canal.falla) await env.DB.prepare('UPDATE canales SET falla=? WHERE id=?').bind(falla, canal.id).run();
  }));
}

async function chats(env, canal, resto) {
  const { token, sistema } = await descifrar(env.CRM_SECRETO, canal.datos);
  // Con la clave de la página, Meta no entrega los chats de Instagram (error 2534084, 19-dic-2026).
  if (canal.tipo === 'instagram' && !sistema) throw new Error('Falta la clave de Instagram.');
  return pedir(env, '/' + canal.ext_id + '/conversations?platform=' + (canal.tipo === 'instagram' ? 'instagram' : 'messenger') + resto, token);
}

// El tipo va al final de la dirección, después de «#»: así la pantalla sabe si es foto, audio o video antes de abrirlo.
const conTipo = (url, tipo) => url.split('#')[0] + (['image', 'video', 'audio', 'file'].includes(tipo) ? '#' + tipo : '');
const CAMPOS_ADJUNTOS = 'attachments{image_data,video_data,file_url},shares{link},story,is_unsupported';

/** Todo lo que trae un mensaje además del texto, una cosa por línea: direcciones, o «nota:» cuando solo se puede contar qué fue. */
function adjuntosDe(m) {
  const de = (x) => (x && x.data) || [], l = [];
  for (const a of de(m.attachments)) {
    if (a.image_data && a.image_data.url) l.push(conTipo(a.image_data.url, 'image'));
    else if (a.video_data && a.video_data.url) l.push(conTipo(a.video_data.url, 'video'));
    else if (a.file_url) l.push(conTipo(a.file_url));
  }
  // Lo compartido puede ser el archivo mismo o la página de la publicación.
  for (const a of de(m.shares)) if (/^https:/.test(a.link || '')) l.push(/(fbcdn\.net|fbsbx\.com|cdninstagram\.com)$/.test(new URL(a.link).hostname) ? conTipo(a.link) : a.link.split('#')[0] + '#enlace');
  const s = m.story && (m.story.mention || m.story.reply_to);
  if (s) l.push(/^https:/.test(s.link || '') ? conTipo(s.link) : 'nota:' + (m.story.mention ? 'Te mencionó en su historia' : 'Respondió a tu historia') + '. La historia ya venció');
  return l.join('\n');
}

/** Los mensajes que llegaron sin decir qué traen se le preguntan a Meta uno por uno; si ella tampoco lo dice, se avisa dónde verlo. */
async function completarVacios(env) {
  const l = (await env.DB.prepare(`SELECT m.id, m.ext_id, m.conv_id, c.tipo, c.datos FROM mensajes m INDEXED BY msg_vacio JOIN conversaciones v ON v.id=m.conv_id JOIN canales c ON c.id=v.canal_id
    WHERE m.texto='' AND m.adjunto='' ORDER BY m.id DESC LIMIT 25`).all()).results;
  if (!l.length) return;
  const hecho = {}, resumen = {};
  await Promise.all(l.map(async (m) => {
    const red = { instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok' }[m.tipo];
    let x = '';
    if (m.tipo !== 'tiktok') {
      try { x = adjuntosDe(await pedir(env, '/' + encodeURIComponent(m.ext_id) + '?fields=' + encodeURIComponent(CAMPOS_ADJUNTOS), (await descifrar(env.CRM_SECRETO, m.datos)).token)); }
      catch (e) { if (!/does not exist|unsupported get/i.test(e.message)) return console.error('vacío', e.message); } // una falla de paso se intenta otra vez
    }
    hecho[m.id] = x || 'nota:' + red + ' no deja ver este mensaje desde aquí. Ábrelo en la app de ' + red;
  }));
  for (const m of l) if (hecho[m.id] && !resumen[m.conv_id]) resumen[m.conv_id] = queEs(hecho[m.id]).slice(0, 140);
  await env.DB.batch([
    env.DB.prepare('UPDATE mensajes SET adjunto=j.value FROM json_each(?) j WHERE mensajes.id=CAST(j.key AS INTEGER)').bind(JSON.stringify(hecho)),
    env.DB.prepare("UPDATE conversaciones SET cambio=?2, ultimo_texto=CASE WHEN ultimo_texto='[mensaje no compatible]' THEN j.value ELSE ultimo_texto END FROM json_each(?1) j WHERE conversaciones.id=CAST(j.key AS INTEGER)").bind(JSON.stringify(resumen), Date.now()),
  ]);
}

/** Las direcciones de Meta vencen: si la guardada ya no abre, se pide una nueva con el número del mensaje. */
export async function archivo(env, m, n, rango) {
  const traer = async (lista) => {
    const url = (lista.split('\n')[n] || '').split('#')[0];
    if (!/^https:/.test(url) && !(env.META_API && url.startsWith(env.META_API))) return null;
    const r = await fetch(url, { headers: rango ? { range: rango } : {} });
    if ((r.ok && !/^text\/html/.test(r.headers.get('content-type') || '')) || r.status === 416) return r;
    if (r.body) await r.body.cancel();
    return null;
  };
  const ya = await traer(m.adjunto);
  if (ya) return ya;
  if (m.tipo === 'tiktok') return new Response('', { status: 404 });
  const { token } = await descifrar(env.CRM_SECRETO, m.datos);
  const lista = adjuntosDe(await pedir(env, '/' + encodeURIComponent(m.ext_id) + '?fields=' + encodeURIComponent(CAMPOS_ADJUNTOS), token).catch(() => ({})));
  if (lista) await env.DB.prepare('UPDATE mensajes SET adjunto=? WHERE id=?').bind(lista, m.id).run().catch(() => {});
  return (await traer(lista)) || new Response('', { status: 404 });
}

/** Pasa un mensaje de Meta al formato del CRM; nada si no se sabe con quién es el chat. */
function traducir(canal, m) {
  const entrante = !(m.from.id === canal.ext_id || (!!m.from.username && '@' + m.from.username === canal.nombre));
  const otro = entrante ? m.from : ((m.to && m.to.data) || [])[0];
  return otro && {
    id: m.id, contacto: otro.id, entrante, fecha: Date.parse(m.created_time.replace('+0000', 'Z')), texto: m.message,
    nombre: otro.username ? '@' + otro.username : otro.name,
    adjunto: adjuntosDe(m),
  };
}

/** Copia una página de chats anteriores por vuelta, hasta llegar al primero. */
async function copiarHistoria(env, canal, dia) {
  const h = JSON.parse(canal.historia || '{}');
  const j = await chats(env, canal, '&limit=20&fields=' + CAMPOS(10) + (h.despues ? '&after=' + encodeURIComponent(h.despues) : ''));
  const lista = (j.data || []).flatMap((c) => (c.messages && c.messages.data) || []).filter((m) => m.id && m.from).map((m) => traducir(canal, m)).filter(Boolean);
  const filas = lista.length ? await guardarHistoria(env, canal, lista) : 0;
  const despues = j.paging && j.paging.next && j.paging.cursors && j.paging.cursors.after;
  const sigue = { ...(despues && h.hojas !== 1 ? { despues, ...(h.hojas && { hojas: h.hojas - 1 }) } : { fin: 1 }), vez: Date.now(), dia, filas: (h.dia === dia ? h.filas || 0 : 0) + filas };
  await env.DB.prepare('UPDATE canales SET historia=? WHERE id=?').bind(JSON.stringify(sigue), canal.id).run();
}

/** Compara con Meta los 60 chats más recientes, con 25 mensajes de cada uno, y guarda lo que falte. */
export async function repasar(env, canal) {
  let despues = '', total;
  for (let i = 0; i < 4; i++) {
    const j = await chats(env, canal, '&limit=15&fields=' + CAMPOS(25) + (despues && '&after=' + encodeURIComponent(despues)));
    const lista = (j.data || []).flatMap((c) => (c.messages && c.messages.data) || []).filter((m) => m.id && m.from).map((m) => traducir(canal, m)).filter(Boolean);
    if (lista.length) { total = sumar(total, await contarFaltan(env, canal, lista)); await guardarHistoria(env, canal, lista); }
    despues = j.paging && j.paging.next && j.paging.cursors && j.paging.cursors.after;
    if (!despues) break;
  }
  return total || {};
}

async function leerCanal(env, canal, cupo) {
  const j = await chats(env, canal, '&limit=15&fields=' + CAMPOS(POR_CHAT));
  let lista = (j.data || []).flatMap((c) => (c.messages && c.messages.data) || []).filter((m) => m.id && m.from);
  if (!lista.length && ((j.data || []).length || canal.tipo === 'instagram')) throw new Error('Meta no entregó ningún mensaje.');
  if (!lista.length) return;
  const conocidos = async (l) => new Set((await env.DB.prepare('SELECT ext_id FROM mensajes WHERE ext_id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(l.map((m) => m.id))).all()).results.map((x) => x.ext_id));
  let ya = await conocidos(lista);
  // Si todo lo que trajo un chat es nuevo, puede haber más detrás: se piden los últimos 25 de ese chat.
  const largos = (j.data || []).filter((c) => { const m = (c.messages && c.messages.data) || []; return c.id && m.length >= POR_CHAT && m.every((x) => !ya.has(x.id)); });
  if (largos.length) {
    const mas = await Promise.all(largos.map((c) => descifrar(env.CRM_SECRETO, canal.datos).then(({ token }) => pedir(env, '/' + encodeURIComponent(c.id) + '?fields=' + CAMPOS(25), token)).then((x) => (x.messages && x.messages.data) || []).catch((e) => { console.error('chat largo', e.message); return []; })));
    lista = [...new Map([...lista, ...mas.flat().filter((m) => m.id && m.from)].map((m) => [m.id, m])).values()];
    ya = await conocidos(lista);
  }
  const nuevos = lista.filter((m) => !ya.has(m.id)).map((m) => traducir(canal, m)).filter(Boolean).sort((a, b) => a.fecha - b.fecha);
  for (const m of nuevos.slice(0, cupo)) await guardarMensaje(env, canal, m);
}

export async function enviar(env, datos, contacto, texto, canal, foto) {
  const j = await pedir(env, '/' + (datos.sistema || 'me') + '/messages', datos.token, { recipient: { id: contacto }, messaging_type: 'RESPONSE', message: foto ? { attachment: { type: foto.clase, payload: { url: foto.url } } } : { text: texto } });
  return j.message_id;
}

/**
 * Conecta Facebook (clave de usuario o de página) o Instagram (clave de sistema, del «Unified login»).
 * Si la clave abre varias cuentas y no se eligió ninguna, devuelve la lista para elegir.
 */
export async function conectar(env, marca, token, pagina, red) {
  if (!token) throw new Error('Falta la clave de acceso.');
  if (red === 'instagram') {
    const cuentas = (await pedir(env, '/me/assigned_instagram_accounts?fields=id,username', token).catch(() => ({}))).data || [];
    if (!cuentas.length) throw new Error('Falta la clave de Instagram: esa no abre ninguna cuenta.');
    const c = cuentas.length === 1 ? cuentas[0] : cuentas.find((x) => x.id === pagina);
    if (!c) return { elegir: cuentas.map((x) => ({ id: x.id, nombre: '@' + x.username })) };
    await guardarCanal(env, marca, red, '@' + c.username, c.id, await cifrar(env.CRM_SECRETO, { token, sistema: c.id }));
    return { conectado: '@' + c.username };
  }
  if (!env.META_APP || !env.META_SECRETO) throw new Error('Falta guardar la clave secreta de la app de Meta en GitHub.');
  // Sin este cambio la clave vence en un par de horas.
  const q = new URLSearchParams({ grant_type: 'fb_exchange_token', client_id: env.META_APP, client_secret: env.META_SECRETO, fb_exchange_token: token });
  token = (await pedir(env, '/oauth/access_token?' + q, token)).access_token;
  const lista = await pedir(env, '/me/accounts?limit=100&fields=access_token,id,name', token).catch(() => null);
  const paginas = lista && lista.data && lista.data.length ? lista.data : [{ ...(await pedir(env, '/me?fields=id,name', token)), access_token: token }];
  const p = paginas.length === 1 ? paginas[0] : paginas.find((x) => x.id === pagina);
  if (!p) return { elegir: paginas.map((x) => ({ id: x.id, nombre: x.name })) };
  // Los avisos al instante solo llegan con la app publicada y verificada; mientras tanto lee «revisar».
  await pedir(env, '/' + p.id + '/subscribed_apps', p.access_token, { subscribed_fields: 'messages,message_echoes' }).catch((x) => console.error(x.message));
  await guardarCanal(env, marca, red, p.name, p.id, await cifrar(env.CRM_SECRETO, { token: p.access_token }));
  return { conectado: p.name };
}
