// Entiende la observación que el equipo pega desde su Excel en cada recibo, pago o traslado de POS Gold:
//   fecha · asesor · detalle · referencia · tasa · bolívares · … · comisión · … · dólares   (separado por tabuladores)
export function numero(s) {
  s = String(s ?? '').replace(/[^\d.,-]/g, '');
  if (!/\d/.test(s)) return null;
  // «1.080» son mil ochenta; «1080.5» es decimal.
  s = /^-?\d+\.\d{1,2}$/.test(s) ? s : s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
const centavos = (n) => Math.round(n * 100);

// La columna de la hoja donde va el monto dice de quién es el ingreso. Cambia según la caja.
const ITALIANA = 'italiana', MILLER = 'miller', EBC = 'ebc', MARACAIBO = 'maracaibo';
const DIVISA = { 5: ITALIANA, 6: MILLER, 7: EBC, 8: MARACAIBO };
const COLUMNAS = { 51: { 5: ITALIANA, 6: EBC }, 49: { 4: ITALIANA, 5: MILLER, 6: EBC }, 44: DIVISA, 55: DIVISA };
function linea(p, caja, tipo) {
  if (tipo === 'RCEBC') return EBC;
  if (!/^RC/.test(tipo)) return '';
  return (COLUMNAS[caja] || {})[p.findIndex((x, i) => i > 3 && /^(Bs|\$|USD)\s*-?[\d.]/i.test(x))] || '';
}

/** La API cambia cada tabulador por un espacio. Esto vuelve a poner cada dato en su columna. */
export function columnas(texto, caja, tipo = 'RC') {
  const t = String(texto || ''), f = /^(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}) ([\s\S]*)$/.exec(t);
  if (!f || t.includes('\t')) return t;
  const [, asesor, resto] = /^([A-Z0]{2,3}|) ([\s\S]*)$/.exec(f[2]) || ['', '', f[2]];
  let p = [f[1], asesor];
  const poner = (col, x) => { while (p.length < col) p.push(''); p.push(x); return p.join('\t'); };
  const b = /^([\s\S]*) (\S*) (\d[\d.,]*)( +)(Bs\.?\s*-?[\d.,]+)([\s\S]*)$/.exec(' ' + resto);
  if (b) { p.push(b[1].trim(), b[2], b[3]); return poner(4 + b[4].length, b[5]) + '\t' + b[6].trim(); }
  const d = /^([\s\S]*?)( +)((?:\$|USD)\s*-?[\d.,]+[\s\S]*)$/.exec(resto);
  if (!d) return t;
  // Antes del «$» hay un espacio que es del formato de moneda, no de una columna.
  const x = d[1].trim().split(' '), ultimo = x[x.length - 1], efectivo = COLUMNAS[caja] === DIVISA, saltos = d[2].length - 1;
  const factura = /^(IT|EBC)\d/i.test(ultimo), previa = x.slice(0, -1).filter(Boolean).pop() || '';
  // Una referencia suelta al final; no los números de una lista de facturas («IT 4501 - 5813»), ni una tasa.
  const suelta = x.length > 1 && !factura && !/^(IT|EBC|Y|-)$|[-,]$/i.test(previa) && (/^RC/.test(tipo) ? /[a-z\d]|^-$/ : /^-$|^(?=.*[a-z\d])(?=.*[a-zA-Z])\w{5}$/).test(ultimo) && !/^\d{1,2}\.\d{3}$|^GV\d/.test(ultimo);
  let col = efectivo ? 3 : 2;
  if (efectivo && factura) { p.push(x.slice(0, -1).join(' '), ultimo); }
  else if (suelta) { const de = x.slice(0, -1), fac = efectivo && /^(IT|EBC)\d/i.test(de[de.length - 1]) ? de.pop() : ''; p.push(de.join(' '), ...(efectivo ? [fac, ultimo] : [ultimo])); col = efectivo ? 4 : 3; }
  else p.push(d[1].trim());
  // En USDT lo de EBC lleva su propio recibo: la última columna es la de Miller.
  return poner(Math.min(efectivo ? 12 : 5, Math.max(col + saltos, col + 1, 4)), d[3]) + '\t';
}

export function observacion(texto, caja, tipo = '') {
  const t = String(texto || ''), p = t.split('\t').map((x) => x.trim());
  // Una diferencia cambiaria no mueve bolívares, y desde la columna 12 lo que hay es el saldo de la hoja, no un pago.
  const pago = /DIFERENCIA CAMBIARIA/i.test(t) ? '' : p.slice(0, 12).join('\t');
  const bs = [...pago.matchAll(/Bs\.?\s*(-?[\d.,]+)/gi)].map((m) => Math.abs(numero(m[1]) || 0)).filter(Boolean);
  const r = { asesor: '', detalle: '', factura: '', referencia: '', tasa: null, bolivares: bs.length ? centavos(bs[0]) : null, comision: null, linea: linea(p, caja, tipo) };
  // La comisión es el segundo monto en bolívares: 1,5 % de lo que entra o 0,30 % de lo que sale, mínimo Bs 14. Si es mucho más, es el saldo.
  if (bs[1] && bs[1] < bs[0] / 5 && (bs[1] <= 14.01 || bs[1] <= bs[0] * (/^(G|PP|TRC)/.test(tipo) ? 0.0032 : 0.06))) r.comision = centavos(bs[1]);
  if (p.length > 4) {
    r.asesor = p[1].slice(0, 20); r.detalle = p[2]; r.referencia = p[3]; r.tasa = numero(p[4]);
    // En las cajas de efectivo la cuarta columna es la factura y la quinta el talonario.
    if (COLUMNAS[caja] === DIVISA && !bs.length) { r.factura = p[3] === '-' ? '' : p[3]; r.referencia = /\$|USD/.test(p[4]) ? '' : p[4]; }
  } else {
    r.detalle = t.replace(/\s+/g, ' ').trim();
    const m = /(\d{3,14})\s+([\d.,]+)\s+Bs/i.exec(r.detalle);
    if (m) { r.referencia = m[1]; r.tasa = numero(m[2]); }
  }
  if (!(r.tasa > 1) || !r.bolivares) r.tasa = null;
  r.factura = r.factura.replace(/^(IT|EBC)[\s:]*(?=\d)/i, (x, m) => m.toUpperCase() + ' ').slice(0, 120) || [...r.detalle.matchAll(/\b(IT|EBC)\s*-?\s*(\d[\d\s,/-]*)/gi)].map((m) => m[1].toUpperCase() + ' ' + m[2].trim().replace(/[\s,/-]+$/, '')).join(' · ').slice(0, 120);
  r.detalle = r.detalle.replace(/\s+-$/, '').slice(0, 200); r.referencia = r.referencia.slice(0, 60);
  if (r.referencia === '-') r.referencia = '';
  return r;
}

/** El documento de la API trae el monto sin centavos; los exactos están en la observación (casi siempre). */
export function filaApi(documento, x, caja) {
  const tipo = documento.split(' ')[0], neto = Math.abs(x.neto || 0), t = columnas(x.observacion, caja, tipo);
  if (x.anulado) return { documento, tipo, anulado: true, valor: 0 };
  const o = observacion(t, caja, tipo);
  const cerca = (n) => n && Math.abs(n - neto) <= 0.5001;
  // Sin centavos escritos («$43») no se sabe si eran 43,00 o 43,20: se usa, pero no cuenta como exacto.
  const exacto = [...String(x.observacion).matchAll(/(?:\$|USD)\s*(-?[\d.]+,\d\d)(?!\d)/gi)].map((m) => Math.abs(numero(m[1]))).find(cerca);
  const calculado = o.tasa && o.bolivares ? [o.bolivares / 100 / o.tasa].find(cerca) : null;
  return { documento, tipo, nat: /^RC/.test(tipo) ? 'D' : 'C', fecha: x.fecha, tercero: x.tercero.slice(0, 160), valor: Math.sign(x.neto || 1) * centavos(exacto ?? calculado ?? neto), exacto: exacto != null, ...o };
}

/** Una factura por elemento: «IT 4581 - 4789 · EBC 188» son IT4581, IT4789 y EBC188. Sin letras es IT. Las de envases (IYC) vienen en el detalle. */
export function facturas(factura, detalle = '') {
  let de = 'IT';
  const r = [];
  for (const [x, letras] of (factura + ' ' + (detalle.match(/IYC[\s\d,/-]*/gi) || []).join(' ')).toUpperCase().matchAll(/(IYC|IT|EBC)[\s:-]*(?=\d)|\d{3,}/g)) {
    if (letras) de = letras; else if (/^\d/.test(x)) r.push(de + x);
  }
  return r;
}
