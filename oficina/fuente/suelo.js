// Por dónde se puede caminar: nadie atraviesa vidrios, muros ni escritorios.
import { IZQ, DER, SOLO_SALA } from './plano.js';
import { zona } from './zonas.js';
export const MUROS = [], BLOQUES = [];
const P = 0.4, X0 = -28, Z0 = -13, NX = 140, NZ = 95, R = 0.34; let malla = null;
const cel = (x, z) => [Math.round((x - X0) / P), Math.round((z - Z0) / P)], punto = (i, j) => [X0 + i * P, Z0 + j * P];
function dentro(x, z) { return SOLO_SALA ? x > -4.7 && x < 4.7 && z > 15.7 && z < 23.1 : z < 16.3 ? x > IZQ + 0.5 && x < DER - 0.5 && z > -11.5 : x > -5.3 && x < 5.3 && z < 23.7; }
function choca(x, z) {
  for (const [a, b, c, d] of MUROS) { const l = (c - a) ** 2 + (d - b) ** 2, t = Math.max(0, Math.min(1, ((x - a) * (c - a) + (z - b) * (d - b)) / l)); if (Math.hypot(x - a - t * (c - a), z - b - t * (d - b)) < R) return true; }
  return BLOQUES.some(([a, b, c, d]) => x > a && x < c && z > b && z < d);
}
export const pisable = (x, z) => dentro(x, z) && !choca(x, z);
function armar() { malla = new Uint8Array(NX * NZ); for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) malla[j * NX + i] = pisable(...punto(i, j)) ? 1 : 0; }
const recto = (a, b) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.2); for (let k = 1; k < n; k++) if (!pisable(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n)) return false; return true; };
function cercano(x, z) { const [i, j] = cel(x, z); let m = null, md = 99; for (let b = -5; b <= 5; b++) for (let a = -5; a <= 5; a++) { const p = i + a, q = j + b; if (p < 0 || q < 0 || p >= NX || q >= NZ || !malla[q * NX + p]) continue; const [u, v] = punto(p, q), d = Math.hypot(u - x, v - z); if (d < md) { md = d; m = [p, q]; } } return m; }
/** Los puntos para ir de a hasta b, o nada si no se puede. Las oficinas ajenas se rodean, no se cruzan. */
export function ruta(a, b) {
  if (!malla) armar();
  const s = cercano(...a); let f = cercano(...b);
  // Tocó fuera del edificio: va hasta el borde más cercano en esa dirección.
  for (let k = 0.04; !f && k < 1; k += 0.04) f = cercano(b[0] + (a[0] - b[0]) * k, b[1] + (a[1] - b[1]) * k);
  if (!s || !f) return null;
  const fin = pisable(...b) ? b : punto(...f), za = zona(...a), zb = zona(...fin); if (za === zb && recto(a, fin)) return [fin];
  const S = s[1] * NX + s[0], F = f[1] * NX + f[0], G = new Float32Array(NX * NZ).fill(1e9), V = new Int32Array(NX * NZ).fill(-1), cola = [[0, S]]; G[S] = 0;
  const mete = (c) => { let i = cola.push(c) - 1; while (i) { const p = (i - 1) >> 1; if (cola[p][0] <= cola[i][0]) break; [cola[p], cola[i]] = [cola[i], cola[p]]; i = p; } };
  const saca = () => { const r = cola[0], u = cola.pop(); if (cola.length) { cola[0] = u; let i = 0; for (;;) { let k = 2 * i + 1; if (k >= cola.length) break; if (k + 1 < cola.length && cola[k + 1][0] < cola[k][0]) k++; if (cola[i][0] <= cola[k][0]) break; [cola[k], cola[i]] = [cola[i], cola[k]]; i = k; } } return r; };
  while (cola.length) {
    const c = saca()[1]; if (c === F) break; const i = c % NX, j = (c / NX) | 0;
    for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) {
      const u = i + p, v = j + q, n = v * NX + u; if ((!p && !q) || u < 0 || v < 0 || u >= NX || v >= NZ || !malla[n] || (p && q && !(malla[j * NX + u] && malla[v * NX + i]))) continue;
      const z = zona(...punto(u, v)), g = G[c] + Math.hypot(p, q) * (z && z !== za && z !== zb ? 7 : 1); if (g < G[n]) { G[n] = g; V[n] = c; mete([g + Math.hypot(u - f[0], v - f[1]), n]); }
    }
  }
  if (G[F] > 1e8) return null;
  const l = []; for (let c = F; c !== S && c >= 0; c = V[c]) l.unshift(punto(c % NX, (c / NX) | 0)); l[l.length ? l.length - 1 : 0] = fin;
  const r = []; let de = a, k = 0; while (k < l.length) { let m = k; for (let t = k + 1; t < l.length && t < k + 60; t++) if (recto(de, l[t]) && (!zona(...l[t]) || [za, zb].includes(zona(...l[t])))) m = t; r.push(l[m]); de = l[m]; k = m + 1; } return r;
}
