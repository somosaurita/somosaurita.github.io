// Lectura de POS Gold por su API, sin navegador. Google guarda la clave de POS Gold y hace las consultas;
// aquí se decide qué pedir, se entiende cada documento y se guarda.
import { documento } from './pdf.js';
import { sha256 } from './cripto.js';
import { exigir } from './falla.js';

// El número de cada tipo de documento es el de POS Gold.
export const TIPOS = { RC: 117, RCBS: 138, RCEBC: 156, GV: 118, GF: 119, GP: 120, PP: 121 };
const NOMBRE = Object.fromEntries(Object.entries(TIPOS).map(([k, v]) => [v, k]));
const DESDE = '2026-12-01', HORA = 3600000;
const NUMERO = "CAST(substr(documento, instr(documento, ' ') + 1) AS INTEGER)";
const dia = (dias) => new Date(Date.now() - 5 * HORA - dias * 24 * HORA).toISOString().slice(0, 10);

/** Qué documentos hace falta consultar ahora, como [tipo, número]. */
async function pendientes(env, primera, avanzaron, cupo) {
  const topes = (await env.DB.prepare(`SELECT tipo, MAX(n) n FROM (SELECT tipo, MAX(${NUMERO}) n FROM pos GROUP BY tipo UNION ALL SELECT tipo, MAX(numero) FROM api GROUP BY tipo) GROUP BY tipo`).all()).results;
  const lista = [], tope = Object.fromEntries(topes.map((t) => [t.tipo, t.n]));
  // Los números van seguidos. Una vez por hora se mira más adelante, por si se saltaron alguno.
  const lejos = primera && new Date().getUTCMinutes() < 10 ? 4 : 1;
  for (const [tipo, id] of Object.entries(TIPOS)) {
    if (!tope[tipo] || !(primera || avanzaron.has(tipo))) continue;
    for (let i = 1; i <= (primera ? lejos : 4); i++) lista.push([id, tope[tipo] + i]);
  }
  if (primera) {
    const [nuevos, repaso] = await env.DB.batch([
      env.DB.prepare(`SELECT tipo, ${NUMERO} numero FROM pos WHERE fecha>=? AND tipo IN (${Object.keys(TIPOS).map((t) => `'${t}'`)}) AND documento NOT IN (SELECT documento FROM api) GROUP BY documento ORDER BY fecha DESC, numero DESC LIMIT ?`).bind(DESDE, Math.min(cupo, 150)),
      // Lo reciente se vuelve a leer: a veces lo corrigen o lo anulan después.
      env.DB.prepare('SELECT tipo, numero FROM api WHERE (fecha IS NULL OR fecha>=?) AND faltas<3 AND visto<? ORDER BY visto LIMIT 6').bind(dia(5), Date.now() - 2 * HORA),
    ]);
    for (const x of [...nuevos.results, ...repaso.results]) lista.push([TIPOS[x.tipo], x.numero]);
  }
  return lista.slice(0, Math.max(0, cupo));
}

/** Google envía lo que consultó y recibe lo siguiente que debe consultar. */
export async function leido(env, req, b, aplicar) {
  const llave = await sha256((req.headers.get('authorization') || '').replace(/^Bearer /, ''));
  const c = await env.DB.prepare("UPDATE conectores SET ultimo=? WHERE llave=? AND via='nube'").bind(Date.now(), llave).run();
  exigir(c.meta.changes, 401, 'Este lector no está autorizado.');
  const docs = Array.isArray(b.docs) ? b.docs.slice(0, 200) : [], avanzaron = new Set(), pasos = [], ahora = Date.now();
  for (const d of docs) {
    const tipo = NOMBRE[d.t], n = Number(d.n);
    if (!tipo || !Number.isInteger(n) || n < 1) continue;
    const doc = tipo + ' ' + n;
    if (d.no) { pasos.push(env.DB.prepare('UPDATE api SET faltas=faltas+1, visto=? WHERE documento=?').bind(ahora, doc)); continue; }
    if (typeof d.pdf !== 'string') continue;
    const x = await documento(d.pdf).catch(() => null), bien = x && x.numero === n;
    if (!bien) console.warn('No se entendió ' + doc);
    avanzaron.add(tipo);
    // «conector» guarda lo que decía la extensión en ese momento, para poder comparar.
    pasos.push(env.DB.prepare(`INSERT INTO api (documento, tipo, numero, visto, fecha, crudo, conector) VALUES (?1,?2,?3,?4,?5,?6,
        (SELECT json_group_array(json_array(caja, nat, fecha, tercero, valor, asesor, detalle, factura, referencia, tasa, bolivares, comision, linea)) FROM pos WHERE documento=?1))
      ON CONFLICT (documento) DO UPDATE SET visto=excluded.visto, faltas=0, fecha=COALESCE(excluded.fecha, fecha), crudo=COALESCE(excluded.crudo, crudo)`)
      .bind(doc, tipo, n, ahora, bien ? x.fecha : null, bien ? JSON.stringify(x) : null));
  }
  pasos.push(env.DB.prepare("UPDATE ajustes SET valor=? WHERE clave='api_revisado'").bind(ahora));
  await env.DB.batch(pasos);
  await aplicar(env);
  return { pedir: await pendientes(env, !docs.length, avanzaron, Math.floor(Number(b.cupo) || 0)) };
}

export async function comparar(env, p) {
  const r = await env.DB.prepare('SELECT documento, faltas, crudo, conector FROM api ORDER BY documento LIMIT 400 OFFSET ?').bind(Number(p.get('desde')) || 0).all();
  return { filas: r.results };
}
