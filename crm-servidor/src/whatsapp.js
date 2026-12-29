// WhatsApp por QR: varios números, sin costo por mensaje. Lo atiende whatsapp-nube/, o un servidor con WAHA si se configura WAHA_URL.
// No es una conexión oficial: el CRM responde a quien ya escribió, o a quien dio su teléfono en otra red, y no hace envíos masivos.
import { hmac, iguales, cifrar, aleatoria } from './cripto.js';
import { guardarMensaje, completarArchivos, guardarHistoria, contarFaltan, sumar, guardarCanal, canalPor, gasto, FILAS_DIA, filasDeHoy, hoy } from './datos.js';

const firma = (env) => hmac(env.CRM_SECRETO, 'waha');

function llamar(env, ruta, metodo, cuerpo, cabeceras) {
  const propio = !env.WAHA_URL && env.WHATSAPP;
  if (!propio && !(env.WAHA_URL && env.WAHA_CLAVE)) throw new Error('Falta encender el servidor de WhatsApp.');
  return (propio || globalThis).fetch((propio ? 'https://whatsapp' : env.WAHA_URL.replace(/\/$/, '')) + ruta, {
    method: metodo,
    headers: { 'x-api-key': env.WAHA_CLAVE || '', 'content-type': 'application/json', ...cabeceras },
    body: cuerpo && JSON.stringify(cuerpo),
  });
}

async function waha(env, ruta, metodo = 'GET', cuerpo) {
  const r = await llamar(env, ruta, metodo, cuerpo, { accept: 'application/json' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('WhatsApp: ' + (typeof j.error === 'string' ? j.error : 'respondió ' + r.status + '.'));
  return j;
}

/** Abre la conexión de un número: la primera vez, o la de uno que se había quitado y vuelve con sus chats. */
export const abrir = async (env, sesion, origen) => waha(env, '/api/sessions', 'POST', {
  name: sesion,
  start: true,
  config: {
    webhooks: [{
      url: origen + '/entrada/whatsapp',
      events: ['message.any', 'session.status'],
      hmac: { key: await firma(env) },
      retries: { policy: 'linear', delaySeconds: 2, attempts: 15 },
    }],
  },
});

export async function agregar(env, marca, nombre, origen) {
  const sesion = marca + '_' + aleatoria().slice(0, 10);
  await abrir(env, sesion, origen);
  await guardarCanal(env, marca, 'whatsapp', nombre, sesion, await cifrar(env.CRM_SECRETO, { sesion }));
  return { sesion };
}

/** Estado del número; mientras espera el teléfono, devuelve también el QR. */
export async function estado(env, sesion) {
  const s = await waha(env, '/api/sessions/' + sesion);
  const q = s.status === 'SCAN_QR_CODE' ? await waha(env, '/api/' + sesion + '/auth/qr').catch(() => null) : null;
  return { estado: s.status, tandas: s.tandas || 0, paquetes: s.paquetes || 0, chats: s.chats || 0, etiquetados: s.etiquetados || 0, sinchat: s.sinchat || 0, detalle: s.falla || '', perdidos: s.perdidos || [], repaso: s.repaso || null, qr: q && q.data ? 'data:' + (q.mimetype || 'image/png') + ';base64,' + q.data : '' };
}

// Si el número ya no existe allá, igual se quita del CRM.
export const quitar = (env, sesion) => waha(env, '/api/sessions/' + sesion, 'DELETE').catch((e) => { if (!/404|ya no está/.test(e.message)) throw e; });

/** Si ese teléfono tiene WhatsApp. No le escribe a nadie. */
export const existe = async (env, sesion, telefono) => !!(await waha(env, '/api/contacts/check-exists?phone=' + telefono + '&session=' + encodeURIComponent(sesion))).numberExists;

/** Los bytes de un archivo, o el pedazo que pida el navegador. */
export const archivo = (env, sesion, id, rango) => llamar(env, '/api/archivo/' + encodeURIComponent(sesion) + '/' + encodeURIComponent(id), 'GET', undefined, rango ? { range: rango } : {});

/** Le pide al teléfono cómo abrir los archivos que entraron sin eso. La respuesta llega después, como un aviso «files». */
export async function traer(env, c) {
  const m = (await env.DB.prepare('SELECT ext_id, entrante, adjunto, fecha FROM mensajes WHERE conv_id=? ORDER BY fecha DESC, id DESC LIMIT 80').bind(c.id).all()).results;
  const i = m.findIndex((x) => x.adjunto === 'telefono');
  if (i < 0) return;
  // Se piden los anteriores a un mensaje: sirve el que va justo después del archivo.
  const x = m[Math.max(0, i - 1)];
  await waha(env, '/api/traer', 'POST', { session: c.canal_ext, contacto: c.ext_id, id: x.ext_id, mio: !x.entrante, fecha: x.fecha, faltan: m.filter((y) => y.adjunto === 'telefono').slice(0, 50).map((y) => ({ id: y.ext_id, mio: !y.entrante })) });
}

/** Compara con el teléfono los chats movidos en los últimos días: le pide los 50 mensajes anteriores al último que tiene el CRM. */
export async function repasar(env, canal, dias, tope) {
  const chats = (await env.DB.prepare(`SELECT v.ext_id AS contacto, m.ext_id AS id, m.entrante, m.fecha FROM conversaciones v
      JOIN mensajes m ON m.id=(SELECT id FROM mensajes WHERE conv_id=v.id AND via=0 AND ext_id NOT LIKE 'env-%' ORDER BY fecha DESC, id DESC LIMIT 1)
    WHERE v.canal_id=?1 AND v.ultimo>?2
    UNION ALL SELECT r.ext_id, m.ext_id, m.entrante, m.fecha FROM rutas r
      JOIN mensajes m ON m.id=(SELECT id FROM mensajes WHERE conv_id=r.conv_id AND via=r.id AND ext_id NOT LIKE 'env-%' ORDER BY fecha DESC, id DESC LIMIT 1)
    WHERE r.canal_id=?1 AND m.fecha>?2 ORDER BY 4 DESC LIMIT ?3`).bind(canal.id, Date.now() - dias * 86400000, tope).all()).results;
  if (!chats.length) return { chats: 0 };
  await env.DB.prepare("UPDATE canales SET historia=json_remove(CASE WHEN historia='' THEN '{}' ELSE historia END,'$.repaso') WHERE id=?").bind(canal.id).run();
  await waha(env, '/api/repasar', 'POST', { session: canal.ext_id, chats: chats.map((x) => ({ contacto: x.contacto, id: x.id, mio: !x.entrante, fecha: x.fecha })) });
  return { chats: chats.length };
}

// Un cliente con etiqueta y sin mensajes entra con fecha muy vieja: va al final y no cuenta como lead de hoy.
const SIN_MENSAJES = 'Sin mensajes recientes en WhatsApp', SIN_FECHA = 1000000000000;

/** Las etiquetas de WhatsApp Business. Llega la lista entera, así que lo que ya no está se quita. */
async function recibirEtiquetas(env, sesion, { etiquetas = [], chats = {}, solos = {} }) {
  const canal = await canalPor(env, 'whatsapp', sesion);
  if (!canal) return;
  const faltan = Object.entries(solos).map(([c, n]) => ({ c, t: telefonoDe(c), n: [n, telefonoDe(c)].filter(Boolean).join(' · ') }));
  if (faltan.length) {
    await env.DB.prepare(`INSERT OR IGNORE INTO conversaciones (canal_id, ext_id, nombre, telefono, asignado, etapa, creado, ultimo, ultimo_texto, cambio)
      SELECT ?1, value->>'c', value->>'n', value->>'t', ?4, 'Lead entrante', ${SIN_FECHA}+key, ${SIN_FECHA}+key, '${SIN_MENSAJES}', ?3 FROM json_each(?2) WHERE NOT EXISTS (SELECT 1 FROM rutas r WHERE r.canal_id=?1 AND r.ext_id=value->>'c')`)
      .bind(canal.id, JSON.stringify(faltan), Date.now(), /^[^,]+$/.test(canal.atiende) ? canal.atiende : '').run();
  }
  // Los que entraron antes con la fecha del momento tapaban a los demás. Si ya tienen mensajes, toman la fecha y el texto del último.
  await env.DB.prepare(`UPDATE conversaciones SET cambio=?2, creado=IFNULL((SELECT MIN(fecha) FROM mensajes WHERE conv_id=conversaciones.id),${SIN_FECHA}+id),
      ultimo=IFNULL((SELECT MAX(fecha) FROM mensajes WHERE conv_id=conversaciones.id),${SIN_FECHA}+id),
      ultimo_texto=IFNULL((SELECT IFNULL(NULLIF(substr(texto,1,140),''),'Archivo') FROM mensajes WHERE conv_id=conversaciones.id ORDER BY fecha DESC LIMIT 1),ultimo_texto)
    WHERE canal_id=?1 AND ultimo_texto='${SIN_MENSAJES}' AND ultimo>1100000000000`).bind(canal.id, Date.now()).run();
  await env.DB.prepare(`WITH j AS MATERIALIZED (SELECT key AS k, value AS e FROM json_each(?2)),
      n AS MATERIALIZED (SELECT v.id, IFNULL(j.e,'[]') AS e FROM conversaciones v LEFT JOIN j ON j.k=v.ext_id WHERE v.canal_id=?1)
    UPDATE conversaciones SET etiquetas=n.e, cambio=?3 FROM n WHERE conversaciones.id=n.id AND conversaciones.etiquetas<>n.e`).bind(canal.id, JSON.stringify(chats), Date.now()).run();
  await env.DB.prepare('UPDATE canales SET etiquetas=? WHERE id=?').bind(JSON.stringify(etiquetas.map((x) => ({ nombre: x.nombre, color: x.color }))), canal.id).run();
}

const telefonoDe = (contacto) => (contacto.endsWith('@lid') ? '' : '+' + contacto.split('@')[0].split(':')[0]);

/** Una tanda de chats anteriores. Con el cupo del día gastado contesta 429 y WhatsApp la vuelve a mandar después. */
async function recibirTanda(env, sesion, { mensajes = [], nombres = {}, portada, repaso }) {
  const canal = await canalPor(env, 'whatsapp', sesion);
  if (!canal) return new Response('ok');
  if (mensajes.length && (await filasDeHoy(env)) >= FILAS_DIA * (portada ? 1.3 : 1.2)) return new Response('cupo', { status: 429 });
  let filas = 0;
  const cuenta = repaso && mensajes.length ? await contarFaltan(env, canal, mensajes) : null;
  if (mensajes.length) filas += await guardarHistoria(env, canal, mensajes.map((m) => ({ ...m, nombre: telefonoDe(m.contacto), telefono: telefonoDe(m.contacto) })));
  const lista = Object.entries(nombres).map(([c, n]) => ({ c, n: [n, telefonoDe(c)].filter(Boolean).join(' · ') }));
  if (lista.length) {
    filas += gasto(await env.DB.prepare(`WITH n AS MATERIALIZED (SELECT v.id, j.value->>'n' AS n FROM json_each(?2) j
        CROSS JOIN conversaciones v ON v.canal_id=?1 AND v.ext_id=j.value->>'c' WHERE v.nombre IN ('', v.telefono))
      UPDATE conversaciones SET nombre=n.n, cambio=?3 FROM n WHERE conversaciones.id=n.id`).bind(canal.id, JSON.stringify(lista), Date.now()).run());
  }
  const h = JSON.parse(canal.historia || '{}');
  await env.DB.prepare('UPDATE canales SET historia=? WHERE id=?').bind(JSON.stringify({ dia: hoy(), filas: (h.dia === hoy() ? h.filas || 0 : 0) + filas, repaso: cuenta ? sumar(h.repaso, cuenta) : h.repaso,
    // Hasta qué fecha llegó cada chat que mandó el teléfono, para saber si la comparación cubre lo reciente.
    ...(repaso && { llegaron: [...(h.repaso ? h.llegaron || [] : []), ...[...new Set(mensajes.map((m) => m.contacto))].map((c) => { const l = mensajes.filter((m) => m.contacto === c); return { chat: c.slice(-19, -15), n: l.length, desde: Math.min(...l.map((m) => m.fecha)), hasta: Math.max(...l.map((m) => m.fecha)) }; })].slice(-80) }) }), canal.id).run();
  return new Response('ok');
}

export async function recibir(env, req) {
  const crudo = await req.text();
  if (!iguales((req.headers.get('x-webhook-hmac') || '').toLowerCase(), await hmac(await firma(env), crudo, 'SHA-512')))
    return new Response('firma', { status: 401 });
  const a = JSON.parse(crudo), p = a.payload || {};
  if (a.event === 'history') return recibirTanda(env, String(a.session), p).catch((e) => new Response(String(e.message).slice(0, 150), { status: 500 }));
  if (a.event === 'labels') { await recibirEtiquetas(env, String(a.session), p); return new Response('ok'); }
  if (a.event === 'files') {
    const v = await env.DB.prepare("SELECT IFNULL(r.conv_id,v.id) AS id FROM canales c LEFT JOIN rutas r ON r.canal_id=c.id AND r.ext_id=?2 LEFT JOIN conversaciones v ON v.canal_id=c.id AND v.ext_id=?2 WHERE c.tipo='whatsapp' AND c.activo=1 AND c.ext_id=?1").bind(String(a.session), String(p.contacto)).first();
    if (v?.id) await completarArchivos(env, v.id, p.archivos);
    return new Response('ok');
  }
  if (a.event === 'session.status') {
    const falla = { WORKING: '', FAILED: 'WhatsApp cerró la conexión. Toca «Ver estado» y escanea el código otra vez.' }[p.status];
    if (falla !== undefined) await env.DB.prepare("UPDATE canales SET falla=?1, visto=CASE WHEN ?1='' THEN ?3 ELSE visto END WHERE tipo='whatsapp' AND ext_id=?2").bind(falla, String(a.session), Date.now()).run();
    return new Response('ok');
  }
  const contacto = p.fromMe ? p.to || p.from : p.from;
  // Solo chats de persona a persona: ni grupos, ni estados, ni canales.
  if (a.event !== 'message.any' || !p.id || !/@(c\.us|s\.whatsapp\.net|lid)$/.test(contacto || '')) return new Response('ok');
  const canal = await canalPor(env, 'whatsapp', a.session);
  if (!canal) return new Response('ok');
  const d = p._data || {};
  const tel = telefonoDe(contacto);
  const alias = p.fromMe ? '' : d.notifyName || d.pushName || (d.Info && d.Info.PushName);
  const g = await guardarMensaje(env, canal, {
    id: String(p.id), contacto, entrante: !p.fromMe, fecha: Math.round(Number(p.timestamp) * 1000) || 0, texto: p.body,
    nombre: [alias, tel].filter(Boolean).join(' · '),
    telefono: tel,
    adjunto: p.archivo || (p.hasMedia ? 'telefono' : ''),
  });
  return new Response(g.nuevo ? 'nuevo' : 'ok');
}

export async function enviar(env, datos, contacto, texto, canal, foto) {
  const j = foto && foto.clase !== 'image'
    ? await waha(env, '/api/sendArchivo', 'POST', { session: datos.sesion, chatId: contacto, caption: texto, archivo: { clase: foto.clase, mime: foto.mime, datos: foto.datos, nombre: foto.nombre, voz: foto.voz, segundos: foto.segundos } })
    : foto
    ? await waha(env, '/api/sendImage', 'POST', { session: datos.sesion, chatId: contacto, caption: texto, file: { mimetype: 'image/jpeg', filename: 'foto.jpg', data: foto.datos }, mini: foto.mini, ancho: foto.ancho, alto: foto.alto })
    : await waha(env, '/api/sendText', 'POST', { session: datos.sesion, chatId: contacto, text: texto });
  const id = j.id && typeof j.id === 'object' ? j.id._serialized : j.id;
  return { id: id || 'env-' + aleatoria().slice(0, 16), archivo: foto && foto.clase !== 'image' ? j.archivo : '' };
}
