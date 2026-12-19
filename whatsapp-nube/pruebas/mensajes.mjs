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
process.exit(0);
