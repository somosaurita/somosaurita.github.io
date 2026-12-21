(function () {
  'use strict';
  var C = window.Conciliacion, $ = function (id) { return document.getElementById(id); };
  var TIPOS = { RCBS: ['Recibos en bolívares', 'entra'], RC: ['Recibos en divisas', 'entra'], RCEBC: ['Recibos EBC', 'entra'],
    GV: ['Gastos variables', 'sale'], GF: ['Gastos fijos', 'sale'], GP: ['Gastos de personal', 'sale'], PP: ['Pagos a proveedores', 'sale'], TRC: ['Traslado de cajas', 'traslado'] };
  var LINEAS = { italiana: 'Italiana', miller: 'Miller', ebc: 'EBC', maracaibo: 'Maracaibo' };
  // El equipo escribe RCBN, RCB y EBC en su hoja: buscar así también sirve.
  var ALIAS = { RCBS: 'RCBN', RC: 'RCB', RCEBC: 'EBC' };
  var CADA = 15000, PAGINA = 120;
  var datos = null, filas = [], filtro = 'todo', cuantas = PAGINA, abierta = null, pedido = '', repetido = false, desfase = 0, fallo = '';

  var n2 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), n4 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 4 });
  function plata(c, signo) { return c == null ? '' : (c < 0 ? '−' : '') + signo + n2.format(Math.abs(c) / 100); }
  function usd(c) { return plata(c, '$'); }
  function bs(c) { return plata(c, 'Bs '); }
  function monto(f) { return f.moneda === 'COP' ? plata(f.monto, 'COP ') : bs(f.bolivares); }
  // Acepta 52.800,50 y 52800.50.
  function leer(s) {
    s = s.replace(/[^\d.,-]/g, '');
    s = /^-?\d+\.\d{1,2}$/.test(s) ? s : s.replace(/\./g, '').replace(',', '.');
    return s ? Number(s) : 0;
  }
  function el(tag, texto, clase) { var e = document.createElement(tag); if (texto != null) e.textContent = texto; if (clase) e.className = clase; return e; }
  function dia(f) { var p = f.split('-'); return p[2] + '/' + p[1] + '/' + p[0].slice(2); }
  function hoy() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function corto(nombre) { return nombre.replace(/^CAJA /, '').replace(/\s*#?\d{4}$/, '').toLowerCase().replace(/(^|\s)\S/g, function (x) { return x.toUpperCase(); }).replace(/\b(Usd|Usdt|Mcbo)\b/g, function (x) { return x.toUpperCase(); }); }
  function caja(id) { var c = datos.cajas.find(function (x) { return x.id === id; }); return c ? corto(c.nombre) : 'Caja ' + id; }

  /* ---------- puerta ---------- */
  var invitacion = (/^#invitacion=([0-9a-f]{64})$/.exec(location.hash) || [])[1];
  function adentro(r) {
    localStorage.setItem(C.LLAVE, r.llave);
    if (!localStorage.getItem('hub_usuario')) localStorage.setItem('hub_usuario', invitacion.usuario);
    location.replace('../');
  }
  function puerta(mensaje) {
    document.querySelectorAll('dialog[open]').forEach(function (d) { d.close(); });
    $('app').hidden = true; $('puerta').hidden = false; $('sin-clave').hidden = true; $('con-clave').hidden = false; $('e-puerta').textContent = mensaje || '';
    if (invitacion) {
      $('puerta-usuario').hidden = true; $('usuario').required = false; $('puerta-otra').hidden = false;
      $('clave').autocomplete = 'new-password'; $('b-puerta').textContent = 'Crear mi clave';
      $('puerta-texto').textContent = 'Un momento…';
      $('f-puerta').classList.add('espera');
      C.pedir('invitacion', { codigo: invitacion }).then(function (p) {
        invitacion = { codigo: invitacion, usuario: p.usuario };
        if (p.via === 'hub') return C.pedir('aceptar', { codigo: invitacion.codigo }).then(adentro);
        $('puerta-titulo').textContent = 'Hola, ' + p.nombre;
        $('f-puerta').classList.remove('espera');
        $('puerta-texto').textContent = 'Tu usuario es «' + p.usuario + '». Crea una clave de 8 caracteres o más; con ella entras a Somos Aurita.';
        $('clave').focus();
      }).catch(function (e) { $('puerta-texto').textContent = e.message; $('b-puerta').disabled = true; });
      return;
    }
    var yo = localStorage.getItem('hub_usuario') || '';
    $('usuario').value = yo;
    // Juan Pablo y Miller no escriben clave aquí: abren cada aparato nuevo con un número que sale en la computadora.
    var deCasa = C.deCasa(yo);
    $('sin-clave').hidden = !deCasa; $('con-clave').hidden = deCasa; $('usuario').required = $('clave').required = !deCasa;
    $('puerta-texto').textContent = deCasa ? 'Este aparato todavía no está abierto. No necesitas clave:' : 'Escribe tu usuario y tu clave. Queda guardado en este dispositivo.';
    (deCasa ? $('numero') : yo ? $('clave') : $('usuario')).focus();
  }
  $('f-puerta').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var b = $('b-puerta'), clave = $('clave').value;
    $('e-puerta').textContent = '';
    if (!$('sin-clave').hidden) {
      try { await C.conNumero($('usuario').value, $('numero').value); $('numero').value = ''; empezar(); } catch (e) { $('e-puerta').textContent = e.message; }
      return;
    }
    if (invitacion && (clave.trim().length < 8 || clave !== $('clave2').value)) { $('e-puerta').textContent = clave.trim().length < 8 ? 'Usa 8 caracteres o más.' : 'Las dos claves no son iguales.'; return; }
    b.disabled = true;
    try {
      if (invitacion) {
        var r = await C.pedir('aceptar', { codigo: invitacion.codigo, clave: await C.propia(invitacion.usuario, clave) });
        return adentro(r);
      }
      await C.entrar($('usuario').value, clave);
      $('clave').value = '';
      empezar();
    } catch (e) { $('e-puerta').textContent = e.message; }
    b.disabled = false;
  });

  /* ---------- datos ---------- */
  var turno = 0;
  async function traer(todo) {
    var mio = ++turno, mes = $('mes').value;
    if (!mes) return;
    try {
      var r = await C.pedir('datos?mes=' + mes + (todo || !datos ? '' : '&v=' + datos.v));
      if (mio !== turno) return;
      desfase = r.ahora - Date.now(); fallo = '';
      if (r.igual) datos.revisado = r.revisado;
      else { datos = r; preparar(); pintar(); }
    } catch (e) {
      if (mio !== turno) return;
      if (e.estado === 401) { localStorage.removeItem(C.LLAVE); datos = null; return puerta(); }
      fallo = e.message;
    }
    estado();
  }
  function estado() {
    if (!datos) { $('estado').textContent = fallo; return; }
    var s = Math.max(0, Math.round((Date.now() + desfase - datos.revisado) / 1000));
    // La lectura es cada 10 minutos; de noche, cada hora.
    var hora = new Date(Date.now() + desfase - 4 * 3600000).getUTCHours(), tarde = s > (hora < 7 || hora >= 21 ? 7800 : 1800);
    $('estado').className = fallo || tarde ? 'tarde' : '';
    $('estado').textContent = fallo || (!datos.revisado ? 'Falta conectar POS Gold en Ajustes'
      : !tarde ? 'POS Gold al día, hace ' + (s < 60 ? s + ' s' : Math.round(s / 60) + ' min') : 'POS Gold sin actualizar desde hace ' + (s < 3600 ? Math.round(s / 60) + ' min' : s < 172800 ? Math.round(s / 3600) + ' h' : Math.round(s / 86400) + ' días'));
  }

  function preparar() {
    var vistos = {};
    filas = datos.anotados.filter(function (a) { return a.fecha.slice(0, 7) <= $('mes').value; }).map(function (a) {
      return Object.assign({}, a, { clave: 'a' + a.id, aqui: true, documento: a.tipo, tercero: a.quien, detalle: a.banco ? 'Desde ' + a.banco : '', valor: a.dolares, bolivares: a.moneda === 'VES' ? a.monto : null, tasa: a.moneda === 'USD' ? null : a.tasa, cuenta: 1, reparto: 1 });
    });
    datos.pos.forEach(function (p) {
      var f = Object.assign({}, p, { sentido: (TIPOS[p.tipo] || ['', p.nat === 'D' ? 'entra' : 'sale'])[1] });
      // Un traslado sale en las dos cajas: se muestra una vez, con su origen y su destino.
      if (f.sentido === 'traslado') {
        var otro = vistos[f.documento];
        if (otro) { otro.otro = Object.assign({}, p, { caja: f.caja }); if (f.nat === 'D') otro.destino = f.caja; else { otro.destino = otro.caja; otro.otro = Object.assign({}, otro, { otro: null }); Object.assign(otro, { caja: f.caja, saldo: f.saldo, saldo_bs: f.saldo_bs, bolivares: f.bolivares, comision: f.comision, cuenta: f.cuenta }); } return; }
        vistos[f.documento] = f;
      }
      f.clave = p.documento + p.caja;
      filas.push(f);
    });
    filas.forEach(function (f) {
      if (f.sentido === 'traslado' && !f.aqui && f.destino == null && f.nat === 'D') { f.destino = f.caja; f.caja = null; }
      f.texto = [f.documento, f.documento.replace(' ', ''), (ALIAS[f.tipo] || '') + f.documento.replace(/\D/g, ''), LINEAS[f.linea], f.tercero, f.detalle, f.factura, f.referencia, f.asesor, f.nota, f.valor / 100, f.bolivares && f.bolivares / 100].join(' ').toLowerCase();
    });
    filas.sort(function (a, b) { return a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0; });
  }

  var PASA = {
    todo: function () { return true; }, entra: function (f) { return f.sentido === 'entra'; }, sale: function (f) { return f.sentido === 'sale'; },
    pendiente: function (f) { return f.pendiente; }, revisar: function (f) { return f.revisar; }, falta: function (f) { return f.aqui; }
  };
  function pasa(id, f) { return PASA[id] ? PASA[id](f) : f.tipo === id; }

  function pintar() {
    $('puerta').hidden = true; $('app').hidden = false;
    var banco = datos.cajas.filter(function (c) { return c.bolivares; })[0], zona = $('banco');
    zona.textContent = '';
    if (banco) {
      zona.append(el('span', corto(banco.nombre)));
      if (banco.saldo_bs == null) { var br = el('br'), p = el('button', 'Poner el saldo del banco', 'principal'); p.onclick = function () { abrirSaldo(banco); }; zona.append(br, p); }
      else { var c = el('button', 'Corregir saldo'); c.onclick = function () { abrirSaldo(banco); }; zona.append(el('b', bs(banco.saldo_bs)), el('span', 'En POS Gold ' + usd(banco.saldo) + ' · '), c); }
    }
    $('cajas').replaceChildren.apply($('cajas'), datos.cajas.filter(function (c) { return !c.bolivares && Math.abs(c.saldo) >= 100; }).map(function (c) {
      var li = el('li', corto(c.nombre)), b = el('button', usd(c.saldo)); b.type = 'button'; b.title = 'Corregir saldo';
      b.onclick = function () { abrirSaldo(c); }; li.append(b); return li;
    }));
    var s = $('caja'), antes = s.value;
    s.replaceChildren.apply(s, [new Option('Todas las cajas', '')].concat(datos.cajas.map(function (c) { return new Option(corto(c.nombre), c.id); })));
    s.value = antes; if (s.selectedIndex < 0) s.value = '';
    listar();
  }

  function listar() {
    var cual = Number($('caja').value), q = $('buscar').value.trim().toLowerCase();
    var base = filas.filter(function (f) { return (!cual || f.caja === cual || f.destino === cual) && (!q || q.split(/\s+/).every(function (x) { return f.texto.indexOf(x) >= 0; })); });
    var op = [['todo', 'Todo'], ['entra', 'Entradas'], ['sale', 'Salidas']].concat(Object.keys(TIPOS).map(function (t) { return [t, t, TIPOS[t][0]]; }), [['pendiente', 'Sin identificar'], ['revisar', 'No cuadran', 'Los bolívares entre la tasa no dan los dólares'], ['falta', 'Falta en POS Gold']]);
    $('tipos').replaceChildren.apply($('tipos'), op.map(function (o) {
      var n = base.filter(function (f) { return pasa(o[0], f); }).length;
      if (!n && filtro !== o[0] && (o[0] === 'pendiente' || o[0] === 'falta' || o[0] === 'revisar')) return null;
      var b = el('button', o[1]); b.type = 'button'; b.setAttribute('aria-pressed', filtro === o[0]); b.append(el('small', n));
      if (o[2]) { b.title = o[2]; b.setAttribute('aria-label', o[2] + ', ' + n); }
      b.onclick = function () { filtro = o[0]; cuantas = PAGINA; listar(); };
      return b;
    }).filter(Boolean));

    var v = base.filter(function (f) { return pasa(filtro, f); }), t = { entra: 0, sale: 0, ebs: 0, sbs: 0, com: 0, cusd: 0 }, por = {};
    v.forEach(function (f) {
      if (f.sentido !== 'traslado') { t[f.sentido] += f.valor; if (f.cuenta === 1) t[f.sentido === 'entra' ? 'ebs' : 'sbs'] += f.bolivares || 0; }
      if (f.cuenta === 1 && (!f.moneda || f.moneda === 'VES')) { t.com += f.comision || 0; if (f.tasa) t.cusd += (f.comision || 0) / f.tasa; }
      if (f.sentido === 'entra' && f.linea) por[f.linea] = (por[f.linea] || 0) + f.valor;
    });
    var d = $('totales'); d.textContent = '';
    [['Entró', usd(t.entra) + (t.ebs ? ' (' + bs(t.ebs) + ')' : ''), 'entra'], ['Salió', usd(t.sale) + (t.sbs ? ' (' + bs(t.sbs) + ')' : ''), 'sale'], ['Comisiones pagadas', bs(t.com) + (t.cusd ? ' (' + usd(t.cusd) + ')' : ''), '']].forEach(function (x) {
      var g = el('div'); g.append(el('dt', x[0]), el('dd', x[1], x[2])); d.append(g);
    });

    $('lineas').textContent = Object.keys(LINEAS).filter(function (l) { return por[l]; }).map(function (l) { return LINEAS[l] + ' ' + usd(por[l]); }).join(' · ');

    var zona = $('lista'); zona.textContent = '';
    if (!v.length) { zona.append(el('p', filas.length ? 'Nada coincide con este filtro.' : datos.revisado ? 'No hay movimientos en este mes.' : 'Aquí aparecerán los movimientos cuando conectes POS Gold en Ajustes.', 'vacio')); return; }
    var tabla = el('table'), cab = el('tr'), cuerpo = el('tbody'), th = el('thead');
    [['Fecha'], ['Documento'], ['Movimiento'], ['Factura'], ['Referencia'], ['Caja'], ['Bolívares', 1], ['Tasa', 1], ['Comisión', 1], ['Dólares', 1]].concat(cual ? [['Saldo', 1]] : []).forEach(function (x) { cab.append(el('th', x[0], x[1] ? 'num' : '')); });
    th.append(cab);
    v.slice(0, cuantas).forEach(function (f) { cuerpo.append(renglon(f, cual)); });
    tabla.append(th, cuerpo); zona.append(tabla);
    if (v.length > cuantas) { var m = el('button', 'Ver más'); m.id = 'mas'; m.onclick = function () { cuantas += PAGINA; listar(); }; zona.append(m); }
  }

  function donde(f) { return f.sentido === 'traslado' ? (f.caja ? caja(f.caja) : '…') + ' → ' + (f.destino ? caja(f.destino) : '…') : caja(f.caja); }
  function nombre(f) { return f.pendiente ? 'Sin identificar' : f.sentido === 'traslado' ? 'Traslado' : f.tercero || f.detalle; }
  function renglon(f, cual) {
    var tr = el('tr');
    function td(c, x, num) { var e = el('td', x, num ? 'num' : ''); e.dataset.c = c; tr.append(e); return e; }
    td('fecha', dia(f.fecha), 1).style.textAlign = 'left';
    var doc = td('doc'), b = el('button', f.documento); b.type = 'button'; doc.append(b); doc.dataset.f = dia(f.fecha) + ' · ' + donde(f);
    var m = td('mov', nombre(f)); m.append(el('small', [f.asesor, f.detalle].filter(Boolean).join(' · ')));
    if (f.aqui) m.append(el('small', f.tipo === 'TRC' ? 'Anotado aquí' : 'Falta en POS Gold', 'marca'));
    if (f.revisar) m.append(el('small', 'No cuadra: ' + bs(f.bolivares) + ' entre ' + n4.format(f.tasa) + ' da ' + usd(f.bolivares / f.tasa), 'marca'));
    if (f.nota) m.append(el('small', '“' + f.nota + '”'));
    td('fac', f.factura); td('ref', f.referencia); td('caja', donde(f));
    var x = td('bs', monto(f), 1);
    if (f.reparto > 1) x.append(el('small', 'pago en ' + f.reparto + ' recibos'));
    var t = td('tasa', f.tasa ? n4.format(f.tasa) : '', 1);
    if (f.tasa_tipo) t.append(el('small', f.tasa_tipo));
    td('com', f.comision ? (f.moneda === 'USD' ? usd(f.comision) : f.moneda === 'COP' ? plata(f.comision, 'COP ') : bs(f.comision)) : '', 1);
    td('usd', null, 1).append(el('span', (f.sentido === 'entra' ? '+' : f.sentido === 'sale' ? '−' : '') + usd(f.valor), f.sentido));
    if (cual) {
      // Con una caja elegida se ve cómo quedó después de cada movimiento.
      var q = f.caja === cual ? f : f.otro, s = td('saldo', !q || f.aqui ? '' : q.saldo_bs != null ? bs(q.saldo_bs) : usd(q.saldo), 1);
      if (q && !f.aqui && q.saldo_bs != null) s.append(el('small', usd(q.saldo)));
    }
    tr.onclick = function () { detalle(f); };
    return tr;
  }

  /* ---------- detalle ---------- */
  function ecuacion(a, tasa, com, dolares) { return [a, tasa && n4.format(tasa), com, dolares].filter(Boolean).join(' – '); }
  function detalle(f) {
    abierta = f;
    $('t-detalle').textContent = nombre(f);
    var com = f.comision ? (f.moneda === 'USD' ? usd(f.comision) : f.moneda === 'COP' ? plata(f.comision, 'COP ') : bs(f.comision)) : '';
    $('cuentas').textContent = ecuacion(monto(f), f.tasa, com, usd(f.valor));
    var d = $('datos'); d.textContent = '';
    [['Documento', f.aqui ? (TIPOS[f.tipo] || [f.tipo])[0] : f.documento], ['Fecha', dia(f.fecha)], ['Caja', donde(f)], ['Factura', f.factura], ['Referencia', f.referencia], ['Asesor', f.asesor],
      ['Banco de origen', f.banco], ['Detalle', f.aqui ? '' : f.detalle], ['Tasa', f.aqui && f.tasa_tipo], ['Observación', f.aqui && f.nota], ['Anotó', f.aqui ? f.por : f.nota_por]].forEach(function (x) { if (x[1]) d.append(el('dt', x[0]), el('dd', x[1])); });
    $('de-pos').hidden = !!f.aqui; $('de-aqui').hidden = !f.aqui; $('b-anular').style.visibility = f.aqui ? '' : 'hidden';
    $('tasa-tipo').hidden = !f.tasa;
    document.querySelectorAll('[name=tt]').forEach(function (r) { r.checked = r.value === (f.tasa_tipo || ''); });
    $('g-linea').hidden = f.sentido !== 'entra'; $('linea').value = f.linea || '';
    $('corregir').hidden = f.bolivares == null;
    $('c-bs').value = f.bolivares ? n2.format(f.bolivares / 100) : ''; $('c-tasa').value = f.tasa ? n4.format(f.tasa) : ''; $('c-com').value = f.comision ? n2.format(f.comision / 100) : '';
    $('nota').value = f.aqui ? '' : f.nota; $('documento').value = ''; $('e-detalle').textContent = '';
    $('d-detalle').showModal();
  }
  function enviar(form, error, hacer, dlg) {
    $(form).addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var b = $(form).querySelector('button.principal');
      $(error).textContent = ''; b.disabled = true;
      try { await hacer(); $(dlg).close(); await traer(true); } catch (e) {
        if (e.estado === 401) { localStorage.removeItem(C.LLAVE); b.disabled = false; return puerta(); }
        $(error).textContent = e.message;
      }
      b.disabled = false;
    });
  }
  enviar('f-detalle', 'e-detalle', function () {
    if (abierta.aqui) {
      if (!$('documento').value.trim()) throw new Error('Escribe el número que tiene en POS Gold.');
      return C.pedir('reportado', { id: abierta.id, documento: $('documento').value });
    }
    var n = { documento: abierta.documento, tasa_tipo: (document.querySelector('[name=tt]:checked') || {}).value || '', nota: $('nota').value, linea: $('linea').value };
    if (!$('corregir').hidden) Object.assign(n, { bolivares: leer($('c-bs').value), tasa: leer($('c-tasa').value), comision: leer($('c-com').value) });
    return C.pedir('nota', n);
  }, 'd-detalle');
  $('b-anular').addEventListener('click', async function () {
    var motivo = prompt('¿Por qué se anula?');
    if (!motivo) return;
    try { await C.pedir('anular', { id: abierta.id, motivo: motivo }); $('d-detalle').close(); traer(true); } catch (e) { $('e-detalle').textContent = e.message; }
  });

  /* ---------- anotar ---------- */
  Object.keys(TIPOS).forEach(function (t) { $('a-tipo').append(new Option(t + ' · ' + TIPOS[t][0], t)); });
  function ajustar() {
    var s = TIPOS[$('a-tipo').value][1], m = $('a-moneda').value;
    $('g-destino').hidden = s !== 'traslado'; $('g-quien').hidden = s === 'traslado'; $('g-asesor').hidden = $('g-banco').hidden = s !== 'entra'; $('g-factura').hidden = s === 'traslado';
    $('l-quien').textContent = s === 'entra' ? 'Quién pagó' : 'A quién se le pagó'; $('l-caja').textContent = s === 'entra' ? 'Caja' : 'Sale de';
    document.querySelectorAll('.con-tasa').forEach(function (x) { x.hidden = m === 'USD'; });
    var signo = { VES: 'Bs ', COP: 'COP ', USD: '$' }[m], a = leer($('a-monto').value), t = m === 'USD' ? 1 : leer($('a-tasa').value), c = leer($('a-comision').value);
    $('a-cuenta').textContent = a > 0 && t > 0 ? ecuacion(m === 'USD' ? '' : plata(a * 100, signo), m === 'USD' ? 0 : t, c ? plata(c * 100, signo) : '', usd(Math.round(a * 100 / t))) : '';
    repetido = false; $('b-guardar').textContent = 'Guardar';
  }
  $('f-anotar').addEventListener('input', ajustar);
  $('a-tipo').addEventListener('change', function () { $('a-moneda').value = /^(RC|GF|PP)$/.test($('a-tipo').value) ? 'USD' : 'VES'; ajustar(); });
  $('a-caja').addEventListener('change', function () { var c = datos.cajas.find(function (x) { return x.id === Number($('a-caja').value); }); $('a-moneda').value = c && c.bolivares ? 'VES' : 'USD'; ajustar(); });
  $('b-anotar').addEventListener('click', function () {
    $('f-anotar').reset(); $('e-anotar').textContent = '';
    pedido = crypto.randomUUID();
    [$('a-caja'), $('a-destino')].forEach(function (s) { s.replaceChildren.apply(s, datos.cajas.map(function (c) { return new Option(corto(c.nombre), c.id); })); });
    if (datos.cajas[1]) $('a-destino').value = datos.cajas[1].id;
    $('a-fecha').value = hoy(); $('a-fecha').max = hoy();
    ajustar(); $('d-anotar').showModal();
  });
  enviar('f-anotar', 'e-anotar', async function () {
    var b = { pedido: pedido, repetido: repetido, tipo: $('a-tipo').value, fecha: $('a-fecha').value, caja: $('a-caja').value, destino: $('a-destino').value, moneda: $('a-moneda').value, tasa_tipo: $('a-tt').value, nota: $('a-nota').value,
      monto: leer($('a-monto').value), tasa: leer($('a-tasa').value), comision: leer($('a-comision').value) };
    ['quien', 'asesor', 'banco', 'factura', 'referencia'].forEach(function (k) { var g = $('g-' + k); b[k] = g && g.hidden ? '' : $('a-' + k).value; });
    try { await C.pedir('anotar', b); } catch (e) {
      if (e.estado === 409) { repetido = true; $('b-guardar').textContent = 'Guardar de todas formas'; }
      throw e;
    }
  }, 'd-anotar');

  /* ---------- saldo ---------- */
  var saldoDe = null;
  function abrirSaldo(c) {
    saldoDe = c; $('t-saldo').textContent = c.bolivares ? 'Saldo del banco' : 'Saldo de ' + corto(c.nombre); $('l-real').textContent = c.bolivares ? 'Bolívares' : 'Dólares';
    $('n-saldo').textContent = 'Escribe ' + (c.bolivares ? 'lo que muestra el banco' : 'cuánto hay') + ' en este momento. Desde ahí, cada movimiento lo sube o lo baja.';
    $('f-saldo').reset(); $('e-saldo').textContent = ''; $('d-saldo').showModal();
  }
  enviar('f-saldo', 'e-saldo', function () {
    if (!/\d/.test($('real').value)) throw new Error('Escribe el saldo.');
    return C.pedir('saldo', { caja: saldoDe.id, real: leer($('real').value) });
  }, 'd-saldo');

  /* ---------- cuadre ---------- */
  function sistema(c) { return c.bolivares ? c.saldo_bs : c.saldo; }
  function diferencias() {
    $('t-cajas').querySelectorAll('input').forEach(function (i) {
      var c = datos.cajas.find(function (x) { return x.id === Number(i.dataset.caja); }), celda = i.closest('tr').lastChild, hay = /\d/.test(i.value);
      var d = hay && sistema(c) != null ? Math.round(leer(i.value) * 100) - sistema(c) : null;
      celda.textContent = d == null ? '' : d === 0 ? 'Cuadra' : (d > 0 ? 'Sobra ' : 'Falta ') + (c.bolivares ? bs : usd)(Math.abs(d));
      celda.className = 'num ' + (d == null ? '' : d === 0 ? 'entra' : 'sale');
    });
    var b = datos.cajas.filter(function (c) { return c.bolivares; })[0], t = leer($('cierre').value);
    $('cambiaria').hidden = !b || b.saldo_bs == null;
    if (!b || b.saldo_bs == null || !(t > 0)) { $('t-cambiaria').textContent = ''; return; }
    // Igual que en la hoja: los dólares de la caja deben ser sus bolívares entre la tasa de cierre.
    var vale = Math.round(b.saldo_bs / t), dif = vale - b.saldo;
    $('t-cambiaria').textContent = bs(b.saldo_bs) + ' son ' + usd(vale) + ' y POS Gold tiene ' + usd(b.saldo) + '. ' + (dif ? 'Diferencia cambiaria por registrar allá: ' + usd(Math.abs(dif)) + (dif < 0 ? ' de salida.' : ' de entrada.') : 'No hay diferencia cambiaria.');
  }
  $('b-cuadre').addEventListener('click', function () {
    $('f-cuadre').reset(); $('e-cuadre').textContent = '';
    $('t-cajas').replaceChildren.apply($('t-cajas'), datos.cajas.filter(function (c) { return c.bolivares || Math.abs(c.saldo) >= 100; }).map(function (c) {
      var tr = el('tr'), n = el('td', corto(c.nombre)), td = el('td', null, 'num'), i = el('input'), u = datos.cuadres.find(function (x) { return x.caja === c.id; });
      if (u) { var d = u.contado - u.sistema; n.append(el('small', dia(u.fecha) + ', ' + u.por + ': ' + (d ? (d > 0 ? 'sobraban ' : 'faltaban ') + (c.bolivares ? bs : usd)(Math.abs(d)) : 'cuadró'))); }
      i.inputMode = 'decimal'; i.autocomplete = 'off'; i.dataset.caja = c.id; i.setAttribute('aria-label', 'Cuánto hay en ' + corto(c.nombre)); td.append(i);
      tr.append(n, el('td', sistema(c) == null ? 'Falta el saldo' : (c.bolivares ? bs : usd)(sistema(c)), 'num'), td, el('td', '', 'num'));
      return tr;
    }));
    diferencias(); $('d-cuadre').showModal();
  });
  $('f-cuadre').addEventListener('input', diferencias);
  enviar('f-cuadre', 'e-cuadre', function () {
    var l = Array.from($('t-cajas').querySelectorAll('input')).filter(function (i) { return /\d/.test(i.value); }).map(function (i) { return { caja: Number(i.dataset.caja), contado: leer(i.value) }; });
    if (!l.length) throw new Error('Escribe cuánto hay en al menos una caja.');
    return C.pedir('cuadre', { cajas: l });
  }, 'd-cuadre');

  /* ---------- ajustes ---------- */
  var conector = null; // lo que responde la extensión instalada en este navegador
  window.addEventListener('message', function (ev) {
    if (ev.source !== window || !ev.data || ev.data.tipo !== 'conector-estado') return;
    conector = ev.data;
    if ($('d-ajustes').open) conexion();
  });
  function saludar() { window.postMessage({ tipo: 'conector-hola' }, location.origin); }
  function conexion() {
    var c = conector;
    $('instalar').hidden = !!c; $('b-conectar').hidden = !c || c.conectado;
    $('conexion').textContent = !c ? 'Este navegador no tiene el conector.' : !c.conectado ? 'El conector está instalado. Falta conectarlo.' : c.error || 'Este navegador envía los movimientos de POS Gold cada 15 segundos, con Chrome abierto y la sesión de POS Gold iniciada.';
  }
  async function ajustes() {
    $('e-ajustes').textContent = '';
    conexion(); saludar();
    if (!$('d-ajustes').open) { $('enlace').hidden = true; $('d-ajustes').showModal(); }
    try {
      var a = await C.pedir('ajustes');
      $('b-desconectar').hidden = !a.conectores.length;
      var min = a.nube && Math.max(0, Math.round((Date.now() + desfase - a.nube) / 60000));
      $('nube').textContent = a.nube ? 'POS Gold se lee solo desde la nube, sin computadores encendidos. Última lectura: ' + (min < 1 ? 'ahora mismo' : min < 120 ? 'hace ' + min + ' min' : 'hace ' + Math.round(min / 60) + ' h') + '.' : 'La lectura automática todavía no ha empezado.';
      var yo = datos.yo.nombre;
      $('personas').replaceChildren.apply($('personas'), a.personas.map(function (p) {
        var li = el('li', p.nombre);
        if (!datos.yo.invita) li.append(el('span', p.via === 'hub' ? 'Clave de Somos Aurita' : p.lista ? 'Clave propia' : 'Falta crear su clave', 'suave'));
        else {
          var b = el('button', p.nombre === yo ? 'Abrir en mi celular' : p.via === 'hub' ? 'Enlace para entrar' : p.lista ? 'Cambiar clave' : 'Invitar', 'plano');
          b.onclick = async function () {
            b.disabled = true;
            try {
              var r = await C.pedir('invitar', { usuario: p.usuario });
              $('enlace').hidden = false;
              if (p.nombre === yo) {
                var img = new Image(); img.src = window.codigoQr(r.enlace); img.alt = 'Código para abrir Conciliación en tu celular';
                $('enlace').replaceChildren(el('p', 'Escribe este número en tu celular, en Conciliación o en Rutas. Vence en 10 minutos y sirve una vez.'), el('strong', r.numero.replace(/(\d{4})/, '$1 ')), el('p', 'O apunta la cámara de tu celular a este código:'), img);
                img.scrollIntoView({ block: 'nearest' });
                b.disabled = false; return;
              }
              $('enlace').textContent = 'Envíale este enlace solo a ' + p.nombre + '. Sirve una vez y vence en dos días: ' + r.enlace;
              if (navigator.clipboard) navigator.clipboard.writeText(r.enlace).then(function () { b.textContent = 'Enlace copiado'; }, function () {});
            } catch (e) { $('e-ajustes').textContent = e.message; }
            b.disabled = false;
          };
          li.append(b);
        }
        return li;
      }));
    } catch (e) { $('e-ajustes').textContent = e.message; }
  }
  $('b-ajustes').addEventListener('click', ajustes);
  $('b-con-clave').addEventListener('click', function () { $('sin-clave').hidden = true; $('con-clave').hidden = false; $('usuario').required = $('clave').required = true; $('clave').focus(); });
  $('b-conectar').addEventListener('click', async function () {
    this.disabled = true;
    try { var r = await C.pedir('conector', {}); window.postMessage({ tipo: 'conector-conectar', llave: r.llave }, location.origin); setTimeout(ajustes, 1500); } catch (e) { $('e-ajustes').textContent = e.message; }
    this.disabled = false;
  });
  $('b-desconectar').addEventListener('click', async function () {
    if (!confirm('¿Dejar de recibir datos de POS Gold en todos los computadores?')) return;
    try { await C.pedir('desconectar', {}); window.postMessage({ tipo: 'conector-conectar', llave: '' }, location.origin); setTimeout(ajustes, 800); } catch (e) { $('e-ajustes').textContent = e.message; }
  });

  /* ---------- arranque ---------- */
  document.querySelectorAll('.cerrar').forEach(function (b) { b.addEventListener('click', function () { b.closest('dialog').close(); }); });
  $('mes').value = hoy().slice(0, 7);
  $('mes').addEventListener('change', function () { cuantas = PAGINA; traer(true); });
  $('caja').addEventListener('change', function () { cuantas = PAGINA; listar(); });
  $('buscar').addEventListener('input', function () { cuantas = PAGINA; listar(); });
  function empezar() { saludar(); traer(true); }
  setInterval(function () { if (C.abierta() && !document.hidden && $('puerta').hidden) traer(); }, CADA);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && C.abierta() && datos) traer(); });
  setInterval(function () { if (datos) estado(); }, 1000);
  if (invitacion || !C.abierta()) puerta(); else empezar();
})();
