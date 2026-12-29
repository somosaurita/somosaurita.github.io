// Prueba DI RUTA completo en local con datos inventados.
//   node pruebas/probar.mjs          corre todo y termina
//   node pruebas/probar.mjs --dejar  deja el servidor encendido, con datos de muestra, para ver la pantalla
import { createServer } from 'node:http';
import { spawn, execSync } from 'node:child_process';
import { writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const aqui = fileURLToPath(new URL('..', import.meta.url)), dejar = process.argv.includes('--dejar');
const S = 'http://127.0.0.1:8799', W = process.env.WRANGLER || 'npx --yes wrangler@4.176.0', JP = 'a'.repeat(64), OTRO = 'b'.repeat(64);
let fallas = 0, hechas = 0, mapaCaido = false;
const ok = (c, t) => { hechas++; if (!c) fallas++; console.log((c ? 'bien  ' : 'FALLA ') + t); };
const falso = createServer((q, r) => {
  const pon = (e, x) => { r.writeHead(e, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); r.end(JSON.stringify(x)); };
  if (q.url.startsWith('/conc')) { const n = { [JP]: 'Juan Pablo', [OTRO]: 'Miller' }[(q.headers.authorization || '').slice(7)]; return n ? pon(200, { yo: { nombre: n } }) : pon(401, {}); }
  if (mapaCaido) return pon(500, {});
  pon(200, { code: 'Ok', routes: [{ distance: 6230 }] });
}).listen(8800);
rmSync(aqui + '.wrangler', { recursive: true, force: true });
writeFileSync(aqui + '.dev.vars', `ORIGEN=${process.env.ORIGEN || 'http://127.0.0.1:8766'}\nCONC_URL=http://127.0.0.1:8800/conc\nCALLES=http://127.0.0.1:8800\n`);
execSync(`${W} d1 migrations apply aurita-diruta --local`, { cwd: aqui, stdio: 'ignore', env: { ...process.env, CI: '1' } });
const srv = spawn(`${W} dev --port 8799 --ip 127.0.0.1 --test-scheduled`, { cwd: aqui, shell: true, stdio: 'ignore' });
const fin = (c) => { falso.close(); if (process.platform === 'win32') { try { execSync(`taskkill /pid ${srv.pid} /t /f`, { stdio: 'ignore' }); } catch {} } else srv.kill(); rmSync(aqui + '.dev.vars', { force: true }); process.exit(c); };
for (let i = 0; i < 120; i++) { try { await fetch(S); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
const api = async (ruta, llave, cuerpo) => {
  const r = await fetch(S + '/api/' + ruta, { method: cuerpo ? 'POST' : 'GET', headers: { ...(llave && { authorization: 'Bearer ' + llave }), 'content-type': 'application/json' }, body: cuerpo && JSON.stringify(cuerpo) });
  return { e: r.status, ...(await r.json()) };
};
let n = 0;
const nuevo = (o) => ({ marca: 'marca-de-prueba-' + ++n, comercio: 'Farmacia Muestra', de_dir: 'Chacao, av. Ejemplo', de_punto: { lat: 10.4955, lng: -66.8536 }, para: 'Cliente Inventado', telefono: '0414-000.00.01', para_dir: 'Altamira, calle Muestra', para_punto: { lat: 10.5037, lng: -66.8486 }, nota: '', precio: 2, cobrar: 35, ...o });

try {
  ok((await api('datos')).e === 401, 'sin entrar no se ve nada');
  ok((await api('entrar', '', { conciliacion: OTRO })).e === 401 && (await api('entrar', '', { conciliacion: 'c'.repeat(64) })).e === 401 && (await api('entrar', '', {})).e === 401, 'solo entra Juan Pablo');
  const jp = (await api('entrar', '', { conciliacion: JP })).llave;
  ok(jp, 'Juan Pablo entra con su sesión, sin clave');

  const a = await api('pedido', jp, nuevo()), rep = nuevo(); 
  let d = await api('datos', jp), p = d.pedidos[0];
  ok(p.id === a.id && p.estado === 'sin_asignar' && p.km === 6.2 && !p.km_aprox && p.precio === 2 && p.cobrar === 35 && p.dia === d.hoy && p.paquetes === 1 && p.de_horario === '', 'crea el pedido y calcula los km por calle');
  const [r1, r2] = await Promise.all([api('pedido', jp, rep), api('pedido', jp, rep)]);
  ok(r1.id === r2.id && (await api('datos', jp)).pedidos.length === 2, 'si el envío se repite no crea dos');
  ok((await api('pedido', jp, nuevo({ para: '' }))).e === 400 && (await api('pedido', jp, nuevo({ telefono: '123456' }))).e === 400 && (await api('pedido', jp, nuevo({ precio: -1 }))).e === 400 && (await api('pedido', jp, nuevo({ paquetes: 0 }))).e === 400 && (await api('pedido', jp, nuevo({ de_tel: '12' }))).e === 400 && (await api('pedido', jp, nuevo({ de_punto: { lat: 200, lng: 0 } }))).e === 400, 'no acepta datos incompletos ni teléfonos cortos');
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
  ok(p.comercio === 'Café Inventado' && p.precio === null, 'lo que pide sale a su nombre y sin ponerse precio');
  ok((await api('pedido?id=' + a.id, co)).e === 404 && (await api('foto?id=' + a.id, co)).e === 404 && (await api('cancelar', co, { pedido: sin.id })).e === 404 && (await api('pedido', co, nuevo({ id: sin.id }))).e === 404 && (await api('cuentas', co)).pedidos.length === 0, 'no toca pedidos de otro comercio');
  ok((await api('asignar', co, { pedido: pc.id, repartidor: dos })).e === 403 && (await api('precio', co, { pedido: pc.id, precio: 0 })).e === 403 && (await api('cuenta', co, {})).e === 403, 'ni asigna, ni pone precios, ni cierra cuentas');
  await api('asignar', jp, { pedido: pc.id, repartidor: dos }); await api('posicion', rd, PUNTO);
  d = await api('datos', co);
  ok(d.repartidores[0].lat === PUNTO.lat && !('telefono' in d.repartidores[0]) && (await api('cancelar', co, { pedido: pc.id })).e === 409 && (await api('pedido', co, nuevo({ id: pc.id }))).e === 409, 've por dónde va lo suyo, y ya asignado no lo cambia');
  await api('paso', rd, { pedido: pc.id, paso: 'recogido' }); await api('paso', rd, { pedido: pc.id, paso: 'entregado', pago: 'pago_movil', referencia: '001234' });
  d = await api('datos', co); c = await api('cuentas', co);
  ok(d.repartidores[0].lat === null && c.pedidos.length === 1 && c.pedidos[0].cobrado === 20 && c.personas.length === 1 && (await api('datos', jp)).repartidores.find((z) => z.id === dos).efectivo === 0, 'el Pago Móvil no queda en manos del repartidor');
  ok((await api('quitar', jp, { id: cafe })).e === 409, 'no deja quitar un comercio al que se le debe');

  await api('quitar', jp, { id: uno });
  ok((await api('mis', ru)).e === 401 && (await api('asignar', jp, { pedido: sin.id, repartidor: uno })).e === 404, 'al quitarlo queda fuera al momento');
  const viejo = (await api('enlace', jp, { id: dos })).enlace.split('#entrar=')[1];
  ok((await api('aceptar', '', { codigo: viejo })).llave && (await api('mis', rd)).e === 401, 'con un teléfono nuevo, el anterior queda afuera');
  ok((await api('datos?desde=2020-01-01&hasta=2020-01-31', jp)).pedidos.length === 0 && (await api('nada', jp)).e === 404, 'otro día sale vacío');
  ok((await fetch(S + '/__scheduled?cron=15+7+*+*+*')).ok && (await api('datos', jp)).pedidos.length > 0, 'la limpieza de la noche no toca los pedidos');
} catch (e) { console.error(e); fallas++; }
console.log(`\n${hechas} pruebas, ${fallas} fallas`);
if (dejar) { console.log('Servidor encendido en ' + S); process.on('SIGINT', () => fin(0)); } else fin(fallas ? 1 : 0);
