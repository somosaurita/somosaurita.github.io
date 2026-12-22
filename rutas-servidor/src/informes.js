// Lo que Informes puede leer de Rutas: cuántas entregas de una marca y quién las llevó, entre dos fechas.
export async function entregas(env, marca, desde, hasta) {
  const [estados, quienes, sin] = (await env.DB.batch([
    env.DB.prepare('SELECT estado, COUNT(*) n FROM pedidos WHERE marca=? AND fecha BETWEEN ? AND ? GROUP BY 1').bind(marca, desde, hasta),
    env.DB.prepare("SELECT r.nombre, COUNT(*) pedidos, SUM(p.estado='delivered') entregados FROM pedidos p JOIN repartidores r ON r.id=p.repartidor WHERE p.marca=? AND p.fecha BETWEEN ? AND ? AND p.estado<>'cancelled' GROUP BY r.id ORDER BY 2 DESC").bind(marca, desde, hasta),
    env.DB.prepare("SELECT COUNT(*) n FROM pedidos WHERE marca='' AND fecha BETWEEN ? AND ?").bind(desde, hasta),
  ])).map((x) => x.results);
  return { estados: Object.fromEntries(estados.map((x) => [x.estado, x.n])), quienes, sinMarca: sin[0].n };
}
