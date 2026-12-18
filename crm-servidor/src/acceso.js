// El CRM reconoce el usuario y la clave de Somos Aurita, sin guardarlos.
// El navegador convierte la clave en una llave; si esa llave abre la entrada de la persona
// en llaves.json, es quien dice ser. La clave misma nunca llega aquí.
import { sha256, aleatoria } from './cripto.js';

const PREFIJOS = { aura: 'aura-equipo:', italiana: 'italiana-equipo:' };
const u8 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export const limpio = (u) => String(u || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 60);

async function entradas(env, usuario) {
  const r = await fetch(env.LLAVES_URL || env.ORIGEN + '/llaves.json');
  if (!r.ok) throw new Error('Falta conexión con Somos Aurita. Intenta de nuevo.');
  const mapa = await r.json(), propias = {};
  for (const m in PREFIJOS) {
    const e = mapa[m] && mapa[m][await sha256(PREFIJOS[m] + usuario)];
    if (e) propias[m] = e;
  }
  return propias;
}

const marcasDe = async (env, usuario) => Object.keys(await entradas(env, usuario));

async function abre(llave, entrada) {
  try {
    const k = await crypto.subtle.importKey('raw', u8(llave), 'AES-GCM', false, ['decrypt']), w = u8(entrada[1]);
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: w.slice(0, 12) }, k, w.slice(12));
    return true;
  } catch { return false; }
}

const aparato = (ua) => [
  /iPhone|iPad/.test(ua) ? 'iPhone o iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : 'Otro equipo',
  /Edg/.test(ua) ? 'Edge' : /OPR/.test(ua) ? 'Opera' : /Firefox/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '',
].filter(Boolean).join(' · ');

/**
 * Quien tiene usuario en Somos Aurita entra al CRM: la primera vez queda registrado solo, con sus marcas.
 * Devuelve la llave de la sesión nueva, o nada si la clave no es la suya.
 */
export async function entrar(env, cuerpo, ua) {
  const usuario = limpio(cuerpo.usuario), llaves = cuerpo.llaves || {}, propias = await entradas(env, usuario);
  let es = false;
  for (const m in propias) if (!es && typeof llaves[m] === 'string') es = await abre(llaves[m], propias[m]);
  if (!es) return null;
  const nombre = (propias.italiana && propias.italiana[2]) || usuario[0].toUpperCase() + usuario.slice(1);
  const admin = (env.ADMINS || '').split(',').includes(await sha256(PREFIJOS.aura + usuario));
  const llave = aleatoria(), ahora = Date.now();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO personas (usuario, nombre, marcas, admin) VALUES (?,?,?,?) ON CONFLICT (usuario) DO UPDATE SET marcas=excluded.marcas, activo=1')
      .bind(usuario, nombre, Object.keys(propias).join(','), admin ? 1 : 0),
    env.DB.prepare('INSERT INTO sesiones (llave_hash, usuario, equipo, creado, visto) VALUES (?,?,?,?,?)')
      .bind(await sha256(llave), usuario, aparato(ua || ''), ahora, ahora),
  ]);
  return { llave };
}

/** Persona dueña de la llave. Cada 10 minutos anota que sigue ahí y comprueba que no la sacaron de Somos Aurita. */
export async function persona(env, hash) {
  const u = await env.DB.prepare(`SELECT p.usuario, p.nombre, p.marcas, p.admin, s.visto FROM sesiones s JOIN personas p ON p.usuario=s.usuario
    WHERE s.llave_hash=? AND s.activa=1 AND p.activo=1`).bind(hash).first();
  if (!u) return null;
  let marcas = u.marcas.split(',');
  if (Date.now() - u.visto > (Number(env.REVISAR_MS) || 600000)) {
    const hoy = await marcasDe(env, u.usuario).catch(() => marcas);
    if (!hoy.length) {
      await env.DB.batch([
        env.DB.prepare('UPDATE personas SET activo=0 WHERE usuario=?').bind(u.usuario),
        env.DB.prepare('UPDATE sesiones SET activa=0 WHERE usuario=?').bind(u.usuario),
      ]);
      return null;
    }
    marcas = hoy;
    await env.DB.batch([
      env.DB.prepare('UPDATE sesiones SET visto=? WHERE llave_hash=?').bind(Date.now(), hash),
      env.DB.prepare('UPDATE personas SET marcas=? WHERE usuario=?').bind(marcas.join(','), u.usuario),
    ]);
  }
  return { usuario: u.usuario, nombre: u.nombre, marcas, admin: !!u.admin };
}
