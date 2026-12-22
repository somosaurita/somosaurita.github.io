// Los pedidos de POS Gold que cada panel ya tiene guardados, para que Rutas sepa de quién es cada viaje de DI RUTA.
// No le pregunta nada nuevo a POS Gold. «v» es el código del asesor.
const limpio = (d) => String(d || '').toUpperCase().replace(/\s+/g, '').replace(/-0+(?=\d)/, '-');

export function pedidos(marca, g) {
  const c = g.CacheService.getScriptCache(), leer = (k) => JSON.parse(c.get(k) || 'null');
  const l = marca === 'aura' ? (leer('lg_lista')?.L || []).map((x) => [x.d, x.c, x.f, x.e, x.v, x.$]) : (leer('ds_fac') || []).map((x) => [x[3], x[5], x[4], x[9], x[7], x[8]]);
  return l.map(([d, cliente, f, e, v, $]) => ({ m: marca, doc: limpio(d), c: cliente || '', f: f || '', e: String(e || '').toUpperCase(), v: v || '', $: Number($) || 0 }));
}
