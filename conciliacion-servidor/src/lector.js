// El servidor compara solo las cajas con POS Gold, sin computadores encendidos.
// Una persona escribe las letras de la entrada; desde ahí la sesión vive aquí, y solo se usa para leer.
// Cada 30 segundos mira el saldo de cada caja. Solo si algo no da igual trae los movimientos y busca qué falta.
import { DurableObject } from 'cloudflare:workers';
import '../../conciliacion/cuadrar.js';
import { juntar, decir } from '../../datos-servidor/src/cajas.js';
import { exigir } from './falla.js';
import { hoy as hoyVe } from './control.js';

const { plan, quienes } = globalThis.Conciliacion;
const CASA = 'https://comercializadoracc.goldpos.com.co', CADA = 30000, ENTERA = 600000, HORA = 3600000, H = 'T12:00:00.000Z';
const YO = { usuario: '', nombre: 'El servidor', invita: 0, aviso: 0 }, cent = (n) => Math.round(Number(n) * 100);
const lista = (j) => (Array.isArray(j) ? j : Object.values(j || {}).find(Array.isArray));
class Cerrada extends Error {}

export const ajustar = (env, clave, valor) => env.DB.prepare('INSERT INTO ajustes (clave, valor) VALUES (?1,?2) ON CONFLICT (clave) DO UPDATE SET valor=excluded.valor').bind(clave, valor);

/** Compara documento por documento y trae lo que falte: lo mismo que hace la pantalla con el favorito. */
export async function cuadrar(env, rutas, saldos, paquete, hoy) {
  const meses = [], mes = hoy.slice(0, 7);
  for (let m = paquete.desde.slice(0, 7); m <= mes && meses.length < 3; m = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 1)).toISOString().slice(0, 7)) meses.push(m);
  const pos = [];
  let cajas;
  for (const m of meses) { const d = await rutas['GET datos'](env, YO, new URLSearchParams({ mes: m })); pos.push(...d.pos); cajas = d.cajas; }
  const p = plan(pos, cajas, paquete, hoy);
  for (let i = 0; i < p.enviar.length; i += 100) await rutas['POST cuadrar'](env, YO, null, { filas: p.enviar.slice(i, i + 100) });
  const hizo = quienes(paquete);
  for (let i = 0; i < hizo.length; i += 500) await rutas['POST quienes'](env, YO, null, { filas: hizo.slice(i, i + 500) });
  const alla = new Map(paquete.cajas.map((c) => [c.id, cent(c.final)])), distintas = (await saldos(env)).filter((c) => alla.get(c.id) !== c.saldo).length;
  // Lo reciente entra solo: no cuenta como una caja mal cuadrada.
  return { p, mal: p.recientes.length && !p.revisar.length ? 0 : distintas };
}

export const crearLector = (rutas, saldos) => class extends DurableObject {
  async foto() {
    const { puerta, foto } = await this.env.DATOS.foto();
    await this.ctx.storage.put('puerta', { ...puerta, cuando: Date.now() });
    return { foto, nit: !!(await this.ctx.storage.get('nit')), cuenta: !!(await this.ctx.storage.get('cuenta')) };
  }

  async entrar(letras, nit, por, nueva) {
    const s = this.ctx.storage, puerta = await s.get('puerta'), ahora = Date.now(), fallos = ((await s.get('fallos')) || []).filter((x) => x > ahora - HORA);
    nit = nit || (await s.get('nit')) || '';
    if (!/^\d{4,12}$/.test(nit)) return { error: 'Escribe el NIT de la empresa.' };
    if (!puerta || puerta.cuando < ahora - 600000) return { error: 'Esas letras ya vencieron. Escribe las nuevas.' };
    // Muchos intentos seguidos podrían bloquear la cuenta en POS Gold.
    if (fallos.length >= 5) return { error: 'Ya van 5 intentos. Espera una hora para no bloquear la cuenta de POS Gold.' };
    await s.delete('puerta');
    // La cuenta de la API no entra a la página: se usa la que escribió la persona. Solo se guarda aquí, si sirvió, y nunca se devuelve.
    const cuenta = nueva || (await s.get('cuenta'));
    const r = await this.env.DATOS.entrar(puerta, nit, letras, cuenta);
    if (!r.galletas) {
      await s.put('fallos', [...fallos, ahora]);
      console.warn('entrada de POS Gold:', r.motivo, r.dice || '');
      return { error: r.motivo === 'letras' ? 'Las letras no coinciden. Escribe las nuevas.' : r.motivo === 'rechazo' ? 'POS Gold no aceptó la entrada: ' + r.dice : r.motivo === 'sin clave' ? 'Falta la clave de POS Gold en el servidor.' : 'POS Gold pidió otro paso que el servidor no puede dar (' + r.dice + ').' };
    }
    this.galletas = r.galletas;
    // Antes de darla por buena se comprueba que esa cuenta sí puede ver las cajas.
    let alla;
    try { alla = await this.saldosAlla(hoyVe()); } catch (e) { this.galletas = null; console.warn('cajas:', e.message); return { error: e instanceof Cerrada ? 'La cuenta entró, pero POS Gold no le deja ver las cajas.' : 'La cuenta entró, pero POS Gold no entregó las cajas. Intenta otra vez.' }; }
    // Cada quien entra con su usuario y su NIT: si abre otra empresa, sus cajas nunca deben mezclarse con estas.
    const suyas = new Map(alla.map((c) => [c.id, c.saldo])), nuestras = await saldos(this.env);
    if (!nuestras.every((c) => suyas.has(c.id)) || nuestras.filter((c) => suyas.get(c.id) === c.saldo).length * 2 < nuestras.length) {
      this.galletas = null;
      return { error: 'Ese usuario entró, pero sus cajas no son las de Conciliación. No se guardó nada.' };
    }
    await s.put({ sesion: { galletas: this.galletas, desde: ahora, por }, nit, ...(nueva && { cuenta: nueva }) });
    await s.delete(['fallos', 'huella', 'entera', 'registro', 'avisado', 'dijo']);
    await this.env.DB.batch([ajustar(this.env, 'cajas_cerrada', 0), ajustar(this.env, 'cajas_desde', ahora)]);
    await s.setAlarm(ahora + 200);
    return { ok: true };
  }

  async leer(ruta) {
    const casa = this.env.POSGOLD_URL || CASA;
    const r = await fetch(casa + ruta, { redirect: 'manual', headers: { accept: 'application/json', cookie: decir(this.galletas) }, signal: AbortSignal.timeout(25000) });
    const t = await r.text();
    if ((r.status >= 300 && r.status < 400) || r.status === 401 || r.status === 403) throw new Cerrada('POS Gold respondió ' + r.status + ' ' + new URL(r.headers.get('location') || '/', casa).pathname);
    if (!r.ok) throw new Error('POS Gold respondió ' + r.status);
    if (/^\s*</.test(t) && /name="CaptchaInputText"/.test(t)) throw new Cerrada('POS Gold pidió entrar');
    const antes = this.galletas; this.galletas = juntar(antes, r);
    if (JSON.stringify(antes) !== JSON.stringify(this.galletas)) this.cambio = true;
    return JSON.parse(t);
  }

  async saldosAlla(hoy) {
    const l = lista(await this.leer(`/Tesoreria/CajaControl/GetDataIndex?Fecha=${hoy}${H}&Sucursalid=null`));
    if (!l?.length || !l.every((c) => Number.isInteger(c.cajaid) && Number.isFinite(c.saldo))) throw new Error('POS Gold no entregó las cajas');
    return l.map((c) => ({ id: c.cajaid, saldo: cent(c.saldo) }));
  }

  async paquete(cajas, hoy, conRegistro) {
    const desde = new Date(Date.UTC(Number(hoy.slice(0, 4)), Number(hoy.slice(5, 7)) - 2, 1)).toISOString().slice(0, 10), manana = new Date(Date.parse(hoy + H) + 864e5).toISOString().slice(0, 10), d = { desde, cajas: [] };
    // De tres en tres, para no cargar a POS Gold.
    for (let i = 0; i < cajas.length; i += 3) d.cajas.push(...await Promise.all(cajas.slice(i, i + 3).map(async (c) => {
      const m = await this.leer(`/Tesoreria/CajaControl/GetMovimientos?cajaid=${c.id}&fechaini=${desde}${H}&fechafin=${hoy}${H}`);
      if (!Array.isArray(m.Movimientos)) throw new Error('POS Gold no entregó los movimientos');
      return { id: c.id, inicial: m.SaldoInicial_vr, final: m.SaldoFinal_vr, movimientos: m.Movimientos };
    })));
    // Quién hizo cada cosa es un extra: si esas pantallas fallan, el cuadre sigue igual.
    const extra = async (f) => { try { await f(); } catch (e) { console.warn('extra:', e.message); } };
    await extra(async () => { d.traslados = lista(await this.leer(`/Tesoreria/CajaTraslado/DataIndex?caja_destinoid=null&caja_origenid=null&fechafinal=${manana}${H}&fechainicial=${desde}${H}`)).map((x) => [x.Documento, x.Usuario_Creacion]); });
    if (conRegistro) await extra(async () => {
      const hc = (n) => new Date(n - 5 * HORA).toISOString().slice(0, 19), ya = Date.now(), fin = `&fechafinal=${manana}${H}&fechainicial=${desde}${H}`;
      const busca = async (q, a, b) => {
        const l = lista(await this.leer(`/AuditoriaPeticion/GetData?FechaFinal=${hc(b)}&FechaInicial=${hc(a)}&Peticion=${encodeURIComponent(q)}`));
        if (l.length < 300 || b - a < 6e4) return l;
        const c = (a + b) / 2;
        return [...await busca(q, c, b), ...await busca(q, a, c)];
      };
      const r = await busca('/Tesoreria/Recibo/', ya - 4 * 864e5, ya + 6e4), g = await busca('/Tesoreria/Pago/', ya - 4 * 864e5, ya + 6e4);
      const docs = [...lista(await this.leer('/Tesoreria/Recibo/DataIndex?aprobado=null&cajaid=null&recaudo_vendedorid=null&revisado=null&tipodocumentoid=null' + fin)), ...lista(await this.leer('/Tesoreria/Pago/DataIndex?cajaid=null&tipodocumentoid=null' + fin))];
      d.registro = [...r.reverse(), ...g.reverse()].filter((x) => x.metodo === 'POST' || /GetDetalles|ReContabilizar|Anular/i.test(x.url)).map((x) => [x.usuario, x.Inicio, x.metodo, x.url]);
      d.docs = docs.map((x) => [x.id, x.Documento]);
    });
    return d;
  }

  async ronda() {
    const s = this.ctx.storage, env = this.env, ahora = Date.now(), hoy = hoyVe(ahora);
    const [alla, aqui, version, guardado] = await Promise.all([this.saldosAlla(hoy), saldos(env), env.DB.prepare("SELECT valor FROM ajustes WHERE clave='version'").first('valor'), s.get(['huella', 'entera', 'registro', 'alDia', 'dijo'])]);
    const m = new Map(alla.map((c) => [c.id, c.saldo])), suyas = new Set(aqui.map((c) => c.id));
    const iguales = aqui.every((c) => m.get(c.id) === c.saldo) && alla.every((c) => suyas.has(c.id) || !c.saldo), huella = JSON.stringify([alla, version]), vieja = !(guardado.get('entera') > ahora - ENTERA);
    let mal = 0, revisar = [], hizo = 0;
    if (vieja || (!iguales && huella !== guardado.get('huella'))) {
      const conRegistro = !(guardado.get('registro') > ahora - HORA), d = await this.paquete(alla, hoy, conRegistro);
      let r = await cuadrar(env, rutas, saldos, d, hoy);
      // Un recibo recién hecho: se lee ya, sin esperar el turno de la API.
      if (r.p.recientes.length && !(guardado.get('alDia') > ahora - 60000)) {
        await s.put('alDia', ahora);
        hizo = r.p.enviar.length;
        try { await env.DATOS.alDia(); r = await cuadrar(env, rutas, saldos, { ...d, registro: [], docs: [] }, hoy); } catch (e) { console.warn('al día:', e.message); }
      }
      mal = r.mal; revisar = r.p.revisar; hizo += r.p.enviar.length;
      const v = await env.DB.prepare("SELECT valor FROM ajustes WHERE clave='version'").first('valor');
      await s.put({ huella: JSON.stringify([alla, v]), entera: ahora, ...(conRegistro && d.registro && { registro: ahora }) });
    } else if (!iguales) { await ajustar(env, 'cajas_vivo', Date.now()).run(); return; }
    // Solo se anota cuando algo cambió o al empezar el día; lo demás es la hora de la última comparación.
    const u = await env.DB.prepare('SELECT cuando, mal FROM cuadradas ORDER BY cuando DESC LIMIT 1').first(), dijo = JSON.stringify([mal, revisar]);
    if (!u || u.mal !== mal || hoyVe(u.cuando) !== hoy || hizo || dijo !== (guardado.get('dijo') || '[0,[]]')) await rutas['POST cuadrado'](env, YO, null, { mal, revisar });
    await s.put('dijo', dijo);
    await ajustar(env, 'cajas_vivo', Date.now()).run();
  }

  async alarm() {
    const s = this.ctx.storage, sesion = await s.get('sesion');
    if (!sesion) return this.avisar();
    await s.setAlarm(Date.now() + CADA);
    this.galletas ||= sesion.galletas;
    try {
      await this.ronda();
      if (this.cambio) { this.cambio = false; await s.put('sesion', { ...sesion, galletas: this.galletas }); }
    } catch (e) {
      // Una lectura que falla se repite sola en 30 segundos.
      if (!(e instanceof Cerrada)) { console.warn('cajas:', e.message); return; }
      const dura = Date.now() - sesion.desde;
      console.warn('sesión de POS Gold cerrada a los ' + Math.round(dura / 60000) + ' min: ' + e.message);
      this.galletas = null;
      await s.delete('sesion');
      await ajustar(this.env, 'cajas_cerrada', Date.now()).run();
      await s.setAlarm(Date.now() + 1000);
    }
  }

  /** Con la sesión cerrada, avisa al teléfono de Juan Pablo y de Miller: de 7 a. m. a 9 p. m. y una vez al día hasta que alguien entre. */
  async avisar() {
    const s = this.ctx.storage, hora = new Date(Date.now() - 4 * HORA).getUTCHours();
    await s.setAlarm(Date.now() + HORA / 2);
    if (hora < 7 || hora >= 21 || (await s.get('avisado')) > Date.now() - 24 * HORA) return;
    try { await this.env.CHATS.avisarCajas(); await s.put('avisado', Date.now()); } catch (e) { console.warn('aviso:', e.message); }
  }
};

export const elLector = (env) => env.LECTOR.get(env.LECTOR.idFromName('cajas'), { locationHint: 'enam' });
/** Quiénes pueden volver a abrir la sesión de POS Gold (orden de Juan Pablo, 30-dic-2026). */
export const puedeConectar = (u) => !!u.invita || ['gabriela', 'kelwin'].includes(u.usuario);
export const conectar = {
  'POST conectar-foto': async (env, u) => {
    exigir(puedeConectar(u), 403, 'Tu usuario no conecta POS Gold.');
    try { return await elLector(env).foto(); } catch (e) { console.warn('entrada:', e.message); exigir(false, 502, 'POS Gold no respondió. Intenta en un momento.'); }
  },
  'POST conectar': async (env, u, p, b) => {
    exigir(puedeConectar(u), 403, 'Tu usuario no conecta POS Gold.');
    const letras = String(b.letras ?? '').trim();
    exigir(/^[A-Za-z0-9]{3,12}$/.test(letras), 400, 'Escribe las letras de la imagen.');
    const usuario = String(b.usuario ?? '').trim(), clave = String(b.clave ?? '');
    exigir(!usuario === !clave && usuario.length <= 80 && clave.length <= 200, 400, 'Escribe el usuario y la clave de POS Gold.');
    const r = await elLector(env).entrar(letras, String(b.nit ?? '').replace(/\D/g, ''), u.nombre, usuario ? { usuario, clave } : null);
    exigir(r.ok, 409, r.error);
    return r;
  },
};
