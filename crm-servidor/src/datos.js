/** Cómo se nombra un archivo en la lista de chats. */
export function queEs(adjunto) {
  if (!adjunto) return '[mensaje no compatible]';
  if (adjunto.startsWith('nota:')) return adjunto.slice(5).split('\n')[0];
  const x = adjunto.startsWith('wa:') ? JSON.parse(adjunto.slice(3)) : { t: adjunto.split(/[#\n]/)[1] };
  return { image: 'Foto', video: 'Video', audio: 'Audio', sticker: 'Sticker', enlace: 'Publicación compartida', file: x.n || 'Documento' }[x.t] || '[archivo]';
}

/**
 * Lo que sale sin que lo escriba una persona: el aviso a quien comenta, la IA de Meta y el saludo de WhatsApp Business.
 * La IA de Meta cambia sus palabras, pero contesta en segundos; desde Business Suite una persona tarda más de un minuto.
 * «tras» son los milisegundos desde el último mensaje del cliente. Si cambia, cambia también en la próxima medición de «respuestas».
 */
export function automatico(tipo, m, tras) {
  const t = String(m.texto || '');
  if (m.entrante || m.autor) return false;
  if (tipo === 'whatsapp') return tras < 60000 && (/^¡Bienvenid/.test(t) || t.includes('Gracias por contactar a '));
  return (tipo === 'facebook' || tipo === 'instagram') && (tras < 60000 || /^(Estás respondiendo .+ comentario de un usuario|Etiqueta automática agregada)|Gracias por comentar/.test(t));
}

/** Guarda un mensaje y pone al día su conversación. Repetir el mismo aviso no duplica nada. */
export async function guardarMensaje(env, canal, m) {
  const ahora = Date.now();
  const fecha = m.fecha || ahora;
  // El cliente que sigue por WhatsApp habla en el mismo chat donde empezó.
  const ruta = await env.DB.prepare('SELECT id, conv_id FROM rutas WHERE canal_id=? AND ext_id=?').bind(canal.id, m.contacto).first();
  if (!ruta) {
    const nueva = await env.DB.prepare("INSERT OR IGNORE INTO conversaciones (canal_id, ext_id, nombre, etapa, anuncio, creado, ultimo, cambio) VALUES (?,?,?,'Lead entrante',?,?,?,?)")
      .bind(canal.id, m.contacto, m.nombre || '', m.anuncio || '', fecha, fecha, ahora).run();
    if (nueva.meta.changes && canal.atiende) await repartir(env, canal, m.contacto);
  }
  const conv = ruta ? { id: ruta.conv_id, nombre: 'ya' } : await env.DB.prepare('SELECT id, nombre FROM conversaciones WHERE canal_id=? AND ext_id=?').bind(canal.id, m.contacto).first();
  const r = await env.DB.prepare('INSERT OR IGNORE INTO mensajes (conv_id, ext_id, entrante, texto, adjunto, autor, fecha, via) VALUES (?,?,?,?,?,?,?,?)')
    .bind(conv.id, m.id, m.entrante ? 1 : 0, m.texto || '', m.adjunto || '', m.autor || '', fecha, ruta ? ruta.id : 0).run();
  if (r.meta.changes) {
    const antes = !m.entrante && !m.autor ? (await env.DB.prepare('SELECT MAX(fecha) AS f FROM mensajes WHERE conv_id=? AND entrante=1 AND fecha<=?').bind(conv.id, fecha).first()).f : null;
    const persona = !m.entrante && !automatico(canal.tipo, m, antes ? fecha - antes : Infinity) ? 1 : 0;
    // Con solo el saludo de WhatsApp el cliente sigue esperando: queda en «Por responder» y sin leer. Orden de Juan Pablo, 28-dic-2026.
    const saludo = canal.tipo === 'whatsapp' && !m.entrante && !persona ? 1 : 0;
    // Queda cuánto esperó el cliente por una persona. Si ya le había contestado un automático, escribirle después de 7 días es retomarlo, no responderle.
    if (persona) await env.DB.prepare(`INSERT INTO respuestas (conv_id, fecha, tardo) SELECT id, ?1, ?1-falta FROM conversaciones WHERE id=?2 AND falta>0 AND falta<?1 AND (espera>0 OR ?1-falta<=${7 * 86400000})`).bind(fecha, conv.id).run();
    const resumen = (m.texto || queEs(m.adjunto)).slice(0, 140);
    await env.DB.prepare(`UPDATE conversaciones SET
        ultimo_texto = CASE WHEN ?1 >= ultimo THEN ?2 ELSE ultimo_texto END, ultimo = MAX(ultimo, ?1),
        sin_leer = CASE WHEN ?3 = 1 THEN sin_leer + 1 WHEN ?9 = 1 THEN sin_leer ELSE 0 END, creado = CASE WHEN creado < 1100000000000 THEN ?1 ELSE creado END,
        respuesta = CASE WHEN ?8 = 1 AND respuesta = 0 AND falta > 0 THEN MAX(1, ?1 - falta) ELSE respuesta END,
        falta = CASE WHEN ?8 = 1 THEN 0 WHEN ?3 = 1 AND falta = 0 THEN ?1 ELSE falta END,
        espera = CASE WHEN ?9 = 1 THEN espera WHEN ?3 = 0 THEN 0 WHEN espera = 0 THEN ?1 ELSE espera END,
        nombre = CASE WHEN nombre = '' THEN ?4 ELSE nombre END, telefono = CASE WHEN telefono = '' THEN ?7 ELSE telefono END, cambio = ?5 WHERE id = ?6`)
      .bind(fecha, resumen, m.entrante ? 1 : 0, m.nombre || '', ahora, conv.id, m.telefono || '', persona, saludo).run();
  } else if (canal.tipo === 'whatsapp' && (m.texto || (m.adjunto && !m.adjunto.startsWith('nota:')))) {
    // Era un mensaje que no se podía abrir y el teléfono por fin lo entregó.
    const x = await env.DB.prepare("UPDATE mensajes SET texto=?, adjunto=? WHERE conv_id=? AND ext_id=? AND adjunto LIKE 'nota:%'").bind(m.texto || '', m.adjunto || '', conv.id, m.id).run();
    if (x.meta.changes) await env.DB.prepare('UPDATE conversaciones SET cambio=?1, ultimo_texto=CASE WHEN ultimo=?2 THEN ?3 ELSE ultimo_texto END WHERE id=?4').bind(ahora, fecha, (m.texto || queEs(m.adjunto)).slice(0, 140), conv.id).run();
    else if (String(m.adjunto).startsWith('wa:')) await completarArchivos(env, conv.id, { [m.id]: m.adjunto });
  }
  return { conv: conv.id, nuevo: !!r.meta.changes, sinNombre: !conv.nombre && !m.nombre };
}

/** Mensajes que entraron sin la forma de abrir su archivo: se les pone cuando el teléfono la manda. */
export async function completarArchivos(env, conv, archivos) {
  const r = await env.DB.prepare(`UPDATE mensajes SET adjunto=j.value FROM json_each(?2) j WHERE mensajes.conv_id=?1 AND mensajes.ext_id=j.key AND mensajes.adjunto='telefono'`).bind(conv, JSON.stringify(archivos)).run();
  if (r.meta.changes) await env.DB.prepare('UPDATE conversaciones SET cambio=? WHERE id=?').bind(Date.now(), conv).run();
}

/**
 * Guarda de una vez muchos mensajes anteriores y devuelve cuántas filas escribió.
 * Lo que lleva más de una semana sin respuesta entra como leído: no es trabajo pendiente de hoy.
 */
export async function guardarHistoria(env, canal, lista) {
  const ahora = Date.now(), chats = new Map();
  for (const m of [...lista].sort((a, b) => a.fecha - b.fecha)) {
    const c = chats.get(m.contacto) || { contacto: m.contacto, nombre: '', creado: m.fecha, espera: 0, sinLeer: 0 };
    const saludo = canal.tipo === 'whatsapp' && automatico('whatsapp', m, c.tras ? m.fecha - c.tras : Infinity);
    if (m.entrante) c.tras = m.fecha;
    chats.set(m.contacto, Object.assign(c, {
      nombre: c.nombre || m.nombre || '', telefono: m.telefono || '', ultimo: m.fecha, texto: (m.texto || queEs(m.adjunto)).slice(0, 140),
      espera: m.entrante ? c.espera || m.fecha : saludo ? c.espera : 0, sinLeer: m.entrante ? c.sinLeer + 1 : saludo ? c.sinLeer : 0,
    }));
  }
  for (const c of chats.values()) if (c.ultimo < ahora - 7 * 86400000) c.espera = c.sinLeer = 0;
  const a = await env.DB.prepare(`INSERT INTO conversaciones (canal_id, ext_id, nombre, telefono, asignado, etapa, creado, ultimo, ultimo_texto, espera, falta, sin_leer, cambio)
      SELECT ?1, value->>'contacto', value->>'nombre', value->>'telefono', ?4, 'Lead entrante', value->>'creado', value->>'ultimo', value->>'texto', value->>'espera', value->>'espera', value->>'sinLeer', ?3 FROM json_each(?2) WHERE NOT EXISTS (SELECT 1 FROM rutas r WHERE r.canal_id=?1 AND r.ext_id=value->>'contacto')
      ON CONFLICT (canal_id, ext_id) DO UPDATE SET creado = CASE WHEN creado < 1100000000000 THEN excluded.creado ELSE MIN(creado, excluded.creado) END, cambio = excluded.cambio,
        ultimo_texto = CASE WHEN excluded.ultimo > ultimo THEN excluded.ultimo_texto ELSE ultimo_texto END,
        espera = CASE WHEN excluded.ultimo > ultimo THEN excluded.espera ELSE espera END, falta = CASE WHEN excluded.ultimo > ultimo THEN excluded.falta ELSE falta END,
        sin_leer = CASE WHEN excluded.ultimo > ultimo THEN excluded.sin_leer ELSE sin_leer END, ultimo = MAX(ultimo, excluded.ultimo)`)
    .bind(canal.id, JSON.stringify([...chats.values()]), ahora, /^[^,]+$/.test(canal.atiende) ? canal.atiende : '').run();
  const b = await env.DB.prepare(`INSERT INTO mensajes (conv_id, ext_id, entrante, texto, adjunto, fecha, via)
      SELECT IFNULL(r.conv_id,v.id), j.value->>'id', j.value->>'entrante', IFNULL(j.value->>'texto',''), j.value->>'adjunto', j.value->>'fecha', IFNULL(r.id,0)
      FROM json_each(?2) j LEFT JOIN rutas r ON r.canal_id=?1 AND r.ext_id=j.value->>'contacto' LEFT JOIN conversaciones v ON v.canal_id=?1 AND v.ext_id=j.value->>'contacto' WHERE IFNULL(r.conv_id,v.id)>0
      ON CONFLICT (conv_id, ext_id) DO UPDATE SET adjunto=excluded.adjunto, texto=CASE WHEN texto='' THEN excluded.texto ELSE texto END
        WHERE (adjunto='telefono' AND excluded.adjunto<>'telefono') OR (?3 AND adjunto LIKE 'nota:%' AND excluded.adjunto NOT LIKE 'nota:%')`)
    .bind(canal.id, JSON.stringify(lista), canal.tipo === 'whatsapp' ? 1 : 0).run();
  return gasto(a) + gasto(b);
}

/** Cuántos de estos mensajes no estaban en el CRM, y cuántos de ellos llegaron con la cuenta ya conectada. */
export async function contarFaltan(env, canal, lista) {
  const l = (await env.DB.prepare(`SELECT j.value->>'fecha' AS f, j.value->>'entrante' AS e FROM json_each(?2) j
      LEFT JOIN conversaciones v ON v.canal_id=?1 AND v.ext_id=j.value->>'contacto' LEFT JOIN rutas r ON r.canal_id=?1 AND r.ext_id=j.value->>'contacto' LEFT JOIN mensajes m ON m.conv_id=IFNULL(r.conv_id,v.id) AND m.ext_id=j.value->>'id' WHERE m.id IS NULL`)
    .bind(canal.id, JSON.stringify(lista)).all()).results, d = l.filter((x) => x.f > canal.creado);
  return { vistos: lista.length, despues: lista.filter((x) => x.fecha > canal.creado).length, faltaban: d.length, delCliente: d.filter((x) => Number(x.e)).length, viejos: l.length - d.length };
}
export const sumar = (a = {}, b) => Object.fromEntries(Object.keys(b).map((k) => [k, (a[k] || 0) + b[k]]));

// Plan de pago desde el 19-dic-2026: 50 millones de filas escritas y 25 mil millones leídas AL MES; lo demás se cobra aparte.
// Este tope diario es un freno para la copia de chats viejos, por si un error la dispara: no es el límite del plan.
// CROSS JOIN obliga a buscar chat por chat; con JOIN a secas la base recorre todos los chats del canal por cada mensaje.
export const FILAS_DIA = 500000;
// Lo leído también cuenta: cada 40 filas leídas cuentan como una escrita.
export const gasto = (r) => (r.meta.rows_written || 0) + Math.ceil((r.meta.rows_read || 0) / 40);
export const hoy = () => new Date().toISOString().slice(0, 10);
export const filasDeHoy = async (env) =>
  (await env.DB.prepare("SELECT IFNULL(SUM(historia->>'filas'),0) AS n FROM canales WHERE historia<>'' AND historia->>'dia'=?").bind(hoy()).first()).n;

/** Un lead nuevo pasa a quien atiende esa cuenta; si son varios, les toca uno a cada uno por turnos. */
async function repartir(env, canal, contacto) {
  const { turno } = await env.DB.prepare('UPDATE canales SET turno=turno+1 WHERE id=? RETURNING turno').bind(canal.id).first();
  const lista = canal.atiende.split(',');
  await env.DB.prepare('UPDATE conversaciones SET asignado=? WHERE canal_id=? AND ext_id=?').bind(lista[(turno - 1) % lista.length], canal.id, contacto).run();
}

/** Sin número de compra, la nota de un cliente queda en la más nueva. */
export const anotar = (...a) => anotacion(...a).run();
export const anotacion = (env, de, ref, autor, texto, auto = 0, vez = 0) =>
  env.DB.prepare("INSERT INTO notas (de, ref, autor, texto, auto, fecha, vez) VALUES (?1,?2,?3,?4,?5,?6, CASE WHEN ?7>0 THEN ?7 WHEN ?1='lead' THEN IFNULL((SELECT vez FROM conversaciones WHERE id=?2),1) ELSE 1 END)").bind(de, ref, autor, texto, auto, Date.now(), vez);

export const notasDe = async (env, de, ref, vez = 0) =>
  (await env.DB.prepare('SELECT autor, texto, auto, fecha FROM notas WHERE de=?1 AND ref=?2 AND (?3=0 OR vez=?3) ORDER BY fecha DESC, id DESC LIMIT 60').bind(de, ref, vez).all()).results;

export const canalPor = (env, tipo, ext) =>
  env.DB.prepare('SELECT * FROM canales WHERE tipo=? AND ext_id=? AND activo=1').bind(tipo, String(ext)).first();

export const guardarCanal = (env, marca, tipo, nombre, ext, datos) =>
  env.DB.prepare(`INSERT INTO canales (marca, tipo, nombre, ext_id, datos, creado) VALUES (?,?,?,?,?,?)
    ON CONFLICT (tipo, ext_id) DO UPDATE SET marca=excluded.marca, nombre=excluded.nombre, datos=excluded.datos, activo=1, falla='', cayo=0, aviso=0, historia=''`)
    .bind(marca, tipo, nombre, String(ext), datos, Date.now()).run();
