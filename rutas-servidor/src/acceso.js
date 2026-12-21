// Quién entra. Juan Pablo, con su clave de Somos Aurita o con su Conciliación ya abierta. Los demás, solo con un enlace
// de un uso que él les da y que abre ese dispositivo. La clave nunca llega al servidor.
import { sha256, aleatoria, u8 } from './cripto.js';
import { exigir } from './falla.js';

const PREFIJOS = { aura: 'aura-equipo:', italiana: 'italiana-equipo:' };
const DIA = 86400000, DURA = 90 * DIA; // sin usarla; mientras se use no vence
export const limpio = (u) => String(u || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 60);

async function abre(llave, cerrado) {
  try {
    const w = u8(cerrado), k = await crypto.subtle.importKey('raw', u8(llave), 'AES-GCM', false, ['decrypt']);
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: w.slice(0, 12) }, k, w.slice(12));
    return true;
  } catch { return false; }
}

async function claveDelHub(env, usuario, llaves) {
  const r = await fetch(env.LLAVES_URL);
  exigir(r.ok, 503, 'Falta conexión con Somos Aurita. Intenta de nuevo.');
  const mapa = await r.json();
  for (const m in PREFIJOS) {
    const e = mapa[m] && mapa[m][await sha256(PREFIJOS[m] + usuario)];
    if (e && typeof llaves[m] === 'string' && await abre(llaves[m], e[1])) return true;
  }
  return false;
}

/** El nombre de quien tiene esa sesión de Conciliación. Se pide un mes vacío para no traer movimientos. */
async function deConciliacion(env, llave) {
  const ruta = '/api/datos?mes=2000-01', o = { headers: { authorization: 'Bearer ' + llave } };
  try {
    const r = await (env.CONC_URL ? fetch(env.CONC_URL + ruta, o) : env.CONC.fetch('https://conciliacion' + ruta, o));
    return r.ok ? limpio((await r.json()).yo?.nombre) : '';
  } catch { return ''; }
}

async function abrirSesion(env, usuario) {
  const llave = aleatoria(), ahora = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sesiones WHERE creado<?').bind(ahora - DURA),
    env.DB.prepare('DELETE FROM intentos WHERE usuario=? OR cuando<?').bind(usuario, ahora - DIA),
    env.DB.prepare('INSERT INTO sesiones (llave, usuario, creado) VALUES (?,?,?)').bind(await sha256(llave), usuario, ahora),
  ]);
  return { llave };
}

const esJefe = (env, usuario) => env.DB.prepare("SELECT 1 FROM personas WHERE usuario=? AND rol='jefe'").bind(usuario).first();

export async function entrar(env, b) {
  if (/^[0-9a-f]{64}$/.test(b.conciliacion || '')) {
    const u = await deConciliacion(env, b.conciliacion);
    exigir(u && await esJefe(env, u), 401, 'Entra con tu clave.');
    return abrirSesion(env, u);
  }
  const usuario = limpio(b.usuario), ahora = Date.now();
  exigir(await esJefe(env, usuario), 401, 'Usuario o clave incorrectos.');
  // El intento se anota antes de comprobar, para que muchos a la vez no se salten el tope.
  await env.DB.prepare('INSERT INTO intentos (usuario, cuando) VALUES (?,?)').bind(usuario, ahora).run();
  const { n } = await env.DB.prepare('SELECT COUNT(*) n FROM intentos WHERE usuario=? AND cuando>?').bind(usuario, ahora - 900000).first();
  exigir(n <= 8, 429, 'Demasiados intentos. Espera 15 minutos.');
  exigir(await claveDelHub(env, usuario, b.llaves || {}), 401, 'Usuario o clave incorrectos.');
  return abrirSesion(env, usuario);
}

export async function invitar(env, usuario) {
  const codigo = aleatoria();
  const r = await env.DB.prepare("UPDATE personas SET invitacion=?, invitacion_vence=? WHERE usuario=? AND rol='comenta'").bind(await sha256(codigo), Date.now() + 2 * DIA, usuario).run();
  exigir(r.meta.changes, 404, 'Esa persona no tiene acceso.');
  return { enlace: env.ORIGEN + '/rutas/#invitacion=' + codigo };
}

export async function verInvitacion(env, b) {
  const p = await env.DB.prepare('SELECT usuario, nombre FROM personas WHERE invitacion=? AND invitacion_vence>?').bind(await sha256(String(b.codigo || '')), Date.now()).first();
  exigir(p, 404, 'Este enlace ya se usó o venció. Pide otro.');
  return { nombre: p.nombre, usuario: p.usuario };
}

export async function aceptar(env, b) {
  const { usuario } = await verInvitacion(env, b);
  const r = await env.DB.prepare('UPDATE personas SET invitacion=NULL, invitacion_vence=NULL WHERE usuario=? AND invitacion=?').bind(usuario, await sha256(String(b.codigo))).run();
  exigir(r.meta.changes, 404, 'Este enlace ya se usó o venció. Pide otro.');
  return abrirSesion(env, usuario);
}

const deLaSesion = (req) => sha256((req.headers.get('authorization') || '').replace(/^Bearer /, ''));

export async function quien(env, req) {
  const llave = await deLaSesion(req);
  const u = await env.DB.prepare('SELECT p.usuario, p.nombre, p.rol, p.visto, s.creado FROM sesiones s JOIN personas p ON p.usuario=s.usuario WHERE s.llave=? AND s.creado>?').bind(llave, Date.now() - DURA).first();
  exigir(u, 401, 'Entra de nuevo.');
  if (Date.now() - u.creado > DIA) await env.DB.prepare('UPDATE sesiones SET creado=? WHERE llave=?').bind(Date.now(), llave).run();
  return u;
}

export const salir = async (env, req) => env.DB.prepare('DELETE FROM sesiones WHERE llave=?').bind(await deLaSesion(req)).run();
