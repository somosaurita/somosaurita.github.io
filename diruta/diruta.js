// El panel de DI RUTA. Lo usan Juan Pablo (todo), Miller (todo menos el CRM) y cada comercio (?comercio, solo lo suyo). Lo que cada uno puede hacer lo decide el servidor.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); }, R = window.DiRuta, el = R.el, TIENDA = /[?&]comercio/.test(location.search), api = R.cliente(TIENDA ? 'diruta_comercio_llave' : 'aurita_diruta_llave');
  var NOMBRE = { sin_asignar: 'Sin asignar', asignado: 'Asignado', por_recoger: 'Por recoger', en_camino: 'En camino', entregado: 'Entregado', cancelado: 'Cancelado' };
  var PAGO = { efectivo: 'Efectivo', pago_movil: 'Pago Móvil', no_pago: 'No pagó' };
  var VISTAS = TIENDA ? { pedidos: ['Pedidos', 'Tus pedidos con DI RUTA', '+ Crear pedido'], cobros: ['Cobros', 'Lo que DI RUTA cobró por ti y todavía no te ha pagado'] } : {
    pedidos: ['Pedidos', 'Todos los pedidos de DI RUTA', '+ Crear pedido'], asignar: ['Asignar', 'Elige un repartidor para cada pedido. Le sale al momento en su teléfono.'],
    gente: ['Repartidores', 'Cada repartidor entra con su propio enlace, en su teléfono', '+ Repartidor'], comercios: ['Comercios', 'Cada comercio entra con su enlace y ve solo lo suyo', '+ Comercio'],
    crm: ['CRM', 'Los chats de tu WhatsApp y en qué va cada contacto', '+ Escribir'], cobros: ['Cobros', 'El efectivo que tienen los repartidores y lo que se le debe a cada comercio'], avance: ['Avance', '']
  };
  var D = null, Q = null, elegido = 0, detalle = null, vista = 'pedidos', desfase = 0;

  /* ---------- entrar: Juan Pablo con su sesión; el comercio con su enlace ---------- */
  async function entrar() {
    if (TIENDA && !R.COMO) throw new Error('Este teléfono no tiene acceso. Pide tu enlace a DI RUTA.');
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
  function boton(t, clase, al) { var b = el('button', clase, t); b.type = 'button'; b.onclick = function () { con(b, al); }; return b; }
  function seguro(texto, si) {
    var d = $('d-seguro'); $('s-texto').textContent = texto; d.querySelector('.pri').textContent = si; d.returnValue = ''; d.showModal();
    return new Promise(function (ok) { d.addEventListener('close', function () { ok(d.returnValue === 'si'); }, { once: true }); });
  }

  /* ---------- traer ---------- */
  var turno = 0, conAvisos = false;
  async function traer() {
    var t = ++turno, f = new URLSearchParams();
    if ($('desde').value) f.set('desde', $('desde').value); if ($('hasta').value && $('hasta').__puesta) f.set('hasta', $('hasta').value);
    try {
      var d = await pedir('datos?' + f);
      if (t !== turno) return;
      D = d; desfase = d.ahora - Date.now(); $('falla').hidden = true;
      $('desde').value = d.desde; if (!$('hasta').__puesta) $('hasta').value = d.hasta;
      $('desde').max = $('hasta').max = d.hoy;
      if (!TIENDA) document.querySelector('[data-ver=crm]').hidden = !conCrm();
      if (TIENDA) { $('quien').hidden = false; $('quien').textContent = d.yo.nombre; }
      if (vista === 'cobros') { var q = await pedir('cuentas'); if (t !== turno) return; Q = q; }
      if (vista === 'crm') { await crm.traer(); if (t !== turno) return; }
      if (!TIENDA) nuevas();
      var l = vistos();
      if (vista !== 'crm' && !D.pedidos.some(function (p) { return p.id === elegido; })) { elegido = 0; document.body.classList.remove('abierta'); }
      if (!elegido && l.length && !chica()) elegido = (l.filter(function (p) { return p.estado === 'en_camino'; })[0] || l[0]).id;
      pintar(); await traerDetalle();
      if (!conAvisos) { conAvisos = true; R.avisos(api, $('activar'), $('sin-avisos'), TIENDA ? 'Activa los avisos y entérate de quién lleva tu pedido, cuándo sale y cuándo llega, aunque tengas esto cerrado.' : 'Activa los avisos y te suena cada solicitud de una tienda, aunque tengas esto cerrado.'); }
    } catch (e) {
      if (t !== turno) return;
      if (D) return e.red ? null : avisar(e.message);
      $('falla').textContent = e.message || 'Abre DI RUTA desde Somos Aurita.'; $('falla').hidden = false;
    }
  }
  // El CRM son los chats del WhatsApp de Juan Pablo: solo él. «sincrm» es él mirando como Miller.
  function conCrm() { return !!D && D.crm === true && !/[?&]sincrm/.test(location.search); }
  function chica() { return matchMedia('(max-width:900px)').matches; }
  async function traerDetalle() {
    var id = elegido; if (!id || vista !== 'pedidos') return;
    var x = await pedir('pedido?id=' + id);
    if (id !== elegido) return;
    detalle = Object.assign({ id: id }, x); pintarFicha();
  }
  // El mapa se mueve solo: pregunta cada 5 segundos con la pantalla a la vista.
  setInterval(function () { if (!document.hidden && document.documentElement.clientWidth && vista !== 'avance' && D) traer(); }, 5000);
  // Con la pantalla tapada, a DI RUTA le siguen llegando las solicitudes: pregunta cada 30 segundos.
  if (!TIENDA) setInterval(function () { if (D && (document.hidden || !document.documentElement.clientWidth)) traer(); }, 30000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && D) traer(); });

  /* ---------- menú y filtros ---------- */
  Object.keys(VISTAS).forEach(function (v) { var b = el('button', '', VISTAS[v][0]); b.dataset.ver = v; b.onclick = function () { ir(v); }; b.hidden = v === 'crm' || (v === 'avance' && (window.DIRUTA || []).every(function (x) { return x[2]; })); $('menu').append(b); });
  function ir(v) { vista = v; document.body.classList.remove('abierta'); pintar(); scrollTo(0, 0); document.querySelector('[data-ver=' + v + ']').scrollIntoView({ inline: 'center', block: 'nearest' }); if (D) traer(); }
  ['desde', 'hasta'].forEach(function (k) { $(k).addEventListener('change', function () { if (k === 'hasta') this.__puesta = !!this.value; elegido = 0; traer(); }); });
  $('q-texto').addEventListener('input', function () { pintar(); });
  // En el teléfono los filtros se guardan, para que los pedidos se vean de una vez.
  $('ver-filtros').onclick = function () { this.setAttribute('aria-expanded', $('filtros').classList.toggle('ver')); };
  ['q-estado', 'q-rep', 'q-hora'].forEach(function (k) { $(k).addEventListener('change', function () { elegido = 0; var l = vistos(); if (l[0] && !chica()) elegido = l[0].id; detalle = null; pintar(); traerDetalle().catch(function (e) { avisar(e.message); }); }); });
  function vistos() { var t = plano($('q-texto').value.trim()), e = $('q-estado').value, r = $('q-rep').value, h = $('q-hora').value; return D.pedidos.filter(function (p) { return (!e || R.estado(p) === e) && (!r || String(p.repartidor || 'no') === r) && (!h || p.para_horario === h) && (!t || plano([p.id, p.para, p.telefono, p.para_dir, p.comercio, p.de_dir].join(' ')).indexOf(t) >= 0); }).sort(function (a, b) { return abiertoP(b) - abiertoP(a); }); }
  function plano(t) { return String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function rep(id) { return D.repartidores.filter(function (r) { return r.id === id; })[0]; }
  function abiertoP(p) { return p.estado !== 'entregado' && p.estado !== 'cancelado'; }
  function fecha(t) { return new Date(t).toLocaleString('es-VE', { day: '2-digit', month: '2-digit', year: '2-digit', hour: 'numeric', minute: '2-digit', timeZone: 'America/Caracas' }); }
  // Solo se vuelve a dibujar lo que cambió, para no quitarle el foco a quien está trabajando.
  function cambiar(caja, firma, hacer) { if (caja.__firma === firma) return; caja.__firma = firma; caja.replaceChildren.apply(caja, hacer()); }
  function vacio(t, p, b) { var v = el('div', 'vacio'); v.append(el('h2', '', t), el('p', '', p)); if (b) v.append(b); return [v]; }

  function pintar() {
    var V = VISTAS[vista];
    ['pedidos', 'asignar', 'gente', 'comercios', 'crm', 'cobros', 'avance'].forEach(function (v) { $('v-' + v).hidden = v !== vista || (v !== 'avance' && !D); });
    document.querySelectorAll('[data-ver]').forEach(function (b) { b.setAttribute('aria-current', b.dataset.ver === vista); });
    $('cab').hidden = !D && vista !== 'avance'; $('titulo').textContent = V[0]; $('bajada').textContent = V[1]; $('nuevo').hidden = !V[2]; $('nuevo').textContent = V[2] || '';
    if (!TIENDA && D) pintarSolicitudes();
    if (vista === 'avance') return pintarAvance();
    if (!D) return;
    ({ pedidos: pintarPedidos, asignar: pintarAsignar, gente: pintarGente, comercios: pintarComercios, crm: function () { crm.pintar(); }, cobros: pintarCobros })[vista]();
  }
  $('nuevo').onclick = function () { if (D) ({ pedidos: abrirPedido, gente: abrirRep, comercios: abrirCom, crm: function () { crm.nuevo(); } })[vista](); };

  /* ---------- solicitudes: lo que piden los comercios y espera repartidor ---------- */
  var sabidas = null, audio;
  function sinRep() { return D.pedidos.filter(function (p) { return p.estado === 'sin_asignar'; }); }
  function solicitudes() { return sinRep().filter(function (p) { return p.solicitud; }).sort(function (a, b) { return a.id - b.id; }); }
  function sonar() {
    try {
      audio = audio || new AudioContext(); audio.resume();
      [0, .22].forEach(function (t, i) { var o = audio.createOscillator(), g = audio.createGain(), s = audio.currentTime + t; o.frequency.value = i ? 1175 : 880; g.gain.setValueAtTime(.0001, s); g.gain.exponentialRampToValueAtTime(.25, s + .02); g.gain.exponentialRampToValueAtTime(.0001, s + .2); o.connect(g).connect(audio.destination); o.start(s); o.stop(s + .21); });
    } catch (e) { /* sin sonido, el aviso igual se ve */ }
  }
  function nuevas() {
    var l = solicitudes(), n = sabidas && l.filter(function (p) { return !sabidas.has(p.id); });
    sabidas = new Set(l.map(function (p) { return p.id; }).concat(sabidas ? Array.from(sabidas) : []));
    if (!n || !n.length) return;
    var t = n.length === 1 ? n[0].comercio + ' pide un delivery' : n.length + ' solicitudes nuevas', c = n.length === 1 ? 'Para ' + n[0].para + ', ' + n[0].para_dir : 'Elige quién lleva cada una.';
    avisar(t + '. ' + c); sonar();
  }
  function detallePedido(p) { var h = R.HORA[p.para_horario]; return junto(h && 'Entrega: ' + h, p.km != null && p.km.toLocaleString('es-VE') + ' km', p.paquetes > 1 && p.paquetes + ' paquetes', p.cobrar && 'cobrar ' + R.dinero(p.cobrar)); }
  function elegir(p) { var s = el('select'); s.setAttribute('aria-label', 'Repartidor para ' + p.para); llenar(s, p); if (!p.repartidor && s.options.length > 1) s.options[0].textContent = 'Elige el delivery'; s.onchange = function () { asignar(s, p.id); }; return s; }
  function pintarSolicitudes() {
    var l = solicitudes(), n = sinRep().length, b = document.querySelector('[data-ver=asignar]');
    cambiar(b, 'n' + n, function () { return n ? ['Asignar', el('span', 'n', n)] : ['Asignar']; });
    b.setAttribute('aria-label', n ? 'Asignar, ' + n + ' sin repartidor' : 'Asignar');
    $('solicitudes').hidden = !l.length || vista !== 'pedidos';
    $('sol-titulo').textContent = l.length === 1 ? '1 solicitud espera delivery' : l.length + ' solicitudes esperan delivery';
    cambiar($('sol-lista'), JSON.stringify([l, D.repartidores.map(function (r) { return [r.id, r.nombre, r.activo]; })]), function () {
      return l.map(function (p) {
        var d = el('div', 'asig'), t = el('div'), x = el('div', 'acciones');
        x.append(boton('Ver pedido', 'plano', async function () { elegido = p.id; detalle = null; document.body.classList.add('abierta'); pintar(); await traerDetalle(); }));
        t.append(el('b', '', p.comercio + ' pide un delivery'), el('p', 'suave', 'Para ' + p.para + ', ' + p.para_dir), el('p', 'suave', junto(detallePedido(p), 'pedido a las ' + R.hora(p.creado))), x);
        d.append(t, elegir(p)); return d;
      });
    });
  }

  /* ---------- pedidos ---------- */
  function pintarPedidos() {
    cambiar($('q-estado'), 'x', function () { return [new Option('Todos', '')].concat(Object.keys(NOMBRE).map(function (k) { return new Option(NOMBRE[k], k); })); });
    cambiar($('q-rep'), JSON.stringify(D.repartidores.map(function (r) { return [r.id, r.nombre]; })), function () { var v = $('q-rep').value; return [new Option('Todos', ''), new Option('Sin asignar', 'no', false, v === 'no')].concat(D.repartidores.map(function (r) { return new Option(r.nombre, r.id, false, v === String(r.id)); })); });
    var l = vistos(), puestos = ['q-estado', 'q-rep', 'q-hora'].filter(function (k) { return $(k).value; }).length;
    $('ver-filtros').textContent = puestos ? 'Filtros (' + puestos + ')' : 'Filtros';
    $('cuantos').textContent = l.length === 1 ? '1 pedido' : l.length + ' pedidos';
    cambiar($('lista'), JSON.stringify([l, elegido]), function () {
      if (!l.length) return D.pedidos.length ? vacio('No hay pedidos así', 'Cambia lo que buscas, la fecha o los filtros.') : vacio('Todavía no hay pedidos', TIENDA ? 'Crea el primero y DI RUTA le asigna un repartidor.' : 'Crea el primero y asígnaselo a un repartidor para verlo en el mapa.', boton('+ Crear pedido', 'pri', async function () { abrirPedido(); }));
      // Primero lo que está en curso; lo entregado y lo cancelado, debajo.
      var cortes = l.some(abiertoP) && !l.every(abiertoP), antes;
      return [].concat.apply([], l.map(function (p) {
        var b = el('button', 'fila'), r = rep(p.repartidor), e = R.estado(p);
        function dir(i, t) { var s = el('span', 'd'); s.append(R.icono(i), t); return s; }
        b.append(el('b', '', p.para), el('span', 'e ' + e, NOMBRE[e]), dir('tienda', TIENDA ? 'Recoger en ' + p.de_dir : p.comercio), el('span', 'r', p.precio != null ? R.dinero(p.precio) : ''), dir('sitio', p.para_dir), el('span', 'r suave', r ? r.nombre : ''));
        b.setAttribute('aria-current', p.id === elegido);
        b.onclick = function () { elegido = p.id; detalle = null; document.body.classList.add('abierta'); pintar(); $('ficha').scrollTop = 0; traerDetalle().catch(function (x) { avisar(x.message); }); };
        var a = abiertoP(p), corte = cortes && a !== antes; antes = a;
        return corte ? [el('p', 'grupo', a ? 'En curso' : 'Terminados'), b] : [b];
      }));
    });
    pintarFicha();
  }

  /* ---------- ficha ---------- */
  var mapa, capa, moto, encuadre = '', movio = false;
  function hace(t) { var s = Math.max(0, Math.round((Date.now() + desfase - t) / 1000)); return s < 60 ? 'hace ' + s + ' s' : s < 3600 ? 'hace ' + Math.round(s / 60) + ' min' : 'a las ' + R.hora(t); }
  function vivo(r) { return !!r && !!r.compartiendo && r.cuando != null && Date.now() + desfase - r.cuando < 60000; }
  function ubicacion(r) {
    if (!r) return ['Sin repartidor todavía', ''];
    if (r.prueba && !vivo(r)) return ['El de prueba se mueve solo cuando el pedido tiene los dos puntos marcados en el mapa', ''];
    if (!r.entro) return [r.nombre + ' aún no abrió su enlace', 'Enviarle su enlace'];
    if (vivo(r)) return ['En vivo, ' + hace(r.cuando), ''];
    if (r.compartiendo && r.cuando) return ['Sin señal. Última vez ' + hace(r.cuando), 'Pedirle que la encienda'];
    return [r.nombre + ' tiene la ubicación apagada', 'Pedirle que la encienda'];
  }
  function sitio(ic, l) {
    var s = el('div', 'sitio'), i = el('i'), d = el('dl'); i.append(R.icono(ic));
    l.forEach(function (x) { if (!x || !x[1]) return; var q = el('div'), v = el('dd', '', x[1]); if (x[2] != null) { var a = el('a', '', 'Ver en mapa'); a.href = 'https://www.google.com/maps/search/?api=1&query=' + x[2] + ',' + x[3]; a.target = '_blank'; a.rel = 'noopener'; v.append(' ', a); } q.append(el('dt', '', x[0]), v); d.append(q); });
    s.append(i, d); return s;
  }
  function par(a, b, clase) { var p = el('div', 'par ' + (clase || '')); p.append(el('span', '', a), el('span', '', b)); return p; }
  function junto() { return [].filter.call(arguments, Boolean).join(' · '); }
  function pintarFicha() {
    var p = D.pedidos.filter(function (x) { return x.id === elegido; })[0], f = $('ficha');
    f.hidden = !p; if (!p) return;
    var r = rep(p.repartidor), abierto = abiertoP(p), e = R.estado(p);
    $('f-titulo').textContent = p.para; $('f-estado').textContent = NOMBRE[e]; $('f-estado').className = 'e ' + e;
    $('f-creado').textContent = 'Pedido ' + p.id + ', creado el ' + fecha(p.creado);
    cambiar($('f-pasos'), e, function () { return p.estado === 'cancelado' ? [] : [R.pasos(p)]; });
    var u = ubicacion(r); $('ubi').hidden = !abierto; $('ubi').className = vivo(r) ? 'vivo' : '';
    $('u-texto').replaceChildren(el('span', 'punto'), TIENDA && r ? r.nombre + '. ' + (vivo(r) ? u[0] : 'Todavía sin ubicación') : u[0]);
    $('u-boton').hidden = TIENDA || !u[1]; $('u-boton').textContent = u[1];
    $('u-boton').onclick = function () { con(this, function () { return r.entro ? pedirUbicacion(r) : enlace(r); }); };
    cambiar($('f-sitios'), JSON.stringify(p), function () {
      return [
        sitio('tienda', [['Recolección', p.comercio + '. ' + p.de_dir, p.de_lat, p.de_lng], ['Indicaciones', p.de_nota], ['Entrega el paquete', junto(p.de_contacto, p.de_tel)], ['Horario', R.HORA[p.de_horario]]]),
        sitio('sitio', [['Entrega', p.para_dir, p.para_lat, p.para_lng], ['Indicaciones', p.nota], ['Destinatario', junto(p.para, p.telefono)], ['Horario', R.HORA[p.para_horario]], ['Lo recibió', p.recibe]]),
        sitio('caja', [['Paquetes', junto(p.paquetes === 1 ? '1 paquete' : p.paquetes + ' paquetes', p.peso != null && p.peso.toLocaleString('es-VE') + ' kg', p.valor != null && 'valor ' + R.dinero(p.valor))]])
      ];
    });
    cambiar($('f-costo'), JSON.stringify(p), function () {
      var c = el('div', 'linea'), l = [c]; c.append(el('h3', '', 'Costo del envío'), el('span', 'e ' + (p.envio_pagado ? 'bien' : 'falta'), p.envio_pagado ? 'Pagado' : p.precio == null ? 'Sin precio' : 'Sin pagar'));
      if (p.km != null) l.push(par('Distancia', (p.km_aprox ? 'cerca de ' : '') + p.km.toLocaleString('es-VE') + ' km'));
      l.push(par('Total', p.precio == null ? 'Por definir' : R.dinero(p.precio), 'total'));
      if (p.cobrar) l.push(par('Cobrar al entregar', R.dinero(p.cobrar)));
      if (p.pago) l.push(par('El cliente pagó con', junto(PAGO[p.pago], p.referencia && 'ref. ' + p.referencia)));
      if (!TIENDA && !p.liquidacion && p.estado !== 'cancelado') l.push(boton('Cambiar el costo', 'plano', async function () { abrirPrecio(p); }));
      return l;
    });
    $('f-asignar').hidden = TIENDA || !abierto;
    if (!TIENDA) llenar($('f-rep'), p);
    cambiar($('f-acciones'), [p.id, e, p.telefono, p.foto].join(), function () {
      var l = [];
      if (p.telefono && p.estado !== 'cancelado') l.push(boton('Avisar al cliente', 'pri', function () { return abrirAviso(p, 'cliente'); }));
      if (!TIENDA && p.estado !== 'cancelado' && (p.de_tel || D.comercios.some(function (c) { return c.id === p.comercio_id && c.telefono; }))) l.push(boton('Avisar al comercio', '', function () { return abrirAviso(p, 'comercio'); }));
      if (abierto) l.push(boton('Copiar enlace del cliente', '', function () { return copiar(R.enlace(p)); }));
      if (p.foto) l.push(boton('Ver foto', '', async function () { var x = await pedir('foto?id=' + p.id); $('foto').src = 'data:image/jpeg;base64,' + x.jpg; $('d-foto').showModal(); }));
      if (!TIENDA && p.estado === 'por_recoger') l.push(boton('Marcar recogido', '', async function () { await pedir('paso', { pedido: p.id, paso: 'recogido' }); await traer(); }));
      if (!TIENDA && p.estado === 'en_camino') l.push(boton('Marcar entregado', '', async function () { R.entrega(p, async function (d) { await pedir('paso', d); await traer(); }); }));
      if (abierto && (!TIENDA || p.estado === 'sin_asignar')) l.push(boton('Corregir', '', async function () { abrirPedido(D.pedidos.filter(function (x) { return x.id === p.id; })[0]); }), boton('Cancelar pedido', 'plano', async function () { if (!await seguro('¿Cancelar el pedido de ' + p.para + '?', 'Sí, cancelar')) return; await pedir('cancelar', { pedido: p.id }); await traer(); }));
      return l;
    });
    if (detalle && detalle.id === p.id) cambiar($('historia'), JSON.stringify(detalle.historia), function () {
      return detalle.historia.map(function (h) { var li = el('li'); li.append(el('span', '', h.que.charAt(0).toUpperCase() + h.que.slice(1)), el('span', 'suave', fecha(h.cuando))); return li; });
    }); else cambiar($('historia'), '', function () { return []; });
    dibujar(p, r, abierto);
  }
  function llenar(s, p) {
    var a = D.repartidores.filter(function (x) { return x.activo; });
    cambiar(s, JSON.stringify([p.id, p.repartidor, a.map(function (x) { return [x.id, x.nombre]; })]), function () { return [new Option(a.length ? 'Sin asignar' : 'Agrega primero un repartidor', '')].concat(a.map(function (x) { return new Option(x.nombre, x.id, false, x.id === p.repartidor); })); });
  }
  function asignar(s, id) { con(s, async function () { try { await pedir('asignar', { pedido: id, repartidor: s.value ? Number(s.value) : null }); } finally { s.__firma = ''; await traer(); } }); }
  $('f-rep').addEventListener('change', function () { asignar(this, elegido); });
  $('volver').onclick = function () { document.body.classList.remove('abierta'); };
  async function copiar(t) { try { await navigator.clipboard.writeText(t); avisar('Enlace copiado.'); } catch (e) { prompt('Copia el enlace:', t); } }

  function dibujar(p, r, abierto) {
    if (!window.L || !$('mapa').offsetWidth) return;
    if (!mapa) { mapa = R.mapa('mapa'); capa = L.layerGroup().addTo(mapa); mapa.on('dragstart', function () { movio = true; }); $('mapa').addEventListener('wheel', function () { movio = true; }, { passive: true }); }
    capa.clearLayers();
    var todos = [], donde = abierto && r && r.lat != null && r.cuando && Date.now() + desfase - r.cuando < 3600000 ? [r.lat, r.lng] : null;
    if (detalle && detalle.id === p.id && detalle.rastro.length > 1) L.polyline(detalle.rastro, { color: '#0564e8', weight: 5, opacity: .8 }).addTo(capa);
    if (p.de_lat != null) { todos.push([p.de_lat, p.de_lng]); L.marker(todos[todos.length - 1], { icon: R.alfiler('A'), title: 'Recolección: ' + p.comercio }).addTo(capa); }
    if (p.para_lat != null) { todos.push([p.para_lat, p.para_lng]); L.marker(todos[todos.length - 1], { icon: R.alfiler('B', 'b'), title: 'Entrega: ' + p.para }).addTo(capa); }
    if (moto && (!donde || moto.__de !== r.id)) { moto.remove(); moto = null; }
    if (donde) {
      todos.push(donde);
      if (!moto) { moto = L.marker(donde, { zIndexOffset: 1000, title: r.nombre, icon: R.moto(vivo(r)) }).addTo(mapa); moto.__de = r.id; moto.__viva = vivo(r); }
      if (moto.__viva !== vivo(r)) { moto.__viva = vivo(r); moto.setIcon(R.moto(moto.__viva)); }
      moto.setLatLng(donde);
    }
    // Encuadra al abrir el pedido y cuando aparece la moto. Después la sigue solo si se sale, y nunca si alguien movió el mapa.
    var f = p.id + '|' + !!donde + '|' + [p.de_lat, p.para_lat], nuevo = f !== encuadre;
    if (nuevo) { encuadre = f; movio = false; mapa.invalidateSize(); }
    if (todos.length && (nuevo || (!movio && donde && !mapa.getBounds().contains(donde)))) mapa.fitBounds(todos, { padding: [44, 44], maxZoom: 16, animate: !nuevo });
  }
  async function pedirUbicacion(r) {
    await pedir('pedir-ubicacion', { repartidor: r.id });
    var n = R.whatsapp(r.telefono);
    avisar('Le va a salir el aviso en su pantalla de DI RUTA.' + (n ? '' : ' Agrega su teléfono para escribirle también por WhatsApp.'));
    if (n) window.open('https://wa.me/' + n + '?text=' + encodeURIComponent('Hola, ' + r.nombre + '. Abre DI RUTA y enciende tu ubicación para seguir el pedido: ' + new URL('repartidor/', location.href.split(/[?#]/)[0]).href), '_blank', 'noopener');
  }

  /* ---------- asignar ---------- */
  function pintarAsignar() {
    var l = D.pedidos.filter(function (p) { return p.estado === 'sin_asignar' || p.estado === 'por_recoger'; }).sort(function (a, b) { return !!a.repartidor - !!b.repartidor || a.id - b.id; });
    cambiar($('v-asignar'), JSON.stringify([l, D.repartidores.map(function (r) { return [r.id, r.nombre, r.activo]; })]), function () {
      if (!l.length) return vacio('No hay pedidos por asignar', 'Cuando entre uno nuevo, sale aquí.');
      return l.map(function (p) {
        var d = el('div', 'asig'), t = el('div'), t2 = detallePedido(p);
        t.append(el('b', '', p.para), el('p', 'suave', p.comercio + ' → ' + p.para_dir), el('p', 'suave', t2));
        d.append(t, elegir(p)); return d;
      });
    });
  }

  /* ---------- crear y corregir pedidos ---------- */
  var editando = null, puntos = {}, marca = '';
  function pintarPuntos() {
    document.querySelectorAll('[data-punto]').forEach(function (s) { s.textContent = puntos[s.dataset.punto] ? 'Marcado en el mapa' : 'Sin marcar: no saldrá en el mapa'; });
    document.querySelectorAll('[data-ubicar]').forEach(function (b) { b.textContent = puntos[b.dataset.ubicar] ? 'Cambiar punto' : 'Marcar en el mapa'; });
    cotizar();
  }
  // El costo lo calcula el servidor con los km, igual que la app original de DI RUTA.
  var cTurno = 0;
  async function cotizar() {
    var t = ++cTurno, a = puntos.de, z = puntos.para, p = editando, b = $('p-precio').querySelector('b'), s = $('p-precio').querySelector('small');
    function pon(x, y) { b.textContent = x; s.textContent = y; }
    if (!$('d-pedido').open) return;
    if (!a || !z) return pon('Por definir', 'Sale solo al marcar los dos puntos.');
    if (p && p.precio != null && p.de_lat === a.lat && p.de_lng === a.lng && p.para_lat === z.lat && p.para_lng === z.lng) return pon(R.dinero(p.precio), p.km == null ? '' : p.km.toLocaleString('es-VE') + ' km');
    pon('Calculando…', '');
    try { var r = await pedir('cotizar', { de: a, para: z }); if (t === cTurno) pon(R.dinero(r.precio), (r.aprox ? 'cerca de ' : '') + r.km.toLocaleString('es-VE') + ' km'); }
    catch (e) { if (t === cTurno) pon('Por definir', 'Se calcula al guardar.'); }
  }
  function abrirPedido(p, con) {
    var f = $('f-pedido'), e = f.elements, t = Number(new Date().toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'America/Caracas' })) % 24;
    f.reset(); f.querySelector('.error').textContent = '';
    editando = p || null; marca = crypto.randomUUID();
    puntos.de = p && p.de_lat != null ? { lat: p.de_lat, lng: p.de_lng } : null; puntos.para = p && p.para_lat != null ? { lat: p.para_lat, lng: p.para_lng } : null;
    $('p-titulo').textContent = p ? 'Corregir pedido ' + p.id : 'Crear pedido';
    $('p-comercio').hidden = TIENDA;
    e.de_horario.value = e.para_horario.value = t >= 11 && t < 17 ? 'tarde' : 'manana';
    if (TIENDA) { e.comercio.value = D.yo.nombre; if (!p) { e.de_dir.value = D.yo.dir; if (D.yo.lat != null) puntos.de = { lat: D.yo.lat, lng: D.yo.lng }; } }
    if (p) ['comercio', 'de_dir', 'de_nota', 'de_contacto', 'de_tel', 'de_horario', 'para', 'telefono', 'para_dir', 'nota', 'para_horario', 'paquetes', 'peso', 'valor', 'cobrar'].forEach(function (k) { if (/horario/.test(k) && !p[k]) return; e[k].value = p[k] == null ? '' : typeof p[k] === 'number' ? String(p[k]).replace('.', ',') : p[k]; });
    if (con) Object.keys(con).forEach(function (k) { e[k].value = con[k] || ''; if (k === 'comercio') e[k].dispatchEvent(new Event('change')); });
    $('comercios').replaceChildren.apply($('comercios'), D.comercios.filter(function (c) { return c.activo; }).map(function (c) { return new Option(c.nombre, c.nombre); }));
    $('d-pedido').showModal(); pintarPuntos();
  }
  // Un comercio que ya está: se pone solo su dirección y su punto.
  $('f-pedido').elements.comercio.addEventListener('change', function () {
    var c = this.value.trim().toLowerCase(), e = this.form.elements, x = D.comercios.filter(function (z) { return z.nombre.toLowerCase() === c; })[0];
    if (!x || e.de_dir.value) return;
    e.de_dir.value = x.dir; if (x.dir_lat != null) puntos.de = { lat: x.dir_lat, lng: x.dir_lng }; pintarPuntos();
  });
  // «1.250,50», «1250.50» y «1250» valen lo mismo que se escribió.
  function numero(t) { t = t.replace(/[\s$]/g, ''); if (!t) return null; if (/,/.test(t)) t = t.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, ''); return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN; }
  /** Guarda un formulario: bloquea el botón, y si algo falla lo dice ahí mismo sin perder lo escrito. */
  function alGuardar(id, hacer) {
    $(id).addEventListener('submit', async function (ev) {
      ev.preventDefault(); var b = this.querySelector('.pri'), err = this.querySelector('.error'); b.disabled = true; err.textContent = '';
      try { await hacer(this.elements); } catch (x) { if (this.closest('dialog').open) err.textContent = x.message; else avisar(x.message); }
      b.disabled = false;
    });
  }
  function leer(e, k) { var n = numero(e[k].value); if (Number.isNaN(n)) throw new Error('Revisa los números: escribe solo cifras.'); return n; }
  alGuardar('f-pedido', async function (e) {
    var c = { marca: marca, de_punto: puntos.de, para_punto: puntos.para, paquetes: Number(e.paquetes.value) };
    ['cobrar', 'peso', 'valor'].forEach(function (k) { c[k] = leer(e, k); });
    ['comercio', 'de_dir', 'de_nota', 'de_contacto', 'de_tel', 'de_horario', 'para', 'telefono', 'para_dir', 'nota', 'para_horario'].forEach(function (k) { c[k] = e[k].value; });
    if (editando) c.id = editando.id;
    var r = await pedir('pedido', c); $('d-pedido').close(); elegido = r.id; detalle = null;
    if (!editando) { ['q-texto', 'q-estado', 'q-rep', 'q-hora'].forEach(function (k) { $(k).value = ''; }); $('desde').value = ''; $('hasta').__puesta = false; }
    avisar(editando ? 'Pedido corregido.' : TIENDA ? 'Solicitud enviada. DI RUTA elige el delivery y aquí ves quién va.' : 'Pedido creado. Ahora elige el repartidor.');
    if (chica()) document.body.classList.add('abierta');
    await traer();
  });
  document.querySelectorAll('[data-cerrar]').forEach(function (b) { b.onclick = function () { this.closest('dialog').close(); }; });

  /* ---------- marcar un punto ---------- */
  var mMapa, mAlf, cual, mPunto, mCerca = '', mTurno = 0;
  // El campo donde va escrita la dirección de cada punto.
  var DIR = { de: $('f-pedido').elements.de_dir, para: $('f-pedido').elements.para_dir, com: $('f-com').elements.dir }, puesto = {};
  Object.keys(DIR).forEach(function (k) {
    R.sugerir(DIR[k], DIR[k].closest('label'), function (z) { DIR[k].value = z.texto.slice(0, 200); if (z.lat == null) return avisar('No llegó el punto de esa zona. Márcala en el mapa.'); puntos[k] = { lat: z.lat, lng: z.lng }; puesto[k] = z; pintarPuntos(); });
    // Si se borra la zona elegida, su punto ya no sirve. Agregarle el edificio o el piso no lo quita.
    DIR[k].addEventListener('input', function () { var z = puesto[k]; if (z && puntos[k] && puntos[k].lat === z.lat && this.value.indexOf(z.titulo) < 0) { puntos[k] = null; puesto[k] = null; pintarPuntos(); } });
  });
  R.sugerir($('m-buscar'), $('m-buscar').parentNode, function (z) { $('m-buscar').value = z.texto; if (z.lat == null) return $('m-aviso').textContent = 'No llegó el punto. Tócalo en el mapa.'; hallado(z); });
  function hallado(z) { marcar(z.lat, z.lng, 16); mCerca = z.texto; $('m-aviso').textContent = z.texto + '. Arrastra el punto hasta el sitio exacto.'; }
  async function nombrarPunto() {
    var t = ++mTurno, p = mPunto; mCerca = ''; $('m-aviso').textContent = 'Punto marcado. Puedes arrastrarlo para afinarlo.';
    try { var n = await R.cercaDe(p.lat, p.lng); if (t === mTurno && n) { mCerca = n; $('m-aviso').textContent = 'Cerca de ' + n + '.'; } } catch (e) { /* sin nombre también sirve */ }
  }
  function marcar(lat, lng, zoom) {
    mTurno++; mPunto = { lat: lat, lng: lng }; $('m-usar').disabled = false;
    if (mAlf) mAlf.setLatLng([lat, lng]); else mAlf = L.marker([lat, lng], { draggable: true, icon: R.alfiler(cual === 'para' ? 'B' : 'A', cual === 'para' ? 'b' : '') }).addTo(mMapa).on('dragend', function () { var x = mAlf.getLatLng(); mPunto = { lat: x.lat, lng: x.lng }; nombrarPunto(); });
    if (zoom) mMapa.setView([lat, lng], zoom);
  }
  document.querySelectorAll('[data-ubicar]').forEach(function (b) {
    b.onclick = function () {
      if (!window.L) return avisar('El mapa no cargó. Recarga la página.');
      cual = b.dataset.ubicar; mPunto = null; mCerca = ''; $('m-usar').disabled = true; $('m-buscar').value = puntos[cual] ? '' : DIR[cual].value;
      $('m-titulo').textContent = cual === 'para' ? '¿Dónde se entrega?' : '¿Dónde se recoge?';
      $('m-aviso').textContent = 'Escribe la zona y elígela, o toca el mapa para marcar el sitio exacto.';
      $('d-mapa').showModal();
      if (!mMapa) { mMapa = R.mapa('m-mapa'); mMapa.on('click', function (x) { marcar(x.latlng.lat, x.latlng.lng); nombrarPunto(); }); }
      if (!TIENDA) pedir('mapas').then(function (r) { $('m-google').hidden = r.puesta || !conCrm(); }).catch(function () { });
      mMapa.invalidateSize(); if (mAlf) { mAlf.remove(); mAlf = null; }
      if (puntos[cual]) marcar(puntos[cual].lat, puntos[cual].lng, 16); else mMapa.setView([10.4806, -66.9036], 12);
    };
  });
  $('f-mapa').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var t = $('m-buscar').value.trim(), x = t; if (!t) return;
    try { x = decodeURIComponent(t); } catch (e) { /* se usa como vino */ }
    var m = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(x) || /(-?\d{1,2}\.\d{3,})\s*,\s*\+?(-?\d{1,3}\.\d{3,})/.exec(x);
    if (m) { marcar(Number(m[1]), Number(m[2]), 17); nombrarPunto(); return; }
    if (/^https?:/.test(t)) { $('m-aviso').textContent = 'Ese enlace corto no trae el punto. Ábrelo, copia los números (10.48, -66.90) y pégalos aquí.'; return; }
    con(ev.submitter || this.querySelector('button'), async function () {
      try {
        var r = (await R.lugares(t)).lista;
        if (!r.length) { $('m-aviso').textContent = 'No lo encontré. Prueba solo con la zona o la avenida, y toca el punto en el mapa.'; return; }
        var z = await r[0].punto(); hallado({ texto: [r[0].titulo, r[0].detalle].filter(Boolean).join(', '), lat: z.lat, lng: z.lng });
      } catch (e) { $('m-aviso').textContent = 'El buscador no respondió. Toca el punto en el mapa.'; }
    });
  });
  $('m-usar').onclick = function () { puntos[cual] = mPunto; puesto[cual] = null; if (!DIR[cual].value.trim() && mCerca) DIR[cual].value = mCerca.slice(0, 200); pintarPuntos(); $('d-mapa').close(); };

  $('m-google').onclick = function () { $('f-google').reset(); $('f-google').querySelector('.error').textContent = ''; $('d-google').showModal(); };
  alGuardar('f-google', async function (e) {
    var k = e.clave.value.trim(); await R.probarGoogle(k); await pedir('clave-mapas', { clave: k });
    $('d-google').close(); $('d-mapa').close(); $('m-google').hidden = true; avisar('Listo: el mapa ya es de Google. Recarga la página para verlo.');
  });

  /* ---------- repartidores ---------- */
  var gMapa, gCapa, gFirma = '';
  function pintarGente() {
    var l = D.repartidores.filter(function (r) { return r.activo; }), v = l.filter(vivo);
    $('g-mapa').hidden = !v.length;
    if (v.length && window.L) {
      if (!gMapa) { gMapa = R.mapa('g-mapa'); gCapa = L.layerGroup().addTo(gMapa); }
      gCapa.clearLayers(); v.forEach(function (r) { L.marker([r.lat, r.lng], { icon: R.moto(true) }).bindTooltip(r.nombre, { permanent: true, direction: 'top', offset: [0, -20] }).addTo(gCapa); });
      var f = v.map(function (r) { return r.id; }).join(); if (f !== gFirma) { gFirma = f; gMapa.invalidateSize(); gMapa.fitBounds(v.map(function (r) { return [r.lat, r.lng]; }), { padding: [50, 50], maxZoom: 15 }); }
    } else gFirma = '';
    cambiar($('gente'), JSON.stringify([l.map(function (r) { return [r, ubicacion(r)[0], vivo(r)]; }), D.pedidos.map(function (p) { return [p.repartidor, p.estado]; })]), function () {
      if (!l.length) { var c = el('div', 'papel'); c.append(vacio('Agrega a tu primer repartidor', 'Le envías su enlace, lo abre en su teléfono y ya puede recibir pedidos.')[0]); return [c]; }
      return l.map(function (r) {
        var a = el('article', 'papel' + (vivo(r) ? ' vivo' : '')), n = D.pedidos.filter(function (p) { return p.repartidor === r.id && abiertoP(p); }).length, t = el('p', 'suave'), c = el('div', 'acciones');
        t.append(el('span', 'punto'), r.prueba && !vivo(r) ? 'Asígnale un pedido y hace la ruta solo' : r.entro && !n && !vivo(r) ? 'Libre ahora' : ubicacion(r)[0]);
        a.append(el('h3', '', r.nombre), el('p', 'suave', junto(r.telefono || 'Sin teléfono', r.vehiculo)), t, par('Lleva ahora', n === 1 ? '1 pedido' : n + ' pedidos'), par('Entregados hoy', r.entregados), par('Efectivo por entregar', R.dinero(r.efectivo)), c);
        if (!r.prueba) c.append(boton(r.entro ? 'Cambiar de teléfono' : 'Enviarle su enlace', r.entro ? '' : 'pri', function () { return enlace(r); }));
        c.append(boton('Corregir', '', async function () { abrirRep(r); }), quitar(r, r.prueba ? 'Ya no podrás usarlo para probar.' : 'Su teléfono queda afuera al momento.'));
        return a;
      });
    });
  }
  function quitar(r, dice) { return boton('Quitar', 'plano', async function () { if (!await seguro('¿Quitar a ' + r.nombre + '? ' + dice, 'Sí, quitar')) return; await pedir('quitar', { id: r.id }); await traer(); }); }
  var editaRep = null;
  function abrirRep(r) {
    var f = $('f-rep-form'); editaRep = r || null; f.reset(); f.querySelector('.error').textContent = '';
    $('r-titulo').textContent = r ? 'Corregir a ' + r.nombre : 'Nuevo repartidor';
    if (r) ['nombre', 'telefono', 'vehiculo'].forEach(function (k) { f.elements[k].value = r[k]; });
    $('d-rep').showModal();
  }
  alGuardar('f-rep-form', async function (e) {
    var v = { nombre: e.nombre.value.trim(), telefono: e.telefono.value.trim(), vehiculo: e.vehiculo.value.trim() }, nuevo = !editaRep;
    if (editaRep) v.id = editaRep.id;
    var r = await pedir('repartidor', v); $('d-rep').close(); await traer(); if (nuevo) await enlace(Object.assign(v, { id: r.id }));
  });
  async function enlace(r, tienda) {
    if (r.entro && !tienda && !await seguro('¿Darle un enlace nuevo a ' + r.nombre + '? Cuando lo abra, su teléfono anterior queda afuera.', 'Sí, darle otro')) return;
    var x = await pedir('enlace', { id: r.id });
    $('e-titulo').textContent = 'Enlace de ' + r.nombre; $('e-enlace').value = x.enlace;
    $('e-wa').href = 'https://wa.me/' + R.whatsapp(r.telefono) + '?text=' + encodeURIComponent('Hola, ' + r.nombre + '. Este es tu enlace de DI RUTA' + (tienda ? ' para pedir envíos y ver por dónde van' : '. Ábrelo en tu teléfono') + ': ' + x.enlace);
    $('d-enlace').showModal();
  }
  $('e-copiar').onclick = function () { copiar($('e-enlace').value); };

  /* ---------- comercios ---------- */
  function pintarComercios() {
    var l = D.comercios.filter(function (c) { return c.activo; });
    cambiar($('v-comercios'), JSON.stringify([l, D.pedidos.map(function (p) { return [p.comercio_id, p.estado]; })]), function () {
      if (!l.length) { var v = el('div', 'papel'); v.append(vacio('Agrega el primer comercio', 'Entra con su enlace, crea sus pedidos y ve por dónde van.')[0]); return [v]; }
      return l.map(function (c) {
        var a = el('article', 'papel'), x = el('div', 'acciones'), n = D.pedidos.filter(function (p) { return p.comercio_id === c.id && abiertoP(p); }).length;
        a.append(el('h3', '', c.nombre), el('p', 'suave', c.telefono || 'Sin teléfono'), el('p', 'suave', c.dir || 'Sin dirección'), par('Pedidos abiertos', n), x);
        x.append(boton(c.entro ? 'Agregar otro teléfono' : 'Enviarle su enlace', c.entro ? '' : 'pri', function () { return enlace(c, true); }), boton('Corregir', '', async function () { abrirCom(c); }), quitar(c, 'Ya no podrá entrar.'));
        return a;
      });
    });
  }
  var editaCom = null;
  function abrirCom(c, con) {
    var f = $('f-com'); editaCom = c || null; f.reset(); f.querySelector('.error').textContent = '';
    puntos.com = c && c.dir_lat != null ? { lat: c.dir_lat, lng: c.dir_lng } : null; pintarPuntos();
    $('c-titulo').textContent = c ? 'Corregir ' + c.nombre : 'Nuevo comercio';
    if (c) ['nombre', 'telefono', 'dir'].forEach(function (k) { f.elements[k].value = c[k]; });
    if (con) Object.keys(con).forEach(function (k) { f.elements[k].value = con[k] || ''; });
    $('d-com').showModal();
  }
  alGuardar('f-com', async function (e) {
    var v = { nombre: e.nombre.value.trim(), telefono: e.telefono.value.trim(), dir: e.dir.value.trim(), punto: puntos.com }, nuevo = !editaCom;
    if (editaCom) v.id = editaCom.id;
    var r = await pedir('comercio', v); $('d-com').close(); await traer(); if (nuevo) await enlace(Object.assign(v, { id: r.id }), true);
  });

  /* ---------- avisar por un pedido ---------- */
  // Con el WhatsApp conectado sale desde DI RUTA. Si no, se abre WhatsApp con el mensaje escrito.
  var porAvisar = null;
  async function abrirAviso(p, para) {
    var x = await pedir('avisar', { pedido: p.id, para: para }), f = $('f-avisar'), t = f.elements.texto, a = $('v-wa');
    if (!x.telefono) throw new Error('Falta su teléfono.');
    porAvisar = { pedido: p.id, para: para }; f.querySelector('.error').textContent = ''; t.value = x.texto;
    $('v-titulo').textContent = 'Avisar a ' + (para === 'comercio' ? p.comercio : p.para); $('v-enviar').hidden = !x.conectado; a.hidden = x.conectado;
    t.oninput = function () { a.href = 'https://wa.me/' + R.whatsapp(x.telefono) + '?text=' + encodeURIComponent(t.value); }; t.oninput();
    $('d-avisar').showModal();
  }
  $('v-wa').onclick = function () { $('d-avisar').close(); };
  alGuardar('f-avisar', async function (e) { await pedir('avisar', Object.assign({ texto: e.texto.value }, porAvisar)); $('d-avisar').close(); avisar('Aviso enviado.'); await traer(); });

  /* ---------- CRM ---------- */
  var crm = TIENDA ? null : window.DiRutaCRM({
    $: $, pedir: pedir, bajar: api.bajar, boton: boton, con: con, cambiar: cambiar, avisar: avisar, seguro: seguro, vacio: vacio, junto: junto, chica: chica, alGuardar: alGuardar, NOMBRE: NOMBRE,
    abrirPedido: function (x) { abrirPedido(null, x); }, abrirCom: abrirCom,
    verPedido: function (p) { var d = new Date(p.creado - 4 * 3600000).toISOString().slice(0, 10); if (d < $('desde').value) $('desde').value = d; ['q-texto', 'q-estado', 'q-rep', 'q-hora'].forEach(function (k) { $(k).value = ''; }); elegido = p.id; detalle = null; ir('pedidos'); document.body.classList.add('abierta'); }
  });

  /* ---------- cobros ---------- */
  var conCosto = null;
  function abrirPrecio(p) {
    var f = $('f-precio'); conCosto = p.id; f.reset(); f.querySelector('.error').textContent = '';
    f.elements.precio.value = p.precio == null ? '' : String(p.precio).replace('.', ','); f.elements.pagado.value = p.envio_pagado ? '1' : ''; $('d-precio').showModal();
  }
  alGuardar('f-precio', async function (e) { await pedir('precio', { pedido: conCosto, precio: leer(e, 'precio'), pagado: !!e.pagado.value }); $('d-precio').close(); await traer(); });
  function neto(p) { return (p.cobrado || 0) - (p.envio_pagado ? 0 : p.precio || 0); }
  function suma(l, de) { return Math.round(l.reduce(function (a, p) { return a + Math.round(de(p) * 100); }, 0)) / 100; }
  function grupos(l, k) { var g = {}; l.forEach(function (p) { (g[p[k]] = g[p[k]] || []).push(p); }); return Object.keys(g).map(function (id) { return [Number(id), g[id]]; }); }
  function persona(id) { return Q.personas.filter(function (x) { return x.id === id; })[0] || { id: id, nombre: 'Sin nombre' }; }
  function cerrar(tipo, id, l, monto, pregunta, si) { return boton(si, 'pri', async function () { if (!await seguro(pregunta, 'Sí, anotarlo')) return; try { await pedir('cuenta', { tipo: tipo, persona: id, pedidos: l.map(function (p) { return p.id; }), monto: monto }); avisar('Quedó anotado.'); } finally { await traer(); } }); }
  function detalleDe(l, linea) { var d = el('details'), s = el('summary', '', l.length === 1 ? 'Ver el pedido' : 'Ver los ' + l.length + ' pedidos'); d.append(s); l.forEach(function (p) { var f = el('div', 'linea'), t = el('span', '', p.para + ', ' + fecha(p.cerrado)); f.append(t, linea(p)); d.append(f); }); return d; }
  function pintarCobros() {
    if (!Q) return cambiar($('v-cobros'), '', function () { return [el('p', 'suave', 'Buscando las cuentas…')]; });
    cambiar($('v-cobros'), JSON.stringify(Q), function () {
      var salida = [], caja = Q.pedidos.filter(function (p) { return p.pago === 'efectivo' && !p.rendicion; }), debe = Q.pedidos.filter(function (p) { return !p.liquidacion && p.comercio_id; });
      function bloque(t, l) { var g = el('div', 'gente'); if (l.length) g.append.apply(g, l); salida.push(el('h2', '', t), l.length ? g : el('p', 'suave', 'Nada pendiente.')); }
      if (!TIENDA) bloque('Efectivo en manos de repartidores', grupos(caja, 'repartidor').map(function (g) {
        var a = el('article', 'papel'), x = persona(g[0]), m = suma(g[1], function (p) { return p.cobrado; }), c = el('div', 'acciones');
        c.append(cerrar('rendicion', x.id, g[1], m, '¿' + x.nombre + ' ya te entregó ' + R.dinero(m) + '?', 'Ya me lo entregó'));
        a.append(el('h3', '', x.nombre), el('p', 'monto', R.dinero(m)), detalleDe(g[1], function (p) { return el('b', '', R.dinero(p.cobrado)); }), c); return a;
      }));
      bloque(TIENDA ? 'Por pagarte' : 'Cuentas con los comercios', grupos(debe, 'comercio_id').map(function (g) {
        var a = el('article', 'papel'), x = persona(g[0]), m = suma(g[1], neto), c = el('div', 'acciones'), falta = g[1].filter(function (p) { return p.precio == null; }).length;
        a.append(el('h3', '', x.nombre), el('p', 'monto', R.dinero(Math.abs(m))), el('p', 'suave', m >= 0 ? (TIENDA ? 'DI RUTA te debe' : 'Se le debe') : TIENDA ? 'Le debes a DI RUTA' : 'Le debe a DI RUTA'),
          par('Cobrado a sus clientes', R.dinero(suma(g[1], function (p) { return p.cobrado || 0; }))), par('Envíos por descontar', R.dinero(suma(g[1], function (p) { return p.envio_pagado ? 0 : p.precio || 0; }))));
        if (falta) a.append(el('p', 'error', falta === 1 ? '1 pedido todavía no tiene costo de envío.' : falta + ' pedidos todavía no tienen costo de envío.'));
        a.append(detalleDe(g[1], function (p) { return TIENDA ? el('b', '', R.dinero(neto(p))) : boton(p.precio == null ? 'Poner costo' : R.dinero(neto(p)), 'plano', async function () { abrirPrecio(p); }); }));
        if (!TIENDA) { c.append(cerrar('liquidacion', x.id, g[1], m, m >= 0 ? '¿Ya le pagaste ' + R.dinero(m) + ' a ' + x.nombre + '?' : '¿' + x.nombre + ' ya pagó ' + R.dinero(-m) + '?', m >= 0 ? 'Ya le pagué' : 'Ya me pagó')); a.append(c); }
        return a;
      }));
      if (Q.cuentas.length) {
        var h = el('div', 'papel partes'); Q.cuentas.forEach(function (c) {
          var li = el('div', 'asig'), t = el('div'), n = persona(c.persona).nombre; li.style.padding = '12px 0';
          t.append(el('b', '', c.tipo === 'rendicion' ? n + ' entregó ' + R.dinero(c.monto) : c.monto >= 0 ? 'Pagado a ' + n + ': ' + R.dinero(c.monto) : n + ' pagó ' + R.dinero(-c.monto)), el('span', '', fecha(c.cuando) + ' · ' + (c.cuantos === 1 ? '1 pedido' : c.cuantos + ' pedidos')));
          li.append(t); if (!TIENDA) li.append(boton('Deshacer', 'plano', async function () { if (!await seguro('¿Deshacer esta cuenta? Sus pedidos vuelven a quedar pendientes.', 'Sí, deshacer')) return; await pedir('deshacer', { cuenta: c.id }); await traer(); })); h.append(li);
        });
        salida.push(el('h2', '', 'Últimas cuentas cerradas'), h);
      }
      return salida;
    });
  }

  function pintarAvance() {
    var P = window.DIRUTA;
    $('bajada').textContent = P.filter(function (x) { return x[2]; }).length + ' de ' + P.length + ' partes listas';
    cambiar($('partes'), 'x', function () { return P.map(function (x) { var li = el('li'), d = el('div'); d.append(el('b', '', x[0]), el('span', '', x[1])); li.append(d, el('span', 'e ' + (x[2] ? 'bien' : ''), x[2] ? 'Lista' : 'Por hacer')); return li; }); });
  }

  /* ---------- abrir ---------- */
  var codigo = TIENDA && !R.COMO && (/#entrar=([0-9a-f]{64})$/.exec(location.hash) || [])[1];
  pintar();
  if (codigo) {
    var limpia = function () { history.replaceState(null, '', location.pathname + location.search); };
    api.pedir('invitacion', { codigo: codigo }).then(function (r) {
      var v = vacio('Hola, ' + r.nombre, 'Aquí pides tus envíos y ves por dónde van. ' + R.avisoIphone, boton('Entrar', 'pri', async function () { var x = await api.pedir('aceptar', { codigo: codigo }); localStorage.setItem(api.LLAVE, x.llave); limpia(); $('falla').hidden = true; await traer(); }));
      $('falla').replaceChildren.apply($('falla'), v); $('falla').hidden = false;
    }).catch(function (e) { limpia(); if (localStorage.getItem(api.LLAVE)) traer(); else { $('falla').textContent = e.message; $('falla').hidden = false; } });
  } else traer();
})();
