(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); }, R = window.DiRuta, el = R.el, api = R.cliente('aurita_diruta_llave');
  var NOMBRE = { sin_asignar: 'Sin asignar', por_recoger: 'Por recoger', en_camino: 'En camino', entregado: 'Entregado', cancelado: 'Cancelado' };
  var D = null, dia = '', filtro = '', elegido = 0, detalle = null, vista = 'pedidos', desfase = 0;

  /* ---------- entrar: con la sesión que ya tiene abierta, sin claves ---------- */
  async function entrar() {
    var C = window.Conciliacion, c = localStorage.getItem(C.LLAVE), r;
    try { if (c) r = await api.pedir('entrar', { conciliacion: c }); } catch (e) { if (e.estado !== 401) throw e; }
    if (!r) { await C.sola(); r = await api.pedir('entrar', { conciliacion: localStorage.getItem(C.LLAVE) }); }
    localStorage.setItem(api.LLAVE, r.llave);
  }
  async function pedir(ruta, cuerpo) {
    if (!localStorage.getItem(api.LLAVE)) await entrar();
    try { return await api.pedir(ruta, cuerpo); } catch (e) {
      if (e.estado !== 401) throw e;
      localStorage.removeItem(api.LLAVE); await entrar();
      return api.pedir(ruta, cuerpo);
    }
  }
  var relojAviso;
  function avisar(t) { $('aviso').textContent = t; $('aviso').hidden = false; clearTimeout(relojAviso); relojAviso = setTimeout(function () { $('aviso').hidden = true; }, 4500); }
  async function con(b, hacer) { b.disabled = true; try { await hacer(); } catch (e) { avisar(e.message); } b.disabled = false; }
  function seguro(texto, boton) {
    var d = $('d-seguro'); $('s-texto').textContent = texto; d.querySelector('.pri').textContent = boton; d.returnValue = ''; d.showModal();
    return new Promise(function (si) { d.addEventListener('close', function () { si(d.returnValue === 'si'); }, { once: true }); });
  }

  /* ---------- traer ---------- */
  var turno = 0;
  async function traer() {
    var t = ++turno;
    try {
      var d = await pedir('datos' + (dia ? '?dia=' + dia : ''));
      if (t !== turno) return;
      D = d; desfase = d.ahora - Date.now(); $('falla').hidden = true;
      if (!$('dia').value) $('dia').value = d.dia;
      $('dia').max = d.hoy;
      if (!D.pedidos.some(function (p) { return p.id === elegido; })) { elegido = 0; document.body.classList.remove('abierta'); }
      if (!elegido && D.pedidos.length && !matchMedia('(max-width:860px)').matches) elegido = (D.pedidos.filter(function (p) { return p.estado === 'en_camino'; })[0] || D.pedidos[0]).id;
      pintar();
      await traerDetalle();
    } catch (e) {
      if (t !== turno) return;
      if (D) return e.red ? null : avisar(e.message);
      $('falla').textContent = e.message || 'Abre DI RUTA desde Somos Aurita.'; $('falla').hidden = false;
    }
  }
  async function traerDetalle() {
    var id = elegido; if (!id) return;
    var x = await pedir('pedido?id=' + id);
    if (id !== elegido) return;
    detalle = Object.assign({ id: id }, x); pintarFicha();
  }
  // El mapa se mueve solo: pregunta cada 5 segundos con la pantalla a la vista.
  setInterval(function () { if (!document.hidden && document.documentElement.clientWidth && vista !== 'avance' && D) traer(); }, 5000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && D) traer(); });

  /* ---------- lista ---------- */
  function rep(id) { return D.repartidores.filter(function (r) { return r.id === id; })[0]; }
  function pintar() {
    ['pedidos', 'gente', 'avance'].forEach(function (v) { $('v-' + v).hidden = v !== vista || (v !== 'avance' && !D); });
    document.querySelectorAll('[data-ver]').forEach(function (b) { b.setAttribute('aria-current', b.dataset.ver === vista); });
    $('dia').hidden = $('nuevo').hidden = vista !== 'pedidos';
    if (vista === 'avance') return pintarAvance();
    if (!D) return;
    if (vista === 'gente') return pintarGente();
    var chips = [['', 'Todos']].concat(Object.keys(NOMBRE).map(function (k) { return [k, k === 'entregado' ? 'Entregados' : k === 'cancelado' ? 'Cancelados' : NOMBRE[k]]; })).map(function (c) {
      return c.concat(D.pedidos.filter(function (p) { return !c[0] || p.estado === c[0]; }).length);
    }).filter(function (c) { return !c[0] || c[2] || c[0] === filtro; });
    cambiar($('chips'), JSON.stringify([chips, filtro]), function () {
      return chips.map(function (c) { var b = el('button', '', c[1] + ' ' + c[2]); b.setAttribute('aria-pressed', c[0] === filtro); b.onclick = function () { filtro = c[0]; pintar(); }; return b; });
    });
    var l = D.pedidos.filter(function (p) { return !filtro || p.estado === filtro; });
    cambiar($('lista'), JSON.stringify([l, elegido, D.dia]), function () {
      if (!l.length) {
        var v = el('div', 'vacio'); v.append(el('h2', '', D.dia === D.hoy ? 'Todavía no hay pedidos hoy' : 'Ese día no hubo pedidos'), el('p', '', D.dia === D.hoy ? 'Crea el primero y asígnaselo a un repartidor para verlo en el mapa.' : 'Elige otro día arriba.'));
        if (D.dia === D.hoy) { var b = el('button', 'pri', '+ Nuevo pedido'); b.onclick = function () { abrirPedido(); }; v.append(b); }
        return [v];
      }
      return l.map(function (p) {
        var b = el('button', 'fila'), t = el('div'), r = rep(p.repartidor);
        t.append(el('b', '', p.para), el('span', 'suave', p.comercio + (r ? ' · ' + r.nombre : '') + (p.dia !== D.dia ? ' · de otro día' : '')));
        b.append(t, el('span', 'e ' + p.estado, NOMBRE[p.estado]));
        b.setAttribute('aria-current', p.id === elegido);
        b.onclick = function () { elegido = p.id; detalle = null; document.body.classList.add('abierta'); pintar(); traerDetalle().catch(function (e) { avisar(e.message); }); };
        return b;
      });
    });
    pintarFicha();
  }
  // Solo se vuelve a dibujar lo que cambió, para no quitarle el foco a quien está trabajando.
  function cambiar(caja, firma, hacer) { if (caja.__firma === firma) return; caja.__firma = firma; caja.replaceChildren.apply(caja, hacer()); }

  /* ---------- ficha ---------- */
  var mapa, capa, moto, encuadre = '', movio = false;
  function abiertoP(p) { return p.estado !== 'entregado' && p.estado !== 'cancelado'; }
  function hace(t) { var s = Math.max(0, Math.round((Date.now() + desfase - t) / 1000)); return s < 60 ? 'hace ' + s + ' s' : s < 3600 ? 'hace ' + Math.round(s / 60) + ' min' : 'a las ' + R.hora(t); }
  function vivo(r) { return !!r && r.compartiendo && Date.now() + desfase - r.cuando < 60000; }
  function ubicacion(r) {
    if (!r) return ['Sin repartidor todavía', ''];
    if (!r.entro) return [r.nombre + ' aún no abrió su enlace', 'Enviarle su enlace'];
    if (vivo(r)) return ['En vivo, ' + hace(r.cuando), ''];
    if (r.compartiendo) return ['Sin señal. Última vez ' + hace(r.cuando), 'Pedirle que la encienda'];
    return [r.nombre + ' tiene la ubicación apagada', 'Pedirle que la encienda'];
  }
  function pintarFicha() {
    var p = D.pedidos.filter(function (x) { return x.id === elegido; })[0], f = $('ficha');
    f.hidden = !p; if (!p) return;
    var r = rep(p.repartidor), abierto = abiertoP(p);
    $('f-titulo').textContent = p.para;
    $('f-estado').textContent = NOMBRE[p.estado]; $('f-estado').className = 'e ' + p.estado;
    $('f-resumen').textContent = ['Pedido ' + p.id, p.km != null && (p.km_aprox ? 'cerca de ' : '') + p.km.toLocaleString('es-VE') + ' km', p.precio != null && 'envío ' + R.dinero(p.precio), p.cobrar && 'cobra ' + R.dinero(p.cobrar)].filter(Boolean).join(' · ');
    var u = ubicacion(r); $('ubi').hidden = !abierto; $('ubi').className = vivo(r) ? 'vivo' : '';
    $('u-texto').replaceChildren(el('span', 'punto'), u[0]);
    $('u-boton').hidden = !u[1]; $('u-boton').textContent = u[1];
    $('u-boton').onclick = function () { con(this, function () { return r.entro ? pedirUbicacion(r) : enlace(r); }); };
    cambiar($('f-datos'), JSON.stringify(p), function () {
      return [['Se recoge en', p.comercio + '. ' + p.de_dir], ['Se entrega en', p.para_dir], p.telefono && ['Teléfono', p.telefono], p.nota && ['Indicaciones', p.nota]].filter(Boolean).map(function (x) { var d = el('div'); d.append(el('b', '', x[0]), x[1]); return d; });
    });
    $('f-asignar').hidden = !abierto;
    var activos = D.repartidores.filter(function (x) { return x.activo; });
    cambiar($('f-rep'), JSON.stringify([p.id, p.repartidor, activos.map(function (x) { return [x.id, x.nombre]; })]), function () {
      return [new Option(activos.length ? 'Sin asignar' : 'Agrega primero un repartidor', '')].concat(activos.map(function (x) { return new Option(x.nombre, x.id, false, x.id === p.repartidor); }));
    });
    cambiar($('f-acciones'), p.id + p.estado + p.telefono, function () {
      if (!abierto) return [];
      var l = [], b;
      function boton(t, clase, al) { b = el('button', clase, t); b.onclick = function () { con(this, al); }; l.push(b); }
      if (p.estado === 'por_recoger') boton('Marcar recogido', '', function () { return paso(p, 'recogido'); });
      if (p.estado === 'en_camino') boton('Marcar entregado', '', async function () { if (await seguro('¿Ya se entregó el pedido de ' + p.para + '?', 'Sí, entregado')) await paso(p, 'entregado'); });
      boton('Corregir', '', async function () { abrirPedido(p); });
      boton('Cancelar pedido', 'plano', async function () { if (!await seguro('¿Cancelar el pedido de ' + p.para + '?', 'Sí, cancelar')) return; await pedir('cancelar', { pedido: p.id }); await traer(); });
      return l;
    });
    if (detalle && detalle.id === p.id) cambiar($('historia'), JSON.stringify(detalle.historia), function () {
      return detalle.historia.map(function (h) { var li = el('li'); li.append(el('span', '', h.que.charAt(0).toUpperCase() + h.que.slice(1)), el('span', 'suave', R.hora(h.cuando))); return li; });
    }); else cambiar($('historia'), '', function () { return []; });
    dibujar(p, r, abierto);
  }
  async function paso(p, cual) { await pedir('paso', { pedido: p.id, paso: cual }); await traer(); }
  $('f-rep').addEventListener('change', function () {
    var v = this.value, id = elegido, s = this;
    con(s, async function () { try { await pedir('asignar', { pedido: id, repartidor: v ? Number(v) : null }); } finally { s.__firma = ''; await traer(); } });
  });
  $('volver').onclick = function () { document.body.classList.remove('abierta'); };

  function dibujar(p, r, abierto) {
    if (!window.L || !$('mapa').offsetWidth) return;
    if (!mapa) { mapa = R.mapa('mapa'); capa = L.layerGroup().addTo(mapa); mapa.on('dragstart', function () { movio = true; }); }
    capa.clearLayers();
    var todos = [], donde = abierto && r && r.lat != null && r.cuando && Date.now() + desfase - r.cuando < 3600000 ? [r.lat, r.lng] : null;
    if (detalle && detalle.id === p.id && detalle.rastro.length > 1) L.polyline(detalle.rastro, { color: '#d98f68', weight: 6, opacity: .9 }).addTo(capa);
    if (p.de_lat != null) { todos.push([p.de_lat, p.de_lng]); L.marker(todos[todos.length - 1], { icon: R.alfiler('A'), title: 'Se recoge en ' + p.comercio }).addTo(capa); }
    if (p.para_lat != null) { todos.push([p.para_lat, p.para_lng]); L.marker(todos[todos.length - 1], { icon: R.alfiler('B', 'b'), title: 'Se entrega a ' + p.para }).addTo(capa); }
    if (moto && !donde) { moto.remove(); moto = null; }
    if (donde) {
      todos.push(donde);
      if (!moto) moto = L.marker(donde, { zIndexOffset: 1000 }).addTo(mapa);
      if (moto.__viva !== vivo(r) || !moto.options.icon.options.html) { moto.__viva = vivo(r); moto.setIcon(R.moto(moto.__viva)); }
      moto.setLatLng(donde); moto.options.title = r.nombre;
    }
    // Encuadra al abrir el pedido y cuando aparece la moto. Después la sigue solo si se sale, y nunca si alguien movió el mapa.
    var f = p.id + '|' + !!donde + '|' + [p.de_lat, p.para_lat], nuevo = f !== encuadre;
    if (nuevo) { encuadre = f; movio = false; mapa.invalidateSize(); }
    if (todos.length && (nuevo || (!movio && donde && !mapa.getBounds().contains(donde)))) mapa.fitBounds(todos, { padding: [44, 44], maxZoom: 16, animate: !nuevo });
  }
  // Al acercar, la moto no debe patinar.
  document.addEventListener('wheel', function () { movio = true; }, { passive: true });

  async function pedirUbicacion(r) {
    await pedir('pedir-ubicacion', { repartidor: r.id });
    var n = R.whatsapp(r.telefono);
    avisar('Le va a salir el aviso en su pantalla de DI RUTA.' + (n ? '' : ' Agrega su teléfono para escribirle también por WhatsApp.'));
    if (n) window.open('https://wa.me/' + n + '?text=' + encodeURIComponent('Hola, ' + r.nombre + '. Abre DI RUTA y enciende tu ubicación para seguir el pedido: ' + new URL('repartidor/', location.href.split(/[?#]/)[0]).href), '_blank', 'noopener');
  }

  /* ---------- nuevo pedido y corregir ---------- */
  var editando = null, puntos = {}, marca = '';
  function pintarPuntos() {
    ['de', 'para'].forEach(function (k) {
      document.querySelector('[data-punto=' + k + ']').textContent = puntos[k] ? 'Marcado en el mapa' : 'Sin marcar: no saldrá en el mapa';
      document.querySelector('[data-ubicar=' + k + ']').textContent = puntos[k] ? 'Cambiar punto' : 'Marcar en el mapa';
    });
  }
  function abrirPedido(p) {
    var f = $('f-pedido'); f.reset(); f.querySelector('.error').textContent = '';
    editando = p || null; marca = crypto.randomUUID();
    puntos = { de: p && p.de_lat != null ? { lat: p.de_lat, lng: p.de_lng } : null, para: p && p.para_lat != null ? { lat: p.para_lat, lng: p.para_lng } : null };
    $('p-titulo').textContent = p ? 'Corregir pedido ' + p.id : 'Nuevo pedido';
    if (p) ['comercio', 'de_dir', 'para', 'telefono', 'para_dir', 'nota', 'precio', 'cobrar'].forEach(function (k) { f.elements[k].value = p[k] == null ? '' : typeof p[k] === 'number' ? String(p[k]).replace('.', ',') : p[k]; });
    var vistos = {}; D.pedidos.forEach(function (x) { vistos[x.comercio] = 1; });
    $('comercios').replaceChildren.apply($('comercios'), Object.keys(vistos).map(function (c) { return new Option(c, c); }));
    pintarPuntos(); $('d-pedido').showModal();
  }
  $('nuevo').onclick = function () { if (D) abrirPedido(); };
  // Un comercio que ya mandó antes: se pone solo su dirección y su punto.
  $('f-pedido').elements.comercio.addEventListener('change', function () {
    var c = this.value.trim().toLowerCase(), f = this.form, x = D.pedidos.filter(function (p) { return p.comercio.toLowerCase() === c; })[0];
    if (!x || f.elements.de_dir.value) return;
    f.elements.de_dir.value = x.de_dir; if (x.de_lat != null) puntos.de = { lat: x.de_lat, lng: x.de_lng }; pintarPuntos();
  });
  // «1.250,50», «1250.50» y «1250» valen lo mismo que se escribió.
  function numero(t) { t = t.replace(/[\s$]/g, ''); if (!t) return null; if (/,/.test(t)) t = t.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, ''); return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN; }
  $('f-pedido').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var f = this, b = f.querySelector('.pri'), e = f.elements, err = f.querySelector('.error'), c = { marca: marca, de_punto: puntos.de, para_punto: puntos.para, precio: numero(e.precio.value), cobrar: numero(e.cobrar.value) };
    if (editando) c.id = editando.id;
    ['comercio', 'de_dir', 'para', 'telefono', 'para_dir', 'nota'].forEach(function (k) { c[k] = e[k].value; });
    if (isNaN(c.precio) || isNaN(c.cobrar)) { err.textContent = 'Revisa los montos: solo números.'; return; }
    b.disabled = true; err.textContent = '';
    try { var r = await pedir('pedido', c); $('d-pedido').close(); elegido = r.id; detalle = null; filtro = ''; if (dia && !editando) { dia = ''; $('dia').value = ''; } avisar(editando ? 'Pedido corregido.' : 'Pedido creado. Ahora elige el repartidor.'); await traer(); if (matchMedia('(max-width:860px)').matches) { document.body.classList.add('abierta'); pintar(); } } catch (x) { err.textContent = x.message; }
    b.disabled = false;
  });
  document.querySelectorAll('[data-cerrar]').forEach(function (b) { b.onclick = function () { this.closest('dialog').close(); }; });

  /* ---------- marcar un punto ---------- */
  var mMapa, mAlf, cual, mPunto;
  function marcar(lat, lng, zoom) {
    mPunto = { lat: lat, lng: lng }; $('m-usar').disabled = false;
    if (mAlf) mAlf.setLatLng([lat, lng]); else mAlf = L.marker([lat, lng], { draggable: true, icon: R.alfiler(cual === 'de' ? 'A' : 'B', cual === 'de' ? '' : 'b') }).addTo(mMapa).on('dragend', function () { var x = mAlf.getLatLng(); mPunto = { lat: x.lat, lng: x.lng }; });
    if (zoom) mMapa.setView([lat, lng], zoom);
  }
  document.querySelectorAll('[data-ubicar]').forEach(function (b) {
    b.onclick = function () {
      if (!window.L) return avisar('El mapa no cargó. Recarga la página.');
      cual = b.dataset.ubicar; mPunto = null; $('m-usar').disabled = true; $('m-buscar').value = '';
      $('m-titulo').textContent = cual === 'de' ? '¿Dónde se recoge?' : '¿Dónde se entrega?';
      $('m-aviso').textContent = 'Toca el mapa para marcar el sitio exacto.';
      $('d-mapa').showModal();
      if (!mMapa) { mMapa = R.mapa('m-mapa'); mMapa.on('click', function (x) { marcar(x.latlng.lat, x.latlng.lng); }); }
      mMapa.invalidateSize(); if (mAlf) { mAlf.remove(); mAlf = null; }
      if (puntos[cual]) marcar(puntos[cual].lat, puntos[cual].lng, 16); else mMapa.setView([10.4806, -66.9036], 12);
    };
  });
  $('f-mapa').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var t = $('m-buscar').value.trim(), x = t; if (!t) return;
    try { x = decodeURIComponent(t); } catch (e) { /* se usa como vino */ }
    var m = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(x) || /(-?\d{1,2}\.\d{3,})\s*,\s*\+?(-?\d{1,3}\.\d{3,})/.exec(x);
    if (m) { marcar(Number(m[1]), Number(m[2]), 17); $('m-aviso').textContent = 'Punto encontrado. Puedes arrastrarlo para afinarlo.'; return; }
    if (/^https?:/.test(t)) { $('m-aviso').textContent = 'Ese enlace corto no trae el punto. Ábrelo, copia los números (10.48, -66.90) y pégalos aquí.'; return; }
    con(ev.submitter || this.querySelector('button'), async function () {
      try {
        var r = await fetch('https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ q: t, format: 'json', limit: 1, countrycodes: 've', viewbox: '-67.3,10.75,-66.3,10.2', 'accept-language': 'es' })).then(function (y) { return y.json(); });
        if (!r.length) { $('m-aviso').textContent = 'No lo encontré. Prueba solo con la zona o la avenida, y toca el punto en el mapa.'; return; }
        marcar(Number(r[0].lat), Number(r[0].lon), 16); $('m-aviso').textContent = r[0].display_name + '. Arrastra el punto hasta el sitio exacto.';
      } catch (e) { $('m-aviso').textContent = 'El buscador no respondió. Toca el punto en el mapa.'; }
    });
  });
  $('m-usar').onclick = function () { puntos[cual] = mPunto; pintarPuntos(); $('d-mapa').close(); };

  /* ---------- repartidores ---------- */
  var editaRep = null;
  function pintarGente() {
    var l = D.repartidores.filter(function (r) { return r.activo; });
    cambiar($('gente'), JSON.stringify([l.map(function (r) { return [r.id, r.nombre, r.telefono, r.entro, ubicacion(r)[0], vivo(r)]; }), D.pedidos.map(function (p) { return [p.repartidor, p.estado]; })]), function () {
      if (!l.length) { var v = el('div', 'papel vacio'); v.append(el('h2', '', 'Agrega a tu primer repartidor'), el('p', '', 'Le envías su enlace, lo abre en su teléfono y ya puede recibir pedidos.')); return [v]; }
      return l.map(function (r) {
        var a = el('article', 'papel' + (vivo(r) ? ' vivo' : '')), n = D.pedidos.filter(function (p) { return p.repartidor === r.id && abiertoP(p); }).length, t = el('p', 'suave'), c = el('div', 'acciones');
        t.append(el('span', 'punto'), r.entro && !n && !vivo(r) ? 'Sin pedidos ahora' : ubicacion(r)[0]);
        a.append(el('h3', '', r.nombre), el('p', 'suave', (r.telefono || 'Sin teléfono') + ' · ' + (n === 1 ? '1 pedido' : n + ' pedidos')), t, c);
        [[r.entro ? 'Cambiar de teléfono' : 'Enviarle su enlace', r.entro ? '' : 'pri', function () { return enlace(r); }], ['Corregir', '', async function () { abrirRep(r); }],
          ['Quitar', 'plano', async function () { if (!await seguro('¿Quitar a ' + r.nombre + '? Su teléfono queda afuera al momento.', 'Sí, quitar')) return; await pedir('quitar', { id: r.id }); await traer(); }]].forEach(function (x) { var b = el('button', x[1], x[0]); b.onclick = function () { con(this, x[2]); }; c.append(b); });
        return a;
      });
    });
  }
  function abrirRep(r) {
    var f = $('f-rep-form'); editaRep = r || null; f.reset(); f.querySelector('.error').textContent = '';
    $('r-titulo').textContent = r ? 'Corregir a ' + r.nombre : 'Nuevo repartidor';
    if (r) { f.elements.nombre.value = r.nombre; f.elements.telefono.value = r.telefono; }
    $('d-rep').showModal();
  }
  $('b-rep').onclick = function () { abrirRep(); };
  $('f-rep-form').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var f = this, b = f.querySelector('.pri'), v = { nombre: f.elements.nombre.value.trim(), telefono: f.elements.telefono.value.trim() }, nuevo = !editaRep;
    if (editaRep) v.id = editaRep.id;
    b.disabled = true;
    try { var r = await pedir('repartidor', v); $('d-rep').close(); await traer(); if (nuevo) await enlace(Object.assign(v, { id: r.id })); } catch (e) { f.querySelector('.error').textContent = e.message; if (!$('d-rep').open) avisar(e.message); }
    b.disabled = false;
  });
  async function enlace(r) {
    if (r.entro && !await seguro('¿Darle un enlace nuevo a ' + r.nombre + '? Cuando lo abra, su teléfono anterior queda afuera.', 'Sí, darle otro')) return;
    var x = await pedir('enlace', { id: r.id }), n = R.whatsapp(r.telefono);
    $('e-titulo').textContent = 'Enlace de ' + r.nombre; $('e-enlace').value = x.enlace;
    $('e-wa').href = 'https://wa.me/' + n + '?text=' + encodeURIComponent('Hola, ' + r.nombre + '. Este es tu enlace de DI RUTA. Ábrelo en tu teléfono: ' + x.enlace);
    $('d-enlace').showModal();
  }
  $('e-copiar').onclick = async function () { try { await navigator.clipboard.writeText($('e-enlace').value); avisar('Enlace copiado.'); } catch (e) { $('e-enlace').select(); } };

  function pintarAvance() {
    var P = window.DIRUTA;
    $('a-titulo').textContent = P.filter(function (x) { return x[2]; }).length + ' de ' + P.length + ' partes listas';
    cambiar($('partes'), 'x', function () { return P.map(function (x) { var li = el('li'), d = el('div'); d.append(el('b', '', x[0]), el('span', '', x[1])); li.append(d, el('span', 'e' + (x[2] ? ' sin_asignar' : ''), x[2] ? 'Lista' : 'Por hacer')); return li; }); });
  }
  document.querySelectorAll('[data-ver]').forEach(function (b) { b.onclick = function () { vista = b.dataset.ver; pintar(); }; });
  $('dia').addEventListener('change', function () { dia = this.value && this.value !== D.hoy ? this.value : ''; elegido = 0; filtro = ''; traer(); });
  pintar(); traer();
})();
