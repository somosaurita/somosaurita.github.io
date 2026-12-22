// Lo que Informes puede leer de cada marca: ventas, devoluciones, cartera, productos y existencias.
// Sale de la copia que ya guarda el panel: no le pregunta nada nuevo a POS Gold. Va sin teléfonos ni cédulas.
import { existencias } from './catalogo.js';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

function abridor(g) {
  const U = g.Utilities;
  return (s) => JSON.parse(U.ungzip(U.newBlob(U.base64Decode(s))).getDataAsString('UTF-8'));
}

/** AURA guarda el panel entero en «panel»; Italiana lo reparte en pedazos d0, d1… */
function panel(g, abrir) {
  const c = g.CacheService.getScriptCache(), p = c.get('panel');
  if (p) return abrir(p);
  const n = Number(c.get('d_n') || 0), l = [];
  for (let i = 0; i < n; i++) l.push(c.get('d' + i));
  return n && l.every((x) => x != null) ? abrir(l.join('')).panel : null;
}

/** Lo vendido por producto entre dos fechas, solo de las notas que cuentan para la marca. */
function vendido(g, abrir, notas, desde, hasta) {
  const all = g.PropertiesService.getUserProperties().getProperties();
  const leer = (pre) => { let s = ''; for (let i = 0; i < Number(all[pre + 'n'] || 0); i++) s += all[pre + i] || ''; try { return s ? abrir(s) : null; } catch { return null; } };
  const dic = leer('pz_c_') || [], suma = new Map(), de = new Map(), faltan = [];
  for (const n of notas) if (n[0] >= desde && n[0] <= hasta) de.set(String(n[1]), n);
  const poner = (l) => { for (const [i, cant, cent] of l) { const x = suma.get(i) || [0, 0]; x[0] += cant; x[1] += cent; suma.set(i, x); } };
  let con = 0;
  for (const m of new Set([...de.values()].map((n) => n[0].slice(0, 7)))) {
    const M = leer('pz_m_' + m + '_') || {};
    // Un mes viejo puede estar resumido por asesor: ya no se puede separar por día, así que no se usa.
    if (M._n) { faltan.push(m); continue; }
    for (const [num, n] of de) if (n[0].startsWith(m) && M[num]) { poner(M[num]); con++; }
  }
  return { notas: de.size, con, faltan, lista: [...suma].map(([i, [cant, cent]]) => { const d = dic[i] || ['', 'Sin nombre', '', '', '']; return [d[1], d[3] === '-' ? '' : d[3], d[4] === '-' ? '' : d[4], d[2], Math.round(cant * 1000) / 1000, r2(cent / 100)]; }).sort((a, b) => b[5] - a[5]) };
}

export function informes(marca, g, desde, hasta) {
  const abrir = abridor(g), p = panel(g, abrir), c = g.CacheService.getScriptCache();
  if (!p) return null;
  const notas = p.notas.map((n) => [n[0], n[1], n[2] || 'NA', n[3], n[4], r2(n[5]), r2(n[7])]), ya = new Set(notas.map((n) => String(n[1])));
  // Lo de hoy puede estar más fresco en la copia «en vivo».
  let hora = '';
  try { const v = abrir(c.get('vivo')); if (v.hoy === p.hoy) { hora = v.hora; for (const n of v.notas) if (!ya.has(String(n[1]))) notas.push([n[0], n[1], n[2] || 'NA', n[3], n[4], r2(n[5]), r2(n[7])]); } } catch { /* nadie tiene el panel abierto */ }
  const quien = Object.fromEntries(notas.map((n) => [n[1], n[2]])), viejas = p.anio?.de || {};
  return {
    marca, hoy: p.hoy, actualizado: p.actualizado || '', hora, meta: Number(p.meta_mes) || 0, asesores: p.asesores || {},
    // Desde aquí hay detalle por nota. Antes, solo el total de cada mes de este año.
    desde: p.anio?.hasta || notas[0]?.[0] || p.hoy, meses: p.anio?.m || {},
    metas: (p.compartida?.partes || []).filter((x) => x[3] === (marca === 'aura' ? 'aura' : 'ita') && x[0] !== 'EQ').map((x) => [x[0], x[2]]),
    notas, dev: p.dev.map((d) => [d[0], d[1], r2(d[2]), d[3], quien[d[1]] || viejas[d[1]] || 'NA']),
    cartera: (p.cartera || []).map((x) => ({ c: x.c, s: r2(x.s), v: r2(x.v), dias: Number(x.dias) || 0, ven: x.ven, ciu: x.ciu || '', r: x.r || [] })),
    favor: r2((p.saf || []).reduce((t, x) => t + (Number(x.s) || 0), 0)),
    vendido: vendido(g, abrir, notas, desde, hasta),
    existencias: existencias(g),
  };
}
