// Lo que hacía falta para dejar el Excel: historial de cambios, meses cerrados y copia de seguridad diaria.
import { exigir } from './falla.js';

// Venezuela está a 4 horas de la hora universal.
export const hoy = (ms = Date.now()) => new Date(ms - 4 * 3600000).toISOString().slice(0, 10);
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const nombreMes = (m) => `${MESES[Number(m.slice(5)) - 1]} de ${m.slice(0, 4)}`;
const mesReal = (m) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m);

/* ---------- historial ---------- */
/** Una línea del historial. «clave» es el documento (RCBS 4127), lo anotado a mano (a15), una caja (caja:51) o un mes (mes:2026-09). */
export const apuntar = (env, u, clave, que, cambios = []) =>
  env.DB.prepare('INSERT INTO historial (cuando, por, clave, que, cambios) VALUES (?,?,?,?,?)').bind(Date.now(), u.nombre, clave, que, JSON.stringify(cambios));
/** Lo que alguien hizo dentro de POS Gold. «efecto» es cuánto movió cada caja, en centavos. */
export const apuntarPos = (env, documento, que, cambios = [], efecto = [], por = 'POS Gold') =>
  env.DB.prepare("INSERT INTO historial (cuando, por, clave, que, cambios, efecto, origen) VALUES (?,?,?,?,?,?,'posgold')").bind(Date.now(), por, documento, que, JSON.stringify(cambios), JSON.stringify(efecto));
/** Solo lo que quedó distinto, como [dato, antes, después]. */
export const diferencias = (antes, despues) => Object.keys(despues).filter((k) => (antes[k] ?? '') !== (despues[k] ?? '')).map((k) => [k, antes[k] ?? null, despues[k] ?? null]);
const leer = (l) => l.map((x) => ({ ...x, cambios: JSON.parse(x.cambios), efecto: JSON.parse(x.efecto) }));
const HISTORIAL = "SELECT h.id, h.cuando, h.por, h.clave, h.que, h.cambios, h.efecto, h.origen, a.tipo, a.quien, a.documento, a.dolares, a.caja de_caja, COALESCE((SELECT p.tercero FROM pos p WHERE p.documento=h.clave LIMIT 1), '') tercero FROM historial h LEFT JOIN anotados a ON h.clave='a'||a.id";
export const historial = async (env, u, clave) => leer((await env.DB.prepare(`${HISTORIAL}
  WHERE (?1='' OR h.clave=?1 OR h.clave IN (SELECT 'a'||id FROM anotados WHERE documento=?1)) AND (?2=1 OR h.origen='') ORDER BY h.id DESC LIMIT 100`).bind(clave, u.invita ? 1 : 0).all()).results);
/** Todo lo que se movió, aquí y en POS Gold, de 60 en 60. */
export async function rastro(env, u, { antes, por, caja, busca, dinero }) {
  exigir(u.invita, 403, 'La trazabilidad la ven Juan Pablo y Miller.');
  const [l, quienes] = await env.DB.batch([env.DB.prepare(`SELECT * FROM (${HISTORIAL}) h WHERE (?1=0 OR h.id<?1) AND (?2='' OR h.por=?2 OR (?2='POS Gold' AND h.origen='posgold'))
    AND (?3=0 OR h.clave='caja:'||?3 OR EXISTS (SELECT 1 FROM json_each(h.efecto) e WHERE json_extract(e.value,'$[0]')=?3) OR EXISTS (SELECT 1 FROM pos p WHERE p.documento=h.clave AND p.caja=?3) OR EXISTS (SELECT 1 FROM anotados x WHERE 'a'||x.id=h.clave AND (x.caja=?3 OR x.destino=?3)))
    AND (?4='' OR instr(upper(h.clave||' '||h.que||' '||h.cambios||' '||h.tercero||' '||COALESCE(h.quien,'')||' '||COALESCE(h.documento,'')), upper(?4))>0)
    AND (?5=0 OR h.efecto<>'[]' OR h.que LIKE 'Anotó el%' OR h.que LIKE 'Anuló el%' OR EXISTS (SELECT 1 FROM json_each(h.cambios) e WHERE json_extract(e.value,'$[0]') IN ('monto','moneda','dolares','bolivares','tasa','comision','saldo','valor','caja','destino'))) ORDER BY h.id DESC LIMIT 61`).bind(antes, por, caja, busca, dinero),
  env.DB.prepare("SELECT por FROM historial UNION SELECT 'POS Gold' FROM historial WHERE origen='posgold' ORDER BY por")]);
  return { lista: leer(l.results.slice(0, 60)), mas: l.results.length > 60, quienes: quienes.results.map((x) => x.por) };
}

/* ---------- meses cerrados ---------- */
/** Frena el cambio si alguna de esas fechas es de un mes cerrado. */
export async function abierto(env, ...fechas) {
  const c = await env.DB.prepare('SELECT mes FROM cierres WHERE mes IN (SELECT substr(value, 1, 7) FROM json_each(?)) LIMIT 1').bind(JSON.stringify(fechas.filter(Boolean))).first();
  exigir(!c, 423, c && `${nombreMes(c.mes).replace(/^./, (x) => x.toUpperCase())} está cerrado. Solo Juan Pablo o Miller lo pueden abrir.`);
}
export async function cerrar(env, u, mes) {
  exigir(mesReal(mes) && mes < hoy().slice(0, 7), 400, 'Solo se cierra un mes que ya terminó.');
  exigir((await env.DB.prepare('INSERT INTO cierres (mes, por, cuando) VALUES (?,?,?) ON CONFLICT (mes) DO NOTHING').bind(mes, u.nombre, Date.now()).run()).meta.changes, 409, 'Ese mes ya estaba cerrado.');
  await apuntar(env, u, 'mes:' + mes, 'Cerró ' + nombreMes(mes)).run();
}
export async function abrir(env, u, mes) {
  exigir(u.invita, 403, 'Solo Juan Pablo o Miller pueden abrir un mes cerrado.');
  exigir(mesReal(mes) && (await env.DB.prepare('DELETE FROM cierres WHERE mes=?').bind(mes).run()).meta.changes, 404, 'Ese mes no está cerrado.');
  await apuntar(env, u, 'mes:' + mes, 'Abrió ' + nombreMes(mes)).run();
}

/* ---------- copia de seguridad ---------- */
// Va en otra base, comprimida. No lleva claves ni sesiones: con la copia nadie puede entrar.
const FUERA = ['personas', 'sesiones', 'intentos', 'conectores', 'd1_migrations'], TROZO = 900000;
const pasar = async (datos, t) => new Uint8Array(await new Response(new Blob([datos]).stream().pipeThrough(t)).arrayBuffer());
const huella = async (b) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map((x) => x.toString(16).padStart(2, '0')).join('');
const preparar = (env) => env.COPIAS.batch([
  env.COPIAS.prepare('CREATE TABLE IF NOT EXISTS copias (dia TEXT PRIMARY KEY, cuando INTEGER NOT NULL, filas INTEGER NOT NULL, bytes INTEGER NOT NULL, huella TEXT NOT NULL)'),
  env.COPIAS.prepare('CREATE TABLE IF NOT EXISTS partes (dia TEXT NOT NULL, n INTEGER NOT NULL, datos BLOB NOT NULL, PRIMARY KEY (dia, n))')]);

async function abrirCopia(env, dia) {
  const [{ results: [c] }, { results: partes }] = await env.COPIAS.batch([env.COPIAS.prepare('SELECT * FROM copias WHERE dia=?').bind(dia), env.COPIAS.prepare('SELECT datos FROM partes WHERE dia=? ORDER BY n').bind(dia)]);
  exigir(c, 404, 'No hay copia de ese día.');
  const junto = new Uint8Array(await new Blob(partes.map((p) => new Uint8Array(p.datos))).arrayBuffer());
  const texto = await pasar(junto, new DecompressionStream('gzip'));
  exigir(await huella(texto) === c.huella, 500, 'Esa copia está dañada.');
  return texto;
}

/** Copia todo de una vez, la vuelve a leer para comprobar que sirve y borra las viejas: quedan 30 días y el primero de cada mes durante un año. */
export async function copiar(env, dia = hoy()) {
  await preparar(env);
  const nombres = (await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND substr(name, 1, 7)<>'sqlite_' AND substr(name, 1, 4)<>'_cf_' ORDER BY name").all()).results.map((x) => x.name).filter((x) => !FUERA.includes(x));
  const leido = await env.DB.batch(nombres.map((n) => env.DB.prepare(`SELECT * FROM "${n}"`)));
  const tablas = Object.fromEntries(nombres.map((n, i) => [n, leido[i].results])), filas = leido.reduce((t, x) => t + x.results.length, 0);
  const texto = new TextEncoder().encode(JSON.stringify({ dia, cuando: Date.now(), tablas })), z = await pasar(texto, new CompressionStream('gzip')), pasos = [];
  for (let n = 0; n * TROZO < z.length; n++) pasos.push(env.COPIAS.prepare('INSERT INTO partes (dia, n, datos) VALUES (?,?,?)').bind(dia, n, z.slice(n * TROZO, (n + 1) * TROZO).buffer));
  await env.COPIAS.batch([env.COPIAS.prepare('DELETE FROM partes WHERE dia=?').bind(dia), ...pasos,
    env.COPIAS.prepare('INSERT OR REPLACE INTO copias (dia, cuando, filas, bytes, huella) VALUES (?,?,?,?,?)').bind(dia, Date.now(), filas, z.length, await huella(texto))]);
  await abrirCopia(env, dia);
  const mes = hoy(Date.now() - 30 * 864e5), ano = hoy(Date.now() - 366 * 864e5), vieja = "WHERE dia<?1 AND (dia<?2 OR substr(dia, 9)<>'01')";
  await env.COPIAS.batch(['partes', 'copias'].map((t) => env.COPIAS.prepare(`DELETE FROM ${t} ${vieja}`).bind(mes, ano)));
  return { dia, filas, bytes: z.length };
}
export async function copias(env) {
  await preparar(env);
  return (await env.COPIAS.prepare('SELECT dia, cuando, filas, bytes FROM copias ORDER BY dia DESC').all()).results;
}
export const bajar = async (env, dia) => JSON.parse(new TextDecoder().decode(await abrirCopia(env, String(dia || ''))));
