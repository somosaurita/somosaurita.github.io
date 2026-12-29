// Rutas: reparte los pedidos del día entre los repartidores para que recorran kilómetros parecidos. Módulo de prueba.
// Desde el 29-dic-2026 no sale en el menú: guarda el historial de entregas que usan Informes y la ficha del cliente.
// De DI RUTA (el panel viejo y la nueva) solo lee, y no escribe en POS Gold: todo lo que pasa aquí se queda aquí.
import { WorkerEntrypoint } from 'cloudflare:workers';
import * as acceso from './acceso.js';
import { distancias } from './calles.js';
import { repartir, jornada, cabe } from './reparto.js';
import { viajes } from './diruta.js';
import '../../rutas/cruce.js';
import { u8 } from './cripto.js';
import { Falla, exigir } from './falla.js';
import { entregas } from './informes.js';

const ESTADOS = ['pending', 'assigned', 'in_route', 'picked_up', 'delivered', 'cancelled'], MARCAS = ['aura', 'italiana'];
const texto = (x, n) => String(x ?? '').trim().slice(0, n);
const numero = (x, tope) => { if (x === '' || x == null) return null; const n = Number(x); exigir(Number.isFinite(n) && n >= 0 && n <= tope, 400, 'Revisa los números.'); return n; };
const fechaReal = (f) => { const d = new Date(f + 'T00:00Z'); return /^\d{4}-\d\d-\d\d$/.test(f) && !isNaN(d) && d.toISOString().startsWith(f); };
const dia = (f) => { exigir(fechaReal(f), 400, 'Elige un día.'); return f; };
const rangoDelMes = (f) => [f.slice(0, 7) + '-01', f.slice(0, 7) + '-31'];
// Un punto al revés o fuera del país daría kilómetros absurdos.
const lugar = (b) => {
  if (b.lat == null || b.lng == null) return [null, null];
  exigir(b.lat > 0.5 && b.lat < 13 && b.lng > -74 && b.lng < -59, 400, 'Ese punto queda fuera de Venezuela.');
  return [Number(b.lat), Number(b.lng)];
};

const CAMPOS = ['marca', 'documento', 'fecha', 'franja', 'cliente', 'telefono', 'direccion', 'notas', 'lat', 'lng', 'paquetes', 'kg', 'vehiculo', 'cobrar'];
function pedidoLimpio(b) {
  exigir(MARCAS.includes(b.marca), 400, 'Elige la marca.');
  exigir(['', 'moto', 'camion'].includes(b.vehiculo ?? ''), 400, 'Elige el vehículo.');
  const cobrar = numero(b.cobrar, 1e7);
  const p = {
    marca: b.marca, documento: texto(b.documento, 30).toUpperCase().replace(/\s+/g, ''), fecha: dia(b.fecha), franja: b.franja === 'afternoon' ? 'afternoon' : 'morning',
    cliente: texto(b.cliente, 120), telefono: texto(b.telefono, 60), direccion: texto(b.direccion, 400), notas: texto(b.notas, 500),
    paquetes: numero(b.paquetes, 9999), kg: numero(b.kg, 99999), vehiculo: b.vehiculo ?? '', cobrar: cobrar == null ? null : Math.round(cobrar * 100),
  };
  exigir(p.cliente, 400, 'Falta el nombre del cliente.');
  [p.lat, p.lng] = lugar(b);
  return p;
}

const bodega = async (env) => JSON.parse((await env.DB.prepare("SELECT valor FROM ajustes WHERE clave='bodega'").first()).valor);

/** Vuelve a ordenar las rutas de un día y guarda cuántos kilómetros hace cada quien. */
async function recalcular(env, fecha) {
  const l = (await env.DB.prepare("SELECT id, franja, lat, lng, repartidor FROM pedidos WHERE fecha=? AND repartidor IS NOT NULL AND lat IS NOT NULL AND estado<>'cancelled' ORDER BY id").bind(fecha).all()).results;
  const hacer = [env.DB.prepare('DELETE FROM rutas WHERE fecha=?').bind(fecha)];
  if (l.length) {
    const { d, estimado } = await distancias(env, [await bodega(env), ...l]), orden = [];
    l.forEach((p, i) => { p.i = i + 1; });
    for (const r of new Set(l.map((p) => p.repartidor))) {
      const j = jornada(l.filter((p) => p.repartidor === r), d);
      j.orden.forEach((i, n) => orden.push([l[i - 1].id, n + 1]));
      hacer.push(env.DB.prepare('INSERT INTO rutas (fecha, repartidor, km, estimado) VALUES (?,?,?,?)').bind(fecha, r, j.km, estimado ? 1 : 0));
    }
    hacer.push(env.DB.prepare("UPDATE pedidos SET orden=(SELECT value->>'$[1]' FROM json_each(?1) WHERE value->>'$[0]'=pedidos.id) WHERE fecha=?2").bind(JSON.stringify(orden), fecha));
  }
  await env.DB.batch(hacer);
}

const enCaracas = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'America/Caracas' });
const masDias = (f, n) => new Date(Date.parse(f + 'T12:00Z') + n * 86400000).toISOString().slice(0, 10);
const juntos = (l) => ({ marca: l[0].m, documento: l.map((p) => p.doc).join('+').slice(0, 60) });

const ajuste = async (env, clave) => JSON.parse((await env.DB.prepare('SELECT valor FROM ajustes WHERE clave=?').bind(clave).first())?.valor || '{}');
const ajustar = (env, clave, v) => env.DB.prepare('INSERT INTO ajustes (clave, valor) VALUES (?,?) ON CONFLICT (clave) DO UPDATE SET valor=excluded.valor').bind(clave, JSON.stringify(v)).run();
const cuandoFue = (v) => enCaracas(v.creado || Date.now());

/** Los pedidos que ya guarda el servidor de datos. Si no contesta, los viajes entran igual y se les busca dueño en la próxima. */
async function pedidosGold(env) {
  try { return await (env.DATOS_URL ? (await fetch(env.DATOS_URL)).json() : env.DATOS.pedidos()); } catch (e) { console.error('pedidos de POS Gold: ' + e.message); return []; }
}

/** Las entregas de la DI RUTA nueva, con la misma forma que las del panel viejo. */
async function viajesNuevos(env, desde, hasta) {
  try {
    if (!env.NUEVA_URL) return await env.NUEVA.viajes(desde, hasta);
    const r = await fetch(env.NUEVA_URL); if (!r.ok) throw new Error(r.status); return await r.json();
  } catch (e) { console.error('DI RUTA nueva: ' + e.message); throw new Falla(503, 'La DI RUTA nueva no respondió. Se intenta de nuevo en unos minutos.'); }
}

/** Deja esos pedidos de DI RUTA todos en Rutas, cada uno en su día. */
async function pasarViajes(env, lista) {
  const vs = lista.reverse(), ids = JSON.stringify(vs.map((v) => v.id));
  if (!vs.length) return 0;
  const suyos = vs.map(cuandoFue).sort();
  const [filas, gente, dichos, guardados] = (await env.DB.batch([
    env.DB.prepare('SELECT * FROM pedidos WHERE fecha BETWEEN ?1 AND ?2 OR viaje IS NOT NULL AND viaje IN (SELECT value FROM json_each(?3))').bind(suyos[0], suyos.at(-1), ids),
    env.DB.prepare('SELECT id, nombre FROM repartidores ORDER BY id'),
    env.DB.prepare('SELECT viaje, pedidos FROM diruta WHERE viaje IN (SELECT value FROM json_each(?))').bind(ids),
    env.DB.prepare('SELECT id, datos, gold FROM viajes WHERE id IN (SELECT value FROM json_each(?))').bind(ids),
  ])).map((x) => x.results);
  const copia = [];
  for (const v of vs) {
    v.guardado = guardados.find((x) => x.id === v.id);
    const { guardado, ...solo } = v, datos = JSON.stringify(solo);
    if (guardado?.datos !== datos) copia.push(env.DB.prepare('INSERT INTO viajes (id, creado, estado, datos) VALUES (?,?,?,?) ON CONFLICT (id) DO UPDATE SET creado=excluded.creado, estado=excluded.estado, datos=excluded.datos').bind(v.id, v.creado || Date.now(), v.estado, datos));
  }
  if (copia.length) await env.DB.batch(copia);
  const gold = vs.some((v) => !v.guardado?.gold) ? await pedidosGold(env) : [];
  const dias = new Set();
  let cambios = 0, fallas = 0;
  for (const v of vs) {
    try { if (await pasarUno(env, v, { filas, gente, dichos, gold, dias })) cambios++; } catch (e) { fallas++; console.error('viaje ' + v.id + ': ' + e.message); }
  }
  for (const f of dias) await recalcular(env, f);
  // Uno malo no frena a los demás, pero tampoco se calla.
  exigir(!fallas, 500, fallas === 1 ? 'Un pedido de DI RUTA no se pudo pasar.' : fallas + ' pedidos de DI RUTA no se pudieron pasar.');
  return cambios;
}

async function pasarUno(env, v, { filas, gente, dichos, gold, dias }) {
  const fecha = cuandoFue(v), dicho = dichos.find((x) => x.viaje === v.id);
  let p = filas.find((x) => x.viaje === v.id), suyos = null, q = { marca: '', documento: '' };
  // De quién es: lo que dijo una persona, lo que está escrito en la ficha o el nombre del cliente, en ese orden.
  if (dicho) q = juntos(suyos = JSON.parse(dicho.pedidos));
  else if (p?.documento) {
    suyos = JSON.parse(v.guardado?.gold || '[]');
    if (suyos.map((g) => g.doc).join('+') !== p.documento) suyos = p.documento.split('+').map((doc) => gold.find((g) => g.m === p.marca && g.doc === doc)).filter(Boolean);
  } else {
    const x = globalThis.Cruce.cruzar({ cliente: v.cliente, telefono: v.telefono, notas: v.notas, fin: v.entregado ? enCaracas(v.entregado) : '' }, gold);
    if (x.tipo === 'uno') q = juntos(suyos = x.pedidos);
    else if (x.tipo === 'varios' && x.pedidos.every((y) => y.m === x.pedidos[0].m)) q = { marca: x.pedidos[0].m, documento: '' };
  }
  const nota = suyos?.length ? JSON.stringify(suyos.map(({ m, doc, c, f, v: quien, $ }) => ({ m, doc, c, f, v: quien, $ }))) : null;
  if (nota !== (v.guardado?.gold ?? null)) await env.DB.prepare('UPDATE viajes SET gold=? WHERE id=?').bind(nota, v.id).run();
  // El mismo pedido pudo entrar antes desde Logística o a mano: se completa ese, no se repite.
  const libre = (x) => !x.viaje && x.fecha === fecha;
  p ||= (q.documento && filas.find((x) => libre(x) && x.marca === q.marca && x.documento === q.documento))
    || filas.find((x) => libre(x) && globalThis.Cruce.igual(x.cliente, v.cliente) === 2 && (x.lat == null || (Math.abs(x.lat - v.lat) < 0.001 && Math.abs(x.lng - v.lng) < 0.001)));
  // Asignado allá, manda DI RUTA. Sin asignar allá, se respeta lo que se decida aquí.
  const externo = v.estado !== 'pending' && ESTADOS.includes(v.estado) && (v.repartidor || v.estado === 'cancelled') ? 1 : 0;
  let quien = null, nuevo = false;
  if (externo && v.repartidor) {
    quien = gente.find((r) => acceso.limpio(r.nombre) === acceso.limpio(v.repartidor))?.id;
    if (!quien) {
      // Alguien que reparte en DI RUTA y no estaba aquí. Queda sin recibir pedidos del reparto automático.
      quien = (await env.DB.prepare("INSERT INTO repartidores (nombre, vehiculo, activo) VALUES (?, 'moto', 0) RETURNING id").bind(texto(v.repartidor, 40)).first()).id;
      gente.push({ id: quien, nombre: v.repartidor });
    }
  }
  if (!p) {
    const enPais = v.lat > 0.5 && v.lat < 13 && v.lng > -74 && v.lng < -59;
    p = await env.DB.prepare(`INSERT INTO pedidos (marca, documento, fecha, franja, cliente, telefono, direccion, notas, lat, lng, creado, viaje) VALUES ('','',?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING *`)
      .bind(fecha, v.franja === 'afternoon' ? 'afternoon' : 'morning', texto(v.cliente, 120) || 'Sin nombre', texto(v.telefono, 60), texto(v.direccion, 400), texto(v.notas, 500), enPais ? v.lat : null, enPais ? v.lng : null, Date.now(), v.id).first();
    if (!p) return false;
    filas.push(p); dias.add(p.fecha); nuevo = true;
  }
  const n = { viaje: v.id, externo, lat: p.lat ?? v.lat, lng: p.lng ?? v.lng, paquetes: p.paquetes ?? v.paquetes, kg: p.kg ?? v.kg, cobrar: p.cobrar ?? (v.cobrar ? Math.round(v.cobrar * 100) : null) };
  if (externo) Object.assign(n, { estado: v.estado, repartidor: quien, fijo: 1, asignado: p.asignado || Date.now(), recogido: v.recogido, entregado: v.entregado });
  else if (p.externo) Object.assign(n, { estado: 'pending', repartidor: null, fijo: 0, orden: null, asignado: null, recogido: null, entregado: null });
  if (q.marca && (dicho || !p.documento)) {
    const otro = q.documento && await env.DB.prepare('SELECT 1 FROM pedidos WHERE marca=? AND documento=? AND id<>?').bind(q.marca, q.documento, p.id).first();
    n.marca = q.marca; if (q.documento && !otro) n.documento = q.documento;
  }
  const k = Object.keys(n).filter((x) => n[x] !== p[x]);
  if (!k.length) return nuevo;
  if (k.some((x) => ['estado', 'repartidor', 'lat', 'lng'].includes(x))) dias.add(p.fecha);
  await env.DB.prepare(`UPDATE pedidos SET ${k.map((x) => x + '=?')} WHERE id=?`).bind(...k.map((x) => n[x]), p.id).run();
  Object.assign(p, n);
  return true;
}

/** Deja Rutas igual que DI RUTA. Una vez al día repasa todo desde el principio; el resto, los últimos días y lo que siga abierto. */
async function alCorriente(env, forzar) {
  const e = await ajuste(env, 'diruta'), ahora = Date.now(), hoy = enCaracas(ahora);
  if (!forzar && ahora - (e.intento || 0) < 50000) return 0;
  const viejo = (await env.DB.prepare("SELECT MIN(creado) c FROM viajes WHERE estado NOT IN ('delivered', 'cancelled')").first()).c;
  const todo = e.entera !== hoy, inicio = todo ? '2025-01-01' : [masDias(hoy, -10), masDias(enCaracas(viejo || ahora), -1)].sort()[0];
  // Son dos sistemas: si uno falla, el otro entra igual. Al viejo, con la clave rechazada, se le espera una hora: insistir podría bloquear al usuario allá.
  const aparte = !env.DIRUTA_ACCESO || (!forzar && e.espera > ahora);
  let cambios = 0, falla = null, espera = aparte ? e.espera || 0 : 0;
  for (const traer of aparte ? [viajesNuevos] : [viajes, viajesNuevos]) {
    try { cambios += await pasarViajes(env, await traer(env, inicio, masDias(hoy, 1))); } catch (x) {
      falla ||= x;
      if (traer === viajes && x.estado === 409) espera = ahora + 3600000;
    }
  }
  if (!falla && !(aparte && env.DIRUTA_ACCESO)) await ajustar(env, 'diruta', { cuando: ahora, intento: ahora, entera: hoy });
  else await ajustar(env, 'diruta', { ...e, intento: ahora, espera, error: !falla ? e.error : falla instanceof Falla ? falla.message : 'Algo falló al traer los pedidos.' });
  if (falla) throw falla;
  return cambios;
}
const deAlla = (p) => exigir(!p.externo, 409, 'Ese pedido lo maneja DI RUTA: cámbialo allá y aquí se actualiza solo.');

async function uno(env, id) {
  const p = await env.DB.prepare('SELECT * FROM pedidos WHERE id=?').bind(Number(id) || 0).first();
  exigir(p, 404, 'Ese pedido ya no existe.');
  return p;
}
const borrarComentario = (env, id) => env.DB.batch([env.DB.prepare('DELETE FROM fotos WHERE comentario=?').bind(id), env.DB.prepare('DELETE FROM comentarios WHERE id=?').bind(id)]);

// Lo que puede hacer cualquiera con acceso.
const TODOS = {
  'GET datos': async (env, u, q) => {
    const fecha = dia(q.get('fecha')), jefe = u.rol === 'jefe';
    const [pedidos, repartidores, libres, rutas, mes, atrasados, nuevos, personas] = (await env.DB.batch([
      env.DB.prepare('SELECT p.*, (SELECT COUNT(*) FROM comentarios c WHERE c.pedido=p.id) comentarios FROM pedidos p WHERE fecha=? ORDER BY repartidor IS NOT NULL, repartidor, orden, id').bind(fecha),
      env.DB.prepare('SELECT * FROM repartidores ORDER BY id'),
      env.DB.prepare('SELECT repartidor FROM libres WHERE fecha=?').bind(fecha),
      env.DB.prepare('SELECT repartidor, km, estimado FROM rutas WHERE fecha=?').bind(fecha),
      env.DB.prepare('SELECT repartidor, SUM(km) km, MAX(estimado) estimado FROM rutas WHERE fecha BETWEEN ? AND ? GROUP BY repartidor').bind(...rangoDelMes(fecha)),
      env.DB.prepare("SELECT id, documento, cliente, fecha FROM pedidos WHERE fecha<? AND estado NOT IN ('delivered', 'cancelled') ORDER BY fecha").bind(fecha),
      env.DB.prepare('SELECT COUNT(*) n FROM comentarios WHERE cuando>? AND por<>?').bind(u.visto, u.usuario),
      env.DB.prepare("SELECT p.usuario, p.nombre, (SELECT COUNT(*) FROM sesiones s WHERE s.usuario=p.usuario) dispositivos FROM personas p WHERE rol='comenta' ORDER BY nombre"),
    ])).map((x) => x.results);
    const comun = { yo: { nombre: u.nombre, jefe }, nuevos: nuevos[0].n };
    if (!jefe) {
      const ve = ['id', 'marca', 'documento', 'fecha', 'franja', 'cliente', 'direccion', 'estado', 'repartidor', 'orden', 'comentarios'];
      return { ...comun, pedidos: pedidos.map((p) => Object.fromEntries(ve.map((k) => [k, p[k]]))), repartidores: repartidores.map(({ id, nombre, vehiculo }) => ({ id, nombre, vehiculo })) };
    }
    return { ...comun, pedidos, repartidores, libres: libres.map((x) => x.repartidor), rutas, mes, atrasados, personas, bodega: await bodega(env) };
  },
  'GET comentarios': async (env, u, q) => {
    const id = q.get('pedido');
    const { results } = await env.DB.prepare(`SELECT c.*, p.documento, p.cliente, (SELECT json_group_array(f.id) FROM fotos f WHERE f.comentario=c.id) fotos FROM comentarios c LEFT JOIN pedidos p ON p.id=c.pedido
      WHERE ?1 IS NULL OR c.pedido=?1 ORDER BY c.id DESC LIMIT 200`).bind(id ? Number(id) : null).all();
    if (!id) await env.DB.prepare('UPDATE personas SET visto=? WHERE usuario=?').bind(Date.now(), u.usuario).run();
    return { comentarios: results.map(({ por, ...c }) => ({ ...c, fotos: JSON.parse(c.fotos), mio: por === u.usuario })) };
  },
  'GET foto': async (env, u, q) => {
    const f = await env.DB.prepare('SELECT datos FROM fotos WHERE id=?').bind(Number(q.get('id')) || 0).first();
    exigir(f, 404, 'Esa foto ya no existe.');
    return new Uint8Array(f.datos);
  },
  'POST comentar': async (env, u, q, b) => {
    const t = texto(b.texto, 2000), lista = Array.isArray(b.fotos) ? b.fotos : [];
    exigir(t || lista.length, 400, 'Escribe algo o adjunta una foto.');
    exigir(lista.length <= 4, 400, 'Máximo 4 fotos por comentario.');
    const fotos = lista.map((f) => {
      let x;
      try { x = u8(f); } catch { x = []; }
      // La pantalla convierte cualquier foto a JPEG antes de mandarla; aquí no entra otra cosa.
      exigir(x[0] === 0xff && x[1] === 0xd8 && x[2] === 0xff, 400, 'Esa foto no se pudo leer.');
      exigir(x.length <= 1500000, 413, 'Esa foto pesa demasiado.');
      return x;
    });
    const pedido = b.pedido ? (await uno(env, b.pedido)).id : null;
    const c = await env.DB.prepare('INSERT INTO comentarios (pedido, por, nombre, texto, cuando) VALUES (?,?,?,?,?) RETURNING id').bind(pedido, u.usuario, u.nombre, t, Date.now()).first();
    try {
      for (const x of fotos) await env.DB.prepare('INSERT INTO fotos (comentario, datos) VALUES (?,?)').bind(c.id, x).run();
    } catch (e) { await borrarComentario(env, c.id); throw e; }
    return { id: c.id };
  },
  'POST borrar-comentario': async (env, u, q, b) => {
    const id = Number(b.id) || 0, c = await env.DB.prepare('SELECT por FROM comentarios WHERE id=?').bind(id).first();
    exigir(c, 404, 'Ese comentario ya no existe.');
    exigir(u.rol === 'jefe' || c.por === u.usuario, 403, 'Solo puedes borrar los tuyos.');
    await borrarComentario(env, id);
    return { ok: true };
  },
};

const SUELTO = "estado='pending', repartidor=NULL, fijo=0, orden=NULL, asignado=NULL, recogido=NULL";
// Solo Juan Pablo.
const JEFE = {
  'GET mes': async (env, u, q) => {
    const mes = q.get('mes');
    exigir(/^\d{4}-(0[1-9]|1[0-2])$/.test(mes), 400, 'Elige un mes.');
    const [rutas, cuenta] = await env.DB.batch([
      env.DB.prepare('SELECT * FROM rutas WHERE fecha BETWEEN ? AND ? ORDER BY fecha DESC').bind(...rangoDelMes(mes)),
      env.DB.prepare("SELECT repartidor, COUNT(*) pedidos, SUM(estado='delivered') entregados FROM pedidos WHERE fecha BETWEEN ? AND ? AND repartidor IS NOT NULL AND estado<>'cancelled' GROUP BY repartidor").bind(...rangoDelMes(mes)),
    ]);
    return { rutas: rutas.results, cuenta: cuenta.results };
  },
  'GET diruta': async (env, u, q) => {
    const desde = dia(q.get('desde'));
    if (!env.DIRUTA_ACCESO) return { conectado: false };
    // El servidor ya los trae solo cada 5 minutos. Con la pantalla abierta, cada minuto.
    await alCorriente(env, !!q.get('forzar')).catch((e) => { if (!(e instanceof Falla)) console.error(e.stack); });
    const [vs, dichos, puestos, [cuenta]] = (await env.DB.batch([
      env.DB.prepare("SELECT datos, gold FROM viajes WHERE creado>=? OR estado NOT IN ('delivered', 'cancelled') ORDER BY creado DESC LIMIT 1000").bind(Date.parse(desde + 'T04:00Z')),
      env.DB.prepare('SELECT viaje, pedidos FROM diruta'),
      env.DB.prepare("SELECT viaje, marca, documento, fecha FROM pedidos WHERE viaje IS NOT NULL"),
      env.DB.prepare('SELECT COUNT(*) alla, SUM(id IN (SELECT viaje FROM pedidos WHERE viaje IS NOT NULL)) aqui FROM viajes'),
    ])).map((x) => x.results), e = await ajuste(env, 'diruta');
    const l = vs.map((x) => { const v = JSON.parse(x.datos); return { ...v, gold: JSON.parse(x.gold || 'null'), fecha: puestos.find((p) => p.viaje === v.id)?.fecha }; });
    return { conectado: true, viajes: l, puestos: puestos.filter((p) => p.documento), elegidos: Object.fromEntries(dichos.map((x) => [x.viaje, JSON.parse(x.pedidos)])), asesores: await ajuste(env, 'asesores'),
      cuenta: { alla: cuenta.alla, aqui: cuenta.aqui || 0, cuando: e.cuando || null, error: e.error || '' } };
  },
  'POST diruta-pasar': async (env, u, q, b) => ({ cambios: await alCorriente(env, !!b.forzar) }),
  // Cómo se llama cada código de asesor. Lo saben los paneles; se guarda para que se vea en cualquier aparato.
  'POST asesores': async (env, u, q, b) => {
    const a = await ajuste(env, 'asesores');
    for (const m of MARCAS) if (b[m] && typeof b[m] === 'object') a[m] = Object.fromEntries(Object.entries(b[m]).slice(0, 60).map(([k, v]) => [texto(k, 10), texto(v, 40)]));
    await ajustar(env, 'asesores', a);
    return { ok: true };
  },
  // Cuál pedido salió, dicho por una persona. Sin ninguno, vuelve a quedar por elegir.
  'POST diruta-elegir': async (env, u, q, b) => {
    const viaje = texto(b.viaje, 60), lista = Array.isArray(b.pedidos) ? b.pedidos.slice(0, 20) : [];
    exigir(viaje, 400, 'Falta el pedido de DI RUTA.');
    const l = lista.map((p) => { exigir(p && MARCAS.includes(p.m) && p.doc, 400, 'Elige el pedido.'); return { m: p.m, doc: texto(p.doc, 30), c: texto(p.c, 120), v: texto(p.v, 40), f: texto(p.f, 10) }; });
    if (l.length) await env.DB.prepare('INSERT INTO diruta (viaje, pedidos, cuando) VALUES (?,?,?) ON CONFLICT (viaje) DO UPDATE SET pedidos=excluded.pedidos, cuando=excluded.cuando').bind(viaje, JSON.stringify(l), Date.now()).run();
    else await env.DB.prepare('DELETE FROM diruta WHERE viaje=?').bind(viaje).run();
    await env.DB.prepare('UPDATE viajes SET gold=? WHERE id=?').bind(l.length ? JSON.stringify(l) : null, viaje).run();
    const x = l.length ? juntos(l) : { documento: '' };
    await env.DB.prepare('UPDATE OR IGNORE pedidos SET documento=?1, marca=COALESCE(?2, marca) WHERE viaje=?3').bind(x.documento, x.marca ?? null, viaje).run();
    return { ok: true };
  },
  // Para no traer dos veces el mismo pedido desde los paneles.
  'GET documentos': async (env) => ({ documentos: (await env.DB.prepare("SELECT marca || ':' || documento x FROM pedidos WHERE documento<>'' ORDER BY id DESC LIMIT 3000").all()).results.map((x) => x.x) }),
  'POST pedidos': async (env, u, q, b) => {
    exigir(Array.isArray(b.pedidos) && b.pedidos.length && b.pedidos.length <= 80, 400, 'Elige entre 1 y 80 pedidos.');
    const l = b.pedidos.map(pedidoLimpio);
    // Si a ese cliente ya se le ubicó antes con la misma dirección, se usa ese punto.
    const antes = (k) => `(SELECT ${k} FROM pedidos WHERE marca=?1 AND cliente=?5 AND direccion=?7 AND ?7<>'' AND lat IS NOT NULL ORDER BY id DESC LIMIT 1)`;
    const r = await env.DB.batch(l.map((p) => env.DB.prepare(`INSERT INTO pedidos (${CAMPOS}, creado) SELECT ?1,?2,?3,?4,?5,?6,?7,?8, COALESCE(?9, ${antes('lat')}), COALESCE(?10, ${antes('lng')}), ?11,?12,?13,?14,?15
      WHERE true ON CONFLICT DO NOTHING`).bind(...CAMPOS.map((k) => p[k]), Date.now())));
    const nuevos = r.reduce((a, x) => a + x.meta.changes, 0);
    exigir(nuevos || l.length > 1, 409, 'Ese pedido ya está en Rutas.');
    return { nuevos };
  },
  'POST editar': async (env, u, q, b) => {
    const antes = await uno(env, b.id), p = pedidoLimpio({ ...antes, cobrar: antes.cobrar == null ? null : antes.cobrar / 100, ...b });
    // Al cambiar de día vuelve a quedar sin asignar: ese día puede trabajar otra gente.
    const muda = p.fecha !== antes.fecha;
    exigir(!muda || !['delivered', 'cancelled'].includes(antes.estado), 409, 'Ese pedido ya se cerró: no se puede cambiar de día.');
    try {
      await env.DB.prepare(`UPDATE pedidos SET ${CAMPOS.map((k) => k + '=?')}${muda ? ', ' + SUELTO : ''} WHERE id=?`).bind(...CAMPOS.map((k) => p[k]), antes.id).run();
    } catch (e) { exigir(!/UNIQUE/.test(e.message), 409, 'Ya hay otro pedido con ese número.'); throw e; }
    for (const f of new Set([antes.fecha, p.fecha])) await recalcular(env, f);
    return { ok: true };
  },
  'POST mover': async (env, u, q, b) => {
    const fecha = dia(b.fecha), ids = JSON.stringify((Array.isArray(b.ids) ? b.ids : []).slice(0, 200).map(Number));
    const cuales = "id IN (SELECT value FROM json_each(?)) AND estado NOT IN ('delivered', 'cancelled')";
    const dias = (await env.DB.prepare('SELECT DISTINCT fecha FROM pedidos WHERE ' + cuales).bind(ids).all()).results.map((x) => x.fecha);
    await env.DB.prepare(`UPDATE pedidos SET fecha=?, ${SUELTO} WHERE ${cuales}`).bind(fecha, ids).run();
    for (const f of new Set([...dias, fecha])) await recalcular(env, f);
    return { ok: true };
  },
  'POST asignar': async (env, u, q, b) => {
    const p = await uno(env, b.id);
    deAlla(p);
    exigir(['pending', 'assigned', 'in_route'].includes(p.estado), 409, 'Ese pedido ya salió: no se puede cambiar de repartidor.');
    if (!b.repartidor) {
      await env.DB.prepare(`UPDATE pedidos SET ${SUELTO} WHERE id=?`).bind(p.id).run();
      await recalcular(env, p.fecha);
      return { aviso: '' };
    }
    const r = await env.DB.prepare('SELECT * FROM repartidores WHERE id=? AND activo=1').bind(Number(b.repartidor)).first();
    exigir(r, 404, 'Ese repartidor no está activo.');
    await env.DB.prepare("UPDATE pedidos SET repartidor=?, fijo=1, estado='assigned', asignado=? WHERE id=?").bind(r.id, Date.now(), p.id).run();
    await recalcular(env, p.fecha);
    return { aviso: cabe(p, r) ? '' : `Ojo: ese pedido es más de lo que lleva ${r.nombre}.` };
  },
  'POST estado': async (env, u, q, b) => {
    const p = await uno(env, b.id), ahora = Date.now(), paso = ESTADOS.indexOf(b.estado);
    deAlla(p);
    exigir(paso >= 0, 400, 'Elige el estado.');
    exigir(p.repartidor || paso === 0 || paso === 5, 409, 'Primero asígnale un repartidor.');
    exigir(!p.repartidor || paso !== 0, 409, 'Para dejarlo sin asignar, quítale el repartidor.');
    await env.DB.prepare('UPDATE pedidos SET estado=?, recogido=?, entregado=? WHERE id=?')
      .bind(b.estado, paso >= 3 && paso < 5 ? p.recogido || ahora : paso === 5 ? p.recogido : null, paso === 4 ? p.entregado || ahora : null, p.id).run();
    if ((p.estado === 'cancelled') !== (paso === 5)) await recalcular(env, p.fecha);
    return { ok: true };
  },
  'POST repartir': async (env, u, q, b) => {
    const fecha = dia(b.fecha);
    const [ps, rs, ms] = (await env.DB.batch([
      env.DB.prepare("SELECT * FROM pedidos WHERE fecha=? AND lat IS NOT NULL AND estado<>'cancelled' ORDER BY id").bind(fecha),
      env.DB.prepare('SELECT * FROM repartidores WHERE activo=1 AND id NOT IN (SELECT repartidor FROM libres WHERE fecha=?) ORDER BY id').bind(fecha),
      env.DB.prepare('SELECT repartidor, SUM(km) km FROM rutas WHERE fecha BETWEEN ? AND ? AND fecha<>? GROUP BY repartidor').bind(...rangoDelMes(fecha), fecha),
    ])).map((x) => x.results);
    exigir(rs.length, 409, 'Nadie trabaja ese día. Marca quién sí.');
    // Lo que ya salió o se asignó a mano se queda como está, y sus kilómetros cuentan.
    const libre = (p) => p.estado === 'pending' || (p.estado === 'assigned' && !p.fijo);
    exigir(ps.some(libre), 409, 'No hay pedidos ubicados por repartir.');
    exigir(ps.length <= 80, 409, 'Son más de 80 pedidos en un día. Pasa algunos a otro.');
    const { d } = await distancias(env, [await bodega(env), ...ps]);
    const r = repartir(ps.map((p, i) => ({ ...p, i: i + 1, repartidor: libre(p) ? null : p.repartidor })), rs.map((x) => ({ ...x, mes: ms.find((m) => m.repartidor === x.id)?.km || 0 })), d);
    const pone = [];
    for (const x of r.rutas) for (const i of x.orden) if (libre(ps[i - 1])) pone.push([ps[i - 1].id, x.id]);
    await env.DB.batch([
      env.DB.prepare(`UPDATE pedidos SET ${SUELTO} WHERE fecha=? AND estado='assigned' AND fijo=0`).bind(fecha),
      env.DB.prepare("UPDATE pedidos SET repartidor=(SELECT value->>'$[1]' FROM json_each(?1) WHERE value->>'$[0]'=pedidos.id), estado='assigned', asignado=?2 WHERE estado='pending' AND id IN (SELECT value->>'$[0]' FROM json_each(?1))").bind(JSON.stringify(pone), Date.now()),
    ]);
    await recalcular(env, fecha);
    return { asignados: pone.length, sin: r.sin.length };
  },
  'POST libre': async (env, u, q, b) => {
    await env.DB.prepare(b.libre ? 'INSERT OR IGNORE INTO libres (fecha, repartidor) VALUES (?,?)' : 'DELETE FROM libres WHERE fecha=? AND repartidor=?').bind(dia(b.fecha), Number(b.repartidor)).run();
    return { ok: true };
  },
  'POST repartidor': async (env, u, q, b) => {
    const v = [texto(b.nombre, 40), b.vehiculo, numero(b.kg, 99999), numero(b.paquetes, 9999), b.activo === false ? 0 : 1];
    exigir(v[0] && ['moto', 'camion'].includes(v[1]), 400, 'Falta el nombre o el vehículo.');
    if (b.id) await env.DB.prepare('UPDATE repartidores SET nombre=?, vehiculo=?, kg=?, paquetes=?, activo=? WHERE id=?').bind(...v, Number(b.id)).run();
    else await env.DB.prepare('INSERT INTO repartidores (nombre, vehiculo, kg, paquetes, activo) VALUES (?,?,?,?,?)').bind(...v).run();
    return { ok: true };
  },
  'POST bodega': async (env, u, q, b) => {
    const [lat, lng] = lugar(b), nombre = texto(b.nombre, 80), desde = dia(b.desde);
    exigir(lat != null && nombre, 400, 'Falta el nombre o el punto de la bodega.');
    await env.DB.prepare("UPDATE ajustes SET valor=? WHERE clave='bodega'").bind(JSON.stringify({ nombre, lat, lng })).run();
    // Los días pasados conservan sus kilómetros; de hoy en adelante cuentan desde la nueva.
    for (const { fecha } of (await env.DB.prepare('SELECT DISTINCT fecha FROM rutas WHERE fecha>=? LIMIT 31').bind(desde).all()).results) await recalcular(env, fecha);
    return { ok: true };
  },
  'POST acceso': async (env, u, q, b) => {
    const nombre = texto(b.nombre, 40), usuario = acceso.limpio(nombre);
    exigir(usuario, 400, 'Escribe el nombre.');
    const r = await env.DB.prepare("INSERT INTO personas (usuario, nombre, rol, visto) VALUES (?,?,'comenta',?) ON CONFLICT DO NOTHING").bind(usuario, nombre, Date.now()).run();
    exigir(r.meta.changes, 409, 'Ya hay alguien con ese nombre.');
    return acceso.invitar(env, usuario);
  },
  'POST enlace': async (env, u, q, b) => acceso.invitar(env, String(b.usuario)),
  'POST quitar': async (env, u, q, b) => {
    const usuario = String(b.usuario), r = await env.DB.prepare("DELETE FROM personas WHERE usuario=? AND rol='comenta'").bind(usuario).run();
    exigir(r.meta.changes, 404, 'Esa persona ya no tiene acceso.');
    await env.DB.prepare('DELETE FROM sesiones WHERE usuario=?').bind(usuario).run();
    return { ok: true };
  },
};

const ABIERTAS = { 'POST entrar': acceso.entrar, 'POST invitacion': acceso.verInvitacion, 'POST aceptar': acceso.aceptar };

async function atender(req, env) {
  const url = new URL(req.url), clave = req.method + ' ' + url.pathname.replace(/^\/api\//, '');
  const cuerpo = req.method === 'POST' ? await req.json().catch(() => null) || {} : {};
  if (Object.hasOwn(ABIERTAS, clave)) return ABIERTAS[clave](env, cuerpo);
  if (clave === 'POST salir') { await acceso.salir(env, req); return { ok: true }; }
  const u = await acceso.quien(env, req);
  if (Object.hasOwn(TODOS, clave)) return TODOS[clave](env, u, url.searchParams, cuerpo);
  exigir(Object.hasOwn(JEFE, clave), 404, 'No existe.');
  exigir(u.rol === 'jefe', 403, 'Eso solo lo puede hacer Juan Pablo.');
  return JEFE[clave](env, u, url.searchParams, cuerpo);
}

/** Puerta de Informes (Juan Pablo y Miller): cuántas entregas y de quién, entre dos fechas. Sin dirección pública. */
export class ParaInformes extends WorkerEntrypoint {
  entregas(marca, desde, hasta) { return entregas(this.env, marca, desde, hasta); }
}

export default {
  /** Cada 5 minutos, aunque nadie tenga Rutas abierto. */
  async scheduled(c, env) { await alCorriente(env); },
  async fetch(req, env) {
    const headers = {
      'access-control-allow-origin': env.ORIGEN, 'access-control-allow-headers': 'authorization,content-type',
      'access-control-allow-methods': 'GET,POST', 'access-control-max-age': '86400', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    try {
      const r = await atender(req, env);
      return r instanceof Uint8Array ? new Response(r, { headers: { ...headers, 'content-type': 'image/jpeg' } }) : Response.json(r, { headers });
    } catch (e) {
      if (!(e instanceof Falla)) console.error(e.stack);
      return Response.json({ error: e instanceof Falla ? e.message : 'Algo falló. Intenta de nuevo.' }, { status: e.estado || 500, headers });
    }
  },
};
