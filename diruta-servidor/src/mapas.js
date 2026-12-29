// Google Maps: la clave la pone el jefe, y aquí se cuenta cada uso para no pasar nunca de lo que Google regala al mes.
import { Falla } from './falla.js';

// Google regala 10.000 mapas y 10.000 búsquedas al mes. Una búsqueda que no se termina de elegir gasta varias, por eso su tope es menor.
const TOPE = { mapa: 9000, busca: 2000 };
// El mes de Google empieza a medianoche en California.
const mes = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }).slice(0, 7);
const leer = async (env, clave) => (await env.DB.prepare('SELECT valor FROM ajustes WHERE clave=?').bind(clave).first())?.valor || '';

/** Da la clave para un mapa o una búsqueda. Vacía si no hay o si ya se usó lo gratis: la pantalla sigue con el mapa de respaldo. */
export async function pedir(env, b) {
  if (!Object.hasOwn(TOPE, String(b.que))) throw new Falla(400, 'Eso no lo puedes hacer.');
  const clave = await leer(env, 'mapas');
  if (!clave) return { clave: '' };
  const r = await env.DB.prepare("INSERT INTO ajustes (clave, valor) VALUES (?1,'1') ON CONFLICT (clave) DO UPDATE SET valor=CAST(valor AS INTEGER)+1 WHERE CAST(valor AS INTEGER)<?2 RETURNING valor").bind(`uso-${b.que}-${mes()}`, TOPE[b.que]).first();
  return { clave: r ? clave : '' };
}

export const RUTAS = {
  'GET mapas': async (env) => ({ puesta: !!await leer(env, 'mapas'), mapas: Number(await leer(env, 'uso-mapa-' + mes())), busquedas: Number(await leer(env, 'uso-busca-' + mes())), tope: TOPE }),
  'POST clave-mapas': async (env, u, q, b) => {
    const clave = String(b.clave || '').trim();
    if (clave && !/^[\w.-]{30,120}$/.test(clave)) throw new Falla(400, 'Esa clave no se ve completa. Cópiala otra vez.');
    if (clave) await env.DB.prepare("INSERT INTO ajustes (clave, valor) VALUES ('mapas',?) ON CONFLICT (clave) DO UPDATE SET valor=excluded.valor").bind(clave).run();
    else await env.DB.prepare("DELETE FROM ajustes WHERE clave='mapas'").run();
    return { ok: true };
  },
};
