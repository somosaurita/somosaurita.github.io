/** Guarda un mensaje y pone al día su conversación. Repetir el mismo aviso no duplica nada. */
export async function guardarMensaje(env, canal, m) {
  const ahora = Date.now();
  const fecha = m.fecha || ahora;
  await env.DB.prepare('INSERT OR IGNORE INTO conversaciones (canal_id, ext_id, nombre, ultimo, cambio) VALUES (?,?,?,?,?)')
    .bind(canal.id, m.contacto, m.nombre || '', fecha, ahora).run();
  const conv = await env.DB.prepare('SELECT id, nombre FROM conversaciones WHERE canal_id=? AND ext_id=?').bind(canal.id, m.contacto).first();
  const r = await env.DB.prepare('INSERT OR IGNORE INTO mensajes (conv_id, ext_id, entrante, texto, adjunto, autor, fecha) VALUES (?,?,?,?,?,?,?)')
    .bind(conv.id, m.id, m.entrante ? 1 : 0, m.texto || '', m.adjunto || '', m.autor || '', fecha).run();
  if (r.meta.changes) {
    const resumen = (m.texto || (m.adjunto ? '[archivo]' : '[mensaje no compatible]')).slice(0, 140);
    await env.DB.prepare(`UPDATE conversaciones SET
        ultimo_texto = CASE WHEN ?1 >= ultimo THEN ?2 ELSE ultimo_texto END, ultimo = MAX(ultimo, ?1),
        sin_leer = CASE WHEN ?3 = 1 THEN sin_leer + 1 ELSE 0 END,
        nombre = CASE WHEN nombre = '' THEN ?4 ELSE nombre END, cambio = ?5 WHERE id = ?6`)
      .bind(fecha, resumen, m.entrante ? 1 : 0, m.nombre || '', ahora, conv.id).run();
  }
  return { conv: conv.id, sinNombre: !conv.nombre && !m.nombre };
}

export const canalPor = (env, tipo, ext) =>
  env.DB.prepare('SELECT * FROM canales WHERE tipo=? AND ext_id=? AND activo=1').bind(tipo, String(ext)).first();

export const guardarCanal = (env, marca, tipo, nombre, ext, datos) =>
  env.DB.prepare(`INSERT INTO canales (marca, tipo, nombre, ext_id, datos, creado) VALUES (?,?,?,?,?,?)
    ON CONFLICT (tipo, ext_id) DO UPDATE SET marca=excluded.marca, nombre=excluded.nombre, datos=excluded.datos, activo=1`)
    .bind(marca, tipo, nombre, String(ext), datos, Date.now()).run();
