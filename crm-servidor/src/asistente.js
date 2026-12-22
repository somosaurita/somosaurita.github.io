// El asistente de voz de los paneles: el GangaBeast de cada quien. Orden de Juan Pablo (22-dic-2026): que piense con la misma IA de Cloudflare que el CRM.
// Gasta del mismo cupo del día y tiene su propio tope, para no dejar al CRM sin borradores. No envía nada a nadie: solo contesta a quien pregunta.
import { exigir } from './falla.js';
import { hoy } from './datos.js';
import { MODELO, TOPE, gastado, pensar, sumarUso } from './oportunidades.js';

export const TOPE_ASISTENTE = 1500;
const clave = () => 'asistente_' + hoy();
// Si el contexto es larguísimo se quita del medio: al final van la personalidad, los datos del día y las reglas.
export const recortar = (s) => (s.length <= 24000 ? s : s.slice(0, 5000) + '\n…\n' + s.slice(-19000));
export const usado = async (env) => Number((await env.DB.prepare('SELECT valor FROM ajustes WHERE clave=?').bind(clave()).first())?.valor || 0);

/** Une los turnos seguidos de la misma persona y empieza siempre por quien pregunta. */
export function charla(mensajes) {
  const l = [];
  for (const m of Array.isArray(mensajes) ? mensajes.slice(-8) : []) {
    const role = m && m.rol === 'ia' ? 'assistant' : 'user', content = String((m && m.texto) || '').trim().slice(0, 1500);
    if (!content || (!l.length && role === 'assistant')) continue;
    if (l.length && l.at(-1).role === role) l.at(-1).content += '\n' + content; else l.push({ role, content });
  }
  return l;
}

export async function responder(env, b) {
  exigir(env.AI || env.IA_URL, 503, 'La IA no está disponible ahora.');
  const sistema = recortar(String(b.sistema || '')), l = charla(b.mensajes);
  exigir(sistema && l.length && l.at(-1).role === 'user', 400, 'Falta la pregunta.');
  const [todo, mio] = await Promise.all([gastado(env), usado(env)]);
  exigir(todo.neuronas < TOPE && mio < TOPE_ASISTENTE, 429, 'El asistente ya usó su parte de hoy. Vuelve a las 8 de la noche.');
  const r = await pensar(env, MODELO, [{ role: 'system', content: sistema }, ...l], { max_tokens: 300, temperature: 0.6 }).catch((e) => { console.error('asistente', e.message); });
  exigir(r && r.texto.trim(), 503, 'La IA no está disponible ahora.');
  await Promise.all([
    sumarUso(env, r.neuronas, 0),
    env.DB.prepare('INSERT INTO ajustes (clave, valor) VALUES (?,?) ON CONFLICT (clave) DO UPDATE SET valor=CAST(valor AS REAL)+CAST(excluded.valor AS REAL)').bind(clave(), String(r.neuronas)).run(),
  ]);
  return { texto: r.texto.trim().slice(0, 1500) };
}
