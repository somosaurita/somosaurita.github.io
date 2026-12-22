(function () {
  'use strict';
  var R = window.Rutas, L = window.L, $ = function (id) { return document.getElementById(id); };
  var ESTADOS = { pending: 'Sin asignar', assigned: 'Asignado', in_route: 'Por recoger', picked_up: 'En camino', delivered: 'Entregado', cancelled: 'Cancelado' };
  var MARCAS = { aura: 'AURA', italiana: 'Italiana' }, VAN = { moto: 'Moto', camion: 'Camión' }, FRANJAS = { morning: 'Mañana', afternoon: 'Tarde' };
  var COLORES = ['#b8471f', '#1f6a70', '#5b3a8c', '#7a6a12', '#a3295f', '#2f5fa8'];
  var VISTAS = { asignar: 'Asignar pedidos', diruta: 'DI RUTA', km: 'Kilómetros', comentarios: 'Comentarios', equipo: 'Equipo' };
  var D = null, vista = 'asignar', turno = 0, abierto = null, punto = null;

  function el(tag, texto, clase) { var e = document.createElement(tag); if (texto != null) e.textContent = texto; if (clase) e.className = clase; return e; }
  function boton(texto, alTocar, clase) { var b = el('button', texto, clase); b.type = 'button'; b.addEventListener('click', alTocar); return b; }
  function opcion(v, t) { var o = el('option', t); o.value = v; return o; }
  function hoy() { return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Caracas' }); }
  function masDias(f, n) { var d = new Date(f + 'T12:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function corta(f) { return new Date(f + 'T12:00Z').toLocaleDateString('es-VE', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }); }
  function km(n) { return (n || 0).toLocaleString('es-VE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }
  function hora(ms) { return new Date(ms).toLocaleTimeString('es-VE', { timeZone: 'America/Caracas', hour: 'numeric', minute: '2-digit' }); }
  function cuando(ms) { return new Date(ms).toLocaleDateString('es-VE', { timeZone: 'America/Caracas', day: 'numeric', month: 'short' }) + ', ' + hora(ms); }
  function plural(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }
  function quien(id) { return D.repartidores.find(function (r) { return r.id === id; }); }
  function color(id) { return COLORES[(id - 1) % COLORES.length]; }
  function seNombra(p) { return p.documento || p.cliente; }

  var reloj;
  function avisar(t) { clearTimeout(reloj); $('aviso').textContent = t || ''; if (t) reloj = setTimeout(avisar, 6000); }
  function falla(e) { if (e.estado === 401) { localStorage.removeItem(R.LLAVE); D = null; return R.conConciliacion().then(empezar, puerta); } avisar(e.message); }
  /** Bloquea el botón mientras trabaja, para que un doble toque no lo haga dos veces. */
  async function con(b, texto, hacer) {
    var antes = b.textContent;
    b.disabled = true; if (texto) b.textContent = texto;
    try { return await hacer(); } finally { b.disabled = false; if (texto) b.textContent = antes; }
  }
  function enviar(form, hacer) {
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var e = form.querySelector('.error'), b = form.querySelector('button:not([type=button])');
      if (e) e.textContent = '';
      con(b, null, hacer).catch(function (x) { if (x.estado === 401 || !e) falla(x); else e.textContent = x.message; });
    });
  }
  document.querySelectorAll('dialog').forEach(function (d) {
    d.querySelector('.cerrar').addEventListener('click', function () { d.close(); });
    d.addEventListener('click', function (ev) { if (ev.target === d && (d.id === 'd-foto' || d.id === 'd-hilo')) d.close(); });
  });

  /* ---------- puerta ---------- */
  var invitacion = (/^#invitacion=([0-9a-f]{64})$/.exec(location.hash) || [])[1];
  function puerta() {
    document.querySelectorAll('dialog[open]').forEach(function (d) { d.close(); });
    $('app').hidden = true; $('puerta').hidden = false; $('e-puerta').textContent = '';
    if (invitacion) {
      $('puerta-datos').hidden = true; $('b-puerta').disabled = true; $('puerta-texto').textContent = 'Un momento…';
      R.pedir('invitacion', { codigo: invitacion }).then(function (p) {
        $('puerta-titulo').textContent = 'Hola, ' + p.nombre;
        $('puerta-texto').textContent = 'Juan Pablo te dio acceso para dejar notas y fotos sobre los pedidos. Queda abierto en este dispositivo.';
        $('b-puerta').disabled = false;
      }).catch(function (e) { $('puerta-texto').textContent = e.message; });
      return;
    }
    var yo = localStorage.getItem('hub_usuario') || '';
    $('puerta-datos').hidden = !!yo && !R.es(yo); $('b-puerta').hidden = $('puerta-datos').hidden;
    if ($('puerta-datos').hidden) { $('puerta-texto').textContent = 'Para entrar aquí necesitas un enlace de Juan Pablo.'; return; }
    $('usuario').value = yo;
    $('puerta-texto').textContent = 'Escribe tu clave de Somos Aurita esta vez. Queda guardada en este dispositivo.';
    (yo ? $('clave') : $('usuario')).focus();
  }
  $('f-puerta').addEventListener('submit', function (ev) {
    ev.preventDefault();
    $('e-puerta').textContent = '';
    con($('b-puerta'), 'Entrando…', async function () {
      if (invitacion) { await R.guardar({ codigo: invitacion }, 'aceptar'); invitacion = ''; history.replaceState(null, '', location.pathname); }
      else { await R.entrar($('usuario').value, $('clave').value); $('clave').value = ''; }
      return empezar();
    }).catch(function (e) { $('e-puerta').textContent = e.message; });
  });

  async function empezar() {
    $('fecha').value = $('fecha').value || hoy(); $('mes').value = $('mes').value || hoy().slice(0, 7);
    await traer();
    if (!D) return;
    $('puerta').hidden = true; $('app').hidden = false;
    document.body.classList.toggle('comenta', !D.yo.jefe);
    abrir(vista);
  }

  /* ---------- datos ---------- */
  async function traer() {
    var mio = ++turno, f = $('fecha').value;
    if (!f) return;
    try {
      var r = await R.pedir('datos?fecha=' + f);
      if (mio !== turno) return;
      D = r; pintar(); alDia(f);
    } catch (e) { if (mio === turno) falla(e); }
  }
  // El servidor trae lo de DI RUTA solo, cada 5 minutos. Con Rutas abierto se le pide además una vez por minuto.
  var pasado = 0;
  async function alDia(f) {
    if (!D.yo.jefe || Date.now() - pasado < 55000) return;
    pasado = Date.now();
    try { if ((await R.pedir('diruta-pasar', {})).cambios && f === $('fecha').value) await traer(); }
    catch (e) { if (e.estado === 401) falla(e); else avisar(e.message); }
  }
  async function hacer(ruta, cuerpo) {
    try { var r = await R.pedir(ruta, cuerpo); await traer(); return r; }
    catch (e) { falla(e); if (D) pintar(); }
  }
  // Se refresca solo, salvo que haya algo a medio hacer en pantalla.
  setInterval(function () {
    if (D && !document.hidden && !$('app').hidden && !document.querySelector('dialog[open]') && !/SELECT|INPUT|TEXTAREA/.test(document.activeElement.tagName)) traer();
  }, 30000);

  function abrir(v) {
    vista = v;
    ['asignar', 'diruta', 'km', 'comentarios', 'equipo'].forEach(function (x) { $('v-' + x).hidden = x !== v; });
    $('titulo').textContent = v === 'asignar' && !D.yo.jefe ? 'Pedidos' : VISTAS[v];
    if (v === 'km') mes(); else if (v === 'diruta') abrirDiruta(); else if (v === 'comentarios') muro();
    pintar();
  }

  function pintar() {
    var n = $('pestanas');
    n.textContent = '';
    (D.yo.jefe ? ['asignar', 'diruta', 'km', 'comentarios', 'equipo'] : ['asignar', 'comentarios']).forEach(function (v) {
      var b = boton(v === 'asignar' ? 'Pedidos' : VISTAS[v], function () { abrir(v); });
      if (v === vista) b.setAttribute('aria-current', 'page');
      if (v === 'comentarios' && D.nuevos && vista !== v) b.appendChild(el('b', D.nuevos));
      n.appendChild(b);
    });
    if (D.yo.jefe) { gente(); equipo(); }
    filtros(); lista();
    if (D.yo.jefe && vista === 'asignar') dibujar();
  }

  /* ---------- asignar ---------- */
  function separa(v) { return v.length > 1 ? Math.max.apply(null, v) - Math.min.apply(null, v) : 0; }
  function deRuta(l, id) { return l.find(function (x) { return x.repartidor === id; }) || { km: 0, estimado: 0 }; }

  function gente() {
    var activos = D.repartidores.filter(function (r) { return r.activo || deRuta(D.rutas, r.id).km; }), u = $('gente');
    u.textContent = '';
    activos.forEach(function (r) {
      var li = el('li'), q = el('div', null, 'quien'), p = el('i', null, 'punto'), libre = D.libres.indexOf(r.id) >= 0, h = deRuta(D.rutas, r.id);
      var suyos = D.pedidos.filter(function (x) { return x.repartidor === r.id && x.estado !== 'cancelled'; });
      p.style.background = color(r.id);
      q.append(p, r.nombre, el('small', VAN[r.vehiculo]));
      var k = el('span', km(h.km), 'km'); k.appendChild(el('small', ' km'));
      var t = el('label', null, 'tilde'), c = el('input');
      c.type = 'checkbox'; c.checked = !libre;
      c.addEventListener('change', function () { hacer('libre', { fecha: $('fecha').value, repartidor: r.id, libre: !c.checked }); });
      t.append(c, 'Trabaja este día');
      li.append(q, k, el('span', plural(suyos.length, 'pedido', 'pedidos') + ' · ' + km(deRuta(D.mes, r.id).km) + ' km en el mes', 'suave'), t);
      li.classList.toggle('libre', libre);
      u.appendChild(li);
    });
    var van = activos.filter(function (r) { return D.libres.indexOf(r.id) < 0; });
    var dia = separa(van.map(function (r) { return deRuta(D.rutas, r.id).km; })), m = separa(activos.map(function (r) { return deRuta(D.mes, r.id).km; }));
    $('separa').textContent = D.rutas.length ? 'Entre el que más y el que menos recorre hay ' + km(dia) + ' km en el día y ' + km(m) + ' km en el mes.' +
      (D.rutas.some(function (x) { return x.estimado; }) ? ' Son aproximados: el mapa de calles no respondió.' : '') : '';
    var a = $('atrasados');
    a.hidden = !D.atrasados.length; a.textContent = '';
    if (D.atrasados.length) a.append(el('span', plural(D.atrasados.length, 'pedido de días anteriores sigue sin entregar', 'pedidos de días anteriores siguen sin entregar') + ' (desde el ' + corta(D.atrasados[0].fecha) + ').'),
      boton('Pasar a este día', function () { hacer('mover', { ids: D.atrasados.map(function (p) { return p.id; }), fecha: $('fecha').value }); }));
  }

  Object.keys(ESTADOS).forEach(function (k) { $('f-estado').appendChild(opcion(k, ESTADOS[k])); });
  function filtros() {
    var s = $('f-quien'), v = s.value;
    s.textContent = '';
    s.append(opcion('', 'Todos los repartidores'), opcion('0', 'Sin asignar'));
    D.repartidores.forEach(function (r) { s.appendChild(opcion(r.id, r.nombre)); });
    s.value = v; if (s.selectedIndex < 0) s.value = '';
  }
  ['buscar', 'f-estado', 'f-quien', 'f-franja'].forEach(function (id) { $(id).addEventListener('input', lista); });

  function lista() {
    var b = $('buscar').value.trim().toLowerCase(), e = $('f-estado').value, q = $('f-quien').value, f = $('f-franja').value, u = $('pedidos');
    var l = D.pedidos.filter(function (p) {
      return (!e || p.estado === e) && (!q || String(p.repartidor || 0) === q) && (!f || p.franja === f) && (!b || (p.documento + ' ' + p.cliente + ' ' + p.direccion).toLowerCase().indexOf(b) >= 0);
    });
    $('cuantos').textContent = l.length === D.pedidos.length ? plural(l.length, 'pedido', 'pedidos') : l.length + ' de ' + plural(D.pedidos.length, 'pedido', 'pedidos');
    u.textContent = '';
    if (!l.length) u.appendChild(el('li', D.pedidos.length ? 'Ningún pedido coincide con la búsqueda.' : D.yo.jefe ? 'No hay pedidos este día. Tráelos de Logística o crea uno nuevo.' : 'No hay pedidos este día.', 'vacio'));
    l.forEach(function (p) { u.appendChild(ficha(p)); });
  }

  function ficha(p) {
    var li = el('li'), c = el('div', null, 'cabeza'), t = el('span', p.orden || '', 'turno'), d = el('div'), pie = el('div', null, 'pie'), r = quien(p.repartidor);
    if (r) t.style.background = color(r.id);
    d.append(el('b', (p.documento ? p.documento + ' · ' : '') + p.cliente), el('small', p.direccion || 'Sin dirección'));
    var datos = [MARCAS[p.marca] || 'Sin marca', FRANJAS[p.franja]];
    if (p.viaje) datos.push('DI RUTA');
    if (p.paquetes) datos.push(plural(p.paquetes, 'paquete', 'paquetes'));
    if (p.kg) datos.push(p.kg.toLocaleString('es-VE') + ' kg');
    if (p.cobrar) datos.push('Cobrar $' + (p.cobrar / 100).toLocaleString('es-VE', { minimumFractionDigits: 2 }));
    if (p.entregado) datos.push('Entregado a las ' + hora(p.entregado));
    else if (p.recogido) datos.push('Salió a las ' + hora(p.recogido));
    d.appendChild(el('small', datos.join(' · ')));
    c.append(t, d);
    var hilo = boton(p.comentarios ? plural(p.comentarios, 'comentario', 'comentarios') : 'Comentar', function () { abrirHilo(p); }, 'plano');
    if (!D.yo.jefe) { d.appendChild(el('small', ESTADOS[p.estado] + (r ? ' · ' + r.nombre : ''), 'estado')); pie.appendChild(hilo); li.append(c, pie); return li; }

    c.appendChild(boton('Editar', function () { abrirPedido(p); }));
    if (p.lat == null) pie.appendChild(boton('Falta ubicarlo', function () { ubicar(p, function (x) { hacer('editar', { id: p.id, lat: x.lat, lng: x.lng }); }); }, 'falta'));
    var a = el('select'), s = el('select'), salio = ['picked_up', 'delivered', 'cancelled'].indexOf(p.estado) >= 0;
    a.setAttribute('aria-label', 'Repartidor de ' + seNombra(p));
    a.appendChild(opcion('', 'Sin repartidor'));
    D.repartidores.forEach(function (x) { if (x.activo || x.id === p.repartidor) a.appendChild(opcion(x.id, x.nombre + (x.id === p.repartidor && p.fijo ? ' (a mano)' : ''))); });
    a.value = p.repartidor || ''; a.disabled = salio || !!p.externo;
    a.addEventListener('change', function () { hacer('asignar', { id: p.id, repartidor: Number(a.value) || null }).then(function (x) { if (x && x.aviso) avisar(x.aviso); }); });
    s.setAttribute('aria-label', 'Estado de ' + seNombra(p));
    Object.keys(ESTADOS).forEach(function (k) { if (p.repartidor ? k !== 'pending' : k === 'pending' || k === 'cancelled') s.appendChild(opcion(k, ESTADOS[k])); });
    s.value = p.estado; s.disabled = !!p.externo;
    s.addEventListener('change', function () { hacer('estado', { id: p.id, estado: s.value }); });
    pie.append(a, s, hilo);
    if (p.viaje && !p.documento) pie.appendChild(boton('Decir cuál pedido es', function () { abrir('diruta'); }, 'falta'));
    li.append(c, pie);
    return li;
  }

  $('fecha').addEventListener('change', traer);
  $('b-antes').addEventListener('click', function () { $('fecha').value = masDias($('fecha').value || hoy(), -1); traer(); });
  $('b-luego').addEventListener('click', function () { $('fecha').value = masDias($('fecha').value || hoy(), 1); traer(); });
  $('b-nuevo').addEventListener('click', function () { abrirPedido(null); });
  $('b-repartir').addEventListener('click', function () {
    con(this, 'Repartiendo…', async function () {
      var r = await hacer('repartir', { fecha: $('fecha').value });
      if (!r) return;
      var falta = D.pedidos.filter(function (p) { return p.lat == null && p.estado === 'pending'; }).length;
      avisar(plural(r.asignados, 'pedido repartido', 'pedidos repartidos') + '.' + (r.sin ? ' ' + plural(r.sin, 'no le cabe', 'no les caben') + ' a quien trabaja este día.' : '') + (falta ? ' Falta ubicar ' + falta + '.' : ''));
    });
  });

  /* ---------- mapas ---------- */
  function crearMapa(id) {
    var m = L.map(id, { scrollWheelZoom: true }).setView([10.4806, -66.9036], 12);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
    return m;
  }
  function chapa(texto, fondo, clase) { var e = el('div', texto, 'parada ' + (clase || '')); e.style.cssText = 'width:26px;height:26px' + (fondo ? ';background:' + fondo : ''); return L.divIcon({ html: e, className: '', iconSize: [26, 26] }); }
  var mapa, capa, firma = '';
  function dibujar() {
    if (!L || $('mapa').offsetWidth === 0) return;
    if (!mapa) { mapa = crearMapa('mapa'); capa = L.layerGroup().addTo(mapa); }
    mapa.invalidateSize();
    capa.clearLayers();
    var b = D.bodega, todos = [[b.lat, b.lng]];
    D.repartidores.forEach(function (r) {
      ['morning', 'afternoon'].forEach(function (f) {
        var l = D.pedidos.filter(function (p) { return p.repartidor === r.id && p.franja === f && p.orden; }).sort(function (x, y) { return x.orden - y.orden; });
        if (l.length) L.polyline([[b.lat, b.lng]].concat(l.map(function (p) { return [p.lat, p.lng]; }), [[b.lat, b.lng]]), { color: color(r.id), weight: 3, opacity: .75, dashArray: f === 'afternoon' ? '6 7' : null }).addTo(capa);
      });
    });
    D.pedidos.forEach(function (p) {
      if (p.lat == null || p.estado === 'cancelled') return;
      todos.push([p.lat, p.lng]);
      var r = quien(p.repartidor), t = el('div');
      t.append(el('b', seNombra(p)), el('br'), p.cliente + (r ? ' · ' + r.nombre : ' · Sin asignar'));
      L.marker([p.lat, p.lng], { icon: chapa(p.orden || '', r ? color(r.id) : '#8a7d6d'), title: seNombra(p) }).bindPopup(t).addTo(capa);
    });
    L.marker([b.lat, b.lng], { icon: chapa('B', '', 'casa'), title: b.nombre }).bindPopup(el('b', b.nombre)).addTo(capa);
    // Solo se vuelve a encuadrar cuando cambian los puntos, para no mover el mapa mientras se mira.
    if (firma !== String(todos)) { firma = String(todos); mapa.fitBounds(todos, { padding: [36, 36], maxZoom: 14 }); }
  }

  var mPunto, alfiler, alUsar;
  function marcar(lat, lng, zoom) {
    punto = { lat: lat, lng: lng };
    if (alfiler) alfiler.setLatLng([lat, lng]);
    else alfiler = L.marker([lat, lng], { draggable: true, icon: chapa('', '#b8471f') }).addTo(mPunto).on('dragend', function () { var x = alfiler.getLatLng(); punto = { lat: x.lat, lng: x.lng }; });
    if (zoom) mPunto.setView([lat, lng], zoom);
    $('b-punto').disabled = false;
  }
  function ubicar(p, usar, bodega) {
    alUsar = usar; punto = null; $('b-punto').disabled = true;
    $('t-punto').textContent = bodega ? 'Punto de salida' : '¿Dónde es ' + seNombra(p) + '?';
    $('m-nombre-caja').hidden = !bodega; $('m-nombre').value = bodega ? p.nombre : '';
    $('m-buscar').value = '';
    $('m-aviso').textContent = (p.direccion ? p.direccion + '. ' : '') + 'Toca el mapa para marcar el punto exacto.';
    $('d-punto').showModal();
    if (!mPunto) { mPunto = crearMapa('mapa-punto'); mPunto.on('click', function (ev) { marcar(ev.latlng.lat, ev.latlng.lng); }); }
    mPunto.invalidateSize();
    if (alfiler) { alfiler.remove(); alfiler = null; }
    if (p.lat != null) marcar(p.lat, p.lng, 16); else mPunto.setView([10.4806, -66.9036], 12);
  }
  // Ubicaciones que manda la gente: «10.48, -66.90» o un enlace largo de Google Maps.
  function coordenadas(t) {
    try { t = decodeURIComponent(t); } catch (e) { /* se usa como vino */ }
    var m = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(t) || /(-?\d{1,2}\.\d{3,})\s*,\s*\+?(-?\d{1,3}\.\d{3,})/.exec(t);
    return m && { lat: Number(m[1]), lng: Number(m[2]) };
  }
  $('f-buscar-punto').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var t = $('m-buscar').value.trim(), c = coordenadas(t);
    if (!t) return;
    if (c) { marcar(c.lat, c.lng, 17); $('m-aviso').textContent = 'Punto encontrado. Puedes arrastrarlo para afinarlo.'; return; }
    if (/^https?:/.test(t)) { $('m-aviso').textContent = 'Ese enlace corto no trae el punto. Ábrelo, copia los números de la ubicación (10.48, -66.90) y pégalos aquí.'; return; }
    con(ev.target.querySelector('button'), 'Buscando…', async function () {
      try {
        var r = await fetch('https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ q: t, format: 'json', limit: 1, countrycodes: 've', viewbox: '-67.3,10.75,-66.3,10.2', 'accept-language': 'es' })).then(function (x) { return x.json(); });
        if (!r.length) { $('m-aviso').textContent = 'No lo encontré. Prueba solo con la zona o la avenida, y toca el punto en el mapa.'; return; }
        marcar(Number(r[0].lat), Number(r[0].lon), 16);
        $('m-aviso').textContent = r[0].display_name + '. Arrastra el punto hasta el sitio exacto.';
      } catch (e) { $('m-aviso').textContent = 'El buscador no respondió. Toca el punto en el mapa.'; }
    });
  });
  $('b-punto').addEventListener('click', function () { var x = Object.assign({ nombre: $('m-nombre').value.trim() }, punto); $('d-punto').close(); alUsar(x); });

  /* ---------- pedido ---------- */
  var CAMPOS = ['marca', 'documento', 'cliente', 'telefono', 'fecha', 'franja', 'direccion', 'paquetes', 'kg', 'cobrar', 'vehiculo', 'notas'], suPunto = null;
  function pintarPunto() { $('p-punto').textContent = suPunto ? 'Ubicado en el mapa' : 'Sin ubicar: no entra en el reparto'; $('b-ubicar').textContent = suPunto ? 'Cambiar punto' : 'Ubicar en el mapa'; }
  function abrirPedido(p) {
    abierto = p;
    $('t-pedido').textContent = p ? 'Editar pedido' : 'Nuevo pedido';
    var v = p ? Object.assign({}, p, { cobrar: p.cobrar == null ? '' : p.cobrar / 100 }) : { fecha: $('fecha').value, franja: 'morning', marca: '', vehiculo: '' };
    CAMPOS.forEach(function (k) { $('p-' + k).value = v[k] == null ? '' : v[k]; });
    suPunto = p && p.lat != null ? { lat: p.lat, lng: p.lng } : null; pintarPunto();
    $('f-pedido').querySelector('.error').textContent = '';
    $('d-pedido').showModal();
  }
  $('b-ubicar').addEventListener('click', function () {
    ubicar(Object.assign({ cliente: $('p-cliente').value || 'este pedido', documento: $('p-documento').value, direccion: $('p-direccion').value }, suPunto), function (x) { suPunto = { lat: x.lat, lng: x.lng }; pintarPunto(); });
  });
  enviar($('f-pedido'), async function () {
    var v = Object.assign({ lat: null, lng: null }, suPunto);
    CAMPOS.forEach(function (k) { v[k] = $('p-' + k).value; });
    if (abierto) await R.pedir('editar', Object.assign(v, { id: abierto.id })); else await R.pedir('pedidos', { pedidos: [v] });
    $('d-pedido').close();
    return traer();
  });

  /* ---------- traer de Logística ---------- */
  // Los paneles ya leen los pedidos de POS Gold. Se abren escondidos y se les pide lo mismo que muestran; no se cambia nada allá.
  var PANELES = {
    aura: { url: '../aura/?equipo', llave: 'aura_eq_k', a: 'logi', w: function (f) { var x = f.contentDocument.getElementById('aura-equipo'); return x && x.contentWindow; } },
    italiana: { url: '../italiana/', llave: 'ita_eq_k', a: 'desp', w: function (f) { return f.contentWindow; } }
  };
  var CERCA = /caracas|distrito capital|petare|baruta|chacao|hatillo|sucre|la guaira|vargas|maiquetia|catia|macuto|caraballeda|guarenas|guatire|los teques|san antonio|carrizal|charallave|cua|ocumare del tuy|santa teresa|santa lucia/;
  var puentes = {}, hallados = [];
  function panel(m) {
    if (puentes[m]) return puentes[m];
    return (puentes[m] = new Promise(function (bien, mal) {
      var f = el('iframe'), desde = Date.now();
      f.src = PANELES[m].url; f.tabIndex = -1; f.setAttribute('aria-hidden', 'true');
      f.style.cssText = 'position:fixed;left:-3000px;top:0;width:1200px;height:800px;border:0;visibility:hidden';
      document.body.appendChild(f);
      var r = setInterval(function () {
        var x = null;
        try { x = PANELES[m].w(f).__gbx(); if (!x.yo()) x = null; } catch (e) { /* aún carga */ }
        if (x) { clearInterval(r); bien(x); }
        else if (Date.now() - desde > 45000) { clearInterval(r); f.remove(); delete puentes[m]; mal(new Error('El panel de ' + MARCAS[m] + ' no abrió.')); }
      }, 400);
    }));
  }
  async function preguntar(m, o) {
    var x = await panel(m), r = await x.gas(Object.assign({ a: PANELES[m].a, u: x.yo(), uN: x.nom() }, o));
    if (!r || !r.ok) throw new Error((r && r.error) || MARCAS[m] + ' no respondió.');
    return r;
  }
  function sinTildes(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  $('b-traer').addEventListener('click', async function () {
    var con2 = Object.keys(PANELES).filter(function (m) { return localStorage.getItem(PANELES[m].llave); }), fallo = [];
    hallados = []; $('tr-lista').textContent = ''; $('b-tr').disabled = true; $('b-tr').textContent = 'Traer'; $('tr-otras').hidden = true;
    $('d-traer').showModal();
    if (!con2.length) { $('tr-estado').textContent = 'Entra primero a AURA o Italiana en Somos Aurita, y vuelve aquí.'; return; }
    $('tr-estado').textContent = 'Leyendo los pedidos de POS Gold. Tarda hasta un minuto…';
    try {
      var ya = (await R.pedir('documentos')).documentos, corte = masDias(hoy(), -7);
      await Promise.all(con2.map(async function (m) {
        try {
          (await preguntar(m, { op: 'ver' })).ped.forEach(function (p) {
            var doc = String(p.d).toUpperCase().replace(/\s+/g, ''), cerrado = p.ds && /retira|tercero/.test(p.ds.mo || '');
            if (p.e !== 'ANULADO' && !cerrado && ya.indexOf(m + ':' + doc) < 0 && (p.e !== 'FACTURADO' || p.f >= corte)) hallados.push({ m: m, doc: doc, p: p });
          });
        } catch (e) { fallo.push(e.message); }
      }));
    } catch (e) { return falla(e); }
    hallados.sort(function (a, b) { return a.p.f < b.p.f ? 1 : -1; });
    $('tr-otras').hidden = !hallados.length;
    porTraer(fallo.join(' '));
  });
  function porTraer(extra) {
    var todas = $('tr-todas').checked, u = $('tr-lista'), l = hallados.filter(function (h) { return todas || CERCA.test(sinTildes(h.p.ciu)); });
    u.textContent = '';
    $('tr-estado').textContent = (l.length ? plural(l.length, 'pedido', 'pedidos') + ' de los últimos 7 días y los que siguen abiertos. Marca los que van con nuestros repartidores.' : 'No hay pedidos nuevos por traer.') + (typeof extra === 'string' && extra ? ' ' + extra : '');
    l.forEach(function (h) {
      var li = el('li'), t = el('label', null, 'tilde'), c = el('input'), s = el('span', h.doc + ' · ' + h.p.c);
      c.type = 'checkbox'; c.checked = !!h.va;
      c.addEventListener('change', function () { h.va = c.checked; cuantosTraer(); });
      s.appendChild(el('small', [MARCAS[h.m], h.p.ciu || 'Sin ciudad', h.p.e.charAt(0) + h.p.e.slice(1).toLowerCase(), '$' + (Number(h.p.$) || 0).toLocaleString('es-VE')].join(' · ')));
      t.append(c, s); li.appendChild(t); u.appendChild(li);
    });
    cuantosTraer();
  }
  function elegidos() { return hallados.filter(function (h) { return h.va; }); }
  function cuantosTraer() { var n = elegidos().length; $('b-tr').disabled = !n; $('b-tr').textContent = n ? 'Traer ' + n : 'Traer'; }
  $('tr-todas').addEventListener('change', porTraer);
  $('b-tr').addEventListener('click', async function () {
    var l = elegidos().slice(0, 80), listos = [], b = this, van = 0;
    b.disabled = true;
    // De a tres a la vez: cada uno es una consulta a POS Gold.
    var cola = l.slice();
    await Promise.all([1, 2, 3].map(async function () {
      for (var h; (h = cola.shift());) {
        var d = {};
        try { d = await preguntar(h.m, { op: 'det', id: h.p.id, tp: h.p.tp, n: h.p.n }); } catch (e) { /* entra sin dirección y se completa a mano */ }
        listos.push({ marca: h.m, documento: h.doc, fecha: $('fecha').value, franja: 'morning', cliente: h.p.c || d.c || h.doc, telefono: d.tel || '', direccion: String(d.env || d.obs || d.ciu || h.p.ciu || '').slice(0, 400), notas: d.env && d.obs ? String(d.obs).slice(0, 500) : '', vehiculo: '' });
        b.textContent = 'Trayendo ' + (++van) + ' de ' + l.length + '…';
      }
    }));
    try {
      var r = await R.pedir('pedidos', { pedidos: listos });
      $('d-traer').close(); await traer();
      avisar(plural(r.nuevos, 'pedido traído', 'pedidos traídos') + '. Ubícalos en el mapa para poder repartirlos.');
    } catch (e) { falla(e); }
    cuantosTraer();
  });

  /* ---------- DI RUTA ---------- */
  // Los pedidos los trae el servidor; de quién es cada uno se busca aquí, por el nombre del cliente, en lo que ya leen los paneles.
  var V = null, elegidos2 = {}, puestos = [], nombres = {}, cuenta = null, gold = {}, goldFallo = [], goldYa = false, turnoDi = 0, tels = {}, buscandoTel = false;
  var TIPOS = { OPLC: 135, OPLY: 115, OPYP: 136, OPGR: 85 };
  function diCaracas(ms) { return new Date(ms).toLocaleDateString('en-CA', { timeZone: 'America/Caracas' }); }
  async function leerViajes(forzar) {
    var mio = ++turnoDi, r;
    var dias = $('di-dias').value;
    r = await R.pedir('diruta?desde=' + (dias === '' ? '2025-01-01' : masDias(hoy(), -Number(dias))) + (forzar ? '&forzar=1' : ''));
    if (mio !== turnoDi) return;
    if (!r.conectado) { V = null; $('di-estado').textContent = ''; $('di-lista').textContent = ''; $('di-lista').appendChild(el('li', 'Falta conectar DI RUTA. Hace falta un usuario administrador de LCDP para el sistema.', 'vacio')); return; }
    V = r.viajes; elegidos2 = r.elegidos; puestos = r.puestos; cuenta = r.cuenta; Object.keys(r.asesores).forEach(function (m) { nombres[m] = Object.assign({}, r.asesores[m], nombres[m]); }); pintarDiruta();
  }
  async function leerGold() {
    var tiene = Object.keys(PANELES).filter(function (m) { return localStorage.getItem(PANELES[m].llave); });
    goldYa = false; goldFallo = [];
    Object.keys(PANELES).forEach(function (m) { if (tiene.indexOf(m) < 0) goldFallo.push('Falta entrar a ' + MARCAS[m] + ' en Somos Aurita.'); });
    if (V) pintarDiruta();
    await Promise.all(tiene.map(async function (m) {
      try {
        // En Italiana «ver» solo trae lo que está en Despachos; «seg» trae todos los pedidos.
        var rs = await Promise.all((m === 'italiana' ? ['seg', 'ver'] : ['ver']).map(function (op) { return preguntar(m, { op: op }); })), ya = {}, l = [];
        rs.forEach(function (r) {
          if (r.asesores && JSON.stringify(nombres[m]) !== JSON.stringify(r.asesores)) { nombres[m] = r.asesores; var a = {}; a[m] = r.asesores; R.pedir('asesores', a).catch(function () { /* se guarda la próxima vez */ }); }
          if (r.aviso) goldFallo.push(MARCAS[m] + ': ' + r.aviso);
          r.ped.forEach(function (p) {
            var doc = String(p.d).toUpperCase().replace(/\s+/g, '').replace(/-0+(?=\d)/, '-');
            if (!ya[doc]) { ya[doc] = 1; l.push({ m: m, doc: doc, c: p.c, f: p.f, e: String(p.e || '').toUpperCase(), v: (r.asesores || {})[p.v] || p.v || '', nit: p.nit, tp: p.tp || TIPOS[doc.slice(0, 4)], n: p.n, id: p.id, $: p.$ }); }
          });
        });
        gold[m] = l;
      } catch (e) { goldFallo.push(e.message); }
    }));
    goldYa = true;
    if (V) { pintarDiruta(); telefonos(); }
  }
  function todosGold() { return [].concat(gold.aura || [], gold.italiana || []).map(function (p) { return Object.assign({ tel: tels[p.m + Cruce.clave(p)] }, p); }); }
  function cruce(v, l) { return Cruce.cruzar({ cliente: v.cliente, telefono: v.telefono, notas: v.notas, fin: v.entregado ? diCaracas(v.entregado) : '' }, l); }
  /** Solo para clientes de nombre parecido: se busca su teléfono en la ficha de POS Gold. */
  async function telefonos() {
    if (buscandoTel) return;
    buscandoTel = true;
    var l = todosGold(), cola = [], visto = {};
    V.forEach(function (v) { if (!elegidos2[v.id]) { var c = cruce(v, l); if (c.tipo === 'parecido') c.pedidos.forEach(function (p) { var k = p.m + Cruce.clave(p); if (tels[k] == null && !visto[k]) { visto[k] = 1; cola.push([k, p]); } }); } });
    cola = cola.slice(0, 24);
    try {
      await Promise.all([1, 2, 3].map(async function () {
        for (var x; (x = cola.shift());) {
          try {
            var p = x[1], d = p.nit ? {} : await preguntar(p.m, { op: 'det', id: p.id, tp: p.tp, n: p.n }), nit = p.nit || d.nit;
// La ficha del cliente solo la entrega el servidor de AURA; el POS Gold es el mismo para las dos marcas.
            var fi = nit ? await preguntar('aura', { a: 'cliente', nit: nit }) : {};
            tels[x[0]] = [d.tel, fi.c && fi.c.tel].filter(Boolean).join(' / ');
          } catch (e) { tels[x[0]] = ''; }
        }
      }));
    } finally { buscandoTel = false; }
    if (V) pintarDiruta();
  }
  function abrirDiruta(forzar) {
    $('di-estado').textContent = V ? '' : 'Leyendo DI RUTA…';
    return leerViajes(forzar).then(function () { if (V && !goldYa) return leerGold(); }).catch(function (e) { $('di-estado').textContent = ''; falla(e); });
  }
  function dolares(n) { return '$' + Number(n || 0).toLocaleString('es-VE', { maximumFractionDigits: 2 }); }
  function asesor(p) { return (nombres[p.m] || {})[p.v] || p.v || ''; }
  function abiertoAun(v) { return !/delivered|cancelled/.test(v.estado); }
  /** De quién es: { suyo } si ya se sabe; si no, lo que proponga el nombre del cliente. */
  function dueno(v, l) {
    var suyo = elegidos2[v.id] || puesto(v, l) || v.gold, x = suyo ? { tipo: 'uno', pedidos: suyo } : cruce(v, l);
    return { suyo: suyo, tipo: x.tipo, pedidos: x.pedidos };
  }
  /** Lo que alguien tiene que mirar. */
  function porRevisar(v) {
    var l = [];
    if (v.estado === 'delivered' && v.cobrar - v.cobrado > 1) l.push('Se entregó y en DI RUTA aparecen cobrados ' + dolares(v.cobrado) + ' de ' + dolares(v.cobrar) + '.');
    if (abiertoAun(v) && diCaracas(v.creado) < hoy()) l.push('Sigue sin entregar desde el ' + corta(diCaracas(v.creado)) + '.');
    if (!v.fecha) l.push('Todavía no llegó a Pedidos.');
    return l;
  }
  function rellenar(s, primero, l) {
    var antes = s.value;
    s.textContent = ''; s.appendChild(opcion('', primero));
    l.filter(function (x, i, a) { return x && a.indexOf(x) === i; }).sort().forEach(function (x) { s.appendChild(opcion(x, x)); });
    s.value = antes; if (s.selectedIndex < 0) s.value = '';
  }
  function pintarDiruta() {
    var u = $('di-lista'), l = todosGold(), c = $('di-cuenta'), t = $('di-totales');
    var todos = V.map(function (v) { return { v: v, de: dueno(v, l) }; });
    var bien = cuenta.alla === cuenta.aqui && !cuenta.error;
    c.className = bien ? '' : 'mal';
    c.textContent = (cuenta.alla === cuenta.aqui ? 'Los ' + cuenta.alla + ' pedidos de DI RUTA están en Aurita.' : 'En Aurita hay ' + cuenta.aqui + ' de los ' + cuenta.alla + ' pedidos de DI RUTA.') +
      (cuenta.error ? ' ' + cuenta.error : '') + (cuenta.cuando ? ' Revisado: ' + cuando(cuenta.cuando) + '.' : '');
    rellenar($('di-f-quien'), 'Todos los repartidores', V.map(function (v) { return v.repartidor; }));
    rellenar($('di-f-asesor'), 'Todos los asesores', todos.map(function (x) { return x.de.tipo === 'uno' ? asesor(x.de.pedidos[0]) : ''; }));
    var b = $('di-buscar').value.trim().toLowerCase(), e = $('di-f-estado').value, q = $('di-f-quien').value, m = $('di-f-marca').value, a = $('di-f-asesor').value;
    var ve = todos.filter(function (x) {
      var v = x.v, ps = x.de.tipo === 'uno' ? x.de.pedidos : [], marca = (ps[0] || {}).m || 'no';
      return (!e || (e === 'revisar' ? porRevisar(v).length : v.estado === e)) && (!q || v.repartidor === q) && (!m || marca === m) && (!a || ps.some(function (p) { return asesor(p) === a; })) &&
        (!b || [v.cliente, v.telefono, v.direccion].concat(ps.map(function (p) { return p.doc + ' ' + p.c; })).join(' ').toLowerCase().indexOf(b) >= 0);
    });
    var suma = function (k, f) { return ve.reduce(function (n, x) { return n + (!f || f(x.v) ? x.v[k] || 0 : 0); }, 0); }, vivos = function (v) { return v.estado !== 'cancelled'; };
    t.textContent = '';
    [[ve.length, ve.length === 1 ? 'pedido' : 'pedidos'], [ve.filter(function (x) { return abiertoAun(x.v); }).length, 'sin entregar'], [ve.filter(function (x) { return x.v.estado === 'delivered'; }).length, 'entregados'],
      [dolares(suma('cobrado')), 'cobrado de ' + dolares(suma('cobrar', vivos))], [dolares(suma('envio', vivos)), 'en envíos, ' + km(suma('km', vivos)) + ' km'], [ve.filter(function (x) { return porRevisar(x.v).length; }).length, 'por revisar']]
      .forEach(function (x) { var li = el('li'); li.append(el('b', x[0]), el('span', x[1], 'suave')); t.appendChild(li); });
    $('di-estado').textContent = !goldYa ? 'Buscando de quién es cada uno en POS Gold…' : todos.some(function (x) { return !x.de.suyo; }) ? goldFallo.join(' ') : '';
    u.textContent = '';
    if (!ve.length) u.appendChild(el('li', V.length ? 'Ninguno con esos filtros.' : 'No hay pedidos en DI RUTA en estos días.', 'vacio'));
    ve.forEach(function (x) { u.appendChild(viaje(x.v, l, x.de)); });
  }
  Object.keys(ESTADOS).forEach(function (k) { $('di-f-estado').appendChild(opcion(k, ESTADOS[k])); });
  ['di-buscar', 'di-f-estado', 'di-f-quien', 'di-f-marca', 'di-f-asesor'].forEach(function (id) { $(id).addEventListener('input', function () { if (V) pintarDiruta(); }); });
  function elegir(v, l) {
    return R.pedir('diruta-elegir', { viaje: v.id, pedidos: l }).then(function () { if (l.length) elegidos2[v.id] = l; else delete elegidos2[v.id]; v.gold = null; puestos = puestos.filter(function (p) { return p.viaje !== v.id; }); pintarDiruta(); }, falla);
  }
  function puesto(v, l) {
    var p = puestos.find(function (x) { return x.viaje === v.id; });
    return p && p.documento.split('+').map(function (doc) { return l.concat(v.gold || []).find(function (g) { return g.m === p.marca && g.doc === doc; }) || { m: p.marca, doc: doc, c: v.cliente, v: '' }; });
  }
  function viaje(v, l, x) {
    var li = el('li'), c = el('div', null, 'cabeza'), d = el('div'), suyo = x.suyo, uno = x.tipo === 'uno';
    var hora2 = v.entregado ? 'Entregado el ' + cuando(v.entregado) : v.recogido ? 'Salió el ' + cuando(v.recogido) : 'Creado el ' + cuando(v.creado);
    d.append(el('b', v.cliente || 'Sin nombre'), el('small', [ESTADOS[v.estado] || v.estado, v.repartidor || 'Sin repartidor', hora2].join(' · ')));
    c.append(d);
    if (suyo && (elegidos2[v.id] || cruce(v, l).tipo !== 'uno')) c.appendChild(boton('Cambiar', function () { con(this, null, function () { return elegir(v, []); }); }));
    if (v.fecha) c.appendChild(boton('Ver en el mapa', function () { $('fecha').value = v.fecha; abrir('asignar'); traer(); }));
    li.appendChild(c);
    var i2 = el('p', null, 'datos');
    [v.direccion, v.telefono, v.paquetes ? plural(v.paquetes, 'paquete', 'paquetes') + (v.kg ? ', ' + v.kg.toLocaleString('es-VE') + ' kg' : '') : '',
      v.envio ? 'Envío ' + dolares(v.envio) + (v.envioPagado ? ' pagado' : ' sin pagar') : '', v.cobrar ? 'Cobrado ' + dolares(v.cobrado) + ' de ' + dolares(v.cobrar) : 'Nada por cobrar', v.notas].filter(Boolean).forEach(function (t) { i2.appendChild(el('span', t)); });
    li.appendChild(i2);
    porRevisar(v).forEach(function (t) { li.appendChild(el('p', t, 'revisar')); });
    if (uno) x.pedidos.forEach(function (p) {
      var a = el('div', null, 'suyo');
      a.append(el('b', p.doc), el('span', [MARCAS[p.m], asesor(p) || 'Sin asesor', p.c].join(' · ')));
      li.appendChild(a);
    });
    else if (x.tipo === 'nada') li.appendChild(el('p', !goldYa ? 'Buscando…' : goldFallo.length ? 'No lo encuentro, pero no pude leer todo POS Gold.' : 'No aparece en POS Gold.', 'suave'));
    else {
      var f = el('form', null, 'cual'), b = el('button', 'Guardar', 'principal');
      f.appendChild(el('p', x.tipo === 'varios' ? 'Tiene ' + x.pedidos.length + ' pedidos. ¿Cuál salió?' : '¿Es alguno de estos clientes?'));
      var marcas = x.pedidos.slice().sort(function (p, q) { return p.f < q.f ? 1 : -1; }).slice(0, 12).map(function (p) {
        var t = el('label', null, 'tilde'), i = el('input'), s = el('span', p.doc + ' · ' + p.c);
        i.type = 'checkbox';
        s.appendChild(el('small', [MARCAS[p.m], p.v || 'Sin asesor', p.f ? corta(p.f) : '', p.e.charAt(0) + p.e.slice(1).toLowerCase(), p.$ ? '$' + Number(p.$).toLocaleString('es-VE') : ''].filter(Boolean).join(' · ')));
        i.addEventListener('change', function () { b.disabled = !marcas.some(function (y) { return y[0].checked; }); });
        t.append(i, s); f.appendChild(t);
        return [i, p];
      });
      b.disabled = true; f.appendChild(b);
      f.addEventListener('submit', function (ev) { ev.preventDefault(); con(b, null, function () { return elegir(v, marcas.filter(function (y) { return y[0].checked; }).map(function (y) { return { m: y[1].m, doc: y[1].doc, c: y[1].c, v: y[1].v, f: y[1].f }; })); }); });
      li.appendChild(f);
    }
    return li;
  }
  $('di-dias').addEventListener('change', function () { abrirDiruta().then(function () { if (V && goldYa) telefonos(); }); });
  $('b-diruta').addEventListener('click', function () { con(this, 'Actualizando…', function () { goldYa = false; return abrirDiruta(true); }); });
  // Los estados cambian durante el día. No se toca si hay algo marcado sin guardar.
  setInterval(function () { if (D && V && goldYa && vista === 'diruta' && !document.hidden && !$('app').hidden && !document.querySelector('dialog[open], .cual input:checked')) leerViajes().catch(function () { /* se intenta en el próximo minuto */ }); }, 60000);

  /* ---------- kilómetros ---------- */
  $('mes').addEventListener('change', mes);
  async function mes() {
    var m = $('mes').value;
    if (!m) return;
    try { var r = await R.pedir('mes?mes=' + m); } catch (e) { return falla(e); }
    var rs = D.repartidores.filter(function (x) { return x.activo || r.rutas.some(function (y) { return y.repartidor === x.id; }); });
    function suma(id) { return r.rutas.reduce(function (a, x) { return a + (x.repartidor === id ? x.km : 0); }, 0); }
    $('totales').textContent = '';
    rs.forEach(function (x) {
      var c = r.cuenta.find(function (y) { return y.repartidor === x.id; }) || { pedidos: 0, entregados: 0 };
      var li = el('li'), q = el('div', null, 'quien'), p = el('i', null, 'punto'), k = el('span', km(suma(x.id)), 'km');
      p.style.background = color(x.id); q.append(p, x.nombre, el('small', VAN[x.vehiculo])); k.appendChild(el('small', ' km'));
      li.append(q, k, el('span', c.entregados + ' entregados de ' + c.pedidos, 'suave'));
      $('totales').appendChild(li);
    });
    var v = rs.map(function (x) { return suma(x.id); }), mayor = Math.max.apply(null, v.concat(0)), caja = $('dias');
    $('separa-mes').textContent = mayor ? 'Entre el que más y el que menos recorre hay ' + km(separa(v)) + ' km, un ' + Math.round(separa(v) / mayor * 100) + ' %.' : '';
    caja.textContent = '';
    if (!r.rutas.length) { caja.appendChild(el('p', 'Todavía no hay rutas este mes.', 'vacio')); return; }
    var t = el('table'), h = el('tr'), tb = el('tbody'), th = el('thead');
    ['Día'].concat(rs.map(function (x) { return x.nombre; }), 'Diferencia').forEach(function (x) { h.appendChild(el('th', x)); });
    th.appendChild(h); t.append(th, tb);
    r.rutas.map(function (x) { return x.fecha; }).filter(function (x, i, a) { return a.indexOf(x) === i; }).forEach(function (f) {
      var tr = el('tr'), ks = rs.map(function (x) { var y = r.rutas.find(function (z) { return z.fecha === f && z.repartidor === x.id; }); return y ? y.km : null; });
      tr.appendChild(el('td', corta(f)));
      ks.forEach(function (k) { tr.appendChild(el('td', k == null ? '—' : km(k))); });
      ks = ks.filter(function (k) { return k != null; });
      tr.appendChild(el('td', ks.length > 1 ? km(separa(ks)) : '—'));
      tb.appendChild(tr);
    });
    caja.appendChild(t);
  }

  /* ---------- comentarios ---------- */
  /** Cualquier foto del teléfono pasa a JPEG de 1600 px: pesa poco y no lleva la ubicación donde se tomó. */
  async function aJpeg(archivo) {
    var im;
    try { im = await createImageBitmap(archivo); } catch (e) { throw new Error('No pude abrir «' + archivo.name + '». Usa una foto JPG o PNG.'); }
    var f = Math.min(1, 1600 / Math.max(im.width, im.height)), c = el('canvas');
    c.width = Math.round(im.width * f); c.height = Math.round(im.height * f);
    var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); im.close();
    for (var q = .82, u; q > .3; q -= .15) { u = c.toDataURL('image/jpeg', q); if (u.length < 1900000) break; }
    return u;
  }
  function formulario(caja, pedido, alEnviar) {
    var f = el('form', null, 'escribir'), t = el('textarea'), a = el('input'), m = el('div', null, 'miniaturas'), p = el('div', null, 'fila'), b = el('button', 'Publicar', 'principal'), e = el('p', null, 'error'), fotos = [];
    t.rows = 3; t.maxLength = 2000; t.placeholder = 'Escribe una nota o comentario'; t.setAttribute('aria-label', 'Comentario');
    a.type = 'file'; a.accept = 'image/*'; a.multiple = true; a.hidden = true; e.setAttribute('role', 'alert');
    function pintarFotos() { m.textContent = ''; fotos.forEach(function (u, i) { var q = boton('', function () { fotos.splice(i, 1); pintarFotos(); }, 'quitar'), im = el('img'); im.src = u; im.alt = ''; q.setAttribute('aria-label', 'Quitar foto ' + (i + 1)); q.appendChild(im); m.appendChild(q); }); }
    async function sumar(l) {
      e.textContent = '';
      for (var x of Array.from(l)) { if (fotos.length >= 4) { e.textContent = 'Máximo 4 fotos por comentario.'; break; } try { fotos.push(await aJpeg(x)); } catch (y) { e.textContent = y.message; } }
      a.value = ''; pintarFotos();
    }
    a.addEventListener('change', function () { sumar(a.files); });
    t.addEventListener('paste', function (ev) { var l = Array.from(ev.clipboardData.files).filter(function (x) { return /^image\//.test(x.type); }); if (l.length) { ev.preventDefault(); sumar(l); } });
    p.append(boton('Adjuntar foto', function () { a.click(); }, 'plano'), b);
    f.append(t, m, a, e, p);
    f.addEventListener('submit', function (ev) {
      ev.preventDefault(); e.textContent = '';
      con(b, 'Publicando…', async function () {
        await R.pedir('comentar', { pedido: pedido, texto: t.value, fotos: fotos.map(function (u) { return u.split(',')[1]; }) });
        t.value = ''; fotos = []; pintarFotos(); await alEnviar();
      }).catch(function (x) { if (x.estado === 401) falla(x); else e.textContent = x.message; });
    });
    caja.textContent = ''; caja.appendChild(f);
  }
  var urls = {};
  function foto(id) { return urls[id] || (urls[id] = R.pedir('foto?id=' + id, null, true).then(function (b) { return URL.createObjectURL(b); }).catch(function (e) { delete urls[id]; throw e; })); }
  function comentario(c, alBorrar, conPedido) {
    var li = el('li'), q = el('div', null, 'fila'), s = el('span'), m = el('div', null, 'miniaturas');
    s.append(el('b', c.nombre), ' ', el('small', cuando(c.cuando) + (conPedido && c.pedido ? ' · ' + (c.documento || c.cliente) : '')));
    q.appendChild(s);
    if (c.mio || D.yo.jefe) q.appendChild(boton('Borrar', function () { if (window.confirm('¿Borrar este comentario?')) R.pedir('borrar-comentario', { id: c.id }).then(alBorrar, falla); }));
    li.appendChild(q);
    if (c.texto) li.appendChild(el('p', c.texto));
    c.fotos.forEach(function (id, i) {
      var im = el('img'), b = boton('', function () { foto(id).then(function (u) { $('d-foto').querySelector('img').src = u; $('d-foto').showModal(); }, falla); });
      im.alt = 'Foto ' + (i + 1) + ' de ' + c.nombre; b.appendChild(im); m.appendChild(b);
      foto(id).then(function (u) { im.src = u; }, function () { im.alt = 'No cargó'; });
    });
    li.appendChild(m);
    return li;
  }
  async function muro() {
    if (!$('escribir').children.length) formulario($('escribir'), null, muro);
    try { var l = (await R.pedir('comentarios')).comentarios; } catch (e) { return falla(e); }
    D.nuevos = 0; $('muro').textContent = '';
    if (!l.length) $('muro').appendChild(el('li', 'Aquí aparecerán las notas y fotos que deje el equipo.', 'vacio'));
    l.forEach(function (c) { $('muro').appendChild(comentario(c, muro, true)); });
  }
  function abrirHilo(p) {
    async function ver() {
      try { var l = (await R.pedir('comentarios?pedido=' + p.id)).comentarios; } catch (e) { return falla(e); }
      $('hilo').textContent = '';
      l.forEach(function (c) { $('hilo').appendChild(comentario(c, ver)); });
    }
    $('t-hilo').textContent = seNombra(p); $('hilo').textContent = '';
    formulario($('escribir-hilo'), p.id, ver);
    $('d-hilo').showModal(); ver();
  }
  $('d-hilo').addEventListener('close', function () { if (D) traer(); });

  /* ---------- equipo ---------- */
  function equipo() {
    var u = $('l-repartidores');
    u.textContent = '';
    D.repartidores.forEach(function (r) {
      var li = el('li'), s = el('span'), tope = [r.kg != null && 'hasta ' + r.kg.toLocaleString('es-VE') + ' kg', r.paquetes != null && 'hasta ' + plural(r.paquetes, 'paquete', 'paquetes')].filter(Boolean).join(' y ');
      s.append(el('b', r.nombre), el('small', VAN[r.vehiculo] + (tope ? ', ' + tope + ' por pedido' : ', sin tope') + (r.activo ? '' : '. No recibe pedidos')));
      li.append(s, boton('Editar', function () { abrirRepartidor(r); }));
      u.appendChild(li);
    });
    u = $('l-personas'); u.textContent = '';
    D.personas.forEach(function (p) {
      var li = el('li'), s = el('span'), a = el('span');
      s.append(el('b', p.nombre), el('small', p.dispositivos ? 'Entró en ' + plural(p.dispositivos, 'dispositivo', 'dispositivos') : 'Todavía no abre su enlace'));
      a.append(boton('Enlace nuevo', function () { R.pedir('enlace', { usuario: p.usuario }).then(function (r) { mostrarEnlace(p.nombre, r.enlace); }, falla); }),
        boton('Quitar', function () { if (window.confirm('¿Quitarle el acceso a ' + p.nombre + '? Sus comentarios se quedan.')) hacer('quitar', { usuario: p.usuario }); }));
      li.append(s, a); u.appendChild(li);
    });
    $('bodega').textContent = D.bodega.nombre;
  }
  function mostrarEnlace(nombre, enlace) {
    var c = $('enlace'), i = el('input');
    c.hidden = false; c.textContent = '';
    i.readOnly = true; i.value = enlace; i.setAttribute('aria-label', 'Enlace de ' + nombre);
    c.append(el('span', 'Mándale este enlace a ' + nombre + '. Sirve una sola vez y vence en 2 días.'), i, boton('Copiar enlace', function () { var b = this; navigator.clipboard.writeText(enlace).then(function () { b.textContent = 'Copiado'; }, function () { i.select(); }); }, 'plano'));
  }
  $('f-acceso').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var n = $('a-nombre').value.trim();
    con(ev.target.querySelector('button'), null, async function () { var r = await hacer('acceso', { nombre: n }); if (r) { $('a-nombre').value = ''; mostrarEnlace(n, r.enlace); } });
  });
  var suyo = null;
  function abrirRepartidor(r) {
    suyo = r;
    $('t-repartidor').textContent = r ? r.nombre : 'Nuevo repartidor';
    $('r-nombre').value = r ? r.nombre : ''; $('r-vehiculo').value = r ? r.vehiculo : 'moto'; $('r-activo').checked = !r || !!r.activo;
    ['kg', 'paquetes'].forEach(function (k) { $('r-' + k).value = r && r[k] != null ? r[k] : ''; });
    $('f-repartidor').querySelector('.error').textContent = '';
    $('d-repartidor').showModal();
  }
  $('b-repartidor').addEventListener('click', function () { abrirRepartidor(null); });
  enviar($('f-repartidor'), async function () {
    await R.pedir('repartidor', { id: suyo && suyo.id, nombre: $('r-nombre').value, vehiculo: $('r-vehiculo').value, kg: $('r-kg').value, paquetes: $('r-paquetes').value, activo: $('r-activo').checked });
    $('d-repartidor').close();
    return traer();
  });
  $('b-bodega').addEventListener('click', function () { ubicar(D.bodega, function (x) { hacer('bodega', { nombre: x.nombre, lat: x.lat, lng: x.lng, desde: hoy() }); }, true); });

  /* ---------- arranque ---------- */
  if (invitacion) puerta();
  else if (R.abierta()) empezar();
  else R.conConciliacion().then(empezar, puerta);
})();
