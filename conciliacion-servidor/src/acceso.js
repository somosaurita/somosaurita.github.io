// Quién entra. La sesión abierta de un panel no basta: esa llave es igual para todo el equipo.
// Aquí cada persona demuestra su propia clave al entrar a Somos Aurita, o abre un pase de un solo uso.
// La clave nunca llega al servidor.
import { sha256, huella, iguales, aleatoria, u8 } from './cripto.js';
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

async function abrirSesion(env, usuario) {
  const llave = aleatoria(), ahora = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sesiones WHERE creado<?').bind(ahora - DURA),
    env.DB.prepare('DELETE FROM intentos WHERE usuario=?').bind(usuario),
    env.DB.prepare('INSERT INTO sesiones (llave, usuario, creado) VALUES (?,?,?)').bind(await sha256(llave), usuario, ahora),
  ]);
  return { llave };
}

/** El intento se anota antes de comprobar, para que muchos a la vez no se salten el tope. */
async function contar(env, usuario) {
  const ahora = Date.now();
  await env.DB.prepare('INSERT INTO intentos (usuario, cuando) VALUES (?,?)').bind(usuario, ahora).run();
  const { n } = await env.DB.prepare('SELECT COUNT(*) n FROM intentos WHERE usuario=? AND cuando>?').bind(usuario, ahora - 900000).first();
  exigir(n <= 8, 429, 'Demasiados intentos. Espera 15 minutos.');
}

export async function entrar(env, b) {
  if (/^[0-9a-f]{64}$/.test(b.crm || '')) return conSesion(env, b.crm);
  const usuario = limpio(b.usuario);
  const p = await env.DB.prepare('SELECT usuario, via, clave FROM personas WHERE usuario=?').bind(usuario).first();
  exigir(p, 401, 'Usuario o clave incorrectos.');
  await contar(env, usuario);
  const bien = p.via === 'hub' ? await claveDelHub(env, usuario, b.llaves || {})
    : !!p.clave && typeof b.clave === 'string' && iguales(p.clave, await huella(env.SECRETO, usuario + ':' + b.clave));
  exigir(bien, 401, 'Usuario o clave incorrectos.');
  return abrirSesion(env, usuario);
}

// Los aparatos donde Juan Pablo y Miller ya estaban adentro cuando esto se encendió. Se revisaron uno por uno.
// Una sesión posterior no vale por sí sola: la llave de un panel es igual para todo el equipo.
const REVISADOS = Date.parse('2026-12-21T17:00:00Z');

/** Aparato que ya tenía abierta la sesión de Juan Pablo o de Miller en Somos Aurita: entra sin pedir nada. */
async function conSesion(env, crm) {
  const o = { headers: { authorization: 'Bearer ' + crm } };
  const r = await (env.CRM_URL ? fetch(env.CRM_URL + '/api/toca', o) : env.CRM.fetch('https://crm/api/toca', o)).catch(() => null);
  const s = r?.ok ? await r.json() : {}, usuario = limpio(s.usuario);
  exigir(s.desde < REVISADOS && await env.DB.prepare("SELECT 1 FROM personas WHERE usuario=? AND via='hub'").bind(usuario).first(), 401, 'Entra de nuevo.');
  return abrirSesion(env, usuario);
}

export async function invitar(env, usuario) {
  const codigo = aleatoria();
  const r = await env.DB.prepare("UPDATE personas SET invitacion=?, invitacion_vence=? WHERE usuario=?")
    .bind(await sha256(codigo), Date.now() + 2 * DIA, usuario).run();
  exigir(r.meta.changes, 404, 'Esa persona no está en Conciliación.');
  return { enlace: env.ORIGEN + '/conciliacion/#invitacion=' + codigo };
}

const invitado = async (env, codigo) => {
  const p = await env.DB.prepare('SELECT usuario, nombre, via FROM personas WHERE invitacion=? AND invitacion_vence>?').bind(await sha256(String(codigo || '')), Date.now()).first();
  exigir(p, 404, 'Esta invitación ya se usó o venció. Pide otra.');
  return p;
};
export const verInvitacion = invitado;

export async function aceptar(env, b) {
  const p = await invitado(env, b.codigo);
  // Juan Pablo y Miller ya tienen clave: su pase abre este dispositivo y se gasta.
  if (p.via === 'hub') {
    const r = await env.DB.prepare('UPDATE personas SET invitacion=NULL, invitacion_vence=NULL WHERE usuario=? AND invitacion=?').bind(p.usuario, await sha256(String(b.codigo))).run();
    exigir(r.meta.changes, 404, 'Esta invitación ya se usó o venció. Pide otra.');
    return abrirSesion(env, p.usuario);
  }
  exigir(typeof b.clave === 'string' && /^[A-Za-z0-9+/=]{44}$/.test(b.clave), 400, 'Falta la clave.');
  await env.DB.batch([
    env.DB.prepare('UPDATE personas SET clave=?, invitacion=NULL, invitacion_vence=NULL WHERE usuario=?').bind(await huella(env.SECRETO, p.usuario + ':' + b.clave), p.usuario),
    env.DB.prepare('DELETE FROM sesiones WHERE usuario=?').bind(p.usuario),
  ]);
  return abrirSesion(env, p.usuario);
}

export async function quien(env, req) {
  const llave = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
  const u = llave && await env.DB.prepare('SELECT p.usuario, p.nombre, p.invita, p.aviso, s.creado FROM sesiones s JOIN personas p ON p.usuario=s.usuario WHERE s.llave=? AND s.creado>?')
    .bind(await sha256(llave), Date.now() - DURA).first();
  exigir(u, 401, 'Entra de nuevo.');
  if (Date.now() - u.creado > DIA) await env.DB.prepare('UPDATE sesiones SET creado=? WHERE llave=?').bind(Date.now(), await sha256(llave)).run();
  return u;
}
/** Juan Pablo y Miller miran la pantalla como otra persona. Solo mirar: nada se guarda a nombre de nadie. */
export async function verComo(env, u, como, metodo) {
  exigir(u.invita, 403, 'Solo Juan Pablo o Miller pueden ver como otra persona.');
  const x = await env.DB.prepare('SELECT usuario, nombre, invita FROM personas WHERE usuario=?').bind(como).first();
  exigir(x, 404, 'Esa persona no está en Conciliación.');
  exigir(metodo === 'GET', 403, 'Estás viendo como ' + x.nombre + '. Vuelve a tu vista para cambiar algo.');
  return x;
}
export const salir = async (env, req) =>
  env.DB.prepare('DELETE FROM sesiones WHERE llave=?').bind(await sha256((req.headers.get('authorization') || '').replace(/^Bearer /, ''))).run();
