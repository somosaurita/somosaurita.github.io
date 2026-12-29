// Lo que ve el cliente final con su enlace: en qué va su pedido y, cuando va en camino, la moto en el mapa.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); }, R = window.DiRuta, el = R.el, api = R.cliente('diruta_nadie'), codigo = location.hash.slice(1), P = null, mapa, moto, casa, encuadre = '', fin = false;
  function par(a, b) { var p = el('div', 'par'); p.append(el('span', '', a), el('span', '', b)); return p; }
  async function traer() {
    try { P = await api.pedir('seguir', { codigo: codigo }); } catch (e) {
      if (e.red && P) return; // sigue mostrando lo último y vuelve a probar
      if (!e.red) fin = true;
      $('titulo').textContent = e.red ? 'Sin conexión' : e.message; $('texto').textContent = e.red ? 'Probamos otra vez solos.' : 'Pregunta en el comercio donde compraste.'; ['pasos', 'datos'].forEach(function (k) { $(k).replaceChildren(); }); $('mapa').hidden = $('donde').hidden = true;
      return;
    }
    fin = P.estado === 'entregado' || P.estado === 'cancelado';
    var quien = P.repartidor || 'El repartidor';
    var t = { sin_asignar: ['Recibimos tu pedido', 'Estamos buscando quién lo lleve.'], asignado: ['Ya tiene repartidor', quien + ' lo va a llevar.'], por_recoger: ['Van a recogerlo', quien + ' va hacia ' + P.comercio + '.'], en_camino: ['Tu pedido va en camino', quien + ' lo lleva.'], entregado: ['Pedido entregado', 'Se entregó a las ' + R.hora(P.cerrado || 0).replace(/\.$/, '') + '. ¡Gracias!'], cancelado: ['Este pedido se canceló', 'Pregunta en ' + P.comercio + '.'] }[R.estado(P)];
    if ($('titulo').textContent !== t[0]) $('titulo').textContent = t[0];
    $('texto').textContent = t[1];
    $('pasos').replaceChildren.apply($('pasos'), P.estado === 'cancelado' ? [] : [R.pasos(P)]);
    var d = [par('Compraste en', P.comercio)]; if (!fin && R.HORA[P.horario]) d.push(par('Horario de entrega', R.HORA[P.horario])); if (!fin && P.cobrar) d.push(par('Pagas al recibir', R.dinero(P.cobrar)));
    $('datos').replaceChildren.apply($('datos'), d);
    dibujar();
  }
  function dibujar() {
    var v = P.donde, ver = P.estado === 'en_camino' && (v || P.lat != null) && window.L;
    $('mapa').hidden = $('donde').hidden = !ver; if (!ver) return;
    $('donde').textContent = !v ? 'La moto aparece aquí cuando tenga señal.' : P.faltan == null ? 'La moto se mueve sola en el mapa.' : P.faltan < .3 ? 'Está llegando.' : 'Está a unos ' + P.faltan.toLocaleString('es-VE') + ' km.';
    if (!mapa) mapa = R.mapa('mapa');
    var todos = [];
    if (P.lat != null) { todos.push([P.lat, P.lng]); if (!casa) casa = L.marker(todos[0], { icon: R.alfiler('B', 'b'), title: 'Tu entrega' }).addTo(mapa); casa.setLatLng(todos[0]); }
    if (v) { todos.push([v.lat, v.lng]); if (!moto) moto = L.marker([v.lat, v.lng], { icon: R.moto(true), zIndexOffset: 1000, title: 'Tu pedido' }).addTo(mapa); moto.setLatLng([v.lat, v.lng]); } else if (moto) { moto.remove(); moto = null; }
    var f = String(!!v); if (f !== encuadre || (v && !mapa.getBounds().contains([v.lat, v.lng]))) { encuadre = f; mapa.invalidateSize(); mapa.fitBounds(todos, { padding: [46, 46], maxZoom: 16 }); }
  }
  setInterval(function () { if (!document.hidden && !fin) traer(); }, 8000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && !fin) traer(); });
  addEventListener('hashchange', function () { location.reload(); });
  traer();
})();
