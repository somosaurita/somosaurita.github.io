// Prueba Conciliación completa en local con datos inventados.
//   node pruebas/probar.mjs          corre todo y termina
//   node pruebas/probar.mjs --dejar  deja el servidor encendido para ver la pantalla
import { createHash, createCipheriv, pbkdf2Sync, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { spawn, execSync } from 'node:child_process';
import { writeFileSync, rmSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { observacion, numero, filaApi, facturas } from '../src/leer.js';
import { unir } from '../src/api.js';
import { documento } from '../src/pdf.js';
import { hoy as hoyVe } from '../src/control.js';
import { ordenes } from '../restaurar.mjs';

const aqui = fileURLToPath(new URL('..', import.meta.url)), dejar = process.argv.includes('--dejar');
const S = 'http://127.0.0.1:8795', W = process.env.WRANGLER || 'npx --yes wrangler@4.176.0';
let fallas = 0, hechas = 0;
const ok = (c, t) => { hechas++; if (!c) fallas++; console.log((c ? 'bien  ' : 'FALLA ') + t); };

/** Una fila de «movimientos de caja» de POS Gold, lista para guardar: así quedaron los movimientos de antes. POS Gold da la fecha a medianoche de Colombia. */
function fila(m, caja) {
  const ms = Number(/\d{10,}/.exec(m.fecha)?.[0]), valor = Number(m.valor);
  if (!ms || !Number.isFinite(valor) || !m.prefijo || !/^[DC]$/.test(m.nat)) return null;
  const f = { id: caja + ':' + m.contabdetid, documento: m.prefijo + ' ' + m.numero, tipo: String(m.prefijo), nat: m.nat,
    fecha: new Date(ms - 5 * 3600000).toISOString().slice(0, 10), tercero: String(m.tercero || '').trim().slice(0, 160), valor: centavos(m.nat === 'C' ? Math.abs(valor) : valor),
    ...observacion(m.observacion_general, caja, String(m.prefijo)) };
  return { ...f, huella: JSON.stringify(Object.values(f)) };
}
const centavos = (x) => Math.round(Number(x) * 100);

/* ---------- cuadrar con POS Gold: qué se envía y qué se deja para una persona ---------- */
{
  const w = { Conciliacion: {}, location: { href: 'http://x/conciliacion/' } };
  new Function('window', 'location', 'document', readFileSync(aqui + '../conciliacion/cuadrar.js', 'utf8'))(w, w.location, { currentScript: { dataset: { posgold: 'https://pos' } } });
  ok(decodeURIComponent(w.Conciliacion.favorito()).endsWith('("https://pos","http://x/")'), 'el favorito sabe cuál es POS Gold y a dónde volver');
  const f = (d) => `/Date(${Date.parse(d + 'T05:00Z')})/`, m = (prefijo, numero, valor, dia = '2026-12-22') => ({ contabdetid: numero, prefijo, numero, nat: valor > 0 || prefijo.startsWith('RC') ? 'D' : 'C', fecha: f(dia), valor });
  const p = (documento, valor, fecha = '2026-12-22') => ({ documento, tipo: documento.split(' ')[0], caja: 1, nat: documento.startsWith('RC') ? 'D' : 'C', fecha, valor });
  const plan = (pos, movimientos, saldo, mas = 0) => w.Conciliacion.plan(pos, [{ id: 1, saldo }], { desde: '2026-11-01', cajas: [{ id: 1, inicial: 100, final: 100 + movimientos.reduce((t, x) => t + x.valor, 0) + mas, movimientos }] }, '2026-12-24');
  let r = plan([p('RC 1', 5000), p('RC 2', 3000), p('GV 3', 700)], [m('RC', 1, 50.2), m('RC', 2, 30), m('GV', 3, 0), m('TRC', 4, -20), m('RC', 5, 9)], 17300);
  ok(r.traslados.join() === 'TRC 4' && r.centavos.join() === 'RC 1' && r.anulados.join() === 'GV 3' && r.recientes.join() === 'RC 5' && !r.revisar.length && r.enviar.length === 3, 'el cuadre separa traslados, centavos, anulados y recientes');
  r = plan([p('RC 1', 5000), p('GV 9', 700)], [m('RC', 1, 50)], 14300);
  ok(r.anulados.join() === 'GV 9' && r.enviar[0].valor === 0, 'lo que ya no está allá se quita si la caja da exacto');
  r = plan([p('RC 1', 5000), p('GV 9', 700)], [m('RC', 1, 50)], 14999);
  ok(!r.enviar.length && r.revisar.length === 1, 'si la caja no da exacto, no se quita: se avisa');
  r = plan([p('RC 1', 5000), p('RC 8', 700, '2026-12-24')], [m('RC', 1, 90), m('TRC', 2, 10, '2026-12-20'), m('RC', 3, 5, '2026-12-01')], 15700);
  ok(!r.enviar.length && r.revisar.map((x) => x.documento).join() === 'RC 1,TRC 2,RC 3', 'otro monto, un traslado viejo o un recibo viejo que falta: solo se avisa');
  let e = ''; try { plan([], [m('RC', 1, 50)], 0, 30); } catch (x) { e = x.message; }
  ok(/No cambié nada/.test(e), 'con la lectura incompleta no se toca nada');
  // El favorito corre en una sola línea dentro de POS Gold: se ejecuta tal como queda.
  const tocar = async (falla, otra) => {
    const reloj = {};
    const W = { postMessage: (d) => { W.d = d; } }, pide = [];
    const colombia = (n) => { const s = new Date(n - 5 * 36e5).toISOString(); return s.slice(8, 10) + '-' + s.slice(5, 7) + '-' + s.slice(0, 4) + ' ' + s.slice(11, 19); };
    // 400 peticiones de una persona que solo mira y un cambio al principio: hay que partir la búsqueda para llegar a él.
    const T = Math.floor(Date.now() / 1000) * 1000 - 2 * 864e5, todo = [...Array.from({ length: 400 }, (_, i) => [T + 6e5 + i * 3e5, 'MIRA', 'GET', 'GetDetalles/9']), [T + 5000, 'KELWINX', 'GET', 'GetDetalles/77'], [T, 'KELWINX', 'POST', 'UpdateEncabezado']].sort((a, b) => b[0] - a[0]);
    const registro = (u) => { const q = new URL(u, 'https://pos').searchParams, a = Date.parse(q.get('FechaInicial') + '-05:00'), b = Date.parse(q.get('FechaFinal') + '-05:00'); return { Data: /Recibo/.test(q.get('Peticion')) ? todo.filter((x) => x[0] >= a && x[0] <= b).slice(0, 300).map((x) => ({ usuario: x[1], Inicio: colombia(x[0]), metodo: x[2], url: 'https://pos/Tesoreria/Recibo/' + x[3] })) : [] }; };
    W.T = T;
    const lee = async (u) => { pide.push(u); if (/CajaTraslado|Auditoria/.test(u) && falla) throw 1; if (/Auditoria/.test(u)) return { json: async () => registro(u) }; if (/(Recibo|Pago).DataIndex/.test(u)) return { json: async () => (/Recibo/.test(u) ? [{ id: 77, Documento: 'RC - 8' }, { id: 9, Documento: 'RC - 9' }] : []) }; return { json: async () => (/GetDataIndex/.test(u) ? [{ cajaid: 1, saldo: reloj.saldo || 0 }] : /CajaTraslado/.test(u) ? [{ Documento: 'TRC - 4', Usuario_Creacion: 'KELWIN DE PRUEBA' }] : { SaldoInicial_vr: 100, SaldoFinal_vr: 80, Movimientos: [m('TRC', 4, -20)] }) }; };
    new Function('location', 'open', 'alert', 'fetch', 'addEventListener', 'window', 'document', 'setInterval', 'clearInterval', decodeURIComponent(w.Conciliacion.favorito().slice(11)))({ origin: 'https://pos' }, () => W, () => {}, lee, (t, g) => setTimeout(() => g({ source: W, origin: 'http://x', data: 'aurita-lista' }), 5), reloj, {}, (g, t) => { reloj.g = g; reloj.t = t; return 1; }, () => { reloj.alto = 1; });
    for (let i = 0; i < 100 && !W.d; i++) await new Promise((z) => setTimeout(z, 5));
    if (otra) {
      for (let i = 0; i < 100 && !reloj.g; i++) await new Promise((z) => setTimeout(z, 5));
      const quieto = pide.length; W.d = null; await reloj.g(); reloj.quieto = pide.slice(quieto).length === 1 && !W.d;
      reloj.saldo = 5; const antes = pide.length; await reloj.g();
      for (let i = 0; i < 100 && !W.d; i++) await new Promise((z) => setTimeout(z, 5));
      const l = [W.d, pide.slice(antes), reloj.t]; W.closed = true; await reloj.g(); return [...l, reloj.alto, reloj.quieto];
    }
    return [W.d, pide, W.T];
  };
  const [d1, u1, T1] = await tocar(), [d2] = await tocar(true), pl = (d) => w.Conciliacion.plan([], [{ id: 1, saldo: 10000 }], d, '2026-12-24').enviar;
  ok(!d1.error && pl(d1)[0].usuario === 'KELWIN DE PRUEBA' && u1.length > 7 && u1.every((x) => /^\/(Tesoreria\/(CajaControl\/Get|(CajaTraslado|Recibo|Pago)\/DataIndex\?)|AuditoriaPeticion\/GetData\?)/.test(x)), 'el favorito trae quién hizo cada traslado y solo consulta');
  const [d5, u5, cada, alto, quieto] = await tocar(false, true);
  ok(pl(d5).length === 1 && cada === 30000 && quieto && u5.length > 1 && !u5.some((x) => /Auditoria/.test(x)) && alto === 1, 'mira los saldos cada 30 segundos, trae todo solo si uno cambió y para si cierran la pantalla');
  ok(JSON.stringify(w.Conciliacion.quienes(d1)) === JSON.stringify([['RC 8', 'KELWINX', T1 + 5000, 0]]), 'dice quién guardó cada recibo, no quién solo lo miró, aunque haya cientos de renglones');
  const R = (u, s, me, p) => [u, '28-12-2026 10:00:' + s, me, 'https://pos/Tesoreria/' + p], q2 = w.Conciliacion.quienes({ docs: [[5, 'GV - 1'], [6, 'RC - 2']], registro: [R('A', '01', 'POST', 'Pago/CrearPago'), R('B', '02', 'GET', 'Recibo/GetDetalles/6'), R('A', '03', 'GET', 'Pago/ReContabilizarPago/5'), R('B', '04', 'GET', 'Recibo/ReContabilizarRecibo?id=6'), R('B', '05', 'GET', 'Recibo/GetDetalles/6'), R('B', '06', 'GET', 'Recibo/ReContabilizarRecibo?id=99')] });
  const q4 = w.Conciliacion.quienes({ docs: [[5, 'RC - 5'], [6, 'RC - 6']], registro: [R('A', '01', 'POST', 'Recibo/Anular'), R('A', '02', 'GET', 'Recibo/GetDetalles/6'), R('B', '03', 'POST', 'Recibo/Anular?id=5&x=1'), R('C', '04', 'POST', 'Recibo/DeleteDetalle/40'), R('C', '05', 'POST', 'Recibo/UpdateEncabezado'), R('C', '06', 'GET', 'Recibo/GetInfo?id=6&tipodocumentoid='), R('C', '07', 'GET', 'Recibo/GetDetalles/6')] });
  ok(q4.map((x) => x[0] + x[1] + x[3]).join() === 'RC 5B1,RC 6C1', 'una anulación sin número no se le carga a nadie; con número, a quien la hizo');
  ok(q2.map((x) => x[0] + x[1]).join() === 'GV 1A,RC 2B' && q2[0][2] === Date.parse('2026-12-28T15:00:03Z') && !w.Conciliacion.quienes({}).length, 'no mezcla a dos personas y pasa la hora de Colombia');
  ok(!d2.error && !d2.registro && pl(d2).length === 1 && !pl(d2)[0].usuario, 'si POS Gold no da los nombres, el cuadre sigue igual');
}

/* ---------- pegar renglones del Excel ---------- */
{
  const w = { Conciliacion: {} }; new Function('window', readFileSync(aqui + '../conciliacion/pegar.js', 'utf8'))(w);
  const cj = [{ id: 51, nombre: 'SURAMERICANA BANESCO 6727', bolivares: 1 }, { id: 49, nombre: 'CAJA USDT', bolivares: 0 }, { id: 44, nombre: 'CAJA USD', bolivares: 0 }, { id: 55, nombre: 'CAJA DIVISA EFECTIVO MCBO', bolivares: 0 }];
  const t = ['FECHA\tASESOR\tDESCRIPCION\tREF', '28/12/2026\tLY  \tPAGO CLIENTE UNO IT 6891 ABONO\t1746\t1.100\tBs2.797.500,00\t\t\tBs41.962,50\t\t\t$2.543,18', '\tMM\tPAGO CLIENTE DOS EBC 1494-1503\t3602\t1.090\t\tBs545.000,00\t\t\t\tRCBN4255\t$500,00',
    '28/12/2026\tIT\tTRASLADO DE BOLIVARES A USDT \t7183\t1.105\t\t\tBs16.994.900,00\tBs14,00\t\t\t$15.380,00', '22/12/2026\tIT\tABONO A BODEGA \t0113\t1.092\t\t\tBs4.000.000,00\tBs12.000,00\t\tPP1180\t$3.663,00',
    '12/21/2026\tLC\tPAGO CLIENTE TRES \t"IT \nIT 6756 - 6797 ABONO"\t\t\t USD  4.680,00', '24/12/2026\tIT\tGV MANTENIMIENTO\t-\t\t\t\t\t\t\t USD  30,00', 'TOTAL\t\t\t\t\t9'].join('\r\n');
  const r = w.Conciliacion.leerFilas(t, cj, null), l = r.lista;
  ok(l.length === 6 && r.sin === 2, 'pegar lee los renglones y cuenta los que no entiende');
  ok(l[0].tipo === 'RCBS' && l[0].fecha === '2026-12-28' && l[0].quien === 'CLIENTE UNO' && l[0].factura === 'IT 6891' && l[0].nota === 'ABONO' && l[0].monto === 2797500 && l[0].tasa === 1100 && l[0].comision === 41962.5 && l[0].asesor === 'LY' && l[0].caja === 51, 'un ingreso en bolívares llega completo');
  ok(l[1].tipo === 'RCEBC' && l[1].fecha === '2026-12-28' && l[1].factura === 'EBC 1494-1503' && l[1].monto === 545000, 'la columna de EBC es de AURA');
  ok(l[2].tipo === 'TRC' && l[2].destino === 49 && l[2].comision === 14 && l[3].tipo === 'PP' && l[3].monto === 4000000, 'traslados y pagos a proveedor');
  ok(l[4].tipo === 'RC' && l[4].caja === 44 && l[4].monto === 4680 && l[4].fecha === '2026-12-21' && !l[4].tasa && /6756/.test(l[4].factura) && l[5].tipo === 'GV' && l[5].monto === 30 && !l[5].referencia, 'los de dólares van a su caja');
  ok(w.Conciliacion.leerFilas(t, cj, cj[3]).lista[4].caja === 55, 'con una caja elegida, van a esa');
  const p = (documento, o) => ({ documento, caja: 51, nat: 'D', fecha: '2026-12-28', cuenta: 1, bolivares: null, valor_total: 0, referencia: '', tercero: '', detalle: '', ...o });
  w.Conciliacion.marcarYa(l, [p('RCBS 4259', { referencia: '1746', bolivares: 279750000 }), p('RC 1', { caja: 44, fecha: '2026-12-21', valor_total: 468000, tercero: 'CLIENTE TRES' }), p('RCEBC 9', { referencia: '9999', bolivares: 54500000 })], []);
  ok(l[0].ya === 'RCBS 4259' && l[4].ya === 'RC 1' && l.filter((x) => x.ya).length === 2, 'reconoce los que ya están y no confunde otra referencia');
  const dos = [0, 1].map((i) => ({ ...l[4], ya: '', quien: ['ANA LOPEZ', 'LUIS PEREZ'][i], monto: 100 }));
  w.Conciliacion.marcarYa(dos, [p('RC 2', { caja: 44, fecha: '2026-12-21', valor_total: 10000, tercero: 'LUIS PEREZ' })], []);
  ok(!dos[0].ya && dos[1].ya === 'RC 2', 'dos pagos iguales el mismo día no se confunden');
}

/* ---------- lectura de la observación ---------- */
const obs = (asesor, detalle, ref, tasa, bs, com, usd) => ['19/12/2026', asesor, detalle, ref, tasa, bs, '', '', com, '', '', usd].join('\t');
let o = observacion(obs('YP', 'PAGO CLIENTE UNO IT 6424', '6261', '1.080', 'Bs1.484.000,00', 'Bs22.260,00', '$1.374,07'));
ok(o.tasa === 1080 && o.bolivares === 148400000 && o.comision === 2226000 && o.factura === 'IT 6424' && o.asesor === 'YP' && o.referencia === '6261', 'lee la observación del Excel');
ok(observacion(obs('MM', 'PAGO X IT 6526 EBC 1564', '1', '1.085', 'Bs10,00', '', '$1')).factura === 'IT 6526 · EBC 1564', 'lee dos facturas');
o = observacion('19/12/2026 IT TRASLADO A USDT 1647 1.114 Bs6.349.800,00 $5.700,00');
ok(o.tasa === 1114 && o.bolivares === 634980000 && o.referencia === '1647' && o.comision === null, 'lee una observación sin tabuladores');
o = observacion('28/09/2026\tIT\tDIFERENCIA CAMBIARIA 28/09/2026\t\t975\t\t\t\t\t$20,80\t\t$0,00\t$0,00\tBs1.962.000,38', 51, 'GV');
ok(o.bolivares === null && o.comision === null, 'el saldo copiado de la hoja no es un pago');
o = observacion('21/9/2026\tIT\tTRASLADO A USDT\t2460\t955\t\t\tBs9.998.850,00\t\t\t\t$10.470,00\t$0,00\tBs724.823,55', 51, 'TRC');
ok(o.bolivares === 999885000 && o.comision === null && observacion('21/9/2026 IT TRASLADO A USDT 2460 955 Bs9.998.850,00 Bs724.823,55', 51, 'TRC').comision === null, 'el saldo copiado de la hoja no es una comisión');
ok(observacion('').bolivares === null && observacion(null).detalle === '', 'aguanta una observación vacía');
o = observacion('5/12/2026\tLY\tPAGO CLIENTE\tIT6911\t\t\t\t\tUSD  115,00', 44, 'RC');
ok(o.linea === 'maracaibo' && o.factura === 'IT 6911' && o.referencia === '', 'en efectivo lee la factura y que es de Maracaibo');
ok(observacion('5/12/2026\tGR\tPAGO CLIENTE IT 7242\t9911\t\t$391', 49, 'RC').linea === 'miller' && observacion(obs('YP', 'P', '1', '1.085', 'Bs10,00', '', '$1'), 51, 'RCBS').linea === 'italiana', 'sabe de quién es el ingreso por la columna');
ok(numero('1.080') === 1080 && numero('1080.5') === 1080.5 && numero('Bs2.170.000,50') === 2170000.5 && numero('—') === null, 'lee números');

/* ---------- documentos de la API ---------- */
const api1 = (doc, caja, neto, o) => filaApi(doc, { neto, tercero: 'X', fecha: '2026-12-19', observacion: o }, caja);
let q = api1('RCBS 1', 51, 92, '19/12/2026  PENDIENTE  2491 1.115 Bs102.580,00   Bs1.538,70   $92,45');
ok(q.asesor === '' && q.detalle === 'PENDIENTE' && q.referencia === '2491' && q.tasa === 1115 && q.bolivares === 10258000 && q.comision === 153870 && q.linea === 'italiana' && q.valor === 9245 && q.exacto, 'la API sin tabuladores se lee igual, y con sus centavos');
q = api1('RC 1', 55, 160, '19/12/2026 YP PAGO CLIENTE CINCO   IT7261      USD  160,00');
ok(q.asesor === 'YP' && q.factura === 'IT 7261' && q.linea === 'maracaibo' && q.valor === 16000, 'lee el efectivo de Maracaibo');
ok(api1('RC 1', 49, 43, '19/12/2026 GR  PAGO CLIENTE IT 7233    $43').linea === 'miller' && api1('RC 1', 49, 153, '9/12/2026 GR  PAGO CLIENTE IT 7149 13HLZ  $153').linea === 'italiana', 'sabe de quién es el USDT, con y sin referencia');
q = api1('RC 1', 49, 90, '9/12/2026 GR  PAGO CLIENTE IT 4501 - 5813    $90');
ok(q.factura === 'IT 4501 - 5813' && q.referencia === '' && q.linea === 'miller' && !q.exacto, 'una lista de facturas no es una referencia');
const de = (caja, o) => api1('RC 1', caja, 1, o).linea;
ok(de(49, '7/12/2026 IT CARTERA RECEIVE     $1') === 'miller' && de(49, '10/12/2026 IT REINTEGRO GV1498    $6') === 'miller' && de(49, '9/12/2026 LC PAGO X IT  5991    $600') === 'miller' && de(44, '12/12/2026 LC PAGO X  IT 4501 - 5813    USD  340,00') === 'miller'
  && de(55, '7/12/2026 LY   PAGO X   IT 7012      USD  185,00') === 'maracaibo' && de(44, '5/12/2026 GR  PAGO X IT   USD  164') === 'italiana' && de(44, '9/12/2026 GR  PAGO X  IT6912   USD  242') === 'italiana', 'de quién es el ingreso, en los casos raros');
ok(api1('GV 1', 44, -5, 'gasto').valor === -500 && api1('GV 1', 44, 22033, '').valor === 2203300, 'sin observación usa el monto del documento');
const casilla = (x, alto, h, ...l) => `q ${x} ${(alto - h).toFixed(3)} 50.1 ${h.toFixed(3)} re W n\r\n` + l.map((t) => `BT /F3 8.9 Tf 0 0 0 rg 407.4 TL ${x} 1.0 Td (${t.replace(/[()\\]/g, '\\$&')}) Tj T* ET\r\n`).join('') + 'Q\r\n';
const pdf = (...pags) => Buffer.concat([Buffer.from('%PDF-1.3\n'), ...pags.map((t) => { const z = deflateSync(Buffer.from(t, 'latin1')); return Buffer.concat([Buffer.from(`5 0 obj\n<< /Length ${z.length} /Filter /FlateDecode >>\nstream\r\n`), z, Buffer.from('\r\nendstream\r\nendobj\n')]); })]).toString('base64');
const etiquetas = casilla(65, 743.9, 11.7, 'Tercero Nit:') + casilla(65, 719.8, 11.7, 'Tercero:') + casilla(65, 759.6, 11.7, 'Fecha:') + casilla(393, 742.9, 11.7, 'Caja:') + casilla(65, 703, 11.7, 'Observaci\xf3n:') + casilla(60, 628.6, 17, 'TOTAL');
// Los recibos en divisas salen en dos hojas: la caja y el número caen en la segunda.
const recibo = (n, fecha, tercero, caja, neto, ...o) => pdf(etiquetas + casilla(129, 743.9, 11.7, '123') + casilla(129, 719.8, 11.7, tercero) + casilla(129, 759.6, 11.7, fecha) + casilla(363, 628.6, 17, neto) + casilla(439, 628.6, 17, '0'),
  casilla(58, 628.6, 17, neto) + casilla(58, 742.9, 20, ...caja) + casilla(58, 759.6, 11.7, String(n)) + casilla(58, 703, 11.7, ...o));
const blanco = pdf(etiquetas + casilla(58, 742.9, 11.7, ' - ')), BANCO = ['6727 - SURAMERICANA ', 'BANESCO 6727'], USDT = ['USDT  - CAJA USDT'];
q = await documento(recibo(77, '09/Dec/2026', 'JOS\xc9 (DOS)', BANCO, '1,027', '9/12/2026 YP PAGO ', 'JOSE   IT7261      USD  1.027,00'));
ok(q.numero === 77 && q.fecha === '2026-12-09' && q.tercero === 'JOSÉ (DOS)' && q.caja === 'SURAMERICANA BANESCO 6727' && q.neto === 1027 && q.observacion === '9/12/2026 YP PAGO JOSE   IT7261      USD  1.027,00', 'lee el documento aunque salga en dos hojas');
ok((await documento(blanco)).anulado && (await documento(pdf(casilla(1, 9, 9, 'otra cosa')))).motivo === 'otra cosa', 'distingue un anulado de algo que no se entiende');

/* ---------- servidor ---------- */
const mapa = { aura: {}, italiana: {} }, llaves = {}, panel = randomBytes(32);
for (const [u, clave] of [['juanpablo', 'clave-jp'], ['misael', 'clave-mis']]) {
  const sal = randomBytes(16), iv = randomBytes(12), k = pbkdf2Sync(clave, sal, 310000, 32, 'sha256'), c = createCipheriv('aes-256-gcm', k, iv);
  mapa.italiana[createHash('sha256').update('italiana-equipo:' + u).digest('hex')] = [sal.toString('base64'), Buffer.concat([iv, c.update(panel), c.final(), c.getAuthTag()]).toString('base64'), u];
  llaves[u] = { italiana: k.toString('base64') };
}
const SESIONES = Object.fromEntries(['juanpablo de antes', 'miller de antes', 'misael de antes', 'kelwin de antes', 'juanpablo nueva'].map((x) => ['Bearer ' + createHash('sha256').update(x).digest('hex'), { usuario: x.split(' ')[0], desde: x.endsWith('nueva') ? Date.parse('2026-12-22') : Date.parse('2026-12-18') }]));
// POS Gold inventado: entrada con letras, sesión que se puede cerrar y las cajas.
const PG = { cajas: [], traslados: [], pide: [], viva: '', cae: false, entradas: 0 };
const posgold = createServer(async (q, r) => {
  const u = new URL(q.url, 'http://x'), c = q.headers.cookie || '', json = (o) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); };
  PG.pide.push(q.method + ' ' + u.pathname);
  if (u.pathname === '/DefaultCaptcha/Generate') { r.writeHead(c.includes('ASP.NET_SessionId=s1') && /User.Login/.test(q.headers.referer || '') ? 200 : 500, { 'content-type': 'image/gif' }); return r.end(Buffer.from('R0lGODlhAQABAAAAACw=', 'base64')); }
  if (u.pathname === '/User/Login') {
    if (q.method === 'POST') {
      let t = ''; for await (const x of q) t += x;
      const b = new URLSearchParams(t);
      if (b.get('CaptchaInputText') === 'ABCDEF' && b.get('CaptchaDeText') === 'cod1' && b.get('__RequestVerificationToken') === 'ficha1' && b.get('Empresa_nit') === '12345' && ['lector/inventada', 'otra/Clave + rara&=ñ'].includes(PG.quien = b.get('UserName') + '/' + b.get('Password')) && c.includes('ficha=f1')) {
        PG.viva = 'v' + ++PG.entradas; r.writeHead(302, { location: '/', 'set-cookie': ['auth=' + PG.viva + '; path=/; HttpOnly', 'ficha=; expires=Thu, 01 Jan 1970 00:00:00 GMT'] }); return r.end();
      }
      r.writeHead(200, { 'content-type': 'text/html' }); return r.end('<div class="validation-summary-errors text-danger"><ul><li>' + (b.get('CaptchaInputText') === 'MALCLAVE' ? 'Usuario inactivo' : 'El captcha no es correcto') + '</li></ul></div>');
    }
    r.writeHead(200, { 'content-type': 'text/html', 'set-cookie': ['ASP.NET_SessionId=s1; path=/', 'ficha=f1; path=/'] });
    return r.end('<form><input name="__RequestVerificationToken" type="hidden" value="ficha1" /><img id="CaptchaImage" src="/DefaultCaptcha/Generate?t=cod1"/><input id="CaptchaDeText" name="CaptchaDeText" type="hidden" value="cod1" /></form>');
  }
  if (!PG.viva || !c.includes('auth=' + PG.viva) || c.includes('ficha=')) { r.writeHead(302, { location: '/User/Login?ReturnUrl=x' }); return r.end(); }
  if (PG.cae) { r.writeHead(500); return r.end('x'); }
  if (u.pathname.endsWith('/GetDataIndex')) return json({ Cajas: PG.cajas.map((x) => ({ cajaid: x.id, saldo: x.saldo })) });
  if (u.pathname.endsWith('/GetMovimientos')) { const x = PG.cajas.find((y) => y.id === Number(u.searchParams.get('cajaid'))); return json({ SaldoInicial_vr: x.saldo - x.mov.reduce((t, m) => t + m.valor, 0), SaldoFinal_vr: x.saldo, Movimientos: x.mov }); }
  if (u.pathname.endsWith('/CajaTraslado/DataIndex')) return json({ Data: PG.traslados });
  json({ Data: [] });
}).listen(8797);
const falso = createServer((q, r) => { if (q.url === '/api/toca') { const s = SESIONES[q.headers.authorization]; r.writeHead(s ? 200 : 401); return r.end(JSON.stringify(s || {})); }
  r.writeHead(200, { 'access-control-allow-origin': '*' }); r.end(JSON.stringify(mapa)); }).listen(8796);
rmSync(aqui + '.wrangler', { recursive: true, force: true });
writeFileSync(aqui + '.dev.vars', `SECRETO=prueba\nORIGEN=${process.env.ORIGEN || 'http://localhost:8791'}\nLLAVES_URL=http://127.0.0.1:8796/llaves.json\nCRM_URL=http://127.0.0.1:8796\nPOSGOLD_URL=http://127.0.0.1:8797\nPOSGOLD_USUARIO=lector\nPOSGOLD_CLAVE=inventada\n`);
// El CRM de verdad, con su propia base, para probar el cruce de punta a punta. Va sin la IA ni sus otros servidores.
const CONF = '-c prueba.jsonc', CRM = '-c prueba-crm.jsonc -c prueba-datos.jsonc';
// Del servidor de datos, solo la puerta de las cajas.
writeFileSync(aqui + 'prueba-datos.mjs', "export { ParaCajas } from '../datos-servidor/src/cajas.js';\nexport default { fetch: () => new Response('') };\n");
writeFileSync(aqui + 'prueba-datos.jsonc', JSON.stringify({ name: 'aurita-datos', main: 'prueba-datos.mjs', compatibility_date: '2026-12-01', compatibility_flags: ['nodejs_compat'] }));
writeFileSync(aqui + 'prueba.jsonc', readFileSync(aqui + 'wrangler.jsonc', 'utf8').replace('PENDIENTE', 'conciliacion').replace('COPIAS_ID', 'copias'));
writeFileSync(aqui + 'prueba-crm.jsonc', JSON.stringify({ name: 'aurita-crm', main: '../crm-servidor/src/index.js', compatibility_date: '2026-12-01', d1_databases: [{ binding: 'DB', database_name: 'aurita-crm', database_id: 'crm', migrations_dir: '../crm-servidor/migraciones' }] }));
for (const [b, c] of [['aurita-conciliacion', CONF], ['aurita-crm', '-c prueba-crm.jsonc']]) execSync(`${W} d1 migrations apply ${b} --local ${c}`, { cwd: aqui, stdio: 'ignore', env: { ...process.env, CI: '1' } });
const srv = spawn(`${W} dev ${CONF} ${CRM} --port 8795 --test-scheduled --ip 127.0.0.1`, { cwd: aqui, shell: true, stdio: 'ignore' });
const fin = (c) => { falso.close(); posgold.close(); posgold.closeAllConnections(); if (process.platform === 'win32') { try { execSync(`taskkill /pid ${srv.pid} /t /f`, { stdio: 'ignore' }); } catch {} } else srv.kill(); for (const x of ['.dev.vars', 'prueba.jsonc', 'prueba-crm.jsonc', 'prueba-datos.jsonc', 'prueba-datos.mjs']) rmSync(aqui + x, { force: true }); process.exit(c); };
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
  const comoK = await api('datos?mes=2026-12&como=kelwin', jp);
  ok(comoK.yo?.nombre === 'Kelwin' && !comoK.yo.invita && !comoK.yo.aviso && (await api('datos?mes=2026-12', jp)).yo.nombre === 'Juan Pablo', 'Juan Pablo ve Conciliación como Kelwin y vuelve a su vista');
  ok((await api('enterado?como=kelwin', jp, {})).e === 403 && (await api('datos?mes=2026-12&como=miller', ke)).e === 403 && (await api('datos?mes=2026-12&como=misael', jp)).e === 404, 'viendo como otro no se guarda nada, y Kelwin no puede ver como nadie');
  const mi = await api('aceptar', '', { codigo: pase });
  ok(mi.llave && (await api('datos?mes=2026-12', mi.llave)).yo.nombre === 'Miller', 'Miller entra con su pase, sin clave');
  ok((await api('aceptar', '', { codigo: pase })).e === 404, 'el pase sirve una sola vez');
  ok((await api('aceptar', '', { codigo: 'null' })).e === 404 && (await api('aceptar', '', {})).e === 404, 'sin pase no se entra');
  ok((await api('entrar', '', { usuario: 'juanpablo', sesion: { aura: 'x' } })).e === 401, 'decir que eres Juan Pablo no basta');

  const crm = (c) => api('entrar', '', { crm: createHash('sha256').update(c).digest('hex') });
  const solo = await crm('juanpablo de antes');
  ok(solo.llave && (await api('datos?mes=2026-12', solo.llave)).yo.nombre === 'Juan Pablo', 'el celular donde Juan Pablo ya estaba entra solo');
  ok((await api('datos?mes=2026-12', (await crm('miller de antes')).llave)).yo?.nombre === 'Miller', 'el de Miller también');
  ok((await crm('juanpablo nueva')).e === 401, 'una sesión hecha después no vale por sí sola');
  ok((await crm('misael de antes')).e === 401 && (await crm('kelwin de antes')).e === 401 && (await crm('inventada')).e === 401, 'la sesión de otra persona no abre nada');
  ok(!(await api('invitar', jp, { usuario: 'juanpablo' })).numero && (await api('numero', '', { usuario: 'juanpablo', numero: '1' })).e === 404, 'ya no hay números');

  for (const r of ['conector', 'desconectar', 'sincronizar']) ok((await api(r, jp, {})).e === 404, 'la extensión ya no tiene por dónde entrar: ' + r);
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
  // Deja en la base de prueba los movimientos de una caja, como si ya se hubieran leído.
  const carpeta = aqui + '.wrangler/state/v3/d1/miniflare-D1DatabaseObject/';
  const bases = readdirSync(carpeta).filter((x) => /^[0-9a-f]{64}\.sqlite$/.test(x)).map((x) => new DatabaseSync(carpeta + x, { timeout: 5000 }));
  const con = (tabla) => bases.find((b) => b.prepare('SELECT 1 FROM sqlite_master WHERE name=?').get(tabla));
  const bd = con('cuadres'), crmBd = con('conversaciones');
  const falsa = { DB: { prepare: (q) => ({ bind: (...x) => bd.prepare(q).run(...x) }) } };
  const enviar = async (f, caja = 51) => {
    bd.exec('BEGIN IMMEDIATE');
    for (const c of cajas) bd.prepare('INSERT INTO cajas (id, nombre, saldo, orden) VALUES (?,?,?,?) ON CONFLICT (id) DO UPDATE SET nombre=excluded.nombre, saldo=excluded.saldo').run(c.id, c.nombre, Math.round(c.saldo * 100), c.orden);
    bd.prepare('DELETE FROM pos WHERE caja=?').run(caja);
    for (const m of f) { const x = { ...fila(m, caja), caja }, k = Object.keys(x); bd.prepare(`INSERT INTO pos (${k}) VALUES (${k.map(() => '?')})`).run(...k.map((y) => x[y] ?? null)); }
    unir(falsa, caja);
    bd.exec("UPDATE ajustes SET valor=valor+1 WHERE clave='version'; COMMIT");
  };
  await enviar(filas);
  await enviar([mov('TRC', 236, 'D', 570, 'TRASLADO', obs('IT', 'TRASLADO DE BOLIVARES A USDT', '1647', '1.114', 'Bs634.980,00', '', '$570,00')),
    mov('RC', 5805, 'D', 543, 'CLIENTE TRES', obs('GR', 'PAGO CLIENTE TRES IT 7075-6780', '', '', '', '', '$543,00')), mov('PP', 310, 'C', 900, 'PROVEEDOR', obs('', 'PAGO PROVEEDOR', '', '', '', '', '$900,00'), '2026-12-17')], 49);
  let d = await api('datos?mes=2026-12', jp);
  ok(d.pos.length === 9 && d.cajas.length === 4 && d.cajas[0].id === 51, 'se ven los movimientos y las cajas, con Suramericana primero, sin los anulados');
  ok((await api('datos?mes=2026-12&v=' + d.v, jp)).igual, 'sin cambios no se vuelve a enviar todo');
  ok(d.cajas[0].bs_auto === 1 && Number.isInteger(d.cajas[0].saldo_bs) && d.cajas[0].saldo_bs !== 0, 'el saldo en bolívares sale solo, marcado como calculado, sin que nadie lo escriba');
  ok(d.pos.find((x) => x.documento === 'RCBS 4129').pendiente === 1 && d.pos.filter((x) => x.pendiente).length === 1, 'distingue el dinero sin identificar');
  const bs = async () => (await api('datos?mes=2026-12', jp)).cajas.find((x) => x.id === 51).saldo_bs;
  await api('saldo', ke, { caja: 51, real: 1000000 });
  ok(await bs() === 100000000, 'el saldo del banco queda como se escribió');
  ok((await api('saldo', ke, { caja: 999, real: 5 })).e === 404, 'no hay saldo de una caja que no existe');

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

  /* ---------- lectura por la API ---------- */
  const sql = (x) => execSync(`${W} d1 execute aurita-conciliacion ${CONF} --local --json --command "${x}"`, { cwd: aqui, encoding: 'utf8', env: { ...process.env, CI: '1' } });
  sql(`INSERT INTO conectores (llave, por, creado, via) VALUES ('${createHash('sha256').update('lector').digest('hex')}', 'x', 1, 'nube')`);
  const lee = (docs, llave = 'lector') => api('leido', llave, { cupo: 60, docs }), hoja = (t, n, ...x) => ({ t, n, pdf: recibo(n, ...x) });
  const ver = async () => { const r = await api('datos?mes=2026-12', jp); return { doc: (x) => r.pos.find((y) => y.documento === x), saldo: (c) => r.cajas.find((y) => y.id === c)?.saldo, r }; };
  ok((await lee([], jp)).e === 401 && (await api('datos?mes=2026-12', 'lector')).e === 401, 'la llave del lector solo sirve para leer');
  let pide = (await lee([])).pedir;
  ok(pide.some((x) => x + '' === '138,4130') && pide.some((x) => x + '' === '156,1282') && pide.some((x) => x + '' === '138,4127') && !pide.some((x) => x[1] === 236), 'pide el número siguiente y lo que falta comparar, sin traslados');
  sql("UPDATE ajustes SET valor=0 WHERE clave='api_activa'");
  let y0 = await ver();
  await lee([hoja(138, 4130, '20/Dec/2026', 'NUEVO', BANCO, '100', '20/12/2026 YP PAGO NUEVO IT 7400 7777 1.100 Bs110.000,00   Bs1.650,00   $100,00')]);
  ok(!(await ver()).doc('RCBS 4130'), 'mientras solo compara, no cambia los movimientos');
  const cmp = await api('comparar', jp);
  ok(cmp.leidos === 1 && cmp.nuevos === 1, 'la comparación lo cuenta como nuevo');
  sql("UPDATE ajustes SET valor=1 WHERE clave='api_activa'");
  const antesBs = await bs();
  pide = (await lee([hoja(156, 1282, '20/Dec/2026', 'CINCO', ['USDT  - CAJA USDT'], '43', '20/12/2026 GR  PAGO CINCO EBC 1700    $43')])).pedir;
  let y1 = await ver();
  ok(y1.doc('RCBS 4130').valor === 10000 && y1.saldo(51) === y0.saldo(51) + 10000 && await bs() === antesBs + 11000000 - 165000 && y1.doc('RCBS 4130').linea === 'italiana', 'un recibo nuevo entra y sube los saldos');
  ok(y1.saldo(49) === y0.saldo(49) + 4300 && pide.length === 4 && pide[0][1] === 1283, 'al encontrar uno sigue con los siguientes');
  await lee([hoja(156, 1282, '20/Dec/2026', 'CINCO', ['USDT  - CAJA USDT'], '43', '20/12/2026 GR  PAGO CINCO EBC 1700    $43')]);
  ok((await ver()).saldo(49) === y1.saldo(49), 'leer lo mismo otra vez no suma dos veces');
  await lee([hoja(156, 1282, '20/Dec/2026', 'CINCO', BANCO, '50', '20/12/2026 GR  PAGO CINCO EBC 1700 1 1.000  Bs50.000,00   $50,00')]);
  ok((await ver()).saldo(49) === y0.saldo(49) && (await ver()).saldo(51) === y1.saldo(51) + 5000, 'si lo pasan a otra caja, se mueve de una a la otra');
  await lee([hoja(138, 4129, '18/Dec/2026', 'YA IDENTIFICADO', BANCO, '41', '18/12/2026 YP PAGO IDENTIFICADO IT 7500 4363 1.080 Bs44.604,00   Bs669,06   $41,30'), hoja(138, 4127, '19/Dec/2026', 'CLIENTE UNO', BANCO, '48', '19/12/2026 GR PAGO CLIENTE UNO IT 7263 8330 1.100 Bs52.800,00   Bs792,00   $48,00')]);
  let y2 = await ver();
  ok(!y2.doc('RCBS 4129').pendiente && y2.doc('RCBS 4129').factura === 'IT 7500' && y2.doc('RCBS 4129').valor === 4130 && y2.saldo(51) === y1.saldo(51) + 5000 && y2.doc('RCBS 4127').nota === 'revisado', 'un pago sin identificar se completa solo, sin tocar lo demás');
  await lee([{ t: 138, n: 4130, pdf: blanco }]);
  ok(!(await ver()).doc('RCBS 4130') && (await ver()).saldo(51) === y2.saldo(51) - 10000, 'un documento anulado deja de contar');
  for (let i = 0; i < 3; i++) await lee([{ t: 156, n: 1282, no: 1 }]);
  ok(!(await ver()).doc('RCEBC 1282') && (await ver()).saldo(51) === y0.saldo(51), 'uno borrado en POS Gold también, a la tercera vez');
  const y3 = await ver();
  await lee([{ t: 119, n: 88, pdf: 'basura' }, { t: 999, n: 1, pdf: blanco }]);
  ok(JSON.stringify((await ver()).r.pos) === JSON.stringify(y3.r.pos) && (await api('comparar', jp)).sin_entender + '' === 'GF 88', 'algo que no se entiende no cambia nada y queda apuntado');
  await api('anotar', ke, { pedido: 'pedido-de-prueba-4', tipo: 'TRC', fecha: '2026-12-19', caja: 49, destino: 44, moneda: 'USD', monto: 100 });
  let y4 = await ver();
  ok(y4.saldo(49) === y3.saldo(49) - 10000 && y4.saldo(44) === y3.saldo(44) + 10000, 'un traslado anotado aquí mueve las dos cajas en dólares');
  ok((await api('saldo', ke, { caja: 49, real: 5000 })).ok && (await ver()).saldo(49) === 500000, 'se puede corregir el saldo de una caja en dólares');
  await lee([hoja(117, 5806, '20/Dec/2026', 'SEIS', USDT, '43', '20/12/2026 GR  PAGO SEIS IT 7233    $43')]);
  y4 = await ver();
  ok(y4.r.pos.filter((x) => x.documento === 'RC 5806').length === 1 && y4.doc('RC 5806').valor === 4300, 'un recibo leído queda una sola vez');
  // Lo de hoy se relee en cada vuelta, para que una corrección o una anulación se vea enseguida.
  const hoyCol = new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10), ayerCol = new Date(Date.now() - 29 * 3600000).toISOString().slice(0, 10), hace = Date.now() - 10 * 60000;
  sql(`UPDATE api SET fecha='${hoyCol}', visto=${hace} WHERE documento='RC 5806'`); sql(`UPDATE api SET fecha='${ayerCol}', visto=${hace} WHERE documento='RCBS 4129'`);
  pide = (await lee([])).pedir.map(String);
  const huecos = [[117, 'RC'], [138, 'RCBS'], [156, 'RCEBC']].flatMap(([id, tipo]) => { const l = bd.prepare("SELECT DISTINCT CAST(substr(documento, instr(documento, ' ') + 1) AS INTEGER) n FROM (SELECT documento FROM pos WHERE tipo=?1 UNION SELECT documento FROM api WHERE tipo=?1)").all(tipo).map((x) => x.n), m = Math.max(...l); return [1, 2, 3, 4].map((k) => m - k).filter((n) => !l.includes(n)).map((n) => id + ',' + n); });
  ok(huecos.length > 0 && huecos.every((x) => pide.includes(x)), 'vuelve a pedir los números que se saltaron');
  ok(pide.includes('117,5806') && !pide.includes('138,4129'), 'vuelve a leer lo de hoy en cada vuelta y lo de ayer cada dos horas');
  /* ---------- el pago y su chat ---------- */
  crmBd.exec(`INSERT INTO canales (id, marca, tipo, nombre, ext_id, datos, creado) VALUES (1,'italiana','whatsapp','Raúl','w1','{}',1), (2,'aura','instagram','AURA','i1','{}',1), (3,'aura','whatsapp','Apagado','w2','{}',1);
    UPDATE canales SET activo=0 WHERE id=3;`);
  const chat = (id, canal, nombre, telefono, estado = 'abierto') => crmBd.prepare('INSERT INTO conversaciones (id, canal_id, ext_id, nombre, telefono, estado, etapa, creado, ultimo, cambio) VALUES (?,?,?,?,?,?,?,1,?,1)').run(id, canal, 'x' + id, nombre, telefono, estado, 'Lead entrante', id);
  chat(1, 1, 'Marta Cecília Rondón', '+584140000001'); chat(2, 2, 'marta rondon', ''); chat(3, 1, 'Marta Solís', '+584140000003'); chat(4, 1, 'Pedro Pérez', '+584167777777', 'perdido'); chat(5, 3, 'Marta Rondon', '');
  crmBd.exec(`INSERT INTO notas (de, ref, autor, texto, auto, fecha) VALUES ('lead',1,'x','Etapa: Lead entrante · Estado: perdido',1,1), ('lead',1,'x','me dijo Estado: perdido',0,1);
    INSERT INTO tarjetas (id, marca, embudo, etapa, conv_id, nombre, valor, creado, cambio) VALUES (1,'italiana','pagos','Por confirmar',1,'Marta',0,1,1);`);
  filas.push(mov('RCBS', 5001, 'D', 60, 'MARTA CECILIA RONDON GIL', obs('YP', 'PAGO MARTA IT 8001', '7001', '1.100', 'Bs110.000,00', 'Bs1.650,00', '$100,00'), '2026-12-22'),
    mov('RCEBC', 5002, 'D', 40, 'MARTA CECILIA RONDON GIL', obs('YP', 'PAGO MARTA EBC 1801', '7001', '1.100', 'Bs110.000,00', 'Bs1.650,00', '$100,00'), '2026-12-22'),
    mov('RCBS', 4990, 'D', 20, 'MARTA CECILIA RONDON GIL', obs('YP', 'PAGO MARTA IT 7990', '6990', '1.100', 'Bs22.000,00', '', '$20,00'), '2026-12-10'),
    mov('RCBS', 5003, 'D', 10, 'MARTA CECILIA RONDON GIL', obs('YP', 'PAGO MARTA IT 8001', '7003', '1.100', 'Bs11.000,00', '', '$10,00'), '2026-12-23'),
    mov('RCBS', 5004, 'D', 5, 'ITALIANA DE FRAGANCIAS', obs('IT', 'REINTEGRO', '7004', '1.100', 'Bs5.500,00', '', '$5,00'), '2026-12-22'),
    mov('RCBS', 5005, 'D', 5, 'ITALIANA DE FRAGANCIAS', obs('', 'PENDIENTE', '7005', '1.100', 'Bs5.500,00', '', '$5,00'), '2026-12-22'));
  await enviar(filas);
  const cr = async (x) => { const r = await api('datos?mes=2026-12', jp); return r.pos.find((y) => y.documento === x); };
  const porCruzar = async () => (await api('datos?mes=2026-12', jp)).pos.filter((x) => x.por_cruzar).map((x) => x.documento).sort().join();
  ok(await porCruzar() === 'RCBS 5001,RCBS 5003', 'pide cruzar cada pago una vez, sin lo de la empresa, lo sin identificar ni lo de antes');
  ok((await api('cruce?documento=RCBS%205001', '')).e === 401 && (await api('cruzar', '', { documento: 'RCBS 5001', chat: 1 })).e === 401, 'sin entrar no se ve ni se cruza nada');
  let k = await api('cruce?documento=RCEBC%205002', jp);
  ok(!k.cruce && !k.conocido && k.chats.map((x) => x.id).join() === '1,2', 'propone los chats que se llaman parecido, sin las cuentas apagadas');
  ok(k.pagos.length === 3 && k.pagos.find((x) => x.documento === 'RCBS 5001').usd === 10000 && k.compras === 3, 'cuenta los pagos del cliente y sus facturas sin repetir');
  ok((await api('cruce?documento=RCBS%205005', jp)).e === 404, 'lo que no se sabe de quién es no se cruza');
  ok((await api('chats?q=7777777', jp))[0].id === 4 && (await api('chats?q=marta%20sol', jp))[0].id === 3, 'se busca un chat por teléfono');
  ok((await api('cruzar', ke, { documento: 'RCBS 5001', chat: 5 })).e === 409 && (await api('cruzar', ke, { documento: 'RCBS 5001' })).e === 400 && !(await cr('RCBS 5001')).chat, 'no se cruza con un chat que no existe');
  ok((await api('cruzar', ke, { documento: 'RCEBC 5002', chat: 1 })).ok, 'Kelwin confirma el cruce');
  ok((await cr('RCBS 5001')).chat === 'Marta Cecília Rondón' && (await cr('RCEBC 5002')).chat_por === 'Kelwin' && await porCruzar() === 'RCBS 5003', 'el pago repartido queda cruzado completo');
  const enCrm = () => crmBd.prepare('SELECT documento, conv_id, bs, usd, confirmado>0 si, por, factura FROM pagos ORDER BY documento').all().map((x) => ({ ...x }));
  let pg = enCrm();
  ok(pg.length === 2 && pg[1].documento === 'RCBS 5001' && pg[1].si && pg[1].bs === 11000000 && pg[1].usd === 10000 && pg[1].por === 'Kelwin' && pg[1].factura.includes('EBC 1801') && !pg[0].si, 'al chat le llega el pago confirmado y su historial, sin lo que vino después');
  const tarj = () => crmBd.prepare('SELECT * FROM tarjetas WHERE id=1').get();
  ok(tarj().etapa === 'Cruzado' && tarj().recibo === 'RCBS 5001' && tarj().monto_bs === 110000 && tarj().valor === 100 && tarj().comision === 1650, 'la tarjeta del pago pasa sola a Cruzado');
  await api('cruzar', ke, { documento: 'RCBS 5001', chat: 1 });
  ok(crmBd.prepare("SELECT COUNT(*) n FROM notas WHERE ref=1 AND texto LIKE 'Pago confirmado: Bs 110.000,00 · ref. 7001%'").get().n === 1, 'confirmar dos veces no repite la nota');
  k = await api('cruce?documento=RCBS%205003', jp);
  ok(k.conocido && k.chats.length === 1 && k.chats[0].id === 1 && k.chats[0].perdidas === 1 && k.chats[0].estado === 'abierto', 'la próxima vez ya sabe cuál es su chat y cuántas se perdieron');
  await api('cruzar', ke, { documento: 'RCBS 5001', chat: 2 });
  ok((await cr('RCEBC 5002')).chat === 'marta rondon' && !enCrm().some((x) => x.conv_id === 1) && tarj().etapa === 'Por confirmar' && !tarj().recibo, 'si era otro chat, se pasa y el primero queda como estaba');
  ok((await api('descruzar', ke, { documento: 'RCEBC 5002' })).ok && !(await cr('RCBS 5001')).chat && !enCrm().length && !(await api('cruce?documento=RCBS%205001', jp)).conocido, 'deshacer quita el pago del chat y lo olvida');
  await api('cruzar', ke, { documento: 'RCBS 5004', chat: 4 });
  ok(!(await api('cruce?documento=RCBS%205004', jp)).conocido && (await cr('RCBS 5004')).chat === 'Pedro Pérez' && enCrm().length === 1, 'de un nombre genérico no se recuerda nada');
  await lee([{ t: 138, n: 5004, pdf: blanco }]);
  ok(!enCrm().length && crmBd.prepare("SELECT texto FROM notas WHERE ref=4 ORDER BY id DESC").get().texto.includes('se anuló en POS Gold'), 'si POS Gold lo anula, el chat deja de decir que está pagado');
  // El mismo cliente con dos compras: se dice de cuál es el pago.
  crmBd.exec("INSERT INTO ventas (conv_id, vez, etapa, estado, valor, empezo) SELECT id, 1, 'Despachado', 'abierto', 100, 1 FROM conversaciones WHERE id=1; UPDATE conversaciones SET vez=2, etapa='Pago reportado', estado='abierto', valor=80 WHERE id=1");
  k = await api('cruce?documento=RCBS%205001', jp); const suya = (await api('chats?q=' + encodeURIComponent('Marta Cecilia'), jp)).find?.((x) => x.id === 1) || Object.values(await api('chats?q=' + encodeURIComponent('Marta Cecilia'), jp)).find((x) => x?.id === 1);
  ok(suya.compras.map((x) => x.vez).join() === '2,1' && suya.compras.every((x) => x.espera) && suya.abiertas === 2, 'muestra las compras del cliente y cuáles esperan un pago');
  await api('cruzar', ke, { documento: 'RCBS 5001', chat: 1, compra: 2 });
  const deVez = () => crmBd.prepare("SELECT vez FROM pagos WHERE documento='RCBS 5001'").get()?.vez;
  ok(deVez() === 2 && tarj().etapa === 'Por confirmar', 'el pago queda en la compra elegida y no toca la tarjeta de la otra');
  await api('cruzar', ke, { documento: 'RCBS 5001', chat: 1, compra: 1 });
  ok(deVez() === 1 && tarj().etapa === 'Cruzado' && (await api('cruce?documento=RCBS%205001', jp)).chats[0].cruzada === 1, 'si era de la otra compra, se pasa con su tarjeta');
  ok((await api('cruzar', ke, { documento: 'RCBS 5001', chat: 1, compra: 7 })).e === 409, 'no se cruza con una compra que no existe');
  await api('descruzar', ke, { documento: 'RCBS 5001' });
  if (dejar) await api('cruzar', ke, { documento: 'RCBS 5001', chat: 1, compra: 1 });

  /* ---------- el saldo en bolívares sale solo ---------- */
  const banco = async () => (await api('datos?mes=2026-12', jp)).cajas.find((x) => x.id === 51), b0 = (await banco()).saldo_bs, usdt = (await ver()).saldo(49);
  bd.exec('UPDATE cajas SET bs_auto=1 WHERE id=51');
  ok((await banco()).saldo_bs === b0 && !(await banco()).sin_anotar, 'calculado solo, sin cajas en negativo no resta nada');
  bd.prepare('UPDATE cajas SET saldo=saldo-? WHERE id=49').run(usdt + 20000);
  bd.exec("UPDATE ajustes SET valor=valor+1 WHERE clave='version'");
  let bc = await banco();
  ok(bc.sin_anotar === 22000000 && bc.saldo_bs === b0 - 22000000, 'lo que le falta a otra caja se descuenta del banco a la última tasa');
  await api('anotar', ke, { pedido: 'pedido-de-prueba-9', tipo: 'TRC', fecha: '2026-12-23', caja: 51, destino: 49, moneda: 'VES', monto: 330000, tasa: 1100, factura: 'trc-0901' });
  bc = await banco();
  ok(!bc.sin_anotar && bc.saldo_bs === b0 - 33000000, 'al anotar el traslado queda exacto, sin restarlo dos veces');
  const otro = { pedido: 'pedido-de-prueba-10', tipo: 'TRC', fecha: '2026-12-23', caja: 51, destino: 49, moneda: 'VES', monto: 1000, tasa: 1000 };
  ok((await api('datos?mes=2026-12', jp)).anotados.some((x) => x.factura === 'TRC 901') && (await api('anotar', ke, { ...otro, factura: '901' })).e === 400 && (await api('anotar', ke, { ...otro, factura: 'TRC 236' })).e === 400
    && (await api('anotar', ke, { ...otro, factura: 'IT 5' })).e === 400, 'un traslado guarda su número de POS Gold y no se anota dos veces');
  await api('saldo', ke, { caja: 51, real: 500000 });
  ok((await banco()).saldo_bs === 50000000 && !(await banco()).bs_auto, 'si alguien lo corrige con el banco a la vista, manda eso');
  const busca = async (q) => (await api('donde?q=' + q, jp)).esta?.map((x) => x.documento).join();
  ok(await busca('RCBN5806') === 'RC 5806' && await busca('rcbn-5003') === 'RCBS 5003' && await busca('TR236') === 'TRC 236' && await busca('RCBN4518') === '' && /^2026-/.test((await api('donde?q=x', jp)).desde), 'encuentra un cruce de cualquier mes, escrito como en la hoja');
  ok((await api('donde?q=RC5806', '')).e === 401, 'sin entrar no se busca');
  const vieja = { caja: 51, id: -9e8, tipo: 'RCBS', numero: 901, nat: 'D', fecha: '2026-09-01', valor: 20, tercero: 'VIEJO', obs: obs('YP', 'PAGO VIEJO IT 4000', '4444', '1.000', 'Bs20.000,00', 'Bs300,00', '$20,00') };
  bd.exec("UPDATE cajas SET bs_auto=1 WHERE id=51; UPDATE ajustes SET valor=valor+1 WHERE clave='version'");
  const cuadro = async () => JSON.stringify((await api('datos?mes=2026-12', jp)).cajas), antesH = await cuadro();
  const viejas = [vieja, { ...vieja, caja: 44, id: -9e8 + 1, tipo: 'RC', numero: 4518, obs: 'x' }, { ...vieja, id: -9e8 + 2, tipo: 'GV', numero: 5, nat: 'C', valor: -5, obs: '' }];
  ok((await api('historia', ke, { filas: viejas })).e === 403 && (await api('historia', jp, { filas: [{ ...vieja, fecha: '2026-11-01' }] })).e === 400, 'solo quien invita carga meses viejos, y nada de noviembre en adelante');
  ok((await api('historia', jp, { filas: viejas })).nuevas === 3 && (await api('historia', jp, { filas: viejas })).nuevas === 0 && await cuadro() === antesH, 'cargar meses viejos no mueve ningún saldo ni duplica');
  const sep = (await api('datos?mes=2026-09', jp)).pos;
  ok(sep.length === 3 && sep.find((x) => x.documento === 'RCBS 901').bolivares === 2000000 && await busca('RCBN4518') === 'RC 4518', 'los meses viejos se ven y se encuentran');
  ok(facturas('IT 4581 - 4789 · EBC 188').join() === 'IT4581,IT4789,EBC188' && facturas('4581').join() === 'IT4581' && facturas('IT 5578/5579').join() === 'IT5578,IT5579' && facturas('', 'IYC4571 ROLLO 24').join() === 'IYC4571' && !facturas('IT').length, 'separa las facturas escritas de cualquier forma');
  const cajasDe = async () => Object.fromEntries((await api('datos?mes=2026-12', jp)).cajas.map((c) => [c.id, c])), k0 = await cajasDe();
  const tr = { id: -7e8, tipo: 'TRC', numero: 950, fecha: '2026-12-24', tercero: 'T', obs: obs('IT', 'TRASLADO DE BOLIVARES A USDT', '9500', '1.100', 'Bs110.000,00', 'Bs300,00', '$100,00') };
  const par = [{ ...tr, caja: 51, nat: 'C', valor: -100 }, { ...tr, id: -7e8 + 1, caja: 49, nat: 'D', valor: 100 }];
  ok((await api('cuadrar', '', { filas: par })).e === 401 && (await api('cuadrar', jp, { filas: [{ ...par[0], fecha: '2026-12-20' }] })).e === 400, 'cuadrar pide haber entrado y no toca lo anterior al cierre');
  par.forEach((y) => { y.usuario = 'GABRIELA DE PRUEBA LOPEZ'; });
  await api('cuadrar', ke, { filas: par }); await api('cuadrar', jp, { filas: par });
  const k1 = await cajasDe();
  ok(k1[49].saldo === k0[49].saldo + 10000 && k1[51].saldo === k0[51].saldo - 10000 && k1[51].saldo_bs + k1[51].sin_anotar === k0[51].saldo_bs + k0[51].sin_anotar - 11030000, 'un traslado traído de POS Gold mueve las dos cajas una sola vez, y el banco también en bolívares');
  // Uno anotado a mano sin número: al llegar de POS Gold es el mismo, no otro.
  await api('anotar', jp, { pedido: 'traslado-a-mano-0001', tipo: 'TRC', fecha: '2026-12-24', caja: 51, destino: 49, moneda: 'VES', monto: 220000, tasa: 1100, comision: 0, factura: '', referencia: '' });
  const m0 = await cajasDe(), par2 = par.map((x) => ({ ...x, id: x.id + 10, numero: 951, valor: x.valor * 2, obs: x.obs.replace('Bs110.000,00', 'Bs220.000,00').replace('Bs300,00', '') }));
  await api('cuadrar', jp, { filas: par2 }); const m1 = await cajasDe();
  ok(m1[49].saldo === m0[49].saldo && m1[51].saldo === m0[51].saldo && m1[51].saldo_bs === m0[51].saldo_bs, 'un traslado ya anotado a mano no se cuenta dos veces');
  { // Un traslado del banco sin bolívares escritos en POS Gold: el dinero salió igual.
    const a = await cajasDe(), sin = par.map((x) => ({ ...x, id: x.id + 20, numero: 952, obs: '24/12/2026 IT TRASLADO DE BOLIVARES A DIVISAS' }));
    await api('cuadrar', jp, { filas: sin });
    const d = await api('datos?mes=2026-12', jp), c = await cajasDe(), f = d.pos.find((x) => x.documento === 'TRC 952' && x.caja === 51), otro = d.pos.find((x) => x.documento === 'TRC 952' && x.caja === 49);
    ok(f.calculado === 1 && f.tasa > 1000 && f.bolivares === Math.round(10000 * f.tasa) && !otro.calculado && otro.bolivares === null && c[51].saldo_bs === a[51].saldo_bs - f.bolivares, 'un traslado sin bolívares se descuenta del banco a la tasa del día, marcado como calculado');
    await api('cuadrar', jp, { filas: sin.map((x) => ({ ...x, valor: 0 })) });
    ok((await cajasDe())[51].saldo_bs === a[51].saldo_bs, 'y si lo anulan deja de contar');
  }
  await api('cuadrar', jp, { filas: par2.map((x) => ({ ...x, valor: 0 })) }); const m2 = await cajasDe();
  ok(m2[49].saldo === m0[49].saldo - 20000 && m2[51].saldo === m0[51].saldo + 20000, 'un traslado anulado en POS Gold deja de contar en las dos cajas');
  const seis = { id: 1, caja: 49, tipo: 'RC', numero: 5806, nat: 'D', fecha: '2026-12-20', valor: 43.2 };
  await api('cuadrar', jp, { filas: [seis] }); await api('cuadrar', jp, { filas: [seis, { ...seis, valor: 90 }] });
  const k2 = await cajasDe();
  ok(k2[49].saldo === k1[49].saldo + 20 && (await api('datos?mes=2026-12', jp)).pos.find((x) => x.documento === 'RC 5806').valor === 4320, 'corrige los centavos que redondea la API y nada más');
  await api('cuadrar', jp, { filas: [{ ...seis, valor: 0 }] }); await api('cuadrar', jp, { filas: [{ ...seis, valor: 0 }] });
  const k3 = await cajasDe();
  ok(k3[49].saldo === k2[49].saldo - 4320 && !(await api('datos?mes=2026-12', jp)).pos.some((x) => x.documento === 'RC 5806'), 'lo que anularon en POS Gold deja de contar, una sola vez');
  // Comisiones que POS Gold no trae: las de antes del cierre no mueven lo que hay hoy; las nuevas sí.
  const gasto = (n, fecha, bs, o) => ({ id: `51:${8e11 + n}`, documento: 'GV ' + n, fecha, bs, ...o });
  for (const g of [gasto(9001, '2026-12-20', 10000000), gasto(9002, '2026-12-23', 10000000), gasto(9003, '2026-12-23', 200000)]) bd.prepare("INSERT INTO pos (id, caja, documento, tipo, nat, fecha, tercero, valor, asesor, detalle, factura, referencia, tasa, bolivares, comision, linea, huella) VALUES (?,51,?,'GV','C',?,'X',9091,'IT','GASTO','',?,1100,?,NULL,'','x')").run(g.id, g.documento, g.fecha, g.documento, g.bs);
  bd.exec("UPDATE ajustes SET valor=valor+1 WHERE clave='version'");
  const enBanco = async () => (await cajasDe())[51], c0 = await enBanco(), total = (c) => c.saldo_bs + c.sin_anotar, pone = (documento, comision, quien = ke) => api('comisiones', quien, { lista: [{ documento, comision }] });
  ok((await pone('GV 9002', 300, '')).e === 401 && (await pone('GV 9002', '')).e === 400 && (await pone('GV 9002', -1)).e === 400 && (await pone('GV 9002', 90000)).e === 400 && (await pone('GV 7777777', 1)).e === 404, 'una comisión sin sentido no se guarda');
  await pone('GV 9002', 300); await pone('GV 9002', 300);
  ok(total(await enBanco()) === total(c0) - 30000, 'la comisión de un gasto baja el banco una sola vez');
  await pone('GV 9001', 300); const c1 = await enBanco();
  ok(total(c1) === total(c0) - 30000, 'una comisión de antes del cierre no cambia lo que hay hoy');
  await pone('GV 9003', 0);
  const g9 = (n) => api('datos?mes=2026-12', jp).then((x) => x.pos.find((y) => y.documento === 'GV ' + n));
  ok((await g9(9003)).comision === 0 && (await g9(9001)).comision === 30000 && (await g9(9003)).nota_por === 'Kelwin', '«no cobró» queda anotado, con quién lo dijo');
  const escribe = (documento, x) => api('nota', ke, { documento, tasa_tipo: '', nota: 'n', linea: '', tasa: 1100, ...x });
  await escribe('GV 9002', { bolivares: 100000, comision: '' }); ok((await g9(9002)).comision === null, 'borrar la comisión la deja otra vez por poner');
  await escribe('GV 9002', { bolivares: 100000, comision: 0 }); ok((await g9(9002)).comision === 0, 'una comisión en cero se respeta');
  const c2 = await enBanco(); await escribe('GV 9001', { bolivares: 50000, comision: 300 });
  ok(total(await enBanco()) === total(c2), 'corregir los bolívares de antes del cierre no cambia lo que hay hoy');
  bd.exec("DELETE FROM notas WHERE documento LIKE 'GV 900_'; DELETE FROM pos WHERE documento LIKE 'GV 900_'; UPDATE ajustes SET valor=valor+1 WHERE clave='version'");
  const lista = (await busca('IT6780')).split(','), viejos = (await busca('it 4000')).split(',');
  ok(lista.join() === 'RC 5805' && viejos.join() === 'RCBS 901' && await busca('4000') === 'RCBS 901' && await busca('IT400') === '' && (await busca('IT 8001')).split(',').sort().join() === 'RCBS 5001,RCBS 5003', 'por el número de factura salen todos sus pagos, de cualquier mes');
  // Tocar un dato y cambiarlo: solo cambia ese, y lo demás queda igual.
  {
    const ed = (x, quien = ke) => api('editar', quien, x), mes = () => api('datos?mes=2026-12', jp), de = async (doc) => (await mes()).pos.find((x) => x.documento === doc);
    const n0 = await de('RCBS 4128'), s0 = total(await enBanco());
    ok((await ed({ documento: 'RCBS 4128', cambios: { nota: 'uno' } }, '')).e === 401 && (await ed({ documento: 'RCBS 4128', cambios: { valor: 5 } })).e === 400 && (await ed({ documento: 'RCBS 4128', cambios: {} })).e === 400 && (await ed({ documento: 'NO 1', cambios: { nota: 'x' } })).e === 404, 'lo que viene de POS Gold no se cambia aquí');
    await Promise.all([ed({ documento: 'RCBS 4127', cambios: { nota: 'uno' } })]); await ed({ documento: 'RCBS 4127', cambios: { comision: 500 } }, jp);
    let x = await de('RCBS 4127');
    ok(x.nota === 'uno' && x.comision === 50000 && x.tasa === 1100 && x.bolivares === 5280000, 'cambiar la comisión no borra la observación ni la tasa');
    ok((await ed({ documento: 'RCBS 4127', cambios: { comision: 50000 } })).e === 400 && (await ed({ documento: 'RCBS 4127', cambios: { tasa: 0 } })).e === 400 && (await ed({ documento: 'RCBS 4127', cambios: { tasa: 'abc' } })).e === 400, 'un número sin sentido no se guarda');
    await ed({ documento: 'RCBS 4127', cambios: { comision: 792 } }); await ed({ documento: 'RCBS 4127', cambios: { nota: '' } });
    ok(total(await enBanco()) === s0 && (await de('RCBS 4127')).comision === 79200 && (await de('RCBS 4128')).valor === n0.valor, 'deshacer deja el banco igual, al centavo');
    // El panel manda todo lo que cambió de una vez, y «Deshacer» devuelve lo de antes también de una vez.
    await ed({ documento: 'RCBS 4127', cambios: { bolivares: 55000, tasa: 1000, comision: 825, nota: 'juntos' } }); const y1 = await de('RCBS 4127');
    await ed({ documento: 'RCBS 4127', cambios: { bolivares: 52800, tasa: 1100, comision: 792, nota: '' } }); const y2 = await de('RCBS 4127');
    ok(y1.bolivares === 5500000 && y1.tasa === 1000 && y1.comision === 82500 && y1.nota === 'juntos' && y1.revisar && y2.bolivares === 5280000 && y2.comision === 79200 && !y2.nota && !y2.revisar && total(await enBanco()) === s0, 'monto, tasa, comisión y observación se guardan juntos y se deshacen juntos');
    const nuevo = (pedido, y) => api('anotar', ke, { pedido, tipo: 'GV', fecha: '2026-12-24', caja: 51, moneda: 'VES', monto: 11000, tasa: 1100, tasa_tipo: 'negociada', comision: 33, quien: 'PRUEBA', referencia: '70001', nota: 'n', ...y });
    await nuevo('editar-prueba-0000001');
    const a1 = async () => (await mes()).anotados.find((y) => y.pedido === 'editar-prueba-0000001'), id = (await a1()).id;
    ok(total(await enBanco()) === s0 - 1103300, 'el movimiento nuevo baja el banco con su comisión');
    await ed({ id, cambios: { monto: 22000 } }, jp); x = await a1();
    ok(x.monto === 2200000 && x.dolares === 2000 && x.por === 'Kelwin' && /^Juan Pablo, /.test(x.editado) && x.quien === 'PRUEBA' && total(await enBanco()) === s0 - 2203300, 'editar lo anotado recalcula los dólares y el banco, y dice quién lo cambió');
    ok((await ed({ id, cambios: { quien: '' } })).e === 400 && (await ed({ id, cambios: { fecha: '2026-02-31' } })).e === 400 && (await ed({ id, cambios: { documento: 'GV 1' } })).e === 400 && (await ed({ id: 99999, cambios: { nota: 'x' } })).e === 404, 'una edición sin sentido no se guarda');
    await nuevo('editar-prueba-0000002', { referencia: '70002', monto: 22000 });
    const id2 = (await mes()).anotados.find((y) => y.pedido === 'editar-prueba-0000002').id;
    ok((await ed({ id: id2, cambios: { referencia: '70001' } })).e === 409 && (await ed({ id: id2, cambios: { referencia: '70001' }, repetido: true })).ok && (await ed({ id: id2, cambios: { nota: 'otra' } })).ok, 'avisa si al editar queda repetido, y deja seguir');
    await api('anular', ke, { id: id2, motivo: 'prueba' }); ok((await ed({ id: id2, cambios: { nota: 'x' } })).e === 404, 'lo anulado no se edita');
    // Al corregir la referencia aparece su documento de POS Gold.
    const g = (await mes()).pos.find((y) => y.documento === 'GV 1600');
    await ed({ id, cambios: { monto: 26000, tasa: 1115, comision: 78, fecha: g.fecha } }); const u = await ed({ id, cambios: { referencia: '4218' } });
    ok(u.unido === 'GV 1600' && !(await a1()) && total(await enBanco()) === s0, 'al corregir la referencia se une con POS Gold y no se cuenta doble');
  }
  {
    ok(hoyVe(Date.parse('2026-12-29T03:30Z')) === '2026-12-28' && hoyVe(Date.parse('2026-12-29T04:30Z')) === '2026-12-29', 'a las 12:30 de la madrugada ya es el día nuevo en Venezuela');
    const mes = async (m = '2026-12') => api('datos?mes=' + m, jp), hist = async (c) => (await api('historial?clave=' + encodeURIComponent(c), ke)).lista;
    const caja51 = async () => (await mes()).cajas.find((c) => c.id === 51).saldo_bs, s0 = await caja51();

    // El mes guardado en memoria nunca se queda atrás, y cada quien recibe su propio nombre.
    {
      const [a, b] = [await mes(), await api('datos?mes=2026-12', ke)], doc = (d) => d.pos.find((y) => y.documento === 'RCBS 4127').nota, igual = (d) => JSON.stringify([d.pos, d.cajas, d.anotados, d.cierres]);
      ok(a.yo.nombre === 'Juan Pablo' && a.yo.invita && b.yo.nombre === 'Kelwin' && !b.yo.invita && igual(a) === igual(b), 'el mes ya calculado sirve para todos sin mezclar quién es quién');
      const antes = doc(a); await api('editar', ke, { documento: 'RCBS 4127', cambios: { nota: 'recién puesto' } });
      const luego = doc(await mes()); await api('editar', ke, { documento: 'RCBS 4127', cambios: { nota: antes } });
      ok(luego === 'recién puesto' && doc(await mes()) === antes, 'un cambio se ve enseguida, no sale lo guardado');
      ok((await Promise.all(Array.from({ length: 24 }, (_, i) => api('datos?mes=2026-' + String(i % 12 + 1).padStart(2, '0'), ke)))).every((r) => r.ok !== false && r.e === 200), '24 consultas a la vez responden todas');
    }

    // Historial: qué decía antes y quién lo cambió.
    const x0 = (await mes()).pos.find((y) => y.documento === 'RCBS 4127'), n0 = (await hist('RCBS 4127')).length;
    await api('editar', ke, { documento: 'RCBS 4127', cambios: { nota: 'para el historial', tasa: 1101 } });
    let h = await hist('RCBS 4127');
    ok(h.length === n0 + 1 && h[0].por === 'Kelwin' && JSON.stringify(h[0].cambios) === JSON.stringify([['tasa', 1100, 1101], ['nota', '', 'para el historial']]), 'el historial dice quién cambió y qué decía antes');
    await api('editar', ke, { documento: 'RCBS 4127', cambios: { nota: 'para el historial' } });
    ok((await hist('RCBS 4127')).length === n0 + 1, 'guardar sin cambiar nada no ensucia el historial');
    await api('comisiones', ke, { lista: [{ documento: 'RCBS 4127', comision: 100 }] });
    h = await hist('RCBS 4127'); ok(JSON.stringify(h[0].cambios) === JSON.stringify([['comision', x0.comision, 10000]]), 'la comisión también queda en el historial');
    await api('editar', ke, { documento: 'RCBS 4127', cambios: { nota: x0.nota, tasa: x0.tasa, comision: x0.comision / 100 } });
    const nuevo = { pedido: 'historial-prueba-001', tipo: 'GV', fecha: '2026-12-24', caja: 51, moneda: 'VES', monto: 11000, tasa: 1100, tasa_tipo: 'negociada', comision: 33, quien: 'PRUEBA', referencia: '', asesor: '', banco: '', factura: '', nota: '' };
    await api('anotar', ke, nuevo); await api('anotar', ke, nuevo);
    const id = (await mes()).anotados.find((y) => y.pedido === nuevo.pedido).id;
    await api('editar', jp, { id, cambios: { monto: 22000 } }); await api('anular', ke, { id, motivo: 'era prueba' });
    h = await hist('a' + id);
    ok(h.length === 3 && h[2].que === 'Anotó el movimiento' && h[1].por === 'Juan Pablo' && h[1].cambios.some((c) => c[0] === 'monto' && c[1] === 1100000 && c[2] === 2200000) && h[0].cambios[0][2] === 'era prueba', 'lo anotado guarda cuándo se creó, se editó y se anuló, sin repetirse');
    ok((await api('historial', '')).e === 401 && await caja51() === s0, 'el historial no se ve sin entrar y el banco quedó igual');

    // Meses cerrados.
    bd.prepare("INSERT INTO pos (id, caja, documento, tipo, nat, fecha, tercero, valor, asesor, detalle, factura, referencia, tasa, bolivares, comision, linea, huella) VALUES ('51:7', 51, 'RCBS 3001', 'RCBS', 'D', '2026-10-15', 'CLIENTE OCTUBRE', 1000, 'LY', '', 'IT 1', '55', 1000, 1000000, NULL, 'italiana', 'historia')").run();
    ok((await api('cerrar', ke, { mes: '2026-12' })).e === 400 && (await api('cerrar', ke, { mes: 'x' })).e === 400, 'el mes en curso no se puede cerrar');
    ok((await api('editar', ke, { documento: 'RCBS 3001', cambios: { nota: 'antes' } })).ok && (await api('cerrar', ke, { mes: '2026-10' })).ok && (await mes('2026-10')).cierres[0].por === 'Kelwin', 'Kelwin puede cerrar octubre');
    const octubre = { ...nuevo, pedido: 'cerrado-prueba-0001', fecha: '2026-10-20' };
    const frenos = [await api('editar', ke, { documento: 'RCBS 3001', cambios: { nota: 'x' } }), await api('nota', jp, { documento: 'RCBS 3001', tasa_tipo: '', nota: 'x', linea: '' }), await api('comisiones', ke, { lista: [{ documento: 'RCBS 3001', comision: 15 }] }), await api('anotar', ke, octubre)];
    ok(frenos.every((r) => r.e === 423 && /Octubre de 2026 está cerrado/.test(r.error)) && (await mes('2026-10')).pos.find((y) => y.documento === 'RCBS 3001').nota === 'antes', 'en un mes cerrado no cambia nada, ni para Juan Pablo');
    await api('anotar', ke, { ...nuevo, pedido: 'cerrado-prueba-0002' });
    const id2 = (await mes()).anotados.find((y) => y.pedido === 'cerrado-prueba-0002').id;
    ok((await api('editar', ke, { id: id2, cambios: { fecha: '2026-10-20' } })).e === 423, 'tampoco se le puede meter un movimiento de otro mes');
    await api('anular', ke, { id: id2, motivo: 'prueba' });
    ok((await api('abrir', ke, { mes: '2026-10' })).e === 403 && (await api('abrir', mi.llave, { mes: '2026-10' })).ok && (await api('editar', ke, { documento: 'RCBS 3001', cambios: { nota: 'ya' } })).ok, 'solo Juan Pablo o Miller lo abren');

    // Cuándo se cuadró por última vez.
    ok((await api('cuadrado', ke, { mal: 'x' })).e === 400 && (await api('cuadrado', ke, { mal: 0 })).ok, 'el cuadre queda anotado');
    const c = await mes(); ok(c.cuadrada.por === 'Kelwin' && c.cuadrada.mal === 0 && c.ultimo >= '2026-12-19', 'la pantalla sabe quién cuadró y cuándo');

    // Trazabilidad: lo que alguien mueve dentro de POS Gold.
    const ras = async (q = '', llave = jp) => api('rastro?' + q, llave), de = (l, doc) => l.filter((y) => y.clave === doc);
    ok((await ras('', ke)).e === 403 && (await ras('como=kelwin')).e === 403 && (await ras('', mi.llave)).lista.length > 0 && (await ras('', '')).e === 401, 'la trazabilidad la ven solo Juan Pablo y Miller');
    const t1 = de((await ras('q=RCEBC 1282')).lista, 'RCEBC 1282').filter((y) => y.origen);
    ok(t1.length === 3 && /atrasada/.test(t1[2].que) && t1[2].efecto + '' === '49,4300' && t1[1].que === 'Lo cambiaron en POS Gold' && JSON.stringify(t1[1].efecto) === '[[49,-4300],[51,5000]]' && t1[1].cambios.some((y) => y + '' === 'caja,49,51') && t1[1].cambios.some((y) => y + '' === 'valor,4300,5000') && /^Lo anularon o/.test(t1[0].que) && t1[0].efecto + '' === '51,-5000', 'dice cuándo entró, cuándo lo pasaron de caja y cuándo lo anularon, y cuánto movió cada caja');
    await lee([hoja(117, 5806, '20/Dec/2026', 'SEIS', USDT, '43', '20/12/2026 GR  PAGO SEIS IT 7233    $43')]);
    ok(!de((await ras('q=RC 5806')).lista, 'RC 5806').some((y) => y.que === 'Lo cambiaron en POS Gold'), 'volver a leer lo mismo no deja rastro');
    const conMonto = [hoja(117, 5990, new Date(Date.now() - 4 * 36e5).toUTCString().slice(5, 16).replaceAll(' ', '/'), 'NUEVE', USDT, '12', 'PAGO NUEVE IT 7999 $12')], enB = [{ t: 117, n: 5990, pdf: blanco }];
    await lee(enB); await lee(conMonto);
    ok(!de((await ras('q=RC 5990')).lista, 'RC 5990').length, 'un recibo nuevo que estaba en blanco no sale como anulado');
    await lee(enB); await lee(conMonto);
    ok(de((await ras('q=RC 5990')).lista, 'RC 5990').map((y) => y.que.slice(0, 11) + y.efecto).join() === 'Volvieron a49,1200,Lo anularon49,-1200', 'si le quitan el monto y se lo vuelven a poner, quedan los dos pasos');
    const t2 = de((await ras('q=TRC')).lista, par[0].tipo + ' ' + par[0].numero);
    ok(t2.length === 1 && t2[0].efecto.length === 2 && t2[0].efecto[0][1] === -t2[0].efecto[1][1] && t2[0].origen === 'posgold' && t2[0].por === 'Gabriela' && (await ras('por=Gabriela')).lista.some((y) => y.id === t2[0].id) && (await ras('por=POS Gold')).lista.some((y) => y.id === t2[0].id), 'un traslado deja una sola línea con las dos cajas y dice quién lo hizo');
    const cambio = t1[1], ms = cambio.cuando, q3 = (filas, llave = ke) => api('quienes', llave, { filas });
    ok((await q3([['RCEBC 1282', 'KELWINC', ms - 80 * 36e5], ['RCEBC 1282', 'KELWINC', ms + 6e4]])).puestos === 0, 'un guardado de otro momento no se le carga a nadie');
    await q3([['RCEBC 1282', 'KELWINC', ms - 1000], ['RCEBC 1282', 'OTRAPERSONA', ms], ['RCEBC 1282', 'OTRAPERSONA', t1[0].cuando]]);
    const t3 = de((await ras('q=RCEBC 1282')).lista, 'RCEBC 1282').filter((y) => y.origen);
    ok(t3[1].por === 'Kelwin y Otrapersona' && t3[1].cambios.at(-1) + '' === 'guardado,,' + ms && t3[0].por === 'POS Gold' && (await ras('por=Kelwin')).lista.some((y) => y.id === cambio.id) && (await ras()).quienes.includes('Otrapersona'), 'dice quién cambió el recibo y a qué hora; una anulación no se le carga a nadie');
    await q3([['RCEBC 1282', 'KELWINC', t1[0].cuando, 1]]); ok(de((await ras('q=RCEBC 1282')).lista, 'RCEBC 1282').find((y) => y.id === t1[0].id).por === 'Kelwin', 'lo anulado lleva el nombre de quien quitó el monto');
    ok((await q3([['RCEBC 1282', 'MILLERBM', ms]])).puestos < 2 && de((await ras('q=RCEBC 1282')).lista, 'RCEBC 1282').find((y) => y.id === cambio.id).por === 'Kelwin y Otrapersona' && (await q3([['x', 'A', 1]])).e === 400 && (await q3([['RC 1', 'A', 1]], '')).e === 401, 'el nombre puesto no se cambia después');
    const rv = { mal: 1, revisar: [{ documento: 'RC 5806', caja: 49, aqui: 4300, alla: 4000 }] };
    await api('cuadrado', ke, rv); await api('cuadrado', ke, rv);
    ok(de((await ras('q=RC 5806')).lista, 'RC 5806').filter((y) => y.que === 'No cuadra con POS Gold').length === 1, 'lo que no cuadra se anota una vez, no en cada cuadre');
    await api('cuadrado', ke, { mal: 0 });
    const solo = await ras('por=Kelwin'), pos = await ras('por=POS Gold&caja=49'), din = await ras('dinero=1');
    ok(solo.lista.every((y) => /Kelwin/.test(y.por)) && solo.quienes.includes('POS Gold') && pos.lista.length > 1 && pos.lista.every((y) => y.origen === 'posgold') && din.lista.length && !din.lista.some((y) => /^Cerró|cruzó/.test(y.que)), 'se filtra por persona, por caja y por dinero');
    const todo = await ras(), sig = todo.mas ? (await ras('antes=' + todo.lista.at(-1).id)).lista : [];
    ok(!sig.some((y) => todo.lista.some((z) => z.id === y.id)) && (await api('historial?clave=', ke)).lista.every((y) => !y.origen), 'se ve por partes sin repetir, y los demás no ven lo de POS Gold');

    // El servidor cuadra solo: una persona escribe las letras y él compara.
    {
      const espera = async (f, seg = 45) => { for (let i = 0; i < seg * 4; i++) { const x = await f(); if (x) return x; await new Promise((z) => setTimeout(z, 250)); } return null; };
      const hoy = hoyVe(), F = `/Date(${Date.parse(hoy + 'T05:00Z')})/`, antes = await mes(hoy.slice(0, 7)), de = (d, i) => d.cajas.find((y) => y.id === i);
      const desde = new Date(Date.UTC(Number(hoy.slice(0, 4)), Number(hoy.slice(5, 7)) - 2, 1)).toISOString().slice(0, 10);
      PG.cajas = antes.cajas.map((y) => ({ id: y.id, saldo: y.saldo / 100, mov: bd.prepare("SELECT documento, nat, fecha, valor FROM pos WHERE caja=? AND fecha>=? AND valor<>0").all(y.id, desde).map((m, i) => ({ contabdetid: 8e8 + y.id * 1e4 + i, prefijo: m.documento.split(' ')[0], numero: Number(m.documento.split(' ')[1]), nat: m.nat, fecha: `/Date(${Date.parse(m.fecha + 'T05:00Z')})/`, valor: (m.nat === 'D' ? 1 : -1) * m.valor / 100 })) }));
      const pasa = (n, v) => { for (const [i, nat, s] of [[49, 'C', -1], [44, 'D', 1]]) { const y = PG.cajas.find((q) => q.id === i); y.saldo = Math.round((y.saldo + s * v) * 100) / 100; y.mov.push({ contabdetid: 9e8 + n * 10 + i, prefijo: 'TRC', numero: n, nat, fecha: F, valor: s * v }); } PG.traslados.push({ Documento: 'TRC - ' + n, Usuario_Creacion: 'GABRIELA DE PRUEBA LOPEZ' }); };
      pasa(7001, 12.34);
      ok((await api('conectar-foto', ke, {})).foto && antes.yo.conecta && (await api('conectar-foto', '', {})).e === 401 && (await api('conectar', '', { letras: 'ABCDEF' })).e === 401 && antes.cerrada === undefined, 'el equipo de Conciliación puede conectar POS Gold; sin entrar, nadie');
      const f1 = await api('conectar-foto', jp, {});
      ok(/^data:image\/gif;base64,R0lG/.test(f1.foto) && f1.nit === false && Object.keys(f1).sort().join() === 'cuenta,e,foto,nit', 'trae la imagen de las letras y nada más');
      ok(/NIT/.test((await api('conectar', jp, { letras: 'ABCDEF' })).error) && /no coinciden/.test((await api('conectar', jp, { letras: 'XXXXXX', nit: '12345' })).error) && /vencieron/.test((await api('conectar', jp, { letras: 'ABCDEF', nit: '12345' })).error), 'con otras letras no entra, y cada imagen sirve una vez');
      await api('conectar-foto', jp, {}); ok(/Usuario inactivo/.test((await api('conectar', jp, { letras: 'MALCLAVE', nit: '12345' })).error), 'si POS Gold no acepta la cuenta, dice por qué');
      for (const otras of [PG.cajas.map((y) => ({ ...y, id: y.id + 500 })), PG.cajas.map((y) => ({ ...y, saldo: y.saldo + 7 }))]) {
        const suyas = PG.cajas; PG.cajas = otras; await api('conectar-foto', jp, {}); const x = await api('conectar', jp, { letras: 'ABCDEF', nit: '12345' }); PG.cajas = suyas;
        ok(/no son las de Conciliación/.test(x.error) && (await mes(hoy.slice(0, 7))).cerrada === undefined, 'si el usuario abre las cajas de otra empresa, no se conecta');
      }
      await api('conectar-foto', jp, {}); const con1 = await api('conectar', jp, { letras: 'ABCDEF', nit: '12345' });
      ok(con1.ok && Object.keys(con1).sort().join() === 'e,ok', 'con las letras buenas queda conectado' + (con1.error || ''));
      const listo = await espera(async () => { const d = await mes(hoy.slice(0, 7)); return de(d, 49).saldo === de(antes, 49).saldo - 1234 && d.vivo && d; });
      ok(listo && de(listo, 44).saldo === de(antes, 44).saldo + 1234 && listo.cerrada === 0 && listo.cuadrada.mal === 0 && listo.cuadrada.por === 'El servidor', 'trae solo el traslado que faltaba y las cajas dan igual');
      ok((await ras('q=TRC 7001')).lista.some((y) => y.por === 'Gabriela'), 'y dice quién lo hizo');
      if (!dejar) {
        const n0 = PG.pide.length, v0 = listo.vivo, sigue = await espera(async () => { const d = await mes(hoy.slice(0, 7)); return d.vivo > v0 && d; });
        ok(sigue && sigue.vivo - v0 < 40000 && PG.pide.slice(n0).join() === 'GET /Tesoreria/CajaControl/GetDataIndex' && sigue.v === listo.v, 'vuelve a los 30 segundos y, si todo da igual, hace una sola consulta y no mueve nada');
        pasa(7002, 5); PG.cae = true; const caidaV = await espera(async () => PG.pide.length > n0 + 1); PG.cae = false;
        ok(caidaV && (await mes(hoy.slice(0, 7))).cerrada === 0, 'si POS Gold falla un momento, no se da por cerrada');
        const otro = await espera(async () => { const d = await mes(hoy.slice(0, 7)); return de(d, 49).saldo === de(antes, 49).saldo - 1734 && d; });
        ok(otro && otro.cuadrada.mal === 0, 'y a la siguiente trae el traslado nuevo');
        PG.viva = ''; const cerro = await espera(async () => { const d = await mes(hoy.slice(0, 7)); return d.cerrada > 0 && d; });
        ok(cerro, 'si POS Gold cierra la sesión, queda dicho');
        const n1 = PG.pide.length; await new Promise((z) => setTimeout(z, 3000)); ok(PG.pide.length === n1, 'y no insiste sin que alguien escriba las letras');
        ok((await api('conectar-foto', mi.llave, {})).nit === true && (await api('conectar', mi.llave, { letras: 'ABCDEF' })).ok, 'Miller vuelve a conectar sin escribir el NIT');
        const otra = { usuario: 'otra', clave: 'Clave + rara&=ñ' };
        await api('conectar-foto', mi.llave, {}); ok((await api('conectar', mi.llave, { letras: 'ABCDEF', usuario: 'otra' })).e === 400, 'usuario sin clave no se intenta');
        const c1 = await api('conectar', mi.llave, { letras: 'ABCDEF', ...otra }); ok(c1.ok && PG.quien === 'otra/' + otra.clave && !JSON.stringify(c1).includes('rara'), 'entra con otro usuario y la clave no vuelve en la respuesta');
        ok((await api('conectar-foto', ke, {})).cuenta === true && (await api('conectar', ke, { letras: 'ABCDEF' })).ok && PG.quien === 'otra/' + otra.clave, 'la próxima vez a Kelwin ya solo le pide las letras');
      }
      ok(PG.pide.every((y) => y.startsWith('GET ') || y === 'POST /User/Login'), 'en POS Gold solo lee');
      for (const n of dejar ? [] : [7001, 7002]) { bd.prepare('DELETE FROM pos WHERE documento=?').run('TRC ' + n); }
    }

    // Copia de seguridad: se hace sola, se puede bajar y con ella se vuelve a armar todo.
    ok((await api('copiar', ke, {})).e === 403 && (await api('copia?dia=' + hoyVe(), ke)).e === 403, 'la copia no la maneja cualquiera');
    ok((await fetch(S + '/__scheduled?cron=0+7+*+*+*')).ok && (await api('ajustes', jp)).copias?.[0]?.dia === hoyVe(), 'la copia diaria se hace sola');
    const k = await api('copia?dia=' + hoyVe(), jp), texto = JSON.stringify(k.tablas);
    ok(k.tablas.pos.length > 5 && k.tablas.notas && k.tablas.historial.length && !['personas', 'sesiones', 'intentos', 'conectores'].some((t) => k.tablas[t]) && !texto.includes('sesion'), 'la copia lleva los movimientos y ninguna clave');
    const nueva = new DatabaseSync(':memory:');
    for (const m of readdirSync(aqui + 'migraciones').sort()) nueva.exec(readFileSync(aqui + 'migraciones/' + m, 'utf8'));
    nueva.exec('BEGIN;' + ordenes(k) + 'COMMIT');
    ok(Object.keys(k.tablas).every((t) => JSON.stringify(nueva.prepare(`SELECT * FROM "${t}"`).all()) === JSON.stringify(k.tablas[t])), 'con la copia se vuelve a armar todo igual, dato por dato');
    const copiasBd = readdirSync(carpeta).filter((x) => /^[0-9a-f]{64}\.sqlite$/.test(x)).map((x) => new DatabaseSync(carpeta + x, { timeout: 5000 })).find((b) => b.prepare("SELECT 1 FROM sqlite_master WHERE name='partes'").get()); for (const [d] of [['2020-01-01'], ['2026-10-01'], ['2026-10-02']]) copiasBd.prepare('INSERT INTO copias VALUES (?,1,1,1,?)').run(d, 'x');
    await api('copiar', jp, {}); const quedan = (await api('ajustes', jp)).copias.map((y) => y.dia);
    ok(quedan.includes('2026-10-01') && !quedan.includes('2026-10-02') && !quedan.includes('2020-01-01') && quedan.filter((d) => d === hoyVe()).length === 1, 'se borran las copias viejas y queda la primera de cada mes');
    bd.prepare("DELETE FROM pos WHERE id='51:7'").run(); bd.prepare("DELETE FROM notas WHERE documento='RCBS 3001'").run(); bd.exec("UPDATE ajustes SET valor=valor+1 WHERE clave='version'");
  }
  {
    const ve = async (l) => (await api('datos?mes=2026-12', l)).yo.aviso;
    ok(await ve(ke) === true && await ve(mi.llave) === true && await ve(jp) === false, 'el aviso del Excel le sale a Kelwin y a Miller, no a Juan Pablo');
    if (!dejar) await api('enterado', ke, {});
    const p = Object.fromEntries((await api('ajustes', jp)).personas.map((x) => [x.usuario, x.aviso]));
    ok(dejar || (await ve(ke) === false && await ve(mi.llave) === true && p.kelwin > 1 && p.miller === 1 && p.gabriela === 1 && p.juanpablo === 0), 'al tocar «Entendido» no le vuelve a salir, y solo a esa persona');
  }
  await api('salir', ke, {});
  ok((await api('datos?mes=2026-12', ke)).e === 401, 'salir cierra la sesión');
  if (dejar) writeFileSync(aqui + 'pruebas/llave.txt', process.env.COMO === 'miller' ? mi.llave : jp);
} catch (e) { console.error(e); fallas++; }
console.log(`${hechas - fallas} de ${hechas} bien`);
if (dejar) console.log('Servidor encendido en ' + S); else fin(fallas ? 1 : 0);
