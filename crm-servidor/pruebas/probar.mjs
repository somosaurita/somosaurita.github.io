// Prueba el CRM completo en local, con redes de mentira. No toca ninguna cuenta real.
//   node pruebas/probar.mjs          corre todo y termina
//   node pruebas/probar.mjs --dejar  deja el servidor encendido con datos inventados para ver la pantalla
import { createHmac, createHash, createCipheriv, pbkdf2Sync, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { deflateRawSync } from 'node:zlib';
import { spawn, execSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const aqui = fileURLToPath(new URL('..', import.meta.url));
const dejar = process.argv.includes('--dejar');
const S = 'http://127.0.0.1:8787', FALSO = 'http://127.0.0.1:8799';
const V = {
  CRM_SECRETO: 'prueba-secreto', CRM_ADMIN: 'prueba-admin-0123456789-0123456789-abc', META_APP: '1', META_SECRETO: 'prueba-meta', META_VERIFICACION: 'prueba-ver',
  META_API: FALSO + '/meta', WAHA_URL: FALSO + '/waha', WAHA_CLAVE: 'prueba-waha', TIKTOK_APP: 'app', TIKTOK_SECRETO: 'prueba-tiktok', TIKTOK_API: FALSO + '/tiktok', ZERNIO_API: FALSO + '/zernio',
  LLAVES_URL: FALSO + '/llaves.json', CANDADOS_URL: FALSO + '/candados/', ORIGEN: process.env.ORIGEN || 'http://localhost:8788',
  ADMINS: 'x,' + createHash('sha256').update('aura-equipo:jefe').digest('hex'), AMBAS: createHash('sha256').update('aura-equipo:doble').digest('hex'), IA_URL: FALSO + '/ia', DATOS_URL: FALSO + '/datos/', AVISOS_PRUEBA: FALSO + '/aviso/', ESPERA_MS: '-1000', REVISAR_MS: '1500',
};
let fallas = 0, hechas = 0;
const estados = {}; // cómo dice estar cada WhatsApp de mentira
const ok = (c, t) => { hechas++; if (!c) fallas++; console.log((c ? 'bien  ' : 'FALLA ') + t); };
const firmar = (clave, t, alg = 'sha256') => createHmac(alg, clave).update(t).digest('hex');

/* ---------- equipo de mentira, con el mismo formato de Somos Aurita ---------- */
const PRE = { aura: 'aura-equipo:', italiana: 'italiana-equipo:' }, mapa = { aura: {}, italiana: {} }, llaves = {};
// La llave de cada panel es una sola para todo su equipo, y abre también su candado.
const PANEL = { aura: randomBytes(32), italiana: randomBytes(32) }, candado = {};
for (const m in PANEL) { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', PANEL[m], iv); candado[m] = Buffer.concat([iv, c.update('panel ' + m), c.final(), c.getAuthTag()]); }
const sesionDe = (...ms) => Object.fromEntries(ms.map((m) => [m, PANEL[m].toString('base64')]));
for (const [u, clave, marcas] of [['vendeaura', 'clave-aura', ['aura']], ['vendeita', 'clave-ita', ['italiana']], ['jefe', 'clave-jefe', ['aura', 'italiana']], ['vende2', 'clave-dos', ['aura']], ['sale', 'clave-sale', ['aura']], ['nuevo', 'clave-nuevo', ['aura']], ['chofer', 'clave-chofer', ['aura', 'italiana']], ['doble', 'clave-doble', ['aura', 'italiana']]])
  for (const m of marcas) {
    const sal = randomBytes(16), iv = randomBytes(12), k = pbkdf2Sync(clave, sal, 310000, 32, 'sha256'), c = createCipheriv('aes-256-gcm', k, iv);
    const w = Buffer.concat([iv, c.update(PANEL[m]), c.final(), c.getAuthTag()]);
    mapa[m][createHash('sha256').update(PRE[m] + u).digest('hex')] = [sal.toString('base64'), w.toString('base64'), m === 'italiana' ? 'Nombre ' + u : w.toString('base64')];
    (llaves[u] ??= {})[m] = k.toString('base64');
  }

/* ---------- redes de mentira ---------- */
const pedidos = [], chats = {}, preguntas = [], borradores = [], asistidas = [], zPerfiles = [{ id: 'pf-base', isDefault: true }], zAvisos = [], zCuentas = [];
let largo = [];
// Un audio de verdad (un segundo de tono) y una foto de verdad, para poder verlos en la pantalla.
const tono = Buffer.alloc(44 + 8000); tono.write('RIFF'); tono.writeUInt32LE(8036, 4); tono.write('WAVEfmt ', 8); tono.writeUInt32LE(16, 16); tono.writeUInt16LE(1, 20); tono.writeUInt16LE(1, 22); tono.writeUInt32LE(8000, 24); tono.writeUInt32LE(8000, 28); tono.writeUInt16LE(1, 32); tono.writeUInt16LE(8, 34); tono.write('data', 36); tono.writeUInt32LE(8000, 40);
for (let i = 0; i < 8000; i++) tono[44 + i] = 128 + 60 * Math.sin(i / 3);
const ARCHIVOS = { wfoto: [readFileSync(new URL('../../img/' + readdirSync(new URL('../../img/', import.meta.url)).find((x) => /\.(webp|png)$/.test(x)), import.meta.url))], waudio: [tono], wdoc: [Buffer.from('<script>1</script>')] };
let n = 0;
const falso = createServer((q, r) => {
  const trozos = [];
  q.on('data', (d) => trozos.push(d)).on('end', () => {
    const u = new URL(q.url, FALSO), p = u.pathname, crudo = Buffer.concat(trozos), b = p.startsWith('/aviso/') ? '' : crudo.toString(), c = b ? JSON.parse(b) : p.startsWith('/aviso/') && crudo.length ? crudo : null;
    if (p.startsWith('/candados/')) return r.end(candado[p.slice(10, -4)]);
    if (p !== '/llaves.json') pedidos.push({ m: q.method, p, c, h: q.headers });
    if (p === '/llaves.json') { r.writeHead(200); return r.end(JSON.stringify(mapa)); }
    const di = (j, e = 200) => { r.writeHead(e, { 'content-type': 'application/json' }); r.end(JSON.stringify(j)); };
    if (p.startsWith('/aviso/')) { r.writeHead(p.endsWith('muerto') ? 410 : 201); return r.end(); }
    if (p === '/meta/cdn/vence.jpg') { r.writeHead(403); return r.end(); }
    if (p === '/meta/cdn/nueva.jpg') { r.writeHead(200, { 'content-type': 'image/jpeg' }); return r.end('foto-meta'); }
    if (p === '/meta/cdn/nota.mp4') { r.writeHead(200, { 'content-type': 'audio/mp4' }); return r.end('audio-meta'); }
    if (p === '/meta/mArch') return di({ attachments: { data: [{ image_data: { url: FALSO + '/meta/cdn/nueva.jpg' } }, { video_data: { url: FALSO + '/meta/cdn/nota.mp4' } }] } });
    if (p === '/meta/vHist') return di({ story: { mention: { link: '', id: '1' } }, is_unsupported: false });
    if (p === '/meta/vComp') return di({ shares: { data: [{ link: 'https://www.facebook.com/x' }] } });
    if (p === '/meta/chat-largo') return di({ messages: { data: largo } });
    if (p === '/ia') {
      if (c.messages[0].content.includes('VOZ DEL PANEL')) { asistidas.push(c.messages); return di({ response: 'Hola, soy Blade.', usage: { prompt_tokens: 3000, completion_tokens: 40 } }); }
      if (c.messages[0].content.startsWith('Escribes por el asesor')) { borradores.push(c.messages); return di({ response: 'ASESOR: ' + (/caro/.test(c.messages[1].content) ? 'Te lo dejo en $3' : 'Claro, el **Splash Mango** está en $4.50. ¿Cuántos te anoto?'), usage: { prompt_tokens: 2000, completion_tokens: 60 } }); }
      preguntas.push(c.messages);
      const t = c.messages[1].content, e = /ya pagué/.test(t) ? 6 : /ya llegó/.test(t) ? 9 : /vale 10/.test(t) ? 3 : 2;
      return di({ response: /enredo/.test(t) ? 'no sé' : `{"etapa":${e},${/"nueva":true/.test(t) ? `"nueva":${/quiero otro/.test(t)},` : ''}"seguro":${/quizás/.test(t) ? 40 : 95},"motivo":"prueba 04141234567"${/me llamo/.test(t) ? ',"nombre":"' + (/inventa/.test(t) ? "Pedro Inventado" : "rosa díaz") + '","genero":"mujer","telefono":"' + (/confunde/.test(t) ? "0414-7654321" : "04161112233") + '","correo":"rosa@correo.com","red":"whatsapp"' : ""}}`, usage: { prompt_tokens: 1000, completion_tokens: 40 } });
    }
    if (p === '/datos/aura') return di({ productos: [['SPLASH MANGO 250ML', 'DEAR BODY', 300, []], ['CREMA COCO 200ML', 'DEAR BODY', 0, []]], tienda: [['Splash Mango 250 ml', 4.5, true], ['Crema de coco 200 ml', 2.5, true]] });
    if (p === '/datos/italiana') return di({ productos: [['INVICTUS', 'Fragancias', 5000, [0.046, 0.042, 0.039]], ['ENVASE CUBO 30ML', 'Envases', 10, [0.45, 0.4, 0]], ['COMBO INICIACION', 'Combos', 0, [110, 0, 0]]], tienda: [] });
    if (p.startsWith('/zernio/')) {
      const z = p.slice(7), k = q.method + ' ' + z;
      if (q.headers.authorization !== 'Bearer clave-zernio') return di({ error: { code: 'invalid_credentials', message: 'no' } }, 401);
      if (k === 'GET /accounts') return di({ data: zCuentas });
      if (k === 'GET /profiles') return di({ data: zPerfiles });
      if (k === 'POST /profiles') { const x = { id: 'pf-' + c.externalId, ...c }; zPerfiles.push(x); return di(x, 201); }
      if (k === 'GET /webhooks') return di({ data: zAvisos });
      if (k === 'POST /webhooks') { zAvisos.push({ id: 'w1', payloadVersion: 2, ...c }); return di(zAvisos[0], 201); }
      if (k === 'PATCH /webhooks/w1') return di(zAvisos[0]);
      if (k === 'POST /connections') return di({ id: 'cx', platform: 'tiktok', profileId: c.profileId, status: 'awaiting_authorization', accountIds: [], authUrl: 'https://tiktok.invalid/entrar' }, 201);
      if (k === 'GET /connections/cx') return di({ id: 'cx', platform: 'tiktok', profileId: 'pf-somos-aurita-aura', status: 'connected', accountIds: ['ZA'] });
      if (k === 'GET /accounts/ZA') return di({ id: 'ZA', username: 'marca.z' });
      if (k === 'GET /conversations') return di({ data: [{ id: 'zc1', participantName: 'Ana', participantUsername: 'ana.z' }] });
      if (k === 'GET /conversations/zc9') return di({ id: 'zc9', participantUsername: 'Vieja.Clienta', participantName: 'Vieja' });
      if (k === 'GET /conversations/zc1/messages') return di({ data: [{ id: 'z0', conversationId: 'zc1', accountId: 'ZA', direction: 'incoming', message: 'de antes', createdAt: new Date(Date.now() - 60000).toISOString() }] });
      if (k === 'POST /messages') return c.message === 'tarde' ? di({ error: { code: 'platform_api_error', message: 'window' } }, 400) : di({ conversationId: 'zc1', messageId: 'zs' + ++n });
      return di({ error: { message: 'no hay ' + k } }, 404);
    }
    if (p === '/waha/api/repasar') return di({ ok: true });
    if (p === '/meta/vNada') return di({ is_unsupported: true });
    if (p.startsWith('/waha/api/archivo/')) {
      const [cuerpo, tipo] = ARCHIVOS[decodeURIComponent(p.split('/')[5])] || [];
      if (!cuerpo) return di({ error: 'ya no está' }, 404);
      const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), a = m ? +m[1] : 0, z = m && m[2] ? Math.min(+m[2], cuerpo.length - 1) : cuerpo.length - 1;
      r.writeHead(m ? 206 : 200, { 'content-length': z - a + 1, ...(m && { 'content-range': `bytes ${a}-${z}/${cuerpo.length}` }) });
      return r.end(cuerpo.subarray(a, z + 1));
    }
    if (p === '/waha/api/traer') return di({});
    if (p === '/waha/api/contacts/check-exists') return di({ numberExists: !u.searchParams.get('phone').endsWith('0000') });
    if (p === '/meta/oauth/access_token') return di({ access_token: 'larga' });
    if (p === '/meta/me/accounts') return di({ data: [
      { id: 'PAG_A', name: 'Página A', access_token: 'tok-a', instagram_business_account: { id: 'IG_A', username: 'marca.a' } },
      { id: 'PAG_B', name: 'Página B', access_token: 'tok-b' }] });
    const cuenta = { 'Bearer tok-a': 'PAG_A', 'Bearer tok-b': 'PAG_B', 'Bearer sistema': 'IG_A' }[q.headers.authorization];
    if (p.endsWith('/conversations')) return chats[cuenta] === null ? di({ error: { message: 'clave vencida' } }, 400) : di(Array.isArray(chats[cuenta]?.[0]) ? { data: chats[cuenta][+u.searchParams.get('after') || 0], paging: chats[cuenta][(+u.searchParams.get('after') || 0) + 1] ? { next: 'x', cursors: { after: String((+u.searchParams.get('after') || 0) + 1) } } : {} } : { data: chats[cuenta] || [] });
    if (p === '/meta/me/assigned_instagram_accounts') return q.headers.authorization === 'Bearer sistema' ? di({ data: [{ id: 'IG_A', username: 'marca.a' }] }) : di({ error: { message: 'campo no existe' } }, 400);
    if (p.endsWith('/subscribed_apps')) return di({ success: true });
    if (p === '/meta/me/messages' || p === '/meta/IG_A/messages') return c.recipient.id === 'ig-vencido' ? di({ error: { message: 'ventana vencida' } }, 400) : di({ message_id: 'salida-' + ++n });
    if (p.startsWith('/meta/')) return di({ username: 'cliente_ig', first_name: 'Ana', last_name: 'Prueba' });
    if (p === '/waha/api/sessions' && q.method === 'POST') delete estados[c.name];
    if (p === '/waha/api/sessions' && q.method === 'POST') return di({ name: c.name, status: 'STARTING' }, 201);
    if (p.endsWith('/auth/qr')) return di({ mimetype: 'image/png', data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' });
    if (p.startsWith('/waha/api/sessions/') && q.method === 'GET' && estados[p.split('/').pop()] === 'NO') return di({ error: 'Ese número ya no está. Quítalo y agrégalo otra vez.' }, 404);
    if (p.startsWith('/waha/api/sessions/')) return di({ status: estados[p.split('/').pop()] || 'SCAN_QR_CODE' });
    if (p === '/waha/api/sendArchivo') return di({ id: 'SA' + ++n, archivo: 'wa:' + JSON.stringify({ t: c.archivo.clase, m: c.archivo.mime, p: 10, n: c.archivo.nombre }) }, 201);
    if (p === '/waha/api/sendText' || p === '/waha/api/sendImage') return di({ id: 'true_' + c.chatId + '_S' + ++n }, 201);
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
writeFileSync(conf, readFileSync(aqui + 'wrangler.jsonc', 'utf8').replace(/^\s*"ai"[^\n]*\n/m, ''));
const opc = { cwd: aqui, shell: true, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } };
const W = 'npx --yes wrangler@4.176.0 ', comun = ' -c wrangler.prueba.jsonc --persist-to .prueba';
execSync(W + 'd1 migrations apply aurita-crm --local' + comun, { ...opc, stdio: 'pipe' });
// Los vendedores de prueba ya atienden una cuenta: sin nada a su cargo el CRM no les abre.
const base = aqui + '.base.sql';
writeFileSync(base, `INSERT INTO canales (marca, tipo, nombre, ext_id, datos, creado, atiende) VALUES ('aura','prueba','Base','base-a','{}',1,'vendeaura,vende2,sale'), ('italiana','prueba','Base','base-i','{}',1,'vendeita');`);
execSync(W + 'd1 execute aurita-crm --local --yes --file .base.sql' + comun, { ...opc, stdio: 'pipe' });
rmSync(base, { force: true });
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
  const entrar = (usuario, l) => api('', 'POST', 'entrar', { usuario, llaves: l });
  const deAura = (await entrar(' VendeAura ', llaves.vendeaura)).j.llave, deIta = (await entrar('vendeita', llaves.vendeita)).j.llave;
  ok(deAura?.length === 64 && deIta?.length === 64, 'cada persona entra con su usuario y clave de Somos Aurita');
  ok((await entrar('chofer', llaves.chofer)).e === 401, 'con las dos marcas solo entran los autorizados');
  ok((await entrar('jefe', llaves.vendeaura)).e === 401, 'nadie entra con el usuario de otra persona');
  ok((await entrar('vendeaura', {})).e === 401 && (await entrar('noexiste', llaves.jefe)).e === 401 && (await entrar('vendeaura', { aura: 'basura' })).e === 401, 'sin la clave correcta no se entra');
  const deNuevo = (await entrar('nuevo', llaves.nuevo)).j.llave;
  ok((await api(deNuevo, 'GET', 'toca')).j.toca === false && (await api(deAura, 'GET', 'toca')).j.toca === true, 'el CRM solo le aparece a quien tiene algo a su cargo');
  ok((await api(deNuevo, 'GET', 'yo')).e === 403 && (await api(deNuevo, 'GET', 'conversaciones?marca=aura')).e === 403 && (await api(deNuevo, 'POST', 'conectar-whatsapp', { marca: 'aura', nombre: 'x' })).e === 403, 'sin nada a su cargo el servidor no le abre nada');
  const delJefe = (await entrar('jefe', llaves.jefe)).j.llave, de2 = (await entrar('vende2', llaves.vende2)).j.llave, deSale = (await entrar('sale', llaves.sale)).j.llave;
  const yoJefe = (await api(delJefe, 'GET', 'yo')).j, yoAura = (await api(deAura, 'GET', 'yo')).j;
  ok(yoJefe.admin && yoJefe.marcas.length === 2 && yoJefe.nombre === 'Nombre jefe' && !yoAura.admin && yoAura.nombre === 'Vendeaura', 'cada persona queda registrada sola, con su perfil');
  ok((await api(deAura, 'GET', 'personas')).e === 403 && (await api(deAura, 'POST', 'persona', { usuario: 'vendeaura', nombre: 'x', admin: true })).e === 403, 'un vendedor no se sube sus permisos');
  await api(delJefe, 'POST', 'persona', { usuario: 'vendeaura', nombre: 'Vendedor Aura' });
  ok((await api(delJefe, 'POST', 'persona', { usuario: 'jefe', nombre: 'Jefe' })).e === 400, 'un administrador no se queda fuera por error');
  await entrar('vendeaura', llaves.vendeaura);
  const gente = (await api(delJefe, 'GET', 'personas')).j, va = gente.find((x) => x.usuario === 'vendeaura');
  ok(gente.length === 6 && va.sesiones.length === 2 && va.sesiones[0].creado > 0 && va.nombre === 'Vendedor Aura', 'guarda las sesiones que abre cada persona y conserva su nombre');
  const conSesion = async (usuario, sesion) => (await api('', 'POST', 'entrar', { usuario, sesion })).j.llave;
  const yaDentro = await conSesion('jefe', sesionDe('aura', 'italiana')), soloAura = await conSesion('jefe', sesionDe('aura'));
  ok((await api(yaDentro, 'GET', 'yo')).j.marcas.length === 2 && (await api(yaDentro, 'GET', 'yo')).j.admin, 'con la sesión abierta en Somos Aurita entra sin clave');
  ok((await api(soloAura, 'GET', 'yo')).j.marcas.join() === 'aura', 'la sesión solo abre las marcas en las que ya entró');
  ok(!(await conSesion('vendeaura', sesionDe('italiana'))) && !(await conSesion('noexiste', sesionDe('aura'))) && !(await conSesion('jefe', { aura: PANEL.italiana.toString('base64') })) && !(await conSesion('jefe', {})), 'una sesión inventada o de otra marca no entra');
  delete mapa.aura[createHash('sha256').update('aura-equipo:sale').digest('hex')];
  await new Promise((r) => setTimeout(r, 1600));
  ok((await api(deSale, 'GET', 'yo')).e === 401 && (await entrar('sale', llaves.sale)).e === 401, 'quien sale de Somos Aurita pierde el CRM');
  ok((await api(deAura, 'GET', 'yo')).j.marcas.join() === 'aura', 'cada persona recibe solo su marca');
  ok((await api(deAura, 'POST', 'conectar-whatsapp', { marca: 'italiana', nombre: 'x' })).e === 400 && (await api(deAura, 'POST', 'conectar-meta', { marca: 'aura' })).e === 403, 'un vendedor no conecta cuentas de otra marca ni las páginas');
  ok((await api(A, 'POST', 'conectar-whatsapp', { marca: 'otra', nombre: 'x' })).e === 400, 'no acepta una marca que no existe');

  /* Meta */
  const ver = (t) => fetch(S + '/entrada/meta?hub.mode=subscribe&hub.challenge=123&hub.verify_token=' + t).then(async (r) => r.status + (await r.text()));
  ok((await ver(V.META_VERIFICACION)) === '200123' && (await ver('mala')).startsWith('403'), 'Meta verifica la dirección solo con la palabra correcta');
  ok((await api(A, 'POST', 'conectar-meta', { marca: 'aura', red: 'facebook', token: 'usuario' })).j.elegir?.length === 2, 'con varias páginas pregunta cuál');
  ok((await api(A, 'POST', 'conectar-meta', { marca: 'aura', red: 'instagram', token: 'usuario' })).j.error?.includes('no abre ninguna cuenta'), 'avisa si la clave no abre Instagram');
  const tipos = async () => (await api(A, 'GET', 'yo')).j.canales.filter((c) => c.marca === 'aura' && c.tipo !== 'prueba').map((c) => c.tipo).join();
  ok((await api(A, 'POST', 'conectar-meta', { marca: 'aura', red: 'facebook', token: 'usuario', pagina: 'PAG_A' })).j.conectado === 'Página A' && (await tipos()) === 'facebook', 'conecta solo Facebook');
  ok((await api(A, 'POST', 'conectar-meta', { marca: 'aura', red: 'instagram', token: 'sistema' })).j.conectado === '@marca.a' && (await tipos()) === 'facebook,instagram', 'conecta Instagram con su propia clave');
  await api(A, 'POST', 'conectar-meta', { marca: 'italiana', red: 'facebook', token: 'usuario', pagina: 'PAG_B' });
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

  /* chats anteriores de WhatsApp, por tandas, en un número aparte que después se quita */
  const conViejos = (await api(A, 'POST', 'conectar-whatsapp', { marca: 'aura', nombre: 'Viejos' })).j.sesion;
  const tanda = (payload, clave = alta.hmac.key) => { const t = JSON.stringify({ event: 'history', session: conViejos, payload }); return entra('whatsapp', t, { 'x-webhook-hmac': firmar(clave, t, 'sha512') }); };
  const viejo = (id, contacto, entrante, dias, texto) => ({ id, contacto, entrante, fecha: Date.now() - dias * 86400000, texto, adjunto: '' });
  const lote = { mensajes: [viejo('h3', '584140000001@s.whatsapp.net', 1, 1, '¿Tienen splash?'), viejo('h2', '584140000002@s.whatsapp.net', 1, 30, 'Pregunta vieja'), viejo('h1', '584140000001@s.whatsapp.net', 0, 2, 'Hola, dime'), viejo('h4', '584140000003@s.whatsapp.net', 1, 3, 'x'.repeat(139) + '😀 fin')] };
  ok((await tanda(lote, 'mala')) === 401, 'rechaza una tanda con firma falsa');
  await tanda(lote); await tanda(lote);
  await tanda({ mensajes: [], nombres: { '584140000001@s.whatsapp.net': 'Carla' } });
  const idViejos = (await api(A, 'GET', 'yo')).j.canales.find((c) => c.nombre === 'Viejos').id;
  const entraron = (await api(A, 'GET', 'conversaciones?canal=' + idViejos)).j, carla = entraron.find((c) => c.nombre === 'Carla · +584140000001'), otra = entraron.find((c) => c.nombre === '+584140000002');
  ok(entraron.length === 3 && carla?.sin_leer === 1 && carla.ultimo_texto === '¿Tienen splash?' && otra?.sin_leer === 0, 'copia los chats anteriores con su nombre, sin repetir, y lo viejo entra leído');
  ok((await api(A, 'GET', 'conversacion?id=' + carla.id)).j.mensajes.map((m) => m.texto).join('|') === 'Hola, dime|¿Tienen splash?', 'los mensajes anteriores quedan en orden');
  const marca = async (chats, solos) => { const t = JSON.stringify({ event: 'labels', session: conViejos, payload: { etiquetas: [{ nombre: 'En envío', color: 3 }, { nombre: 'Nuevo cliente', color: 1 }], chats, solos } }); return (await entra('whatsapp', t, { 'x-webhook-hmac': firmar(alta.hmac.key, t, 'sha512') })) === 200; };
  const con = async (e) => (await api(A, 'GET', 'conversaciones?etiqueta=' + encodeURIComponent(e))).j.map((c) => c.telefono + ':' + c.etiquetas.join('+')).join();
  await marca({ '584140000001@s.whatsapp.net': ['En envío', 'Nuevo cliente'], '584140000002@s.whatsapp.net': ['Nuevo cliente'], '584149999999@s.whatsapp.net': ['En envío'] });
  ok((await con('En envío')) === '+584140000001:En envío+Nuevo cliente', 'trae las etiquetas de WhatsApp y filtra por ellas');
  ok((await api(A, 'GET', 'yo')).j.canales.find((c) => c.id === idViejos).etiquetas.length === 2, 'la pantalla conoce la lista de etiquetas');
  await marca({ '584140000002@s.whatsapp.net': ['Nuevo cliente'] });
  ok((await con('En envío')) === '' && (await con('Nuevo cliente')) === '+584140000002:Nuevo cliente', 'quitar una etiqueta en el teléfono la quita del CRM');
  await marca({ '584140000009@s.whatsapp.net': ['En envío'] }, { '584140000009@s.whatsapp.net': 'Dora' });
  ok((await con('En envío')) === '+584140000009:En envío', 'un cliente con etiqueta entra aunque no tenga mensajes recientes');
  const deV = async () => (await api(A, 'GET', 'conversaciones?canal=' + idViejos)).j, dora = (await deV()).at(-1);
  ok(dora.nombre.startsWith('Dora') && dora.ultimo < 1100000000000 && dora.creado < 1100000000000, 'y va al final de la lista, sin contar como lead de hoy');
  const td = JSON.stringify({ event: 'history', session: conViejos, payload: { mensajes: [{ id: 'dora1', contacto: '584140000009@s.whatsapp.net', entrante: 1, texto: 'Hola, soy Dora', adjunto: '', fecha: Date.now() - 1000 }] } });
  await entra('whatsapp', td, { 'x-webhook-hmac': firmar(alta.hmac.key, td, 'sha512') });
  ok((await deV())[0].ultimo_texto === 'Hola, soy Dora' && (await deV())[0].creado > 1100000000000, 'cuando llega su mensaje sube con su fecha');
  await api(A, 'POST', 'quitar-canal', { id: idViejos });

  // Un mensaje que WhatsApp no dejó abrir se ve como pendiente, y cuando llega se pone en su sitio.
  const conNuevos = (await api(A, 'POST', 'conectar-whatsapp', { marca: 'aura', nombre: 'Repaso' })).j.sesion;
  const tandaN = (payload) => { const t = JSON.stringify({ event: 'history', session: conNuevos, payload }); return entra('whatsapp', t, { 'x-webhook-hmac': firmar(alta.hmac.key, t, 'sha512') }); };
  const avisa = (id, body, archivo) => { const t = JSON.stringify({ event: 'message.any', session: conNuevos, payload: { id, from: '584141111111@s.whatsapp.net', to: '', fromMe: false, timestamp: Math.floor(Date.now() / 1000) - 5, body, archivo } }); return entra('whatsapp', t, { 'x-webhook-hmac': firmar(alta.hmac.key, t, 'sha512') }); };
  const delPerdido = async () => { const c = (await api(A, 'GET', 'conversaciones?tipo=whatsapp&buscar=4141111111')).j[0]; return [c, (await api(A, 'GET', 'conversacion?id=' + c.id)).j.mensajes]; };
  await avisa('P1', '', 'nota:WhatsApp todavía no dejó abrir este mensaje');
  const [cp1, mp1] = await delPerdido();
  await avisa('P1', 'Hola, vengo del anuncio');
  await avisa('P1', '', 'nota:WhatsApp todavía no dejó abrir este mensaje');
  const [cp2, mp2] = await delPerdido();
  ok(cp1.sin_leer === 1 && mp1[0].archivos[0].tipo === 'nota' && mp2.length === 1 && mp2[0].texto === 'Hola, vengo del anuncio' && !mp2[0].adjunto && cp2.sin_leer === 1, 'un mensaje sin abrir se muestra y luego se completa solo');
  const canalV = (await api(A, 'GET', 'yo')).j.canales.find((c) => c.nombre === 'Repaso').id;
  await api(A, 'POST', 'repasar', { id: canalV });
  const chatsPedidos = pedidos.filter((x) => x.p === '/waha/api/repasar').at(-1)?.c.chats || [];
  const delTel = { mensajes: [{ id: 'P1', contacto: '584141111111@s.whatsapp.net', entrante: 1, fecha: Date.now() - 5000, texto: 'Hola, vengo del anuncio', adjunto: '' }, { id: 'P0', contacto: '584141111111@s.whatsapp.net', entrante: 1, fecha: Date.now() + 1000, texto: 'Se había perdido', adjunto: '' }], repaso: 1 };
  await tandaN(delTel); await tandaN(delTel);
  const cuentaR = (await api(A, 'GET', 'repaso?id=' + canalV)).j.cuenta;
  ok(chatsPedidos.some((x) => x.id === 'P1' && x.mio === false) && cuentaR.vistos === 4 && cuentaR.faltaban + cuentaR.viejos === 1 && (await delPerdido())[1].length === 2, 'compara con el teléfono y trae solo lo que faltaba');

  await api(A, 'POST', 'quitar-canal', { id: canalV });

  /* un WhatsApp quitado devuelve sus chats: a la cuenta nueva del mismo número, o a la misma cuenta */
  {
    const alta2 = async (nombre) => { const sesion = (await api(A, 'POST', 'conectar-whatsapp', { marca: 'aura', nombre })).j.sesion; return { sesion, id: (await api(A, 'GET', 'yo')).j.canales.find((c) => c.nombre === nombre).id }; };
    const manda = (sesion, mensajes) => { const t = JSON.stringify({ event: 'history', session: sesion, payload: { mensajes } }); return entra('whatsapp', t, { 'x-webhook-hmac': firmar(alta.hmac.key, t, 'sha512') }); };
    const de = (canal, k = A) => api(k, 'GET', 'conversaciones?canal=' + canal).then((r) => r.j);
    const X = '584147000001@s.whatsapp.net', Y = '584147000002@s.whatsapp.net', Z = '584147000003@s.whatsapp.net';
    const v1 = await alta2('Traspaso viejo');
    await manda(v1.sesion, [viejo('t1', X, 1, 5, 'Pregunta de antes'), viejo('t2', X, 0, 4, 'Respuesta de antes'), viejo('t3', Y, 1, 3, 'Solo en la vieja')]);
    const xV = (await de(v1.id)).find((c) => c.telefono === '+584147000001');
    await api(A, 'POST', 'nota', { id: xV.id, texto: 'nota vieja' });
    await api(A, 'POST', 'quitar-canal', { id: v1.id });
    const v2 = await alta2('Traspaso nuevo');
    await api(A, 'POST', 'canal', { id: v2.id, atiende: ['vendeaura'] });
    await manda(v2.sesion, [viejo('t2', X, 0, 4, 'Respuesta de antes'), viejo('t4', X, 1, 0, 'Hola otra vez'), viejo('t5', Z, 1, 0, 'Soy nuevo')]);
    const xN = (await de(v2.id)).find((c) => c.telefono === '+584147000001');
    await api(A, 'POST', 'nota', { id: xN.id, texto: 'nota nueva' });
    await api(A, 'POST', 'tarea', { id: xN.id, texto: 'llamar', minutos: 1440 });
    const lq = (await api(A, 'GET', 'quitados')).j, fila = lq.find((c) => c.id === v1.id);
    ok(fila?.chats === 2 && fila.mensajes === 3 && !lq.some((c) => c.id === v2.id), 'dice qué WhatsApp quitados guardan chats');
    ok((await api(deAura, 'GET', 'quitados')).e === 403 && (await api(deAura, 'POST', 'recuperar', { de: v1.id, a: v2.id })).e === 403, 'y solo un administrador los devuelve');
    const ita = (await api(A, 'GET', 'yo')).j.canales.find((c) => c.nombre === 'Mayor').id;
    ok((await api(A, 'POST', 'recuperar', { de: v1.id, a: ita })).e === 400 && (await api(A, 'POST', 'recuperar', { de: v2.id, a: v1.id })).e === 404, 'no cruza marcas ni toca una cuenta conectada');
    const mira = (await api(A, 'POST', 'recuperar', { de: v1.id, a: v2.id, probar: true })).j;
    ok(mira.repetidos === 1 && mira.mismosMensajes === 1 && (await de(v2.id)).length === 2, 'primero se puede mirar si es el mismo número, sin mover nada');
    const hecho = await api(A, 'POST', 'recuperar', { de: v1.id, a: v2.id }), l = await de(v2.id), x = l.find((c) => c.telefono === '+584147000001'), chat = (await api(A, 'GET', 'conversacion?id=' + x.id)).j;
    ok(hecho.j.unidos === 1 && l.length === 3 && x.id === xV.id && chat.mensajes.map((m) => m.texto).join('|') === 'Pregunta de antes|Respuesta de antes|Hola otra vez', 'pasa los chats a la cuenta nueva y une al cliente repetido sin duplicar mensajes');
    ok(x.ultimo_texto === 'Hola otra vez' && x.espera > 0 && ['nota vieja', 'nota nueva'].every((n) => chat.notas.some((y) => y.texto === n)) && chat.tareas.length === 1, 'con sus notas, sus tareas y lo que está por responder');
    ok((await de(v2.id, deAura)).length === 3 && (await api(deAura, 'GET', 'conversaciones?canal=' + v2.id)).j.every((c) => c.asignado === 'vendeaura'), 'los ve quien atiende la cuenta nueva');
    await manda(v2.sesion, [viejo('t6', X, 1, 0, 'Sigo aquí')]);
    ok((await de(v2.id)).length === 3 && (await api(A, 'POST', 'recuperar', { de: v1.id, a: v2.id })).j.unidos === 0, 'lo que llegue después sigue en el mismo chat, y repetir no cambia nada');
    await api(A, 'POST', 'quitar-canal', { id: v2.id });
    // Sin cuenta nueva: vuelve la misma, con sus chats y esperando su código.
    estados[v2.sesion] = 'NO';
    ok((await api(A, 'POST', 'recuperar', { de: v2.id })).j.ok && (await de(v2.id, deAura)).length === 3 && (await api(A, 'GET', 'yo')).j.canales.find((c) => c.id === v2.id).falla.includes('escanea'), 'una cuenta quitada vuelve con sus chats y avisa que falta escanear');
    ok((await api(A, 'GET', 'whatsapp?id=' + v2.id)).j.qr?.startsWith('data:image') && pedidos.filter((y) => y.p === '/waha/api/sessions').at(-1).c.name === v2.sesion, '«Ver estado» le prepara un código con su misma sesión');
    await manda(v2.sesion, [viejo('t7', Y, 1, 0, 'Al volver')]);
    ok((await de(v2.id)).length === 3 && (await de(v2.id))[0].ultimo_texto.length > 0, 'y al conectarse sigue en los mismos chats');
    // Muchos chats con la misma hora no se pierden entre una página y la siguiente.
    const v3 = await alta2('Misma hora');
    for (let i = 0; i < 60; i += 20) await manda(v3.sesion, Array.from({ length: 20 }, (_, k) => ({ ...viejo('h' + (i + k), `5841480000${10 + i + k}@s.whatsapp.net`, 1, 9, 'Hola'), fecha: 1760000000000 })));
    await manda(v3.sesion, [viejo('h98', '584148000098@s.whatsapp.net', 1, 0, 'Reciente'), { ...viejo('h99', '584148000099@s.whatsapp.net', 1, 9, 'Antiguo'), fecha: 1750000000000 }]);
    const p1 = await de(v3.id), p2 = await de(v3.id + '&antes=' + p1.at(-1).ultimo);
    ok(p1.length === 61 && p2.length === 1 && new Set([...p1, ...p2].map((c) => c.id)).size === 62, 'la lista no se salta chats que tienen la misma hora');
    // Un chat largo abre con los últimos 80 y deja subir hasta el primero.
    const L = '584148000098@s.whatsapp.net', largo = p1.find((c) => c.telefono === '+584148000098').id;
    for (let i = 0; i < 100; i += 50) await manda(v3.sesion, Array.from({ length: 50 }, (_, k) => viejo('l' + (i + k), L, 1, 200 - i - k, 'Mensaje ' + (i + k))));
    const c80 = (await api(A, 'GET', 'conversacion?id=' + largo)).j.mensajes, c160 = (await api(A, 'GET', 'conversacion?cuantos=160&id=' + largo)).j.mensajes;
    ok(c80.length === 80 && c160.length === 101 && c160[0].texto === 'Mensaje 0' && c160.at(-1).texto === 'Reciente', 'un chat largo deja ver hasta su primer mensaje');
    await api(A, 'POST', 'quitar-canal', { id: v3.id });
    await api(A, 'POST', 'quitar-canal', { id: v2.id });
  }

  const avisaWa = (status) => { const t = JSON.stringify({ event: 'session.status', session: numeros[1], payload: { status } }); return entra('whatsapp', t, { 'x-webhook-hmac': firmar(alta.hmac.key, t, 'sha512') }); };
  const fallaWa = async () => (await api(A, 'GET', 'yo')).j.canales.find((c) => c.nombre === 'Ventas 2').falla;
  await avisaWa('FAILED');
  ok((await fallaWa()).includes('escanea'), 'avisa si WhatsApp cierra un número');
  await avisaWa('WORKING');
  ok((await fallaWa()) === '', 'quita el aviso cuando vuelve');
  estados[numeros[1]] = 'WORKING';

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
  ok(deA.length === 4 && deA.every((c) => c.marca === 'aura' && c.tipo !== 'whatsapp'), 'AURA ve solo AURA, y ningún WhatsApp sin asignar');
  ok(deI.length === 1 && deI.every((c) => c.marca === 'italiana'), 'Italiana ve solo Italiana');
  ok((await api(deIta, 'GET', 'conversaciones?marca=aura')).j.length === 0, 'el filtro no abre la otra marca');
  ok((await api(deAura, 'GET', 'conversacion?id=' + deI[0].id)).e === 404, 'nadie abre una conversación de otra marca');
  ok((await api(deAura, 'POST', 'enviar', { id: deI[0].id, texto: 'x' })).e === 404, 'nadie responde en otra marca');
  ok((await api(deAura, 'POST', 'ficha', { id: deI[0].id, estado: 'ganado' })).e === 404, 'nadie edita una ficha de otra marca');
  const de = (tipo, f = () => true) => todas.find((c) => c.tipo === tipo && f(c));
  const ig = de('instagram', (c) => c.ultimo_texto.includes('splash')), wa = de('whatsapp', (c) => c.canal === 'Ventas 2'), tt = de('tiktok');
  const abierta = (await api(deAura, 'GET', 'conversacion?id=' + ig.id)).j;
  ok(abierta.mensajes.length === 1 && abierta.sin_leer === 1 && abierta.mensajes[0].texto.endsWith('😊'), 'un aviso repetido no se duplica');
  ok(abierta.nombre === '@cliente_ig', 'busca el nombre del cliente de Instagram');
  ok(!JSON.stringify(abierta).includes('datos') && !JSON.stringify((await api(A, 'GET', 'yo')).j).includes('tok-'), 'las claves nunca llegan a la pantalla');
  ok(wa.nombre === 'María · +584120000001', 'WhatsApp muestra nombre y teléfono');

  /* responder */
  const enviar = (c, texto) => api(deAura, 'POST', 'enviar', { id: c.id, texto });
  ok((await enviar(ig, '¡Hola! Te confirmo enseguida')).e === 200 && pedidos.at(-1).h.authorization === 'Bearer sistema', 'responde por Instagram con su propia clave');
  const salida = (await api(deAura, 'GET', 'conversacion?id=' + ig.id)).j.mensajes.at(-1);
  ok(salida.autor === 'Vendedor Aura' && !salida.entrante, 'queda quién respondió');
  await porMeta(aviso('instagram', 'IG_A', 'ig-1', 'salida-' + n, '¡Hola! Te confirmo enseguida', { is_echo: true }));
  ok((await api(deAura, 'GET', 'conversacion?id=' + ig.id)).j.mensajes.length === 2, 'el eco de la respuesta no se duplica');
  ok((await enviar(wa, 'Claro')).e === 404, 'nadie responde desde un WhatsApp que no atiende');
  /* dos números de la misma marca, uno de cada vendedor: ninguno ve nada del otro */
  const numA = (await api(A, 'GET', 'yo')).j.canales.find((c) => c.nombre === 'Ventas 2').id, numB = (await api(A, 'GET', 'yo')).j.canales.find((c) => c.nombre === 'Ventas 1').id;
  await api(delJefe, 'POST', 'canal', { id: numA, atiende: ['vendeaura'] }); await api(delJefe, 'POST', 'canal', { id: numB, atiende: ['vende2'] });
  const wb = de('whatsapp', (c) => c.canal === 'Ventas 1');
  const deQuien = async (k) => (await api(k, 'GET', 'conversaciones?tipo=whatsapp')).j.map((c) => c.canal).join();
  ok((await deQuien(deAura)) === 'Ventas 2' && (await deQuien(de2)) === 'Ventas 1', 'cada vendedor ve solo los chats de su WhatsApp');
  const ajeno = [];
  for (const [k, c] of [[deAura, wb], [de2, wa]]) ajeno.push((await api(k, 'GET', 'conversacion?id=' + c.id)).e, (await api(k, 'POST', 'enviar', { id: c.id, texto: 'x' })).e, (await api(k, 'POST', 'nota', { id: c.id, texto: 'x' })).e, (await api(k, 'POST', 'sugerir', { id: c.id })).e, (await api(k, 'POST', 'ficha', { id: c.id, valor: 1 })).e, (await api(k, 'POST', 'leido', { id: c.id })).e);
  ok(ajeno.every((x) => x === 404), 'ni abriéndolo por su número se llega al chat de otro');
  ok((await api(deAura, 'GET', 'yo')).j.canales.every((c) => c.nombre !== 'Ventas 1') && (await api(deAura, 'GET', 'conversaciones?canal=' + numB)).j.length === 0 && (await api(deAura, 'GET', 'tablero?dias=30')).j.every((x) => x.canal !== 'Ventas 1'), 'tampoco aparece en los filtros ni en el tablero');
  ok((await api(deAura, 'POST', 'ficha', { id: wa.id, asignado: 'vende2' })).e === 400, 'un chat no se pasa a quien no atiende ese número');
  ok((await api(delJefe, 'GET', 'conversaciones?tipo=whatsapp')).j.length === 3, 'quien administra ve todos los números');
  /* ver como */
  const ids = async (k, ruta) => JSON.stringify((await api(k, 'GET', ruta)).j);
  ok((await ids(delJefe, 'conversaciones?como=vende2')) === (await ids(de2, 'conversaciones')) && (await ids(delJefe, 'tablero?dias=30&como=vendeaura')) === (await ids(deAura, 'tablero?dias=30')), '«Ver como» muestra exactamente lo que ve esa persona');
  ok((await api(delJefe, 'GET', 'conversacion?como=vende2&id=' + wa.id)).e === 404 && (await api(delJefe, 'GET', 'conversaciones?como=nadie')).e === 404, '«Ver como» tampoco abre chats que esa persona no tiene');
  const { desde, ...suYo } = (await api(de2, 'GET', 'yo')).j, vistoYo = (await api(delJefe, 'GET', 'yo?como=vende2')).j;
  ok(vistoYo.admin === false && JSON.stringify(vistoYo.canales) === JSON.stringify(suYo.canales) && vistoYo.usuario === suYo.usuario && vistoYo.marcas.join() === suYo.marcas.join(), '«Ver como» también trae sus marcas, sus cuentas y que no administra');
  ok((await api(delJefe, 'GET', 'toca?como=vende2')).j.toca === (await api(de2, 'GET', 'toca')).j.toca, 'y dice si a esa persona le sale el CRM');
  ok((await api(deAura, 'GET', 'conversaciones?como=vende2')).e === 403, 'un vendedor no puede ver como otro');
  await api(delJefe, 'POST', 'enviar', { id: wb.id, texto: 'Apoyo' });
  ok((await api(de2, 'GET', 'conversacion?id=' + wb.id)).e === 200, 'si un administrador responde en un WhatsApp ajeno, el vendedor no pierde su chat');
  ok((await enviar(wa, 'Claro')).e === 200 && pedidos.at(-1).c.session === numeros[1], 'responde desde el número que recibió el mensaje');
  /* fotos */
  const jpg = 'data:image/jpeg;base64,/9j/' + 'A'.repeat(5000), deWa = async () => (await api(deAura, 'GET', 'conversacion?id=' + wa.id)).j.mensajes.at(-1);
  ok((await api(deAura, 'POST', 'enviar', { id: wa.id, texto: 'Mira', foto: { imagen: jpg, mini: jpg, ancho: 10, alto: 20 } })).e === 200 && pedidos.at(-1).p.endsWith('/sendImage') && pedidos.at(-1).c.caption === 'Mira' && pedidos.at(-1).c.file.data === jpg.slice(23), 'manda una foto con texto por WhatsApp');
  const conFoto = await deWa(), vista = await fetch(conFoto.adjunto);
  ok(conFoto.texto === 'Mira' && vista.headers.get('content-type') === 'image/jpeg' && (await vista.arrayBuffer()).byteLength === Buffer.from(jpg.slice(23), 'base64').length, 'la foto enviada se ve en el chat');
  ok((await api(deAura, 'POST', 'enviar', { id: ig.id, foto: { imagen: jpg } })).e === 200 && /\/foto\/[a-f0-9]{64}\.jpg$/.test(pedidos.at(-1).c.message.attachment.payload.url), 'manda una foto por Instagram');
  ok((await api(deAura, 'POST', 'enviar', { id: wa.id, foto: { imagen: 'data:image/svg+xml;base64,AAAA' } })).e === 400 && (await api(deAura, 'POST', 'enviar', { id: tt.id, foto: { imagen: jpg } })).e === 502 && (await api(de2, 'POST', 'enviar', { id: wa.id, foto: { imagen: jpg } })).e === 404, 'solo fotos, donde se puede y en chats propios');
  ok((await fetch(S + '/foto/' + '0'.repeat(64) + '.jpg')).status === 404, 'una dirección inventada no muestra ninguna foto');
  /* archivos que llegan */
  const waArch = (t, m, id, extra) => porWa(numeros[1], id, '584120000001@c.us', '', { hasMedia: true, archivo: 'wa:' + JSON.stringify({ t, m, p: ARCHIVOS[id][0].length, ...extra }) });
  await waArch('image', 'image/webp', 'wfoto'); await waArch('audio', 'audio/wav', 'waudio', { s: 1, v: 1 }); await waArch('file', 'text/html', 'wdoc', { n: 'lista (1) ñ.html' });
  const chatWa = async (k = deAura) => (await api(k, 'GET', 'conversacion?id=' + wa.id)).j.mensajes, arch = (await chatWa()).slice(-3).map((m) => m.archivos[0]);
  const ver3 = await Promise.all(arch.map((x) => fetch(x.url)));
  ok(arch.map((x) => x.tipo).join() === 'image,audio,file' && arch[1].voz && Buffer.from(await ver3[0].arrayBuffer()).equals(ARCHIVOS.wfoto[0]) && ver3[0].headers.get('content-type') === 'image/webp', 'las fotos, audios y documentos que llegan por WhatsApp se abren en el chat');
  ok(ver3[2].headers.get('content-type') === 'application/octet-stream' && ver3[2].headers.get('content-disposition').startsWith("attachment; filename*=UTF-8''lista%20%281%29%20%C3%B1.html"), 'un documento raro se descarga con su nombre y no se ejecuta');
  const trozo = await fetch(arch[1].url, { headers: { range: 'bytes=0-3' } });
  ok(trozo.status === 206 && (await trozo.text()) === 'RIFF' && trozo.headers.get('content-range') === 'bytes 0-3/8044', 'el audio se entrega por pedazos, como lo pide un iPhone');
  ok((await fetch(arch[0].url.slice(0, -1) + (arch[0].url.endsWith('0') ? '1' : '0'))).status === 404 && (await fetch(arch[0].url.replace(/archivo\/(\d+)/, (_, x) => 'archivo/' + (x - 1)))).status === 404 && (await fetch(arch[0].url.replace(/\/\d{13}\//, '/1000000000000/'))).status === 404, 'nadie abre un archivo con una dirección inventada, cambiada o vencida');
  ok((await api(deAura, 'GET', 'conversaciones?tipo=whatsapp')).j[0].ultimo_texto === 'lista (1) ñ.html', 'la lista dice qué archivo llegó');
  await porWa(numeros[1], 'viejo1', '584120000001@c.us', '', { hasMedia: true }); await porWa(numeros[1], 'viejo2', '584120000001@c.us', 'después');
  ok((await chatWa()).at(-2).archivos[0].tipo === 'telefono' && (await api(de2, 'POST', 'traer', { id: wa.id })).e === 404 && (await api(deAura, 'POST', 'traer', { id: wa.id })).e === 200 && pedidos.at(-1).c.id === 'viejo2' && pedidos.at(-1).c.faltan[0].id === 'viejo1', 'los archivos anteriores se le piden al teléfono');
  const llegaron = JSON.stringify({ event: 'files', session: numeros[1], payload: { contacto: '584120000001@c.us', archivos: { viejo1: 'wa:{"t":"image","m":"image/jpeg","p":9}', viejo2: 'wa:{"t":"image"}' } } });
  await entra('whatsapp', llegaron, { 'x-webhook-hmac': firmar(alta.hmac.key, llegaron, 'sha512') });
  ok((await chatWa()).at(-2).archivos[0].tipo === 'image' && !(await chatWa()).at(-1).archivos.length, 'cuando el teléfono contesta, el archivo viejo se puede abrir');
  ok((await fetch((await chatWa()).at(-2).archivos[0].url)).status === 404, 'si WhatsApp ya no lo tiene, lo dice');
  await porMeta(aviso('instagram', 'IG_A', 'ig-1', 'mArch', undefined, { attachments: [{ type: 'image', payload: { url: FALSO + '/meta/cdn/vence.jpg' } }, { type: 'audio', payload: { url: FALSO + '/meta/cdn/nota.mp4' } }] }));
  const deIg = (await api(deAura, 'GET', 'conversacion?id=' + ig.id)).j.mensajes.find((m) => m.archivos.length === 2);
  ok(deIg?.archivos.map((x) => x.tipo).join() === 'image,audio' && (await (await fetch(deIg.archivos[1].url)).text()) === 'audio-meta' && (await (await fetch(deIg.archivos[0].url)).text()) === 'foto-meta', 'Instagram: abre todos los archivos del mensaje y renueva los que vencieron');
  for (const x of ['vHist', 'vComp', 'vNada']) await porMeta(aviso('instagram', 'IG_A', 'ig-1', x, undefined));
  const sinTexto = (await api(deAura, 'GET', 'conversaciones?tipo=instagram')).j.find((c) => c.id === ig.id).ultimo_texto;
  await fetch(S + '/cdn-cgi/handler/scheduled');
  const raros = (await api(deAura, 'GET', 'conversacion?id=' + ig.id)).j.mensajes.slice(-3).map((m) => m.archivos[0]);
  ok(sinTexto === '[mensaje no compatible]' && raros[0].nombre.includes('historia') && raros[1].tipo === 'enlace' && raros[1].url === 'https://www.facebook.com/x' && raros[2].nombre.includes('app de Instagram') && !(await api(deAura, 'GET', 'conversaciones?tipo=instagram')).j.find((c) => c.id === ig.id).ultimo_texto.includes('compatible'), 'explica los mensajes que Instagram no entrega completos');
  await enviar(ig, 'Gracias'); await enviar(wa, 'Recibido');
  ok((await enviar(tt, 'En la web')).e === 200 && pedidos.at(-1).h['access-token'] === 'tt2', 'TikTok: renueva la clave vencida y responde');
  const mala = await enviar(de('instagram', (c) => c.ultimo_texto === 'mensaje viejo'), 'hola');
  ok(mala.e === 502 && mala.j.error.includes('ventana vencida'), 'si la red no lo envía, dice por qué');
  ok((await enviar(ig, '   ')).e === 400, 'no envía mensajes vacíos');

  /* TikTok por Zernio */
  ok((await api(A, 'POST', 'conectar-tiktok', { marca: 'aura', clave: 'mala' })).j.error.includes('no acepta esa clave'), 'Zernio: avisa si la clave no sirve');
  ok((await api(deAura, 'POST', 'conectar-tiktok', { marca: 'aura', clave: 'clave-zernio' })).e === 403, 'Zernio: solo conecta un administrador');
  const zUrl = (await api(A, 'POST', 'conectar-tiktok', { marca: 'aura', clave: 'clave-zernio' })).j.url, zPide = pedidos.at(-1).c;
  ok(zUrl === 'https://tiktok.invalid/entrar' && zPide.platform === 'tiktok' && zPide.profileId === 'pf-somos-aurita-aura' && zAvisos[0].url === S + '/entrada/zernio', 'Zernio: prepara perfil y avisos, y abre el inicio de sesión de TikTok');
  await api(A, 'POST', 'conectar-tiktok', { marca: 'aura', clave: 'clave-zernio' });
  ok(zAvisos.length === 1 && zPerfiles.length === 2, 'Zernio: repetir no duplica avisos ni perfiles');
  const zVuelta = (cambio = (x) => x, mas = '&connectionId=cx') => fetch(cambio(zPide.redirectUrl) + mas, { redirect: 'manual' }).then((r) => r.status);
  ok((await zVuelta((x) => x.replace('aura.', 'italiana.'))) === 400 && (await zVuelta(undefined, '&error=oauth_denied')) === 400, 'Zernio: no deja cambiar la marca ni conecta sin permiso');
  await api(A, 'POST', 'conectar-tiktok', { marca: 'italiana', clave: 'clave-zernio' });
  const zIta = pedidos.at(-1).c.redirectUrl;
  ok((await fetch(zIta + '&connectionId=cx', { redirect: 'manual' })).status === 502, 'Zernio: la cuenta de AURA no entra en Italiana');
  ok((await zVuelta()) === 302, 'Zernio: conecta la cuenta');
  const zAviso = (type, object, { secreto = zAvisos[0].secret, t0 = Math.floor(Date.now() / 1000), ...mas } = {}) => {
    const t = JSON.stringify({ id: 'evt', type, apiVersion: 2, data: { object, conversation: { id: 'zc1' } }, ...mas });
    return entra('zernio', t, { 'webhook-id': 'evt', 'webhook-timestamp': String(t0), 'webhook-signature': 'v1,' + createHmac('sha256', secreto).update('evt.' + t0 + '.' + t).digest('base64') });
  };
  const zM = (id, message, mas = {}) => ({ id, type: 'message', conversationId: 'zc1', accountId: 'ZA', platform: 'tiktok', direction: 'incoming', senderName: 'Ana', message, sentAt: new Date().toISOString(), ...mas });
  ok((await zAviso('message.received', zM('z1', '¿Precio?'))) === 200 && (await zAviso('message.received', zM('z1', '¿Precio?'))) === 200, 'Zernio: recibe mensajes');
  ok((await zAviso('message.received', zM('zx', 'falso'), { secreto: 'otro' })) === 401 && (await zAviso('message.received', zM('zx', 'viejo'), { t0: 1000 })) === 401, 'Zernio: rechaza avisos falsos o viejos');
  await zAviso('message.received', zM('z2', null, { attachments: [{ type: 'image', url: 'https://cdn.invalid/a.jpg' }, { type: 'share', url: 'https://www.tiktok.com/v/1' }, { type: 'video' }] }));
  await zAviso('message.received', zM('zp', 'muestra'), { test: true }); await zAviso('message.received', zM('zo', 'ajeno', { accountId: 'OTRA' }));
  const zc = (await api(deAura, 'GET', 'conversaciones?tipo=tiktok')).j.find((c) => c.canal === '@marca.z'), zDe = async () => (await api(deAura, 'GET', 'conversacion?id=' + zc.id)).j.mensajes;
  const zl = await zDe();
  ok(zc.nombre === '@ana.z' && zl.map((m) => m.texto).join() === 'de antes,¿Precio?,', 'Zernio: guarda los anteriores y los nuevos sin repetir, y nada ajeno');
  ok(zl[2].archivos.map((x) => x.tipo).join() === 'image,enlace,nota', 'Zernio: muestra foto y video compartido, y avisa lo que TikTok no entrega');
  ok((await api(deIta, 'GET', 'conversacion?id=' + zc.id)).e === 404, 'Zernio: Italiana no ve el TikTok de AURA');
  const zEnvia = await enviar(zc, 'Hola Ana'), zId = 'zs' + n;
  ok(zEnvia.e === 200 && pedidos.at(-1).c.conversationId === 'zc1' && !!pedidos.at(-1).h['idempotency-key'], 'Zernio: responde');
  ok((await api(deAura, 'POST', 'enviar', { id: zc.id, foto: { imagen: jpg } })).e === 200 && pedidos.at(-1).c.attachmentType === 'image' && /\/foto\/[a-f0-9]{64}\.jpg$/.test(pedidos.at(-1).c.attachmentUrl), 'Zernio: manda una foto');
  await zAviso('message.sent', zM(zId, 'Hola Ana', { direction: 'outgoing' }));
  ok((await zDe()).filter((m) => m.texto === 'Hola Ana').length === 1, 'Zernio: la respuesta no sale dos veces');
  ok((await enviar(zc, 'tarde')).j.error.includes('48 horas'), 'Zernio: explica el límite de 48 horas');
  zCuentas.push({ id: 'ZB', username: 'ya.conectada', profileId: 'pf-base', status: 'connected', needsReconnection: false }, { id: 'ZA', username: 'marca.z', profileId: 'pf-somos-aurita-aura', status: 'connected' });
  const zEl = async (m, cuenta) => (await api(A, 'POST', 'conectar-tiktok', { marca: m, clave: 'clave-zernio', cuenta })).j;
  ok((await zEl('italiana')).elegir.map((c) => c.nombre).join() === '@ya.conectada', 'Zernio: ofrece la cuenta ya conectada, y no la de la otra marca');
  ok((await zEl('italiana', 'otra')).url === 'https://tiktok.invalid/entrar', 'Zernio: también deja entrar con otra cuenta');
  ok(!!(await zEl('italiana', 'ZA')).elegir, 'Zernio: nadie pasa la cuenta de una marca a la otra');
  ok((await zEl('italiana', 'ZB')).conectado === '@ya.conectada' && (await api(A, 'GET', 'yo')).j.canales.find((c) => c.nombre === '@ya.conectada').marca === 'italiana', 'Zernio: la conecta con un toque, sin entrar otra vez a TikTok');
  await api(A, 'POST', 'quitar-canal', { id: (await api(A, 'GET', 'yo')).j.canales.find((c) => c.nombre === '@ya.conectada').id });
  zCuentas[1].status = 'disconnected'; await zEl('aura');
  ok(pedidos.at(-1).c.reconnectAccountId === 'ZA', 'Zernio: si se cayó, vuelve a conectar la misma cuenta');
  /* copia de datos de TikTok */
  globalThis.window = globalThis; (0, eval)(readFileSync(aqui + '../crm/historia-tiktok.js', 'utf8'));
  const copia = { 'Direct Message': { 'Direct Messages': { ChatHistory: {
    'Chat History with vieja.clienta:': [{ Date: '2026-10-02 14:00:00', From: 'vieja.clienta', Content: '¿Venden al mayor?' }, { Date: '2026-10-02 14:00:00', From: 'vieja.clienta', Content: 'Soy de Mérida' }, { Date: '2026-10-02 14:05:00', From: 'marca.z', Content: 'Sí, claro' }],
    'Chat History with ana.z:': [{ Date: '2026-09-01 10:00:00 UTC', From: 'ana.z', Content: 'primer mensaje' }],
    'Chat History with grupo:': [{ Date: '2026-09-01 10:00:00', From: 'uno', Content: 'a' }, { Date: '2026-09-01 10:00:00', From: 'dos', Content: 'b' }] } } } };
  const crudoC = Buffer.from(JSON.stringify(copia)), chico = deflateRawSync(crudoC), nomC = Buffer.from('user_data_tiktok.json');
  const cab = Buffer.alloc(30); cab.writeUInt32LE(0x04034b50, 0); cab.writeUInt16LE(8, 8); cab.writeUInt16LE(nomC.length, 26);
  const dirC = Buffer.alloc(46); dirC.writeUInt32LE(0x02014b50, 0); dirC.writeUInt16LE(8, 10); dirC.writeUInt32LE(chico.length, 20); dirC.writeUInt32LE(crudoC.length, 24); dirC.writeUInt16LE(nomC.length, 28);
  const finC = Buffer.alloc(22); finC.writeUInt32LE(0x06054b50, 0); finC.writeUInt16LE(1, 10); finC.writeUInt32LE(46 + nomC.length, 12); finC.writeUInt32LE(30 + nomC.length + chico.length, 16);
  const leidos = await HistoriaTiktok.leer(new Blob([cab, nomC, chico, dirC, nomC, finC]), '@marca.z');
  ok(leidos.length === 4 && leidos[2].entrante === false && (await HistoriaTiktok.leer(new Blob([crudoC]), '@marca.z')).length === 4, 'copia de TikTok: la lee en ZIP o JSON, sin grupos');
  ok(await HistoriaTiktok.leer(new Blob(['{}']), '@marca.z').then(() => false, (e) => /mensajes/.test(e.message)), 'copia de TikTok: avisa si el archivo no trae mensajes');
  ok((await api(deAura, 'POST', 'historia-tiktok', { id: 1, mensajes: [] })).e === 403, 'copia de TikTok: solo la sube un administrador');
  const zCanal = (await api(A, 'GET', 'yo')).j.canales.find((c) => c.nombre === '@marca.z').id, sube = () => api(A, 'POST', 'historia-tiktok', { id: zCanal, mensajes: leidos });
  await sube(); await sube();
  const vieja = async () => (await api(A, 'GET', 'conversaciones?tipo=tiktok')).j.filter((c) => c.nombre === '@vieja.clienta'), v1 = await vieja();
  ok(v1.length === 1 && v1[0].etapa === 'Lead entrante' && (await api(A, 'GET', 'conversacion?id=' + v1[0].id)).j.mensajes.length === 3 && (await zDe()).filter((m) => m.texto === 'primer mensaje').length === 1, 'copia de TikTok: crea el lead y completa el chat que ya estaba, sin repetir');
  ok((await enviar(v1[0], 'hola')).j.error.includes('vuelva a escribir'), 'copia de TikTok: explica por qué aún no se puede responder');
  await zAviso('message.received', zM('z9', 'Volví', { conversationId: 'zc9' }));
  const v2 = await vieja();
  ok(v2.length === 1 && v2[0].id === v1[0].id && (await enviar(v2[0], 'Hola otra vez')).e === 200 && pedidos.at(-1).c.conversationId === 'zc9', 'copia de TikTok: si el cliente vuelve, sigue en el mismo chat y ya se le responde');
  await zAviso('account.disconnected', { id: 'ZA', type: 'account' });
  ok((await api(A, 'GET', 'yo')).j.canales.find((c) => c.nombre === '@marca.z').falla.includes('Vuelve a conectarlo'), 'Zernio: avisa si TikTok cierra la conexión');
  await api(A, 'POST', 'quitar-canal', { id: (await api(A, 'GET', 'yo')).j.canales.find((c) => c.nombre === '@marca.z').id });

  /* ficha */
  await api(deAura, 'POST', 'ficha', { id: ig.id, etapa: 'Cotización entregada', valor: 45.5 });
  await api(deAura, 'POST', 'nota', { id: ig.id, texto: 'Quiere 3' });
  const filtradas = (await api(deAura, 'GET', 'conversaciones?etapa=Cotizaci%C3%B3n%20entregada&asignado=vendeaura')).j;
  ok(filtradas.length === 1 && filtradas[0].id === ig.id && filtradas[0].valor === 45.5, 'guarda etapa y valor; el lead quedó con quien respondió primero');
  ok((await api(deAura, 'POST', 'ficha', { id: ig.id, asignado: 'vendeita' })).e === 400, 'no pasa un lead a alguien de otra marca');
  ok((await api(deAura, 'POST', 'ficha', { id: ig.id, etapa: 'inventada' })).e === 400, 'no acepta etapas inventadas');
  ok((await api(deAura, 'GET', 'conversaciones?buscar=' + encodeURIComponent("%' OR 1=1 --"))).j.length === 0, 'buscar no permite meter órdenes a la base');
  const antes = (await api(deAura, 'GET', 'cambio')).j.cambio;
  await new Promise((r) => setTimeout(r, 5));
  await porWa(numeros[0], 'w6', '584120000001@c.us', '<img src=x onerror=alert(1)>');
  ok((await api(deAura, 'GET', 'cambio')).j.cambio > antes, 'la pantalla se entera de un mensaje nuevo');

  const yo2 = async () => (await api(A, 'GET', 'yo')).j;

  /* leads de cada quien */
  ok((await api(de2, 'GET', 'conversacion?id=' + ig.id)).e === 404 && (await api(de2, 'GET', 'conversaciones')).j.every((c) => c.asignado !== 'vendeaura'), 'un vendedor no ve los leads de otro');
  ok((await api(delJefe, 'GET', 'conversacion?id=' + ig.id)).e === 200, 'quien administra ve todos los leads');
  const suyo = (await api(deAura, 'POST', 'conectar-whatsapp', { marca: 'aura', nombre: 'Mi número' })).j.sesion;
  ok((await api(deAura, 'GET', 'whatsapp?sesion=' + suyo)).e === 200 && (await api(de2, 'GET', 'whatsapp?sesion=' + suyo)).e === 404, 'cada quien abre su propio WhatsApp y nadie más ve su QR');
  await porWa(suyo, 'p1', '584120000009@c.us', 'Vengo por tu número');
  const mio = (await api(deAura, 'GET', 'conversaciones?asignado=vendeaura&tipo=whatsapp&buscar=tu%20n')).j[0];
  ok(mio?.canal === 'Mi número' && mio.etapa === 'Lead entrante', 'el lead que llega a su WhatsApp queda a su nombre');
  const canalIg = yo2().then((y) => y.canales.find((c) => c.tipo === 'instagram'));
  ok((await api(deAura, 'POST', 'canal', { id: (await canalIg).id, atiende: ['vendeaura'] })).e === 403 && (await api(delJefe, 'POST', 'canal', { id: (await canalIg).id, atiende: ['vendeita'] })).e === 400, 'solo un administrador reparte, y dentro de la marca');
  await api(delJefe, 'POST', 'canal', { id: (await canalIg).id, atiende: ['vendeaura', 'vende2'] });
  for (const i of [1, 2, 3, 4]) await porMeta(aviso('instagram', 'IG_A', 'turno-' + i, 'tu' + i, 'lead ' + i, i === 4 ? { referral: { source: 'ADS', ad_id: '9', ads_context_data: { ad_title: 'Promo splash' } } } : {}));
  const turnos = (await api(delJefe, 'GET', 'conversaciones?buscar=lead%20')).j.sort((a, b) => a.ultimo_texto.localeCompare(b.ultimo_texto));
  ok(turnos.map((c) => c.asignado).join() === 'vendeaura,vende2,vendeaura,vende2', 'los leads de una cuenta se reparten por turnos');
  ok(turnos[3].anuncio === 'Promo splash' && !turnos[0].anuncio, 'distingue los leads que llegan de un anuncio');
  /* la IA mueve las oportunidades */
  const sql = (t) => { writeFileSync(aqui + '.prueba/orden.sql', t); execSync(W + 'd1 execute aurita-crm --local --file .prueba/orden.sql' + comun, { ...opc, stdio: 'pipe' }); };
  {
    const caso = {}, hace = Date.now() - 600000;
    const pone = async (k, ...l) => { const t = JSON.stringify({ event: 'history', session: suyo, payload: { mensajes: l.map(([entrante, texto], i) => ({ id: k + texto, contacto: '58412100' + k + '@s.whatsapp.net', entrante, texto, adjunto: '', fecha: hace + i * 1000 + (caso[k] = (caso[k] || 0) + 1) * 10000 })) } });
      const claveWa = pedidos.filter((x) => JSON.stringify(x).includes(suyo)).map((x) => JSON.stringify(x).match(/"key":"([^"]+)"/)?.[1]).find(Boolean);
      return entra('whatsapp', t, { 'x-webhook-hmac': firmar(claveWa, t, 'sha512') }); };
    const una = async (k) => (await api(deAura, 'GET', 'conversaciones?muchas=1&buscar=58412100' + k)).j[0], minuto = () => fetch(S + '/cdn-cgi/handler/scheduled').then(() => new Promise((r) => setTimeout(r, 300)));
    ok((await pone('0001', [1, 'Precio?'], [0, 'El splash vale 10'])) === 200, 'entra la conversación para la IA');
    await pone('0002', [1, 'Hola, ya pagué'], [0, 'Gracias']); await pone('0003', [1, 'ya pagué quizás'], [0, 'ok']);
    await pone('0004', [1, 'enredo'], [0, 'ok']); await pone('0005', [1, 'ya pagué sin respuesta']);
    await minuto();
    ok(!preguntas.length && (await una('0001')).etapa === 'Lead entrante', 'apagada no lee ni mueve nada');
    ok((await api(deAura, 'POST', 'oportunidades', { encendida: true })).e === 403, 'solo quien administra la enciende');
    await api(delJefe, 'POST', 'oportunidades', { encendida: true });
    for (let i = 0; i < 6 && (await api(delJefe, 'GET', 'oportunidades')).j.pendientes; i++) await minuto();
    ok((await una('0001')).etapa === 'Cotización entregada' && (await una('0002')).etapa === 'Pago reportado', 'mueve cada oportunidad según la conversación');
    ok((await una('0003')).etapa === 'Lead entrante' && (await una('0004')).etapa === 'Lead entrante' && (await una('0005')).etapa === 'Lead entrante', 'si duda, no se entiende o nadie ha respondido, no mueve');
    ok(!preguntas.some((m) => m[1].content.includes('sin respuesta')), 'un chat sin respuesta no gasta');
    const f1 = (await api(deAura, 'GET', 'conversacion?id=' + (await una('0001')).id)).j;
    ok(f1.notas.some((x) => x.autor === 'IA' && x.texto.startsWith('Etapa: Cotización entregada · prueba') && !x.texto.includes('0414')), 'deja anotado que fue la IA y por qué, sin datos del cliente');
    ok((await api(delJefe, 'GET', 'tarjetas?marca=aura&embudo=pagos')).j.filter((x) => x.nombre.includes('58412100')).length === 1, 'el pago reportado nace en el cruce, por confirmar y una sola vez');
    const antesP = preguntas.length; await minuto();
    ok(preguntas.length === antesP, 'no vuelve a leer lo que no cambió');
    await api(deAura, 'POST', 'ficha', { id: f1.id, etapa: 'Datos de envío y orden' });
    await pone('0001', [1, 'y el otro?'], [0, 'también vale 10']); await minuto();
    ok((await una('0001')).etapa === 'Datos de envío y orden', 'lo que mueve una persona manda: la IA no lo devuelve');
    /* vuelve a pedir */
    await api(deAura, 'POST', 'ficha', { id: f1.id, etapa: 'Despachado', valor: 60 });
    const sigue = async (...l) => { await new Promise((r) => setTimeout(r, 30)); caso['0001'] = Math.ceil((Date.now() - hace) / 10000); sql(`UPDATE conversaciones SET fijo=${hace} WHERE id=${f1.id}`); await pone('0001', ...l); sql(`UPDATE conversaciones SET ultimo=${Date.now() - 180000} WHERE id=${f1.id}`); await minuto(); return una('0001'); };
    ok((await sigue([1, 'gracias, ya pagué lo que debía'], [0, 'a la orden'])).vez === 1 && (await una('0001')).etapa === 'Despachado', 'agradecer o pagar lo que debía no abre otra oportunidad ni la devuelve');
    const re = await sigue([1, 'quiero otro pedido'], [0, 'vale 10 cada uno']), vieja1 = (await api(deAura, 'GET', 'conversacion?vez=1&id=' + f1.id)).j;
    ok(re.vez === 2 && vieja1.etapa === 'Despachado' && vieja1.valor === 60 && re.valor === 0, 'si vuelve a pedir tras el despacho, la IA abre otra compra y no toca la anterior');
    ok((await api(deAura, 'GET', 'conversacion?vez=2&id=' + f1.id)).j.notas.some((x) => x.autor === 'IA' && x.texto.startsWith('Empezó la compra 2')), 'y deja anotado por qué');
    await api(delJefe, 'POST', 'oportunidades', { encendida: false });
    /* la IA escribe el borrador */
    const { cupo } = await import('../src/oportunidades.js'), aLas = (h) => cupo(Date.UTC(2026, 11, 21, h + 4)); ok([0, 9, 16, 20, 23].every((h) => aLas(h) === 6000) && [17, 19].every((h) => aLas(h) === 9300), 'la IA de oportunidades deja cupo para escribir respuestas y solo usa lo que sobra de 5 a 8 p. m.');
    const antes = pedidos.length, leidas = (await api(delJefe, 'GET', 'oportunidades')).j.hoy, pideIa = async (k) => api(deAura, 'POST', 'sugerir', { id: (await una(k)).id });
    ok((await api(deAura, 'POST', 'saber', { marca: 'aura', texto: 'x' })).e === 403 && (await api(deAura, 'GET', 'saber?marca=aura')).e === 403, 'solo quien administra cambia lo que sabe la IA');
    await api(delJefe, 'POST', 'saber', { marca: 'aura', texto: 'Pedido mínimo $50 de AURA' }); await api(delJefe, 'POST', 'saber', { marca: 'italiana', texto: 'Cosas de Italiana' });
    await pone('0006', [1, 'mi clave: abc-123-x'], [1, 'Hola, cuánto cuesta el esplash de mangos?']); const b6 = (await pideIa('0006')).j, s6 = borradores.at(-1)[0].content;
    ok(b6.texto === 'Claro, el Splash Mango está en $4.50. ¿Cuántos te anoto?' && b6.aviso === '', 'escribe el borrador limpio, sin avisos si el precio es el de la lista');
    ok(s6.includes('Splash Mango 250 ml | tienda web | al mayor $4.50') && s6.includes('SPLASH MANGO 250ML | DEAR BODY | precio: ver tienda | hay') && !/coco/i.test(s6), 'le pasa solo los productos de los que habla el cliente, aunque los escriba mal');
    ok(!borradores.at(-1)[1].content.includes('abc-123') && borradores.at(-1)[1].content.includes('(oculto)'), 'una clave escrita en el chat no llega a la IA');
    ok((await api(delJefe, 'GET', 'saber?marca=aura')).j.tienda === 2, 'quien administra ve cuántos productos lee');
    ok(s6.includes('Pedido mínimo $50 de AURA') && !/Cosas de Italiana|INVICTUS/.test(s6), 'nunca mezcla las marcas');
    await pone('0007', [1, 'el splash mango está caro']); ok((await pideIa('0007')).j.aviso.includes('$3'), 'avisa si el borrador trae un precio que no está en la lista');
    await pone('0008', [1, 'hola'], [0, 'dime'], [1, '']); const e8 = await pideIa('0008'); ok(e8.e === 422 && /archivo/.test(e8.j.error), 'si solo mandó un archivo no inventa');
    ok((await api(deAura, 'POST', 'sugerir', { id: wa.id })).e === 200 && (await api(de2, 'POST', 'sugerir', { id: wa.id })).e === 404, 'no escribe en chats ajenos');
    ok(!pedidos.slice(antes).some((x) => /send/i.test(x.p)), 'y no le envía nada a ningún cliente');
    const luego = (await api(delJefe, 'GET', 'oportunidades')).j.hoy; ok(luego.neuronas > leidas.neuronas && luego.chats === leidas.chats, 'lo que gasta escribiendo cuenta para el tope del día');
    const gasto = (await api(delJefe, 'GET', 'oportunidades')).j;
    ok(!gasto.encendida && gasto.hoy.neuronas > 0 && gasto.hoy.neuronas < 200, 'lleva la cuenta de lo gastado y se apaga');
  }
  /* asesor de las dos marcas */
  const delDoble = (await entrar('doble', llaves.doble)).j.llave, cuentas = async (q = '') => (await api(q ? delJefe : delDoble, 'GET', 'yo' + q)).j;
  ok((await api(delDoble, 'GET', 'yo')).e === 403, 'el asesor de las dos marcas sin número ni chats todavía no entra');
  /* asistente de voz de los paneles */
  {
    const pide = (k, mensajes) => api(k, 'POST', 'asistente', { sistema: 'Eres Blade. AHORA CONTESTAS DESDE EL BOTÓN DE VOZ DEL PANEL.', mensajes });
    const antes = (await api(delJefe, 'GET', 'oportunidades')).j.hoy.neuronas, r = await pide(delDoble, [{ rol: 'ia', texto: 'Hola' }, { rol: 'yo', texto: '¿Cuánto vendí?' }, { rol: 'yo', texto: 'hoy' }]);
    ok(r.e === 200 && r.j.texto === 'Hola, soy Blade.', 'el asistente contesta aunque la persona no tenga chats en el CRM');
    const m = asistidas.at(-1); ok(m.length === 2 && m[1].role === 'user' && m[1].content === '¿Cuánto vendí?\nhoy', 'empieza por la pregunta y une lo que dijo seguido');
    ok((await api(delJefe, 'GET', 'oportunidades')).j.hoy.neuronas > antes, 'lo que gasta cuenta para el tope del día');
    await api(delDoble, 'POST', 'asistente', { sistema: 'VOZ DEL PANEL' + 'x'.repeat(60000) + 'REGLAS AL FINAL', mensajes: [{ rol: 'yo', texto: 'hola' }] });
    ok(asistidas.at(-1)[0].content.endsWith('REGLAS AL FINAL') && asistidas.at(-1)[0].content.length < 24100, 'si el contexto es muy largo no pierde las reglas ni los datos del final');
    ok((await pide(delDoble, [])).e === 400 && (await fetch(S + '/api/asistente', { method: 'POST', body: '{}' })).status === 401, 'sin pregunta o sin sesión no gasta');
  }
  await api(delJefe, 'POST', 'ficha', { id: turnos[0].id, asignado: 'doble' });
  const antesD = await cuentas();
  ok(antesD.marcas.join() === 'aura,italiana' && antesD.canales.some((c) => c.tipo !== 'whatsapp'), 'el asesor de las dos marcas sin número propio ve el chat de redes que le asignan');
  await api(delJefe, 'POST', 'conectar-whatsapp', { marca: 'italiana', nombre: 'Doble' });
  const numD = (await cuentas('')).canales.length, idD = (await api(delJefe, 'GET', 'yo')).j.canales.find((c) => c.nombre === 'Doble').id;
  await api(delJefe, 'POST', 'canal', { id: idD, atiende: ['doble'] });
  for (const d of [await cuentas(), await cuentas('?como=doble')]) ok(numD > 0 && d.marcas.join() === 'italiana' && d.canales.map((c) => c.nombre).join() === 'Doble', 'con número propio ve solo ese y su marca, también en «Ver como»');
  const chatsD = (await api(delDoble, 'GET', 'conversaciones?muchas=1')).j;
  ok(Array.isArray(chatsD) && chatsD.every((c) => c.canal === 'Doble'), 'y no le salen chats de otras cuentas');
  const total = (await api(delJefe, 'GET', 'tablero?dias=30')).j, suyos = (await api(de2, 'GET', 'tablero?dias=30')).j, suma = (l) => l.reduce((a, x) => a + (x.otra ? 0 : x.n), 0);
  ok(suma(total) === 21 && suma(suyos) < 21 && total.some((x) => x.etapa === 'Cotización entregada' && x.valor === 45.5), 'el tablero suma por origen y etapa, y cada quien ve lo suyo (' + suma(total) + ')');

  /* reloj de respuesta */
  const conEspera = (await api(delJefe, 'GET', 'conversaciones?espera=1')).j, igHoy = (await api(deAura, 'GET', 'conversacion?id=' + ig.id)).j;
  ok(conEspera.length > 0 && conEspera.every((c) => c.espera > 0) && igHoy.espera === 0 && igHoy.respuesta > 0, 'mide cuánto espera cada cliente y cuánto tardó la respuesta');
  ok(igHoy.notas.some((x) => x.texto === 'Quiere 3' && x.autor === 'Vendedor Aura' && !x.auto) && igHoy.notas.some((x) => x.auto && x.texto.includes('Cotización entregada')), 'guarda notas y cambios con autor y hora');

  /* cruce de pagos y logística */
  const mover = (etapa) => api(deAura, 'POST', 'ficha', { id: ig.id, etapa });
  ok((await mover('Pago reportado')).j.creada === 'pagos' && (await mover('Cotización entregada')).j.creada === undefined && (await mover('Pago reportado')).j.creada === '', 'al reportar un pago nace su cruce, una sola vez');
  ok((await mover('Preparación y logística')).j.creada === 'logistica', 'al preparar el pedido nace su logística');
  const pago = (await api(de2, 'GET', 'tarjetas?marca=aura&embudo=pagos')).j[0];
  ok(pago.valor === 45.5 && pago.etapa === 'Por confirmar' && pago.asesor === 'Vendedor Aura', 'el pago llega con su monto y su asesor, y lo ve el equipo de la marca');
  ok((await api(deIta, 'GET', 'tarjeta?id=' + pago.id)).e === 404 && (await api(deIta, 'GET', 'tarjetas?marca=aura&embudo=pagos')).e === 400, 'Italiana no ve los pagos de AURA');
  const guarda = (o) => api(de2, 'POST', 'tarjeta', o);
  ok((await guarda({ id: pago.id, op: 'OP-1', metodo: 'Pago móvil', tipo_pago: 'De contado', tasa: 1098.7, monto_bs: 49990.85, referencia: '1036' })).e === 200, 'guarda OP, método, tasa, montos y referencia');
  ok((await guarda({ id: pago.id, etapa: 'Cruzado' })).e === 400 && (await guarda({ id: pago.id, etapa: 'Cruzado', recibo: 'RCBN1', comision: 873.5 })).e === 200, 'no se cruza un pago sin número de recibo');
  const otro = (await guarda({ marca: 'aura', embudo: 'pagos', nombre: 'Otra persona', metodo: 'Pago móvil', referencia: '1036' })).j.id;
  const verPago = (await api(deAura, 'GET', 'tarjeta?id=' + pago.id)).j;
  ok(verPago.repetidos.length === 1 && verPago.comision === 873.5 && verPago.notas[0].autor === 'Vende2', 'avisa si una referencia está repetida y deja registro de quién cruzó');
  ok((await guarda({ id: otro, valor: -5 })).e === 400 && (await guarda({ id: otro, metodo: 'Inventado' })).e === 400 && (await guarda({ marca: 'italiana', embudo: 'pagos', nombre: 'x' })).e === 400, 'no acepta montos, métodos ni marcas que no van');
  const foto = 'data:image/jpeg;base64,/9j/4AAQ';
  ok((await api(de2, 'POST', 'comprobante', { id: otro, imagen: foto })).e === 200 && (await api(de2, 'GET', 'tarjeta?id=' + otro)).j.comprobante === foto && (await api(de2, 'POST', 'comprobante', { id: otro, imagen: 'data:text/html;base64,AAAA' })).e === 400, 'guarda la foto del comprobante y nada más que fotos');
  ok((await api(de2, 'POST', 'quitar-tarjeta', { id: otro })).e === 403 && (await api(delJefe, 'POST', 'quitar-tarjeta', { id: otro })).e === 200, 'solo un administrador quita tarjetas');

  /* quitar */
  if (!dejar) {
    const canal = (await api(A, 'GET', 'yo')).j.canales.find((c) => c.nombre === 'Ventas 2');
  // Lectura cada minuto, para cuando Meta no manda avisos
  const reloj = () => fetch(S + '/cdn-cgi/handler/scheduled').then((r) => r.ok);
  const linea = (id, de, para, message, min) => ({ id, message, created_time: new Date(Date.now() - min * 60000).toISOString().slice(0, 19) + '+0000', from: de, to: { data: [para] } });
  const pag = { id: 'PAG_A', name: 'Página A' }, ana = { id: 'lee-1', name: 'Ana Lee' }, igM = { id: 'otro-id', username: 'marca.a' }, igC = { id: 'lee-2', username: 'clienta' };
  chats.PAG_A = [{ messages: { data: [linea('L2', pag, ana, 'Sí hay', 1), linea('L1', ana, pag, '¿Hay crema?', 3)] } }];
  chats.IG_A = [{ messages: { data: [linea('L3', igC, igM, 'Precio?', 2)] } }];
  chats.PAG_B = null;
  ok(await reloj(), 'el reloj de cada minuto corre');
  for (let i = 0; i < 4; i++) await reloj();
  const leidos = (await api(A, 'GET', 'conversaciones?marca=aura')).j, cAna = leidos.find((x) => x.nombre === 'Ana Lee'), cIg = leidos.find((x) => x.nombre === '@clienta');
  const hAna = cAna && (await api(A, 'GET', 'conversacion?id=' + cAna.id)).j.mensajes;
  ok(hAna?.length === 2 && hAna[0].entrante === 1 && hAna[1].entrante === 0 && cAna.espera === 0 && cIg?.sin_leer === 1 && cIg.espera > 0, 'lee los chats de Meta sin repetir y sabe quién escribió');
  const conFalla = (await api(A, 'GET', 'yo')).j.canales;
  ok(conFalla.find((c) => c.nombre === 'Página B').falla.includes('clave vencida') && !conFalla.find((c) => c.nombre === 'Página A').falla, 'avisa si una cuenta dejó de responder, sin frenar a las demás');
  // Un cliente que escribe doce mensajes en un minuto: entran los doce, y de una vez.
  largo = Array.from({ length: 12 }, (_, i) => linea('R' + i, { id: 'rapida', name: 'Rápida' }, pag, 'linea ' + i, i / 10));
  chats.PAG_A = [{ id: 'chat-largo', messages: { data: largo.slice(0, 5) } }];
  await reloj();
  const cRap = (await api(A, 'GET', 'conversaciones?marca=aura&buscar=r%C3%A1pida')).j[0] || (await api(A, 'GET', 'conversaciones?marca=aura&buscar=linea')).j[0];
  ok(cRap && (await api(A, 'GET', 'conversacion?id=' + cRap.id)).j.mensajes.length === 12, 'si alguien escribe muchos mensajes seguidos entran todos en el mismo minuto');
  largo.push(linea('R-perdido', { id: 'rapida', name: 'Rápida' }, pag, 'el que faltaba', 0));
  chats.PAG_A = [{ id: 'chat-largo', messages: { data: largo } }];
  const idA = conFalla.find((c) => c.nombre === 'Página A').id, rep = async () => (await api(A, 'POST', 'repasar', { id: idA })).j;
  const r1 = await rep(), r2 = await rep();
  ok(r1.vistos === 13 && r1.faltaban + r1.viejos === 1 && r2.faltaban + r2.viejos === 0 && (await api(deAura, 'POST', 'repasar', { id: idA })).e === 403, 'compara con Meta, trae lo que falta y a la segunda ya no falta nada');
  delete chats.PAG_A; delete chats.PAG_B;
  await reloj();
  ok(!(await api(A, 'GET', 'yo')).j.canales.some((c) => c.falla), 'quita el aviso cuando la cuenta vuelve');

  // Chats anteriores: 2 páginas, una por vuelta. La cuenta se conecta de nuevo para empezar de cero.
  const pagB = { id: 'PAG_B', name: 'Página B' }, gente = (i) => ({ id: 'vieja-' + i, name: 'Vieja ' + i }), dia = 1440;
  chats.PAG_B = [
    [{ messages: { data: [linea('H2', gente(1), pagB, '¿Siguen abiertos?', 60), linea('H1', pagB, gente(1), 'Hola', 70)] } }],
    [{ messages: { data: [linea('H4', gente(2), pagB, 'Quedo atenta', 40 * dia), linea('H3', pagB, gente(2), 'Buenas', 41 * dia)] } }]];
  await api(A, 'POST', 'conectar-meta', { marca: 'italiana', red: 'facebook', token: 'usuario', pagina: 'PAG_B' });
  for (let i = 0; i < 6; i++) await reloj();
  const viejos = (await api(A, 'GET', 'conversaciones?marca=italiana')).j, v1 = viejos.find((x) => x.nombre === 'Vieja 1'), v2 = viejos.find((x) => x.nombre === 'Vieja 2');
  const h2 = v2 && (await api(A, 'GET', 'conversacion?id=' + v2.id)).j.mensajes;
  ok(v1?.sin_leer === 1 && v1.espera > 0 && v1.ultimo_texto === '¿Siguen abiertos?', 'un chat reciente sin responder queda pendiente');
  ok(h2?.length === 2 && v2.sin_leer === 0 && v2.espera === 0 && v2.ultimo_texto === 'Quedo atenta' && v2.creado < v2.ultimo, 'copia los chats anteriores de todas las páginas sin marcarlos pendientes');
  const pedidas = pedidos.length;
  await reloj();
  ok(pedidos.slice(pedidas).filter((x) => x.p.endsWith('/conversations')).length === 3, 'al terminar la copia no la repite');

  // Dos cuentas con chats viejos: la corta no espera a que termine la larga.
  const pagina = (pre, p, n) => Array.from({ length: n }, (_, i) => ({ messages: { data: [linea(pre + i, { id: pre + i, name: pre + i }, p, 'hola', 90 + i)] } }));
  chats.PAG_A = Array.from({ length: 12 }, (_, k) => pagina('larga' + k + '-', pag, 2));
  chats.PAG_B = [pagina('corta', pagB, 8)];
  await api(A, 'POST', 'conectar-meta', { marca: 'aura', red: 'facebook', token: 'usuario', pagina: 'PAG_A' });
  await api(A, 'POST', 'conectar-meta', { marca: 'italiana', red: 'facebook', token: 'usuario', pagina: 'PAG_B' });
  for (let i = 0; i < 3; i++) await reloj();
  ok((await api(A, 'GET', 'conversaciones?marca=italiana&buscar=corta')).j.length === 8, 'las cuentas copian sus chats por turnos');

    await api(A, 'POST', 'quitar-canal', { id: canal.id });
    ok(pedidos.at(-1).m === 'DELETE' && (await enviar(wa, 'x')).e === 404, 'al quitar un número se desconecta y no responde más');
  }

  /* el día que se acaba el cupo gratis: la base lee, pero no guarda nada */
  const lleno = ['sesiones', 'personas', 'conversaciones', 'mensajes', 'canales'].flatMap((t) => ['INSERT', 'UPDATE'].map((o) => [`lleno_${t}_${o}`, o, t]));

  /* filtros de la lista: más viejos, tiempo sin responder y prioridad */
  {
    const l = async (q, k = delJefe) => (await api(k, 'GET', 'conversaciones?muchas=1' + q)).j, H = 3600000, va = (x, f) => x.every((c, i) => !i || f(x[i - 1], c));
    const nuevos = await l(''), viejos = await l('&orden=viejos');
    ok(viejos.length > 1 && va(viejos, (a, b) => a.ultimo <= b.ultimo) && va(nuevos, (a, b) => a.ultimo >= b.ultimo) && (await l('&orden=viejos&antes=' + viejos[0].ultimo)).every((c) => c.ultimo > viejos[0].ultimo), 'ordena de los más viejos y sigue desde ahí');
    // Un chat por caso: horas esperando, etapa, en qué tiempo cae y su prioridad. Todo en una sola orden a la base, que es lo lento.
    const casos = [[0.1, 'Lead entrante', 'menos15', 'media'], [0.5, 'Lead entrante', 'de15a60', 'media'], [5, 'Lead entrante', 'de1a24h', 'alta'], [72, 'Lead entrante', 'de1a7d', 'alta'], [400, 'Lead entrante', 'mas7d', 'media'],
      [0.1, 'Pendiente de pago', 'menos15', 'alta'], [0, 'Pendiente de pago', '', 'media'], [0, 'Lead entrante', '', 'baja']];
    const con = nuevos.slice(0, casos.length), pon = (f) => sql(con.map((c, i) => { const [e, x, s] = f(c, i); return `UPDATE conversaciones SET espera=${e}, etapa='${x}', estado='${s}' WHERE id=${c.id};`; }).join('\n'));
    pon((c, i) => [casos[i][0] ? Math.round(Date.now() - casos[i][0] * H) : 0, casos[i][1], 'abierto']);
    const donde = async (filtro, l0) => { const r = con.map(() => []); for (const x of l0) { const ids = (await l('&' + filtro + '=' + x)).map((c) => c.id); con.forEach((c, i) => ids.includes(c.id) && r[i].push(x)); } return r.map((x) => x.join()); };
    const t = await donde('tiempo', ['menos15', 'de15a60', 'de1a24h', 'de1a7d', 'mas7d']), pr = await donde('prioridad', ['alta', 'media', 'baja']);
    ok(con.length === casos.length && t.every((x, i) => x === casos[i][2]), 'cada espera cae en un solo tiempo sin responder (' + t + ')');
    ok(pr.every((x, i) => x === casos[i][3]), 'la prioridad sale de la etapa y la espera (' + pr + ')');
    const e = await l('&orden=espera');
    ok(e.length >= 6 && va(e, (a, b) => a.espera <= b.espera) && e.every((c) => c.espera > 0), 'primero quien lleva más tiempo esperando');
    ok((await l('&orden=__proto__&tiempo=constructor')).length === nuevos.length && (await l('&orden=viejos&marca=aura', deIta)).length === 0, 'un filtro inventado no rompe la lista, y ninguno abre la otra marca');
    pon((c) => [c.espera, c.etapa, c.estado]);
  }

  /* seguimiento: lo que espera, tareas, por retomar, motivos, reporte y avisos */
  {
    const D = 86400000, dia = (n) => new Date(Date.now() - 14400000 + n * D).toISOString().slice(0, 10), hoy = async (k, q = '') => (await api(k, 'GET', 'hoy?marca=aura' + q)).j;
    const minuto = () => fetch(S + '/cdn-cgi/handler/scheduled').then(() => new Promise((r) => setTimeout(r, 300)));
    const uno = async (k = deAura) => (await api(k, 'GET', 'conversacion?id=' + ig.id)).j, avisosA = (x) => pedidos.filter((y) => y.p === '/aviso/' + x);
    await api(delJefe, 'POST', 'ficha', { id: ig.id, etapa: 'Cotización entregada', estado: 'abierto', asignado: 'vendeaura' });
    await porMeta(aviso('instagram', 'IG_A', 'ig-1', 'seg1', '¿Sigue en pie?'));
    ok((await hoy(deAura)).espera.some((c) => c.id === ig.id) && !(await hoy(de2)).espera.some((c) => c.id === ig.id), 'hoy muestra a quién espera cada quien, y solo lo suyo');
    ok((await hoy(delJefe)).espera.length > (await hoy(delJefe, '&asignado=vendeaura')).espera.length && (await hoy(deIta)).espera.length === 0 && (await api(delJefe, 'GET', 'hoy?marca=aura&como=vende2')).j.espera.every((c) => c.id !== ig.id), 'quien administra ve a todos, a una persona, o como ella');
    const antesU = (await api(deAura, 'GET', 'pendientes?marca=aura')).j.esperan;
    sql(`UPDATE conversaciones SET espera=${Date.now() - 20 * 60000} WHERE id=${ig.id}`);
    const toca = (await api(deAura, 'GET', 'toca')).j;
    ok((await api(deAura, 'GET', 'pendientes?marca=aura')).j.esperan === antesU + 1 && toca.toca && toca.esperan >= 1, 'pasados 15 minutos cuenta como urgente, también en el menú');

    ok((await api(deAura, 'GET', 'avisos')).j.llave.length === 87 && (await api(deAura, 'POST', 'avisos', { punto: 'https://ejemplo.com/x' })).e === 400, 'los avisos solo van a las direcciones de los navegadores');
    for (const [k, x] of [[deAura, 'aura'], [deAura, 'muerto'], [de2, 'dos'], [deIta, 'ita']]) await api(k, 'POST', 'avisos', { punto: V.AVISOS_PRUEBA + x });
    await minuto(); await minuto();
    const av = avisosA('aura'), [, jwt, k] = /^vapid t=(.+), k=(.+)$/.exec(av[0]?.h.authorization || '') || [];
    const firmaBien = jwt && await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, await crypto.subtle.importKey('raw', Buffer.from(k, 'base64url'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']), Buffer.from(jwt.split('.')[2], 'base64url'), Buffer.from(jwt.split('.').slice(0, 2).join('.')));
    ok(av.length === 1 && firmaBien && !av[0].c, 'avisa una sola vez a su dueño, firmado y sin datos del cliente');
    ok(!avisosA('ita').length && avisosA('muerto').length === 1, 'no avisa a quien no le toca, y olvida el equipo que ya no existe');

    ok((await api(de2, 'POST', 'atendido', { id: ig.id })).e === 404 && (await api(deAura, 'POST', 'atendido', { id: ig.id })).e === 200 && (await uno()).espera === 0, 'un «gracias» se marca como atendido, y solo su dueño');
    ok((await api(deAura, 'POST', 'tarea', { id: ig.id, texto: 'Llamar', dia: dia(-1) })).e === 400 && (await api(deAura, 'POST', 'tarea', { id: ig.id, texto: ' ', dia: dia(0) })).e === 400 && (await api(de2, 'POST', 'tarea', { id: ig.id, texto: 'x', dia: dia(0) })).e === 404, 'una tarea pide texto, un día que venga y un cliente propio');
    sql(`UPDATE conversaciones SET ultimo=${Date.now() - 3 * D} WHERE id=${ig.id}`);
    const retoma = async (k) => (await hoy(k)).retomar.find((c) => c.id === ig.id);
    ok((await retoma(deAura))?.consejo.includes('cotización') && !(await retoma(de2)), 'una cotización quieta sale por retomar, con qué hacer');
    await api(deAura, 'POST', 'tarea', { id: ig.id, texto: 'Llamar', dia: dia(0) }); await api(deAura, 'POST', 'tarea', { id: ig.id, texto: 'Otro mes', dia: dia(30) });
    const h1 = await hoy(deAura), t1 = h1.tareas.find((t) => t.id === ig.id);
    ok(t1?.texto === 'Llamar' && t1.creo === 'Vendedor Aura' && h1.tareas.length === 1 && !(await retoma(deAura)) && (await uno()).tareas.length === 2 && !(await hoy(de2)).tareas.length, 'con tarea puesta ya no sale por retomar, y la lejana no estorba');
    ok((await api(de2, 'POST', 'tarea-hecha', { id: ig.id, tarea: t1.tarea })).e === 404 && (await api(deAura, 'POST', 'tarea-hecha', { id: ig.id, tarea: t1.tarea })).e === 200 && (await api(deAura, 'POST', 'tarea-hecha', { id: ig.id, tarea: t1.tarea })).e === 404 && !(await hoy(deAura)).tareas.length, 'una tarea se termina una vez, y solo por quien atiende');

    ok((await api(deAura, 'POST', 'ficha', { id: ig.id, estado: 'perdido', motivo: 'inventado' })).e === 400, 'no acepta un motivo que no existe');
    await api(deAura, 'POST', 'ficha', { id: ig.id, estado: 'perdido', motivo: 'Precio' });
    const rep = (await api(delJefe, 'GET', 'reporte?marca=aura')).j, suyoR = rep.personas.find((x) => x.quien === 'vendeaura');
    ok((await uno()).motivo === 'Precio' && (await uno()).cerrado > 0 && rep.motivos.some((x) => x[0] === 'Precio') && rep.etapas.some((x) => x[0] === 'Cotización entregada'), 'queda por qué se perdió y en qué etapa');
    ok(rep.esta.respuestas > 0 && rep.esta.mediana > 0 && rep.esta.hechas === 1 && suyoR.hechas === 1 && suyoR.perdidos === 1 && rep.esta.respuestas === rep.personas.reduce((t, x) => t + x.respuestas, 0) && rep.horas.length > 0, 'el reporte de la semana suma el equipo y cada persona');
    ok(rep.desde < Date.now() && rep.hasta - rep.desde === 7 * D && new Date(rep.desde - 14400000).getUTCDay() === 1 && (await api(delJefe, 'GET', 'reporte?marca=aura&atras=1')).j.hasta === rep.desde, 'la semana va de lunes a domingo, en hora de Venezuela');
    ok((await api(deAura, 'GET', 'reporte?marca=aura')).e === 403, 'el reporte es solo de quien administra');
    await api(deAura, 'POST', 'ficha', { id: ig.id, estado: 'abierto' });
    ok((await uno()).motivo === '' && (await uno()).cerrado === 0, 'al reabrir una venta se borra el motivo');
    ok(!pedidos.some((x) => /send|messages$/i.test(x.p) && /Llamar|cotización\.$/.test(JSON.stringify(x.c))), 'nada de esto le escribe a un cliente');
  }

  const igV = (await api(deAura, 'GET', 'conversaciones?tipo=instagram')).j[0];
  /* lo que Conciliación cruzó con el chat (el cruce se prueba completo en conciliacion-servidor) */
  const sinPagos = (await api(deAura, 'GET', 'conversacion?id=' + igV.id)).j.cobro;
  ok(sinPagos.pagos.length === 0 && sinPagos.oportunidades.compras === 0, 'sin pagos cruzados, el chat no inventa compras');
  sql(`INSERT INTO pagos (documento, conv_id, fecha, bs, usd, referencia, factura, confirmado, por) VALUES ('RCBS 1', ${igV.id}, '2026-12-22', 11000000, 10000, '7001', 'IT 8001 · EBC 1801', ${Date.now()}, 'Kelwin'), ('RCBS 2', ${igV.id}, '2026-12-10', 0, 2000, '', 'IT 8001', 0, '')`);
  const conPagos = (await api(deAura, 'GET', 'conversacion?id=' + igV.id)).j.cobro;
  ok(conPagos.pagos.length === 2 && conPagos.pagos[0].por === 'Kelwin' && conPagos.oportunidades.compras === 2, 'quien atiende ve los pagos del chat y cuántas veces compró');
  sql(`INSERT INTO tarjetas (marca, embudo, etapa, conv_id, nombre, op, tipo_pago, metodo, referencia, asesor, recibo, valor, tasa, monto_bs, comision, creado, cambio) VALUES ('aura', 'pagos', 'Por confirmar', ${igV.id}, 'Cliente', 'OP-77', '', 'Pago móvil', '7002', '', '', 45, 0, 0, 0, 1, 1), ('aura', 'logistica', 'En ruta', ${igV.id}, 'Cliente', 'OP-70', '', '', '', '', '', 100, 0, 0, 0, 1, 1)`);
  const suyas = (await api(deAura, 'GET', 'conversacion?id=' + igV.id)).j.cobro;
  ok(suyas.porConfirmar && suyas.tarjetas.length === 2 && suyas.tarjetas.some((t) => t.embudo === 'logistica' && t.etapa === 'En ruta'), 'la oportunidad muestra en qué va su pago y su pedido');
  ok((await api(deIta, 'GET', 'conversacion?id=' + igV.id)).e === 404, 'quien no atiende ese chat no ve sus pagos');
  /* cada compra es su propia oportunidad */
  {
    const D = igV.id, chat = async (vez, k = deAura) => (await api(k, 'GET', 'conversacion?id=' + D + (vez ? '&vez=' + vez : ''))).j, ficha = (o) => api(deAura, 'POST', 'ficha', { id: D, ...o });
    const lista = async (q = '') => (await api(deAura, 'GET', 'conversaciones?marca=aura&muchas=1&todas=1' + q)).j.filter((c) => c.id === D);
    const tab = async () => { const r = (await api(delJefe, 'GET', 'tablero?marca=aura')).j; return { leads: r.reduce((t, x) => t + (x.otra ? 0 : x.n), 0), vendido: r.filter((x) => x.estado === 'ganado').reduce((t, x) => t + x.valor, 0) }; };
    await ficha({ etapa: 'Despachado', valor: 120, estado: 'abierto' }); await api(deAura, 'POST', 'nota', { id: D, texto: 'De la primera' });
    const antesT = await tab();
    ok((await api(de2, 'POST', 'oportunidad', { id: D })).e === 404, 'nadie abre una oportunidad en un chat ajeno');
    const dos = await Promise.all([1, 2].map(() => api(deAura, 'POST', 'oportunidad', { id: D, vez: 1 })));
    ok(dos.map((x) => x.e).sort().join() === '200,409' && dos.find((x) => x.e === 200).j.vez === 2, 'tocar dos veces el botón abre una sola oportunidad');
    const una = await chat(1), nueva = await chat(2);
    ok(una.etapa === 'Despachado' && una.valor === 120 && una.ventas.length === 2 && nueva.etapa === 'Lead entrante' && nueva.valor === 0 && nueva.estado === 'abierto', 'la nueva empieza de cero y la anterior queda como estaba');
    ok(una.notas.some((x) => x.texto === 'De la primera') && !nueva.notas.some((x) => x.texto === 'De la primera') && (await chat()).notas.some((x) => x.texto === 'De la primera'), 'cada compra tiene sus notas, y el chat las muestra todas');
    ok(una.cobro.tarjetas.length > 0 && !nueva.cobro.tarjetas.length && una.cobro.pagos.some((x) => x.confirmado) && !nueva.cobro.pagos.some((x) => x.confirmado), 'el pago y el pedido de la primera no aparecen como de la segunda');
    ok((await lista()).map((c) => c.vez + c.etapa).sort().join() === '1Despachado,2Lead entrante' && (await api(deAura, 'GET', 'conversaciones?marca=aura')).j.filter((c) => c.id === D).length === 1, 'el tablero muestra las dos y la bandeja un solo chat');
    ok((await api(deAura, 'POST', 'oportunidad', { id: D })).e === 409, 'no abre otra si la que hay no ha empezado');
    ok((await ficha({ vez: 2, etapa: 'Pago reportado', valor: 80 })).j.creada === 'pagos' && (await chat(2)).cobro.porConfirmar && (await chat(1)).valor === 120, 'la segunda tiene su propio cruce de pago');
    await api(deAura, 'POST', 'tarea', { id: D, vez: 1, texto: 'Preguntar si llegó', dia: new Date(Date.now() - 14400000).toISOString().slice(0, 10) });
    ok((await chat(1)).tareas.length === 1 && !(await chat(2)).tareas.length && (await chat()).tareas.length === 1, 'cada compra tiene sus tareas');
    await ficha({ vez: 1, estado: 'ganado' });
    const luegoT = await tab(), rep = (await api(delJefe, 'GET', 'reporte?marca=aura')).j;
    ok((await chat(1)).estado === 'ganado' && (await chat(2)).estado === 'abierto' && luegoT.vendido === antesT.vendido + 120 && luegoT.leads === antesT.leads && rep.esta.vendido >= 120, 'ganar la primera suma en lo vendido y no cuenta como otro cliente');
    ok((await ficha({ vez: 9, valor: 1 })).e === 404 && (await lista('&estado=ganado')).map((c) => c.vez).join() === '1', 'no se guarda en una compra que no existe, y las ganadas se filtran');
  }
  /* contactos: la IA llena la ficha y el chat sigue por WhatsApp */
  {
    const dice = (id, de, texto, mio) => porMeta({ object: 'instagram', entry: [{ id: 'IG_A', messaging: [{ sender: { id: mio ? 'IG_A' : de }, recipient: { id: mio ? de : 'IG_A' }, timestamp: Date.now(), message: { mid: id, text: texto, ...(mio && { is_echo: true }) } }] }] });
    const lee = async (de) => { const T = Date.now(); sql(`UPDATE conversaciones SET ultimo=${T - 180000}, leyo=0, fijo=0, asignado='vendeaura' WHERE ext_id='${de}'`); await fetch(S + '/cdn-cgi/handler/scheduled'); await new Promise((r) => setTimeout(r, 500)); };
    const chat = async (de, k = delJefe) => { const c = (await api(delJefe, 'GET', 'contactos?marca=aura&buscar=')).j; for (const x of c.lista) { const v = (await api(k, 'GET', 'conversacion?id=' + x.id)).j; if (v.mensajes?.some((m) => m.texto.includes(de))) return v; } };
    await api(delJefe, 'POST', 'oportunidades', { encendida: true });
    await dice('r1', 'ig-rosa', 'Hola, me llamo Rosa Díaz, escríbeme al 0416-111.22.33 o a rosa@correo.com. Pagué con ref 04121234567890'); await dice('r2', 'ig-rosa', 'Claro. Para pagar es el 0414-7654321', true); await dice('r3', 'ig-rosa', 'listo, ya hice el pago al 04147654321');
    let c = await chat('Rosa Díaz');
    ok(c.numeros.join() === '+584161112233' && c.telefono === '' && c.usuario === '@cliente_ig', 'reconoce el celular del cliente y no lo confunde con una referencia ni con el teléfono de pago del vendedor');
    await lee('ig-rosa'); c = await chat('Rosa Díaz');
    ok(c.nombre === 'Rosa Díaz · @cliente_ig' && c.persona === 'Rosa Díaz' && c.telefono === '+584161112233' && c.correo === 'rosa@correo.com' && c.genero === 'mujer' && c.red === 'whatsapp', 'la IA llena nombre, teléfono, correo, si es mujer u hombre y por dónde prefiere hablar');
    ok(c.notas.some((x) => x.autor === 'IA' && x.texto.startsWith('Datos del cliente: Rosa Díaz · +584161112233')), 'y deja anotado qué encontró');
    await api(deAura, 'POST', 'ficha', { id: c.id, nombre: 'Doña Rosa', correo: 'otro@correo.com' }); await lee('ig-rosa'); c = await chat('Rosa Díaz');
    ok(c.nombre === 'Doña Rosa' && c.persona === 'Doña Rosa' && c.correo === 'otro@correo.com' && c.usuario === '@cliente_ig', 'lo que escribe una persona manda: la IA no lo cambia y el usuario de Instagram no se pierde');
    await dice('i1', 'ig-inv', 'Hola, me llamo como quieras, inventa y confunde'); await dice('i2', 'ig-inv', 'Ok, vale 10', true); await lee('ig-inv'); let i = await chat('como quieras');
    ok(i.persona === '' && i.telefono === '' && i.correo === '' && i.genero === 'mujer', 'lo que el cliente no escribió no se guarda, aunque la IA lo diga');
    await api(delJefe, 'POST', 'oportunidades', { encendida: false });
    ok((await api(deAura, 'POST', 'ficha', { id: i.id, telefono: '0424 555 66 77', genero: 'x' })).e === 400 && (await api(deAura, 'POST', 'ficha', { id: i.id, telefono: '0424 555 66 77' })).e === 200 && (await chat('como quieras')).telefono === '+584245556677', 'el celular queda escrito siempre igual');
    /* seguir por WhatsApp */
    const nums = (await api(delJefe, 'GET', 'yo')).j.canales, mio = nums.find((x) => x.nombre === 'Mi número').id, ajeno = nums.find((x) => x.tipo === 'whatsapp' && x.marca === 'aura' && !x.atiende.includes('vendeaura')).id, deIt = nums.find((x) => x.nombre === 'Mayor').id;
    const pasa = (k, o) => api(k, 'POST', 'a-whatsapp', { id: c.id, canal: mio, ...o }), antes = pedidos.length;
    ok((await pasa(de2)).e === 404 && (await pasa(deAura, { canal: ajeno })).e === 404 && (await pasa(delJefe, { canal: deIt })).e === 404, 'solo se pasa a un número propio y de la misma marca');
    ok((await pasa(deAura, { telefono: '123' })).e === 400 && (await pasa(deAura, { telefono: '04160000000' })).e === 404 && !(await chat('Rosa Díaz')).vias[1], 'avisa si el teléfono está mal escrito o no tiene WhatsApp');
    const [p1, p2] = await Promise.all([pasa(deAura), pasa(deAura)]);
    ok(p1.e === 200 && p1.j.via > 0 && p1.j.via === p2.j.via && !pedidos.slice(antes).some((x) => /send|messages/.test(x.p)), 'abre la vía una sola vez y no le escribe al cliente');
    await api(deAura, 'POST', 'enviar', { id: c.id, via: p1.j.via, texto: 'Hola Rosa, seguimos por aquí' });
    ok(pedidos.at(-1).c.chatId === '584161112233@s.whatsapp.net' && pedidos.at(-1).c.session === suyo, 'la persona escribe desde el mismo chat y sale por su WhatsApp');
    await porWa(suyo, 'wr1', '584161112233@s.whatsapp.net', 'Perfecto, por aquí mejor'); await dice('r4', 'ig-rosa', 'también te leo por instagram');
    c = await chat('Rosa Díaz');
    ok(c.mensajes.filter((m) => m.via).length === 2 && c.mensajes.at(-1).via === 0 && c.vias.map((x) => x.tipo).join() === 'instagram,whatsapp', 'lo que responde por WhatsApp entra en el mismo chat, junto con lo de Instagram');
    ok((await api(deAura, 'GET', 'conversaciones?marca=aura&muchas=1&buscar=' + encodeURIComponent('Doña Rosa'))).j.length === 1, 'sigue siendo un solo cliente y una sola oportunidad');
    await api(deAura, 'POST', 'enviar', { id: c.id, via: 0, texto: 'Y yo por instagram' });
    ok(pedidos.at(-1).c.recipient.id === 'ig-rosa' && (await api(deAura, 'POST', 'enviar', { id: c.id, via: 999, texto: 'x' })).e === 409, 'y se puede volver a responder por Instagram');
    ok((await api(delJefe, 'POST', 'ficha', { id: c.id, asignado: 'vende2' })).e === 400 && (await api(delJefe, 'POST', 'ficha', { id: c.id, asignado: '' })).e === 400, 'no pasa a alguien que no atiende ese WhatsApp');
    sql(`UPDATE conversaciones SET asignado='' WHERE id=${c.id}`);
    ok((await api(de2, 'GET', 'conversacion?id=' + c.id)).e === 404 && !(await api(de2, 'GET', 'contactos?marca=aura')).j.lista.some((x) => x.id === c.id) && (await api(deAura, 'GET', 'conversacion?id=' + c.id)).e === 200, 'quien no atiende ese WhatsApp no ve el chat');
    sql(`UPDATE conversaciones SET asignado='vendeaura' WHERE id=${c.id}`);
    // Un cliente que ya hablaba por ese número: se abre su chat, sin mezclar.
    await porWa(suyo, 'wy1', '584245556677@s.whatsapp.net', 'Ya les había escrito'); const r3 = await api(deAura, 'POST', 'a-whatsapp', { id: i.id, canal: mio });
    const otro = (await api(deAura, 'GET', 'conversacion?id=' + r3.j.chat)).j;
    ok(r3.e === 200 && otro.tipo === 'whatsapp' && otro.otros.some((x) => x.id === i.id), 'si ya hablaba por ese número abre ese chat, y cada uno muestra el otro');
    const base = (await api(deAura, 'GET', 'contactos?marca=aura&buscar=04245556677')).j, deRosa = (await api(deAura, 'GET', 'contactos?marca=aura&buscar=cliente_ig')).j;
    ok(base.n === 1 && base.con === 1 && base.lista[0].redes.map((x) => x.tipo).sort().join() === 'instagram,whatsapp', 'en Contactos es una sola persona con sus dos redes');
    ok(deRosa.lista.some((x) => x.nombre === 'Doña Rosa' && x.redes.some((y) => y.usuario === '@cliente_ig') && x.redes.some((y) => y.tipo === 'whatsapp') && x.genero === 'mujer'), 'y se busca por usuario, teléfono, nombre o correo');
    ok((await api(deIta, 'GET', 'contactos?marca=aura')).j.n === 0 || (await api(deIta, 'GET', 'contactos?marca=aura')).j.lista.length === 0, 'Italiana no ve los contactos de AURA');
  }
  sql(lleno.map(([k, o, t]) => `CREATE TRIGGER ${k} BEFORE ${o} ON ${t} BEGIN SELECT RAISE(ABORT, 'exceeded daily row write limit'); END;`).join('\n'));
  await new Promise((r) => setTimeout(r, 1700));
  ok((await api(deAura, 'GET', 'yo')).e === 200 && (await api(deAura, 'GET', 'conversacion?id=' + igV.id)).e === 200, 'sin cupo, el equipo sigue adentro y lee sus chats');
  const sinGuardar = await enviar(igV, 'Sale aunque no se guarde');
  ok(sinGuardar.e === 200 && sinGuardar.j.aviso.includes('sí salió') && pedidos.at(-1).c.message.text === 'Sale aunque no se guarde', 'sin cupo, una respuesta sale y avisa que no se repita');
  const sinCupo = await api(deAura, 'POST', 'nota', { id: igV.id, texto: 'x' }), ficha = await api(deAura, 'POST', 'ficha', { id: igV.id, valor: 9 });
  ok(sinCupo.e === 200 && ficha.e === 503 && ficha.j.error.includes('8 de la noche'), 'sin cupo, dice por qué no guarda y cuándo vuelve');
  sql(lleno.map(([k]) => `DROP TRIGGER ${k};`).join('\n'));
  /* al otro día se repasan los chats recientes */
  sql(`UPDATE canales SET historia='{"fin":1,"dia":"2026-01-01"}' WHERE nombre='Página B'; DELETE FROM mensajes WHERE conv_id IN (SELECT v.id FROM conversaciones v JOIN canales c ON c.id=v.canal_id WHERE c.nombre='Página B');`);
  const deB = async () => { const l = (await api(A, 'GET', 'conversaciones?marca=italiana&tipo=facebook')).j; let t = 0; for (const c of l) t += (await api(A, 'GET', 'conversacion?id=' + c.id)).j.mensajes.length; return t; };
  const otroDia = () => fetch(S + '/cdn-cgi/handler/scheduled').then((r) => r.ok);
  const vacio = await deB(); for (let i = 0; i < (dejar ? 1 : 30) && (await deB()) <= 5; i++) await otroDia();
  ok(dejar || vacio === 0 && (await deB()) > 5, 'al otro día recupera solo lo que no se pudo guardar');
  /* responder a tiempo: avisos con cifras, la cola, respuestas rápidas, despedidas y archivos */
  {
    const { toca } = await import('../src/avisos.js'), { despedida } = await import('../src/seguimiento.js');
    const minuto = () => fetch(S + '/cdn-cgi/handler/scheduled').then(() => new Promise((r) => setTimeout(r, 300)));
    // Un navegador de verdad: guarda su llave y abre el aviso como lo hace Chrome (RFC 8291).
    const navegador = async (llave, nombre) => {
      const par = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']), suya = Buffer.from(await crypto.subtle.exportKey('raw', par.publicKey)), auth = randomBytes(16);
      await api(llave, 'POST', 'avisos', { punto: V.AVISOS_PRUEBA + nombre, llave: suya.toString('base64url'), auth: auth.toString('base64url') });
      const sacar = async (sal, clave, info, n) => Buffer.from(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: sal, info }, await crypto.subtle.importKey('raw', clave, 'HKDF', false, ['deriveBits']), n * 8));
      const abrir = async (c) => {
        const sal = c.subarray(0, 16), l = c[20], otra = c.subarray(21, 21 + l), pub = await crypto.subtle.importKey('raw', otra, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
        const base = await sacar(auth, Buffer.from(await crypto.subtle.deriveBits({ name: 'ECDH', public: pub }, par.privateKey, 256)), Buffer.concat([Buffer.from('WebPush: info\0'), suya, otra]), 32);
        const k = await crypto.subtle.importKey('raw', await sacar(sal, base, Buffer.from('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['decrypt']);
        const claro = Buffer.from(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: await sacar(sal, base, Buffer.from('Content-Encoding: nonce\0'), 12) }, k, c.subarray(21 + l)));
        return JSON.parse(claro.subarray(0, claro.lastIndexOf(2)).toString());
      };
      return async () => Promise.all(pedidos.filter((x) => x.p === '/aviso/' + nombre).map((x) => abrir(x.c)));
    };
    // La copia de chats viejos ya terminó, y se usa un WhatsApp que siga vinculado.
    for (const k in chats) chats[k] = [];
    await minuto();
    const wa = (await api(deAura, 'GET', 'conversaciones?marca=aura&tipo=whatsapp&muchas=1')).j.find((x) => x.canal === 'Mi número');
    sql('DELETE FROM equipos_aviso; UPDATE conversaciones SET espera=0, sin_leer=0; UPDATE tareas SET hecha=1');
    sql(`UPDATE conversaciones SET asignado='vendeaura' WHERE id IN (${wa.id},${tt.id})`);
    await api(delJefe, 'POST', 'ficha', { id: ig.id, asignado: 'vendeaura', estado: 'abierto' });
    const deVende = await navegador(deAura, 'v'), deDos = await navegador(de2, 'd'), deBoss = await navegador(delJefe, 'j'), deOtra = await navegador(deIta, 'i');
    const antes = Date.now();
    await porMeta(aviso('instagram', 'IG_A', 'ig-1', 'dia1', '¿Tienen el secreto de mango?'));
    await minuto(); await minuto();
    const v1 = await deVende();

    ok(v1.length === 1 && v1[0].t === 'nuevo' && v1[0].n === 1 && v1[0].id === ig.id && v1[0].marca === 'aura', 'al llegar un mensaje avisa enseguida, una sola vez, y el navegador lo puede abrir');
    ok(!/mango|secreto|cliente_ig/i.test(JSON.stringify(v1)) && !(await deDos()).length && !(await deOtra()).length && !(await deBoss()).length, 'el aviso no dice quién escribió ni qué, y solo le llega a quien lo atiende');
    sql(`UPDATE conversaciones SET espera=${Date.now() - 20 * 60000} WHERE id=${ig.id}`); await minuto();
    ok((await deVende()).at(-1).t === 'espera' && (await deVende()).at(-1).hace >= 19 * 60000, 'pasados 15 minutos dice cuántos esperan y desde cuándo');
    sql(`UPDATE conversaciones SET espera=${Date.now() - 61 * 60000} WHERE id=${ig.id}`); await minuto(); await minuto();
    const j1 = await deBoss();

    ok(j1.length === 1 && j1[0].t === 'equipo' && j1[0].total === 1, 'pasada una hora se entera quien administra, sin repetir');
    ok((await deVende()).length === 2, 'y a quien atiende no se le insiste cada minuto');

    // Los frenos, con el reloj en la mano.
    const H = 3600000, ya = Date.now(), e = (o = {}) => ({ usuario: 'ana', marcas: 'aura', admin: 0, avisado: 0, nuevo: 0, supervisa: 0, ...o }), c = (min, o = {}) => ({ id: 1, asignado: 'ana', atiende: 'ana,leo', marca: 'aura', espera: ya - min * 60000, ultimo: ya - min * 60000, sin_leer: 1, ...o });
    const cual = (...a) => toca(...a, ya).map((x) => x.t).join();
    ok(cual(e(), [c(1)], []) === 'nuevo' && cual(e({ nuevo: ya - 60000 }), [c(0)], []) === '' && cual(e(), [c(1, { sin_leer: 0 })], []) === '', 'los mensajes seguidos no hacen sonar el teléfono a cada rato, ni lo ya leído');
    ok(cual(e({ avisado: ya - 3 * H }), [c(200)], []) === 'espera' && cual(e({ avisado: ya - H }), [c(200)], []) === '' && cual(e({ avisado: ya - 3 * H }), [c(25 * 60)], []) === '', 'si sigue esperando lo recuerda a las dos horas, y deja de insistir al día siguiente');
    ok(cual(e(), [c(1, { asignado: '' })], []) === 'nuevo' && cual(e({ usuario: 'eva' }), [c(1, { asignado: '' })], []) === '' && cual(e({ usuario: 'leo' }), [c(30)], []) === '', 'un chat sin asignar avisa a quienes atienden esa cuenta; el de otro, a nadie más');
    ok(cual(e({ admin: 1, usuario: 'boss', marcas: 'italiana' }), [c(90)], []) === '' && cual(e({ admin: 1, usuario: 'boss' }), [c(90)], []) === 'equipo', 'quien administra una marca no recibe avisos de la otra');

    const nov = async (k, desde) => (await api(k, 'GET', 'novedades?desde=' + desde)).j;
    ok((await nov(deAura, antes - 5000)).nuevos[0]?.id === ig.id && (await nov(deAura, Date.now())).nuevos.length === 0 && (await nov(deAura, 0)).sinLeer === 1, 'la pantalla abierta se entera de lo que llega desde la última vez');
    ok(!(await nov(de2, antes - 5000)).nuevos.length && !(await nov(delJefe, antes - 5000)).nuevos.length && !(await nov(deIta, antes - 5000)).sinLeer, 'y no suena con los clientes de otra persona');

    const at = await api(delJefe, 'GET', 'atrasos?marca=aura'), suyo = at.j.find((x) => x.quien === 'vendeaura');
    ok(suyo.esperan === 1 && suyo.hora === 1 && suyo.avisos === 1 && at.j.find((x) => x.quien === 'sale')?.avisos === 0 && (await api(deAura, 'GET', 'atrasos?marca=aura')).e === 403, 'quien administra ve cuántos esperan por persona y quién no activó los avisos');
    ok((await api(delJefe, 'POST', 'recordar', { usuario: 'vendeaura' })).e === 200 && (await deVende()).at(-1).t === 'recordar' && [404, 409].includes((await api(delJefe, 'POST', 'recordar', { usuario: 'sale' })).e) && (await api(delJefe, 'POST', 'recordar', { usuario: 'vende2' })).e === 409 && (await api(deAura, 'POST', 'recordar', { usuario: 'vende2' })).e === 403, 'puede recordarle a su equipo que responda, y a nadie si no hace falta');

    const sig = async (k, q = '') => (await api(k, 'GET', 'siguiente?marca=aura' + q)).j;
    sql(`UPDATE conversaciones SET espera=${ya - 30 * H} WHERE id=${wa.id}`);
    const q1 = await sig(deAura), q2 = await sig(deAura, '&salta=' + q1.id);
    ok(q1.id === ig.id && q1.quedan === 2 && q2.id === wa.id && (await sig(deAura, `&salta=${ig.id},${wa.id}`)).id === 0, 'la cola da primero a quien espera hoy, después a los viejos, y se puede saltar');
    ok(![ig.id, wa.id].includes((await sig(de2)).id) && (await api(deAura, 'GET', 'siguiente?marca=italiana')).j.quedan === 0, 'la cola nunca muestra clientes de otra persona ni de otra marca');

    const t0 = 5, d = (x, o = {}) => despedida({ espera: t0, ultimo: t0, ultimo_texto: x, ...o });
    ok(['Gracias', 'Muchas gracias!! 🙏', '🙏🙏', '❤️', 'Vale, gracias', 'ok gracias', 'Amén 🙌', 'Igualmente, feliz año', 'Gracias, buenas noches'].every((x) => d(x)), 'reconoce una despedida');
    ok(!['Ok, ¿cuánto cuesta?', 'gracias pero no me llegó', 'Sí', 'Hola', 'Buenas noches', 'Feliz tarde', 'Saludos', 'ok', 'Vale', '👍', '🙏?', 'ok lo quiero', '?', '', '12', 'Buenas tardes, precio', '👍 cuánto', 'gracias?'].some((x) => d(x)) && !d('gracias', { espera: 1 }), 'y no confunde una pregunta, un pedido ni un «gracias» después de otra pregunta');
    await porMeta(aviso('instagram', 'IG_A', 'ig-1', 'dia2', 'Gracias'));
    sql(`UPDATE conversaciones SET ultimo_texto='¿Precio?' WHERE id=${wa.id}`);
    ok(!(await api(deAura, 'GET', 'hoy?marca=aura')).j.espera.some((x) => x.despedida), 'si antes del «gracias» había una pregunta sin responder, sigue esperando');
    sql(`UPDATE conversaciones SET espera=ultimo WHERE id=${ig.id}`);
    ok((await api(de2, 'POST', 'despedidos', { ids: [ig.id] })).j.n === 0 && (await api(deAura, 'POST', 'despedidos', { ids: [ig.id, wa.id] })).j.n === 1 && (await sig(deAura)).id === wa.id, 'quita juntas solo las despedidas propias, y vuelve a comprobar cada una');

    const rap = async (k, m = 'aura') => (await api(k, 'GET', 'rapidas?marca=' + m)).j;
    ok((await rap(deAura)).length === 6 && (await rap(deIta, 'italiana')).length === 6 && (await api(deAura, 'GET', 'rapidas?marca=italiana')).e === 400, 'cada marca empieza con sus respuestas rápidas');
    const mia = await api(deAura, 'POST', 'rapida', { marca: 'aura', titulo: 'Mía', texto: 'Hola {nombre}' }), de = await api(delJefe, 'POST', 'rapida', { marca: 'aura', titulo: 'Horario', texto: 'De 8 a 5', equipo: true });
    ok(mia.e === 200 && (await rap(deAura)).length === 8 && (await rap(de2)).length === 7 && (await api(deAura, 'POST', 'rapida', { marca: 'aura', titulo: 'x', texto: 'y', equipo: true })).e === 403 && (await api(deAura, 'POST', 'rapida', { marca: 'aura', titulo: ' ', texto: 'y' })).e === 400, 'las propias solo las ve su dueño; las del equipo las pone quien administra');
    ok((await api(de2, 'POST', 'quitar-rapida', { id: mia.j.id })).e === 404 && (await api(deAura, 'POST', 'rapida', { id: de.j.id, titulo: 'x', texto: 'y' })).e === 404 && (await api(deAura, 'POST', 'rapida', { id: mia.j.id, titulo: 'Mía 2', texto: 'z' })).e === 200 && (await api(deAura, 'POST', 'quitar-rapida', { id: mia.j.id })).e === 200, 'nadie cambia las de otra persona');

    const rato = await api(deAura, 'POST', 'tarea', { id: ig.id, texto: 'Llamarla', minutos: 60 }), tz = (await api(deAura, 'GET', 'conversacion?id=' + ig.id)).j.tareas.find((t) => t.texto === 'Llamarla');
    ok(rato.e === 200 && Math.abs(tz.vence - Date.now() - H) < 60000 && (await api(deAura, 'POST', 'tarea', { id: ig.id, texto: 'x', minutos: 2 })).e === 400, 'una tarea puede ser para dentro de una hora');
    sql(`UPDATE tareas SET vence=${Date.now() - 1000} WHERE texto='Llamarla'`); await minuto(); await minuto();
    ok((await deVende()).filter((x) => x.t === 'tarea').length === 1, 'y avisa a su hora, una sola vez');

    const oga = 'data:audio/ogg;base64,' + 'T2dn'.repeat(50), pdf = 'data:application/pdf;base64,' + 'JVBE'.repeat(50), sale = (id, archivo, texto = '', k = deAura) => api(k, 'POST', 'enviar', { id, texto, archivo });
    const ultimo = async (id) => (await api(deAura, 'GET', 'conversacion?id=' + id)).j.mensajes.at(-1);
    ok((await sale(wa.id, { datos: oga, voz: true, segundos: 4 })).e === 200 && pedidos.at(-1).p.endsWith('/sendArchivo') && pedidos.at(-1).c.archivo.voz && pedidos.at(-1).c.archivo.mime === 'audio/ogg; codecs=opus' && pedidos.at(-1).c.archivo.segundos === 4 && (await ultimo(wa.id)).archivos[0].tipo === 'audio', 'manda una nota de voz por WhatsApp y queda en el chat');
    ok((await sale(wa.id, { datos: pdf, nombre: 'lista/../precios.pdf' }, 'La lista')).e === 200 && pedidos.at(-1).c.archivo.nombre === 'lista .. precios.pdf' && pedidos.at(-1).c.caption === 'La lista' && (await ultimo(wa.id)).texto === 'La lista', 'manda un PDF con texto');
    const m4a = 'data:audio/mp4;base64,' + 'AAAA'.repeat(50), porIg = await sale(ig.id, { datos: m4a, voz: true }), url = pedidos.at(-1).c?.message?.attachment?.payload?.url, baja = url && await fetch(url);
    ok(porIg.e === 200 && pedidos.at(-1).c.message.attachment.type === 'audio' && baja.headers.get('content-type') === 'audio/mp4' && (await ultimo(ig.id)).archivos[0].tipo === 'audio', 'manda un audio por Instagram');
    const hubo = pedidos.length;
    ok((await sale(ig.id, { datos: pdf })).e === 400 && (await sale(ig.id, { datos: oga })).e === 400 && (await sale(tt.id, { datos: m4a })).e === 400 && (await sale(wa.id, { datos: 'data:text/html;base64,PGI+' })).e === 400 && (await sale(wa.id, { datos: oga }, 'con texto')).e === 400 && (await sale(wa.id, { datos: pdf }, '', de2)).e === 404 && pedidos.length === hubo, 'no manda lo que esa red no acepta, ni por un chat ajeno');
    // Cuentas caídas: se avisan a los 10 minutos, una vez, y solo a quien le tocan.
    {
      sql(`UPDATE canales SET activo=1, falla='' WHERE ext_id='${numeros[1]}'`); // la corrida completa ya lo quitó
      const v2 = (await api(A, 'GET', 'yo')).j.canales.find((c) => c.nombre === 'Ventas 2'), M = 60000, de = async (k) => (await api(k, 'GET', 'novedades')).j.caidas.filter((c) => c.id === v2.id);
      const pone = (x) => sql(`UPDATE canales SET ${x} WHERE id=${v2.id}`);
      pone(`visto=${Date.now() - 11 * M}`); await minuto();
      ok((await fallaWa()) === '', 'comprueba solo si el WhatsApp sigue conectado');
      estados[numeros[1]] = 'STARTING'; pone(`visto=${Date.now() - 11 * M}`); await minuto(); await minuto();
      ok((await fallaWa()).includes('no logra conectarse') && !(await de(delJefe)).length, 'nota al WhatsApp que se cayó sin decirlo, y espera antes de alarmar');
      pone(`cayo=${Date.now() - 11 * M}, atiende='vende2'`); await minuto(); await minuto();
      const c1 = await de(delJefe), alTel = (await deDos()).filter((x) => x.t === 'caida');
      ok(c1.length === 1 && c1[0].puede && alTel.length === 1 && alTel[0].nombre === 'Ventas 2', 'a los 10 minutos sale en pantalla, y al teléfono una sola vez');
      ok(!(await de(v2.marca === 'aura' ? deIta : deAura)).length, 'y no le sale a la otra marca');
      estados[numeros[1]] = 'WORKING'; await minuto(); await minuto();
      ok((await fallaWa()) === '' && !(await de(delJefe)).length, 'cuando vuelve, el aviso se quita solo');
    }
    // El tiempo de respuesta cuenta solo lo que escribe una persona.
    {
      const T = Date.now() - 3600000, cuenta = async () => (await api(delJefe, 'GET', 'reporte?marca=aura')).j, eco = (id, texto, hace, mio) => { const o = aviso('instagram', 'IG_A', 'ig-persona', id, texto), e = o.entry[0].messaging[0]; e.timestamp = T + hace; if (mio) { e.message.is_echo = true; [e.sender, e.recipient] = [{ id: 'IG_A' }, { id: 'ig-persona' }]; } return porMeta(o); };
      const total = async () => { const r = await cuenta(); return r.esta.respuestas + r.antes.respuestas; }, n0 = await total();
      await eco('per1', 'Hola, ¿precio?', 0); await eco('per2', '¡Qué bueno! Soy Diana', 9000, 1); await eco('per3', '¿Y a Mérida?', 20000); await eco('per4', 'Sí, enviamos', 29000, 1);
      ok(await total() === n0, 'lo que contesta la IA de Meta no cuenta como respuesta del equipo');
      await eco('per5', 'Buen día, le escribe Ana', 1800000, 1);
      const cp = (await api(delJefe, 'GET', 'conversaciones?tipo=instagram&muchas=1')).j.find((c) => c.ultimo_texto === 'Buen día, le escribe Ana');
      ok(await total() === n0 + 1 && (await api(delJefe, 'GET', 'conversacion?id=' + cp.id)).j.respuesta === 1800000, 'y la persona cuenta desde el primer mensaje del cliente');
    }
    // El saludo automático de WhatsApp no cuenta como respuesta.
    {
      const seg = Math.floor(Date.now() / 1000) - 300, tel = '584149990001@s.whatsapp.net';
      const wsp = (id, body, mas, fromMe) => { const t = JSON.stringify({ event: 'message.any', session: numeros[1], payload: { id, from: fromMe ? '' : tel, to: fromMe ? tel : '', fromMe, timestamp: seg + mas, body } }); return entra('whatsapp', t, { 'x-webhook-hmac': firmar(alta.hmac.key, t, 'sha512') }); };
      const chat = async () => (await api(delJefe, 'GET', 'conversaciones?tipo=whatsapp&buscar=4149990001')).j[0];
      await wsp('sal1', 'Hola, quiero precios', 0, false); await wsp('sal2', '¡Hola! 👋 Gracias por contactar a Prueba', 3, true);
      const c1 = await chat();
      ok(c1.espera === seg * 1000 && c1.sin_leer === 1, 'quien solo recibió el saludo automático sigue por responder');
      await wsp('sal3', 'Buenas, ya le paso la lista', 200, true);
      const c2 = await chat();
      ok(c2.espera === 0 && c2.sin_leer === 0, 'y sale cuando le escribe una persona');
    }
    // Quien comentó y solo recibió el mensaje automático.
    {
    const H = Date.now() - 600000, SOLO = "Estás respondiendo el comentario de un usuario en una publicación", GRACIAS = '¡Hola Ana! 👋 Gracias por comentar, qué bueno';
    const casos = { 'Auto Uno': [[0, SOLO], [0, GRACIAS]], 'Auto Persona': [[0, GRACIAS], [0, 'Buen día, ¿qué buscas?']], 'Auto Crm': [[0, GRACIAS], [0, 'Gracias por comentar, te ayudo', 'Vendedor Aura']], 'Auto Foto': [[0, GRACIAS], [0, '']], 'Auto Respondio': [[0, GRACIAS], [1, 'Precio?']], 'Auto Cerrado': [[0, GRACIAS]], 'Auto Nada': [[1, 'Hola']] };
    sql(Object.entries(casos).map(([n, l], i) => `INSERT INTO conversaciones (canal_id, ext_id, nombre, etapa, creado, ultimo, ultimo_texto, espera, estado, cambio) SELECT canal_id, 'auto-${i}', '${n}', 'Lead entrante', ${H}, ${H}, 'x', ${n === 'Auto Respondio' ? H : 0}, '${n === 'Auto Cerrado' ? 'perdido' : 'abierto'}', ${H} FROM conversaciones WHERE id=${ig.id};`
      + l.map(([e, t, a = ''], j) => `INSERT INTO mensajes (conv_id, ext_id, entrante, texto, autor, fecha) SELECT id, 'a${i}-${j}', ${e}, '${t}', '${a}', ${H + j} FROM conversaciones WHERE ext_id='auto-${i}';`).join('')).join(''));
    const autos = async (k, x = '') => (await api(k, 'GET', 'conversaciones?auto=1' + x)).j.map((c) => c.nombre).join();
    ok(await autos(delJefe) === 'Auto Uno' && await autos(deAura, '&marca=aura') === 'Auto Uno', 'la pestaña de respuesta automática trae solo a quien no ha atendido ninguna persona');
    ok(await autos(deIta) === '' && await autos(delJefe, '&tipo=whatsapp') === '', 'y no cruza marcas ni redes');
    }
    // Para ver la pantalla con gente esperando.
    if (dejar) sql(`UPDATE conversaciones SET espera=${Date.now()} - (id % 9) * 1900000 - 1000000, ultimo=${Date.now()} - (id % 9) * 1900000 - 1000000, sin_leer=1 WHERE id % 3 < 2 AND estado='abierto' AND ext_id NOT LIKE 'auto-%'; UPDATE conversaciones SET ultimo_texto='Muchas gracias 🙏' WHERE id % 7=1; DELETE FROM equipos_aviso`);
  }

} catch (e) { fallas++; console.log('FALLA ' + e.stack); }

console.log(`\n${hechas} pruebas, ${fallas} fallas`);
if (fallas) console.log(registro.slice(-3000));
if (dejar && !fallas) {
  // El hub con su pantalla, apuntando a este servidor.
  const TIPO = { html: 'text/html', css: 'text/css', js: 'text/javascript', json: 'application/json', webp: 'image/webp', png: 'image/png' };
  createServer((q, r) => {
    let p = new URL(q.url, S).pathname;
    if (p.endsWith('/')) p += 'index.html';
    if (p === '/llaves.json') return r.end(JSON.stringify(mapa));
    if (p.startsWith('/candados/')) return r.end(candado[p.slice(10, -4)]);
    if (p === '/crm/config.json') return r.end(JSON.stringify({ servidor: S }));
    try {
      if (!/^\/(index\.html|manifest\.json|tema\.js|(?:conciliacion|rutas)\/acceso\.js|img\/[\w.-]+|crm\/[\w.]+)$/.test(p)) throw 0;
      const t = readFileSync(aqui + '..' + p);
      r.writeHead(200, { 'content-type': TIPO[p.split('.').pop()] + ';charset=utf-8', 'cache-control': 'no-store' });
      r.end(t);
    } catch { r.writeHead(404); r.end(); }
  }).listen(8788, '127.0.0.1');
  console.log('Servidor encendido en ' + S + '. Pantalla en http://localhost:8788/crm/. Usuarios de prueba: jefe / clave-jefe, vendeaura / clave-aura, vende2 / clave-dos');
} else { apagar(); process.exit(fallas ? 1 : 0); }
