// A quién hay que atender hoy, las tareas de cada cliente y el reporte de la semana. Aquí no se le escribe a ningún cliente.
import { exigir } from './falla.js';
import { anotar, anotacion } from './datos.js';

const DIA = 86400000, CARACAS = 4 * 3600000;
export const TARDE = 900000; // 15 minutos, igual que el reloj rojo de la pantalla
// Lo que espera hace más de una semana ya no es de hoy: se cuenta aparte.
const VIEJO = 7 * DIA;
export const MOTIVOS = ['Precio', 'No contestó más', 'No había existencia', 'Compró en otro lado', 'Envío o ubicación', 'Solo preguntaba', 'Otro'];
/** Días sin hablar que hacen que una oportunidad se enfríe, hasta cuándo vale la pena retomarla y qué hacer. */
export const ENFRIA = {
  'Diagnóstico y calificación': [2, 30, 'Pregúntale qué decidió o mándale la cotización.'],
  'Cotización entregada': [2, 30, 'Pregúntale si tiene dudas con la cotización.'],
  'Datos de envío y orden': [1, 30, 'Pídele lo que falta para cerrar el pedido.'],
  'Pendiente de pago': [1, 30, 'Pregúntale por el pago.'],
  'Pago reportado': [1, 30, 'Revisa su pago y confírmale.'],
  'Preparación y logística': [2, 30, 'Cuéntale cómo va su pedido.'],
  'Despachado': [3, 30, 'Pregúntale si le llegó bien.'],
  'Posventa y recompra': [30, 75, 'Ya puede volver a comprar: ofrécele reponer.'],
};

export const inicioDia = (t = Date.now()) => Math.floor((t - CARACAS) / DIA) * DIA + CARACAS;
const FICHA = 'v.id, v.nombre, v.etapa, v.asignado, v.ultimo, v.ultimo_texto, v.espera, v.valor, c.tipo, c.marca, c.nombre AS canal';
// CROSS JOIN: primero los chats que cumplen, por su índice, y después su cuenta. Al revés leería todos los chats.
const DE = 'FROM conversaciones v CROSS JOIN canales c ON c.id=v.canal_id';
const DE_TAREAS = 'FROM tareas t CROSS JOIN conversaciones v ON v.id=t.conv_id CROSS JOIN canales c ON c.id=v.canal_id';

function frias() {
  const ahora = Date.now(), v = [];
  const f = Object.entries(ENFRIA).map(([e, [desde, hasta]]) => { v.push(e, ahora - hasta * DIA, ahora - desde * DIA); return '(v.etapa=? AND v.ultimo>? AND v.ultimo<?)'; });
  return { f: `(${f.join(' OR ')}) AND v.estado='abierto' AND v.espera=0 AND NOT EXISTS (SELECT 1 FROM tareas t WHERE t.conv_id=v.id AND t.hecha=0)`, v };
}

/** El mismo filtro de siempre (marca, cuentas y chats de cada quien), más la marca abierta y la persona elegida. */
function acotado({ f, v }, p) {
  const g = [...f], w = [...v];
  if (p.get('marca')) { g.push('c.marca=?'); w.push(p.get('marca')); }
  if (p.get('asignado')) { g.push('v.asignado=?'); w.push(p.get('asignado')); }
  return { f: g.join(' AND '), v: w };
}

export async function hoy(env, alcance, p) {
  const a = acotado(alcance, p), ahora = Date.now(), r = frias(), manana = inicioDia() + DIA;
  const [espera, viejas, tareas, retomar, cuantas] = await env.DB.batch([
    env.DB.prepare(`SELECT ${FICHA} ${DE} WHERE v.espera>0 AND v.espera>? AND ${a.f} ORDER BY v.espera LIMIT 100`).bind(ahora - VIEJO, ...a.v),
    env.DB.prepare(`SELECT COUNT(*) AS n ${DE} WHERE v.espera>0 AND v.espera<=? AND ${a.f}`).bind(ahora - VIEJO, ...a.v),
    env.DB.prepare(`SELECT t.id AS tarea, t.texto, t.vence, t.creo, ${FICHA} ${DE_TAREAS} WHERE t.hecha=0 AND t.vence<? AND ${a.f} ORDER BY t.vence LIMIT 200`).bind(manana + 7 * DIA, ...a.v),
    env.DB.prepare(`SELECT ${FICHA} ${DE} WHERE ${r.f} AND ${a.f} ORDER BY v.valor DESC, v.ultimo DESC LIMIT 60`).bind(...r.v, ...a.v),
    env.DB.prepare(`SELECT COUNT(*) AS n ${DE} WHERE ${r.f} AND ${a.f}`).bind(...r.v, ...a.v),
  ]);
  return {
    espera: espera.results.map((c) => ({ ...c, despedida: despedida(c) })), viejas: viejas.results[0].n, tareas: tareas.results, manana,
    retomar: retomar.results.map((c) => ({ ...c, consejo: ENFRIA[c.etapa][2] })), porRetomar: cuantas.results[0].n,
  };
}

/** Lo urgente en un número: clientes con más de 15 minutos esperando y tareas de hoy o vencidas. */
export async function pendientes(env, alcance, p) {
  const a = acotado(alcance, p), ahora = Date.now();
  const [e, t] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS n ${DE} WHERE v.espera>0 AND v.espera>? AND v.espera<? AND ${a.f}`).bind(ahora - VIEJO, ahora - TARDE, ...a.v),
    env.DB.prepare(`SELECT COUNT(*) AS n ${DE_TAREAS} WHERE t.hecha=0 AND t.vence<? AND ${a.f}`).bind(inicioDia() + DIA, ...a.v),
  ]);
  return { esperan: e.results[0].n, tareas: t.results[0].n };
}

export const tareasDe = async (env, conv, vez = 0) =>
  (await env.DB.prepare('SELECT id, texto, vence, creo FROM tareas WHERE conv_id=?1 AND hecha=0 AND (?2=0 OR vez=?2) ORDER BY vence LIMIT 20').bind(conv, vez).all()).results;

const tocar = (env, conv) => env.DB.prepare('UPDATE conversaciones SET cambio=? WHERE id=?').bind(Date.now(), conv).run();

export async function crear(env, u, c, b) {
  // Para un día, o para dentro de un rato: «en 1 hora».
  const texto = String(b.texto || '').trim().slice(0, 200), rato = Math.floor(Number(b.minutos)) || 0, dia = rato >= 5 && rato <= 1440 ? Date.now() + rato * 60000 : /^\d{4}-\d\d-\d\d$/.test(b.dia || '') ? Date.parse(b.dia + 'T09:00:00-04:00') : NaN;
  exigir(texto, 400, 'Escribe qué hay que hacer.');
  exigir(dia >= inicioDia() && dia < Date.now() + 366 * DIA, 400, 'Elige un día de hoy en adelante.');
  await env.DB.prepare('INSERT INTO tareas (conv_id, texto, vence, creo, creado, vez) VALUES (?,?,?,?,?,?)').bind(c.id, texto, dia, u.nombre, Date.now(), c.vez).run();
  await anotar(env, 'lead', c.id, u.nombre, `Tarea para ${rato ? 'dentro de ' + (rato % 60 ? rato + ' min' : rato / 60 + ' h') : 'el ' + b.dia.split('-').reverse().slice(0, 2).join('/')}: ${texto}`, 1, c.vez);
  await tocar(env, c.id);
  return { ok: true };
}

export async function terminar(env, u, c, tarea) {
  const t = await env.DB.prepare('UPDATE tareas SET hecha=?, hizo=? WHERE id=? AND conv_id=? AND hecha=0 RETURNING texto, vez').bind(Date.now(), u.nombre, Number(tarea), c.id).first();
  exigir(t, 404, 'Esa tarea ya no está pendiente.');
  await anotar(env, 'lead', c.id, u.nombre, 'Tarea hecha: ' + t.texto, 1, t.vez);
  await tocar(env, c.id);
  return { ok: true };
}

/** El cliente solo dijo «gracias»: deja de contar como que espera. No cuenta como respuesta. */
export async function atendido(env, u, c) {
  if (!c.espera) return { ok: true };
  await env.DB.prepare('UPDATE conversaciones SET espera=0, falta=0, sin_leer=0, cambio=? WHERE id=?').bind(Date.now(), c.id).run();
  await anotar(env, 'lead', c.id, u.nombre, 'Marcó que no necesita respuesta', 1);
  return { ok: true };
}

/** El cliente solo se despidió: un único mensaje que da las gracias o es puro emoji. Un «ok» o un 👍 solos pueden ser un «sí, envíalo»: esos siguen esperando. */
const llano = (t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const ADIOS = /^(ok|okey|okay|oki|vale|(muchas|mil|muchisimas)? ?gracias|igualmente|amen|bendiciones|saludos|feliz (dia|tarde|noche|semana|navidad|ano)( nuevo)?|(buen|buena|buenas|lindo|linda) (dia|tarde|noche|tardes|noches)|que (este|estes|tenga|tengas|pase|pases) (un )?(feliz|buen|buena|lindo|linda) (dia|tarde|noche)|a (la orden|usted|ti)|amiga?o?|y|igual|para ti|tambien)$/;
export function despedida(c) {
  if (c.espera !== c.ultimo) return false;
  const t = llano(c.ultimo_texto), partes = t.replace(/[^\p{L}\p{N}?¿,.!\n ]/gu, ' ').split(/[,.!\n]+/).map((x) => x.trim().replace(/ +/g, ' ')).filter(Boolean);
  if (!partes.length) return /[🙏❤😊🥰😘🤗💕💖🙌]/u.test(t) && !/[?¿👍👌✅🤝]/u.test(t);
  // «Buenas noches» o «saludos» solos son un saludo: alguien que empieza a escribir.
  if (!/\b(gracias|igualmente|amen)\b/.test(t)) return false;
  // «ok gracias amiga»: se quita lo conocido y no puede quedar nada.
  return partes.every((x) => { let r = x; for (let i = 0; i < 4 && r && !ADIOS.test(r); i++) { const p = r.split(' '); let n = p.length; while (n && !ADIOS.test(p.slice(0, n).join(' '))) n--; if (!n) return false; r = p.slice(n).join(' '); } return !r || ADIOS.test(r); });
}

/** Quita de «esperan respuesta» los chats donde el cliente solo se despidió. Cada uno se vuelve a comprobar aquí. */
export async function despedidos(env, u, alcance, b) {
  const ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).map(Number))].filter(Boolean).slice(0, 80);
  exigir(ids.length, 400, 'No hay chats que quitar.');
  const l = (await env.DB.prepare(`SELECT v.id, v.espera, v.ultimo, v.ultimo_texto ${DE} WHERE v.espera>0 AND v.id IN (${ids.map(() => '?').join(',')}) AND ${alcance.f.join(' AND ')}`).bind(...ids, ...alcance.v).all()).results.filter(despedida);
  // Si entró otro mensaje en este momento, ese chat no se toca.
  if (l.length) await env.DB.batch(l.flatMap((c) => [env.DB.prepare('UPDATE conversaciones SET espera=0, falta=0, sin_leer=0, cambio=? WHERE id=? AND ultimo=?').bind(Date.now(), c.id, c.ultimo), anotacion(env, 'lead', c.id, u.nombre, 'Marcó que no necesita respuesta', 1)]));
  return { ok: true, n: l.length };
}

/** El próximo cliente por responder: primero los del último día, por orden de llegada; después los demás, del más nuevo al más viejo. */
export async function siguiente(env, alcance, p) {
  const a = acotado(alcance, p), dia = Date.now() - DIA, salta = (p.get('salta') || '').split(',').map(Number).filter(Boolean).slice(0, 60), fuera = salta.length ? ` AND v.id NOT IN (${salta.map(() => '?').join(',')})` : '';
  const [uno, todos] = await env.DB.batch([
    env.DB.prepare(`SELECT v.id ${DE} WHERE v.espera>0 AND ${a.f}${fuera} ORDER BY v.espera<${dia}, CASE WHEN v.espera<${dia} THEN -v.espera ELSE v.espera END LIMIT 1`).bind(...a.v, ...salta),
    env.DB.prepare(`SELECT COUNT(*) AS n ${DE} WHERE v.espera>0 AND ${a.f}`).bind(...a.v),
  ]);
  return { id: uno.results[0]?.id || 0, quedan: todos.results[0].n };
}

export const mediana = (l) => { if (!l.length) return 0; const o = [...l].sort((a, b) => a - b), m = o.length >> 1; return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2; };

/** Semana de lunes a domingo, hora de Venezuela, junto a la anterior para comparar. */
export async function reporte(env, alcance, p) {
  const atras = Math.min(12, Math.max(0, Math.floor(Number(p.get('atras')) || 0))), a = acotado(alcance, p);
  const lunes = inicioDia() - ((new Date(Date.now() - CARACAS).getUTCDay() + 6) % 7) * DIA - atras * 7 * DIA, previa = lunes - 7 * DIA, fin = lunes + 7 * DIA;
  const S = (col) => `CASE WHEN ${col}>=${lunes} THEN 0 ELSE 1 END AS s`;
  const [leads, resp, ultimas, hechas, vencidas, horas, esperan, anteriores] = (await env.DB.batch([
    env.DB.prepare(`SELECT ${S('v.creado')}, v.asignado, COUNT(*) AS n ${DE} WHERE v.creado>=? AND v.creado<? AND ${a.f} GROUP BY 1,2`).bind(previa, fin, ...a.v),
    env.DB.prepare(`SELECT ${S('r.fecha')}, v.asignado, r.tardo FROM respuestas r CROSS JOIN conversaciones v ON v.id=r.conv_id CROSS JOIN canales c ON c.id=v.canal_id WHERE r.fecha>=? AND r.fecha<? AND ${a.f} LIMIT 30000`).bind(previa, fin, ...a.v),
    env.DB.prepare(`SELECT ${S('v.cerrado')}, v.asignado, v.estado, v.motivo, v.etapa, COUNT(*) AS n, SUM(v.valor) AS valor ${DE} WHERE v.cerrado>0 AND v.cerrado>=? AND v.cerrado<? AND v.estado<>'abierto' AND ${a.f} GROUP BY 1,2,3,4,5`).bind(previa, fin, ...a.v),
    env.DB.prepare(`SELECT ${S('t.hecha')}, v.asignado, COUNT(*) AS n ${DE_TAREAS} WHERE t.hecha>0 AND t.hecha>=? AND t.hecha<? AND ${a.f} GROUP BY 1,2`).bind(previa, fin, ...a.v),
    env.DB.prepare(`SELECT v.asignado, COUNT(*) AS n ${DE_TAREAS} WHERE t.hecha=0 AND t.vence<? AND ${a.f} GROUP BY 1`).bind(inicioDia(), ...a.v),
    env.DB.prepare(`SELECT ((m.fecha-${CARACAS})/3600000)%24 AS hora, COUNT(*) AS n ${DE} CROSS JOIN mensajes m ON m.conv_id=v.id AND m.fecha>=? AND m.fecha<? AND m.entrante=1 WHERE v.ultimo>=? AND ${a.f} GROUP BY 1`).bind(lunes, fin, lunes, ...a.v),
    env.DB.prepare(`SELECT v.asignado, COUNT(*) AS n ${DE} WHERE v.espera>0 AND v.espera>? AND v.espera<? AND ${a.f} GROUP BY 1`).bind(Date.now() - VIEJO, Date.now() - TARDE, ...a.v),
    // Lo que se ganó o se perdió en compras anteriores del mismo cliente también cuenta en su semana.
    env.DB.prepare(`SELECT ${S('o.cerrado')}, v.asignado, o.estado, o.motivo, o.etapa, COUNT(*) AS n, SUM(o.valor) AS valor FROM ventas o CROSS JOIN conversaciones v ON v.id=o.conv_id CROSS JOIN canales c ON c.id=v.canal_id WHERE o.cerrado>0 AND o.cerrado>=? AND o.cerrado<? AND o.estado<>'abierto' AND ${a.f} GROUP BY 1,2,3,4,5`).bind(previa, fin, ...a.v),
  ])).map((x) => x.results), cierres = ultimas.concat(anteriores);
  const suma = (l, f = (x) => x.n) => l.reduce((t, x) => t + f(x), 0);
  const cifras = (s, quien) => {
    const de = (l) => l.filter((x) => (x.s === undefined || x.s === s) && (quien === undefined || x.asignado === quien)), t = de(resp).map((x) => x.tardo), c = de(cierres);
    return {
      leads: suma(de(leads)), respuestas: t.length, mediana: Math.round(mediana(t)), rapidas: t.filter((x) => x <= TARDE).length,
      ganados: suma(c.filter((x) => x.estado === 'ganado')), vendido: suma(c.filter((x) => x.estado === 'ganado'), (x) => x.valor),
      perdidos: suma(c.filter((x) => x.estado !== 'ganado')), hechas: suma(de(hechas)), vencidas: suma(de(vencidas)), esperan: suma(de(esperan)),
    };
  };
  const juntar = (campo) => Object.entries(cierres.filter((x) => x.s === 0 && x.estado !== 'ganado').reduce((g, x) => { const k = x[campo] || 'Sin motivo anotado'; g[k] = (g[k] || 0) + x.n; return g; }, {})).sort((x, y) => y[1] - x[1]);
  const gente = [...new Set([leads, resp, cierres, hechas].flatMap((l) => l.filter((x) => x.s === 0)).concat(vencidas, esperan).map((x) => x.asignado))];
  return {
    desde: lunes, hasta: fin, esta: cifras(0), antes: cifras(1), motivos: juntar('motivo'), etapas: juntar('etapa'),
    personas: gente.map((q) => ({ quien: q, ...cifras(0, q) })).sort((x, y) => y.respuestas - x.respuestas), horas,
  };
}
