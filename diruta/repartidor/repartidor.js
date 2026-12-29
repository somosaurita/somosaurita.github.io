// La pantalla del repartidor. Pide la ubicación del teléfono y la manda solo mientras lleva pedidos.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); }, R = window.DiRuta, el = R.el, api = R.cliente('diruta_repartidor_llave'), pedir = api.pedir;
  var QUIERE = 'diruta_ubicacion', D = null, estado = localStorage.getItem(QUIERE) === '1' ? 'buscando' : 'no', vigila = null, aqui = null, ultima = 0, mandada = null, mandando = false, sinRed = false, sinGps = false, pantalla = null;

  var relojAviso;
  function avisar(t) { $('aviso').textContent = t; $('aviso').hidden = false; clearTimeout(relojAviso); relojAviso = setTimeout(function () { $('aviso').hidden = true; }, 4500); }
  function saludo(titulo, texto, alEntrar) {
    $('todo').hidden = true; $('hola').hidden = false; $('h-titulo').textContent = titulo; $('h-texto').textContent = texto;
    $('h-boton').hidden = !alEntrar; $('h-boton').onclick = alEntrar;
  }

  /* ---------- la ubicación del teléfono ---------- */
  function encender() {
    if (R.COMO) return avisar('Aquí solo estás mirando.');
    if (!navigator.geolocation) { estado = 'negada'; return pintarU(); }
    localStorage.setItem(QUIERE, '1'); if (estado !== 'si') estado = 'buscando';
    if (vigila !== null) navigator.geolocation.clearWatch(vigila);
    vigila = navigator.geolocation.watchPosition(function (p) {
      aqui = { lat: p.coords.latitude, lng: p.coords.longitude, precision: p.coords.accuracy }; sinGps = false;
      if (estado !== 'si') { estado = 'si'; pintar(); }
      mandar(); dibujar();
    }, function (e) {
      if (e.code === 1) { detener(); estado = 'negada'; pintar(); } else { sinGps = true; pintarU(); }
    }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
    despierta(); pintarU();
  }
  function detener() { if (vigila !== null) navigator.geolocation.clearWatch(vigila); vigila = null; aqui = null; mandada = null; if (pantalla) { pantalla.release().catch(function () {}); pantalla = null; } }
  // Con la pantalla apagada el teléfono deja de dar la ubicación: se le pide que no se apague sola.
  async function despierta() { try { if (navigator.wakeLock && vigila !== null && !document.hidden && (!pantalla || pantalla.released)) pantalla = await navigator.wakeLock.request('screen'); } catch (e) { /* no lo permite: se le avisa en el texto */ } }
  // Cada 5 segundos si se mueve, cada 20 si está quieto.
  async function mandar() {
    if (!aqui || mandando || vigila === null) return;
    var quieto = mandada && Math.abs(mandada.lat - aqui.lat) < 0.00008 && Math.abs(mandada.lng - aqui.lng) < 0.00008;
    if (Date.now() - ultima < (quieto ? 20000 : 5000)) return;
    mandando = true; ultima = Date.now(); var esta = aqui;
    try {
      var r = await pedir('posicion', esta); mandada = esta; sinRed = false;
      if (r.parar) { detener(); estado = 'no'; await traer(); }
    } catch (e) { if (e.estado === 401) afuera(); else sinRed = true; }
    mandando = false; pintarU();
  }
  setInterval(mandar, 3000);

  function pintarU() {
    if (!D) return;
    var u = $('u'), hay = D.pedidos.length > 0, si = estado === 'si';
    u.hidden = !hay; u.className = si ? 'si' : D.pedida ? 'pide' : '';
    var t = {
      no: [D.pedida ? 'Te piden encender la ubicación' : 'Enciende tu ubicación', 'DI RUTA ve por dónde vas solo mientras lleves pedidos. Se apaga sola cuando entregas el último.', 'Encender ubicación'],
      buscando: ['Buscando tu ubicación…', sinGps ? 'No la encuentro. Revisa que la ubicación del teléfono esté encendida y sal a un sitio abierto.' : 'Si el teléfono te pregunta, toca «Permitir».', 'Probar otra vez'],
      negada: ['El teléfono no dejó usar la ubicación', /iPhone|iPad/.test(navigator.userAgent) ? 'Abre Ajustes, Privacidad, Localización, Safari y elige «Al usar la app». Después vuelve aquí.' : 'Toca el icono que está al lado de la dirección de esta página, entra en Permisos y permite la Ubicación. Revisa también que esté encendida en el teléfono.', 'Probar otra vez'],
      si: [sinRed ? 'Sin internet ahora' : 'Ubicación encendida', sinRed ? 'Se manda sola cuando vuelva la señal.' : 'Deja esta pantalla abierta.', 'Apagar']
    }[estado];
    ['titulo', 'texto', 'boton'].forEach(function (k, i) { if ($('u-' + k).textContent !== t[i]) $('u-' + k).textContent = t[i]; });
  }
  $('u-boton').onclick = async function () {
    if (estado !== 'si') return encender();
    detener(); estado = 'no'; localStorage.removeItem(QUIERE); pintar();
    try { await pedir('apagar', {}); } catch (e) { avisar(e.message); }
  };
  document.addEventListener('visibilitychange', function () { if (document.hidden) return; if (vigila !== null) encender(); if (D) traer(); });

  /* ---------- pedidos ---------- */
  async function traer() {
    if (!localStorage.getItem(api.LLAVE)) return afuera();
    try { D = await pedir('mis'); } catch (e) {
      if (e.estado === 401) return afuera();
      if (!D) saludo('No se pudo abrir', e.message); else sinRed = true;
      return;
    }
    if (!D.pedidos.length && vigila !== null) { detener(); estado = 'no'; }
    // Ya la había encendido antes en este teléfono: con pedidos nuevos vuelve sola.
    if (!R.COMO && D.pedidos.length && vigila === null && localStorage.getItem(QUIERE) === '1' && estado !== 'negada') encender();
    pintar();
    if (!conAvisos) { conAvisos = true; R.avisos(api, $('activar'), $('sin-avisos'), 'Activa los avisos y te suena cuando te asignen un pedido, aunque tengas esto cerrado.'); }
  }
  setInterval(function () { if (!document.hidden && localStorage.getItem(api.LLAVE) && D) traer(); }, 12000);
  function afuera() {
    if (R.COMO) return saludo('DI RUTA', 'Abre DI RUTA una vez y vuelve a «Ver como…».');
    detener(); D = null; localStorage.removeItem(api.LLAVE); saludo('DI RUTA', 'Este teléfono no tiene acceso. Pide tu enlace a quien te asigna los pedidos.'); }

  var firma = '', conAvisos = false;
  function pintar() {
    if (!D) return;
    $('hola').hidden = true; $('todo').hidden = false;
    $('nombre').textContent = 'Hola, ' + D.nombre;
    $('cuenta').textContent = D.entregados === 1 ? '1 entregado hoy' : D.entregados + ' entregados hoy';
    pintarU();
    var f = JSON.stringify([D.pedidos, estado === 'si', estado === 'negada']);
    if (f !== firma) { firma = f; $('lista').replaceChildren.apply($('lista'), D.pedidos.length ? D.pedidos.map(tarjeta) : [vacia()]); }
    dibujar();
  }
  function vacia() { var v = el('div', 'papel vacio'); v.append(el('h2', '', 'No tienes pedidos ahora'), el('p', '', 'Cuando te asignen uno, aparece aquí solo.')); return v; }
  // Los pasos de DI RUTA: voy a recogerlo, ya lo recogí, ya lo entregué.
  function tarjeta(p) {
    var a = el('article', 'papel'), e = R.estado(p), va = e === 'en_camino', l = el('div', 'linea'), c = el('div', 'acciones'), s = el('div', 'sitio'), i = el('i'), d = el('dl');
    l.append(el('h2', '', va ? p.para : p.comercio), el('span', 'e ' + e, { asignado: 'Asignado', por_recoger: 'Recogiendo', en_camino: 'En camino' }[e]));
    i.append(R.icono(va ? 'sitio' : 'tienda')); s.append(i, d);
    (va ? [['Entrega', p.para_dir], ['Indicaciones', p.nota], ['Horario', R.HORA[p.para_horario]], ['Viene de', p.comercio]] : [['Recolección', p.de_dir], ['Indicaciones', p.de_nota], ['Entrega el paquete', p.de_contacto], ['Horario', R.HORA[p.de_horario]], ['Después va a', p.para + '. ' + p.para_dir]]).concat([['Paquetes', p.paquetes > 1 || p.peso ? p.paquetes + (p.peso ? ' · ' + p.peso.toLocaleString('es-VE') + ' kg' : '') : '']]).forEach(function (x) { if (!x[1]) return; var q = el('div'); q.append(el('dt', '', x[0]), el('dd', '', x[1])); d.append(q); });
    a.append(l, s);
    var n = R.whatsapp(va ? p.telefono : p.de_tel), lat = va ? p.para_lat : p.de_lat, lng = va ? p.para_lng : p.de_lng;
    function enlace(t, h) { var x = el('a', 'b', t); x.href = h; if (/^http/.test(h)) { x.target = '_blank'; x.rel = 'noopener'; } c.append(x); }
    if (n) enlace('Llamar', 'tel:+' + n);
    if (n && va) enlace('Avisarle', 'https://wa.me/' + n + '?text=' + encodeURIComponent(R.aviso(p)));
    // Abre la aplicación de Google Maps con la ruta. Es gratis y no usa clave. Sin punto marcado, busca la dirección escrita.
    enlace('Ir con Google Maps', 'https://www.google.com/maps/dir/?api=1&dir_action=navigate&destination=' + encodeURIComponent(lat != null ? lat + ',' + lng : (va ? p.para_dir : p.de_dir) + ', Venezuela'));
    if (c.children.length) a.append(c);
    if (p.cobrar) a.append(el('p', 'cobra', 'Cobra ' + R.dinero(p.cobrar) + ' al entregar'));
    var b = el('button', 'pri', va ? 'Entregar' : e === 'asignado' ? 'Voy a recogerlo' : 'Ya lo recogí');
    b.onclick = async function () {
      if (va) return R.entrega(p, async function (x) { await pedir('paso', x); avisar('Entregado. ¡Bien hecho!'); traer(); });
      // Primero la ubicación. Si el teléfono no la deja usar, el pedido no se queda parado.
      if (estado !== 'si' && estado !== 'negada' && !sinGps) { encender(); avisar('Primero enciende tu ubicación.'); scrollTo({ top: 0, behavior: 'smooth' }); return; }
      b.disabled = true;
      try { await pedir('paso', { pedido: p.id, paso: e === 'asignado' ? 'voy' : 'recogido' }); avisar(e === 'asignado' ? 'Listo, vas a recogerlo.' : 'Recogido. Vas en camino.'); } catch (x) { avisar(x.message); }
      b.disabled = false; traer();
    };
    a.append(b);
    return a;
  }

  /* ---------- su mapa: así no tiene que salirse de esta pantalla ---------- */
  var mapa, capa, yo, encuadre = '';
  function dibujar() {
    if (!window.L || !D) return;
    var l = [];
    D.pedidos.forEach(function (p) { var va = p.estado === 'en_camino', lat = va ? p.para_lat : p.de_lat; if (lat != null) l.push([lat, va ? p.para_lng : p.de_lng, va, va ? p.para : p.comercio]); });
    $('mapa').hidden = !l.length && !(aqui && D.pedidos.length); if ($('mapa').hidden) return;
    if (!mapa) { mapa = R.mapa('mapa'); capa = L.layerGroup().addTo(mapa); }
    capa.clearLayers();
    l.forEach(function (x) { L.marker([x[0], x[1]], { icon: R.alfiler(x[2] ? 'B' : 'A', x[2] ? 'b' : ''), title: x[3] }).addTo(capa); });
    if (aqui) { if (!yo) yo = L.marker([aqui.lat, aqui.lng], { icon: R.moto(true), zIndexOffset: 1000, title: 'Tú' }).addTo(mapa); yo.setLatLng([aqui.lat, aqui.lng]); } else if (yo) { yo.remove(); yo = null; }
    var todos = l.map(function (x) { return [x[0], x[1]]; }); if (aqui) todos.push([aqui.lat, aqui.lng]);
    var f = JSON.stringify([l, !!aqui]);
    if (f !== encuadre) { encuadre = f; mapa.invalidateSize(); mapa.fitBounds(todos, { padding: [40, 40], maxZoom: 16 }); }
  }

  /* ---------- abrir ---------- */
  var codigo = (/#entrar=([0-9a-f]{64})$/.exec(location.hash) || [])[1];
  if (codigo) {
    pedir('invitacion', { codigo: codigo }).then(function (r) {
      saludo('Hola, ' + r.nombre, 'Este teléfono quedará para tus pedidos de DI RUTA. Al llevar uno te vamos a pedir que enciendas tu ubicación. ' + R.avisoIphone, async function () {
        this.disabled = true;
        try { var x = await pedir('aceptar', { codigo: codigo }); localStorage.setItem(api.LLAVE, x.llave); history.replaceState(null, '', location.pathname); await traer(); } catch (e) { avisar(e.message); }
        $('h-boton').disabled = false;
      });
    }).catch(function (e) { history.replaceState(null, '', location.pathname); if (localStorage.getItem(api.LLAVE)) traer(); else saludo('DI RUTA', e.message); });
  } else traer();
})();
