// Las compras de un cliente. Un solo chat puede tener varias oportunidades: la más nueva está en la conversación y las anteriores en «ventas».
import { exigir } from './falla.js';
import { anotar } from './datos.js';

const CAMPOS = 'vez, etapa, estado, valor, motivo, cerrado, empezo';

/** La conversación vista desde una de sus compras. Sin número, la más nueva. */
export async function deVez(env, c, vez) {
  if (!vez || Number(vez) === c.vez) return c;
  const o = await env.DB.prepare(`SELECT ${CAMPOS} FROM ventas WHERE conv_id=? AND vez=?`).bind(c.id, Number(vez) || 0).first();
  exigir(o, 404, 'No encontré esa oportunidad.');
  return { ...c, ...o };
}

/** Todas las compras de un chat, la más nueva primero. */
export async function todas(env, c) {
  const antes = c.vez > 1 ? (await env.DB.prepare(`SELECT ${CAMPOS} FROM ventas WHERE conv_id=? ORDER BY vez DESC`).bind(c.id).all()).results : [];
  return [c, ...antes].map(({ vez, etapa, estado, valor, motivo, cerrado, empezo }) => ({ vez, etapa, estado, valor, motivo, cerrado, empezo: empezo || c.creado }));
}

/** Empieza otra compra desde cero y guarda la anterior como estaba. Devuelve su número, o 0 si ya no era la que se creía. */
export async function empezar(env, c, quien, { etapa = 'Lead entrante', empezo = Date.now(), motivo = '', ia = false } = {}) {
  const ahora = Date.now(), si = `id=?1 AND vez=?2${ia ? ' AND ultimo=?3 AND etapa=?4 AND estado=?5' : ''}`, v = [c.id, c.vez, ...(ia ? [c.ultimo, c.etapa, c.estado] : [])], n = v.length;
  // Las dos van juntas: o se guarda la anterior y empieza la nueva, o no pasa nada.
  const r = await env.DB.batch([
    env.DB.prepare(`INSERT INTO ventas (conv_id, ${CAMPOS}) SELECT id, ${CAMPOS} FROM conversaciones WHERE ${si}`).bind(...v),
    env.DB.prepare(`UPDATE conversaciones SET vez=vez+1, etapa=?${n + 1}, estado='abierto', valor=0, motivo='', cerrado=0, empezo=?${n + 2}, cambio=?${n + 3}, fijo=?${n + 4}, leyo=?${n + 5} WHERE ${si}`).bind(...v, etapa, empezo, ahora, ia ? 0 : ahora, ia ? c.ultimo : 0),
  ]);
  if (!r[1].meta.changes) return 0;
  await anotar(env, 'lead', c.id, quien, `Empezó la compra ${c.vez + 1} · Etapa: ${etapa}${motivo ? ' · ' + motivo : ''}`, 1, c.vez + 1);
  return c.vez + 1;
}
