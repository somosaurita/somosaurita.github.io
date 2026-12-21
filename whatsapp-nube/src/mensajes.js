// Pasa los mensajes de WhatsApp al formato del CRM.
import { normalizeMessageContent, jidNormalizedUser } from '@whiskeysockets/baileys';
import { ARCHIVOS, fichaDe } from './archivos.js';

// Avisos entre aparatos, reacciones y votos: no son mensajes que alguien tenga que leer.
const INTERNOS = /^(protocol|senderKeyDistribution|fastRatchetKeySenderKeyDistribution|reaction|encReaction|pollUpdate|keepInChat|pinInChat|album|secretEncrypted|encEventResponse|stickerSyncRmr|messageHistoryNotice|messageHistoryBundle|bcall|chat|call|placeholder)(Message)?$|^messageContextInfo$/;
const encuesta = (m) => { const k = Object.keys(m).find((x) => /^pollCreationMessage/.test(x) && m[x]?.name); return k ? 'Encuesta: ' + m[k].name + (m[k].options?.length ? ' (' + m[k].options.map((o) => o.optionName).join(', ') + ')' : '') : ''; };
const linea = (...l) => l.filter(Boolean).join(' · ');

/** Lo que se puede contar en palabras de los tipos menos comunes. */
function especial(m) {
  const p = m.productMessage?.product, o = m.orderMessage, i = m.interactiveMessage, t = m.templateMessage?.hydratedTemplate || m.templateMessage?.hydratedFourRowTemplate;
  return encuesta(m)
    || (p ? 'Producto: ' + linea(p.title, p.description, m.productMessage.body) : '')
    || (o ? 'Pedido del catálogo: ' + linea(o.itemCount && o.itemCount + ' productos', o.orderTitle, o.message) : '')
    || (m.contactsArrayMessage ? 'Contactos: ' + (m.contactsArrayMessage.contacts || []).map((c) => c.displayName).join(', ') : '')
    || (m.liveLocationMessage ? 'Ubicación en vivo: ' + m.liveLocationMessage.degreesLatitude + ', ' + m.liveLocationMessage.degreesLongitude : '')
    || (i ? linea(i.header?.title, i.body?.text, i.footer?.text) : '') || m.interactiveResponseMessage?.body?.text || t?.hydratedContentText
    || m.buttonsMessage?.contentText || (m.listMessage ? linea(m.listMessage.title, m.listMessage.description) : '')
    || (m.eventMessage ? 'Evento: ' + m.eventMessage.name : '') || (m.groupInviteMessage ? 'Invitación al grupo ' + m.groupInviteMessage.groupName : '') || '';
}

/** El nombre técnico de un mensaje de verdad que no se sabe leer; nada si es un aviso interno. */
export function desconocido(mensaje) {
  const m = normalizeMessageContent(mensaje);
  return (m && Object.keys(m).find((k) => m[k] != null && !INTERNOS.test(k))) || '';
}

export const persona = (j) => /@(s\.whatsapp\.net|lid)$/.test(j || '');

/** Texto y archivo de un mensaje; nada si es un aviso interno de WhatsApp. */
export function contenido(mensaje, key) {
  const m = normalizeMessageContent(mensaje);
  if (!m) return null;
  const tipo = ARCHIVOS.find((t) => m[t]);
  const texto = m.conversation || m.extendedTextMessage?.text || (tipo && m[tipo].caption) || m.buttonsResponseMessage?.selectedDisplayText
    || m.listResponseMessage?.title || m.templateButtonReplyMessage?.selectedDisplayText
    || (m.locationMessage ? 'Ubicación: ' + m.locationMessage.degreesLatitude + ', ' + m.locationMessage.degreesLongitude : '')
    || (m.contactMessage ? 'Contacto: ' + m.contactMessage.displayName : '') || especial(m);
  return texto || tipo ? { texto: texto || '', archivo: !!tipo, ...(tipo && key && fichaDe(tipo, m[tipo], key)) } : null;
}

const POR_CHAT = 80; // lo que muestra la pantalla del CRM
const POR_TANDA = 100;

/**
 * Ordena un paquete de chats anteriores en tandas, lo más reciente primero. Sin grupos ni estados.
 * «telefonoDe» cambia un «lid» por su teléfono; «yaHay» dice cuántos mensajes de un chat entraron antes.
 */
export async function ordenar({ contacts = [], messages = [] }, yo, telefonoDe, yaHay) {
  const sabidos = new Map(), cuantos = new Map(), nombres = new Map(), mensajes = [], fichas = [];
  const quien = async (jid, alt) => {
    if (!persona(jid)) return '';
    if (!sabidos.has(jid)) sabidos.set(jid, jidNormalizedUser((jid.endsWith('@lid') && (alt || (await telefonoDe(jid)))) || jid));
    const c = sabidos.get(jid);
    return c === yo ? '' : c;
  };
  for (const c of contacts) {
    const n = c.name || c.notify || c.verifiedName, id = n && (await quien(c.id, c.phoneNumber));
    if (id && (c.name || !nombres.has(id))) nombres.set(id, String(n).slice(0, 80));
  }
  const seg = (m) => Number(m.messageTimestamp) || 0;
  for (const m of messages.filter((x) => x?.key?.id && seg(x)).sort((a, b) => seg(b) - seg(a))) {
    const c = contenido(m.message, m.key), contacto = c && (await quien(m.key.remoteJid, m.key.remoteJidAlt));
    if (!contacto) continue;
    const n = cuantos.get(contacto) ?? yaHay(contacto);
    if (n >= POR_CHAT) continue;
    cuantos.set(contacto, n + 1);
    if (m.pushName && !m.key.fromMe && !nombres.has(contacto)) nombres.set(contacto, m.pushName.slice(0, 80));
    mensajes.push({ id: m.key.id, contacto, entrante: m.key.fromMe ? 0 : 1, fecha: seg(m) * 1000, texto: c.texto.slice(0, 4000), adjunto: c.aviso || (c.archivo ? 'telefono' : '') });
    if (c.ficha) fichas.push(c.ficha);
  }
  const tandas = [];
  for (let i = 0; i < mensajes.length; i += POR_TANDA) tandas.push(mensajes.slice(i, i + POR_TANDA));
  return { tandas, nombres, cuantos, fichas };
}
