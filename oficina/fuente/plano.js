// Plano de la oficina: ala de AURA a la izquierda, ala de Italiana a la derecha y la jefatura en el medio. Medidas en metros; +x derecha, +z al frente.
import { MIAS, INVITADO } from './yo.js';
export const SOLO_SALA = !!INVITADO;
export const ALAS = {
  aura: { s: -1, n: 'AURA MARKET', equipo: ['raul', 'reyner', 'leonel', 'mariaangela', 'thomas'], color: '#d98f68' },
  italiana: { s: 1, n: 'Italiana de Fragancias', equipo: ['luis', 'lucia', 'yerson', 'gabriel', 'angeles'], color: '#7f9a6a' },
};
// Cada quien ve solo el ala de sus marcas.
for (const m of Object.keys(ALAS)) if (SOLO_SALA || (MIAS.length && !MIAS.includes(m))) delete ALAS[m];
export const LADOS = Object.values(ALAS).map((a) => a.s);
export const IZQ = LADOS.includes(-1) ? -26.9 : -5.6, DER = LADOS.includes(1) ? 26.9 : 5.6;
export const TIPOS = [
  { id: 'entrada', n: 'Recién llegan', etapas: ['Lead entrante'], piso: '#f3cdb4', c: 0, f: 0 },
  { id: 'charla', n: 'Conversando', etapas: ['Diagnóstico y calificación'], piso: '#e6dac5', c: 1, f: 0 },
  { id: 'cotiza', n: 'Con cotización', etapas: ['Cotización entregada', 'Datos de envío y orden'], piso: '#cfdccb', c: 2, f: 0 },
  { id: 'paga', n: 'Por pagar', etapas: ['Pendiente de pago', 'Pago reportado'], piso: '#f0dda6', c: 2, f: 1 },
  { id: 'despacho', n: 'En despacho', etapas: ['Preparación y logística', 'Despachado'], piso: '#c9d6e2', c: 1, f: 1 },
  { id: 'fiesta', n: 'Ya compraron', etapas: ['Posventa y recompra'], piso: '#3c3350', c: 0, f: 1 },
  { id: 'jardin', n: 'Por retomar', etapas: [], piso: '#a9c48e' },
];
export const SALAS = [];
for (const [marca, a] of Object.entries(ALAS)) for (const t of TIPOS) SALAS.push(t.id === 'jardin'
  ? { ...t, marca, k: marca + '.jardin', x: a.s * 16.6, z: 14, w: 19.4, d: 3.9 }
  : { ...t, marca, k: marca + '.' + t.id, x: a.s * (10 + t.c * 6.6), z: t.f ? 8 : -0.2, w: 6.2, d: 6.2 });
export const DESPACHOS = {
  misael: { n: 'Misael', cargo: 'Supervisor', x: 0, z: -8.1, w: 10, d: 7, piso: '#dfd3c0', puesto: [0.6, -10.5], sale: [-1.7, -10.2], nodo: 'misael' },
  juanpablo: { n: 'Juan Pablo', cargo: 'UX', x: 0, z: 0.4, w: 10, d: 8, piso: '#f7dccb', puesto: [1.4, -2.5], sale: [-1.1, -2.3], nodo: 'ux' },
  miller: { n: 'Miller', cargo: 'Jefe', x: 0, z: 9.6, w: 10, d: 8.4, piso: '#cbb79c', puesto: [1, 6.5], sale: [-1.7, 6.6], nodo: 'miller' },
};
if (SOLO_SALA) for (const u of Object.keys(DESPACHOS)) delete DESPACHOS[u];
// Sala de reuniones: al frente, con una puerta. Las sillas también sirven para repartir a los que van llegando.
export const SALA = { x: 0, z: 19.4, w: 10, d: 8, piso: '#d3dbe6' };
export const SILLAS = [[-1.8, 17.4], [0, 17.4], [1.8, 17.4], [-1.8, 21.4], [0, 21.4], [1.8, 21.4], [-3.6, 19.4], [3.6, 19.4]];
export const puesto = (marca, i) => { const a = ALAS[marca], p = 19.4 / a.equipo.length; return a.s * (6.9 + p * (i + 0.5)); };

// Caminos: nadie atraviesa una pared, se entra y se sale por las puertas.
const N = {}, V = {};
const nodo = (k, x, z) => { N[k] = [x, z]; V[k] = []; }, une = (...l) => { for (let i = 1; i < l.length; i++) { V[l[i - 1]].push(l[i]); V[l[i]].push(l[i - 1]); } };
nodo('misael', -3, -7); nodo('mis-ux', -3, -4.1); nodo('ux', -3, 1.2); nodo('ux-mil', -3, 4.9); nodo('miller', -3, 8.5); une('misael', 'mis-ux', 'ux', 'ux-mil', 'miller');
for (const [m, a] of Object.entries(ALAS)) {
  const s = a.s, k = (x) => m + '.' + x;
  nodo(k('mis'), s * 4, -7); nodo(k('sala'), s * 6.1, -7); nodo(k('pasillo'), s * 6.1, -4.3); nodo(k('ux'), s * 6.1, 1.2); nodo(k('uxd'), s * 4, 1.2); nodo(k('cruce'), s * 6.1, 3.9); nodo(k('patio'), s * 6.1, 11.75);
  une('misael', k('mis'), k('sala'), k('pasillo'), k('ux'), k('cruce'), k('patio')); une('ux', k('uxd'), k('ux'));
  let antes = k('cruce'), alto = k('pasillo');
  for (let c = 0; c < 3; c++) { const x = s * (10 + c * 6.6); nodo(k('c' + c), x, 3.9); une(antes, k('c' + c)); antes = k('c' + c); for (const t of TIPOS) if (t.c === c) { nodo(k(t.id), x, t.f ? 5.9 : 1.9); une(k('c' + c), k(t.id)); } }
  nodo(k('jardin'), s * 10, 11.75); une(k('patio'), k('jardin'));
  a.equipo.forEach((u, i) => { nodo('p.' + u, puesto(m, i) + 1.75, -4.3); }); a.equipo.map((u) => 'p.' + u).sort((p, q) => Math.abs(N[p][0]) - Math.abs(N[q][0])).forEach((u) => { une(alto, u); alto = u; });
}
export const nodos = N;
export function camino(de, a) {
  const viene = { [de]: null }, cola = [de];
  while (cola.length) { const n = cola.shift(); if (n === a) break; for (const v of V[n]) if (!(v in viene)) { viene[v] = n; cola.push(v); } }
  const r = []; for (let n = a; n != null; n = viene[n]) r.unshift(N[n]); return r;
}
export const cerca = (x, z) => Object.keys(N).reduce((m, k) => (Math.hypot(N[k][0] - x, N[k][1] - z) < Math.hypot(N[m][0] - x, N[m][1] - z) ? k : m));
