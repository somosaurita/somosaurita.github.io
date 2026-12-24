// El edificio: todo se une en pocas mallas para que corra bien en el celular.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ALAS, SALAS, DESPACHOS, LADOS, IZQ, DER, SOLO_SALA, SALA, SILLAS, puesto } from './plano.js';
import { MUROS, BLOQUES } from './suelo.js';

export const pinta = (g, color) => {
  if (g.index) g = g.toNonIndexed();
  g.deleteAttribute('uv');
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  return g.setAttribute('color', new THREE.BufferAttribute(a, 3));
};
export const caja = (w, h, d, c, x, y, z, ry = 0) => pinta(new THREE.BoxGeometry(w, h, d).rotateY(ry).translate(x, y, z), c);
export const cil = (r1, r2, h, c, x, y, z, s = 14) => pinta(new THREE.CylinderGeometry(r1, r2, h, s).translate(x, y, z), c);
export const bola = (r, c, x, y, z, sy = 1, d = 2) => pinta(new THREE.IcosahedronGeometry(r, d).scale(1, sy, 1).translate(x, y, z), c);
export const mate = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
export const unir = mergeGeometries;
const vidrio = new THREE.MeshStandardMaterial({ color: '#dfe9ee', transparent: true, opacity: 0.26, roughness: 0.1, depthWrite: false });
const TINTA = '#3a342d', MADERA = '#b98a5e', CLARO = '#fffdf9';

export function edificio(escena) {
  const fijo = [], cristal = [], M = (...g) => fijo.push(...g), tapa = (x, z, w, d) => BLOQUES.push([x - w / 2 - 0.25, z - d / 2 - 0.25, x + w / 2 + 0.25, z + d / 2 + 0.25]);
  const planta = (x, z, k = 1) => M(cil(0.2 * k, 0.15 * k, 0.32 * k, CLARO, x, 0.16 * k, z), bola(0.34 * k, '#6f9a5d', x, 0.62 * k, z, 1.2, 1), bola(0.22 * k, '#86b070', x + 0.18 * k, 0.86 * k, z, 1, 1));
  const sofa = (x, z, w, c, ry = 0) => tapa(x, z, Math.abs(Math.sin(ry)) > 0.7 ? 0.8 : w, Math.abs(Math.sin(ry)) > 0.7 ? w : 0.8) && M(unir([caja(w, 0.28, 0.8, c, 0, 0.26, 0), caja(w, 0.5, 0.2, c, 0, 0.6, -0.36), caja(0.18, 0.36, 0.8, c, -w / 2, 0.42, 0), caja(0.18, 0.36, 0.8, c, w / 2, 0.42, 0)]).rotateY(ry).translate(x, 0, z));
  const mesa = (x, z) => tapa(x, z, 0.9, 0.9) && M(cil(0.5, 0.5, 0.08, MADERA, x, 0.42, z, 24), cil(0.06, 0.06, 0.4, TINTA, x, 0.2, z));
  const pared = (x0, z0, x1, z1) => {
    const l = Math.hypot(x1 - x0, z1 - z0); if (l < 0.05) return; MUROS.push([x0, z0, x1, z1]);
    const ry = -Math.atan2(z1 - z0, x1 - x0), x = (x0 + x1) / 2, z = (z0 + z1) / 2;
    cristal.push(new THREE.BoxGeometry(l, 0.8, 0.04).rotateY(ry).translate(x, 0.5, z));
    M(caja(l, 0.05, 0.07, TINTA, x, 0.92, z, ry), caja(l, 0.1, 0.07, TINTA, x, 0.05, z, ry));
    for (let i = 0, n = Math.max(1, Math.round(l / 2.4)); i <= n; i++) M(caja(0.06, 0.92, 0.06, TINTA, x0 + (x1 - x0) * i / n, 0.46, z0 + (z1 - z0) * i / n));
  };
  // Pared con puerta de 2 metros en p (o sin puerta)
  const horiz = (x0, x1, z, p) => { if (p == null) return pared(x0, z, x1, z); pared(x0, z, p - 1, z); pared(p + 1, z, x1, z); };
  const vert = (z0, z1, x, p) => { if (p == null) return pared(x, z0, x, z1); pared(x, z0, x, p - 1); pared(x, p + 1, x, z1); };
  const escritorio = (x, z, w = 2.3, tabla = CLARO, pata = TINTA) => tapa(x, z, w, 1) && M(caja(w, 0.08, 1, tabla, x, 0.74, z), caja(0.08, 0.72, 0.9, pata, x - w / 2 + 0.1, 0.36, z), caja(0.08, 0.72, 0.9, pata, x + w / 2 - 0.1, 0.36, z));
  const pantalla = (x, z, w = 0.8) => M(caja(w, 0.5, 0.05, '#1c1a18', x, 1.12, z + 0.15), caja(0.1, 0.14, 0.1, TINTA, x, 0.83, z + 0.15));
  const frasco = (x, y, z, c) => M(caja(0.17, 0.24, 0.11, c, x, y + 0.12, z), cil(0.035, 0.035, 0.09, '#c9a45c', x, y + 0.29, z, 6));
  const tonos = ['#e7a7b0', '#b9a3d6', '#9cc3d9', '#f1c98b', '#a9cfa4', '#e08c74'];
  const estante = (x, z, w = 2.4) => { tapa(x, z, w, 0.45); for (const y of [0.42, 1, 1.58]) M(caja(w, 0.08, 0.45, MADERA, x, y, z)); M(caja(0.08, 1.62, 0.45, '#9a7049', x - w / 2, 0.81, z), caja(0.08, 1.62, 0.45, '#9a7049', x + w / 2, 0.81, z)); for (let f = 0; f < 3; f++) for (let i = 0, n = Math.floor(w / 0.34); i < n; i++) frasco(x - w / 2 + 0.22 + i * 0.33, 0.46 + f * 0.58, z + 0.04, tonos[(i + f * 2) % 6]); };

  // Base y pisos
  const W = DER - IZQ, CX = (DER + IZQ) / 2, puerta = (s, p) => (LADOS.includes(s) ? p : null);
  M(caja(11.8, 0.5, 8.2, '#d8cbb6', 0, -0.27, 20.4), caja(11.2, 0.04, 8.2, '#fbf6ec', 0, 0, 20.1), caja(SALA.w, 0.05, SALA.d, SALA.piso, SALA.x, 0.02, SALA.z));
  reunion();
  if (!SOLO_SALA) oficinas();
  const m = new THREE.Mesh(unir(fijo), mate); m.castShadow = m.receiveShadow = true; escena.add(m, new THREE.Mesh(unir(cristal), vidrio));

  // Sala de reuniones: mesa larga, sillas y pantalla
  function reunion() {
    horiz(-5, 5, 15.4, 0); horiz(-5, 5, 23.4); vert(15.4, 23.4, -5); vert(15.4, 23.4, 5);
    M(caja(5.2, 0.1, 1.9, MADERA, 0, 0.74, 19.4), caja(0.3, 0.7, 1.2, TINTA, -1.8, 0.36, 19.4), caja(0.3, 0.7, 1.2, TINTA, 1.8, 0.36, 19.4)); tapa(0, 19.4, 5.2, 1.9);
    for (const [x, z] of SILLAS) { const dz = z < 18 ? 0.62 : z > 21 ? -0.62 : 0, dx = dz ? 0 : -Math.sign(x) * 0.5; M(caja(0.62, 0.1, 0.62, '#6f8fae', x + dx, 0.44, z + dz), cil(0.05, 0.05, 0.4, TINTA, x + dx, 0.22, z + dz, 6)); }
    for (const x of [-1.6, 0, 1.6]) M(caja(0.4, 0.02, 0.55, CLARO, x, 0.8, 19.1, 0.1), cil(0.06, 0.05, 0.12, '#d98f68', x + 0.45, 0.85, 19.7));
    M(caja(0.1, 1.5, 2.8, '#1c1a18', -4.85, 1.35, 19.4), caja(0.04, 1.3, 2.6, '#9cc3d9', -4.78, 1.35, 19.4)); planta(4.4, 22.8, 1); planta(-4.4, 22.8, 1); planta(4.4, 16, 0.9);
  }

  function oficinas() {
  M(caja(W + 0.6, 0.5, 29.4, '#d8cbb6', CX, -0.27, 2.3), caja(W, 0.04, 28.8, '#fbf6ec', CX, 0, 2.3));
  for (const s of [...SALAS, ...Object.values(DESPACHOS)]) M(caja(s.w, 0.05, s.d, s.piso, s.x, 0.02, s.z));
  // El camino que une la oficina de UX con todos
  const via = (x0, z0, x1, z1) => M(caja(Math.abs(x1 - x0) + 0.34, 0.02, Math.abs(z1 - z0) + 0.34, '#d98f68', (x0 + x1) / 2, 0.055, (z0 + z1) / 2));
  via(-3, -7, -3, 8.5); if (LADOS.length) via(Math.min(...LADOS, 0) * 6.1, 14.6, Math.max(...LADOS, 0) * 6.1, 14.6); via(0, 14.6, 0, 16.2);
  for (const s of LADOS) { via(0, 1.2, s * 6.1, 1.2); via(s * 6.1, -4.3, s * 6.1, 14.6); via(s * 6.1, -4.3, s * 25, -4.3); via(s * 6.1, 3.9, s * 23.2, 3.9); via(s * 6.1, 11.75, s * 10, 11.75); via(s * 6.1, -7, s * 6.1, -4.3); via(s * 5, -7, s * 6.1, -7); }
  // Muro del fondo con ventanas
  M(caja(W, 2.6, 0.2, CLARO, CX, 1.3, -12), caja(0.2, 2.6, 6.4, CLARO, IZQ + 0.1, 1.3, -8.9));
  for (let i = 0; i < 9; i++) { const x = -23.6 + i * 5.9; if (x - 1.5 > IZQ && x + 1.5 < DER) M(caja(2.8, 1.3, 0.06, '#bcd3de', x, 1.55, -11.88), caja(3, 0.08, 0.14, TINTA, x, 0.86, -11.86)); }

  // Salas de los clientes
  for (const s of SALAS) {
    const X = s.x, Z = s.z, l = X - 3.1, r = X + 3.1, t = Z - 3.1, b = Z + 3.1;
    if (s.id === 'jardin') {
      const q = ALAS[s.marca].s;
      M(cil(0.2, 0.28, 1.9, '#8a6444', X + 1, 0.95, Z + 0.7), ...(tapa(X + 1, Z + 0.7, 0.3, 0.3), []), bola(1.2, '#6f9a5d', X + 1, 2.4, Z + 0.7, 0.95, 1), bola(0.8, '#86b070', X + 0.4, 3, Z + 1, 1, 1), cil(1, 1, 0.05, '#9cc3d9', X + q * 6.4, 0.06, Z + 0.6, 28));
      for (const d of [-9, -4.6, 5, 8.9]) M(bola(0.42, '#7ba566', X + d, 0.28, Z + 1.55, 0.9, 1));
      for (const d of [-6.8, 3.4]) M(caja(2, 0.1, 0.6, MADERA, X + d, 0.44, Z + 1.3), caja(2, 0.5, 0.1, MADERA, X + d, 0.7, Z + 1.6), caja(0.1, 0.4, 0.4, TINTA, X + d - 0.8, 0.2, Z + 1.3), caja(0.1, 0.4, 0.4, TINTA, X + d + 0.8, 0.2, Z + 1.3));
      continue;
    }
    horiz(l, r, t, s.f ? X : null); horiz(l, r, b, s.f ? null : X); vert(t, b, l); vert(t, b, r);
    if (s.id === 'entrada') { tapa(X, t + 0.8, 2.8, 0.8); M(caja(2.6, 0.95, 0.6, '#d98f68', X, 0.48, t + 0.8), caja(2.8, 0.08, 0.8, CLARO, X, 0.98, t + 0.8)); planta(l + 0.6, t + 0.7); }
    if (s.id === 'charla') { sofa(X - 1.5, t + 0.7, 2, '#8f7f6d'); sofa(X + 1.5, t + 0.7, 2, '#d98f68'); }
    if (s.id === 'cotiza') { estante(X - 1.4, t + 0.4); estante(X + 1.4, t + 0.4); }
    if (s.id === 'paga') { tapa(X, b - 0.7, 3.2, 0.8); M(caja(3, 0.9, 0.6, MADERA, X, 0.45, b - 0.7), caja(3.2, 0.08, 0.8, CLARO, X, 0.94, b - 0.7), caja(0.5, 0.34, 0.06, TINTA, X - 0.7, 1.2, b - 0.8), caja(0.3, 0.12, 0.2, '#1c1a18', X + 0.6, 1.04, b - 0.8)); planta(r - 0.6, b - 0.7, 0.9); }
    if (s.id === 'despacho') {
      tapa(X, b - 0.6, 5.4, 0.8);
      for (const [x, y, z, k] of [[-2.4, 0, -0.6, 0.8], [-1.6, 0, -0.5, 0.7], [-2.1, 0.8, -0.6, 0.6], [2.5, 0, -0.5, 0.6]]) M(caja(k, k, k, '#c99d6b', X + x, y + k / 2 + 0.04, b + z, 0.1), caja(k + 0.01, k * 0.12, k + 0.01, '#e6cda6', X + x, y + k * 0.55 + 0.04, b + z, 0.1));
      const x = X + 0.6, z = b - 0.7; M(pinta(new THREE.TorusGeometry(0.28, 0.08, 8, 18).translate(x - 0.7, 0.36, z), '#1c1a18'), pinta(new THREE.TorusGeometry(0.28, 0.08, 8, 18).translate(x + 0.7, 0.36, z), '#1c1a18'), caja(1.1, 0.24, 0.28, '#d98f68', x, 0.6, z), caja(0.6, 0.1, 0.3, '#1c1a18', x + 0.2, 0.78, z), caja(0.55, 0.5, 0.5, '#d98f68', x + 0.8, 1, z), caja(0.08, 0.7, 0.08, TINTA, x - 0.6, 0.85, z), caja(0.08, 0.06, 0.6, '#1c1a18', x - 0.6, 1.2, z));
    }
    if (s.id === 'fiesta') { tapa(X, b - 0.6, 4.2, 0.6); M(caja(2, 0.9, 0.6, '#1c1a18', X, 0.45, b - 0.6), cil(0.24, 0.24, 0.06, '#d98f68', X - 0.45, 0.94, b - 0.6, 20), cil(0.24, 0.24, 0.06, '#d98f68', X + 0.45, 0.94, b - 0.6, 20), caja(0.6, 1.5, 0.5, '#1c1a18', X - 1.8, 0.75, b - 0.6), caja(0.6, 1.5, 0.5, '#1c1a18', X + 1.8, 0.75, b - 0.6)); tonos.forEach((c, i) => { const x = i % 2 ? r - 0.4 : l + 0.4, z = t + 0.6 + i * 0.9; M(bola(0.24, c, x, 1.7 + (i % 3) * 0.2, z, 1.2), cil(0.01, 0.01, 1.4, '#8f7f6d', x, 0.85, z, 4)); }); }
  }
  // Escritorios de los asesores
  for (const [m, a] of Object.entries(ALAS)) {
    a.equipo.forEach((u, i) => { const x = puesto(m, i); escritorio(x, -8.6, 2); pantalla(x - 0.45, -8.6, 0.7); M(caja(0.55, 0.02, 0.2, '#8f7f6d', x - 0.45, 0.79, -8.9), cil(0.06, 0.05, 0.12, a.color, x + 0.75, 0.84, -8.6), cil(1, 1, 0.05, a.color, x, 0.03, -10, 32)); });
    planta(a.s * 26, -11, 1.1); planta(a.s * 26, -5.6, 0.9);
  }
  // Misael: supervisor, con una puerta hacia cada ala de asesores
  const ms = DESPACHOS.misael, ux = DESPACHOS.juanpablo, jf = DESPACHOS.miller;
  horiz(-5, 5, -4.6, -3); vert(-11.6, -4.6, -5, puerta(-1, -7)); vert(-11.6, -4.6, 5, puerta(1, -7));
  escritorio(ms.puesto[0], -9.1, 2.6, MADERA); pantalla(ms.puesto[0] - 0.4, -9.1); pantalla(ms.puesto[0] + 0.5, -9.1);
  M(caja(3.2, 1.3, 0.08, CLARO, -2.6, 1.5, -11.8)); tonos.forEach((c, i) => M(caja(0.32, 0.3 + (i % 3) * 0.25, 0.04, c, -3.8 + i * 0.48, 1.05 + (0.3 + (i % 3) * 0.25) / 2, -11.74))); planta(4.4, -11, 0.9);
  // Juan Pablo: estudio de UX en el centro, con puertas a los cuatro lados
  horiz(-5, 5, -3.6, -3); horiz(-5, 5, 4.4, -3); vert(-3.6, 4.4, -5, puerta(-1, 1.2)); vert(-3.6, 4.4, 5, puerta(1, 1.2));
  escritorio(ux.puesto[0], -1.1, 3); M(caja(1.5, 0.62, 0.05, '#1c1a18', ux.puesto[0], 1.18, -0.95), caja(0.1, 0.14, 0.1, TINTA, ux.puesto[0], 0.83, -0.95), caja(0.5, 0.03, 0.36, '#57514a', ux.puesto[0] + 1, 0.8, -1.2));
  tapa(2.4, 3.1, 2.8, 1.3); M(caja(2.8, 0.08, 1.3, CLARO, 2.4, 0.8, 3.1), caja(0.08, 0.78, 1.1, MADERA, 1.2, 0.39, 3.1), caja(0.08, 0.78, 1.1, MADERA, 3.6, 0.39, 3.1)); tonos.forEach((c, i) => M(caja(0.36, 0.02, 0.5, c, 1.4 + i * 0.4, 0.85, 3 + (i % 2) * 0.2, i * 0.2)));
  M(caja(0.1, 1.5, 2.4, CLARO, -4.8, 1.1, -1.7)); tonos.forEach((c, i) => M(caja(0.04, 0.36, 0.36, c, -4.72, 0.75 + (i % 3) * 0.45, -2.3 + Math.floor(i / 3) * 1)));
  planta(4.4, -3, 0.8);
  // Miller: oficina de jefe
  horiz(-5, 5, 5.4, -3); horiz(-5, 5, 13.8); vert(5.4, 13.8, -5); vert(5.4, 13.8, 5);
  M(caja(7.4, 0.02, 5.4, '#7a4a3a', 0.6, 0.06, 9.6), caja(6.9, 0.02, 4.9, '#8d5a47', 0.6, 0.065, 9.6));
  escritorio(jf.puesto[0], 8, 3.4, '#6b4630', '#54361f'); M(caja(3.2, 0.62, 0.08, '#54361f', jf.puesto[0], 0.4, 8.4)); pantalla(jf.puesto[0] + 0.9, 8, 0.9); M(cil(0.05, 0.07, 0.3, '#c9a45c', jf.puesto[0] - 1.2, 0.93, 8), bola(0.14, '#f1c98b', jf.puesto[0] - 1.2, 1.15, 8, 0.7));
  sofa(-3.9, 10.4, 2.6, '#54361f', Math.PI / 2); mesa(-2.2, 10.6); sofa(1, 12.9, 2.8, '#54361f', Math.PI); planta(4.3, 13, 1.3); planta(-4.3, 13, 1.1);
  M(caja(0.5, 0.9, 0.5, '#54361f', 4.4, 0.45, 6.1), cil(0.09, 0.05, 0.12, '#c9a45c', 4.4, 0.96, 6.1), cil(0.17, 0.08, 0.26, '#e3bf6b', 4.4, 1.15, 6.1));
  }
}
