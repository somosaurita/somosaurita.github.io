// Lee el CRM y los GangaBeast con la sesión ya abierta en Somos Aurita. Solo lectura: aquí no hay ninguna llamada que cambie algo.
import { ALAS, TIPOS } from './plano.js';
import { PRUEBA, YO, COMO, JEFE, SIN_CRM, llave } from './yo.js';
export { PRUEBA };
const DATOS = 'https://aurita-datos.bodydear633.workers.dev/api/', L = localStorage;
let crm = '';
export async function pedir(ruta, otra) {
  if (COMO && !otra) ruta += (ruta.includes('?') ? '&' : '?') + 'como=' + encodeURIComponent(COMO);
  const A = window.AccesoCrm;
  if (!crm) crm = (await (await fetch('../crm/config.json', { cache: 'no-store' })).json()).servidor.replace(/\/$/, '');
  const tenia = L.getItem(A.LLAVE);
  if (!tenia) try { await A.conSesion(crm); } catch (e) { throw Object.assign(e, { sin: !/conexión/.test(e.message) }); }
  let r; try { r = await fetch(crm + '/api/' + ruta, { headers: { authorization: 'Bearer ' + L.getItem(A.LLAVE) } }); } catch { throw new Error('Sin conexión. Revisa tu internet.'); }
  if (r.status === 401 && tenia && !otra) { if (L.getItem(A.LLAVE) === tenia) L.removeItem(A.LLAVE); return pedir(ruta, true); }
  const j = await r.json(); if (!r.ok) throw Object.assign(new Error(j.error || 'Algo falló. Intenta de nuevo.'), { sin: r.status === 403 || r.status === 404 });
  return j;
}
const hex = async (t) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))), (x) => x.toString(16).padStart(2, '0')).join('');
export async function bichos() {
  if (PRUEBA) return inventados.bichos();
  const B = {};
  await Promise.all(Object.keys(ALAS).map(async (m) => {
    try {
      const r = await fetch(DATOS + m, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ a: 'beast', u: YO, op: 'oficina', t: await hex(llave(m)) }) }), d = await r.json();
      if (d.ok) d.todos.forEach((t) => { B[t.u] = { ...t, meta: t.pct == null ? null : { pct: t.pct } }; }); else console.warn('oficina', m, d.error);
    } catch (e) { console.warn('gangabeast', e); }
  }));
  return B;
}
/** La sesión de Somos Aurita, para entrar a la oficina en vivo. */
export async function sesion() {
  if (PRUEBA) return hex('prueba').then((h) => Array.from(YO, (c) => c.charCodeAt(0).toString(16)).join('').padEnd(64, '0').slice(0, 64) || h);
  await pedir('toca'); return L.getItem(window.AccesoCrm.LLAVE);
}
let mias = null;
/** Las marcas de las que esta persona ve clientes en el CRM. Vacío si no atiende chats. */
export async function conClientes() {
  if (mias) return mias;
  if (PRUEBA) return (mias = SIN_CRM ? [] : Object.keys(ALAS));
  try { const y = await pedir('yo'); return (mias = Object.keys(ALAS).filter((m) => y.marcas.includes(m))); } catch (e) { if (e.sin) return (mias = []); throw e; }
}
const tipoDe = (c) => (c.estado === 'perdido' || c.estado === 'abandonado' ? '' : c.estado === 'ganado' ? 'fiesta' : (TIPOS.find((t) => t.etapas.includes(c.etapa)) || {}).id || '');
/** Todo lo de una marca: los clientes que se dibujan (los más recientes de cada sala) y las cuentas completas de cada sala y persona. */
export async function marca(m, cupo) {
  const [lista, tablero, hoy] = PRUEBA ? inventados.marca(m) : await Promise.all([pedir('conversaciones?muchas=1&marca=' + m), pedir('tablero?marca=' + m), pedir('hoy?marca=' + m)]);
  const total = Object.fromEntries(TIPOS.map((t) => [t.id, 0])), gente = {};
  for (const f of tablero) {
    const t = tipoDe(f); if (!t) continue;
    total[t] += f.n; const g = gente[f.asignado] = gente[f.asignado] || { chats: 0, esperan: 0, cobrar: 0 };
    if (f.estado === 'abierto') { g.chats += f.n; if (t === 'paga') g.cobrar += f.valor || 0; } g.esperan += f.esperan || 0;
  }
  total.jardin = hoy.porRetomar;
  const frios = new Set(hoy.retomar.map((c) => c.id)), usa = {}, clientes = [];
  const mete = (c, t) => { if (t && (usa[t] = usa[t] || 0) < cupo && !clientes.some((x) => x.id === c.id)) { usa[t]++; clientes.push({ ...c, marca: m, sala: t }); } };
  hoy.retomar.forEach((c) => mete(c, 'jardin'));
  lista.forEach((c) => { if (!frios.has(c.id)) mete(c, tipoDe(c)); });
  // Una sala con gente pero sin nadie reciente: se piden los suyos.
  if (!PRUEBA) await Promise.all(TIPOS.filter((t) => total[t.id] && !usa[t.id] && t.etapas.length).flatMap((t) => t.etapas.map(async (e) => (await pedir('conversaciones?marca=' + m + '&etapa=' + encodeURIComponent(e))).forEach((c) => { if (!frios.has(c.id)) mete(c, tipoDe(c)); }))));
  return { clientes, total, gente };
}
export const cambio = async () => (PRUEBA ? inventados.cambio() : (await pedir('cambio')).cambio);
export const urgente = async () => (PRUEBA ? { esperan: 4, tareas: 2 } : pedir('pendientes'));

// Datos inventados: solo para probar en esta computadora, nunca en la dirección publicada.
const inventados = PRUEBA && (() => {
  let s = 7, n = 1; const az = (k) => Math.floor(((s = (s * 16807) % 2147483647) / 2147483647) * k), E = TIPOS.flatMap((t) => t.etapas), C = {};
  for (const m in ALAS) C[m] = Array.from({ length: 90 }, () => ({ id: n++, nombre: 'Cliente de prueba ' + n, etapa: E[az(E.length)], estado: 'abierto', asignado: JEFE ? ALAS[m].equipo[az(3)] : az(3) ? YO : '', valor: az(40) * 10, tipo: ['whatsapp', 'instagram', 'facebook', 'tiktok'][m === 'aura' ? az(4) : 0], espera: az(4) ? 0 : Date.now() - az(90) * 60000, ultimo: Date.now() - az(9000) * 60000, ultimo_texto: 'Mensaje inventado' }));
  let v = 1;
  window.__mover = (m, i, etapa) => { C[m][i].etapa = etapa; v++; };
  return {
    bichos: () => Object.fromEntries([['thomas', 5, 0, 'Bicho 13', { ca: 'gorra' }]].concat([['juanpablo', 15, 1, 'Bicho 1', { ca: 'navidad', gl: 'sol', cu: 'bufanda', ma: 'maletin' }], ['miller', 9, 0, 'Bicho 2', { ca: 'gorra', gl: 'sol', cu: 'panuelo', ma: 'maletin' }], ['misael', 18, 0, 'Bicho 3', { ca: 'gorra', gl: 'sol', cu: 'panuelo' }], ['lucia', 7, 0, 'Bicho 4', { ca: 'gorra' }], ['luis', 17, 0, 'Bicho 5', { gl: 'corazon' }], ['yerson', 0, 0, 'Bicho 6', { ca: 'navidad' }], ['gabriel', 4, 0, 'Bicho 7', { gl: 'sol' }], ['angeles', 2, 1, 'Bicho 8', { cu: 'bufanda' }], ['raul', 14, 1, 'Bicho 9', { ca: 'sombrero', gl: 'dorados' }], ['reyner', 19, 1, 'Bicho 10', { gl: 'sol' }], ['leonel', 8, 1, 'Bicho 11', { ca: 'navidad' }], ['mariaangela', 1, 0, 'Bicho 12', { gl: 'corazon' }]]).map(([u, m, ev, nn, w]) => [u, { m, ev, n: nn, w, meta: { pct: 0.6 }, tiene: true }])),
    marca: (m) => { const f = C[m].filter((c, i) => i % 11 === 0 && !c.espera); return [C[m], C[m].map((c) => ({ etapa: c.etapa, asignado: c.asignado, estado: c.estado, n: 1, valor: c.valor, esperan: c.espera ? 1 : 0 })), { retomar: f, porRetomar: f.length }]; },
    cambio: () => v,
  };
})();
