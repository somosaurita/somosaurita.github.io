// Respuestas rápidas: textos guardados que el asesor pone en la caja, revisa y envía. Aquí no se le escribe a ningún cliente.
import { exigir } from './falla.js';

const suya = (u, marca) => exigir(u.marcas.includes(marca), 400, 'Elige una de tus marcas.');

export async function lista(env, u, p) {
  suya(u, p.get('marca'));
  return (await env.DB.prepare("SELECT id, usuario<>'' AS mia, titulo, texto FROM rapidas WHERE marca=?1 AND usuario IN ('',?2) ORDER BY usuario='', titulo COLLATE NOCASE LIMIT 200").bind(p.get('marca'), u.usuario).all()).results;
}

/** Las del equipo las cambia quien administra; las propias, cada quien. */
async function buscar(env, u, id) {
  const r = await env.DB.prepare('SELECT * FROM rapidas WHERE id=?').bind(Number(id)).first();
  exigir(r && u.marcas.includes(r.marca) && (r.usuario ? r.usuario === u.usuario : u.admin), 404, 'Esa respuesta no es tuya. Las del equipo las cambia quien administra.');
  return r;
}

export async function guardar(env, u, p, b) {
  const titulo = String(b.titulo || '').trim().slice(0, 60), texto = String(b.texto || '').trim().slice(0, 1000);
  exigir(titulo && texto, 400, 'Escribe el nombre y el texto.');
  if (b.id) {
    const r = await buscar(env, u, b.id);
    await env.DB.prepare('UPDATE rapidas SET titulo=?, texto=? WHERE id=?').bind(titulo, texto, r.id).run();
    return { ok: true, id: r.id };
  }
  suya(u, b.marca);
  exigir(!b.equipo || u.admin, 403, 'Las respuestas de todo el equipo las crea quien administra.');
  exigir(b.equipo || u.usuario, 400, 'Entra con tu usuario para guardar respuestas propias.');
  const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM rapidas WHERE marca=? AND usuario=?').bind(b.marca, b.equipo ? '' : u.usuario).first();
  exigir(n < 100, 400, 'Ya hay 100 respuestas. Quita alguna que no uses.');
  const { id } = await env.DB.prepare('INSERT INTO rapidas (marca, usuario, titulo, texto, creado) VALUES (?,?,?,?,?) RETURNING id').bind(b.marca, b.equipo ? '' : u.usuario, titulo, texto, Date.now()).first();
  return { ok: true, id };
}

export async function quitar(env, u, p, b) {
  await env.DB.prepare('DELETE FROM rapidas WHERE id=?').bind((await buscar(env, u, b.id)).id).run();
  return { ok: true };
}
