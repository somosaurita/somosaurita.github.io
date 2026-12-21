// Lee el documento que entrega la API de POS Gold (un PDF en base64) y saca sus datos.
// Cada dato viene en una caja con su posición; se ubican por la etiqueta que tienen al lado.
const MESES = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12, Ene: 1, Abr: 4, Ago: 8, Dic: 12 };
const suelto = (s) => s.replace(/\\(?:([0-7]{1,3})|([\s\S]))/g, (x, o, c) => (o ? String.fromCharCode(parseInt(o, 8)) : { n: '\n', r: '\r', t: '\t' }[c] ?? c));

async function paginas(base64) {
  const b = atob(base64), r = [];
  let i = 0;
  while ((i = b.indexOf('stream', i)) >= 0) {
    if (b.slice(i - 3, i) === 'end') { i += 6; continue; }
    const inicio = i + (b[i + 6] === '\r' ? 8 : 7), largo = Number(/\/Length (\d+)[^/]*(?:\/[\s\S]*)?$/.exec(b.slice(Math.max(0, i - 200), i))?.[1]);
    const comprimido = /\/FlateDecode/.test(b.slice(Math.max(0, i - 200), i));
    i = b.indexOf('endstream', inicio) + 9;
    if (i < 9) break;
    if (!largo || !comprimido) continue;
    const datos = Uint8Array.from(b.slice(inicio, inicio + largo), (c) => c.charCodeAt(0));
    const t = new TextDecoder('windows-1252').decode(await new Response(new Blob([datos]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
    if (/\bTj\b/.test(t)) r.push(t);
  }
  return r;
}

function cajas(t, pagina) {
  return [...t.matchAll(/q ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) re W n\s([\s\S]*?)\nQ/g)].map((m) => ({
    pagina, x: +m[1], alto: +m[2] + +m[4], texto: [...m[5].matchAll(/\(((?:\\[\s\S]|[^\\)])*)\)\s*Tj/g)].map((z) => suelto(z[1])).join(''),
  })).filter((c) => c.texto.trim());
}

/** Devuelve { numero, fecha, caja, tercero, neto, observacion }, { anulado } si está anulado, o { motivo } con lo que traía si no se entiende. */
export async function documento(base64) {
  const c = (await paginas(base64)).flatMap(cajas), ETIQUETA = /^(Tercero Nit|Tercero|Fecha|Caja|Recaudador|Observaci.n|Impreso el):/;
  const junto = (etiqueta) => { const e = c.find((x) => x.texto.startsWith(etiqueta)); return e ? c.filter((x) => Math.abs(x.alto - e.alto) < 3 && !ETIQUETA.test(x.texto)) : []; };
  const arriba = junto('Fecha:'), f = arriba.find((x) => /^\d{1,2}\/[A-Za-z]{3}\/\d{4}$/.test(x.texto.trim())), numero = arriba.find((x) => /^\d+$/.test(x.texto.trim()));
  const caja = junto('Caja:').find((x) => /^.{1,20}?\s+-\s/.test(x.texto) && x.x !== f?.x);
  const total = c.filter((x) => x.texto.trim() === 'TOTAL').map((t) => c.filter((x) => Math.abs(x.alto - t.alto) < 1 && /^-?[\d,]+(\.\d+)?$/.test(x.texto.trim()))).find((x) => x.length >= 2);
  // Un documento anulado sale en blanco: con las etiquetas, pero sin fecha, caja ni montos.
  if (c.some((x) => x.texto.startsWith('Fecha:')) && !f && !numero && !total && junto('Caja:').some((x) => x.texto.trim() === '-')) return { anulado: true };
  const motivo = c.map((x) => x.texto.trim()).join(' | ').slice(0, 1500);
  if (!f || !numero || !caja || !total) return { motivo };
  const [d, m, a] = f.texto.trim().split('/'), n = total.map((x) => Number(x.texto.replace(/,/g, '')));
  if (!MESES[m]) return { motivo };
  return {
    numero: Number(numero.texto), fecha: `${a}-${String(MESES[m]).padStart(2, '0')}-${d.padStart(2, '0')}`,
    caja: caja.texto.replace(/^.{1,20}?\s+-\s+/, '').replace(/\s+/g, ' ').trim(),
    tercero: (junto('Tercero:').find((x) => x.x === f.x)?.texto || '').replace(/\s+/g, ' ').trim(),
    neto: n.length > 2 ? n[2] : n[0] - n[1],
    observacion: junto('Observaci').map((x) => x.texto).join(' '),
  };
}
