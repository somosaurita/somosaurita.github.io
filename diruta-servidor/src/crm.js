// CRM de DI RUTA: los chats de su WhatsApp, en qué va cada contacto y los mensajes predeterminados.
// La conexión con WhatsApp la sostiene whatsapp-nube/. Los chats se guardan solo en la base de DI RUTA.
import { aleatoria } from './cripto.js';
import { exigir } from './falla.js';

export const ETAPAS = ['Nuevo', 'Interesado', 'Propuesta enviada', 'Activo', 'Descartado'];
const linea = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const parrafo = (v, n) => String(v ?? '').replace(/\r/g, '').trim().slice(0, n);
const dinero = (n) => 'USD ' + Number(n).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** «0414-123.45.67» → «584141234567». Nada si no parece un teléfono. */
export function whatsapp(t) {
  let n = String(t || '').replace(/\D/g, '');
  if (n.startsWith('00')) n = n.slice(2);
  if (n.length === 11 && n[0] === '0') n = '58' + n.slice(1);
  if (n.length === 10 && n[0] === '4') n = '58' + n;
  return n.length >= 11 && n.length <= 15 ? n : '';
}

/* ---------- el servicio de WhatsApp ---------- */
const llamar = (env, ruta, metodo = 'GET', cuerpo, cabeceras) => (env.WA_URL ? fetch : env.WHATSAPP.fetch.bind(env.WHATSAPP))((env.WA_URL || 'https://whatsapp') + ruta, { method: metodo, headers: { 'content-type': 'application/json', ...cabeceras }, body: cuerpo && JSON.stringify(cuerpo) });
async function wa(env, ruta, metodo, cuerpo) {
  const r = await llamar(env, ruta, metodo, cuerpo), j = await r.json().catch(() => ({}));
  exigir(r.ok, r.status === 404 ? 404 : 503, typeof j.error === 'string' ? j.error : 'WhatsApp no contestó. Intenta otra vez.');
  return j;
}
const elNumero = (env) => env.DB.prepare('SELECT * FROM numeros WHERE activo=1 ORDER BY id DESC LIMIT 1').first();

async function verNumero(env) {
  const n = await elNumero(env);
  if (!n) return { estado: 'sin_numero' };
  const s = await wa(env, '/api/sessions/' + n.sesion).catch((e) => { if (e.estado === 404) return null; throw e; });
  if (!s) return { estado: 'caido' };
  // Mientras arranca o se reconecta, vale lo último que se supo.
  const estado = { WORKING: 'conectado', SCAN_QR_CODE: 'esperando', FAILED: 'caido' }[s.status] || n.estado;
  if (n.estado !== estado) await env.DB.prepare('UPDATE numeros SET estado=? WHERE id=?').bind(estado, n.id).run();
  const q = s.status === 'SCAN_QR_CODE' ? await wa(env, `/api/${n.sesion}/auth/qr`).catch(() => null) : null;
  return { estado, qr: q?.data ? `data:${q.mimetype};base64,${q.data}` : '' };
}

async function quitarNumero(env) {
  const n = await elNumero(env);
  if (!n) return;
  await wa(env, '/api/sessions/' + n.sesion, 'DELETE').catch((e) => { if (e.estado !== 404) throw e; });
  await env.DB.prepare('UPDATE numeros SET activo=0 WHERE id=?').bind(n.id).run();
}

/* ---------- guardar ---------- */
async function guardar(env, sesion, m) {
  const tel = m.contacto.endsWith('@lid') ? '' : '+' + m.contacto.split(/[@:]/)[0], ahora = Date.now(), fecha = Math.min(m.fecha || ahora, ahora);
  const c = await env.DB.prepare(`INSERT INTO chats (contacto, nombre, telefono, tel10, creado) VALUES (?1,?2,?3,substr(?3,-10),?4)
    ON CONFLICT (contacto) DO UPDATE SET nombre=CASE WHEN nombre='' THEN excluded.nombre ELSE nombre END RETURNING id, oculto`).bind(m.contacto, linea(m.nombre, 80), tel, ahora).first();
  if (c.oculto && !m.quien) return { id: c.id };
  const resumen = linea(m.texto, 140) || (m.adjunto.startsWith('nota:') ? linea(m.adjunto.slice(5), 140) : 'Archivo');
  const [r] = await env.DB.batch([
    env.DB.prepare('INSERT INTO mensajes (chat, ext_id, sesion, mio, texto, adjunto, fecha, quien) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING').bind(c.id, m.id, sesion, m.mio ? 1 : 0, parrafo(m.texto, 4000), m.adjunto, fecha, m.quien || ''),
    // changes() es lo que hizo la orden anterior: si el mensaje ya estaba, no se cuenta otra vez.
    env.DB.prepare(`UPDATE chats SET oculto=0, sin_leer=CASE WHEN ?1 THEN 0 ELSE sin_leer+1 END, ultimo_texto=CASE WHEN ?2>=ultimo THEN ?3 ELSE ultimo_texto END, ultimo_mio=CASE WHEN ?2>=ultimo THEN ?1 ELSE ultimo_mio END, ultimo=MAX(ultimo,?2) WHERE id=?4 AND changes()>0`).bind(m.mio ? 1 : 0, fecha, resumen, c.id),
  ]);
  // Un mensaje que no se podía abrir y ahora sí: toma su contenido.
  if (!r.meta.changes && !m.adjunto.startsWith('nota:') && (m.texto || m.adjunto)) await env.DB.prepare("UPDATE mensajes SET texto=?, adjunto=? WHERE chat=? AND ext_id=? AND adjunto LIKE 'nota:%'").bind(parrafo(m.texto, 4000), m.adjunto, c.id, m.id).run();
  return { id: c.id, nuevo: !!r.meta.changes };
}

/** Lo que manda el servicio de WhatsApp. Cada aviso viene firmado con la clave de su número. */
export async function recibir(env, req) {
  const crudo = await req.text();
  let a; try { a = JSON.parse(crudo); } catch { return new Response('no', { status: 400 }); }
  const n = await env.DB.prepare('SELECT * FROM numeros WHERE sesion=?').bind(String(a?.session || '')).first();
  const firma = Uint8Array.from((/^[0-9a-f]{128}$/.exec(req.headers.get('x-webhook-hmac') || '')?.[0] || '').match(/../g) || [], (x) => parseInt(x, 16)), T = new TextEncoder();
  const k = n && await crypto.subtle.importKey('raw', T.encode(n.clave), { name: 'HMAC', hash: 'SHA-512' }, false, ['verify']);
  if (!k || !await crypto.subtle.verify('HMAC', k, firma, T.encode(crudo))) return new Response('firma', { status: 401 });
  const p = a.payload || {};
  if (!n.activo) return new Response('ok');
  if (a.event === 'session.status') {
    const e = { WORKING: 'conectado', FAILED: 'caido' }[p.status];
    if (e) await env.DB.prepare('UPDATE numeros SET estado=? WHERE id=?').bind(e, n.id).run();
    return new Response('ok');
  }
  const contacto = String((p.fromMe ? p.to : p.from) || '');
  // Solo mensajes nuevos y de persona a persona. Ni grupos, ni estados, ni chats de antes de conectar.
  if (a.event !== 'message.any' || !p.id || !/@(s\.whatsapp\.net|lid)$/.test(contacto)) return new Response('ok');
  const r = await guardar(env, n.sesion, { id: String(p.id), contacto, mio: !!p.fromMe, fecha: Math.round(Number(p.timestamp) * 1000) || 0, texto: p.body, nombre: p.fromMe ? '' : p._data?.pushName, adjunto: String(p.archivo || (p.hasMedia ? 'nota:Archivo que solo se puede abrir en el teléfono' : '')).slice(0, 1000) });
  return new Response(r.nuevo ? 'nuevo' : 'ok');
}

/* ---------- enviar ---------- */
async function enviar(env, u, contacto, nombre, texto, foto) {
  const n = await elNumero(env);
  exigir(n?.estado === 'conectado', 409, 'Conecta primero el WhatsApp de DI RUTA.');
  const r = foto
    ? await wa(env, '/api/sendImage', 'POST', { session: n.sesion, chatId: contacto, caption: texto, file: { data: foto.datos }, mini: foto.mini, ancho: foto.ancho, alto: foto.alto })
    : await wa(env, '/api/sendText', 'POST', { session: n.sesion, chatId: contacto, text: texto });
  return guardar(env, n.sesion, { id: String(r.id), contacto, mio: 1, fecha: 0, texto, nombre, adjunto: foto ? String(r.archivo || 'nota:Foto enviada').slice(0, 1000) : '', quien: u.nombre });
}
/** A un teléfono que quizá nunca ha escrito: primero se comprueba que tenga WhatsApp. */
async function aTelefono(env, u, telefono, nombre, texto) {
  const t = whatsapp(telefono), n = await elNumero(env);
  exigir(t, 400, 'Falta un teléfono válido.');
  exigir(n?.estado === 'conectado', 409, 'Conecta primero el WhatsApp de DI RUTA.');
  const ya = await env.DB.prepare('SELECT contacto FROM chats WHERE tel10=? AND telefono=? LIMIT 1').bind(t.slice(-10), '+' + t).first();
  if (!ya) exigir((await wa(env, `/api/contacts/check-exists?phone=${t}&session=${n.sesion}`)).numberExists, 400, 'Ese teléfono no tiene WhatsApp.');
  return enviar(env, u, ya?.contacto || t + '@s.whatsapp.net', nombre, texto);
}

/* ---------- mensajes predeterminados ---------- */
/** Llena lo que va entre llaves. Lo que no se sabe se quita sin dejar huecos. */
export function llenar(texto, d) {
  return texto.replace(/\{(\w+)\}/g, (_, k) => d[k] ?? '').replace(/[ \t]{2,}/g, ' ').replace(/ +([,.;:!?])/g, '$1').replace(/(^|\n)Hola,\./g, '$1Hola.').replace(/,(?=[.;:!?])/g, '').trim();
}
const datosDe = (env, p) => ({
  nombre: p.para.split(' ')[0], comercio: p.comercio, repartidor: p.reparte?.split(' ')[0] || 'nuestro repartidor',
  enlace: `${env.ORIGEN}/diruta/seguir/#${p.codigo}`, cobrar: p.cobrar ? `Pagas al recibir: ${dinero(p.cobrar)}.` : '', pedido: p.id,
});
const conGente = (env, id) => env.DB.prepare('SELECT p.*, r.nombre reparte, c.telefono tel_comercio FROM pedidos p LEFT JOIN personas r ON r.id=p.repartidor LEFT JOIN personas c ON c.id=p.comercio_id WHERE p.id=?').bind(id).first();
const pasoDe = (p, para) => (p.estado === 'entregado' ? 'entregado' : para === 'comercio' ? 'voy' : p.estado === 'en_camino' ? 'en_camino' : 'creado');
const destino = (p, para) => (para === 'comercio' ? [p.tel_comercio || p.de_tel, p.comercio] : [p.telefono, p.para]);
const anotar = (env, p, que, quien) => env.DB.prepare('INSERT INTO historia (pedido, que, quien, cuando) VALUES (?,?,?,?)').bind(p.id, que, quien, Date.now()).run();

/** El texto que toca ahora para un pedido. */
export async function textoPara(env, id, para) {
  const p = await conGente(env, id), l = await env.DB.prepare('SELECT * FROM listos WHERE paso=? AND para=? ORDER BY id LIMIT 1').bind(pasoDe(p, para), para).first();
  return { p, l, texto: l ? llenar(l.texto, datosDe(env, p)) : '' };
}

/** Los que están marcados para salir solos cuando un pedido cambia de paso. Cada uno sale una sola vez por pedido. */
export async function solos(env, id, paso) {
  const n = await elNumero(env);
  if (!n) return;
  const p = await conGente(env, id);
  for (const l of (await env.DB.prepare('SELECT * FROM listos WHERE paso=? AND solo=1 ORDER BY id').bind(paso).all()).results) {
    const [tel, nombre] = destino(p, l.para);
    if (!tel || !(await env.DB.prepare('INSERT OR IGNORE INTO avisados (pedido, listo) VALUES (?,?)').bind(p.id, l.id).run()).meta.changes) continue;
    try { await aTelefono(env, { nombre: 'DI RUTA' }, tel, nombre, llenar(l.texto, datosDe(env, p))); await anotar(env, p, `aviso enviado al ${l.para}: ${l.titulo}`, 'DI RUTA'); } catch (e) {
      await env.DB.prepare('DELETE FROM avisados WHERE pedido=? AND listo=?').bind(p.id, l.id).run();
      await anotar(env, p, `no salió el aviso al ${l.para}: ${e.message}`, 'DI RUTA');
    }
  }
}

const elChat = async (env, id) => { const c = await env.DB.prepare('SELECT * FROM chats WHERE id=? AND oculto=0').bind(Number(id) || 0).first(); exigir(c, 404, 'Ese chat ya no está.'); return c; };
const ES = `(SELECT rol FROM personas x WHERE x.tel10=c.tel10 AND c.tel10<>'' AND x.activo=1 AND x.rol<>'jefe' LIMIT 1) rol, (SELECT nombre FROM personas x WHERE x.tel10=c.tel10 AND c.tel10<>'' AND x.activo=1 AND x.rol<>'jefe' LIMIT 1) conocido, (SELECT para FROM pedidos x WHERE x.tel10=c.tel10 AND c.tel10<>'' ORDER BY id DESC LIMIT 1) cliente`;

export const RUTAS = {
  'GET whatsapp': (env) => verNumero(env),
  'POST whatsapp': async (env, u, q, b) => {
    if (b.accion === 'quitar') { await quitarNumero(env); return { ok: true }; }
    exigir(['conectar', 'otro'].includes(b.accion), 400, 'Eso no existe.');
    const ya = await elNumero(env);
    if (ya && b.accion === 'otro' && ya.estado !== 'conectado') await quitarNumero(env);
    else if (ya) { const v = await verNumero(env); if (v.estado !== 'caido') return v; await quitarNumero(env); }
    const sesion = 'diruta_' + aleatoria(5), clave = aleatoria();
    // Primero se anota: si WhatsApp avisa enseguida, aquí ya se sabe de quién es.
    await env.DB.prepare('INSERT INTO numeros (sesion, clave, creado) VALUES (?,?,?)').bind(sesion, clave, Date.now()).run();
    try { await wa(env, '/api/sessions', 'POST', { name: sesion, start: true, config: { webhooks: [{ url: 'diruta', hmac: { key: clave } }] } }); } catch (e) { await env.DB.prepare('DELETE FROM numeros WHERE sesion=?').bind(sesion).run(); throw e; }
    return { estado: 'esperando', qr: '' };
  },
  'GET chats': async (env) => {
    const [n, c, l] = await env.DB.batch([
      env.DB.prepare('SELECT estado FROM numeros WHERE activo=1 ORDER BY id DESC LIMIT 1'),
      env.DB.prepare(`SELECT c.id, c.nombre, c.telefono, c.etapa, c.nota, c.creado, c.ultimo, c.ultimo_texto, c.ultimo_mio, c.sin_leer, ${ES} FROM chats c WHERE oculto=0 AND ultimo>0 ORDER BY ultimo DESC LIMIT 500`),
      env.DB.prepare('SELECT * FROM listos ORDER BY id'),
    ]);
    return { numero: n.results[0]?.estado || 'sin_numero', etapas: ETAPAS, chats: c.results, listos: l.results };
  },
  'GET chat': async (env, u, q) => {
    const c = await elChat(env, q.get('id'));
    const [m, p] = await env.DB.batch([
      env.DB.prepare('SELECT id, mio, texto, adjunto, fecha, quien FROM mensajes WHERE chat=? ORDER BY fecha DESC, id DESC LIMIT 150').bind(c.id),
      env.DB.prepare(`SELECT id, para, comercio, estado, voy, creado FROM pedidos WHERE ?1<>'' AND (tel10=?1 OR comercio_id IN (SELECT id FROM personas WHERE tel10=?1 AND rol='comercio')) ORDER BY id DESC LIMIT 8`).bind(c.tel10),
    ]);
    return { id: c.id, mensajes: m.results.reverse(), pedidos: p.results };
  },
  'POST leido': async (env, u, q, b) => { await env.DB.prepare('UPDATE chats SET sin_leer=0 WHERE id=?').bind(Number(b.chat) || 0).run(); return { ok: true }; },
  'POST chat': async (env, u, q, b) => {
    const c = await elChat(env, b.id), etapa = b.etapa ?? c.etapa;
    exigir(ETAPAS.includes(etapa), 400, 'Esa etapa no existe.');
    await env.DB.prepare('UPDATE chats SET etapa=?, nota=?, nombre=? WHERE id=?').bind(etapa, b.nota == null ? c.nota : parrafo(b.nota, 1000), b.nombre == null ? c.nombre : linea(b.nombre, 80), c.id).run();
    return { ok: true };
  },
  // Saca del CRM un chat que no es de DI RUTA. En el teléfono no se borra nada.
  'POST olvidar': async (env, u, q, b) => {
    const c = await elChat(env, b.chat);
    await env.DB.batch([env.DB.prepare('DELETE FROM mensajes WHERE chat=?').bind(c.id), env.DB.prepare("UPDATE chats SET oculto=1, nombre='', nota='', ultimo=0, ultimo_texto='', sin_leer=0, etapa='Nuevo' WHERE id=?").bind(c.id)]);
    return { ok: true };
  },
  'POST mensaje': async (env, u, q, b) => {
    const t = parrafo(b.texto, 4000), f = b.foto;
    exigir(t || f, 400, 'Escribe el mensaje.');
    exigir(!f || typeof f.datos === 'string' && f.datos.length < 3000000 && /^\/9j\/[A-Za-z0-9+/]+=*$/.test(f.datos) && typeof f.mini === 'string' && /^\/9j\/[A-Za-z0-9+/]+=*$/.test(f.mini) && f.mini.length < 40000 && [f.ancho, f.alto].every((x) => Number.isInteger(x) && x > 0 && x < 10000), 400, 'Esa foto no sirve. Prueba con otra.');
    if (b.chat) { const c = await elChat(env, b.chat); return enviar(env, u, c.contacto, '', t, f); }
    exigir(!f, 400, 'Abre primero el chat.');
    return aTelefono(env, u, b.telefono, linea(b.nombre, 80), t);
  },
  // Un mensaje predeterminado, ya lleno con los datos de ese contacto y su último pedido.
  'GET usar': async (env, u, q) => {
    const c = await elChat(env, q.get('chat')), l = await env.DB.prepare('SELECT * FROM listos WHERE id=?').bind(Number(q.get('listo')) || 0).first();
    exigir(l, 404, 'Ese mensaje ya no está.');
    const x = await env.DB.prepare(`SELECT id FROM pedidos WHERE ?1<>'' AND estado<>'cancelado' AND (tel10=?1 OR comercio_id IN (SELECT id FROM personas WHERE tel10=?1 AND rol='comercio')) ORDER BY id DESC LIMIT 1`).bind(c.tel10).first();
    exigir(x || !/\{(?!nombre\})\w+\}/.test(l.texto), 409, 'Ese mensaje lleva los datos de un pedido y este contacto todavía no tiene ninguno.');
    const d = x ? datosDe(env, await conGente(env, x.id)) : {};
    return { texto: llenar(l.texto, l.paso ? d : { ...d, nombre: c.nombre.split(' ')[0] || (x ? d.nombre : '') }) };
  },
  'GET archivo': async (env, u, q) => {
    const m = await env.DB.prepare("SELECT m.ext_id, m.sesion, m.adjunto FROM mensajes m JOIN chats c ON c.id=m.chat WHERE m.id=? AND c.oculto=0 AND m.adjunto LIKE 'wa:%'").bind(Number(q.get('id')) || 0).first();
    exigir(m, 404, 'Ese archivo ya no está.');
    const r = await llamar(env, `/api/archivo/${encodeURIComponent(m.sesion)}/${encodeURIComponent(m.ext_id)}`), tipo = String(JSON.parse(m.adjunto.slice(3)).m || '').split(';')[0].trim();
    exigir(r.ok, 404, 'Ese archivo ya no está disponible. Míralo en el teléfono.');
    // Lo que no sea foto, audio, video o PDF se entrega como archivo para bajar, nunca como página.
    return new Response(r.body, { headers: { 'content-type': /^(image\/(jpeg|png|webp|gif)|audio\/[\w.+-]+|video\/[\w.+-]+|application\/pdf)$/.test(tipo) ? tipo : 'application/octet-stream' } });
  },
  'POST listo': async (env, u, q, b) => {
    const titulo = linea(b.titulo, 60), t = parrafo(b.texto, 1000);
    exigir(titulo && t, 400, 'Escribe el nombre y el mensaje.');
    if (!b.id) return { id: (await env.DB.prepare('INSERT INTO listos (titulo, texto) VALUES (?,?)').bind(titulo, t).run()).meta.last_row_id };
    const r = await env.DB.prepare("UPDATE listos SET titulo=?, texto=?, solo=CASE WHEN paso='' THEN 0 ELSE ? END WHERE id=?").bind(titulo, t, b.solo ? 1 : 0, Number(b.id)).run();
    exigir(r.meta.changes, 404, 'Ese mensaje ya no está.');
    return { id: Number(b.id) };
  },
  'POST borrar-listo': async (env, u, q, b) => {
    const r = await env.DB.prepare("DELETE FROM listos WHERE id=? AND paso=''").bind(Number(b.id) || 0).run();
    exigir(r.meta.changes, 409, 'Ese mensaje va con los pasos del pedido: se puede cambiar, no borrar.');
    return { ok: true };
  },
};

/** Avisar por un pedido. Sin «texto» solo dice qué se mandaría. El comercio solo puede verlo; envía DI RUTA. */
export async function avisar(env, u, pedido, b) {
  const para = b.para === 'comercio' ? 'comercio' : 'cliente', { p, l, texto } = await textoPara(env, pedido.id, para), [tel, nombre] = destino(p, para);
  if (b.texto == null) return { texto, telefono: tel || '', conectado: u.rol === 'jefe' && (await elNumero(env))?.estado === 'conectado' };
  exigir(u.rol === 'jefe', 403, 'Eso no lo puedes hacer.');
  const t = parrafo(b.texto, 4000); exigir(t, 400, 'Escribe el mensaje.');
  const r = await aTelefono(env, u, tel, nombre, t);
  if (l) await env.DB.prepare('INSERT OR IGNORE INTO avisados (pedido, listo) VALUES (?,?)').bind(p.id, l.id).run();
  await anotar(env, p, 'aviso enviado al ' + para, u.nombre);
  return { ok: true, chat: r.id };
}
