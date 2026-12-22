// Avisos al equipo aunque Somos Aurita esté cerrado (Web Push). El aviso viaja vacío: ni el nombre ni el mensaje del cliente salen de aquí.
import { exigir } from './falla.js';
import { cifrar, descifrar } from './cripto.js';
import { TARDE, inicioDia } from './seguimiento.js';

const HORA = 3600000, CADA = HORA / 2;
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
  await env.DB.prepare('INSERT INTO equipos_aviso (punto, usuario, creado) VALUES (?,?,?) ON CONFLICT (punto) DO UPDATE SET usuario=excluded.usuario').bind(punto, u.usuario, Date.now()).run();
  return { ok: true };
}

export async function apagar(env, u, b) {
  await env.DB.prepare('DELETE FROM equipos_aviso WHERE punto=? AND usuario=?').bind(String(b.punto || ''), u.usuario).run();
  return { ok: true };
}

/** Cada minuto, de 8 a. m. a 8 p. m. en Venezuela. A cada quien por lo suyo, y nunca más de un aviso cada media hora. */
export async function avisar(env, ahora = Date.now()) {
  const hora = new Date(ahora - 4 * HORA).getUTCHours();
  if (!env.AVISOS_PRUEBA && (hora < 8 || hora >= 20)) return;
  // Un cliente avisa una vez, al pasar los 15 minutos; una tarea, el día que toca. Lo que ya se avisó no se repite.
  const l = (await env.DB.prepare(`SELECT e.punto FROM equipos_aviso e JOIN personas p ON p.usuario=e.usuario AND p.activo=1 WHERE e.avisado<?1 AND (
      EXISTS (SELECT 1 FROM conversaciones v CROSS JOIN canales c ON c.id=v.canal_id WHERE v.espera>0 AND v.espera>MAX(e.avisado,?5)-?2 AND v.espera<?3 AND c.activo=1
        AND (v.asignado=e.usuario OR (v.asignado='' AND instr(','||c.atiende||',', ','||e.usuario||',')>0)))
      OR EXISTS (SELECT 1 FROM tareas t CROSS JOIN conversaciones v ON v.id=t.conv_id CROSS JOIN canales c ON c.id=v.canal_id WHERE t.hecha=0 AND t.vence>MAX(e.avisado,?4) AND t.vence<=?6 AND c.activo=1 AND v.asignado=e.usuario)
    ) LIMIT 40`).bind(ahora - CADA, TARDE, ahora - TARDE, inicioDia(ahora), ahora - 12 * HORA, ahora).all()).results;
  if (!l.length) return;
  const k = await llaves(env), firma = await crypto.subtle.importKey('jwk', k.privada, curva, false, ['sign']);
  await Promise.all(l.map(async ({ punto }) => {
    const cuerpo = url64('{"typ":"JWT","alg":"ES256"}') + '.' + url64(JSON.stringify({ aud: new URL(punto).origin, exp: Math.floor(ahora / 1000) + 43200, sub: 'https://somosaurita.github.io' }));
    const jwt = cuerpo + '.' + url64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, firma, new TextEncoder().encode(cuerpo)));
    const r = await fetch(punto, { method: 'POST', headers: { authorization: `vapid t=${jwt}, k=${k.publica}`, ttl: '3600', urgency: 'high' } }).catch(() => ({ status: 0 }));
    // Ese equipo ya no quiere avisos o cambió de dirección.
    if (r.status === 404 || r.status === 410) return env.DB.prepare('DELETE FROM equipos_aviso WHERE punto=?').bind(punto).run();
    if (r.status >= 200 && r.status < 300) return env.DB.prepare('UPDATE equipos_aviso SET avisado=? WHERE punto=?').bind(ahora, punto).run();
    console.error('aviso', r.status);
  }));
}
