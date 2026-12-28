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

// Tipos menos comunes: se cuentan en palabras, y lo interno se calla.
{
  const { contenido: c, desconocido: d } = await import('../src/mensajes.js');
  const t = (m) => c(m, { id: 'x' })?.texto;
  assert.equal(t({ pollCreationMessageV3: { name: '¿Cuál?', options: [{ optionName: 'A' }, { optionName: 'B' }] } }), 'Encuesta: ¿Cuál? (A, B)');
  assert.equal(t({ orderMessage: { itemCount: 3, orderTitle: 'Tienda', message: 'Quiero esto' } }), 'Pedido del catálogo: 3 productos · Tienda · Quiero esto');
  assert.equal(t({ contactsArrayMessage: { contacts: [{ displayName: 'Uno' }, { displayName: 'Dos' }] } }), 'Contactos: Uno, Dos');
  assert.equal(t({ productMessage: { product: { title: 'Splash' } } }), 'Producto: Splash');
  assert.equal(t({ ephemeralMessage: { message: { conversation: 'temporal' } } }), 'temporal');
  assert.deepEqual([d({ reactionMessage: {} }), d({ protocolMessage: {}, messageContextInfo: {} }), d(null), d({ cosaNuevaMessage: {}, messageContextInfo: {} })], ['', '', '', 'cosaNuevaMessage']);
  console.log('bien  lee encuestas, pedidos y contactos, y reconoce lo que no sabe leer');
}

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

// Nota de voz, documento y video: cada uno por su dirección, con su llave y con lo que WhatsApp espera.
{
  const { subirArchivo } = await import('../src/fotos.js'), { fichaDe } = await import('../src/archivos.js'), laFoto = subido;
  for (const [clase, ruta, campo, mas, espera] of [['audio', 'audio', 'audioMessage', { voz: true, segundos: 4, mime: 'audio/ogg; codecs=opus' }, { ptt: true, seconds: 4 }], ['file', 'document', 'documentMessage', { nombre: 'precios.pdf', mime: 'application/pdf' }, { fileName: 'precios.pdf', caption: 'va' }], ['video', 'video', 'videoMessage', { mime: 'video/mp4' }, { caption: 'va' }]]) {
    const m = await subirArchivo(sock, { clase, datos: foto.toString('base64'), ...mas }, clase === 'audio' ? '' : 'va', pedir), x = proto.Message.decode(proto.Message.encode(proto.Message.fromObject(m)).finish())[campo];
    assert.ok(subido.url.startsWith(`https://bueno/mms/${ruta}/`), ruta);
    for (const k in espera) assert.equal(x[k], espera[k], clase + ' ' + k);
    globalThis.fetch = async () => new Response(subido.cuerpo);
    const l = []; for await (const c of await downloadEncryptedContent('https://u', await getMediaKeys(x.mediaKey, ruta))) l.push(c);
    globalThis.fetch = real;
    assert.ok(Buffer.concat(l).equals(foto));
    const f = fichaDe(campo, m[campo], { id: 'E1', remoteJid: ana, fromMe: true });
    assert.ok(f && f.ficha && f.aviso.startsWith('wa:'), 'ficha ' + clase);
  }
  subido = laFoto;
  console.log('bien  cifra y sube audios, documentos y videos');
}

// El archivo recibido: entero y por pedazos, aunque WhatsApp lo entregue en trozos de cualquier tamaño.
const { abrirArchivo, tramo } = await import('../src/archivos.js'), { contenido } = await import('../src/mensajes.js');
const llega = contenido({ imageMessage: { ...im, fileLength: foto.length } }, { id: 'F1', remoteJid: ana, fromMe: false });
assert.equal(llega.aviso, 'wa:' + JSON.stringify({ t: 'image', m: 'image/jpeg', p: 50001 }));
assert.deepEqual(contenido({ audioMessage: { seconds: 3 } }, { id: 'x' }), { texto: '', archivo: true });
const red = (conRango) => async (url, { headers }) => {
  assert.equal(new URL(url).hostname, 'mmg.whatsapp.net');
  const [, a, b] = /bytes=(\d+)-(\d+)/.exec(headers.range).map(Number), c = conRango ? subido.cuerpo.subarray(a, b + 1) : subido.cuerpo;
  return new Response(new ReadableStream({ start(s) { for (let i = 0; i < c.length; i += 777) s.enqueue(new Uint8Array(c.subarray(i, i + 777))); s.close(); } }), { status: conRango ? 206 : 200 });
};
const leer = async (rango, conRango = true) => { const x = await abrirArchivo(llega.ficha, rango, red(conRango)); return [x.status, x.headers.get('content-range'), Buffer.from(await x.arrayBuffer())]; };
for (const conRango of [true, false]) { const [e, , d] = await leer(null, conRango); assert.ok(e === 200 && d.equals(foto)); }
for (const [a, b] of [[0, 1], [0, 15], [5, 40], [16, 16], [17, 5000], [31, 32], [49990, 50000], [50000, 50000]]) {
  const [e, c, d] = await leer(`bytes=${a}-${b}`);
  assert.ok(e === 206 && c === `bytes ${a}-${b}/50001` && d.equals(foto.subarray(a, b + 1)), a + '-' + b);
}
assert.ok((await leer('bytes=-7'))[2].equals(foto.subarray(-7)) && (await leer('bytes=40000-'))[2].equals(foto.subarray(40000)));
assert.deepEqual([tramo('bytes=60000-', 50001), tramo('cualquiera', 10)], [null, null]);
assert.equal((await abrirArchivo(llega.ficha, 'bytes=60000-', red(true))).status, 416);
assert.equal(await abrirArchivo(llega.ficha, null, async () => new Response('', { status: 410 })), 'vencido');
await assert.rejects(abrirArchivo({ ...llega.ficha, d: '//otro.com/x' }, null, red(true)), /desconocida/);
console.log('bien  abre los archivos que llegan, enteros y por pedazos');
process.exit(0);
