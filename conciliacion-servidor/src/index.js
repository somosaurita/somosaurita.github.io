// Conciliación: el dinero que entra y sale por cada caja, en bolívares y en dólares.
// La fuente es POS Gold (solo lectura, llega por su API). Aquí se añade lo que allá no cabe:
// el saldo en bolívares, si la tasa es negociada o personal, notas, y lo que aún no se ha reportado.
import * as acceso from './acceso.js';
import { Falla, exigir } from './falla.js';
import { leido, comparar, unir } from './api.js';
import { observacion, facturas } from './leer.js';
import * as cruces from './cruces.js';
import * as control from './control.js';
import { abierto, apuntar, diferencias } from './control.js';
import { crearLector, conectar, puedeConectar } from './lector.js';

const SENTIDO = { RC: 'entra', RCBS: 'entra', RCEBC: 'entra', GV: 'sale', GF: 'sale', GP: 'sale', PP: 'sale', TRC: 'traslado' };
const TASAS = ['negociada', 'personal'], LINEAS = ['', 'italiana', 'miller', 'ebc', 'maracaibo'];
// Así escribe el equipo los números en su hoja; a la derecha, como los llama POS Gold.
const ALIAS = { RCBN: 'RCBS', RCB: 'RC', EBC: 'RCEBC' };
const texto = (x, n) => String(x ?? '').trim().slice(0, n);
const centavos = (x) => Math.round(Number(x) * 100);
const entero = (n) => Number.isSafeInteger(n) && Math.abs(n) <= 1e15;
// El 31 de febrero no existe, aunque JavaScript lo acepte.
const fechaReal = (f) => { const d = new Date(f + 'T00:00Z'); return /^\d{4}-\d\d-\d\d$/.test(f) && !isNaN(d) && d.toISOString().startsWith(f); };

const subir = (env) => env.DB.prepare("UPDATE ajustes SET valor=valor+1 WHERE clave='version'");

// Un mismo pago en bolívares puede repartirse en varios recibos (un IT y un EBC, por ejemplo) con la misma
// referencia, tasa y monto. Los bolívares entraron una sola vez: cuenta=1 marca el único que se suma.
// Un documento en $0 está anulado en POS Gold: sus bolívares no cuentan.
// Lo corregido en «notas» manda sobre lo que se pegó en POS Gold.
// El saldo en bolívares parte del cierre del 21-dic.
const CIERRE = '2026-12-21';
// A veces en POS Gold hacen un traslado del banco y no escriben los bolívares. El dinero salió igual: se cuenta con la tasa más usada ese día (o el último día con tasa)
// y queda marcado como calculado hasta que los escriban.
const SIN_BS = `(p.tipo='TRC' AND p.fecha>'${CIERRE}' AND COALESCE(n.bolivares, p.bolivares) IS NULL AND p.caja IN (SELECT id FROM cajas WHERE bolivares=1))`;
const TASA_DIA = '(SELECT q.tasa FROM pos q WHERE q.tasa>0 AND q.bolivares>0 AND q.fecha<=p.fecha GROUP BY q.fecha, q.tasa ORDER BY q.fecha DESC, COUNT(*) DESC, q.tasa DESC LIMIT 1)';
const corregido = (y) => `SELECT p.id, p.caja, p.documento, p.tipo, p.nat, p.fecha, p.tercero, p.valor, p.asesor, p.detalle, p.factura, p.referencia,
    CAST(substr(p.id, instr(p.id, ':') + 1) AS INTEGER) orden, COALESCE(n.tasa, p.tasa, CASE WHEN ${SIN_BS} THEN ${TASA_DIA} END) tasa, COALESCE(n.bolivares, p.bolivares, CASE WHEN ${SIN_BS} THEN CAST(ROUND(p.valor*COALESCE(n.tasa, ${TASA_DIA})) AS INTEGER) END) bolivares, ${SIN_BS} calculado, p.comision, n.comision puesta,
    COALESCE(n.linea, p.linea) linea, COALESCE(n.tasa_tipo, '') tasa_tipo, COALESCE(n.nota, '') nota, COALESCE(n.por, '') nota_por, (n.tasa IS NOT NULL OR n.bolivares IS NOT NULL OR n.comision IS NOT NULL) corregido, x.chat, x.por chat_por, x.cuando chat_cuando,
    CASE WHEN p.referencia='' OR COALESCE(n.bolivares, p.bolivares) IS NULL THEN p.id WHEN n.bolivares IS NOT NULL THEN p.documento ELSE '' END suelto
  FROM pos p LEFT JOIN notas n ON n.documento=p.documento LEFT JOIN cruces x ON x.documento=p.documento WHERE p.valor<>0 ${y}`;
const movimientos = (y = '') => `SELECT id, caja, documento, tipo, nat, fecha, tercero, valor, asesor, detalle, factura, referencia, orden, tasa, bolivares, linea, tasa_tipo, nota, nota_por, corregido, calculado,
    COALESCE(MAX(puesta) OVER g, comision) comision, ROW_NUMBER() OVER (g ORDER BY valor DESC, id) cuenta, COUNT(*) OVER g reparto, SUM(valor) OVER g valor_total, MAX(chat) OVER g chat, MAX(chat_por) OVER g chat_por, MAX(chat_cuando) OVER g chat_cuando
  FROM (${corregido(y)}) WINDOW g AS (PARTITION BY caja, nat, referencia, tasa, bolivares, suelto)`;
// Lo que un documento mueve en el banco: los bolívares y, además, la comisión que se queda el banco.
const MUEVE = `CASE WHEN cuenta=1 THEN CASE nat WHEN 'D' THEN 1 ELSE -1 END * COALESCE(bolivares, 0) - COALESCE(comision, 0) ELSE 0 END`;
const SUMA_POS = `COALESCE((SELECT SUM(${MUEVE}) FROM (${movimientos()}) WHERE caja=c.id AND bolivares IS NOT NULL), 0)`;
const SUMA_BS = `${SUMA_POS}
  + COALESCE((SELECT SUM(CASE WHEN a.sentido='entra' THEN a.monto-a.comision WHEN a.destino=c.id THEN a.monto ELSE -a.monto-a.comision END) FROM anotados a
      WHERE a.moneda='VES' AND a.documento IS NULL AND a.anulado IS NULL AND (a.caja=c.id OR a.destino=c.id)), 0)`;

// Los traslados entre cajas no salen por la API: mientras no aparezcan en POS Gold, vale lo anotado aquí.
const TRASLADOS = (campo, y = '') => `COALESCE((SELECT SUM(CASE WHEN a.destino=c.id THEN a.${campo} ELSE -a.${campo} END) FROM anotados a
  WHERE a.tipo='TRC' AND a.documento IS NULL AND a.anulado IS NULL AND (a.caja=c.id OR a.destino=c.id) ${y}), 0)`;
const TRASLADOS_BS = `COALESCE((SELECT SUM(CASE WHEN a.destino=c.id THEN a.monto ELSE -a.monto-a.comision END) FROM anotados a
  WHERE a.tipo='TRC' AND a.moneda='VES' AND a.documento IS NULL AND a.anulado IS NULL AND (a.caja=c.id OR a.destino=c.id) AND a.fecha<=p.fecha), 0)`;
const SALDO = `c.saldo + ${TRASLADOS('dolares')}`;
// Con el saldo calculado solo (bs_auto): una caja no puede deber dinero. Si sale en negativo, eso salió del banco en un traslado que POS Gold no entrega,
// y se descuenta a la última tasa hasta que lo anoten. Menos de $1 son centavos de una caja vieja, no un traslado.
const SIN_ANOTAR = `CASE WHEN c.bs_auto=1 THEN CAST(ROUND(COALESCE((SELECT SUM(-s) FROM (SELECT ${SALDO} s FROM cajas c WHERE c.bolivares=0) WHERE s<-100), 0)
  * COALESCE((SELECT tasa FROM pos WHERE tasa>0 AND bolivares>0 ORDER BY fecha DESC, id DESC LIMIT 1), 0)) AS INTEGER) ELSE 0 END`;

// Corregir algo de antes del cierre cambia cómo se ve ese día, no lo que hay hoy en el banco.
const sinMover = (env, vieja, pasos) => {
  const mover = (s) => env.DB.prepare(`UPDATE cajas AS c SET ajuste_bs=ajuste_bs ${s} (${SUMA_BS}) WHERE bolivares=1 AND bs_auto=1 AND ajuste_bs IS NOT NULL`);
  return vieja ? [mover('+'), ...pasos, mover('-')] : pasos;
};

async function ponerNota(env, u, b) {
  const doc = texto(b.documento, 40);
  exigir(b.tasa_tipo === '' || TASAS.includes(b.tasa_tipo), 400, 'La tasa es negociada o personal.');
  const [{ results: [de] }, { results: [n] }] = await env.DB.batch([
    env.DB.prepare('SELECT MAX(tasa) tasa, MAX(bolivares) bolivares, MAX(comision) comision, MAX(linea) linea, MAX(fecha) fecha FROM pos WHERE documento=? HAVING COUNT(*)>0').bind(doc),
    env.DB.prepare('SELECT * FROM notas WHERE documento=?').bind(doc)]);
  exigir(de, 404, 'No encontré ese documento.');
  await abierto(env, de.fecha);
  const l = texto(b.linea, 20);
  exigir(LINEAS.includes(l), 400, 'Elige de quién es el ingreso.');
  // Solo se guarda lo que es distinto de POS Gold; así, si allá lo corrigen, se ve lo nuevo.
  const puesto = (x, antes, f) => {
    if (x === undefined) return null;
    const n = x === '' || x === null ? 0 : f(x);
    exigir(Number.isFinite(n) && n >= 0 && n <= 1e15, 400, 'Revisa los números.');
    return n === (antes ?? 0) ? null : n;
  };
  const tasa = puesto(b.tasa, de.tasa, Number), bolivares = puesto(b.bolivares, de.bolivares, centavos), comision = de.comision == null && String(b.comision ?? '').trim() !== '' && Number(b.comision) === 0 ? 0 : puesto(b.comision, de.comision, centavos);
  exigir(tasa !== 0 && bolivares !== 0, 400, 'La tasa y los bolívares no pueden quedar en cero.');
  const vale = (x) => ({ bolivares: x?.bolivares ?? de.bolivares, tasa: x?.tasa ?? de.tasa, comision: x?.comision ?? de.comision, linea: x?.linea ?? de.linea, tasa_tipo: x?.tasa_tipo || '', nota: x?.nota || '' });
  const cambio = diferencias(vale(n), vale({ bolivares, tasa, comision, linea: l, tasa_tipo: b.tasa_tipo, nota: texto(b.nota, 500) }));
  await env.DB.batch([
    ...sinMover(env, de.fecha <= CIERRE, [env.DB.prepare('INSERT OR REPLACE INTO notas (documento, tasa_tipo, nota, linea, tasa, bolivares, comision, por, cuando) VALUES (?,?,?,?,?,?,?,?,?)')
      .bind(doc, b.tasa_tipo, texto(b.nota, 500), l === de.linea ? null : l, tasa, bolivares, comision, u.nombre, Date.now())]),
    ...(cambio.length ? [apuntar(env, u, doc, 'Cambió', cambio)] : []),
    subir(env),
  ]);
}

// Revisa un movimiento anotado a mano y lo deja listo para guardar; sirve igual para crear y para editar.
async function revisar(env, b, editando) {
  const sentido = Object.hasOwn(SENTIDO, b.tipo) && SENTIDO[b.tipo];
  exigir(sentido, 400, 'Elige el tipo de movimiento.');
  exigir(fechaReal(String(b.fecha)), 400, 'Revisa la fecha.');
  exigir(/^[\w-]{16,64}$/.test(b.pedido), 400, 'Recarga la página e intenta de nuevo.');
  exigir(['VES', 'COP', 'USD'].includes(b.moneda), 400, 'Elige la moneda.');
  const caja = await env.DB.prepare('SELECT * FROM cajas WHERE id=?').bind(Number(b.caja)).first();
  exigir(caja, 400, 'Elige la caja.');
  let destino = null;
  if (sentido === 'traslado') {
    destino = await env.DB.prepare('SELECT * FROM cajas WHERE id=?').bind(Number(b.destino)).first();
    exigir(destino && destino.id !== caja.id, 400, 'Elige a qué caja llega.');
  }
  const monto = centavos(b.monto), enDolares = b.moneda === 'USD', tasa = enDolares ? 1 : Number(b.tasa), comision = centavos(b.comision || 0);
  exigir(entero(monto) && monto > 0, 400, 'Escribe el monto.');
  exigir(Number.isFinite(tasa) && tasa > 0, 400, 'Escribe la tasa.');
  // POS Gold no dice el tipo de tasa de un traslado: ahí puede quedar sin marcar.
  exigir(enDolares || TASAS.includes(b.tasa_tipo) || (sentido === 'traslado' && !b.tasa_tipo), 400, 'Di si la tasa es negociada o personal.');
  exigir(entero(comision) && comision >= 0, 400, 'Revisa la comisión.');
  const c = Object.fromEntries(['quien', 'banco', 'asesor', 'factura', 'referencia'].map((k) => [k, texto(b[k], 120)]));
  exigir(sentido === 'traslado' || c.quien, 400, sentido === 'entra' ? 'Falta quién pagó.' : 'Falta a quién se le pagó.');
  exigir(sentido !== 'entra' || c.asesor, 400, 'Falta el asesor que lo recibió.');
  // Un traslado guarda su número de POS Gold, para saber cuáles faltan y no anotar el mismo dos veces.
  if (sentido === 'traslado' && c.factura) {
    const n = /^(?:TRC)?[\s-]*(\d+)$/i.exec(c.factura);
    exigir(n, 400, 'Escribe el número como TRC 237.');
    c.factura = 'TRC ' + Number(n[1]);
    exigir(!await env.DB.prepare("SELECT 1 FROM pos WHERE documento=?1 UNION ALL SELECT 1 FROM anotados WHERE tipo='TRC' AND factura=?1 AND anulado IS NULL AND pedido<>?2").bind(c.factura, b.pedido).first(), 400, `El ${c.factura} ya está anotado.`);
  }
  // Misma referencia y mismo monto: casi siempre es el mismo pago anotado dos veces.
  if (c.referencia && !b.repetido) {
    const r = await env.DB.prepare('SELECT por FROM anotados WHERE referencia=? AND monto=? AND moneda=? AND caja=? AND anulado IS NULL AND pedido<>?').bind(c.referencia, monto, b.moneda, caja.id, b.pedido).first()
      || (!editando && b.moneda === 'VES' && await env.DB.prepare('SELECT documento por FROM pos WHERE referencia=? AND bolivares=? AND caja=?').bind(c.referencia, monto, caja.id).first());
    exigir(!r, 409, r && `Ya hay un movimiento con esa referencia y ese monto (${r.por}).`);
  }
  return { tipo: b.tipo, sentido, fecha: b.fecha, caja: caja.id, destino: destino && destino.id, moneda: b.moneda, monto, tasa, tasa_tipo: enDolares ? '' : b.tasa_tipo || '', comision, dolares: Math.round(monto / tasa), ...c, nota: texto(b.nota, 500) };
}

// Calcular un mes ocupa la base casi medio segundo, y ella atiende de una en una. Mientras la versión no cambie, vale lo ya calculado.
const MESES = new Map();
function guardarMes(mes, v, d) {
  MESES.delete(mes); MESES.set(mes, { v, d });
  if (MESES.size > 6) MESES.delete(MESES.keys().next().value);
  return d;
}

const RUTAS = {
  'GET datos': async (env, u, p) => {
    const mes = p.get('mes');
    exigir(/^\d{4}-(0[1-9]|1[0-2])$/.test(mes), 400, 'Elige un mes.');
    const aj = Object.fromEntries((await env.DB.prepare('SELECT * FROM ajustes').all()).results.map((x) => [x.clave, x.valor]));
    const comun = { v: aj.version, revisado: aj.revisado, ahora: Date.now(), vivo: aj.cajas_vivo, cerrada: aj.cajas_cerrada, desde: aj.cajas_desde };
    if (p.get('v') === String(aj.version)) return { ...comun, igual: true };
    const yo = { nombre: u.nombre, invita: !!u.invita, aviso: u.aviso === 1, conecta: puedeConectar(u) }, hecho = MESES.get(mes);
    if (hecho?.v === aj.version) return { ...comun, yo, ...hecho.d };
    const [pos, anotados, cajas, cuadres, cierres, cuadradas, ultimo] = await env.DB.batch([
      // saldo y saldo_bs: cómo quedó la caja después de cada movimiento, como en la hoja.
      // Se va del saldo de hoy hacia atrás, para leer solo desde el mes pedido.
      // revisar: los bolívares entre la tasa no dan los dólares del recibo.
      env.DB.prepare(`WITH c AS MATERIALIZED (SELECT id, saldo, CASE WHEN bolivares=1 AND ajuste_bs IS NOT NULL THEN ajuste_bs + ${SUMA_POS} END base FROM cajas c)
        SELECT * FROM (SELECT p.documento, p.tipo, p.nat, p.fecha, p.caja, p.tercero, p.valor, p.asesor, p.detalle, p.factura, p.referencia, p.tasa, p.bolivares, p.comision, p.linea,
          p.cuenta, p.reparto, p.valor_total, p.tasa_tipo, p.nota, p.nota_por, p.corregido, p.calculado, p.orden, p.chat, p.chat_por, p.chat_cuando,
          (${cruces.ES_PAGO('p.')} AND ${cruces.ES_CLIENTE('p.tercero')} AND p.chat IS NULL AND p.cuenta=1 AND p.fecha>='${cruces.DESDE}') por_cruzar,
          (p.nat='D' AND p.tipo LIKE 'RC%' AND p.detalle LIKE 'PENDIENTE%') pendiente,
          (p.tasa IS NOT NULL AND p.bolivares IS NOT NULL AND ABS(p.bolivares/p.tasa-p.valor_total)>100) revisar,
          (p.nat='D' AND p.tipo LIKE 'RC%' AND p.linea='' AND p.nota='' AND p.bolivares IS NOT NULL AND c.base IS NOT NULL AND p.fecha>='2026-12-01') al_reves,
          c.saldo - COALESCE(SUM(CASE p.nat WHEN 'D' THEN p.valor ELSE -p.valor END) OVER despues, 0) + ${TRASLADOS('dolares', 'AND a.fecha<=p.fecha')} saldo,
          c.base - COALESCE(SUM(p.mueve) OVER despues, 0) + ${TRASLADOS_BS} saldo_bs
        FROM (SELECT *, CASE WHEN bolivares IS NULL THEN 0 ELSE ${MUEVE} END mueve FROM (${movimientos('AND p.fecha>=?')})) p JOIN c ON c.id=p.caja
        WINDOW despues AS (PARTITION BY p.caja ORDER BY p.fecha DESC, p.orden DESC ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING)) WHERE fecha<=? ORDER BY fecha DESC, orden DESC`).bind(mes + '-01', mes + '-31'),
      // Lo que falta en POS Gold se ve siempre, sea del mes que sea.
      env.DB.prepare("SELECT * FROM anotados WHERE documento IS NULL AND anulado IS NULL AND (tipo<>'TRC' OR fecha LIKE ?) ORDER BY fecha DESC, id DESC").bind(mes + '-%'),
      env.DB.prepare(`SELECT c.id, c.nombre, c.bolivares, ${SALDO} saldo, CASE WHEN c.bolivares=1 AND c.ajuste_bs IS NOT NULL THEN c.ajuste_bs + ${SUMA_BS} - (${SIN_ANOTAR}) END saldo_bs, c.bs_auto, ${SIN_ANOTAR} sin_anotar FROM cajas c ORDER BY c.orden, c.id`),
      env.DB.prepare('SELECT caja, fecha, sistema, contado, por, MAX(cuando) cuando FROM cuadres GROUP BY caja'),
      env.DB.prepare('SELECT mes, por, cuando FROM cierres'),
      env.DB.prepare('SELECT cuando, por, mal FROM cuadradas ORDER BY cuando DESC LIMIT 1'),
      env.DB.prepare("SELECT MAX(fecha) fecha FROM pos WHERE tipo<>'TRC' AND valor<>0"),
    ]);
    return { ...comun, yo, ...guardarMes(mes, aj.version, { pos: pos.results, anotados: anotados.results, cajas: cajas.results, cuadres: cuadres.results,
      cierres: cierres.results, cuadrada: cuadradas.results[0] || null, ultimo: ultimo.results[0]?.fecha || '' }) };
  },

  'POST nota': async (env, u, p, b) => { await ponerNota(env, u, b); return { ok: true }; },

  // POS Gold no trae la comisión de casi ningún gasto ni traslado: aquí se dice cuánto cobró el banco (cero = no cobró).
  'POST comisiones': async (env, u, p, b) => {
    const lista = (Array.isArray(b.lista) ? b.lista : []).map((x) => [texto(x.documento, 40), x.comision === '' || x.comision == null ? NaN : centavos(x.comision)]);
    exigir(lista.length && lista.length <= 100 && lista.every(([, c]) => entero(c) && c >= 0), 400, 'Revisa la comisión.');
    const hay = new Map((await env.DB.prepare('SELECT documento, MAX(fecha) fecha, MAX(bolivares) bs, COALESCE((SELECT comision FROM notas n WHERE n.documento=pos.documento), MAX(comision)) comision FROM pos WHERE valor<>0 AND documento IN (SELECT value FROM json_each(?)) GROUP BY documento').bind(JSON.stringify(lista.map(([d]) => d))).all()).results.map((x) => [x.documento, x]));
    for (const [d, c] of lista) {
      exigir(hay.get(d)?.bs, 404, `${d} no tiene bolívares.`);
      exigir(c < hay.get(d).bs / 5, 400, `La comisión de ${d} es demasiado alta.`);
    }
    await abierto(env, ...[...hay.values()].map((x) => x.fecha));
    const poner = ([d, c]) => env.DB.prepare("INSERT INTO notas (documento, tasa_tipo, nota, comision, por, cuando) VALUES (?,'','',?,?,?) ON CONFLICT (documento) DO UPDATE SET comision=excluded.comision, por=excluded.por, cuando=excluded.cuando").bind(d, c, u.nombre, Date.now());
    const vieja = ([d]) => hay.get(d).fecha <= CIERRE, antes = lista.filter(vieja);
    await env.DB.batch([...sinMover(env, antes.length, antes.map(poner)), ...lista.filter((x) => !vieja(x)).map(poner), ...lista.filter(([d, c]) => hay.get(d).comision !== c).map(([d, c]) => apuntar(env, u, d, 'Cambió', [['comision', hay.get(d).comision, c]])), subir(env)]);
    return { ok: true };
  },

  'POST anotar': async (env, u, p, b) => {
    const f = await revisar(env, b), k = Object.keys(f), ahora = Date.now();
    await abierto(env, f.fecha);
    // «pedido» es único: si la red falla y se envía otra vez, no se duplica.
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO anotados (pedido, creado, por, ${k}) VALUES (?,?,?${',?'.repeat(k.length)}) ON CONFLICT (pedido) DO NOTHING`)
        .bind(b.pedido, ahora, u.nombre, ...k.map((x) => f[x])),
      env.DB.prepare("INSERT INTO historial (cuando, por, clave, que) SELECT ?2, ?3, 'a'||id, 'Anotó el movimiento' FROM anotados WHERE pedido=?1 AND creado=?2").bind(b.pedido, ahora, u.nombre),
      subir(env),
    ]);
    return { ok: true };
  },

  // Cambia solo lo que se tocó en la pantalla: así dos personas pueden corregir datos distintos del mismo movimiento.
  'POST editar': async (env, u, p, b) => {
    const cambios = b.cambios && typeof b.cambios === 'object' ? b.cambios : {}, tocados = Object.keys(cambios);
    const solo = (l) => exigir(tocados.length && tocados.every((k) => l.includes(k)), 400, 'Ese dato viene de POS Gold y se cambia allá.');
    if (b.documento) {
      solo(['nota', 'linea', 'tasa_tipo', 'tasa', 'bolivares', 'comision']);
      const doc = texto(b.documento, 40);
      const [{ results: [de] }, { results: [n] }] = await env.DB.batch([
        env.DB.prepare('SELECT MAX(tasa) tasa, MAX(bolivares) bolivares, MAX(comision) comision, MAX(linea) linea FROM pos WHERE documento=? HAVING COUNT(*)>0').bind(doc),
        env.DB.prepare('SELECT * FROM notas WHERE documento=?').bind(doc)]);
      exigir(de, 404, 'No encontré ese documento.');
      const ya = (k) => n?.[k] ?? de[k], unidades = (x) => (x == null ? '' : x / 100);
      const nuevo = { tasa_tipo: n?.tasa_tipo || '', nota: n?.nota || '', linea: ya('linea'), tasa: ya('tasa'), bolivares: unidades(ya('bolivares')), comision: unidades(ya('comision')), ...cambios, documento: doc };
      if ('comision' in cambios) exigir(!Number(nuevo.comision) || Number(nuevo.comision) < Number(nuevo.bolivares) / 5, 400, 'Esa comisión es demasiado alta.');
      await ponerNota(env, u, nuevo);
      return { ok: true };
    }
    solo(['tipo', 'fecha', 'caja', 'destino', 'moneda', 'monto', 'tasa', 'tasa_tipo', 'comision', 'quien', 'banco', 'asesor', 'factura', 'referencia', 'nota']);
    const a = await env.DB.prepare('SELECT * FROM anotados WHERE id=? AND documento IS NULL AND anulado IS NULL').bind(Number(b.id)).first();
    exigir(a, 404, 'Ese movimiento ya está en POS Gold o fue anulado.');
    const f = await revisar(env, { ...a, monto: a.monto / 100, comision: a.comision / 100, ...cambios, pedido: a.pedido,
      repetido: b.repetido || !['referencia', 'monto', 'moneda', 'caja'].some((k) => k in cambios) }, true), k = Object.keys(f);
    await abierto(env, a.fecha, f.fecha);
    const cambio = diferencias(a, f);
    // Si con la corrección ya coincide con un documento de POS Gold, quedan unidos.
    const r = await env.DB.batch([
      env.DB.prepare(`UPDATE anotados SET ${k.map((x) => x + '=?')}, editado=? WHERE id=? AND documento IS NULL AND anulado IS NULL`).bind(...k.map((x) => f[x]), `${u.nombre}, ${new Date().toISOString()}`, a.id),
      ...unir(env, f.caja), ...(cambio.length ? [apuntar(env, u, 'a' + a.id, 'Cambió', cambio)] : []), subir(env),
      env.DB.prepare('SELECT documento FROM anotados WHERE id=?').bind(a.id)]);
    exigir(r[0].meta.changes, 404, 'Ese movimiento ya está en POS Gold o fue anulado.');
    return { ok: true, unido: r.at(-1).results[0].documento };
  },

  'POST anular': async (env, u, p, b) => {
    const motivo = texto(b.motivo, 300);
    exigir(motivo, 400, 'Escribe por qué se anula.');
    await abierto(env, (await env.DB.prepare('SELECT fecha FROM anotados WHERE id=?').bind(Number(b.id)).first())?.fecha);
    const r = await env.DB.prepare('UPDATE anotados SET anulado=? WHERE id=? AND anulado IS NULL').bind(`${new Date().toISOString()} ${u.nombre}: ${motivo}`, Number(b.id)).run();
    exigir(r.meta.changes, 404, 'Ese movimiento ya estaba anulado.');
    await env.DB.batch([apuntar(env, u, 'a' + Number(b.id), 'Anuló el movimiento', [['motivo', null, motivo]]), subir(env)]);
    return { ok: true };
  },

  // Se une solo lo que tiene referencia; lo demás se une aquí con el número de POS Gold.
  'POST reportado': async (env, u, p, b) => {
    const doc = texto(b.documento, 40).toUpperCase().replace(/^([A-Z]+)[\s-]*(\d+)$/, (x, t, n) => (Object.hasOwn(ALIAS, t) ? ALIAS[t] : t) + ' ' + n);
    const a = await env.DB.prepare('SELECT caja FROM anotados WHERE id=? AND documento IS NULL AND anulado IS NULL').bind(Number(b.id)).first();
    exigir(a, 404, 'Ese movimiento ya no está pendiente.');
    exigir(await env.DB.prepare('SELECT 1 FROM pos WHERE documento=? AND caja=?').bind(doc, a.caja).first(), 404, 'No veo ese documento de POS Gold en esta caja. Escríbelo como RCBS 4127.');
    await env.DB.batch([env.DB.prepare('UPDATE anotados SET documento=? WHERE id=?').bind(doc, Number(b.id)), apuntar(env, u, 'a' + Number(b.id), 'Lo unió con ' + doc), subir(env)]);
    return { ok: true };
  },

  // Se escribe el saldo real del banco; desde ahí cada movimiento lo mueve.
  'POST saldo': async (env, u, p, b) => {
    const real = centavos(b.real);
    exigir(String(b.real ?? '').trim() !== '' && entero(real), 400, 'Escribe el saldo del banco.');
    const antes = await env.DB.prepare(`SELECT CASE c.bolivares WHEN 1 THEN c.ajuste_bs + ${SUMA_BS} - (${SIN_ANOTAR}) ELSE ${SALDO} END s FROM cajas c WHERE c.id=?`).bind(Number(b.caja)).first();
    // Las demás cajas se llevan en dólares.
    const r = await env.DB.prepare(`UPDATE cajas AS c SET ajuste_bs=CASE bolivares WHEN 1 THEN ?1 - (${SUMA_BS}) ELSE ajuste_bs END, bs_auto=0, saldo=CASE bolivares WHEN 1 THEN saldo ELSE ?1 - ${TRASLADOS('dolares')} END WHERE id=?2`).bind(real, Number(b.caja)).run();
    exigir(r.meta.changes, 404, 'Elige la caja.');
    await env.DB.batch([apuntar(env, u, 'caja:' + Number(b.caja), 'Corrigió el saldo', [['saldo', antes?.s ?? null, real]]), subir(env)]);
    return { ok: true };
  },

  // Cuadre: cada caja contra lo contado. Se guarda también lo que decía el sistema en ese momento.
  'POST cuadre': async (env, u, p, b) => {
    const lista = Array.isArray(b.cajas) ? b.cajas.slice(0, 60).map((x) => ({ caja: Number(x.caja), contado: centavos(x.contado) })) : [];
    exigir(lista.length && lista.every((x) => Number.isInteger(x.caja) && entero(x.contado)), 400, 'Escribe cuánto hay en al menos una caja.');
    const hoy = control.hoy();
    await env.DB.batch([...lista.map((x) => env.DB.prepare(`INSERT OR REPLACE INTO cuadres (caja, fecha, sistema, contado, por, cuando)
        SELECT c.id, ?, CASE c.bolivares WHEN 1 THEN COALESCE(c.ajuste_bs + ${SUMA_BS} - (${SIN_ANOTAR}), ?) ELSE ${SALDO} END, ?, ?, ? FROM cajas c WHERE c.id=?`)
      .bind(hoy, x.contado, x.contado, u.nombre, Date.now(), x.caja)), ...lista.map((x) => apuntar(env, u, 'caja:' + x.caja, 'Contó la caja', [['contado', null, x.contado]])), subir(env)]);
    return { ok: true };
  },

  // El pago y el chat de quien lo hizo.
  // Los pagos de una factura (IT, EBC, IYC) o de un número de cruce, sean del mes que sean.
  // En sus hojas el equipo escribe RCBN tanto para los recibos en bolívares como para los de dólares.
  'GET donde': async (env, u, p) => {
    const m = /^([A-Z]{2,5})?[\s:-]*(\d{1,9})$/.exec(texto(p.get('q'), 40).toUpperCase()), desde = (await env.DB.prepare('SELECT MIN(fecha) f FROM pos').first()).f;
    if (!m || (!m[1] && m[2].length < 3)) return { esta: [], desde };
    const [, letras, n] = m, tipos = letras ? { RCBN: ['RCBS', 'RC'], RCB: ['RC'], EBC: ['RCEBC'], TR: ['TRC'] }[letras] || [letras] : Object.keys(SENTIDO), deFactura = !letras || ['IT', 'EBC', 'IYC'].includes(letras);
    const r = (await env.DB.prepare(`SELECT documento, MAX(fecha) fecha, factura, detalle FROM pos WHERE valor<>0 AND (documento IN (SELECT value FROM json_each(?1)) ${deFactura ? "OR factura LIKE ?2 OR detalle LIKE '%IYC'||?2" : ''}) GROUP BY documento ORDER BY fecha DESC`)
      .bind(JSON.stringify(tipos.map((t) => t + ' ' + Number(n))), ...(deFactura ? [`%${n}%`] : [])).all()).results;
    const es = (x) => tipos.some((t) => x.documento === t + ' ' + Number(n)) || (deFactura && facturas(x.factura, x.detalle).some((f) => (letras ? f === letras + n : f.endsWith(n) && f.length - n.length <= 3 && /^[A-Z]+$/.test(f.slice(0, -n.length)))));
    return { esta: r.filter(es).slice(0, 60).map(({ documento, fecha }) => ({ documento, fecha })), desde };
  },
  'GET cruce': (env, u, p) => cruces.ver(env, p.get('documento')),
  'GET chats': (env, u, p) => cruces.buscar(env, p.get('q')),
  'POST cruzar': async (env, u, p, b) => { const r = await cruces.cruzar(env, u, b); await env.DB.batch([apuntar(env, u, texto(b.documento, 40), 'Lo cruzó con el chat de ' + r.chat), subir(env)]); return r; },
  'POST descruzar': async (env, u, p, b) => { const r = await cruces.descruzar(env, u, b); await env.DB.batch([apuntar(env, u, texto(b.documento, 40), 'Quitó el cruce con el chat'), subir(env)]); return r; },

  'POST enterado': async (env, u) => { await env.DB.prepare('UPDATE personas SET aviso=? WHERE usuario=? AND aviso=1').bind(Date.now(), u.usuario).run(); return { ok: true }; },
  'GET ajustes': async (env) => {
    const [personas, nube] = await env.DB.batch([
      env.DB.prepare('SELECT usuario, nombre, via, clave IS NOT NULL lista, aviso FROM personas'),
      env.DB.prepare("SELECT ultimo FROM conectores WHERE via='nube'"),
    ]);
    return { personas: personas.results, nube: nube.results[0]?.ultimo || null, copias: await control.copias(env).catch((e) => { console.error('copias', e.message); return null; }) };
  },
  // Carga única de meses anteriores a noviembre. Son movimientos que ya pasaron: el saldo de hoy de cada caja no puede cambiar.
  'POST historia': async (env, u, p, b) => {
    exigir(u.invita, 403, 'Solo Juan Pablo o Miller pueden cargar meses anteriores.');
    const filas = Array.isArray(b.filas) ? b.filas : [];
    exigir(filas.length && filas.length <= 200, 400, 'Envía entre 1 y 200 movimientos.');
    const cajas = new Set((await env.DB.prepare('SELECT id FROM cajas').all()).results.map((c) => c.id));
    const listas = filas.map((x) => {
      const doc = `${x.tipo} ${x.numero}`, valor = centavos(x.nat === 'C' ? Math.abs(x.valor) : x.valor);
      exigir(cajas.has(x.caja) && Number.isSafeInteger(x.id) && /^[A-Z]{2,6} \d+$/.test(doc) && /^[DC]$/.test(x.nat) && fechaReal(String(x.fecha)) && x.fecha < '2026-11-01' && entero(valor), 400, `No entiendo ${doc}.`);
      const o = observacion(x.obs, x.caja, x.tipo);
      return { id: `${x.caja}:${x.id}`, caja: x.caja, documento: doc, tipo: x.tipo, nat: x.nat, fecha: x.fecha, tercero: texto(x.tercero, 160), valor, ...o, huella: 'historia' };
    });
    await abierto(env, ...filas.map((x) => x.fecha));
    const mover = (s) => env.DB.prepare(`UPDATE cajas AS c SET ajuste_bs=ajuste_bs ${s} (${SUMA_BS}) WHERE bolivares=1 AND ajuste_bs IS NOT NULL`);
    const r = await env.DB.batch([mover('+'), ...listas.map((f) => { const k = Object.keys(f); return env.DB.prepare(`INSERT INTO pos (${k}) VALUES (${k.map(() => '?')}) ON CONFLICT (id) DO NOTHING`).bind(...Object.values(f)); }), mover('-'), subir(env)]);
    return { ok: true, nuevas: r.slice(1, -2).reduce((t, x) => t + x.meta.changes, 0) };
  },
  // Lo que la API de POS Gold no entrega, tomado de su pantalla «Control de cajas»: los traslados y los centavos exactos.
  // Se puede enviar dos veces lo mismo: un documento que ya está no vuelve a sumar.
  'POST cuadrar': async (env, u, p, b) => {
    // Los cuatro pueden cuadrar (28-dic-2026: Kelwin y Gabriela hacen aquí todo lo que hacían en la hoja). Solo copia lo que dice POS Gold.
    const filas = Array.isArray(b.filas) ? b.filas : [], pasos = [];
    exigir(filas.length && filas.length <= 200, 400, 'Envía entre 1 y 200 movimientos.');
    const cajas = new Set((await env.DB.prepare('SELECT id FROM cajas').all()).results.map((c) => c.id));
    // Lo que había antes, para dejar escrito qué cambió en POS Gold.
    const habia = Map.groupBy((await env.DB.prepare('SELECT documento, caja, nat, valor FROM pos WHERE documento IN (SELECT value FROM json_each(?))').bind(JSON.stringify(filas.map((x) => `${x.tipo} ${x.numero}`))).all()).results, (x) => x.documento), rastros = new Map();
    // POS Gold da el nombre completo de quien hizo el traslado; si es uno de los de aquí, queda con su nombre de siempre.
    const quien = await control.conocidos(env);
    const rastro = (doc, que, cambios, caja, n, por) => { if (!rastros.has(doc)) rastros.set(doc, [que, cambios, [], por || undefined]); rastros.get(doc)[2].push([caja, n]); };
    for (const x of filas) {
      const doc = `${x.tipo} ${x.numero}`, valor = centavos(x.nat === 'C' ? Math.abs(x.valor) : x.valor), signo = x.nat === 'D' ? 1 : -1;
      exigir(cajas.has(x.caja) && Number.isSafeInteger(x.id) && Object.hasOwn(SENTIDO, x.tipo) && Number.isSafeInteger(x.numero) && /^[DC]$/.test(x.nat) && fechaReal(String(x.fecha)) && entero(valor) && valor >= 0, 400, `No entiendo ${doc}.`);
      const de = (habia.get(doc) || []).filter((y) => y.caja === x.caja);
      if (!valor && de.length === 1 && de[0].valor) rastro(doc, 'Lo anularon o lo dejaron en cero en POS Gold', [['valor', de[0].valor, 0], ...(quien(x.usuario) ? [['creador', null, quien(x.usuario)]] : [])], x.caja, (de[0].nat === 'D' ? -1 : 1) * de[0].valor);
      if (x.tipo === 'TRC' && valor && !de.length) rastro(doc, 'Traslado entre cajas en POS Gold', [['fecha', null, x.fecha], ['valor', null, valor]], x.caja, signo * valor, quien(x.usuario));
      if (x.tipo === 'TRC' && valor) {
        // El saldo en bolívares parte del cierre del 21-dic: un traslado anterior ya está contado ahí.
        exigir(x.fecha > '2026-12-21', 400, `${doc} es anterior al 22 de diciembre.`);
        const f = { id: `${x.caja}:${x.id}`, caja: x.caja, documento: doc, tipo: x.tipo, nat: x.nat, fecha: x.fecha, tercero: texto(x.tercero, 160), valor, ...observacion(x.obs, x.caja, x.tipo), huella: 'cuadre' }, k = Object.keys(f);
        const falta = 'NOT EXISTS (SELECT 1 FROM pos WHERE documento=? AND caja=?)';
        // El que anotaron a mano sin su número es el mismo si salió de esa caja, ese día y por ese monto.
        if (x.nat === 'C') pasos.push(env.DB.prepare(`UPDATE anotados SET documento=?1 WHERE id=(SELECT id FROM anotados WHERE tipo='TRC' AND factura='' AND caja=?2 AND fecha=?3 AND ABS(dolares-?4)<=100 AND documento IS NULL AND anulado IS NULL ORDER BY ABS(dolares-?4), id LIMIT 1)
          AND NOT EXISTS (SELECT 1 FROM pos WHERE documento=?1 AND caja=?2) AND NOT EXISTS (SELECT 1 FROM anotados WHERE tipo='TRC' AND factura=?1 AND anulado IS NULL)`).bind(doc, x.caja, x.fecha, valor));
        pasos.push(env.DB.prepare(`UPDATE cajas SET saldo=saldo+? WHERE id=? AND ${falta}`).bind(signo * valor, x.caja, doc, x.caja),
          env.DB.prepare(`INSERT INTO pos (${k}) SELECT ${k.map(() => '?')} WHERE ${falta}`).bind(...Object.values(f), doc, x.caja),
          env.DB.prepare("UPDATE anotados SET documento=? WHERE tipo='TRC' AND factura=? AND documento IS NULL AND anulado IS NULL").bind(doc, doc));
      } else {
        // La API redondea al entero: se corrigen los centavos (hasta $1), nunca otro monto. En cero = lo anularon en POS Gold después de leerlo.
        const uno = '(SELECT COUNT(*) FROM pos WHERE documento=?1 AND caja=?2 AND nat=?3)=1 AND (SELECT ABS(valor-?4) FROM pos WHERE documento=?1 AND caja=?2) BETWEEN 1 AND ' + (valor ? 100 : 1e15);
        pasos.push(env.DB.prepare(`UPDATE cajas SET saldo=saldo+?5*(?4-(SELECT valor FROM pos WHERE documento=?1 AND caja=?2)) WHERE id=?2 AND ${uno}`).bind(doc, x.caja, x.nat, valor, signo),
          env.DB.prepare(`UPDATE pos SET valor=?4 WHERE documento=?1 AND caja=?2 AND ${uno}`).bind(doc, x.caja, x.nat, valor));
      }
    }
    const r = await env.DB.batch([...pasos, subir(env)]), cambios = r.slice(0, -1).reduce((t, x) => t + x.meta.changes, 0);
    if (cambios && rastros.size) await env.DB.batch([...rastros].map(([doc, x]) => control.apuntarPos(env, doc, ...x)));
    if (cambios) await apuntar(env, u, 'cuadre', 'Trajo de POS Gold ' + [...new Set(filas.map((x) => `${x.tipo} ${x.numero}`))].slice(0, 30).join(', ')).run();
    return { ok: true, cambios };
  },
  // Se avisa al terminar de comparar, haya habido cambios o no: así se sabe cuándo se cuadró por última vez.
  'POST cuadrado': async (env, u, p, b) => {
    const mal = Number(b.mal);
    exigir(Number.isInteger(mal) && mal >= 0 && mal < 100, 400, 'No entiendo el cuadre.');
    // Lo que quedó distinto y nadie ha arreglado se anota una sola vez.
    const l = (Array.isArray(b.revisar) ? b.revisar : []).slice(0, 60).filter((x) => x && /^[A-Z]{2,6} \d+$/.test(x.documento) && Number.isInteger(x.caja) && [x.aqui, x.alla].every((n) => n == null || entero(n)));
    const que = 'No cuadra con POS Gold', dice = l.map((x) => JSON.stringify([['caja', null, x.caja], ['aqui', null, x.aqui ?? 0], ['alla', null, x.alla ?? 0]]));
    const ya = new Set((await env.DB.prepare('SELECT clave||cambios x FROM historial WHERE que=? AND clave IN (SELECT value FROM json_each(?))').bind(que, JSON.stringify(l.map((x) => x.documento))).all()).results.map((x) => x.x));
    await env.DB.batch([...l.flatMap((x, i) => (ya.has(x.documento + dice[i]) ? [] : [control.apuntarPos(env, x.documento, que, JSON.parse(dice[i]))])),
      env.DB.prepare('INSERT OR REPLACE INTO cuadradas (cuando, por, mal) VALUES (?,?,?)').bind(Date.now(), u.nombre, mal), subir(env)]);
    return { ok: true };
  },
  'POST quienes': (env, u, p, b) => control.quienes(env, b.filas),
  'GET historial': async (env, u, p) => ({ lista: await control.historial(env, u, texto(p.get('clave'), 40)) }),
  'GET rastro': (env, u, p) => control.rastro(env, u, { antes: Number(p.get('antes')) || 0, por: texto(p.get('por'), 60), caja: Number(p.get('caja')) || 0, busca: texto(p.get('q'), 60), dinero: p.get('dinero') ? 1 : 0 }),
  'POST cerrar': async (env, u, p, b) => { await control.cerrar(env, u, texto(b.mes, 7)); await subir(env).run(); return { ok: true }; },
  'POST abrir': async (env, u, p, b) => { await control.abrir(env, u, texto(b.mes, 7)); await subir(env).run(); return { ok: true }; },
  // La copia lleva todos los movimientos: solo la bajan Juan Pablo y Miller.
  'POST copiar': async (env, u) => { exigir(u.invita, 403, 'Solo Juan Pablo o Miller manejan las copias.'); return { ok: true, ...(await control.copiar(env)) }; },
  'GET copia': async (env, u, p) => { exigir(u.invita, 403, 'Solo Juan Pablo o Miller manejan las copias.'); return control.bajar(env, p.get('dia')); },
  'GET comparar': (env) => comparar(env),
  'POST invitar': (env, u, p, b) => { exigir(u.invita, 403, 'Solo Juan Pablo o Miller pueden invitar.'); return acceso.invitar(env, acceso.limpio(b.usuario)); },
};

Object.assign(RUTAS, conectar);
/** El que compara las cajas con POS Gold cada 30 segundos. */
export const Lector = crearLector(RUTAS, async (env) => (await env.DB.prepare(`SELECT c.id, ${SALDO} saldo FROM cajas c`).all()).results);

const ABIERTAS = { 'POST entrar': acceso.entrar, 'POST invitacion': (env, b) => acceso.verInvitacion(env, b.codigo), 'POST aceptar': acceso.aceptar };

async function atender(req, env) {
  const url = new URL(req.url), clave = req.method + ' ' + url.pathname.replace(/^\/api\//, '');
  const cuerpo = req.method === 'POST' ? await req.json().catch(() => null) || {} : {};
  if (Object.hasOwn(ABIERTAS, clave)) return ABIERTAS[clave](env, cuerpo);
  if (clave === 'POST leido') return leido(env, req, cuerpo, async (cajas) => {
    if (!cajas.length) return;
    await env.DB.batch([...cajas.flatMap((c) => unir(env, c)), subir(env)]);
    await cruces.revisar(env).catch((e) => console.error('cruces', e.message));
  });
  if (clave === 'POST salir') { await acceso.salir(env, req); return { ok: true }; }
  exigir(Object.hasOwn(RUTAS, clave), 404, 'No existe.');
  const u = await acceso.quien(env, req), como = acceso.limpio(url.searchParams.get('como'));
  return RUTAS[clave](env, como ? await acceso.verComo(env, u, como, req.method) : u, url.searchParams, cuerpo);
}

export default {
  // Todos los días a las 3 de la madrugada en Venezuela.
  async scheduled(ev, env) { console.log('copia', JSON.stringify(await control.copiar(env))); },
  async fetch(req, env) {
    const headers = {
      'access-control-allow-origin': env.ORIGEN, 'access-control-allow-headers': 'authorization,content-type',
      'access-control-allow-methods': 'GET,POST', 'access-control-max-age': '86400', 'cache-control': 'no-store',
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    // La base a veces se ocupa y rechaza una lectura: se repite sola. Lo que guarda algo nunca se repite.
    for (let vez = 0; ; vez++) {
      try {
        return Response.json(await atender(req, env), { headers });
      } catch (e) {
        if (e instanceof Falla) return Response.json({ error: e.message }, { status: e.estado, headers });
        console.error(e.stack);
        if (req.method === 'GET' && vez < 3) { await new Promise((r) => setTimeout(r, 250 * 2 ** vez + Math.random() * 200)); continue; }
        const causa = /^D1_\w+: [^\n]{0,90}/.exec(e.message)?.[0];
        return Response.json({ error: 'Algo falló. Intenta de nuevo.', causa }, { status: 500, headers });
      }
    }
  },
};
