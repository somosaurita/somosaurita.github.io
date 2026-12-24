// Oficina 3D de Somos Aurita: cada cliente está en la sala de su etapa del CRM y cada persona del equipo tiene al lado a su GangaBeast.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ALAS, SALAS, DESPACHOS, SALA, SOLO_SALA, IZQ, DER, puesto, camino, cerca, nodos } from './plano.js';
import { edificio, pinta, caja, bola, mate, unir } from './edificio.js';
import { GB3, gbPose, GBM, GBF, OBJ, ropa, archivo, mini, objetos, RM } from './gangabeast.js';
import * as datos from './datos.js';
import { ruta } from './suelo.js';
import { YO, JEFE, INVITADO } from './yo.js';
import { juntos } from './juntos.js';
import { zona, LEJOS } from './zonas.js';

const $ = (id) => document.getElementById(id), chico = innerWidth < 760, CUPO = chico ? 6 : 8;
const REDES = { whatsapp: 'WhatsApp', instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok' };
const NOMBRES = { raul: 'Raúl', reyner: 'Reyner', leonel: 'Leonel', mariaangela: 'María Angela', luis: 'Luis', lucia: 'Lucía', yerson: 'Yerson', gabriel: 'Gabriel', angeles: 'Ángeles', misael: 'Misael', juanpablo: 'Juan Pablo', miller: 'Miller', thomas: 'Thomas' }, CARGO = { thomas: 'Logística' };
const salaDe = (m, t) => SALAS.find((s) => s.marca === m && s.id === t), dinero = (n) => '$' + Math.round(n).toLocaleString('es-VE');
const hace = (f) => { const m = Math.max(0, Math.round((Date.now() - f) / 60000)); return m < 1 ? 'ahora mismo' : m < 60 ? 'hace ' + m + ' min' : m < 1440 ? 'hace ' + Math.round(m / 60) + ' h' : 'hace ' + Math.round(m / 1440) + (m < 2160 ? ' día' : ' días'); };

const escena = new THREE.Scene(); escena.background = new THREE.Color('#efe7da');
edificio(escena);
const vivos = new THREE.Group(); escena.add(vivos);

/* ---------- clientes: personajes, una sola malla cada una ---------- */
const PIEL = ['#f0c8a0', '#d9a57a', '#b57b52', '#8a5a3b'], PELO = ['#2b1d14', '#5a3a22', '#1c1a18', '#a8743f', '#6b2f22'], ROPA = ['#d98f68', '#6f8fae', '#8fae7a', '#b48ac0', '#e0b64f', '#c96f6f', '#5f9a96', '#e9e0d0'];
const cap = (r, l, c, x, y, z, rx = 0, rz = 0) => pinta(new THREE.CapsuleGeometry(r, l, 3, 8).rotateX(rx).rotateZ(rz).translate(x, y, z), c);
function persona(num, pose, op = {}) {
  const toma = (l, k) => l[Math.abs(Math.floor(num / k)) % l.length], piel = toma(PIEL, 1), pelo = toma(PELO, 5), tela = op.tela || toma(ROPA, 3);
  const g = [cap(0.17, 0.24, tela, 0, 0.64, 0), bola(0.21, piel, 0, 1.06, 0, 1.02, 2), pinta(new THREE.SphereGeometry(0.225, 14, 8, 0, 6.3, 0, 1.45).rotateX(-0.28).translate(0, 1.08, -0.01), pelo), bola(0.024, '#1c1a18', -0.075, 1.07, 0.195, 1.3, 0), bola(0.024, '#1c1a18', 0.075, 1.07, 0.195, 1.3, 0)];
  if (op.largo) g.push(cap(0.17, 0.16, pelo, 0, 0.95, -0.12));
  {
    g.push(cap(0.075, 0.24, '#4a4550', -0.09, 0.24, 0), cap(0.075, 0.24, '#4a4550', 0.09, 0.24, 0), caja(0.14, 0.08, 0.22, '#fffdf9', -0.09, 0.05, 0.04), caja(0.14, 0.08, 0.22, '#fffdf9', 0.09, 0.05, 0.04));
    if (pose === 'fiesta') g.push(cap(0.055, 0.24, tela, -0.3, 1, 0, 0, 0.5), cap(0.055, 0.24, tela, 0.3, 1, 0, 0, -0.5), pinta(new THREE.ConeGeometry(0.13, 0.3, 12).translate(0, 1.38, 0), '#f1c98b'));
    else if (pose === 'paquete') g.push(cap(0.055, 0.22, tela, -0.22, 0.72, 0.14, 1.2), cap(0.055, 0.22, tela, 0.22, 0.72, 0.14, 1.2), caja(0.34, 0.26, 0.26, '#c99d6b', 0, 0.68, 0.34), caja(0.35, 0.04, 0.27, '#fffdf9', 0, 0.69, 0.34));
    else g.push(cap(0.055, 0.22, tela, -0.24, 0.66, 0, 0, -0.14), cap(0.055, 0.22, tela, 0.24, 0.66, 0, 0, 0.14));
  }
  return unir(g);
}
const poseDe = (t) => (t === 'fiesta' ? 'fiesta' : t === 'despacho' ? 'paquete' : 'pie');
function sitio(s, i) {
  if (s.id === 'jardin') return [s.x + ALAS[s.marca].s * -1 * (8 - i * 2.05), s.z - 0.75 + (i % 2) * 0.6];
  const q = s.f ? 1 : -1; return [s.x - 2.2 + (i % 4) * 1.45, s.z + q * (0.85 - Math.floor(i / 4) * 1.5 + (i % 2) * 0.35)];
}

/* ---------- GangaBeast: el modelo 3D del panel, pintado en vivo ---------- */
const hoja = new Image(); hoja.crossOrigin = 'anonymous'; hoja.src = objetos;
const E = chico ? 0.4 : 0.52, VW = 640 * E, VH = 690 * E, MUNDO = 2.75 / 480; // cuántos metros mide un punto del dibujo
const sombraG = new THREE.CircleGeometry(0.62, 24).rotateX(-Math.PI / 2), sombraM = new THREE.MeshBasicMaterial({ color: '#3a2a18', transparent: true, opacity: 0.24, depthWrite: false });
function bicho(b) {
  const c = document.createElement('canvas'); c.width = Math.round(VW); c.height = Math.round(VH);
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.generateMipmaps = false; tx.minFilter = THREE.LinearFilter;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, transparent: true, alphaTest: 0.04 })), k = MUNDO * (b.ev === 1 ? 1.2 : 1);
  sp.center.set(0.5, 34 / 690); sp.scale.set(640 * k, 690 * k, 1);
  const raiz = new THREE.Group(), o = new THREE.Mesh(sombraG, sombraM); o.position.y = 0.07; raiz.add(o, sp);
  const f = { raiz, sp, c, x: c.getContext('2d'), tx, b, q: null, E: { mira: 1, reducido: RM } };
  if (GB3.hay()) GB3.cargar(archivo(b.m, b.ev)).then((q) => { f.q = q; f.nuevo = true; }).catch((e) => { console.warn('gangabeast', e); plano(f); }); else plano(f);
  return f;
}
// Si el aparato no puede con el modelo, sale su dibujo quieto.
function plano(f) { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => { f.i = i; f.nuevo = true; }; i.src = mini(f.b.m); }
function dibujar(f, ahora) {
  const { x, b } = f; if (!f.q && !f.i) return;
  if (!f.q && !f.nuevo) return;
  x.clearRect(0, 0, VW, VH);
  const cx = VW / 2, y = VH - 34 * E;
  if ((b.w || {}).ma && OBJ[b.w.ma] && hoja.complete && hoja.naturalWidth) { const n = OBJ[b.w.ma][0], t = 150 * E; x.drawImage(hoja, n % 8 * 200, (n / 8 | 0) * 200, 200, 200, cx - 250 * E, y - t * 0.95, t, t); }
  if (f.q) GB3.dibujar(x, f.q, RM ? { s: 1, mira: f.E.mira } : gbPose(f.E, ahora), ropa(b.w), cx, y, E, 1);
  else { const w = f.i.naturalWidth / 4, s = 400 * E; x.drawImage(f.i, b.ev % 4 * w, (b.ev / 4 | 0) * w, w, w, cx - s / 2, y - s * 0.97, s, s); }
  f.tx.needsUpdate = true; f.nuevo = false;
}

/* ---------- el equipo ---------- */
const equipo = [], clientes = new Map(); let info = {}, elegido = null, sobre = null;
const etiqueta = (m, clase) => {
  m.et = document.createElement('div'); m.et.className = 'nombre ' + clase; const q = document.createElement('strong'); q.textContent = m.nombre + (m.u === YO ? ' · tú' : ''); m.et.append(q); $('capas').append(m.et);
  const p = m.b && m.b.meta && m.b.meta.pct != null ? Math.round(m.b.meta.pct * 100) : null; if (p == null) return;
  const r = document.createElement('span'), i = document.createElement('i'), n = document.createElement('b'); i.style.cssText = `width:${Math.min(100, p)}%;background:${p >= 100 ? '#3ddc84' : p >= 60 ? '#ffc04d' : '#ff7a6b'}`; n.textContent = p + '%'; r.append(i); n.style.color = i.style.backgroundColor; m.et.append(n, r); m.et.classList.add('meta');
};
const marcar = (m) => { m.raiz.traverse((o) => { o.userData.m = m; }); vivos.add(m.raiz); };
let sala = null; // la oficina en vivo
function poner(u, casa, sale, lugar, nodo, marca, b) {
  const f = b && b.tiene ? bicho(b) : null, g = { tipo: 'equipo', u, marca, nombre: NOMBRES[u], raiz: f ? f.raiz : new THREE.Group(), f, b, lugar, casa, sale, nodo, en: nodo, ruta: [] };
  g.raiz.position.set(casa[0], 0, casa[1]); if (f) g.g = g; marcar(g); equipo.push(g); etiqueta(g, 'asesor');
}
function ponerEquipo(B) {
  for (const [u, d] of Object.entries(DESPACHOS)) poner(u, d.puesto, d.sale, d.cargo, d.nodo, '', B[u]);
  for (const [m, a] of Object.entries(ALAS)) a.equipo.forEach((u, j) => { const x = puesto(m, j); poner(u, [x, -10], [x + 1.75, -9.4], CARGO[u] || 'Asesor', 'p.' + u, m, B[u]); });
}
// Alguien que entró en vivo y no tiene su lugar dibujado: invitados, y el equipo visto desde la sala de reuniones.
function crear(p) {
  const f = p.bicho ? bicho(p.bicho) : null, n = [...(p.nombre || 'a')].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7), g = { tipo: 'equipo', prestado: true, invitado: !!p.invitado, u: p.u || '', marca: '', nombre: p.nombre || NOMBRES[p.u] || p.u, raiz: f ? f.raiz : new THREE.Group(), f, b: p.bicho || null, lugar: '', ruta: [] };
  if (!f) { g.malla = new THREE.Mesh(persona(n, 'pie', { largo: /a$/i.test(g.nombre.split(' ')[0]) }), mate); g.malla.castShadow = true; g.raiz.add(g.malla); g.raiz.scale.setScalar(1.28); }
  g.g = g; marcar(g); equipo.push(g); etiqueta(g, 'asesor'); if (p.tu && !g.u) g.et.firstChild.textContent = g.nombre + ' · tú'; return g;
}
function quitar(g) { vivos.remove(g.raiz); g.et.remove(); equipo.splice(equipo.indexOf(g), 1); if (g.malla) g.malla.geometry.dispose(); if (elegido === g) { elegido = null; ficha(); } if (sobre === g) sobre = null; }
// Al desconectarse, el GangaBeast regresa solo a su escritorio.
function volver(g) { const p = g.raiz.position; g.ruta = [...(ruta([p.x, p.z], g.sale) || []), g.casa]; g.en = g.nodo; g.vuelve = true; g.hasta = 0; }
// Al salir y al volver rodea su escritorio.
const deja = (g) => (g.en === g.nodo ? [g.sale] : []);

/* ---------- clientes ---------- */
const libre = (s) => { const u = new Set(); for (const c of clientes.values()) if (c.s === s) u.add(c.i); let i = 0; while (u.has(i)) i++; return i; };
const avisoT = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#c2512f'; x.beginPath(); x.arc(32, 32, 30, 0, 7); x.fill(); x.fillStyle = '#fff'; x.font = '800 44px Montserrat,sans-serif'; x.textAlign = 'center'; x.fillText('!', 32, 48); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.SpriteMaterial({ map: t }); })();
function llega(d, primero) {
  const s = salaDe(d.marca, d.sala), i = libre(s), malla = new THREE.Mesh(persona(d.id, poseDe(d.sala), { largo: /a$/i.test(String(d.nombre).trim().split(' ')[0]) }), mate); malla.castShadow = true;
  const raiz = new THREE.Group(), bola2 = new THREE.Sprite(avisoT); raiz.add(malla, bola2); raiz.scale.setScalar(1.28); bola2.position.y = 1.62; bola2.scale.setScalar(0.34);
  const c = { tipo: 'cliente', d, s, i, raiz, malla, ojo: bola2, nombre: d.nombre || 'Sin nombre', ruta: [], fase: d.id % 6, gira: (d.id % 9) / 9 - 0.2 }, [x, z] = sitio(s, i);
  if (primero) raiz.position.set(x, 0, z); else { const n = d.marca + '.cruce'; raiz.position.set(nodos[n][0], 0, nodos[n][1]); c.ruta = [...camino(n, s.k), [x, z]]; }
  clientes.set(d.id, c); marcar(c); etiqueta(c, 'cliente'); pulso(c);
}
const pulso = (c) => { c.ojo.visible = c.d.espera > 0; };
function seVa(c) { vivos.remove(c.raiz); c.malla.geometry.dispose(); c.et.remove(); clientes.delete(c.d.id); if (elegido === c) { elegido = null; ficha(); } if (sobre === c) sobre = null; }
function aplicar(m, r, primero) {
  info[m] = r; const estan = new Set(r.clientes.map((d) => d.id));
  for (const c of [...clientes.values()]) if (c.d.marca === m && !estan.has(c.d.id)) seVa(c);
  for (const d of r.clientes) {
    const c = clientes.get(d.id); if (!c) { llega(d, primero); continue; }
    const antes = c.d; c.d = d; c.nombre = c.et.textContent = d.nombre || 'Sin nombre'; pulso(c);
    if (antes.sala === d.sala) continue;
    const s = salaDe(m, d.sala), de = c.ruta.length ? cerca(c.raiz.position.x, c.raiz.position.z) : c.s.k; c.s = null; c.i = libre(s); c.s = s; c.ruta = [...camino(de, s.k), sitio(s, c.i)];
    c.malla.geometry.dispose(); c.malla.geometry = persona(d.id, poseDe(d.sala), { largo: /a$/i.test(String(d.nombre).trim().split(' ')[0]) });
    if (d.sala === 'fiesta') c.festeja = true;
    aviso(c.nombre + ' pasó a «' + s.n + '»');
    const a = equipo.find((e) => e.u === d.asignado); if (a && a.g && !a.vivo && !sala.dentro() && !a.g.ruta.length && a.g.en === a.g.nodo) visitar(a.g, c);
  }
  pintar();
}

/* ---------- pantalla ---------- */
// Con una sola marca el edificio es más chico: todo se acerca en la misma proporción.
const K = (DER - IZQ + 29.4) / 83.8, MEDIO = (DER + IZQ) / 2, carteles = [];
const cartel = (x, z, clase, ir, y = 0) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'cartel ' + clase; b.hidden = clase === 'sala'; b.onclick = ir; $('capas').append(b); const k = { b, x, y, z }; carteles.push(k); return k; };
for (const s of SALAS) s.cartel = cartel(s.x, s.id === 'jardin' ? s.z + 1.9 : s.z + (s.f ? -1.7 : 2.7), 'sala', () => enfocar(s.x, s.z, 3.4 * K));
for (const [u, d] of Object.entries(DESPACHOS)) { const k = cartel(d.x - 2.6, d.z + 0.2, 'jefe', () => enfocar(d.x, d.z, 2.8 * K)); k.b.innerHTML = `<span>${d.cargo === 'UX' ? 'Estudio UX' : d.cargo}</span>`; }
for (const [m, a] of Object.entries(ALAS)) { const k = cartel(a.s > 0 ? 11.5 : -16.6, -11.9, 'ala', () => vista(m), 5); k.b.textContent = a.n; }
{ const k = cartel(-2.4, 23.4, 'jefe', () => enfocar(SALA.x, SALA.z, 2.8 * K)); k.b.innerHTML = '<span>Sala de reuniones</span>'; }
function pintar() {
  for (const s of SALAS) if (info[s.marca]) { const n = info[s.marca].total[s.id]; s.cartel.b.hidden = false; s.cartel.b.innerHTML = `<i style="background:${s.piso}"></i><span>${s.n}</span> <b>${n.toLocaleString('es-VE')}</b>`; }
  $('hora').textContent = 'Al día · ' + new Date().toLocaleTimeString('es-VE', { hour: 'numeric', minute: '2-digit' });
  if (elegido) ficha();
}
function ficha() {
  const m = elegido; $('ficha').hidden = !m; document.body.classList.toggle('conficha', !!m); if (!m) return;
  let filas, sub;
  if (m.tipo === 'cliente') {
    const d = m.d; sub = ALAS[d.marca].n + ' · ' + REDES[d.tipo];
    filas = [['Etapa', d.etapa], ['Lo atiende', NOMBRES[d.asignado] || (d.asignado ? d.asignado : 'Nadie todavía')], ...(d.valor ? [['Pedido', dinero(d.valor)]] : []), ['Último mensaje', hace(d.ultimo)], ...(d.espera ? [['Espera respuesta', hace(d.espera).replace('hace ', '')]] : [])];
  } else if (m.prestado) { sub = m.invitado ? 'Invitado a la reunión' : 'Del equipo'; filas = [['Micrófono', m.vivo && m.vivo.mic ? 'Encendido' : 'Apagado']];
  } else {
    const b = m.b, g = Object.values(info).reduce((r, x) => { const y = x.gente[m.u]; return y ? { chats: r.chats + y.chats, esperan: r.esperan + y.esperan, cobrar: r.cobrar + y.cobrar } : r; }, { chats: 0, esperan: 0, cobrar: 0 });
    sub = m.marca ? m.lugar + ' · ' + ALAS[m.marca].n : DESPACHOS[m.u].cargo === 'UX' ? 'Área de UX' : DESPACHOS[m.u].cargo;
    filas = [...(b && b.tiene ? [['GangaBeast', b.n], ['Especie', GBM[b.m]], ['Forma', GBF[b.ev]]] : [['GangaBeast', 'Todavía no eligió']]), ...(b && b.meta && b.meta.pct != null ? [['Meta del mes', Math.round(b.meta.pct * 100) + '%']] : []), ...(g.chats ? [['Chats abiertos', g.chats.toLocaleString('es-VE')], ['Esperan respuesta', g.esperan]] : []), ...(g.cobrar ? [['Por cobrar', dinero(g.cobrar)]] : [])];
  }
  $('f-nombre').textContent = m.nombre; $('f-sub').textContent = sub;
  $('f-datos').replaceChildren(...filas.flatMap(([a, b]) => { const x = document.createElement('dt'), y = document.createElement('dd'); x.textContent = a; y.textContent = b; return [x, y]; }));
  $('f-texto').hidden = m.tipo !== 'cliente' || !m.d.ultimo_texto; $('f-texto').textContent = m.tipo === 'cliente' ? m.d.ultimo_texto : '';
  $('f-chat').hidden = m.tipo !== 'cliente';
}
function aviso(t) { const a = $('aviso'); a.textContent = t; a.classList.add('ve'); clearTimeout(aviso.r); aviso.r = setTimeout(() => a.classList.remove('ve'), 4200); }
$('f-cerrar').onclick = () => { elegido = null; ficha(); };
const hub = () => { let w = window; while (w !== w.parent) { w = w.parent; if (w.hubChat) return w.hubChat; } };
$('f-chat').onclick = () => { const f = hub(); if (f) f(elegido.d.marca, elegido.d.id); else aviso('Ábrelo desde Somos Aurita.'); };
addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; if (elegido) $('f-cerrar').click(); else if (marco && grande) agrandar(false); });

/* ---------- cámara y luz ---------- */
const lienzo = $('lienzo'), rnd = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true, powerPreference: 'high-performance' });
rnd.setPixelRatio(Math.min(devicePixelRatio, chico ? 1.6 : 2)); rnd.shadowMap.enabled = true; rnd.shadowMap.type = THREE.PCFSoftShadowMap;
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 260), ctl = new OrbitControls(cam, lienzo), C0 = [MEDIO + 1.3, 2.5];
cam.position.set(C0[0] + 50, 55, C0[1] + 50); ctl.target.set(C0[0], 0, C0[1]);
Object.assign(ctl, { enableDamping: true, screenSpacePanning: false, enableRotate: false, minZoom: 0.8, maxZoom: 7 * K, zoomToCursor: true, mouseButtons: { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }, touches: { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN } });
escena.add(new THREE.HemisphereLight('#fffaf0', '#c9b79c', 1.9));
const sol = new THREE.DirectionalLight('#fff0dc', 2.4); sol.position.set(-18, 36, 22); sol.castShadow = true; sol.shadow.mapSize.setScalar(chico ? 2048 : 4096); Object.assign(sol.shadow.camera, { left: -32, right: 32, top: 24, bottom: -30, near: 1, far: 100 }); sol.shadow.normalBias = 0.05; escena.add(sol);
// Dentro del panel la rueda baja la página. En el celular el dedo mueve el mapa y dos dedos lo acercan (orden de Juan Pablo, 24-dic-2026); la página se baja por fuera.
const marco = window.frameElement && window.frameElement.dataset.oficina ? window.frameElement : null; let grande = !marco;
// Pantalla grande: también cubre la barra y el menú de Somos Aurita, y donde se puede, la barra del navegador.
function hubGrande(si) {
  let w = window, f = null; while (w !== w.parent) { f = w.frameElement; w = w.parent; if (w.hubGrande) { w.hubGrande(f, si); break; } }
  const d = w.document; if (!chico) return;
  if (si && d.documentElement.requestFullscreen) { d.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => { d.onfullscreenchange = () => { if (d.fullscreenElement) return; d.onfullscreenchange = null; if (grande) agrandar(false); }; }).catch(() => {}); }
  else if (!si && d.fullscreenElement) { d.onfullscreenchange = null; d.exitFullscreen().catch(() => {}); }
}
function agrandar(si) {
  const cambia = si !== grande;
  grande = si; ctl.enableZoom = si || matchMedia('(pointer:coarse)').matches;
  if (!marco) return; const k = marco.parentNode; if (si) { k.dataset.antes = k.style.cssText; k.style.cssText += ';position:fixed;inset:0;height:auto;z-index:2147483000;border-radius:0'; } else if (k.dataset.antes != null) k.style.cssText = k.dataset.antes;
  $('grande').textContent = chico ? (si ? 'Quitar pantalla grande' : 'Pantalla grande') : si ? 'Cerrar' : 'Ver en grande';
  document.body.classList.toggle('grande', si && !!marco); if (cambia) hubGrande(si);
}
$('grande').hidden = !marco; document.body.classList.toggle('dentro', !!marco); $('grande').onclick = () => agrandar(!grande); if (marco) { grande = false; agrandar(false); }
for (const [id, q] of [['mas', 1.5], ['menos', 1 / 1.5]]) $(id).onclick = () => enfocar(ctl.target.x, ctl.target.z, Math.max(ctl.minZoom, Math.min(ctl.maxZoom, cam.zoom * q)));
const C1 = SOLO_SALA ? [SALA.x, SALA.z, chico ? 1.5 : 2.1] : marco ? [C0[0] - 1.8, C0[1] - 1.8, 0.9] : [...C0, 1]; if (marco || SOLO_SALA) { ctl.target.set(C1[0], 0, C1[1]); cam.position.set(C1[0] + 50, 55, C1[1] + 50); cam.zoom = C1[2]; }
let foco = null; const enfocar = (x, z, zoom) => { foco = { x, z, zoom }; };
const vistas = { todo: C1, aura: [-16, 1.5, 1.75], italiana: [16, 1.5, 1.75], jefatura: [0, 0.8, 2 * K] };
for (const b of document.querySelectorAll('#vistas button')) b.hidden = b.dataset.v in { aura: 1, italiana: 1 } && !(b.dataset.v in ALAS && Object.keys(ALAS).length > 1);
function vista(k) { const [x, z, q] = vistas[k]; enfocar(x, z, chico && k !== 'todo' ? q * 1.25 : q); document.querySelectorAll('#vistas button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === k)); }
document.querySelectorAll('#vistas button').forEach((b) => { b.onclick = () => vista(b.dataset.v); });
function medir() { const w = lienzo.clientWidth, h = lienzo.clientHeight; if (!w || !h) return; const a = w / h, alto = Math.max(Math.max(42 * K, 33), 63 * K / a); rnd.setSize(w, h, false); Object.assign(cam, { left: -alto * a / 2, right: alto * a / 2, top: alto / 2, bottom: -alto / 2 }); cam.updateProjectionMatrix(); }
new ResizeObserver(medir).observe(lienzo); medir();
const rayo = new THREE.Raycaster(), pt = new THREE.Vector2(); let baja = null;
const tocar = (e) => { const r = lienzo.getBoundingClientRect(); pt.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); rayo.setFromCamera(pt, cam); const l = rayo.intersectObjects(vivos.children, true); for (const h of l) { const m = h.object.userData.m; if (h.object.isSprite && m.f) { const d = m.f.x.getImageData(h.uv.x * VW, (1 - h.uv.y) * VH, 1, 1).data; if (d[3] < 40) continue; } return m; } return null; };
let dedos = 0; // 1 si hubo dos dedos: acercar el mapa no es tocar
lienzo.addEventListener('pointerdown', (e) => { dedos = e.isPrimary ? 0 : 1; if (e.isPrimary) baja = [e.clientX, e.clientY]; foco = null; });
let ultimo = 0; lienzo.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'touch' || e.timeStamp - ultimo < 60) return; ultimo = e.timeStamp; sobre = tocar(e); lienzo.style.cursor = sobre ? 'pointer' : 'grab'; });
lienzo.addEventListener('pointerup', (e) => { if (baja && Math.hypot(e.clientX - baja[0], e.clientY - baja[1]) < (e.pointerType === 'touch' ? 18 : 7) && !dedos) { const m = tocar(e); if (sala.dentro() && camina(m)) return; if (!m && !elegido && !sala.dentro()) aviso(sala.porque()); elegido = m; ficha(); } });
// Dentro de la oficina, tocar es ir: al piso, o al lado de la persona tocada. En el celular la ficha sale solo si ya estás a su lado, para que no tape.
function camina(m) {
  const yo = sala.mio(); if (m === yo) return true; const p = yo.raiz.position; let x, z;
  if (m) { const q = m.raiz.position, d = Math.hypot(q.x - p.x, q.z - p.z); if (d < 2.4) return false; x = q.x + (p.x - q.x) / d * 1.4; z = q.z + (p.z - q.z) / d * 1.4; }
  else { if (!rayo.ray.intersectPlane(suelo, meta)) return true; x = meta.x; z = meta.z; }
  if (sala.ir(x, z)) { const [dx, dz] = yo.ruta[yo.ruta.length - 1] || [x, z]; destello.position.set(dx, 0.09, dz); destello.t = 1; }
  if (m && !chico) return false; if (elegido) { elegido = null; ficha(); } return true;
}
const suelo = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), meta = new THREE.Vector3(), destello = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.32, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#1c1a18', transparent: true })); destello.t = 0; escena.add(destello);
// Hasta dónde se oye tu voz cuando estás en un lugar abierto.
const alcance = new THREE.Mesh(new THREE.RingGeometry(LEJOS - 0.12, LEJOS, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#c2512f', transparent: true, opacity: 0.5, depthWrite: false })); alcance.position.y = 0.07; alcance.visible = false; escena.add(alcance);
const anillo = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.68, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#1c1a18' })); escena.add(anillo);

/* ---------- vida ---------- */
let reloj = 0, turno = 2, papel = [];
function andar(m, dt, vel) {
  const q = m.raiz.position; if (!m.ruta.length) return false;
  const [x, z] = m.ruta[0], dx = x - q.x, dz = z - q.z, d = Math.hypot(dx, dz), v = dt * vel;
  if (d <= v) { q.x = x; q.z = z; m.ruta.shift(); } else { q.x += dx / d * v; q.z += dz / d * v; m.dx = dx; m.dz = dz; }
  return true;
}
function visitar(g, c) { const p = c.ruta.length ? c.ruta[c.ruta.length - 1] : [c.raiz.position.x, c.raiz.position.z]; g.con = c; g.ruta = [...deja(g), ...camino(g.en, c.s.k), [p[0] + 0.85, p[1] + 0.2]]; g.en = c.s.k; g.hasta = 0; }
function pasear(g, nodo) { g.ruta = [...deja(g), ...camino(g.en, nodo)]; g.en = nodo; g.con = null; g.hasta = 0; }
function simular(dt) {
  reloj += dt;
  for (const c of clientes.values()) {
    const anda = andar(c, dt, 4.2), t = c.d.sala, m = c.malla;
    if (anda) { c.gira = Math.atan2(c.dx || 0, c.dz || 1); if (!RM) { const s = Math.sin(reloj * 11 + c.fase); m.rotation.z = s * 0.1; m.position.y = Math.abs(s) * 0.07; } if (!c.ruta.length) { m.rotation.z = m.position.y = 0; c.gira = (c.d.id % 9) / 9 - 0.2; if (c.festeja) { c.festeja = false; if (!RM) confeti(c.raiz.position); } } }
    else if (t === 'fiesta' && !RM) { const s = Math.sin(reloj * 6 + c.fase); m.position.y = Math.abs(s) * 0.12; m.rotation.z = s * 0.08; }
    let g = c.gira - c.raiz.rotation.y; g = Math.atan2(Math.sin(g), Math.cos(g)); c.raiz.rotation.y += g * Math.min(1, dt * 10);
  }
  const tecla = sala.simular(dt), conmigo = sala.dentro();
  for (const e of equipo) {
    const g = e.g; if (!g) continue;
    if (g.f) g.f.sp.material.opacity = conmigo && !g.vivo ? 0.45 : 1;
    if (g.vivo) {
      const yo = g === sala.mio(), q = g.raiz.position, falta = yo ? 0 : Math.hypot(g.vivo.x - q.x, g.vivo.z - q.z); if (falta > 8) { q.x = g.vivo.x; q.z = g.vivo.z; g.ruta = []; }
      const anda = andar(g, dt, yo ? 3.8 : Math.max(3.8, falta * 3)) || (yo && tecla); if (yo && anda) seguir();
      if (g.f) { g.f.E.anda = anda ? 1 : 0; const l = (g.dx || 0) - (g.dz || 0); if (anda && Math.abs(l) > 0.0001) g.f.E.mg = l > 0 ? 1 : -1; if (g.f.E.mg) g.f.E.mira += (g.f.E.mg - g.f.E.mira) * Math.min(1, dt * 10); }
      else if (g.malla) { const s = Math.sin(reloj * 11); g.malla.position.y = anda && !RM ? Math.abs(s) * 0.07 : 0; g.malla.rotation.z = anda && !RM ? s * 0.1 : 0; if (anda) { let r = Math.atan2(g.dx || 0, g.dz || 1) - g.raiz.rotation.y; r = Math.atan2(Math.sin(r), Math.cos(r)); g.raiz.rotation.y += r * Math.min(1, dt * 10); } }
      continue;
    }
    if (conmigo && g.en !== g.nodo && !g.ruta.length) g.hasta = 0.001;
    const antes = g.ruta.length; if (andar(g, dt, 3.8)) { g.f.E.anda = 1; const l = (g.dx || 0) - (g.dz || 0); if (Math.abs(l) > 0.05) g.f.E.mg = l > 0 ? 1 : -1; } else g.f.E.anda = 0;
    if (antes && !g.ruta.length) { if (g.vuelve) g.vuelve = false; else g.hasta = reloj + 4; }
    if (g.f.E.mg) g.f.E.mira += (g.f.E.mg - g.f.E.mira) * Math.min(1, dt * 10);
    if (g.hasta && reloj > g.hasta) { g.hasta = 0; g.con = null; g.vuelve = true; g.ruta = [...camino(g.en, g.nodo), g.sale, g.casa]; g.en = g.nodo; }
  }
  if ((turno -= dt) < 0) { turno = 2.6; decidir(); }
  papel = papel.filter((m) => { m.v.y -= 9 * dt; m.position.addScaledVector(m.v, dt); m.rotation.x += dt * 7; m.rotation.y += dt * 5; if (m.position.y > 0.05) return true; escena.remove(m); m.material.dispose(); return false; });
}
// Cada GangaBeast sale a ver a los clientes de su dueño; primero a los que esperan respuesta. Los de la jefatura pasan por las oficinas.
function decidir() {
  if (sala.dentro()) return; // con gente de verdad caminando, los que no están esperan en su escritorio
  const quietos = equipo.filter((e) => e.g && !e.vivo && !e.g.ruta.length && e.g.en === e.g.nodo && !e.g.hasta); if (!quietos.length || equipo.filter((e) => e.g && e.g.en !== e.g.nodo).length > 4) return;
  const e = quietos[Math.floor(Math.random() * quietos.length)], g = e.g;
  if (!e.marca) { const todos = e.u === 'juanpablo' ? ['misael', 'miller', 'aura.sala', 'italiana.sala', 'aura.cruce', 'italiana.cruce'] : e.u === 'misael' ? ['aura.sala', 'italiana.sala', 'p.raul', 'p.lucia', 'ux'] : ['ux', 'misael']; const van = todos.filter((n) => nodos[n]); return pasear(g, van[Math.floor(Math.random() * van.length)]); }
  const suyos = [...clientes.values()].filter((c) => c.d.asignado === e.u && !c.ruta.length), l = suyos.filter((c) => c.d.espera > 0), x = l.length ? l : suyos;
  if (x.length) visitar(g, x[Math.floor(Math.random() * x.length)]); else if (Math.random() < 0.3) pasear(g, 'misael');
}
const conG = new THREE.PlaneGeometry(0.14, 0.2);
function confeti(o) { for (let i = 0; i < 40; i++) { const m = new THREE.Mesh(conG, new THREE.MeshBasicMaterial({ color: ['#e7a7b0', '#f1c98b', '#9cc3d9', '#b9a3d6', '#d98f68'][i % 5], side: 2 })); m.position.set(o.x, 1.6, o.z); m.v = new THREE.Vector3(Math.random() * 4 - 2, 4 + Math.random() * 3, Math.random() * 4 - 2); escena.add(m); papel.push(m); } }

const v = new THREE.Vector3(), cola = new THREE.Clock(); let vez = 0;
const ubicar = (el, x, y, z) => { v.set(x, y, z).project(cam); const ve = Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.15; el.style.visibility = ve ? '' : 'hidden'; if (ve) el.style.transform = `translate(-50%,-100%) translate(${((v.x + 1) / 2 * lienzo.clientWidth).toFixed(1)}px,${((1 - v.y) / 2 * lienzo.clientHeight).toFixed(1)}px)`; };
function cuadro(ahora) {
  requestAnimationFrame(cuadro); const dt = Math.min(cola.getDelta(), 0.05); if (!lienzo.clientWidth) return; simular(dt);
  if (foco) { const k = 1 - Math.exp(-dt * 6), dx = (foco.x - ctl.target.x) * k, dz = (foco.z - ctl.target.z) * k; ctl.target.x += dx; ctl.target.z += dz; cam.position.x += dx; cam.position.z += dz; cam.zoom += (foco.zoom - cam.zoom) * k; cam.updateProjectionMatrix(); if (Math.abs(dx) + Math.abs(dz) + Math.abs(foco.zoom - cam.zoom) < 0.004) foco = null; }
  const tx = Math.max(IZQ, Math.min(DER, ctl.target.x)), tz = Math.max(-11, Math.min(21, ctl.target.z)); cam.position.x += tx - ctl.target.x; cam.position.z += tz - ctl.target.z; ctl.target.x = tx; ctl.target.z = tz; ctl.update();
  vez++; equipo.forEach((e, i) => { if (e.g && e.g.f && (e.g.f.nuevo || (vez + i) % (chico ? 4 : 2) === 0)) dibujar(e.g.f, ahora || performance.now()); });
  anillo.visible = !!elegido; if (elegido) anillo.position.set(elegido.raiz.position.x, 0.08, elegido.raiz.position.z);
  { const m = sala.mio(); alcance.visible = !!m && !zona(m.raiz.position.x, m.raiz.position.z); if (m) { alcance.position.x = m.raiz.position.x; alcance.position.z = m.raiz.position.z; } destello.t = Math.max(0, destello.t - dt * 1.6); destello.visible = destello.t > 0; destello.material.opacity = destello.t; destello.scale.setScalar(2 - destello.t); }
  rnd.render(escena, cam);
  const px = lienzo.clientHeight * cam.zoom / (cam.top - cam.bottom); document.body.classList.toggle('lejos', px < 24); document.body.classList.toggle('minimo', px < 10);
  for (const k of carteles) ubicar(k.b, k.x, k.y, k.z);
  for (const e of equipo) { const m = e.g || e; ubicar(m.et, m.raiz.position.x, m.f ? (m.b.ev === 1 ? 3.15 : 2.65) : 2.2, m.raiz.position.z); }
  for (const c of clientes.values()) { const ve = c === sobre || c === elegido || px > 62; c.et.hidden = !ve; if (ve) ubicar(c.et, c.raiz.position.x, 1.95, c.raiz.position.z); }
}

/* ---------- arranque y puesta al día ---------- */
let visto = 0, pedido = 0, ocupado = false; const CADA = JEFE ? 45000 : 90000;
async function refrescar(primero) {
  if (ocupado) return; ocupado = true;
  try {
    const l = await datos.conClientes(); $('esperan').parentNode.hidden = !l.length;
    // Quien no atiende chats ve la oficina y a sus compañeros, sin clientes.
    if (!l.length) { $('hora').textContent = 'Tu equipo'; $('error').hidden = true; return true; }
    const n = await datos.cambio();
    if (primero || (n !== visto && Date.now() - pedido > CADA)) { const r = await Promise.all(l.map((m) => datos.marca(m, CUPO))); l.forEach((m, i) => aplicar(m, r[i], primero)); visto = n; pedido = Date.now(); const u = await datos.urgente(); $('esperan').textContent = u.esperan.toLocaleString('es-VE'); }
    else pintar();
    $('error').hidden = true; return true;
  } catch (e) { $('error').textContent = e.message || 'No se pudo cargar.'; $('error').hidden = false; }
  finally { ocupado = false; $('cargando').hidden = true; }
}
// La cámara acompaña a tu GangaBeast mientras camina, sin cambiar lo cerca que estás.
let cerquita = 0;
function seguir(entra) { const m = sala.mio(); if (!m) return; if (SOLO_SALA) { if (entra) vista('todo'); return; } if (entra) cerquita = Math.max(cam.zoom, Math.min(ctl.maxZoom, (chico ? 3.4 : 2.6) * K)); const p = m.raiz.position; enfocar(p.x, p.z, entra ? cerquita : foco ? foco.zoom : cam.zoom); }
let B0 = {};
sala = juntos({
  entra: () => { if (chico && marco && !grande) agrandar(true); },
  buscar: (u) => u && equipo.find((m) => m.u === u), crear, quitar, volver, seguir, aviso, visible: () => !!lienzo.clientWidth && !document.hidden, dejar: () => { destello.t = 0; if (!SOLO_SALA) vista('todo'); },
  llave: datos.sesion, miBicho: () => { const b = B0[YO]; return b && b.tiene ? { m: b.m, ev: b.ev, w: b.w } : null; },
});
cuadro();
if (INVITADO) { document.body.classList.add('visita'); $('cargando').hidden = true; vista('todo'); sala.abrir(); }
else datos.bichos().catch((e) => { console.warn(e); return {}; }).then((B) => { B0 = B; ponerEquipo(B); sala.abrir(); });
let listo = false; const empezar = async () => { if (await refrescar(!listo)) listo = true; };
if (!INVITADO) empezar(); setInterval(() => { if (INVITADO) return; if (!document.hidden && lienzo.clientWidth) empezar(); }, 20000);
if (chico && !INVITADO) { const d = DESPACHOS[YO], m = Object.keys(ALAS).find((k) => ALAS[k].equipo.includes(YO)); if (m) enfocar(puesto(m, ALAS[m].equipo.indexOf(YO)), -7, 2.6 * K); else vista('jefatura'); }
if (datos.PRUEBA) window.__oficina = { clientes, equipo, simular, cam, vista, info: () => rnd.info.render, elegir: (m) => { elegido = m; ficha(); }, refrescar: () => { pedido = 0; return refrescar(); } };
