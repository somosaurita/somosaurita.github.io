// El cruce de un pago con su chat. Lo confirma Conciliación; aquí queda a la vista de quien atiende al cliente.
// Es un aviso interno: nada de esto le escribe al cliente.
import { anotar } from './datos.js';
import { todas } from './ventas.js';

const palabras = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter((x) => x.length > 2);
const plata = (c) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(c / 100);
const PERDIO = "(texto LIKE '%Estado: perdido%' OR texto LIKE '%Estado: abandonado%')";

/** Las compras a las que se puede cruzar un pago: las que no se perdieron. «espera» es la que tiene un pago por confirmar. */
async function comprasDe(env, c, documento) {
  const [l, t, p] = await Promise.all([todas(env, c),
    env.DB.prepare("SELECT vez FROM tarjetas WHERE conv_id=? AND embudo='pagos' AND activa=1 AND etapa<>'Cruzado'").bind(c.id).all(),
    documento ? env.DB.prepare('SELECT vez FROM pagos WHERE documento=? AND conv_id=? AND confirmado>0').bind(documento, c.id).first() : null]);
  return { cruzada: p?.vez || 0, abiertas: l.filter((x) => x.estado === 'abierto').length, compras: l.filter((x) => !/perdido|abandonado/.test(x.estado) || x.vez === p?.vez)
    .map(({ vez, etapa, estado, valor, empezo }) => ({ vez, etapa, estado, valor, empezo, espera: t.results.some((x) => x.vez === vez) || (estado === 'abierto' && etapa === 'Pago reportado') })) };
}

const fichas = async (env, ids, documento) => Promise.all((await env.DB.prepare(`SELECT v.id, v.nombre, v.telefono, v.vez, v.etapa, v.estado, v.valor, v.motivo, v.cerrado, v.empezo, v.creado, c.tipo, c.marca, c.nombre canal,
    MAX(v.estado IN ('perdido','abandonado'), (SELECT COUNT(*) FROM notas WHERE de='lead' AND ref=v.id AND auto=1 AND ${PERDIO})) perdidas
  FROM json_each(?) j CROSS JOIN conversaciones v ON v.id=j.value JOIN canales c ON c.id=v.canal_id AND c.activo=1 ORDER BY j.key`).bind(JSON.stringify(ids)).all()).results
  .map(async (c) => ({ ...c, ...(await comprasDe(env, c, documento)) })));

/** Los chats que pueden ser de un cliente: el ya conocido, los que se llaman parecido o los que se busquen a mano. */
export async function chats(env, { id, nombre, buscar, documento }) {
  if (id) { const f = await fichas(env, [id], documento); if (f.length) return f; }
  const q = String(buscar || '').trim(), numero = q.replace(/\D/g, ''), w = [...new Set(palabras(q || nombre))];
  // Con una sola palabra en común habría docenas: se propone con dos o más. Lo que se busca a mano sí vale con una.
  const minimo = q ? w.length : 2;
  if (w.length < minimo || (!w.length && numero.length < 4)) return [];
  const todos = (await env.DB.prepare('SELECT v.id, v.nombre, v.telefono FROM conversaciones v JOIN canales c ON c.id=v.canal_id WHERE c.activo=1 ORDER BY v.ultimo DESC').all()).results;
  const puntos = [];
  for (const c of todos) {
    let n;
    if (q && !w.length) n = (c.telefono + c.nombre).replace(/\D/g, '').includes(numero) ? 1 : 0;
    else { const de = palabras(c.nombre); n = w.filter((x) => (q ? de.some((y) => y.startsWith(x)) : de.includes(x))).length; if (n < minimo) n = 0; }
    if (n) puntos.push([n, c.id]);
  }
  return fichas(env, puntos.sort((a, b) => b[0] - a[0]).slice(0, 6).map((x) => x[1]));
}

const FALTA = { error: 'Ese chat ya no está en el CRM. Elige otro.' };

export async function cruzar(env, { conv, compra, pago, otros, por }) {
  const c = (await fichas(env, [conv], pago.documento))[0], ahora = Date.now();
  if (!c) return FALTA;
  if (compra && !c.compras.some((x) => x.vez === compra)) return { error: 'Esa compra ya no está abierta. Cierra este pago y vuelve a abrirlo.' };
  // Sin decir cuál: donde ya estaba, la única que espera un pago, o la más nueva.
  const esperan = c.compras.filter((x) => x.espera), vez = compra || c.cruzada || (esperan.length === 1 ? esperan[0].vez : (c.compras.find((x) => x.estado === 'abierto') || c.compras[0] || c).vez);
  if (c.cruzada && c.cruzada !== vez) await descruzar(env, { documento: pago.documento, por, motivo: 'era de otra compra' });
  const nuevo = !(await env.DB.prepare('SELECT 1 FROM pagos WHERE documento=? AND conv_id=? AND confirmado>0').bind(pago.documento, conv).first());
  const poner = (p, cuando) => env.DB.prepare(`INSERT INTO pagos (documento, conv_id, fecha, bs, usd, referencia, factura, confirmado, por, vez) VALUES (?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT (documento) DO UPDATE SET conv_id=excluded.conv_id, fecha=excluded.fecha, bs=excluded.bs, usd=excluded.usd, referencia=excluded.referencia, factura=excluded.factura, confirmado=excluded.confirmado, por=excluded.por, vez=excluded.vez
    ${cuando ? 'WHERE pagos.confirmado=0 OR pagos.conv_id<>excluded.conv_id' : 'WHERE pagos.confirmado=0'}`)
    .bind(p.documento, conv, p.fecha, p.bs || 0, p.usd, p.referencia, p.factura, cuando, cuando ? por : '', cuando ? vez : 0);
  // La tarjeta que esperaba este pago en «Cruce de pagos» queda cruzada con su recibo.
  const t = await env.DB.prepare("SELECT id FROM tarjetas WHERE conv_id=? AND vez=? AND embudo='pagos' AND activa=1 AND etapa<>'Cruzado' ORDER BY id LIMIT 1").bind(conv, vez).first();
  await env.DB.batch([
    env.DB.prepare('UPDATE conversaciones SET cambio=? WHERE id IN (SELECT conv_id FROM pagos WHERE documento=? UNION SELECT ?)').bind(ahora, pago.documento, conv),
    poner(pago, ahora), ...otros.map((p) => poner(p, 0)),
    ...(t && nuevo ? [env.DB.prepare(`UPDATE tarjetas SET etapa='Cruzado', recibo=?, referencia=?, monto_bs=?, tasa=?, comision=?, valor=CASE WHEN valor>0 THEN valor ELSE ? END, cambio=? WHERE id=?`)
      .bind(pago.documento, pago.referencia, (pago.bs || 0) / 100, pago.tasa || 0, (pago.comision || 0) / 100, pago.usd / 100, ahora, t.id)] : []),
  ]);
  if (nuevo) {
    await anotar(env, 'lead', conv, por, `Pago confirmado: ${pago.bs ? 'Bs ' + plata(pago.bs) : '$' + plata(pago.usd)}${pago.referencia ? ' · ref. ' + pago.referencia : ''} · ${pago.documento}`, 1, vez);
    if (t) await anotar(env, 'tarjeta', t.id, por, `Etapa: Cruzado · recibo: ${pago.documento}`, 1);
  }
  return { ...c, cruzada: vez };
}

/** Se deshace el cruce, o POS Gold anuló el recibo. */
export async function descruzar(env, { documento, por, motivo }) {
  const p = await env.DB.prepare('SELECT conv_id, vez FROM pagos WHERE documento=? AND confirmado>0').bind(documento).first();
  if (!p) return { ok: true };
  const t = await env.DB.prepare("SELECT id FROM tarjetas WHERE conv_id=? AND embudo='pagos' AND activa=1 AND etapa='Cruzado' AND recibo=?").bind(p.conv_id, documento).first();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM pagos WHERE documento=?').bind(documento),
    // Sin ningún pago confirmado ya no se sabe que ese historial sea suyo.
    env.DB.prepare('DELETE FROM pagos WHERE conv_id=?1 AND NOT EXISTS (SELECT 1 FROM pagos WHERE conv_id=?1 AND confirmado>0)').bind(p.conv_id),
    env.DB.prepare('UPDATE conversaciones SET cambio=? WHERE id=?').bind(Date.now(), p.conv_id),
    ...(t ? [env.DB.prepare("UPDATE tarjetas SET etapa='Por confirmar', recibo='', cambio=? WHERE id=?").bind(Date.now(), t.id)] : []),
  ]);
  await anotar(env, 'lead', p.conv_id, por, `Se quitó el pago ${documento}${motivo ? ': ' + motivo : ''}`, 1, p.vez);
  if (t) await anotar(env, 'tarjeta', t.id, por, 'Etapa: Por confirmar', 1);
  return { ok: true };
}

/** Cuántas facturas distintas hay: varios abonos a una misma factura son una sola compra. */
function compras(pagos) {
  const f = new Set();
  for (const p of pagos) for (const x of p.factura.matchAll(/(EBC|IT)?\s*(\d{3,})/g)) f.add((x[1] || 'IT') + x[2]);
  return Math.max(f.size, pagos.length ? 1 : 0);
}

/** Lo que ve quien atiende al cliente: el chat completo, o una sola de sus compras. */
export async function deChat(env, c, lista, vez = 0) {
  const abiertas = lista.filter((x) => x.estado === 'abierto');
  const [todos, perdidas, tarjetas] = (await env.DB.batch([
    env.DB.prepare('SELECT documento, fecha, bs, usd, referencia, factura, confirmado, por, vez FROM pagos WHERE conv_id=? ORDER BY fecha DESC, documento DESC').bind(c.id),
    env.DB.prepare(`SELECT COUNT(*) n FROM notas WHERE de='lead' AND ref=? AND auto=1 AND ${PERDIO}`).bind(c.id),
    env.DB.prepare('SELECT id, embudo, etapa, op, metodo, referencia, valor, monto_bs FROM tarjetas WHERE conv_id=?1 AND activa=1 AND (?2=0 OR vez=?2) ORDER BY id DESC LIMIT 10').bind(c.id, vez),
  ])).map((x) => x.results);
  // Lo que ya estaba en POS Gold sin cruzar no se sabe de cuál compra es: se ve en todas.
  const pagos = vez ? todos.filter((x) => x.vez === vez || !x.confirmado) : todos;
  return { pagos, tarjetas, porConfirmar: tarjetas.some((t) => t.embudo === 'pagos' && t.etapa === 'Por confirmar'), oportunidades: {
    compras: compras(todos),
    abiertas: abiertas.length,
    abierta: abiertas[0]?.etapa || '',
    perdidas: Math.max(perdidas[0].n, lista.filter((x) => /perdido|abandonado/.test(x.estado)).length),
  } };
}
