// Avisos al teléfono aunque DI RUTA esté cerrada (Web Push). Van cifrados, y no llevan el nombre, la dirección ni el teléfono del cliente:
// el aviso se ve con la pantalla bloqueada.
import { exigir } from './falla.js';

const curva = { name: 'ECDSA', namedCurve: 'P-256' };
const url64 = (b) => btoa(typeof b === 'string' ? b : String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
// Solo las direcciones de avisos de Google, Apple, Mozilla y Microsoft: nadie hace que el servidor llame a otra parte.
const CASAS = /^https:\/\/(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)\//;

/** El par de llaves con el que Google y Apple reconocen a DI RUTA. Se crea solo la primera vez. */
async function llaves(env) {
  const lee = () => env.DB.prepare("SELECT valor FROM ajustes WHERE clave='avisos'").first();
  let x = await lee();
  if (!x) {
    const par = await crypto.subtle.generateKey(curva, true, ['sign', 'verify']);
    const datos = { privada: await crypto.subtle.exportKey('jwk', par.privateKey), publica: url64(await crypto.subtle.exportKey('raw', par.publicKey)) };
    await env.DB.prepare("INSERT OR IGNORE INTO ajustes (clave, valor) VALUES ('avisos',?)").bind(JSON.stringify(datos)).run();
    x = await lee();
  }
  return JSON.parse(x.valor);
}

async function activar(env, u, q, b) {
  const punto = String(b.punto || '');
  exigir(punto.length < 1000 && (CASAS.test(punto) || (env.AVISOS_PRUEBA && punto.startsWith(env.AVISOS_PRUEBA))), 400, 'Este navegador no puede recibir avisos.');
  const bien = /^[\w-]{87}$/.test(b.llave || '') && /^[\w-]{22}$/.test(b.auth || '');
  await env.DB.prepare('INSERT INTO equipos (punto, persona, llave, auth, creado) VALUES (?,?,?,?,?) ON CONFLICT (punto, persona) DO UPDATE SET llave=excluded.llave, auth=excluded.auth').bind(punto, u.id, bien ? b.llave : '', bien ? b.auth : '', Date.now()).run();
  return { ok: true };
}
async function apagar(env, u, q, b) {
  await env.DB.prepare('DELETE FROM equipos WHERE punto=? AND persona=?').bind(String(b.punto || ''), u.id).run();
  return { ok: true };
}
/** Las mismas puertas para Juan Pablo, los repartidores y los comercios. */
export const RUTAS = { 'GET avisos': async (env) => ({ llave: (await llaves(env)).publica }), 'POST avisos': activar, 'POST quitar-avisos': apagar };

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

async function mandar(env, e, datos, k, firma) {
  const cuerpo = url64('{"typ":"JWT","alg":"ES256"}') + '.' + url64(JSON.stringify({ aud: new URL(e.punto).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: 'https://somosaurita.github.io' }));
  const jwt = cuerpo + '.' + url64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, firma, TE.encode(cuerpo)));
  const body = e.llave ? await sellar(JSON.stringify(datos), e.llave, e.auth).catch(() => null) : null;
  const r = await fetch(e.punto, { method: 'POST', body, headers: { authorization: `vapid t=${jwt}, k=${k.publica}`, ttl: '14400', urgency: 'high', ...(body && { 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream' }) } });
  // Ese equipo ya no quiere avisos o cambió de dirección.
  if (r.status === 404 || r.status === 410) await env.DB.prepare('DELETE FROM equipos WHERE punto=?').bind(e.punto).run();
  else if (!r.ok) console.error('aviso', r.status);
}

/** Avisa a unas personas (sus números, o 'jefe'), menos a quien acaba de tocar el botón. */
export async function avisar(env, u, l) {
  const e = (await env.DB.prepare('SELECT e.*, p.rol FROM equipos e JOIN personas p ON p.id=e.persona AND p.activo=1 WHERE p.id<>?').bind(u.id).all()).results;
  const van = l.flatMap(([a, t, c, pedido]) => (a ? e.filter((x) => (a === 'jefe' ? x.rol === 'jefe' : x.persona === a)).map((x) => [x, { t, c, rol: x.rol, pedido }]) : []));
  if (!van.length) return;
  const k = await llaves(env), firma = await crypto.subtle.importKey('jwk', k.privada, curva, false, ['sign']);
  await Promise.all(van.map(([x, d]) => mandar(env, x, d, k, firma).catch((f) => console.error('aviso', f.message))));
}
