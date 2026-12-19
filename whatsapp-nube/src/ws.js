// Reemplaza el paquete «ws», que no corre en Cloudflare, por la conexión propia de los Workers.
// Baileys queda sin tocar: wrangler.jsonc cambia una pieza por la otra.
// Idea tomada de github.com/dannybyarun/whatsflare (MIT).
import { EventEmitter } from 'node:events';

export default class WebSocket extends EventEmitter {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;

  constructor(url, { origin, headers, handshakeTimeout = 20000 } = {}) {
    super();
    this.readyState = 0;
    this.abrir(String(url).replace(/^ws/, 'http'), { ...headers, origin, upgrade: 'websocket' }, handshakeTimeout);
  }

  async abrir(url, headers, espera) {
    let reloj;
    try {
      // Sin AbortSignal: en Cloudflare seguiría vivo después de conectar y cortaría la conexión.
      const pedido = fetch(url, { headers });
      pedido.then((r) => this.readyState === 3 && r.webSocket && (r.webSocket.accept(), r.webSocket.close()), () => {});
      const r = await Promise.race([pedido, new Promise((_, no) => { reloj = setTimeout(() => no(new Error('WhatsApp no contestó')), espera); })]);
      if (this.readyState === 3) return;
      if (!r.webSocket) throw new Error('WhatsApp no aceptó la conexión (' + r.status + ')');
      const s = (this.socket = r.webSocket);
      s.binaryType = 'arraybuffer';
      s.addEventListener('message', (e) => this.emit('message', Buffer.from(e.data)));
      s.addEventListener('close', (e) => this.fin(e.code, e.reason));
      s.addEventListener('error', (e) => this.fin(1006, (e.error && e.error.message) || 'error'));
      s.accept();
      this.readyState = 1;
      this.emit('open');
    } catch (e) {
      // Solo el texto: Baileys espera que «code» sea texto y aquí llega un número.
      if (this.readyState !== 3 && this.listenerCount('error')) this.emit('error', new Error(e.message));
      this.fin(1006, e.message);
    } finally { clearTimeout(reloj); }
  }

  fin(codigo, motivo) {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.emit('close', codigo, Buffer.from(String(motivo || '')));
  }

  send(datos, listo) {
    try { this.socket.send(datos); if (listo) listo(); } catch (e) { if (listo) listo(new Error(e.message)); }
  }

  close(codigo = 1000) {
    try { if (this.socket) this.socket.close(codigo); } catch { /* ya estaba cerrada */ }
    queueMicrotask(() => this.fin(codigo, ''));
  }
}
