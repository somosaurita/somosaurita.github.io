// El cruce de un pago de POS Gold con el chat del cliente en el CRM. La plataforma propone el chat; una persona lo confirma.
// Al CRM solo llega el pago: quien atiende el chat no ve el banco ni los pagos de otros clientes.
import { exigir } from './falla.js';

// La lista de «por cruzar» empieza cuando empezó esta función; lo anterior también se puede cruzar, pero no se pide.
export const DESDE = '2026-12-21';
// Nombres que POS Gold usa para la propia empresa o para cualquiera: no son un cliente, así que nada se recuerda de ellos.
const DE_TODOS = ['ITALIANA DE FRAGANC%', 'AURA MARKET%', '%SHOWROOM%', '%MOSTRADOR%', 'CLIENTE% VARIOS%', 'CLIENTE% CONTADO%', 'CLIENTE% OCASIONAL%', 'CONSUMIDOR FINAL%', '%SANALEJO%', '%SURAMERICANA%'];
export const ES_CLIENTE = (t) => `(${t}<>'' AND ${DE_TODOS.map((x) => `${t} NOT LIKE '${x}'`).join(' AND ')})`;
export const ES_PAGO = (p) => `(${p}nat='D' AND ${p}tipo LIKE 'RC%' AND ${p}valor<>0 AND ${p}detalle NOT LIKE 'PENDIENTE%')`;

async function crm(env, que, x) {
  let r;
  try { r = await env.CHATS[que](x); } catch (e) { console.error(que, e.message); exigir(false, 503, 'El CRM no respondió. Intenta de nuevo.'); }
  exigir(!r?.error, 409, r?.error);
  return r;
}

const LEER = (donde) => `SELECT p.documento, p.fecha, p.tercero, p.valor, p.caja, p.factura, p.referencia, COALESCE(n.tasa, p.tasa) tasa, COALESCE(n.bolivares, p.bolivares) bolivares, COALESCE(n.comision, p.comision) comision, ${ES_CLIENTE('p.tercero')} cliente
  FROM pos p LEFT JOIN notas n ON n.documento=p.documento WHERE ${ES_PAGO('p.')} AND ${donde} ORDER BY p.fecha DESC, p.documento DESC`;

/** Junta los recibos en que se repartió un mismo pago. */
function juntar(filas) {
  const g = Map.groupBy(filas, (x) => (x.referencia && x.bolivares != null ? [x.caja, x.referencia, x.tasa, x.bolivares].join('|') : x.documento));
  return [...g.values()].map((l) => {
    const m = l.reduce((a, b) => (b.valor > a.valor || (b.valor === a.valor && b.documento < a.documento) ? b : a));
    return { documento: m.documento, documentos: l.map((x) => x.documento), tercero: m.tercero, cliente: !!m.cliente, fecha: m.fecha, bs: m.bolivares || 0, usd: l.reduce((s, x) => s + x.valor, 0), tasa: m.tasa || 0,
      comision: Math.max(...l.map((x) => x.comision || 0)), referencia: m.referencia, factura: [...new Set(l.map((x) => x.factura).filter(Boolean))].join(' · ') };
  });
}

async function pagoDe(env, documento) {
  const x = await env.DB.prepare(LEER('p.documento=?')).bind(String(documento || '')).first();
  exigir(x, 404, 'Ese pago todavía no se sabe de quién es, o ya no está en POS Gold.');
  const l = x.referencia && x.bolivares != null ? (await env.DB.prepare(LEER('p.caja=? AND p.referencia=?')).bind(x.caja, x.referencia).all()).results : [x];
  return juntar(l).find((p) => p.documentos.includes(x.documento));
}
const pagosDe = async (env, p) => (p.cliente ? juntar((await env.DB.prepare(LEER('p.tercero=?')).bind(p.tercero).all()).results) : [p]);
const cruceDe = (env, p) => env.DB.prepare('SELECT principal, conv_id, chat, por, cuando FROM cruces WHERE documento IN (SELECT value FROM json_each(?)) LIMIT 1').bind(JSON.stringify(p.documentos)).first();
const fuera = ({ documento, fecha, bs, usd, tasa, comision, referencia, factura }) => ({ documento, fecha, bs, usd, tasa, comision, referencia, factura });

/** Cuántas facturas distintas hay: varios abonos a una misma factura son una sola compra. */
export function compras(pagos) {
  const f = new Set();
  for (const p of pagos) for (const x of p.factura.matchAll(/(EBC|IT)?\s*(\d{3,})/g)) f.add((x[1] || 'IT') + x[2]);
  return Math.max(f.size, pagos.length ? 1 : 0);
}

export async function ver(env, documento) {
  const p = await pagoDe(env, documento), [cruce, pagos, conocido, desde] = await Promise.all([cruceDe(env, p), pagosDe(env, p),
    p.cliente && env.DB.prepare('SELECT conv_id FROM clientes WHERE tercero=?').bind(p.tercero).first(), env.DB.prepare('SELECT MIN(fecha) f FROM pos').first()]);
  const id = cruce?.conv_id || conocido?.conv_id;
  // Sin CRM se ven igual los pagos; solo falta la propuesta.
  const chats = id || p.cliente ? await crm(env, 'chats', { id, nombre: p.tercero, documento: cruce?.principal }).catch(() => null) : [];
  return { cruce, conocido: !!conocido && chats?.[0]?.id === conocido.conv_id, chats: chats || [], sinCrm: !chats, cliente: p.cliente, desde: desde.f,
    compras: p.cliente ? compras(pagos) : 0, pagos: p.cliente ? pagos.map(fuera) : [] };
}

export const buscar = (env, q) => crm(env, 'chats', { buscar: String(q || '').slice(0, 80) });

export async function cruzar(env, u, b) {
  const p = await pagoDe(env, b.documento), conv = Number(b.chat), compra = Number(b.compra) || 0, antes = await cruceDe(env, p);
  exigir(Number.isSafeInteger(conv) && conv > 0, 400, 'Elige el chat.');
  if (antes && antes.conv_id !== conv) await crm(env, 'descruzar', { documento: antes.principal, por: u.nombre, motivo: 'era de otro chat' });
  const otros = (await pagosDe(env, p)).filter((x) => x.documento !== p.documento && x.fecha <= p.fecha).slice(0, 80).map(fuera);
  const c = await crm(env, 'cruzar', { conv, compra, pago: fuera(p), otros, por: u.nombre }), ahora = Date.now();
  await env.DB.batch([
    ...(antes ? [env.DB.prepare('DELETE FROM cruces WHERE principal=?').bind(antes.principal)] : []),
    ...p.documentos.map((d) => env.DB.prepare('INSERT OR REPLACE INTO cruces (documento, principal, conv_id, chat, por, cuando) VALUES (?,?,?,?,?,?)').bind(d, p.documento, conv, c.nombre, u.nombre, ahora)),
    ...(p.cliente ? [env.DB.prepare('INSERT OR REPLACE INTO clientes (tercero, conv_id, chat, por, cuando) VALUES (?,?,?,?,?)').bind(p.tercero, conv, c.nombre, u.nombre, ahora)] : []),
  ]);
  return { ok: true, chat: c.nombre };
}

const borrar = (env, principal) => env.DB.batch([
  env.DB.prepare('DELETE FROM cruces WHERE principal=?').bind(principal),
  // Un cliente sin ningún cruce vigente deja de tener chat conocido.
  env.DB.prepare('DELETE FROM clientes WHERE NOT EXISTS (SELECT 1 FROM cruces x JOIN pos p ON p.documento=x.documento WHERE p.tercero=clientes.tercero AND x.conv_id=clientes.conv_id)'),
  env.DB.prepare("UPDATE ajustes SET valor=valor+1 WHERE clave='version'"),
]);

export async function descruzar(env, u, b) {
  const c = await cruceDe(env, { documentos: [String(b.documento || '')] });
  exigir(c, 404, 'Ese pago no está cruzado.');
  await crm(env, 'descruzar', { documento: c.principal, por: u.nombre });
  await borrar(env, c.principal);
  return { ok: true };
}

/** Si POS Gold anuló el recibo, el chat deja de decir que está pagado. */
export async function revisar(env) {
  const l = (await env.DB.prepare('SELECT DISTINCT principal FROM cruces x WHERE documento=principal AND NOT EXISTS (SELECT 1 FROM pos WHERE pos.documento=x.documento AND valor<>0) LIMIT 20').all()).results;
  for (const { principal } of l) {
    await crm(env, 'descruzar', { documento: principal, por: 'Conciliación', motivo: 'se anuló en POS Gold' });
    await borrar(env, principal);
  }
}
