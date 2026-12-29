// Prueba Rutas completo en local con datos inventados.
//   node pruebas/probar.mjs          corre todo y termina
//   node pruebas/probar.mjs --dejar  deja el servidor encendido para ver la pantalla
import { createHash, createCipheriv, pbkdf2Sync, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { spawn, execSync } from 'node:child_process';
import { writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { vuelta, repartir, cabe } from '../src/reparto.js';
import '../../rutas/cruce.js';

const aqui = fileURLToPath(new URL('..', import.meta.url)), dejar = process.argv.includes('--dejar');
const S = 'http://127.0.0.1:8797', W = process.env.WRANGLER || 'npx --yes wrangler@4.176.0';
let fallas = 0, hechas = 0;
const ok = (c, t) => { hechas++; if (!c) fallas++; console.log((c ? 'bien  ' : 'FALLA ') + t); };

/* ---------- el reparto, solo ---------- */
const plano = (l) => l.map(([x, y]) => l.map(([a, b]) => Math.hypot(a - x, b - y)));
{
  const v = vuelta([1, 2, 3, 4], plano([[0, 0], [10, 0], [0, 10], [10, 10], [5, 0]]));
  ok(Math.abs(v.km - 40) < 1e-6, 'encuentra la vuelta más corta');
  const motos = [{ id: 1, vehiculo: 'moto', kg: 20, paquetes: 5, mes: 0 }, { id: 2, vehiculo: 'moto', kg: 20, paquetes: 5, mes: 0 }, { id: 3, vehiculo: 'camion', kg: null, paquetes: null, mes: 0 }];
  ok(!cabe({ vehiculo: '', kg: 25 }, motos[0]) && cabe({ vehiculo: '', kg: 25 }, motos[2]) && !cabe({ vehiculo: 'camion' }, motos[0]) && !cabe({ vehiculo: 'moto' }, motos[2]), 'lo pesado va en camión');
  // Un mes de 24 días al azar (siempre el mismo azar): el mes tiene que cerrar parejo.
  let s = 7; const azar = () => (s = s * 16807 % 2147483647) / 2147483647;
  let peor = 0, lento = 0;
  for (let dd = 0; dd < 24; dd++) {
    const n = 6 + Math.floor(azar() * 14), d = plano([[0, 0], ...Array.from({ length: n }, () => [azar() * 24 - 8, azar() * 16 - 8])]);
    const ps = Array.from({ length: n }, (_, i) => ({ i: i + 1, franja: azar() < 0.5 ? 'morning' : 'afternoon', kg: azar() * 26, paquetes: 1, vehiculo: '' }));
    const t = performance.now(), r = repartir(ps, motos, d); lento = Math.max(lento, performance.now() - t);
    ok(r.rutas.flatMap((x) => x.orden).length === n && !r.sin.length && r.rutas.every((x) => x.orden.every((i) => cabe(ps[i - 1], motos.find((m) => m.id === x.id)))), `día ${dd + 1}: reparte los ${n} pedidos y ninguno se pasa de peso`);
    const k = r.rutas.map((x) => x.km); peor = Math.max(peor, Math.max(...k) - Math.min(...k));
    r.rutas.forEach((x) => { motos.find((m) => m.id === x.id).mes += x.km; });
  }
  const m = motos.map((x) => x.mes), sep = Math.max(...m) - Math.min(...m);
  console.log(`      mes: ${m.map((x) => x.toFixed(1)).join(' / ')} km, separación ${sep.toFixed(1)}; peor día ${peor.toFixed(1)}; más lento ${lento.toFixed(0)} ms`);
  ok(sep / Math.max(...m) < 0.03, 'el mes cierra con menos de 3 % de diferencia');
  const fijo = repartir([{ i: 1, franja: 'morning', vehiculo: '', repartidor: 1 }, { i: 2, franja: 'morning', vehiculo: '' }], motos.map((x) => ({ ...x, mes: 0 })), plano([[0, 0], [5, 0], [0, 5]]));
  ok(fijo.rutas[0].orden.join() === '1', 'lo asignado a mano no se mueve');
  const mas = Array.from({ length: 80 }, (_, i) => ({ i: i + 1, franja: i % 2 ? 'morning' : 'afternoon', vehiculo: '' })), t = performance.now();
  repartir(mas, motos, plano([[0, 0], ...mas.map(() => [azar() * 20, azar() * 20])]));
  console.log(`      80 pedidos: ${(performance.now() - t).toFixed(0)} ms`);
  ok(performance.now() - t < 15000, 'aguanta 80 pedidos en un día');
}

/* ---------- de quién es cada pedido de DI RUTA ---------- */
{
  const g = (m, doc, c, o = {}) => ({ m, doc, c, f: '2026-12-20', e: 'FACTURADO', ...o }), { cruzar, igual } = globalThis.Cruce;
  const l = [g('aura', 'OPRD-1', 'LUCÍA PRUEBA'), g('italiana', 'OPYP-2', 'Tomás Ficticio Ejemplo'), g('italiana', 'OPLC-3', 'IMPORTADORA INVENTADA, C.A.'), g('italiana', 'OPLC-4', 'Importadora Inventada C.A'), g('italiana', 'OPLC-5', 'IMPORTADORA INVENTADA, C.A.', { e: 'ANULADO' }),
    g('aura', 'OPMM-6', 'Rosa Muestra Uno', { tel: '0414-111.22.33' }), g('italiana', 'OPLY-7', 'Rosa Muestra Dos', { tel: '58 424 9998877' }), g('aura', 'OPLO-8', 'Daniela Modelo')];
  const sale = (cliente, o) => { const r = cruzar({ cliente, telefono: '', notas: '', fin: '', ...o }, l); return r.tipo + ':' + r.pedidos.map((p) => p.doc).join(); };
  ok(sale('Lucia prueba') === 'uno:OPRD-1' && sale('tomas ficticio') === 'uno:OPYP-2', 'encuentra al cliente sin acentos, en minúsculas y con el nombre incompleto');
  ok(sale('Inventada') === 'varios:OPLC-3,OPLC-4', 'si tiene varios los junta, sin el anulado');
  ok(sale('Inventada', { notas: 'Local 2. oplc - 004' }) === 'uno:OPLC-4', 'si el número está escrito en las indicaciones, ese es');
  ok(sale('Rosa Muestra') === 'parecido:OPMM-6,OPLY-7' && sale('Rosa Muestra', { telefono: '+584249998877' }) === 'uno:OPLY-7', 'dos nombres parecidos los desempata el teléfono');
  ok(sale('Daniel Modelo') === 'parecido:OPLO-8' && sale('Tomás') === 'parecido:OPYP-2', 'si solo se parece, pregunta en vez de adivinar');
  ok(sale('Pedro Muestra') === 'nada:' && sale('') === 'nada:' && !igual('Inversiones Uno Real', 'Inversiones Otra Cosa'), 'un apellido o una palabra común no bastan');
  ok(sale('Lucia Prueba', { fin: '2026-12-19' }) === 'nada:', 'no asocia un pedido hecho después de la entrega');
}

/* ---------- servidor ---------- */
const mapa = { aura: {}, italiana: {} }, llaves = {}, panel = randomBytes(32), CONC = 'a'.repeat(64), DE_MILLER = 'b'.repeat(64);
for (const [u, clave] of [['juanpablo', 'clave-jp'], ['miller', 'clave-mi']]) {
  const sal = randomBytes(16), iv = randomBytes(12), k = pbkdf2Sync(clave, sal, 310000, 32, 'sha256'), c = createCipheriv('aes-256-gcm', k, iv);
  mapa.italiana[createHash('sha256').update('italiana-equipo:' + u).digest('hex')] = [sal.toString('base64'), Buffer.concat([iv, c.update(panel), c.final(), c.getAuthTag()]).toString('base64'), u];
  llaves[u] = { italiana: k.toString('base64') };
}
let mapaCaido = false, consultas = 0, ingresos = 0, sesion = '', goldCaido = false, deMas = 0, nuevaCaida = false, claveMala = false;
const GOLD = [], NUEVA = [];
// Un DI RUTA de mentira que responde como el de verdad.
const plana = (o) => { const a = [], pon = (v) => { if (v === null) return -5; const i = a.push(0) - 1; a[i] = v instanceof Date ? ['D', +v] : Array.isArray(v) ? v.map(pon) : typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => ['_' + pon(k), pon(x)])) : v; return i; }; pon(o); return JSON.stringify(a); };
const VIAJES = Array.from({ length: 53 }, (_, i) => ({ id: 'v' + i, status: 'picked_up', recipientName: 'Persona ' + i, recipientPhone: '0414', recipientPhone2: null, address: 'Calle', addressNotes: null, courier: i ? { name: 'Jesus' } : null, createdAt: new Date(1766300000000 + i), pickedUpAt: null, deliveredAt: null, declaredValueUsd: '99' }));
async function diruta(q, r) {
  const u = new URL(q.url, 'http://x'), da = (e, o, h = {}) => { r.writeHead(e, h); r.end(plana(o)); };
  if (u.pathname === '/login.data') {
    ingresos++; if (claveMala) return da(400, { data: { error: 'no' } });
    let t = ''; for await (const c of q) t += c;
    if (!t.includes('name="stringFormData"') || !t.includes('{"email":"sistema","password":"clave con espacio"}')) return da(400, { data: { error: 'no' } });
    sesion = 's' + ingresos; return da(202, { redirect: '/' }, { 'set-cookie': ['sesion=' + sesion + '; Path=/; HttpOnly'] });
  }
  if (!sesion || q.headers.cookie !== 'sesion=' + sesion) return da(202, { redirect: '/login' });
  const p = Number(u.searchParams.get('page'));
  da(200, { 'routes/org.admin.deliveries': { data: { deliveries: VIAJES.slice((p - 1) * 50, p * 50), count: VIAJES.length + deMas } } });
}
const falso = createServer((q, r) => {
  const pon = (e, x) => { r.writeHead(e, { 'access-control-allow-origin': '*', 'content-type': 'application/json' }); r.end(JSON.stringify(x)); };
  if (/^\/(login|org\/)/.test(q.url)) return diruta(q, r);
  if (q.url.startsWith('/llaves')) return pon(200, mapa);
  if (q.url.startsWith('/conc')) { const n = { [CONC]: 'Juan Pablo', [DE_MILLER]: 'Miller' }[(q.headers.authorization || '').slice(7)]; return n ? pon(200, { yo: { nombre: n } }) : pon(401, {}); }
  if (q.url.startsWith('/datos')) return goldCaido ? r.destroy() : pon(200, GOLD);
  if (q.url.startsWith('/nueva')) return nuevaCaida ? pon(500, {}) : pon(200, NUEVA);
  consultas++;
  if (mapaCaido) return pon(500, {});
  const l = q.url.split('/').pop().split('?')[0].split(';').map((x) => x.split(',').map(Number));
  pon(200, { code: 'Ok', distances: plano(l).map((f) => f.map((x) => Math.round(x * 170000))) });
}).listen(8798);
rmSync(aqui + '.wrangler', { recursive: true, force: true });
writeFileSync(aqui + '.dev.vars', `ORIGEN=${process.env.ORIGEN || 'http://localhost:8791'}\nLLAVES_URL=http://127.0.0.1:8798/llaves.json\nCONC_URL=http://127.0.0.1:8798/conc\nCALLES=http://127.0.0.1:8798\nDIRUTA=http://127.0.0.1:8798\nDATOS_URL=http://127.0.0.1:8798/datos\nNUEVA_URL=http://127.0.0.1:8798/nueva\nDIRUTA_ORG=org\nDIRUTA_ACCESO="sistema clave con espacio"\n`);
execSync(`${W} d1 migrations apply aurita-rutas --local`, { cwd: aqui, stdio: 'ignore', env: { ...process.env, CI: '1' } });
const srv = spawn(`${W} dev --port 8797 --ip 127.0.0.1 --test-scheduled`, { cwd: aqui, shell: true, stdio: 'ignore' });
const fin = (c) => { falso.close(); if (process.platform === 'win32') { try { execSync(`taskkill /pid ${srv.pid} /t /f`, { stdio: 'ignore' }); } catch {} } else srv.kill(); rmSync(aqui + '.dev.vars', { force: true }); process.exit(c); };
for (let i = 0; i < 120; i++) { try { await fetch(S); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
const api = async (ruta, llave, cuerpo) => {
  const r = await fetch(S + '/api/' + ruta, { method: cuerpo ? 'POST' : 'GET', headers: { ...(llave && { authorization: 'Bearer ' + llave }), 'content-type': 'application/json' }, body: cuerpo && JSON.stringify(cuerpo) });
  return { e: r.status, ...(await r.json()) };
};
const HOY = '2026-12-21', AYER = '2026-12-20';
const ZONAS = [[10.4961, -66.8836], [10.5068, -66.8511], [10.4746, -66.9395], [10.5101, -66.9187], [10.4805, -66.9036], [10.4696, -66.8054], [10.6012, -66.9331], [10.4312, -66.8702], [10.4967, -66.8262]];

try {
  ok((await api('datos?fecha=' + HOY)).e === 401, 'sin entrar no se ve nada');
  ok((await api('entrar', '', { usuario: 'miller', llaves: llaves.miller })).e === 401 && (await api('entrar', '', { conciliacion: DE_MILLER })).e === 401, 'Miller no entra: por ahora es solo de Juan Pablo');
  ok((await api('entrar', '', { usuario: 'juanpablo', llaves: llaves.miller })).e === 401, 'con la clave de otra persona no entra');
  ok((await api('entrar', '', { conciliacion: 'c'.repeat(64) })).e === 401, 'una sesión inventada no sirve');
  ok((await api('entrar', '', { usuario: 'Juan Pablo', llaves: llaves.juanpablo })).llave, 'Juan Pablo entra con su clave');
  const jp = (await api('entrar', '', { conciliacion: CONC })).llave;
  ok(jp, 'y con Conciliación abierta entra sin escribirla');

  let d = await api('datos?fecha=' + HOY, jp);
  ok(d.repartidores.map((r) => r.nombre + ':' + r.vehiculo).join() === 'Jesús:moto,Joshua:moto,Roibeth:camion', 'Jesús y Joshua en moto, Roibeth en camión');
  ok((await api('repartir', jp, { fecha: HOY })).e === 409, 'sin pedidos no reparte');
  const nuevo = (i, o = {}) => ({ marca: i % 2 ? 'aura' : 'italiana', documento: 'OPYP - ' + (100 + i), fecha: HOY, franja: i % 3 ? 'morning' : 'afternoon', cliente: 'Cliente ' + (i + 1), telefono: '0414 000 00' + i, direccion: 'Calle ' + i, paquetes: 1, kg: 3, cobrar: 50.5, lat: ZONAS[i][0], lng: ZONAS[i][1], ...o });
  ok((await api('pedidos', jp, { pedidos: ZONAS.map((_, i) => nuevo(i, i === 5 ? { kg: 60, paquetes: 12 } : {})) })).nuevos === 9, 'guarda nueve pedidos');
  ok((await api('pedidos', jp, { pedidos: [nuevo(0, { documento: 'opyp-100' })] })).e === 409, 'el mismo número no entra dos veces');
  ok((await api('pedidos', jp, { pedidos: [nuevo(0, { documento: 'X-1', lat: -66.9, lng: 10.5 })] })).e === 400, 'rechaza un punto al revés');
  ok((await api('pedidos', jp, { pedidos: [nuevo(0, { documento: 'X-2', fecha: '2026-02-31' })] })).e === 400, 'rechaza un día que no existe');
  await api('pedidos', jp, { pedidos: [nuevo(2, { documento: 'SIN-1', lat: null, lng: null, direccion: 'Otra parte' }), nuevo(2, { documento: 'CON-1', lat: null, lng: null })] });
  d = await api('datos?fecha=' + HOY, jp);
  const por = (doc) => d.pedidos.find((p) => p.documento === doc);
  ok(por('SIN-1').lat === null && por('CON-1').lat === ZONAS[2][0], 'a un cliente ya ubicado no hay que ubicarlo otra vez');

  let r = await api('repartir', jp, { fecha: HOY });
  d = await api('datos?fecha=' + HOY, jp);
  ok(r.asignados === 10 && r.sin === 0 && por('SIN-1').estado === 'pending', 'reparte los ubicados y deja aparte el que falta ubicar');
  ok(d.repartidores.find((x) => x.id === por('OPYP-105').repartidor).nombre === 'Roibeth', 'el de 60 kg le toca al camión');
  ok(d.rutas.length === 3 && d.rutas.every((x) => x.km > 0 && !x.estimado), 'los tres tienen kilómetros por calle');
  console.log('      hoy: ' + d.rutas.map((x) => x.km.toFixed(1)).join(' / ') + ' km');
  const antes = consultas; await api('repartir', jp, { fecha: HOY });
  ok(consultas === antes, 'no vuelve a preguntar distancias que ya sabe');

  const uno = por('OPYP-101'), otro = d.repartidores.find((x) => x.id !== uno.repartidor && x.vehiculo === 'moto').id;
  await api('asignar', jp, { id: uno.id, repartidor: otro }); await api('repartir', jp, { fecha: HOY }); d = await api('datos?fecha=' + HOY, jp);
  ok(por('OPYP-101').repartidor === otro && por('OPYP-101').fijo === 1, 'lo que él asigna a mano no lo mueve el reparto');
  ok((await api('asignar', jp, { id: por('OPYP-105').id, repartidor: 1 })).aviso.includes('Jesús'), 'avisa si le pone a una moto algo pesado');
  await api('asignar', jp, { id: por('OPYP-105').id, repartidor: 3 });
  ok((await api('estado', jp, { id: por('SIN-1').id, estado: 'delivered' })).e === 409, 'no se entrega algo sin repartidor');
  await api('estado', jp, { id: uno.id, estado: 'picked_up' });
  ok((await api('asignar', jp, { id: uno.id, repartidor: 3 })).e === 409, 'lo que ya va en camino no cambia de repartidor');
  await api('estado', jp, { id: uno.id, estado: 'delivered' }); d = await api('datos?fecha=' + HOY, jp);
  ok(por('OPYP-101').entregado && por('OPYP-101').recogido, 'guarda la hora de recogida y de entrega');
  const km0 = d.rutas.reduce((a, x) => a + x.km, 0); await api('estado', jp, { id: por('OPYP-106').id, estado: 'cancelled' }); d = await api('datos?fecha=' + HOY, jp);
  ok(d.rutas.reduce((a, x) => a + x.km, 0) < km0, 'un cancelado deja de sumar kilómetros');

  await api('libre', jp, { fecha: '2026-12-22', repartidor: 1, libre: true });
  await api('pedidos', jp, { pedidos: [0, 1, 2, 3].map((i) => nuevo(i, { documento: 'M-' + i, fecha: '2026-12-22' })) });
  await api('repartir', jp, { fecha: '2026-12-22' });
  const m = await api('datos?fecha=2026-12-22', jp);
  ok(m.pedidos.every((p) => p.repartidor !== 1), 'quien está libre ese día no recibe pedidos');
  ok(Math.abs(m.mes.find((x) => x.repartidor === 2).km - m.rutas.find((x) => x.repartidor === 2).km - d.rutas.find((x) => x.repartidor === 2).km) < 1e-6, 'el mes suma los días');
  await api('mover', jp, { ids: [m.pedidos[0].id], fecha: HOY });
  ok((await api('datos?fecha=' + HOY, jp)).pedidos.find((p) => p.id === m.pedidos[0].id).repartidor === null, 'al pasarlo de día queda sin asignar');
  ok(new Set((await api('mes?mes=2026-12', jp)).rutas.map((x) => x.fecha)).size === 2, 'el mes trae cada día');
  mapaCaido = true;
  await api('pedidos', jp, { pedidos: [nuevo(8, { documento: 'E-1', fecha: AYER, lat: 10.45, lng: -66.9 })] }); await api('repartir', jp, { fecha: AYER });
  ok((await api('datos?fecha=' + AYER, jp)).rutas[0].estimado === 1, 'si el mapa se cae, estima y lo dice');
  mapaCaido = false;
  ok((await api('datos?fecha=' + HOY, jp)).atrasados.length === 1, 'avisa de lo que quedó sin entregar');

  /* ---------- DI RUTA ---------- */
  const di = () => api('diruta?forzar=1&desde=2026-12-14', jp);
  let dr = await di();
  ok(dr.conectado && dr.viajes.length === 53 && ingresos === 1 && dr.viajes.some((x) => x.repartidor === 'Jesus'), 'entra a DI RUTA y trae todas las páginas');
  ok(dr.cuenta.alla === 53 && dr.cuenta.aqui === 53 && !dr.cuenta.error && dr.viajes.every((x) => x.fecha), 'los 53 quedan en Rutas y lo dice');
  deMas = 1; dr = await di(); ok(/54/.test(dr.cuenta.error) && dr.viajes.length === 53, 'si DI RUTA entrega la lista incompleta, avisa y muestra lo guardado'); deMas = 0;
  ok(!(await di()).cuenta.error, 'y al completarse quita el aviso');
  await di(); ok(ingresos === 1, 'no vuelve a entrar si la sesión sigue abierta');
  sesion = 'vencida'; dr = await di(); ok(dr.viajes?.length === 53 && ingresos === 2, 'si la sesión venció, entra otra vez');
  await api('diruta-elegir', jp, { viaje: 'v1', pedidos: [{ m: 'italiana', doc: 'OPLC-3', c: 'Inventada', v: 'Luis', f: HOY }] });
  ok((await di()).elegidos.v1[0].doc === 'OPLC-3', 'guarda cuál pedido salió');
  await api('diruta-elegir', jp, { viaje: 'v1', pedidos: [] });
  ok(!(await di()).elegidos.v1 && (await api('diruta-elegir', jp, { viaje: 'v1', pedidos: [{ m: 'otra', doc: 'X' }] })).e === 400, 'y se puede cambiar');

  // Los viajes entran solos en su día y se quedan al corriente.
  VIAJES.length = 0;
  const viaje = (id, o) => ({ id, status: 'picked_up', recipientName: 'Viaje ' + id, recipientPhone: '', recipientPhone2: null, address: 'Calle', addressNotes: null, timeSlot: 'morning', latitude: 10.5, longitude: -66.85, courier: { name: 'Jesus' }, createdAt: new Date('2026-12-19T13:00Z'), pickedUpAt: new Date('2026-12-19T13:05Z'), deliveredAt: null, ...o });
  VIAJES.push(viaje('a', { recipientName: 'Andrés Viajero' }), viaje('b', { recipientName: 'Inventada', latitude: 10.47, longitude: -66.8 }), viaje('c', { status: 'pending', courier: null, pickedUpAt: null }), viaje('d', { courier: { name: 'Otro' }, status: 'delivered', deliveredAt: new Date('2026-12-19T15:00Z') }), viaje('e', { createdAt: new Date('2026-12-18T13:00Z') }));
  await api('pedidos', jp, { pedidos: [{ marca: 'italiana', documento: '', fecha: '2026-12-19', cliente: 'IMPORTADORA INVENTADA, C.A.', lat: null, lng: null }] });
  const pasar = () => api('diruta-pasar', jp, { forzar: true }), ver = async () => { const x = await api('datos?fecha=2026-12-19', jp); return { ...x, v: Object.fromEntries(x.pedidos.map((p) => [p.viaje, p])) }; };
  await pasar(); let z = await ver();
  ok(z.pedidos.length === 4 && (await api('datos?fecha=2026-12-18', jp)).pedidos.some((x) => x.viaje === 'e') && z.v.b.cliente.startsWith('IMPORTADORA') && z.v.b.lat === 10.47, 'cada viaje entra en su día, sin repetir el que ya estaba');
  ok(z.v.a.repartidor === 1 && z.v.a.estado === 'picked_up' && z.v.a.recogido === Date.parse('2026-12-19T13:05Z') && z.rutas.some((x) => x.repartidor === 1 && x.km > 0), 'con su repartidor, su hora real y su ruta');
  ok(z.repartidores.some((x) => x.nombre === 'Otro' && !x.activo) && z.v.c.repartidor === null, 'quien no estaba en Equipo se agrega sin entrar al reparto');
  ok((await pasar()).cambios === 0, 'si nada cambió, no toca nada');
  ok((await api('estado', jp, { id: z.v.a.id, estado: 'delivered' })).e === 409 && (await api('asignar', jp, { id: z.v.a.id, repartidor: 2 })).e === 409, 'lo que maneja DI RUTA no se cambia aquí');
  await api('asignar', jp, { id: z.v.c.id, repartidor: 2 }); await pasar();
  ok((await ver()).v.c.repartidor === 2, 'lo que DI RUTA no ha asignado sí se puede asignar aquí');
  VIAJES[0].status = 'delivered'; VIAJES[0].deliveredAt = new Date('2026-12-19T16:00Z');
  const g = (m, doc, cl) => ({ m, doc, c: cl, f: '2026-12-18', e: 'FACTURADO', v: 'XX', $: 5 });
  goldCaido = true; ok((await pasar()).cambios === 1, 'si POS Gold no contesta, los viajes entran igual'); goldCaido = false;
  GOLD.push(g('aura', 'OPRD-77', 'ANDRES VIAJERO'), g('italiana', 'OPLC-3', 'IMPORTADORA INVENTADA, C.A.'), g('italiana', 'OPLC-4', 'IMPORTADORA INVENTADA, C.A.'));
  await pasar(); z = await ver();
  ok(z.v.b.marca === 'italiana' && !z.v.b.documento, 'con dos pedidos del mismo cliente no adivina cuál');
  ok(z.v.a.estado === 'delivered' && z.v.a.entregado && z.v.a.documento === 'OPRD-77' && z.v.a.marca === 'aura', 'cuando se entrega allá, aquí también, con su número');
  await api('diruta-elegir', jp, { viaje: 'b', pedidos: [{ m: 'italiana', doc: 'OPLC-3' }, { m: 'italiana', doc: 'OPLC-4' }] });
  ok((await ver()).v.b.documento === 'OPLC-3+OPLC-4', 'al decir cuál salió, queda en su ficha');
  await api('editar', jp, { id: z.v.a.id, documento: 'OPRD-78' }); await pasar();
  ok((await di()).puestos.find((x) => x.viaje === 'a').documento === 'OPRD-78' && (await ver()).v.a.documento === 'OPRD-78', 'y lo que se escribe en la ficha vale en las dos pestañas');
  // Lo que pidió Juan Pablo el 22-dic: que lleguen todos, sin tener la pantalla abierta.
  await api('asesores', jp, { aura: { XX: 'Asesora' } });
  VIAJES.push(viaje('f', { recipientName: 'Luisa Nueva', declaredValueUsd: '80.00', cashOnDelivery: true, collectedUsd: 30, packageCount: 2, totalWeightKg: 4, distanceKm: '7.5', deliveryPriceUsd: '3.00', paymentStatus: 'unpaid' }), viaje('g', { status: 'cancelled', courier: null }), viaje('h', { createdAt: new Date(Date.now()), latitude: null, longitude: null }));
  GOLD.push(g('aura', 'OPRD-90', 'LUISA NUEVA')); await new Promise((x) => setTimeout(x, 100));
  await api('diruta-pasar', jp, {}); ok(!(await ver()).v.f, 'no le pregunta a DI RUTA más de una vez por minuto');
  await di(); z = await ver();
  ok(z.v.f.documento === 'OPRD-90' && z.v.f.marca === 'aura' && z.v.f.cobrar === 8000 && z.v.f.paquetes === 2 && z.v.g.estado === 'cancelled', 'entra con su número, marca, paquetes y cobro; los cancelados también');
  GOLD.length = 0; dr = await di(); const vf = dr.viajes.find((x) => x.id === 'f');
  ok(vf.gold[0].v === 'XX' && dr.asesores.aura.XX === 'Asesora' && vf.cobrado === 30 && vf.envio === 3 && !vf.envioPagado, 'recuerda de quién era aunque POS Gold ya no lo muestre');
  await api('diruta-elegir', jp, { viaje: 'f', pedidos: [] }); await di(); ok(!(await ver()).v.f.documento, 'si se quita, queda por elegir');
  VIAJES.push(viaje('malo', { createdAt: new Date('2026-12-19T10:00Z'), latitude: { roto: 1 } }), viaje('k', { createdAt: new Date('2026-12-19T18:00Z') }));
  dr = await di(); ok(/no se pudo pasar/.test(dr.cuenta.error) && (await ver()).v.k?.repartidor === 1, 'uno dañado no frena a los demás, y se avisa');
  VIAJES.splice(VIAJES.findIndex((x) => x.id === 'malo'), 1);
  // Reloj del servidor: se borra la marca del último intento para no esperar un minuto.
  VIAJES.push(viaje('solo')); execSync(`${W} d1 execute aurita-rutas --local --command "DELETE FROM ajustes WHERE clave='diruta'"`, { cwd: aqui, stdio: 'ignore', env: { ...process.env, CI: '1' } });
  await fetch(S + '/__scheduled?cron=*/5+*+*+*+*'); ok((await ver()).v.solo, 'entran solos con el reloj del servidor, sin nadie en la pantalla');

  // La DI RUTA nueva (29-dic-2026): sus entregas entran junto con las del panel viejo.
  const otra = (id, o) => ({ id: 'dr-' + id, estado: 'assigned', franja: 'morning', cliente: 'Nueva ' + id, telefono: '', direccion: 'Calle', lat: 10.5, lng: -66.85, notas: '', repartidor: 'Jesús', paquetes: 1, kg: null, km: 4, envio: 3, envioPagado: false, cobrar: 25, cobrado: 0, creado: Date.parse('2026-12-19T14:00Z'), recogido: null, entregado: null, ...o });
  GOLD.push(g('aura', 'OPRD-95', 'MARTA CONECTADA'), g('italiana', 'OPLC-96', 'NUEVA DOS'), g('italiana', 'OPLC-97', 'NUEVA DOS'));
  NUEVA.push(otra(1, { cliente: 'Marta Conectada' }), otra(2, { cliente: 'Nueva Dos', notas: 'Es la OPLC-97' }), otra(3, { estado: 'pending', repartidor: '' }), otra(4, { cliente: 'Alguien Ajeno' }));
  await di(); z = await ver();
  ok(z.v['dr-1']?.documento === 'OPRD-95' && z.v['dr-1'].marca === 'aura' && z.v['dr-1'].repartidor === 1 && z.v['dr-1'].cobrar === 2500 && z.v['dr-2'].documento === 'OPLC-97' && z.v['dr-3'].repartidor === null && z.v['dr-4'].marca === '' && z.v.a, 'las de la DI RUTA nueva entran con su cliente y su repartidor, junto a las viejas');
  Object.assign(NUEVA[0], { estado: 'delivered', recogido: Date.parse('2026-12-19T15:00Z'), entregado: Date.parse('2026-12-19T16:00Z'), cobrado: 25 });
  await di(); z = await ver(); ok(z.v['dr-1'].estado === 'delivered' && z.v['dr-1'].entregado === Date.parse('2026-12-19T16:00Z') && (await pasar()).cambios === 0, 'al entregarse allá, queda entregada aquí, sin repetirse');
  nuevaCaida = true; VIAJES.push(viaje('m')); dr = await di(); ok(/nueva no respondió/.test(dr.cuenta.error) && (await ver()).v.m && (await ver()).v['dr-1'], 'si la nueva no responde, la vieja entra igual y se avisa'); nuevaCaida = false;
  claveMala = true; sesion = 'otra'; NUEVA.push(otra(5)); dr = await di(); ok(dr.cuenta.error && (await ver()).v['dr-5'], 'si el panel viejo rechaza la clave, la nueva entra igual');
  const veces = ingresos; NUEVA.push(otra(6)); execSync(`${W} d1 execute aurita-rutas --local --command "UPDATE ajustes SET valor=json_set(valor,'$.intento',0) WHERE clave='diruta'"`, { cwd: aqui, stdio: 'ignore', env: { ...process.env, CI: '1' } });
  await fetch(S + '/__scheduled?cron=*/5+*+*+*+*'); ok((await ver()).v['dr-6'] && ingresos === veces, 'y mientras espera, al viejo no se le insiste'); claveMala = false;

  /* ---------- comentarios y acceso ---------- */
  const foto = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQALCAABAAEBAREA/8wABgAQEAX/2gAIAQEAAD8A0s8g/9k='.split(',')[1];
  const enlace = (await api('acceso', jp, { nombre: 'María' })).enlace, codigo = enlace.split('=')[1];
  ok(enlace.includes('/rutas/#invitacion=') && (await api('invitacion', '', { codigo })).nombre === 'María', 'el enlace dice para quién es');
  const ma = (await api('aceptar', '', { codigo })).llave;
  ok(ma && (await api('aceptar', '', { codigo })).e === 404, 'el enlace sirve una sola vez');
  const suyo = await api('datos?fecha=' + HOY, ma);
  ok(!suyo.yo.jefe && suyo.pedidos.length && !JSON.stringify(suyo).match(/telefono|cobrar|"km"|personas|bodega/), 'quien comenta no ve teléfonos, montos ni kilómetros');
  const cerradas = ['repartir', 'asignar', 'estado', 'editar', 'pedidos', 'mover', 'libre', 'repartidor', 'bodega', 'acceso', 'enlace', 'quitar', 'diruta-elegir', 'diruta-pasar', 'asesores'];
  ok((await Promise.all(cerradas.map((x) => api(x, ma, { fecha: HOY })))).every((x) => x.e === 403) && (await api('mes?mes=2026-12', ma)).e === 403 && (await api('documentos', ma)).e === 403 && (await api('diruta?desde=' + HOY + '&hasta=' + HOY, ma)).e === 403, 'ni puede cambiar nada');
  ok((await api('comentar', ma, { pedido: uno.id, texto: 'Llegó una caja abierta', fotos: [foto, foto] })).id, 'deja una nota con dos fotos');
  ok((await api('comentar', ma, { texto: '' })).e === 400 && (await api('comentar', ma, { fotos: [Buffer.from('<script>').toString('base64')] })).e === 400 && (await api('comentar', ma, { texto: 'x', pedido: 9999 })).e === 404, 'rechaza comentarios vacíos y archivos que no son fotos');
  ok((await api('datos?fecha=' + HOY, jp)).nuevos === 1, 'a Juan Pablo le aparece que hay uno nuevo');
  const cs = (await api('comentarios', jp)).comentarios;
  ok(cs.length === 1 && cs[0].nombre === 'María' && cs[0].fotos.length === 2 && cs[0].documento === 'OPYP-101' && !cs[0].mio, 'lo lee con nombre, pedido y fotos');
  ok((await api('datos?fecha=' + HOY, jp)).nuevos === 0, 'y al leerlo deja de estar nuevo');
  const f = await fetch(S + '/api/foto?id=' + cs[0].fotos[0], { headers: { authorization: 'Bearer ' + ma } });
  ok(f.headers.get('content-type') === 'image/jpeg' && Buffer.from(await f.arrayBuffer()).toString('base64') === foto && (await fetch(S + '/api/foto?id=' + cs[0].fotos[0])).status === 401, 'la foto llega igual, y sin acceso no se abre');
  const suya = (await api('comentar', jp, { texto: 'Nota general' })).id;
  ok((await api('borrar-comentario', ma, { id: suya })).e === 403, 'no puede borrar lo de otra persona');
  ok((await api('borrar-comentario', ma, { id: cs[0].id })).ok && (await api('comentarios?pedido=' + uno.id, ma)).comentarios.length === 0, 'sí lo suyo');
  await api('quitar', jp, { usuario: 'maria' });
  ok((await api('datos?fecha=' + HOY, ma)).e === 401, 'al quitarle el acceso queda fuera al momento');
  ok((await api('quitar', jp, { usuario: 'juanpablo' })).e === 404, 'Juan Pablo no se puede quitar a sí mismo');
} catch (e) { console.error(e); fallas++; }
console.log(`\n${hechas} pruebas, ${fallas} fallas`);
if (dejar && !fallas) { console.log('Servidor encendido en ' + S); process.on('SIGINT', () => fin(0)); } else fin(fallas ? 1 : 0);
