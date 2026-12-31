// Puerta de Conciliación hacia la pantalla «Control de cajas» de POS Gold, que su API no entrega.
// Las letras de la entrada las escribe siempre una persona: aquí solo se le muestra la imagen y se envía lo que escribió.
// La clave de POS Gold no sale de este servidor. No tiene dirección pública.
import { WorkerEntrypoint } from 'cloudflare:workers';

const CASA = 'https://comercializadoracc.goldpos.com.co', PUERTA = '/User/Login?ReturnUrl=%2F';
/** Junta las galletas que ya había con las que acaba de mandar POS Gold. */
export function juntar(antes, r) {
  const g = { ...antes };
  for (const x of r.headers.getSetCookie()) {
    const [par, ...resto] = x.split(';'), i = par.indexOf('='), k = par.slice(0, i).trim(), v = par.slice(i + 1).trim(), vence = /expires=([^;]+)/i.exec(resto.join(';'));
    if (!v || (vence && Date.parse(vence[1]) < Date.now())) delete g[k]; else g[k] = v;
  }
  return g;
}
export const decir = (g) => Object.entries(g).map(([k, v]) => k + '=' + v).join('; ');
const limpio = (h) => h.replace(/<[^>]+>/g, ' ').replace(/&#(\d+);/g, (x, n) => String.fromCharCode(n)).replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const campo = (h, n) => new RegExp(`<input[^>]*name="${n}"[^>]*value="([^"]*)"`).exec(h)?.[1];

export class ParaCajas extends WorkerEntrypoint {
  casa() { return this.env.POSGOLD_URL || CASA; }

  /** Abre la entrada de POS Gold y trae la imagen de las letras. */
  async foto() {
    const r = await fetch(this.casa() + PUERTA, { signal: AbortSignal.timeout(20000) }), h = await r.text();
    let galletas = juntar({}, r);
    const ficha = campo(h, '__RequestVerificationToken'), codigo = campo(h, 'CaptchaDeText'), src = /<img[^>]*id="CaptchaImage"[^>]*src="([^"]+)"/.exec(h)?.[1];
    if (!ficha || !codigo || !src?.startsWith('/')) throw new Error('La entrada de POS Gold cambió.');
    // Sin decir de qué página viene, POS Gold entrega un cuadro negro en vez de las letras.
    const f = await fetch(this.casa() + src.replace(/&amp;/g, '&'), { headers: { cookie: decir(galletas), referer: this.casa() + PUERTA }, signal: AbortSignal.timeout(20000) }), tipo = (f.headers.get('content-type') || '').split(';')[0];
    if (!f.ok || !/^image\/(jpeg|png|gif)$/.test(tipo)) throw new Error('POS Gold no entregó la imagen.');
    galletas = juntar(galletas, f);
    const b = new Uint8Array(await f.arrayBuffer());
    return { puerta: { galletas, ficha, codigo }, foto: `data:${tipo};base64,` + btoa(b.reduce((s, x) => s + String.fromCharCode(x), '')) };
  }

  /** Entra con las letras que escribió la persona, con la cuenta del servidor o con otra {usuario, clave}. Devuelve la sesión o por qué no se pudo. */
  async entrar({ galletas, ficha, codigo }, nit, letras, cuenta) {
    const { usuario, clave } = cuenta || { usuario: this.env.POSGOLD_USUARIO, clave: this.env.POSGOLD_CLAVE };
    if (!usuario || !clave) return { motivo: 'sin clave' };
    const r = await fetch(this.casa() + PUERTA, {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(25000), headers: { cookie: decir(galletas), referer: this.casa() + PUERTA },
      body: new URLSearchParams({ __RequestVerificationToken: ficha, Empresa_nit: nit, UserName: usuario, Password: clave, CaptchaDeText: codigo, CaptchaInputText: letras }),
    });
    if (r.status === 302) {
      const a = new URL(r.headers.get('location') || '/', this.casa()).pathname;
      if (/login/i.test(a)) return { motivo: 'letras', dice: '' };
      if (/^\/User\//i.test(a) || /error/i.test(a)) return { motivo: 'otro paso', dice: a.slice(0, 80) };
      return { galletas: juntar(galletas, r) };
    }
    const h = r.status === 200 ? await r.text() : '';
    const dice = [...h.matchAll(/<(?:div|span)[^>]*class="[^"]*(?:validation-summary-errors|field-validation-error)[^"]*"[^>]*>([\s\S]*?)<\/(?:div|span)>/g)].map((x) => limpio(x[1])).filter(Boolean).join(' ').slice(0, 200);
    return { motivo: !dice || /captcha|caracter|car[aá]cter|imagen/i.test(dice) ? 'letras' : 'rechazo', dice };
  }

  /** Lee ya los recibos y pagos nuevos, sin esperar el turno de cada 2 minutos. */
  async alDia() { if (this.env.MARCA) await this.env.MARCA.get(this.env.MARCA.idFromName('aura'), { locationHint: 'enam' }).leerRecibos(); }
}
