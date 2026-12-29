// Prueba DI RUTA completo en local con datos inventados.
//   node pruebas/probar.mjs          corre todo y termina
//   node pruebas/probar.mjs --dejar  deja el servidor encendido, con datos de muestra, para ver la pantalla
import { createServer } from 'node:http';
import { spawn, execSync } from 'node:child_process';
import { writeFileSync, rmSync } from 'node:fs';
import { createHmac, createECDH, createPublicKey, createDecipheriv, hkdfSync, randomBytes, verify } from 'node:crypto';
import { fileURLToPath } from 'node:url';

import { viajes as paraRutas } from '../src/para-rutas.js';
import { base } from '../../informes-servidor/pruebas/d1.mjs';

const aqui = fileURLToPath(new URL('..', import.meta.url)), dejar = process.argv.includes('--dejar');
const S = 'http://127.0.0.1:8799', W = process.env.WRANGLER || 'npx --yes wrangler@4.176.0', JP = 'a'.repeat(64), OTRO = 'b'.repeat(64);
let fallas = 0, hechas = 0, mapaCaido = false;
const ok = (c, t) => { hechas++; if (!c) fallas++; console.log((c ? 'bien  ' : 'FALLA ') + t); };
/* ---------- lo que lee Rutas para Informes y la ficha del cliente ---------- */
{
  const DB = base(new URL('../migraciones/', import.meta.url)), t = Date.parse('2026-12-29T15:00Z');
  DB.d.exec("INSERT INTO personas (id, nombre, rol) VALUES (50,'Jesús','repartidor'),(51,'Delivery pruebas','repartidor'),(60,'Bodega Muestra','comercio'),(61,'Comercio de prueba','comercio')");
  const falso = DB.d.prepare('SELECT id FROM personas WHERE prueba=1').get().id;
  const pon = (o) => { const f = { marca: 'm' + Math.random(), creado: t, dia: '2026-12-29', estado: 'por_recoger', repartidor: 50, comercio: 'Bodega Muestra', comercio_id: 60, de_dir: 'A', para: 'Cliente', telefono: '04140000001', para_dir: 'B', nota: '', ...o }; return Number(DB.d.prepare(`INSERT INTO pedidos (${Object.keys(f)}) VALUES (${Object.keys(f).map(() => '?')})`).run(...Object.values(f)).lastInsertRowid); };
  const a = pon({ estado: 'entregado', cerrado: t + 9, recogido: t + 5, cobrar: 20, cobrado: 20, precio: 3, para_horario: 'tarde', nota: 'OPLC-1' }), b = pon({ estado: 'sin_asignar', repartidor: null, dia: '2026-12-01' }), c = pon({ estado: 'cancelado', cerrado: t }), e = pon({ voy: t }), x = pon({ para: 'Comprueba Pruebasio' });
  pon({ comercio: 'Comercio de prueba', comercio_id: 61 }); pon({ repartidor: 51 }); pon({ repartidor: falso }); pon({ estado: 'entregado', dia: '2026-12-01' });
  const l = await paraRutas({ DB }, '2026-12-29', '2026-12-30'), v = Object.fromEntries(l.map((y) => [y.id, y]));
  ok(l.length === 5 && [a, b, c, e, x].every((id) => v['dr-' + id]), 'Rutas lee las entregas de esos días y lo abierto; lo de prueba queda fuera');
  const y = v['dr-' + a];
  ok(y.estado === 'delivered' && y.entregado === t + 9 && y.recogido === t + 5 && y.repartidor === 'Jesús' && y.franja === 'afternoon' && y.cobrado === 20 && y.envio === 3 && y.notas === 'OPLC-1' && v['dr-' + b].estado === 'pending' && v['dr-' + b].repartidor === '' && v['dr-' + c].estado === 'cancelled' && v['dr-' + c].entregado === null && v['dr-' + e].estado === 'in_route', 'con quién la llevó, su hora y en qué va');
}
const avisos = [];
// WhatsApp de mentira: guarda lo que se le manda y no sale nada de aquí.
const wa = { sesiones: {}, enviados: [], sinWhatsapp: '584140000009' };
const falsoWa = async (q, pon, r) => {
  let c = ''; for await (const x of q) c += x;
  const u = new URL(q.url.slice(3), 'http://x'), p = u.pathname, b = c && JSON.parse(c), n = p.split('/');
  if (p === '/api/sessions') { wa.sesiones[b.name] = { clave: b.config.webhooks[0].hmac.key, status: 'SCAN_QR_CODE' }; return pon(201, {}); }
  if (n[2] === 'sessions') { const s = wa.sesiones[n[3]]; if (!s) return pon(404, { error: 'no' }); if (q.method === 'DELETE') delete wa.sesiones[n[3]]; return pon(200, { status: s.status }); }
  if (n[4] === 'qr') return pon(200, { mimetype: 'image/svg+xml', data: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><path d="M0 0h3v3H0zM6 0h3v3H6zM0 6h3v3H0zM4 4h2v2H4z"/></svg>').toString('base64') });
  if (n[2] === 'contacts') return pon(200, { numberExists: u.searchParams.get('phone') !== wa.sinWhatsapp });
  if (n[2] === 'archivo') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end('<b>contenido</b>'); }
  wa.enviados.push(b); return pon(201, { id: 'ENVIADO' + wa.enviados.length });
};
const falso = createServer((q, r) => {
  const pon = (e, x) => { r.writeHead(e, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); r.end(JSON.stringify(x)); };
  if (q.url.startsWith('/conc')) { const n = { [JP]: 'Juan Pablo', [OTRO]: 'Miller' }[(q.headers.authorization || '').slice(7)]; return n ? pon(200, { yo: { nombre: n } }) : pon(401, {}); }
  if (q.url.startsWith('/aviso/')) { const t = []; return q.on('data', (x) => t.push(x)).on('end', () => { avisos.push({ a: q.url.slice(7), h: q.headers, c: Buffer.concat(t) }); r.writeHead(q.url.endsWith('muerto') ? 410 : 201); r.end(); }); }
  if (q.url.startsWith('/wa/')) return falsoWa(q, pon, r);
  if (mapaCaido) return pon(500, {});
  if (q.url.includes('geojson')) { const c = q.url.split('/driving/')[1].split('?')[0].split(';').map((x) => x.split(',').map(Number)); return pon(200, { code: 'Ok', routes: [{ distance: 3000, legs: [{ distance: 1000 }, { distance: 2000 }], geometry: { coordinates: c } }] }); }
  pon(200, { code: 'Ok', routes: [{ distance: metros }] });
}).listen(8800);
rmSync(aqui + '.wrangler', { recursive: true, force: true });
writeFileSync(aqui + '.dev.vars', `ORIGEN=${process.env.ORIGEN || 'http://127.0.0.1:8766'}\nCONC_URL=http://127.0.0.1:8800/conc\nCALLES=http://127.0.0.1:8800\nWA_URL=http://127.0.0.1:8800/wa\nAVISOS_PRUEBA=http://127.0.0.1:8800/aviso/\n`);
execSync(`${W} d1 migrations apply aurita-diruta --local`, { cwd: aqui, stdio: 'ignore', env: { ...process.env, CI: '1' } });
const srv = spawn(`${W} dev --port 8799 --ip 127.0.0.1 --test-scheduled`, { cwd: aqui, shell: true, stdio: 'ignore' });
const fin = (c) => { falso.close(); if (process.platform === 'win32') { try { execSync(`taskkill /pid ${srv.pid} /t /f`, { stdio: 'ignore' }); } catch {} } else srv.kill(); rmSync(aqui + '.dev.vars', { force: true }); process.exit(c); };
for (let i = 0; i < 120; i++) { try { await fetch(S); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
const api = async (ruta, llave, cuerpo) => {
  const r = await fetch(S + '/api/' + ruta, { method: cuerpo ? 'POST' : 'GET', headers: { ...(llave && { authorization: 'Bearer ' + llave }), 'content-type': 'application/json' }, body: cuerpo && JSON.stringify(cuerpo) });
  return { e: r.status, ...(await r.json()) };
};
const entra = async (sesion, evento, payload, clave = wa.sesiones[sesion]?.clave) => { const c = JSON.stringify({ event: evento, session: sesion, payload }); const r = await fetch(S + '/entrada/whatsapp', { method: 'POST', body: c, headers: { 'x-webhook-hmac': createHmac('sha512', clave).update(c).digest('hex') } }); return r.status + ' ' + await r.text(); };
const escribe = (sesion, id, tel, body, o = {}) => entra(sesion, 'message.any', { id, from: tel + '@s.whatsapp.net', to: 'yo', fromMe: false, timestamp: Math.floor(Date.now() / 1000) - 60, body, _data: { pushName: 'Contacto ' + tel.slice(-2) }, ...o });
const espera = async (f) => { for (let i = 0; i < 40; i++) { if (await f()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
let n = 0;
let metros = 6230;
const nuevo = (o) => ({ marca: 'marca-de-prueba-' + ++n, comercio: 'Farmacia Muestra', de_dir: 'Chacao, av. Ejemplo', de_punto: { lat: 10.4955, lng: -66.8536 }, para: 'Cliente Inventado', telefono: '0414-000.00.01', para_dir: 'Altamira, calle Muestra', para_punto: { lat: 10.5037, lng: -66.8486 }, nota: '', precio: 2, cobrar: 35, ...o });

try {
  ok((await api('datos')).e === 401, 'sin entrar no se ve nada');
  ok((await api('entrar', '', { conciliacion: 'c'.repeat(64) })).e === 401 && (await api('entrar', '', {})).e === 401, 'sin una sesión buena de Somos Aurita no se entra');
  const jp = (await api('entrar', '', { conciliacion: JP })).llave;
  ok(jp, 'Juan Pablo entra con su sesión, sin clave');

  const a = await api('pedido', jp, nuevo()), rep = nuevo(); 
  let d = await api('datos', jp), p = d.pedidos[0];
  ok(p.id === a.id && p.estado === 'sin_asignar' && p.km === 6.23 && !p.km_aprox && p.precio === 3 && p.cobrar === 35 && p.dia === d.hoy && p.paquetes === 1 && p.de_horario === '', 'crea el pedido y calcula los km por calle');
  const [r1, r2] = await Promise.all([api('pedido', jp, rep), api('pedido', jp, rep)]);
  ok(r1.id === r2.id && (await api('datos', jp)).pedidos.length === 2, 'si el envío se repite no crea dos');
  ok((await api('pedido', jp, nuevo({ para: '' }))).e === 400 && (await api('pedido', jp, nuevo({ telefono: '123456' }))).e === 400 && (await api('pedido', jp, nuevo({ paquetes: 0 }))).e === 400 && (await api('pedido', jp, nuevo({ de_tel: '12' }))).e === 400 && (await api('pedido', jp, nuevo({ de_punto: { lat: 200, lng: 0 } }))).e === 400, 'no acepta datos incompletos ni teléfonos cortos');
  mapaCaido = true;
  const b = await api('pedido', jp, nuevo({ para: 'Segundo Inventado' })); mapaCaido = false;
  p = (await api('datos', jp)).pedidos.find((x) => x.id === b.id);
  ok(p.km > 1 && p.km < 3 && p.km_aprox === 1, 'si el mapa de calles no responde, da un aproximado y lo dice');
  const sin = await api('pedido', jp, nuevo({ para_punto: null, telefono: '' }));
  ok((await api('datos', jp)).pedidos.find((x) => x.id === sin.id).km === null, 'sin punto en el mapa no inventa los km');

  const uno = (await api('repartidor', jp, { nombre: 'Repartidor Uno', telefono: '0414-000.00.02' })).id, dos = (await api('repartidor', jp, { nombre: 'Repartidor Dos' })).id;
  const en = await api('enlace', jp, { id: uno }), codigo = en.enlace.split('#entrar=')[1];
  ok((await api('invitacion', '', { codigo })).nombre === 'Repartidor Uno', 'el enlace dice de quién es');
  const ru = (await api('aceptar', '', { codigo })).llave;
  ok(ru && (await api('aceptar', '', { codigo })).e === 404, 'abre un teléfono y no se puede usar dos veces');
  const rd = (await api('aceptar', '', { codigo: (await api('enlace', jp, { id: dos })).enlace.split('#entrar=')[1] })).llave;
  ok((await api('datos', ru)).e === 403 && (await api('pedido?id=' + a.id, ru)).e === 403 && (await api('asignar', ru, { pedido: a.id, repartidor: uno })).e === 403, 'el repartidor no ve los pedidos de los demás');

  const PUNTO = { lat: 10.4955, lng: -66.8536, precision: 12.4 };
  ok((await api('posicion', ru, PUNTO)).parar === true && (await api('datos', jp)).repartidores.find((x) => x.id === uno).lat === null, 'sin pedidos encima no se guarda su ubicación');
  await api('asignar', jp, { pedido: a.id, repartidor: uno });
  let m = await api('mis', ru);
  ok(m.pedidos.length === 1 && m.pedidos[0].estado === 'por_recoger' && !('precio' in m.pedidos[0]) && (await api('mis', rd)).pedidos.length === 0, 'al asignarlo le sale solo a él');
  await api('pedir-ubicacion', jp, { repartidor: uno });
  ok((await api('mis', ru)).pedida > 0, 'le llega el aviso de encender la ubicación');
  ok((await api('posicion', ru, PUNTO)).ok && (await api('mis', ru)).pedida === null, 'al encenderla el aviso se quita');
  let r = (await api('datos', jp)).repartidores.find((x) => x.id === uno);
  ok(r.compartiendo === 1 && r.lat === PUNTO.lat && r.precision === 12, 'Juan Pablo ve dónde está');
  ok((await api('posicion', ru, { lat: 'x', lng: 1 })).e === 400 && (await api('posicion', ru, {})).e === 400, 'no acepta ubicaciones dañadas');
  ok((await api('paso', rd, { pedido: a.id, paso: 'recogido' })).e === 404 && (await api('paso', ru, { pedido: a.id, paso: 'entregado', pago: 'efectivo' })).e === 409, 'otro no lo mueve, y no se entrega sin recoger');
  await Promise.all([1, 2].map(() => api('paso', ru, { pedido: a.id, paso: 'voy' })));
  ok((await api('pedido?id=' + a.id, jp)).historia.filter((h) => h.que.includes('a recoger')).length === 1, 'avisa que va a recogerlo, una sola vez');
  const [x, y] = await Promise.all([api('paso', ru, { pedido: a.id, paso: 'recogido' }), api('paso', ru, { pedido: a.id, paso: 'recogido' })]);
  ok([x.e, y.e].includes(200) && (await api('pedido?id=' + a.id, jp)).historia.filter((h) => h.que === 'recogido').length === 1, 'si toca dos veces queda una sola vez');
  for (const [lat, lng] of [[10.4970, -66.8520], [10.49701, -66.85201], [10.5000, -66.8500]]) await api('posicion', ru, { lat, lng, precision: 8 });
  let f = await api('pedido?id=' + a.id, jp);
  ok(f.rastro.length === 2, 'guarda el recorrido y no repite puntos cuando está quieto');
  await api('apagar', ru, {});
  ok((await api('datos', jp)).repartidores.find((z) => z.id === uno).compartiendo === 0, 'si la apaga, se ve apagada');
  await api('posicion', ru, { lat: 10.5037, lng: -66.8486 });
  ok((await api('paso', ru, { pedido: a.id, paso: 'entregado' })).e === 400 && (await api('paso', ru, { pedido: a.id, paso: 'entregado', pago: 'efectivo', foto: 'PHNjcmlwdD4=' })).e === 400, 'pide cómo pagó y no acepta archivos que no sean foto');
  let s = await api('seguir', '', { codigo: (await api('datos', jp)).pedidos.find((z) => z.id === a.id).codigo });
  ok(s.estado === 'en_camino' && s.donde.lat === 10.5037 && s.para === 'Cliente' && s.repartidor === 'Repartidor' && !JSON.stringify(s).match(/Altamira|0414|precio/), 'el cliente ve la moto, sin teléfonos ni direcciones');
  ok((await api('seguir', '', { codigo: 'x' })).e === 404 && (await api('seguir', '', {})).e === 404, 'sin el código no se ve nada');
  const FOTO = '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==';
  await api('paso', ru, { pedido: a.id, paso: 'entregado', pago: 'efectivo', foto: FOTO, recibe: 'Vecina Inventada' });
  s = await api('seguir', '', { codigo: (await api('datos', jp)).pedidos.find((z) => z.id === a.id).codigo });
  ok(s.estado === 'entregado' && s.donde === null, 'al entregar, el cliente deja de ver la moto');
  ok((await api('foto?id=' + a.id, jp)).jpg === FOTO && (await api('foto?id=' + a.id, ru)).e === 403, 'la foto queda guardada y solo la ve quien debe');
  f = await api('pedido?id=' + a.id, jp);
  ok(f.historia.map((h) => h.que).join() === 'creado,asignado a Repartidor Uno,repartidor en camino a recoger,recogido,entregado' && f.historia[4].lat === 10.5037, 'la historia queda completa, con el lugar de la entrega');
  ok((await api('datos', jp)).repartidores.find((z) => z.id === uno).compartiendo === 0 && (await api('posicion', ru, PUNTO)).parar, 'al entregar el último se deja de ver dónde anda');
  ok((await api('mis', ru)).entregados === 1, 'cuenta los entregados de hoy');
  ok((await api('pedido', jp, nuevo({ id: a.id }))).e === 409 && (await api('asignar', jp, { pedido: a.id, repartidor: dos })).e === 409 && (await api('cancelar', jp, { pedido: a.id })).e === 409, 'lo entregado ya no se cambia');

  await api('asignar', jp, { pedido: b.id, repartidor: uno }); await api('paso', ru, { pedido: b.id, paso: 'recogido' });
  ok((await api('quitar', jp, { id: uno })).e === 409, 'no deja quitar a quien lleva pedidos');
  await api('asignar', jp, { pedido: b.id, repartidor: dos });
  ok((await api('mis', ru)).pedidos.length === 0 && (await api('mis', rd)).pedidos[0].estado === 'por_recoger', 'al cambiar de repartidor, el nuevo lo tiene que recoger');
  await api('pedido', jp, nuevo({ id: b.id, para: 'Nombre Corregido' }));
  ok((await api('mis', rd)).pedidos[0].para === 'Nombre Corregido', 'corregir un pedido le llega al repartidor');
  await api('cancelar', jp, { pedido: b.id });
  ok((await api('mis', rd)).pedidos.length === 0, 'cancelado se le quita');
  // Cobros
  let c = await api('cuentas', jp); const tienda = c.pedidos[0].comercio_id;
  ok(c.pedidos.length === 1 && c.pedidos[0].cobrado === 35 && (await api('datos', jp)).repartidores.find((z) => z.id === uno).efectivo === 35, 'el efectivo queda en manos del repartidor');
  ok((await api('quitar', jp, { id: uno })).e === 409, 'no deja quitar a quien tiene dinero por entregar');
  ok((await api('cuenta', jp, { tipo: 'liquidacion', persona: tienda, pedidos: [a.id], monto: 35 })).e === 409 && (await api('cuenta', jp, { tipo: 'rendicion', persona: dos, pedidos: [a.id], monto: 35 })).e === 409 && (await api('cuenta', jp, { tipo: 'toString', persona: uno, pedidos: [a.id], monto: 35 })).e === 400, 'no cierra una cuenta con otro monto ni a otra persona');
  await api('precio', jp, { pedido: a.id, precio: 3 });
  const dob = await Promise.all([1, 2].map(() => api('cuenta', jp, { tipo: 'liquidacion', persona: tienda, pedidos: [a.id], monto: 32 })));
  ok(dob.filter((z) => z.ok).length === 1 && (await api('precio', jp, { pedido: a.id, precio: 9 })).e === 409, 'se cierra una sola vez y el precio ya no cambia');
  c = await api('cuentas', jp);
  await api('deshacer', jp, { cuenta: c.cuentas[0].id });
  ok((await api('cuentas', jp)).pedidos[0].liquidacion === null, 'una cuenta cerrada por error se puede deshacer');
  await api('precio', jp, { pedido: a.id, precio: 3, pagado: true });
  ok((await api('cuenta', jp, { tipo: 'liquidacion', persona: tienda, pedidos: [a.id], monto: 32 })).e === 409 && (await api('cuenta', jp, { tipo: 'liquidacion', persona: tienda, pedidos: [a.id], monto: 35 })).ok, 'si el envío ya se pagó, no se le descuenta al comercio'); await api('cuenta', jp, { tipo: 'rendicion', persona: uno, pedidos: [a.id], monto: 35 });
  c = await api('cuentas', jp);
  ok(c.pedidos.length === 0 && c.cuentas.length === 2, 'con todo cerrado no queda nada pendiente');

  // Comercios
  ok((await api('datos', jp)).comercios.length === 1, 'el mismo nombre no crea dos comercios');
  ok((await api('comercio', jp, { nombre: 'fármacia  MUESTRA' })).e === 409, 'ni con otros acentos o mayúsculas');
  const cafe = (await api('comercio', jp, { nombre: 'Café Inventado', telefono: '0414-000.00.05', dir: 'Las Mercedes, calle Muestra', punto: { lat: 10.482, lng: -66.861 } })).id;
  const ec = (await api('enlace', jp, { id: cafe })).enlace; ok(ec.includes('/diruta/?comercio#entrar='), 'el comercio tiene su propio enlace');
  const co = (await api('aceptar', '', { codigo: ec.split('#entrar=')[1] })).llave;
  d = await api('datos', co);
  ok(d.pedidos.length === 0 && d.repartidores.length === 0 && d.yo.nombre === 'Café Inventado', 'el comercio nuevo no ve nada de los demás');
  const pc = await api('pedido', co, nuevo({ comercio: 'Farmacia Muestra', precio: 0.01, cobrar: 20 }));
  p = (await api('datos', jp)).pedidos.find((z) => z.id === pc.id);
  ok(p.solicitud === 1 && (await api('datos', jp)).pedidos.find((x) => x.id === a.id)?.solicitud !== 1, 'lo que pide un comercio le llega a DI RUTA como solicitud');
  ok(p.comercio === 'Café Inventado' && p.precio === 3, 'lo que pide sale a su nombre, y el costo no lo pone la tienda');
  ok((await api('pedido?id=' + a.id, co)).e === 404 && (await api('foto?id=' + a.id, co)).e === 404 && (await api('cancelar', co, { pedido: sin.id })).e === 404 && (await api('pedido', co, nuevo({ id: sin.id }))).e === 404 && (await api('cuentas', co)).pedidos.length === 0, 'no toca pedidos de otro comercio');
  ok((await api('asignar', co, { pedido: pc.id, repartidor: dos })).e === 403 && (await api('precio', co, { pedido: pc.id, precio: 0 })).e === 403 && (await api('cuenta', co, {})).e === 403, 'ni asigna, ni pone precios, ni cierra cuentas');
  await api('asignar', jp, { pedido: pc.id, repartidor: dos }); await api('posicion', rd, PUNTO);
  d = await api('datos', co);
  ok(d.repartidores[0].lat === PUNTO.lat && !('telefono' in d.repartidores[0]) && (await api('cancelar', co, { pedido: pc.id })).e === 409 && (await api('pedido', co, nuevo({ id: pc.id }))).e === 409, 've por dónde va lo suyo, y ya asignado no lo cambia');
  await api('paso', rd, { pedido: pc.id, paso: 'recogido' }); await api('paso', rd, { pedido: pc.id, paso: 'entregado', pago: 'pago_movil', referencia: '001234' });
  d = await api('datos', co); c = await api('cuentas', co);
  ok(d.repartidores[0].lat === null && c.pedidos.length === 1 && c.pedidos[0].cobrado === 20 && c.personas.length === 1 && (await api('datos', jp)).repartidores.find((z) => z.id === dos).efectivo === 0, 'el Pago Móvil no queda en manos del repartidor');
  ok((await api('quitar', jp, { id: cafe })).e === 409, 'no deja quitar un comercio al que se le debe');

  // CRM
  ok((await api('chats', co)).e === 403 && (await api('whatsapp', co)).e === 403 && (await api('mensaje', ru, { telefono: '0414', texto: 'x' })).e === 403 && (await api('chats')).e === 401, 'el CRM no lo ven ni los comercios ni los repartidores');
  let k = await api('chats', jp);
  ok(k.numero === 'sin_numero' && k.chats.length === 0 && k.listos.length === 8 && k.listos.every((l) => !l.solo), 'empieza sin número, con ocho mensajes listos y ninguno sale solo');
  ok((await api('avisar', jp, { pedido: sin.id, para: 'cliente' })).conectado === false && (await api('mensaje', jp, { telefono: '0414-000.00.01', texto: 'x' })).e === 409, 'sin conectar no envía nada');
  await api('whatsapp', jp, { accion: 'conectar' });
  let w = await api('whatsapp', jp), ses = Object.keys(wa.sesiones)[0];
  ok(w.estado === 'esperando' && w.qr.startsWith('data:image/svg+xml;base64,') && ses.startsWith('diruta_') && !('clave' in w), 'muestra el código para vincular el teléfono');
  await api('whatsapp', jp, { accion: 'otro' }); const vieja = ses; ses = Object.keys(wa.sesiones)[0];
  ok(ses !== vieja && Object.keys(wa.sesiones).length === 1, 'se puede pedir otro código sin dejar el anterior abierto');
  ok((await entra(ses, 'message.any', { id: 'X' }, 'otra clave')).startsWith('401') && (await entra('diruta_nada', 'message.any', {}, 'x')).startsWith('401'), 'no acepta avisos sin la firma correcta');
  wa.sesiones[ses].status = 'WORKING'; await entra(ses, 'session.status', { status: 'WORKING' });
  ok((await api('chats', jp)).numero === 'conectado' && (await api('whatsapp', jp)).estado === 'conectado', 'al vincularlo queda conectado');
  ok(await escribe(ses, 'M1', '584140000001', 'Buenas, ¿dónde va mi pedido?') === '200 nuevo' && await escribe(ses, 'M1', '584140000001', 'Buenas') === '200 ok', 'entra un mensaje, y repetido no se duplica');
  await escribe(ses, 'G1', '584140000001', 'grupo', { from: '123@g.us' }); await entra(ses, 'history', { mensajes: [{ id: 'V', contacto: '584140000008@s.whatsapp.net' }] });
  k = await api('chats', jp); let ch = k.chats[0];
  ok(k.chats.length === 1 && ch.sin_leer === 1 && ch.nombre === 'Contacto 01' && ch.cliente && ch.etapa === 'Nuevo', 'no guarda grupos ni chats de antes, y reconoce al cliente por su teléfono');
  let v = await api('chat?id=' + ch.id, jp);
  ok(v.mensajes.length === 1 && v.pedidos.length > 0 && v.pedidos.every((z) => !('precio' in z)), 'el chat trae sus pedidos');
  await api('leido', jp, { chat: ch.id }); await api('chat', jp, { id: ch.id, etapa: 'Activo', nota: 'Prefiere la mañana' });
  k = await api('chats', jp); ok(k.chats[0].sin_leer === 0 && k.chats[0].etapa === 'Activo' && k.chats[0].nota === 'Prefiere la mañana' && (await api('chat', jp, { id: ch.id, etapa: 'Inventada' })).e === 400, 'guarda la etapa y la nota');
  const total = wa.enviados.length;
  ok((await api('mensaje', jp, { chat: ch.id, texto: 'Va en camino' })).id === ch.id && wa.enviados.length === total + 1 && wa.enviados.at(-1).chatId === '584140000001@s.whatsapp.net' && (await api('chat?id=' + ch.id, jp)).mensajes.at(-1).quien === 'Juan Pablo', 'responde y queda en el chat');
  await escribe(ses, 'ENVIADO' + wa.enviados.length, '', 'Va en camino', { from: '', to: '584140000001@s.whatsapp.net', fromMe: true });
  ok((await api('chat?id=' + ch.id, jp)).mensajes.length === 2, 'el eco del teléfono no lo duplica');
  ok((await api('mensaje', jp, { telefono: '0414-000.00.09', texto: 'Hola' })).e === 400 && (await api('mensaje', jp, { telefono: '12', texto: 'Hola' })).e === 400, 'avisa si ese teléfono no tiene WhatsApp');
  ok((await api('mensaje', jp, { telefono: '0414-000.00.01', texto: 'Hola' })).id === ch.id, 'a quien ya tiene chat le escribe en el mismo');
  await escribe(ses, 'F1', '584140000001', '', { hasMedia: true, archivo: 'wa:{"t":"file","m":"text/html","p":9,"n":"a.html"}' });
  const fa = (await api('chat?id=' + ch.id, jp)).mensajes.find((z) => z.adjunto), fr = await fetch(S + '/api/archivo?id=' + fa.id, { headers: { authorization: 'Bearer ' + jp } });
  ok(fr.ok && fr.headers.get('content-type') === 'application/octet-stream' && (await fetch(S + '/api/archivo?id=' + fa.id)).status === 401, 'un archivo se baja solo con sesión y nunca se abre como página');

  // Mensajes predeterminados
  const lis = (t) => k.listos.find((z) => z.titulo === t), pa = await api('pedido', jp, nuevo({ para: 'Ana Inventada', telefono: '0414-000.00.07' }));
  let av = await api('avisar', jp, { pedido: pa.id, para: 'cliente' });
  ok(av.texto.startsWith('Hola, Ana. DI RUTA recibió tu pedido de Farmacia Muestra.') && av.texto.includes('/diruta/seguir/#') && !av.texto.includes('{') && av.conectado, 'llena el mensaje con los datos del pedido');
  const antes = wa.enviados.length;
  await api('asignar', jp, { pedido: pa.id, repartidor: dos }); await api('paso', jp, { pedido: pa.id, paso: 'recogido' }); await new Promise((z) => setTimeout(z, 500));
  av = await api('avisar', jp, { pedido: pa.id, para: 'cliente' });
  ok(wa.enviados.length === antes && av.texto.includes('va en camino con Repartidor.') && av.texto.endsWith('Pagas al recibir: USD 35,00.'), 'si no se pide, nada sale solo, y el mensaje cambia con el paso');
  await api('avisar', jp, { pedido: pa.id, para: 'cliente', texto: av.texto });
  ok(wa.enviados.at(-1).chatId === '584140000007@s.whatsapp.net' && (await api('pedido?id=' + pa.id, jp)).historia.some((h) => h.que === 'aviso enviado al cliente'), 'el aviso sale por WhatsApp y queda en el historial');
  ok((await api('avisar', co, { pedido: pa.id, para: 'cliente' })).e === 404 && (await api('avisar', co, { pedido: pc.id, para: 'cliente' })).texto && (await api('avisar', co, { pedido: pc.id, para: 'cliente', texto: 'x' })).e === 403, 'el comercio solo ve el mensaje de lo suyo y no envía por el WhatsApp de DI RUTA');
  const en2 = lis('Entregado'); await api('listo', jp, { id: en2.id, titulo: en2.titulo, texto: '{nombre}, entregado.', solo: true });
  const van = wa.enviados.length; await api('paso', jp, { pedido: pa.id, paso: 'entregado', pago: 'no_pago' });
  ok(await espera(() => wa.enviados.length === van + 1) && wa.enviados.at(-1).text === 'Ana, entregado.', 'el que se marca para salir solo, sale al llegar a ese paso');
  await api('listo', jp, { id: en2.id, titulo: en2.titulo, texto: en2.texto, solo: false });
  const mio = await api('listo', jp, { titulo: 'Gracias', texto: 'Gracias, {nombre}.', solo: true });
  k = await api('chats', jp);
  ok(lis('Gracias').solo === 0 && (await api('usar?listo=' + mio.id + '&chat=' + ch.id, jp)).texto === 'Gracias, Contacto.' && (await api('borrar-listo', jp, { id: mio.id })).ok && (await api('borrar-listo', jp, { id: en2.id })).e === 409, 'se crean mensajes nuevos, y los de los pasos no se borran');
  await escribe(ses, 'N1', '584140000006', 'Hola, tengo una tienda'); k = await api('chats', jp); const nu = k.chats.find((z) => z.telefono === '+584140000006');
  ok((await api('usar?listo=' + lis('Va en camino').id + '&chat=' + nu.id, jp)).e === 409 && !(await api('usar?listo=' + lis('Saludo').id + '&chat=' + nu.id, jp)).texto.includes('{'), 'no manda un aviso de pedido a quien no tiene pedidos');
  await api('olvidar', jp, { chat: nu.id }); await escribe(ses, 'N2', '584140000006', 'otra vez');
  ok(!(await api('chats', jp)).chats.some((z) => z.id === nu.id) && (await api('chat?id=' + nu.id, jp)).e === 404, 'el que se quita del CRM no vuelve a entrar');
  if (dejar) { await escribe(ses, 'D1', '584140000005', 'Buenas tardes, ¿a qué hora recogen?'); await escribe(ses, 'D2', '584140000003', 'Hola, quiero saber cuánto cuesta un envío a Los Palos Grandes'); } else {
    await entra(ses, 'session.status', { status: 'FAILED' }); ok((await api('chats', jp)).numero === 'caido' && (await api('mensaje', jp, { chat: ch.id, texto: 'x' })).e === 409, 'si WhatsApp se desconecta, lo dice y no envía');
    await api('whatsapp', jp, { accion: 'quitar' }); k = await api('chats', jp); ok(k.numero === 'sin_numero' && k.chats.length > 0 && !Object.keys(wa.sesiones).length, 'al desconectarlo se conservan los chats');
  }

  // Repartidor de prueba. El reloj se adelanta en su base para no esperar tres minutos.
  const adelanta = (s) => execSync(`${W} d1 execute aurita-diruta --local --command "UPDATE recorridos SET inicio=inicio-${s * 1000}"`, { cwd: aqui, stdio: 'ignore', env: { ...process.env, CI: '1' } });
  const rp = (await api('datos', jp)).repartidores.find((z) => z.prueba), pp = await api('pedido', jp, nuevo({ para: 'Pedido Prueba' })), esP = (z) => z.pedidos.find((y) => y.id === pp.id);
  ok(rp && (await api('enlace', jp, { id: rp.id })).e === 409, 'el repartidor de prueba está listo y no usa teléfono');
  await api('asignar', jp, { pedido: pp.id, repartidor: rp.id }); await api('datos', jp); await new Promise((z) => setTimeout(z, 1200)); adelanta(20);
  d = await api('datos', jp); d = await api('datos', jp); const p1 = d.repartidores.find((z) => z.prueba);
  ok(p1.compartiendo === 1 && p1.lat != null && esP(d).voy && esP(d).estado === 'por_recoger', 'al asignarle un pedido sale solo a recoger');
  adelanta(45); await new Promise((z) => setTimeout(z, 1200)); await api('datos', jp); d = await api('datos', jp); ok(esP(d).estado === 'en_camino', 'lo recoge');
  await new Promise((z) => setTimeout(z, 1200)); const sg = await api('seguir', '', { codigo: esP(d).codigo }), p2 = (await api('datos', jp)).repartidores.find((z) => z.prueba);
  ok(sg.donde && (p2.lat !== p1.lat || p2.lng !== p1.lng) && (await api('pedido?id=' + pp.id, jp)).rastro.length > 0, 'se mueve, deja su rastro y el cliente lo ve en el mapa');
  adelanta(200); await new Promise((z) => setTimeout(z, 1200)); await api('datos', jp); d = await api('datos', jp);
  ok(esP(d).estado === 'entregado' && esP(d).cobrado === 35 && d.repartidores.find((z) => z.prueba).compartiendo === 0, 'lo entrega, cobra y se detiene');

  // Avisos al teléfono: se abren como los abre un navegador, para saber que llegan bien cifrados.
  {
  const eq = createECDH('prime256v1'); eq.generateKeys(); const sec = randomBytes(16), A = 'http://127.0.0.1:8800/aviso/', AP = { llave: eq.getPublicKey('base64url'), auth: sec.toString('base64url') };
  const abre = (x) => {
    const sal = x.c.subarray(0, 16), suya = x.c.subarray(21, 86), h = (s, k, i, l) => Buffer.from(hkdfSync('sha256', k, s, i, l));
    const base = h(sec, eq.computeSecret(suya), Buffer.concat([Buffer.from('WebPush: info\0'), eq.getPublicKey(), suya]), 32), f = x.c.subarray(86);
    const z = createDecipheriv('aes-128-gcm', h(sal, base, 'Content-Encoding: aes128gcm\0', 16), h(sal, base, 'Content-Encoding: nonce\0', 12)); z.setAuthTag(f.subarray(-16));
    return JSON.parse(Buffer.concat([z.update(f.subarray(0, -16)), z.final()]).subarray(0, -1));
  };
  const llega = async (a, t) => { let y; await espera(() => (y = avisos.filter((x) => x.a === a).map(abre).find((x) => x.t === t))); return y; };
  const pub = (await api('avisos', jp)).llave;
  ok(pub.length === 87 && (await api('avisos', ru)).llave === pub && (await api('avisos')).e === 401 && (await api('avisos', jp, { punto: 'https://ejemplo.com/x' })).e === 400, 'los avisos solo van a las direcciones de los navegadores');
  for (const [k9, a] of [[jp, 'jefe'], [jp, 'muerto'], [ru, 'moto'], [co, 'tienda']]) await api('avisos', k9, { punto: A + a, ...AP });
  const pv = await api('pedido', co, nuevo({ cobrar: null })), s1 = await llega('jefe', 'Café Inventado pide un delivery'), av = avisos.find((x) => x.a === 'jefe'), [, jwt, vk] = /^vapid t=(.+), k=(.+)$/.exec(av.h.authorization), [j1, j2, j3] = jwt.split('.'), vb = Buffer.from(vk, 'base64url');
  ok(s1?.rol === 'jefe' && s1.pedido === pv.id && !JSON.stringify(s1).includes('Inventado,') && !JSON.stringify(s1).includes('Altamira'), 'a DI RUTA le suena la solicitud, sin datos del cliente');
  ok(vk === pub && verify('sha256', Buffer.from(j1 + '.' + j2), { key: createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: vb.subarray(1, 33).toString('base64url'), y: vb.subarray(33).toString('base64url') } }), dsaEncoding: 'ieee-p1363' }, Buffer.from(j3, 'base64url')), 'los avisos van firmados');
  await api('asignar', jp, { pedido: pv.id, repartidor: uno });
  ok((await llega('moto', 'Tienes un pedido nuevo'))?.rol === 'repartidor' && (await llega('tienda', 'Repartidor Uno lleva tu pedido'))?.rol === 'comercio', 'al asignarlo le suena al repartidor y a la tienda');
  await api('pedir-ubicacion', jp, { repartidor: uno }); ok(await llega('moto', 'Enciende tu ubicación'), 'le suena cuando le piden la ubicación');
  for (const paso of ['voy', 'recogido', 'entregado']) await api('paso', ru, { pedido: pv.id, paso });
  ok(await llega('tienda', 'Van a recoger tu pedido') && await llega('tienda', 'Tu pedido va en camino') && await llega('tienda', 'Tu pedido ya fue entregado') && await llega('jefe', 'Pedido entregado'), 'la tienda se entera de cada paso');
  ok(avisos.filter((x) => x.a === 'muerto').length === 1 && !avisos.filter((x) => x.a === 'moto').map(abre).some((x) => /entregado/i.test(x.t)), 'olvida el equipo que ya no existe y no le avisa a quien tocó el botón');
  await api('quitar-avisos', co, { punto: A + 'tienda' }); const nT = avisos.filter((x) => x.a === 'tienda').length, p10 = await api('pedido', co, nuevo({ cobrar: null }));
  await api('cancelar', jp, { pedido: p10.id }); await api('cancelar', co, { pedido: (await api('pedido', co, nuevo({ cobrar: null }))).id });
  ok(await llega('jefe', 'Café Inventado canceló su solicitud') && avisos.filter((x) => x.a === 'tienda').length === nT, 'quien los quita ya no recibe avisos');
  }

  {
  const g = (await api('gente', jp)).gente, t = g.find((x) => x.rol === 'comercio'), r = g.find((x) => x.id === uno), mira = (ruta, id, c) => api(ruta + (ruta.includes('?') ? '&' : '?') + 'como=' + id, jp, c);
  ok(t && r && !g.some((x) => x.rol === 'jefe') && (await api('gente', co)).e === 403, 'la lista de «Ver como» solo la pide el jefe');
  const dt = await mira('datos', t.id), mr = await mira('mis', uno);
  ok(dt.yo?.nombre === t.nombre && dt.pedidos.length && dt.pedidos.every((x) => x.comercio === t.nombre) && dt.comercios.length === 0, 'como una tienda ve solo lo de esa tienda');
  ok(mr.nombre === r.nombre && Array.isArray(mr.pedidos), 'como un delivery ve lo que ese delivery lleva');
  const antes = (await api('datos', jp)).pedidos.length;
  ok((await mira('pedido', t.id, nuevo())).e === 403 && (await mira('posicion', uno, { lat: 10, lng: -66, precision: 5 })).e === 403 && (await mira('avisos', uno, {})).e === 403 && (await api('datos', jp)).pedidos.length === antes, 'mirando como otra persona no se cambia nada');
  ok((await api('datos?como=' + t.id, rd)).e === 403 && (await api('mis?como=' + uno, co)).e === 403 && (await mira('datos', 9999)).e === 404 && (await mira('gente', t.id)).e === 404, 'nadie más puede mirar como otra persona');
  }

  {
  // Pedidos reales de la app original: km y lo que cobró.
  const c = []; for (const [km, usd] of [[9.99, 3], [11.31, 3], [12.03, 3.01], [12.81, 3.2], [20.92, 5.23], [10.11, 3], [9.62, 3], [9.15, 3]]) { metros = km * 1000; const r = await api('cotizar', co, { de: { lat: 10.4, lng: -66.9 }, para: { lat: 10.5, lng: -66.8 } }); c.push(r.km === km && r.precio === usd); }
  ok(c.every(Boolean), 'el costo da lo mismo que la app original');
  metros = 20920;
  const p = await api('pedido', co, nuevo({ precio: 0.01 })), ve = async () => (await api('datos', jp)).pedidos.find((x) => x.id === p.id), a1 = (await ve()).precio;
  await api('precio', jp, { pedido: p.id, precio: 4 }); await api('pedido', jp, nuevo({ id: p.id, comercio: 'Café Inventado', nota: 'otra' })); const a2 = (await ve()).precio;
  metros = 12810; await api('pedido', jp, nuevo({ id: p.id, comercio: 'Café Inventado', para_punto: { lat: 10.51, lng: -66.84 } })); const a3 = (await ve()).precio;
  await api('pedido', jp, nuevo({ id: p.id, comercio: 'Café Inventado', para_punto: null })); const a4 = (await ve()).precio;
  ok(a1 === 5.23 && a2 === 4 && a3 === 3.2 && a4 === null, 'el costo sale solo, respeta el ajuste a mano y se recalcula si cambia el sitio');
  metros = 6230; await api('cancelar', jp, { pedido: p.id, id: p.id });
  ok((await api('cotizar', rd, {})).e === 403 && (await api('cotizar', '', {})).e === 401, 'cotizar es solo de DI RUTA y de las tiendas');
  }

  {
  const mi = (await api('entrar', '', { conciliacion: OTRO })).llave, d = await api('datos', mi), dj = await api('datos', jp);
  ok(mi && d.pedidos.length === dj.pedidos.length && d.repartidores.length === dj.repartidores.length && d.crm === false && dj.crm === true, 'Miller entra y ve los mismos pedidos que Juan Pablo');
  const cerradas = await Promise.all([['whatsapp'], ['chats'], ['chat?id=1'], ['usar?chat=1'], ['archivo?id=1'], ['whatsapp', {}], ['mensaje', { chat: 1, texto: 'x' }], ['chat', {}], ['leido', { chat: 1 }], ['olvidar', { chat: 1 }], ['listo', {}], ['borrar-listo', {}], ['clave-mapas', {}]].map(([x, c]) => api(x, mi, c)));
  ok(cerradas.every((x) => x.e === 403), 'Miller no llega a los chats de Juan Pablo ni a la clave del mapa');
  const p = await api('pedido', mi, nuevo()), v = await api('avisar', mi, { pedido: p.id, para: 'cliente' });
  ok(p.id && v.texto && v.conectado === false && (await api('avisar', mi, { pedido: p.id, para: 'cliente', texto: 'x' })).e === 403, 'Miller crea pedidos, y sus avisos no salen del WhatsApp de Juan Pablo');
  ok((await api('cancelar', mi, { pedido: p.id, id: p.id })).e === 200, 'y los puede cancelar');
  }

  {
  const K = 'x'.repeat(39);
  ok((await api('mapas', '', { que: 'mapa' })).clave === '' && (await api('mapas', jp)).puesta === false, 'sin clave de Google se usa el mapa gratis');
  ok((await api('clave-mapas', co, { clave: K })).e === 403 && (await api('clave-mapas', rd, { clave: K })).e === 403 && (await api('clave-mapas', jp, { clave: 'corta' })).e === 400, 'la clave solo la pone el jefe, y completa');
  await api('clave-mapas', jp, { clave: K });
  ok((await api('mapas', '', { que: 'mapa' })).clave === K && (await api('mapas', '', { que: 'busca' })).clave === K && (await api('mapas', '', { que: 'otra' })).e === 400, 'con clave, el mapa y el buscador la reciben');
  const g = await api('mapas', jp); ok(g.puesta && g.mapas === 1 && g.busquedas === 1 && !JSON.stringify(g).includes(K), 'cuenta cada uso');
  const mes = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }).slice(0, 7);
  execSync(`${W} d1 execute aurita-diruta --local --command "UPDATE ajustes SET valor='9000' WHERE clave='uso-mapa-${mes}'"`, { cwd: aqui, stdio: 'ignore' });
  ok((await api('mapas', '', { que: 'mapa' })).clave === '' && (await api('mapas', jp)).mapas === 9000, 'al llegar al tope gratis deja de usar Google');
  await api('clave-mapas', jp, { clave: '' }); ok(!(await api('mapas', jp)).puesta, 'se puede quitar');
  }

  await api('quitar', jp, { id: uno });
  ok((await api('mis', ru)).e === 401 && (await api('asignar', jp, { pedido: sin.id, repartidor: uno })).e === 404, 'al quitarlo queda fuera al momento');
  const viejo = (await api('enlace', jp, { id: dos })).enlace.split('#entrar=')[1];
  ok((await api('aceptar', '', { codigo: viejo })).llave && (await api('mis', rd)).e === 401, 'con un teléfono nuevo, el anterior queda afuera');
  ok((await api('datos?desde=2020-01-01&hasta=2020-01-31', jp)).pedidos.length === 0 && (await api('nada', jp)).e === 404, 'otro día sale vacío');
  ok((await fetch(S + '/__scheduled?cron=15+7+*+*+*')).ok && (await api('datos', jp)).pedidos.length > 0, 'la limpieza de la noche no toca los pedidos');
} catch (e) { console.error(e); fallas++; }
console.log(`\n${hechas} pruebas, ${fallas} fallas`);
if (dejar) { console.log('Servidor encendido en ' + S); process.on('SIGINT', () => fin(0)); } else fin(fallas ? 1 : 0);
