(function () {
  'use strict';
  // Justo después de publicar, el navegador puede juntar la pantalla vieja con este programa nuevo (o al revés): se pone al día solo.
  var VERSION = '__VERSION__', mia = document.currentScript, puesta = (/\?v=(\d+)/.exec(mia.src) || [])[1];
  if (/^\d+$/.test(VERSION) && puesta !== VERSION) {
    var intento = 0;
    try { intento = Number(sessionStorage.getItem('crm_al_dia')) || 0; sessionStorage.setItem('crm_al_dia', intento + 1); } catch (e) { intento = 1; }
    document.body.textContent = 'Actualizando el CRM…';
    setTimeout(function () {
      Promise.all([location.href, mia.src].map(function (u) { return fetch(u, { cache: 'reload' }); })).catch(function () { /* sin internet: se intenta otra vez */ }).then(function () { location.reload(); });
    }, intento ? 10000 : 0);
    return;
  }
  try { sessionStorage.removeItem('crm_al_dia'); } catch (e) { /* no se guardó */ }
  var $ = function (id) { return document.getElementById(id); };
  var REDES = { whatsapp: 'WhatsApp', instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok' };
  var MARCAS = { aura: 'AURA MARKET', italiana: 'Italiana de Fragancias' };
  var CORTAS = { aura: 'AURA', italiana: 'Italiana' };
  var EMBUDOS = { ventas: 'Ventas', pagos: 'Cruce de pagos', logistica: 'Logística' };
  var ESTADOS = { abierto: 'Abierto', ganado: 'Ganado', perdido: 'Perdido', abandonado: 'Abandonado' };
  var VISTAS = [['', 'Todo'], ['sinleer', 'No leído'], ['espera', 'Por responder'], ['mias', 'Míos']];
  var ORDENES = [['', 'Más recientes'], ['viejos', 'Más viejos'], ['espera', 'Más espera']];
  var TIEMPOS = [['', 'Sin responder'], ['menos15', 'Menos de 15 min'], ['de15a60', '15 min a 1 hora'], ['de1a24h', '1 a 24 horas'], ['de1a7d', '1 a 7 días'], ['mas7d', 'Más de 7 días']];
  var PRIORIDADES = [['', 'Prioridad'], ['alta', 'Prioridad alta'], ['media', 'Prioridad media'], ['baja', 'Prioridad baja']];
  var FILTROS = ['canal', 'etapa', 'orden', 'tiempo', 'prioridad', 'etiqueta'];
  var SECCIONES = [
    ['hoy', 'Hoy', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3.500 2', 'Hoy'],
    ['tablero', 'Tablero', 'M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z', 'Tablero'],
    ['chats', 'Conversaciones', 'M4 5h16v11H9l-5 4z', 'Chats'],
    ['contactos', 'Contactos', 'M5 3h14v18H5zM9 17c0-4 6-4 6 0M12 11.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', 'Clientes'],
    ['embudos', 'Oportunidades', 'M3 5h18l-7 8v7l-4-2v-5z', 'Ventas'],
    ['equipo', 'Equipo', 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-6 12-6 12 0M16 5.5a3 3 0 0 1 0 5.5M18 14c2 .7 3 2.500 3 5', 'Equipo'],
    ['ajustes', 'Configuración', 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM9 19.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z', 'Ajustes']
  ];
  var LLAVE = AccesoCrm.LLAVE, MARCA = 'aurita_crm_marca';
  var servidor = '', yo = null, marca = '', seccion = '', vista = '', embudo = 'ventas', abierta = null, tarjeta = null;
  var cambio = -1, como = '', comoN = '', lista = [], fichas = [], urgente = 0, relojQr = 0, turno = 0, ocupado = false;

  // «Ver como» se elige en la barra de Somos Aurita y vale para toda la plataforma. El servidor solo se lo permite a quien administra.
  try { var visto = JSON.parse(sessionStorage.getItem('hub_como')); if (visto && visto.u) { como = visto.u; comoN = visto.n; } } catch (e) { /* sin nadie elegido */ }

  // Todo lo que escribe un cliente entra como texto, nunca como HTML.
  function crear(etiqueta, clase, texto) {
    var e = document.createElement(etiqueta);
    if (clase) e.className = clase;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }
  function con(e) { [].slice.call(arguments, 1).forEach(function (h) { if (h) e.appendChild(h); }); return e; }
  function opciones(select, pares, valor) {
    select.textContent = '';
    pares.forEach(function (p) { var o = crear('option', '', p[1]); o.value = p[0]; select.appendChild(o); });
    select.value = valor || '';
  }
  function iguales(l) { return l.map(function (x) { return [x, x]; }); }
  function pastillas(caja, pares, actual, alTocar) {
    caja.textContent = '';
    pares.forEach(function (p) {
      var b = crear('button', '', p[1]);
      b.setAttribute('aria-pressed', p[0] === actual);
      b.onclick = function () { alTocar(p[0]); };
      caja.appendChild(b);
    });
  }
  function hora(n) {
    if (n < 1100000000000) return ''; // con etiqueta, pero sin mensajes
    var d = new Date(n), hoy = new Date().toDateString() === d.toDateString();
    return d.toLocaleString('es-VE', hoy ? { hour: 'numeric', minute: '2-digit' } : { day: 'numeric', month: 'short' });
  }
  function fecha(n) { return new Date(n).toLocaleString('es-VE', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); }
  function dinero(n) { return '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function bolivares(n) { return 'Bs ' + Number(n || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function duracion(ms) { var m = Math.round(ms / 60000); return m < 1 ? '< 1 min' : m < 60 ? m + ' min' : m < 1440 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' d'; }
  function iniciales(n) { return (String(n).split(' · ')[0].match(/[\p{L}\p{N}]+/gu) || ['?']).slice(0, 2).map(function (x) { return Array.from(x)[0]; }).join('').toUpperCase(); }
  function cara(nombre, chica) { var c = crear('span', 'cara' + (chica ? ' chica' : ''), iniciales(nombre)); c.title = nombre; return c; }
  function nombreDe(usuario) { var x = yo.equipo.filter(function (p) { return p.usuario === usuario; })[0]; return x ? x.nombre : usuario; }
  function companeros() { return yo.equipo.filter(function (p) { return p.marcas.indexOf(marca) >= 0; }); }
  // Las etiquetas que el equipo ya usa en WhatsApp Business, con un color parecido para cada una.
  function etiquetasDeMarca() {
    var t = {};
    yo.canales.forEach(function (c) { if (c.marca === marca) (c.etiquetas || []).forEach(function (e) { t[e.nombre] = e.color; }); });
    return t;
  }
  function etiquetas(lista) {
    if (!lista || !lista.length) return null;
    var t = etiquetasDeMarca(), caja = crear('span', 'etiquetas');
    lista.forEach(function (n) { var e = crear('span', '', n); e.style.setProperty('--tono', ((t[n] || 0) * 137) % 360); caja.appendChild(e); });
    return caja;
  }
  var GENEROS = { mujer: 'Mujer', hombre: 'Hombre' };
  function origen(c) { return REDES[c.tipo] + ' · ' + c.canal; }
  // Igual que en Next: avisa a los 5 minutos y marca atraso a los 15.
  function reloj(desde) {
    if (!desde) return null;
    var ms = Date.now() - desde, e = crear('span', 'reloj' + (ms > 900000 ? ' tarde' : ms > 300000 ? ' pronto' : ''), duracion(ms));
    e.title = 'Tiempo esperando respuesta';
    return e;
  }

  function pedir(metodo, ruta, cuerpo) {
    if (como && metodo !== 'GET') return Promise.reject(new Error('Estás viendo como ' + comoN + ': aquí no se cambia nada.'));
    if (como) ruta += (ruta.indexOf('?') < 0 ? '?' : '&') + 'como=' + encodeURIComponent(como);
    return fetch(servidor + '/api/' + ruta, {
      method: metodo,
      headers: { authorization: 'Bearer ' + localStorage.getItem(LLAVE), 'content-type': 'application/json' },
      body: cuerpo && JSON.stringify(cuerpo)
    }).catch(function () { throw new Error('Sin conexión. Revisa tu internet.'); }).then(function (r) {
      return r.json().then(function (j) {
        if (r.status === 401) { localStorage.removeItem(LLAVE); if (yo) { yo = null; entrar(); } }
        if (!r.ok) throw Object.assign(new Error(j.error || 'Algo falló. Intenta de nuevo.'), { estado: r.status });
        return j;
      });
    });
  }
  // Bloquea el botón mientras trabaja y muestra el error junto al formulario.
  function trabajar(boton, donde, tarea) {
    boton.disabled = true;
    donde.textContent = '';
    return tarea().catch(function (e) { donde.textContent = e.message; }).then(function () { boton.disabled = false; });
  }
  function avisar(e) { $('aviso').textContent = e.message; $('aviso').hidden = false; }

  function puerta(error) {
    $('app').hidden = true;
    $('puerta').hidden = false;
    $('f-llave').hidden = !servidor;
    $('puerta-texto').textContent = servidor ? 'Entra con tu usuario y clave de Somos Aurita.' : 'El CRM todavía no está encendido.';
    if (!$('usuario').value) $('usuario').value = localStorage.getItem('hub_usuario') || '';
    $('puerta-error').textContent = error || '';
  }

  /* ---------- marca y menú ---------- */
  function elegirMarca(m) {
    marca = m;
    if (!como) localStorage.setItem(MARCA, m);
    $('marca-nombre').textContent = '';
    con($('marca-nombre'), crear('span', 'largo', MARCAS[m]), crear('span', 'corto', CORTAS[m]));
    $('marca-yo').textContent = yo.nombre;
    $('marcas').hidden = true;
    $('b-marca').setAttribute('aria-expanded', false);
    $('b-marca').disabled = yo.marcas.length < 2;
    $('marcas').textContent = '';
    yo.marcas.forEach(function (x) {
      var b = crear('button', '', MARCAS[x]);
      b.setAttribute('aria-current', x === m);
      b.onclick = function () { elegirMarca(x); ir(seccion); };
      $('marcas').appendChild(b);
    });
    cerrarChat();
    pintarFiltros();
  }
  $('b-marca').onclick = function () { var v = $('marcas').hidden; $('marcas').hidden = !v; this.setAttribute('aria-expanded', v); };
  document.addEventListener('click', function (ev) { if (!$('cuenta').contains(ev.target)) { $('marcas').hidden = true; $('b-marca').setAttribute('aria-expanded', false); } });

  function pintarMenu() {
    $('secciones').textContent = '';
    SECCIONES.forEach(function (s) {
      if (s[0] === 'equipo' && !yo.admin) return;
      var b = crear('button'), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('aria-hidden', 'true');
      p.setAttribute('d', s[2]);
      svg.appendChild(p);
      con(b, svg, crear('span', 'largo', s[1]), crear('span', 'corto', s[3]), s[0] === 'hoy' && urgente ? crear('span', 'globo', urgente > 99 ? '99+' : urgente) : null);
      b.title = s[1];
      b.setAttribute('aria-current', s[0] === seccion);
      b.onclick = function () { ir(s[0]); };
      $('secciones').appendChild(b);
    });
  }
  var CARGAR = { hoy: cargarHoy, tablero: function () { return modo ? cargarSemana() : cargarTablero(); }, chats: function () { return cargarLista(); }, contactos: cargarContactos, embudos: cargarEmbudo, equipo: cargarEquipo, ajustes: function () { cargarSaber(); return cargarAjustes(); } };
  function ir(s) {
    seccion = s;
    SECCIONES.forEach(function (x) { $('s-' + x[0]).hidden = x[0] !== s; });
    pintarMenu();
    relojQr++;
    $('qr').hidden = true;
    contarUrgente();
    return CARGAR[s]().catch(avisar);
  }
  // Clientes con más de 15 minutos esperando y tareas de hoy o vencidas.
  function contarUrgente() {
    var de = marca;
    return pedir('GET', 'pendientes?marca=' + marca).then(function (r) {
      if (de !== marca || urgente === r.esperan + r.tareas) return;
      urgente = r.esperan + r.tareas;
      pintarMenu();
    }).catch(function () {});
  }

  /* ---------- hoy ---------- */
  function dia(n) { return new Date(Date.now() - 14400000 + (n || 0) * 86400000).toISOString().slice(0, 10); } // en Venezuela
  function cuando(vence) {
    var d = new Date(vence - 14400000).toISOString().slice(0, 10), hoy = dia();
    var texto = d < hoy ? 'Vencida: ' + hora(vence) : d === hoy ? 'Hoy' : d === dia(1) ? 'Mañana' : hora(vence);
    return crear('span', 'reloj' + (d < hoy ? ' tarde' : d === hoy ? ' pronto' : ''), texto);
  }
  function renglon(c, senal, detalle, acciones) {
    var caja = crear('div', 'renglon'), n = crear('button', 'enlace', c.nombre || 'Cliente sin nombre'), pie = crear('div', 'acciones');
    n.onclick = function () { irAlChat(c.id); };
    con(caja, con(crear('div', 'fila'), n, senal), crear('p', '', detalle), crear('small', '', [origen(c), c.etapa, c.asignado ? nombreDe(c.asignado) : 'Sin asignar'].join(' · ')));
    if (!como) acciones.forEach(function (a) { var b = boton(pie, a[0], function () { b.disabled = true; a[1]().then(function () { return Promise.all([cargarHoy(), contarUrgente()]); }).catch(function (e) { b.disabled = false; avisar(e); }); }); });
    return pie.children.length ? con(caja, pie) : caja;
  }
  function llenar(caja, filas, vacio) {
    caja.textContent = '';
    if (!filas.length) caja.appendChild(crear('p', 'nada', vacio));
    filas.forEach(function (f) { caja.appendChild(f); });
  }
  function cargarHoy() {
    var de = marca, elegida = $('h-persona').value;
    $('h-persona').hidden = !yo.admin;
    opciones($('h-persona'), [['', 'Todo el equipo']].concat(companeros().map(function (p) { return [p.usuario, p.nombre]; })), elegida);
    if ($('h-persona').selectedIndex < 0) $('h-persona').value = '';
    pintarAvisos();
    return pedir('GET', 'hoy?' + new URLSearchParams({ marca: marca, asignado: yo.admin ? $('h-persona').value : '' })).then(function (r) {
      if (de !== marca) return;
      $('h-n-espera').textContent = r.espera.length + (r.espera.length === 100 ? '+' : '');
      $('h-n-tareas').textContent = r.tareas.length;
      $('h-n-retomar').textContent = r.porRetomar;
      llenar($('h-espera'), r.espera.map(function (c) {
        return renglon(c, reloj(c.espera), c.ultimo_texto, [['No necesita respuesta', function () { return pedir('POST', 'atendido', { id: c.id }); }]]);
      }), 'Nadie está esperando.');
      if (r.viejas) $('h-espera').appendChild(crear('p', 'suave', 'Además hay ' + r.viejas + ' sin contestar desde hace más de una semana. Están en Conversaciones, en «Por responder».'));
      llenar($('h-tareas'), r.tareas.map(function (t) {
        return renglon(t, cuando(t.vence), t.texto, [['Hecha', function () { return pedir('POST', 'tarea-hecha', { id: t.id, tarea: t.tarea }); }]]);
      }), 'No hay tareas para esta semana.');
      llenar($('h-retomar'), r.retomar.map(function (c) {
        return renglon(c, crear('span', 'reloj', 'Hace ' + duracion(Date.now() - c.ultimo)), c.consejo + (c.valor ? ' Vale ' + dinero(c.valor) + '.' : ''), [['Recordar en 3 días', function () { return pedir('POST', 'tarea', { id: c.id, texto: c.consejo, dia: dia(3) }); }]]);
      }), 'Ninguna venta se está enfriando.');
      if (r.porRetomar > r.retomar.length) $('h-retomar').appendChild(crear('p', 'suave', 'Se muestran ' + r.retomar.length + ' de ' + r.porRetomar + ', primero las de más valor.'));
    });
  }
  $('h-persona').onchange = function () { cargarHoy().catch(avisar); };

  /* Avisos en el teléfono o la computadora, aunque Somos Aurita esté cerrado. */
  var puedeAvisar = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  function notaAvisos(t) { $('h-nota').textContent = t; $('h-nota').hidden = !t; }
  function suscribir() {
    return Promise.all([navigator.serviceWorker.register('sw.js').then(function () { return navigator.serviceWorker.ready; }), pedir('GET', 'avisos')]).then(function (r) {
      var b = atob(r[1].llave.replace(/-/g, '+').replace(/_/g, '/')), llave = Uint8Array.from(b, function (c) { return c.charCodeAt(0); });
      return r[0].pushManager.getSubscription().then(function (s) { return s || r[0].pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: llave }); });
    }).then(function (s) { return pedir('POST', 'avisos', { punto: s.endpoint }); });
  }
  function pintarAvisos() {
    var b = $('h-avisos'), si = localStorage.getItem('aurita_crm_avisos') === yo.usuario && puedeAvisar && Notification.permission === 'granted';
    b.hidden = !!como || !yo.usuario;
    b.textContent = si ? 'Quitar avisos de este equipo' : 'Avisarme en este equipo';
    b.onclick = function () {
      notaAvisos('');
      if (!puedeAvisar) return notaAvisos(/iPhone|iPad/.test(navigator.userAgent) ? 'En el iPhone, primero toca Compartir y «Agregar a inicio». Abre Somos Aurita desde ese ícono y activa los avisos ahí.' : 'Este navegador no puede recibir avisos. Prueba con Chrome.');
      b.disabled = true;
      (si ? navigator.serviceWorker.ready.then(function (r) { return r.pushManager.getSubscription(); }).then(function (s) {
        if (s) return pedir('POST', 'quitar-avisos', { punto: s.endpoint }).then(function () { return s.unsubscribe(); });
      }).then(function () { localStorage.removeItem('aurita_crm_avisos'); notaAvisos('Listo: este equipo ya no recibe avisos.'); })
        : Notification.requestPermission().then(function (p) {
          if (p !== 'granted') throw new Error('El navegador no dio permiso. Actívalo en el candado de la barra de direcciones.');
          return suscribir();
        }).then(function () { localStorage.setItem('aurita_crm_avisos', yo.usuario); notaAvisos('Listo. De 8 a. m. a 8 p. m. te aviso cuando un cliente tuyo lleve más de 15 minutos esperando o te toque una tarea.'); }))
        .catch(function (e) { notaAvisos(e.message); }).then(function () { b.disabled = false; pintarAvisos(); });
    };
  }

  /* ---------- tablero ---------- */
  function fila(celdas, cabeza) {
    var tr = crear('tr');
    celdas.forEach(function (c, i) { tr.appendChild(con(crear(cabeza ? 'th' : 'td', i ? 'num' : '', c.nodeType ? undefined : c), c.nodeType ? c : null)); });
    return tr;
  }
  function juntar(filas, por) {
    var g = {};
    filas.forEach(function (x) {
      var k = por(x), a = g[k] || (g[k] = { k: k, n: 0, abierto: 0, ganado: 0, perdido: 0, abandonado: 0, valor: 0, esperan: 0, atrasados: 0, respuesta: 0, respondidos: 0, vendido: 0 });
      // Otra compra del mismo cliente suma en el embudo y en lo vendido, pero no es otro lead.
      a.n += x.otra ? 0 : x.n; a[x.estado] += x.n; a.valor += x.valor;
      if (x.estado === 'ganado') a.vendido += x.valor;
      ['esperan', 'atrasados', 'respuesta', 'respondidos'].forEach(function (c) { a[c] += x[c]; });
    });
    return Object.keys(g).map(function (k) { return g[k]; }).sort(function (a, b) { return b.n - a.n; });
  }
  // El resumen es de todos; el reporte de la semana, de quien administra.
  var modo = '', semana = null;
  function cabezaTablero() {
    if (!yo.admin) modo = '';
    $('t-modos').hidden = !yo.admin;
    pastillas($('t-modos'), [['', 'Resumen'], ['semana', 'Semana']], modo, function (m) { modo = m; CARGAR.tablero().catch(avisar); });
    $('t-resumen').hidden = $('t-dias').hidden = !!modo;
    $('t-semana').hidden = $('r-atras').hidden = $('r-copiar').hidden = !modo;
  }
  function corta(n) { return new Date(n - 14400000).toLocaleDateString('es-VE', { day: 'numeric', month: 'short', timeZone: 'UTC' }); }
  function barras(caja, pares, vacio) {
    var tope = Math.max.apply(null, [1].concat(pares.map(function (x) { return x[1]; })));
    caja.textContent = '';
    if (!pares.length) caja.appendChild(crear('p', 'nada', vacio));
    pares.forEach(function (x) { var i = crear('i'); i.style.width = x[1] / tope * 100 + '%'; con(caja, con(crear('div', 'barra'), crear('span', '', x[0]), con(crear('span'), x[1] ? i : null), crear('span', '', x[1]))); });
  }
  var CIFRAS = [
    ['leads', 'Clientes nuevos', String], ['respuestas', 'Respuestas dadas', String], ['mediana', 'Tardan en responder', function (n, x) { return x.respuestas ? duracion(n) : '—'; }, -1],
    ['rapidas', 'Respondidas en 15 min', function (n, x) { return x.respuestas ? Math.round(n / x.respuestas * 100) + '%' : '—'; }],
    ['ganados', 'Ventas ganadas', String], ['vendido', 'Vendido en el CRM', dinero], ['perdidos', 'Ventas perdidas', String, -1], ['hechas', 'Tareas hechas', String]
  ];
  function cargarSemana() {
    var de = marca, atras = $('r-atras').value || '0';
    cabezaTablero();
    if (!$('r-atras').options.length) opciones($('r-atras'), [['0', 'Esta semana'], ['1', 'Semana pasada'], ['2', 'Hace 2 semanas'], ['3', 'Hace 3 semanas']], '0');
    return pedir('GET', 'reporte?marca=' + marca + '&atras=' + atras).then(function (r) {
      if (de !== marca || !modo || atras !== $('r-atras').value) return;
      semana = r;
      $('r-cifras').textContent = '';
      CIFRAS.forEach(function (c) { con($('r-cifras'), con(crear('div'), crear('b', '', c[2](r.esta[c[0]], r.esta)), crear('span', '', c[1]), crear('small', '', 'Antes: ' + c[2](r.antes[c[0]], r.antes)))); });
      tabla($('r-personas'), ['Persona', 'Respuestas', 'Tardan', 'En 15 min', 'Esperan ahora', 'Ganadas', 'Perdidas', 'Tareas hechas', 'Vencidas'], r.personas.map(function (x) {
        return [x.quien ? nombreDe(x.quien) : 'Sin asignar', x.respuestas, x.respuestas ? duracion(x.mediana) : '—', x.respuestas ? Math.round(x.rapidas / x.respuestas * 100) + '%' : '—', x.esperan, x.ganados, x.perdidos, x.hechas, x.vencidas];
      }));
      barras($('r-motivos'), r.motivos, 'Ninguna venta se marcó como perdida.');
      var h = {}; r.horas.forEach(function (x) { h[x.hora] = x.n; });
      var usadas = Object.keys(h).map(Number), lista = [];
      if (usadas.length) for (var i = Math.min.apply(null, usadas); i <= Math.max.apply(null, usadas); i++) lista.push([(i % 12 || 12) + (i < 12 ? ' a. m.' : ' p. m.'), h[i] || 0]);
      barras($('r-horas'), lista, 'Todavía no hay mensajes.');
    });
  }
  $('r-atras').onchange = function () { cargarSemana().catch(avisar); };
  $('r-copiar').onclick = function () {
    if (!semana) return;
    var r = semana, b = this, l = ['*' + MARCAS[marca] + ' · semana del ' + corta(r.desde) + ' al ' + corta(r.hasta - 1) + '*', ''];
    CIFRAS.forEach(function (c) { l.push(c[1] + ': ' + c[2](r.esta[c[0]], r.esta) + ' (antes ' + c[2](r.antes[c[0]], r.antes) + ')'); });
    l.push('', '*Cada persona*');
    r.personas.forEach(function (x) { l.push((x.quien ? nombreDe(x.quien) : 'Sin asignar') + ': ' + x.respuestas + ' respuestas' + (x.respuestas ? ', tarda ' + duracion(x.mediana) : '') + ', ' + x.esperan + ' esperando ahora, ' + x.ganados + ' ganadas'); });
    if (r.motivos.length) l.push('', '*Por qué se perdieron*', r.motivos.map(function (x) { return x[0] + ': ' + x[1]; }).join(', '));
    navigator.clipboard.writeText(l.join('\n')).then(function () { b.textContent = 'Copiado'; setTimeout(function () { b.textContent = 'Copiar reporte'; }, 2000); }, function () { avisar({ message: 'El navegador no dejó copiar.' }); });
  };
  function cargarTablero() {
    cabezaTablero();
    var de = marca;
    return pedir('GET', 'tablero?marca=' + marca + '&dias=' + $('t-dias').value).then(function (r) {
      if (de !== marca || modo) return;
      var t = juntar(r, function () { return 'todo'; })[0] || juntar([{ n: 0, estado: 'abierto', valor: 0, esperan: 0, atrasados: 0, respuesta: 0, respondidos: 0 }], function () { return ''; })[0];
      var cerrados = t.ganado + t.perdido + t.abandonado;
      $('t-cifras').textContent = '';
      [[t.n, 'Leads'], [t.abierto, 'Abiertos'], [t.ganado, 'Ganados'], [cerrados ? Math.round(t.ganado / cerrados * 100) + '%' : '—', 'Ganados de los cerrados'], [dinero(t.vendido), 'Vendido'], [t.esperan, 'Esperan respuesta'], [t.atrasados, 'Con más de 15 min'], [t.respondidos ? duracion(t.respuesta / t.respondidos) : '—', 'Primera respuesta']].forEach(function (c) {
        $('t-cifras').appendChild(con(crear('div', c[1] === 'Con más de 15 min' && t.atrasados ? 'mal' : ''), crear('b', '', c[0]), crear('span', '', c[1])));
      });
      var abiertos = r.filter(function (x) { return x.estado === 'abierto'; }), porEtapa = {};
      juntar(abiertos, function (x) { return x.etapa; }).forEach(function (x) { porEtapa[x.k] = x; });
      var tope = Math.max.apply(null, [1].concat(Object.keys(porEtapa).map(function (k) { return porEtapa[k].abierto; })));
      $('t-embudo').textContent = '';
      yo.embudos.ventas.forEach(function (e) {
        var x = porEtapa[e] || { abierto: 0, valor: 0 }, i = crear('i');
        i.style.width = x.abierto / tope * 100 + '%';
        $('t-embudo').appendChild(con(crear('div', 'barra'), crear('span', '', e), con(crear('span'), x.abierto ? i : null), crear('span', '', x.abierto + (x.valor ? ' · ' + dinero(x.valor).replace(/\.\d\d$/, '') : ''))));
      });
      tabla($('t-origen'), ['Llegó por', 'Total', 'Abiertos', 'Ganados', 'Perdidos', 'Vendido'], juntar(r, function (x) { return origen(x) + (x.anuncio ? ' · Anuncio: ' + x.anuncio : ''); }).map(function (x) { return [x.k, x.n, x.abierto, x.ganado, x.perdido + x.abandonado, dinero(x.vendido)]; }));
      tabla($('t-personas'), ['Persona', 'Leads', 'Por responder', 'Primera respuesta', 'Ganados', 'Vendido'], juntar(r, function (x) { return x.asignado; }).map(function (x) { return [x.k ? nombreDe(x.k) : 'Sin asignar', x.n, x.esperan, x.respondidos ? duracion(x.respuesta / x.respondidos) : '—', x.ganado, dinero(x.vendido)]; }));
    });
  }
  function tabla(donde, cabeza, filas) {
    donde.textContent = '';
    donde.appendChild(con(crear('thead'), fila(cabeza, true)));
    var b = donde.appendChild(crear('tbody'));
    filas.forEach(function (f) { b.appendChild(fila(f)); });
    if (!filas.length) b.appendChild(fila(['Todavía no hay leads en este período.'])).firstChild.colSpan = cabeza.length;
  }
  $('t-dias').onchange = function () { cargarTablero().catch(avisar); };

  /* ---------- conversaciones ---------- */
  function pintarFiltros() {
    pastillas($('vistas'), VISTAS.filter(function (v) { return v[0] !== 'mias' || yo.usuario; }), vista, function (v) { vista = v; pintarFiltros(); cargarLista().catch(avisar); });
    opciones($('f-canal'), [['', 'Cuentas']].concat(yo.canales.filter(function (c) { return c.marca === marca; }).map(function (c) { return [c.id, REDES[c.tipo] + ' · ' + c.nombre]; })), $('f-canal').value);
    if ($('f-canal').selectedIndex < 0) $('f-canal').value = '';
    var e = Object.keys(etiquetasDeMarca()).sort();
    opciones($('f-etiqueta'), [['', 'Etiquetas de WhatsApp']].concat(iguales(e)), $('f-etiqueta').value);
    if ($('f-etiqueta').selectedIndex < 0) $('f-etiqueta').value = '';
    $('f-etiqueta').hidden = !e.length;
  }
  function cargarLista(antes) {
    var mio = ++turno, q = { marca: marca, buscar: $('buscar').value.trim(), antes: antes || '' };
    FILTROS.forEach(function (f) { q[f] = $('f-' + f).value; });
    $('f-quitar').hidden = !vista && !q.buscar && !FILTROS.some(function (f) { return q[f]; });
    if (vista === 'mias') q.asignado = yo.usuario; else if (vista) q[vista] = 1;
    return pedir('GET', 'conversaciones?' + new URLSearchParams(q)).then(function (r) {
      if (mio !== turno) return;
      lista = antes ? lista.concat(r) : r;
      $('mas').hidden = r.length < 50;
      pintarLista();
    });
  }
  function pintarLista() {
    var caja = $('conversaciones'), hay = yo.canales.some(function (c) { return c.marca === marca; });
    caja.textContent = '';
    if (!lista.length) caja.appendChild(crear('p', 'suave', hay ? 'No hay conversaciones aquí.' : 'Conecta la primera cuenta en «Configuración».'));
    lista.forEach(function (c) {
      var b = crear('button', 'conv' + (c.sin_leer ? ' nueva' : '')), nombre = c.nombre || 'Cliente sin nombre';
      con(b, cara(nombre), crear('b', '', nombre), reloj(c.espera) || crear('time', '', hora(c.ultimo)),
        crear('span', 'ultimo', c.ultimo_texto), c.sin_leer ? crear('span', 'globo', c.sin_leer) : crear('span'),
        crear('span', 'canal', [c.prioridad === 'alta' && 'Prioridad alta', origen(c), c.etapa, c.asignado ? nombreDe(c.asignado) : 'Sin asignar'].filter(Boolean).join(' · ')), etiquetas(c.etiquetas));
      b.setAttribute('aria-current', !!abierta && abierta.id === c.id);
      b.onclick = function () { abrir(c.id); };
      caja.appendChild(b);
    });
  }
  function abrir(id) {
    return pedir('GET', 'conversacion?id=' + id).then(function (c) {
      var otra = !abierta || abierta.id !== c.id;
      // Mientras el servidor se actualiza puede contestar sin esto.
      c.vias = c.vias || [{ id: 0, tipo: c.tipo, canal: c.canal }]; c.numeros = c.numeros || []; c.otros = c.otros || [];
      abierta = c;
      if (otra) { $('texto').value = borrador = ''; $('e-enviar').textContent = $('n-ia').textContent = ''; ponerFoto(null); viaElegida = null; pintarFicha(); if (innerWidth > 1180) $('ficha').hidden = false; }
      pintarNotas($('p-notas'), c.notas);
      pintarTareas(c.tareas);
      ponerDatos();
      pintarCobro();
      pintarVias();
      pintarChat(otra);
      traerArchivos(c);
      document.body.classList.add('con-chat');
      if (!como) lista.forEach(function (x) { if (x.id === c.id) x.sin_leer = 0; });
      if (otra || c.sin_leer) pintarLista();
      // Mirar como otra persona no le quita sus avisos de mensajes sin leer.
      if (c.sin_leer && !como) return pedir('POST', 'leido', { id: c.id });
    }).catch(avisar);
  }
  function irAlChat(id) { return ir('chats').then(function () { return abrir(id); }); }
  function cerrarChat() {
    document.body.classList.remove('con-chat');
    abierta = null;
    $('ficha').hidden = true;
    $('abierto').hidden = true;
    $('vacio').hidden = false;
  }
  function tamano(n) { return !n ? '' : n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1).replace('.', ',') + ' MB'; }
  function enlaceA(x, hijo) {
    var a = crear('a');
    a.href = x.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
    a.appendChild(hijo);
    return a;
  }
  /* Una foto, un audio, un video o un documento dentro del chat. Si no se puede mostrar, queda el enlace para abrirlo. */
  function pieza(x, alCargar) {
    if (x.tipo === 'telefono') return crear('em', 'archivo', 'Archivo: míralo en el teléfono');
    if (x.tipo === 'nota') return crear('em', 'archivo', x.nombre + '.');
    if (x.tipo === 'enlace') return con(crear('div', 'archivo'), enlaceA(x, crear('span', 'documento', 'Ver la publicación que compartió')));
    var caja = crear('div', 'archivo'), NOMBRES = { image: 'Foto', sticker: 'Sticker', video: 'Video', audio: 'Audio', file: 'Documento' };
    var documento = function () { caja.textContent = ''; con(caja, enlaceA(x, crear('span', 'documento', [x.nombre || 'Abrir ' + (NOMBRES[x.tipo] || 'archivo').toLowerCase(), tamano(x.peso)].filter(Boolean).join(' · ')))); };
    var perdido = function () { caja.textContent = ''; caja.appendChild(crear('em', '', (NOMBRES[x.tipo] || 'Archivo') + ' que ya no está disponible aquí: búscalo en el teléfono.')); };
    var imagen = function (siFalla) {
      var f = crear('img', x.tipo === 'sticker' ? 'sticker' : '');
      f.alt = NOMBRES[x.tipo] || 'Archivo'; f.loading = 'lazy'; f.onload = alCargar; f.onerror = siFalla; f.src = x.url;
      con(caja, enlaceA(x, f));
    };
    var reproductor = function (cual, siFalla) {
      var r = crear(cual);
      r.controls = true; r.preload = cual === 'video' ? 'metadata' : 'none'; r.setAttribute('playsinline', ''); r.setAttribute('aria-label', x.voz ? 'Nota de voz' : NOMBRES[cual]);
      r.onloadedmetadata = alCargar; r.onerror = siFalla; r.src = x.url;
      caja.textContent = '';
      con(caja, r, cual === 'audio' ? crear('span', 'detalle', [x.voz ? 'Nota de voz' : x.nombre || 'Audio', x.segundos && Math.floor(x.segundos / 60) + ':' + ('0' + x.segundos % 60).slice(-2)].filter(Boolean).join(' · ')) : null);
    };
    if (x.tipo === 'image' || x.tipo === 'sticker') imagen(perdido);
    else if (x.tipo === 'video' || x.tipo === 'audio') reproductor(x.tipo, documento);
    else if (x.tipo === 'file') documento();
    else imagen(function () { caja.textContent = ''; reproductor('video', perdido); }); // Meta no siempre dice qué es: se prueba
    return caja;
  }
  function plata(c, signo) { return signo + new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(c / 100); }
  function confirmado(p) { return ['Pago confirmado', p.bs ? plata(p.bs, 'Bs ') : plata(p.usd, '$'), p.referencia && 'ref. ' + p.referencia, p.por + ', ' + fecha(p.confirmado)].filter(Boolean).join(' · '); }
  /* Lo que Conciliación ya cruzó con este chat. Solo lo ve el equipo. */
  function pintarCobro() {
    var k = abierta.cobro, d = $('c-cobro'), s = d.children[0], ul = d.children[2];
    d.hidden = !k;
    if (!k) return;
    if (d.dataset.chat !== String(abierta.id)) { d.open = false; d.dataset.chat = abierta.id; }
    var ya = k.pagos.filter(function (p) { return p.confirmado; }).sort(function (a, b) { return b.confirmado - a.confirmado; })[0];
    d.className = ya ? 'bien' : k.porConfirmar ? 'espera' : '';
    s.textContent = ya ? confirmado(ya) : k.porConfirmar ? 'Pago por confirmar en Conciliación' : 'Pagos y oportunidades';
    d.children[1].textContent = resumenPagos(k);
    listaPagos(ul, k.pagos);
  }
  /* El cliente dio su celular en otra red: se sigue por WhatsApp en este mismo chat. Abrir la vía no le manda nada. */
  var viaElegida = null;
  function via() { return abierta.vias.filter(function (x) { return x.id === Number($('e-via').value); })[0] || abierta.vias[0]; }
  function pintarVias() {
    var l = abierta.vias, sin = l.filter(function (x) { return x.id && !abierta.mensajes.some(function (m) { return m.via === x.id; }); })[0], u = abierta.mensajes[abierta.mensajes.length - 1];
    // Sin elegir otra cosa, se responde por donde va la conversación.
    var toca = viaElegida !== null ? viaElegida : sin ? sin.id : u ? u.via : 0;
    opciones($('e-via'), l.map(function (x) { return [x.id, origen(x)]; }), toca);
    if ($('e-via').selectedIndex < 0) $('e-via').value = 0;
    $('por').hidden = l.length < 2;
    var tels = [abierta.telefono].concat(abierta.numeros).filter(function (t, i, a) { return t && a.indexOf(t) === i; });
    var nums = yo.canales.filter(function (c) { return c.tipo === 'whatsapp' && c.marca === abierta.marca; });
    nums.sort(function (a, b) { return b.atiende.indexOf(abierta.asignado) - a.atiende.indexOf(abierta.asignado); });
    var toca2 = !como && tels.length && nums.length && !l.some(function (x) { return x.tipo === 'whatsapp'; });
    $('c-wa').hidden = !toca2;
    if (!toca2) return;
    // Con una sola opción no hay nada que elegir: se lee y ya.
    $('c-wa').firstElementChild.textContent = (abierta.telefono ? 'Su celular:' : 'Escribió este celular:') + (tels.length > 1 ? '' : ' ' + tels[0]);
    $('w-tel').hidden = tels.length < 2;
    $('w-canal').hidden = nums.length < 2;
    opciones($('w-tel'), iguales(tels), $('w-tel').value);
    if ($('w-tel').selectedIndex < 0) $('w-tel').selectedIndex = 0;
    opciones($('w-canal'), nums.map(function (c) { return [c.id, 'Desde ' + c.nombre]; }), $('w-canal').value);
    if ($('w-canal').selectedIndex < 0) $('w-canal').selectedIndex = 0;
  }
  $('e-via').onchange = function () { viaElegida = Number(this.value); };
  $('w-ir').onclick = function () {
    var id = abierta.id;
    trabajar(this, $('e-wa'), function () {
      return pedir('POST', 'a-whatsapp', { id: id, telefono: $('w-tel').value, canal: Number($('w-canal').value) }).then(function (r) {
        cargarLista().catch(avisar);
        if (!abierta || abierta.id !== id) return;
        if (r.chat) return abrir(r.chat);
        viaElegida = r.via;
        return abrir(id).then(function () { pintarFicha(); $('texto').focus(); });
      });
    });
  };
  function resumenPagos(k) {
    var o = k.oportunidades;
    return [k.pagos.length ? 'Compró ' + o.compras + (o.compras === 1 ? ' vez' : ' veces') : 'Sin pagos cruzados todavía', o.abiertas > 1 ? o.abiertas + ' oportunidades abiertas' : o.abierta ? '1 oportunidad abierta (' + o.abierta + ')' : 'ninguna abierta', o.perdidas ? o.perdidas + (o.perdidas === 1 ? ' perdida' : ' perdidas') : 'ninguna perdida'].join(' · ');
  }
  function listaPagos(ul, pagos) {
    ul.textContent = '';
    pagos.forEach(function (p) {
      var a = con(crear('span'), crear('b', '', p.fecha.split('-').reverse().join('/')), crear('small', '', [p.factura, p.referencia && 'ref. ' + p.referencia, p.confirmado ? 'Confirmado' : ''].filter(Boolean).join(' · ')));
      ul.appendChild(con(crear('li'), a, con(crear('span', 'num'), crear('b', '', p.bs ? plata(p.bs, 'Bs ') : plata(p.usd, '$')), p.bs ? crear('small', '', plata(p.usd, '$')) : null)));
    });
  }
  function globo(m, alCargar) {
    if (m.pago) return con(crear('div', 'suceso'), crear('b', '', confirmado(m.pago)), crear('small', '', 'Solo lo ve el equipo'));
    var g = crear('div', 'msg' + (m.entrante ? '' : ' mio'));
    (m.archivos || []).forEach(function (x) { g.appendChild(pieza(x, alCargar)); });
    if (m.texto) g.appendChild(crear('span', '', m.texto));
    else if (!(m.archivos || []).length) g.appendChild(crear('em', '', 'Buscando qué trae este mensaje…'));
    g.appendChild(crear('small', '', [abierta.vias.length > 1 && REDES[(abierta.vias.filter(function (x) { return x.id === m.via; })[0] || { tipo: 'whatsapp' }).tipo], m.autor, fecha(m.fecha)].filter(Boolean).join(' · ')));
    return g;
  }
  /* Los archivos que entraron antes de que el CRM supiera abrirlos se le piden al teléfono una vez; llegan solos a los pocos segundos. */
  var pedidos = {};
  function traerArchivos(c) {
    var faltan = c.tipo === 'whatsapp' ? c.mensajes.filter(function (m) { return m.adjunto === 'telefono' && m.archivos[0].tipo === 'telefono'; }) : [], ultimo = faltan.length && faltan[faltan.length - 1].id;
    if (!ultimo || pedidos[c.id] === ultimo) return;
    pedidos[c.id] = ultimo;
    pedir('POST', 'traer', { id: c.id }).catch(function () {});
  }
  function pintarChat(alFinal) {
    var caja = $('mensajes'), abajo = alFinal || caja.scrollHeight - caja.scrollTop - caja.clientHeight < 80, r = reloj(abierta.espera);
    $('vacio').hidden = true;
    $('abierto').hidden = false;
    $('c-nombre').textContent = abierta.nombre || 'Cliente sin nombre';
    $('c-canal').textContent = abierta.vias.map(origen).join(' y ');
    $('c-espera').textContent = '';
    if (r) $('c-espera').appendChild(r);
    $('c-atendido').hidden = !r || !!como;
    // Solo se cambia lo que cambió: volver a dibujar todo cortaría el audio o el video que se esté reproduciendo.
    if (caja.dataset.chat !== String(abierta.id)) { caja.textContent = ''; caja.dataset.chat = abierta.id; }
    // El pago confirmado se ve en su momento de la conversación.
    var hay = {}, linea = abierta.mensajes.concat(((abierta.cobro || {}).pagos || []).filter(function (p) { return p.confirmado && (!abierta.mensajes.length || p.confirmado >= abierta.mensajes[0].fecha); })
      .map(function (p) { return { id: 'pago ' + p.documento, fecha: p.confirmado, pago: p }; })).sort(function (a, b) { return a.fecha - b.fecha; });
    linea.forEach(function (m) { hay[m.id] = 1; });
    [].slice.call(caja.children).forEach(function (g) { if (!hay[g.dataset.id]) g.remove(); });
    linea.forEach(function (m, i) {
      var huella = JSON.stringify(m) + abierta.vias.length, g = caja.children[i];
      if (g && g.huella === huella) return;
      var nuevo = globo(m, function () { if (abajo) caja.scrollTop = caja.scrollHeight; });
      nuevo.huella = huella;
      nuevo.dataset.id = m.id;
      if (g && g.dataset.id === String(m.id)) g.replaceWith(nuevo); else caja.insertBefore(nuevo, g || null);
    });
    if (abajo) caja.scrollTop = caja.scrollHeight;
  }
  function pintarFicha() {
    $('p-origen').textContent = '';
    [['Llegó por', origen(abierta)], abierta.vez > 1 && ['Oportunidad', 'Compra ' + abierta.vez], abierta.usuario && ['Usuario', abierta.usuario], abierta.anuncio && ['Anuncio', abierta.anuncio], ['Entró', fecha(abierta.creado)], abierta.respuesta && ['Primera respuesta', duracion(abierta.respuesta)]].filter(Boolean).forEach(function (x) { con($('p-origen'), crear('dt', '', x[0]), crear('dd', '', x[1])); });
    $('p-etiquetas').textContent = '';
    con($('p-etiquetas'), etiquetas(abierta.etiquetas));
    opciones($('p-genero'), [['', 'Sin definir'], ['mujer', 'Mujer'], ['hombre', 'Hombre']], abierta.genero);
    opciones($('p-red'), [['', 'Sin definir']].concat(Object.keys(REDES).filter(function (r) { return r !== 'prueba'; }).map(function (r) { return [r, REDES[r]]; })), abierta.red);
    pintado = {};
    ponerDatos();
    var otros = $('p-otros').lastChild;
    otros.textContent = '';
    $('p-otros').hidden = !abierta.otros.length;
    abierta.otros.forEach(function (x) { boton(otros, origen(x) + ' · ' + hora(x.ultimo), function () { abrir(x.id); }); });
    $('p-otra').hidden = !!como;
    $('p-valor').value = abierta.valor || '';
    opciones($('p-etapa'), iguales(yo.embudos.ventas), abierta.etapa);
    opciones($('p-estado'), yo.estados.map(function (e) { return [e, ESTADOS[e]]; }), abierta.estado);
    opciones($('p-motivo'), [['', 'Elegir']].concat(iguales(yo.motivos)), abierta.motivo);
    verMotivo();
    ponerCompras($('p-compras'), abierta, 0, function (vez) { abrirVenta(abierta.id, vez); });
    $('p-tarea').value = $('e-tarea').textContent = '';
    opciones($('p-asignado'), quienAtiende(abierta.asignado), abierta.asignado);
    $('e-ficha').textContent = '';
    $('p-nota').value = '';
  }
  /* La IA puede completar la ficha mientras alguien la mira: se ve lo nuevo sin tocar lo que esa persona esté cambiando, y solo se guarda lo que cambió. */
  var CLIENTE = ['nombre', 'telefono', 'correo', 'genero', 'red'], pintado = {};
  function ponerDatos() {
    CLIENTE.forEach(function (k) {
      var x = $('p-' + k);
      if (pintado[k] === undefined || x.value === pintado[k]) x.value = abierta[k];
      pintado[k] = abierta[k];
    });
  }
  function quienAtiende(usuario) {
    var gente = companeros().map(function (p) { return [p.usuario, p.nombre]; });
    if (usuario && !gente.some(function (g) { return g[0] === usuario; })) gente.push([usuario, usuario]);
    return [['', 'Sin asignar']].concat(gente);
  }
  /* Cada vez que el cliente vuelve a pedir es otra oportunidad, con su propio proceso. */
  function ponerCompras(caja, c, aqui, abrirla) {
    caja.textContent = '';
    var l = c.ventas || [];
    if (l.length > 1 || aqui) l.forEach(function (x) {
      var b = crear('button', 'op'), cerrada = x.estado !== 'abierto';
      b.type = 'button';
      if (x.vez === aqui) b.setAttribute('aria-current', 'true');
      b.onclick = function () { abrirla(x.vez); };
      caja.appendChild(con(b, con(crear('span', 'fila'), crear('b', '', 'Compra ' + x.vez), crear('span', 'cuenta', cerrada ? ESTADOS[x.estado] : x.etapa)),
        dato('Valor', x.valor ? dinero(x.valor) : ''), dato('Empezó', fecha(x.empezo)), dato('Se cerró', x.cerrado ? fecha(x.cerrado) : ''), dato('Motivo', x.motivo)));
    });
  }
  function nuevaCompra(boton, error, c, luego) {
    trabajar(boton, error, function () { return pedir('POST', 'oportunidad', { id: c.id, vez: c.ventas[0].vez }).then(luego); });
  }
  $('p-otra').onclick = function () {
    var id = abierta.id;
    nuevaCompra(this, $('e-otra'), abierta, function (r) { cargarLista().catch(avisar); return Promise.all([abierta && abierta.id === id && abrir(id), abrirVenta(id, r.vez)]); });
  };
  function perdida() { return /perdido|abandonado/.test($('p-estado').value); }
  function verMotivo() { $('p-perdido').hidden = !perdida(); }
  $('p-estado').onchange = verMotivo;
  $('c-atendido').onclick = function () {
    var id = abierta.id;
    trabajar(this, $('e-enviar'), function () { return pedir('POST', 'atendido', { id: id }).then(function () { contarUrgente(); return Promise.all([abierta && abierta.id === id && abrir(id), cargarLista()]); }); });
  };
  function pintarTareas(l) { var id = abierta.id; ponerTareas($('p-tareas'), $('e-tarea'), id, l, function () { if (abierta && abierta.id === id) return abrir(id); }); }
  function ponerTareas(ul, error, id, l, luego) {
    ul.textContent = '';
    l.forEach(function (t) {
      var li = crear('li', 'tarea', t.texto), f = con(crear('div', 'fila'), cuando(t.vence));
      if (!como) var b = boton(f, 'Hecha', function () { trabajar(b, error, function () { return pedir('POST', 'tarea-hecha', { id: id, tarea: t.id }).then(function () { contarUrgente(); return luego(); }); }); });
      ul.appendChild(con(li, f));
    });
  }
  var CUANDO = [['0', 'Hoy'], ['1', 'Mañana'], ['3', 'En 3 días'], ['7', 'En una semana'], ['30', 'En un mes']];
  opciones($('p-cuando'), CUANDO.concat([['otro', 'Elegir día']]), '1');
  opciones($('v-cuando'), CUANDO, '1');
  $('p-cuando').onchange = function () { $('p-dia').hidden = this.value !== 'otro'; $('p-dia').min = dia(); if (!$('p-dia').hidden && !$('p-dia').value) $('p-dia').value = dia(1); };
  $('f-tarea').onsubmit = function (ev) {
    ev.preventDefault();
    var id = abierta.id, c = $('p-cuando').value;
    trabajar(ev.submitter, $('e-tarea'), function () {
      return pedir('POST', 'tarea', { id: id, texto: $('p-tarea').value, dia: c === 'otro' ? $('p-dia').value : dia(Number(c)) }).then(function () { $('p-tarea').value = ''; contarUrgente(); if (abierta && abierta.id === id) return abrir(id); });
    });
  };
  function pintarNotas(ul, notas) {
    ul.textContent = '';
    notas.forEach(function (n) { ul.appendChild(con(crear('li', n.auto ? 'auto' : '', n.texto), crear('small', '', n.autor + ' · ' + fecha(n.fecha)))); });
  }

  /* Una foto lista para mandar: se achica aquí y se ve antes de enviarla. */
  var foto = null;
  function ponerFoto(f) {
    foto = f;
    $('foto').value = '';
    $('foto-lista').hidden = !f;
    if (f) $('foto-lista').firstChild.src = f.imagen; else $('foto-lista').firstChild.removeAttribute('src');
  }
  function cargarFoto(archivo) {
    var id = abierta.id;
    return trabajar($('b-foto'), $('e-enviar'), function () {
      return Promise.all([achicar(archivo), achicar(archivo, 72)]).then(function (r) {
        if (abierta && abierta.id === id) ponerFoto({ imagen: r[0].imagen, mini: r[1].imagen, ancho: r[0].ancho, alto: r[0].alto });
      });
    });
  }
  $('b-foto').onclick = function () { $('foto').click(); };
  $('foto').onchange = function () { if (this.files[0]) cargarFoto(this.files[0]); };
  $('foto-quitar').onclick = function () { ponerFoto(null); };
  $('texto').onpaste = function (ev) {
    var f = [].filter.call(ev.clipboardData.files, function (x) { return /^image\//.test(x.type); })[0];
    if (f && !$('b-foto').hidden) { ev.preventDefault(); cargarFoto(f); }
  };

  $('f-enviar').onsubmit = function (ev) {
    ev.preventDefault();
    var texto = $('texto').value.trim(), id = abierta.id, f = foto, por = via();
    // Con Enter se puede repetir antes de que salga el primero: no se manda dos veces.
    if ((!texto && !f) || $('enviar').disabled || $('b-foto').disabled) return;
    var mandar = function (cuerpo) {
      cuerpo.id = id; cuerpo.via = por.id;
      return pedir('POST', 'enviar', cuerpo).then(function (r) {
        if (r.aviso) avisar({ message: r.aviso });
        if (!abierta || abierta.id !== id) return;
        if (cuerpo.foto) ponerFoto(null);
        // Solo se borra lo que ya salió: lo que se haya escrito mientras tanto se queda.
        if (cuerpo.texto && $('texto').value.trim() === texto) $('texto').value = '';
      });
    };
    // En WhatsApp el texto va al pie de la foto; en las demás redes sale aparte, después de la foto.
    var junto = por.tipo === 'whatsapp';
    trabajar($('enviar'), $('e-enviar'), function () {
      return (f && !junto ? mandar({ foto: f }).then(function () { return texto && mandar({ texto: texto }); }) : mandar(f ? { foto: f, texto: texto } : { texto: texto }))
        .then(function () { if (abierta && abierta.id === id) return abrir(id); });
    });
  };
  // En la computadora Enter envía y Mayús+Enter baja de línea. En el teléfono Enter baja de línea, como en WhatsApp.
  var CON_TECLADO = matchMedia('(hover: hover) and (pointer: fine)');
  $('texto').onkeydown = function (ev) {
    if (ev.key !== 'Enter' || ev.isComposing || ev.shiftKey || !(CON_TECLADO.matches || ev.ctrlKey || ev.metaKey)) return;
    ev.preventDefault();
    if (!ev.repeat) $('f-enviar').requestSubmit();
  };
  // La IA solo escribe el borrador en la caja: lo revisa y lo envía la persona.
  var borrador = '';
  $('sugerir').onclick = function () {
    var id = abierta.id;
    $('n-ia').textContent = '';
    if ($('texto').value.trim() && $('texto').value !== borrador) { $('n-ia').textContent = 'Ya tienes un mensaje escrito. Bórralo si quieres que lo escriba la IA.'; return; }
    $('n-ia').textContent = 'Escribiendo…';
    trabajar(this, $('e-enviar'), function () {
      return pedir('POST', 'sugerir', { id: id }).then(function (r) {
        if (!abierta || abierta.id !== id || ($('texto').value.trim() && $('texto').value !== borrador)) return;
        $('texto').value = borrador = r.texto;
        $('n-ia').textContent = r.aviso || 'Lo escribió la IA. Léelo y cámbialo si hace falta antes de enviar.';
        $('n-ia').classList.toggle('error', !!r.aviso);
        $('texto').focus();
      }).catch(function (e) { $('n-ia').textContent = ''; throw e; });
    });
  };
  $('f-ficha').onsubmit = function (ev) {
    ev.preventDefault();
    var id = abierta.id, n = { id: id, vez: abierta.vez, valor: Number($('p-valor').value) };
    ['etapa', 'estado', 'asignado'].forEach(function (k) { n[k] = $('p-' + k).value; });
    CLIENTE.forEach(function (k) { if ($('p-' + k).value !== pintado[k]) n[k] = $('p-' + k).value; });
    n.motivo = perdida() ? $('p-motivo').value : '';
    trabajar(ev.submitter, $('e-ficha'), function () {
      if (perdida() && !n.motivo) return Promise.reject(new Error('Elige por qué se perdió.'));
      return pedir('POST', 'ficha', n).then(function (r) {
        $('e-ficha').textContent = 'Guardado.' + (r.creada ? ' Se creó su tarjeta en ' + EMBUDOS[r.creada] + '.' : '');
        // Un vendedor que pasa el lead a otra persona deja de verlo.
        if (!yo.admin && n.asignado && n.asignado !== yo.usuario) cerrarChat();
        return Promise.all([abierta && abrir(id), cargarLista()]);
      });
    });
  };
  $('f-nota').onsubmit = function (ev) {
    ev.preventDefault();
    var id = abierta.id;
    trabajar(ev.submitter, $('e-ficha'), function () {
      return pedir('POST', 'nota', { id: id, texto: $('p-nota').value }).then(function () { $('p-nota').value = ''; return abrir(id); });
    });
  };
  $('ver-ficha').onclick = function () { $('ficha').hidden = !$('ficha').hidden; };
  $('cerrar-ficha').onclick = function () { $('ficha').hidden = true; };
  $('volver').onclick = function () { cerrarChat(); pintarLista(); };
  opciones($('f-orden'), ORDENES);
  opciones($('f-tiempo'), TIEMPOS);
  opciones($('f-prioridad'), PRIORIDADES);
  FILTROS.forEach(function (f) { $('f-' + f).onchange = function () { $('conversaciones').scrollTop = 0; cargarLista().catch(avisar); }; });
  $('f-quitar').onclick = function () {
    FILTROS.forEach(function (f) { $('f-' + f).value = ''; });
    $('buscar').value = vista = '';
    pintarFiltros();
    cargarLista().catch(avisar);
  };
  $('mas').onclick = function () { cargarLista(lista[lista.length - 1][$('f-orden').value === 'espera' ? 'espera' : 'ultimo']).catch(avisar); };
  function alEscribir(campo, tarea) {
    var espera;
    campo.oninput = function () { clearTimeout(espera); espera = setTimeout(function () { tarea().catch(avisar); }, 350); };
  }
  alEscribir($('buscar'), function () { return cargarLista(); });

  /* ---------- contactos ---------- */
  function cargarContactos() {
    var de = marca;
    return pedir('GET', 'contactos?' + new URLSearchParams({ marca: marca, buscar: $('k-buscar').value.trim() })).then(function (todo) {
      if (de !== marca) return;
      var r = todo.lista, miles = new Intl.NumberFormat('de-DE');
      $('k-cuenta').textContent = miles.format(todo.n) + ' · ' + miles.format(todo.con) + ' con teléfono';
      var t = $('k-tabla');
      t.textContent = '';
      var h = t.appendChild(crear('thead')).appendChild(crear('tr'));
      ['Nombre', 'Teléfono', 'Correo', 'Redes', 'Es', 'Prefiere', 'Etapa', 'Lo atiende', 'Entró', 'Última actividad'].forEach(function (x) { h.appendChild(crear('th', '', x)); });
      var b = t.appendChild(crear('tbody'));
      r.forEach(function (c) {
        var tr = b.appendChild(crear('tr', 'abre')), n = crear('button', 'enlace', c.nombre || 'Cliente sin nombre');
        tr.onclick = function () { irAlChat(c.id); };
        tr.appendChild(con(crear('td'), n, etiquetas(c.etiquetas)));
        var redes = tr.appendChild(crear('td'));
        [c.telefono, c.correo].forEach(function (x) { tr.insertBefore(crear('td', '', x), redes); });
        c.redes.forEach(function (x) { redes.appendChild(crear('div', '', [REDES[x.tipo], x.usuario || x.canal].filter(Boolean).join(' · '))); });
        [GENEROS[c.genero] || '', REDES[c.red] || '', c.estado === 'abierto' ? c.etapa : ESTADOS[c.estado], c.asignado ? nombreDe(c.asignado) : 'Sin asignar', hora(c.creado), hora(c.ultimo)].forEach(function (x) { tr.appendChild(crear('td', '', x)); });
      });
      if (!r.length) b.appendChild(crear('tr')).appendChild(crear('td', 'suave', 'No hay contactos aquí.')).colSpan = 10;
      else if (r.length < todo.n) b.appendChild(crear('tr')).appendChild(crear('td', 'suave', 'Se ven los ' + r.length + ' más recientes. Busca por nombre, teléfono, correo o usuario para ver otros.')).colSpan = 10;
    });
  }
  alEscribir($('k-buscar'), cargarContactos);

  /* ---------- oportunidades ---------- */
  function cargarEmbudo() {
    var clave = marca + embudo, ventas = embudo === 'ventas';
    pastillas($('o-embudos'), Object.keys(EMBUDOS).map(function (k) { return [k, EMBUDOS[k]]; }), embudo, function (k) { embudo = k; cargarEmbudo().catch(avisar); });
    $('o-estado').hidden = !ventas;
    $('o-nueva').hidden = ventas;
    $('o-nueva').textContent = embudo === 'pagos' ? 'Añadir pago' : 'Añadir pedido';
    $('o-ia').hidden = !ventas || !yo.admin;
    if (ventas && yo.admin) pedir('GET', 'oportunidades').then(pintarIa).catch(function () { $('o-ia').hidden = true; });
    var q = { marca: marca, muchas: 1, todas: 1, estado: $('o-estado').value };
    // Las que ya avanzaron se piden aparte: si no, los leads nuevos las dejan por fuera.
    return (ventas ? Promise.all([pedir('GET', 'conversaciones?' + new URLSearchParams(Object.assign({ movidas: 1 }, q))), pedir('GET', 'conversaciones?' + new URLSearchParams(Object.assign({ etapa: 'Lead entrante' }, q)))])
      .then(function (r) { return r[0].concat(r[1]); }) : pedir('GET', 'tarjetas?marca=' + marca + '&embudo=' + embudo)).then(function (r) {
      if (clave !== marca + embudo) return;
      fichas = r;
      pintarEmbudo();
    });
  }
  // La IA lee los chats y mueve las oportunidades. Solo quien administra la enciende o la apaga.
  function pintarIa(r) {
    var b = $('o-ia');
    b.setAttribute('aria-pressed', r.encendida);
    b.textContent = 'IA ' + (r.encendida ? 'encendida' : 'apagada');
    b.title = (r.encendida ? 'Mueve las oportunidades según la conversación. ' : 'No está moviendo nada. ') + 'Por leer: ' + r.pendientes + '. Leídas hoy: ' + r.hoy.chats + '.';
    b.onclick = function () {
      b.disabled = true;
      pedir('POST', 'oportunidades', { encendida: !r.encendida }).then(function () { return pedir('GET', 'oportunidades'); }).then(pintarIa).catch(avisar).then(function () { b.disabled = false; });
    };
  }
  // Se enfría cuando pasan los días de su etapa sin que nadie le escriba.
  function fria(c) { var d = yo.enfria[c.etapa]; return c.estado === 'abierto' && !c.espera && d && Date.now() - c.ultimo > d * 86400000; }
  function dato(a, b) { return b ? con(crear('p'), crear('span', '', a), crear('span', '', b)) : null; }
  function pintarEmbudo() {
    // Un cliente puede tener dos tarjetas: cada una es una compra.
    var clave = function (c) { return c.id + '-' + (c.vez || 1); };
    var caja = $('columnas'), x = caja.scrollLeft, ventas = embudo === 'ventas', q = $('o-buscar').value.trim().toLowerCase();
    var ver = fichas.filter(function (c) { return !q || [c.nombre, c.op, c.referencia, c.telefono, c.recibo].join(' ').toLowerCase().indexOf(q) >= 0; });
    caja.textContent = '';
    yo.embudos[embudo].forEach(function (etapa) {
      var suyas = ver.filter(function (c) { return c.etapa === etapa; }), col = crear('section', 'columna'), cuerpo = crear('div');
      var frias = ventas ? suyas.filter(fria).length : 0;
      con(col, con(crear('header'), crear('b', '', etapa), frias ? crear('span', 'frias', frias + (frias === 1 ? ' fría' : ' frías')) : null, crear('span', '', suyas.length + ' · ' + dinero(suyas.reduce(function (a, c) { return a + c.valor; }, 0)))), cuerpo);
      suyas.forEach(function (c) {
        var b = crear('button', 'op'), quien = ventas ? c.asignado && nombreDe(c.asignado) : c.asesor;
        b.draggable = true;
        b.ondragstart = function (ev) { ev.dataTransfer.setData('text/plain', clave(c)); };
        b.onclick = function () { if (ventas) abrirVenta(c.id, c.vez); else abrirTarjeta(c.id); };
        con(b, con(crear('span', 'fila'), crear('b', '', c.nombre || 'Cliente sin nombre'), quien ? cara(quien, true) : null));
        if (ventas) con(b, etiquetas(c.etiquetas), c.vez > 1 ? dato('Oportunidad', 'Compra ' + c.vez) : null, dato('Llegó por', origen(c)), dato('Valor', dinero(c.valor)), c.espera ? con(crear('p'), crear('span', '', 'Espera respuesta'), reloj(c.espera)) : null, fria(c) ? con(crear('p'), crear('span', '', 'Sin hablar'), crear('span', 'reloj tarde', duracion(Date.now() - c.ultimo))) : null, dato('Motivo', c.motivo));
        else con(b, dato('Oportunidad', c.vez > 1 ? 'Compra ' + c.vez : ''), dato('N° de OP', c.op), dato('Tipo de pago', c.tipo_pago), dato('Método', c.metodo), dato('Monto USD', dinero(c.valor)), dato('Monto Bs', c.monto_bs ? bolivares(c.monto_bs) : ''), dato('Recibo', c.recibo), dato('Notas', c.notas ? String(c.notas) : ''));
        cuerpo.appendChild(b);
      });
      col.ondragover = function (ev) { ev.preventDefault(); col.classList.add('encima'); };
      col.ondragleave = function (ev) { if (!col.contains(ev.relatedTarget)) col.classList.remove('encima'); };
      col.ondrop = function (ev) {
        ev.preventDefault();
        col.classList.remove('encima');
        var c = fichas.filter(function (y) { return clave(y) === ev.dataTransfer.getData('text/plain'); })[0];
        if (c && c.etapa !== etapa) mover(c, etapa);
      };
      caja.appendChild(col);
    });
    caja.scrollLeft = x;
  }
  function mover(c, etapa) {
    if (embudo === 'pagos' && etapa === 'Cruzado' && !c.recibo) {
      return abrirTarjeta(c.id).then(function () { $('d-etapa').value = etapa; $('d-error').textContent = 'Escribe el N° de recibo para cruzarlo.'; $('d-recibo').focus(); });
    }
    var antes = c.etapa, ventas = embudo === 'ventas';
    c.etapa = etapa;
    pintarEmbudo();
    ocupado = true;
    return pedir('POST', ventas ? 'ficha' : 'tarjeta', { id: c.id, vez: ventas ? c.vez : undefined, etapa: etapa }).then(function (r) {
      if (r.creada) avisar({ message: 'Se creó su tarjeta en ' + EMBUDOS[r.creada] + '.' });
    }).catch(function (e) { c.etapa = antes; pintarEmbudo(); avisar(e); }).then(function () { ocupado = false; });
  }
  opciones($('o-estado'), Object.keys(ESTADOS).map(function (k) { return [k, { abierto: 'Abiertas', ganado: 'Ganadas', perdido: 'Perdidas', abandonado: 'Abandonadas' }[k]]; }), 'abierto');
  $('o-estado').onchange = function () { cargarEmbudo().catch(avisar); };
  $('o-buscar').oninput = pintarEmbudo;
  $('o-nueva').onclick = function () { pintarTarjeta({ embudo: embudo, marca: marca, etapa: embudo === 'pagos' ? 'Por confirmar' : 'Terminado', asesor: yo.usuario ? yo.nombre : '', notas: [], repetidos: [] }); };

  /* ---------- la oportunidad por dentro: en qué va, si pagó y quién es ---------- */
  var venta = null;
  function rutaVenta(id, vez) { return 'conversacion?id=' + id + (vez ? '&vez=' + vez : ''); }
  function abrirVenta(id, vez) {
    return pedir('GET', rutaVenta(id, vez)).then(function (c) {
      venta = c;
      verVenta('info');
      pintarVenta();
      llenarVenta();
      if (!$('d-venta').open) $('d-venta').showModal();
      $('d-venta').scrollTop = $('v-paneles').scrollTop = 0;
    }).catch(avisar);
  }
  // Tras una nota o una tarea se refresca lo que se ve, sin tocar lo que esté a medio escribir.
  function refrescarVenta() { var id = venta.id, vez = venta.vez; return pedir('GET', rutaVenta(id, vez)).then(function (c) { if (venta && venta.id === id && venta.vez === vez) { venta = c; pintarVenta(); } }); }
  function verVenta(cual) {
    [].forEach.call($('v-pestanas').children, function (b) { b.setAttribute('aria-selected', b.dataset.v === cual); $('v-' + b.dataset.v).hidden = b.dataset.v !== cual; });
  }
  [].forEach.call($('v-pestanas').children, function (b) { b.onclick = function () { verVenta(b.dataset.v); }; });
  function pagoDeVenta(k) {
    var ya = k.pagos.filter(function (p) { return p.confirmado; }).sort(function (a, b) { return b.confirmado - a.confirmado; })[0];
    if (ya) return ['bien', 'Sí pagó', [ya.bs ? plata(ya.bs, 'Bs ') : plata(ya.usd, '$'), ya.referencia && 'ref. ' + ya.referencia, 'confirmó ' + ya.por + ', ' + fecha(ya.confirmado), k.porConfirmar && 'tiene otro pago por confirmar'].filter(Boolean).join(' · ')];
    if (k.porConfirmar || venta.etapa === 'Pago reportado') return ['espera', 'Reportó el pago', 'Falta que Conciliación lo confirme'];
    return ['', 'Sin pago confirmado', venta.valor ? 'Por cobrar ' + dinero(venta.valor) : 'Todavía no tiene un monto puesto'];
  }
  function pintarVenta() {
    var c = venta, k = c.cobro || { pagos: [], tarjetas: [], oportunidades: {} }, pasos = yo.embudos.ventas, va = pasos.indexOf(c.etapa), tarjetas = k.tarjetas || [];
    $('v-cara').textContent = iniciales(c.nombre || '?');
    $('v-nombre').textContent = c.nombre || 'Cliente sin nombre';
    $('v-origen').textContent = origen(c) + (c.asignado ? ' · lo atiende ' + nombreDe(c.asignado) : ' · sin asignar');
    $('v-camino').textContent = '';
    pasos.forEach(function (p, i) { var li = crear('li', i < va ? 'hecho' : i === va ? 'aqui' : '', p); if (i === va) li.setAttribute('aria-current', 'step'); $('v-camino').appendChild(li); });
    var nota = c.notas.filter(function (n) { return n.auto && n.texto.indexOf('Etapa: ' + c.etapa) >= 0; }).sort(function (a, b) { return b.fecha - a.fecha; })[0], desde = nota ? nota.fecha : va === 0 ? c.empezo || c.creado : 0, compras = c.ventas || [], sola = compras.length < 2;
    $('v-momento').textContent = (sola ? '' : 'Compra ' + c.vez + ' de ' + compras.length + ' · ') + 'Paso ' + (va + 1) + ' de ' + pasos.length + ': ' + c.etapa + (desde ? ', desde hace ' + duracion(Date.now() - desde).replace('< 1 min', 'menos de 1 min') : '') + (c.estado === 'abierto' ? '' : ' · ' + ESTADOS[c.estado] + (c.motivo ? ': ' + c.motivo : ''));
    var pago = pagoDeVenta(k);
    $('v-pago').className = pago[0];
    $('v-pago').textContent = '';
    con($('v-pago'), crear('b', '', pago[1]), crear('span', '', pago[2]));
    $('v-espera').textContent = '';
    if (c.espera && (sola || c.vez === compras[0].vez)) con($('v-espera'), crear('span', '', 'Espera respuesta '), reloj(c.espera));
    $('v-datos').textContent = '';
    var ultimo = c.mensajes[c.mensajes.length - 1];
    [c.usuario && ['Usuario', c.usuario], c.genero && ['Es', GENEROS[c.genero]], c.red && ['Prefiere', REDES[c.red]], ['Entró', fecha(c.creado)], c.vez > 1 && ['Empezó esta compra', fecha(c.empezo)], c.anuncio && ['Anuncio', c.anuncio], c.respuesta && ['Primera respuesta', duracion(c.respuesta)], ultimo && ['Último mensaje', (ultimo.entrante ? 'Cliente: ' : 'Nosotros: ') + (ultimo.texto || 'un archivo').slice(0, 160) + ' (' + fecha(ultimo.fecha) + ')']].filter(Boolean).forEach(function (x) { con($('v-datos'), crear('dt', '', x[0]), crear('dd', '', x[1])); });
    $('v-etiquetas').textContent = '';
    con($('v-etiquetas'), etiquetas(c.etiquetas));
    $('v-resumen').textContent = resumenPagos(k);
    listaPagos($('v-lpagos'), k.pagos);
    $('v-tarjetas').textContent = '';
    tarjetas.forEach(function (t) {
      var b = crear('button', 'op');
      b.type = 'button';
      b.onclick = function () { $('d-venta').close(); abrirTarjeta(t.id); };
      con(b, con(crear('span', 'fila'), crear('b', '', EMBUDOS[t.embudo]), crear('span', 'cuenta', t.etapa)), dato('N° de OP', t.op), dato('Método', t.metodo), dato('Referencia', t.referencia), dato('Monto USD', t.valor ? dinero(t.valor) : ''), dato('Monto Bs', t.monto_bs ? bolivares(t.monto_bs) : ''));
      $('v-tarjetas').appendChild(b);
    });
    ponerTareas($('v-ltareas'), $('v-etarea'), c.id, c.tareas, refrescarVenta);
    pintarNotas($('v-lnotas'), c.notas);
    ponerCompras($('v-lcompras'), c, c.vez, function (vez) { if (vez !== c.vez) abrirVenta(c.id, vez); });
    $('v-otra').hidden = !!como || !compras.length;
    $('v-eotra').textContent = '';
    [['compras', 'Compras', sola ? 0 : compras.length], ['pagos', 'Pagos', k.pagos.length], ['tareas', 'Tareas', c.tareas.length], ['notas', 'Notas', c.notas.filter(function (n) { return !n.auto; }).length]].forEach(function (x) { $('v-pestanas').querySelector('[data-v=' + x[0] + ']').textContent = x[1] + (x[2] ? ' (' + x[2] + ')' : ''); });
    $('v-guardar').hidden = $('v-ftarea').hidden = $('v-fnota').hidden = !!como;
  }
  function llenarVenta() {
    var c = venta;
    ['nombre', 'telefono', 'correo'].forEach(function (k) { $('v-c-' + k).value = c[k] || ''; });
    $('v-c-valor').value = c.valor || '';
    opciones($('v-c-etapa'), iguales(yo.embudos.ventas), c.etapa);
    opciones($('v-c-estado'), yo.estados.map(function (e) { return [e, ESTADOS[e]]; }), c.estado);
    opciones($('v-c-motivo'), [['', 'Elegir']].concat(iguales(yo.motivos)), c.motivo);
    opciones($('v-c-asignado'), quienAtiende(c.asignado), c.asignado);
    $('v-tarea').value = $('v-nota').value = $('v-error').textContent = $('v-etarea').textContent = $('v-enota').textContent = '';
    ventaPerdida();
  }
  function ventaPerdida() { var x = /perdido|abandonado/.test($('v-c-estado').value); $('v-perdido').hidden = !x; return x; }
  $('v-c-estado').onchange = ventaPerdida;
  $('v-cerrar').onclick = function () { $('d-venta').close(); };
  $('d-venta').onclick = function (ev) { if (ev.target === this) this.close(); };
  $('v-chat').onclick = function () { $('d-venta').close(); irAlChat(venta.id); };
  $('v-info').onsubmit = function (ev) {
    ev.preventDefault();
    var n = { id: venta.id, vez: venta.vez, valor: Number($('v-c-valor').value) }, x = ventaPerdida();
    ['etapa', 'estado', 'asignado'].forEach(function (k) { n[k] = $('v-c-' + k).value; });
    ['nombre', 'telefono', 'correo'].forEach(function (k) { if ($('v-c-' + k).value !== (venta[k] || '')) n[k] = $('v-c-' + k).value; });
    n.motivo = x ? $('v-c-motivo').value : '';
    trabajar(ev.submitter, $('v-error'), function () {
      if (x && !n.motivo) return Promise.reject(new Error('Elige por qué se perdió.'));
      return pedir('POST', 'ficha', n).then(function (r) {
        $('d-venta').close();
        if (r.creada) avisar({ message: 'Se creó su tarjeta en ' + EMBUDOS[r.creada] + '.' });
        return trasVenta();
      });
    });
  };
  // El popup también se abre desde el chat: se pone al día lo que haya detrás.
  function trasVenta() { return !$('s-embudos').hidden ? cargarEmbudo() : abierta && abierta.id === venta.id ? Promise.all([abrir(venta.id), cargarLista()]) : null; }
  $('v-otra').onclick = function () {
    var id = venta.id;
    nuevaCompra(this, $('v-eotra'), venta, function (r) { return abrirVenta(id, r.vez).then(trasVenta); });
  };
  $('v-ftarea').onsubmit = function (ev) {
    ev.preventDefault();
    trabajar(ev.submitter, $('v-etarea'), function () { return pedir('POST', 'tarea', { id: venta.id, vez: venta.vez, texto: $('v-tarea').value, dia: dia(Number($('v-cuando').value)) }).then(function () { $('v-tarea').value = ''; contarUrgente(); return refrescarVenta(); }); });
  };
  $('v-fnota').onsubmit = function (ev) {
    ev.preventDefault();
    trabajar(ev.submitter, $('v-enota'), function () { return pedir('POST', 'nota', { id: venta.id, vez: venta.vez, texto: $('v-nota').value }).then(function () { $('v-nota').value = ''; return refrescarVenta(); }); });
  };

  var CAMPOS = ['nombre', 'op', 'tipo_pago', 'metodo', 'referencia', 'asesor', 'recibo'], MONTOS = ['valor', 'tasa', 'monto_bs', 'comision'];
  function abrirTarjeta(id) { return pedir('GET', 'tarjeta?id=' + id).then(pintarTarjeta).catch(avisar); }
  function pintarTarjeta(t) {
    tarjeta = t;
    var pago = t.embudo === 'pagos', gente = companeros().map(function (p) { return p.nombre; });
    if (t.asesor && gente.indexOf(t.asesor) < 0) gente.push(t.asesor);
    $('d-tarjeta').className = pago ? '' : 'sin-pago';
    $('d-titulo').textContent = t.id ? t.nombre : pago ? 'Pago nuevo' : 'Pedido nuevo';
    opciones($('d-etapa'), iguales(yo.embudos[t.embudo]), t.etapa);
    opciones($('d-tipo_pago'), [['', 'Elegir']].concat(iguales(yo.tiposPago)));
    opciones($('d-metodo'), [['', 'Elegir']].concat(iguales(yo.metodos)));
    opciones($('d-asesor'), [['', 'Sin asesor']].concat(iguales(gente)));
    CAMPOS.forEach(function (k) { $('d-' + k).value = t[k] || ''; });
    MONTOS.forEach(function (k) { $('d-' + k).value = t[k] || ''; });
    $('d-repetido').hidden = !t.repetidos.length;
    $('d-repetido').textContent = 'Esta referencia ya está en otro pago: ' + t.repetidos.map(function (x) { return [x.nombre, x.op].filter(Boolean).join(' · '); }).join('; ') + '.';
    $('d-error').textContent = '';
    $('d-quitar').hidden = !t.id || !yo.admin;
    $('d-chat').hidden = !t.conv_id;
    $('d-mas').hidden = !t.id;
    $('d-archivo').value = '';
    $('d-nota').value = '';
    pintarFoto(t.comprobante);
    pintarNotas($('d-notas'), t.notas);
    if (!$('d-tarjeta').open) $('d-tarjeta').showModal();
  }
  function pintarFoto(src) { $('d-foto').hidden = !src; if (src) $('d-foto').firstChild.src = src; }
  $('d-valor').oninput = $('d-tasa').oninput = function () { var n = $('d-valor').value * $('d-tasa').value; if (n) $('d-monto_bs').value = n.toFixed(2); };
  $('d-cerrar').onclick = function () { $('d-tarjeta').close(); };
  $('d-chat').onclick = function () { $('d-tarjeta').close(); irAlChat(tarjeta.conv_id); };
  $('f-tarjeta').onsubmit = function (ev) {
    ev.preventDefault();
    var n = { id: tarjeta.id, marca: tarjeta.marca, embudo: tarjeta.embudo, etapa: $('d-etapa').value };
    CAMPOS.forEach(function (k) { n[k] = $('d-' + k).value; });
    MONTOS.forEach(function (k) { n[k] = Number($('d-' + k).value); });
    trabajar(ev.submitter, $('d-error'), function () {
      return pedir('POST', 'tarjeta', n).then(function (r) {
        // Al crear queda abierta, para subir el comprobante o dejar una nota.
        if (tarjeta.id) $('d-tarjeta').close(); else abrirTarjeta(r.id);
        return cargarEmbudo();
      });
    });
  };
  $('d-quitar').onclick = function () {
    if (confirm('¿Quitar la tarjeta de ' + tarjeta.nombre + '?')) trabajar(this, $('d-error'), function () { return pedir('POST', 'quitar-tarjeta', { id: tarjeta.id }).then(function () { $('d-tarjeta').close(); return cargarEmbudo(); }); });
  };
  $('d-fnota').onsubmit = function (ev) {
    ev.preventDefault();
    trabajar(ev.submitter, $('d-error'), function () {
      return pedir('POST', 'nota', { de: 'tarjeta', id: tarjeta.id, texto: $('d-nota').value }).then(function () { return pedir('GET', 'tarjeta?id=' + tarjeta.id); }).then(function (t) { $('d-nota').value = ''; pintarNotas($('d-notas'), t.notas); });
    });
  };
  // La foto se achica en el teléfono antes de subirla.
  function achicar(archivo, lado) {
    return createImageBitmap(archivo).catch(function () { throw new Error('Esa foto no se puede leer. Prueba con otra.'); }).then(function (f) {
      var k = Math.min(1, (lado || 1400) / Math.max(f.width, f.height)), l = crear('canvas');
      l.width = Math.round(f.width * k); l.height = Math.round(f.height * k);
      var c = l.getContext('2d');
      c.fillStyle = '#fff';
      c.fillRect(0, 0, l.width, l.height);
      c.drawImage(f, 0, 0, l.width, l.height);
      return { imagen: l.toDataURL('image/jpeg', lado ? 0.5 : 0.72), ancho: l.width, alto: l.height };
    });
  }
  $('d-archivo').onchange = function () {
    var archivo = this.files[0], id = tarjeta.id;
    if (archivo) trabajar(this, $('d-error'), function () {
      return achicar(archivo).then(function (r) { var imagen = r.imagen; return pedir('POST', 'comprobante', { id: id, imagen: imagen }).then(function () { if (tarjeta.id === id) pintarFoto(imagen); }); });
    });
  };
  // Las fotos guardadas no se abren como dirección; se muestran en una pestaña propia.
  $('d-foto').onclick = function (ev) {
    ev.preventDefault();
    var w = window.open('', '_blank');
    if (w) { var i = w.document.createElement('img'); i.src = this.firstChild.src; i.style.maxWidth = '100%'; w.document.body.appendChild(i); }
  };

  /* ---------- equipo ---------- */
  function cargarEquipo() {
    return pedir('GET', 'personas').then(function (r) {
      var t = $('q-tabla');
      t.textContent = '';
      var h = t.appendChild(crear('thead')).appendChild(crear('tr'));
      ['Nombre', 'Marcas', 'Administra', 'Últimas entradas', ''].forEach(function (x) { h.appendChild(crear('th', '', x)); });
      var b = t.appendChild(crear('tbody'));
      if (!r.length) b.appendChild(crear('tr')).appendChild(crear('td', 'suave', 'Nadie ha entrado todavía.')).colSpan = 5;
      r.forEach(function (p) {
        var n = crear('input'), a = crear('input'), g = crear('button', 'plano', 'Guardar'), s = crear('td');
        n.value = n.defaultValue = p.nombre; n.maxLength = 60; n.setAttribute('aria-label', 'Nombre de ' + p.usuario);
        a.type = 'checkbox'; a.checked = a.defaultChecked = p.admin; a.setAttribute('aria-label', p.nombre + ' administra');
        p.sesiones.forEach(function (x) { s.appendChild(crear('small', '', fecha(x.creado) + ' · ' + x.equipo + (x.visto - x.creado > 600000 ? ' · activo hasta ' + fecha(x.visto) : ''))); });
        g.onclick = function () {
          trabajar(g, $('e-equipo'), function () { return pedir('POST', 'persona', { usuario: p.usuario, nombre: n.value, admin: a.checked }).then(function () { return Promise.all([cargarYo(), cargarEquipo()]); }); });
        };
        b.appendChild(con(crear('tr'), con(crear('td'), n, crear('small', '', p.usuario)), crear('td', '', p.marcas.map(function (m) { return MARCAS[m]; }).join(', ')), con(crear('td'), a), s, con(crear('td'), g)));
      });
    });
  }

  // Quien entra por primera vez aparece solo, sin recargar. No toca la tabla si hay un cambio sin guardar.
  setInterval(function () {
    if (document.hidden || seccion !== 'equipo' || [].some.call($('q-tabla').querySelectorAll('input'), function (i) { return i.value !== i.defaultValue || i.checked !== i.defaultChecked; })) return;
    cargarEquipo().catch(function () {});
  }, 20000);

  /* ---------- configuración ---------- */
  function cargarYo() { return pedir('GET', 'yo').then(function (r) { yo = r; pintarFiltros(); }); }
  function cargarAjustes() {
    document.querySelectorAll('.solo-admin').forEach(function (x) { x.hidden = !yo.admin; });
    $('wa-texto').textContent = yo.admin ? 'Conecta un número de ' + MARCAS[marca] + ' y elige quién lo atiende.' : 'Conecta tu número. Los leads que lleguen ahí quedan a tu nombre.';
    return cargarYo().then(function () {
      var caja = $('l-canales'), propias = yo.canales.filter(function (c) { return c.marca === marca; });
      pintarMeta();
      caja.textContent = '';
      if (!propias.length) caja.appendChild(crear('p', 'suave', 'Ninguna todavía.'));
      propias.forEach(function (c) {
        var f = crear('div', 'canal-fila');
        f.appendChild(con(crear('span', '', REDES[c.tipo] + ' · ' + c.nombre), crear('small', '', c.atiende.length ? (c.atiende.length > 1 ? 'Se reparten por turnos: ' : 'Atiende: ') + c.atiende.map(nombreDe).join(', ') : c.tipo === 'whatsapp' ? 'Nadie asignado: solo lo ven los administradores' : 'Nadie asignado: el lead queda con quien responda primero')));
        if (c.falla) f.firstChild.appendChild(crear('small', 'alerta', (c.tipo === 'whatsapp' ? '' : 'No se pudo leer: ') + c.falla));
        if (yo.admin) var q0 = boton(f, 'Quién atiende', function () { trabajar(q0, $('e-ajustes'), function () { return cargarYo().then(function () { elegirGente(f, c); }); }); });
        if (yo.admin || (yo.usuario && c.abrio === yo.usuario)) {
          if (c.tipo === 'whatsapp') boton(f, 'Ver estado', function () { seguirQr('id=' + c.id); });
          var q = boton(f, 'Quitar', function () {
            if (confirm('¿Quitar ' + c.nombre + '? Sus conversaciones dejan de verse.')) trabajar(q, $('e-ajustes'), function () { return pedir('POST', 'quitar-canal', { id: c.id }).then(cargarAjustes); });
          });
          q.classList.add('peligro');
        }
        caja.appendChild(f);
      });
    });
  }
  // Lo que la IA sabe de la marca. Lo cambia quien administra, sin tocar el programa.
  function cargarSaber() {
    if (!yo.admin) return;
    var m = marca;
    $('saber-titulo').textContent = 'Lo que sabe la IA de ' + MARCAS[m];
    $('saber').value = '';
    pedir('GET', 'saber?marca=' + m).then(function (r) { if (marca === m) $('saber').value = r.texto; }).catch(avisar);
  }
  $('f-saber').onsubmit = function (ev) {
    ev.preventDefault();
    trabajar(ev.submitter, $('e-saber'), function () {
      return pedir('POST', 'saber', { marca: marca, texto: $('saber').value }).then(function () { $('e-saber').textContent = 'Guardado.'; });
    });
  };
  function boton(donde, texto, tarea) { var b = crear('button', 'plano', texto); b.type = 'button'; b.onclick = tarea; return donde.appendChild(b); }
  function elegirGente(f, c) {
    var viejo = f.querySelector('form');
    if (viejo) return viejo.remove();
    var fo = crear('form'), g = crear('button', 'principal', 'Guardar');
    companeros().forEach(function (p) {
      var i = crear('input');
      i.type = 'checkbox'; i.value = p.usuario; i.checked = c.atiende.indexOf(p.usuario) >= 0;
      fo.appendChild(con(crear('label', 'marca'), i, crear('span', '', p.nombre)));
    });
    if (!fo.children.length) fo.appendChild(crear('span', 'suave', 'Cada persona aparece aquí después de entrar por primera vez.')); else fo.appendChild(g);
    fo.onsubmit = function (ev) {
      ev.preventDefault();
      var quienes = [].map.call(fo.querySelectorAll('input:checked'), function (x) { return x.value; });
      trabajar(g, $('e-ajustes'), function () { return pedir('POST', 'canal', { id: c.id, atiende: quienes }).then(cargarAjustes); });
    };
    f.appendChild(fo);
  }
  function seguirQr(cual) {
    var vuelta = ++relojQr;
    $('qr').hidden = false;
    $('qr-img').hidden = true;
    $('qr-texto').textContent = 'Consultando el número…';
    $('f-wa').scrollIntoView({ block: 'nearest' });
    (function mirar() {
      if (vuelta !== relojQr) return;
      pedir('GET', 'whatsapp?' + cual).then(function (r) {
        if (vuelta !== relojQr) return;
        $('qr-img').hidden = !r.qr;
        if (r.qr) $('qr-img').src = r.qr;
        if (r.estado === 'WORKING') { $('qr-texto').textContent = 'Número conectado. ' + (r.tandas ? 'Faltan ' + r.tandas + ' tandas de chats anteriores.' : r.chats ? 'Chats anteriores copiados: ' + r.chats + '.' : 'Sus chats recientes entran por tandas en los primeros minutos.') + (r.etiquetados ? ' Chats con etiqueta: ' + r.etiquetados + (r.sinchat ? ' (' + r.sinchat + ' sin mensajes recientes)' : '') + '.' : '') + (r.tandas && r.detalle ? ' Detalle: ' + r.detalle : ''); cargarAjustes(); return; }
        if (r.estado === 'FAILED') { $('qr-texto').textContent = 'No se pudo conectar. Quita el número y agrégalo otra vez.'; return; }
        $('qr-texto').textContent = r.qr ? 'En el teléfono: WhatsApp, Dispositivos vinculados, Vincular dispositivo. Escanea este código.' : 'Preparando el código…';
        setTimeout(mirar, 4000);
      }).catch(function (e) { $('qr-texto').textContent = e.message; });
    })();
  }
  $('f-wa').onsubmit = function (ev) {
    ev.preventDefault();
    trabajar(ev.submitter, $('e-ajustes'), function () {
      return pedir('POST', 'conectar-whatsapp', { marca: marca, nombre: $('n-wa').value }).then(function (r) {
        $('n-wa').value = '';
        seguirQr('sesion=' + encodeURIComponent(r.sesion));
        return cargarAjustes();
      });
    });
  };
  /* Facebook e Instagram van por separado, cada una con su clave. */
  function pintarMeta() {
    var de = function (red) { return yo.canales.filter(function (c) { return c.marca === marca && c.tipo === red; }); };
    var tt = $('f-tiktok'), suyas = de('tiktok'), sana = suyas.length && !suyas.some(function (c) { return c.falla; }), et = tt.querySelector('.estado');
    et.className = 'estado' + (sana ? ' bien' : suyas.length ? ' mal' : '');
    et.textContent = sana ? 'Conectado: ' + suyas.map(function (c) { return c.nombre; }).join(', ') : suyas.length ? 'Se cerró la conexión. Toca Conectar TikTok otra vez.' : 'Sin conectar';
    tt.querySelector('.pide-clave').hidden = $('n-tiktok').hidden = !!sana;
    $('tt-antes').hidden = !sana;
    $('n-zernio').value = tt.querySelector('.error').textContent = tt.querySelector('.paginas').textContent = '';
    document.querySelectorAll('.f-meta').forEach(function (f) {
      var red = f.dataset.red, mias = de(red);
      var bien = mias.length && !mias.some(function (c) { return c.falla; });
      var e = f.querySelector('.estado');
      e.className = 'estado' + (bien ? ' bien' : mias.length ? ' mal' : '');
      e.textContent = bien ? 'Conectado: ' + mias.map(function (c) { return c.nombre; }).join(', ') : mias.length ? 'No se pudo leer. Pega una clave nueva.' : 'Sin conectar';
      f.querySelector('.pide-clave').hidden = !!bien;
      f.querySelector('input').required = !bien;
      f.querySelector('.principal').hidden = !!bien;
      f.querySelector('.paginas').textContent = '';
      f.querySelector('.error').textContent = '';
    });
  }
  function conectarMeta(f, b, pagina) {
    var red = f.dataset.red, paginas = f.querySelector('.paginas');
    return trabajar(b, f.querySelector('.error'), function () {
      return pedir('POST', 'conectar-meta', { marca: marca, red: red, token: f.querySelector('input').value, pagina: pagina }).then(function (r) {
        paginas.textContent = '';
        if (r.elegir) {
          paginas.appendChild(crear('strong', '', 'Falta un paso: toca la página de ' + MARCAS[marca]));
          r.elegir.forEach(function (p) { var x = boton(paginas, p.nombre, function () { conectarMeta(f, x, p.id); }); });
          return;
        }
        f.querySelector('input').value = '';
        return cargarAjustes();
      });
    });
  }
  document.querySelectorAll('.f-meta').forEach(function (f) { f.onsubmit = function (ev) { ev.preventDefault(); conectarMeta(f, ev.submitter); }; });
  function conectarTiktok(b, cuenta) {
    var f = $('f-tiktok'), caja = f.querySelector('.paginas');
    return trabajar(b, f.querySelector('.error'), function () {
      return pedir('POST', 'conectar-tiktok', { marca: marca, clave: $('n-zernio').value.trim(), cuenta: cuenta }).then(function (r) {
        caja.textContent = '';
        if (r.url) { window.top.location.href = r.url; return; }
        if (!r.elegir) return cargarAjustes();
        caja.appendChild(crear('strong', '', 'Falta un paso: toca la cuenta de ' + MARCAS[marca]));
        r.elegir.forEach(function (c) { var x = boton(caja, c.nombre, function () { conectarTiktok(x, c.id); }); });
        var otra = boton(caja, 'Entrar con otra cuenta', function () { conectarTiktok(otra, 'otra'); });
      });
    });
  }
  $('tt-subir').onclick = function () { $('tt-archivo').click(); };
  $('tt-archivo').onchange = function () {
    var archivo = this.files[0], canal = yo.canales.filter(function (c) { return c.marca === marca && c.tipo === 'tiktok'; })[0], total = 0, van = 0;
    this.value = '';
    if (!archivo || !canal) return;
    $('tt-avance').textContent = 'Leyendo el archivo…';
    trabajar($('tt-subir'), $('f-tiktok').querySelector('.error'), function () {
      return HistoriaTiktok.leer(archivo, canal.nombre).then(function (l) {
        total = l.length;
        var tanda = function () {
          if (van >= total) return;
          return pedir('POST', 'historia-tiktok', { id: canal.id, mensajes: l.slice(van, van + 400) }).then(function () {
            van = Math.min(total, van + 400);
            $('tt-avance').textContent = 'Subiendo: ' + Math.floor(van / total * 100) + ' %';
            return tanda();
          });
        };
        return tanda();
      }).then(function () { $('tt-avance').textContent = 'Listo: ' + total.toLocaleString('es-VE') + ' mensajes revisados. Ya están en Conversaciones.'; }, function (e) { $('tt-avance').textContent = ''; throw e; });
    });
  };
  $('f-tiktok').onsubmit = function (ev) { ev.preventDefault(); conectarTiktok($('n-tiktok')); };

  /* ---------- al día ---------- */
  function alDia() {
    if (document.hidden || !yo || ocupado) return Promise.resolve();
    return pedir('GET', 'cambio').then(function (r) {
      if (r.cambio === cambio) return;
      cambio = r.cambio;
      contarUrgente();
      if (seccion === 'chats') return Promise.all([cargarLista(), abierta && abrir(abierta.id)]);
      if (seccion !== 'equipo' && seccion !== 'ajustes') return CARGAR[seccion]();
    }).catch(avisar);
  }
  // Cada 10 s y solo con la pantalla a la vista: así cabe de sobra en el plan gratis.
  setInterval(alDia, 10000);
  setInterval(function () { if (yo && !document.hidden) { contarUrgente(); if (seccion === 'hoy') cargarHoy().catch(function () {}); } }, 60000);
  setInterval(function () { if (yo && seccion === 'chats') pintarLista(); }, 60000);
  document.addEventListener('visibilitychange', alDia);
  $('zona').addEventListener('click', function () { $('aviso').hidden = true; }, true);

  // La oficina 3D pide abrir un chat. Devuelve falso mientras el CRM todavía está entrando.
  window.abrirChat = function (m, id) {
    if (!yo || $('app').hidden) return false;
    if (m !== marca && yo.marcas.indexOf(m) >= 0) elegirMarca(m);
    irAlChat(id).catch(avisar);
    return true;
  };

  /* ---------- inicio ---------- */
  function entrar(repetida) {
    if (!servidor) return puerta();
    var tenia = !!localStorage.getItem(LLAVE);
    return (tenia ? Promise.resolve() : AccesoCrm.conSesion(servidor)).then(function () { return pedir('GET', 'yo'); }).then(function (r) {
      yo = r;
      $('puerta').hidden = true;
      $('app').hidden = false;
      opciones($('f-etapa'), [['', 'Etapas']].concat(iguales(yo.embudos.ventas)));
      var m = localStorage.getItem(MARCA);
      seccion = 'chats';
      elegirMarca(yo.marcas.indexOf(m) >= 0 ? m : yo.marcas[0]);
      // La dirección de los avisos puede cambiar sola: se confirma cada vez que se abre.
      if (!como && puedeAvisar && localStorage.getItem('aurita_crm_avisos') === yo.usuario && Notification.permission === 'granted') suscribir().catch(function () {});
      return ir('chats').then(alDia);
    }).catch(function (e) {
      // La llave guardada ya no sirve: se pide otra con la sesión de Somos Aurita.
      if (tenia && !repetida && !localStorage.getItem(LLAVE)) return entrar(true);
      if (!localStorage.getItem(LLAVE)) return puerta(tenia ? '' : e.message);
      if (e.estado === 403) { puerta(); $('f-llave').hidden = true; $('puerta-texto').textContent = e.message; return; }
      // La sesión sigue buena y lo que falla es el servidor: no se pide la clave, se reintenta solo.
      puerta();
      $('f-llave').hidden = true;
      $('puerta-texto').textContent = e.message + ' Tu sesión sigue abierta: se reintenta solo.';
      setTimeout(entrar, 20000);
    });
  }
  $('f-llave').onsubmit = function (ev) {
    ev.preventDefault();
    var p = $('llave').value.trim();
    trabajar($('b-entrar'), $('puerta-error'), function () {
      // La llave de administrador es larga y entra sola, por si alguna vez falla el acceso normal.
      var listo = /^[a-f0-9]{64}$/.test(p) ? Promise.resolve(localStorage.setItem(LLAVE, p)) : AccesoCrm.entrar(servidor, $('usuario').value, p);
      return listo.then(function () { $('llave').value = ''; return entrar(); });
    });
  };
  // Si se inicia sesión en otra pestaña, esta entra sola.
  window.addEventListener('storage', function (ev) { if (/^(aurita_crm_llave|aura_eq_k|ita_eq_k)$/.test(ev.key) && ev.newValue && !yo) entrar(); });
  fetch('config.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (c) { servidor = c.servidor.replace(/\/$/, ''); entrar(); }, function () { puerta('No se pudo cargar. Revisa tu conexión.'); });
})();
