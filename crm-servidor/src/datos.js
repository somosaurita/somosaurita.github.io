/** Guarda un mensaje y pone al día su conversación. Repetir el mismo aviso no duplica nada. */
export async function guardarMensaje(env, canal, m) {
  const ahora = Date.now();
  const fecha = m.fecha || ahora;
  const nueva = await env.DB.prepare("INSERT OR IGNORE INTO conversaciones (canal_id, ext_id, nombre, etapa, anuncio, creado, ultimo, cambio) VALUES (?,?,?,'Lead entrante',?,?,?,?)")
    .bind(canal.id, m.contacto, m.nombre || '', m.anuncio || '', fecha, fecha, ahora).run();
  if (nueva.meta.changes && canal.atiende) await repartir(env, canal, m.contacto);
  const conv = await env.DB.prepare('SELECT id, nombre FROM conversaciones WHERE canal_id=? AND ext_id=?').bind(canal.id, m.contacto).first();
  const r = await env.DB.prepare('INSERT OR IGNORE INTO mensajes (conv_id, ext_id, entrante, texto, adjunto, autor, fecha) VALUES (?,?,?,?,?,?,?)')
    .bind(conv.id, m.id, m.entrante ? 1 : 0, m.texto || '', m.adjunto || '', m.autor || '', fecha).run();
  if (r.meta.changes) {
    const resumen = (m.texto || (m.adjunto ? '[archivo]' : '[mensaje no compatible]')).slice(0, 140);
    await env.DB.prepare(`UPDATE conversaciones SET
        ultimo_texto = CASE WHEN ?1 >= ultimo THEN ?2 ELSE ultimo_texto END, ultimo = MAX(ultimo, ?1),
        sin_leer = CASE WHEN ?3 = 1 THEN sin_leer + 1 ELSE 0 END,
        respuesta = CASE WHEN ?3 = 0 AND respuesta = 0 AND espera > 0 THEN MAX(1, ?1 - espera) ELSE respuesta END,
        espera = CASE WHEN ?3 = 0 THEN 0 WHEN espera = 0 THEN ?1 ELSE espera END,
        nombre = CASE WHEN nombre = '' THEN ?4 ELSE nombre END, telefono = CASE WHEN telefono = '' THEN ?7 ELSE telefono END, cambio = ?5 WHERE id = ?6`)
      .bind(fecha, resumen, m.entrante ? 1 : 0, m.nombre || '', ahora, conv.id, m.telefono || '').run();
  }
  return { conv: conv.id, sinNombre: !conv.nombre && !m.nombre };
}

/** Un lead nuevo pasa a quien atiende esa cuenta; si son varios, les toca uno a cada uno por turnos. */
async function repartir(env, canal, contacto) {
  const { turno } = await env.DB.prepare('UPDATE canales SET turno=turno+1 WHERE id=? RETURNING turno').bind(canal.id).first();
  const lista = canal.atiende.split(',');
  await env.DB.prepare('UPDATE conversaciones SET asignado=? WHERE canal_id=? AND ext_id=?').bind(lista[(turno - 1) % lista.length], canal.id, contacto).run();
}

export const anotar = (env, de, ref, autor, texto, auto = 0) =>
  env.DB.prepare('INSERT INTO notas (de, ref, autor, texto, auto, fecha) VALUES (?,?,?,?,?,?)').bind(de, ref, autor, texto, auto, Date.now()).run();

export const notasDe = async (env, de, ref) =>
  (await env.DB.prepare('SELECT autor, texto, auto, fecha FROM notas WHERE de=? AND ref=? ORDER BY fecha DESC, id DESC LIMIT 60').bind(de, ref).all()).results;

export const canalPor = (env, tipo, ext) =>
  env.DB.prepare('SELECT * FROM canales WHERE tipo=? AND ext_id=? AND activo=1').bind(tipo, String(ext)).first();

export const guardarCanal = (env, marca, tipo, nombre, ext, datos) =>
  env.DB.prepare(`INSERT INTO canales (marca, tipo, nombre, ext_id, datos, creado) VALUES (?,?,?,?,?,?)
    ON CONFLICT (tipo, ext_id) DO UPDATE SET marca=excluded.marca, nombre=excluded.nombre, datos=excluded.datos, activo=1, falla=''`)
    .bind(marca, tipo, nombre, String(ext), datos, Date.now()).run();
