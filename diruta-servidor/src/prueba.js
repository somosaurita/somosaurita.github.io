// El repartidor de prueba. Hace el recorrido por las calles de verdad, mucho más rápido que una moto, y avanza solo mientras alguien lo mira.
const SALE = 8000, LLEGA = 45000, ESPERA = 8000, SEGUNDO = 1000;

/** El camino: sale de cerca, pasa por donde se recoge y termina donde se entrega. Sin mapa de calles, va en línea recta. */
async function camino(env, p, recta) {
  const alto = [[p.de_lat + 0.005, p.de_lng + 0.005], [p.de_lat, p.de_lng], [p.para_lat, p.para_lng]];
  let l = alto, parte = null;
  try {
    const r = await fetch(`${env.CALLES}/route/v1/driving/${alto.map(([a, b]) => b.toFixed(5) + ',' + a.toFixed(5)).join(';')}?overview=full&geometries=geojson`, { headers: { 'user-agent': 'Rutas/1.0' }, signal: AbortSignal.timeout(6000) });
    const x = r.ok && (await r.json()).routes?.[0];
    if (x?.geometry?.coordinates?.length > 1 && x.distance > 0) { l = x.geometry.coordinates.map(([b, a]) => [a, b]); parte = x.legs[0].distance / x.distance; }
  } catch (e) { console.warn('Calles: ' + e.message); }
  let s = 0; const van = l.map((c, i) => (i ? s += recta(...l[i - 1], ...c) : 0));
  return { l, van, recoge: parte == null ? van[1] : s * parte, total: s };
}
function en({ l, van }, km) {
  let i = van.findIndex((v) => v >= km); if (i < 0) i = l.length - 1; if (i === 0) return l[0];
  const k = (km - van[i - 1]) / (van[i] - van[i - 1] || 1), [a, b] = l[i - 1], [c, d] = l[i];
  return [a + (c - a) * k, b + (d - b) * k];
}

/** Lo adelanta hasta ahora: su ubicación, su rastro y los pasos del pedido, por las mismas puertas que usa un repartidor. */
export async function avanzar(env, despues, mover, recta) {
  const p = await env.DB.prepare(`SELECT p.*, x.nombre reparte, r.inicio, r.visto, r.ruta FROM pedidos p JOIN personas x ON x.id=p.repartidor AND x.prueba=1 LEFT JOIN recorridos r ON r.pedido=p.id
    WHERE p.estado IN ('por_recoger','en_camino') AND p.de_lat IS NOT NULL AND p.para_lat IS NOT NULL ORDER BY r.pedido IS NULL, p.id LIMIT 1`).first();
  if (!p) return;
  const ahora = Date.now();
  if (!p.ruta) {
    await env.DB.prepare('INSERT OR IGNORE INTO recorridos (pedido, inicio, visto, ruta) VALUES (?,?,?,?)').bind(p.id, ahora, ahora, JSON.stringify(await camino(env, p, recta))).run();
    return;
  }
  // Si nadie miraba, sigue desde donde iba. Entre dos que miran a la vez, solo uno lo adelanta.
  const quieto = Math.max(0, ahora - p.visto - 15000), inicio = p.inicio + quieto;
  const gano = await env.DB.prepare('UPDATE recorridos SET inicio=?, visto=? WHERE pedido=? AND visto=? AND visto<?').bind(inicio, ahora, p.id, p.visto, ahora - 900).run();
  if (!gano.meta.changes) return;
  const r = JSON.parse(p.ruta), dura = Math.min(180, Math.max(60, (r.total - r.recoge) * 25)) * 1000, t = ahora - inicio;
  const km = (x) => (x < SALE ? 0 : x < SALE + LLEGA ? r.recoge * (x - SALE) / LLEGA : x < SALE + LLEGA + ESPERA ? r.recoge : Math.min(r.total, r.recoge + (r.total - r.recoge) * (x - SALE - LLEGA - ESPERA) / dura));
  const [lat, lng] = en(r, km(t)), desde = Math.max(p.visto + quieto, ahora - 15000), manda = [env.DB.prepare('UPDATE personas SET lat=?, lng=?, precision=5, cuando=?, compartiendo=1, pedida=NULL WHERE id=?').bind(lat, lng, ahora, p.repartidor)];
  for (let x = desde + SEGUNDO; x <= ahora; x += SEGUNDO) manda.push(env.DB.prepare('INSERT OR IGNORE INTO puntos (repartidor, cuando, lat, lng) VALUES (?,?,?,?)').bind(p.repartidor, x, ...en(r, km(x - inicio))));
  await env.DB.batch(manda);
  const u = { id: p.repartidor, nombre: p.reparte, rol: 'repartidor', compartiendo: 1, cuando: ahora, lat, lng, despues }, paso = async (q, o) => mover(env, u, await env.DB.prepare('SELECT * FROM pedidos WHERE id=?').bind(p.id).first(), { paso: q, ...o });
  if (p.estado === 'por_recoger' && t >= SALE && !p.voy) await paso('voy');
  if (p.estado === 'por_recoger' && t >= SALE + LLEGA + ESPERA / 2) await paso('recogido');
  else if (p.estado === 'en_camino' && t >= SALE + LLEGA + ESPERA + dura) await paso('entregado', { pago: 'efectivo', recibe: 'Entrega de prueba' });
}
