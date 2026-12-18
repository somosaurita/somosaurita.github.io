// Prueba el CRM completo en local, con redes de mentira. No toca ninguna cuenta real.
//   node pruebas/probar.mjs          corre todo y termina
//   node pruebas/probar.mjs --dejar  deja el servidor encendido con datos inventados para ver la pantalla
import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import { spawn, execSync } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const aqui = fileURLToPath(new URL('..', import.meta.url));
const dejar = process.argv.includes('--dejar');
const S = 'http://127.0.0.1:8787', FALSO = 'http://127.0.0.1:8799';
const V = {
  CRM_SECRETO: 'prueba-secreto', CRM_ADMIN: 'prueba-admin-0123456789-0123456789-abc', META_APP: '1', META_SECRETO: 'prueba-meta', META_VERIFICACION: 'prueba-ver',
  META_API: FALSO + '/meta', WAHA_URL: FALSO + '/waha', WAHA_CLAVE: 'prueba-waha', TIKTOK_APP: 'app', TIKTOK_SECRETO: 'prueba-tiktok', TIKTOK_API: FALSO + '/tiktok',
  ORIGEN: process.env.ORIGEN || 'http://localhost:8788',
};
let fallas = 0, hechas = 0;
const ok = (c, t) => { hechas++; if (!c) fallas++; console.log((c ? 'bien  ' : 'FALLA ') + t); };
const firmar = (clave, t, alg = 'sha256') => createHmac(alg, clave).update(t).digest('hex');

/* ---------- redes de mentira ---------- */
const pedidos = [];
let n = 0;
const falso = createServer((q, r) => {
  let b = '';
  q.on('data', (d) => (b += d)).on('end', () => {
    const c = b ? JSON.parse(b) : null, u = new URL(q.url, FALSO), p = u.pathname;
    pedidos.push({ m: q.method, p, c, h: q.headers });
    const di = (j, e = 200) => { r.writeHead(e, { 'content-type': 'application/json' }); r.end(JSON.stringify(j)); };
    if (p === '/meta/oauth/access_token') return di({ access_token: 'larga' });
    if (p === '/meta/me/accounts') return di({ data: [
      { id: 'PAG_A', name: 'Página A', access_token: 'tok-a', instagram_business_account: { id: 'IG_A', username: 'marca.a' } },
      { id: 'PAG_B', name: 'Página B', access_token: 'tok-b' }] });
    if (p.endsWith('/subscribed_apps')) return di({ success: true });
    if (p === '/meta/me/messages') return c.recipient.id === 'ig-vencido' ? di({ error: { message: 'ventana vencida' } }, 400) : di({ message_id: 'salida-' + ++n });
    if (p.startsWith('/meta/')) return di({ username: 'cliente_ig', first_name: 'Ana', last_name: 'Prueba' });
    if (p === '/waha/api/sessions' && q.method === 'POST') return di({ name: c.name, status: 'STARTING' }, 201);
    if (p.endsWith('/auth/qr')) return di({ mimetype: 'image/png', data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' });
    if (p.startsWith('/waha/api/sessions/')) return di({ status: 'SCAN_QR_CODE' });
    if (p === '/waha/api/sendText') return di({ id: 'true_' + c.chatId + '_S' + ++n }, 201);
    if (p.endsWith('/oauth2/token/')) return di({ code: 0, data: { open_id: 'TT_A', access_token: 'tt1', refresh_token: 'rt1', expires_in: 1 } });
    if (p.endsWith('/oauth2/refresh_token/')) return di({ code: 0, data: { open_id: 'TT_A', access_token: 'tt2', refresh_token: 'rt2', expires_in: 86400 } });
    if (p.endsWith('/business/get/')) return di({ code: 0, data: { username: 'marca.tt' } });
    if (p.endsWith('/business/webhook/update/')) return di({ code: 0, data: {} });
    if (p.endsWith('/business/message/send/')) return di({ code: 0, data: { message: { message_id: 'tt-sal-' + ++n } } });
    di({ error: { message: 'ruta no prevista ' + p } }, 404);
  });
}).listen(8799, '127.0.0.1');

/* ---------- servidor ---------- */
// Copia de la configuración sin la IA, que solo existe con una cuenta de Cloudflare.
const conf = aqui + 'wrangler.prueba.jsonc', datos = aqui + '.prueba';
rmSync(datos, { recursive: true, force: true });
writeFileSync(conf, readFileSync(aqui + 'wrangler.jsonc', 'utf8').replace(/^\s*"ai".*\n/m, ''));
const opc = { cwd: aqui, shell: true, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } };
const W = 'npx --yes wrangler@4.176.0 ', comun = ' -c wrangler.prueba.jsonc --persist-to .prueba';
execSync(W + 'd1 migrations apply aurita-crm --local' + comun, { ...opc, stdio: 'pipe' });
const vars = Object.entries(V).map(([k, v]) => `--var "${k}:${v}"`).join(' ');
const dev = spawn(W + 'dev --ip 127.0.0.1 --port 8787 --show-interactive-dev-session=false ' + vars + comun, { ...opc, stdio: ['ignore', 'pipe', 'pipe'] });
let registro = '';
dev.stdout.on('data', (d) => (registro += d)); dev.stderr.on('data', (d) => (registro += d));
function apagar() {
  try { process.platform === 'win32' ? execSync('taskkill /pid ' + dev.pid + ' /t /f', { stdio: 'ignore' }) : dev.kill(); } catch {}
  falso.close();
  rmSync(conf, { force: true });
  for (let i = 0; i < 10; i++) try { rmSync(datos, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); break; } catch {}
}
for (let i = 0; ; i++) {
  if (await fetch(S + '/api/yo').then((r) => r.status === 401, () => false)) break;
  if (i > 60) { console.log(registro); apagar(); process.exit(1); }
  await new Promise((r) => setTimeout(r, 1000));
}

const api = async (llave, metodo, ruta, cuerpo) => {
  const r = await fetch(S + '/api/' + ruta, { method: metodo, headers: { authorization: 'Bearer ' + llave }, body: cuerpo && JSON.stringify(cuerpo) });
  return { e: r.status, j: await r.json() };
};
const A = V.CRM_ADMIN;
const entra = (ruta, texto, cab) => fetch(S + '/entrada/' + ruta, { method: 'POST', headers: cab, body: texto }).then((r) => r.status);
const porMeta = (o, clave = V.META_SECRETO) => { const t = JSON.stringify(o); return entra('meta', t, { 'x-hub-signature-256': 'sha256=' + firmar(clave, t) }); };
const aviso = (object, id, de, mid, text, extra = {}) => ({ object, entry: [{ id, messaging: [{ sender: { id: extra.is_echo ? id : de }, recipient: { id: extra.is_echo ? de : id }, timestamp: Date.now(), message: { mid, text, ...extra } }] }] });

try {
  /* permisos */
  ok((await api('x'.repeat(40), 'GET', 'yo')).e === 401, 'una llave inventada no entra');
  ok((await api(A, 'GET', 'toString')).e === 404, 'una ruta rara no existe');
  const nueva = async (nombre, marcas) => (await api(A, 'POST', 'usuario', { nombre, marcas })).j.enlace.split('#llave=')[1];
  const deAura = await nueva('Vendedor Aura', ['aura']), deIta = await nueva('Vendedor Italiana', ['italiana']);
  ok((await api(deAura, 'GET', 'yo')).j.marcas.join() === 'aura', 'cada persona recibe solo su marca');
  ok((await api(deAura, 'POST', 'usuario', { nombre: 'x', marcas: ['aura'] })).e === 403, 'un vendedor no crea accesos');
  ok((await api(deAura, 'POST', 'conectar-whatsapp', { marca: 'aura', nombre: 'x' })).e === 403, 'un vendedor no conecta números');
  ok((await api(A, 'POST', 'conectar-whatsapp', { marca: 'otra', nombre: 'x' })).e === 400, 'no acepta una marca que no existe');

  /* Meta */
  const ver = (t) => fetch(S + '/entrada/meta?hub.mode=subscribe&hub.challenge=123&hub.verify_token=' + t).then(async (r) => r.status + (await r.text()));
  ok((await ver(V.META_VERIFICACION)) === '200123' && (await ver('mala')).startsWith('403'), 'Meta verifica la dirección solo con la palabra correcta');
  ok((await api(A, 'POST', 'conectar-meta', { marca: 'aura', token: 'usuario' })).j.elegir?.length === 2, 'con varias páginas pregunta cuál');
  ok((await api(A, 'POST', 'conectar-meta', { marca: 'aura', token: 'usuario', pagina: 'PAG_A' })).j.conectados?.length === 2, 'conecta Facebook e Instagram de una vez');
  ok((await api(A, 'POST', 'conectar-meta', { marca: 'italiana', token: 'usuario', pagina: 'PAG_B' })).j.sinInstagram === true, 'avisa si la página no tiene Instagram');
  ok((await porMeta(aviso('instagram', 'IG_A', 'ig-1', 'm1', 'hola'), 'otra')) === 401, 'rechaza un aviso con firma falsa');
  ok((await porMeta(aviso('instagram', 'IG_A', 'ig-1', 'm1', '¿Precio del splash? 😊'))) === 200, 'recibe Instagram');
  await porMeta(aviso('instagram', 'IG_A', 'ig-1', 'm1', '¿Precio del splash? 😊'));
  await porMeta(aviso('page', 'PAG_A', 'fb-1', 'm2', 'Buenas, ¿hacen envíos?'));
  await porMeta(aviso('page', 'PAG_B', 'fb-2', 'm3', 'Quiero esencias'));
  await porMeta(aviso('instagram', 'IG_A', 'ig-vencido', 'm4', 'mensaje viejo'));
  await porMeta(aviso('instagram', 'DESCONOCIDO', 'ig-9', 'm9', 'no es nuestro'));

  /* WhatsApp: dos números de AURA y uno de Italiana */
  const numeros = [];
  for (const [marca, nombre] of [['aura', 'Ventas 1'], ['aura', 'Ventas 2'], ['italiana', 'Mayor']]) numeros.push((await api(A, 'POST', 'conectar-whatsapp', { marca, nombre })).j.sesion);
  ok(new Set(numeros).size === 3 && numeros.every(Boolean), 'agrega varios números de WhatsApp');
  const alta = pedidos.find((x) => x.p === '/waha/api/sessions').c.config.webhooks[0];
  ok(alta.url === S + '/entrada/whatsapp' && alta.hmac.key.length === 64 && alta.hmac.key !== V.CRM_SECRETO, 'el número avisa al CRM con su propia firma');
  ok((await api(A, 'GET', 'whatsapp?sesion=' + numeros[0])).j.qr?.startsWith('data:image/png'), 'muestra el QR');
  const porWa = (session, id, from, body, extra = {}, clave = alta.hmac.key) => {
    const t = JSON.stringify({ event: 'message.any', session, payload: { id, from, to: 'yo@c.us', fromMe: false, body, timestamp: Date.now() / 1000, _data: { notifyName: 'María' }, ...extra } });
    return entra('whatsapp', t, { 'x-webhook-hmac': firmar(clave, t, 'sha512') });
  };
  ok((await porWa(numeros[0], 'w0', '58412@c.us', 'x', {}, 'mala')) === 401, 'rechaza un WhatsApp con firma falsa');
  await porWa(numeros[0], 'w1', '584120000001@c.us', 'Hola, vi el anuncio');
  await porWa(numeros[1], 'w1', '584120000001@c.us', 'Hola al otro número');
  await porWa(numeros[2], 'w3', '584120000002@c.us', 'Precio al mayor');
  await porWa(numeros[0], 'w4', '1203@g.us', 'mensaje de grupo');
  await porWa(numeros[0], 'w5', 'status@broadcast', 'estado');

  /* TikTok */
  const { url } = (await api(A, 'POST', 'conectar-tiktok', { marca: 'aura' })).j;
  const estado = new URL(url).searchParams.get('state');
  const vuelta = (s) => fetch(S + '/tiktok/vuelta?code=c&state=' + encodeURIComponent(s), { redirect: 'manual' }).then((r) => r.status);
  ok((await vuelta(estado.replace('aura', 'italiana'))) === 400, 'TikTok: no deja cambiar la marca del enlace');
  ok((await vuelta(estado)) === 302, 'TikTok: conecta la cuenta');
  const porTt = (id, text, t0 = Math.floor(Date.now() / 1000)) => {
    const t = JSON.stringify({ event: 'im_receive_msg', user_openid: 'TT_A', content: JSON.stringify({ conversation_id: 'conv1', message_id: id, type: 'text', text: { body: text }, timestamp: Date.now(), from: 'cliente.tt', to: 'marca.tt', from_user: { id: 'u1' }, to_user: { id: 'TT_A' } }) });
    return entra('tiktok', t, { 'tiktok-signature': `t=${t0},s=${firmar(V.TIKTOK_SECRETO, t0 + '.' + t)}` });
  };
  ok((await porTt('t1', '¿Dónde compro?')) === 200, 'recibe TikTok');
  ok((await porTt('t2', 'repetido', 1000)) === 401, 'TikTok: rechaza un aviso viejo');

  /* bandeja */
  const todas = (await api(A, 'GET', 'conversaciones')).j, deA = (await api(deAura, 'GET', 'conversaciones')).j, deI = (await api(deIta, 'GET', 'conversaciones')).j;
  ok(todas.length === 8, 'guarda 8 conversaciones, sin grupos, estados ni cuentas ajenas (' + todas.length + ')');
  ok(deA.length === 6 && deA.every((c) => c.marca === 'aura'), 'AURA ve solo AURA');
  ok(deI.length === 2 && deI.every((c) => c.marca === 'italiana'), 'Italiana ve solo Italiana');
  ok((await api(deIta, 'GET', 'conversaciones?marca=aura')).j.length === 0, 'el filtro no abre la otra marca');
  ok((await api(deAura, 'GET', 'conversacion?id=' + deI[0].id)).e === 404, 'nadie abre una conversación de otra marca');
  ok((await api(deAura, 'POST', 'enviar', { id: deI[0].id, texto: 'x' })).e === 404, 'nadie responde en otra marca');
  ok((await api(deAura, 'POST', 'ficha', { id: deI[0].id, etapa: 'nuevo' })).e === 404, 'nadie edita una ficha de otra marca');
  const de = (tipo, f = () => true) => todas.find((c) => c.tipo === tipo && f(c));
  const ig = de('instagram', (c) => c.ultimo_texto.includes('splash')), wa = de('whatsapp', (c) => c.canal === 'Ventas 2'), tt = de('tiktok');
  const abierta = (await api(deAura, 'GET', 'conversacion?id=' + ig.id)).j;
  ok(abierta.mensajes.length === 1 && abierta.sin_leer === 1 && abierta.mensajes[0].texto.endsWith('😊'), 'un aviso repetido no se duplica');
  ok(abierta.nombre === '@cliente_ig', 'busca el nombre del cliente de Instagram');
  ok(!JSON.stringify(abierta).includes('datos') && !JSON.stringify((await api(A, 'GET', 'yo')).j).includes('tok-'), 'las claves nunca llegan a la pantalla');
  ok(wa.nombre === 'María · +584120000001', 'WhatsApp muestra nombre y teléfono');

  /* responder */
  const enviar = (c, texto) => api(deAura, 'POST', 'enviar', { id: c.id, texto });
  ok((await enviar(ig, '¡Hola! Te confirmo enseguida')).e === 200 && pedidos.at(-1).h.authorization === 'Bearer tok-a', 'responde por Instagram con la clave de su página');
  const salida = (await api(deAura, 'GET', 'conversacion?id=' + ig.id)).j.mensajes.at(-1);
  ok(salida.autor === 'Vendedor Aura' && !salida.entrante, 'queda quién respondió');
  await porMeta(aviso('instagram', 'IG_A', 'ig-1', 'salida-' + n, '¡Hola! Te confirmo enseguida', { is_echo: true }));
  ok((await api(deAura, 'GET', 'conversacion?id=' + ig.id)).j.mensajes.length === 2, 'el eco de la respuesta no se duplica');
  ok((await enviar(wa, 'Claro')).e === 200 && pedidos.at(-1).c.session === numeros[1], 'responde desde el número que recibió el mensaje');
  ok((await enviar(tt, 'En la web')).e === 200 && pedidos.at(-1).h['access-token'] === 'tt2', 'TikTok: renueva la clave vencida y responde');
  const mala = await enviar(de('instagram', (c) => c.ultimo_texto === 'mensaje viejo'), 'hola');
  ok(mala.e === 502 && mala.j.error.includes('ventana vencida'), 'si la red no lo envía, dice por qué');
  ok((await enviar(ig, '   ')).e === 400, 'no envía mensajes vacíos');

  /* ficha */
  await api(deAura, 'POST', 'ficha', { id: ig.id, etapa: 'cotizado', notas: 'Quiere 3', asignado: 'Vendedor Aura' });
  const filtradas = (await api(deAura, 'GET', 'conversaciones?etapa=cotizado&asignado=Vendedor%20Aura')).j;
  ok(filtradas.length === 1 && filtradas[0].id === ig.id, 'guarda etapa y responsable, y filtra');
  ok((await api(deAura, 'POST', 'ficha', { id: ig.id, etapa: 'inventada' })).e === 400, 'no acepta etapas inventadas');
  ok((await api(deAura, 'GET', 'conversaciones?buscar=' + encodeURIComponent("%' OR 1=1 --"))).j.length === 0, 'buscar no permite meter órdenes a la base');
  const antes = (await api(deAura, 'GET', 'cambio')).j.cambio;
  await new Promise((r) => setTimeout(r, 5));
  await porWa(numeros[0], 'w6', '584120000001@c.us', '<img src=x onerror=alert(1)>');
  ok((await api(deAura, 'GET', 'cambio')).j.cambio > antes, 'la pantalla se entera de un mensaje nuevo');

  /* quitar */
  const equipo = (await api(A, 'GET', 'usuarios')).j;
  await api(A, 'POST', 'quitar-usuario', { id: equipo.find((x) => x.nombre === 'Vendedor Italiana').id });
  ok((await api(deIta, 'GET', 'yo')).e === 401, 'al quitar a alguien, su enlace deja de servir');
  if (!dejar) {
    const canal = (await api(A, 'GET', 'yo')).j.canales.find((c) => c.nombre === 'Ventas 2');
    await api(A, 'POST', 'quitar-canal', { id: canal.id });
    ok(pedidos.at(-1).m === 'DELETE' && (await enviar(wa, 'x')).e === 404, 'al quitar un número se desconecta y no responde más');
  }
} catch (e) { fallas++; console.log('FALLA ' + e.stack); }

console.log(`\n${hechas} pruebas, ${fallas} fallas`);
if (fallas) console.log(registro.slice(-3000));
if (dejar && !fallas) {
  // El hub con su pantalla, apuntando a este servidor.
  const TIPO = { html: 'text/html', css: 'text/css', js: 'text/javascript', json: 'application/json' };
  createServer((q, r) => {
    let p = new URL(q.url, S).pathname;
    if (p.endsWith('/')) p += 'index.html';
    if (p === '/crm/config.json') return r.end(JSON.stringify({ servidor: S }));
    try {
      if (!/^\/(index\.html|crm\/[\w.]+)$/.test(p)) throw 0;
      const t = readFileSync(aqui + '..' + p);
      r.writeHead(200, { 'content-type': TIPO[p.split('.').pop()] + ';charset=utf-8', 'cache-control': 'no-store' });
      r.end(t);
    } catch { r.writeHead(404); r.end(); }
  }).listen(8788, '127.0.0.1');
  console.log('Servidor encendido en ' + S + '. Pantalla en http://localhost:8788/crm/. Llave de prueba: ' + A);
} else { apagar(); process.exit(fallas ? 1 : 0); }
