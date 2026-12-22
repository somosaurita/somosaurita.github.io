// Contador propio de auramarketve.com. La tienda manda lotes chicos; aquí se suman por visita.
import { WorkerEntrypoint } from 'cloudflare:workers';
import { canal } from './canal.js';

const TIPOS = { pagina: 'paginas', producto: 'productos', carrito: 'carritos', toca: 'toques', busca: '', pedido: 'pedido', whatsapp: 'whatsapp', cotiza: 'cotizo' };
const ROBOT = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|curl|python|node|monitor/i;
const TOPE = 300, DIA = 86400000;
// Caracas no cambia de hora: siempre UTC-4.
const diaDe = (ms) => new Date(ms - 4 * 3600000).toISOString().slice(0, 10);
// Si alguien escribe un correo o un teléfono en el buscador, no se guarda.
export const sinDatos = (x, n) => String(x ?? '').replace(/\S+@\S+/g, '…').replace(/\+?\d[\d\s.-]{6,}\d/g, '…').replace(/\s+/g, ' ').trim().slice(0, n);
const entero = (x, tope) => Math.min(tope, Math.max(0, Math.round(Number(x) || 0)));

async function anotar(req, t, env) {
  if (!env.TIENDA.split(',').includes(req.headers.get('origin'))) return;
  if (ROBOT.test(req.headers.get('user-agent') || 'bot')) return;
  if (t.length > 12000) return;
  let b; try { b = JSON.parse(t); } catch { return; }
  if (!b || !/^[a-z0-9-]{12,40}$/.test(b.v || '')) return;
  const ahora = Date.now(), dia = diaDe(ahora), o = b.o || {}, ev = (Array.isArray(b.e) ? b.e : []).filter((e) => Array.isArray(e) && Object.hasOwn(TIPOS, e[0])).slice(0, 60);
  const suma = { paginas: 0, productos: 0, carritos: 0, toques: 0, pedido: 0, whatsapp: 0, cotizo: 0 };
  for (const [k] of ev) if (TIPOS[k]) suma[TIPOS[k]]++;
  const monto = ev.reduce((n, e) => n + (e[0] === 'cotiza' ? entero(e[2] * 100, 1e8) : 0), 0);
  const c = [suma.paginas, suma.productos, suma.carritos, suma.toques, suma.pedido, suma.whatsapp, suma.cotizo];
  const visitante = /^[a-z0-9-]{12,40}$/.test(b.p || '') ? b.p : null;
  const r = await env.DB.prepare(`INSERT INTO visitas (id, visitante, dia, inicio, fin, canal, campana, anuncio, lugar, entrada, movil, interno, segundos, baja, paginas, productos, carritos, toques, pedido, whatsapp, cotizo, monto, eventos)
    VALUES (?1,?2,?3,?4,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21,?22)
    ON CONFLICT (id) DO UPDATE SET visitante=coalesce(visitante, excluded.visitante), fin=?4, interno=max(interno, ?11), segundos=min(segundos+?12, 14400), baja=max(baja, ?13), paginas=paginas+?14, productos=productos+?15,
      carritos=carritos+?16, toques=toques+?17, pedido=pedido+?18, whatsapp=whatsapp+?19, cotizo=cotizo+?20, monto=monto+?21, eventos=eventos+?22 WHERE eventos<${TOPE}
    RETURNING dia`)
    .bind(b.v, visitante, dia, ahora, canal(o), sinDatos(o.c, 80), sinDatos(o.t, 80), sinDatos(o.l, 40), sinDatos(o.e, 80), b.w ? 1 : 0, b.i || ev.some((e) => e[0] === 'cotiza' && e[1] === 'interna') ? 1 : 0, entero(b.t, 120), entero(b.b, 100), ...c, monto, ev.length + 1).first();
  if (!r) return; // esa visita ya llegó a su tope
  const hacer = ev.map(([k, q]) => env.DB.prepare('INSERT INTO eventos (visita, dia, tipo, que) VALUES (?,?,?,?)').bind(b.v, r.dia, k, sinDatos(q, 90)));
  for (const [s, n] of Object.entries(b.s && typeof b.s === 'object' ? b.s : {}).slice(0, 15)) {
    if (entero(n, 120)) hacer.push(env.DB.prepare('INSERT INTO secciones (visita, seccion, dia, segundos) VALUES (?,?,?,?) ON CONFLICT DO UPDATE SET segundos=min(segundos+excluded.segundos, 3600)').bind(b.v, sinDatos(s, 60), r.dia, entero(n, 120)));
  }
  if (hacer.length) await env.DB.batch(hacer);
}

/** Solo Juan Pablo. Se pide un mes vacío para no traer movimientos. */
async function esJuanPablo(env, req) {
  const h = req.headers.get('authorization') || '';
  if (!/^Bearer [0-9a-f]{64}$/.test(h)) return false;
  const ruta = '/api/datos?mes=2000-01', o = { headers: { authorization: h } };
  const r = await (env.CONC_URL ? fetch(env.CONC_URL + ruta, o) : env.CONC.fetch('https://conciliacion' + ruta, o));
  return r.ok && (await r.json()).yo?.nombre === 'Juan Pablo';
}

// «Se fue enseguida»: menos de 10 segundos, una sola página y no tocó nada.
const FUGA = 'sum(paginas<2 AND segundos<10 AND toques=0)';
const EMBUDO = `count(*) visitas, count(DISTINCT coalesce(visitante, id)) personas, ${FUGA} fugas, sum(productos>0) productos, sum(carritos>0) carritos, sum(pedido>0) pedidos, sum(whatsapp>0) whatsapp, sum(cotizo>0) cotizo, sum(monto) monto, round(avg(segundos)) segundos, sum(movil) movil`;
const LISTA = (tipo) => `SELECT e.que, count(DISTINCT e.visita) visitas FROM eventos e JOIN visitas v ON v.id=e.visita AND v.interno=0 WHERE e.dia BETWEEN ?1 AND ?2 AND e.tipo='${tipo}' AND e.que<>'' GROUP BY e.que ORDER BY 2 DESC, 1 LIMIT 15`;

async function resumen(env, q) {
  const f = (x) => /^\d{4}-\d\d-\d\d$/.test(x || ''), hasta = f(q.get('hasta')) ? q.get('hasta') : diaDe(Date.now()), desde = f(q.get('desde')) ? q.get('desde') : hasta;
  const D = 'FROM visitas WHERE dia BETWEEN ?1 AND ?2 AND interno=0';
  const nombres = ['total', 'dias', 'canales', 'campanas', 'secciones', 'productos', 'carritos', 'buscas', 'toques', 'equipo', 'desde'];
  const r = await env.DB.batch([
    `SELECT ${EMBUDO} ${D}`,
    `SELECT dia, ${EMBUDO} ${D} GROUP BY dia ORDER BY dia`,
    `SELECT canal, ${EMBUDO} ${D} GROUP BY canal ORDER BY visitas DESC LIMIT 15`,
    `SELECT canal, campana, anuncio, lugar, ${EMBUDO} ${D} AND canal LIKE 'Anuncio%' GROUP BY 1,2,3,4 ORDER BY visitas DESC LIMIT 20`,
    'SELECT s.seccion que, count(*) visitas, round(avg(s.segundos)) segundos FROM secciones s JOIN visitas v ON v.id=s.visita AND v.interno=0 WHERE s.dia BETWEEN ?1 AND ?2 GROUP BY 1 ORDER BY 2 DESC LIMIT 20',
    LISTA('producto'), LISTA('carrito'), LISTA('busca'), LISTA('toca'),
    'SELECT count(*) n FROM visitas WHERE dia BETWEEN ?1 AND ?2 AND interno=1',
    'SELECT min(dia) dia FROM visitas WHERE ?1<=?2',
  ].map((s) => env.DB.prepare(s).bind(desde, hasta)));
  return Object.fromEntries(nombres.map((n, i) => [n, ['total', 'equipo', 'desde'].includes(n) ? r[i].results[0] : r[i].results]));
}

/** Puerta de Informes (Juan Pablo y Miller). Sin dirección pública. */
export class ParaInformes extends WorkerEntrypoint {
  resumen(desde, hasta) { return resumen(this.env, new URLSearchParams({ desde, hasta })); }
}

export default {
  /** Lo de hace más de un año se borra. */
  async scheduled(c, env) {
    const d = diaDe(Date.now() - 400 * DIA);
    await env.DB.batch(['eventos', 'secciones', 'visitas'].map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE dia<?`).bind(d)));
  },
  async fetch(req, env, ctx) {
    const { pathname, searchParams } = new URL(req.url);
    // La tienda no espera respuesta: si esto falla, a la clienta no le pasa nada.
    if (pathname === '/v' && req.method === 'POST') {
      // El cuerpo se lee antes de contestar: en Cloudflare, después de la respuesta ya no se puede leer.
      const t = await req.text().catch(() => '');
      ctx.waitUntil(anotar(req, t, env).catch((e) => console.error(e.stack)));
      return new Response(null, { status: 204 });
    }
    const headers = { 'access-control-allow-origin': env.ORIGEN, 'access-control-allow-headers': 'authorization', 'access-control-max-age': '86400', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    try {
      // Público y sin números: solo dice si está vivo y a qué hora anotó por última vez.
      if (pathname === '/api/estado') return Response.json({ encendido: true, ultima: (await env.DB.prepare('SELECT max(fin) f FROM visitas').first()).f }, { headers });
      if (pathname !== '/api/resumen' || req.method !== 'GET') return Response.json({ error: 'No existe.' }, { status: 404, headers });
      if (!await esJuanPablo(env, req)) return Response.json({ error: 'Entra de nuevo.' }, { status: 401, headers });
      return Response.json(await resumen(env, searchParams), { headers });
    } catch (e) { console.error(e.stack); return Response.json({ error: 'Algo falló. Intenta de nuevo.' }, { status: 500, headers }); }
  },
};
