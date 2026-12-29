// Lectura de POS Gold por su API, sin navegador. El servidor de datos (aurita-datos) guarda la clave de POS Gold y hace las consultas;
// aquí se decide qué pedir, se entiende cada documento y se guarda.
import { documento } from './pdf.js';
import { sha256 } from './cripto.js';
import { exigir } from './falla.js';
import { filaApi } from './leer.js';
import { apuntarPos, diferencias, hoy } from './control.js';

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
      env.DB.prepare(`SELECT tipo, ${NUMERO} numero FROM pos WHERE fecha>=? AND tipo IN (${Object.keys(TIPOS).map((t) => `'${t}'`)}) AND documento NOT IN (SELECT documento FROM api WHERE crudo IS NOT NULL OR visto>${Date.now() - HORA / 6}) GROUP BY documento ORDER BY fecha DESC, numero DESC LIMIT ?`).bind(DESDE, Math.min(cupo, 150)),
      // Lo reciente se vuelve a leer: a veces lo corrigen o lo anulan después. Lo de hoy, en cada vuelta; lo de los últimos 5 días, cada 2 horas; lo anterior, una vez al día.
      env.DB.prepare('SELECT tipo, numero FROM api WHERE faltas<3 AND (visto<?5 OR ((fecha>=?1 OR crudo IS NULL) AND visto<?2) OR ((crudo IS NULL OR fecha>=?4) AND visto<?3)) ORDER BY crudo IS NOT NULL, fecha>=?4 DESC, fecha>=?1 DESC, visto LIMIT 30').bind(dia(5), Date.now() - 2 * HORA, Date.now() - HORA / 8, dia(0), Date.now() - 24 * HORA),
    ]);
    for (const x of [...nuevos.results, ...repaso.results]) lista.push([TIPOS[x.tipo], x.numero]);
    // Un número que se guardó tarde queda como hueco por debajo del último: se vuelve a pedir hasta que aparezca.
    const hay = new Set((await env.DB.prepare(`SELECT DISTINCT documento FROM (SELECT documento, tipo, ${NUMERO} n FROM pos UNION ALL SELECT documento, tipo, numero FROM api) x WHERE n > (SELECT value FROM json_each(?1) WHERE key=x.tipo) - 15`).bind(JSON.stringify(tope)).all()).results.map((x) => x.documento));
    for (let i = 1; i < 15; i++) for (const [tipo, id] of Object.entries(TIPOS)) if (tope[tipo] > i && !hay.has(tipo + ' ' + (tope[tipo] - i))) lista.push([id, tope[tipo] - i]);
  }
  return lista.slice(0, Math.max(0, cupo));
}

async function lector(env, req) {
  const llave = await sha256((req.headers.get('authorization') || '').replace(/^Bearer /, ''));
  const c = await env.DB.prepare("UPDATE conectores SET ultimo=? WHERE llave=? AND via='nube'").bind(Date.now(), llave).run();
  exigir(c.meta.changes, 401, 'Este lector no está autorizado.');
}

/** Lo que respondió la API sobre los traslados entre cajas. */
export async function lecturas(env, req, b) {
  await lector(env, req);
  const l = (Array.isArray(b.lecturas) ? b.lecturas : []).slice(0, 30);
  if (l.length) await env.DB.batch(l.map((x) => env.DB.prepare('INSERT OR REPLACE INTO lecturas (consulta, visto, estado, respuesta) VALUES (?,?,?,?)').bind(String(x.consulta).slice(0, 200), Date.now(), Number(x.estado) || 0, String(x.respuesta).slice(0, 4000))));
  return { ok: true };
}

/** El lector envía lo que consultó y recibe lo siguiente que debe consultar. */
export async function leido(env, req, b, alCambiar) {
  await lector(env, req);
  const docs = Array.isArray(b.docs) ? b.docs.slice(0, 200) : [], avanzaron = new Set(), pasos = [], ahora = Date.now();
  for (const d of docs) {
    const tipo = NOMBRE[d.t], n = Number(d.n);
    if (!tipo || !Number.isInteger(n) || n < 1) continue;
    const doc = tipo + ' ' + n;
    if (d.no) { pasos.push(env.DB.prepare('UPDATE api SET faltas=faltas+1, visto=? WHERE documento=?').bind(ahora, doc)); continue; }
    // POS Gold respondió otra cosa: queda anotado, sin tocar lo que ya se sabía.
    if (typeof d.error === 'string') { console.warn(doc + ': ' + d.error.slice(0, 120)); pasos.push(env.DB.prepare('UPDATE api SET motivo=?, visto=? WHERE documento=?').bind(d.error.slice(0, 300), ahora, doc)); continue; }
    if (typeof d.pdf !== 'string') continue;
    const x = await documento(d.pdf).catch(() => null), bien = x && (x.anulado || x.numero === n);
    if (!bien) console.warn('No se entendió ' + doc);
    avanzaron.add(tipo);
    // «conector» guarda lo que ya había en ese momento, para poder comparar.
    pasos.push(env.DB.prepare(`INSERT INTO api (documento, tipo, numero, visto, fecha, crudo, motivo, bueno, conector) VALUES (?1,?2,?3,?4,COALESCE(?5, (SELECT MIN(fecha) FROM pos WHERE documento=?1), ?7),?6,?8,CASE WHEN ?6 IS NULL THEN NULL ELSE ?4 END,
        (SELECT json_group_array(json_array(caja, nat, fecha, tercero, valor, asesor, detalle, factura, referencia, tasa, bolivares, comision, linea)) FROM pos WHERE documento=?1))
      ON CONFLICT (documento) DO UPDATE SET visto=excluded.visto, faltas=0, fecha=COALESCE(?5, fecha), crudo=COALESCE(excluded.crudo, crudo), motivo=excluded.motivo,
        previo=CASE WHEN excluded.crudo IS NULL THEN previo ELSE bueno END, bueno=COALESCE(excluded.bueno, bueno)`)
      .bind(doc, tipo, n, ahora, bien ? x.fecha || null : null, bien ? JSON.stringify(x) : null, dia(0), bien ? null : x?.motivo || 'No se pudo abrir'));
  }
  pasos.push(env.DB.prepare("UPDATE ajustes SET valor=? WHERE clave='api_revisado'").bind(ahora));
  await env.DB.batch(pasos);
  await alCambiar(await aplicar(env));
  await env.DB.prepare("UPDATE ajustes SET valor=MAX(valor, ?) WHERE clave='revisado' AND (SELECT valor FROM ajustes WHERE clave='api_activa')=1").bind(ahora).run();
  return { pedir: await pendientes(env, !docs.length, avanzaron, Math.floor(Number(b.cupo) || 0)) };
}

const nombre = (s) => String(s).normalize('NFD').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
const signo = (nat) => (nat === 'D' ? 1 : -1);
const mismoMonto = (valor, neto) => Math.abs(Math.abs(valor) / 100 - Math.abs(neto)) <= 0.5001;
const CAMPOS = ['caja', 'documento', 'tipo', 'nat', 'fecha', 'tercero', 'valor', 'asesor', 'detalle', 'factura', 'referencia', 'tasa', 'bolivares', 'comision', 'linea'];

const MIRAR = ['fecha', 'caja', 'valor', 'tercero', 'asesor', 'factura', 'detalle', 'referencia', 'tasa', 'bolivares', 'comision'];
/** Qué le hicieron a un documento en POS Gold desde la última lectura: [qué, cambios, efecto en cada caja], o nada. */
function rastro(l, x, antes, idDe) {
  const viejo = l.aplicado && JSON.parse(l.aplicado), fila = (d) => { const f = filaApi(l.documento, d, idDe(d.caja)); return { ...f, caja: idDe(d.caja) ?? d.caja, firmado: signo(f.nat) * f.valor }; };
  if (x.anulado) {
    const vivos = antes.filter((p) => p.valor);
    return vivos.length && ['Lo anularon o lo dejaron en cero en POS Gold', [['valor', vivos.reduce((t, p) => t + p.valor, 0), 0]], vivos.map((p) => [p.caja, -signo(p.nat) * p.valor])];
  }
  const f = fila(x);
  // Un documento nuevo sale en blanco, igual que uno anulado, hasta que le ponen monto.
  if (!viejo || (viejo.anulado && !antes.length)) return !antes.length && x.fecha < hoy(Date.now() - 2 * HORA) && ['Lo hicieron en POS Gold con fecha atrasada', [['fecha', null, f.fecha], ['valor', null, f.valor]], [[f.caja, f.firmado]]];
  if (viejo.anulado) return ['Volvieron a ponerle monto en POS Gold', [['valor', 0, f.valor]], [[f.caja, f.firmado]]];
  const v = fila(viejo), c = diferencias(Object.fromEntries(MIRAR.map((k) => [k, v[k]])), Object.fromEntries(MIRAR.map((k) => [k, f[k]])));
  if (!c.length) return null;
  const efecto = v.caja !== f.caja ? [[v.caja, -v.firmado], [f.caja, f.firmado]] : v.firmado !== f.firmado ? [[f.caja, f.firmado - v.firmado]] : [];
  return ['Lo cambiaron en POS Gold', c, efecto];
}

/** Pasa a los movimientos lo que se leyó. Devuelve las cajas que cambiaron. Mientras api_activa sea 0, solo se compara. */
export async function aplicar(env) {
  const [activa, leidos, cajas] = (await env.DB.batch([
    env.DB.prepare("SELECT valor FROM ajustes WHERE clave='api_activa'"),
    // Si POS Gold dice tres veces seguidas que un documento ya no existe, cuenta como anulado.
    env.DB.prepare(`SELECT documento, numero, aplicado, previo, CASE WHEN faltas>=3 THEN '{"anulado":true}' ELSE crudo END crudo FROM api WHERE (crudo IS NOT NULL OR faltas>=3) AND aplicado IS NOT CASE WHEN faltas>=3 THEN '{"anulado":true}' ELSE crudo END LIMIT 200`),
    env.DB.prepare('SELECT id, nombre FROM cajas'),
  ])).map((x) => x.results);
  if (!activa[0]?.valor || !leidos.length) return [];
  const idCaja = new Map(cajas.map((c) => [nombre(c.nombre), c.id])), pasos = [], tocadas = new Set(), saldo = new Map();
  const mover = (caja, n) => { tocadas.add(caja); if (n) saldo.set(caja, (saldo.get(caja) || 0) + n); };
  const deAntes = Map.groupBy((await env.DB.prepare('SELECT * FROM pos WHERE documento IN (SELECT value FROM json_each(?))').bind(JSON.stringify(leidos.map((l) => l.documento))).all()).results, (x) => x.documento);
  for (const l of leidos) {
    const x = JSON.parse(l.crudo), antes = deAntes.get(l.documento) || [];
    pasos.push(env.DB.prepare('UPDATE api SET aplicado=? WHERE documento=?').bind(l.crudo, l.documento));
    const r = rastro(l, x, antes, (n) => idCaja.get(nombre(n)));
    if (r) pasos.push(apuntarPos(env, l.documento, ...r, undefined, l.aplicado ? l.previo : null));
    if (x.anulado) {
      for (const p of antes) if (p.valor) { mover(p.caja, -signo(p.nat) * p.valor); pasos.push(env.DB.prepare("UPDATE pos SET valor=0, huella='api' WHERE id=?").bind(p.id)); }
      continue;
    }
    if (!idCaja.has(nombre(x.caja))) {
      const id = Math.max(1000, ...idCaja.values()) + 1;
      idCaja.set(nombre(x.caja), id);
      pasos.push(env.DB.prepare('INSERT INTO cajas (id, nombre, orden) VALUES (?,?,99)').bind(id, x.caja.slice(0, 80)));
    }
    const caja = idCaja.get(nombre(x.caja)), f = { ...filaApi(l.documento, x, caja), caja };
    if (antes.length > 1) continue; // Un documento con varias líneas de caja no cabe en el PDF: vale lo que ya había.
    const p = antes[0];
    if (p) {
      const propio = p.huella === 'api';
      if (mismoMonto(p.valor, x.neto) && !(propio && f.exacto)) f.valor = p.valor;
      // Lo que trajo la antigua extensión tenía cada dato en su columna: esa fila solo se cambia si en POS Gold cambiaron algo.
      if (!propio && ['caja', 'nat', 'fecha', 'tercero', 'valor', 'referencia', 'bolivares', 'tasa', 'comision'].every((k) => p[k] === f[k])) continue;
      f.linea ||= p.linea;
      mover(p.caja, -signo(p.nat) * p.valor);
      pasos.push(env.DB.prepare(`UPDATE pos SET ${CAMPOS.map((k) => k + '=?')}, huella='api' WHERE id=?`).bind(...CAMPOS.map((k) => f[k]), p.id));
    } else {
      // Va después de todo lo que trajo la antigua extensión.
      const id = caja + ':' + (9e11 + Object.keys(TIPOS).indexOf(f.tipo) * 1e7 + l.numero);
      pasos.push(env.DB.prepare(`INSERT INTO pos (id, ${CAMPOS}, huella) VALUES (?, ${CAMPOS.map(() => '?')}, 'api')`).bind(id, ...CAMPOS.map((k) => f[k])));
    }
    mover(caja, signo(f.nat) * f.valor);
  }
  for (const [caja, n] of saldo) if (n) pasos.push(env.DB.prepare('UPDATE cajas SET saldo=saldo+? WHERE id=?').bind(n, caja));
  await env.DB.batch(pasos);
  return [...tocadas];
}

/** Lo anotado aquí que ya apareció en POS Gold deja de estar pendiente; si allá lo quitaron, vuelve a estarlo. */
export const unir = (env, caja) => [
  env.DB.prepare('UPDATE anotados SET documento=NULL WHERE caja=? AND documento IS NOT NULL AND NOT EXISTS (SELECT 1 FROM pos WHERE pos.documento=anotados.documento)').bind(caja),
  env.DB.prepare(`UPDATE anotados SET documento=(SELECT p.documento FROM pos p WHERE p.caja=anotados.caja AND p.referencia=anotados.referencia AND p.nat=(CASE anotados.sentido WHEN 'entra' THEN 'D' ELSE 'C' END)
      AND (CASE anotados.moneda WHEN 'VES' THEN p.bolivares=anotados.monto ELSE ABS(p.valor-anotados.dolares)<=5 END)
      AND p.fecha BETWEEN date(anotados.fecha,'-5 day') AND date(anotados.fecha,'+30 day') ORDER BY p.id LIMIT 1)
    WHERE caja=? AND documento IS NULL AND anulado IS NULL AND referencia<>''`).bind(caja),
];

/** Lo que dice la API contra lo que ya había, documento por documento. */
export async function comparar(env) {
  const traslados = (await env.DB.prepare('SELECT * FROM lecturas ORDER BY consulta').all()).results;
  const [docs, cajas] = (await env.DB.batch([env.DB.prepare('SELECT documento, faltas, visto, crudo, conector, motivo FROM api'), env.DB.prepare('SELECT id, nombre FROM cajas')])).map((x) => x.results);
  const idCaja = new Map(cajas.map((c) => [nombre(c.nombre), c.id])), r = { traslados, leidos: docs.length, sin_entender: [], motivos: {}, nuevos: 0, varias_lineas: 0, comparados: 0, iguales: 0, anulados: 0, sin_centavos: 0, centavos: 0, distintos: {} };
  for (const d of docs) {
    if (!d.crudo) { r.sin_entender.push(d.documento); r.motivos[d.documento] = { trae: d.motivo, no_existe: d.faltas, visto: d.visto }; continue; }
    const x = JSON.parse(d.crudo), c = JSON.parse(d.conector || '[]'), caja = idCaja.get(nombre(x.caja)), f = filaApi(d.documento, x, caja);
    if (x.anulado) r.anulados++;
    if (!c.length) { r.nuevos++; continue; }
    if (c.length > 1) { r.varias_lineas++; continue; }
    r.comparados++;
    const [ca, nat, fecha, tercero, valor, asesor, detalle, factura, referencia, tasa, bolivares, comision, linea] = c[0], de = { caja: ca, nat, fecha, tercero, valor, asesor, detalle, factura, referencia, tasa, bolivares, comision, linea };
    let igual = true;
    if (x.anulado) { if (valor) { igual = false; (r.distintos.anulado ||= []).push([d.documento, valor]); } } else {
      if (!f.exacto && mismoMonto(valor, x.neto)) { r.sin_centavos++; r.centavos += Math.abs(valor - f.valor); }
      f.caja = caja;
      for (const k of Object.keys(de)) if (k === 'valor' ? !mismoMonto(valor, x.neto) || (f.exacto && Math.abs(valor - f.valor) > 1) : de[k] !== f[k]) { igual = false; (r.distintos[k] ||= []).push([d.documento, de[k], f[k]]); }
    }
    if (igual) r.iguales++;
  }
  return r;
}
