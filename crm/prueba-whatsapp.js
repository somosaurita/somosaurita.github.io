// Pantalla de la prueba de WhatsApp. Entra con la sesión del CRM; su servidor está en whatsapp-nube/.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); }, CRM = '', SERVIDOR = '', reloj = 0, pintado = '', reintento = false;
  var TEXTOS = {
    VACIO: ['Sin número', 'Toca el botón y escanea el código con el teléfono secundario.'],
    VENCIDO: ['El código venció', 'Pide otro cuando tengas el teléfono en la mano.'],
    DESCONECTADO: ['WhatsApp cerró la conexión', 'Pide otro código para volver a vincularlo.'],
    PREPARANDO: ['Conectando…', 'Espera unos segundos.'],
    QR: ['Escanea este código', 'En el teléfono: WhatsApp, Dispositivos vinculados, Vincular dispositivo.'],
    CONECTADO: ['Número conectado', 'Escríbele desde otro teléfono. El mensaje debe aparecer abajo en unos segundos.']
  };
  function crear(t, clase, texto) { var e = document.createElement(t); if (clase) e.className = clase; if (texto !== undefined) e.textContent = texto; return e; }

  function pedir(metodo, cuerpo) {
    return fetch(SERVIDOR + '/api/prueba', { method: metodo, headers: { authorization: 'Bearer ' + localStorage.getItem(AccesoCrm.LLAVE), 'content-type': 'application/json' }, body: cuerpo && JSON.stringify(cuerpo) })
      .catch(function () { throw new Error('Sin conexión. Revisa tu internet.'); })
      .then(function (r) {
        return r.json().then(function (j) {
          if (r.status === 401 && !reintento) { reintento = true; return AccesoCrm.conSesion(CRM).catch(function () { throw new Error('Entra primero en Somos Aurita y vuelve a abrir esta página.'); }).then(function () { return pedir(metodo, cuerpo); }); }
          if (!r.ok) throw new Error(j.error + (j.causa ? ' (' + j.causa + ')' : ''));
          reintento = false;
          return j;
        });
      });
  }

  function pintar(d) {
    var t = TEXTOS[d.estado];
    $('estado').textContent = t[0] + (d.numero ? ': +' + d.numero : '');
    $('estado').className = d.estado === 'CONECTADO' ? 'bien' : '';
    $('ayuda').textContent = t[1] + (d.estado !== 'CONECTADO' && d.cierre ? ' Último cierre: ' + d.cierre : '');
    $('qr').hidden = !d.qr;
    if (d.qr) $('qr').src = 'data:image/svg+xml,' + encodeURIComponent(d.qr);
    $('b-conectar').hidden = ['VACIO', 'VENCIDO', 'DESCONECTADO'].indexOf(d.estado) < 0;
    $('b-quitar').hidden = d.estado !== 'CONECTADO';
    $('s-salud').hidden = !(d.salud && d.salud.length);
    $('salud').textContent = '';
    (d.salud || []).forEach(function (s) {
      var f = crear('tr'), total = s.bien + s.mal;
      f.append(crear('td', '', s.dia.slice(8) + '/' + s.dia.slice(5, 7)), crear('td', 'num', total ? Math.floor(s.bien * 1000 / total) / 10 + '%' : '…'), crear('td', 'num', s.cortes), crear('td', 'num', s.mensajes));
      $('salud').append(f);
    });
    // Los mensajes solo se redibujan cuando cambian, para no borrar lo que se está escribiendo.
    var huella = JSON.stringify((d.mensajes || []).map(function (m) { return m.id; }));
    if (huella === pintado) return;
    pintado = huella;
    $('s-mensajes').hidden = !d.mensajes || !d.mensajes.length;
    $('mensajes').textContent = '';
    var vistos = {};
    (d.mensajes || []).forEach(function (m) {
      var c = crear('div', 'msj'), tel = m.contacto.split('@')[0];
      c.append(crear('b', '', m.mio ? 'Tú, a ' + tel : m.nombre || tel), crear('p', '', m.texto), crear('span', 'suave', new Date(m.fecha).toLocaleString('es-VE')));
      if (!m.mio && !vistos[m.contacto]) {
        vistos[m.contacto] = 1;
        var f = crear('form'), i = crear('input'), b = crear('button', 'principal', 'Responder');
        i.setAttribute('aria-label', 'Respuesta');
        i.maxLength = 2000;
        f.append(i, b);
        f.onsubmit = function (e) { e.preventDefault(); if (i.value.trim()) hacer(b, { accion: 'responder', contacto: m.contacto, texto: i.value }, function () { i.value = ''; }); };
        c.append(f);
      }
      $('mensajes').append(c);
    });
  }

  function mirar() {
    clearTimeout(reloj);
    if (document.hidden) return;
    return pedir('GET').then(function (d) {
      $('error').textContent = '';
      pintar(d);
      reloj = setTimeout(mirar, d.estado === 'CONECTADO' ? 6000 : 3000);
    }, function (e) { $('error').textContent = e.message; $('estado').textContent = 'No se pudo revisar'; reloj = setTimeout(mirar, 15000); });
  }

  function hacer(boton, cuerpo, listo) {
    boton.disabled = true;
    pedir('POST', cuerpo).then(function () { if (listo) listo(); return mirar(); }).catch(function (e) { $('error').textContent = e.message; }).then(function () { boton.disabled = false; });
  }

  $('b-conectar').onclick = function () { hacer(this, { accion: 'conectar' }); };
  $('b-quitar').onclick = function () { if (confirm('¿Desconectar el número y borrar sus mensajes de esta prueba?')) hacer(this, { accion: 'quitar' }); };
  document.addEventListener('visibilitychange', function () { if (!document.hidden && SERVIDOR) mirar(); });
  fetch('config.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (c) {
    CRM = c.servidor;
    SERVIDOR = CRM.replace('//aurita-crm.', '//aurita-whatsapp.');
    mirar();
  });
})();
