// Comprueba, sin internet y con datos inventados, que lo de Google se comporta igual aquí: node pruebas/probar.mjs
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { google, formatDate } from '../src/google.js';
import almacen from '../src/almacen.js';
import { catalogo } from '../src/catalogo.js';
import { pedidos as paraRutas } from '../src/pedidos.js';
import { informes } from '../src/informes.js';
import { oficina } from '../src/oficina.js';
import aura from '../marcas/aura.js';
import italiana from '../marcas/italiana.js';
let n = 0, mal = 0;
const ok = (x, q) => { n++; if (!x) { mal++; console.log('MAL   ' + q); } else console.log('bien  ' + q); };
const sha = (s) => createHash('sha256').update(s).digest('hex');
const base = () => { const d = new DatabaseSync(':memory:'); return { exec: (q, ...a) => { const s = d.prepare(q); let r = []; a = a.map((x) => x instanceof ArrayBuffer ? new Uint8Array(x) : x); if (/^\s*SELECT/i.test(q)) r = s.all(...a); else s.run(...a); return { toArray: () => r }; } }; };

const f = new Date('2026-12-21T03:05:09Z');
ok(formatDate(f, 'America/Caracas', 'yyyy-MM-dd HH:mm:ss') === '2026-12-20 23:05:09', 'la fecha es la de Venezuela');
ok(formatDate(f, 'America/Caracas', 'dd/MM/yyyy hh:mm a') === '20/12/2026 11:05 PM' && formatDate(new Date('2026-12-21T04:00:00Z'), 'America/Caracas', 'h:mm a') === '12:00 AM', 'la hora con a. m. y p. m.');
const g = google(base()), U = g.Utilities, c = g.CacheService.getScriptCache(), p = g.PropertiesService.getScriptProperties();
ok(U.computeDigest('sha256', 'hola').map((x) => ((x + 256) % 256).toString(16).padStart(2, '0')).join('') === sha('hola'), 'la huella es la misma que en Google');
ok(U.base64Decode('/9g=')[0] === -1 && U.base64Encode(U.newBlob(U.base64Decode('/9gA')).getBytes()) === '/9gA', 'las fotos conservan sus bytes');
ok(U.ungzip(U.newBlob(U.base64Decode(U.base64Encode(U.gzip(U.newBlob('José ñ')).getBytes())))).getDataAsString('UTF-8') === 'José ñ', 'comprime y descomprime');
c.put('a', 5, 60); c.put('b', 'x', -1); ok(c.get('a') === '5' && c.get('b') === null && Object.keys(c.getAll(['a', 'b', 'z'])).join() === 'a', 'la copia guardada vence');
p.setProperties({ x: 1, y: 'dos' }); p.deleteProperty('y'); ok(p.getProperty('x') === '1' && p.getProperty('y') === null && JSON.stringify(p.getProperties()) === '{"x":"1"}' && g.PropertiesService.getUserProperties().getProperty('x') === null, 'las propiedades, separadas por sitio');
const l1 = g.LockService.getScriptLock(), l2 = g.LockService.getScriptLock();
ok(await l1.tryLock(10) && !(await l2.tryLock(80)) && (l1.releaseLock(), await l2.tryLock(10)), 'el candado deja pasar de a uno'); l2.releaseLock();

// POS Gold inventado: contesta vacío y lleva la cuenta de lo que se le pide.
const ga = google(base()), GBX = almacen(ga.PropertiesService.getScriptProperties(), ga.CacheService.getScriptCache());
ok(GBX.nacer('uno', '{"m":3}') === 1 && GBX.nacer('uno', '{"m":4}') === 0 && GBX.nacer('dos', '{"m":3}') === -1 && GBX.nacer('dos', '{"m":4}') === 1, 'cada criatura es de una sola persona');
const r0 = GBX.rev('uno'); ok(GBX.guardar('uno', '{"m":3,"x":1}', 1) === 2 && GBX.guardar('uno', '{"m":3}', 1) === 0 && GBX.rev('uno') !== r0 && JSON.parse(GBX.todo().gb_uno).x === 1, 'dos cambios a la vez no se pisan');
const pedidos = []; let vence = false;
globalThis.fetch = async (u, o) => { u = String(u); pedidos.push([o.method, u.replace(/\?.*/, '').split('/').pop(), o.headers.Authorization || '']);
  if (u.includes('LoginJWTToken')) return Response.json({ Status: true, Token: 'jwt' + pedidos.length });
  if (vence) { vence = false; return new Response('"vencido"', { status: 401 }); }
  if (u.includes('FacturaApi/GetIndexData')) { const f = [{ Numero: 9, Fecha: '2026-12-20T00:00:00', Vendedor: u.includes('=112') ? 'LY' : 'RM', Tercero: 'CLIENTE INVENTADO', Total: 100, Terceroid: 5, estado: true }]; return Response.json({ Status: true, DatosFacturas: f, Facturas: f }); }
  if (u.includes('GetProduct_V6')) return Response.json({ Status: true, Total: 1, TotalRegistros: 1, total: 1, Datos: [{ Codigo: 'P1', Descripcion: 'INVENTADO', Categoria: 'DEAR BODY', Disponible: 5, Precio: 10, CategoriaId: 60 }] });
  if (u.includes('GetFormatoFactura?')) return Response.json({ Status: true, Base64: 'UERG' });
  return Response.json({ Status: true, Datos: [], Data: [], edades: [{ terceroid: 5, Tercero: 'INVENTADO', saldo: 10 }], DatosFacturas: [], Facturas: [], Cruces: [], DatosPedidos: [], Pedidos: [], Devoluciones: [], DatosDevolucion: [], Msj: '' }); };
for (const [m, crear, llaves] of [['aura', aura, { HH_PANEL: 'clave2', HH_EQUIPO: 'clave1' }], ['italiana', italiana, { HH: 'clave2' }]]) {
  const G = google(base(), { secretos: { POSGOLD_TOKEN_USER: 'u', POSGOLD_TOKEN_PASS: 'p' } }), x = crear({ ...G, GBX: Object.fromEntries(Object.keys(GBX).map((k) => [k, async (...a) => GBX[k](...a)])) });
  for (const k in llaves) G.PropertiesService.getScriptProperties().setProperty(k, sha(llaves[k]));
  const pide = (a, o) => { x.reiniciar(); return x.manejar({ t: 'clave2', a, ...o }); };
  ok((await x.manejar({ t: 'mala', a: 'ping' })).ok === false && (await x.manejar({ a: 'datos' })).ok === false, m + ': sin la llave no contesta');
  ok((await pide('ping')).ok, m + ': con la llave sí');
  const d = await pide('datos'); ok(d.ok && d.inv && d.panel, m + ': arma los datos del panel' + (d.error ? ' · ' + d.error : ''));
  const antes = pedidos.length; await pide('datos'); ok(pedidos.length === antes, m + ': la segunda vez sale de la copia guardada');
  for (const [a, o] of [['vivo', { u: 'juanpablo' }], ['tareas', { u: 'juanpablo', op: 'ver' }], ['uso', { u: 'juanpablo' }], ['beast', { u: 'juanpablo' }], ['prod', {}], ['cuota', {}], ['ventas', { u: 'juanpablo', v: 'LY', m: '2026-12' }], ['desp', { u: 'juanpablo', op: 'ver' }]].concat(m === 'aura' ? [['logi', { u: 'juanpablo', op: 'ver' }]] : [['inv', {}], ['control', {}]])) {
    const r = await pide(a, o); const s = JSON.stringify(r); ok(r && !/is not|undefined|Promise|await|null \(/.test(r.error || ''), m + ' · ' + a + ': ' + s.slice(0, 90)); ok(!s.includes('{"it":{}') , m + ' · ' + a + ' no deja nada a medias'); }
  // Oficina 3D: cada quien ve los GangaBeast y los porcentajes de su marca.
  const ofi = async (u, t = 'clave2') => { x.reiniciar(); return oficina(m, { t, u }, (q) => x.manejar(q)); };
  const uno = m === 'aura' ? 'raul' : 'yerson', otro = m === 'aura' ? 'yerson' : 'raul', o1 = await ofi(uno), o2 = await ofi('misael'), o3 = await ofi('Lucía');
  ok(o1.ok && o1.todos.every((q) => 'pct' in q) && !o1.todos.some((q) => q.u === otro) && (m === 'aura') === o1.todos.some((q) => q.u === 'thomas'), m + ': en la oficina cada asesor ve su marca, con los porcentajes de todos' + (o1.error || ''));
  ok(o2.ok && o2.todos.every((q) => 'pct' in q) && !/"(v|meta|saldo)"/.test(JSON.stringify([o1, o2])), m + ': los supremos ven todos los porcentajes, sin montos');
  ok(o3.ok && o3.todos.some((q) => q.u === 'lucia' && 'pct' in q), m + ': Lucía entra a las dos marcas');
  ok(!(await ofi(uno, 'mala')).ok && !(await ofi(otro)).ok && !(await ofi('nadie')).ok, m + ': sin llave o de la otra marca, la oficina no contesta');
  const wix = async (u) => Response.json(u.includes('token') ? { access_token: 'x' } : { products: [{ name: 'Splash inventado', actualPriceRange: { minValue: { amount: '4.50' } }, inventory: { availabilityStatus: 'IN_STOCK' } }] });
  const cat = await catalogo(m, G, wix), cae = await catalogo(m, G, async () => { throw new Error('sin red'); });
  ok(cat.productos.length === d.inv.productos.length && cat.productos.every((x) => typeof x[2] === 'number' && x[3].length === (m === 'aura' ? 0 : 3)), m + ': la IA del CRM recibe productos y existencias' + (m === 'aura' ? ', sin los precios internos' : ' con sus tres precios'));
  ok(m === 'aura' ? cat.tienda[0].join() === 'Splash inventado,4.5,true' && cae.tienda.length === 1 : !cat.tienda.length, m + ': ' + (m === 'aura' ? 'los precios son los de la tienda, y si se cae usa la última copia' : 'no recibe nada de la tienda de AURA'));
  const C = G.CacheService.getScriptCache(), vacia = paraRutas(m, google(base()));
  C.put('lg_lista', JSON.stringify({ t: 1, L: [{ d: 'OPMM - 0012', c: 'INVENTADO', f: '2026-12-20', e: 'Facturado', v: 'RR', $: 9 }] }), 60); C.put('ds_fac', JSON.stringify([[1, 135, 12, 'OPLC - 12', '2026-12-20', 'INVENTADO', '', 'LC', 9, 'Facturado']]), 60);
  ok(!vacia.length && JSON.stringify(paraRutas(m, G)) === JSON.stringify([{ m, doc: m === 'aura' ? 'OPMM-12' : 'OPLC-12', c: 'INVENTADO', f: '2026-12-20', e: 'FACTURADO', v: m === 'aura' ? 'RR' : 'LC', $: 9 }]), m + ': Rutas recibe los pedidos guardados');
  // Informes, con una copia guardada como la guarda cada marca y el detalle de productos por nota.
  const gi = google(base()), ci = gi.CacheService.getScriptCache(), ui = gi.PropertiesService.getUserProperties(), Z = (o) => gi.Utilities.base64Encode(gi.Utilities.gzip(gi.Utilities.newBlob(JSON.stringify(o), 'application/json')).getBytes());
  const nota = (num, dia, v, $) => [dia, num, v, 'INVENTADO', 'CARACAS', $, 'V-12345678', 40];
  const pan = { hoy: '2026-12-20', actualizado: 'x', meta_mes: 500, asesores: { RR: 'Raúl' }, notas: [nota(1, '2026-12-01', 'RR', 100)], dev: [['2026-12-19', 1, 10, 'INVENTADO'], ['2026-12-19', 77, 5, 'OTRO']], cartera: [{ c: 'INVENTADO', nit: 'V-12345678', tel: '0414-1234567', tid: 5, s: 40, v: 10, dias: 35, ven: 'RR' }], saf: [{ s: 7, tel: '0414-1234567' }], anio: { hasta: '2026-07-01', m: {}, de: { 77: 'RM' } } };
  const inv = { productos: [['P1', 'SPLASH', 'EBC', 5, 0, 2, 1, 1, 1]] };
  if (m === 'aura') ci.putAll({ panel: Z(pan), inv: Z(inv) }, 60); else { const s = Z({ inv, panel: pan }); ci.putAll({ d_n: '2', d0: s.slice(0, 90), d1: s.slice(90) }, 60); }
  ci.put('vivo', Z({ hoy: '2026-12-20', hora: '10:00', notas: [nota(1, '2026-12-01', 'RR', 100), nota(2, '2026-12-20', 'RR', 60)] }), 60);
  for (const [k, o] of [['pz_c_', [['P1', 'SPLASH', 'UND', 'CUIDADO', 'EBC', '-']]], ['pz_m_2026-12_', { 1: [[0, 3, 10000]], 999: [[0, 50, 900000]] }]]) ui.setProperties({ [k + '0']: Z(o), [k + 'n']: '1' });
  const inf = informes(m, gi, '2026-12-01', '2026-12-31'), it = JSON.stringify(inf);
  ok(inf.notas.length === 2 && inf.notas[1][5] === 60 && inf.meta === 500 && inf.desde === '2026-07-01' && inf.favor === 7 && inf.dev.map((d) => d[4]).join() === 'RR,RM' && inf.cartera[0].v === 10 && inf.existencias[0].join() === 'SPLASH,EBC,7', m + ': Informes recibe las ventas con lo de hoy, la cartera y las existencias');
  ok(inf.vendido.notas === 2 && inf.vendido.con === 1 && inf.vendido.lista.length === 1 && inf.vendido.lista[0].slice(4).join() === '3,100', m + ': Informes cuenta solo los productos de sus propias notas');
  ok(!/0414|12345678|"nit"|"tel"/.test(it), m + ': Informes no recibe cédulas ni teléfonos');
  ok(informes(m, google(base()), '2026-12-01', '2026-12-31') === null, m + ': sin copia guardada, Informes no inventa ceros');
  const w = []; const cw = console.warn, ce = console.error; console.warn = console.error = (...a) => w.push(a.join(' '));
  for (const [t] of x.tareas.filter((t) => t[0] !== 'concLeer')) await x[t](); console.warn = cw; console.error = ce;
  ok(!w.some((z) => /TypeError|ReferenceError|is not/.test(z)), m + ': las tareas automáticas corren' + (w.length ? ' · ' + w.join(' / ').slice(0, 300) : ''));
}
// Cartera de Italiana con notas viejas NE y FIT: una de cada tipo, con el mismo número que una IT, y un cliente que solo debe una FIT.
{
  const comun = globalThis.fetch, cruce = (t, n, s, o) => ({ crucetipo: t, crucenumero: n, saldo: s, valor_origen: s + 20, abonos: 20, fecha: '2025-10-10T00:00:00', fechav: '2025-10-17T00:00:00', dias_v: -400, dias_doc: 407, tercero_desc: 'UNO INVENTADO', tercero_nit: '111', vendedor_descrip: 'X', ...o });
  let cruces = 0, cae = false, extra = 0;
  globalThis.fetch = async (u, o) => { const q = String(u), p = new URL(q).searchParams;
    if (q.includes('GetFacturaSaldo')) return Response.json({ Facturas: p.get('tipodocumentoid') === '112' ? [{ Numero: 7, Fecha: '2026-12-01T00:00:00', Saldo: 100, Total: 100, Tercero: 'UNO INVENTADO', TerceroNit: '111', Ciudad: 'CARACAS' }].filter(() => p.get('terceroid') !== '52') : [{ Numero: 7, Fecha: '2026-12-01T00:00:00', Saldo: 40, Tercero: 'TRES INVENTADO', TerceroNit: '333', Ciudad: '' }] });
    if (q.includes('EdadesApi/GetData?')) return Response.json({ edades: p.get('conceptoid') === '72' && p.get('vendedorid') === '25' ? [{ terceroid: 51, tercero_nit: '111', saldo: 175 + extra, vencido: 75 }, { terceroid: 52, tercero_nit: '222', saldo: 300, vencido: 300 }, { terceroid: 53, tercero_nit: '333', saldo: 40, vencido: 0 }] : [] });
    if (q.includes('GetDataTerceroCruce')) { cruces++; if (cae) return new Response('mal', { status: 500 }); return Response.json({ Cruces: p.get('terceroid') === '51' ? [cruce('IT', 7, 100, { fecha: '2026-12-01T00:00:00' }), cruce('NE', 7, 75 + extra), cruce('GV', 1, 9)] : [cruce('FIT', 8, 300, { tercero_desc: 'DOS INVENTADO', tercero_nit: '222' })] }); }
    if (q.includes('FacturaApi/GetIndexData')) return Response.json({ DatosFacturas: [{ Numero: 7, Fecha: '2026-12-01T00:00:00', Vendedor: 'LC', Tercero: 'UNO INVENTADO', Total: 100, Terceroid: 51, Estado: true }] });
    return comun(u, o); };
  const G = google(base(), { secretos: { POSGOLD_TOKEN_USER: 'u', POSGOLD_TOKEN_PASS: 'p' } }), x = italiana({ ...G, GBX: Object.fromEntries(Object.keys(GBX).map((k) => [k, async (...a) => GBX[k](...a)])) });
  G.PropertiesService.getScriptProperties().setProperty('HH', sha('clave2'));
  const C = G.CacheService.getScriptCache(), pide = (a, o) => { x.reiniciar(); return x.manejar({ t: 'clave2', a, ...o }); };
  const otra = async () => { for (const k of ['t', 'd_n', 'datos_f']) C.remove(k); return (await pide('datos')).panel?.cartera; }, de = (c, nit) => (c || []).find((q) => q.nit === nit) || {};
  const c1 = (await pide('datos')).panel.cartera;
  ok(c1.length === 2 && de(c1, '111').s === 175 && de(c1, '222').s === 300 && de(c1, '222').ven === 'LC' && !de(c1, '333').s, 'cartera de Italiana: suma las notas NE y FIT, y no toca al cliente que solo debe a AURA');
  ok(de(c1, '111').v === 75 && de(c1, '111').r[4] === 75, 'cartera de Italiana: lo vencido cae primero en la nota vieja');
  const n1 = cruces, c2 = await otra(); ok(n1 === 2 && cruces === 2 && de(c2, '111').s === 175, 'NE y FIT: mientras el saldo no cambie no se vuelve a preguntar');
  extra = -25; const c3 = await otra(); ok(cruces === 3 && de(c3, '111').s === 150, 'NE y FIT: si abonan, baja el saldo');
  extra = -50; cae = true; const w = console.warn; console.warn = () => {}; const c4 = await otra(); console.warn = w; cae = false;
  ok(de(c4, '111').s === 150 && de(c4, '222').s === 300, 'NE y FIT: si POS Gold falla quedan las de antes, nunca una cartera sin ellas');
  extra = 0; const e = await pide('estado', { tid: 51 }), h = await pide('estado', { tid: 51, h: 1 });
  ok(e.ok && e.tot.s === 175 && e.notas.map((q) => (q.p || 'IT') + q.n).join() === 'NE7,IT7' && !e.notas.some((q) => q.n === 1), 'estado de cuenta: sale la NE con su código junto a la IT del mismo número' + (e.error || ''));
  ok(h.hist.some((q) => q.p === 'NE' && q.s === 75 && q.ab === 20), 'historial: también trae la NE' + (h.error || ''));
  globalThis.fetch = comun;
}
ok(pedidos.some((q) => q[0] === 'POST' && q[1] === 'LoginJWTToken') && pedidos.every((q) => q[0] === 'GET' || q[1] === 'LoginJWTToken'), 'solo consulta: nada se crea ni se cambia en POS Gold');
console.log(n - mal + ' de ' + n + ' bien'); process.exit(mal ? 1 : 0);
