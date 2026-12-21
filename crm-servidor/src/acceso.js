// El CRM reconoce a quien ya entró a Somos Aurita, sin guardar sus claves. Hay dos formas:
// 1. Con la sesión abierta: la llave del panel abre el candado de esa marca (candados/, lo publica armar.js).
//    Esa llave es igual para todo el equipo, así que el usuario es el que dice el navegador, como en los paneles.
// 2. Con usuario y clave, si alguien abre el CRM sin pasar por la portada.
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
  // Orden de Juan Pablo (19-dic-2026): cada quien ve solo su marca; las dos, nada más los administradores y los de AMBAS.
  if (propias.aura && propias.italiana && !((env.ADMINS || '') + ',' + (env.AMBAS || '')).split(',').includes(await sha256(PREFIJOS.aura + usuario))) return {};
  return propias;
}

const marcasDe = async (env, usuario) => Object.keys(await entradas(env, usuario));

async function abre(llave, w) {
  try {
    const k = await crypto.subtle.importKey('raw', u8(llave), 'AES-GCM', false, ['decrypt']);
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: w.slice(0, 12) }, k, w.slice(12));
    return true;
  } catch { return false; }
}

async function abreCandado(env, marca, llave) {
  const r = await fetch((env.CANDADOS_URL || env.ORIGEN + '/candados/') + marca + '.bin');
  return r.ok && abre(llave, new Uint8Array(await r.arrayBuffer()));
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
  const usuario = limpio(cuerpo.usuario), llaves = cuerpo.llaves || {}, sesion = cuerpo.sesion || {}, propias = await entradas(env, usuario);
  const abiertas = [];
  for (const m in propias) {
    if ((typeof llaves[m] === 'string' && await abre(llaves[m], u8(propias[m][1]))) || (typeof sesion[m] === 'string' && await abreCandado(env, m, sesion[m]))) abiertas.push(m);
  }
  if (!abiertas.length) return null;
  const nombre = (propias.italiana && propias.italiana[2]) || usuario[0].toUpperCase() + usuario.slice(1);
  const admin = (env.ADMINS || '').split(',').includes(await sha256(PREFIJOS.aura + usuario));
  const llave = aleatoria(), ahora = Date.now();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO personas (usuario, nombre, marcas, admin) VALUES (?,?,?,?) ON CONFLICT (usuario) DO UPDATE SET marcas=excluded.marcas, activo=1')
      .bind(usuario, nombre, Object.keys(propias).join(','), admin ? 1 : 0),
    env.DB.prepare('INSERT INTO sesiones (llave_hash, usuario, equipo, marcas, creado, visto) VALUES (?,?,?,?,?,?)')
      .bind(await sha256(llave), usuario, aparato(ua || ''), abiertas.join(','), ahora, ahora),
  ]);
  return { llave };
}

/** Persona dueña de la llave. Cada 10 minutos anota que sigue ahí y comprueba que no la sacaron de Somos Aurita. */
export async function persona(env, hash) {
  const u = await env.DB.prepare(`SELECT p.usuario, p.nombre, p.marcas, p.admin, s.visto, s.creado, s.marcas AS abiertas FROM sesiones s JOIN personas p ON p.usuario=s.usuario
    WHERE s.llave_hash=? AND s.activa=1 AND p.activo=1`).bind(hash).first();
  if (!u) return null;
  let marcas = u.marcas.split(',');
  if (Date.now() - u.visto > (Number(env.REVISAR_MS) || 600000)) {
    const hoy = await marcasDe(env, u.usuario).catch(() => marcas);
    if (!hoy.length) {
      await env.DB.batch([
        env.DB.prepare('UPDATE personas SET activo=0 WHERE usuario=?').bind(u.usuario),
        env.DB.prepare('UPDATE sesiones SET activa=0 WHERE usuario=?').bind(u.usuario),
      ]).catch((e) => console.error(e.message));
      return null;
    }
    marcas = hoy;
    await env.DB.batch([
      env.DB.prepare('UPDATE sesiones SET visto=? WHERE llave_hash=?').bind(Date.now(), hash),
      env.DB.prepare('UPDATE personas SET marcas=? WHERE usuario=?').bind(marcas.join(','), u.usuario),
    ]).catch((e) => console.error(e.message)); // sin cupo para escribir, la persona igual entra y lee
  }
  const abiertas = u.abiertas.split(',');
  return { usuario: u.usuario, nombre: u.nombre, marcas: marcas.filter((m) => abiertas.includes(m)), admin: !!u.admin, desde: u.creado };
}
