// Enciende el servidor aquí y comprueba que WhatsApp entregue un QR de verdad. No vincula ningún teléfono.
import { spawn, spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';

const aqui = new URL('..', import.meta.url), S = 'http://127.0.0.1:8799';
rmSync(new URL('.wrangler/state', aqui), { recursive: true, force: true });
const p = spawn(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'dev', '-c', 'wrangler.jsonc', '-c', 'pruebas/crm/wrangler.jsonc', '--port', '8799'], { cwd: aqui, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' } });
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
} catch (e) { fallas++; console.log('FALLA ' + e.stack); }
console.log(`\n${hechas} pruebas, ${fallas} fallas`);
if (fallas) console.log(registro.slice(-6000));
if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(p.pid), '/t', '/f']); else p.kill();
process.exit(fallas ? 1 : 0);
