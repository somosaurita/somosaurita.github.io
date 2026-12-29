// Lo que Rutas puede leer de DI RUTA, para el historial de entregas de Informes y la ficha del cliente. Solo lee.
// Sale con la misma forma que los viajes del panel viejo, así los dos se tratan igual.
const ESTADOS = { sin_asignar: 'pending', por_recoger: 'assigned', en_camino: 'picked_up', entregado: 'delivered', cancelado: 'cancelled' };
// Lo de prueba no es una entrega: ni el repartidor que se mueve solo, ni las tiendas o repartidores que lo dicen en su nombre.
const PRUEBA = /(^|[^a-záéíóúñ])pruebas?([^a-záéíóúñ]|$)/i;

export async function viajes(env, desde, hasta) {
  const l = (await env.DB.prepare(`SELECT p.*, r.nombre AS quien, r.prueba AS falso, c.nombre AS tienda FROM pedidos p LEFT JOIN personas r ON r.id=p.repartidor LEFT JOIN personas c ON c.id=p.comercio_id
    WHERE p.dia BETWEEN ? AND ? OR p.estado IN ('sin_asignar','por_recoger','en_camino') ORDER BY p.creado DESC`).bind(desde, hasta).all()).results;
  return l.filter((p) => !p.falso && ![p.comercio, p.tienda, p.quien].some((x) => PRUEBA.test(x || ''))).map((p) => ({
    id: 'dr-' + p.id, estado: p.estado === 'por_recoger' && p.voy ? 'in_route' : ESTADOS[p.estado], franja: p.para_horario === 'tarde' ? 'afternoon' : 'morning', cliente: p.para, telefono: p.telefono, direccion: p.para_dir, lat: p.para_lat, lng: p.para_lng,
    notas: [p.nota, p.de_nota].filter(Boolean).join(' '), repartidor: p.quien || '', paquetes: p.paquetes, kg: p.peso, km: p.km, envio: p.precio, envioPagado: !!p.envio_pagado,
    cobrar: p.cobrar || 0, cobrado: p.cobrado || 0, creado: p.creado, recogido: p.recogido, entregado: p.estado === 'entregado' ? p.cerrado : null,
  }));
}
