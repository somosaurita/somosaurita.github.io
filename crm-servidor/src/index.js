// CRM de Somos Aurita: recibe los mensajes de las redes, los guarda y los entrega a la pantalla del equipo.
import { WorkerEntrypoint } from 'cloudflare:workers';
import { sha256, iguales, descifrar } from './cripto.js';
import { Falla, exigir } from './falla.js';
import { guardarMensaje, anotar, notasDe } from './datos.js';
import { conArchivos, servir, salida, publicar } from './archivos.js';
import * as acceso from './acceso.js';
import * as tarjetas from './tarjetas.js';
import * as oportunidades from './oportunidades.js';
import * as respuestas from './respuestas.js';
import * as asistente from './asistente.js';
import * as seguimiento from './seguimiento.js';
import * as avisos from './avisos.js';
import * as rapidas from './rapidas.js';
import * as informes from './informes.js';
import * as pagos from './pagos.js';
import * as ventas from './ventas.js';
import * as contactos from './contactos.js';
import * as meta from './meta.js';
import * as whatsapp from './whatsapp.js';
import * as tiktok from './tiktok.js';
import * as zernio from './zernio.js';
import * as recuperar from './recuperar.js';

const MARCAS = ['aura', 'italiana'];
const { ETAPAS } = oportunidades;
const ESTADOS = ['abierto', 'ganado', 'perdido', 'abandonado'];
const ENVIAR = { instagram: meta.enviar, facebook: meta.enviar, whatsapp: whatsapp.enviar, tiktok: (env, datos, ...r) => (datos.zernio ? zernio : tiktok).enviar(env, datos, ...r) };

const huecos = (l) => l.map(() => '?').join(',');

async function quien(env, req) {
  const llave = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
  exigir(llave.length >= 32, 401, 'Entra con tu usuario de Somos Aurita.');
  const hash = await sha256(llave);
  if (env.CRM_ADMIN && iguales(hash, await sha256(env.CRM_ADMIN))) return { usuario: '', nombre: 'Administrador', marcas: MARCAS, admin: true };
  const u = await acceso.persona(env, hash);
  exigir(u, 401, 'Entra de nuevo con tu usuario de Somos Aurita.');
  return acotar(env, u);
}

// Un WhatsApp es de quien lo atiende: nadie más del equipo lo ve, aunque todavía no tenga a nadie asignado.
const suyo = (u) => (u.solo ? "instr(','||c.atiende||',', ','||?||',')>0" : "(c.tipo<>'whatsapp' OR instr(','||c.atiende||',', ','||?||',')>0)");

/** Orden de Juan Pablo (21-dic-2026): quien entra a las dos marcas y no administra ve solo las cuentas que atiende, y las marcas de esas cuentas. Sin cuenta propia todavía, sigue como los demás. */
async function acotar(env, u) {
  if (u.admin || u.marcas.length < 2) return u;
  const mias = (await env.DB.prepare("SELECT DISTINCT marca FROM canales WHERE activo=1 AND instr(','||atiende||',', ','||?||',')>0").bind(u.usuario).all()).results.map((x) => x.marca);
  return mias.length ? { ...u, solo: true, marcas: u.marcas.filter((m) => mias.includes(m)) } : u;
}

/** Lo que cada quien puede ver: su marca y, si no administra, sus leads y los que nadie atiende todavía. */
function alcance(u) {
  const f = [`c.marca IN (${huecos(u.marcas)})`, 'c.activo=1'], v = [...u.marcas];
  if (!u.admin) {
    // Un chat que también va por WhatsApp solo lo ve quien atiende ese número.
    f.push("v.asignado IN ('',?)", suyo(u), "NOT EXISTS (SELECT 1 FROM rutas r JOIN canales k ON k.id=r.canal_id WHERE r.conv_id=v.id AND instr(','||k.atiende||',', ','||?||',')=0)");
    v.push(u.usuario, u.usuario, u.usuario);
  }
  return { f, v };
}

async function buscarConversacion(env, u, id) {
  const { f, v } = alcance(u);
  const c = await env.DB.prepare(`SELECT v.*, c.tipo, c.marca, c.nombre AS canal, c.datos, c.ext_id AS canal_ext, c.atiende FROM conversaciones v
    JOIN canales c ON c.id=v.canal_id WHERE v.id=? AND ${f.join(' AND ')}`).bind(Number(id), ...v).first();
  exigir(c, 404, 'No encontré esa conversación.');
  return c;
}

/** Orden de Juan Pablo (19-dic-2026): el CRM es solo de quien administra, atiende una cuenta o tiene chats o tarjetas a su nombre. */
async function tieneGestion(env, u) {
  if (u.admin) return true;
  const m = huecos(u.marcas), x = await env.DB.prepare(`SELECT
    EXISTS (SELECT 1 FROM canales WHERE activo=1 AND marca IN (${m}) AND instr(','||atiende||',', ','||?||',')>0)
    OR EXISTS (SELECT 1 FROM conversaciones v JOIN canales c ON c.id=v.canal_id WHERE v.asignado=? AND c.activo=1 AND c.marca IN (${m}) AND ${suyo(u)})
    OR EXISTS (SELECT 1 FROM tarjetas WHERE activa=1 AND asesor=? AND marca IN (${m})) AS si`)
    .bind(...u.marcas, u.usuario, u.usuario, ...u.marcas, u.usuario, u.nombre, ...u.marcas).first();
  return !!x.si;
}

// Lo que Facebook e Instagram mandan solos a quien comenta una publicación. Lo que sale del CRM lleva autor: nunca es automático.
const AUTOMATICO = `(m.autor='' AND (m.texto LIKE 'Estás respondiendo % comentario de un usuario%' OR m.texto LIKE '%Gracias por comentar%' OR m.texto LIKE 'Etiqueta automática agregada%'))`;
/** Comentó, le llegó el mensaje automático y ninguna persona le ha escrito. Si el cliente ya respondió, está en «Por responder». */
const SOLO_AUTO = `c.tipo IN ('facebook','instagram') AND v.estado='abierto' AND v.espera=0 AND EXISTS (SELECT 1 FROM mensajes m WHERE m.conv_id=v.id AND m.entrante=0 AND ${AUTOMATICO})
  AND NOT EXISTS (SELECT 1 FROM mensajes m WHERE m.conv_id=v.id AND m.entrante=0 AND NOT ${AUTOMATICO})`;

// Cuánto lleva el cliente esperando respuesta, en minutos: desde y hasta.
const TIEMPOS = { menos15: [0, 15], de15a60: [15, 60], de1a24h: [60, 1440], de1a7d: [1440, 10080], mas7d: [10080, 0] };
const ORDENES = { nuevos: ['v.ultimo', 'DESC'], viejos: ['v.ultimo', 'ASC'], espera: ['v.espera', 'ASC'] };
/** La prioridad sale sola. Alta: espera respuesta y ya está por comprar, o lleva entre 1 hora y 7 días esperando. Media: los demás que esperan y las ventas por cerrar. Baja: el resto. */
const prioridad = (o) => {
  const cierre = `(${o}.estado='abierto' AND ${o}.etapa IN ('Cotización entregada','Datos de envío y orden','Pendiente de pago','Pago reportado'))`, espera = o === 'v' ? 'v.espera' : '0', ahora = Date.now();
  return `CASE WHEN ${espera}>0 AND (${cierre} OR (${espera}<=${ahora - 3600000} AND ${espera}>${ahora - 7 * 86400000})) THEN 'alta' WHEN ${espera}>0 OR ${cierre} THEN 'media' ELSE 'baja' END`;
};

/** Una cuenta la maneja un administrador o quien la conectó. */
async function buscarCanal(env, u, cual, valor) {
  const c = await env.DB.prepare(`SELECT * FROM canales WHERE ${cual}=? AND activo=1`).bind(valor).first();
  exigir(c && (u.admin || (u.usuario && c.abrio === u.usuario)), 404, 'No encontré esa cuenta.');
  return c;
}

const ultimos = async (env, conv, n) =>
  (await env.DB.prepare('SELECT id, entrante, texto, adjunto, autor, fecha, via FROM mensajes WHERE conv_id=? ORDER BY fecha DESC, id DESC LIMIT ?').bind(conv, n).all()).results.reverse();

async function atiendeMarca(env, usuario, marca) {
  const x = await env.DB.prepare('SELECT marcas FROM personas WHERE usuario=? AND activo=1').bind(usuario).first();
  return !!x && x.marcas.split(',').includes(marca);
}

const RUTAS = {
  // La portada pregunta esto para mostrar o no el CRM.
  'GET toca': async (env, u, p) => {
    const toca = await tieneGestion(env, u);
    return { toca, usuario: u.usuario, desde: u.desde, ...(toca && await seguimiento.pendientes(env, alcance(u), p)) };
  },

  // Lo de hoy: quién espera, qué tareas tocan y a quién conviene retomar.
  'GET hoy': (env, u, p) => seguimiento.hoy(env, alcance(u), p),
  'GET pendientes': (env, u, p) => seguimiento.pendientes(env, alcance(u), p),
  'POST tarea': async (env, u, p, b) => seguimiento.crear(env, u, await ventas.deVez(env, await buscarConversacion(env, u, b.id), b.vez), b),
  'POST tarea-hecha': async (env, u, p, b) => seguimiento.terminar(env, u, await buscarConversacion(env, u, b.id), b.tarea),
  'POST atendido': async (env, u, p, b) => seguimiento.atendido(env, u, await buscarConversacion(env, u, b.id)),

  'POST despedidos': (env, u, p, b) => seguimiento.despedidos(env, u, alcance(u), b),
  'GET siguiente': (env, u, p) => seguimiento.siguiente(env, alcance(u), p),
  'GET novedades': avisos.novedades,

  'GET rapidas': rapidas.lista,
  'POST rapida': rapidas.guardar,
  'POST quitar-rapida': rapidas.quitar,

  'GET avisos': (env) => avisos.publica(env),
  'POST avisos': (env, u, p, b) => avisos.activar(env, u, b),
  'POST quitar-avisos': (env, u, p, b) => avisos.apagar(env, u, b),

  'GET yo': async (env, u) => ({
    ...u,
    embudos: { ventas: ETAPAS, ...tarjetas.EMBUDOS },
    estados: ESTADOS,
    motivos: seguimiento.MOTIVOS,
    enfria: Object.fromEntries(Object.entries(seguimiento.ENFRIA).map(([e, [dias]]) => [e, dias])),
    tiposPago: tarjetas.TIPOS,
    metodos: tarjetas.METODOS,
    canales: (await env.DB.prepare(`SELECT id, marca, tipo, nombre, abrio, atiende, falla, etiquetas FROM canales c WHERE activo=1 AND marca IN (${huecos(u.marcas)})${u.admin ? '' : ' AND ' + suyo(u)} ORDER BY marca, tipo, nombre`).bind(...u.marcas, ...(u.admin ? [] : [u.usuario])).all()).results
      .map((c) => ({ ...c, etiquetas: JSON.parse(c.etiquetas), atiende: c.atiende ? c.atiende.split(',') : [] })),
    equipo: (await env.DB.prepare('SELECT usuario, nombre, marcas FROM personas WHERE activo=1 ORDER BY nombre').all()).results
      .map((x) => ({ ...x, marcas: x.marcas.split(',') })).filter((x) => x.marcas.some((m) => u.marcas.includes(m))),
  }),

  // Consulta barata: la pantalla solo vuelve a pedir la lista cuando este número cambia.
  'GET cambio': async (env) => ({ cambio: (await env.DB.prepare('SELECT MAX(IFNULL((SELECT MAX(cambio) FROM conversaciones),0), IFNULL((SELECT MAX(cambio) FROM tarjetas),0)) AS n').first()).n }),

  'GET conversaciones': async (env, u, p) => {
    // «o» es la oportunidad: la más nueva está en el mismo chat; las anteriores, en «ventas».
    const pedir = async (o) => {
    const { f: filtros, v } = alcance(u);
    if (p.get('movidas')) filtros.push(o + ".etapa<>'Lead entrante'");
    for (const [k, col] of [['marca', 'c.marca'], ['tipo', 'c.tipo'], ['canal', 'c.id'], ['etapa', o + '.etapa'], ['estado', o + '.estado'], ['asignado', 'v.asignado']])
      if (p.get(k)) { filtros.push(col + '=?'); v.push(p.get(k)); }
    if (p.get('etiqueta')) { filtros.push('EXISTS (SELECT 1 FROM json_each(v.etiquetas) WHERE value=?)'); v.push(p.get('etiqueta')); }
    if (p.get('sinleer')) filtros.push('v.sin_leer>0');
    if (p.get('espera')) filtros.push('v.espera>0');
    if (p.get('auto')) filtros.push(SOLO_AUTO);
    const tiempo = Object.hasOwn(TIEMPOS, p.get('tiempo') || '') && TIEMPOS[p.get('tiempo')], [campo, sentido] = ORDENES[Object.hasOwn(ORDENES, p.get('orden') || '') ? p.get('orden') : 'nuevos'];
    if (tiempo) {
      filtros.push(o === 'v' ? 'v.espera>0 AND v.espera<=?' : '0=?'); v.push(Date.now() - tiempo[0] * 60000);
      if (tiempo[1]) { filtros.push('v.espera>?'); v.push(Date.now() - tiempo[1] * 60000); }
    }
    if (p.get('prioridad')) { filtros.push(prioridad(o) + '=?'); v.push(p.get('prioridad')); }
    if (campo === 'v.espera') filtros.push('v.espera>0');
    // Un chat con etiqueta y sin mensajes no tiene fecha: no es el más viejo.
    if (p.get('orden') === 'viejos') filtros.push('v.ultimo>1100000000000');
    const b = (p.get('buscar') || '').toLowerCase();
    if (b) { filtros.push('(instr(lower(v.nombre),?)>0 OR instr(lower(v.ultimo_texto),?)>0)'); v.push(b, b); }
    if (Number(p.get('antes'))) { filtros.push(campo + (sentido === 'ASC' ? '>?' : '<?')); v.push(Number(p.get('antes'))); }
    const tope = p.get('muchas') ? 300 : 50, sacar = async (mas, ...extra) => (await env.DB.prepare(`SELECT v.id, v.nombre, v.etiquetas, ${o}.vez, ${o}.etapa, v.asignado, ${o === 'v' ? 'v.sin_leer' : '0 AS sin_leer'}, v.ultimo, v.ultimo_texto, v.creado, ${o}.valor, v.anuncio, ${o}.estado, v.telefono, ${o === 'v' ? 'v.espera' : '0 AS espera'}, ${o}.motivo, ${prioridad(o)} AS prioridad, c.tipo, c.marca, c.nombre AS canal
      FROM ${o === 'v' ? 'conversaciones v' : 'ventas o CROSS JOIN conversaciones v ON v.id=o.conv_id'} CROSS JOIN canales c ON c.id=v.canal_id WHERE ${filtros.join(' AND ')}${mas} ORDER BY ${campo} ${sentido} LIMIT ${mas ? 1000 : tope}`).bind(...v, ...extra).all()).results;
    const l = await sacar(''), ultima = l.length === tope && l.at(-1)[campo.slice(2)];
    if (!ultima) return l;
    // La página siguiente empieza después de esta hora: los chats que la comparten van todos aquí, o no se verían nunca.
    const ya = new Set(l.map((c) => c.id + '-' + c.vez));
    return l.concat((await sacar(` AND ${campo}=?`, ultima)).filter((c) => !ya.has(c.id + '-' + c.vez)));
    };
    return (await Promise.all([pedir('v'), p.get('todas') ? pedir('o') : []])).flat().map((c) => ({ ...c, etiquetas: JSON.parse(c.etiquetas) }));
  },

  'GET contactos': (env, u, p) => contactos.lista(env, alcance(u), p),

  // Un solo resumen del que la pantalla saca el embudo, los leads por origen y los de cada persona.
  'GET tablero': async (env, u, p) => {
    const { f, v } = alcance(u), dias = Number(p.get('dias'));
    if (p.get('marca')) { f.push('c.marca=?'); v.push(p.get('marca')); }
    if (dias) { f.push('v.creado>=?'); v.push(Date.now() - dias * 86400000); }
    const [ultimas, anteriores] = await env.DB.batch([env.DB.prepare(`SELECT c.tipo, c.nombre AS canal, v.anuncio, v.etapa, v.asignado, v.estado, COUNT(*) AS n, SUM(v.valor) AS valor,
        SUM(v.espera>0) AS esperan, SUM(v.espera>0 AND v.espera<${Date.now() - 900000}) AS atrasados, SUM(v.respuesta) AS respuesta, SUM(v.respuesta>0) AS respondidos
      FROM conversaciones v JOIN canales c ON c.id=v.canal_id WHERE ${f.join(' AND ')} GROUP BY 1,2,3,4,5,6`).bind(...v),
    // Las compras anteriores suman en el embudo y en lo vendido, pero no son otro cliente.
    env.DB.prepare(`SELECT c.tipo, c.nombre AS canal, v.anuncio, o.etapa, v.asignado, o.estado, COUNT(*) AS n, SUM(o.valor) AS valor, 0 AS esperan, 0 AS atrasados, 0 AS respuesta, 0 AS respondidos, 1 AS otra
      FROM ventas o CROSS JOIN conversaciones v ON v.id=o.conv_id CROSS JOIN canales c ON c.id=v.canal_id WHERE ${f.join(' AND ')} GROUP BY 1,2,3,4,5,6`).bind(...v)]);
    return ultimas.results.concat(anteriores.results);
  },

  'GET conversacion': async (env, u, p, b, origen) => {
    // Con «vez» se ve una sola compra; sin él, el chat completo con lo de todas.
    const chat = await buscarConversacion(env, u, p.get('id')), vez = p.get('vez') ? Number(p.get('vez')) : 0;
    const { datos, canal_ext, ext_id, atiende, ...c } = await ventas.deVez(env, chat, vez), lista = await ventas.todas(env, chat), l = await ultimos(env, c.id, Math.min(5000, Math.max(80, Number(p.get('cuantos')) || 0)));
    return { ...c, usuario: contactos.usuarioDe(c), numeros: contactos.numeros(l), vias: await contactos.vias(env, c), otros: await contactos.otros(env, alcance(u), c),
      ventas: lista, etiquetas: JSON.parse(c.etiquetas), mensajes: await conArchivos(env, origen, c.tipo, l), notas: await notasDe(env, 'lead', c.id, vez), tareas: await seguimiento.tareasDe(env, c.id, vez), cobro: await pagos.deChat(env, c, lista, vez) };
  },

  // Archivos que entraron antes de que el CRM supiera abrirlos.
  'POST traer': async (env, u, p, b) => {
    const c = await buscarConversacion(env, u, b.id);
    if (c.tipo === 'whatsapp') await whatsapp.traer(env, c);
    return { ok: true };
  },

  'POST leido': async (env, u, p, b) => {
    const c = await buscarConversacion(env, u, b.id);
    if (c.sin_leer) await env.DB.prepare('UPDATE conversaciones SET sin_leer=0, cambio=? WHERE id=?').bind(Date.now(), c.id).run();
    return { ok: true };
  },

  // El cliente dio su teléfono en otra red: se sigue por WhatsApp en el mismo chat.
  'POST a-whatsapp': async (env, u, p, b) => {
    const c = await buscarConversacion(env, u, b.id);
    return contactos.aWhatsapp(env, u, c, b, (id) => buscarConversacion(env, u, id).then(() => true, () => false));
  },

  // El cliente vuelve a pedir: otra compra desde cero, sin tocar la anterior.
  'POST oportunidad': async (env, u, p, b) => {
    const c = await buscarConversacion(env, u, b.id);
    exigir(c.estado !== 'abierto' || c.etapa !== ETAPAS[0] || c.valor, 409, 'Este cliente ya tiene una oportunidad sin empezar. Usa esa.');
    const vez = (!b.vez || Number(b.vez) === c.vez) && await ventas.empezar(env, c, u.nombre);
    exigir(vez, 409, 'Alguien ya le abrió otra oportunidad. Ciérrala y vuelve a abrir para verla.');
    return { ok: true, vez };
  },

  'POST ficha': async (env, u, p, b) => {
    const chat = await buscarConversacion(env, u, b.id), c = await ventas.deVez(env, chat, b.vez);
    const n = { etapa: c.etapa, estado: c.estado, asignado: c.asignado, nombre: c.nombre, telefono: c.telefono, correo: c.correo, motivo: c.motivo, genero: c.genero, red: c.red };
    for (const k in n) if (typeof b[k] === 'string') n[k] = b[k].trim().slice(0, 120);
    exigir(!n.genero || contactos.GENEROS.includes(n.genero), 400, 'Elige hombre o mujer.');
    exigir(!n.red || contactos.REDES[n.red], 400, 'Esa red no existe.');
    // El celular se guarda siempre igual, para reconocer al mismo cliente en otra red.
    n.telefono = contactos.telefono(n.telefono) || n.telefono;
    const usuario = contactos.usuarioDe(c), persona = n.nombre === c.nombre ? c.persona : n.nombre.split(' · ')[0].replace(/^[@+].*/, '');
    exigir(ESTADOS.includes(n.estado), 400, 'Ese estado no existe.');
    exigir(ETAPAS.includes(n.etapa), 400, 'Esa etapa no existe.');
    // Una venta abierta o ganada no tiene motivo de pérdida.
    if (!['perdido', 'abandonado'].includes(n.estado)) n.motivo = '';
    exigir(!n.motivo || seguimiento.MOTIVOS.includes(n.motivo), 400, 'Ese motivo no existe.');
    const cerrado = n.estado === c.estado ? c.cerrado : n.estado === 'abierto' ? 0 : Date.now();
    const valor = b.valor === undefined ? c.valor : Number(b.valor);
    exigir(valor >= 0 && valor < 1e7, 400, 'Revisa el monto.');
    if (n.asignado && n.asignado !== c.asignado && c.tipo === 'whatsapp') exigir(c.atiende.split(',').includes(n.asignado), 400, 'Ese chat es de un WhatsApp que esa persona no atiende. Primero agrégala en «Quién atiende».');
    if (n.asignado && n.asignado !== c.asignado) exigir(await atiendeMarca(env, n.asignado, c.marca), 400, 'Esa persona no atiende esta marca.');
    if (n.asignado !== c.asignado) exigir(await contactos.puedeRecibir(env, c, n.asignado), 400, 'Este chat también va por un WhatsApp que esa persona no atiende. Primero agrégala en «Quién atiende».');
    // El nombre, el teléfono y quién atiende son del cliente; lo demás, de esa compra.
    // Si justo en este momento empezó otra compra, no se guarda encima de ella.
    const r = c.vez === chat.vez ? await env.DB.prepare('UPDATE conversaciones SET etapa=?, estado=?, asignado=?, nombre=?, telefono=?, correo=?, genero=?, red=?, usuario=?, persona=?, valor=?, motivo=?, cerrado=?, cambio=?, fijo=? WHERE id=? AND vez=?')
      .bind(n.etapa, n.estado, n.asignado, n.nombre, n.telefono, n.correo, n.genero, n.red, usuario, persona, valor, n.motivo, cerrado, Date.now(), n.etapa !== c.etapa ? Date.now() : c.fijo, c.id, c.vez).run()
      : (await env.DB.batch([
        env.DB.prepare('UPDATE ventas SET etapa=?, estado=?, valor=?, motivo=?, cerrado=? WHERE conv_id=? AND vez=?').bind(n.etapa, n.estado, valor, n.motivo, cerrado, c.id, c.vez),
        env.DB.prepare('UPDATE conversaciones SET asignado=?, nombre=?, telefono=?, correo=?, genero=?, red=?, usuario=?, persona=?, cambio=? WHERE id=?').bind(n.asignado, n.nombre, n.telefono, n.correo, n.genero, n.red, usuario, persona, Date.now(), c.id),
      ]))[0];
    exigir(r.meta.changes, 409, 'Este cliente acaba de empezar otra compra. Cierra y vuelve a abrir.');
    const cambios = [n.etapa !== c.etapa && `Etapa: ${n.etapa}`, n.estado !== c.estado && `Estado: ${n.estado}`, n.motivo && n.motivo !== c.motivo && `Motivo: ${n.motivo}`, n.asignado !== c.asignado && `Lo atiende: ${n.asignado || 'nadie'}`].filter(Boolean);
    if (cambios.length) await anotar(env, 'lead', c.id, u.nombre, cambios.join(' · '), 1, c.vez);
    // Como en Next: al reportar el pago nace su cruce, y al preparar el pedido nace su logística.
    const nace = n.etapa !== c.etapa && { 'Pago reportado': 'pagos', 'Preparación y logística': 'logistica' }[n.etapa];
    if (nace) return { ok: true, creada: await tarjetas.nacer(env, u, nace, { ...c, ...n, valor }) };
    return { ok: true };
  },

  'POST nota': async (env, u, p, b) => {
    const texto = String(b.texto || '').trim().slice(0, 2000);
    exigir(texto, 400, 'Escribe la nota.');
    const x = b.de === 'tarjeta' ? { id: (await tarjetas.buscar(env, u, b.id)).id } : await ventas.deVez(env, await buscarConversacion(env, u, b.id), b.vez);
    await anotar(env, b.de === 'tarjeta' ? 'tarjeta' : 'lead', x.id, u.nombre, texto, 0, x.vez);
    return { ok: true };
  },

  'GET tarjetas': tarjetas.lista,
  'GET tarjeta': tarjetas.abrir,
  'POST tarjeta': tarjetas.guardar,
  'POST quitar-tarjeta': tarjetas.quitar,
  'POST comprobante': tarjetas.ponerComprobante,

  'POST enviar': async (env, u, p, b, origen) => {
    const c = await contactos.via(env, await buscarConversacion(env, u, b.id), b.via), texto = String(b.texto || '').trim(), f = b.foto, x = b.archivo;
    exigir((texto || f || x) && texto.length <= 1000, 400, 'Escribe un mensaje de hasta 1000 letras.');
    let r, foto = null;
    if (x) foto = await salida(env, origen, c.tipo, x, texto);
    else if (f) {
      exigir(c.tipo === 'whatsapp' || !texto, 400, 'Aquí la foto va sola y el texto aparte.');
      const jpg = (x, tope) => /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(x) && x.length < tope;
      exigir(jpg(String(f.imagen || ''), 1400000), 400, 'Esa foto no se puede mandar. Prueba con otra.');
      foto = { clase: 'image', url: await publicar(env, origen, f.imagen.slice(23), 'image/jpeg', 'jpg'), datos: f.imagen.slice(23), mini: jpg(String(f.mini || ''), 20000) ? f.mini.slice(23) : '', ancho: Number(f.ancho) || 0, alto: Number(f.alto) || 0 };
    }
    try {
      r = await ENVIAR[c.tipo](env, await descifrar(env.CRM_SECRETO, c.datos), c.ext_id, texto, { id: c.canal_id, ext_id: c.canal_ext }, foto);
    } catch (e) {
      if (foto?.url) await env.DB.prepare('DELETE FROM fotos WHERE clave=?').bind(foto.url.split('/').pop().slice(0, 64)).run().catch(() => {});
      throw new Falla(502, 'No salió el mensaje. ' + e.message);
    }
    // WhatsApp devuelve también cómo volver a abrir el archivo; las demás redes, solo el número del mensaje.
    const id = r.id || r, adjunto = r.archivo || (foto ? (foto.url ? foto.url + (foto.clase === 'image' ? '' : '#' + foto.clase) : 'telefono') : '');
    // El mensaje ya salió: si no se pudo guardar, no se muestra como error, para que nadie lo mande dos veces.
    try {
    await guardarMensaje(env, { id: c.canal_id }, { id, contacto: c.ext_id, entrante: false, texto, adjunto, autor: u.nombre });
    // Si el aviso del propio mensaje llegó antes, igual queda el nombre de quien respondió.
    await env.DB.prepare("UPDATE mensajes SET autor=? WHERE conv_id=? AND ext_id=? AND autor=''").bind(u.nombre, c.id, id).run();
    // Un lead sin dueño queda con la primera persona que le responde.
    // En un WhatsApp ajeno no: si un administrador ayuda a responder, el chat sigue siendo de quien atiende ese número.
    if (u.usuario && (c.tipo !== 'whatsapp' || Number(b.via) || c.atiende.split(',').includes(u.usuario))) await env.DB.prepare("UPDATE conversaciones SET asignado=? WHERE id=? AND asignado=''").bind(u.usuario, c.id).run();
    } catch (e) {
      console.error(e.message);
      return { ok: true, aviso: 'El mensaje sí salió, no lo mandes otra vez. Aparecerá aquí más tarde.' };
    }
    return { ok: true };
  },

  // El asistente de voz de los paneles. Lo usa todo el equipo, tenga o no chats en el CRM.
  'POST asistente': (env, u, p, b) => asistente.responder(env, b),

  // La IA propone; la persona revisa y envía.
  'POST sugerir': async (env, u, p, b) => {
    const c = await buscarConversacion(env, u, b.id);
    return respuestas.escribir(env, c, await ultimos(env, c.id, 16));
  },

  // Cada quien puede abrir su propio WhatsApp: los leads que lleguen ahí son suyos.
  'POST conectar-whatsapp': async (env, u, p, b, origen) => {
    const nombre = String(b.nombre || '').trim().slice(0, 60);
    exigir(nombre, 400, 'Ponle un nombre al número.');
    const r = await whatsapp.agregar(env, b.marca, nombre, origen);
    await env.DB.prepare("UPDATE canales SET abrio=?, atiende=? WHERE tipo='whatsapp' AND ext_id=?").bind(u.usuario, u.admin ? '' : u.usuario, r.sesion).run();
    return r;
  },

  'GET whatsapp': async (env, u, p, b, origen) => {
    const c = p.get('sesion') ? await buscarCanal(env, u, 'ext_id', p.get('sesion')) : await buscarCanal(env, u, 'id', Number(p.get('id')));
    exigir(c.tipo === 'whatsapp', 404, 'No encontré ese número.');
    return whatsapp.estado(env, c.ext_id).catch(async (e) => {
      // Una cuenta recuperada vuelve sin conexión: se le prepara su código, con la misma sesión, para que siga en sus chats.
      if (!/404|ya no está/.test(e.message)) throw e;
      await whatsapp.abrir(env, c.ext_id, origen);
      return whatsapp.estado(env, c.ext_id);
    });
  },

  'POST quitar-canal': async (env, u, p, b) => {
    const c = await buscarCanal(env, u, 'id', Number(b.id));
    if (c.tipo === 'whatsapp') await whatsapp.quitar(env, c.ext_id);
    await env.DB.prepare('UPDATE canales SET activo=0 WHERE id=?').bind(c.id).run();
    return { ok: true };
  },
};

const ADMIN = {
  // Los chats de un WhatsApp quitado siguen guardados: se devuelven con su cuenta o pasan a la nueva del mismo número.
  'GET quitados': (env, u) => recuperar.quitados(env, u),
  'POST recuperar': (env, u, p, b) => recuperar.recuperar(env, u, b),

  // Quién tiene clientes esperando, y el recordatorio que se le manda a esa persona.
  'GET atrasos': avisos.atrasos,
  'POST recordar': avisos.recordar,

  'GET reporte': (env, u, p) => seguimiento.reporte(env, alcance(u), p),

  // Quién entra, desde qué equipo y cuándo.
  'GET personas': async (env) => {
    const s = (await env.DB.prepare(`SELECT usuario, equipo, creado, visto FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY usuario ORDER BY creado DESC) AS n FROM sesiones) WHERE n<=5`).all()).results;
    return (await env.DB.prepare('SELECT usuario, nombre, marcas, admin, (SELECT COUNT(*) FROM equipos_aviso e WHERE e.usuario=personas.usuario) AS avisos FROM personas WHERE activo=1 ORDER BY nombre').all()).results
      .map((x) => ({ ...x, marcas: x.marcas.split(','), admin: !!x.admin, sesiones: s.filter((y) => y.usuario === x.usuario).map(({ usuario, ...y }) => y) }));
  },

  'POST persona': async (env, u, p, b) => {
    const nombre = String(b.nombre || '').trim().slice(0, 60);
    exigir(nombre, 400, 'Falta el nombre.');
    exigir(b.usuario !== u.usuario || b.admin === true, 400, 'No puedes quitarte la administración a ti mismo.');
    const r = await env.DB.prepare('UPDATE personas SET nombre=?, admin=? WHERE usuario=?').bind(nombre, b.admin === true ? 1 : 0, String(b.usuario)).run();
    exigir(r.meta.changes, 404, 'Esa persona todavía no ha entrado.');
    return { ok: true };
  },

  // Quiénes reciben los leads de una cuenta. Con varias personas se reparten por turnos.
  'POST canal': async (env, u, p, b) => {
    const c = await buscarCanal(env, u, 'id', Number(b.id)), lista = [...new Set((b.atiende || []).map(String))];
    for (const x of lista) exigir(await atiendeMarca(env, x, c.marca), 400, 'Esa persona no atiende esta marca.');
    await env.DB.prepare('UPDATE canales SET atiende=? WHERE id=?').bind(lista.join(','), c.id).run();
    return { ok: true };
  },

  // Compara lo que tiene el CRM con el teléfono o con Meta, y trae lo que falte. No escribe a ningún cliente.
  'POST repasar': async (env, u, p, b) => {
    const c = await buscarCanal(env, u, 'id', Number(b.id));
    if (c.tipo === 'tiktok') return zernio.repasar(env, c);
    return c.tipo === 'whatsapp' ? whatsapp.repasar(env, c, Math.min(730, Number(b.dias) || 7), Math.min(600, Number(b.chats) || 60)) : meta.repasar(env, c);
  },
  'GET repaso': async (env, u, p) => {
    const c = await buscarCanal(env, u, 'id', Number(p.get('id'))), e = c.tipo === 'whatsapp' ? await whatsapp.estado(env, c.ext_id) : {};
    const h = JSON.parse(c.historia || '{}');
    return { cuenta: h.repaso || null, llegaron: h.llegaron || [], conectado: c.creado, avance: e.repaso || null, tandas: e.tandas || 0, perdidos: e.perdidos || [] };
  },

  // Lo que la IA sabe de cada marca (pagos, envíos, horarios, reglas). Vive en la base, no en el código.
  'GET saber': async (env, u, p) => ({ texto: await respuestas.saber(env, p.get('marca')), ...(await respuestas.llega(env, p.get('marca'))) }),
  'POST saber': async (env, u, p, b) => {
    exigir(u.marcas.includes(b.marca), 400, 'Elige una de tus marcas.');
    await respuestas.guardarSaber(env, b.marca, String(b.texto || '').trim().slice(0, 6000));
    return { ok: true };
  },

  // La IA que mueve las oportunidades: cómo va, encenderla o apagarla, y probarla sin mover nada.
  'GET oportunidades': async (env) => ({ encendida: await oportunidades.encendida(env), pendientes: await oportunidades.pendientes(env), hoy: await oportunidades.gastado(env) }),
  'POST oportunidades': async (env, u, p, b) => {
    if (b.probar) return oportunidades.ensayar(env, Number(b.probar), Math.min(20, Number(b.cuantos) || 10), oportunidades.MODELOS.includes(b.modelo) ? b.modelo : undefined);
    await oportunidades.encender(env, b.encendida === true);
    return { ok: true };
  },

  'POST conectar-meta': (env, u, p, b) => {
    exigir(['facebook', 'instagram'].includes(b.red), 400, 'Elige Facebook o Instagram.');
    return meta.conectar(env, b.marca, String(b.token || '').trim(), b.pagina, b.red);
  },
  // Con la app propia aprobada por TikTok va directo; mientras tanto, por Zernio.
  // Los chats de antes de conectar, sacados de la copia de datos que entrega TikTok. No escribe a ningún cliente.
  'POST historia-tiktok': async (env, u, p, b) => {
    const c = await buscarCanal(env, u, 'id', Number(b.id));
    exigir(c.tipo === 'tiktok' && Array.isArray(b.mensajes) && b.mensajes.length <= 500, 400, 'Ese archivo no sirve.');
    return zernio.subirHistoria(env, c, b.mensajes);
  },
  'POST conectar-tiktok': (env, u, p, b, origen) => (env.TIKTOK_APP && !b.clave ? tiktok.enlace(env, b.marca, origen) : zernio.enlace(env, b.marca, origen, String(b.clave || '').trim(), String(b.cuenta || ''))),
};

async function atender(req, env, ctx) {
  const url = new URL(req.url), ruta = url.pathname, post = req.method === 'POST';
  if (ruta === '/entrada/meta') return post ? meta.recibir(env, ctx, req) : meta.verificar(env, url);
  if (post && ruta === '/entrada/whatsapp') return whatsapp.recibir(env, req);
  if (post && ruta === '/entrada/tiktok') return tiktok.recibir(env, req);
  if (post && ruta === '/entrada/zernio') return zernio.recibir(env, req);
  if (!post && ruta === '/zernio/vuelta') return zernio.vuelta(env, url);
  if (ruta === '/tiktok/vuelta') return tiktok.vuelta(env, url);
  const foto = !post && /^\/foto\/([a-f0-9]{64})\.[a-z0-9]{3,4}$/.exec(ruta);
  if (foto) {
    const x = await env.DB.prepare('SELECT imagen, mime FROM fotos WHERE clave=?').bind(foto[1]).first();
    exigir(x, 404, 'No existe.');
    return new Response(Uint8Array.from(atob(x.imagen), (l) => l.charCodeAt(0)), { headers: { 'content-type': x.mime, ...(!/^(image|audio)\//.test(x.mime) && { 'content-disposition': 'attachment' }), 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex' } });
  }
  const archivo = !post && /^\/archivo\/(\d+)\/(\d+)\/(\d+)\/([a-f0-9]{64})$/.exec(ruta);
  if (archivo) return servir(env, archivo, req);
  if (post && ruta === '/api/entrar') {
    const s = await acceso.entrar(env, await req.json().catch(() => ({})), req.headers.get('user-agent'));
    exigir(s, 401, 'Usuario o clave incorrectos.');
    return Response.json(s);
  }
  const clave = req.method + ' ' + ruta.replace(/^\/api\//, '');
  const soloAdmin = Object.hasOwn(ADMIN, clave);
  exigir(ruta.startsWith('/api/') && (soloAdmin || Object.hasOwn(RUTAS, clave)), 404, 'No existe.');
  let u = await quien(env, req);
  exigir(!soloAdmin || u.admin, 403, 'Solo un administrador puede hacer eso.');
  exigir(clave === 'GET toca' || clave === 'POST asistente' || await tieneGestion(env, u), 403, 'Todavía no tienes un número ni chats a tu cargo. Pídeselo a un administrador.');
  const cuerpo = post ? await req.json().catch(() => ({})) : {};
  if (clave.startsWith('POST conectar-')) exigir(u.marcas.includes(cuerpo.marca), 400, 'Elige una de tus marcas.');
  // «Ver como…»: un administrador lee lo mismo que ve esa persona. Solo lectura, y lo que escriba sigue a su propio nombre.
  const como = !post && !soloAdmin && url.searchParams.get('como');
  if (como) {
    exigir(u.admin, 403, 'Solo un administrador puede ver como otra persona.');
    const x = await env.DB.prepare('SELECT usuario, nombre, marcas, admin FROM personas WHERE usuario=? AND activo=1').bind(como).first();
    exigir(x, 404, 'No encontré a esa persona.');
    u = await acotar(env, { usuario: x.usuario, nombre: x.nombre, marcas: x.marcas.split(',').filter((m) => u.marcas.includes(m)), admin: !!x.admin });
  }
  return Response.json(await (soloAdmin ? ADMIN : RUTAS)[clave](env, u, url.searchParams, cuerpo, url.origin));
}

/** Puerta de la oficina en vivo. Sin dirección pública: solo dice de quién es una sesión. */
export class ParaOficina extends WorkerEntrypoint {
  async quien(llave) { const u = await acceso.persona(this.env, await sha256(String(llave))); return u && { usuario: u.usuario, nombre: u.nombre, marcas: u.marcas }; }
}

/** Puerta de Informes. Sin dirección pública: solo la usa aurita-informes, que ya comprobó quién pregunta. */
export class ParaInformes extends WorkerEntrypoint {
  atencion(marca, desde, hasta) { return informes.atencion(this.env, marca, desde, hasta); }
  redactar(sistema, texto) { return informes.redactar(this.env, sistema, texto); }
}

/** Puerta de Conciliación. Sin dirección pública: allá ya se comprobó quién confirma. */
export class ParaConciliacion extends WorkerEntrypoint {
  chats(x) { return pagos.chats(this.env, x); }
  cruzar(x) { return pagos.cruzar(this.env, x); }
  descruzar(x) { return pagos.descruzar(this.env, x); }
  avisarCajas() { return avisos.cajas(this.env); }
}

export default {
  async fetch(req, env, ctx) {
    const cabeceras = {
      'access-control-allow-origin': env.ORIGEN,
      'access-control-allow-headers': 'authorization,content-type',
      'access-control-allow-methods': 'GET,POST',
      'access-control-max-age': '86400',
      'cache-control': 'no-store',
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cabeceras });
    let r;
    try {
      r = await atender(req, env, ctx);
    } catch (e) {
      if (/D1.*(limit|exceed)/is.test(e.message)) { console.error(e.message); e = new Falla(503, 'Se llenó el cupo gratis de hoy. Vuelve solo a las 8 de la noche.'); }
      const clara = e instanceof Falla || /^(Meta|TikTok|WhatsApp|Falta)/.test(e.message);
      if (!clara) console.error(e.stack);
      r = Response.json({ error: clara ? e.message : 'Algo falló. Intenta de nuevo.' }, { status: e.estado || (clara ? 502 : 500) });
    }
    r = new Response(r.body, r);
    for (const k in cabeceras) if (k !== 'cache-control' || !r.headers.has(k)) r.headers.set(k, cabeceras[k]);
    return r;
  },

  scheduled: (evento, env) => Promise.all([meta.revisar(env), oportunidades.mover(env).catch((e) => console.error('oportunidades', e.message)), avisos.avisar(env).catch((e) => console.error('avisos', e.message)), avisos.caidas(env).catch((e) => console.error('caídas', e.message))]),
};
