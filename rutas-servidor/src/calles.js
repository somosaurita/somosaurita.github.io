// Distancias por calle. Al servicio de mapas solo se le mandan coordenadas: ni nombres, ni teléfonos, ni direcciones.
// En Caracas la calle recorre cerca de 1,55 veces la línea recta (medido con los pedidos de DI RUTA).
const RAD = Math.PI / 180, VUELTAS = 1.55;
const punto = (p) => p.lat.toFixed(5) + ',' + p.lng.toFixed(5);

function recta(a, b) {
  const s = Math.sin((b.lat - a.lat) * RAD / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin((b.lng - a.lng) * RAD / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(s));
}

/** Tabla de km entre todos los puntos. «estimado» = el mapa no respondió y se calculó por línea recta. */
export async function distancias(env, puntos) {
  const claves = puntos.map(punto), unicos = [...new Set(claves)], sabe = new Map();
  const guardados = await env.DB.prepare('SELECT a, b, km FROM tramos WHERE a IN (SELECT value FROM json_each(?1)) AND b IN (SELECT value FROM json_each(?1))').bind(JSON.stringify(unicos)).all();
  for (const t of guardados.results) sabe.set(t.a + '>' + t.b, t.km);
  if (unicos.some((a) => unicos.some((b) => a !== b && !sabe.has(a + '>' + b)))) {
    try {
      if (unicos.length > 100) throw new Error('más de 100 puntos');
      const lista = unicos.map((c) => c.split(',').reverse().join(',')).join(';');
      const r = await fetch(`${env.CALLES}/table/v1/driving/${lista}?annotations=distance`, { headers: { 'user-agent': 'Rutas/1.0' }, signal: AbortSignal.timeout(12000) });
      const t = r.ok && await r.json();
      if (!t || t.code !== 'Ok') throw new Error('respuesta ' + r.status);
      const filas = [];
      unicos.forEach((a, x) => unicos.forEach((b, y) => {
        const m = t.distances[x][y];
        if (a !== b && typeof m === 'number') { sabe.set(a + '>' + b, m / 1000); filas.push([a, b, m / 1000]); }
      }));
      await env.DB.prepare("INSERT OR REPLACE INTO tramos (a, b, km) SELECT value->>'$[0]', value->>'$[1]', value->>'$[2]' FROM json_each(?)").bind(JSON.stringify(filas)).run();
    } catch (e) { console.warn('Calles: ' + e.message); }
  }
  let estimado = false;
  const d = puntos.map((a, x) => puntos.map((b, y) => {
    if (claves[x] === claves[y]) return 0;
    const k = sabe.get(claves[x] + '>' + claves[y]);
    if (k != null) return k;
    estimado = true;
    return recta(a, b) * VUELTAS;
  }));
  return { d, estimado };
}
