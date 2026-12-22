// Prueba el contador completo en local. node pruebas/probar.mjs [--dejar]
import { createServer } from 'node:http';
import { spawn, execSync } from 'node:child_process';
import { writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { canal } from '../src/canal.js';
const aqui = fileURLToPath(new URL('..', import.meta.url)), dejar = process.argv.includes('--dejar'), S = 'http://127.0.0.1:8799', W = process.env.WRANGLER || 'npx --yes wrangler@4.176.0';
let fallas = 0, hechas = 0;
const ok = (c, t) => { hechas++; if (!c) fallas++; console.log((c ? 'bien  ' : 'FALLA ') + t); };
ok(canal({ s: 'fb', m: 'paid' }) === 'Anuncio Facebook' && canal({ s: 'ig', m: 'cpc' }) === 'Anuncio Instagram' && canal({ s: 'an', m: 'paid' }) === 'Anuncio fuera de Meta', 'reconoce los anuncios y la red de fuera');
ok(canal({ s: 'instagram', m: 'bio', f: 1 }) === 'Enlace de la bio' && canal({ s: 'linktree', m: 'bio' }) === 'Enlace de la bio', 'la bio no se confunde con un anuncio');
ok(canal({ f: 1 }) === 'Facebook o Instagram' && canal({ r: 'www.google.com' }) === 'Google' && canal({}) === 'Directo', 'sin etiqueta no inventa');

const JP = 'a'.repeat(64), MILLER = 'b'.repeat(64);
const falso = createServer((q, r) => { const n = { [JP]: 'Juan Pablo', [MILLER]: 'Miller' }[(q.headers.authorization || '').slice(7)]; r.writeHead(n ? 200 : 401, { 'content-type': 'application/json' }); r.end(JSON.stringify(n ? { yo: { nombre: n } } : {})); }).listen(8800);
rmSync(aqui + '.wrangler', { recursive: true, force: true });
writeFileSync(aqui + '.dev.vars', `ORIGEN=${dejar ? 'http://localhost:8791' : 'https://somosaurita.github.io'}\nTIENDA=https://www.auramarketve.com,http://localhost:8791\nCONC_URL=http://127.0.0.1:8800\n`);
execSync(`${W} d1 migrations apply aurita-medidor --local`, { cwd: aqui, stdio: 'ignore', env: { ...process.env, CI: '1' } });
const srv = spawn(`${W} dev --port 8799 --ip 127.0.0.1 --test-scheduled`, { cwd: aqui, shell: true, stdio: 'ignore' });
const fin = (c) => { falso.close(); if (process.platform === 'win32') { try { execSync(`taskkill /pid ${srv.pid} /t /f`, { stdio: 'ignore' }); } catch {} } else srv.kill(); rmSync(aqui + '.dev.vars', { force: true }); process.exit(c); };
for (let i = 0; i < 120; i++) { try { await fetch(S + '/api/estado'); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
const UA = 'Mozilla/5.0 (iPhone) Safari', manda = (b, h = {}) => fetch(S + '/v', { method: 'POST', headers: { origin: 'https://www.auramarketve.com', 'user-agent': UA, ...h }, body: typeof b === 'string' ? b : JSON.stringify(b) });
const espera = () => new Promise((r) => setTimeout(r, 700));
const resumen = async (llave = JP) => { const r = await fetch(S + '/api/resumen', { headers: { authorization: 'Bearer ' + llave } }); return { e: r.status, ...(await r.json()) }; };
try {
  ok((await resumen('')).e === 401 && (await resumen(MILLER)).e === 401 && (await resumen('c'.repeat(64))).e === 401, 'sin la sesión de Juan Pablo no se ve nada');
  const anuncio = { s: 'fb', m: 'paid', c: 'Navidad', t: 'Video 1', l: 'facebook_feed', f: 1, e: '/' };
  ok((await manda({ v: 'visita-uno-001', o: anuncio, w: 1, t: 1, b: 0, s: { 'Banner de marcas': 1 }, e: [['pagina', '/']] })).status === 204, 'recibe y no hace esperar a la tienda');
  await manda({ v: 'visita-dos-002', p: 'persona-000001', o: { s: 'linktree', m: 'bio' }, w: 1, t: 15, b: 40, s: { 'Sets de Navidad': 12 }, e: [['pagina', '/'], ['toca', '/product-page/x'], ['producto', 'Set X'], ['carrito', 'Set X']] });
  await espera();
  await manda({ v: 'visita-dos-002', p: 'persona-000001', o: {}, t: 15, b: 80, s: { 'Sets de Navidad': 3 }, e: [['pedido', ''], ['busca', 'ana@correo.com 0414-1234567 glam'], ['cotiza', '', 56.5], ['whatsapp', 'Raúl']] });
  await manda({ v: 'visita-tres-03', i: 1, t: 15, e: [['pagina', '/']] });
  await manda({ v: 'visita-casa-04', t: 5, e: [['cotiza', 'interna', 2160]] });
  await manda({ v: 'visita-robot-5', e: [['pagina', '/']] }, { 'user-agent': 'Googlebot/2.1' });
  await manda({ v: 'visita-ajena-6', e: [['pagina', '/']] }, { origin: 'https://otra.com' });
  for (const malo of ['{', 'null', '[]', '{"v":"x"}', JSON.stringify({ v: 'visita-mala-07', e: 'no', s: 5, o: null, t: 'NaN' }), 'x'.repeat(13000)]) await manda(malo);
  await espera();
  const r = await resumen(), t = r.total;
  ok(r.e === 200 && t.visitas === 3 && t.personas === 3, 'cuenta tres visitas: ni el equipo, ni robots, ni otras páginas');
  ok(r.equipo.n === 2, 'el equipo y la cotización interna quedan aparte');
  ok(t.fugas === 2 && t.carritos === 1 && t.pedidos === 1 && t.cotizo === 1 && t.whatsapp === 1 && t.monto === 5650, 'el embudo suma bien');
  ok(r.canales.find((c) => c.canal === 'Enlace de la bio').cotizo === 1 && r.canales.find((c) => c.canal === 'Anuncio Facebook').cotizo === 0, 'la venta queda en su origen aunque lleguen varios lotes');
  ok(r.campanas.length === 1 && r.campanas[0].lugar === 'facebook_feed' && r.campanas[0].anuncio === 'Video 1', 'separa campaña, anuncio y lugar');
  ok(r.secciones.find((s) => s.que === 'Sets de Navidad').segundos === 15, 'suma los segundos por sección');
  ok(r.buscas.length === 1 && !/@|0414/.test(r.buscas[0].que) && /glam/.test(r.buscas[0].que), 'borra correos y teléfonos escritos en el buscador');
  for (let i = 0; i < 9; i++) await manda({ v: 'visita-larga-8', t: 1, e: Array.from({ length: 60 }, () => ['toca', 'x']) }), await espera();
  ok((await resumen()).toques.find((x) => x.que === 'x').visitas === 1, 'una visita no puede llenar la base');
  const est = await (await fetch(S + '/api/estado')).json();
  ok(est.encendido && est.ultima > Date.now() - 60000 && Object.keys(est).length === 2, 'el estado público no enseña números');
  ok((await fetch(S + '/__scheduled?cron=15+8+*+*+*')).ok, 'la limpieza diaria corre');
} catch (e) { console.error(e); fallas++; }
console.log(`${hechas - fallas} de ${hechas}`);
if (dejar) console.log('encendido en ' + S); else fin(fallas ? 1 : 0);
