// El CRM de DI RUTA: los chats de su WhatsApp, en qué va cada contacto y los mensajes predeterminados. Lo abre diruta.js.
window.DiRutaCRM = function (T) {
  'use strict';
  var $ = T.$, R = window.DiRuta, el = R.el, pedir = T.pedir, boton = T.boton, cambiar = T.cambiar, avisar = T.avisar;
  var C = null, abierto = 0, chat = null, borradores = {}, foto = null, archivos = {};
  var DICE = { conectado: 'WhatsApp conectado', esperando: 'Falta escanear el código', caido: 'WhatsApp desconectado', sin_numero: 'WhatsApp sin conectar' };
  var ROL = { comercio: 'Comercio', repartidor: 'Repartidor' }, PASO = { creado: 'Al crear el pedido', voy: 'Cuando van a recogerlo', en_camino: 'Cuando va en camino', entregado: 'Al entregarlo' };

  async function traer() {
    C = await pedir('chats');
    if (abierto && !C.chats.some(function (c) { return c.id === abierto; })) cerrar();
    if (!abierto && C.chats.length && !T.chica()) abierto = C.chats[0].id;
    pintar(); await traerChat();
  }
  async function traerChat() {
    var id = abierto; if (!id) return;
    var x = await pedir('chat?id=' + id); if (id !== abierto) return;
    chat = x; pintarChat();
    var c = este(); if (c && c.sin_leer && !document.hidden && (!T.chica() || document.body.classList.contains('abierta'))) { await pedir('leido', { chat: id }); c.sin_leer = 0; pintarLista(); }
  }
  function este() { return C.chats.filter(function (c) { return c.id === abierto; })[0]; }
  function nombre(c) { return c.conocido || c.nombre || c.cliente || c.telefono || 'Sin nombre'; }
  function abrir(id) { if (abierto) borradores[abierto] = $('k-texto').value; abierto = id; chat = null; foto = null; $('k-texto').value = borradores[id] || ''; document.body.classList.add('abierta'); pintar(); traerChat().catch(function (e) { avisar(e.message); }); }
  function cerrar() { abierto = 0; chat = null; document.body.classList.remove('abierta'); }

  function pintar() {
    if (!C) return;
    var n = $('k-numero'); n.textContent = DICE[C.numero]; n.className = 'e ' + (C.numero === 'conectado' ? 'bien' : 'falta');
    $('k-conectar').textContent = C.numero === 'conectado' ? 'Ver conexión' : 'Conectar WhatsApp'; $('k-conectar').className = C.numero === 'conectado' ? '' : 'pri';
    cambiar($('k-etapa'), C.etapas.join(), function () { return [new Option('Todas las etapas', '')].concat(C.etapas.map(function (e) { return new Option(e, e); })); });
    pintarLista(); pintarChat();
  }
  function cuando(t) { var hoy = new Date().toDateString() === new Date(t).toDateString(); return hoy ? R.hora(t) : new Date(t).toLocaleDateString('es-VE', { day: '2-digit', month: '2-digit', timeZone: 'America/Caracas' }); }
  function pintarLista() {
    var b = $('k-buscar').value.trim().toLowerCase(), et = $('k-etapa').value;
    var l = C.chats.filter(function (c) { return (!et || c.etapa === et) && (!b || [nombre(c), c.nombre, c.telefono, c.ultimo_texto].join(' ').toLowerCase().indexOf(b) >= 0); });
    cambiar($('k-lista'), JSON.stringify([l, abierto, C.numero]), function () {
      if (!C.chats.length) return C.numero === 'conectado' ? T.vacio('Todavía no hay chats', 'Aquí entran los mensajes nuevos de tu WhatsApp. Pídele a alguien que te escriba para probar.') : T.vacio('Conecta tu WhatsApp', 'Escaneas un código con tu teléfono y los mensajes nuevos empiezan a llegar aquí.', boton('Conectar WhatsApp', 'pri', conexion));
      if (!l.length) return T.vacio('Ningún chat coincide', 'Cambia la búsqueda o la etapa.');
      return l.map(function (c) {
        var f = el('button', 'fila' + (c.sin_leer ? ' nuevo' : ''));
        f.append(el('b', '', nombre(c)), el('span', 'r suave', cuando(c.ultimo)), el('span', 'd', (c.ultimo_mio ? 'Tú: ' : '') + c.ultimo_texto), c.sin_leer ? el('span', 'cuenta', c.sin_leer) : el('span'), el('span', 'd', T.junto(ROL[c.rol] || (c.cliente && 'Cliente'), c.etapa)));
        f.setAttribute('aria-current', c.id === abierto); f.onclick = function () { abrir(c.id); }; return f;
      });
    });
  }

  /* ---------- la conversación ---------- */
  function pintarChat() {
    var c = abierto && este(); $('k-chat').hidden = $('k-datos').hidden = !c; if (!c) return;
    $('k-nombre').textContent = nombre(c); $('k-tel').textContent = c.telefono || 'Su teléfono está oculto en WhatsApp';
    var puede = C.numero === 'conectado'; $('k-enviar').disabled = !puede; $('k-texto').placeholder = puede ? 'Escribe un mensaje' : 'Conecta WhatsApp para responder';
    var mio = chat && chat.id === c.id ? chat : null, m = $('k-mensajes'), abajo = m.scrollHeight - m.scrollTop - m.clientHeight < 80, otro = m.__chat !== c.id; m.__chat = c.id;
    var firma = JSON.stringify([c.id, mio && mio.mensajes]);
    if (m.__firma !== firma) {
      var dia = '';
      cambiar(m, firma, function () {
        if (!mio) return [el('p', 'suave', 'Buscando los mensajes…')];
        var l = [];
        mio.mensajes.forEach(function (x) {
          var d = new Date(x.fecha).toLocaleDateString('es-VE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Caracas' });
          if (d !== dia) { dia = d; l.push(el('p', 'dia', d)); }
          var g = el('div', 'globo' + (x.mio ? ' mio' : '')); if (x.adjunto) g.append(adjunto(x)); if (x.texto) g.append(el('p', '', x.texto));
          g.append(el('small', '', T.junto(x.mio && x.quien, R.hora(x.fecha)))); l.push(g);
        });
        return l;
      });
      if (abajo || otro || m.__vacio) m.scrollTop = m.scrollHeight; m.__vacio = !mio;
    }
    pintarFoto(); pintarDatos(c, mio);
  }
  // Los archivos no se guardan: se piden a WhatsApp al abrirlos. Las fotos se abren solas.
  function adjunto(x) {
    if (x.adjunto.slice(0, 3) !== 'wa:') return el('p', 'suave', x.adjunto.replace(/^nota:/, ''));
    var a = JSON.parse(x.adjunto.slice(3)), caja = el('div', 'archivo');
    async function abrirlo() {
      var u = archivos[x.id] = archivos[x.id] || URL.createObjectURL(await T.bajar('archivo?id=' + x.id)), v;
      if (a.t === 'image' || a.t === 'sticker') { v = el('img'); v.alt = a.t === 'sticker' ? 'Sticker' : 'Foto'; v.onload = function () { var m = $('k-mensajes'); if (m.scrollHeight - m.scrollTop - m.clientHeight < v.height + 120) m.scrollTop = m.scrollHeight; }; }
      else if (a.t === 'audio' || a.t === 'video') { v = el(a.t); v.controls = true; }
      else { v = el('a', 'b', 'Guardar ' + (a.n || 'archivo')); v.href = u; v.download = a.n || 'archivo'; }
      if (v.tagName !== 'A') v.src = u; caja.replaceChildren(v);
    }
    function pide(t) { caja.replaceChildren(boton(t, '', abrirlo)); }
    if (archivos[x.id]) abrirlo();
    else if (a.t === 'image' || a.t === 'sticker') { caja.append(el('span', 'suave', 'Abriendo la foto…')); abrirlo().catch(function () { pide('Ver foto'); }); }
    else pide(a.t === 'audio' ? 'Escuchar audio' : a.t === 'video' ? 'Ver video' : 'Abrir ' + (a.n || 'archivo'));
    return caja;
  }
  function pintarFoto() { cambiar($('k-foto'), foto ? foto.mini : '', function () { if (!foto) return []; var i = el('img'); i.src = 'data:image/jpeg;base64,' + foto.mini; i.alt = 'Foto por enviar'; return [i, boton('Quitar foto', 'plano', async function () { foto = null; pintarFoto(); })]; }); }
  function achicar(b, lado, q) { var k = Math.min(1, lado / Math.max(b.width, b.height)), c = el('canvas'), x; c.width = Math.max(1, Math.round(b.width * k)); c.height = Math.max(1, Math.round(b.height * k)); x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height); return { d: c.toDataURL('image/jpeg', q).split(',')[1], w: c.width, h: c.height }; }
  $('k-archivo').onchange = async function () {
    var f = this.files[0], de = abierto; this.value = ''; if (!f) return;
    try { var b = await createImageBitmap(f), g = achicar(b, 1280, .75), m = achicar(b, 72, .5); b.close(); if (de === abierto) { foto = { datos: g.d, mini: m.d, ancho: g.w, alto: g.h }; pintarFoto(); } } catch (e) { avisar('No pude leer esa foto. Prueba con otra.'); }
  };
  $('k-forma').onsubmit = async function (ev) {
    ev.preventDefault(); var t = $('k-texto').value.trim(), id = abierto, f = foto, b = $('k-enviar'); if ((!t && !f) || b.disabled) return;
    b.disabled = true;
    // Se limpia solo cuando ya salió: si falla, lo escrito sigue ahí.
    try { await pedir('mensaje', { chat: id, texto: t, foto: f || undefined }); borradores[id] = ''; if (id === abierto) { $('k-texto').value = ''; foto = null; } await traer(); $('k-mensajes').scrollTop = $('k-mensajes').scrollHeight; } catch (e) { avisar(e.message); }
    b.disabled = C.numero !== 'conectado';
  };
  $('k-texto').addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !T.chica()) { e.preventDefault(); $('k-forma').requestSubmit(); } });
  $('k-volver').onclick = function () { borradores[abierto] = $('k-texto').value; cerrar(); pintar(); };
  $('k-listos').onclick = function () {
    // Al comercio, los de comercio; a los demás, los de cliente. Los generales, a todos.
    var id = abierto, otro = este().rol === 'comercio' ? 'cliente' : 'comercio'; $('l-lista').replaceChildren.apply($('l-lista'), C.listos.filter(function (l) { return l.para !== otro; }).map(function (l) {
      var b = el('button', 'fila'); b.type = 'button'; b.append(el('b', '', l.titulo), el('span'), el('span', 'd', l.texto));
      b.onclick = function () { b.disabled = true; pedir('usar?listo=' + l.id + '&chat=' + id).then(function (r) { if (id === abierto) { $('k-texto').value = r.texto; $('k-texto').focus(); } $('d-listos').close(); }).catch(function (e) { avisar(e.message); $('d-listos').close(); }); };
      return b;
    }));
    $('d-listos').showModal();
  };

  /* ---------- el contacto ---------- */
  function pintarDatos(c, x) {
    cambiar($('k-datos'), JSON.stringify([c.id, c.etapa, c.nota, c.nombre, c.rol, c.conocido, c.cliente, x && x.pedidos]), function () {
      var e = el('label', '', 'Etapa'), s = el('select'), n = el('label', '', 'Nota'), t = el('textarea', 'campo'), l = [], a = el('div', 'acciones');
      C.etapas.forEach(function (o) { s.append(new Option(o, o, false, o === c.etapa)); }); e.append(s);
      s.onchange = async function () { try { await pedir('chat', { id: c.id, etapa: s.value }); await traer(); } catch (z) { avisar(z.message); } };
      t.rows = 3; t.maxLength = 1000; t.value = c.nota; t.placeholder = 'Lo que haga falta recordar'; n.append(t);
      t.onchange = async function () { try { await pedir('chat', { id: c.id, nota: t.value }); c.nota = t.value; avisar('Nota guardada.'); } catch (z) { avisar(z.message); } };
      l.push(el('h3', '', c.rol ? ROL[c.rol] + ' de DI RUTA' : c.cliente ? 'Cliente' : 'Contacto nuevo'), e, n);
      if (c.telefono || c.rol === 'comercio') a.append(boton('Crear pedido', 'pri', async function () { T.abrirPedido(c.rol === 'comercio' ? { comercio: c.conocido } : { para: c.cliente || c.nombre, telefono: c.telefono }); }));
      if (!c.rol && c.telefono) a.append(boton('Agregar como comercio', '', async function () { T.abrirCom(null, { nombre: c.nombre, telefono: c.telefono }); }));
      if (!c.conocido) a.append(boton('Cambiar nombre', '', async function () { var f = $('f-nombre'); f.elements.nombre.value = c.nombre; f.querySelector('.error').textContent = ''; f.__chat = c.id; $('d-nombre').showModal(); }));
      a.append(boton('Quitar del CRM', 'plano', async function () { if (!await T.seguro('¿Quitar a ' + nombre(c) + ' del CRM? Se borra aquí y no vuelve a entrar, a menos que le escribas desde DI RUTA. En tu teléfono no cambia nada.', 'Sí, quitarlo')) return; await pedir('olvidar', { chat: c.id }); cerrar(); await traer(); }));
      l.push(a);
      if (x && x.pedidos.length) { l.push(el('h3', '', 'Sus pedidos')); x.pedidos.forEach(function (p) { var b = el('button', 'plano ped'), z = R.estado(p); b.append(el('span', '', p.para), el('span', 'e ' + z, T.NOMBRE[z])); b.onclick = function () { T.verPedido(p); }; l.push(b); }); }
      return l;
    });
  }
  T.alGuardar('f-nombre', async function (e) { await pedir('chat', { id: $('f-nombre').__chat, nombre: e.nombre.value }); $('d-nombre').close(); await traer(); });

  /* ---------- conectar el teléfono ---------- */
  var reloj = 0;
  async function conexion() { $('w-caja').__firma = null; $('w-caja').replaceChildren(el('p', 'suave', 'Buscando…')); $('d-whatsapp').showModal(); await mirar(); }
  async function mirar() {
    clearTimeout(reloj); if (!$('d-whatsapp').open) return;
    try { pintarConexion(await pedir('whatsapp')); } catch (e) { $('w-caja').__firma = null; $('w-caja').replaceChildren(el('p', 'error', e.message)); }
    clearTimeout(reloj); reloj = setTimeout(mirar, 3000);
  }
  async function accion(a) { var r = await pedir('whatsapp', { accion: a }); if (r.estado) pintarConexion(r); await mirar(); }
  function pintarConexion(w) {
    cambiar($('w-caja'), JSON.stringify(w), function () {
      if (w.estado === 'conectado') return [el('p', '', 'Tu WhatsApp está conectado. Los mensajes nuevos entran al CRM y lo que respondas aquí sale desde tu número.'), boton('Desconectar', 'plano', async function () { if (!await T.seguro('¿Desconectar tu WhatsApp de DI RUTA? Los chats que ya entraron se quedan aquí.', 'Sí, desconectar')) return; await accion('quitar'); await traer(); })];
      if (w.estado === 'esperando') {
        var p = el('ol', 'como'), q = w.qr ? el('img') : el('p', 'suave', 'Preparando el código…'); if (w.qr) { q.src = w.qr; q.alt = 'Código para conectar WhatsApp'; q.className = 'qr'; }
        ['Abre WhatsApp en tu teléfono.', 'Entra en Dispositivos vinculados.', 'Toca Vincular un dispositivo y apunta a este código.'].forEach(function (t) { p.append(el('li', '', t)); });
        return [q, p, boton('Pedir otro código', 'plano', function () { return accion('otro'); })];
      }
      return [el('p', '', w.estado === 'caido' ? 'WhatsApp cerró la conexión. Conéctalo otra vez.' : 'Vas a escanear un código con tu teléfono, así que ábrelo en una computadora.'),
        el('p', 'suave', 'Entran los mensajes nuevos de todos tus contactos, desde que lo conectes. No se copian tus chats de antes ni los grupos, y solo tú los ves. Los que no sean de DI RUTA los puedes quitar.'), boton('Mostrar el código', 'pri', function () { return accion('conectar'); })];
    });
    if (C && C.numero !== w.estado) { C.numero = w.estado; pintar(); }
  }
  $('k-conectar').onclick = function () { conexion().catch(function (e) { avisar(e.message); }); };

  /* ---------- mensajes predeterminados ---------- */
  var editaListo = null;
  function verListos() {
    $('t-lista').replaceChildren.apply($('t-lista'), C.listos.map(function (l) {
      var d = el('div', 'asig'), t = el('div'); t.append(el('b', '', l.titulo), el('p', 'suave', l.texto), el('p', 'suave', l.paso ? PASO[l.paso] + ', al ' + l.para + (l.solo ? '. Sale solo.' : '. Lo envías tú.') : 'Para usar en los chats.'));
      d.append(t, boton('Cambiar', '', async function () { abrirListo(l); })); return d;
    }));
  }
  function abrirListo(l) {
    var f = $('f-listo'); editaListo = l || null; f.reset(); f.querySelector('.error').textContent = '';
    $('t-titulo').textContent = l ? 'Cambiar mensaje' : 'Mensaje nuevo'; $('t-solo').hidden = !(l && l.paso); $('t-borrar').hidden = !l || !!l.paso;
    if (l) { f.elements.titulo.value = l.titulo; f.elements.texto.value = l.texto; f.elements.solo.checked = !!l.solo; $('t-cuando').textContent = l.paso ? 'Enviarlo solo: ' + PASO[l.paso].toLowerCase() + ', al ' + l.para : ''; }
    $('d-listo').showModal();
  }
  $('k-mensajes-listos').onclick = function () { if (!C) return; verListos(); $('d-plantillas').showModal(); };
  $('t-nuevo').onclick = function () { abrirListo(); };
  $('t-borrar').onclick = function () { T.con(this, async function () { if (!await T.seguro('¿Borrar el mensaje «' + editaListo.titulo + '»?', 'Sí, borrarlo')) return; await pedir('borrar-listo', { id: editaListo.id }); $('d-listo').close(); await traer(); verListos(); }); };
  [['nombre', 'Nombre'], ['comercio', 'Comercio'], ['repartidor', 'Repartidor'], ['enlace', 'Enlace del mapa'], ['cobrar', 'Lo que paga'], ['pedido', 'Número de pedido']].forEach(function (x) {
    var b = el('button', '', x[1]); b.type = 'button'; b.onclick = function () { var t = $('f-listo').elements.texto; t.setRangeText('{' + x[0] + '}', t.selectionStart, t.selectionEnd, 'end'); t.focus(); }; $('t-datos').append(b);
  });
  T.alGuardar('f-listo', async function (e) { await pedir('listo', { id: editaListo ? editaListo.id : undefined, titulo: e.titulo.value, texto: e.texto.value, solo: e.solo.checked }); $('d-listo').close(); await traer(); verListos(); });

  /* ---------- escribirle a un teléfono nuevo ---------- */
  function nuevo() { var f = $('f-escribir'); f.reset(); f.querySelector('.error').textContent = ''; if (C) f.elements.texto.value = (C.listos.filter(function (l) { return l.titulo === 'Saludo'; })[0] || { texto: '' }).texto; $('d-escribir').showModal(); }
  T.alGuardar('f-escribir', async function (e) {
    var n = e.nombre.value.trim(), t = e.texto.value.replace(/,? ?\{nombre\}/g, function (x) { return n ? x.replace('{nombre}', n.split(' ')[0]) : ''; });
    if (/\{\w+\}/.test(t)) throw new Error('Quita lo que está entre llaves o cámbialo por el dato.');
    var r = await pedir('mensaje', { telefono: e.telefono.value, nombre: n, texto: t }); $('d-escribir').close(); avisar('Mensaje enviado.'); abrir(r.id); await traer();
  });

  $('k-buscar').oninput = $('k-etapa').onchange = function () { if (C) pintarLista(); };
  return { traer: traer, pintar: pintar, nuevo: nuevo };
};
