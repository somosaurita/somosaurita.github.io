// Servidor de DI RUTA. Sistema propio: no lee ni escribe nada de AURA ni de Italiana.
import * as acceso from './acceso.js';
import { Falla, exigir } from './falla.js';

const RAD = Math.PI / 180, SEMANA = 7 * 86400000;
const texto = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const hoy = (t = Date.now()) => new Date(t - 4 * 3600000).toISOString().slice(0, 10); // Caracas
const monto = (v) => { if (v == null || v === '') return null; const n = Number(v); exigir(Number.isFinite(n) && n >= 0 && n < 100000, 400, 'Revisa los montos.'); return Math.round(n * 100) / 100; };
const punto = (v) => { if (!v) return [null, null]; const a = v.lat, b = v.lng; exigir(typeof a === 'number' && typeof b === 'number' && Math.abs(a) <= 90 && Math.abs(b) <= 180, 400, 'Ese punto del mapa no sirve.'); return [a, b]; };

function recta(a, b, c, d) {
  const s = Math.sin((c - a) * RAD / 2) ** 2 + Math.cos(a * RAD) * Math.cos(c * RAD) * Math.sin((d - b) * RAD / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(s));
}
/** Km por calle. Al servicio de mapas solo van coordenadas. Si no responde, línea recta por 1,55 (medido en Caracas). */
async function distancia(env, [a, b], [c, d]) {
  if (a == null || c == null) return [null, 0];
  try {
    const r = await fetch(`${env.CALLES}/route/v1/driving/${b.toFixed(5)},${a.toFixed(5)};${d.toFixed(5)},${c.toFixed(5)}?overview=false`, { headers: { 'user-agent': 'Rutas/1.0' }, signal: AbortSignal.timeout(6000) });
    const m = r.ok && (await r.json()).routes?.[0]?.distance;
    if (typeof m === 'number') return [Math.round(m / 100) / 10, 0];
  } catch (e) { console.warn('Calles: ' + e.message); }
  return [Math.round(recta(a, b, c, d) * 15.5) / 10, 1];
}

const anotar = (env, pedido, que, u, lat = null, lng = null) => env.DB.prepare('INSERT INTO historia (pedido, que, quien, cuando, lat, lng) VALUES (?,?,?,?,?,?)').bind(pedido, que, u.nombre, Date.now(), lat, lng);
const buscar = async (env, id) => { const p = await env.DB.prepare('SELECT * FROM pedidos WHERE id=?').bind(Number(id) || 0).first(); exigir(p, 404, 'Ese pedido no existe.'); return p; };
const llevando = (env, id) => env.DB.prepare("SELECT 1 FROM pedidos WHERE repartidor=? AND estado IN ('por_recoger','en_camino') LIMIT 1").bind(id).first();
const apagar = (env, id) => env.DB.prepare('UPDATE personas SET compartiendo=0 WHERE id=?').bind(id).run();

/** Pasa un pedido al estado siguiente. Si otro lo movió primero, no lo pisa. */
async function mover(env, u, p, paso) {
  const de = { recogido: 'por_recoger', entregado: 'en_camino' }[paso], a = { recogido: 'en_camino', entregado: 'entregado' }[paso];
  exigir(de, 400, 'Ese paso no existe.');
  if (p.estado === a) return { ok: true }; // se tocó dos veces
  const ahora = Date.now(), r = await env.DB.prepare(`UPDATE pedidos SET estado=?, ${paso === 'recogido' ? 'recogido' : 'cerrado'}=? WHERE id=? AND estado=? AND repartidor IS ?`).bind(a, ahora, p.id, de, p.repartidor).run();
  exigir(r.meta.changes, 409, 'Ese pedido cambió. Míralo de nuevo.');
  const cerca = u.rol === 'repartidor' && u.compartiendo && ahora - u.cuando < 120000;
  await anotar(env, p.id, paso, u, cerca ? u.lat : null, cerca ? u.lng : null).run();
  if (p.repartidor && !await llevando(env, p.repartidor)) await apagar(env, p.repartidor);
  return { ok: true };
}

const REPARTIDOR = {
  'GET mis': async (env, u) => ({
    nombre: u.nombre, pedida: u.pedida,
    pedidos: (await env.DB.prepare("SELECT id, estado, comercio, de_dir, de_lat, de_lng, para, telefono, para_dir, para_lat, para_lng, nota, cobrar, km FROM pedidos WHERE repartidor=? AND estado IN ('por_recoger','en_camino') ORDER BY estado, id").bind(u.id).all()).results,
    entregados: (await env.DB.prepare("SELECT COUNT(*) n FROM pedidos WHERE repartidor=? AND estado='entregado' AND cerrado>=?").bind(u.id, Date.parse(hoy() + 'T04:00:00Z')).first()).n,
  }),
  // Solo se guarda mientras lleva pedidos. Sin pedidos se le dice al teléfono que pare.
  'POST posicion': async (env, u, q, b) => {
    const [lat, lng] = punto(b), ahora = Date.now();
    exigir(lat != null, 400, 'Falta la ubicación.');
    if (!await llevando(env, u.id)) { await apagar(env, u.id); return { parar: true }; }
    const manda = [env.DB.prepare('UPDATE personas SET lat=?, lng=?, precision=?, cuando=?, compartiendo=1, pedida=NULL WHERE id=?').bind(lat, lng, Number.isFinite(b.precision) ? Math.round(b.precision) : null, ahora, u.id)];
    if (u.lat == null || ahora - u.cuando > 600000 || recta(u.lat, u.lng, lat, lng) > 0.015) manda.push(env.DB.prepare('INSERT OR IGNORE INTO puntos (repartidor, cuando, lat, lng) VALUES (?,?,?,?)').bind(u.id, ahora, lat, lng));
    await env.DB.batch(manda);
    return { ok: true };
  },
  'POST apagar': async (env, u) => { await apagar(env, u.id); return { ok: true }; },
  'POST paso': async (env, u, q, b) => {
    const p = await buscar(env, b.pedido);
    exigir(p.repartidor === u.id, 404, 'Ese pedido ya no es tuyo.');
    return mover(env, u, p, b.paso);
  },
};

const JEFE = {
  'GET datos': async (env, u, q) => {
    const dia = /^\d{4}-\d\d-\d\d$/.test(q.get('dia') || '') ? q.get('dia') : hoy();
    // Hoy también salen los de días anteriores que no se han cerrado.
    const [p, r] = await env.DB.batch([
      env.DB.prepare(`SELECT * FROM pedidos WHERE dia=?1 ${dia === hoy() ? "OR estado IN ('sin_asignar','por_recoger','en_camino')" : ''} ORDER BY id DESC LIMIT 500`).bind(dia),
      env.DB.prepare("SELECT id, nombre, telefono, activo, entro, lat, lng, precision, cuando, compartiendo, pedida FROM personas WHERE rol='repartidor' ORDER BY activo DESC, nombre"),
    ]);
    return { ahora: Date.now(), hoy: hoy(), dia, pedidos: p.results, repartidores: r.results };
  },
  'GET pedido': async (env, u, q) => {
    const p = await buscar(env, q.get('id'));
    const h = await env.DB.prepare('SELECT que, quien, cuando, lat, lng FROM historia WHERE pedido=? ORDER BY id').bind(p.id).all();
    const r = p.recogido && p.repartidor ? await env.DB.prepare('SELECT lat, lng FROM puntos WHERE repartidor=? AND cuando BETWEEN ? AND ? ORDER BY cuando LIMIT 3000').bind(p.repartidor, p.recogido, p.cerrado || Date.now()).all() : { results: [] };
    return { historia: h.results, rastro: r.results.map((x) => [x.lat, x.lng]) };
  },
  'POST pedido': async (env, u, q, b) => {
    const t = [texto(b.comercio, 80), texto(b.de_dir, 200), texto(b.para, 80), texto(b.telefono, 20), texto(b.para_dir, 200), texto(b.nota, 300)];
    exigir(t[0] && t[1] && t[2] && t[4], 400, 'Faltan datos: el comercio, quién recibe y las dos direcciones.');
    exigir(!t[3] || /^\+?[\d\s().-]{10,20}$/.test(t[3]) && t[3].replace(/\D/g, '').length >= 10, 400, 'Revisa el teléfono: faltan números.');
    const de = punto(b.de_punto), para = punto(b.para_punto), precio = monto(b.precio), cobrar = monto(b.cobrar);
    const [km, aprox] = await distancia(env, de, para);
    const v = [t[0], t[1], ...de, t[2], t[3], t[4], ...para, t[5], precio, cobrar, km, aprox];
    if (b.id) {
      const p = await buscar(env, b.id);
      const r = await env.DB.prepare("UPDATE pedidos SET comercio=?, de_dir=?, de_lat=?, de_lng=?, para=?, telefono=?, para_dir=?, para_lat=?, para_lng=?, nota=?, precio=?, cobrar=?, km=?, km_aprox=? WHERE id=? AND estado NOT IN ('entregado','cancelado')").bind(...v, p.id).run();
      exigir(r.meta.changes, 409, 'Ese pedido ya está cerrado.');
      await anotar(env, p.id, 'corregido', u).run();
      return { id: p.id };
    }
    // «marca» la pone la pantalla: si el envío se repite por mala señal, no se crea dos veces.
    const marca = texto(b.marca, 64); exigir(marca.length >= 16, 400, 'Falta la marca del pedido.');
    const r = await env.DB.prepare('INSERT INTO pedidos (marca, creado, dia, comercio, de_dir, de_lat, de_lng, para, telefono, para_dir, para_lat, para_lng, nota, precio, cobrar, km, km_aprox) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT (marca) DO NOTHING').bind(marca, Date.now(), hoy(), ...v).run();
    const { id } = await env.DB.prepare('SELECT id FROM pedidos WHERE marca=?').bind(marca).first();
    if (r.meta.changes) await anotar(env, id, 'creado', u).run();
    return { id };
  },
  'POST asignar': async (env, u, q, b) => {
    const p = await buscar(env, b.pedido), id = b.repartidor ? Number(b.repartidor) : null;
    const r = id && await env.DB.prepare("SELECT id, nombre FROM personas WHERE id=? AND rol='repartidor' AND activo=1").bind(id).first();
    exigir(!id || r, 404, 'Ese repartidor ya no está.');
    if (p.repartidor === id) return { ok: true };
    // Si ya va en camino, quien lo recibe tiene que recogerlo otra vez.
    const x = await env.DB.prepare("UPDATE pedidos SET repartidor=?, estado=?, recogido=NULL WHERE id=? AND estado NOT IN ('entregado','cancelado')").bind(id, id ? 'por_recoger' : 'sin_asignar', p.id).run();
    exigir(x.meta.changes, 409, 'Ese pedido ya está cerrado.');
    await anotar(env, p.id, r ? 'asignado a ' + r.nombre : 'quitado al repartidor', u).run();
    if (p.repartidor && !await llevando(env, p.repartidor)) await apagar(env, p.repartidor);
    return { ok: true };
  },
  'POST paso': async (env, u, q, b) => mover(env, u, await buscar(env, b.pedido), b.paso),
  'POST cancelar': async (env, u, q, b) => {
    const p = await buscar(env, b.pedido);
    const r = await env.DB.prepare("UPDATE pedidos SET estado='cancelado', cerrado=? WHERE id=? AND estado NOT IN ('entregado','cancelado')").bind(Date.now(), p.id).run();
    exigir(r.meta.changes, 409, 'Ese pedido ya está cerrado.');
    await anotar(env, p.id, 'cancelado', u).run();
    if (p.repartidor && !await llevando(env, p.repartidor)) await apagar(env, p.repartidor);
    return { ok: true };
  },
  // Le sale el aviso en su pantalla la próxima vez que el teléfono pregunte.
  'POST pedir-ubicacion': async (env, u, q, b) => {
    const r = await env.DB.prepare("UPDATE personas SET pedida=? WHERE id=? AND rol='repartidor' AND activo=1").bind(Date.now(), Number(b.repartidor) || 0).run();
    exigir(r.meta.changes, 404, 'Ese repartidor ya no está.');
    return { ok: true };
  },
  'POST repartidor': async (env, u, q, b) => {
    const nombre = texto(b.nombre, 40), tel = texto(b.telefono, 20);
    exigir(nombre, 400, 'Escribe el nombre.');
    if (b.id) { await env.DB.prepare("UPDATE personas SET nombre=?, telefono=? WHERE id=? AND rol='repartidor'").bind(nombre, tel, Number(b.id)).run(); return { id: Number(b.id) }; }
    const r = await env.DB.prepare("INSERT INTO personas (nombre, telefono, rol) VALUES (?,?,'repartidor')").bind(nombre, tel).run();
    return { id: r.meta.last_row_id };
  },
  'POST enlace': async (env, u, q, b) => acceso.invitar(env, Number(b.id) || 0),
  'POST quitar': async (env, u, q, b) => {
    const id = Number(b.id) || 0;
    exigir(!await llevando(env, id), 409, 'Todavía lleva pedidos. Pásalos a otro repartidor primero.');
    const r = await env.DB.prepare("UPDATE personas SET activo=0, compartiendo=0, invitacion=NULL, lat=NULL, lng=NULL WHERE id=? AND rol='repartidor' AND activo=1").bind(id).run();
    exigir(r.meta.changes, 404, 'Ese repartidor ya no está.');
    await env.DB.prepare('DELETE FROM sesiones WHERE persona=?').bind(id).run();
    return { ok: true };
  },
};
const ABIERTAS = { 'POST entrar': acceso.entrar, 'POST invitacion': acceso.verInvitacion, 'POST aceptar': acceso.aceptar };

async function atender(req, env) {
  const url = new URL(req.url), clave = req.method + ' ' + url.pathname.replace(/^\/api\//, '');
  const cuerpo = req.method === 'POST' ? await req.json().catch(() => null) || {} : {};
  if (Object.hasOwn(ABIERTAS, clave)) return ABIERTAS[clave](env, cuerpo);
  const u = await acceso.quien(env, req), suyas = u.rol === 'jefe' ? JEFE : REPARTIDOR;
  exigir(Object.hasOwn(suyas, clave), Object.hasOwn(JEFE, clave) ? 403 : 404, 'Eso no lo puedes hacer.');
  return suyas[clave](env, u, url.searchParams, cuerpo);
}

export default {
  async scheduled(c, env) {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM puntos WHERE cuando<?').bind(Date.now() - SEMANA),
      env.DB.prepare('UPDATE personas SET lat=NULL, lng=NULL, precision=NULL, compartiendo=0 WHERE cuando<?').bind(Date.now() - 86400000),
    ]);
  },
  async fetch(req, env) {
    const headers = {
      'access-control-allow-origin': env.ORIGEN, 'access-control-allow-headers': 'authorization,content-type',
      'access-control-allow-methods': 'GET,POST', 'access-control-max-age': '86400', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    try { return Response.json(await atender(req, env), { headers }); } catch (e) {
      if (!(e instanceof Falla)) console.error(e.stack);
      return Response.json({ error: e instanceof Falla ? e.message : 'Algo falló. Intenta de nuevo.' }, { status: e.estado || 500, headers });
    }
  },
};
