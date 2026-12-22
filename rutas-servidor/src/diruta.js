// Lee los pedidos de DI RUTA. Solo lee: no crea, asigna ni cambia nada allá. No es una API oficial, es lo que usa su propia página.
// El usuario y la clave son un secreto del servidor (DIRUTA_ACCESO: «usuario clave»). La sesión vive solo en memoria.
import { Falla, exigir } from './falla.js';

const PANTALLA = 'routes/org.admin.deliveries';
let galleta = '', pausa = 0;

/** La página manda los datos como una lista plana con referencias (turbo-stream de React Router). */
export function decodificar(texto) {
  const a = JSON.parse(texto.split('\n')[0]), listo = new Map();
  const ver = (i) => {
    if (i < 0) return i === -7 ? undefined : null;
    if (listo.has(i)) return listo.get(i);
    const v = a[i];
    let o = v;
    if (Array.isArray(v)) {
      if (v[0] === 'D') o = new Date(v[1]).toISOString();
      else if (typeof v[0] === 'string') o = { especial: v[0] };
      else { o = []; listo.set(i, o); for (const x of v) o.push(ver(x)); }
    } else if (v && typeof v === 'object') {
      o = {}; listo.set(i, o);
      for (const k of Object.keys(v)) o[ver(Number(k.slice(1)))] = ver(v[k]);
    }
    listo.set(i, o);
    return o;
  };
  return ver(0);
}

async function pedir(env, ruta, o = {}) {
  let r, t;
  try {
    r = await fetch(env.DIRUTA + ruta, { ...o, redirect: 'manual', headers: galleta ? { cookie: galleta } : {} });
    t = await r.text();
  } catch { throw new Falla(503, 'DI RUTA no respondió. Intenta de nuevo.'); }
  const m = new Map(galleta.split('; ').filter(Boolean).map((x) => [x.split('=')[0], x]));
  for (const c of r.headers.getSetCookie()) { const x = c.split(';')[0]; m.set(x.split('=')[0], x); }
  galleta = [...m.values()].join('; ');
  try { return [r.status, decodificar(t)]; } catch { throw new Falla(503, 'DI RUTA respondió algo que no se entiende. Puede que la hayan cambiado.'); }
}

async function entrar(env) {
  // Con una clave mala no se insiste: DI RUTA podría bloquear al usuario.
  exigir(Date.now() > pausa, 409, 'DI RUTA no aceptó el usuario o la clave.');
  const [, usuario, clave] = /^\s*(\S+)\s+(.*\S)\s*$/s.exec(env.DIRUTA_ACCESO) || [];
  exigir(usuario, 409, 'El acceso de DI RUTA está incompleto: va el usuario, un espacio y la clave.');
  galleta = '';
  const datos = new FormData();
  datos.append('stringFormData', JSON.stringify({ email: usuario, password: clave }));
  const [estado] = await pedir(env, '/login.data', { method: 'POST', body: datos });
  exigir(estado < 500, 503, 'DI RUTA no respondió. Intenta de nuevo.');
  if (estado >= 400) { pausa = Date.now() + 600000; throw new Falla(409, 'DI RUTA no aceptó el usuario o la clave.'); }
}

async function pagina(env, filtros, otraVez = true) {
  const [estado, o] = galleta ? await pedir(env, `/${env.DIRUTA_ORG}/admin/deliveries.data?` + new URLSearchParams(filtros)) : [401];
  exigir(estado < 500, 503, 'DI RUTA no respondió. Intenta de nuevo.');
  if (o?.[PANTALLA]?.data) return o[PANTALLA].data;
  exigir(otraVez && !o?.[PANTALLA]?.error, 409, 'Ese usuario de DI RUTA no puede ver los pedidos: tiene que ser administrador de LCDP.');
  await entrar(env);
  return pagina(env, filtros, false);
}

export async function viajes(env, desde, hasta) {
  const l = new Map();
  let hay = 0;
  for (let page = 1; page <= 200; page++) {
    const d = await pagina(env, { from: desde, to: hasta, page });
    d.deliveries.forEach((p) => l.set(p.id, p));
    hay = d.count;
    if (!d.deliveries.length || l.size >= hay) break;
  }
  // Mejor avisar que dar por completa una lista a medias.
  exigir(l.size >= hay, 503, `DI RUTA dice que hay ${hay} pedidos y solo entregó ${l.size}. Se intenta de nuevo en unos minutos.`);
  const n = (x) => (x == null || x === '' ? null : Number(x));
  return [...l.values()].map((p) => ({
    id: p.id, estado: p.status, franja: p.timeSlot || '', cliente: p.recipientName || '', telefono: [p.recipientPhone, p.recipientPhone2].filter(Boolean).join(' / '), direccion: p.address || '', lat: p.latitude ?? null, lng: p.longitude ?? null,
    notas: [p.addressNotes, p.pickupAddressNotes, p.pickupNote, p.deliveryNote].filter(Boolean).join(' '), repartidor: p.courier ? p.courier.name || p.courier.email || '' : '',
    paquetes: n(p.packageCount), kg: n(p.totalWeightKg), km: n(p.distanceKm), envio: n(p.deliveryPriceUsd), envioPagado: p.paymentStatus === 'paid',
    // Lo que el repartidor tiene que cobrarle al cliente, y lo que lleva cobrado.
    cobrar: p.cashOnDelivery ? n(p.declaredValueUsd) || 0 : 0, cobrado: Math.round((n(p.collectedUsd) || 0) * 100) / 100,
    creado: Date.parse(p.createdAt) || null, recogido: Date.parse(p.pickedUpAt) || null, entregado: Date.parse(p.deliveredAt) || null,
  })).sort((a, b) => b.creado - a.creado);
}
