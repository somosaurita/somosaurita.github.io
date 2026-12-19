// Prueba Conciliación completa en local con datos inventados.
//   node pruebas/probar.mjs          corre todo y termina
//   node pruebas/probar.mjs --dejar  deja el servidor encendido para ver la pantalla
import { createHash, createCipheriv, pbkdf2Sync, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { spawn, execSync } from 'node:child_process';
import { writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { observacion, numero } from '../src/leer.js';

const aqui = fileURLToPath(new URL('..', import.meta.url)), dejar = process.argv.includes('--dejar');
const S = 'http://127.0.0.1:8795', W = process.env.WRANGLER || 'npx --yes wrangler@4.176.0';
let fallas = 0, hechas = 0;
const ok = (c, t) => { hechas++; if (!c) fallas++; console.log((c ? 'bien  ' : 'FALLA ') + t); };

/* ---------- lectura de la observación ---------- */
const obs = (asesor, detalle, ref, tasa, bs, com, usd) => ['19/12/2026', asesor, detalle, ref, tasa, bs, '', '', com, '', '', usd].join('\t');
let o = observacion(obs('YP', 'PAGO CLIENTE UNO IT 6424', '6261', '1.080', 'Bs1.484.000,00', 'Bs22.260,00', '$1.374,07'));
ok(o.tasa === 1080 && o.bolivares === 148400000 && o.comision === 2226000 && o.factura === 'IT 6424' && o.asesor === 'YP' && o.referencia === '6261', 'lee la observación del Excel');
ok(observacion(obs('MM', 'PAGO X IT 6526 EBC 1564', '1', '1.085', 'Bs10,00', '', '$1')).factura === 'IT 6526 · EBC 1564', 'lee dos facturas');
o = observacion('19/12/2026 IT TRASLADO A USDT 1647 1.114 Bs6.349.800,00 $5.700,00');
ok(o.tasa === 1114 && o.bolivares === 634980000 && o.referencia === '1647' && o.comision === null, 'lee una observación sin tabuladores');
ok(observacion('').bolivares === null && observacion(null).detalle === '', 'aguanta una observación vacía');
o = observacion('5/12/2026\tLY\tPAGO CLIENTE\tIT6911\t\t\t\t\tUSD  115,00', 44, 'RC');
ok(o.linea === 'maracaibo' && o.factura === 'IT 6911' && o.referencia === '', 'en efectivo lee la factura y que es de Maracaibo');
ok(observacion('5/12/2026\tGR\tPAGO CLIENTE IT 7242\t9911\t\t$391', 49, 'RC').linea === 'miller' && observacion(obs('YP', 'P', '1', '1.085', 'Bs10,00', '', '$1'), 51, 'RCBS').linea === 'italiana', 'sabe de quién es el ingreso por la columna');
ok(numero('1.080') === 1080 && numero('1080.5') === 1080.5 && numero('Bs2.170.000,50') === 2170000.5 && numero('—') === null, 'lee números');

/* ---------- servidor ---------- */
const mapa = { aura: {}, italiana: {} }, llaves = {}, panel = randomBytes(32);
for (const [u, clave] of [['juanpablo', 'clave-jp'], ['misael', 'clave-mis']]) {
  const sal = randomBytes(16), iv = randomBytes(12), k = pbkdf2Sync(clave, sal, 310000, 32, 'sha256'), c = createCipheriv('aes-256-gcm', k, iv);
  mapa.italiana[createHash('sha256').update('italiana-equipo:' + u).digest('hex')] = [sal.toString('base64'), Buffer.concat([iv, c.update(panel), c.final(), c.getAuthTag()]).toString('base64'), u];
  llaves[u] = { italiana: k.toString('base64') };
}
const falso = createServer((q, r) => { r.writeHead(200, { 'access-control-allow-origin': '*' }); r.end(JSON.stringify(mapa)); }).listen(8796);
rmSync(aqui + '.wrangler', { recursive: true, force: true });
writeFileSync(aqui + '.dev.vars', `SECRETO=prueba\nORIGEN=${process.env.ORIGEN || 'http://localhost:8791'}\nLLAVES_URL=http://127.0.0.1:8796/llaves.json\n`);
execSync(`${W} d1 migrations apply aurita-conciliacion --local`, { cwd: aqui, stdio: 'ignore', env: { ...process.env, CI: '1' } });
const srv = spawn(`${W} dev --port 8795 --ip 127.0.0.1`, { cwd: aqui, shell: true, stdio: 'ignore' });
const fin = (c) => { falso.close(); if (process.platform === 'win32') { try { execSync(`taskkill /pid ${srv.pid} /t /f`, { stdio: 'ignore' }); } catch {} } else srv.kill(); rmSync(aqui + '.dev.vars', { force: true }); process.exit(c); };
for (let i = 0; i < 120; i++) { try { await fetch(S); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
const api = async (ruta, llave, cuerpo) => {
  const r = await fetch(S + '/api/' + ruta, { method: cuerpo ? 'POST' : 'GET', headers: { ...(llave && { authorization: 'Bearer ' + llave }), 'content-type': 'application/json' }, body: cuerpo && JSON.stringify(cuerpo) });
  return { e: r.status, ...(await r.json()) };
};

try {
  ok((await api('datos?mes=2026-12')).e === 401, 'sin entrar no se ve nada');
  ok((await api('entrar', '', { usuario: 'misael', llaves: llaves.misael })).e === 401, 'quien no está en la lista no entra, aunque su clave sea buena');
  ok((await api('entrar', '', { usuario: 'juanpablo', llaves: llaves.misael })).e === 401, 'con la clave de otra persona no entra');
  ok((await api('entrar', '', { usuario: 'kelwin', clave: 'x' })).e === 401, 'Kelwin no entra sin crear su clave');
  const jp = (await api('entrar', '', { usuario: 'Juan Pablo', llaves: llaves.juanpablo })).llave;
  ok(jp, 'Juan Pablo entra con su clave del hub');

  const inv = await api('invitar', jp, { usuario: 'kelwin' }), codigo = inv.enlace.split('=')[1], clave = pbkdf2Sync('clave de kelwin', 'aurita-conciliacion:kelwin', 1000, 32, 'sha256').toString('base64');
  ok((await api('invitacion', '', { codigo })).nombre === 'Kelwin', 'la invitación dice para quién es');
  const ke = (await api('aceptar', '', { codigo, clave })).llave;
  ok(ke && (await api('aceptar', '', { codigo, clave })).e === 404, 'la invitación sirve una sola vez');
  ok((await api('entrar', '', { usuario: 'kelwin', clave })).llave, 'Kelwin vuelve a entrar con su clave');
  ok((await api('invitar', ke, { usuario: 'gabriela' })).e === 403, 'Kelwin no puede invitar');
  ok((await api('invitar', jp, { usuario: 'misael' })).e === 404, 'no se puede invitar a alguien de fuera de la lista');

  const pase = (await api('invitar', jp, { usuario: 'miller' })).enlace.split('=')[1];
  ok((await api('invitar', ke, { usuario: 'miller' })).e === 403, 'Kelwin no puede sacar un pase de Miller');
  const mi = await api('aceptar', '', { codigo: pase });
  ok(mi.llave && (await api('datos?mes=2026-12', mi.llave)).yo.nombre === 'Miller', 'Miller entra con su pase, sin clave');
  ok((await api('aceptar', '', { codigo: pase })).e === 404, 'el pase sirve una sola vez');
  ok((await api('aceptar', '', { codigo: 'null' })).e === 404 && (await api('aceptar', '', {})).e === 404, 'sin pase no se entra');
  ok((await api('entrar', '', { usuario: 'juanpablo', sesion: { aura: 'x' } })).e === 401, 'decir que eres Juan Pablo no basta');

  const con = (await api('conector', ke, {})).llave;
  ok((await api('datos?mes=2026-12', con)).e === 401, 'la llave del conector no deja ver nada');
  ok((await api('sincronizar', ke, { cajas: [] })).e === 401, 'solo un conector puede enviar datos');
  const dia = (f) => `/Date(${Date.parse(f + 'T05:00Z')})/`;
  let id = -900;
  const mov = (prefijo, numero, nat, valor, tercero, observacion_general, f = '2026-12-19') => ({ contabdetid: id++, fecha: dia(f), prefijo, numero, nat, valor, tercero, observacion_general });
  const filas = [
    mov('RCBS', 4127, 'D', 48, 'CLIENTE UNO', obs('GR', 'PAGO CLIENTE UNO IT 7263', '8330', '1.100', 'Bs52.800,00', 'Bs792,00', '$48,00')),
    mov('RCBS', 4128, 'D', 1301.03, 'CLIENTE DOS', obs('LY', 'PAGO CLIENTE DOS IT 6526 EBC 1564', '3374', '1.085', 'Bs2.170.000,00', '', '$2.000,00')),
    mov('RCEBC', 1281, 'D', 698.97, 'CLIENTE DOS', obs('LY', 'PAGO CLIENTE DOS IT 6526 EBC 1564', '3374', '1.085', 'Bs2.170.000,00', '', '$2.000,00')),
    mov('RCBS', 4126, 'D', 0, 'ANULADO', obs('', 'PENDIENTE', '1111', '1.080', 'Bs99.000,00', '', '$91,67'), '2026-12-18'),
    mov('RCBS', 4129, 'D', 41.3, 'SIN IDENTIFICAR', obs('', 'PENDIENTE', '4363', '1.080', 'Bs44.604,00', 'Bs669,06', '$41,30'), '2026-12-18'),
    mov('GV', 1600, 'C', -23.32, 'EMPRESA', '19/12/2026\tIT\tRECARGA CORPORATIVOS\t4218\t1.115\t\t\tBs26.000,00\tBs78,00\t\t\t$23,32'),
    mov('TRC', 236, 'C', 570, 'TRASLADO', obs('IT', 'TRASLADO DE BOLIVARES A USDT', '1647', '1.114', 'Bs634.980,00', '', '$570,00')),
  ];
  const cajas = [{ id: 51, nombre: 'SURAMERICANA BANESCO 6727', saldo: 1694.71, orden: 20 }, { id: 49, nombre: 'CAJA USDT', saldo: 8094.04, orden: 3 }, { id: 44, nombre: 'CAJA USD', saldo: 599, orden: 1 }, { id: 50, nombre: 'CAJA ZELLE', saldo: 0, orden: 4 }];
  const enviar = (f, caja = 51) => api('sincronizar', con, { cajas, movimientos: { caja, desde: '2026-12-01', hasta: '2026-12-31', filas: f } });
  ok((await enviar(filas)).cambios > 0, 'el conector envía');
  await enviar([mov('TRC', 236, 'D', 570, 'TRASLADO', obs('IT', 'TRASLADO DE BOLIVARES A USDT', '1647', '1.114', 'Bs634.980,00', '', '$570,00')),
    mov('RC', 5805, 'D', 543, 'CLIENTE TRES', obs('GR', 'PAGO CLIENTE TRES IT 7075-6780', '', '', '', '', '$543,00')), mov('PP', 310, 'C', 900, 'PROVEEDOR', obs('', 'PAGO PROVEEDOR', '', '', '', '', '$900,00'), '2026-12-17')], 49);
  let d = await api('datos?mes=2026-12', jp);
  ok(d.pos.length === 9 && d.cajas.length === 4 && d.cajas[0].id === 51, 'se ven los movimientos y las cajas, con Suramericana primero, sin los anulados');
  ok((await enviar(filas)).cambios === 0 && (await api('datos?mes=2026-12&v=' + d.v, jp)).igual, 'enviar lo mismo no cambia nada');
  ok(d.cajas[0].saldo_bs === null, 'sin saldo inicial no se inventa un saldo en bolívares');
  ok(d.pos.find((x) => x.documento === 'RCBS 4129').pendiente === 1 && d.pos.filter((x) => x.pendiente).length === 1, 'distingue el dinero sin identificar');
  const bs = async () => (await api('datos?mes=2026-12', jp)).cajas.find((x) => x.id === 51).saldo_bs;
  await api('saldo', ke, { caja: 51, real: 1000000 });
  ok(await bs() === 100000000, 'el saldo del banco queda como se escribió');
  ok((await api('saldo', ke, { caja: 49, real: 5 })).e === 404, 'una caja en dólares no lleva saldo en bolívares');

  filas.push(mov('RCBS', 4130, 'D', 60, 'CLIENTE CUATRO', obs('YP', 'PAGO CLIENTE CUATRO IT 7300', '5555', '1.100', 'Bs110.000,00', 'Bs1.650,00', '$100,00')));
  await enviar(filas);
  ok(await bs() === 110835000, 'un pago nuevo sube el saldo, menos la comisión del banco');
  filas.push(mov('RCEBC', 1282, 'D', 40, 'CLIENTE CUATRO', obs('YP', 'PAGO CLIENTE CUATRO IT 7300', '5555', '1.100', 'Bs110.000,00', 'Bs1.650,00', '$100,00')));
  await enviar(filas);
  ok(await bs() === 110835000, 'el mismo pago repartido en dos recibos no se suma dos veces');
  d = await api('datos?mes=2026-12', jp);
  const doc = (x) => d.pos.find((y) => y.documento === x);
  ok(doc('RCEBC 1282').saldo_bs === 110835000 && doc('RCBS 4130').saldo === 169471 - 4000 && doc('RCEBC 1282').saldo === 169471, 'cada movimiento dice cómo quedó la caja');
  ok(!doc('RCBS 4130').revisar && doc('TRC 236').valor === 57000, 'un pago repartido cuadra con la suma de sus recibos');
  const nota = (x) => api('nota', ke, { documento: 'RCEBC 1282', tasa_tipo: '', nota: '', linea: 'ebc', tasa: 1100, bolivares: 110000, comision: 1650, ...x });
  await nota({ comision: 2000 });
  ok(await bs() === 110800000, 'la comisión que el banco cobró después se corrige aquí');
  await nota({ bolivares: 44000 });
  d = await api('datos?mes=2026-12', jp);
  ok(doc('RCBS 4130').revisar && !doc('RCEBC 1282').revisar && await bs() === 110835000 + 4400000 - 165000, 'avisa cuando los bolívares no dan los dólares');
  ok((await nota({ bolivares: 0 })).e === 400 && (await nota({ linea: 'otra' })).e === 400, 'rechaza correcciones sin sentido');
  await nota({});
  ok(await bs() === 110835000, 'volver al valor de POS Gold quita la corrección');
  ok((await api('cuadre', ke, { cajas: [{ caja: 49, contado: 8090.04 }, { caja: 51, contado: 1108350 }] })).ok, 'guarda el cuadre');
  d = await api('datos?mes=2026-12', jp);
  ok(d.cuadres.length === 2 && d.cuadres.find((x) => x.caja === 49).sistema === 809404 && d.cuadres.find((x) => x.caja === 51).sistema === 110835000, 'el cuadre recuerda lo que decía el sistema');
  ok((await api('cuadre', ke, { cajas: [{ caja: 49, contado: 'x' }] })).e === 400, 'un cuadre sin números no se guarda');
  filas.splice(-2);
  await enviar(filas);
  ok(await bs() === 100000000, 'si en POS Gold lo quitan, el saldo vuelve');
  ok((await enviar([...filas, { ...filas[0], fecha: 'rara' }])).e === 400 && (await api('datos?mes=2026-12', jp)).pos.length === 9, 'si POS Gold cambia el formato no se borra nada');

  const a = { pedido: 'pedido-de-prueba-1', tipo: 'GF', fecha: '2026-12-19', caja: 51, moneda: 'VES', monto: 55000, tasa: 1100, tasa_tipo: 'negociada', quien: 'ARRIENDO', referencia: '9999', nota: 'diciembre' };
  ok((await api('anotar', ke, { ...a, tasa_tipo: '' })).e === 400, 'hay que decir si la tasa es negociada o personal');
  ok((await api('anotar', ke, { ...a, fecha: '2026-02-31' })).e === 400, 'rechaza una fecha que no existe');
  await api('anotar', ke, a); await api('anotar', ke, a);
  d = await api('datos?mes=2026-12', jp);
  ok(d.anotados.length === 1 && d.anotados[0].dolares === 5000 && d.anotados[0].por === 'Kelwin', 'anotar dos veces el mismo envío no duplica');
  ok(await bs() === 94500000, 'una salida anotada baja el saldo de una vez');
  ok((await api('anotar', ke, { ...a, pedido: 'pedido-de-prueba-2' })).e === 409, 'avisa si la referencia y el monto se repiten');
  filas.push(mov('GF', 88, 'C', 50, 'ARRIENDO', obs('IT', 'ARRIENDO', '9999', '1.100', 'Bs55.000,00', '', '$50,00')));
  await enviar(filas);
  d = await api('datos?mes=2026-12', jp);
  ok(d.anotados.length === 0 && await bs() === 94500000, 'al aparecer en POS Gold se une solo y no se cuenta doble');
  filas.pop(); await enviar(filas);
  ok((await api('datos?mes=2026-12', jp)).anotados.length === 1, 'si lo quitan de POS Gold vuelve a quedar pendiente');
  ok((await api('reportado', ke, { id: 1, documento: 'RCBN1' })).e === 404, 'no acepta un número que no existe en POS Gold');
  ok((await api('anular', ke, { id: 1, motivo: '' })).e === 400 && (await api('anular', ke, { id: 1, motivo: 'error' })).ok && await bs() === 100000000, 'anular pide motivo y devuelve el saldo');
  await api('anotar', ke, { pedido: 'pedido-de-prueba-3', tipo: 'TRC', fecha: '2026-12-19', caja: 51, destino: 49, moneda: 'VES', monto: 1000, tasa: 1000, tasa_tipo: 'personal' });
  ok(await bs() === 99900000, 'un traslado sale de la caja de origen');
  await api('nota', ke, { documento: 'RCBS 4127', tasa_tipo: 'personal', nota: 'revisado', linea: 'italiana' });
  d = await api('datos?mes=2026-12', jp);
  ok(d.pos.find((x) => x.documento === 'RCBS 4127').nota_por === 'Kelwin', 'la nota queda con su autor');
  for (let i = 0; i < 9; i++) await api('entrar', '', { usuario: 'gabriela', clave: 'x' });
  ok((await api('entrar', '', { usuario: 'gabriela', clave: 'x' })).e === 429, 'muchos intentos se frenan');
  if (!dejar) {
    await api('desconectar', jp, {});
    ok((await enviar(filas)).e === 401, 'un conector retirado ya no envía');
  }
  await api('salir', ke, {});
  ok((await api('datos?mes=2026-12', ke)).e === 401, 'salir cierra la sesión');
  if (dejar) writeFileSync(aqui + 'pruebas/llave.txt', jp);
} catch (e) { console.error(e); fallas++; }
console.log(`${hechas - fallas} de ${hechas} bien`);
if (dejar) console.log('Servidor encendido en ' + S); else fin(fallas ? 1 : 0);
