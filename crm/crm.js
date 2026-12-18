(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var REDES = { whatsapp: 'WhatsApp', instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok' };
  var MARCAS = { aura: 'AURA', italiana: 'Italiana' };
  var LLAVE = 'aurita_crm_llave';
  var servidor = '', yo = null, red = '', abierta = null, cambio = -1, lista = [], relojQr = 0, turno = 0;

  // Todo lo que escribe un cliente entra como texto, nunca como HTML.
  function crear(etiqueta, clase, texto) {
    var e = document.createElement(etiqueta);
    if (clase) e.className = clase;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }
  function opciones(select, pares, valor) {
    select.textContent = '';
    pares.forEach(function (p) { var o = crear('option', '', p[1]); o.value = p[0]; select.appendChild(o); });
    select.value = valor || '';
  }
  function mayuscula(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
  function hora(n) {
    var d = new Date(n), hoy = new Date().toDateString() === d.toDateString();
    return d.toLocaleString('es-VE', hoy ? { hour: 'numeric', minute: '2-digit' } : { day: 'numeric', month: 'short' });
  }

  function pedir(metodo, ruta, cuerpo) {
    return fetch(servidor + '/api/' + ruta, {
      method: metodo,
      headers: { authorization: 'Bearer ' + localStorage.getItem(LLAVE), 'content-type': 'application/json' },
      body: cuerpo && JSON.stringify(cuerpo)
    }).catch(function () { throw new Error('Sin conexión. Revisa tu internet.'); }).then(function (r) {
      return r.json().then(function (j) {
        if (r.status === 401) { localStorage.removeItem(LLAVE); puerta(j.error); }
        if (!r.ok) throw new Error(j.error || 'Algo falló. Intenta de nuevo.');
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

  function puerta(error) {
    $('app').hidden = true;
    $('puerta').hidden = false;
    $('f-llave').hidden = !servidor;
    $('puerta-texto').textContent = servidor ? 'Abre el enlace que te dio el administrador, o pégalo aquí. Solo hace falta una vez en este dispositivo.' : 'El CRM todavía no está encendido.';
    $('puerta-error').textContent = error || '';
  }

  /* ---------- lista ---------- */
  function pintarRedes() {
    var hay = {};
    yo.canales.forEach(function (c) { hay[c.tipo] = 1; });
    $('redes').textContent = '';
    [''].concat(Object.keys(REDES).filter(function (t) { return hay[t]; })).forEach(function (t) {
      var b = crear('button', '', t ? REDES[t] : 'Todas');
      b.setAttribute('aria-pressed', t === red);
      b.onclick = function () { red = t; pintarRedes(); cargarLista(); };
      $('redes').appendChild(b);
    });
    var propios = yo.canales.filter(function (c) { return !red || c.tipo === red; });
    opciones($('f-canal'), [['', 'Cuentas']].concat(propios.map(function (c) { return [c.id, MARCAS[c.marca] + ' · ' + c.nombre + (red ? '' : ' · ' + REDES[c.tipo])]; })));
  }

  function cargarLista(antes) {
    var mio = ++turno;
    var q = new URLSearchParams({ tipo: red, canal: $('f-canal').value, etapa: $('f-etapa').value, buscar: $('buscar').value.trim(), antes: antes || '' });
    return pedir('GET', 'conversaciones?' + q).then(function (r) {
      if (mio !== turno) return;
      lista = antes ? lista.concat(r) : r;
      $('mas').hidden = r.length < 50;
      pintarLista();
    });
  }

  function pintarLista() {
    var caja = $('conversaciones');
    caja.textContent = '';
    if (!lista.length) caja.appendChild(crear('p', 'suave', yo.canales.length ? 'No hay conversaciones aquí.' : yo.admin ? 'Conecta la primera cuenta en «Canales y equipo».' : 'Todavía no hay cuentas conectadas.'));
    lista.forEach(function (c) {
      var b = crear('button', 'conv' + (c.sin_leer ? ' nueva' : ''));
      b.appendChild(crear('b', '', c.nombre || 'Cliente sin nombre'));
      b.appendChild(crear('time', '', hora(c.ultimo)));
      b.appendChild(crear('span', 'ultimo', c.ultimo_texto));
      b.appendChild(c.sin_leer ? crear('span', 'globo', c.sin_leer) : crear('span'));
      b.appendChild(crear('span', 'canal', [REDES[c.tipo], MARCAS[c.marca], c.canal, mayuscula(c.etapa), c.asignado].filter(Boolean).join(' · ')));
      b.setAttribute('aria-current', !!abierta && abierta.id === c.id);
      b.onclick = function () { abrir(c.id); };
      caja.appendChild(b);
    });
  }

  /* ---------- conversación ---------- */
  function abrir(id) {
    return pedir('GET', 'conversacion?id=' + id).then(function (c) {
      var otra = !abierta || abierta.id !== c.id;
      abierta = c;
      if (otra) { $('texto').value = ''; $('e-enviar').textContent = ''; pintarFicha(); }
      pintarChat(otra);
      document.body.classList.add('con-chat');
      if (c.sin_leer) return pedir('POST', 'leido', { id: c.id });
    }).catch(avisar);
  }

  function pintarChat(alFinal) {
    var caja = $('mensajes'), abajo = alFinal || caja.scrollHeight - caja.scrollTop - caja.clientHeight < 80;
    $('vacio').hidden = true;
    $('abierto').hidden = false;
    $('c-nombre').textContent = abierta.nombre || 'Cliente sin nombre';
    $('c-canal').textContent = [REDES[abierta.tipo], MARCAS[abierta.marca], abierta.canal].join(' · ');
    caja.textContent = '';
    abierta.mensajes.forEach(function (m) {
      var g = crear('div', 'msg' + (m.entrante ? '' : ' mio'), m.texto);
      if (/^https:\/\//.test(m.adjunto)) {
        var a = crear('a', '', 'Abrir archivo');
        a.href = m.adjunto; a.target = '_blank'; a.rel = 'noopener noreferrer';
        if (m.texto) g.appendChild(crear('br'));
        g.appendChild(a);
      } else if (m.adjunto || !m.texto) g.appendChild(crear('em', '', (m.texto ? '\n' : '') + 'Archivo: míralo en el teléfono'));
      g.appendChild(crear('small', '', [m.autor, hora(m.fecha)].filter(Boolean).join(' · ')));
      caja.appendChild(g);
    });
    if (abajo) caja.scrollTop = caja.scrollHeight;
  }

  function pintarFicha() {
    $('p-nombre').value = abierta.nombre;
    opciones($('p-etapa'), yo.etapas.map(function (e) { return [e, mayuscula(e)]; }), abierta.etapa);
    var nombres = yo.equipo.slice();
    if (abierta.asignado && nombres.indexOf(abierta.asignado) < 0) nombres.push(abierta.asignado);
    opciones($('p-asignado'), [['', 'Nadie todavía']].concat(nombres.map(function (n) { return [n, n]; })), abierta.asignado);
    $('p-notas').value = abierta.notas;
    $('e-ficha').textContent = '';
  }

  $('f-enviar').onsubmit = function (ev) {
    ev.preventDefault();
    var texto = $('texto').value.trim(), id = abierta.id;
    if (!texto) return;
    trabajar($('enviar'), $('e-enviar'), function () {
      return pedir('POST', 'enviar', { id: id, texto: texto }).then(function () {
        if (abierta.id === id) { $('texto').value = ''; return abrir(id); }
      });
    });
  };
  $('texto').onkeydown = function (ev) { if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) $('f-enviar').requestSubmit(); };
  $('sugerir').onclick = function () {
    var id = abierta.id;
    trabajar(this, $('e-enviar'), function () {
      return pedir('POST', 'sugerir', { id: id }).then(function (r) {
        if (abierta.id === id && !$('texto').value.trim()) { $('texto').value = r.texto; $('texto').focus(); }
      });
    });
  };
  $('f-ficha').onsubmit = function (ev) {
    ev.preventDefault();
    var n = { id: abierta.id, nombre: $('p-nombre').value.trim(), etapa: $('p-etapa').value, asignado: $('p-asignado').value, notas: $('p-notas').value };
    trabajar(ev.submitter, $('e-ficha'), function () {
      return pedir('POST', 'ficha', n).then(function () {
        $('e-ficha').textContent = 'Guardado';
        if (abierta.id === n.id) { Object.assign(abierta, n); $('c-nombre').textContent = n.nombre || 'Cliente sin nombre'; }
        return cargarLista();
      });
    });
  };
  $('ver-ficha').onclick = function () { $('ficha').hidden = !$('ficha').hidden; };
  $('cerrar-ficha').onclick = function () { $('ficha').hidden = true; };
  $('volver').onclick = function () { document.body.classList.remove('con-chat'); $('ficha').hidden = true; abierta = null; $('abierto').hidden = true; $('vacio').hidden = false; pintarLista(); };
  $('f-canal').onchange = $('f-etapa').onchange = function () { cargarLista().catch(avisar); };
  $('mas').onclick = function () { cargarLista(lista[lista.length - 1].ultimo).catch(avisar); };
  var espera;
  $('buscar').oninput = function () { clearTimeout(espera); espera = setTimeout(function () { cargarLista().catch(avisar); }, 350); };

  /* ---------- al día ---------- */
  function avisar(e) { $('aviso').textContent = e.message; $('aviso').hidden = false; }
  function alDia() {
    if (document.hidden || !yo) return Promise.resolve();
    return pedir('GET', 'cambio').then(function (r) {
      $('aviso').hidden = true;
      if (r.cambio === cambio) return;
      cambio = r.cambio;
      return Promise.all([cargarLista(), abierta && abrir(abierta.id)]);
    }).catch(avisar);
  }
  // Cada 10 s y solo con la pantalla a la vista: así cabe de sobra en el plan gratis.
  setInterval(alDia, 10000);
  document.addEventListener('visibilitychange', alDia);

  /* ---------- canales y equipo ---------- */
  function quitable(texto, pregunta, ruta, id, despues) {
    var li = crear('li'), b = crear('button', 'plano', 'Quitar');
    b.onclick = function () {
      if (confirm(pregunta)) trabajar(b, $('e-ajustes'), function () { return pedir('POST', ruta, { id: id }).then(despues); });
    };
    li.appendChild(crear('span', '', texto));
    li.appendChild(b);
    return li;
  }
  function pintarAjustes() {
    return Promise.all([pedir('GET', 'yo'), pedir('GET', 'usuarios')]).then(function (r) {
      yo = r[0];
      pintarRedes();
      $('l-canales').textContent = '';
      if (!yo.canales.length) $('l-canales').appendChild(crear('li', 'suave', 'Ninguna todavía.'));
      yo.canales.forEach(function (c) {
        var li = quitable([REDES[c.tipo], MARCAS[c.marca], c.nombre].join(' · '), '¿Quitar ' + c.nombre + '? Sus conversaciones dejan de verse.', 'quitar-canal', c.id, pintarAjustes);
        if (c.tipo === 'whatsapp') {
          var b = crear('button', 'plano', 'Ver estado');
          b.onclick = function () { seguirQr('id=' + c.id); };
          li.insertBefore(b, li.lastChild);
        }
        $('l-canales').appendChild(li);
      });
      $('l-equipo').textContent = '';
      if (!r[1].length) $('l-equipo').appendChild(crear('li', 'suave', 'Nadie todavía.'));
      r[1].forEach(function (x) {
        var marcas = x.marcas.split(',').map(function (m) { return MARCAS[m]; }).join(' e ');
        $('l-equipo').appendChild(quitable(x.nombre + ' · ' + marcas + (x.admin ? ' · administra' : ''), '¿Quitar el acceso de ' + x.nombre + '?', 'quitar-usuario', x.id, pintarAjustes));
      });
    });
  }
  function seguirQr(cual) {
    var vuelta = ++relojQr;
    $('qr').hidden = false;
    $('qr-img').hidden = true;
    $('qr-texto').textContent = 'Consultando el número…';
    (function mirar() {
      if (vuelta !== relojQr) return;
      pedir('GET', 'whatsapp?' + cual).then(function (r) {
        if (vuelta !== relojQr) return;
        $('qr-img').hidden = !r.qr;
        if (r.qr) $('qr-img').src = r.qr;
        if (r.estado === 'WORKING') { $('qr-texto').textContent = 'Número conectado.'; return; }
        if (r.estado === 'FAILED') { $('qr-texto').textContent = 'No se pudo conectar. Quita el número y agrégalo otra vez.'; return; }
        $('qr-texto').textContent = r.qr ? 'En el teléfono: WhatsApp, Dispositivos vinculados, Vincular dispositivo. Escanea este código.' : 'Preparando el código…';
        setTimeout(mirar, 4000);
      }).catch(function (e) { $('qr-texto').textContent = e.message; });
    })();
  }
  $('abrir-ajustes').onclick = function () { $('ajustes').showModal(); pintarAjustes().catch(function (e) { $('e-ajustes').textContent = e.message; }); };
  $('cerrar-ajustes').onclick = function () { $('ajustes').close(); };
  $('ajustes').onclose = function () { relojQr++; $('qr').hidden = true; $('enlace').hidden = true; $('enlace-texto').value = ''; $('n-meta').value = ''; $('paginas').textContent = ''; cargarLista().catch(avisar); };
  $('f-wa').onsubmit = function (ev) {
    ev.preventDefault();
    trabajar(ev.submitter, $('e-ajustes'), function () {
      return pedir('POST', 'conectar-whatsapp', { marca: $('n-marca').value, nombre: $('n-wa').value }).then(function (r) {
        $('n-wa').value = '';
        seguirQr('sesion=' + encodeURIComponent(r.sesion));
        return pintarAjustes();
      });
    });
  };
  function conectarMeta(boton, pagina) {
    return trabajar(boton, $('e-ajustes'), function () {
      return pedir('POST', 'conectar-meta', { marca: $('n-marca').value, token: $('n-meta').value, pagina: pagina }).then(function (r) {
        $('paginas').textContent = '';
        if (r.elegir) {
          $('paginas').appendChild(crear('span', '', '¿Cuál página es de ' + MARCAS[$('n-marca').value] + '?'));
          r.elegir.forEach(function (p) {
            var b = crear('button', 'plano', p.nombre);
            b.type = 'button';
            b.onclick = function () { conectarMeta(b, p.id); };
            $('paginas').appendChild(b);
          });
          return;
        }
        $('n-meta').value = '';
        $('paginas').appendChild(crear('span', '', 'Conectado: ' + r.conectados.join(' y ') + (r.sinInstagram ? '. Esta página no tiene Instagram enlazado.' : '')));
        return pintarAjustes();
      });
    });
  }
  $('f-meta').onsubmit = function (ev) { ev.preventDefault(); conectarMeta(ev.submitter); };
  $('n-tiktok').onclick = function () {
    trabajar(this, $('e-ajustes'), function () {
      return pedir('POST', 'conectar-tiktok', { marca: $('n-marca').value }).then(function (r) { window.top.location.href = r.url; });
    });
  };
  $('f-usuario').onsubmit = function (ev) {
    ev.preventDefault();
    var marcas = [].map.call(this.querySelectorAll('input[value]:checked'), function (x) { return x.value; }).filter(function (m) { return MARCAS[m]; });
    trabajar(ev.submitter, $('e-ajustes'), function () {
      return pedir('POST', 'usuario', { nombre: $('n-usuario').value, marcas: marcas, admin: $('n-admin').checked }).then(function (r) {
        $('f-usuario').reset();
        $('enlace').hidden = false;
        $('enlace-texto').value = r.enlace;
        $('enlace-texto').select();
        return pintarAjustes();
      });
    });
  };

  /* ---------- inicio ---------- */
  function leerLlave(t) { var m = /(?:#llave=|^)([a-zA-Z0-9_-]{32,})$/.exec(t.trim()); return m && m[1]; }
  function entrar() {
    if (!servidor || !localStorage.getItem(LLAVE)) return puerta();
    return pedir('GET', 'yo').then(function (r) {
      yo = r;
      $('puerta').hidden = true;
      $('app').hidden = false;
      $('abrir-ajustes').hidden = !yo.admin;
      opciones($('f-etapa'), [['', 'Etapas']].concat(yo.etapas.map(function (e) { return [e, mayuscula(e)]; })));
      pintarRedes();
      pintarLista();
      return alDia();
    }).catch(function (e) { puerta(e.message); });
  }
  $('f-llave').onsubmit = function (ev) {
    ev.preventDefault();
    var l = leerLlave($('llave').value);
    $('llave').value = '';
    if (!l) { $('puerta-error').textContent = 'Ese enlace no está completo.'; return; }
    localStorage.setItem(LLAVE, l);
    entrar();
  };
  var delEnlace = leerLlave(location.hash);
  if (delEnlace) { localStorage.setItem(LLAVE, delEnlace); history.replaceState(null, '', location.pathname); }
  fetch('config.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (c) { servidor = c.servidor.replace(/\/$/, ''); entrar(); }, function () { puerta('No se pudo cargar. Revisa tu conexión.'); });
})();
