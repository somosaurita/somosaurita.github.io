// Prueba Informes completo con datos inventados: node pruebas/probar.mjs [--dejar]
import { createServer } from 'node:http';
import servidor from '../src/index.js';
import { base } from './d1.mjs';
import { anterior, entender } from '../src/fechas.js';
import { comprobar } from '../src/calculo.js';
import { atencion, redactar, TOPE_INFORMES } from '../../crm-servidor/src/informes.js';
import { entregas } from '../../rutas-servidor/src/informes.js';
const dejar = process.argv.includes('--dejar'); let n = 0, mal = 0;
const ok = (c, t) => { n++; if (!c) mal++; console.log((c ? 'bien  ' : 'FALLA ') + t); };
const DIA = 86400000, H = new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10), f = (k) => new Date(Date.parse(H + 'T00:00Z') - k * DIA).toISOString().slice(0, 10);
const [JP, MILLER, KELWIN] = ['a', 'b', 'c'].map((x) => x.repeat(64));

// Los otros servidores, con las consultas de verdad del CRM y de Rutas.
const crm = { DB: base(new URL('../../crm-servidor/migraciones/', import.meta.url)), AI: { run: async (m, p) => { crm.leyo = p.messages; return { response: crm.dice, usage: { prompt_tokens: 3000, completion_tokens: 100 } }; } }, dice: 'Asesor Uno vendió $300. Las ventas del año fueron $98.765. Llama a Perfumería Uno.' };
const X = crm.DB.d, t = Date.now();
X.exec(`INSERT INTO canales (id, marca, tipo, nombre, ext_id, datos, creado) VALUES (901,'aura','whatsapp','A','x1','{}',1),(902,'italiana','whatsapp','I','x2','{}',1);`);
for (const [id, canal, q] of [[1, 901, 'raul'], [2, 901, ''], [3, 902, 'lucia']]) X.prepare('INSERT INTO conversaciones (id, canal_id, ext_id, asignado, ultimo, cambio, creado, espera) VALUES (?,?,?,?,?,?,?,?)').run(id, canal, 'e' + id, q, t, t, t - 1000, id === 2 ? t - 3600000 : 0);
for (const [c, m] of [[1, 5], [1, 9], [1, 40], [3, 90]]) X.prepare('INSERT INTO respuestas (conv_id, fecha, tardo) VALUES (?,?,?)').run(c, t - 500, m * 60000);
X.exec(`UPDATE conversaciones SET estado='perdido', motivo='Precio', cerrado=${t - 100} WHERE id=2`);
const rutas = { DB: base(new URL('../../rutas-servidor/migraciones/', import.meta.url)) };
for (const [m, e, r] of [['aura', 'delivered', 1], ['aura', 'pending', null], ['italiana', 'delivered', 2], ['', 'pending', null]]) rutas.DB.d.prepare("INSERT INTO pedidos (marca, documento, fecha, franja, cliente, telefono, direccion, notas, estado, repartidor, creado) VALUES (?,'',?,'morning','C','','','',?,?,1)").run(m, H, e, r);
const marca = (m) => ({
  marca: m, hoy: H, actualizado: '22/12/2026 10:00 AM', hora: '', meta: m === 'aura' ? 9000 : 8000, asesores: { RR: 'Asesor Uno', RM: 'Asesor Dos', LY: 'Asesora Tres' }, desde: f(170), meses: {}, metas: m === 'aura' ? [] : [['LY', 5000]],
  notas: m === 'aura' ? [[f(60), 1, 'RR', 'BODEGÓN <b>VIEJO</b>', 'CARACAS', 500, 0], [f(50), 2, 'RR', 'BODEGÓN <b>VIEJO</b>', 'CARACAS', 400, 0], [f(45), 6, 'RR', 'CLIENTE SHOWROOM', 'CARACAS', 9999, 0], [f(7), 3, 'RR', 'PERFUMERÍA UNO', 'CARACAS', 200, 0], [H, 4, 'RR', 'PERFUMERÍA UNO', 'CARACAS', 350, 100], [H, 5, 'RM', 'TIENDA DOS', 'VALENCIA', 100, 0]] : [[H, 9, 'LY', 'SOLO ITALIANA', 'MARACAY', 7777, 0]],
  dev: m === 'aura' ? [[H, 4, 50, 'PERFUMERÍA UNO', 'RR']] : [], cartera: m === 'aura' ? [{ c: 'PERFUMERÍA UNO', s: 100, v: 40, dias: 35, ven: 'RR', ciu: '', r: [] }] : [], favor: 12,
  vendido: { notas: 2, con: 2, faltan: [], lista: [['SPLASH A', 'CUIDADO', 'EBC', 'UND', 30, 300], ['CREMA B', 'CUIDADO', 'EBC', 'UND', 5, 150]] }, existencias: [['SPLASH A', 'EBC', 4], ['CREMA B', 'EBC', 90], ['OTRO', 'EBC', 0]],
});
const visitas = { total: { visitas: 200, personas: 180, fugas: 100, productos: 40, carritos: 9, cotizo: 2, monto: 45050 }, canales: [{ canal: 'Anuncio Facebook', visitas: 150, fugas: 90, carritos: 4, cotizo: 0 }], productos: [{ que: 'Splash', visitas: 12 }], desde: { dia: f(5) } };
const mov = [['ebc', 10000, 'RCEBC 1', 0], ['ebc', 5000, 'RCEBC 2', 1], ['italiana', 88800, 'RC 1', 0], ['', 99900, 'CE 1', 0]].map(([linea, valor, documento, pendiente]) => ({ linea, valor, documento, pendiente, tipo: documento.split(' ')[0], nat: 'D', fecha: H, tercero: 'CLIENTE ' + documento }));
let sinGold = false;
const env = {
  ORIGEN: dejar ? 'http://localhost:8791' : 'https://somosaurita.github.io', DB: base(new URL('../migraciones/', import.meta.url)),
  CONC: { fetch: async (u, o) => { const q = { [JP]: 'Juan Pablo', [MILLER]: 'Miller', [KELWIN]: 'Kelwin' }[o.headers.authorization.slice(7)]; return q ? Response.json({ yo: { nombre: q }, pos: u.endsWith(H.slice(0, 7)) ? mov : [] }) : Response.json({}, { status: 401 }); } },
  DATOS: { marca: async (m) => { if (sinGold) throw new Error('caído'); return marca(m); } },
  CRM: { atencion: (...a) => atencion(crm, ...a), redactar: (...a) => redactar(crm, ...a) }, WEB: { resumen: async () => visitas }, RUTAS: { entregas: (...a) => entregas(rutas, ...a) },
};
const pide = async (ruta, llave = JP, cuerpo) => { const r = await servidor.fetch(new Request('https://x/api/' + ruta, { method: cuerpo ? 'POST' : 'GET', headers: llave ? { authorization: 'Bearer ' + llave } : {}, body: cuerpo && JSON.stringify(cuerpo) }), env); return { e: r.status, ...(await r.json()) }; };
const hoy = { marca: 'aura', desde: H, hasta: H, temas: [] }, bl = (r, id, i = 0) => r.partes[i].bloques.find((b) => b.id === id), k = (b, x) => b.k.find((y) => y[0] === x);

const ce = console.error; console.error = () => {};
for (const ruta of ['yo', 'guardados', 'informe?id=1']) ok((await pide(ruta, '')).e === 401 && (await pide(ruta, 'd'.repeat(64))).e === 401 && (await pide(ruta, KELWIN)).e === 403, ruta + ': sin sesión, con una falsa o siendo Kelwin no se ve nada');
ok((await pide('informe', KELWIN, hoy)).e === 403 && (await pide('informe', '', hoy)).e === 401, 'nadie más puede pedir un informe');
ok((await pide('yo')).nombre === 'Juan Pablo' && (await pide('yo', MILLER)).nombre === 'Miller', 'Juan Pablo y Miller sí entran');
const r = await pide('informe', JP, hoy), v = bl(r, 'ventas');
ok(r.e === 200 && r.partes[0].bloques.length === 9, 'el informe completo de AURA trae sus nueve partes');
ok(k(v, 'Vendido')[1] === 400 && k(v, 'Vendido')[2] === 200 && k(v, 'Ventas')[1] === 2 && k(v, 'Devoluciones')[1] === 50, 'suma las ventas, resta las devoluciones y compara con el mismo día de la semana pasada');
ok(v.tb[0].f[0].join() === 'Asesor Uno,300,1,300,75,200' && v.tb[0].f[1][1] === 100, 'lo de cada asesor va sin sus devoluciones');
ok(bl(r, 'clientes').tb[1].f[0][0].includes('VIEJO') && bl(r, 'clientes').tb[1].f.length === 1 && k(bl(r, 'clientes'), 'Nuevos')[1] === 1, 'encuentra a quien dejó de comprar y al cliente nuevo');
ok(bl(r, 'productos').tb[1].f.map((x) => x[0]).join() === 'SPLASH A' && k(bl(r, 'productos'), 'Productos agotados')[1] === 1, 'avisa del producto que se acaba');
ok(k(bl(r, 'atencion'), 'Chats nuevos')[1] === 2 && k(bl(r, 'atencion'), 'Tiempo de respuesta')[1] === 9 && k(bl(r, 'atencion'), 'Esperando ahora')[1] === 1 && bl(r, 'atencion').l[1].f[0].join() === 'Precio,1', 'la atención sale del CRM, solo de esa marca');
ok(k(bl(r, 'entregas'), 'Pedidos')[1] === 2 && k(bl(r, 'entregas'), 'Entregados')[1] === 1 && /1 sin marca/.test(bl(r, 'entregas').n), 'las entregas, y dice cuántas no tienen marca');
ok(k(bl(r, 'caja'), 'Cobrado')[1] === 150 && k(bl(r, 'caja'), 'Pagos sin identificar')[1] === 50, 'los cobros de AURA son los de su línea');
ok(k(bl(r, 'web'), 'Monto cotizado')[1] === 450.5 && r.partes[0].lectura.length >= 7 && !r.respuesta, 'la página y el resumen; sin pregunta no gasta IA');
const i = await pide('informe', MILLER, { ...hoy, marca: 'italiana' });
ok(!/PERFUMER|TIENDA DOS|RCEBC/.test(JSON.stringify(i)) && k(bl(i, 'caja'), 'Cobrado')[1] === 888 && !bl(i, 'web') && /Shopify/.test(i.partes[0].notas.join()), 'el de Italiana no trae nada de AURA');
const d = await pide('informe', JP, { ...hoy, temas: ['ventas'], pregunta: '¿quién vendió más hoy en las dos marcas?' });
ok(d.marca === 'ambas' && d.partes.length === 2 && bl(d, 'ventas', 1).k[0][1] === 7777 && d.partes[0].bloques.length === 2, 'entiende las dos marcas y las separa');
ok(/Asesor Uno vendió \$300/.test(d.respuesta) && /Llama a/.test(d.respuesta) && !/98/.test(d.respuesta) && crm.leyo[1].content.includes('Asesor Uno'), 'la IA contesta y se le borra el número inventado');
X.prepare("UPDATE ajustes SET valor=? WHERE clave LIKE 'informes_%'").run(String(TOPE_INFORMES)); crm.leyo = null;
ok(/8 de la noche/.test((await pide('informe', JP, { ...hoy, pregunta: 'cómo vamos' })).respuesta) && !crm.leyo, 'al llegar a lo gratis no gasta más y el informe sale igual');
sinGold = true; const s = await pide('informe', JP, hoy);
ok(s.e === 200 && !bl(s, 'ventas') && /No se pudo leer: POS Gold/.test(s.partes[0].notas.join()), 'si POS Gold no responde lo dice, no pone ceros');
ok((await pide('informe', JP, { ...hoy, temas: ['ventas'] })).e === 503, 'sin ningún dato no guarda un informe vacío'); sinGold = false;
for (const x of [{ marca: 'otra' }, { desde: '2026-02-31' }, { desde: f(-1), hasta: f(-1) }, { desde: f(400) }, { desde: H, hasta: f(1) }]) ok((await pide('informe', JP, { ...hoy, ...x })).e === 400, 'rechaza ' + JSON.stringify(x));
const g = await pide('guardados', MILLER), viejo = await pide('informe?id=' + g.guardados.at(-1).id, MILLER);
ok(g.guardados.length === 5 && viejo.titulo === r.titulo && viejo.partes[0].bloques.length === 9 && (await pide('informe?id=999')).e === 404, 'quedan guardados y Miller abre el de Juan Pablo');
ok(anterior('2026-12-01', '2026-12-22').join() === '2026-11-01,2026-11-22' && anterior('2026-12-01', '2026-12-31').join() === '2026-11-01,2026-11-30' && anterior('2026-03-01', '2026-03-30').join() === '2026-02-01,2026-02-28' && anterior('2026-12-21', '2026-12-22').join() === '2026-12-14,2026-12-15', 'compara períodos parejos');
const E = (x) => entender(x, '2026-12-22'); ok(E('ventas de noviembre de Italiana').periodo.join() === '2026-11-01,2026-11-30' && E('del 1 al 15 de diciembre en aura').periodo.join() === '2026-12-01,2026-12-15' && E('la semana pasada').periodo.join() === '2026-12-14,2026-12-20' && E('quién me debe más').temas.join() === 'cartera' && E('cómo vamos').periodo === null, 'entiende lo que se escribe');
ok(comprobar('Van $1.234,50 y 12,5 %. Son 777.', '1.234,5 12,5').fuera === 1 && comprobar('Vendió $1235.', '$1.234,50').fuera === 0, 'compara números escritos de distinta forma');
console.error = ce; console.log(`${n - mal} de ${n}`);
if (!dejar) process.exit(mal ? 1 : 0);
X.exec("DELETE FROM ajustes WHERE clave LIKE 'informes_%'"); env.DB.d.exec('DELETE FROM informes');
createServer(async (q, z) => { let b = ''; for await (const c of q) b += c; const x = await servidor.fetch(new Request('http://x' + q.url, { method: q.method, headers: { authorization: q.headers.authorization || '' }, body: b || undefined }), env); z.writeHead(x.status, Object.fromEntries(x.headers)); z.end(await x.text()); }).listen(8799, () => console.log('encendido en 8799'));
