// Fechas como texto (2026-12-22) y lo que se entiende de un pedido escrito: marca, período y temas.
const DIA = 86400000;
export const hoy = (t = Date.now()) => new Date(t - 4 * 3600000).toISOString().slice(0, 10); // Caracas: siempre UTC-4
const ms = (f) => Date.parse(f + 'T00:00:00Z');
export const mover = (f, n) => new Date(ms(f) + n * DIA).toISOString().slice(0, 10);
export const dias = (a, b) => Math.round((ms(b) - ms(a)) / DIA) + 1;
export const valida = (f) => /^20\d\d-\d\d-\d\d$/.test(f || '') && !isNaN(ms(f)) && new Date(ms(f)).toISOString().startsWith(f);
export const finDeMes = (f) => { const [a, m] = f.split('-').map(Number); return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10); };
export const mesAntes = (f, n = 1) => { const [a, m] = f.split('-').map(Number); return new Date(Date.UTC(a, m - 1 - n, 1)).toISOString().slice(0, 7); };
const lunes = (f) => mover(f, -((new Date(ms(f)).getUTCDay() + 6) % 7));

export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const corta = (f) => Number(f.slice(8)) + ' ' + MESES[Number(f.slice(5, 7)) - 1].slice(0, 3);
/** «1 al 22 dic», «diciembre 2026», «22 dic». */
export function nombrar(a, b) {
  if (a === b) return corta(a);
  if (a.endsWith('-01') && b === finDeMes(a)) return MESES[Number(a.slice(5, 7)) - 1] + ' ' + a.slice(0, 4);
  return a.slice(0, 7) === b.slice(0, 7) ? Number(a.slice(8)) + ' al ' + corta(b) : corta(a) + ' al ' + corta(b);
}

/** Con qué se compara: el mismo tramo del mes anterior si empieza el día 1; hasta una semana, los mismos días de la semana anterior; si no, los días justo antes. */
export function anterior(a, b) {
  if (a.endsWith('-01') && a !== b && a.slice(0, 7) === b.slice(0, 7)) {
    const m = mesAntes(a), fin = finDeMes(m + '-01'), igual = m + b.slice(7);
    return [m + '-01', b === finDeMes(b) || igual > fin ? fin : igual];
  }
  const n = dias(a, b);
  if (n <= 7) return [mover(a, -7), mover(b, -7)];
  return [mover(a, -n), mover(a, -1)];
}

const llano = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const NUM = { un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, quince: 15, treinta: 30 };

export function periodo(texto, H = hoy()) {
  const t = llano(texto), mes = MESES.join('|');
  const fecha = (d, m, a) => { const M = String(MESES.indexOf(m) + 1).padStart(2, '0'), D = String(d).padStart(2, '0'); let y = a || H.slice(0, 4); if (!a && `${y}-${M}-${D}` > H) y = String(y - 1); return `${y}-${M}-${D}`; };
  const hasta = (f) => (f > H ? H : f);
  let r = new RegExp(`(\\d{1,2})(?: de)?(?: (${mes}))? (?:al|hasta el|a) (\\d{1,2}) de (${mes})(?: (?:de |del )?(20\\d\\d))?`).exec(t);
  if (r) { const b = fecha(r[3], r[4], r[5]), a = fecha(r[1], r[2] || r[4], r[5]); if (valida(a) && valida(b) && a <= b) return [a, hasta(b)]; }
  r = new RegExp(`(\\d{1,2}) de (${mes})(?: (?:de |del )?(20\\d\\d))?`).exec(t);
  if (r) { const a = fecha(r[1], r[2], r[3]); if (valida(a)) return [a, a]; }
  if (/\b(hoy|dia de hoy)\b/.test(t)) return [H, H];
  if (/\b(antier|anteayer)\b/.test(t)) return [mover(H, -2), mover(H, -2)];
  if (/\bayer\b/.test(t)) return [mover(H, -1), mover(H, -1)];
  r = /(?:ultim[oa]s?|pasad[oa]s) (\d{1,3}|un|una|dos|tres|cuatro|cinco|seis|siete|quince|treinta) (dia|semana|mes)/.exec(t) || /(\d{1,3}) ultim[oa]s (dia|semana|mes)/.exec(t);
  if (r) { const n = NUM[r[1]] || Number(r[1]); if (n) return r[2] === 'mes' ? [mesAntes(H, n - 1) + '-01', H] : [mover(H, 1 - n * (r[2] === 'semana' ? 7 : 1)), H]; }
  if (/semana (pasada|anterior)|(pasada|anterior) semana/.test(t)) return [mover(lunes(H), -7), mover(lunes(H), -1)];
  if (/\bsemana\b/.test(t)) return [lunes(H), H];
  if (/quincena/.test(t)) return [Number(H.slice(8)) > 15 ? H.slice(0, 7) + '-16' : H.slice(0, 7) + '-01', H];
  if (/mes (pasado|anterior)|(pasado|anterior) mes/.test(t)) { const a = mesAntes(H) + '-01'; return [a, finDeMes(a)]; }
  r = new RegExp(`\\b(${mes})\\b(?: (?:de |del )?(20\\d\\d))?`).exec(t);
  if (r) { const a = fecha(1, r[1], r[2]); return a > H ? null : [a, hasta(finDeMes(a))]; }
  if (/\bmes\b/.test(t)) return [H.slice(0, 7) + '-01', H];
  return null;
}

export const TEMAS = {
  ventas: /vent|vend|meta|factur|asesor|ritmo/, clientes: /client|compra(ron|dor)|recuper|ciudad/, cartera: /cartera|deb(e|en|iendo)\b|deuda|vencid|moros|por cobrar/,
  productos: /product|inventario|existencia|agot|stock|marca mas|reponer|splash|crema|perfume|esencia|frasco/, atencion: /crm|atenci|respond|respuesta|lead|whatsapp|chat|oportunidad/,
  web: /pagina|\bweb\b|visita|anuncio|tienda|pixel|carrito/, entregas: /entrega|deliver|despach|ruta|reparti/, caja: /\bcaja|cobr(o|amos|ado|os)\b|recibo|pago|banco|conciliaci/,
};
export function entender(texto, H = hoy()) {
  const t = llano(texto), a = /\baura\b|\bebc\b/.test(t), i = /italiana/.test(t), dos = /(las|ambas) (dos )?(marcas|empresas)|\bambas\b/.test(t);
  const temas = Object.keys(TEMAS).filter((k) => TEMAS[k].test(t));
  return { marca: dos || (a && i) ? 'ambas' : a ? 'aura' : i ? 'italiana' : '', periodo: periodo(texto, H), temas };
}
