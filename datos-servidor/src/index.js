// Servidor de datos de Somos Aurita: lo que antes hacía Google Apps Script para AURA y para Italiana.
// Una marca, un Durable Object con su propia base: nunca se mezclan.
// El código de cada marca (marcas/) lleva metas y nombres del equipo: en el repositorio va cifrado.
import { DurableObject, WorkerEntrypoint } from 'cloudflare:workers';
import { createHash, timingSafeEqual } from 'node:crypto';
import { google } from './google.js';
import almacen from './almacen.js';
import { catalogo } from './catalogo.js';
import { pedidos } from './pedidos.js';
import { informes } from './informes.js';
import { oficina } from './oficina.js';
import aura from '../marcas/aura.js';
import italiana from '../marcas/italiana.js';

const MARCAS = { aura, italiana }, CORS = { 'access-control-allow-origin': '*', 'cache-control': 'no-store' };
const responder = (o, estado = 200) => Response.json(o, { status: estado, headers: CORS });
// Son solo de DI RUTA (orden de Juan Pablo, 29-dic-2026): aunque les quede una pantalla vieja abierta, aquí no se les contesta.
const FUERA = ['mike', 'joshua', 'jesus', 'roibeth'], quien = (u) => String(u || '').normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '');
const huella = (s) => createHash('sha256').update(String(s)).digest('hex');

export class Marca extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.nombre = ctx.id.name;
    const conc = env.CONC;
    this.g = google(ctx.storage.sql, {
      secretos: { POSGOLD_TOKEN_USER: env.POSGOLD_USUARIO, POSGOLD_TOKEN_PASS: env.POSGOLD_CLAVE, IG_TOKEN: env['IG_TOKEN_' + this.nombre.toUpperCase()] },
      especiales: conc && { 'aurita-conciliacion.bodydear633.workers.dev': (u, o) => conc.fetch(u, o) },
    });
    this.p = this.g.PropertiesService.getScriptProperties();
    if (this.nombre === 'gangabeast') { this.almacen = almacen(this.p, this.g.CacheService.getScriptCache()); return; }
    const comun = env.MARCA.get(env.MARCA.idFromName('gangabeast'), { locationHint: 'enam' });
    const GBX = Object.fromEntries(['todo', 'guardar', 'nacer', 'meta', 'ventas', 'tareas', 'rev'].map((f) => [f, (...a) => comun.gangabeast(f, a)]));
    this.m = MARCAS[this.nombre]({ ...this.g, GBX });
    // La llave del lector de Conciliación nace aquí; hacia afuera solo sale su huella.
    if (this.nombre === 'aura' && !this.p.getProperty('CONC_LLAVE')) this.p.setProperty('CONC_LLAVE', huella(crypto.randomUUID() + crypto.randomUUID()));
  }
  encendida() { return this.p.getProperty('MOTOR') === '1'; }

  async pedir(p) {
    if (FUERA.includes(quien(p?.u))) return JSON.stringify({ ok: false, error: 'Sin acceso' });
    this.m.reiniciar();
    const r = await this.m.manejar(p);
    this.m.gastar();
    return JSON.stringify(r);
  }

  catalogo() { return catalogo(this.nombre, this.g); }
  pedidos() { return pedidos(this.nombre, this.g); }
  informes(desde, hasta) { return informes(this.nombre, this.g, desde, hasta); }

  gangabeast(f, a) { return this.almacen[f](...a); }

  async alarm() {
    if (!this.m || !this.encendida()) return;
    await this.ctx.storage.setAlarm((Math.floor(Date.now() / 60000) + 1) * 60000 + 500);
    const min = Math.floor(Date.now() / 60000), t = Date.now();
    this.m.reiniciar();
    const hecho = {};
    for (const [n, cada] of this.m.tareas) {
      if (min % cada) continue;
      try { await this.m[n](); hecho[n] = 1; } catch (e) { console.error(this.nombre, n, String(e)); hecho[n] = String(e).slice(0, 120); }
    }
    if (this.nombre === 'aura') await this.probarCajas().catch((e) => { hecho.cajas = String(e).slice(0, 80); });
    if (!(min % 60)) this.g.limpiar();
    this.p.setProperty('ultima_vuelta', JSON.stringify({ t, ms: Date.now() - t, hecho }));
  }

  // Prueba del 30-dic-2026, una sola vez: si «Control de cajas» acepta la entrada de la API. Guarda si respondió y cuántas cajas hay, nunca montos.
  async probarCajas() {
    const jwt = this.g.CacheService.getScriptCache().get('jwt');
    if (!jwt || this.p.getProperty('CAJAS_PRUEBA')) return;
    this.p.setProperty('CAJAS_PRUEBA', 'leyendo');
    const hoy = new Date(Date.now() - 4 * 36e5).toISOString().slice(0, 10) + 'T12:00:00.000Z', r = await fetch('https://comercializadoracc.goldpos.com.co/Tesoreria/CajaControl/GetDataIndex?Fecha=' + hoy + '&Sucursalid=null', { headers: { authorization: 'Bearer ' + jwt }, redirect: 'manual', signal: AbortSignal.timeout(20000) });
    const j = r.status === 200 ? await r.json().catch(() => null) : null, l = Array.isArray(j) ? j : j && Object.values(j).find(Array.isArray);
    this.p.setProperty('CAJAS_PRUEBA', JSON.stringify({ estado: r.status, cajas: l ? l.length : null }));
  }

  /** Mudanza: solo quien tenga la llave de un uso que se creó dentro de Google. */
  async mudanza(b) {
    const H = this.nombre === 'italiana' ? this.env.MUDANZA_ITALIANA : this.env.MUDANZA_AURA, h = H && Buffer.from(H), y = Buffer.from(huella(b.llave));
    if (!h || h.length !== y.length || !timingSafeEqual(h, y)) return { ok: false, error: 'Sin acceso' };
    if (b.op === 'traer') {
      const g = this.env.MARCA.get(this.env.MARCA.idFromName('aura'));
      if (this.encendida() || (this.nombre === 'gangabeast' && (await g.estado()).motor)) return { ok: false, error: 'Ya está encendido: no se pisa con la copia de Google.' };
      const P = this.g.PropertiesService, d = b.sitio === 'user' ? P.getUserProperties() : P.getScriptProperties();
      if (b.vaciar) this.ctx.storage.sql.exec('DELETE FROM cache');
      if (b.vaciar) this.ctx.storage.sql.exec("DELETE FROM props WHERE sitio=? AND k<>'MOTOR' AND k<>'CONC_LLAVE'", b.sitio === 'user' ? 'user' : 'script');
      d.setProperties(b.datos);
      return { ok: true, n: Object.keys(b.datos).length };
    }
    if (b.op === 'encender' || b.op === 'apagar') {
      this.p.setProperty('MOTOR', b.op === 'encender' ? '1' : '0');
      if (b.op === 'encender') await this.ctx.storage.setAlarm(Date.now() + 500);
      return { ok: true };
    }
    return { ok: false };
  }

  estado() {
    const n = (q) => this.ctx.storage.sql.exec(q).toArray()[0].n;
    let v = null; try { v = JSON.parse(this.p.getProperty('ultima_vuelta')); } catch {}
    const conc = this.nombre === 'aura' ? huella(this.p.getProperty('CONC_LLAVE')) : undefined;
    return { conc, motor: this.encendida(), propiedades: n('SELECT COUNT(*) n FROM props'), cache: n('SELECT COUNT(*) n FROM cache'), vuelta: v, cajas: this.p.getProperty('CAJAS_PRUEBA') || undefined, clave: !!(this.env.POSGOLD_USUARIO && this.env.POSGOLD_CLAVE) };
  }
}

/** Puerta del CRM: solo lee productos, precios y existencias. No tiene dirección pública. */
export class ParaElCrm extends WorkerEntrypoint {
  async catalogo(marca) {
    if (!Object.hasOwn(MARCAS, marca)) throw new Error('Esa marca no existe');
    try { return await this.env.MARCA.get(this.env.MARCA.idFromName(marca), { locationHint: 'enam' }).catalogo(); } catch (e) { throw new Error('datos de ' + marca + ': ' + e.message); }
  }
}

/** Puerta de Rutas: solo lee la lista de pedidos ya guardada. Tampoco tiene dirección pública. */
export class ParaRutas extends WorkerEntrypoint {
  async pedidos() {
    return (await Promise.all(Object.keys(MARCAS).map((m) => this.env.MARCA.get(this.env.MARCA.idFromName(m), { locationHint: 'enam' }).pedidos()))).flat();
  }
}

/** Puerta de Informes (solo Juan Pablo y Miller): lee ventas, cartera y productos de una marca. Tampoco tiene dirección pública. */
export class ParaInformes extends WorkerEntrypoint {
  async marca(marca, desde, hasta) {
    if (!Object.hasOwn(MARCAS, marca)) throw new Error('Esa marca no existe');
    return this.env.MARCA.get(this.env.MARCA.idFromName(marca), { locationHint: 'enam' }).informes(desde, hasta);
  }
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url), [, api, marca, que] = u.pathname.split('/');
    if (req.method === 'OPTIONS') return new Response(null, { headers: { ...CORS, 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET,POST', 'access-control-max-age': '86400' } });
    if (api !== 'api' || !(Object.hasOwn(MARCAS, marca || '') || (marca === 'gangabeast' && (que === 'estado' || que === 'mudanza')))) return responder({ ok: false, error: 'No existe' }, 404);
    const o = env.MARCA.get(env.MARCA.idFromName(marca), { locationHint: 'enam' });
    try {
      if (que === 'estado') return responder(await o.estado());
      let p = Object.fromEntries(u.searchParams);
      if (req.method === 'POST') { const t = await req.text(); if (t.length > 12e6) return responder({ ok: false, error: 'Muy grande' }, 413); try { p = JSON.parse(t) || {}; } catch { p = {}; } }
      if (que === 'mudanza') return responder(await o.mudanza(p));
      // Se arma aquí y no en el motor de la marca: el motor sigue un buen rato con el código anterior después de publicar.
      if (p.a === 'beast' && p.op === 'oficina') return responder(await oficina(marca, p, async (q) => JSON.parse(await o.pedir(q))));
      return new Response(await o.pedir(p), { headers: { ...CORS, 'content-type': 'application/json; charset=utf-8' } });
    } catch (e) {
      console.error(marca, p_a(e));
      return responder({ ok: false, error: 'El servidor está ocupado, intenta de nuevo en unos segundos.' }, 500);
    }
  },
};
const p_a = (e) => String(e && e.stack || e).slice(0, 500);
