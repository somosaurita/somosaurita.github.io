// La oficina en vivo: quién está, cómo camina cada quien, la voz por cercanía y las reuniones con invitados.
import { YO, COMO, PRUEBA, INVITADO, MIAS } from './yo.js';
import { SILLAS } from './plano.js';
import { zona, volumen } from './zonas.js';
import { ruta, pisable } from './suelo.js';
import { conectar } from './vivo.js';
import { crearVoz } from './voz.js';

const CHICO = innerWidth < 760, $ = (id) => document.getElementById(id), LUGAR = { misael: 'La oficina de Misael', juanpablo: 'El estudio de UX', miller: 'La oficina de Miller', reunion: 'La sala de reuniones' };
const lista = (l) => (l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + (/^h?i/i.test(l[l.length - 1]) ? ' e ' : ' y ') + l[l.length - 1]);
const TECLAS = { ArrowUp: [-1, -1], KeyW: [-1, -1], ArrowDown: [1, 1], KeyS: [1, 1], ArrowLeft: [-1, 1], KeyA: [-1, 1], ArrowRight: [1, -1], KeyD: [1, -1] };

/** e: lo que presta la pantalla { buscar, crear, quitar, volver, seguir, aviso, visible, llave, miBicho } */
export function juntos(e) {
  const gente = new Map(), tocan = new Map(), teclas = new Set();
  let cerrada = '', linea = null, voz = null, yo = null, dentro = false, jefe = false, mio = null, enviado = '', nombre = '', abriendo = false, pases = 0;
  const api = { porque: () => cerrada || (COMO ? 'Estás viendo como otra persona: aquí solo se mira.' : voz ? 'Toca «Entrar a la oficina» para caminar' : 'Conectando la oficina…'), dentro: () => dentro, mio: () => mio, ir, simular, abrir, zona: () => (mio ? zona(mio.raiz.position.x, mio.raiz.position.z) : '') };
  const pos = (m) => ({ x: m.raiz.position.x, z: m.raiz.position.z });

  /* ---------- quién está ---------- */
  function alta(p) {
    if (dentro && p.u && p.u === YO) return; // soy yo, saliendo del otro aparato
    baja(p.id); const m = e.buscar(p.u) || e.crear(p);
    m.vivo = { id: p.id, x: p.x, z: p.z, mic: p.mic, habla: false }; m.ruta = []; m.raiz.position.set(p.x, 0, p.z); gente.set(p.id, m); marca(m);
  }
  function baja(id) { const m = gente.get(id); if (!m) return; gente.delete(id); m.vivo = null; marca(m); if (m.prestado) e.quitar(m); else e.volver(m); }
  function poner(l) { for (const id of [...gente.keys()]) if (!l.some((p) => p.id === id)) baja(id); l.forEach(alta); }
  function marca(m) { const v = m.vivo, c = m.et.classList; c.toggle('vivo', !!v); c.toggle('mic', !!(v && v.mic)); c.toggle('habla', !!(v && v.mic && v.habla)); }

  /* ---------- mensajes ---------- */
  const oye = {
    yo(m) {
      yo = m.id; jefe = !!m.jefe; pases = m.pases || 0; tocan.clear();
      if (voz) voz.renovar(yo, m.hielo); else voz = crearVoz({ yo, hielo: m.hielo, enviar: (a, d) => linea.di({ t: 'senal', a, d }), alHablar: (on) => { if (mio) { mio.vivo.habla = on; marca(mio); } linea.di({ t: 'habla', on }); }, alEstado: pinta });
      $('juntos').hidden = false;
      if (INVITADO) { $('invitado').hidden = true; poner(m.gente); mio = e.crear({ u: '', nombre, id: yo, invitado: true, tu: true }); asiento(m.x, m.z); }
      else { poner(m.gente); if (dentro) entrar(); }
      pinta();
    },
    dentro(m) { poner(m.gente); if (voz.encendido()) linea.di({ t: 'mic', on: true }); pinta(); },
    entra(m) { alta(m.p); if (dentro && !m.p.invitado) e.aviso(m.p.nombre + ' está en la oficina'); pinta(); },
    sale(m) { baja(m.id); pinta(); },
    ir(m) { const p = gente.get(m.id); if (p) { p.vivo.x = m.x; p.vivo.z = m.z; p.ruta = [[m.x, m.z]]; } },
    mic(m) { const p = gente.get(m.id); if (p) { p.vivo.mic = m.on; p.vivo.habla = false; marca(p); } },
    habla(m) { const p = gente.get(m.id); if (p) { p.vivo.habla = m.on; marca(p); } },
    senal(m) { if (dentro) voz.senal(m.de, m.d); },
    otra() { irse(); e.aviso('Entraste a la oficina desde otro lugar. Aquí saliste.'); },
    toca(m) { tocan.set(m.id, m.nombre); if (!voz) return; timbre(); pinta(); },
    sefue(m) { tocan.delete(m.id); pinta(); },
    pase(m) { pases++; const l = location.origin + '/oficina/' + '#reunion=' + m.codigo; $('enlace').value = l; $('invitar').hidden = false; $('i-copiar').textContent = 'Copiar enlace'; $('i-cerrar').hidden = false; $('enlace').focus(); $('enlace').select(); },
    sinpases() { pases = 0; $('invitar').hidden = true; e.aviso('Reunión cerrada. El enlace ya no sirve.'); pinta(); },
    espera() { portada('Le avisamos al equipo que llegaste. Espera un momento, por favor.', false); },
    adios(m) { irse(); portada(m.texto, false); },
    no(m) { if (INVITADO) portada({ pase: 'Este enlace ya venció. Pídele uno nuevo a quien te invitó.', llena: 'La sala está llena en este momento. Intenta más tarde.', nombre: 'Escribe tu nombre para entrar.' }[m.motivo] || 'No se pudo entrar.', m.motivo !== 'pase'); else { cerrada = m.motivo === 'prueba' ? 'Caminar y hablar está en prueba. Todavía no está abierto para tu usuario.' : 'Entra de nuevo a Somos Aurita para caminar por la oficina.'; $('juntos').hidden = true; } },
  };
  const recibir = (m) => { if (Object.prototype.hasOwnProperty.call(oye, m.t)) oye[m.t](m); };

  /** El equipo: se conecta al abrir la oficina. Mirar no es entrar: nadie te ve hasta que tocas «Entrar». */
  function abrir() {
    if (INVITADO) { portada('', true); return; }
    if (COMO || linea) return;
    linea = conectar({ hola: async () => ({ llave: await e.llave(), bicho: e.miBicho() }), recibir, alCaer: () => { $('j-estado').textContent = 'Se cortó la conexión. Volviendo…'; } });
  }
  function entrar() {
    for (const [id, m] of [...gente]) if (m.u === YO) { gente.delete(id); if (m.prestado) e.quitar(m); } // estaba desde otro aparato: ahora estoy aquí
    if (!mio) { mio = e.buscar(YO) || e.crear({ u: YO, nombre: '', tu: true }); }
    asiento(mio.raiz.position.x, mio.raiz.position.z); linea.di({ t: 'entrar', x: mio.vivo.x, z: mio.vivo.z, bicho: e.miBicho() });
  }
  function asiento(x, z) {
    dentro = true; const mic = !!(voz && voz.encendido()); if (!mio.vivo) mio.ruta = []; mio.vivo = { id: yo, x, z, mic, habla: false }; mio.raiz.position.set(x, 0, z); enviado = ''; marca(mio);
    e.seguir(true); clearInterval(asiento.r); asiento.r = setInterval(latir, 200); latir();
  }
  function irse() {
    if (!dentro) return; dentro = false; clearInterval(asiento.r); teclas.clear(); voz.actualizar([]); voz.microfono(false); fuera();
    linea.di({ t: 'salir' }); const m = mio; mio = null; m.vivo = null; marca(m); if (m.prestado) e.quitar(m); else e.volver(m); if (INVITADO) poner([]); e.dejar(); pinta();
  }

  /* ---------- caminar ---------- */
  function ir(x, z) { if (!mio) return false; const p = pos(mio), r = ruta([p.x, p.z], [x, z]); if (!r) return false; mio.ruta = r; e.seguir(); return true; }
  addEventListener('keydown', (k) => { if (!dentro || !TECLAS[k.code] || k.ctrlKey || k.metaKey || k.altKey || /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) return; k.preventDefault(); teclas.add(k.code); });
  addEventListener('keyup', (k) => teclas.delete(k.code)); addEventListener('blur', () => teclas.clear());
  function simular(dt) {
    if (!mio || !teclas.size) return false;
    let x = 0, z = 0; for (const t of teclas) { x += TECLAS[t][0]; z += TECLAS[t][1]; } const l = Math.hypot(x, z); if (!l) return false;
    const p = mio.raiz.position, v = dt * 3.8 / l; mio.ruta = []; x *= v; z *= v; mio.dx = x; mio.dz = z;
    if (pisable(p.x + x, p.z + z)) { p.x += x; p.z += z; } else if (pisable(p.x + x, p.z)) p.x += x; else if (pisable(p.x, p.z + z)) p.z += z;
    e.seguir(); return true;
  }
  $('j-sala').onclick = () => { const o = [...gente.values()].map((m) => m.vivo), s = SILLAS.find(([x, z]) => !o.some((v) => Math.hypot(v.x - x, v.z - z) < 1)) || SILLAS[0]; if (!ir(...s)) e.aviso('No se puede llegar desde aquí.'); };

  /* ---------- cinco veces por segundo: contar dónde estoy y ajustar a quién oigo. Sigue aunque la oficina quede detrás ---------- */
  function latir() {
    if (!mio) return; const p = pos(mio), k = p.x.toFixed(2) + ',' + p.z.toFixed(2);
    if (k !== enviado) { enviado = k; mio.vivo.x = p.x; mio.vivo.z = p.z; linea.di({ t: 'ir', x: p.x, z: p.z }); }
    voz.actualizar([...gente].map(([id, m]) => ({ id, vol: Math.round(volumen(p, m.vivo) * 20) / 20 })));
    pinta(); fuera(!e.visible());
  }
  // Si el equipo se va al CRM con la oficina abierta, Somos Aurita le recuerda que lo están oyendo.
  function fuera(tapada) {
    let w = window; while (w !== w.parent) { w = w.parent; if (w.hubVoz) break; } if (!w.hubVoz) return;
    const t = [...tocan][0];
    w.hubVoz(tapada && t ? { texto: t[1] + ' quiere entrar a la reunión', boton: 'Dejar pasar', al: () => admitir(t[0], true) } : tapada && voz && voz.encendido() ? { texto: 'Tu micrófono está encendido', boton: 'Apagar', al: () => microfono(false) } : null);
  }

  /* ---------- voz ---------- */
  async function microfono(si) {
    if (abriendo || !dentro) return; abriendo = true;
    try { await voz.microfono(si); voz.alTerminar(() => microfono(false)); }
    catch (x) { si = false; e.aviso(x.name === 'NotAllowedError' ? 'El navegador no dio permiso para el micrófono. Actívalo en el candado de la dirección.' : x.name === 'NotFoundError' ? 'No encontré ningún micrófono en este aparato.' : 'No se pudo abrir el micrófono.'); }
    abriendo = false; if (!mio) { voz.microfono(false); return; } mio.vivo.mic = si; mio.vivo.habla = false; marca(mio); linea.di({ t: 'mic', on: si }); pinta();
  }
  let ton = null; function timbre() { try { ton = ton || new AudioContext(); [660, 880].forEach((f, i) => { const o = ton.createOscillator(), g = ton.createGain(), t = ton.currentTime + i * 0.18; o.frequency.value = f; g.gain.setValueAtTime(0.08, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3); o.connect(g).connect(ton.destination); o.start(t); o.stop(t + 0.32); }); } catch { /* sin sonido, queda el aviso */ } }

  /* ---------- barra ---------- */
  $('j-entrar').onclick = () => { voz.despertar(); if (INVITADO) return; e.entra(); entrar(); pinta(); };
  $('j-mic').onclick = () => microfono(!voz.encendido());
  $('j-salir').onclick = () => { if (INVITADO) { linea.cerrar(); irse(); portada('Saliste de la reunión.', true); } else irse(); };
  $('j-invitar').onclick = () => linea.di({ t: 'pase' });
  $('i-copiar').onclick = async () => { try { await navigator.clipboard.writeText($('enlace').value); } catch { $('enlace').select(); document.execCommand('copy'); } $('i-copiar').textContent = 'Copiado'; };
  $('i-cerrar').onclick = () => linea.di({ t: 'sinpases' }); $('i-listo').onclick = () => { $('invitar').hidden = true; };
  const admitir = (id, si) => { tocan.delete(id); linea.di({ t: 'admitir', id, si }); pinta(); };
  let dicho = '';
  function pinta() {
    if (!voz) return; const on = voz.encendido();
    $('j-entrar').hidden = dentro; for (const i of ['j-mic', 'j-salir']) $(i).hidden = !dentro; $('j-sala').hidden = !dentro || api.zona() === 'reunion'; $('j-invitar').hidden = !dentro || !jefe;
    $('j-mic').setAttribute('aria-pressed', on); $('j-mic-t').textContent = CHICO ? (on ? 'Encendido' : 'Apagado') : on ? 'Micrófono encendido' : 'Micrófono apagado'; $('j-mic').setAttribute('aria-label', on ? 'Micrófono encendido. Toca para apagarlo' : 'Micrófono apagado. Toca para encenderlo'); $('j-sala').textContent = CHICO ? 'Sala' : 'Ir a la sala'; document.body.classList.toggle('adentro', dentro);
    let t; const otros = [...gente.values()];
    if (!dentro) t = otros.length ? lista(otros.map((m) => m.nombre)) + (otros.length > 1 ? ' están' : ' está') + ' en la oficina' : 'Entra para caminar y hablar con tu equipo';
    else {
      const p = pos(mio), z = zona(p.x, p.z), cerca = otros.filter((m) => volumen(p, m.vivo) > 0), n = lista(cerca.map((m) => m.nombre)), mal = voz.sinLinea().map((id) => gente.get(id)).filter(Boolean);
      t = voz.trabado() ? 'Toca la pantalla para oír a los demás' : mal.length ? 'No se pudo conectar la voz con ' + lista(mal.map((m) => m.nombre)) : cerca.length ? (on ? (cerca.length > 1 ? 'Te oyen ' : 'Te oye ') : 'Estás con ') + n + (z ? ' · privado' : '') : z ? LUGAR[z] + ': solo se oyen los de adentro' : 'Nadie cerca. Acércate a alguien para hablar';
    }
    if (t !== dicho) $('j-estado').textContent = dicho = t;
    const k = JSON.stringify([...tocan]); if (k !== pinta.k) { pinta.k = k; $('tocan').hidden = !tocan.size; $('tocan').replaceChildren(...[...tocan].map(([id, n]) => { const d = document.createElement('div'), s = document.createElement('span'), a = document.createElement('button'), b = document.createElement('button'); s.textContent = n + ' quiere entrar a la reunión'; a.type = b.type = 'button'; a.className = 'si'; a.textContent = 'Dejar pasar'; b.textContent = 'Ahora no'; a.onclick = () => admitir(id, true); b.onclick = () => admitir(id, false); d.append(s, a, b); return d; })); }
  }

  /* ---------- la portada del invitado ---------- */
  function portada(texto, form) { $('juntos').hidden = true; $('invitado').hidden = false; $('v-texto').textContent = texto || 'Escribe tu nombre y te abrimos la sala.'; $('v-form').hidden = !form; if (form) $('v-nombre').focus(); }
  $('v-form').onsubmit = (x) => {
    x.preventDefault(); nombre = $('v-nombre').value.trim().slice(0, 30); if (!nombre) return portada('Escribe tu nombre para entrar.', true);
    if (linea) linea.cerrar(); portada('Conectando…', false);
    linea = conectar({ hola: async () => ({ pase: INVITADO, nombre }), recibir, alCaer: () => { irse(); portada('Se cortó la conexión.', true); } });
  };
  if (PRUEBA) window.__juntos = { api, gente, voz: () => voz, tocan, microfono, dicho: () => dicho, yo: () => yo };
  return api;
}
