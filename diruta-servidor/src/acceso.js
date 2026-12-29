// Quién entra. Juan Pablo, con la sesión que ya tiene en Somos Aurita. Cada repartidor, con un enlace de un uso que abre ese teléfono.
import { sha256, aleatoria } from './cripto.js';
import { exigir } from './falla.js';

const DIA = 86400000, DURA = 90 * DIA; // sin usarla; mientras se use no vence
export const limpio = (u) => String(u || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 60);

async function deConciliacion(env, llave) {
  const ruta = '/api/datos?mes=2000-01', o = { headers: { authorization: 'Bearer ' + llave } };
  try {
    const r = await (env.CONC_URL ? fetch(env.CONC_URL + ruta, o) : env.CONC.fetch('https://conciliacion' + ruta, o));
    return r.ok ? limpio((await r.json()).yo?.nombre) : '';
  } catch { return ''; }
}

async function abrirSesion(env, persona) {
  const llave = aleatoria(), ahora = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sesiones WHERE creado<?').bind(ahora - DURA),
    env.DB.prepare('INSERT INTO sesiones (llave, persona, creado) VALUES (?,?,?)').bind(await sha256(llave), persona, ahora),
  ]);
  return { llave };
}

export async function entrar(env, b) {
  const u = /^[0-9a-f]{64}$/.test(b.conciliacion || '') && await deConciliacion(env, b.conciliacion);
  const p = u && await env.DB.prepare("SELECT id FROM personas WHERE usuario=? AND rol='jefe' AND activo=1").bind(u).first();
  exigir(p, 401, 'Abre DI RUTA desde Somos Aurita.');
  return abrirSesion(env, p.id);
}

export async function invitar(env, id) {
  exigir(!await env.DB.prepare('SELECT 1 FROM personas WHERE id=? AND prueba=1').bind(id).first(), 409, 'El repartidor de prueba no usa teléfono: se mueve solo.');
  const codigo = aleatoria();
  const r = await env.DB.prepare("UPDATE personas SET invitacion=?, invitacion_vence=? WHERE id=? AND rol IN ('repartidor','comercio') AND activo=1 RETURNING rol").bind(await sha256(codigo), Date.now() + 2 * DIA, id).first();
  exigir(r, 404, 'Esa persona ya no está.');
  return { enlace: env.ORIGEN + (r.rol === 'comercio' ? '/diruta/?comercio#entrar=' : '/diruta/repartidor/#entrar=') + codigo };
}

async function deInvitacion(env, b) {
  const p = await env.DB.prepare('SELECT id, nombre, rol, invitacion FROM personas WHERE invitacion=? AND invitacion_vence>? AND activo=1').bind(await sha256(String(b.codigo || '')), Date.now()).first();
  exigir(p, 404, 'Este enlace ya se usó o venció. Pide otro.');
  return p;
}
export const verInvitacion = async (env, b) => ({ nombre: (await deInvitacion(env, b)).nombre });
export async function aceptar(env, b) {
  const p = await deInvitacion(env, b);
  const r = await env.DB.prepare('UPDATE personas SET invitacion=NULL, invitacion_vence=NULL, entro=? WHERE id=? AND invitacion=?').bind(Date.now(), p.id, p.invitacion).run();
  exigir(r.meta.changes, 404, 'Este enlace ya se usó o venció. Pide otro.');
  // Un repartidor, un teléfono: el anterior queda afuera. Un comercio puede tener varios.
  if (p.rol === 'repartidor') await env.DB.batch([env.DB.prepare('DELETE FROM sesiones WHERE persona=?').bind(p.id), env.DB.prepare('DELETE FROM equipos WHERE persona=?').bind(p.id)]);
  return abrirSesion(env, p.id);
}

export const persona = (env, id) => env.DB.prepare('SELECT id, nombre, rol, lat, lng, cuando, pedida, compartiendo, dir, dir_lat, dir_lng FROM personas WHERE id=? AND activo=1').bind(id).first();
export async function quien(env, req) {
  const llave = await sha256((req.headers.get('authorization') || '').replace(/^Bearer /, ''));
  const u = await env.DB.prepare('SELECT p.id, p.nombre, p.rol, p.usuario, p.lat, p.lng, p.cuando, p.pedida, p.compartiendo, p.dir, p.dir_lat, p.dir_lng, s.creado FROM sesiones s JOIN personas p ON p.id=s.persona WHERE s.llave=? AND s.creado>? AND p.activo=1').bind(llave, Date.now() - DURA).first();
  exigir(u, 401, 'Entra de nuevo.');
  u.crm = u.rol === 'jefe' && u.usuario === 'juanpablo'; // los chats son de su WhatsApp personal
  if (Date.now() - u.creado > DIA) await env.DB.prepare('UPDATE sesiones SET creado=? WHERE llave=?').bind(Date.now(), llave).run();
  return u;
}
