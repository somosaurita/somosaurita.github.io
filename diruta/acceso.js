// Lo que comparten las pantallas de DI RUTA: la del panel, la del repartidor y la del cliente.
window.DiRuta = (function () {
  'use strict';
  var base = document.currentScript.src.replace(/[^/]*$/, '');
  var servidor = fetch(base + 'config.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (c) { return c.servidor; }).catch(function () { return ''; });
  // «Ver como…» de Somos Aurita: el jefe mira la pantalla de esa persona con su propia llave. El servidor solo le deja leer.
  var COMO = (/[?&]como=(\d+)/.exec(location.search) || [])[1] || '';
  function conComo(ruta) { return COMO && ruta !== 'entrar' ? ruta + (ruta.indexOf('?') < 0 ? '?' : '&') + 'como=' + COMO : ruta; }
  function cliente(LLAVE) {
    if (COMO) LLAVE = 'aurita_diruta_llave';
    async function pedir(ruta, cuerpo) {
      ruta = conComo(ruta);
      var s = await servidor, llave = localStorage.getItem(LLAVE), r, d;
      if (!s) throw new Error('DI RUTA todavía no está encendida.');
      try {
        r = await fetch(s + '/api/' + ruta, { method: cuerpo ? 'POST' : 'GET', headers: Object.assign({ 'content-type': 'application/json' }, llave ? { authorization: 'Bearer ' + llave } : {}), body: cuerpo && JSON.stringify(cuerpo) });
        d = await r.json();
      } catch (e) { throw Object.assign(new Error('Sin conexión. Intenta de nuevo.'), { red: true }); }
      if (!r.ok) throw Object.assign(new Error(d.error || 'Algo falló. Intenta de nuevo.'), { estado: r.status });
      return d;
    }
    // Un archivo de un chat: viene como tal, no como datos.
    async function bajar(ruta) {
      var r = await fetch(await servidor + '/api/' + conComo(ruta), { headers: { authorization: 'Bearer ' + localStorage.getItem(LLAVE) } });
      if (!r.ok) throw new Error((await r.json().catch(function () { return {}; })).error || 'No se pudo abrir el archivo.');
      return r.blob();
    }
    return { LLAVE: LLAVE, pedir: pedir, bajar: bajar };
  }
  function el(t, clase, texto) { var n = document.createElement(t); if (clase) n.className = clase; if (texto != null) n.textContent = texto; return n; }
  // Iconos de trazo, los mismos que usa el panel de DI RUTA (Lucide).
  var TRAZO = {
    caja: 'M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16ZM3.3 7l8.7 5 8.7-5M12 22V12',
    persona: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M16 11l2 2 4-4', moto: 'M5 14a3 3 0 1 0 0 6 3 3 0 0 0 0-6M19 14a3 3 0 1 0 0 6 3 3 0 0 0 0-6M8 17h5l3-6h-5l-3 3H4M13 6h3l3 8',
    camion: 'M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2M15 18H9M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.48-4.35A1 1 0 0 0 17.52 8H14M7 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4M17 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4',
    listo: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M9 12l2 2 4-4', tienda: 'M4 10v10a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V10M3 9l2-6h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0M9 21v-6h6v6',
    sitio: 'M20 10c0 5-8 12-8 12s-8-7-8-12a8 8 0 0 1 16 0M12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6'
  };
  function icono(n) { var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': true }).forEach(function (x) { s.setAttribute(x[0], x[1]); }); p.setAttribute('d', TRAZO[n]); s.append(p); return s; }
  function dinero(n) { return 'USD ' + Number(n).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  // La foto se achica en el teléfono: pesa poco y sale aunque haya mala señal.
  async function achicar(archivo) {
    var b = await createImageBitmap(archivo), k = Math.min(1, 1000 / Math.max(b.width, b.height)), c = el('canvas');
    c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); b.close();
    return c.toDataURL('image/jpeg', .7);
  }
  /** Cerrar una entrega: cómo pagó, foto y quién recibió. guardar(datos) la manda; si falla, no se pierde lo escrito. */
  function entrega(p, guardar) {
    var d = el('dialog'), f = el('form'), b = el('button', 'pri'), err = el('p', 'error'), foto = '', c = {};
    d.setAttribute('aria-label', 'Entregar'); err.setAttribute('role', 'alert');
    f.append(el('h2', '', 'Entregar a ' + p.para));
    if (p.cobrar) {
      var g = el('fieldset'), m = el('div', 'modos'); g.append(el('legend', '', '¿Cómo pagó los ' + dinero(p.cobrar) + '?'), m);
      [['efectivo', 'Efectivo'], ['pago_movil', 'Pago Móvil'], ['no_pago', 'No pagó']].forEach(function (x) { var l = el('label'), i = el('input'); i.type = 'radio'; i.name = 'pago'; i.value = x[0]; i.required = true; i.onchange = function () { ref.hidden = x[0] !== 'pago_movil'; }; l.append(i, el('span', '', x[1])); m.append(l); });
      var ref = el('label', '', 'Referencia del Pago Móvil'); c.ref = el('input', 'campo'); c.ref.inputMode = 'numeric'; c.ref.maxLength = 30; ref.append(c.ref); ref.hidden = true; g.append(ref); f.append(g);
    }
    var t = el('label', 'tomar'), i = el('input'), dice = el('span', '', 'Tomar foto de la entrega'); i.type = 'file'; i.accept = 'image/*'; i.setAttribute('capture', 'environment'); t.append(dice, i);
    i.onchange = async function () {
      if (!i.files[0]) return;
      try { var u = await achicar(i.files[0]), v = el('img'); v.src = u; v.alt = 'Foto de la entrega. Toca para cambiarla.'; foto = u.split(',')[1]; t.querySelectorAll('img,span').forEach(function (x) { x.remove(); }); t.prepend(v); err.textContent = ''; } catch (e) { err.textContent = 'No pude leer esa foto. Toma otra.'; }
      b.textContent = foto ? 'Ya lo entregué' : 'Entregar sin foto';
    };
    var q = el('label', '', 'Quién lo recibió (opcional)'); c.rec = el('input', 'campo'); c.rec.maxLength = 80; c.rec.autocomplete = 'off'; q.append(c.rec);
    b.textContent = 'Entregar sin foto'; var no = el('button', '', 'Todavía no'), a = el('div', 'acciones'); no.type = 'button'; no.onclick = function () { d.close(); }; a.append(b, no);
    f.append(t, q, err, a); d.append(f); document.body.append(d); d.addEventListener('close', function () { d.remove(); }); d.showModal();
    f.onsubmit = async function (ev) {
      ev.preventDefault(); b.disabled = true; err.textContent = '';
      var r = f.querySelector('[name=pago]:checked');
      try { await guardar({ pedido: p.id, paso: 'entregado', pago: r ? r.value : undefined, referencia: c.ref ? c.ref.value : '', recibe: c.rec.value, foto: foto }); d.close(); } catch (e) { err.textContent = e.message; b.disabled = false; }
    };
  }
  /** En qué va, como lo cuenta el panel de DI RUTA. «Asignado» es por_recoger antes de que el repartidor salga. */
  function estado(p) { return p.estado === 'por_recoger' && !p.voy ? 'asignado' : p.estado; }
  function pasos(p) {
    var n = { sin_asignar: 1, asignado: 2, por_recoger: 3, en_camino: 4, entregado: 5 }[estado(p)] || 0, o = el('ol', 'pasos');
    [['caja', 'Recibido'], ['persona', 'Asignado'], ['tienda', 'Recogiendo'], ['camion', 'En camino'], ['listo', 'Entregado']].forEach(function (x, k) { var l = el('li', k < n ? 'ya' : ''), i = el('i'); i.append(icono(x[0])); l.append(i, el('span', '', x[1])); if (k === n - 1) l.setAttribute('aria-current', 'step'); o.append(l); });
    return o;
  }
  /* ---------- avisos al teléfono, aunque DI RUTA esté cerrada ---------- */
  var IPHONE = /iPhone|iPad/.test(navigator.userAgent), SUELTA = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  var PUEDE = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  /** Pone en «caja» la invitación a activarlos y en «pie» el botón para quitarlos. «para» dice de qué se entera esa persona. */
  function avisos(api, caja, pie, para) {
    if (COMO) return;
    var NO = api.LLAVE + '_sin_avisos', activos = false, nota = '';
    function registro() { return navigator.serviceWorker.register(base + 'sw.js').then(function (r) { return r.active ? r : new Promise(function (ok) { var w = r.installing || r.waiting; w.addEventListener('statechange', function () { if (w.state === 'activated') ok(r); }); }); }); }
    async function suscribir() {
      var x = await api.pedir('avisos'), r = await registro(), s = await r.pushManager.getSubscription();
      if (!s) s = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(atob(x.llave.replace(/-/g, '+').replace(/_/g, '/')), function (c) { return c.charCodeAt(0); }) });
      var k = s.toJSON().keys || {};
      await api.pedir('avisos', { punto: s.endpoint, llave: k.p256dh, auth: k.auth });
      localStorage.removeItem(NO); activos = true;
    }
    async function activar(b) {
      b.disabled = true; nota = '';
      try { if (await Notification.requestPermission() === 'granted') await suscribir(); } catch (e) { nota = e.message && e.estado ? e.message : 'No se pudieron activar. Revisa el internet y prueba otra vez.'; }
      pintar();
    }
    async function quitar() {
      try { var r = await registro(), s = await r.pushManager.getSubscription(); if (s) await api.pedir('quitar-avisos', { punto: s.endpoint }); localStorage.setItem(NO, '1'); activos = false; } catch (e) { nota = e.message; }
      pintar();
    }
    function pintar() {
      var t = !PUEDE ? (IPHONE && !SUELTA ? 'En el iPhone, los avisos llegan solo desde el ícono. En Safari toca Compartir, «Agregar a inicio» y abre DI RUTA desde ahí. Si te pide acceso, pide un enlace nuevo y ábrelo antes de agregarlo.' : 'Este navegador no puede recibir avisos. Abre DI RUTA en Chrome.')
        : Notification.permission === 'denied' ? 'Los avisos están bloqueados en este equipo. Toca el icono que está al lado de la dirección, entra en Permisos y permite las notificaciones.' : para;
      caja.hidden = activos; caja.replaceChildren(el('p', '', nota || t));
      if (PUEDE && Notification.permission !== 'denied') { var b = el('button', 'pri', 'Activar avisos'); b.type = 'button'; b.onclick = function () { activar(b); }; caja.append(b); }
      pie.hidden = !activos; pie.onclick = quitar; pie.textContent = 'Quitar los avisos de este equipo';
    }
    // Si ya dio permiso y no los quitó, vuelven solos.
    if (PUEDE && Notification.permission === 'granted' && !localStorage.getItem(NO)) suscribir().catch(function (e) { console.warn(e); }).then(pintar); else pintar();
  }

  /* ---------- mapas: Google cuando hay clave, y si no el gratis ---------- */
  var CARACAS = [10.4806, -66.9036], cargando = null, conGoogle = [];
  function guion(src, firma) { return new Promise(function (ok, no) { var s = el('script'); s.src = src; if (firma) { s.integrity = firma; s.crossOrigin = ''; } s.onload = ok; s.onerror = function () { no(new Error('No cargó el mapa de Google.')); }; document.head.append(s); }); }
  // El servidor da la clave y cuenta el uso. Vacía: no hay, o ya se gastó lo gratis del mes.
  async function clave(que) {
    try { var r = await fetch(await servidor + '/api/mapas', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ que: que }) }); return r.ok ? (await r.json()).clave : ''; } catch (e) { return ''; }
  }
  function cargarGoogle(k) {
    return cargando = cargando || new Promise(function (ok, no) {
      // Google avisa así cuando rechaza la clave, a veces con el mapa ya puesto.
      window.gm_authFailure = function () { cargando = Promise.reject(new Error('Google no aceptó la clave.')); cargando.catch(function () { }); no(new Error('Google no aceptó la clave.')); conGoogle.splice(0).forEach(function (x) { x[1].remove(); gratis(x[0]); }); };
      window.__googleListo = ok; setTimeout(function () { no(new Error('Google tardó demasiado.')); }, 12000);
      guion('https://maps.googleapis.com/maps/api/js?' + new URLSearchParams({ key: k, v: 'weekly', loading: 'async', language: 'es', region: 'VE', callback: '__googleListo' })).catch(no);
    });
  }
  function gratis(m) {
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).on('tileerror', function (e) {
      // Si el servicio de mapas no responde, cada cuadro se pide una vez al de respaldo.
      if (!e.tile.__otro) { e.tile.__otro = true; e.tile.src = e.tile.src.replace('tile.openstreetmap.org', 'tile.openstreetmap.de'); }
    }).addTo(m);
  }
  function mapa(id) {
    var m = L.map(id, { maxZoom: 19 }).setView(CARACAS, 12);
    clave('mapa').then(async function (k) {
      if (!k) return gratis(m);
      await cargarGoogle(k); await google.maps.importLibrary('maps');
      if (!L.gridLayer.googleMutant) await guion('https://unpkg.com/leaflet.gridlayer.googlemutant@0.15.0/dist/Leaflet.GoogleMutant.js', 'sha256-UkYyo89eACSvR8mu794nHSpV9alIWSm1rDV/YfFQO3E=');
      conGoogle.push([m, L.gridLayer.googleMutant({ type: 'roadmap', maxZoom: 19 }).addTo(m)]);
    }).catch(function (e) { console.warn(e); gratis(m); });
    return m;
  }

  /* ---------- buscar zonas escribiendo ---------- */
  var sesion = null;
  // Google cobra por búsqueda completa: todas las letras hasta elegir van con la misma ficha.
  function nuevaSesion() { return clave('busca').then(async function (k) { if (!k) return null; await cargarGoogle(k); var p = await google.maps.importLibrary('places'); return { p: p, ficha: new p.AutocompleteSessionToken() }; }).catch(function (e) { console.warn(e); return null; }); }
  async function deGoogle(g, t) {
    var r = await g.p.AutocompleteSuggestion.fetchAutocompleteSuggestions({ input: t, sessionToken: g.ficha, includedRegionCodes: ['ve'], language: 'es', region: 've', locationBias: { center: { lat: CARACAS[0], lng: CARACAS[1] }, radius: 50000 } });
    return r.suggestions.filter(function (x) { return x.placePrediction; }).map(function (x) {
      var q = x.placePrediction;
      return { titulo: String(q.mainText || q.text), detalle: String(q.secondaryText || '').replace(/,? ?Venezuela$/, ''), punto: async function () { sesion = null; var l = q.toPlace(); await l.fetchFields({ fields: ['location'] }); return { lat: l.location.lat(), lng: l.location.lng() }; } };
    });
  }
  function nombrar(p) {
    var titulo = p.name || [p.street, p.housenumber].filter(Boolean).join(' ') || p.district || p.city || '', l = [];
    [p.name && p.street, p.district, p.city, p.county, p.state].forEach(function (x) { if (x && x !== titulo && l.indexOf(x) < 0) l.push(x); });
    return { titulo: titulo, detalle: l.slice(0, 3).join(', ') };
  }
  async function deGratis(t) {
    var r = await fetch('https://photon.komoot.io/api/?' + new URLSearchParams({ q: t, lat: CARACAS[0], lon: CARACAS[1], limit: 12, bbox: '-73.4,0.6,-59.8,12.3' }));
    if (!r.ok) throw new Error('El buscador no respondió.');
    var ya = {};
    return (await r.json()).features.filter(function (x) { return x.properties.countrycode === 'VE'; }).map(function (x) {
      var c = x.geometry.coordinates; return Object.assign(nombrar(x.properties), { punto: async function () { return { lat: c[1], lng: c[0] }; } });
    }).filter(function (x) { var k = x.titulo.toLowerCase(); if (!k || ya[k + x.detalle.split(', ')[0]]) return false; return ya[k + x.detalle.split(', ')[0]] = true; }).slice(0, 6);
  }
  /** Las zonas, calles y sitios que coinciden con lo escrito. */
  async function lugares(t) {
    sesion = sesion || nuevaSesion(); var g = await sesion;
    if (g) try { return { de: 'Google Maps', lista: await deGoogle(g, t) }; } catch (e) { console.warn(e); }
    return { de: '© OpenStreetMap', lista: await deGratis(t) };
  }
  /** Cómo se llama el sitio que se tocó en el mapa. */
  async function cercaDe(lat, lng) {
    var x = (await fetch('https://photon.komoot.io/reverse?' + new URLSearchParams({ lat: lat, lon: lng, limit: 1 })).then(function (r) { return r.json(); })).features[0];
    if (!x) return ''; var n = nombrar(x.properties); return [n.titulo, n.detalle].filter(Boolean).join(', ');
  }
  var cuantas = 0;
  /** Debajo del campo salen las zonas mientras se escribe. alElegir recibe el texto y el punto. */
  function sugerir(campo, debajoDe, alElegir) {
    var ul = el('ul', 'zonas'), id = 'zonas-' + ++cuantas, turno = 0, reloj, l = [], va = -1;
    ul.id = id; ul.hidden = true; ul.setAttribute('role', 'listbox'); ul.setAttribute('aria-label', 'Zonas'); debajoDe.after(ul);
    campo.setAttribute('role', 'combobox'); campo.setAttribute('aria-autocomplete', 'list'); campo.setAttribute('aria-controls', id); campo.setAttribute('aria-expanded', 'false');
    function cerrar() { turno++; clearTimeout(reloj); ul.hidden = true; va = -1; campo.setAttribute('aria-expanded', 'false'); campo.removeAttribute('aria-activedescendant'); }
    function marcar(n) { va = n; [].forEach.call(ul.querySelectorAll('[role=option]'), function (x, i) { x.setAttribute('aria-selected', i === n); if (i === n) { campo.setAttribute('aria-activedescendant', x.id); x.scrollIntoView({ block: 'nearest' }); } }); }
    async function elegir(x) { cerrar(); try { var p = await x.punto(); alElegir({ titulo: x.titulo, texto: [x.titulo, x.detalle].filter(Boolean).join(', '), lat: p.lat, lng: p.lng }); } catch (e) { console.warn(e); alElegir({ titulo: x.titulo, texto: [x.titulo, x.detalle].filter(Boolean).join(', '), lat: null }); } }
    campo.addEventListener('input', function () {
      var t = campo.value.trim(); cerrar();
      if (t.length < 3 || /^https?:|^-?\d+\.\d+\s*,/.test(t)) return;
      var este = turno;
      reloj = setTimeout(async function () {
        var r; try { r = await lugares(t); } catch (e) { return; }
        if (este !== turno || document.activeElement !== campo) return;
        l = r.lista; ul.replaceChildren(); if (!l.length) return;
        l.forEach(function (x, i) { var li = el('li'); li.id = id + '-' + i; li.setAttribute('role', 'option'); li.setAttribute('aria-selected', 'false'); li.append(el('b', '', x.titulo), el('span', '', x.detalle)); li.onclick = function () { elegir(x); }; ul.append(li); });
        var de = el('li', 'de', r.de); de.setAttribute('role', 'presentation'); de.setAttribute('translate', 'no'); ul.append(de);
        ul.hidden = false; campo.setAttribute('aria-expanded', 'true');
      }, 300);
    });
    // Tocar una zona no le quita el foco al campo: si no, la lista se cerraría antes de elegir.
    ul.addEventListener('mousedown', function (e) { e.preventDefault(); });
    campo.addEventListener('blur', cerrar);
    campo.addEventListener('keydown', function (e) {
      if (ul.hidden) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); marcar((va + (e.key === 'ArrowDown' ? 1 : va < 0 ? 0 : -1) + l.length) % l.length); }
      else if (e.key === 'Enter' && va >= 0) { e.preventDefault(); elegir(l[va]); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar(); }
    });
  }
  /** Prueba una clave de verdad antes de guardarla: el mapa y el buscador. */
  async function probarGoogle(k) {
    if (window.google) try { delete window.google.maps; } catch (e) { /* se vuelve a cargar encima */ }
    cargando = null; sesion = null; await cargarGoogle(k);
    var M = await google.maps.importLibrary('maps'), d = el('div'); d.style.cssText = 'position:fixed;left:-600px;top:0;width:300px;height:200px'; document.body.append(d);
    new M.Map(d, { center: { lat: CARACAS[0], lng: CARACAS[1] }, zoom: 12 }); await new Promise(function (ok) { setTimeout(ok, 3500); }); d.remove();
    await cargando;
    var p = await google.maps.importLibrary('places');
    try { await deGoogle({ p: p, ficha: new p.AutocompleteSessionToken() }, 'Chacao'); } catch (e) { console.warn(e); throw new Error('El mapa funciona, pero falta activar «Places API (New)» en Google.'); }
  }

  return {
    COMO: COMO, avisos: avisos, avisoIphone: IPHONE && !SUELTA ? 'Para recibir avisos en el iPhone, antes de entrar toca Compartir y «Agregar a inicio». Entra desde ese ícono.' : '',
    cliente: cliente, icono: icono, entrega: entrega, estado: estado, pasos: pasos, servidor: servidor,
    HORA: { manana: 'Mañana (8:00 a 12:00)', tarde: 'Tarde (12:00 a 17:00)' },
    // Dónde ve el cliente su pedido.
    enlace: function (p) { return base + 'seguir/#' + p.codigo; },
    // El predeterminado que manda el servidor; si no viene, uno básico.
    aviso: function (p) {
      if (p.aviso) return p.aviso;
      var t = { en_camino: 'Tu pedido de ' + p.comercio + ' va en camino.', entregado: 'Tu pedido de ' + p.comercio + ' ya fue entregado. ¡Gracias!' }[p.estado] || 'Tu pedido de ' + p.comercio + ' ya está en manos de DI RUTA.';
      return 'Hola, ' + p.para.split(' ')[0] + '. ' + t + (p.estado === 'entregado' ? '' : ' Míralo aquí: ' + base + 'seguir/#' + p.codigo);
    },
    // «0414-123.45.67» → 584141234567, como lo pide WhatsApp.
    whatsapp: function (t) { var n = String(t || '').replace(/\D/g, ''); return n.length === 11 && n[0] === '0' ? '58' + n.slice(1) : n.length === 10 ? '58' + n : n; },
    el: el, dinero: dinero,
    hora: function (t) { return new Date(t).toLocaleTimeString('es-VE', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Caracas' }); },
    mapa: mapa, lugares: lugares, cercaDe: cercaDe, sugerir: sugerir, probarGoogle: probarGoogle,
    alfiler: function (letra, clase) { return L.divIcon({ html: '<div class="alfiler ' + (clase || '') + '">' + letra + '</div>', className: '', iconSize: [30, 30] }); },
    moto: function (viva) { return L.divIcon({ html: '<div class="alfiler moto' + (viva ? '' : ' quieta') + '">' + icono('moto').outerHTML + '</div>', className: 'desliza', iconSize: [42, 42] }); }
  };
})();
