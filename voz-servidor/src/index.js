// Oficina en vivo de Somos Aurita: dónde está parado cada quien y el saludo entre aparatos para hablar.
// La voz va directo de un aparato al otro: por aquí no pasa ni se guarda.
import { DurableObject } from 'cloudflare:workers';
import { Sala } from './sala.js';

export class Oficina extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS pases (huella TEXT PRIMARY KEY, creo TEXT, vence INTEGER)');
    const q = (s, ...v) => ctx.storage.sql.exec(s, ...v).toArray();
    // El latido lo contesta Cloudflare solo, sin despertar la oficina.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    this.sala = new Sala({
      todos: () => ctx.getWebSockets(),
      quien: (llave) => env.CRM.quien(llave),
      hielo: () => hielo(env),
      prueba: (env.PRUEBA || '').split(',').filter(Boolean),
      pases: {
        crear: (h, creo, vence) => { q('DELETE FROM pases WHERE vence<?', Date.now()); q('INSERT INTO pases VALUES (?,?,?)', h, creo, vence); },
        ver: (h) => q('SELECT creo, vence FROM pases WHERE huella=? AND vence>?', h, Date.now())[0],
        borrar: () => q('DELETE FROM pases'),
        hay: () => q('SELECT COUNT(*) n FROM pases WHERE vence>?', Date.now())[0].n,
      },
    });
  }
  async fetch(req) {
    if (req.headers.get('upgrade') !== 'websocket') return Response.json({ habilitados: this.sala.prueba.length || 'todos' }); // cuántos, nunca quiénes
    const [cliente, servidor] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(servidor); servidor.serializeAttachment({ desde: Date.now() });
    if (!await this.ctx.storage.getAlarm()) await this.ctx.storage.setAlarm(Date.now() + 60000);
    return new Response(null, { status: 101, webSocket: cliente });
  }
  // Un celular que se queda sin señal no avisa: cada minuto salen los que dejaron de latir.
  async alarm() {
    for (const [ws, p] of this.sala.gente()) if (Date.now() - (this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() || p.desde || 0) > 90000) this.sala.sale(ws);
    if (this.ctx.getWebSockets().length) await this.ctx.storage.setAlarm(Date.now() + 60000);
  }
  async webSocketMessage(ws, m) { try { await this.sala.llega(ws, m); } catch (e) { console.error('oficina', String(e && e.stack || e).slice(0, 400)); } }
  webSocketClose(ws) { this.sala.sale(ws); }
  webSocketError(ws) { this.sala.sale(ws); }
}

/** Por dónde se encuentran los aparatos. El respaldo de Cloudflare solo se usa si están puestas sus claves. */
async function hielo(env) {
  const l = [{ urls: ['stun:stun.cloudflare.com:3478'] }];
  if (!env.TURN_ID || !env.TURN_CLAVE) return l;
  try {
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_ID}/credentials/generate-ice-servers`, { method: 'POST', headers: { authorization: 'Bearer ' + env.TURN_CLAVE, 'content-type': 'application/json' }, body: '{"ttl":43200}' });
    if (!r.ok) throw new Error('respaldo ' + r.status);
    return [].concat((await r.json()).iceServers);
  } catch (e) { console.error(e.message); return l; }
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname === '/estado') return Response.json({ ok: true, respaldo: !!(env.TURN_ID && env.TURN_CLAVE), ...await (await env.OFICINA.get(env.OFICINA.idFromName('oficina')).fetch('https://oficina/')).json() });
    if (u.pathname !== '/vivo' || req.headers.get('upgrade') !== 'websocket') return new Response('No existe', { status: 404 });
    if (!(env.ORIGEN || '').split(',').includes(req.headers.get('origin'))) return new Response('Sin acceso', { status: 403 });
    return env.OFICINA.get(env.OFICINA.idFromName('oficina'), { locationHint: 'enam' }).fetch(req);
  },
};
