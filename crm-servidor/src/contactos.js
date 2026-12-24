// Quién es cada cliente: sus datos, los teléfonos que escribe y cómo seguirle hablando por WhatsApp sin salir del chat.
import { exigir } from './falla.js';
import { anotar } from './datos.js';
import * as whatsapp from './whatsapp.js';

export const REDES = { whatsapp: 'WhatsApp', instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok' };
export const GENEROS = ['mujer', 'hombre'];
// WhatsApp puede cerrar un número que le escribe a mucha gente nueva en un día.
const NUEVOS_AL_DIA = 20;

/** Un celular de Venezuela, o uno de otro país escrito con «+». Siempre queda igual: +584121234567. Si no lo es, nada. */
export function telefono(s) {
  const t = String(s || '').trim(), con = /^(\+|00)/.test(t), n = t.replace(/\D/g, '').replace(/^00/, '');
  const c = n.replace(/^58(?=0?4\d{9}$)/, '').replace(/^0/, '');
  if (/^4(12|14|16|22|24|26)\d{7}$/.test(c)) return '+58' + c;
  return con && !n.startsWith('58') && /^[1-9]\d{9,14}$/.test(n) ? '+' + n : '';
}

const EN_TEXTO = /(?<!\d)(?:(?:\+|00)?58[\s.\-()]*)?\(?0?4(?:12|14|16|22|24|26)\)?(?:[\s.\-/]*\d){7}(?!\d)|(?<!\d)\+\d(?:[\s.\-()]?\d){9,14}(?!\d)/g;
const enTexto = (t) => (String(t).match(EN_TEXTO) || []).map(telefono).filter(Boolean);

/** Los teléfonos que escribió el cliente, el más nuevo primero. Los que escribió el vendedor no son del cliente: suelen ser los de pagar. */
export function numeros(mensajes) {
  const nuestros = new Set(mensajes.filter((m) => !m.entrante).flatMap((m) => enTexto(m.texto)));
  return [...new Set(mensajes.filter((m) => m.entrante).flatMap((m) => enTexto(m.texto)).reverse())].filter((x) => !nuestros.has(x));
}

/** El usuario de Instagram o TikTok. Mientras nadie cambie el nombre del chat, el nombre es el usuario. */
export const usuarioDe = (c) => c.usuario || (/^@\S+$/.test(c.nombre) ? c.nombre : '');

const plano = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Lo que la IA dice haber leído, comprobado contra lo que de verdad escribió el cliente. */
export function comprobar(j, mensajes) {
  const dijo = plano(mensajes.filter((m) => m.entrante).map((m) => m.texto).join('\n')), palabras = new Set(dijo.split(/[^a-zñ]+/));
  const s = (x) => (typeof x === 'string' ? x.trim() : ''), nombre = s(j.nombre).replace(/\s+/g, ' '), partes = plano(nombre).split(/[^a-zñ]+/).filter(Boolean);
  const tel = telefono(s(j.telefono)), correo = s(j.correo).toLowerCase(), red = plano(s(j.red)), genero = plano(s(j.genero));
  return {
    persona: nombre.length >= 3 && nombre.length <= 60 && !/[\d@<>]/.test(nombre) && partes.length && partes.every((p) => palabras.has(p)) ? nombre.replace(/(^|\s)\p{L}/gu, (l) => l.toUpperCase()) : '',
    telefono: tel && numeros(mensajes).includes(tel) ? tel : '',
    correo: /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(correo) && dijo.includes(plano(correo)) ? correo : '',
    genero: GENEROS.includes(genero) ? genero : '',
    red: REDES[red] ? red : '',
  };
}

/** Llena lo que falta de la ficha con lo que leyó la IA. Nunca cambia lo que ya estaba ni lo que escribió una persona. */
export async function completar(env, c, d) {
  const n = {};
  for (const k of ['persona', 'telefono', 'correo', 'genero', 'red']) if (d[k] && !c[k]) n[k] = d[k];
  // Si alguien del equipo ya le puso nombre al chat, ese manda.
  const usuario = usuarioDe(c), automatico = !c.nombre || c.nombre === usuario || (c.telefono && c.nombre.endsWith(c.telefono)) || c.tipo === 'facebook';
  if (n.persona && !automatico) delete n.persona;
  if (!Object.keys(n).length) return;
  const nombre = n.persona ? [n.persona, usuario || (c.tipo === 'whatsapp' ? c.telefono : '')].filter(Boolean).join(' · ') : c.nombre;
  const r = await env.DB.prepare(`UPDATE conversaciones SET persona=?1, telefono=?2, correo=?3, genero=?4, red=?5, nombre=?6, usuario=?7, cambio=?8
    WHERE id=?9 AND persona=?10 AND telefono=?11 AND correo=?12 AND genero=?13 AND red=?14 AND nombre=?15`)
    .bind(...['persona', 'telefono', 'correo', 'genero', 'red'].map((k) => n[k] || c[k]), nombre, usuario, Date.now(), c.id, c.persona, c.telefono, c.correo, c.genero, c.red, c.nombre).run();
  if (!r.meta.changes) return;
  const antes = n.persona && c.nombre && c.nombre !== usuario && c.nombre !== c.telefono ? ` (antes decía ${c.nombre})` : '';
  await anotar(env, 'lead', c.id, 'IA', 'Datos del cliente: ' + [n.persona && n.persona + antes, n.telefono, n.correo, n.genero, n.red && 'prefiere ' + REDES[n.red]].filter(Boolean).join(' · '), 1, c.vez);
}

/** Por dónde se le puede responder a este cliente en el mismo chat. */
export const vias = async (env, c) => [{ id: 0, tipo: c.tipo, canal: c.canal }].concat((await env.DB.prepare(`SELECT r.id, c.tipo, c.nombre AS canal FROM rutas r
  JOIN canales c ON c.id=r.canal_id WHERE r.conv_id=? AND c.activo=1 ORDER BY r.id`).bind(c.id).all()).results);

export async function via(env, c, id) {
  if (!Number(id)) return c;
  const r = await env.DB.prepare('SELECT c.tipo, c.datos, c.id AS canal_id, c.ext_id AS canal_ext, r.ext_id FROM rutas r JOIN canales c ON c.id=r.canal_id WHERE r.id=? AND r.conv_id=? AND c.activo=1').bind(Number(id), c.id).first();
  exigir(r, 409, 'Ese número ya no está conectado. Elige otra vía.');
  return { ...c, ...r };
}

/** Quien reciba un chat que también va por WhatsApp tiene que atender ese número. */
export async function puedeRecibir(env, c, quien) {
  const l = (await env.DB.prepare('SELECT c.atiende FROM rutas r JOIN canales c ON c.id=r.canal_id WHERE r.conv_id=?').bind(c.id).all()).results;
  return l.every((x) => x.atiende.split(',').includes(quien));
}

/** Otros chats que se pueden ver del mismo cliente: misma marca, mismo teléfono. */
export const otros = async (env, { f, v }, c) => (!c.telefono ? [] : (await env.DB.prepare(`SELECT v.id, c.tipo, c.nombre AS canal, v.ultimo FROM conversaciones v JOIN canales c ON c.id=v.canal_id
  WHERE v.telefono=? AND v.telefono<>'' AND v.id<>? AND c.marca=? AND ${f.join(' AND ')} ORDER BY v.ultimo DESC LIMIT 5`).bind(c.telefono, c.id, c.marca, ...v).all()).results);

/** Le abre al chat la vía de WhatsApp. No manda nada: el primer mensaje lo escribe y lo envía la persona. */
export async function aWhatsapp(env, u, c, b, visible) {
  exigir(c.tipo !== 'whatsapp', 400, 'Este chat ya es de WhatsApp.');
  const tel = telefono(b.telefono || c.telefono);
  exigir(tel, 400, 'Escribe el celular completo, por ejemplo 0412 1234567. Si es de otro país, con + y su código.');
  const canal = await env.DB.prepare("SELECT * FROM canales WHERE id=? AND tipo='whatsapp' AND activo=1 AND marca=?").bind(Number(b.canal) || 0, c.marca).first();
  const atienden = canal ? canal.atiende.split(',').filter(Boolean) : [];
  exigir(canal && (u.admin || atienden.includes(u.usuario)), 404, 'Elige un número de WhatsApp que atiendas.');
  // El chat queda de alguien que atiende ese número: los demás no ven un WhatsApp ajeno.
  const dueno = atienden.includes(c.asignado) ? c.asignado : !c.asignado && atienden.includes(u.usuario) ? u.usuario : !c.asignado && atienden.length === 1 ? atienden[0] : '';
  exigir(dueno, 409, c.asignado ? 'Quien atiende este chat no atiende ese número. Cambia primero «Lo atiende».' : 'Elige primero en la ficha quién lo atiende.');
  const contacto = tel.slice(1) + '@s.whatsapp.net';
  const ya = async () => {
    const r = await env.DB.prepare('SELECT id, conv_id FROM rutas WHERE canal_id=? AND ext_id=?').bind(canal.id, contacto).first();
    if (r) return r;
    const x = await env.DB.prepare('SELECT id AS conv_id FROM conversaciones WHERE canal_id=? AND ext_id=?').bind(canal.id, contacto).first();
    return x && { id: 0, ...x };
  };
  let r = await ya();
  if (!r) {
    const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM rutas WHERE canal_id=? AND creado>?').bind(canal.id, Date.now() - 86400000).first();
    exigir(n < NUEVOS_AL_DIA, 429, `Ese número ya abrió ${NUEVOS_AL_DIA} chats nuevos hoy. Para que WhatsApp no lo bloquee, sigue mañana o usa otro número.`);
    exigir(await whatsapp.existe(env, canal.ext_id, tel.slice(1)), 404, 'Ese teléfono no tiene WhatsApp. Confírmalo con el cliente.');
    await env.DB.prepare('INSERT OR IGNORE INTO rutas (canal_id, ext_id, conv_id, creado) SELECT ?1,?2,?3,?4 WHERE NOT EXISTS (SELECT 1 FROM conversaciones WHERE canal_id=?1 AND ext_id=?2)').bind(canal.id, contacto, c.id, Date.now()).run();
    r = await ya();
  }
  // Ese cliente ya hablaba por ese número: se abre ese chat, sin mezclarlos.
  const nuevo = r.conv_id === c.id;
  if (!nuevo) exigir(await visible(r.conv_id), 409, 'Ese cliente ya habla por WhatsApp con otra persona del equipo.');
  await env.DB.prepare("UPDATE conversaciones SET telefono=?, usuario=?, red='whatsapp', asignado=CASE WHEN ? THEN ? ELSE asignado END, cambio=? WHERE id=?").bind(tel, usuarioDe(c), nuevo ? 1 : 0, dueno, Date.now(), c.id).run();
  await anotar(env, 'lead', c.id, u.nombre, `Sigue por WhatsApp: ${tel} · ${canal.nombre}`, 1);
  return nuevo ? { ok: true, via: r.id } : { ok: true, chat: r.conv_id };
}

/** La base de clientes: una fila por persona, con todas las redes por donde ha hablado. */
export async function lista(env, { f, v }, p) {
  const filtros = [...f], valores = [...v], b = (p.get('buscar') || '').trim().toLowerCase();
  if (p.get('marca')) { filtros.push('c.marca=?'); valores.push(p.get('marca')); }
  const de = `FROM conversaciones v CROSS JOIN canales c ON c.id=v.canal_id WHERE ${filtros.join(' AND ')}`, cual = "c.marca||CASE WHEN v.telefono<>'' THEN v.telefono ELSE v.id END";
  // Se busca en todos sus chats, pero se devuelve la persona completa.
  const digitos = b.replace(/\D/g, '').replace(/^0/, ''), texto = "lower(v.nombre||' '||v.persona||' '||v.usuario||' '||v.correo||' '||v.telefono)";
  const busca = b ? ` HAVING MAX(instr(${texto},?)>0${digitos.length > 5 && !/[a-z@]/.test(b) ? ' OR instr(v.telefono,?)>0' : ''})` : '', vb = b ? [b, ...(busca.includes('v.telefono,?') ? [digitos] : [])] : [];
  const [cuenta, filas] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS n, IFNULL(SUM(con),0) AS con FROM (SELECT MAX(v.telefono<>'') AS con ${de} GROUP BY ${cual}${busca})`).bind(...valores, ...vb),
    env.DB.prepare(`SELECT MAX(v.ultimo) AS ultimo, MIN(v.creado) AS creado, json_group_array(json_object('id',v.id,'nombre',v.nombre,'persona',v.persona,'usuario',v.usuario,'telefono',v.telefono,'correo',v.correo,'genero',v.genero,'red',v.red,
        'etapa',v.etapa,'estado',v.estado,'asignado',v.asignado,'ultimo',v.ultimo,'tipo',c.tipo,'canal',c.nombre,'etiquetas',json(v.etiquetas),'otra',(SELECT group_concat(DISTINCT k.tipo) FROM rutas r JOIN canales k ON k.id=r.canal_id WHERE r.conv_id=v.id))) AS chats
      ${de} GROUP BY ${cual}${busca} ORDER BY 1 DESC LIMIT 300`).bind(...valores, ...vb),
  ]);
  return { ...cuenta.results[0], lista: filas.results.map(({ chats, ...x }) => {
    const l = JSON.parse(chats).sort((a, b) => b.ultimo - a.ultimo), uno = (k) => l.map((c) => c[k]).find(Boolean) || '';
    return { ...x, id: l[0].id, nombre: uno('persona') || uno('nombre').split(' · ')[0], telefono: uno('telefono'), correo: uno('correo'), genero: uno('genero'), red: uno('red'), etapa: l[0].etapa, estado: l[0].estado, asignado: l[0].asignado,
      etiquetas: [...new Set(l.flatMap((c) => c.etiquetas))], redes: l.flatMap((c) => [{ tipo: c.tipo, canal: c.canal, usuario: usuarioDe(c) }, ...(c.otra ? c.otra.split(',').map((tipo) => ({ tipo, canal: '', usuario: '' })) : [])]) };
  }) };
}
