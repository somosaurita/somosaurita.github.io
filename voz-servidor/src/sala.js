// Lo que pasa en la oficina en vivo, sin nada propio de Cloudflare para poder probarlo aparte.
// Cada conexión lleva su ficha pegada: { id, u, nombre, marcas, bicho, jefe, invitado, espera, dentro, x, z, mic }
import { volumen, seVen, zona } from '../../oficina/fuente/zonas.js';

const JEFES = ['juanpablo', 'miller', 'misael'], DIA = 86400000, TOPE_INVITADOS = 8;
const hex = (b) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
const huella = async (t) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
const azar = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
const num = (v, a, b) => (Number.isFinite(v) ? Math.max(a, Math.min(b, Math.round(v * 100) / 100)) : null);
const ficha = (ws) => ws.deserializeAttachment() || {};
const decir = (ws, o) => { try { ws.send(JSON.stringify(o)); } catch { /* ya se fue */ } };
const publica = (p) => ({ id: p.id, u: p.u, nombre: p.nombre, bicho: p.bicho, invitado: !!p.invitado, x: p.x, z: p.z, mic: !!p.mic });
const ROPA = ['ca', 'gl', 'cu', 'ma'];
function bichoLimpio(b) {
  if (!b || !Number.isInteger(b.m) || !Number.isInteger(b.ev) || b.m < 0 || b.m > 19 || b.ev < 0 || b.ev > 11) return null;
  const w = {}; for (const k of ROPA) if (typeof (b.w || {})[k] === 'string' && /^[a-z]{1,16}$/.test(b.w[k])) w[k] = b.w[k];
  return { m: b.m, ev: b.ev, w };
}

export class Sala {
  constructor(o) { Object.assign(this, o); }
  gente() { return this.todos().map((ws) => [ws, ficha(ws)]); }

  async llega(ws, crudo) {
    if (typeof crudo !== 'string' || crudo.length > 24000) return;
    let m; try { m = JSON.parse(crudo); } catch { return; } if (!m || typeof m !== 'object') return;
    const p = ficha(ws);
    if (m.t === 'hola') return p.id ? undefined : m.pase ? this.invitado(ws, m) : this.equipo(ws, m);
    if (!p.id) return;
    if (m.t === 'ir') return this.mover(ws, p, m);
    if (m.t === 'senal') return this.senal(p, m);
    if (m.t === 'mic') { if (p.dentro) { p.mic = !!m.on; this.guardar(ws, p); this.contar(p, { t: 'mic', id: p.id, on: p.mic }); } return; }
    if (m.t === 'habla') { if (p.dentro && p.mic) this.contar(p, { t: 'habla', id: p.id, on: !!m.on }); return; }
    if (p.invitado) return; // lo que sigue es solo del equipo
    if (m.t === 'entrar') return this.entrar(ws, p, m);
    if (m.t === 'salir') { this.fuera(ws, p); return; }
    if (!p.jefe) return;
    if (m.t === 'pase') { const c = azar(16); this.pases.crear(await huella(c), p.u, Date.now() + DIA); return decir(ws, { t: 'pase', codigo: c, vence: Date.now() + DIA }); }
    if (m.t === 'sinpases') { this.pases.borrar(); for (const [w, q] of this.gente()) if (q.invitado) this.echar(w, q, 'La reunión terminó.'); return decir(ws, { t: 'sinpases' }); }
    if (m.t === 'admitir') { const [w, q] = this.gente().find(([, x]) => x.id === m.id && x.espera) || []; if (w) { if (m.si) this.pasar(w, q); else this.echar(w, q, 'Ahora no te pueden atender. Pídele otro enlace a quien te invitó.'); } return; }
    if (m.t === 'sacar') { const [w, q] = this.gente().find(([, x]) => x.id === m.id && x.invitado) || []; if (w) this.echar(w, q, 'Saliste de la reunión.'); }
  }

  guardar(ws, p) { ws.serializeAttachment(p); }
  /** Le cuenta algo a quienes ven a esta persona. */
  contar(p, o) { for (const [w, q] of this.gente()) if (q.id && q.id !== p.id && !q.espera && this.ve(q, p)) decir(w, o); }
  /** Quien mira desde afuera ve a los de su marca; a un invitado, todo el equipo sabe que está en la sala. */
  ve(q, p) {
    if (!p.dentro) return false;
    if (q.invitado) return q.dentro && seVen(q, p);
    return p.invitado ? true : q.marcas.some((x) => p.marcas.includes(x));
  }

  async equipo(ws, m) {
    if (typeof m.llave !== 'string' || !/^[0-9a-f]{32,128}$/.test(m.llave)) return decir(ws, { t: 'no', motivo: 'sesion' });
    const y = await this.quien(m.llave);
    if (!y) return decir(ws, { t: 'no', motivo: 'sesion' });
    if (this.prueba.length && !this.prueba.includes(y.usuario)) return decir(ws, { t: 'no', motivo: 'prueba' });
    const p = { desde: ficha(ws).desde, id: azar(6), u: y.usuario, nombre: y.nombre, marcas: y.marcas, bicho: bichoLimpio(m.bicho), jefe: JEFES.includes(y.usuario), dentro: false, x: 0, z: 0, mic: false };
    this.guardar(ws, p);
    decir(ws, { t: 'yo', id: p.id, jefe: p.jefe, hielo: await this.hielo(), gente: this.visibles(p), pases: p.jefe ? this.pases.hay() : 0 });
    if (p.jefe) for (const [, q] of this.gente()) if (q.espera) decir(ws, { t: 'toca', id: q.id, nombre: q.nombre });
  }
  visibles(p) { return this.gente().filter(([, q]) => q.id && q.id !== p.id && this.ve(p, q)).map(([, q]) => publica(q)); }

  entrar(ws, p, m) {
    const x = num(m.x, -30, 30), z = num(m.z, -13, 25); if (x === null || z === null) return;
    // Una persona, un solo lugar: si entra desde otro aparato, el anterior sale.
    for (const [w, q] of this.gente()) if (q.u === p.u && q.id !== p.id && q.dentro) { this.fuera(w, q); decir(w, { t: 'otra' }); }
    Object.assign(p, { dentro: true, x, z, mic: false, bicho: bichoLimpio(m.bicho) || p.bicho }); this.guardar(ws, p);
    decir(ws, { t: 'dentro', gente: this.visibles(p) });
    this.contar(p, { t: 'entra', p: publica(p) });
  }
  fuera(ws, p) { if (!p.dentro) return; this.contar(p, { t: 'sale', id: p.id }); p.dentro = false; p.mic = false; this.guardar(ws, p); }
  sale(ws) { const p = ficha(ws); if (p.espera) this.avisarJefes({ t: 'sefue', id: p.id }); this.fuera(ws, p); ws.serializeAttachment({}); try { ws.close(1000); } catch { /* ya estaba cerrada */ } }

  mover(ws, p, m) {
    if (!p.dentro) return; const x = num(m.x, -30, 30), z = num(m.z, -13, 25); if (x === null || z === null) return;
    if (p.invitado && zona(x, z) !== 'reunion') return;
    const antes = p.x + ',' + p.z, v = { ...p }; p.x = x; p.z = z; if (antes === x + ',' + z) return; this.guardar(ws, p);
    for (const [w, q] of this.gente()) {
      if (!q.id || q.id === p.id || q.espera) continue;
      // Los invitados ven aparecer y desaparecer a quien entra o sale de la sala, y al revés.
      const a = this.ve(q, v), b = this.ve(q, p);
      if (a && b) decir(w, { t: 'ir', id: p.id, x, z }); else if (b) decir(w, { t: 'entra', p: publica(p) }); else if (a) decir(w, { t: 'sale', id: p.id });
    }
  }

  /** El saludo para hablar solo pasa entre dos que se pueden oír. */
  senal(p, m) {
    const [w, q] = this.gente().find(([, x]) => x.id === m.a) || [];
    if (!w || !p.dentro || !q.dentro || q.espera || !seVen(p, q) || !volumen(p, q)) return;
    decir(w, { t: 'senal', de: p.id, d: m.d });
  }

  /* ---------- invitados ---------- */
  avisarJefes(o) { for (const [w, q] of this.gente()) if (q.jefe) decir(w, o); }
  async invitado(ws, m) {
    const nombre = String(m.nombre || '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 30), pase = typeof m.pase === 'string' && /^[0-9a-f]{32}$/.test(m.pase) && this.pases.ver(await huella(m.pase));
    if (!pase) return decir(ws, { t: 'no', motivo: 'pase' });
    if (!nombre) return decir(ws, { t: 'no', motivo: 'nombre' });
    if (this.gente().filter(([, q]) => q.invitado).length >= TOPE_INVITADOS) return decir(ws, { t: 'no', motivo: 'llena' });
    const p = { desde: ficha(ws).desde, id: azar(6), u: '', nombre, marcas: [], invitado: true, espera: true, dentro: false, x: 0, z: 0, mic: false };
    this.guardar(ws, p); decir(ws, { t: 'espera' }); this.avisarJefes({ t: 'toca', id: p.id, nombre });
  }
  async pasar(ws, p) {
    const n = this.gente().filter(([, q]) => q.invitado && q.dentro).length;
    Object.assign(p, { espera: false, dentro: true, x: -3.6 + (n % 4) * 2.4, z: n < 4 ? 22.4 : 16.6 }); this.guardar(ws, p);
    this.avisarJefes({ t: 'sefue', id: p.id });
    decir(ws, { t: 'yo', id: p.id, invitado: true, x: p.x, z: p.z, hielo: await this.hielo(), gente: this.visibles(p) });
    this.contar(p, { t: 'entra', p: publica(p) });
  }
  echar(ws, p, texto) { if (p.espera) this.avisarJefes({ t: 'sefue', id: p.id }); decir(ws, { t: 'adios', texto }); this.fuera(ws, p); ws.serializeAttachment({}); try { ws.close(1000); } catch { /* ya estaba cerrada */ } }
}
