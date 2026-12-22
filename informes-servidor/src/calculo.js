// De los datos de cada servidor a las cifras del informe. Todo sale de sumar: aquí no se estima ni se inventa nada.
// Un bloque: { id, t: título, n: nota, k: [[nombre, valor, antes, tipo]], l: [{ t, tipo, f: [[nombre, valor, detalle]] }], tb: [{ t, c: [columnas], x: [tipos], f: [filas] }] }
// Tipos: «$» dinero, «n» cantidad, «%» porcentaje, «m» minutos, «t» texto.
import { corta, dias, finDeMes, mover, MESES, nombrar } from './fechas.js';

const r2 = (n) => Math.round(n * 100) / 100, suma = (l, f) => r2(l.reduce((t, x) => t + f(x), 0));
const pct = (a, b) => (b ? Math.round((1000 * a) / b) / 10 : null);
const agrupar = (l, clave, f) => { const g = new Map(); for (const x of l) { const k = clave(x), y = g.get(k) || [0, 0]; y[0] += f(x); y[1]++; g.set(k, y); } return [...g].map(([k, [v, n]]) => [k, r2(v), n]).sort((a, b) => b[1] - a[1]); };
const en = (l, a, b) => l.filter((x) => x[0] >= a && x[0] <= b);

// Mostrador, consumo interno y las propias empresas no son un cliente que se pueda recuperar.
const CASA = /ITALIANA DE FRAGANCIAS|AURA MARKET|CONSUMIDOR FINAL|CLIENTE (GENERAL|CONTADO)|MOSTRADOR|SHOWROOM|VENTAS? DE CONTADO/i;

function vendido(D, a, b) {
  const N = en(D.notas, a, b), V = en(D.dev, a, b), bruto = suma(N, (x) => x[5]), dev = suma(V, (x) => x[2]);
  return { N, V, bruto, dev, neto: r2(bruto - dev), n: N.length, clientes: new Set(N.map((x) => x[3])).size };
}
const quien = (D, v) => D.asesores[v] || v || 'Sin asesor';
/** Lo de cada asesor, ya sin sus devoluciones. */
function porAsesor(D, a, b) {
  const { N, V } = vendido(D, a, b), g = {};
  const de = (v) => (g[v] ||= { neto: 0, n: 0 });
  for (const x of N) { de(x[2]).neto += x[5]; de(x[2]).n++; }
  for (const x of V) de(x[4]).neto -= x[2];
  return g;
}

export function ventas(D, a, b, [pa, pb]) {
  const x = vendido(D, a, b), hay = pa >= D.desde, y = hay ? vendido(D, pa, pb) : null, A = porAsesor(D, a, b), B = hay ? porAsesor(D, pa, pb) : {};
  const largo = dias(a, b), mes = largo > 45, dia = agrupar(x.N, (n) => (mes ? n[0].slice(0, 7) : n[0]), (n) => n[5]).sort((p, q) => (p[0] < q[0] ? -1 : 1));
  // Los días sin ventas también se ven.
  if (!mes && largo > 1) { const hay = new Set(dia.map((d) => d[0])), tope = b < D.hoy ? b : D.hoy; for (let d = a < D.desde ? D.desde : a; d <= tope; d = mover(d, 1)) if (!hay.has(d)) dia.push([d, 0, 0]); dia.sort((p, q) => (p[0] < q[0] ? -1 : 1)); }
  const filas = [...new Set([...Object.keys(A), ...Object.keys(B)])].map((v) => [quien(D, v), r2(A[v]?.neto || 0), A[v]?.n || 0, A[v]?.n ? r2(A[v].neto / A[v].n) : 0, pct(A[v]?.neto || 0, x.neto), hay ? r2(B[v]?.neto || 0) : null]).sort((p, q) => q[1] - p[1]);
  return {
    id: 'ventas', t: 'Ventas', n: 'Vendido ya sin devoluciones. ' + (hay ? 'Se compara con ' + nombrar(pa, pb) + '.' : 'No hay detalle de antes para comparar.'),
    k: [['Vendido', x.neto, y?.neto, '$'], ['Ventas', x.n, y?.n, 'n'], ['Venta promedio', x.n ? r2(x.bruto / x.n) : 0, y?.n ? r2(y.bruto / y.n) : null, '$'], ['Clientes que compraron', x.clientes, y?.clientes, 'n'], ['Devoluciones', x.dev, y?.dev, '$', 'baja']],
    tb: [{ t: 'Por asesor', c: ['Asesor', 'Vendido', 'Ventas', 'Promedio', 'Del total'].concat(hay ? ['Antes'] : []), x: ['t', '$', 'n', '$', '%'].concat(hay ? ['$'] : []), f: hay ? filas : filas.map((f) => f.slice(0, 5)) }],
    l: largo > 1 ? [{ t: mes ? 'Mes por mes' : 'Día por día', tipo: '$', orden: 1, f: dia.map(([d, v, n]) => [mes ? MESES[Number(d.slice(5)) - 1] : corta(d), v, n + (n === 1 ? ' venta' : ' ventas')]) }] : [],
  };
}

/** La meta es del mes entero: se mira el mes en que termina el período. */
export function meta(D, b) {
  if (!D.meta) return null;
  const a = b.slice(0, 7) + '-01', fin = finDeMes(a), hasta = fin < D.hoy ? fin : D.hoy, x = vendido(D, a, hasta);
  if (a < D.desde) return null;
  const van = dias(a, hasta), total = dias(a, fin), quedan = total - van + 1, abierto = hasta < fin || hasta === D.hoy, falta = r2(Math.max(0, D.meta - x.neto)), A = porAsesor(D, a, hasta);
  return {
    id: 'meta', t: 'Meta de ' + MESES[Number(a.slice(5, 7)) - 1], n: abierto ? `Van ${van} de ${total} días del mes.` : 'Mes cerrado.',
    k: [['Meta', D.meta, null, '$'], ['Vendido en el mes', x.neto, null, '$'], ['Cumplido', pct(x.neto, D.meta), null, '%'], ['Falta', falta, null, '$']].concat(abierto && falta ? [['Hace falta por día', r2(falta / quedan), null, '$'], ['Promedio por día hasta hoy', r2(x.neto / van), null, '$']] : []),
    tb: D.metas.length ? [{ t: 'Meta de cada asesor', c: ['Asesor', 'Vendido', 'Meta', 'Cumplido'], x: ['t', '$', '$', '%'], f: D.metas.map(([v, m]) => [quien(D, v), r2(A[v]?.neto || 0), m, pct(A[v]?.neto || 0, m)]) }] : [],
    l: [],
    dato: { cumplido: pct(x.neto, D.meta), mes: pct(van, total), falta, porDia: r2(falta / quedan), promedio: r2(x.neto / van), abierto },
  };
}

export function clientes(D, a, b) {
  const { N } = vendido(D, a, b), T = agrupar(N, (n) => n[3], (n) => n[5]), antes = new Set(D.notas.filter((n) => n[0] < a).map((n) => n[3])), total = suma(N, (n) => n[5]);
  const nuevos = T.filter(([c]) => !antes.has(c)), H = new Map();
  for (const n of D.notas) { const y = H.get(n[3]) || { ult: '', v: 0, n: 0, ven: '' }; y.v += n[5]; y.n++; if (n[0] >= y.ult) { y.ult = n[0]; y.ven = n[2]; } H.set(n[3], y); }
  const L30 = mover(D.hoy, -30), L120 = mover(D.hoy, -120);
  const volver = [...H].filter(([c, y]) => y.ult < L30 && y.ult >= L120 && y.n > 1 && !CASA.test(c)).sort((p, q) => q[1].v - p[1].v).slice(0, 12);
  return {
    id: 'clientes', t: 'Clientes', n: 'Nuevo = no tenía compras desde ' + corta(D.desde) + '.',
    k: [['Compraron', T.length, null, 'n'], ['Nuevos', nuevos.length, null, 'n'], ['Vendido a nuevos', suma(nuevos, (x) => x[1]), null, '$']],
    tb: [
      { t: 'Los que más compraron', c: ['Cliente', 'Monto', 'Compras', 'Del total'], x: ['t', '$', 'n', '%'], f: T.slice(0, 12).map(([c, v, n]) => [c, v, n, pct(v, total)]) },
      { t: 'Compraban y llevan más de 30 días sin volver', c: ['Cliente', 'Última compra', 'Había comprado', 'Asesor'], x: ['t', 't', '$', 't'], f: volver.map(([c, y]) => [c, corta(y.ult), r2(y.v), quien(D, y.ven)]) },
    ],
    l: [{ t: 'Por ciudad', tipo: '$', f: agrupar(N, (n) => n[4] || 'Sin ciudad', (n) => n[5]).slice(0, 8).map(([c, v, n]) => [c, v, n + (n === 1 ? ' venta' : ' ventas')]) }],
  };
}

export function cartera(D) {
  const C = D.cartera, s = suma(C, (x) => x.s), v = suma(C, (x) => x.v), g = {};
  for (const x of C) { const y = (g[x.ven] ||= [0, 0, 0]); y[0] += x.s; y[1] += x.v; y[2]++; }
  return {
    id: 'cartera', t: 'Por cobrar', n: 'Como está hoy, sin importar el período elegido.',
    k: [['Deben', s, null, '$'], ['Vencido', v, null, '$'], ['Vencido del total', pct(v, s), null, '%'], ['Clientes que deben', new Set(C.map((x) => x.c)).size, null, 'n'], ['Saldos a favor de clientes', D.favor, null, '$']],
    tb: [
      { t: 'Más dinero vencido', c: ['Cliente', 'Vencido', 'Debe', 'Días', 'Asesor'], x: ['t', '$', '$', 'n', 't'], f: C.filter((x) => x.v > 0).sort((p, q) => q.v - p.v).slice(0, 15).map((x) => [x.c, x.v, x.s, x.dias, quien(D, x.ven)]) },
      { t: 'Por asesor', c: ['Asesor', 'Deben', 'Vencido', 'Clientes'], x: ['t', '$', '$', 'n'], f: Object.entries(g).map(([q, y]) => [quien(D, q), r2(y[0]), r2(y[1]), y[2]]).sort((p, q) => q[2] - p[2]) },
    ], l: [],
  };
}

export function productos(D) {
  const P = D.vendido, L = P.lista.filter((x) => x[5] > 0), hay = new Map(D.existencias.map((x) => [x[0], x[2]])), total = suma(L, (x) => x[5]);
  const pocos = L.filter((x) => hay.has(x[0]) && x[4] > 0 && hay.get(x[0]) < x[4]).slice(0, 15), unidad = (x) => (/^GR/.test(x[3]) ? 'g' : '');
  const nota = (P.con < P.notas ? `Con el detalle de ${P.con} de ${P.notas} ventas. ` : '') + (P.faltan.length ? 'Los meses más viejos ya no guardan el detalle por día. ' : '');
  return {
    id: 'productos', t: 'Productos', n: nota + 'Las existencias son las de ahora, en las tres bodegas.',
    k: [['Productos distintos vendidos', L.length, null, 'n'], ['Productos agotados', D.existencias.filter((x) => x[2] <= 0).length, null, 'n'], ['Productos en catálogo', D.existencias.length, null, 'n']],
    tb: [
      { t: 'Los más vendidos', c: ['Producto', 'Monto', 'Cantidad', 'Quedan'], x: ['t', '$', 't', 't'], f: L.slice(0, 15).map((x) => [x[0], x[5], miles(x[4]) + unidad(x), hay.has(x[0]) ? miles(hay.get(x[0])) + unidad(x) : 'Sin dato']) },
      { t: 'Lo que queda no alcanza para vender lo mismo otra vez', c: ['Producto', 'Se vendió', 'Quedan'], x: ['t', 't', 't'], f: pocos.map((x) => [x[0], miles(x[4]) + unidad(x), miles(hay.get(x[0])) + unidad(x)]) },
    ],
    l: [{ t: 'Por grupo', tipo: '$', f: agrupar(L, (x) => x[2] || x[1] || 'Sin grupo', (x) => x[5]).slice(0, 10).map(([c, v]) => [c, v, pct(v, total) + ' %']) }],
    dato: { top: L[0], pocos: pocos.length },
  };
}

const REDES = { whatsapp: 'WhatsApp', instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok' };
export function atencion(x, y, antes) {
  const t = x.total, p = y && x.inicio && x.inicio <= antes ? y.total : null; // antes de encenderse el CRM no hay con qué comparar
  const dia = x.inicio ? new Date(x.inicio - 4 * 3600000).toISOString().slice(0, 10) : '';
  return {
    id: 'atencion', t: 'Atención a clientes', n: (dia ? `El CRM empezó a medir el ${corta(dia)}; los chats de antes vienen del historial. ` : '') + 'Tiempo de respuesta: la mitad de las veces se contestó más rápido que eso.',
    k: [['Chats nuevos', t.leads, p?.leads, 'n'], ['Respuestas', t.respuestas, p?.respuestas, 'n'], ['Tiempo de respuesta', t.mediana, p?.respuestas ? p.mediana : null, 'm', 'baja'], ['Contestadas en 15 min', pct(t.rapidas, t.respuestas), p?.respuestas ? pct(p.rapidas, p.respuestas) : null, '%'], ['Ganadas', t.ganados, p?.ganados, 'n'], ['Perdidas', t.perdidos, p?.perdidos, 'n', 'baja'], ['Esperando ahora', t.esperan, null, 'n']],
    tb: [{ t: 'Por persona', c: ['Persona', 'Chats nuevos', 'Respuestas', 'Tarda', 'Ganadas', 'Perdidas', 'Esperan ahora'], x: ['t', 'n', 'n', 'm', 'n', 'n', 'n'], f: x.personas.map((q) => [q.quien, q.leads, q.respuestas, q.respuestas ? q.mediana : null, q.ganados, q.perdidos, q.esperan]) }],
    l: [{ t: 'Por dónde escriben', tipo: 'n', f: x.redes.map(([r, n]) => [REDES[r] || r, n]) }, { t: 'Por qué se pierden', tipo: 'n', f: x.motivos.map(([m, n]) => [m || 'Sin motivo anotado', n]) }],
  };
}

/** Antes de que naciera el contador no hay con qué comparar. */
export function web(x, y, pa) {
  const t = x.total, d = x.desde?.dia, p = y && d && d <= pa ? y.total : null;
  return {
    id: 'web', t: 'Página web', n: 'auramarketve.com, sin contar al equipo.' + (d ? ' El contador propio empezó el ' + corta(d) + '.' : ''),
    k: [['Visitas', t.visitas, p?.visitas, 'n'], ['Personas', t.personas, p?.personas, 'n'], ['Se fue enseguida', pct(t.fugas || 0, t.visitas), p ? pct(p.fugas, p.visitas) : null, '%', 'baja'], ['Vieron un producto', t.productos || 0, p?.productos, 'n'], ['Agregaron al carrito', t.carritos || 0, p?.carritos, 'n'], ['Enviaron la cotización', t.cotizo || 0, p?.cotizo, 'n'], ['Monto cotizado', r2((t.monto || 0) / 100), p ? r2(p.monto / 100) : null, '$']],
    tb: [{ t: 'De dónde vienen', c: ['Origen', 'Visitas', 'Se fue enseguida', 'Al carrito', 'Cotizó'], x: ['t', 'n', '%', 'n', 'n'], f: x.canales.map((c) => [c.canal, c.visitas, pct(c.fugas, c.visitas), c.carritos, c.cotizo]) }],
    l: [{ t: 'Productos más vistos', tipo: 'n', f: x.productos.slice(0, 10).map((q) => [q.que, q.visitas]) }],
  };
}

export function entregas(x) {
  const e = x.estados, total = Object.values(e).reduce((a, b) => a + b, 0), cerradas = (e.delivered || 0) + (e.cancelled || 0);
  return {
    id: 'entregas', t: 'Entregas', n: 'Pedidos de DI RUTA de esta marca.' + (x.sinMarca ? ` Hay ${x.sinMarca} sin marca reconocida que no se cuentan aquí.` : ''),
    k: [['Pedidos', total, null, 'n'], ['Entregados', e.delivered || 0, null, 'n'], ['Cancelados', e.cancelled || 0, null, 'n'], ['Por entregar', total - cerradas, null, 'n']],
    tb: [{ t: 'Por repartidor', c: ['Repartidor', 'Pedidos', 'Entregados'], x: ['t', 'n', 'n'], f: x.quienes.map((q) => [q.nombre, q.pedidos, q.entregados]) }], l: [],
  };
}

const LINEAS = { italiana: 'Italiana', miller: 'Miller', maracaibo: 'Maracaibo', ebc: 'EBC (AURA)' };
/** pos: movimientos de Conciliación en centavos. AURA es la línea EBC; lo demás es de Italiana. */
export function caja(pos, marca, a, b) {
  const F = pos.filter((p) => p.fecha >= a && p.fecha <= b && p.nat === 'D' && /^RC/.test(p.tipo) && (p.linea === 'ebc') === (marca === 'aura'));
  const plata = (p) => p.valor / 100, docs = new Set(F.map((p) => p.documento)).size, sin = F.filter((p) => p.pendiente);
  return {
    id: 'caja', t: 'Cobros', n: 'Recibos de las cajas que lleva Conciliación, no de todas las de la empresa.',
    k: [['Cobrado', suma(F, plata), null, '$'], ['Recibos', docs, null, 'n'], ['Pagos sin identificar', suma(sin, plata), null, '$']],
    tb: [{ t: 'Los pagos más grandes', c: ['Cliente', 'Monto', 'Fecha', 'Recibo'], x: ['t', '$', 't', 't'], f: [...F].sort((p, q) => q.valor - p.valor).slice(0, 10).map((p) => [p.tercero, plata(p), corta(p.fecha), p.documento]) }],
    l: marca === 'aura' ? [] : [{ t: 'Por línea', tipo: '$', f: agrupar(F, (p) => LINEAS[p.linea] || 'Sin línea', plata).map(([l, v]) => [l, v]) }],
  };
}

export const miles = (n) => Number(n).toLocaleString('es-VE', { maximumFractionDigits: 2 });
const plata = (n) => '$' + Number(n).toLocaleString('es-VE', { maximumFractionDigits: 0 });
export const decir = (v, tipo) => (v === null || v === undefined ? '–' : tipo === '$' ? plata(v) : tipo === '%' ? miles(v) + ' %' : tipo === 'm' ? (v >= 60 ? Math.floor(v / 60) + ' h ' + (v % 60) + ' min' : miles(v) + ' min') : tipo === 'n' ? miles(v) : String(v));

/** Lo importante, en frases armadas con las mismas cifras de abajo. */
export function lectura(bloques) {
  const B = Object.fromEntries(bloques.map((b) => [b.id, b])), k = (b, i) => b.k[i][1], r = [];
  if (B.ventas) {
    const [v, n] = [B.ventas.k[0], k(B.ventas, 1)], as = B.ventas.tb[0].f[0];
    let s = n ? `Se vendieron ${plata(v[1])} en ${miles(n)} ${n === 1 ? 'venta' : 'ventas'}` : 'No hay ventas registradas en este período';
    if (v[2] > 0) { const c = Math.round((100 * (v[1] - v[2])) / v[2]); s += c ? `, ${miles(Math.abs(c))} % ${c > 0 ? 'más' : 'menos'} que en el período anterior (${plata(v[2])})` : ', igual que en el período anterior'; }
    r.push(s + '.');
    if (n && as && B.ventas.tb[0].f.length > 1) r.push(`Quien más vendió: ${as[0]}, ${plata(as[1])} (${miles(as[4])} % del total).`);
  }
  if (B.meta) {
    const d = B.meta.dato;
    r.push(!d.falta ? `La ${B.meta.t.toLowerCase()} ya está cumplida: ${miles(d.cumplido)} %.` : d.abierto
      ? `La ${B.meta.t.toLowerCase()} va en ${miles(d.cumplido)} % con ${miles(d.mes)} % del mes recorrido. Para llegar hacen falta ${plata(d.porDia)} por día; hasta hoy el promedio es ${plata(d.promedio)}.`
      : `La ${B.meta.t.toLowerCase()} cerró en ${miles(d.cumplido)} %. Faltaron ${plata(d.falta)}.`);
  }
  if (B.clientes) {
    const c = B.clientes.tb[0].f[0], v = B.clientes.tb[1].f;
    if (c && c[3] >= 20) r.push(`${c[0]} hizo el ${miles(c[3])} % de las compras: mucho peso en un solo cliente.`);
    if (v.length) r.push(`Conviene llamar a ${v[0][0]}: había comprado ${plata(v[0][2])} y no compra desde el ${v[0][1]}.`);
  }
  if (B.cartera && k(B.cartera, 0)) { const f = B.cartera.tb[0].f[0]; r.push(`Deben ${plata(k(B.cartera, 0))} y ${plata(k(B.cartera, 1))} están vencidos (${miles(k(B.cartera, 2))} %).` + (f ? ` El mayor: ${f[0]}, ${plata(f[1])}.` : '')); }
  if (B.productos?.dato.top) r.push(`Lo más vendido: ${B.productos.dato.top[0]}, ${plata(B.productos.dato.top[5])}.` + (B.productos.dato.pocos ? (B.productos.dato.pocos === 1 ? ' Hay un producto que se vende y se está acabando.' : ` Hay ${B.productos.dato.pocos}${B.productos.dato.pocos === 15 ? ' o más' : ''} productos que se venden y se están acabando.`) : ''));
  if (B.atencion && k(B.atencion, 1)) r.push(`La mitad de los clientes recibió respuesta en ${decir(k(B.atencion, 2), 'm')} o menos.` + (k(B.atencion, 6) ? ` Ahora mismo hay ${miles(k(B.atencion, 6))} esperando.` : ''));
  if (B.web && k(B.web, 0)) r.push(`La página tuvo ${miles(k(B.web, 0))} visitas y ${miles(k(B.web, 5))} ${k(B.web, 5) === 1 ? 'cotización' : 'cotizaciones'}.`);
  if (B.entregas && k(B.entregas, 0)) r.push(`${miles(k(B.entregas, 1))} de ${miles(k(B.entregas, 0))} pedidos con delivery ya se entregaron.`);
  if (B.caja && k(B.caja, 1)) r.push(`Se cobraron ${plata(k(B.caja, 0))} en ${miles(k(B.caja, 1))} recibos.`);
  return r;
}

/** El informe en texto llano: es lo único que lee la IA. */
export function llano(bloques) {
  return bloques.map((b) => [`## ${b.t}`, b.n, ...b.k.map(([n, v, a, t]) => `${n}: ${decir(v, t)}` + (a === null || a === undefined ? '' : ` (antes ${decir(a, t)})`)),
    ...b.tb.filter((t) => t.f.length).map((t) => `${t.t} [${t.c.join(' | ')}]\n` + t.f.slice(0, 12).map((f) => f.map((v, i) => decir(v, t.x[i])).join(' | ')).join('\n')),
    ...b.l.filter((l) => l.f.length).map((l) => `${l.t}\n` + l.f.slice(0, 31).map((f) => `${f[0]}: ${decir(f[1], l.tipo)}${f[2] ? ' (' + f[2] + ')' : ''}`).join('\n'))].filter(Boolean).join('\n')).join('\n\n');
}

const cifra = (s) => { s = s.replace(/[.,]+$/, ''); return Number(/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.')); };
/** Quita de lo que escribió la IA cada frase con un número que no esté en el informe ni en la pregunta. */
export function comprobar(texto, fuente) {
  const hay = (fuente.match(/\d[\d.,]*/g) || []).map(cifra), vale = (n) => n <= 3 || hay.some((h) => Math.abs(h - n) <= Math.max(0.05, h * 0.002) || Math.round(h) === n);
  let fuera = 0;
  const l = texto.replace(/[*#_`]/g, '').split('\n').map((p) => p.split(/(?<=[.!?])\s+/).filter((f) => { const ok = (f.match(/\d[\d.,]*/g) || []).map(cifra).every(vale); if (!ok) fuera++; return ok; }).join(' ').trim()).filter((p) => /[a-záéíóúñ]/i.test(p));
  return { texto: l.join('\n'), fuera };
}
