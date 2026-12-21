// Conciliación: el dinero que entra y sale por cada caja, en bolívares y en dólares.
// La fuente es POS Gold (solo lectura, llega por el conector). Aquí se añade lo que allá no cabe:
// el saldo en bolívares, si la tasa es negociada o personal, notas, y lo que aún no se ha reportado.
import * as acceso from './acceso.js';
import { sha256, aleatoria } from './cripto.js';
import { fila } from './leer.js';
import { Falla, exigir } from './falla.js';
import { leido, comparar } from './api.js';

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
const corregido = (y) => `SELECT p.id, p.caja, p.documento, p.tipo, p.nat, p.fecha, p.tercero, p.valor, p.asesor, p.detalle, p.factura, p.referencia,
    CAST(substr(p.id, instr(p.id, ':') + 1) AS INTEGER) orden, COALESCE(n.tasa, p.tasa) tasa, COALESCE(n.bolivares, p.bolivares) bolivares, p.comision, n.comision puesta,
    COALESCE(n.linea, p.linea) linea, COALESCE(n.tasa_tipo, '') tasa_tipo, COALESCE(n.nota, '') nota, COALESCE(n.por, '') nota_por, (n.tasa IS NOT NULL OR n.bolivares IS NOT NULL OR n.comision IS NOT NULL) corregido,
    CASE WHEN p.referencia='' OR COALESCE(n.bolivares, p.bolivares) IS NULL THEN p.id WHEN n.bolivares IS NOT NULL THEN p.documento ELSE '' END suelto
  FROM pos p LEFT JOIN notas n ON n.documento=p.documento WHERE p.valor<>0 ${y}`;
const movimientos = (y = '') => `SELECT id, caja, documento, tipo, nat, fecha, tercero, valor, asesor, detalle, factura, referencia, orden, tasa, bolivares, linea, tasa_tipo, nota, nota_por, corregido,
    COALESCE(MAX(puesta) OVER g, comision) comision, ROW_NUMBER() OVER (g ORDER BY valor DESC, id) cuenta, COUNT(*) OVER g reparto, SUM(valor) OVER g valor_total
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

const RUTAS = {
  'GET datos': async (env, u, p) => {
    const mes = p.get('mes');
    exigir(/^\d{4}-(0[1-9]|1[0-2])$/.test(mes), 400, 'Elige un mes.');
    const aj = Object.fromEntries((await env.DB.prepare('SELECT * FROM ajustes').all()).results.map((x) => [x.clave, x.valor]));
    const comun = { v: aj.version, revisado: aj.revisado, ahora: Date.now() };
    if (p.get('v') === String(aj.version)) return { ...comun, igual: true };
    const [pos, anotados, cajas, cuadres] = await env.DB.batch([
      // saldo y saldo_bs: cómo quedó la caja después de cada movimiento, como en la hoja.
      // Se va del saldo de hoy hacia atrás, para leer solo desde el mes pedido.
      // revisar: los bolívares entre la tasa no dan los dólares del recibo.
      env.DB.prepare(`WITH c AS MATERIALIZED (SELECT id, saldo, CASE WHEN bolivares=1 AND ajuste_bs IS NOT NULL THEN ajuste_bs + ${SUMA_POS} END base FROM cajas c)
        SELECT * FROM (SELECT p.documento, p.tipo, p.nat, p.fecha, p.caja, p.tercero, p.valor, p.asesor, p.detalle, p.factura, p.referencia, p.tasa, p.bolivares, p.comision, p.linea,
          p.cuenta, p.reparto, p.tasa_tipo, p.nota, p.nota_por, p.corregido, p.orden,
          (p.nat='D' AND p.tipo LIKE 'RC%' AND p.detalle LIKE 'PENDIENTE%') pendiente,
          (p.tasa IS NOT NULL AND p.bolivares IS NOT NULL AND ABS(p.bolivares/p.tasa-p.valor_total)>100) revisar,
          c.saldo - COALESCE(SUM(CASE p.nat WHEN 'D' THEN p.valor ELSE -p.valor END) OVER despues, 0) + ${TRASLADOS('dolares', 'AND a.fecha<=p.fecha')} saldo,
          c.base - COALESCE(SUM(p.mueve) OVER despues, 0) + ${TRASLADOS_BS} saldo_bs
        FROM (SELECT *, CASE WHEN bolivares IS NULL THEN 0 ELSE ${MUEVE} END mueve FROM (${movimientos('AND p.fecha>=?')})) p JOIN c ON c.id=p.caja
        WINDOW despues AS (PARTITION BY p.caja ORDER BY p.fecha DESC, p.orden DESC ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING)) WHERE fecha<=? ORDER BY fecha DESC, orden DESC`).bind(mes + '-01', mes + '-31'),
      // Lo que falta en POS Gold se ve siempre, sea del mes que sea.
      env.DB.prepare("SELECT * FROM anotados WHERE documento IS NULL AND anulado IS NULL AND (tipo<>'TRC' OR fecha LIKE ?) ORDER BY fecha DESC, id DESC").bind(mes + '-%'),
      env.DB.prepare(`SELECT c.id, c.nombre, c.bolivares, ${SALDO} saldo, CASE WHEN c.bolivares=1 AND c.ajuste_bs IS NOT NULL THEN c.ajuste_bs + ${SUMA_BS} END saldo_bs FROM cajas c ORDER BY c.orden, c.id`),
      env.DB.prepare('SELECT caja, fecha, sistema, contado, por, MAX(cuando) cuando FROM cuadres GROUP BY caja'),
    ]);
    return { ...comun, yo: { nombre: u.nombre, invita: !!u.invita }, pos: pos.results, anotados: anotados.results, cajas: cajas.results, cuadres: cuadres.results };
  },

  'POST nota': async (env, u, p, b) => {
    const doc = texto(b.documento, 40);
    exigir(b.tasa_tipo === '' || TASAS.includes(b.tasa_tipo), 400, 'La tasa es negociada o personal.');
    const de = await env.DB.prepare('SELECT MAX(tasa) tasa, MAX(bolivares) bolivares, MAX(comision) comision, MAX(linea) linea FROM pos WHERE documento=? HAVING COUNT(*)>0').bind(doc).first();
    exigir(de, 404, 'No encontré ese documento.');
    const l = texto(b.linea, 20);
    exigir(LINEAS.includes(l), 400, 'Elige de quién es el ingreso.');
    // Solo se guarda lo que es distinto de POS Gold; así, si allá lo corrigen, se ve lo nuevo.
    const puesto = (x, antes, f) => {
      if (x === undefined) return null;
      const n = x === '' || x === null ? 0 : f(x);
      exigir(Number.isFinite(n) && n >= 0 && n <= 1e15, 400, 'Revisa los números.');
      return n === (antes ?? 0) ? null : n;
    };
    const tasa = puesto(b.tasa, de.tasa, Number), bolivares = puesto(b.bolivares, de.bolivares, centavos), comision = puesto(b.comision, de.comision, centavos);
    exigir(tasa !== 0 && bolivares !== 0, 400, 'La tasa y los bolívares no pueden quedar en cero.');
    await env.DB.batch([
      env.DB.prepare('INSERT OR REPLACE INTO notas (documento, tasa_tipo, nota, linea, tasa, bolivares, comision, por, cuando) VALUES (?,?,?,?,?,?,?,?,?)')
        .bind(doc, b.tasa_tipo, texto(b.nota, 500), l === de.linea ? null : l, tasa, bolivares, comision, u.nombre, Date.now()),
      subir(env),
    ]);
    return { ok: true };
  },

  'POST anotar': async (env, u, p, b) => {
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
    exigir(enDolares || TASAS.includes(b.tasa_tipo), 400, 'Di si la tasa es negociada o personal.');
    exigir(entero(comision) && comision >= 0, 400, 'Revisa la comisión.');
    const c = Object.fromEntries(['quien', 'banco', 'asesor', 'factura', 'referencia'].map((k) => [k, texto(b[k], 120)]));
    exigir(sentido === 'traslado' || c.quien, 400, sentido === 'entra' ? 'Falta quién pagó.' : 'Falta a quién se le pagó.');
    exigir(sentido !== 'entra' || c.asesor, 400, 'Falta el asesor que lo recibió.');
    // Misma referencia y mismo monto: casi siempre es el mismo pago anotado dos veces.
    if (c.referencia && !b.repetido) {
      const r = await env.DB.prepare('SELECT por FROM anotados WHERE referencia=? AND monto=? AND moneda=? AND caja=? AND anulado IS NULL AND pedido<>?').bind(c.referencia, monto, b.moneda, caja.id, b.pedido).first()
        || (b.moneda === 'VES' && await env.DB.prepare('SELECT documento por FROM pos WHERE referencia=? AND bolivares=? AND caja=?').bind(c.referencia, monto, caja.id).first());
      exigir(!r, 409, r && `Ya hay un movimiento con esa referencia y ese monto (${r.por}).`);
    }
    // «pedido» es único: si la red falla y se envía otra vez, no se duplica.
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO anotados (pedido, tipo, sentido, fecha, caja, destino, moneda, monto, tasa, tasa_tipo, comision, dolares, quien, banco, asesor, factura, referencia, nota, creado, por)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT (pedido) DO NOTHING`)
        .bind(b.pedido, b.tipo, sentido, b.fecha, caja.id, destino && destino.id, b.moneda, monto, tasa, enDolares ? '' : b.tasa_tipo, comision, Math.round(monto / tasa),
          c.quien, c.banco, c.asesor, c.factura, c.referencia, texto(b.nota, 500), Date.now(), u.nombre),
      subir(env),
    ]);
    return { ok: true };
  },

  'POST anular': async (env, u, p, b) => {
    const motivo = texto(b.motivo, 300);
    exigir(motivo, 400, 'Escribe por qué se anula.');
    const r = await env.DB.prepare('UPDATE anotados SET anulado=? WHERE id=? AND anulado IS NULL').bind(`${new Date().toISOString()} ${u.nombre}: ${motivo}`, Number(b.id)).run();
    exigir(r.meta.changes, 404, 'Ese movimiento ya estaba anulado.');
    await subir(env).run();
    return { ok: true };
  },

  // El conector une solo lo que tiene referencia; lo demás se une aquí con el número de POS Gold.
  'POST reportado': async (env, u, p, b) => {
    const doc = texto(b.documento, 40).toUpperCase().replace(/^([A-Z]+)[\s-]*(\d+)$/, (x, t, n) => (Object.hasOwn(ALIAS, t) ? ALIAS[t] : t) + ' ' + n);
    const a = await env.DB.prepare('SELECT caja FROM anotados WHERE id=? AND documento IS NULL AND anulado IS NULL').bind(Number(b.id)).first();
    exigir(a, 404, 'Ese movimiento ya no está pendiente.');
    exigir(await env.DB.prepare('SELECT 1 FROM pos WHERE documento=? AND caja=?').bind(doc, a.caja).first(), 404, 'No veo ese documento de POS Gold en esta caja. Escríbelo como RCBS 4127.');
    await env.DB.batch([env.DB.prepare('UPDATE anotados SET documento=? WHERE id=?').bind(doc, Number(b.id)), subir(env)]);
    return { ok: true };
  },

  // Se escribe el saldo real del banco; desde ahí cada movimiento lo mueve.
  'POST saldo': async (env, u, p, b) => {
    const real = centavos(b.real);
    exigir(String(b.real ?? '').trim() !== '' && entero(real), 400, 'Escribe el saldo del banco.');
    // Las demás cajas se llevan en dólares.
    const r = await env.DB.prepare(`UPDATE cajas AS c SET ajuste_bs=CASE bolivares WHEN 1 THEN ?1 - (${SUMA_BS}) ELSE ajuste_bs END, saldo=CASE bolivares WHEN 1 THEN saldo ELSE ?1 - ${TRASLADOS('dolares')} END WHERE id=?2`).bind(real, Number(b.caja)).run();
    exigir(r.meta.changes, 404, 'Elige la caja.');
    await subir(env).run();
    return { ok: true };
  },

  // Cuadre: cada caja contra lo contado. Se guarda también lo que decía el sistema en ese momento.
  'POST cuadre': async (env, u, p, b) => {
    const lista = Array.isArray(b.cajas) ? b.cajas.slice(0, 60).map((x) => ({ caja: Number(x.caja), contado: centavos(x.contado) })) : [];
    exigir(lista.length && lista.every((x) => Number.isInteger(x.caja) && entero(x.contado)), 400, 'Escribe cuánto hay en al menos una caja.');
    const hoy = new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
    await env.DB.batch([...lista.map((x) => env.DB.prepare(`INSERT OR REPLACE INTO cuadres (caja, fecha, sistema, contado, por, cuando)
        SELECT c.id, ?, CASE c.bolivares WHEN 1 THEN COALESCE(c.ajuste_bs + ${SUMA_BS}, ?) ELSE ${SALDO} END, ?, ?, ? FROM cajas c WHERE c.id=?`)
      .bind(hoy, x.contado, x.contado, u.nombre, Date.now(), x.caja)), subir(env)]);
    return { ok: true };
  },

  'GET ajustes': async (env) => {
    const [personas, conectores, nube] = await env.DB.batch([
      env.DB.prepare('SELECT usuario, nombre, via, clave IS NOT NULL lista FROM personas'),
      env.DB.prepare('SELECT por, creado, ultimo FROM conectores WHERE via=\'navegador\' ORDER BY creado DESC'),
      env.DB.prepare("SELECT ultimo FROM conectores WHERE via='nube'"),
    ]);
    return { personas: personas.results, conectores: conectores.results, nube: nube.results[0]?.ultimo || null };
  },
  'GET comparar': (env) => comparar(env),
  'POST invitar': (env, u, p, b) => { exigir(u.invita, 403, 'Solo Juan Pablo o Miller pueden invitar.'); return acceso.invitar(env, acceso.limpio(b.usuario), u.usuario); },
  'POST conector': async (env, u) => {
    const llave = aleatoria();
    await env.DB.prepare('INSERT INTO conectores (llave, por, creado) VALUES (?,?,?)').bind(await sha256(llave), u.nombre, Date.now()).run();
    return { llave };
  },
  'POST desconectar': async (env) => { await env.DB.prepare("DELETE FROM conectores WHERE via='navegador'").run(); return { ok: true }; },
};

/** Lo que envía el conector: los saldos, y de cada caja que cambió, todos sus movimientos entre dos fechas. */
async function sincronizar(env, req, b) {
  const llave = await sha256((req.headers.get('authorization') || '').replace(/^Bearer /, ''));
  const c = await env.DB.prepare('UPDATE conectores SET ultimo=? WHERE llave=? AND via=\'navegador\'').bind(Date.now(), llave).run();
  exigir(c.meta.changes, 401, 'Este conector ya no está autorizado.');
  let cambios = 0;
  if (Array.isArray(b.cajas) && b.cajas.length) {
    const cajas = b.cajas.slice(0, 60).map((x) => ({ id: Number(x.id), nombre: texto(x.nombre, 80), saldo: centavos(x.saldo), orden: Number(x.orden) || 99 })).filter((x) => Number.isInteger(x.id) && x.nombre && entero(x.saldo));
    const r = await env.DB.prepare(`INSERT INTO cajas (id, nombre, saldo, orden) SELECT value->>'$.id', value->>'$.nombre', value->>'$.saldo', value->>'$.orden' FROM json_each(?) WHERE true
      ON CONFLICT (id) DO UPDATE SET nombre=excluded.nombre, saldo=excluded.saldo WHERE nombre<>excluded.nombre OR saldo<>excluded.saldo`).bind(JSON.stringify(cajas)).run();
    cambios += r.meta.changes;
  }
  if (b.movimientos) {
    const { caja, desde, hasta, filas } = b.movimientos;
    exigir(Number.isInteger(caja) && fechaReal(desde) && fechaReal(hasta) && Array.isArray(filas) && filas.length <= 5000, 400, 'Datos incompletos.');
    const listas = filas.map((m) => fila(m, caja));
    // Si una fila no se entiende no se borra nada: mejor un dato viejo que uno perdido.
    exigir(listas.every(Boolean), 400, 'POS Gold cambió el formato de los movimientos.');
    const j = JSON.stringify(listas), campos = ['id', 'documento', 'tipo', 'nat', 'fecha', 'tercero', 'valor', 'asesor', 'detalle', 'factura', 'referencia', 'tasa', 'bolivares', 'comision', 'linea', 'huella'];
    const r = await env.DB.batch([
      env.DB.prepare(`DELETE FROM pos WHERE caja=?1 AND fecha BETWEEN ?2 AND ?3 AND id NOT IN (SELECT value->>'$.id' FROM json_each(?4))`).bind(caja, desde, hasta, j),
      env.DB.prepare(`INSERT INTO pos (caja, ${campos}) SELECT ?1, ${campos.map((k) => `value->>'$.${k}'`)} FROM json_each(?2) WHERE true
        ON CONFLICT (id) DO UPDATE SET ${campos.slice(1).map((k) => `${k}=excluded.${k}`)} WHERE huella<>excluded.huella`).bind(caja, j),
      ...unir(env, caja),
    ]);
    cambios += r[0].meta.changes + r[1].meta.changes;
  }
  await env.DB.batch([env.DB.prepare("UPDATE ajustes SET valor=? WHERE clave='revisado'").bind(Date.now()), ...(cambios ? [subir(env)] : [])]);
  return { ok: true, cambios };
}

/** Lo anotado aquí que ya apareció en POS Gold deja de estar pendiente; si allá lo quitaron, vuelve a estarlo. */
const unir = (env, caja) => [
  env.DB.prepare('UPDATE anotados SET documento=NULL WHERE caja=? AND documento IS NOT NULL AND NOT EXISTS (SELECT 1 FROM pos WHERE pos.documento=anotados.documento)').bind(caja),
  env.DB.prepare(`UPDATE anotados SET documento=(SELECT p.documento FROM pos p WHERE p.caja=anotados.caja AND p.referencia=anotados.referencia AND p.nat=(CASE anotados.sentido WHEN 'entra' THEN 'D' ELSE 'C' END)
      AND (CASE anotados.moneda WHEN 'VES' THEN p.bolivares=anotados.monto ELSE ABS(p.valor-anotados.dolares)<=5 END)
      AND p.fecha BETWEEN date(anotados.fecha,'-5 day') AND date(anotados.fecha,'+30 day') ORDER BY p.id LIMIT 1)
    WHERE caja=? AND documento IS NULL AND anulado IS NULL AND referencia<>''`).bind(caja),
];

const ABIERTAS = { 'POST entrar': acceso.entrar, 'POST numero': acceso.conNumero, 'POST invitacion': (env, b) => acceso.verInvitacion(env, b.codigo), 'POST aceptar': acceso.aceptar };

async function atender(req, env) {
  const url = new URL(req.url), clave = req.method + ' ' + url.pathname.replace(/^\/api\//, '');
  const cuerpo = req.method === 'POST' ? await req.json().catch(() => null) || {} : {};
  if (Object.hasOwn(ABIERTAS, clave)) return ABIERTAS[clave](env, cuerpo);
  if (clave === 'POST sincronizar') return sincronizar(env, req, cuerpo);
  if (clave === 'POST leido') return leido(env, req, cuerpo, (cajas) => cajas.length && env.DB.batch([...cajas.flatMap((c) => unir(env, c)), subir(env)]));
  if (clave === 'POST salir') { await acceso.salir(env, req); return { ok: true }; }
  exigir(Object.hasOwn(RUTAS, clave), 404, 'No existe.');
  return RUTAS[clave](env, await acceso.quien(env, req), url.searchParams, cuerpo);
}

export default {
  async fetch(req, env) {
    const headers = {
      'access-control-allow-origin': env.ORIGEN, 'access-control-allow-headers': 'authorization,content-type',
      'access-control-allow-methods': 'GET,POST', 'access-control-max-age': '86400', 'cache-control': 'no-store',
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    try {
      return Response.json(await atender(req, env), { headers });
    } catch (e) {
      if (!(e instanceof Falla)) console.error(e.stack);
      return Response.json({ error: e instanceof Falla ? e.message : 'Algo falló. Intenta de nuevo.' }, { status: e.estado || 500, headers });
    }
  },
};
