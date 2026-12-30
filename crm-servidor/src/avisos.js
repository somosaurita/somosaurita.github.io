// Avisos al equipo aunque Somos Aurita esté cerrado (Web Push). Van cifrados y solo llevan cifras y el número interno del chat:
// ni el nombre ni el mensaje del cliente salen de aquí, porque el aviso se ve con el teléfono bloqueado.
import { exigir } from './falla.js';
import { cifrar, descifrar } from './cripto.js';
import { TARDE, inicioDia } from './seguimiento.js';
import { estado } from './whatsapp.js';

const HORA = 3600000, CADA = HORA / 2, SEGUIDO = 120000, REPITE = 2 * HORA, SEMANA = 168 * HORA;
const url64 = (b) => btoa(typeof b === 'string' ? b : String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const curva = { name: 'ECDSA', namedCurve: 'P-256' };
// Solo las direcciones de avisos de Google, Apple, Mozilla y Microsoft: nadie hace que el servidor llame a otra parte.
const CASAS = /^https:\/\/(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)\//;

/** El par de llaves con el que Google y Apple reconocen al CRM. Se crea solo la primera vez y se guarda cifrado. */
async function llaves(env) {
  const lee = () => env.DB.prepare("SELECT valor FROM ajustes WHERE clave='avisos'").first();
  let x = await lee();
  if (!x) {
    const par = await crypto.subtle.generateKey(curva, true, ['sign', 'verify']);
    const datos = { privada: await crypto.subtle.exportKey('jwk', par.privateKey), publica: url64(await crypto.subtle.exportKey('raw', par.publicKey)) };
    await env.DB.prepare("INSERT OR IGNORE INTO ajustes (clave, valor) VALUES ('avisos',?)").bind(await cifrar(env.CRM_SECRETO, datos)).run();
    x = await lee();
  }
  return descifrar(env.CRM_SECRETO, x.valor);
}

export const publica = async (env) => ({ llave: (await llaves(env)).publica });

export async function activar(env, u, b) {
  const punto = String(b.punto || '');
  exigir(u.usuario, 400, 'Entra con tu usuario para recibir avisos.');
  exigir(punto.length < 1000 && (CASAS.test(punto) || (env.AVISOS_PRUEBA && punto.startsWith(env.AVISOS_PRUEBA))), 400, 'Este navegador no puede recibir avisos.');
  // Sin sus llaves, el aviso llega igual, pero sin cifras.
  const bien = /^[\w-]{87}$/.test(b.llave || '') && /^[\w-]{22}$/.test(b.auth || '');
  await env.DB.prepare('INSERT INTO equipos_aviso (punto, usuario, creado, llave, auth) VALUES (?,?,?,?,?) ON CONFLICT (punto) DO UPDATE SET usuario=excluded.usuario, llave=excluded.llave, auth=excluded.auth')
    .bind(punto, u.usuario, Date.now(), bien ? b.llave : '', bien ? b.auth : '').run();
  return { ok: true };
}

export async function apagar(env, u, b) {
  await env.DB.prepare('DELETE FROM equipos_aviso WHERE punto=? AND usuario=?').bind(String(b.punto || ''), u.usuario).run();
  return { ok: true };
}

const TE = new TextEncoder(), bytes = (t) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const pegar = (...l) => { const r = new Uint8Array(l.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of l) { r.set(x, i); i += x.length; } return r; };
async function derivar(sal, clave, info, largo) {
  const k = await crypto.subtle.importKey('raw', clave, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: sal, info }, k, largo * 8));
}
/** Cifra el aviso para un solo navegador (RFC 8291): Google y Apple lo entregan sin poder leerlo. */
async function sellar(texto, llave, auth) {
  const suya = bytes(llave), par = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const mia = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey)), sal = crypto.getRandomValues(new Uint8Array(16));
  const otra = await crypto.subtle.importKey('raw', suya, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const comun = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: otra }, par.privateKey, 256));
  const base = await derivar(bytes(auth), comun, pegar(TE.encode('WebPush: info\0'), suya, mia), 32);
  const clave = await crypto.subtle.importKey('raw', await derivar(sal, base, TE.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: await derivar(sal, base, TE.encode('Content-Encoding: nonce\0'), 12) }, clave, pegar(TE.encode(texto), new Uint8Array([2])));
  return pegar(sal, new Uint8Array([0, 0, 16, 0, mia.length]), mia, new Uint8Array(c));
}

/** Manda un aviso a un equipo. Devuelve si salió. */
async function mandar(env, e, datos, k, firma) {
  const cuerpo = url64('{"typ":"JWT","alg":"ES256"}') + '.' + url64(JSON.stringify({ aud: new URL(e.punto).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: 'https://somosaurita.github.io' }));
  const jwt = cuerpo + '.' + url64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, firma, TE.encode(cuerpo)));
  const body = e.llave ? await sellar(JSON.stringify(datos), e.llave, e.auth).catch(() => null) : null;
  const r = await fetch(e.punto, { method: 'POST', body, headers: { authorization: `vapid t=${jwt}, k=${k.publica}`, ttl: '3600', urgency: 'high', ...(body && { 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream' }) } }).catch(() => ({ status: 0 }));
  // Ese equipo ya no quiere avisos o cambió de dirección.
  if (r.status === 404 || r.status === 410) { await env.DB.prepare('DELETE FROM equipos_aviso WHERE punto=?').bind(e.punto).run(); return false; }
  if (r.status >= 200 && r.status < 300) return true;
  console.error('aviso', r.status);
  return false;
}
async function firmante(env) { const k = await llaves(env); return [k, await crypto.subtle.importKey('jwk', k.privada, curva, false, ['sign'])]; }

/** De quién es un chat que espera: de quien lo tiene asignado o, si nadie lo tiene, de quienes atienden esa cuenta. */
export const esDe = (c, usuario) => c.asignado === usuario || (!c.asignado && c.atiende.split(',').includes(usuario));
const ESPERAN = `SELECT v.id, v.asignado, v.espera, v.ultimo, v.sin_leer, c.marca, c.atiende FROM conversaciones v CROSS JOIN canales c ON c.id=v.canal_id WHERE v.espera>0 AND v.espera>? AND c.activo=1`;
const viejo = (l) => l.reduce((a, b) => (b.espera < a.espera ? b : a));

/** Qué le toca saber ahora a un equipo. Lo que ya se avisó no se repite, salvo que siga gente esperando dos horas después. */
export function toca(e, chats, tareas, ahora) {
  const mios = chats.filter((c) => esDe(c, e.usuario)), tarde = mios.filter((c) => c.espera < ahora - TARDE), l = [];
  const cruzo = tarde.some((c) => c.espera > Math.max(e.avisado, ahora - 12 * HORA) - TARDE), repite = e.avisado < ahora - REPITE && tarde.some((c) => c.espera > ahora - 24 * HORA);
  const suyas = tareas.filter((t) => t.asignado === e.usuario && t.vence > Math.max(e.avisado, inicioDia(ahora)));
  if (e.avisado < ahora - CADA && (cruzo || repite)) { const v = viejo(tarde); l.push({ t: 'espera', n: tarde.length, hace: ahora - v.espera, id: v.id, marca: v.marca }); }
  // Una tarea puesta «en 1 hora» avisa a su hora aunque haya salido otro aviso hace poco.
  if (suyas.length) l.push({ t: 'tarea', n: suyas.length, id: suyas[0].id, marca: suyas[0].marca });
  const nuevos = mios.filter((c) => c.sin_leer > 0 && c.ultimo > Math.max(e.nuevo, ahora - 300000));
  if (!l.length && nuevos.length && e.nuevo < ahora - SEGUIDO) { const v = nuevos.reduce((a, b) => (b.ultimo > a.ultimo ? b : a)); l.push({ t: 'nuevo', n: nuevos.length, id: v.id, marca: v.marca }); }
  if (e.admin && e.supervisa < ahora - HORA) {
    const suyos = chats.filter((c) => e.marcas.split(',').includes(c.marca) && !esDe(c, e.usuario) && c.espera < ahora - HORA), recien = suyos.filter((c) => c.espera > Math.max(e.supervisa, ahora - 12 * HORA) - HORA);
    if (recien.length) l.push({ t: 'equipo', n: recien.length, total: suyos.length, id: recien[0].id, marca: recien[0].marca });
  }
  return l;
}

const SEGURO = 600000, SIN = 'WhatsApp no logra conectarse. Toca «Ver estado» y, si sale un código, escanéalo otra vez.';
/** Los WhatsApp que figuran bien se comprueban cada 10 minutos: a veces se caen sin decirlo. Al que ya se cayó no se le pregunta, porque eso le prepara un código nuevo. */
async function comprobar(env, ahora) {
  const l = (await env.DB.prepare("SELECT id, nombre, ext_id FROM canales WHERE activo=1 AND tipo='whatsapp' AND (falla='' OR falla=?) AND visto>0 AND visto<? LIMIT 20").bind(SIN, ahora - SEGURO).all()).results;
  await Promise.all(l.map(async (c) => {
    const e = await estado(env, c.ext_id).then((x) => x.estado, (x) => { console.error(c.nombre, x.message); return ''; });
    await env.DB.prepare('UPDATE canales SET falla=?, visto=CASE WHEN ? THEN ? ELSE visto END WHERE id=?').bind(e === 'WORKING' ? '' : SIN, e === 'WORKING' ? 1 : 0, ahora, c.id).run();
  }));
}
const leToca = (c, x) => x.marcas.includes(c.marca) && (x.admin || c.abrio === x.usuario || c.atiende.split(',').includes(x.usuario));
const CAIDAS = "SELECT id, marca, tipo, nombre, abrio, atiende, cayo, aviso FROM canales WHERE activo=1 AND falla<>'' AND cayo>0 AND cayo<=? ORDER BY cayo";
/** Cada minuto: qué cuentas dejaron de funcionar. A los 10 minutos se avisa a quien la atiende y a quien administra, y una vez al día mientras siga así. */
export async function caidas(env, ahora = Date.now()) {
  await comprobar(env, ahora);
  await env.DB.batch([
    env.DB.prepare("UPDATE canales SET cayo=? WHERE activo=1 AND falla<>'' AND cayo=0").bind(ahora),
    env.DB.prepare("UPDATE canales SET cayo=0, aviso=0 WHERE falla='' AND cayo>0"),
  ]);
  const hora = new Date(ahora - 4 * HORA).getUTCHours();
  if (!env.AVISOS_PRUEBA && (hora < 8 || hora >= 20)) return;
  const l = (await env.DB.prepare(CAIDAS).bind(ahora - SEGURO).all()).results.filter((c) => c.aviso < ahora - 24 * HORA);
  if (!l.length) return;
  const equipos = (await env.DB.prepare('SELECT e.*, p.admin, p.marcas FROM equipos_aviso e JOIN personas p ON p.usuario=e.usuario AND p.activo=1 LIMIT 100').all()).results.map((e) => ({ ...e, marcas: e.marcas.split(',') }));
  const suyas = equipos.map((e) => [e, l.filter((c) => leToca(c, e))]).filter((x) => x[1].length);
  if (!suyas.length) return;
  const [k, firma] = await firmante(env), listas = new Set();
  await Promise.all(suyas.map(async ([e, cs]) => { if (await mandar(env, e, { t: 'caida', n: cs.length, tipo: cs[0].tipo, nombre: cs[0].nombre, marca: cs[0].marca }, k, firma)) cs.forEach((c) => listas.add(c.id)); }));
  for (const id of listas) await env.DB.prepare('UPDATE canales SET aviso=? WHERE id=?').bind(ahora, id).run();
}

/** Cada minuto, de 8 a. m. a 8 p. m. en Venezuela. */
export async function avisar(env, ahora = Date.now()) {
  const hora = new Date(ahora - 4 * HORA).getUTCHours();
  if (!env.AVISOS_PRUEBA && (hora < 8 || hora >= 20)) return;
  const equipos = (await env.DB.prepare('SELECT e.*, p.admin, p.marcas FROM equipos_aviso e JOIN personas p ON p.usuario=e.usuario AND p.activo=1 LIMIT 100').all()).results;
  if (!equipos.length) return;
  const [chats, tareas] = (await env.DB.batch([
    env.DB.prepare(ESPERAN).bind(ahora - SEMANA),
    env.DB.prepare('SELECT v.id, v.asignado, t.vence, c.marca FROM tareas t CROSS JOIN conversaciones v ON v.id=t.conv_id CROSS JOIN canales c ON c.id=v.canal_id WHERE t.hecha=0 AND t.vence>? AND t.vence<=? AND c.activo=1').bind(inicioDia(ahora), ahora),
  ])).map((x) => x.results);
  const l = equipos.map((e) => [e, toca(e, chats, tareas, ahora)]).filter((x) => x[1].length);
  if (!l.length) return;
  const [k, firma] = await firmante(env);
  await Promise.all(l.map(async ([e, avisos]) => {
    for (const a of avisos) if (await mandar(env, e, a, k, firma))
      await env.DB.prepare(a.t === 'equipo' ? 'UPDATE equipos_aviso SET supervisa=?1 WHERE punto=?2' : a.t === 'nuevo' ? 'UPDATE equipos_aviso SET nuevo=?1 WHERE punto=?2' : 'UPDATE equipos_aviso SET avisado=?1, nuevo=?1 WHERE punto=?2').bind(ahora, e.punto).run();
  }));
}

/** POS Gold cerró la sesión que lee las cajas: lo saben solo Juan Pablo y Miller, que son quienes la abren. */
export async function cajas(env) {
  const l = (await env.DB.prepare("SELECT * FROM equipos_aviso WHERE usuario IN ('juanpablo','miller')").all()).results;
  if (!l.length) return 0;
  const [k, firma] = await firmante(env);
  return (await Promise.all(l.map((e) => mandar(env, e, { t: 'cajas' }, k, firma)))).filter(Boolean).length;
}

/** Los mensajes que le acaban de llegar a esta persona y cuántos tiene sin leer. Con esto suena la pantalla. */
export async function novedades(env, u, p) {
  if (!u.usuario) return { nuevos: [], sinLeer: 0, caidas: [], ahora: Date.now() };
  const desde = Math.max(Number(p.get('desde')) || Infinity, Date.now() - 3600000);
  const l = (await env.DB.prepare(ESPERAN).bind(Date.now() - SEMANA).all()).results.filter((c) => u.marcas.includes(c.marca) && c.sin_leer > 0 && esDe(c, u.usuario));
  const ids = l.filter((c) => c.ultimo > desde).sort((a, b) => b.ultimo - a.ultimo).slice(0, 5).map((c) => c.id);
  const nuevos = ids.length ? (await env.DB.prepare(`SELECT v.id, v.nombre, v.ultimo, v.ultimo_texto, c.tipo, c.marca FROM conversaciones v JOIN canales c ON c.id=v.canal_id WHERE v.id IN (${ids.map(() => '?').join(',')}) ORDER BY v.ultimo DESC`).bind(...ids).all()).results : [];
  const caidas = (await env.DB.prepare(CAIDAS).bind(Date.now() - SEGURO).all()).results.filter((c) => leToca(c, u)).map((c) => ({ id: c.id, marca: c.marca, tipo: c.tipo, nombre: c.nombre, cayo: c.cayo, puede: !!u.admin || c.abrio === u.usuario }));
  return { nuevos, sinLeer: l.length, caidas, ahora: Date.now() };
}

/** Para quien administra: cuántos clientes tiene esperando cada persona, desde cuándo, y si recibe avisos. */
export async function atrasos(env, u, p) {
  const ahora = Date.now(), marca = p.get('marca');
  exigir(u.marcas.includes(marca), 400, 'Elige una de tus marcas.');
  const chats = (await env.DB.prepare(ESPERAN).bind(ahora - SEMANA).all()).results.filter((c) => c.marca === marca && c.espera < ahora - TARDE);
  const con = Object.fromEntries((await env.DB.prepare('SELECT usuario, COUNT(*) AS n FROM equipos_aviso GROUP BY usuario').all()).results.map((x) => [x.usuario, x.n]));
  const atienden = (await env.DB.prepare('SELECT atiende FROM canales WHERE activo=1 AND marca=?').bind(marca).all()).results.flatMap((c) => c.atiende.split(',')).filter(Boolean);
  return [...new Set([...atienden, ...chats.map((c) => c.asignado)])].map((q) => {
    const l = chats.filter((c) => c.asignado === q);
    return { quien: q, esperan: l.length, hora: l.filter((c) => c.espera < ahora - HORA).length, desde: l.length ? viejo(l).espera : 0, avisos: con[q] || 0 };
  }).sort((a, b) => b.esperan - a.esperan);
}

/** Quien administra le recuerda a una persona del equipo que tiene clientes esperando. No le escribe a ningún cliente. */
export async function recordar(env, u, p, b) {
  const x = await env.DB.prepare('SELECT usuario, marcas FROM personas WHERE usuario=? AND activo=1').bind(String(b.usuario || '')).first();
  exigir(x && x.marcas.split(',').some((m) => u.marcas.includes(m)), 404, 'No encontré a esa persona.');
  const equipos = (await env.DB.prepare('SELECT * FROM equipos_aviso WHERE usuario=?').bind(x.usuario).all()).results;
  exigir(equipos.length, 409, 'Esa persona todavía no activó los avisos.');
  const ahora = Date.now(), l = (await env.DB.prepare(ESPERAN).bind(ahora - SEMANA).all()).results.filter((c) => u.marcas.includes(c.marca) && esDe(c, x.usuario) && c.espera < ahora - TARDE);
  exigir(l.length, 409, 'Esa persona no tiene a nadie esperando.');
  const v = viejo(l), [k, firma] = await firmante(env);
  const r = await Promise.all(equipos.map((e) => mandar(env, e, { t: 'recordar', n: l.length, hace: ahora - v.espera, id: v.id, marca: v.marca, de: u.nombre }, k, firma)));
  exigir(r.some(Boolean), 502, 'El aviso no salió. Pídele que active los avisos otra vez.');
  return { ok: true };
}
