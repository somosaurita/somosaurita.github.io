// Prueba cómo se ordenan los chats anteriores, con mensajes inventados.
import assert from 'node:assert/strict';
import { ordenar } from '../src/mensajes.js';

const yo = '584129999999@s.whatsapp.net', ana = '584120000001@s.whatsapp.net';
const m = (id, remoteJid, t, texto, extra = {}) => ({ key: { id, remoteJid, fromMe: false, ...extra }, messageTimestamp: t, message: texto === null ? null : { conversation: texto } });
const datos = {
  contacts: [{ id: '77@lid', name: 'Beto' }, { id: ana, notify: 'anita' }, { id: ana, name: 'Ana' }, { id: '1@g.us', name: 'Grupo' }],
  messages: [m('a', ana, 10, 'primero'), m('b', ana, 30, 'último', { fromMe: true }), m('c', '1@g.us', 40, 'grupo'), m('d', 'status@broadcast', 40, 'estado'), m('e', '77@lid', 20, 'con lid'), m('f', yo, 50, 'a mí'), m('g', ana, 60, null),
    { key: { id: 'h', remoteJid: ana, fromMe: false }, messageTimestamp: 5, message: { imageMessage: { caption: 'foto' } } }],
};
const r = await ordenar(datos, yo, async (j) => (j === '77@lid' ? '584120000077@s.whatsapp.net' : null), () => 0);
assert.deepEqual(r.tandas.flat().map((x) => x.id), ['b', 'e', 'a', 'h']);
assert.equal(r.tandas[0][1].contacto, '584120000077@s.whatsapp.net');
assert.deepEqual([r.tandas[0][0].entrante, r.tandas[0][3].adjunto, r.tandas[0][3].texto, r.tandas[0][0].fecha], [0, 'telefono', 'foto', 30000]);
assert.deepEqual([...r.nombres.values()].sort(), ['Ana', 'Beto']);
const muchos = { messages: Array.from({ length: 300 }, (_, i) => m('x' + i, i % 2 ? ana : '584120000002@s.whatsapp.net', 1000 + i, 't')) };
const t = await ordenar(muchos, yo, async () => null, (c) => (c === ana ? 70 : 0));
assert.deepEqual([t.tandas.flat().length, t.tandas[0][0].id, t.tandas[0].length], [90, 'x299', 90]);
console.log('bien  ordena los chats anteriores en tandas');

// La foto: se cifra en memoria y el propio descifrado de Baileys la tiene que leer igual.
const { subirFoto } = await import('../src/fotos.js'), { downloadEncryptedContent, getMediaKeys, proto } = await import('@whiskeysockets/baileys');
const foto = Buffer.from(Array.from({ length: 50001 }, (_, i) => (i * 7) % 251));
let subido, vueltas = 0;
const sock = { refreshMediaConn: async () => ({ auth: 'a/b', hosts: [{ hostname: 'caido' }, { hostname: 'bueno' }] }) };
const pedir = async (url, o) => { vueltas++; if (url.includes('caido')) throw new Error('x'); subido = { url, cuerpo: o.body }; return Response.json({ url: 'https://u', direct_path: '/d' }); };
const im = await subirFoto(sock, { datos: foto.toString('base64'), mini: 'AAAA', ancho: 10, alto: 20 }, 'hola', pedir);
assert.ok(vueltas === 2 && subido.url.startsWith('https://bueno/mms/image/') && subido.url.includes('auth=a%2Fb'));
const real = globalThis.fetch;
globalThis.fetch = async () => new Response(subido.cuerpo);
const trozos = [];
for await (const c of await downloadEncryptedContent('https://u', await getMediaKeys(im.mediaKey, 'image'))) trozos.push(c);
globalThis.fetch = real;
assert.ok(Buffer.concat(trozos).equals(foto));
const ida = proto.Message.decode(proto.Message.encode(proto.Message.fromObject({ imageMessage: im })).finish()).imageMessage;
assert.deepEqual([ida.caption, ida.directPath, Number(ida.fileLength), ida.height], ['hola', '/d', 50001, 20]);
await assert.rejects(subirFoto(sock, { datos: 'AAAA' }, '', async () => Response.json({}, { status: 500 })), /no se pudo subir/);
console.log('bien  cifra y sube una foto');
process.exit(0);
