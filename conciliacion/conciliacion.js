(function () {
  'use strict';
  var C = window.Conciliacion, $ = function (id) { return document.getElementById(id); };
  var TIPOS = { RCBS: ['Recibos en bolívares', 'entra'], RC: ['Recibos en divisas', 'entra'], RCEBC: ['Recibos EBC', 'entra'],
    GV: ['Gastos variables', 'sale'], GF: ['Gastos fijos', 'sale'], GP: ['Gastos de personal', 'sale'], PP: ['Pagos a proveedores', 'sale'], TRC: ['Traslado de cajas', 'traslado'] };
  var TIENDAS = { italiana: 'Italiana', ebc: 'AURA MARKET (EBC)' };
  var CONCEPTOS = Object.assign({}, TIENDAS, { gastos: 'Recibo de gastos', GV: 'Gasto variable', GF: 'Gasto fijo', GP: 'Gasto de personal', PP: 'Pago a proveedor', TRC: 'Traslado', envases: 'Envases (IYC)', diferencia: 'Diferencia', prestamo: 'Préstamo', deuda: 'Deuda pendiente', otro: 'Otro ingreso' });
  var SIN_TIENDA = [['diferencia', /\bDIF/i], ['gastos', /GASTO/i], ['envases', /IYC/i], ['prestamo', /PR[EÉ]STAMO/i], ['deuda', /DEUDA/i]];
  var EFECTIVO = [44, 55];
  // Se muestra solo el número de POS Gold. Quien busque con los nombres viejos (RCBN, RCB, EBC) igual lo encuentra.
  var ALIAS = { RCBS: ['RCBN'], RC: ['RCB', 'RCBN'], RCEBC: ['EBC'], TRC: ['TR'] };
  var CODIGO = /^(it|ebc|iyc|rcbn|rcbs|rcebc|rcb|rc|trc|tr|gv|gf|gp|pp)?[\s:-]*(\d+)$/;
  var CADA = 15000, PAGINA = 120;
  var datos = null, filas = [], vista = 'todo', tarea = '', cuantas = PAGINA, abierta = null, pedido = '', repetido = false, desfase = 0, fallo = '';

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
  function corto(nombre) { return nombre.replace(/^CAJA /, '').replace(/^DIVISA EFECTIVO MCBO$/, 'EFECTIVO MARACAIBO').replace(/\s*#?\d{4}$/, '').toLowerCase().replace(/(^|\s)\S/g, function (x) { return x.toUpperCase(); }).replace(/\b(Usd|Usdt|Mcbo)\b/g, function (x) { return x.toUpperCase(); }); }
  // En POS Gold los nombres están en mayúsculas.
  function propio(s) { return String(s || '').toLowerCase().replace(/(^|[\s(.\/-])([a-záéíóúüñ])/g, function (x, a, b) { return a + b.toUpperCase(); }).replace(/ (De|Del|La|Las|Los|Y|E) (?=\S)/g, function (x) { return x.toLowerCase(); }).replace(/\b(C\.a|S\.a)\b/gi, function (x) { return x.toUpperCase(); }); }
  function diaLargo(f) { var x = new Date(f + 'T12:00').toLocaleDateString('es-VE', { weekday: 'long', day: 'numeric', month: 'long' }); return f === hoy() ? 'Hoy, ' + x : x[0].toUpperCase() + x.slice(1); }
  function momento(n) { return new Date(n).toLocaleString('es-VE', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); }
  /* Qué es cada movimiento; dónde está el dinero lo dice la caja. Un ingreso lleva su tienda: la que marca POS Gold o la de la factura. Maracaibo es una caja: lo que entra ahí es de Italiana, salvo que sea EBC. Si no es de una tienda, lo dice el detalle. */
  function tienda(f) { return f.linea ? (f.linea === 'ebc' ? 'ebc' : 'italiana') : ''; }
  function concepto(f) {
    if (f.sentido !== 'entra') return f.tipo;
    if (f.linea === 'ebc' || f.tipo === 'RCEBC') return 'ebc';
    if (f.linea === 'italiana' || f.linea === 'miller') return 'italiana';
    var it = /\bIT/i.test(f.factura || ''), ebc = /EBC/i.test(f.factura || '');
    if (it !== ebc) return ebc ? 'ebc' : 'italiana';
    if (f.linea) return 'italiana';
    return (SIN_TIENDA.find(function (x) { return x[1].test(f.detalle || ''); }) || ['otro'])[0];
  }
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
    $('app').hidden = true; $('puerta').hidden = false; $('e-puerta').textContent = mensaje || '';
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
    $('puerta-texto').textContent = 'Escribe tu usuario y tu clave. Queda guardado en este dispositivo.';
    (yo ? $('clave') : $('usuario')).focus();
  }
  // Si el aparato ya tiene tu sesión de Somos Aurita, entra solo; si no, pide la clave.
  function abrir() { return C.sola().then(empezar, function () { puerta(); }); }
  $('f-puerta').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    var b = $('b-puerta'), clave = $('clave').value;
    $('e-puerta').textContent = '';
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
      if (alAbrir) { alAbrir(); alAbrir = null; }
    } catch (e) {
      if (mio !== turno) return;
      if (e.estado === 401) { localStorage.removeItem(C.LLAVE); datos = null; return abrir(); }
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
    $('estado').textContent = fallo || (!datos.revisado ? 'POS Gold todavía no se ha leído'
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
      var c = cruce(f) || '', num = c.replace(/\D/g, '');
      f.codigos = (num ? [c.replace(' ', '')].concat((ALIAS[f.tipo] || []).map(function (x) { return x + num; })) : []).join(' ').toLowerCase().split(' ').concat(f.factura === c ? [] : facturas(f.factura || '', f.detalle || '')).filter(Boolean);
      f.concepto = concepto(f);
      f.texto = [f.documento, f.codigos.join(' '), CONCEPTOS[f.concepto], donde(f), f.tercero, f.detalle, f.factura, f.referencia && 'ref. ' + f.referencia, f.asesor, f.nota, f.chat, usd(f.valor), monto(f), f.valor / 100, f.bolivares && f.bolivares / 100].join(' ').toLowerCase();
    });
    filas.sort(function (a, b) { return a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0; });
  }

  // Lo que cobra el banco, igual que en la hoja: 0,30 % de lo que sale y 1,5 % de lo que entra, mínimo Bs 14.
  function sinComision(f) { return !f.aqui && f.cuenta === 1 && f.bolivares > 0 && f.comision == null && f.fecha >= '2026-12-01' && enBs(f.caja); }
  function enBs(id) { return datos.cajas.some(function (c) { return c.id === id && c.bolivares; }); }
  function calculada(f) { return Math.max(1400, Math.round(f.bolivares * (f.sentido === 'entra' ? 0.015 : 0.003))); }
  function preguntar(f) {
    var d = el('div', null, 'comision'), e = el('span', '', 'error'), si = el('button', 'Cobró ' + bs(calculada(f)), 'principal'), no = el('button', 'No cobró', 'plano'), otra = el('button', 'Otro monto', 'plano');
    async function poner(c) {
      si.disabled = no.disabled = true; e.textContent = '';
      try { await C.pedir('comisiones', { lista: [{ documento: f.documento, comision: c / 100 }] }); await traer(true); }
      catch (x) { e.textContent = x.message; si.disabled = no.disabled = false; }
    }
    [si, no, otra].forEach(function (b) { b.type = 'button'; });
    si.onclick = function () { poner(calculada(f)); }; no.onclick = function () { poner(0); };
    otra.onclick = function () { detalle(f); $('de-pos').open = true; $('c-com').focus(); };
    e.setAttribute('role', 'alert'); d.append(si, no, otra, e); return d;
  }

  // Un pago repartido en varios recibos es una sola cosa por hacer: cuenta una vez.
  var TAREAS = {
    pendiente: ['Pagos sin saber de quién son', 'El dinero entró, falta el cliente en POS Gold', function (f) { return f.pendiente; }],
    cruzar: ['Pagos por cruzar con su chat', 'Al confirmarlos, el asesor lo ve en el chat', function (f) { return f.por_cruzar; }],
    revisar: ['Montos que no cuadran', 'Los bolívares entre la tasa no dan los dólares', function (f) { return f.revisar || f.al_reves; }],
    comision: ['Comisiones del banco por poner', 'POS Gold no las trae: di si el banco cobró', sinComision],
    falta: ['Anotados que faltan en POS Gold', 'Están aquí, pero allá todavía no', function (f) { return f.aqui && f.tipo !== 'TRC'; }]
  };
  var VISTAS = { todo: 'Todo', entra: 'Entró', sale: 'Salió', traslado: 'Traslados' };

  function pintar() {
    $('puerta').hidden = true; $('app').hidden = false;
    // Todas las cajas se ven iguales; la de bolívares va primero.
    $('cajas').replaceChildren.apply($('cajas'), datos.cajas.filter(function (c) { return c.bolivares || Math.abs(c.saldo) >= 100; }).map(function (c) {
      // Sin el saldo de partida nunca se inventa una cifra.
      var falta = c.bolivares && c.saldo_bs == null, li = el('li'), b = el('button', falta ? 'Escribir cuánto hay' : 'Corregir saldo'); b.type = 'button';
      b.onclick = function () { abrirSaldo(c); };
      li.append(el('span', c.bolivares ? 'Disponible en bolívares' : corto(c.nombre)), el('b', falta ? 'Bs —' : c.bolivares ? bs(c.saldo_bs) : usd(c.saldo), 'num'));
      if (c.bolivares) li.append(el('strong', usd(c.saldo) + ' en POS Gold', 'num'));
      // Tasas para hacer cuentas: la última recibida y el promedio de las últimas 10 (movimientos con tasa).
      if (c.bolivares) { var con = filas.filter(function (f) { return f.tasa > 0; }).slice(0, 10); if (con.length) { var suma = con.reduce(function (t, f) { return t + Number(f.tasa); }, 0); li.append(el('small', 'Última tasa: ' + n4.format(con[0].tasa) + ' · Promedio de las últimas ' + con.length + ': ' + n4.format(suma / con.length), 'tasas')); } }
      li.append(b); return li;
    }));
    // Una caja no puede deber dinero: si sale en negativo, falta anotar lo que le llegó de otra.
    var trc = Math.max.apply(null, filas.map(function (f) { return f.sentido === 'traslado' ? Number(cruce(f).replace(/\D/g, '')) : 0; }).concat(0)), resta = datos.cajas.reduce(function (t, c) { return t + (c.sin_anotar || 0); }, 0);
    $('avisos').replaceChildren.apply($('avisos'), datos.cajas.filter(function (c) { return c.bolivares ? c.saldo_bs < 0 && c.saldo_bs != null && !c.sin_anotar : c.saldo <= -100; }).map(function (c) {
      var d = el('div', null, 'aviso'), p = el('p'), a = el('button', 'Anotar el traslado', 'principal');
      p.append(el('b', corto(c.nombre) + ' está en ' + (c.bolivares ? bs(c.saldo_bs) : usd(c.saldo)) + '.'), ' Falta anotar uno o más traslados que llegaron a esa caja.' + (trc ? ' El último que tenemos es el TRC ' + trc + '.' : '')
        + (resta && !c.bolivares ? ' Mientras tanto, los bolívares son un estimado: ya les restamos ' + bs(resta) + '.' : ''));
      a.onclick = function () { anotar({ tipo: 'TRC', destino: c.id }); };
      d.append(p, a); return d;
    }));
    var s = $('caja'), antes = s.value;
    s.replaceChildren.apply(s, [new Option('Todas las cajas', '')].concat(EFECTIVO.every(function (x) { return datos.cajas.some(function (c) { return c.id === x; }); }) ? new Option('Efectivo: USD + Maracaibo', 'efectivo') : [], datos.cajas.map(function (c) { return new Option(corto(c.nombre), c.id); })));
    s.value = antes; if (s.selectedIndex < 0) s.value = '';
    listar();
  }

  function listar() {
    // El efectivo en dólares está en dos cajas de POS Gold: se pueden ver juntas.
    var junto = $('caja').value === 'efectivo', cual = junto ? 0 : Number($('caja').value), cuales = junto ? EFECTIVO : cual ? [cual] : null, de = $('concepto').value, q = $('buscar').value.trim().toLowerCase(), num = CODIGO.exec(q);
    // «IT 6884» o «RCBN-3841» es un número completo: no se busca «it» por un lado y «6884» por otro.
    if (num && num[1]) q = num[1] + num[2]; else num = null;
    var base = filas.filter(function (f) { return (!cuales || cuales.indexOf(f.caja) >= 0 || cuales.indexOf(f.destino) >= 0) && (!de || f.concepto === de) && (!q || (num ? f.codigos.some(function (x) { return x.indexOf(q) === 0; }) : q.split(/\s+/).every(function (x) { return f.texto.indexOf(x) >= 0; }))); });
    $('hacer').replaceChildren.apply($('hacer'), Object.keys(TAREAS).map(function (k) {
      var t = TAREAS[k], n = filas.filter(function (f) { return f.cuenta === 1 && t[2](f); }).length;
      if (!n && k === 'falta' && tarea !== k) return null;
      var b = el('button', null, n ? '' : 'hecho'); b.type = 'button'; b.setAttribute('aria-pressed', tarea === k); b.disabled = !n && tarea !== k;
      b.append(el('b', n || 'Al día'), el('span', t[0]), el('small', t[1]));
      b.onclick = function () { tarea = tarea === k ? '' : k; vista = 'todo'; $('tipo').value = ''; cuantas = PAGINA; listar(); if (tarea) $('movimientos').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); };
      return b;
    }).filter(Boolean));
    $('tipos').replaceChildren.apply($('tipos'), Object.keys(VISTAS).map(function (k) {
      var b = el('button', VISTAS[k]); b.type = 'button'; b.setAttribute('aria-pressed', !tarea && vista === k);
      b.onclick = function () { vista = k; tarea = ''; cuantas = PAGINA; listar(); };
      return b;
    }));
    $('t-mov').textContent = tarea ? TAREAS[tarea][0] : 'Movimientos';

    var tipo = $('tipo').value, v = base.filter(function (f) { return (!tarea || TAREAS[tarea][2](f)) && (vista === 'todo' || f.sentido === vista) && (!tipo || f.tipo === tipo); }), t = { entra: 0, sale: 0, ebs: 0, sbs: 0, com: 0, cusd: 0 }, por = {};
    v.forEach(function (f) {
      if (f.sentido !== 'traslado') { t[f.sentido] += f.valor; if (f.cuenta === 1) t[f.sentido === 'entra' ? 'ebs' : 'sbs'] += f.bolivares || 0; }
      if (f.cuenta === 1 && (!f.moneda || f.moneda === 'VES')) { t.com += f.comision || 0; if (f.tasa) t.cusd += (f.comision || 0) / f.tasa; }
      if (TIENDAS[f.concepto]) por[f.concepto] = (por[f.concepto] || 0) + f.valor;
    });
    var d = $('totales'); d.textContent = '';
    [['Entró', usd(t.entra) + (t.ebs ? ' (' + bs(t.ebs) + ')' : ''), 'entra'], ['Salió', usd(t.sale) + (t.sbs ? ' (' + bs(t.sbs) + ')' : ''), 'sale'], ['Comisiones pagadas', bs(t.com) + (t.cusd ? ' (' + usd(t.cusd) + ')' : ''), '']].concat(junto ? [['Hay hoy en las dos cajas', usd(datos.cajas.reduce(function (s, c) { return s + (EFECTIVO.indexOf(c.id) >= 0 ? c.saldo : 0); }, 0)), '']] : []).forEach(function (x) {
      var g = el('div'); g.append(el('dt', x[0]), el('dd', x[1], x[2])); d.append(g);
    });

    $('lineas').textContent = Object.keys(TIENDAS).filter(function (l) { return por[l]; }).map(function (l) { return TIENDAS[l] + ' ' + usd(por[l]); }).join(' · ');

    $('b-bajar').hidden = !v.length; $('b-bajar').onclick = function () { bajar(v); };
    var zona = $('lista'); zona.textContent = '';
    if (!v.length) { zona.append(el('p', tarea && !q && !cuales && !de ? 'Listo, no queda nada de esto por hacer.' : filas.length ? 'Nada coincide con este filtro.' : datos.revisado ? 'No hay movimientos en este mes.' : 'Aquí aparecerán los movimientos cuando conectes POS Gold en Ajustes.', 'vacio')); otroMes(q, zona.firstChild, false); return; }
    var ul, ultimo = '', cab = el('div', null, 'cabeza'); cab.setAttribute('aria-hidden', 'true');
    cab.append(el('span', 'Movimiento'), el('span', 'Caja'), el('span', 'Concepto'), el('span', 'Estado'), el('span', 'Monto', 'num'), el('span', 'Factura'), el('span', 'Cruce sistema')); zona.append(cab);
    v.slice(0, cuantas).forEach(function (f) {
      if (f.fecha !== ultimo) { ultimo = f.fecha; ul = el('ul'); zona.append(el('h3', diaLargo(f.fecha)), ul); }
      ul.append(renglon(f, cual));
    });
    if (v.length > cuantas) { var m = el('button', 'Ver más'); m.id = 'mas'; m.onclick = function () { cuantas += PAGINA; listar(); }; zona.append(m); }
    var tambien = el('p', '', 'vacio'); tambien.hidden = true; zona.append(tambien); otroMes(q, tambien, true);
  }

  /* Lo que se ve en la lista, con sus filtros, en un archivo que abre Excel. */
  C.csv = function (v) {
    function num(c) { return c == null ? '' : (c / 100).toFixed(2).replace('.', ','); }
    // Un texto que empiece como fórmula lleva un apóstrofo delante: Excel no debe ejecutarlo.
    function celda(x) { x = String(x == null ? '' : x).replace(/\s+/g, ' ').trim(); if (/^[=+@-]/.test(x) && !/^-?\d+(,\d+)?$/.test(x)) x = "'" + x; return /[";]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; }
    var r = [['Fecha', 'Movimiento', 'Caja', 'Llega a', 'Concepto', 'Tipo', 'Persona', 'Detalle', 'Factura', 'Cruce sistema', 'Referencia', 'Asesor', 'Bolívares', 'Tasa', 'Tipo de tasa', 'Comisión', 'Dólares', 'Traslado Bs', 'Traslado $', 'Saldo Bs', 'Saldo $', 'Observación', 'Estado']];
    v.slice().reverse().forEach(function (f) {
      var s = f.sentido === 'sale' ? -1 : 1, m = marca(f), pasa = f.sentido === 'traslado'; // Un traslado no es ingreso ni gasto: va en sus propias columnas.
      // Un pago en varios recibos: los bolívares y la comisión van una sola vez, para que la suma dé.
      var una = f.cuenta === 1;
      r.push([dia(f.fecha).replace(/(\d\d)$/, '20$1'), { entra: 'Entró', sale: 'Salió', traslado: 'Traslado' }[f.sentido], f.caja ? caja(f.caja) : '', f.destino ? caja(f.destino) : '', CONCEPTOS[f.concepto], (TIPOS[f.tipo] || [f.tipo])[0], propio(f.tercero), f.detalle, f.factura !== cruce(f) ? f.factura : '', cruce(f), f.referencia, f.asesor,
        una && !pasa && f.bolivares != null ? num(s * f.bolivares) : '', f.tasa ? String(f.tasa).replace('.', ',') : '', f.tasa_tipo, una ? num(f.comision) : '', pasa ? '' : num(s * f.valor), pasa && f.bolivares != null ? num(f.bolivares) : '', pasa ? num(f.valor) : '', num(f.saldo_bs), num(f.saldo), f.nota, m ? m[0] : '']);
    });
    return r.map(function (x) { return x.map(celda).join(';'); }).join('\r\n');
  };
  function bajar(v) {
    var a = el('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + C.csv(v)], { type: 'text/csv;charset=utf-8' }));
    a.download = 'conciliacion-' + $('mes').value + '.csv'; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
  }

  /* La lista es de un mes: si la factura o el cruce que buscan tiene pagos en otros, se dice cuáles. */
  var buscando = 0;
  function otroMes(q, p, hay) {
    var mia = ++buscando;
    if (!CODIGO.test(q) || q.replace(/\D/g, '').length < 3) return;
    setTimeout(async function () {
      if (mia !== buscando || !p.isConnected) return;
      try {
        var r = await C.pedir('donde?q=' + encodeURIComponent(q));
        if (mia !== buscando || !p.isConnected) return;
        var esta = r.esta.filter(function (x) { return x.fecha.slice(0, 7) !== $('mes').value; });
        if (!esta.length) { if (!hay && !r.esta.length && r.desde) p.textContent = 'No está. La plataforma tiene los movimientos desde el ' + dia(r.desde) + '; lo anterior se ve en POS Gold.'; return; }
        p.hidden = false; p.textContent = hay ? 'También hay en otros meses.' : 'No es de este mes.';
        var meses = {}; esta.forEach(function (x) { (meses[x.fecha.slice(0, 7)] = meses[x.fecha.slice(0, 7)] || []).push(x); });
        Object.keys(meses).sort().reverse().forEach(function (k) {
          var l = meses[k], x = l[0], b = el('button', l.length > 1 ? 'Ver ' + l.length + ' movimientos de ' + new Date(k + '-15T12:00').toLocaleDateString('es', { month: 'long', year: 'numeric' }) : 'Ver ' + [x.documento].concat(otros(x.documento)).join(' o ') + ', del ' + dia(x.fecha), 'principal'); b.type = 'button';
          b.onclick = function () { $('mes').value = x.fecha.slice(0, 7); $('caja').value = $('concepto').value = $('tipo').value = tarea = ''; vista = 'todo'; traer(true); };
          p.append(el('br'), b);
        });
      } catch (e) { /* queda el aviso de que nada coincide */ }
    }, 350);
  }

  /* Una factura por elemento: «IT 4581 - 4789 · EBC 188» son it4581, it4789 y ebc188. Sin letras es IT. Las de envases (IYC) vienen en el detalle. */
  function facturas(factura, detalle) {
    var de = 'it', r = [];
    (factura + ' ' + (detalle.match(/IYC[\s\d,\/-]*/gi) || []).join(' ')).toLowerCase().replace(/(iyc|it|ebc)[\s:-]*(?=\d)|\d{3,}/g, function (x, letras) { if (letras) de = letras; else if (/^\d/.test(x)) r.push(de + x); return x; });
    return r;
  }

  /* Todo lo que se puede escribir en el buscador para llegar a este movimiento. */
  function formas(f) {
    var c = cruce(f), l = [propio(f.tercero)].concat(f.factura === c ? [] : facturas(f.factura || '', f.detalle || '').map(function (x) { return x.replace(/^([a-z]+)/, function (y) { return y.toUpperCase() + '\u00a0'; }); }), c, f.referencia && 'ref.\u00a0' + f.referencia, monto(f), usd(f.valor));
    return l.filter(function (x, i) { return x && l.indexOf(x) === i; });
  }

  function donde(f) { return f.sentido === 'traslado' ? (f.caja ? caja(f.caja) : '…') + ' → ' + (f.destino ? caja(f.destino) : '…') : caja(f.caja); }
  function nombre(f) {
    if (f.sentido === 'traslado') return 'Pasó de ' + (f.caja ? caja(f.caja) : 'otra caja') + ' a ' + (f.destino ? caja(f.destino) : 'otra caja');
    if (f.pendiente) return 'Entró un pago sin identificar';
    var q = propio(f.tercero) || f.detalle;
    if (f.sentido === 'sale') return 'Se pagó a ' + q;
    return /^(ITALIANA DE FRAG|AURA MARKET)/i.test(f.tercero) ? 'Entró de ' + q : q + ' pagó';
  }
  // «Cruce sistema» es como el equipo llama al número del documento en POS Gold. Un traslado anotado aquí lo trae en «factura».
  function cruce(f) { return f.aqui ? (f.tipo === 'TRC' ? f.factura : '') : f.documento; }
  function marca(f) {
    return f.aqui && f.tipo !== 'TRC' ? ['Falta en POS Gold'] : f.pendiente ? ['Sin identificar'] : f.revisar || f.al_reves ? ['No cuadra'] : f.chat ? ['Cruzado', 'si'] : f.por_cruzar ? ['Por cruzar'] : null;
  }
  function renglon(f, cual) {
    var li = el('li'), b = el('button'), q = el('span', null, 'que'), n = el('span', null, 'cuanto num'), m = marca(f), signo = f.sentido === 'entra' ? '+' : f.sentido === 'sale' ? '−' : '';
    b.type = 'button'; b.onclick = function () { detalle(f); };
    q.append(el('b', nombre(f)));
    q.append(el('small', [f.referencia && 'ref.\u00a0' + f.referencia, f.sentido === 'entra' ? f.asesor : f.tipo === 'TRC' ? '' : f.detalle ? f.detalle[0] + f.detalle.slice(1).toLowerCase() : (TIPOS[f.tipo] || [''])[0]].filter(Boolean).join(' · ')));
    if (f.revisar) q.append(el('small', bs(f.bolivares) + ' entre ' + n4.format(f.tasa) + ' da ' + usd(f.bolivares / f.tasa)));
    if (f.al_reves) q.append(el('small', 'En POS Gold entró, pero el renglón copiado dice que salió. Si está bien, escribe una observación.'));
    if (f.nota) q.append(el('small', '“' + f.nota + '”'));
    // Un pago en varios recibos: cada renglón es su parte, para no ver los mismos bolívares dos veces.
    if (f.reparto > 1) n.append(el('b', signo + usd(f.valor)), el('small', 'parte de ' + monto(f)));
    else if (monto(f)) n.append(el('b', signo + monto(f)), el('small', usd(f.valor) + (f.tasa ? ' a ' + n4.format(f.tasa) : '')));
    else n.append(el('b', signo + usd(f.valor)));
    if (cual) {
      // Con una caja elegida se ve cómo quedó después de cada movimiento.
      var x = f.caja === cual ? f : f.otro;
      if (x && !f.aqui) n.append(el('small', 'Quedó en ' + (x.saldo_bs != null && !datos.cajas.some(function (c) { return c.sin_anotar; }) ? bs(x.saldo_bs) : usd(x.saldo))));
    }
    var e = el('span', m ? m[0] : '', 'marca' + (m && m[1] ? ' ' + m[1] : '')); e.hidden = !m;
    var z = el('span', null, 'numeros');
    [['Caja', donde(f), 'lugar'], ['Concepto', CONCEPTOS[f.concepto], 'concepto'], ['Factura', f.factura !== cruce(f) && f.factura, 'factura'], ['Cruce sistema', cruce(f), 'cruce']].forEach(function (x) { var s = el('span', null, x[2] + (x[1] ? '' : ' sin')); s.append(el('small', x[0]), el('b', x[1] || '—')); z.append(s); });
    b.append(q, e, n, z); li.append(b);
    if (tarea === 'comision') li.append(preguntar(f));
    return li;
  }

  /* ---------- detalle ---------- */
  function ecuacion(a, tasa, com, dolares) { return [a, tasa && n4.format(tasa), com, dolares].filter(Boolean).join(' – '); }
  function detalle(f) {
    abierta = f;
    $('t-detalle').textContent = nombre(f);
    var com = f.comision ? (f.moneda === 'USD' ? usd(f.comision) : f.moneda === 'COP' ? plata(f.comision, 'COP ') : bs(f.comision)) : '';
    $('cuentas').textContent = ecuacion(monto(f), f.tasa, com, usd(f.valor));
    var d = $('datos'); d.textContent = '';
    [['Factura', f.factura !== cruce(f) && f.factura], ['Cruce sistema', cruce(f)], ['Tipo', (TIPOS[f.tipo] || [f.tipo])[0]], ['Fecha', dia(f.fecha)], ['Caja', donde(f)], ['Referencia', f.referencia], ['Asesor', f.asesor], ['Concepto', CONCEPTOS[f.concepto]], ['Pago completo', f.reparto > 1 && usd(f.valor_total) + ' en ' + f.reparto + ' recibos'],
      ['Banco de origen', f.banco], ['Detalle', f.aqui ? '' : f.detalle], ['Tasa', f.aqui && f.tasa_tipo], ['Observación', f.nota], ['Anotó', f.aqui ? f.por : f.nota_por], ['Lo encuentras por', formas(f).join(' · ')]].forEach(function (x) { if (x[1]) d.append(el('dt', x[0]), el('dd', x[1])); });
    $('de-pos').hidden = !!f.aqui; $('de-aqui').hidden = !f.aqui; $('b-anular').hidden = !f.aqui;
    $('de-pos').open = !!f.revisar; pie();
    $('tasa-tipo').hidden = !f.tasa;
    document.querySelectorAll('[name=tt]').forEach(function (r) { r.checked = r.value === (f.tasa_tipo || ''); });
    $('g-linea').hidden = f.sentido !== 'entra'; $('linea').value = tienda(f);
    $('corregir').hidden = f.bolivares == null && !(f.sentido !== 'traslado' && enBs(f.caja));
    $('c-bs').value = f.bolivares ? n2.format(f.bolivares / 100) : ''; $('c-tasa').value = f.tasa ? n4.format(f.tasa) : ''; $('c-com').value = f.comision != null ? n2.format(f.comision / 100) : '';
    $('nota').value = f.aqui ? '' : f.nota; $('documento').value = ''; $('e-detalle').textContent = '';
    chat(f);
    if (!$('d-detalle').open) $('d-detalle').showModal();
    $('d-detalle').scrollTop = 0;
  }
  function pie() { $('pie-detalle').hidden = !abierta.aqui && !$('de-pos').open; }
  $('de-pos').addEventListener('toggle', pie);

  /* ---------- el chat de quien pagó ---------- */
  var REDES = { whatsapp: 'WhatsApp', instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok' }, MARCAS = { aura: 'AURA', italiana: 'Italiana' }, vuelta = 0;
  function boton(texto, clase, hacer) {
    var b = el('button', texto, clase); b.type = 'button';
    b.onclick = async function () {
      $('e-chat').textContent = ''; b.disabled = true;
      try { await hacer(); } catch (e) { if (e.estado === 401) { localStorage.removeItem(C.LLAVE); return abrir(); } $('e-chat').textContent = e.message; }
      b.disabled = false;
    };
    return b;
  }
  function deDonde(c) { return [REDES[c.tipo] || c.canal, REDES[c.tipo] && c.canal, MARCAS[c.marca], c.telefono].filter(Boolean).join(' · '); }
  function elegir(lista, cual) {
    $('x-chats').replaceChildren.apply($('x-chats'), lista.map(function (c) {
      var l = el('label', null, 'opcion'), i = el('input'), s = el('span');
      i.type = 'radio'; i.name = 'chat'; i.value = c.id; i.checked = c.id === cual;
      i.onchange = function () { compras(lista); };
      s.append(el('b', c.nombre || 'Sin nombre'), el('small', deDonde(c))); l.append(i, s); return l;
    }));
    compras(lista);
  }
  /* Si ese cliente tiene varias compras, hay que decir de cuál es el pago. */
  function compras(lista) {
    var c = lista.find(function (x) { return x.id === elegido(); }), l = c && c.compras || [], z = $('x-compras'), esperan = l.filter(function (x) { return x.espera; });
    z.textContent = ''; z.hidden = l.length < 2;
    if (z.hidden) return;
    var va = c.cruzada || (esperan.length === 1 ? esperan[0].vez : 0);
    z.append(el('legend', '¿De cuál compra es este pago?'));
    l.forEach(function (x) {
      var e = el('label', null, 'opcion'), i = el('input'), s = el('span');
      i.type = 'radio'; i.name = 'compra'; i.value = x.vez; i.checked = x.vez === va;
      s.append(el('b', 'Compra ' + x.vez + ' · ' + (x.estado === 'ganado' ? 'ganada' : x.etapa)), el('small', [x.valor && usd(Math.round(x.valor * 100)), 'empezó el ' + dia(new Date(x.empezo - 14400000).toISOString().slice(0, 10)), x.espera && 'espera un pago'].filter(Boolean).join(' · ')));
      e.append(i, s); z.append(e);
    });
  }
  function deCompra() {
    if ($('x-compras').hidden) return 0;
    var i = document.querySelector('[name=compra]:checked');
    if (!i) throw new Error('Elige de cuál compra es este pago.');
    return Number(i.value);
  }
  function elegido() { var i = document.querySelector('[name=chat]:checked'); return i ? Number(i.value) : 0; }
  function chat(f, listo) {
    var mia = ++vuelta, es = !f.aqui && f.sentido === 'entra' && /^RC/.test(f.tipo) && !f.pendiente;
    $('chat').hidden = !es;
    $('x-chats').textContent = $('x-botones').textContent = $('e-chat').textContent = ''; $('x-busca').hidden = $('x-historial').hidden = $('x-compras').hidden = true;
    if (!es) return;
    $('x-estado').textContent = 'Buscando su chat…';
    C.pedir('cruce?documento=' + encodeURIComponent(f.documento)).then(function (k) { if (mia === vuelta) pintarChat(f, k, listo); }, function (e) { if (mia === vuelta) { $('x-estado').textContent = ''; $('e-chat').textContent = e.message; } });
  }
  function pintarChat(f, k, listo) {
    var z = $('x-botones'), e = $('x-estado');
    z.textContent = $('x-chats').textContent = ''; $('x-busca').hidden = $('x-compras').hidden = true;
    var confirmar = function (texto) { return boton(texto, 'principal', async function () {
      if (!elegido()) throw new Error('Elige el chat.');
      await C.pedir('cruzar', { documento: f.documento, chat: elegido(), compra: deCompra() });
      await alDia(f, true);
    }); };
    var otro = boton('Es otro chat', 'plano', function () { buscar(''); });
    function buscar(aviso) {
      e.textContent = aviso; $('x-chats').textContent = ''; $('x-compras').hidden = true; $('x-busca').hidden = false; $('x-q').value = '';
      z.replaceChildren(confirmar('Sí, confirmar cruce')); $('x-q').focus();
    }
    if (k.cruce) {
      e.textContent = 'Pago confirmado en el chat de ' + (k.cruce.chat || 'este cliente') + (k.chats[0] && k.chats[0].compras && k.chats[0].compras.length > 1 && k.chats[0].cruzada ? ', compra ' + k.chats[0].cruzada : '') + '. Lo confirmó ' + k.cruce.por + ', ' + momento(k.cruce.cuando).replace(/\.$/, '') + '.' + (listo ? ' El asesor ya lo ve.' : '');
      if (k.chats[0] && k.chats[0].compras && k.chats[0].compras.length > 1) z.append(boton('Es de otra compra', 'plano', function () { e.textContent = ''; elegir(k.chats, k.chats[0].id); z.replaceChildren(confirmar('Guardar')); }));
      z.append(otro, boton('Quitar el cruce', 'plano', async function () { await C.pedir('descruzar', { documento: f.documento }); await alDia(f); }));
      var sigue = filas.find(function (x) { return x.por_cruzar && x.documento !== f.documento; });
      if (sigue) z.prepend(boton('Siguiente por cruzar', 'principal', function () { detalle(sigue); }));
    } else if (k.sinCrm) e.textContent = 'El CRM no respondió. Cierra y vuelve a abrir este pago.';
    else if (k.chats.length) {
      e.textContent = k.conocido ? 'Ya conocemos su chat:' : k.chats.length > 1 ? 'Puede ser alguno de estos. ¿Cuál es?' : '¿Es este su chat?';
      elegir(k.chats, k.conocido || k.chats.length === 1 ? k.chats[0].id : 0);
      z.append(confirmar('Sí, confirmar cruce'), otro);
    } else buscar('No encontré un chat con ese nombre.');

    var h = $('x-historial'), c = k.chats[0], solo = k.cruce || k.conocido; h.hidden = !k.pagos.length; h.open = false;
    h.children[0].textContent = 'Sus pagos y oportunidades (' + k.pagos.length + (k.pagos.length === 1 ? ' pago)' : ' pagos)');
    h.children[1].textContent = 'Compró ' + k.compras + (k.compras === 1 ? ' vez' : ' veces') + ' desde el ' + dia(k.desde) + (solo && c ? ' · ' + (c.abiertas > 1 ? c.abiertas + ' oportunidades abiertas' : c.abiertas || c.abiertas == null && c.estado === 'abierto' ? '1 oportunidad abierta' + (c.estado === 'abierto' ? ' (' + c.etapa + ')' : '') : 'ninguna abierta') + ' · ' + (c.perdidas ? c.perdidas + (c.perdidas === 1 ? ' perdida' : ' perdidas') : 'ninguna perdida') : '') + '.';
    h.children[2].replaceChildren.apply(h.children[2], k.pagos.map(function (p) {
      var li = el('li'), s = el('span'); s.append(el('b', dia(p.fecha)), el('small', [p.factura, p.referencia && 'ref. ' + p.referencia, p.documento].filter(Boolean).join(' · ')));
      var n = el('span', null, 'num'); n.append(el('b', p.bs ? bs(p.bs) : usd(p.usd))); if (p.bs) n.append(el('small', usd(p.usd)));
      li.append(s, n); return li;
    }));
  }
  async function alDia(f, listo) {
    await traer(true);
    var ya = filas.find(function (x) { return x.clave === f.clave; });
    if (!ya || !$('d-detalle').open) return;
    abierta = ya; chat(ya, listo);
  }
  var espera = 0;
  $('x-q').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') ev.preventDefault(); });
  $('x-q').addEventListener('input', function () {
    var q = this.value.trim(), mia = ++espera;
    if (q.length < 3) { $('x-chats').textContent = ''; return; }
    setTimeout(function () {
      if (mia !== espera) return;
      C.pedir('chats?q=' + encodeURIComponent(q)).then(function (l) {
        if (mia !== espera || $('x-busca').hidden) return;
        elegir(l, l.length === 1 ? l[0].id : 0); $('x-estado').textContent = l.length ? 'Elige el chat.' : 'Ningún chat se llama así.';
      }, function (e) { $('e-chat').textContent = e.message; });
    }, 350);
  });
  function enviar(form, error, hacer, dlg) {
    $(form).addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var b = $(form).querySelector('button.principal:not([type=button])');
      $(error).textContent = ''; b.disabled = true;
      try { await hacer(); $(dlg).close(); await traer(true); } catch (e) {
        if (e.estado === 401) { localStorage.removeItem(C.LLAVE); b.disabled = false; return abrir(); }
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
    var n = { documento: abierta.documento, tasa_tipo: (document.querySelector('[name=tt]:checked') || {}).value || '', nota: $('nota').value, linea: $('linea').value === tienda(abierta) ? abierta.linea || '' : $('linea').value };
    if (!$('corregir').hidden) Object.assign(n, { bolivares: leer($('c-bs').value), tasa: leer($('c-tasa').value), comision: $('c-com').value.trim() ? leer($('c-com').value) : '' });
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
    $('g-destino').hidden = s !== 'traslado'; $('g-quien').hidden = s === 'traslado'; $('g-asesor').hidden = $('g-banco').hidden = s !== 'entra'; $('l-factura').textContent = s === 'traslado' ? 'Cruce sistema (número TRC)' : 'Factura (IT)';
    $('l-quien').textContent = s === 'entra' ? 'Quién pagó' : 'A quién se le pagó'; $('l-caja').textContent = s === 'entra' ? 'Caja' : 'Sale de';
    document.querySelectorAll('.con-tasa').forEach(function (x) { x.hidden = m === 'USD'; });
    var signo = { VES: 'Bs ', COP: 'COP ', USD: '$' }[m], a = leer($('a-monto').value), t = m === 'USD' ? 1 : leer($('a-tasa').value), c = leer($('a-comision').value);
    $('a-cuenta').textContent = a > 0 && t > 0 ? ecuacion(m === 'USD' ? '' : plata(a * 100, signo), m === 'USD' ? 0 : t, c ? plata(c * 100, signo) : '', usd(Math.round(a * 100 / t))) : '';
    repetido = false; $('b-guardar').textContent = 'Guardar';
  }
  $('f-anotar').addEventListener('input', ajustar);
  $('a-tipo').addEventListener('change', function () { $('a-moneda').value = /^(RC|GF|PP)$/.test($('a-tipo').value) ? 'USD' : 'VES'; ajustar(); });
  $('a-caja').addEventListener('change', function () { var c = datos.cajas.find(function (x) { return x.id === Number($('a-caja').value); }); $('a-moneda').value = c && c.bolivares ? 'VES' : 'USD'; ajustar(); });
  $('b-anotar').addEventListener('click', function () { anotar(); });
  function anotar(ya) {
    $('f-anotar').reset(); $('e-anotar').textContent = '';
    pedido = crypto.randomUUID();
    [$('a-caja'), $('a-destino')].forEach(function (s) { s.replaceChildren.apply(s, datos.cajas.map(function (c) { return new Option(corto(c.nombre), c.id); })); });
    if (datos.cajas[1]) $('a-destino').value = datos.cajas[1].id;
    $('a-fecha').value = hoy(); $('a-fecha').max = hoy();
    if (ya) {
      $('a-tipo').value = ya.tipo; $('a-destino').value = ya.destino;
      // Lo normal es que el dinero salga del banco en bolívares.
      var de = datos.cajas.find(function (c) { return c.bolivares && c.id !== ya.destino; }) || datos.cajas.find(function (c) { return c.id !== ya.destino; });
      if (de) { $('a-caja').value = de.id; $('a-moneda').value = de.bolivares ? 'VES' : 'USD'; }
    }
    ajustar(); $('d-anotar').showModal();
  }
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
    saldoDe = c; $('t-saldo').textContent = c.bolivares ? 'Disponible en bolívares' : 'Saldo de ' + corto(c.nombre); $('l-real').textContent = c.bolivares ? 'Bolívares' : 'Dólares';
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
    // Los dólares de la caja deben ser sus bolívares entre la tasa de cierre.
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

  /* ---------- cuadrar con POS Gold ---------- */
  function lista(l) { return l.length > 1 ? l.slice(0, -1).join(', ') + ' y ' + l[l.length - 1] : l[0]; }
  function cuantos(l, uno, varios) { return (l.length === 1 ? '1 ' + uno : l.length + ' ' + varios) + ': ' + (l.length > 12 ? l.slice(0, 12).join(', ') + ' y ' + (l.length - 12) + ' más' : lista(l)) + '.'; }
  // Abre la ventana y espera los movimientos que manda el favorito desde POS Gold.
  function esperar() {
    var de = window.opener, reloj;
    history.replaceState(null, '', location.pathname);
    ['q-hecho', 'q-cajas', 'q-revisar'].forEach(function (x) { $(x).textContent = ''; }); $('q-tabla').hidden = true;
    $('d-pos').showModal();
    if (!de) { $('q-estado').textContent = 'Abre POS Gold y toca «Cuadrar cajas» en tu barra de favoritos.'; return; }
    $('q-estado').textContent = 'Leyendo POS Gold…';
    window.addEventListener('message', function oir(e) {
      if (e.source !== de || e.origin !== C.posgold || !e.data || (!e.data.error && !Array.isArray(e.data.cajas))) return;
      window.removeEventListener('message', oir); clearTimeout(reloj);
      cuadrar(e.data).catch(function (x) { $('q-estado').textContent = x.message; });
    });
    reloj = setTimeout(function () { $('q-estado').textContent = 'POS Gold no respondió. Vuelve a tocar «Cuadrar cajas» allá.'; }, 90000);
    de.postMessage('aurita-lista', C.posgold);
  }
  async function cuadrar(paquete) {
    if (paquete.error) throw new Error('Tu sesión de POS Gold está cerrada. Entra allá y vuelve a tocar «Cuadrar cajas».');
    $('q-estado').textContent = 'Comparando documento por documento…';
    var meses = [], m = paquete.desde.slice(0, 7), mes = hoy().slice(0, 7);
    while (m <= mes && meses.length < 3) { meses.push(m); m = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 1)).toISOString().slice(0, 7); }
    var r = await Promise.all(meses.map(function (x) { return C.pedir('datos?mes=' + x); })), ya = r[r.length - 1];
    var p = C.plan([].concat.apply([], r.map(function (x) { return x.pos; })), ya.cajas, paquete, hoy());
    for (var i = 0; i < p.enviar.length; i += 100) await C.pedir('cuadrar', { filas: p.enviar.slice(i, i + 100) });
    if (p.enviar.length) ya = await C.pedir('datos?mes=' + mes);
    var mal = 0;
    $('q-cajas').replaceChildren.apply($('q-cajas'), ya.cajas.map(function (c) {
      var x = paquete.cajas.find(function (y) { return y.id === c.id; }), alla = x ? Math.round(x.final * 100) : null, tr = el('tr');
      if (alla === c.saldo && Math.abs(alla) < 100) return null;
      if (alla !== c.saldo) mal++;
      tr.append(el('td', corto(c.nombre)), el('td', usd(c.saldo), 'num' + (alla === c.saldo ? '' : ' sale')), el('td', alla == null ? 'No está' : usd(alla), 'num')); return tr;
    }).filter(Boolean));
    $('q-tabla').hidden = false;
    var hecho = [];
    if (p.traslados.length) hecho.push(cuantos(p.traslados, 'traslado traído', 'traslados traídos'));
    if (p.centavos.length) hecho.push(cuantos(p.centavos, 'documento con los centavos corregidos', 'documentos con los centavos corregidos'));
    if (p.anulados.length) hecho.push(cuantos(p.anulados, 'anulado allá que ya no cuenta', 'anulados allá que ya no cuentan'));
    if (p.recientes.length) hecho.push(cuantos(p.recientes, 'movimiento reciente que entra solo en unos minutos', 'movimientos recientes que entran solos en unos minutos'));
    if (!hecho.length && !mal) hecho.push('No había nada que corregir.');
    $('q-hecho').replaceChildren.apply($('q-hecho'), hecho.map(function (t) { return el('li', t); }));
    $('q-estado').textContent = !mal ? 'Todas las cajas dan igual que POS Gold.' : p.recientes.length && !p.revisar.length ? 'Faltan los movimientos recientes para que todo dé igual.' : (mal === 1 ? 'Una caja no da' : mal + ' cajas no dan') + ' igual que POS Gold.';
    var ver = p.revisar.map(function (x) {
      var d = ya.cajas.find(function (c) { return c.id === x.caja; });
      return x.documento + (d ? ', ' + corto(d.nombre) : '') + ': aquí ' + (x.aqui == null ? 'no está' : usd(x.aqui)) + ' y en POS Gold ' + (x.alla == null ? 'no está' : usd(x.alla)) + '.';
    }).concat(!mal ? [] : ya.anotados.filter(function (a) { return a.tipo === 'TRC'; }).map(function (a) { return (a.factura || 'Traslado sin número') + ' de ' + usd(a.dolares) + ', anotado aquí por ' + a.por + ', no está en POS Gold.'; }),
      ya.pos.filter(function (x) { var c = ya.cajas.find(function (y) { return y.id === x.caja; }); return p.traslados.indexOf(x.documento) >= 0 && c && c.bolivares && x.bolivares == null; }).map(function (x) { return x.documento + ': en POS Gold no escribieron los bolívares, así que ese saldo no los descuenta.'; }));
    if (ver.length) { var ul = el('ul'); ver.forEach(function (t) { ul.append(el('li', t)); }); $('q-revisar').replaceChildren(el('h3', 'Por revisar'), ul); }
    else if (mal && !p.recientes.length) $('q-revisar').replaceChildren(el('p', 'Todos los documentos coinciden desde el ' + dia(paquete.desde) + '. La diferencia es de antes o de un saldo corregido a mano.'));
    await traer(true);
  }
  var alAbrir = /[?&]cuadrar=/.test(location.search) ? esperar : null;
  $('favorito').addEventListener('click', function (ev) { ev.preventDefault(); $('n-favorito').textContent = 'Aquí no se toca: arrástralo hasta la barra de favoritos.'; });

  /* ---------- ajustes ---------- */
  async function ajustes() {
    $('e-ajustes').textContent = $('n-favorito').textContent = '';
    $('s-favorito').hidden = false;
    $('favorito').href = C.favorito();
    if (!$('d-ajustes').open) { $('enlace').hidden = true; $('d-ajustes').showModal(); }
    try {
      var a = await C.pedir('ajustes');
      var min = a.nube && Math.max(0, Math.round((Date.now() + desfase - a.nube) / 60000));
      $('nube').textContent = a.nube ? 'POS Gold se lee solo desde la nube, sin computadores encendidos. Última lectura: ' + (min < 1 ? 'ahora mismo' : min < 120 ? 'hace ' + min + ' min' : 'hace ' + Math.round(min / 60) + ' h') + '.' : 'La lectura automática todavía no ha empezado.';
      var yo = datos.yo.nombre;
      $('personas').replaceChildren.apply($('personas'), a.personas.map(function (p) {
        var li = el('li', p.nombre);
        if (!datos.yo.invita) li.append(el('span', p.via === 'hub' ? 'Clave de Somos Aurita' : p.lista ? 'Clave propia' : 'Falta crear su clave', 'suave'));
        else if (p.nombre !== yo) {
          var b = el('button', p.via === 'hub' ? 'Enlace para entrar' : p.lista ? 'Cambiar clave' : 'Invitar', 'plano');
          b.onclick = async function () {
            b.disabled = true;
            try {
              var r = await C.pedir('invitar', { usuario: p.usuario });
              $('enlace').hidden = false;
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

  /* ---------- arranque ---------- */
  document.querySelectorAll('.cerrar').forEach(function (b) { b.addEventListener('click', function () { b.closest('dialog').close(); }); });
  $('mes').value = hoy().slice(0, 7);
  $('mes').addEventListener('change', function () { cuantas = PAGINA; traer(true); });
  $('tipo').append(new Option('Todos los tipos', '')); Object.keys(TIPOS).forEach(function (t) { $('tipo').append(new Option(TIPOS[t][0] + ' (' + t + ')', t)); });
  $('concepto').append(new Option('Todos los conceptos', '')); Object.keys(CONCEPTOS).forEach(function (t) { $('concepto').append(new Option(CONCEPTOS[t], t)); });
  ['caja', 'concepto', 'tipo'].forEach(function (x) { $(x).addEventListener('change', function () { cuantas = PAGINA; listar(); }); });
  $('buscar').addEventListener('input', function () { cuantas = PAGINA; listar(); });
  function empezar() { traer(true); }
  setInterval(function () { if (C.abierta() && !document.hidden && $('puerta').hidden) traer(); }, CADA);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && C.abierta() && datos) traer(); });
  setInterval(function () { if (datos) estado(); }, 1000);
  if (invitacion) puerta(); else if (C.abierta()) empezar(); else abrir();
})();
