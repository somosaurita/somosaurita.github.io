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
  function mesLargo(m) { var x = new Date(m + '-15T12:00').toLocaleDateString('es-VE', { month: 'long', year: 'numeric' }); return x[0].toUpperCase() + x.slice(1); }
  function cierre(m) { return (datos.cierres || []).find(function (c) { return c.mes === m; }); }
  function cerrado(f) { return !!cierre(f.fecha.slice(0, 7)); }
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
  var turno = 0, avisado = false;
  $('b-aviso').addEventListener('click', async function () {
    this.disabled = true; $('e-aviso').textContent = '';
    try { await C.pedir('enterado', {}); datos.yo.aviso = false; $('d-aviso').close(); } catch (e) { $('e-aviso').textContent = e.message; }
    this.disabled = false;
  });
  async function traer(todo) {
    // Mientras alguien escribe, la lista no se mueve; se pone al día al terminar.
    if (editor) { if (todo) sucio = true; return; }
    var mio = ++turno, mes = $('mes').value;
    if (!mes) return;
    try {
      var r = await C.pedir('datos?mes=' + mes + (todo || !datos ? '' : '&v=' + datos.v));
      if (mio !== turno) return;
      if (editor && datos) { sucio = true; return; }
      desfase = r.ahora - Date.now(); fallo = '';
      if (r.igual) { var antes = huellaCajas(); ['revisado', 'vivo', 'cerrada', 'desde'].forEach(function (k) { datos[k] = r[k]; }); if (antes !== huellaCajas()) pintar(); }
      else { datos = r; $('b-rastro').hidden = !r.yo.invita; preparar(); pintar(); }
      if (alAbrir) { alAbrir(); alAbrir = null; }
      // Sale al abrir, hasta que toque «Entendido».
      if (datos.yo.aviso && !avisado && !document.querySelector('dialog[open]')) { avisado = true; $('d-aviso').showModal(); }
    } catch (e) {
      if (mio !== turno) return;
      if (e.estado === 401) { localStorage.removeItem(C.LLAVE); datos = null; return abrir(); }
      fallo = e.message;
    }
    estado();
  }
  function estado() {
    if (!datos) { $('estado').textContent = fallo; return; }
    confianza();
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
  function sinComision(f) { return !f.aqui && !f.calculado && f.cuenta === 1 && f.bolivares > 0 && f.comision == null && f.fecha >= '2026-12-01' && enBs(f.caja); }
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
    // Un saldo que nadie ha comparado con POS Gold no se muestra como si estuviera bien.
    var duda = 'cuadrada' in datos && sinCuadrar();
    $('saldos').classList.toggle('duda', !!duda);
    confianza();
    // Todas las cajas se ven iguales; la de bolívares va primero.
    $('cajas').replaceChildren.apply($('cajas'), datos.cajas.filter(function (c) { return c.bolivares || Math.abs(c.saldo) >= 100; }).map(function (c) {
      // Sin el saldo de partida nunca se inventa una cifra.
      var falta = c.bolivares && c.saldo_bs == null, li = el('li'), b = el('button', falta ? 'Escribir cuánto hay' : 'Corregir saldo'); b.type = 'button';
      b.onclick = function () { abrirSaldo(c); };
      li.append(el('span', c.bolivares ? 'Disponible en bolívares' : corto(c.nombre)), el('b', falta ? 'Bs —' : c.bolivares ? bs(c.saldo_bs) : usd(c.saldo), 'num'));
      if (c.bolivares) li.append(el('strong', usd(c.saldo) + ' en POS Gold', 'num'));
      // Tasas para hacer cuentas: la última recibida y el promedio de las últimas 10 (movimientos con tasa).
      if (c.bolivares) { var con = filas.filter(function (f) { return f.tasa > 0; }).slice(0, 10); if (con.length) { var suma = con.reduce(function (t, f) { return t + Number(f.tasa); }, 0); li.append(el('small', 'Última tasa: ' + n4.format(con[0].tasa) + ' · Promedio de las últimas ' + con.length + ': ' + n4.format(suma / con.length), 'tasas')); } }
      if (duda) li.append(el('em', 'Sin confirmar'));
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
    botonMes();
    var s = $('caja'), antes = s.value;
    s.replaceChildren.apply(s, [new Option('Todas las cajas', '')].concat(EFECTIVO.every(function (x) { return datos.cajas.some(function (c) { return c.id === x; }); }) ? new Option('Efectivo: USD + Maracaibo', 'efectivo') : [], datos.cajas.map(function (c) { return new Option(corto(c.nombre), c.id); })));
    s.value = antes; if (s.selectedIndex < 0) s.value = '';
    listar();
  }

  // Con la sesión de POS Gold abierta en el servidor, él compara las cajas cada 30 segundos.
  function enlazado() { return datos.cerrada === 0; }
  function huellaCajas() { return (sinCuadrar() || '').replace(/\d+/g, '') + datos.cerrada; }
  function hace(ms) { var s = Math.max(0, Math.round((Date.now() + desfase - ms) / 1000)); return 'hace ' + (s < 90 ? s + ' s' : s < 5400 ? Math.round(s / 60) + ' min' : Math.round(s / 3600) + ' h'); }
  function confianza() {
    var duda = 'cuadrada' in datos && sinCuadrar(), t = !('cuadrada' in datos) ? '' : duda ? 'Estos saldos pueden estar mal. ' + duda
      : enlazado() ? 'Iguales a POS Gold, ' + hace(datos.vivo) + '. El servidor las compara solo cada 30 segundos.'
      : 'Iguales a POS Gold el ' + sinPunto(datos.cuadrada.cuando) + '. Los recibos y pagos entran solos; un traslado hecho después de esa hora todavía no está aquí.';
    if ($('confianza').textContent !== t) $('confianza').textContent = t;
  }
  // Sin esa sesión los traslados no entran solos: si hubo movimientos y nadie ha cuadrado, los saldos pueden estar mal.
  function sinCuadrar() {
    if (enlazado()) {
      if (Date.now() + desfase - datos.vivo > 180000) return 'El servidor no logra leer POS Gold desde ' + hace(datos.vivo) + '. Sigue intentando solo.';
      var m = datos.cuadrada ? datos.cuadrada.mal : 0;
      return m ? (m === 1 ? 'Una caja no da' : m + ' cajas no dan') + ' igual que POS Gold.' + (datos.yo.invita ? ' En «Trazabilidad» está cuál documento es distinto.' : ' Juan Pablo y Miller pueden ver cuál documento es distinto.') : null;
    }
    var c = datos.cuadrada, cuando = c && diaDe(c.cuando), horas = c ? (Date.now() + desfase - c.cuando) / 36e5 : 0, dice;
    if (!c) dice = ['Falta cuadrar las cajas con POS Gold.', ' Los traslados no entran solos.'];
    else if (c.mal) dice = [(c.mal === 1 ? 'Una caja no dio' : c.mal + ' cajas no dieron') + ' igual que POS Gold.', ' Fue el ' + sinPunto(c.cuando) + '. Vuelve a cuadrar.'];
    else if (cuando < datos.ultimo) dice = ['Hoy no se han cuadrado las cajas.', ' La última vez fue el ' + momento(c.cuando) + ', ' + c.por + '. Si hubo traslados, faltan.'];
    else if (cuando === hoy() && horas >= 3) dice = ['Hace ' + Math.floor(horas) + ' horas que no se cuadran las cajas.', ' Si hubo traslados desde entonces, faltan.'];
    else return null;
    return dice.join('') + (datos.yo.invita ? ' Toca «Conectar» y escribe las letras de POS Gold.' : ' Avísale a Juan Pablo o a Miller para que conecten POS Gold.');
  }
  /* El día en orden: primero que los saldos estén bien, después los pagos y al final contar lo que hay. */
  function pasos() {
    var l = [];
    if ('cuadrada' in datos) {
      var q = sinCuadrar(), une = !enlazado() && datos.yo.invita;
      l.push({ nombre: 'Cuadrar cajas', dice: une ? (datos.cerrada ? 'POS Gold cerró la sesión el ' + sinPunto(datos.cerrada) + '.' : 'El servidor todavía no está conectado a POS Gold.') + ' Escribe las letras una vez y las cajas se cuadran solas.' : q || (enlazado() ? 'Se cuadran solas cada 30 segundos.' : datos.cuadrada.por + ' las cuadró el ' + sinPunto(datos.cuadrada.cuando) + '.'),
        falta: !!q || une, boton: une ? 'Conectar' : 'Ver cómo va', hacer: une ? conectar : ajustes });
    }
    Object.keys(TAREAS).forEach(function (k) {
      var t = TAREAS[k], n = filas.filter(function (f) { return f.cuenta === 1 && t[2](f); }).length;
      if (!n && k === 'falta' && tarea !== k) return;
      l.push({ nombre: t[0], dice: n ? t[1] + '.' : 'No queda ninguno este mes.', falta: !!n, n: n, puesto: tarea === k, boton: tarea === k ? 'Ver todo' : 'Ver ' + n, hacer: function () {
        tarea = tarea === k ? '' : k; vista = 'todo'; $('tipo').value = ''; cuantas = PAGINA; listar();
        if (tarea) $('movimientos').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
      } });
    });
    var u = datos.cuadres.reduce(function (a, b) { return !a || b.fecha > a.fecha ? b : a; }, null), ya = !!u && u.fecha === hoy();
    l.push({ nombre: 'Contar cajas', dice: (u ? u.por + ' las contó el ' + dia(u.fecha) + '.' : 'Nadie las ha contado todavía.') + (ya ? '' : ' Compara lo que hay con lo que dice el sistema.'), falta: !ya, boton: ya ? 'Contar otra vez' : 'Contar', hacer: contarCajas });
    return l;
  }
  function pintarPasos() {
    var l = pasos(), faltan = l.filter(function (x) { return x.falta; }), primero = faltan[0];
    $('n-hacer').textContent = faltan.length ? (faltan.length === 1 ? 'Queda 1 cosa.' : 'Quedan ' + faltan.length + ' cosas.') + ' Empieza por la primera.' : 'Todo está al día.';
    $('hacer').replaceChildren.apply($('hacer'), l.map(function (x) {
      var li = el('li', null, x.falta ? '' : 'hecho'), d = el('div'), b = el('button', x.boton, x === primero ? 'principal' : ''); b.type = 'button';
      d.append(el('b', x.nombre), el('small', x.dice)); li.append(d);
      if (x.puesto != null) b.setAttribute('aria-pressed', x.puesto);
      b.setAttribute('aria-label', x.boton + ': ' + x.nombre); b.onclick = x.hacer;
      if (x.falta || x.puesto || x.hacer === contarCajas) li.append(b); else li.append(el('span', 'Al día'));
      return li;
    }));
  }
  /* ---------- conectar el servidor con POS Gold ---------- */
  // La persona escribe las letras; la clave la pone el servidor y nunca pasa por aquí.
  async function letras(aviso) {
    $('e-conectar').textContent = aviso || ''; $('letras').value = ''; $('b-entrar').disabled = true; $('foto-letras').hidden = true; $('n-letras').textContent = 'Trayendo las letras…';
    try {
      var r = await C.pedir('conectar-foto', {});
      $('foto-letras').src = r.foto; $('foto-letras').hidden = false; $('n-letras').textContent = ''; $('s-nit').hidden = r.nit; $('nit').required = !r.nit; $('b-entrar').disabled = false; $(r.nit ? 'letras' : 'nit').focus();
    } catch (e) { $('n-letras').textContent = ''; $('e-conectar').textContent = e.message; }
  }
  function conectar() { if ($('d-ajustes').open) $('d-ajustes').close(); $('d-conectar').showModal(); letras(); }
  $('b-otras').addEventListener('click', function () { letras(); });
  $('b-conectar').addEventListener('click', conectar);
  $('f-conectar').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    if ($('b-entrar').disabled) return;
    $('b-entrar').disabled = true; $('e-conectar').textContent = ''; $('n-letras').textContent = 'Entrando a POS Gold…';
    try { await C.pedir('conectar', { letras: $('letras').value, nit: $('nit').value }); $('d-conectar').close(); aviso('Conectado. Las cajas se cuadran solas.'); setTimeout(function () { traer(true); }, 6000); await traer(true); }
    catch (e) { await letras(e.message); }
  });
  function sinPunto(ms) { return momento(ms).replace(/\.$/, ''); }
  function diaDe(ms) { return new Date(ms - 4 * 36e5).toISOString().slice(0, 10); }

  /* ---------- cerrar el mes ---------- */
  function botonMes() {
    var m = $('mes').value, c = cierre(m), b = $('b-mes');
    b.hidden = !datos.cierres || !(m < hoy().slice(0, 7)); b.textContent = c ? 'Mes cerrado' : 'Cerrar mes'; b.classList.toggle('cerrado', !!c);
  }
  $('b-mes').addEventListener('click', function () {
    var m = $('mes').value, c = cierre(m), queda = Object.keys(TAREAS).map(function (k) { return [TAREAS[k][0], filas.filter(function (f) { return f.fecha.slice(0, 7) === m && f.cuenta === 1 && TAREAS[k][2](f); }).length]; }).filter(function (x) { return x[1]; });
    $('t-mes').textContent = c ? mesLargo(m) + ' está cerrado' : 'Cerrar ' + mesLargo(m).toLowerCase(); $('e-mes').textContent = '';
    $('n-mes').textContent = c ? 'Lo cerró ' + c.por + ' el ' + sinPunto(c.cuando) + '. Nadie puede cambiar sus movimientos.' + (datos.yo.invita ? '' : ' Si hay que corregir algo, pídele a Juan Pablo o a Miller que lo abran.') : 'Nadie podrá cambiar los movimientos de ese mes. Solo Juan Pablo o Miller lo pueden abrir otra vez.';
    $('p-mes').hidden = !!c || !queda.length; $('p-mes').textContent = 'Todavía queda por hacer: ' + queda.map(function (x) { return x[0].toLowerCase() + ', ' + x[1]; }).join('; ') + '.';
    $('b-hacer-mes').hidden = !!c && !datos.yo.invita; $('b-hacer-mes').textContent = c ? 'Abrir el mes' : 'Cerrar el mes';
    $('b-hacer-mes').onclick = async function () {
      this.disabled = true; $('e-mes').textContent = '';
      try { await C.pedir(c ? 'abrir' : 'cerrar', { mes: m }); $('d-mes').close(); aviso(mesLargo(m) + (c ? ' quedó abierto.' : ' quedó cerrado.')); await traer(true); } catch (e) { $('e-mes').textContent = e.message; }
      this.disabled = false;
    };
    $('d-mes').showModal();
  });

  /* ---------- historial ---------- */
  var DATOS = { bolivares: 'Bolívares', monto: 'Monto', tasa: 'Tasa', comision: 'Comisión', dolares: 'Dólares', linea: 'Concepto', tipo: 'Concepto', tasa_tipo: 'Tipo de tasa', nota: 'Observación', fecha: 'Fecha', caja: 'Caja', destino: 'Llega a', moneda: 'Moneda', quien: 'Persona', banco: 'Banco', asesor: 'Asesor', factura: 'Factura', referencia: 'Referencia', saldo: 'Saldo', contado: 'Había', motivo: 'Motivo', valor: 'Dólares', tercero: 'Persona', detalle: 'Detalle', aqui: 'Aquí', alla: 'En POS Gold', creador: 'El traslado lo había hecho', guardado: 'Lo guardó' };
  function decir(k, v) {
    if (v == null || v === '') return 'vacío';
    if (k === 'guardado') return momento(v);
    if (/^(bolivares|monto|comision|dolares|saldo|contado|valor|aqui|alla)$/.test(k)) return n2.format(v / 100);
    return k === 'tasa' ? n4.format(v) : k === 'linea' ? TIENDAS[tienda({ linea: v })] : k === 'tipo' ? (TIPOS[v] || [v])[0] : k === 'fecha' ? dia(v) : /^(caja|destino)$/.test(k) ? caja(v) : k === 'nota' ? '«' + v + '»' : String(v);
  }
  function nombrado(h) { return /^caja:/.test(h.clave) ? caja(Number(h.clave.slice(5))) : /^(mes:|cuadre)/.test(h.clave) ? '' : /^a\d/.test(h.clave) ? h.documento || (TIPOS[h.tipo] || [''])[0] + (h.quien ? ', ' + propio(h.quien) : '') : h.clave; }
  function cambiado(c) { return el('span', (DATOS[c[0]] || c[0]) + ': ' + (c[1] == null || c[1] === '' ? '' : decir(c[0], c[1]) + ' → ') + decir(c[0], c[2])); }
  function lineas(l, todos) {
    if (!l.length) return [el('li', todos ? 'Todavía no hay cambios.' : 'Nadie lo ha cambiado.', 'suave')];
    return l.map(function (h) {
      var li = el('li'), de = nombrado(h);
      li.append(el('b', h.que + (todos && de ? ' · ' + de : '')), el('small', h.por + ', ' + momento(h.cuando)));
      h.cambios.forEach(function (c) { li.append(cambiado(c)); });
      return li;
    });
  }
  async function verHistorial(ul, clave) {
    ul.replaceChildren(el('li', 'Buscando…', 'suave'));
    try { var r = await C.pedir('historial?clave=' + encodeURIComponent(clave)); ul.replaceChildren.apply(ul, lineas(r.lista, !clave)); } catch (e) { ul.replaceChildren(el('li', e.message, 'error')); }
  }
  $('cambios').addEventListener('toggle', function () { if (this.open && abierta) verHistorial(this.querySelector('ul'), abierta.aqui ? 'a' + abierta.id : abierta.documento); });
  $('b-historial').addEventListener('click', function () { if (datos.yo.invita) { $('d-ajustes').close(); abrirRastro(); return; } $('d-historial').showModal(); verHistorial($('d-historial').querySelector('ul'), ''); });

  /* ---------- trazabilidad ---------- */
  var vuelta = 0, ultimoId = 0, espera;
  function abrirRastro(busca) {
    $('r-busca').value = busca || ''; $('r-dinero').checked = false;
    $('r-por').replaceChildren(new Option('Todos', ''));
    $('r-caja').replaceChildren.apply($('r-caja'), [new Option('Todas las cajas', '')].concat(datos.cajas.map(function (c) { return new Option(corto(c.nombre), c.id); })));
    $('d-rastro').showModal(); rastrear();
  }
  async function rastrear(mas) {
    var esta = ++vuelta, por = $('r-por').value;
    if (!mas) { ultimoId = 0; $('r-lista').replaceChildren(el('p', 'Buscando…', 'suave')); $('r-mas').hidden = true; }
    $('r-mas').disabled = true;
    try {
      var r = await C.pedir('rastro?' + new URLSearchParams({ antes: ultimoId, por: por, caja: $('r-caja').value, q: $('r-busca').value.trim(), dinero: $('r-dinero').checked ? '1' : '' }));
      if (esta !== vuelta) return;
      if (!mas) {
        $('r-lista').replaceChildren();
        $('r-por').replaceChildren.apply($('r-por'), [new Option('Todos', '')].concat(r.quienes.map(function (n) { return new Option(n === 'POS Gold' ? 'Dentro de POS Gold' : n, n); }))); $('r-por').value = por;
        if (!r.lista.length) $('r-lista').append(el('p', r.quienes.length ? 'No hay movimientos con ese filtro.' : 'Todavía nadie ha cambiado nada. Lo que cambien desde hoy saldrá aquí.', 'suave'));
      }
      r.lista.forEach(function (h) {
        var d = diaDe(h.cuando), ul = $('r-lista').querySelector('[data-dia="' + d + '"]');
        if (!ul) { ul = el('ul'); ul.dataset.dia = d; $('r-lista').append(el('h3', diaLargo(d)), ul); }
        ul.append(paso(h)); ultimoId = h.id;
      });
      $('r-mas').hidden = !r.mas;
    } catch (e) { if (esta === vuelta) $('r-lista').append(el('p', e.message, 'error')); }
    $('r-mas').disabled = false;
  }
  function paso(h) {
    var li = el('li'), cab = el('div', null, 'fila'), de = nombrado(h), hora = new Date(h.cuando).toLocaleTimeString('es-VE', { hour: 'numeric', minute: '2-digit' });
    cab.append(el('b', h.que), el('small', hora)); li.append(cab, el('small', !h.origen ? h.por : (h.por === 'POS Gold' ? 'En POS Gold' : h.por + ', en POS Gold') + '. Visto a esa hora'));
    if (h.origen) li.className = 'de-pos';
    if (de) {
      var quien = h.tercero || (/^a\d/.test(h.clave) && h.documento ? h.quien : '');
      if (/^[A-Z]{2,6} \d+$/.test(de)) { var b = el('button', de + (quien ? ', ' + propio(quien) : ''), 'enlace'); b.type = 'button'; b.title = 'Ver todo lo de este documento'; b.addEventListener('click', function () { $('r-busca').value = de; $('r-por').value = $('r-caja').value = ''; $('r-dinero').checked = false; rastrear(); }); li.append(b); }
      else li.append(el('span', de));
    }
    if (h.que === 'Anotó el movimiento' && h.dolares != null) li.append(el('span', usd(h.dolares) + ' en ' + caja(h.de_caja)));
    h.cambios.forEach(function (c) { li.append(cambiado(c)); });
    if (h.efecto.length) {
      var p = el('p', null, 'efecto');
      h.efecto.forEach(function (x) { p.append(el('span', (typeof x[0] === 'number' ? caja(x[0]) : corto(x[0])) + ' ' + (x[1] > 0 ? '+' : '−') + usd(Math.abs(x[1])), 'num')); });
      li.append(p);
    }
    return li;
  }
  $('b-rastro').addEventListener('click', function () { abrirRastro(); });
  $('f-rastro').addEventListener('submit', function (e) { e.preventDefault(); rastrear(); });
  ['r-por', 'r-caja', 'r-dinero'].forEach(function (i) { $(i).addEventListener('change', function () { rastrear(); }); });
  $('r-busca').addEventListener('input', function () { clearTimeout(espera); espera = setTimeout(rastrear, 350); });
  $('r-mas').addEventListener('click', function () { rastrear(true); });

  function contarFiltros() {
    var n = ['caja', 'concepto', 'tipo'].filter(function (x) { return $(x).value; }).length;
    $('b-filtros').textContent = n ? 'Filtros (' + n + ')' : 'Filtros';
  }
  $('b-filtros').addEventListener('click', function () { this.setAttribute('aria-expanded', $('filtros').classList.toggle('abierto')); });
  function listar() {
    contarFiltros();
    // El efectivo en dólares está en dos cajas de POS Gold: se pueden ver juntas.
    var junto = $('caja').value === 'efectivo', cual = junto ? 0 : Number($('caja').value), cuales = junto ? EFECTIVO : cual ? [cual] : null, de = $('concepto').value, q = $('buscar').value.trim().toLowerCase(), num = CODIGO.exec(q);
    // «IT 6884» o «RCBN-3841» es un número completo: no se busca «it» por un lado y «6884» por otro.
    if (num && num[1]) q = num[1] + num[2]; else num = null;
    var base = filas.filter(function (f) { return (!cuales || cuales.indexOf(f.caja) >= 0 || cuales.indexOf(f.destino) >= 0) && (!de || f.concepto === de) && (!q || (num ? f.codigos.some(function (x) { return x.indexOf(q) === 0; }) : q.split(/\s+/).every(function (x) { return f.texto.indexOf(x) >= 0; }))); });
    pintarPasos();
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
    var tambien = el('p', '', 'vacio'); tambien.hidden = true; zona.append(tambien); otroMes(q, tambien, true); volver();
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
    var li = el('li'), fila = el('div', null, 'mov'), b = el('button', nombre(f), 'abrir'), q = el('div', null, 'que'), n = el('div', null, 'cuanto num'), m = marca(f), signo = f.sentido === 'entra' ? '+' : f.sentido === 'sale' ? '−' : '';
    li.dataset.clave = f.clave; if (editor && editor.clave === f.clave) li.className = 'marcada';
    b.type = 'button'; b.onclick = function () { detalle(f); };
    q.append(b);
    var chico = el('small'), partes = [dato(f, 'referencia', f.referencia && 'ref.\u00a0' + f.referencia, 'Referencia')];
    if (f.sentido === 'entra') partes.push(dato(f, 'asesor', f.asesor, 'Asesor')); else if (!f.aqui && f.tipo !== 'TRC') partes.push(f.detalle ? f.detalle[0] + f.detalle.slice(1).toLowerCase() : (TIPOS[f.tipo] || [''])[0]);
    if (!f.nota) partes.push(dato(f, 'nota', '', 'Observación'));
    partes.filter(Boolean).forEach(function (x, i) { if (i) chico.append(el('i', ' · ')); chico.append(x); });
    q.append(chico);
    if (f.calculado) q.append(el('small', 'Bolívares calculados a la tasa de ese día: en POS Gold no los escribieron'));
    if (f.revisar) q.append(el('small', bs(f.bolivares) + ' entre ' + n4.format(f.tasa) + ' da ' + usd(f.bolivares / f.tasa)));
    if (f.al_reves) q.append(el('small', 'En POS Gold entró, pero el renglón copiado dice que salió. Si está bien, escribe una observación.'));
    if (f.nota) { var o = el('small'); o.append(dato(f, 'nota', '“' + f.nota + '”')); q.append(o); }
    // Un pago en varios recibos: cada renglón es su parte, para no ver los mismos bolívares dos veces.
    var grande = el('b'), abajo = el('small');
    if (f.reparto > 1) { grande.append(signo + usd(f.valor)); abajo.append('parte de ' + monto(f)); }
    else if (monto(f)) { grande.append(dato(f, 'monto', signo + monto(f))); abajo.append(usd(f.valor)); if (f.tasa) abajo.append(' a ', dato(f, 'tasa', n4.format(f.tasa))); }
    else grande.append(dato(f, 'monto', signo + usd(f.valor)));
    n.append(grande); if (abajo.firstChild) n.append(abajo);
    if (puede(f, 'comision') || (f.cuenta === 1 && f.comision)) {
      var k = el('small'); k.append(dato(f, 'comision', f.comision ? 'comisión ' + (f.moneda === 'USD' ? usd(f.comision) : f.moneda === 'COP' ? plata(f.comision, 'COP ') : bs(f.comision)) : f.comision === 0 ? 'sin comisión' : '', 'Comisión')); n.append(k);
    }
    if (cual) {
      // Con una caja elegida se ve cómo quedó después de cada movimiento.
      var x = f.caja === cual ? f : f.otro;
      if (x && !f.aqui) n.append(el('small', 'Quedó en ' + (x.saldo_bs != null && !datos.cajas.some(function (c) { return c.sin_anotar; }) ? bs(x.saldo_bs) : usd(x.saldo))));
    }
    var e = el('span', m ? m[0] : '', 'marca' + (m && m[1] ? ' ' + m[1] : '')); e.hidden = !m;
    var z = el('div', null, 'numeros');
    [['Caja', donde(f), 'lugar', 'caja'], ['Concepto', CONCEPTOS[f.concepto], 'concepto', 'concepto'], ['Factura', f.factura !== cruce(f) && f.factura, 'factura', f.tipo === 'TRC' ? '' : 'factura'], ['Cruce sistema', cruce(f), 'cruce', f.tipo === 'TRC' ? 'factura' : '']].forEach(function (x) {
      var s = el('span', null, x[2] + (x[1] ? '' : ' sin')), v = el('b'); v.append(x[3] && puede(f, x[3]) ? dato(f, x[3], x[1], x[0]) : x[1] || '—'); s.append(el('small', x[0]), v); z.append(s);
    });
    fila.append(q, e, n, z); li.append(fila);
    if (tarea === 'comision' && !cerrado(f)) li.append(preguntar(f));
    return li;
  }

  /* ---------- cambiar un dato tocándolo ---------- */
  // Lo que viene de POS Gold (dólares, cliente, factura, referencia) se cambia allá; lo demás, aquí.
  var editor = null, sucio = false, foco = null;
  var CAMPOS = { quien: 'Persona', referencia: 'Referencia', asesor: 'Asesor', nota: 'Observación', factura: 'Factura', monto: 'Monto', tasa: 'Tasa', comision: 'Comisión del banco', caja: 'Caja', concepto: 'Concepto' };
  function puede(f, k) {
    if (cerrado(f)) return false;
    if (k === 'nota') return true;
    if (f.aqui) return k === 'tasa' ? f.moneda !== 'USD' : k === 'caja' ? f.sentido !== 'traslado' : k === 'concepto' ? f.sentido !== 'traslado' : k === 'asesor' ? f.sentido === 'entra' : k === 'comision' ? f.moneda === 'VES' : true;
    if (k === 'concepto') return f.sentido === 'entra';
    if (k === 'comision') return !f.calculado && f.cuenta === 1 && f.bolivares > 0 && enBs(f.caja);
    return (k === 'monto' || k === 'tasa') && f.reparto === 1 && f.bolivares > 0 && f.tasa > 0;
  }
  // «vacio» es lo que se ofrece agregar cuando no hay nada.
  function dato(f, k, texto, vacio) {
    if (!puede(f, k)) return texto || '';
    var b = el('button', texto || '+ ' + vacio, 'dato' + (texto ? '' : ' falta' + (k === 'comision' && sinComision(f) ? ' pide' : '')) + (/^(concepto|caja)$/.test(k) ? ' flecha' : '')); b.type = 'button'; b.dataset.campo = k;
    b.title = 'Cambiar ' + CAMPOS[k].toLowerCase(); if (texto) b.setAttribute('aria-label', CAMPOS[k] + ': ' + texto + '. Cambiar'); b.setAttribute('aria-haspopup', 'dialog');
    b.onclick = function () { editar(f, k, b); };
    return b;
  }
  function enForma(f, k) {
    if (k === 'monto') { var m = f.aqui ? f.monto : f.bolivares; return m == null ? '' : m / 100; }
    if (k === 'comision') return f.comision == null ? '' : f.comision / 100;
    if (k === 'concepto') return f.aqui ? f.tipo : tienda(f);
    return f[k] == null ? '' : f[k];
  }
  function opciones(f, k) {
    if (k === 'caja') return datos.cajas.filter(function (c) { return !!c.bolivares === (f.moneda === 'VES'); }).map(function (c) { return [c.id, corto(c.nombre)]; });
    if (k === 'concepto') return f.aqui ? Object.keys(TIPOS).filter(function (t) { return TIPOS[t][1] === f.sentido; }).map(function (t) { return [t, TIPOS[t][0]]; }) : [['italiana', TIENDAS.italiana], ['ebc', TIENDAS.ebc], ['', 'Lo que diga la factura']];
    return null;
  }
  function editar(f, k, boton) {
    if (editor && !editor.dejar()) return;
    if (opciones(f, k)) desplegar(f, k, boton); else panel(f, k);
  }
  /* Caja y concepto: una lista corta junto al dato. */
  function desplegar(f, k, boton) {
    var antes = enForma(f, k), lista = opciones(f, k), caja = el('div', null, 'editor'), m = el('div', null, 'menu');
    caja.setAttribute('role', 'dialog'); caja.setAttribute('aria-label', CAMPOS[k]);
    lista.forEach(function (o) { var b = el('button', o[1]); b.type = 'button'; b.setAttribute('aria-pressed', String(o[0]) === String(antes)); b.onclick = function () { cerrar(o); }; m.append(b); });
    caja.append(el('span', CAMPOS[k], 'rotulo'), m);
    function cerrar(o) {
      if (editor !== yo) return true;
      editor = null; caja.remove(); boton.classList.remove('abierto'); foco = [f.clave, k];
      if (o && String(o[0]) !== String(antes)) { boton.textContent = o[1]; boton.classList.add('guardando'); var c = {}, a = {}, n = enServidor(f, k); c[n] = o[0]; a[n] = antes; cambiar(f, c, a, CAMPOS[k] + (k === 'caja' ? ' guardada.' : ' guardado.')); return true; }
      boton.focus({ preventScroll: true });
      if (sucio) { sucio = false; traer(true); }
      return true;
    }
    var yo = { clave: '', dejar: cerrar }; editor = yo;
    caja.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' || ev.key === 'Tab') { ev.preventDefault(); cerrar(); }
      else if (/^Arrow(Up|Down)$/.test(ev.key)) { ev.preventDefault(); var l = Array.from(m.children), i = l.indexOf(document.activeElement); l[(i + (ev.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length].focus(); }
    });
    caja.addEventListener('focusout', function (ev) { if (ev.relatedTarget && caja.contains(ev.relatedTarget)) return; setTimeout(function () { if (document.hasFocus() && !caja.contains(document.activeElement)) cerrar(); }, 0); });
    document.body.append(caja); boton.classList.add('abierto');
    var r = boton.getBoundingClientRect(), y = r.top - 34;
    if (y + caja.offsetHeight > innerHeight - 8) y = innerHeight - 8 - caja.offsetHeight;
    caja.style.left = Math.max(8, Math.min(r.left - 12, document.documentElement.clientWidth - caja.offsetWidth - 8)) + scrollX + 'px'; caja.style.top = Math.max(8, y) + scrollY + 'px';
    (m.querySelector('[aria-pressed=true]') || m.firstChild).focus({ preventScroll: true });
  }
  /* Los números y la observación: un panel al lado, y en el celular desde abajo. Todo se guarda junto. */
  function panel(f, k) {
    var p = el('form', null, 'panel'), campos = {}, era = {}, com = '', ocupado = false, repetido = false, enB = f.aqui ? f.moneda === 'VES' : true;
    p.setAttribute('role', 'dialog'); p.setAttribute('aria-labelledby', 't-panel'); p.noValidate = true;
    var cabeza = el('header'), t = el('h2', f.sentido === 'traslado' || f.pendiente ? nombre(f) : propio(f.tercero) || f.detalle || nombre(f)), x = el('button', '✕', 'cerrar'); t.id = 't-panel'; x.type = 'button'; x.setAttribute('aria-label', 'Cerrar');
    var td = el('div'); td.append(t, el('p', [dia(f.fecha), cruce(f), f.referencia && 'ref. ' + f.referencia].filter(Boolean).join(' · '), 'suave')); cabeza.append(td, x); p.append(cabeza);
    function campo(q, rotulo, clase) {
      var l = el('label', null, clase || ''), i = el(q === 'nota' ? 'textarea' : 'input'), v = enForma(f, q); l.append(el('span', rotulo || CAMPOS[q]), i);
      i.dataset.k = q; i.autocomplete = 'off'; i.maxLength = q === 'nota' ? 500 : 120;
      if (/^(monto|tasa)$/.test(q)) { i.inputMode = 'decimal'; v = v === '' ? '' : (q === 'tasa' ? n4 : n2).format(v); }
      if (q === 'asesor') i.setAttribute('list', 'asesores');
      if (q === 'nota') { i.rows = 1; i.placeholder = 'Escribe lo que haya que recordar'; }
      i.value = era[q] = String(v); campos[q] = i; i.addEventListener('input', function () { repetido = false; cuenta(); }); return l;
    }
    var dolares = null, estado = el('p', null, 'cuadra'), error = el('p', null, 'error'), guardar = el('button', 'Guardar', 'principal'), no = el('button', 'Cancelar'); error.setAttribute('role', 'alert'); estado.setAttribute('role', 'status'); no.type = 'button';
    if (puede(f, 'monto')) {
      var g = el('div', null, 'cuenta'); g.append(campo('monto', enB ? 'Bolívares' : f.moneda === 'COP' ? 'Pesos' : 'Dólares', 'grande'));
      if (puede(f, 'tasa')) { var d = el('div'); dolares = el('b', '', 'num'); d.append(el('span', 'Dólares'), dolares); g.append(campo('tasa'), el('i', '='), d); }
      p.append(g);
    } else { var fijo = el('div', null, 'cuenta fija'); fijo.append(el('b', f.reparto > 1 ? usd(f.valor) : monto(f) || usd(f.valor), 'num'), el('span', f.reparto > 1 ? 'Es parte de un pago de ' + monto(f) + '. Los montos se cambian en su ficha.' : 'Este monto viene de POS Gold y se cambia allá.')); p.append(fijo); }
    var otra = null, seg = null;
    if (puede(f, 'comision')) {
      var gc = el('div', null, 'grupo'), r = el('span', CAMPOS.comision, 'rotulo'), va = enForma(f, 'comision'); r.id = 'r-com'; seg = el('div', null, 'seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-labelledby', 'r-com');
      com = va === '' ? '' : va === 0 ? 'no' : Math.round(va * 100) === sola() ? 'si' : 'otra';
      [['si', ''], ['no', 'No cobró'], ['otra', 'Otra']].forEach(function (o) { var b = el('button', o[1]); b.type = 'button'; b.value = o[0]; b.onclick = function () { com = o[0]; cuenta(); if (com === 'otra') { otra.focus(); otra.select(); } }; seg.append(b); });
      otra = el('input'); otra.inputMode = 'decimal'; otra.autocomplete = 'off'; otra.maxLength = 30; otra.setAttribute('aria-label', 'Cuánto cobró el banco'); otra.value = va ? n2.format(va) : ''; otra.addEventListener('input', cuenta);
      gc.append(r, seg, otra); p.append(gc);
    }
    var textos = ['quien', 'asesor', 'referencia', 'factura'].filter(function (q) { return f.aqui && puede(f, q) && !(q === 'quien' && f.sentido === 'traslado'); });
    if (textos.length) { var gt = el('div', null, 'textos'); textos.forEach(function (q) { gt.append(campo(q, q === 'factura' && f.tipo === 'TRC' ? 'Cruce sistema' : '')); }); p.append(gt); }
    p.append(campo('nota'));
    var fin = el('footer'); fin.append(estado, error, no, guardar); p.append(fin);

    function enCentavos(q) { return Math.round(leer(campos[q].value) * 100); }
    function sola() { var m = campos.monto ? enCentavos('monto') : f.bolivares || 0; return m > 0 ? calculada({ bolivares: m, sentido: f.sentido }) : 0; }
    function cobrada() { return com === '' ? '' : com === 'no' ? 0 : com === 'si' ? sola() / 100 : /\d/.test(otra.value) ? leer(otra.value) : ''; }
    /* Solo va lo que de verdad cambió: [lo nuevo, lo de antes]. */
    function cambios() {
      var c = {}, a = {};
      Object.keys(campos).forEach(function (q) {
        var v = campos[q].value.trim(); if (v === era[q].trim()) return;
        if (q === 'monto' || q === 'tasa') { v = leer(v); if (v === enForma(f, q)) return; }
        c[enServidor(f, q)] = v; a[enServidor(f, q)] = enForma(f, q);
      });
      if (seg) { var n = cobrada(), va = enForma(f, 'comision'); if (n !== va && !(com === 'otra' && n === '')) { c.comision = n; a.comision = va; } }
      return [c, a];
    }
    function cuenta() {
      error.textContent = ''; guardar.textContent = 'Guardar'; estado.className = 'cuadra'; estado.textContent = '';
      campos.nota.style.height = 'auto'; campos.nota.style.height = campos.nota.scrollHeight + 3 + 'px';
      if (dolares) {
        var m = enCentavos('monto'), ta = leer(campos.tasa.value), u = m > 0 && ta > 0 ? m / ta : null;
        dolares.textContent = u == null ? '—' : usd(Math.round(u));
        if (!f.aqui && u != null) { var bien = Math.abs(u - f.valor) <= 100; estado.className = 'cuadra ' + (bien ? 'si' : 'no'); estado.textContent = bien ? 'Cuadra con POS Gold' : 'En POS Gold son ' + usd(f.valor); }
      }
      if (seg) { seg.firstChild.textContent = 'Cobró ' + bs(sola()); seg.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', b.value === com); }); otra.hidden = com !== 'otra'; }
    }
    function cerrar() {
      if (editor !== yo) return;
      editor = null; p.remove(); document.querySelectorAll('#lista .marcada').forEach(function (l) { l.classList.remove('marcada'); }); foco = [f.clave, k];
    }
    function salir() { cerrar(); if (sucio) { sucio = false; traer(true); } else volver(); }
    var yo = { clave: f.clave, dejar: function () {
      if (ocupado) return false;
      if (!Object.keys(cambios()[0]).length) { cerrar(); return true; }
      error.textContent = 'Guarda o cancela este cambio primero.'; guardar.focus(); return false;
    } };
    async function mandar() {
      if (ocupado) return;
      var q = cambios(), c = q[0], l = Object.keys(c);
      if (!l.length) return salir();
      if ('monto' in c && !(c.monto > 0) || 'bolivares' in c && !(c.bolivares > 0)) { error.textContent = 'Escribe un monto mayor que cero.'; return campos.monto.focus(); }
      if ('tasa' in c && !(c.tasa > 0)) { error.textContent = 'Escribe una tasa mayor que cero.'; return campos.tasa.focus(); }
      ocupado = true; guardar.disabled = no.disabled = true; guardar.textContent = 'Guardando…'; error.textContent = '';
      try {
        var r = await pedirCambio(f, c, repetido);
        cerrar(); sucio = false; listo(f, c, q[1], r, l.length > 1 ? 'Cambios guardados.' : { nota: 'Observación guardada.', comision: 'Comisión guardada.', tasa: 'Tasa guardada.', monto: 'Monto guardado.', bolivares: 'Monto guardado.' }[l[0]] || 'Cambio guardado.');
        await traer(true);
      } catch (e) {
        ocupado = false; guardar.disabled = no.disabled = false; guardar.textContent = 'Guardar';
        if (e.estado === 401) { cerrar(); localStorage.removeItem(C.LLAVE); return abrir(); }
        if (e.estado === 409) { repetido = true; guardar.textContent = 'Guardar igual'; }
        error.textContent = (e.estado ? '' : 'No se guardó. ') + e.message;
      }
    }
    x.onclick = no.onclick = function () { if (!ocupado) salir(); };
    p.addEventListener('submit', function (ev) { ev.preventDefault(); mandar(); });
    p.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') { ev.preventDefault(); if (!ocupado) salir(); }
      else if (ev.key === 'Enter' && ev.target === campos.nota && !ev.shiftKey && !ev.isComposing && matchMedia('(hover:hover)').matches) { ev.preventDefault(); p.requestSubmit(); }
    });
    editor = yo; document.body.append(p); cuenta();
    var li = Array.from($('lista').querySelectorAll('li[data-clave]')).find(function (y) { return y.dataset.clave === f.clave; }); if (li) li.classList.add('marcada');
    // En el celular no se abre el teclado de una vez: taparía el panel.
    var i = k === 'comision' && seg ? seg.querySelector('[aria-pressed=true]') || seg.firstChild : campos[k] || campos.nota;
    if (matchMedia('(max-width:760px)').matches) x.focus({ preventScroll: true }); else { i.focus({ preventScroll: true }); if (i.select && k !== 'nota') i.select(); }
  }
  function enServidor(f, k) { return k === 'concepto' ? (f.aqui ? 'tipo' : 'linea') : k === 'monto' && !f.aqui ? 'bolivares' : k; }
  function pedirCambio(f, c, repetido) { return C.pedir('editar', Object.assign({ cambios: c, repetido: !!repetido }, f.aqui ? { id: f.id } : { documento: f.documento })); }
  function listo(f, c, antes, r, texto) {
    if (r.unido) aviso('Ya estaba en POS Gold como ' + r.unido + ': quedaron unidos.');
    else aviso(texto, 'Deshacer', function () { cambiar(f, antes, c, 'Quedó como estaba.', true, true); });
  }
  var cola = Promise.resolve();
  function cambiar(f, c, antes, texto, repetido, vuelve) {
    cola = cola.then(async function () {
      try {
        var r = await pedirCambio(f, c, repetido);
        if (vuelve) aviso(texto); else listo(f, c, antes, r, texto);
      } catch (e) {
        if (e.estado === 401) { localStorage.removeItem(C.LLAVE); return abrir(); }
        if (e.estado === 409) aviso(e.message, 'Guardar igual', function () { cambiar(f, c, antes, texto, true); }); else aviso('No se guardó. ' + e.message);
      }
      await traer(true);
    });
    return cola;
  }
  var reloj = 0;
  function aviso(texto, accion, hacer) {
    var a = $('aviso-corto'); a.replaceChildren(el('span', texto));
    if (accion) { var b = el('button', accion); b.type = 'button'; b.onclick = function () { a.hidden = true; hacer(); }; a.append(b); }
    a.hidden = false; clearTimeout(reloj); reloj = setTimeout(function () { a.hidden = true; }, accion ? 9000 : 6000);
  }
  // Al repintar la lista, el teclado sigue donde estaba.
  function volver() {
    if (!foco || editor) return;
    var li = Array.from($('lista').querySelectorAll('li[data-clave]')).find(function (x) { return x.dataset.clave === foco[0]; }), b = li && li.querySelector('[data-campo=' + foco[1] + ']');
    if (b && document.activeElement === document.body) b.focus({ preventScroll: true });
    foco = null;
  }

  /* ---------- escribir o pegar movimientos nuevos ---------- */
  var nuevos = [], tt = localStorage.getItem('conciliacion_tasa') || '';
  function laCaja() { var id = Number($('caja').value); return datos.cajas.find(function (c) { return c.id === id; }); }
  function vacio(d) { var c = laCaja() || datos.cajas.find(function (x) { return x.bolivares; }) || datos.cajas[0]; return Object.assign({ pedido: crypto.randomUUID(), tipo: c.bolivares ? 'RCBS' : 'RC', fecha: hoy(), caja: c.id, destino: null, quien: '', asesor: '', monto: '', tasa: '', comision: '', referencia: '', factura: '', nota: '' }, d); }
  function falta(d) {
    var s = TIPOS[d.tipo][1], b = enBs(d.caja);
    return !d.fecha ? 'Falta la fecha' : d.fecha > hoy() ? 'La fecha es de un día que no ha llegado' : s !== 'traslado' && !d.quien.trim() ? (s === 'entra' ? 'Falta quién pagó' : 'Falta a quién se le pagó') : s === 'entra' && !d.asesor.trim() ? 'Falta el asesor'
      : s === 'traslado' && (!d.destino || d.destino === d.caja) ? 'Falta a qué caja llega' : !(leer(d.monto) > 0) ? 'Falta el monto' : b && !(leer(d.tasa) > 0) ? 'Falta la tasa' : '';
  }
  function abrirRapido(lista, mensaje) {
    if (lista) nuevos = lista; else if (!nuevos.length) nuevos = [vacio()];
    $('rapido').hidden = false; $('b-rapido').hidden = true; $('n-rapido').textContent = mensaje || ''; pintarNuevos();
  }
  function cerrarRapido() { nuevos = []; $('rapido').hidden = true; $('b-rapido').hidden = false; $('n-rapido').textContent = ''; }
  function resumen() {
    var van = nuevos.filter(function (d) { return !d.ya; }), listos = van.filter(function (d) { return !falta(d); }), conTasa = van.some(function (d) { return enBs(d.caja) && d.tipo !== 'TRC'; });
    $('r-tt').hidden = !conTasa; $('r-tt').querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', b.value === tt); });
    $('b-todos').textContent = van.length > 1 ? 'Guardar ' + listos.length + (listos.length < van.length ? ' de ' + van.length : '') : 'Guardar'; $('b-todos').disabled = !van.length;
    return { listos: listos, conTasa: conTasa };
  }
  function pintarNuevos() {
    $('borradores').replaceChildren.apply($('borradores'), nuevos.map(borrador)); resumen();
  }
  function borrador(d) {
    var s = TIPOS[d.tipo][1], b = enBs(d.caja), g = el('div', null, 'borrador' + (d.ya ? ' ya' : '')), pie = el('p', null, 'pie');
    function quitar(x) { var q = el('button', x || '✕', x ? '' : 'quitar'); q.type = 'button'; if (!x) q.setAttribute('aria-label', 'Quitar este renglón'); q.onclick = function () { nuevos.splice(nuevos.indexOf(d), 1); if (nuevos.length) pintarNuevos(); else cerrarRapido(); }; return q; }
    if (d.ya) {
      var de = el('button', 'Crear de todas formas'); de.type = 'button'; de.onclick = function () { d.ya = ''; d.repetido = true; pintarNuevos(); };
      g.append(el('span', dia(d.fecha) + ' · ' + (d.quien || d.nota) + ' · ' + (b ? 'Bs ' : '$') + d.monto), el('span', 'Ya está: ' + d.ya), de, quitar()); return g;
    }
    function campo(k, rotulo, clase, cual, repinta) {
      var l = el('label', null, clase || ''), i = cual || el('input'); l.append(el('span', rotulo), i);
      if (!cual) { i.autocomplete = 'off'; i.maxLength = k === 'nota' ? 500 : 120; }
      if (k === 'fecha') { i.type = 'date'; i.max = hoy(); } if (/^(monto|tasa|comision)$/.test(k)) i.inputMode = 'decimal'; if (k === 'asesor') i.setAttribute('list', 'asesores');
      i.value = d[k] == null ? '' : d[k]; i.dataset.k = k;
      i.addEventListener(cual ? 'change' : 'input', function () {
        d[k] = k === 'caja' || k === 'destino' ? Number(i.value) || null : i.value; d.error = ''; if (k === 'monto' || k === 'referencia') d.repetido = false;
        if (k === 'comision') d.suya = true;
        // La comisión se calcula sola, como en el Excel, hasta que alguien la escriba.
        if (!d.suya && !d.pegado && (k === 'monto' || repinta)) { var m = Math.round(leer(d.monto) * 100); d.comision = m > 0 && enBs(d.caja) ? n2.format(calculada({ bolivares: m, sentido: TIPOS[d.tipo][1] }) / 100) : ''; var c = g.querySelector('[data-k=comision]'); if (c) c.value = d.comision; }
        if (repinta) { if (k === 'caja' && /^RC(BS)?$/.test(d.tipo)) d.tipo = enBs(d.caja) ? 'RCBS' : 'RC'; var n = borrador(d); g.replaceWith(n); n.querySelector('[data-k=' + k + ']').focus(); } else cuenta();
        resumen();
      });
      g.append(l);
    }
    var tipos = el('select'), cajas = el('select'), llega = el('select');
    [['entra', 'Entró'], ['sale', 'Salió'], ['traslado', 'Traslado']].forEach(function (x) { var o = el('optgroup'); o.label = x[1]; Object.keys(TIPOS).forEach(function (t) { if (TIPOS[t][1] === x[0]) o.append(new Option(TIPOS[t][0], t)); }); tipos.append(o); });
    datos.cajas.forEach(function (c) { cajas.append(new Option(corto(c.nombre), c.id)); }); llega.append(new Option('Elegir', '')); datos.cajas.forEach(function (c) { if (c.id !== d.caja) llega.append(new Option(corto(c.nombre), c.id)); });
    campo('tipo', 'Movimiento', 'a3', tipos, true); campo('fecha', 'Fecha', 'a2'); campo('caja', s === 'entra' ? 'Caja' : 'Sale de', 'a3', cajas, true);
    if (s === 'traslado') campo('destino', 'Llega a', 'a3', llega); else campo('quien', s === 'entra' ? 'Quién pagó' : 'A quién se le pagó', s === 'entra' ? 'a4' : 'a5');
    if (s === 'entra') campo('asesor', 'Asesor', 'a1');
    campo('monto', b ? 'Bolívares' : 'Dólares', 'a3'); if (b) { campo('tasa', 'Tasa', 'a2'); campo('comision', 'Comisión', 'a2'); }
    campo('referencia', 'Referencia', 'a2'); campo('factura', s === 'traslado' ? 'Número TRC' : 'Factura', 'a3'); campo('nota', 'Observación', 'resto');
    function cuenta() {
      var m = leer(String(d.monto)), t = leer(String(d.tasa)), f = falta(d); pie.className = 'pie' + (d.error ? ' error' : '');
      pie.textContent = d.error || [b && m > 0 && t > 0 ? usd(Math.round(m * 100 / t)) : '', nuevos.length > 1 || d.tocado ? f : '', d.fecha && Date.now() - Date.parse(d.fecha) > 60 * 864e5 ? 'Mira la fecha: es de hace más de dos meses' : ''].filter(Boolean).join('. ');
      if (d.choca) { var c = el('button', 'Guardar igual'); c.type = 'button'; c.onclick = function () { d.repetido = true; d.error = ''; d.choca = false; guardarNuevos(); }; pie.append(' ', c); }
    }
    cuenta(); g.append(pie); if (nuevos.length > 1) g.append(quitar()); return g;
  }
  async function guardarNuevos() {
    var r = resumen(), hechos = 0, uno = nuevos.length === 1, fin;
    nuevos.forEach(function (d) { d.tocado = true; d.error = ''; d.choca = false; });
    if (r.conTasa && !tt) { pintarNuevos(); $('n-rapido').textContent = 'Di si la tasa es negociada o personal.'; $('r-tt').querySelector('button').focus(); return; }
    if (!r.listos.length) { pintarNuevos(); return; }
    $('b-todos').disabled = true;
    for (var d of r.listos) {
      if (!uno) $('n-rapido').textContent = 'Guardando ' + (hechos + 1) + ' de ' + r.listos.length + '…';
      var bol = enBs(d.caja), t = TIPOS[d.tipo][1];
      try {
        await C.pedir('anotar', { pedido: d.pedido, repetido: !!d.repetido, tipo: d.tipo, fecha: d.fecha, caja: d.caja, destino: d.destino, moneda: bol ? 'VES' : 'USD', monto: leer(String(d.monto)), tasa: leer(String(d.tasa)), tasa_tipo: bol && t !== 'traslado' ? tt : '', comision: bol ? leer(String(d.comision)) : 0,
          quien: t === 'traslado' ? '' : d.quien, asesor: t === 'entra' ? d.asesor : '', banco: '', factura: d.factura, referencia: d.referencia, nota: d.nota });
        nuevos.splice(nuevos.indexOf(d), 1); hechos++; fin = d;
      } catch (e) {
        if (e.estado === 401) { localStorage.removeItem(C.LLAVE); $('b-todos').disabled = false; return abrir(); }
        d.error = e.message; d.choca = e.estado === 409;
      }
    }
    if (hechos) aviso(hechos === 1 ? 'Movimiento guardado.' : hechos + ' movimientos guardados.');
    $('n-rapido').textContent = nuevos.some(function (x) { return !x.ya; }) && !uno ? 'Estos todavía no se han guardado.' : '';
    // Con uno solo, queda listo para escribir el siguiente.
    if (uno && hechos) { nuevos = [vacio({ tipo: fin.tipo, caja: fin.caja, destino: fin.destino, fecha: fin.fecha })]; }
    if (nuevos.every(function (x) { return x.ya; })) cerrarRapido(); else pintarNuevos();
    if (uno && hechos) { var q = $('borradores').querySelector('[data-k=quien],[data-k=monto]'); if (q) q.focus(); }
    await traer(true);
  }
  async function pegar(texto) {
    var r = C.leerFilas(texto, datos.cajas, laCaja());
    if (!r.lista.length) { abrirRapido(null, 'No reconocí esos renglones. Copia las filas completas del Excel, desde la fecha.'); return; }
    if (r.lista.length > 100) { r.sin += r.lista.length - 100; r.lista.length = 100; }
    abrirRapido(nuevos.filter(function (d) { return d.quien || d.monto; }), 'Revisando cuáles ya están…');
    var meses = []; r.lista.forEach(function (d) { var m = d.fecha.slice(0, 7); if (meses.indexOf(m) < 0 && m <= hoy().slice(0, 7)) meses.push(m); });
    try {
      var x = await Promise.all(meses.slice(0, 6).map(function (m) { return C.pedir('datos?mes=' + m); })), vistos = {};
      C.marcarYa(r.lista, [].concat.apply([], x.map(function (y) { return y.pos; })), [].concat.apply([], x.map(function (y) { return y.anotados; })).filter(function (a) { return !vistos[a.id] && (vistos[a.id] = true); }));
    } catch (e) { abrirRapido(nuevos, 'No pude revisar cuáles ya están. ' + e.message + ' Pégalos otra vez.'); return; }
    var lista = r.lista.map(function (d) { return vacio(Object.assign(d, { pegado: true, tocado: true, monto: n2.format(d.monto), tasa: d.tasa ? n4.format(d.tasa) : '', comision: d.comision ? n2.format(d.comision) : '' })); }), ya = lista.filter(function (d) { return d.ya; }).length;
    abrirRapido(nuevos.concat(lista), [lista.length - ya ? (lista.length - ya === 1 ? '1 nuevo' : lista.length - ya + ' nuevos') + ' por guardar' : 'No hay ninguno nuevo', ya ? (ya === 1 ? '1 ya estaba y no se repite' : ya + ' ya estaban y no se repiten') : '', r.sin ? (r.sin === 1 ? '1 renglón sin entender' : r.sin + ' renglones sin entender') : ''].filter(Boolean).join('. ') + '.');
    $('rapido').scrollIntoView({ block: 'start' });
  }
  $('b-rapido').addEventListener('click', function () { abrirRapido(); $('borradores').querySelector('[data-k=quien]').focus(); });
  $('rapido').querySelector('.plegar').addEventListener('click', cerrarRapido);
  $('b-otro').addEventListener('click', function () { var u = nuevos[nuevos.length - 1]; nuevos.push(vacio(u && { tipo: u.tipo, caja: u.caja, fecha: u.fecha, destino: u.destino })); pintarNuevos(); $('borradores').lastChild.querySelector('[data-k=quien],[data-k=monto]').focus(); });
  $('r-tt').addEventListener('click', function (ev) { if (!ev.target.value) return; tt = ev.target.value; localStorage.setItem('conciliacion_tasa', tt); $('n-rapido').textContent = ''; resumen(); });
  $('rapido').addEventListener('submit', function (ev) { ev.preventDefault(); if (!$('b-todos').disabled) guardarNuevos(); });
  // Con varios renglones, Enter no guarda todo por accidente.
  $('borradores').addEventListener('keydown', function (ev) { if (ev.key === 'Enter' && nuevos.length > 1 && ev.target.tagName === 'INPUT') ev.preventDefault(); });
  document.addEventListener('paste', function (ev) {
    var t = ev.clipboardData.getData('text/plain'), en = ev.target;
    if (!datos || $('app').hidden || editor || document.querySelector('dialog[open]') || t.indexOf('\t') < 0) return;
    if (/^(INPUT|TEXTAREA)$/.test(en.tagName) && !$('rapido').contains(en)) return;
    ev.preventDefault(); pegar(t);
  });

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
    $('de-pos').hidden = !!f.aqui; $('de-aqui').hidden = !f.aqui; $('b-anular').hidden = $('b-editar').hidden = !f.aqui;
    var fijo = cerrado(f); $('n-cerrado').hidden = !fijo; $('n-cerrado').textContent = fijo ? mesLargo(f.fecha.slice(0, 7)) + ' está cerrado: solo se puede ver.' : '';
    if (fijo) $('de-pos').hidden = $('b-anular').hidden = $('b-editar').hidden = true;
    $('cambios').open = false;
    $('de-pos').open = !!f.revisar && !fijo; pie();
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
  $('b-editar').addEventListener('click', function () { $('d-detalle').close(); anotar(null, abierta); });
  var cual = null;
  function anotar(ya, f) {
    cual = f ? f.id : null; $('t-anotar').textContent = f ? 'Editar movimiento' : 'Anotar movimiento'; $('p-anotar').hidden = !!f;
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
    if (f) {
      ['tipo', 'fecha', 'caja', 'moneda', 'quien', 'asesor', 'banco', 'factura', 'referencia', 'nota'].forEach(function (k) { $('a-' + k).value = f[k]; });
      if (f.destino) $('a-destino').value = f.destino;
      $('a-tt').value = f.tasa_tipo; $('a-monto').value = n2.format(f.monto / 100); $('a-tasa').value = f.tasa ? n4.format(f.tasa) : ''; $('a-comision').value = f.comision ? n2.format(f.comision / 100) : '';
    }
    ajustar(); $('d-anotar').showModal();
  }
  enviar('f-anotar', 'e-anotar', async function () {
    var b = { pedido: pedido, repetido: repetido, tipo: $('a-tipo').value, fecha: $('a-fecha').value, caja: $('a-caja').value, destino: $('a-destino').value, moneda: $('a-moneda').value, tasa_tipo: $('a-tt').value, nota: $('a-nota').value,
      monto: leer($('a-monto').value), tasa: leer($('a-tasa').value), comision: leer($('a-comision').value) };
    ['quien', 'asesor', 'banco', 'factura', 'referencia'].forEach(function (k) { var g = $('g-' + k); b[k] = g && g.hidden ? '' : $('a-' + k).value; });
    try {
      if (cual) { delete b.pedido; delete b.repetido; await C.pedir('editar', { id: cual, repetido: repetido, cambios: b }); } else await C.pedir('anotar', b);
    } catch (e) {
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
  function contarCajas() {
    $('f-cuadre').reset(); $('e-cuadre').textContent = '';
    $('t-cajas').replaceChildren.apply($('t-cajas'), datos.cajas.filter(function (c) { return c.bolivares || Math.abs(c.saldo) >= 100; }).map(function (c) {
      var tr = el('tr'), n = el('td', corto(c.nombre)), td = el('td', null, 'num'), i = el('input'), u = datos.cuadres.find(function (x) { return x.caja === c.id; });
      if (u) { var d = u.contado - u.sistema; n.append(el('small', dia(u.fecha) + ', ' + u.por + ': ' + (d ? (d > 0 ? 'sobraban ' : 'faltaban ') + (c.bolivares ? bs : usd)(Math.abs(d)) : 'cuadró'))); }
      i.inputMode = 'decimal'; i.autocomplete = 'off'; i.dataset.caja = c.id; i.setAttribute('aria-label', 'Cuánto hay en ' + corto(c.nombre)); td.append(i);
      tr.append(n, el('td', sistema(c) == null ? 'Falta el saldo' : (c.bolivares ? bs : usd)(sistema(c)), 'num'), td, el('td', '', 'num'));
      return tr;
    }));
    diferencias(); $('d-cuadre').showModal();
  }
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
  // POS Gold vuelve a mandar cada 5 minutos: de la segunda en adelante se cuadra callado, sin abrir la ventana.
  function esperar(callado) {
    var de = window.opener, reloj, ocupado = false;
    history.replaceState(null, '', location.pathname);
    if (!callado) ['q-hecho', 'q-cajas', 'q-revisar'].forEach(function (x) { $(x).textContent = ''; }); $('q-tabla').hidden = true;
    if (!callado) $('d-pos').showModal();
    if (!de) { $('q-estado').textContent = 'Abre POS Gold y toca «Cuadrar cajas» en tu barra de favoritos.'; return; }
    $('q-estado').textContent = 'Leyendo POS Gold…';
    window.addEventListener('message', function (e) {
      if (e.source !== de || e.origin !== C.posgold || !e.data || (!e.data.error && !Array.isArray(e.data.cajas))) return;
      clearTimeout(reloj);
      if (ocupado) return;
      ocupado = true;
      cuadrar(e.data, callado).catch(function (x) { $('q-estado').textContent = x.message; }).then(function () { ocupado = false; callado = true; });
    });
    if (!callado) reloj = setTimeout(function () { $('q-estado').textContent = 'POS Gold no respondió. Vuelve a tocar «Cuadrar cajas» allá.'; }, 90000);
    de.postMessage('aurita-lista', C.posgold);
  }
  async function cuadrar(paquete, callado) {
    if (paquete.error) throw new Error('Tu sesión de POS Gold está cerrada. Entra allá y vuelve a tocar «Cuadrar cajas».');
    $('q-estado').textContent = 'Comparando documento por documento…';
    var meses = [], m = paquete.desde.slice(0, 7), mes = hoy().slice(0, 7);
    while (m <= mes && meses.length < 3) { meses.push(m); m = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 1)).toISOString().slice(0, 7); }
    var r = await Promise.all(meses.map(function (x) { return C.pedir('datos?mes=' + x); })), ya = r[r.length - 1];
    var p = C.plan([].concat.apply([], r.map(function (x) { return x.pos; })), ya.cajas, paquete, hoy());
    for (var i = 0; i < p.enviar.length; i += 100) await C.pedir('cuadrar', { filas: p.enviar.slice(i, i + 100) });
    if (p.enviar.length) ya = await C.pedir('datos?mes=' + mes);
    var hizo = C.quienes(paquete);
    for (i = 0; i < hizo.length; i += 500) await C.pedir('quienes', { filas: hizo.slice(i, i + 500) });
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
    // Lo reciente entra solo: no cuenta como una caja mal cuadrada.
    await C.pedir('cuadrado', { mal: p.recientes.length && !p.revisar.length ? 0 : mal, revisar: p.revisar });
    if (ver.length) { var ul = el('ul'); ver.forEach(function (t) { ul.append(el('li', t)); }); $('q-revisar').replaceChildren(el('h3', 'Por revisar'), ul); }
    else if (mal && !p.recientes.length) $('q-revisar').replaceChildren(el('p', 'Todos los documentos coinciden desde el ' + dia(paquete.desde) + '. La diferencia es de antes o de un saldo corregido a mano.'));
    await traer(!callado);
  }
  // Si recargan esta pestaña, sigue recibiendo.
  var alAbrir = /[?&]cuadrar=/.test(location.search) ? function () { esperar(false); } : window.opener && window.name === 'auritaCuadre' ? function () { esperar(true); } : null;
  // «Te toca hoy», en la portada, abre directo en una de las cosas por hacer.
  window.verTarea = function (k) {
    if (!datos || !TAREAS[k]) return;
    tarea = k; vista = 'todo'; $('tipo').value = $('caja').value = $('concepto').value = $('buscar').value = ''; cuantas = PAGINA; listar(); $('movimientos').scrollIntoView();
  };
  var pide = (/[?&]hacer=(\w+)/.exec(location.search) || [])[1];
  if (pide && !alAbrir) alAbrir = function () { window.verTarea(pide); };
  $('favorito').addEventListener('click', function (ev) { ev.preventDefault(); $('n-favorito').textContent = 'Aquí no se toca: arrástralo hasta la barra de favoritos.'; });

  /* ---------- ajustes ---------- */
  async function ajustes() {
    $('e-ajustes').textContent = $('n-favorito').textContent = '';
    $('s-favorito').hidden = false;
    $('favorito').href = C.favorito();
    $('n-cajas').textContent = enlazado() ? 'El servidor está conectado a POS Gold desde el ' + momento(datos.desde) + ' y compara las cajas cada 30 segundos. Última vez: ' + hace(datos.vivo) + '. No hay que dejar nada abierto.' : 'El servidor no está conectado a POS Gold. ' + (datos.yo.invita ? 'Al conectarlo se escriben unas letras, una sola vez, y después trabaja solo.' : 'Lo conectan Juan Pablo o Miller.');
    $('b-conectar').hidden = enlazado() || !datos.yo.invita;
    if (!$('d-ajustes').open) { $('enlace').hidden = true; $('d-ajustes').showModal(); }
    try {
      var a = await C.pedir('ajustes');
      var min = a.nube && Math.max(0, Math.round((Date.now() + desfase - a.nube) / 60000));
      $('nube').textContent = a.nube ? 'POS Gold se lee solo desde la nube, sin computadores encendidos. Última lectura: ' + (min < 1 ? 'ahora mismo' : min < 120 ? 'hace ' + min + ' min' : 'hace ' + Math.round(min / 60) + ' h') + '.' : 'La lectura automática todavía no ha empezado.';
      var co = a.copias && a.copias[0], atraso = co && Date.now() + desfase - co.cuando > 36 * 36e5;
      $('n-copia').textContent = !a.copias ? 'No pude ver las copias. Intenta de nuevo.' : (co ? (atraso ? 'Ojo: la última copia es vieja, del ' : 'Última copia: ') + momento(co.cuando) + ', con ' + n4.format(co.filas) + ' datos. Hay ' + a.copias.length + (a.copias.length === 1 ? ' guardada.' : ' guardadas.') : 'Todavía no hay ninguna.') + ' Se hace sola todos los días a las 3 de la mañana.';
      $('botones-copia').hidden = !datos.yo.invita; $('b-bajar-copia').hidden = !co;
      $('b-bajar-copia').onclick = async function () {
        this.disabled = true; $('e-ajustes').textContent = '';
        try { var z = el('a'); z.href = URL.createObjectURL(new Blob([JSON.stringify(await C.pedir('copia?dia=' + co.dia))], { type: 'application/json' })); z.download = 'copia-conciliacion-' + co.dia + '.json'; z.click(); setTimeout(function () { URL.revokeObjectURL(z.href); }, 5000); } catch (e) { $('e-ajustes').textContent = e.message; }
        this.disabled = false;
      };
      $('b-copiar').onclick = async function () {
        this.disabled = true; this.textContent = 'Copiando…'; $('e-ajustes').textContent = '';
        try { await C.pedir('copiar', {}); } catch (e) { $('e-ajustes').textContent = e.message; }
        this.disabled = false; this.textContent = 'Hacer una ahora'; if (!$('e-ajustes').textContent) ajustes();
      };
      var yo = datos.yo.nombre;
      $('personas').replaceChildren.apply($('personas'), a.personas.map(function (p) {
        var li = el('li', p.nombre);
        if (p.aviso) li.append(el('span', p.aviso === 1 ? 'Aviso del Excel sin leer' : 'Leyó el aviso del Excel', 'suave'));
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
