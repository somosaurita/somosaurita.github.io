// Lee las cajas de POS Gold con la sesión que ya está abierta en este Chrome y las envía a Conciliación.
// Solo hace consultas (GET) a POS Gold: no crea, cambia ni anula nada, y no ve la clave de nadie.
const POS = 'https://comercializadoracc.goldpos.com.co/Tesoreria/CajaControl/';
const SERVIDOR = 'https://aurita-conciliacion.bodydear633.workers.dev/api/sincronizar';
const BOLIVARES = 51; // Suramericana: se revisa siempre, porque un recibo en $0 no mueve el saldo de POS Gold.
const TODO_CADA = 30 * 60000;

// Fechas de Colombia, que es la hora de POS Gold.
const dia = (menos = 0) => new Date(Date.now() - 5 * 3600000 - menos * 86400000).toISOString().slice(0, 10);
const mesPasado = () => { const [a, m] = dia().split('-').map(Number); return new Date(Date.UTC(a, m - 2, 1)).toISOString().slice(0, 10); };

async function leer(ruta) {
  const r = await fetch(POS + ruta, { credentials: 'include', headers: { accept: 'application/json' } });
  const t = await r.text();
  // Sin sesión, POS Gold responde con la página de entrada.
  if (r.redirected || !/^\s*[[{]/.test(t)) throw new Error('POS Gold pide iniciar sesión en este Chrome.');
  return JSON.parse(t);
}

async function enviar(llave, cuerpo) {
  const r = await fetch(SERVIDOR, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + llave }, body: JSON.stringify(cuerpo) });
  if (r.ok) return;
  if (r.status === 401) await chrome.storage.local.remove('llave');
  throw new Error((await r.json().catch(() => ({}))).error || 'Conciliación no respondió.');
}

async function movimientos(caja, desde, hasta) {
  const d = await leer('GetMovimientos?' + new URLSearchParams({ cajaid: caja, fechaini: desde + 'T12:00:00.000Z', fechafin: hasta + 'T12:00:00.000Z' }));
  if (d.Status !== true || !Array.isArray(d.Movimientos)) throw new Error('POS Gold no entregó los movimientos.');
  const filas = d.Movimientos.map((m) => ({ contabdetid: m.contabdetid, fecha: m.fecha, prefijo: m.prefijo, numero: m.numero, nat: m.nat, valor: m.valor, tercero: m.tercero, observacion_general: m.observacion_general }));
  return { caja, desde, hasta, filas };
}

let ocupado = false;
async function paso() {
  const { llave } = await chrome.storage.local.get('llave');
  if (!llave || ocupado) return;
  ocupado = true;
  let error = '';
  try {
    const g = await chrome.storage.session.get(['saldos', 'completo', 'ultimo']), antes = g.saldos || {}, ultimo = g.ultimo || {};
    const completo = !g.completo || Date.now() - g.completo > TODO_CADA;
    const { Cajas } = await leer('GetDataIndex?' + new URLSearchParams({ Fecha: new Date().toISOString(), Sucursalid: 'null' }));
    if (!Array.isArray(Cajas) || !Cajas.length) throw new Error('POS Gold no entregó las cajas.');
    await enviar(llave, { cajas: Cajas.map((c) => ({ id: c.cajaid, nombre: c.descripcion, saldo: c.saldo, orden: c.control_orden })) });
    for (const c of Cajas) {
      if (!completo && c.cajaid !== BOLIVARES && antes[c.cajaid] === c.saldo) continue;
      const m = await movimientos(c.cajaid, completo ? mesPasado() : dia(3), dia());
      const igual = JSON.stringify(m);
      if (completo || ultimo[c.cajaid] !== igual) await enviar(llave, { movimientos: m });
      if (!completo) ultimo[c.cajaid] = igual;
      antes[c.cajaid] = c.saldo;
    }
    await chrome.storage.session.set({ saldos: antes, ultimo, completo: completo ? Date.now() : g.completo });
  } catch (e) { error = e.message === 'Failed to fetch' ? 'Sin conexión.' : e.message; }
  ocupado = false;
  await chrome.storage.local.set({ error });
  chrome.action.setBadgeBackgroundColor({ color: '#8c1d18' });
  chrome.action.setBadgeText({ text: error ? '!' : '' });
  chrome.action.setTitle({ title: error || 'Conciliación: POS Gold al día' });
}

// Chrome deja poner alarmas cada 30 segundos; con una segunda vuelta a los 15 queda el ritmo pedido.
chrome.alarms.onAlarm.addListener(async () => { await paso(); await new Promise((r) => setTimeout(r, 14000)); await paso(); });
const alarma = () => chrome.alarms.create('leer', { periodInMinutes: 0.5 });
chrome.runtime.onInstalled.addListener(alarma);
chrome.runtime.onStartup.addListener(alarma);

// Solo la pantalla de Conciliación puede hablarle (por pagina.js).
chrome.runtime.onMessage.addListener((m, quien, responder) => {
  (async () => {
    if (m.tipo === 'conector-conectar' && (m.llave === '' || /^[0-9a-f]{64}$/.test(m.llave))) {
      await chrome.storage.session.clear();
      if (m.llave) { await chrome.storage.local.set({ llave: m.llave, error: '' }); await alarma(); await paso(); } else await chrome.storage.local.remove(['llave', 'error']);
    }
    const g = await chrome.storage.local.get(['llave', 'error']);
    responder({ tipo: 'conector-estado', conectado: !!g.llave, error: g.error || '' });
  })();
  return true;
});
chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: 'https://somosaurita.github.io/' }));
