// Enciende el servidor aquí y comprueba que WhatsApp entregue un QR de verdad. No vincula ningún teléfono.
import { spawn, spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';

const aqui = new URL('..', import.meta.url), S = 'http://127.0.0.1:8799';
rmSync(new URL('.wrangler/state', aqui), { recursive: true, force: true });
const p = spawn(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'dev', '-c', 'pruebas/crm/wrangler.jsonc', '-c', 'wrangler.jsonc', '--port', '8799'], { cwd: aqui, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' } });
let registro = '', fallas = 0, hechas = 0;
for (const s of [p.stdout, p.stderr]) s.on('data', (d) => (registro += d));
const ok = (b, t) => { hechas++; if (!b) fallas++; console.log((b ? 'bien  ' : 'FALLA ') + t); };
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const LARGO = 'x'.repeat(40);
const api = async (m, c, quien = 'jefe') => { const x = await fetch(S + '/api/prueba', { method: m, headers: !quien ? {} : { authorization: 'Bearer ' + quien + LARGO }, body: c && JSON.stringify(c) }); return { e: x.status, j: await x.json() }; };
const esperarQr = async () => { for (let i = 0; i < 30; i++) { const q = await api('GET'); if (q.j.qr) return q.j; await dormir(1000); } return {}; };

try {
  for (let i = 0; i < 90 && !(await fetch(S + '/x').catch(() => null)); i++) await dormir(1000);
  ok((await api('GET', null, '')).e === 401, 'sin sesión no se ve nada');
  ok((await api('GET', null, 'nadie')).e === 401, 'con una sesión inventada tampoco');
  ok((await api('GET', null, 'otro')).e === 403 && (await api('POST', { accion: 'conectar' }, 'otro')).e === 403, 'quien no administra no entra');
  ok((await api('GET')).j.estado === 'VACIO', 'empieza sin número');
  ok((await api('POST', { accion: 'conectar' })).e === 200, 'pide un QR');
  const q = await esperarQr();
  ok(q.estado === 'QR' && q.qr.includes('<svg'), 'WhatsApp entrega el QR');
  ok((await api('GET', null, 'jefa2')).e === 403 && (await api('POST', { accion: 'quitar' }, 'jefa2')).e === 403, 'otro administrador no ve el número ajeno');
  ok((await api('POST', { accion: 'responder', contacto: '584120000000@s.whatsapp.net', texto: 'x' })).e === 400, 'no envía sin teléfono vinculado');
  ok((await api('POST', { accion: 'conectar' })).e === 200 && (await esperarQr()).estado === 'QR', 'se puede pedir otro QR');
  ok((await api('POST', { accion: 'quitar' })).e === 200 && (await api('GET')).j.estado === 'VACIO', 'se quita por completo');

  /* la puerta del CRM, por el CRM de mentira */
  const crm = async (m, r, c) => { const x = await fetch(S + '/puente' + r, { method: m, body: c && JSON.stringify(c) }); return { e: x.status, j: await x.json().catch(() => null) }; };
  const alta = (name) => crm('POST', '/api/sessions', { name, config: { webhooks: [{ hmac: { key: 'clave' } }] } });
  const qrCrm = async (x) => { for (let i = 0; i < 30; i++) { const r = await crm('GET', `/api/${x}/auth/qr`); if (r.e === 200) return atob(r.j.data); await dormir(1000); } return ''; };
  ok((await fetch(S + '/api/sessions/aura_1')).status === 404 && (await fetch(S + '/api/sendText', { method: 'POST', body: '{}' })).status === 404, 'la puerta del CRM no se abre desde internet');
  ok((await alta('aura_1')).e === 201 && (await alta('aura_2')).e === 201, 'el CRM agrega dos números a la vez');
  ok((await qrCrm('aura_1')).includes('<svg') && (await qrCrm('aura_2')).includes('<svg'), 'cada número tiene su QR');
  ok((await crm('GET', '/api/sessions/aura_1')).j.status === 'SCAN_QR_CODE', 'avisa que espera el teléfono');
  let entran = 0;
  for (let i = 3; i <= 10; i++) entran += (await alta('aura_' + i)).e === 201;
  ok(entran === 8 && (await alta('aura_11')).e === 409, 'acepta diez números y avisa cuando no caben más números');
  ok((await crm('POST', '/api/sendText', { session: 'aura_1', chatId: '1@c.us', text: 'x' })).e === 503, 'el CRM no envía sin teléfono vinculado');
  ok((await crm('GET', '/api/contacts/check-exists?session=aura_1&phone=584120000000')).e === 503, 'sin teléfono vinculado no puede decir si un número tiene WhatsApp');
  ok((await crm('DELETE', '/api/sessions/aura_1')).e === 200 && (await crm('GET', '/api/sessions/aura_1')).e === 404, 'el CRM quita un número');
  ok((await fetch(S + '/renovar')).status === 200, 'se le puede pedir que tome la versión nueva');
} catch (e) { fallas++; console.log('FALLA ' + e.stack); }
console.log(`\n${hechas} pruebas, ${fallas} fallas`);
if (fallas) console.log(registro.slice(-6000));
if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(p.pid), '/t', '/f']); else p.kill();
process.exit(fallas ? 1 : 0);
