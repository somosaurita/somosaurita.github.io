// Puerta de Informes (solo Juan Pablo y Miller): cómo se atendió a los clientes entre dos fechas, y la IA que contesta sus preguntas.
// Solo lee. No sale ningún mensaje ni teléfono de un cliente. Lo que gasta la IA se suma al mismo cupo gratis del día.
import { exigir } from './falla.js';
import { hoy } from './datos.js';
import { MODELO, TOPE, gastado, pensar, sumarUso } from './oportunidades.js';
import { TARDE, mediana } from './seguimiento.js';

export const TOPE_INFORMES = 800;
const DIA = 86400000;

/** desde y hasta en milisegundos; «hasta» no entra. */
export async function atencion(env, marca, desde, hasta) {
  const Q = 'c.activo=1 AND c.marca=?', C = 'CROSS JOIN canales c ON c.id=v.canal_id';
  const [leads, resp, ultimas, esperan, gente, inicio, anteriores] = (await env.DB.batch([
    env.DB.prepare(`SELECT v.asignado, c.tipo, COUNT(*) n FROM conversaciones v ${C} WHERE v.creado>=? AND v.creado<? AND ${Q} GROUP BY 1,2`).bind(desde, hasta, marca),
    env.DB.prepare(`SELECT v.asignado, r.tardo FROM respuestas r CROSS JOIN conversaciones v ON v.id=r.conv_id ${C} WHERE r.fecha>=? AND r.fecha<? AND ${Q} LIMIT 40000`).bind(desde, hasta, marca),
    env.DB.prepare(`SELECT v.asignado, v.estado, v.motivo, COUNT(*) n, SUM(v.valor) valor FROM conversaciones v ${C} WHERE v.cerrado>0 AND v.cerrado>=? AND v.cerrado<? AND v.estado<>'abierto' AND ${Q} GROUP BY 1,2,3`).bind(desde, hasta, marca),
    env.DB.prepare(`SELECT v.asignado, COUNT(*) n FROM conversaciones v ${C} WHERE v.espera>0 AND v.espera>? AND v.espera<? AND ${Q} GROUP BY 1`).bind(Date.now() - 7 * DIA, Date.now() - TARDE, marca),
    env.DB.prepare('SELECT usuario, nombre FROM personas'),
    env.DB.prepare('SELECT MIN(creado) t FROM canales WHERE activo=1 AND marca=?').bind(marca),
    env.DB.prepare(`SELECT v.asignado, o.estado, o.motivo, COUNT(*) n, SUM(o.valor) valor FROM ventas o CROSS JOIN conversaciones v ON v.id=o.conv_id ${C} WHERE o.cerrado>0 AND o.cerrado>=? AND o.cerrado<? AND o.estado<>'abierto' AND ${Q} GROUP BY 1,2,3`).bind(desde, hasta, marca),
  ])).map((x) => x.results), cierres = ultimas.concat(anteriores);
  const nombre = Object.fromEntries(gente.map((x) => [x.usuario, x.nombre])), suma = (l) => l.reduce((t, x) => t + x.n, 0);
  const cifras = (quien) => {
    const de = (l) => (quien === undefined ? l : l.filter((x) => x.asignado === quien)), t = de(resp).map((x) => x.tardo), c = de(cierres), g = c.filter((x) => x.estado === 'ganado');
    return { leads: suma(de(leads)), respuestas: t.length, mediana: Math.round(mediana(t) / 60000), rapidas: t.filter((x) => x <= TARDE).length, ganados: suma(g), perdidos: suma(c) - suma(g), esperan: suma(de(esperan)) };
  };
  const junta = (l, k) => Object.entries(l.reduce((o, x) => ({ ...o, [x[k] || '']: (o[x[k] || ''] || 0) + x.n }), {})).sort((a, b) => b[1] - a[1]);
  return {
    // Desde aquí el CRM mide. Lo de antes entró con el historial, sin tiempos de respuesta completos.
    inicio: inicio[0]?.t || 0, total: cifras(), redes: junta(leads, 'tipo'), motivos: junta(cierres.filter((x) => x.estado !== 'ganado'), 'motivo'),
    personas: [...new Set([...leads, ...resp, ...cierres, ...esperan].map((x) => x.asignado))].map((q) => ({ quien: q ? nombre[q] || q : 'Sin asignar', ...cifras(q) })).sort((a, b) => b.leads - a.leads || b.respuestas - a.respuestas),
  };
}

const CLAVE = () => 'informes_' + hoy();
/** Contesta con las cifras que recibe. Si se acabó lo gratis del día, lo dice: nunca cobra. */
export async function redactar(env, sistema, texto) {
  exigir(env.AI || env.IA_URL, 503, 'La IA no está disponible ahora.');
  const [todo, mio] = await Promise.all([gastado(env), env.DB.prepare('SELECT valor FROM ajustes WHERE clave=?').bind(CLAVE()).first()]);
  if (todo.neuronas >= TOPE || Number(mio?.valor || 0) >= TOPE_INFORMES) return { tope: true };
  const r = await pensar(env, MODELO, [{ role: 'system', content: sistema }, { role: 'user', content: texto.slice(0, 16000) }], { max_tokens: 500, temperature: 0.2 }).catch((e) => { console.error('informes', e.message); });
  if (!r?.texto.trim()) return { falla: true };
  await Promise.all([
    sumarUso(env, r.neuronas, 0),
    env.DB.prepare('INSERT INTO ajustes (clave, valor) VALUES (?,?) ON CONFLICT (clave) DO UPDATE SET valor=CAST(valor AS REAL)+CAST(excluded.valor AS REAL)').bind(CLAVE(), String(r.neuronas)).run(),
  ]);
  return { texto: r.texto.trim() };
}
