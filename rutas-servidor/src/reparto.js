// El reparto: quién lleva cada pedido para que los kilómetros queden parecidos hoy y en el mes.
// Sin red ni base de datos: recibe las distancias y devuelve la respuesta, para poder probarlo solo.

/** Mejor orden para visitar unos puntos saliendo de la bodega (0) y volviendo. d[a][b] = km de a hasta b. */
export function vuelta(puntos, d) {
  if (!puntos.length) return { orden: [], km: 0 };
  const largo = (r) => { let k = d[0][r[0]], i = 1; for (; i < r.length; i++) k += d[r[i - 1]][r[i]]; return k + d[r[i - 1]][0]; };
  // Se mete cada punto donde menos alargue la ruta, del más lejano al más cercano.
  let r = [];
  for (const p of [...puntos].sort((a, b) => d[0][b] - d[0][a] || a - b)) {
    let mejor = null, km = Infinity;
    for (let i = 0; i <= r.length; i++) { const x = [...r.slice(0, i), p, ...r.slice(i)], k = largo(x); if (k < km) { km = k; mejor = x; } }
    r = mejor;
  }
  // Y se corrige mientras mover un punto o voltear un tramo la acorte.
  let km = largo(r);
  for (let sigue = true, tope = 0; sigue && tope < 50; tope++) {
    sigue = false;
    for (let i = 0; i < r.length; i++) for (let j = 0; j < r.length; j++) {
      if (i === j) continue;
      const m = r.slice(); m.splice(j, 0, m.splice(i, 1)[0]);
      const v = i < j ? [...r.slice(0, i), ...r.slice(i, j + 1).reverse(), ...r.slice(j + 1)] : m;
      for (const x of [m, v]) { const k = largo(x); if (k < km - 1e-6) { km = k; r = x; sigue = true; } }
    }
  }
  return { orden: r, km };
}

/** Lo que recorre alguien en el día: una vuelta en la mañana y otra en la tarde. */
export function jornada(pedidos, d) {
  const v = ['morning', 'afternoon'].map((f) => vuelta(pedidos.filter((p) => p.franja === f).map((p) => p.i), d));
  return { km: v[0].km + v[1].km, orden: [...v[0].orden, ...v[1].orden] };
}

const pasa = (lleva, tope) => tope != null && lleva != null && lleva > tope;
export const cabe = (p, r) => (p.vehiculo ? p.vehiculo === r.vehiculo : !pasa(p.kg, r.kg) && !pasa(p.paquetes, r.paquetes));

/**
 * pedidos: { i (posición en d), franja, kg, paquetes, vehiculo, repartidor (solo si ya no se puede mover) }
 * repartidores: { id, vehiculo, kg, paquetes, mes (km que lleva sin contar hoy) }
 */
export function repartir(pedidos, repartidores, d) {
  const n = repartidores.length, lleva = repartidores.map((r) => pedidos.filter((p) => p.repartidor === r.id));
  const libres = new Set(pedidos.filter((p) => !p.repartidor)), sin = [], memo = new Map();
  const km = (l) => {
    if (!l.length) return 0;
    const k = l.map((p) => p.i).sort((a, b) => a - b).join();
    if (!memo.has(k)) memo.set(k, jornada(l, d).km);
    return memo.get(k);
  };
  const separa = (v) => Math.max(...v) - Math.min(...v);
  // Que hoy y el mes queden parejos, sin pasear de más por conseguirlo.
  const nota = (hoy) => separa(hoy) + separa(hoy.map((k, i) => k + repartidores[i].mes)) + 0.25 * hoy.reduce((a, b) => a + b, 0);
  const hoy = lleva.map(km);
  const con = (cambios) => { const h = hoy.slice(); for (const [i, l] of cambios) h[i] = km(l); return nota(h); };

  for (const p of [...libres].sort((a, b) => d[0][b.i] - d[0][a.i] || a.i - b.i)) {
    let mejor = -1, valor = Infinity;
    for (let i = 0; i < n; i++) if (cabe(p, repartidores[i])) { const v = con([[i, [...lleva[i], p]]]); if (v < valor) { valor = v; mejor = i; } }
    if (mejor < 0) { sin.push(p.i); continue; }
    lleva[mejor].push(p); hoy[mejor] = km(lleva[mejor]);
  }
  // Se pasan o se cambian pedidos entre ellos mientras quede más parejo.
  const quita = (l, p) => l.filter((x) => x !== p);
  for (let vez = 0; vez < 60; vez++) {
    let mejor = null, valor = nota(hoy) - 1e-6;
    const prueba = (c) => { const v = con(c); if (v < valor) { valor = v; mejor = c; } };
    for (let i = 0; i < n; i++) for (const p of lleva[i]) for (let j = 0; j < n; j++) {
      if (i === j || !libres.has(p) || !cabe(p, repartidores[j])) continue;
      prueba([[i, quita(lleva[i], p)], [j, [...lleva[j], p]]]);
      if (j > i) for (const q of lleva[j]) if (libres.has(q) && cabe(q, repartidores[i])) prueba([[i, [...quita(lleva[i], p), q]], [j, [...quita(lleva[j], q), p]]]);
    }
    if (!mejor) break;
    for (const [i, l] of mejor) { lleva[i] = l; hoy[i] = km(l); }
  }
  return { rutas: repartidores.map((r, i) => ({ id: r.id, ...jornada(lleva[i], d) })), sin };
}
