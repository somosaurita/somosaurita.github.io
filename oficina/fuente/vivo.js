// La línea con el servidor de la oficina en vivo. Se levanta sola si se cae.
import { PRUEBA, INVITADO } from './yo.js';
const DIRECCION = PRUEBA ? 'ws://127.0.0.1:8799/vivo' : 'wss://aurita-oficina.bodydear633.workers.dev/vivo';
export function conectar({ hola, recibir, alCaer }) {
  let ws = null, reloj = 0, espera = 1500, fin = false, visto = 0;
  async function abrir() {
    let h; try { h = await hola(); } catch { h = null; } if (fin) return; if (!h) return otra();
    ws = new WebSocket(DIRECCION); const yo = ws;
    yo.onopen = () => { visto = Date.now(); yo.send(JSON.stringify({ t: 'hola', ...h })); clearInterval(reloj); reloj = setInterval(() => { if (Date.now() - visto > 70000) return yo.close(); if (yo.readyState === 1) yo.send('ping'); }, 25000); };
    yo.onmessage = (e) => { visto = Date.now(); if (e.data === 'pong') return; const m = JSON.parse(e.data); if (m.t === 'yo') espera = 1500; if (m.t === 'no' || m.t === 'adios') fin = true; recibir(m); };
    yo.onclose = () => { clearInterval(reloj); if (ws !== yo) return; ws = null; if (fin) return; alCaer(); if (!INVITADO) otra(); };
  }
  function otra() { setTimeout(() => { if (!fin) abrir(); }, espera); espera = Math.min(60000, espera * 2); }
  abrir();
  return { di: (o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }, reintentar: () => { fin = false; espera = 1500; abrir(); }, cerrar: () => { fin = true; if (ws) ws.close(); } };
}
