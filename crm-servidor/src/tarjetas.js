// Cruce de pagos y logística: tarjetas que ve todo el equipo de la marca.
import { exigir } from './falla.js';
import { anotar, notasDe } from './datos.js';

export const EMBUDOS = {
  pagos: ['Créditos', 'Por confirmar', 'Confirmado', 'Cruzado'],
  logistica: ['Terminado', 'En despacho', 'Facturado', 'En ruta', 'Entregado a cliente'],
};
export const TIPOS = ['De contado', 'Crédito', 'Anticipado'];
export const METODOS = ['Pago móvil', 'Transferencia', 'Zelle', 'Efectivo', 'USDT', 'Otro'];
const TEXTOS = ['nombre', 'op', 'tipo_pago', 'metodo', 'referencia', 'asesor', 'recibo'], MONTOS = ['valor', 'tasa', 'monto_bs', 'comision'];

export async function buscar(env, u, id) {
  const t = await env.DB.prepare('SELECT * FROM tarjetas WHERE id=? AND activa=1').bind(Number(id)).first();
  exigir(t && u.marcas.includes(t.marca), 404, 'No encontré esa tarjeta.');
  return t;
}

export async function lista(env, u, p) {
  const marca = p.get('marca'), embudo = p.get('embudo');
  exigir(u.marcas.includes(marca) && Object.hasOwn(EMBUDOS, embudo), 400, 'Elige la marca y el embudo.');
  return (await env.DB.prepare(`SELECT t.*, (SELECT COUNT(*) FROM notas n WHERE n.de='tarjeta' AND n.ref=t.id AND n.auto=0) AS notas
    FROM tarjetas t WHERE t.marca=? AND t.embudo=? AND t.activa=1 ORDER BY t.cambio DESC LIMIT 400`).bind(marca, embudo).all()).results;
}

export async function abrir(env, u, p) {
  const t = await buscar(env, u, p.get('id'));
  const c = await env.DB.prepare('SELECT imagen FROM comprobantes WHERE tarjeta_id=?').bind(t.id).first();
  // La misma referencia con el mismo método en otra tarjeta suele ser un pago cargado dos veces.
  const igual = t.embudo === 'pagos' && t.referencia
    ? (await env.DB.prepare("SELECT nombre, op FROM tarjetas WHERE marca=? AND embudo='pagos' AND activa=1 AND referencia=? AND metodo=? AND id<>?").bind(t.marca, t.referencia, t.metodo, t.id).all()).results : [];
  return { ...t, comprobante: c ? c.imagen : '', repetidos: igual, notas: await notasDe(env, 'tarjeta', t.id) };
}

const insertar = async (env, t) => (await env.DB.prepare(`INSERT INTO tarjetas (marca, embudo, etapa, conv_id, nombre, op, tipo_pago, metodo, referencia, asesor, recibo, valor, tasa, monto_bs, comision, creado, cambio, vez)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(t.marca, t.embudo, t.etapa, t.conv_id || null, ...TEXTOS.map((k) => t[k] || ''), ...MONTOS.map((k) => t[k] || 0), Date.now(), Date.now(), t.vez || 1).run()).meta.last_row_id;

export async function guardar(env, u, p, b) {
  const antes = b.id ? await buscar(env, u, b.id) : null;
  const t = antes ? { ...antes } : { marca: b.marca, embudo: b.embudo };
  exigir(u.marcas.includes(t.marca) && Object.hasOwn(EMBUDOS, t.embudo), 400, 'Elige la marca y el embudo.');
  for (const k of TEXTOS) if (typeof b[k] === 'string') t[k] = b[k].trim().slice(0, 120);
  for (const k of MONTOS) if (b[k] !== undefined) {
    t[k] = Number(b[k]);
    exigir(t[k] >= 0 && t[k] < 1e12, 400, 'Revisa los montos.');
  }
  t.etapa = b.etapa || t.etapa || (t.embudo === 'pagos' ? 'Por confirmar' : 'Terminado');
  exigir(EMBUDOS[t.embudo].includes(t.etapa), 400, 'Esa etapa no existe.');
  exigir(t.nombre, 400, 'Falta el nombre del cliente.');
  exigir(!t.tipo_pago || TIPOS.includes(t.tipo_pago), 400, 'Ese tipo de pago no existe.');
  exigir(!t.metodo || METODOS.includes(t.metodo), 400, 'Ese método de pago no existe.');
  exigir(t.etapa !== 'Cruzado' || t.recibo, 400, 'Para cruzarlo falta el N° de recibo.');
  let id = antes && antes.id;
  if (antes) {
    await env.DB.prepare(`UPDATE tarjetas SET etapa=?, ${[...TEXTOS, ...MONTOS].map((k) => k + '=?').join(', ')}, cambio=? WHERE id=?`)
      .bind(t.etapa, ...TEXTOS.map((k) => t[k]), ...MONTOS.map((k) => t[k]), Date.now(), id).run();
  } else id = await insertar(env, t);
  const cambios = antes ? [t.etapa !== antes.etapa && `Etapa: ${t.etapa}`, ...['valor', 'monto_bs', 'recibo', 'comision', 'referencia'].map((k) => t[k] !== antes[k] && `${k.replace('_', ' ')}: ${antes[k] || '—'} → ${t[k] || '—'}`)].filter(Boolean) : ['Creó la tarjeta'];
  if (cambios.length) await anotar(env, 'tarjeta', id, u.nombre, cambios.join(' · '), 1);
  return { id };
}

/** Crea la tarjeta que sigue a una venta, una sola vez por compra mientras la anterior no haya terminado. */
export async function nacer(env, u, embudo, c) {
  const fin = EMBUDOS[embudo].at(-1);
  if (await env.DB.prepare('SELECT id FROM tarjetas WHERE conv_id=? AND vez=? AND embudo=? AND activa=1 AND etapa<>?').bind(c.id, c.vez, embudo, fin).first()) return '';
  const quien = c.asignado && (await env.DB.prepare('SELECT nombre FROM personas WHERE usuario=?').bind(c.asignado).first());
  const id = await insertar(env, { marca: c.marca, embudo, etapa: embudo === 'pagos' ? 'Por confirmar' : 'Terminado', conv_id: c.id, vez: c.vez, nombre: c.nombre || 'Cliente sin nombre', valor: c.valor, asesor: quien ? quien.nombre : '' });
  await anotar(env, 'tarjeta', id, u.nombre, 'Nació de la venta', 1);
  return embudo;
}

export async function quitar(env, u, p, b) {
  const t = await buscar(env, u, b.id);
  exigir(u.admin, 403, 'Solo un administrador puede quitar una tarjeta.');
  await env.DB.prepare('UPDATE tarjetas SET activa=0, cambio=? WHERE id=?').bind(Date.now(), t.id).run();
  await anotar(env, 'tarjeta', t.id, u.nombre, 'Quitó la tarjeta', 1);
  return { ok: true };
}

export async function ponerComprobante(env, u, p, b) {
  const t = await buscar(env, u, b.id), imagen = String(b.imagen || '');
  exigir(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(imagen) && imagen.length < 1200000, 400, 'Sube una foto del comprobante.');
  await env.DB.prepare('INSERT INTO comprobantes (tarjeta_id, imagen) VALUES (?,?) ON CONFLICT (tarjeta_id) DO UPDATE SET imagen=excluded.imagen').bind(t.id, imagen).run();
  await anotar(env, 'tarjeta', t.id, u.nombre, 'Subió el comprobante', 1);
  return { ok: true };
}
