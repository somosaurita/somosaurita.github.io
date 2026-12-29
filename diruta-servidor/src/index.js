// Servidor de DI RUTA. Sistema propio: no lee ni escribe nada de AURA ni de Italiana. Rutas sí lee de aquí las entregas (para-rutas.js).
import { WorkerEntrypoint } from 'cloudflare:workers';
import * as acceso from './acceso.js';
import * as avisos from './avisos.js';
import * as crm from './crm.js';
import * as mapas from './mapas.js';
import * as prueba from './prueba.js';
import { viajes } from './para-rutas.js';
import { aleatoria } from './cripto.js';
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
    if (typeof m === 'number') return [Math.round(m / 10) / 100, 0];
  } catch (e) { console.warn('Calles: ' + e.message); }
  return [Math.round(recta(a, b, c, d) * 155) / 100, 1];
}
// La tarifa de la app original de DI RUTA: 0,25 USD por km y mínimo 3. Es la de todos sus pedidos desde el 17-dic-2026 (los de antes: 0,80 y mínimo 2).
const TARIFA = { km: 0.25, minimo: 3 };
const costo = (km) => (km == null ? null : Math.max(TARIFA.minimo, Math.round(km * TARIFA.km * 100) / 100));

const anotar = (env, pedido, que, u, lat = null, lng = null) => env.DB.prepare('INSERT INTO historia (pedido, que, quien, cuando, lat, lng) VALUES (?,?,?,?,?,?)').bind(pedido, que, u.nombre, Date.now(), lat, lng);
// Un comercio solo encuentra lo suyo.
const buscar = async (env, id, u) => { const p = await env.DB.prepare('SELECT * FROM pedidos WHERE id=?').bind(Number(id) || 0).first(); exigir(p && (u?.rol !== 'comercio' || p.comercio_id === u.id), 404, 'Ese pedido no existe.'); return p; };
// Las fechas que se piden. Sin decirlas, este mes.
const fechas = (q) => { const f = (k, si) => (/^\d{4}-\d\d-\d\d$/.test(q.get(k) || '') ? q.get(k) : si); return [f('desde', hoy().slice(0, 8) + '01'), f('hasta', hoy())]; };
const ABIERTO = "estado IN ('sin_asignar','por_recoger','en_camino')";
const llevando = (env, id) => env.DB.prepare("SELECT 1 FROM pedidos WHERE repartidor=? AND estado IN ('por_recoger','en_camino') LIMIT 1").bind(id).first();
const apagar = (env, id) => env.DB.prepare('UPDATE personas SET compartiendo=0 WHERE id=?').bind(id).run();

/** Pasa un pedido al estado siguiente. Si otro lo movió primero, no lo pisa. */
async function mover(env, u, p, b) {
  const paso = b.paso;
  if (paso === 'voy') {
    const r = await env.DB.prepare("UPDATE pedidos SET voy=? WHERE id=? AND estado='por_recoger' AND voy IS NULL AND repartidor IS ?").bind(Date.now(), p.id, p.repartidor).run();
    exigir(r.meta.changes || p.voy, 409, 'Ese pedido cambió. Míralo de nuevo.');
    if (r.meta.changes) { await anotar(env, p.id, 'repartidor en camino a recoger', u).run(); u.despues(crm.solos(env, p.id, 'voy')); u.despues(avisos.avisar(env, u, [[p.comercio_id, 'Van a recoger tu pedido', `Pedido ${p.id}. Tenlo listo.`, p.id]])); }
    return { ok: true };
  }
  const de = { recogido: 'por_recoger', entregado: 'en_camino' }[paso], a = { recogido: 'en_camino', entregado: 'entregado' }[paso];
  exigir(de, 400, 'Ese paso no existe.');
  if (p.estado === a) return { ok: true }; // se tocó dos veces
  const ahora = Date.now(), manda = [];
  if (paso === 'recogido') manda.push(env.DB.prepare('UPDATE pedidos SET estado=?, recogido=? WHERE id=? AND estado=? AND repartidor IS ?').bind(a, ahora, p.id, de, p.repartidor));
  else {
    const pago = p.cobrar ? b.pago : null, foto = b.foto || '';
    exigir(!p.cobrar || ['efectivo', 'pago_movil', 'no_pago'].includes(pago), 400, 'Falta decir cómo pagó el cliente.');
    exigir(!foto || typeof foto === 'string' && foto.length < 700000 && /^\/9j\/[A-Za-z0-9+/]+=*$/.test(foto), 400, 'Esa foto no sirve. Toma otra.');
    // Si el precio a cobrar cambió mientras tanto, no se cierra con el monto viejo.
    manda.push(env.DB.prepare('UPDATE pedidos SET estado=?, cerrado=?, pago=?, referencia=?, cobrado=?, recibe=?, foto=? WHERE id=? AND estado=? AND repartidor IS ? AND cobrar IS ?').bind(a, ahora, pago, pago === 'pago_movil' ? texto(b.referencia, 30) : '', pago && pago !== 'no_pago' ? p.cobrar : 0, texto(b.recibe, 80), foto ? 1 : 0, p.id, de, p.repartidor, p.cobrar));
    if (foto) manda.push(env.DB.prepare('INSERT INTO fotos (pedido, jpg, cuando) SELECT id, ?, ? FROM pedidos WHERE id=? AND cerrado=? ON CONFLICT (pedido) DO NOTHING').bind(foto, ahora, p.id, ahora));
  }
  const [r] = await env.DB.batch(manda);
  exigir(r.meta.changes, 409, 'Ese pedido cambió. Míralo de nuevo.');
  const cerca = u.rol === 'repartidor' && u.compartiendo && ahora - u.cuando < 120000;
  await anotar(env, p.id, paso, u, cerca ? u.lat : null, cerca ? u.lng : null).run();
  if (p.repartidor && !await llevando(env, p.repartidor)) await apagar(env, p.repartidor);
  u.despues(crm.solos(env, p.id, a));
  u.despues(avisos.avisar(env, u, a === 'en_camino' ? [[p.comercio_id, 'Tu pedido va en camino', `Pedido ${p.id}. Tócalo para verlo en el mapa.`, p.id]]
    : [[p.comercio_id, 'Tu pedido ya fue entregado', `Pedido ${p.id}.`, p.id], ['jefe', 'Pedido entregado', `El ${p.id}, de ${p.comercio}.`, p.id]]));
  return { ok: true };
}

/** A los que van en camino, el mensaje para el cliente ya escrito. */
const conAviso = (env, l) => Promise.all(l.map(async (p) => (p.estado === 'en_camino' ? { ...p, aviso: (await crm.textoPara(env, p.id, 'cliente')).texto } : p)));

// Si falla, la pantalla sigue: solo se queda quieto el de prueba.
const dePrueba = (env, despues) => prueba.avanzar(env, despues, mover, recta).catch((e) => console.error('prueba', e.stack));

const REPARTIDOR = {
  'GET mis': async (env, u) => ({
    nombre: u.nombre, pedida: u.pedida,
    pedidos: await conAviso(env, (await env.DB.prepare("SELECT id, estado, comercio, de_dir, de_lat, de_lng, para, telefono, para_dir, para_lat, para_lng, nota, cobrar, km, codigo, voy, de_nota, de_contacto, de_tel, de_horario, para_horario, paquetes, peso FROM pedidos WHERE repartidor=? AND estado IN ('por_recoger','en_camino') ORDER BY estado, id").bind(u.id).all()).results),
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
    return mover(env, u, p, b);
  },
};

const JEFE = {
  ...mapas.RUTAS,
  // Para el «Ver como…» de Somos Aurita.
  'GET gente': async (env) => ({ gente: (await env.DB.prepare("SELECT id, nombre, rol FROM personas WHERE rol<>'jefe' AND activo=1 AND prueba=0 ORDER BY rol, nombre").all()).results }),
  'GET datos': async (env, u, q) => {
    const [desde, hasta] = fechas(q);
    // Hoy también salen los de días anteriores que no se han cerrado.
    const [p, r, c] = await env.DB.batch([
      env.DB.prepare(`SELECT * FROM pedidos WHERE dia BETWEEN ?1 AND ?2 ${hasta >= hoy() ? 'OR ' + ABIERTO : ''} ORDER BY id DESC LIMIT 1000`).bind(desde, hasta),
      env.DB.prepare(`SELECT id, nombre, telefono, vehiculo, activo, entro, lat, lng, precision, cuando, compartiendo, pedida, prueba,
        (SELECT COUNT(*) FROM pedidos x WHERE x.repartidor=personas.id AND x.estado='entregado' AND x.cerrado>=?) entregados,
        (SELECT ROUND(COALESCE(SUM(cobrado),0),2) FROM pedidos x WHERE x.repartidor=personas.id AND x.estado='entregado' AND x.pago='efectivo' AND x.rendicion IS NULL) efectivo
        FROM personas WHERE rol='repartidor' ORDER BY activo DESC, nombre`).bind(Date.parse(hoy() + 'T04:00:00Z')),
      env.DB.prepare("SELECT id, nombre, telefono, dir, dir_lat, dir_lng, activo, entro FROM personas WHERE rol='comercio' ORDER BY nombre"),
    ]);
    return { ahora: Date.now(), hoy: hoy(), desde, hasta, pedidos: p.results, repartidores: r.results, comercios: c.results, crm: u.crm };
  },
  'GET pedido': async (env, u, q) => {
    const p = await buscar(env, q.get('id'), u);
    const h = await env.DB.prepare('SELECT que, quien, cuando, lat, lng FROM historia WHERE pedido=? ORDER BY id').bind(p.id).all();
    // El recorrido pasa por casas de otros clientes: al comercio no se le manda.
    const r = u.rol === 'jefe' && p.recogido && p.repartidor ? await env.DB.prepare('SELECT lat, lng FROM puntos WHERE repartidor=? AND cuando BETWEEN ? AND ? ORDER BY cuando LIMIT 3000').bind(p.repartidor, p.recogido, p.cerrado || Date.now()).all() : { results: [] };
    return { historia: h.results, rastro: r.results.map((x) => [x.lat, x.lng]) };
  },
  // Lo que va a costar, antes de guardar.
  'POST cotizar': async (env, u, q, b) => { const [km, aprox] = await distancia(env, punto(b.de), punto(b.para)); return { km, aprox, precio: costo(km) }; },
  'POST pedido': async (env, u, q, b) => {
    const suyo = u.rol === 'comercio', antes = b.id ? await buscar(env, b.id, u) : null;
    exigir(!suyo || !antes || antes.estado === 'sin_asignar', 409, 'Ya tiene repartidor. Pide el cambio a DI RUTA.');
    const t = [suyo ? u.nombre : texto(b.comercio, 80), texto(b.de_dir, 200), texto(b.para, 80), texto(b.telefono, 20), texto(b.para_dir, 200), texto(b.nota, 300)], tel2 = texto(b.de_tel, 20);
    exigir(t[0] && t[1] && t[2] && t[4], 400, 'Faltan datos: el comercio, quién recibe y las dos direcciones.');
    exigir([t[3], tel2].every((x) => !x || /^\+?[\d\s().-]{10,20}$/.test(x) && x.replace(/\D/g, '').length >= 10), 400, 'Revisa el teléfono: faltan números.');
    const de = punto(b.de_punto), para = punto(b.para_punto), cobrar = monto(b.cobrar), hora = (h) => (['manana', 'tarde'].includes(h) ? h : ''), paquetes = b.paquetes == null ? 1 : Number(b.paquetes);
    exigir(Number.isInteger(paquetes) && paquetes > 0 && paquetes < 1000, 400, 'Revisa cuántos paquetes son.');
    const mas = [texto(b.de_nota, 300), texto(b.de_contacto, 80), tel2, hora(b.de_horario), hora(b.para_horario), paquetes, monto(b.peso), monto(b.valor)];
    const [km, aprox] = await distancia(env, de, para);
    // El costo sale solo de los km. Si el recorrido no cambió, se respeta el que tenía (pudo ajustarse a mano).
    const igual = antes && [antes.de_lat, antes.de_lng, antes.para_lat, antes.para_lng].every((x, i) => x === [...de, ...para][i]), precio = igual && antes.precio != null ? antes.precio : costo(km);
    const tienda = suyo ? u.id : await deComercio(env, t[0], t[1], de);
    const v = [tienda, t[0], t[1], ...de, t[2], t[3], t[4], ...para, t[5], precio, cobrar, km, aprox, ...mas];
    if (b.id) {
      const p = antes;
      const r = await env.DB.prepare("UPDATE pedidos SET comercio_id=?, comercio=?, de_dir=?, de_lat=?, de_lng=?, para=?, telefono=?, para_dir=?, para_lat=?, para_lng=?, nota=?, precio=?, cobrar=?, km=?, km_aprox=?, de_nota=?, de_contacto=?, de_tel=?, de_horario=?, para_horario=?, paquetes=?, peso=?, valor=? WHERE id=? AND estado NOT IN ('entregado','cancelado') AND (estado='sin_asignar' OR ?)").bind(...v, p.id, suyo ? 0 : 1).run();
      exigir(r.meta.changes, 409, 'Ese pedido ya está cerrado.');
      await anotar(env, p.id, 'corregido', u).run();
      return { id: p.id };
    }
    // «marca» la pone la pantalla: si el envío se repite por mala señal, no se crea dos veces.
    const marca = texto(b.marca, 64); exigir(marca.length >= 16, 400, 'Falta la marca del pedido.');
    const r = await env.DB.prepare('INSERT INTO pedidos (marca, codigo, creado, dia, comercio_id, comercio, de_dir, de_lat, de_lng, para, telefono, para_dir, para_lat, para_lng, nota, precio, cobrar, km, km_aprox, de_nota, de_contacto, de_tel, de_horario, para_horario, paquetes, peso, valor, solicitud) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT (marca) DO NOTHING').bind(marca, aleatoria(16), Date.now(), hoy(), ...v, suyo ? 1 : 0).run();
    const { id } = await env.DB.prepare('SELECT id FROM pedidos WHERE marca=?').bind(marca).first();
    if (r.meta.changes) { await anotar(env, id, 'creado', u).run(); u.despues(crm.solos(env, id, 'creado')); if (suyo) u.despues(avisos.avisar(env, u, [['jefe', u.nombre + ' pide un delivery', 'Tócalo para elegir quién va.', id]])); }
    return { id };
  },
  'POST asignar': async (env, u, q, b) => {
    const p = await buscar(env, b.pedido), id = b.repartidor ? Number(b.repartidor) : null;
    const r = id && await env.DB.prepare("SELECT id, nombre FROM personas WHERE id=? AND rol='repartidor' AND activo=1").bind(id).first();
    exigir(!id || r, 404, 'Ese repartidor ya no está.');
    if (p.repartidor === id) return { ok: true };
    await env.DB.prepare('DELETE FROM recorridos WHERE pedido=?').bind(p.id).run();
    // Si ya va en camino, quien lo recibe tiene que recogerlo otra vez.
    const x = await env.DB.prepare("UPDATE pedidos SET repartidor=?, estado=?, recogido=NULL, voy=NULL WHERE id=? AND estado NOT IN ('entregado','cancelado')").bind(id, id ? 'por_recoger' : 'sin_asignar', p.id).run();
    exigir(x.meta.changes, 409, 'Ese pedido ya está cerrado.');
    await anotar(env, p.id, r ? 'asignado a ' + r.nombre : 'quitado al repartidor', u).run();
    u.despues(avisos.avisar(env, u, [[id, 'Tienes un pedido nuevo', 'Recoge en ' + p.comercio + '. Tócalo para verlo.', p.id], [p.repartidor, 'Ya no llevas un pedido', 'El de ' + p.comercio + ' pasó a otra persona.', p.id], [r && p.comercio_id, r?.nombre + ' lleva tu pedido', `Pedido ${p.id}. Tócalo para verlo.`, p.id]]));
    if (p.repartidor && !await llevando(env, p.repartidor)) await apagar(env, p.repartidor);
    return { ok: true };
  },
  'POST paso': async (env, u, q, b) => mover(env, u, await buscar(env, b.pedido), b),
  'POST cancelar': async (env, u, q, b) => {
    const p = await buscar(env, b.pedido, u), suyo = u.rol === 'comercio';
    const r = await env.DB.prepare(`UPDATE pedidos SET estado='cancelado', cerrado=? WHERE id=? AND ${suyo ? "estado='sin_asignar'" : ABIERTO}`).bind(Date.now(), p.id).run();
    exigir(r.meta.changes, 409, suyo ? 'Ya tiene repartidor. Pide el cambio a DI RUTA.' : 'Ese pedido ya está cerrado.');
    await anotar(env, p.id, 'cancelado', u).run();
    u.despues(avisos.avisar(env, u, [[p.repartidor, 'Pedido cancelado', 'Ya no tienes que llevar el de ' + p.comercio + '.', p.id], suyo ? ['jefe', u.nombre + ' canceló su solicitud', `Era el pedido ${p.id}.`, p.id] : [p.comercio_id, 'Pedido cancelado', `DI RUTA canceló el pedido ${p.id}.`, p.id]]));
    if (p.repartidor && !await llevando(env, p.repartidor)) await apagar(env, p.repartidor);
    return { ok: true };
  },
  // Le sale el aviso en su pantalla la próxima vez que el teléfono pregunte.
  'POST pedir-ubicacion': async (env, u, q, b) => {
    const r = await env.DB.prepare("UPDATE personas SET pedida=? WHERE id=? AND rol='repartidor' AND activo=1").bind(Date.now(), Number(b.repartidor) || 0).run();
    exigir(r.meta.changes, 404, 'Ese repartidor ya no está.');
    u.despues(avisos.avisar(env, u, [[Number(b.repartidor), 'Enciende tu ubicación', 'DI RUTA necesita ver por dónde vas. Tócalo para encenderla.', 0]]));
    return { ok: true };
  },
  'POST repartidor': async (env, u, q, b) => {
    const nombre = texto(b.nombre, 40), tel = texto(b.telefono, 20), moto = texto(b.vehiculo, 40);
    exigir(nombre, 400, 'Escribe el nombre.');
    if (b.id) { await env.DB.prepare("UPDATE personas SET nombre=?, telefono=?, vehiculo=? WHERE id=? AND rol='repartidor'").bind(nombre, tel, moto, Number(b.id)).run(); return { id: Number(b.id) }; }
    const r = await env.DB.prepare("INSERT INTO personas (nombre, telefono, vehiculo, rol) VALUES (?,?,?,'repartidor')").bind(nombre, tel, moto).run();
    return { id: r.meta.last_row_id };
  },
  'POST comercio': async (env, u, q, b) => {
    const nombre = texto(b.nombre, 80), clave = acceso.limpio(nombre), tel = texto(b.telefono, 20), dir = texto(b.dir, 200), [lat, lng] = punto(b.punto);
    exigir(clave, 400, 'Escribe el nombre.');
    const otro = await env.DB.prepare('SELECT id, activo FROM personas WHERE clave=?').bind(clave).first();
    exigir(!otro || !otro.activo || otro.id === Number(b.id), 409, 'Ya hay un comercio con ese nombre.');
    exigir(!otro || !b.id || otro.id === Number(b.id), 409, 'Ese nombre fue de un comercio que quitaste. Usa otro.');
    const id = Number(b.id) || otro?.id;
    if (id) { await env.DB.prepare("UPDATE personas SET nombre=?, clave=?, telefono=?, dir=?, dir_lat=?, dir_lng=?, activo=1 WHERE id=? AND rol='comercio'").bind(nombre, clave, tel, dir, lat, lng, id).run(); return { id }; }
    const r = await env.DB.prepare("INSERT INTO personas (nombre, clave, telefono, dir, dir_lat, dir_lng, rol) VALUES (?,?,?,?,?,?,'comercio')").bind(nombre, clave, tel, dir, lat, lng).run();
    return { id: r.meta.last_row_id };
  },
  'GET foto': async (env, u, q) => {
    const p = await buscar(env, q.get('id'), u), f = await env.DB.prepare('SELECT jpg FROM fotos WHERE pedido=?').bind(p.id).first();
    exigir(f, 404, 'Esa foto ya no está.');
    return f;
  },
  // El precio del envío se puede poner hasta que se cierre la cuenta con el comercio.
  'POST precio': async (env, u, q, b) => {
    const p = await buscar(env, b.pedido), r = await env.DB.prepare("UPDATE pedidos SET precio=?, envio_pagado=? WHERE id=? AND liquidacion IS NULL AND estado<>'cancelado'").bind(monto(b.precio), b.pagado ? 1 : 0, p.id).run();
    exigir(r.meta.changes, 409, 'La cuenta de ese pedido ya está cerrada.');
    return { ok: true };
  },
  'GET cuentas': async (env, u) => {
    const mio = u.rol === 'comercio' ? u.id : null;
    const [p, c, n] = await env.DB.batch([
      env.DB.prepare(`SELECT id, para, comercio_id, repartidor, cobrar, cobrado, pago, referencia, precio, envio_pagado, cerrado, rendicion, liquidacion FROM pedidos WHERE estado='entregado' AND ${mio ? 'comercio_id=?1 AND liquidacion IS NULL' : "?1 IS NULL AND (liquidacion IS NULL OR (pago='efectivo' AND rendicion IS NULL))"} ORDER BY id LIMIT 5000`).bind(mio),
      env.DB.prepare(`SELECT id, tipo, persona, monto, cuantos, cuando FROM cuentas WHERE deshecha IS NULL AND ${mio ? "tipo='liquidacion' AND persona=?1" : '?1 IS NULL'} ORDER BY id DESC LIMIT 30`).bind(mio),
      env.DB.prepare("SELECT id, nombre, telefono FROM personas WHERE rol<>'jefe' AND (?1 IS NULL OR id=?1)").bind(mio),
    ]);
    return { pedidos: p.results, cuentas: c.results, personas: n.results };
  },
  // Cierra justo los pedidos que se vieron y por ese monto. Si algo cambió mientras tanto, no cierra nada.
  'POST cuenta': async (env, u, q, b) => {
    const T = { rendicion: ['repartidor', "pago='efectivo'", 'COALESCE(cobrado,0)'], liquidacion: ['comercio_id', '1', 'COALESCE(cobrado,0)-CASE WHEN envio_pagado THEN 0 ELSE COALESCE(precio,0) END'] };
    exigir(Object.hasOwn(T, b.tipo) && Array.isArray(b.pedidos) && b.pedidos.length && b.pedidos.length <= 5000 && b.pedidos.every(Number.isInteger) && typeof b.monto === 'number', 400, 'Falta la cuenta.');
    const [de, filtro, suma] = T[b.tipo], ids = JSON.stringify([...new Set(b.pedidos)]), marca = aleatoria(16);
    const [r] = await env.DB.batch([
      env.DB.prepare(`INSERT INTO cuentas (marca, tipo, persona, monto, cuantos, cuando, quien) SELECT ?1, ?2, ?3, ROUND(SUM(${suma}),2), COUNT(*), ?4, ?5 FROM pedidos WHERE id IN (SELECT value FROM json_each(?6)) AND ${de}=?3 AND estado='entregado' AND ${filtro} AND ${b.tipo} IS NULL HAVING COUNT(*)=json_array_length(?6) AND ABS(SUM(${suma})-?7)<0.005`).bind(marca, b.tipo, Number(b.persona) || 0, Date.now(), u.nombre, ids, b.monto),
      env.DB.prepare(`UPDATE pedidos SET ${b.tipo}=(SELECT id FROM cuentas WHERE marca=?1) WHERE id IN (SELECT value FROM json_each(?2)) AND EXISTS (SELECT 1 FROM cuentas WHERE marca=?1)`).bind(marca, ids),
    ]);
    exigir(r.meta.changes, 409, 'La cuenta cambió. Mírala de nuevo.');
    return { ok: true };
  },
  'POST deshacer': async (env, u, q, b) => {
    const id = Number(b.cuenta) || 0;
    const [r] = await env.DB.batch([
      env.DB.prepare('UPDATE cuentas SET deshecha=? WHERE id=? AND deshecha IS NULL').bind(Date.now(), id),
      env.DB.prepare('UPDATE pedidos SET rendicion=NULL WHERE rendicion=?').bind(id), env.DB.prepare('UPDATE pedidos SET liquidacion=NULL WHERE liquidacion=?').bind(id),
    ]);
    exigir(r.meta.changes, 404, 'Esa cuenta ya no está.');
    return { ok: true };
  },
  ...crm.RUTAS,
  'POST avisar': async (env, u, q, b) => crm.avisar(env, u, await buscar(env, b.pedido, u), b),
  'POST enlace': async (env, u, q, b) => acceso.invitar(env, Number(b.id) || 0),
  'POST quitar': async (env, u, q, b) => {
    const id = Number(b.id) || 0;
    const x = await env.DB.prepare(`SELECT SUM(${ABIERTO}) abiertos, SUM(estado='entregado' AND ((repartidor=?1 AND pago='efectivo' AND rendicion IS NULL) OR (comercio_id=?1 AND liquidacion IS NULL AND (cobrado>0 OR precio>0 AND NOT envio_pagado)))) debe FROM pedidos WHERE repartidor=?1 OR comercio_id=?1`).bind(id).first();
    exigir(!x.abiertos, 409, 'Todavía tiene pedidos abiertos. Ciérralos o pásalos primero.');
    exigir(!x.debe, 409, 'Todavía tiene cuentas pendientes. Ciérralas en Cobros primero.');
    const r = await env.DB.prepare("UPDATE personas SET activo=0, compartiendo=0, invitacion=NULL, lat=NULL, lng=NULL WHERE id=? AND rol<>'jefe' AND activo=1").bind(id).run();
    exigir(r.meta.changes, 404, 'Esa persona ya no está.');
    await env.DB.batch([env.DB.prepare('DELETE FROM sesiones WHERE persona=?').bind(id), env.DB.prepare('DELETE FROM equipos WHERE persona=?').bind(id)]);
    return { ok: true };
  },
};
// El comercio usa las mismas puertas, y cada una le deja ver solo lo suyo.
const COMERCIO = {
  'GET datos': async (env, u, q) => {
    const [desde, hasta] = fechas(q);
    const [p, r] = await env.DB.batch([
      env.DB.prepare(`SELECT id, estado, repartidor, comercio, de_dir, de_lat, de_lng, para, telefono, para_dir, para_lat, para_lng, nota, precio, cobrar, km, km_aprox, recogido, cerrado, creado, dia, codigo, pago, referencia, cobrado, recibe, foto, liquidacion, voy, valor, envio_pagado, de_nota, de_contacto, de_tel, de_horario, para_horario, paquetes, peso FROM pedidos WHERE comercio_id=?1 AND (dia BETWEEN ?2 AND ?3 ${hasta >= hoy() ? 'OR ' + ABIERTO : ''}) ORDER BY id DESC LIMIT 1000`).bind(u.id, desde, hasta),
      // Dónde va el repartidor, solo mientras lleva algo de este comercio.
      env.DB.prepare(`SELECT id, nombre, 1 activo, 1 entro, compartiendo, CASE WHEN lleva THEN lat END lat, CASE WHEN lleva THEN lng END lng, CASE WHEN lleva THEN cuando END cuando FROM
        (SELECT *, EXISTS (SELECT 1 FROM pedidos x WHERE x.repartidor=personas.id AND x.comercio_id=?1 AND x.estado IN ('por_recoger','en_camino')) lleva FROM personas) WHERE id IN (SELECT repartidor FROM pedidos WHERE comercio_id=?1)`).bind(u.id),
    ]);
    return { ahora: Date.now(), hoy: hoy(), desde, hasta, pedidos: p.results, repartidores: r.results, comercios: [], yo: { nombre: u.nombre, dir: u.dir, lat: u.dir_lat, lng: u.dir_lng } };
  },
  ...Object.fromEntries(['GET pedido', 'POST cotizar', 'POST pedido', 'POST cancelar', 'GET foto', 'GET cuentas', 'POST avisar'].map((k) => [k, JEFE[k]])),
};

/** El comercio de un pedido. Si es la primera vez que se escribe ese nombre, queda creado con esa dirección. */
async function deComercio(env, nombre, dir, [lat, lng]) {
  const clave = acceso.limpio(nombre); exigir(clave, 400, 'Escribe el nombre del comercio.');
  return (await env.DB.prepare("INSERT INTO personas (nombre, clave, dir, dir_lat, dir_lng, rol) VALUES (?,?,?,?,?,'comercio') ON CONFLICT (clave) DO UPDATE SET activo=1 RETURNING id").bind(nombre, clave, dir, lat, lng).first()).id;
}

/** Lo que ve el cliente con su enlace: su pedido y, solo cuando va en camino, la moto. Nada de otros pedidos. */
async function seguir(env, b, despues) {
  await dePrueba(env, despues);
  const p = await env.DB.prepare('SELECT * FROM pedidos WHERE codigo=?').bind(String(b.codigo || '')).first(), ahora = Date.now();
  exigir(p && (!p.cerrado || ahora - p.cerrado < 2 * 86400000), 404, 'Este seguimiento ya terminó.');
  const r = p.repartidor && await env.DB.prepare('SELECT nombre, lat, lng, cuando, compartiendo FROM personas WHERE id=?').bind(p.repartidor).first();
  const va = p.estado === 'en_camino' && r?.compartiendo && r.lat != null && ahora - r.cuando < 300000;
  return {
    ahora, estado: p.estado, voy: p.voy, horario: p.para_horario, comercio: p.comercio, para: p.para.split(' ')[0], cobrar: p.cobrar, lat: p.para_lat, lng: p.para_lng, creado: p.creado, recogido: p.recogido, cerrado: p.cerrado,
    repartidor: r ? r.nombre.split(' ')[0] : '', donde: va ? { lat: r.lat, lng: r.lng, cuando: r.cuando } : null,
    faltan: va && p.para_lat != null ? Math.round(recta(r.lat, r.lng, p.para_lat, p.para_lng) * 15.5) / 10 : null,
  };
}
const ABIERTAS = { 'POST seguir': seguir, 'POST entrar': acceso.entrar, 'POST invitacion': acceso.verInvitacion, 'POST aceptar': acceso.aceptar, 'POST mapas': mapas.pedir };

/** El jefe mira la pantalla de un comercio o de un repartidor. Solo lectura: nada que cambie algo pasa por aquí. */
async function verComo(env, u, id, clave, q) {
  exigir(u.rol === 'jefe', 403, 'Eso no lo puedes hacer.');
  const p = await acceso.persona(env, id);
  exigir(p && p.rol !== 'jefe', 404, 'Esa persona ya no está en DI RUTA.');
  exigir(clave.startsWith('GET '), 403, `Estás viendo como ${p.nombre}: aquí no se cambia nada.`);
  const suyas = p.rol === 'comercio' ? COMERCIO : REPARTIDOR;
  exigir(Object.hasOwn(suyas, clave), 404, 'Eso no lo ve esa persona.');
  return suyas[clave](env, p, q, {});
}

async function atender(req, env, ctx) {
  const url = new URL(req.url), clave = req.method + ' ' + url.pathname.replace(/^\/api\//, '');
  const cuerpo = req.method === 'POST' ? await req.json().catch(() => null) || {} : {};
  // Lo que se hace sin hacer esperar a quien tocó el botón.
  const despues = (p) => ctx.waitUntil(p.catch((e) => console.error('después', e.stack)));
  if (Object.hasOwn(ABIERTAS, clave)) return ABIERTAS[clave](env, cuerpo, despues);
  const u = await acceso.quien(env, req);
  const como = Number(url.searchParams.get('como')) || 0;
  if (como) return verComo(env, u, como, clave, url.searchParams);
  u.despues = despues;
  if (clave === 'GET datos') await dePrueba(env, despues);
  if (Object.hasOwn(avisos.RUTAS, clave)) return avisos.RUTAS[clave](env, u, url.searchParams, cuerpo);
  const suyas = { jefe: JEFE, comercio: COMERCIO, repartidor: REPARTIDOR }[u.rol];
  exigir(Object.hasOwn(suyas, clave), Object.hasOwn(JEFE, clave) ? 403 : 404, 'Eso no lo puedes hacer.');
  exigir(u.crm || !Object.hasOwn(crm.RUTAS, clave) && clave !== 'POST clave-mapas', 403, 'Eso es solo de Juan Pablo.');
  return suyas[clave](env, u, url.searchParams, cuerpo);
}

/** Puerta de Rutas: solo lee. No tiene dirección pública. */
export class ParaRutas extends WorkerEntrypoint {
  viajes(desde, hasta) { return viajes(this.env, desde, hasta); }
}

export default {
  async scheduled(c, env) {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM puntos WHERE cuando<?').bind(Date.now() - SEMANA),
      env.DB.prepare('UPDATE pedidos SET foto=0 WHERE id IN (SELECT pedido FROM fotos WHERE cuando<?)').bind(Date.now() - 90 * 86400000),
      env.DB.prepare('DELETE FROM fotos WHERE cuando<?').bind(Date.now() - 90 * 86400000),
      env.DB.prepare('UPDATE personas SET lat=NULL, lng=NULL, precision=NULL, compartiendo=0 WHERE cuando<?').bind(Date.now() - 86400000),
    ]);
  },
  async fetch(req, env, ctx) {
    if (req.method === 'POST' && new URL(req.url).pathname === '/entrada/whatsapp') return crm.recibir(env, req).catch((e) => { console.error(e.stack); return new Response('falla', { status: 500 }); });
    const headers = {
      'access-control-allow-origin': env.ORIGEN, 'access-control-allow-headers': 'authorization,content-type',
      'access-control-allow-methods': 'GET,POST', 'access-control-max-age': '86400', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    try {
      const r = await atender(req, env, ctx);
      return r instanceof Response ? new Response(r.body, { headers: { ...headers, 'content-type': r.headers.get('content-type') } }) : Response.json(r, { headers });
    } catch (e) {
      if (!(e instanceof Falla)) console.error(e.stack);
      return Response.json({ error: e instanceof Falla ? e.message : 'Algo falló. Intenta de nuevo.' }, { status: e.estado || 500, headers });
    }
  },
};
