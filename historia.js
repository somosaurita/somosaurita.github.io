/*
 * Historia del cliente: la ficha de «Clientes» cuenta por fecha lo que se habló, compró, pagó y entregó (idea C, elegida por Juan Pablo el 29-dic-2026).
 * Solo lee. Cada marca usa sus propios datos y cada quien ve lo que ya podía ver: POS Gold por su panel, los chats por su llave del CRM.
 */
(function () {
  'use strict';
  var CRM = 'https://aurita-crm.bodydear633.workers.dev', RUTAS = 'https://aurita-rutas.bodydear633.workers.dev', DURA = 120000, guardado = {}, vista = {};
  var FILTROS = [['', 'Todo'], ['chat', 'Chat'], ['compra', 'Compras'], ['pago', 'Pagos'], ['entrega', 'Entregas']];
  var NADA = { '': 'Todavía no hay nada anotado.', chat: 'Sin chat encontrado.', compra: 'Sin compras desde junio.', pago: 'Sin fechas de pago a la vista.', entrega: 'Sin entregas a la vista: POS Gold solo manda los pedidos recientes.' };
  var DIBUJOS = {
    chat: '<path d="M21 12a8 8 0 0 1-11.5 7.2L4 21l1.8-5.2A8 8 0 1 1 21 12z"/>',
    compra: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
    pago: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>',
    entrega: '<path d="M3 6h11v10H3zM14 10h4l3 3v3h-7z"/><circle cx="7.5" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/>',
    nota: '<path d="M4 20l1-4L16 5l3 3L8 19z"/>'
  };
  var CSS = '.sx-shp:has(.cz-hist){width:min(620px,100%)!important}@media(max-width:899px){.sx-shp:has(.cz-hist){width:auto!important;max-height:94vh!important}}' +
    '.cz-res{margin:0 0 12px!important;font:500 14px/1.5 Montserrat,system-ui!important;color:#3d372f!important}' +
    '.cz-hist{margin-top:16px}.cz-fil{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding-bottom:10px}' +
    '.cz-fil button{flex:none;min-height:44px;padding:0 15px;border:0;border-radius:12px;background:#f0e8da!important;color:#1c1a18!important;font:600 13.5px Montserrat,system-ui;cursor:pointer}' +
    '.cz-fil button[aria-pressed=true]{background:#1c1a18!important;color:#fff!important}' +
    '@media(max-width:480px){.cz-fil{gap:5px}.cz-fil button{flex:1 1 auto;padding:0 5px;font-size:12.5px}}' +
    '.cz-ev{display:grid;grid-template-columns:34px minmax(0,1fr) auto;gap:4px 12px;align-items:start;padding:12px 0;border-top:1px solid #ece4d7}' +
    '.cz-ev>i{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;background:#f3e6d8;color:#1c1a18}.cz-ev>i svg{width:17px;height:17px}' +
    '.cz-ev b{display:block;font:600 14px/1.4 Montserrat,system-ui;color:#1c1a18!important;overflow-wrap:anywhere}.cz-ev small,.cz-ev time,.cz-aviso{font:500 12.5px/1.45 Montserrat,system-ui;color:#5f564b!important;overflow-wrap:anywhere}' +
    '.cz-ev time{white-space:nowrap;padding-top:2px}button.cz-ev{width:100%;border-width:1px 0 0!important;border-style:solid;border-color:#ece4d7!important;border-radius:0!important;background:transparent!important;text-align:left;cursor:pointer}button.cz-ev:hover b{text-decoration:underline}button.cz-ev time::after{content:"";display:inline-block;width:7px;height:7px;margin-left:10px;border:solid currentColor;border-width:0 1.8px 1.8px 0;transform:rotate(-45deg)}button.cz-ev[aria-expanded] time::after{transform:translateY(-2px) rotate(45deg)}button.cz-ev[aria-expanded=true] time::after{transform:translateY(2px) rotate(-135deg)}.cz-ev:not(button) time{padding-right:20px}' +
    '.cz-hist .cz-dia button,.cz-hist .cz-mas,.cz-aviso button{min-height:44px;padding:0 14px;border:0;border-radius:12px;background:#f0e8da!important;color:#1c1a18!important;font:600 13px Montserrat,system-ui;cursor:pointer}' +
    '.cz-hist .cz-mas{width:100%;margin-top:6px}.cz-aviso{margin:0!important;padding:10px 0}.cz-aviso button{margin-left:8px}' +
    '.cz-dia{margin:0 0 14px 46px;display:grid;gap:6px}.cz-dia[hidden]{display:none}.cz-dia button{justify-self:start;margin-top:4px}.cz-dia p{margin:0!important;max-width:88%;padding:8px 11px;border-radius:12px;background:#f0e8da!important;color:#1c1a18!important;font:500 13px/1.45 Montserrat,system-ui;justify-self:start;overflow-wrap:anywhere;white-space:pre-line}.cz-dia p.yo{justify-self:end;background:#f3cdb4!important}' +
    '.cz-resto{margin-top:14px;border-top:1px solid #ece4d7}.cz-resto>summary{min-height:48px;display:flex;align-items:center;cursor:pointer;font:600 14px Montserrat,system-ui;color:#1c1a18!important}.cz-resto>summary::after{content:"";width:8px;height:8px;margin-left:auto;margin-right:6px;border:solid currentColor;border-width:0 2px 2px 0;transform:rotate(45deg)}.cz-resto[open]>summary::after{transform:rotate(-135deg)}' +
    '.cz-volver{display:block;max-width:calc(100% - 52px);min-height:44px;margin:0 0 10px;padding:0 14px;border:0;border-radius:12px;background:#f0e8da!important;color:#1c1a18!important;font:600 13px Montserrat,system-ui;text-align:left;cursor:pointer}' +
    '.cz-resto .hx-st{grid-template-columns:repeat(2,minmax(0,1fr))!important}';

  function solo(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
  function nit(t) { return String(t || '').replace(/\D/g, ''); }
  function tel(t) { return String(t || '').replace(/\D/g, '').replace(/^00/, '').replace(/^58(?=0?4\d{9}$)/, '').replace(/^0/, ''); }
  function $$(n) { return '$' + (+n || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  // Lo que solo trae el día va al mediodía, para que quede en su fecha en cualquier teléfono.
  function dia(f) { var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(f || ''); return m ? new Date(+m[1], m[2] - 1, +m[3], 12).getTime() : 0; }
  function fecha(t) {
    var a = new Date(t), h = new Date(), n = Math.round((new Date(h.getFullYear(), h.getMonth(), h.getDate()) - new Date(a.getFullYear(), a.getMonth(), a.getDate())) / 864e5);
    return n === 0 ? 'hoy' : n === 1 ? 'ayer' : a.getDate() + ' ' + 'ene feb mar abr may jun jul ago sep oct nov dic'.split(' ')[a.getMonth()] + (a.getFullYear() === h.getFullYear() ? '' : ' ' + a.getFullYear());
  }
  function como() { try { var c = JSON.parse(sessionStorage.getItem('hub_como')); return c && c.u ? c : null; } catch (e) { return null; } }

  function crm(ruta, otra) {
    var A = window.AccesoCrm, k = localStorage.getItem(A.LLAVE);
    return (k ? Promise.resolve() : A.conSesion(CRM)).then(function () {
      return fetch(CRM + '/api/' + ruta, { headers: { authorization: 'Bearer ' + localStorage.getItem(A.LLAVE) } });
    }).then(function (r) {
      if (r.status === 401 && !otra) { localStorage.removeItem(A.LLAVE); return crm(ruta, true); }
      if (r.status === 403) throw new Error('sin permiso');
      if (!r.ok) throw new Error('CRM ' + r.status);
      return r.json();
    });
  }

  // ---------- de dónde sale cada cosa ----------
  function chats(marca, c) {
    if (como()) return Promise.resolve({ aviso: 'Los chats no se muestran mientras ves como otra persona.', ev: [] });
    var nums = [c.tel, c.tel2].map(tel).filter(function (x, i, l) { return x.length > 6 && l.indexOf(x) === i; });
    if (!nums.length) return Promise.resolve({ aviso: 'Sin chat: este cliente no tiene teléfono en POS Gold.', ev: [] });
    return Promise.all(nums.map(function (n) {
      return crm('contactos?marca=' + marca + '&buscar=' + n).then(function (r) { return r.lista.filter(function (x) { return tel(x.telefono) === n; }); });
    })).then(function (l) {
      var ids = [].concat.apply([], l).map(function (x) { return x.id; });
      return Promise.all(ids.map(function (id) { return crm('conversacion?id=' + id + '&cuantos=300'); }));
    }).then(function (l) {
      var otros = [].concat.apply([], l.map(function (v) { return v.otros; })).map(function (x) { return x.id; }).filter(function (id, i, t) { return t.indexOf(id) === i && !l.some(function (v) { return v.id === id; }); });
      return Promise.all(otros.map(function (id) { return crm('conversacion?id=' + id + '&cuantos=300'); })).then(function (m) { return l.concat(m); });
    }).then(function (l) {
      var ev = [];
      l.forEach(function (v) {
        var dias = {};
        v.mensajes.forEach(function (m) { if (m.fecha > 11e11) { var k = new Date(m.fecha).toDateString(); (dias[k] = dias[k] || []).push(m); } });
        Object.keys(dias).forEach(function (k) {
          var d = dias[k].sort(function (a, b) { return a.fecha - b.fecha; }), u = d[d.length - 1];
          ev.push({ t: u.fecha, tipo: 'chat', txt: (u.entrante ? 'Escribió: ' : 'Le escribimos: ') + (u.texto ? '«' + corto(u.texto) + '»' : 'un archivo'), sub: d.length + (d.length === 1 ? ' mensaje' : ' mensajes') + ' · ' + v.canal, msj: d, chat: v.id });
        });
        ((v.cobro && v.cobro.pagos) || []).forEach(function (p) {
          ev.push({ t: dia(p.fecha), tipo: 'pago', doc: p.documento, notas: (String(p.factura).match(/\d{3,}/g) || []).map(Number), txt: 'Pagó ' + $$(p.usd / 100), sub: [p.factura && 'Nota ' + p.factura, p.referencia && 'ref. ' + p.referencia].filter(Boolean).join(' · ') });
        });
      });
      return { ev: ev, aviso: l.length ? '' : 'Sin chat encontrado con su teléfono de POS Gold.' };
    }).catch(function (e) {
      return e.message === 'sin permiso' || !e.message ? { ev: [], aviso: 'Tu usuario no tiene chats a su cargo.' } : { ev: [], falla: 'No pude traer el chat.' };
    });
  }
  function corto(t) { t = String(t).replace(/\s+/g, ' ').trim(); return t.length > 110 ? t.slice(0, 108).trim() + '…' : t; }

  function cuenta(gx, marca, c, pref) {
    var id = c.car && c.car.tid ? Promise.resolve(c.car.tid) : marca === 'aura' && c.nit ? gx.gas({ a: 'cliente', nit: c.nit }).then(function (r) { return r && r.c && r.c.id; }) : Promise.resolve(0);
    return id.then(function (t) { return t ? gx.gas({ a: 'estado', tid: t, h: 1 }) : null; }).then(function (r) {
      var ev = [], ya = {};
      if (!r || !r.ok) return { ev: ev };
      c.nums.forEach(function (x) { ya[x[1]] = 1; });
      (r.hist || []).concat(r.notas || []).forEach(function (n) {
        var doc = (n.p || pref) + '-' + n.n, k = doc + '|';
        if (ya[k]) return;
        ya[k] = 1;
        if (n.p || !ya[n.n]) ev.push({ t: dia(n.f), tipo: 'compra', txt: 'Compró ' + $$(n.val), sub: 'Nota ' + doc + (n.s > 0.009 ? ' · debe ' + $$(n.s) : ' · sin deuda') });
        if (n.up && n.ab > 0) ev.push({ t: dia(n.up), tipo: 'pago', nota: n.n, txt: n.s > 0.009 ? 'Último abono a la nota ' + doc : 'Terminó de pagar la nota ' + doc, sub: 'Lleva pagado ' + $$(n.ab) + ' de ' + $$(n.val) });
        (n.dvl || []).forEach(function (v) { ev.push({ t: dia(v.f), tipo: 'compra', txt: 'Devolvió ' + $$(v.v), sub: 'De la nota ' + doc }); });
      });
      return { ev: ev };
    }).catch(function () { return { ev: [], falla: 'No pude traer sus pagos.' }; });
  }

  var ESTADO = { CREACION: 'Pedido montado', APROBADO: 'Pedido aprobado', TERMINADO: 'Pedido listo para despachar', DESPACHOS: 'Pedido en despacho', DESPACHO: 'Pedido en despacho', FACTURADO: 'Pedido facturado', ANULADO: 'Pedido anulado' };
  var MARCADO = { preparado: 'Pedido preparado', despachado: 'Pedido despachado', entregado: 'Pedido entregado', problema: 'Pedido con un problema' };
  function entregas(gx, marca, c) {
    var yo = { u: gx.yo(), uN: gx.nom() }, mio = function (p) { return (p.nit && nit(p.nit) === nit(c.nit)) || solo(p.c) === solo(c.n); };
    var pide = function (q) { return gx.gas(Object.assign({}, q, yo)).catch(function () { return null; }); };
    // Logística es de Juan Pablo, Miller y Thomas: a los demás el servidor les dice que no y ven lo de su panel.
    return Promise.all([marca === 'aura' ? pide({ a: 'logi', op: 'ver' }) : null, pide({ a: 'desp', op: 'ver' }), pide({ a: 'vivo' }), viajes(marca, c)]).then(function (r) {
      var ev = [], ya = {};
      [r[0], r[1], r[2] && r[2].vivo].forEach(function (x) {
        ((x && x.ped) || []).filter(mio).forEach(function (p) {
          if (ya[p.d]) return;
          ya[p.d] = 1;
          var m = x.marcas && x.marcas[p.id];
          ev.push({ t: p.ff || p.term || dia(p.f) || (x.hoy ? dia(x.hoy) : Date.now()), tipo: 'entrega', txt: (m && MARCADO[m.s]) || ESTADO[p.e] || 'Pedido en ' + String(p.e).toLowerCase(), sub: p.d.replace(/\s*-\s*/, '-') + (p.$ ? ' · ' + $$(p.$) : '') });
        });
      });
      return { ev: ev.concat(r[3]) };
    });
  }
  // Los viajes de DI RUTA los ve quien ya tiene abierta la sección Rutas, y solo los que se sabe que son de esta marca.
  function viajes(marca, c) {
    var k = localStorage.getItem('aurita_rutas_llave');
    if (!k || como()) return Promise.resolve([]);
    return fetch(RUTAS + '/api/diruta?desde=' + new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10), { headers: { authorization: 'Bearer ' + k } }).then(function (r) { return r.ok ? r.json() : {}; }).then(function (r) {
      return (r.viajes || []).filter(function (v) { return (v.gold || []).some(function (g) { return g.m === marca && solo(g.c) === solo(c.n); }); }).map(function (v) {
        return { t: v.entregado || v.recogido || v.creado, tipo: 'entrega', txt: v.estado === 'delivered' ? 'Entregado' : v.estado === 'cancelled' ? 'Entrega cancelada' : v.recogido ? 'En camino' : 'Delivery pedido', sub: ['DI RUTA', v.repartidor, v.gold.map(function (g) { return g.doc; }).join(' + ')].filter(Boolean).join(' · ') };
      });
    }).catch(function () { return []; });
  }

  function propios(F) {
    var c = F.c, ev = c.nums.map(function (x) {
      return { t: dia(x[0]), tipo: 'compra', num: x[1], txt: F.priv ? 'Compró' : 'Compró ' + $$(x[2]), sub: 'Nota ' + F.pref + '-' + x[1] + (F.priv || x[3] === null ? '' : x[3] > 0.009 ? ' · debe ' + $$(x[3]) : ' · sin deuda') };
    });
    F.acts.forEach(function (a) { ev.push({ t: a.ts, tipo: a.t === 'wa' ? 'chat' : 'nota', txt: a.q, sub: 'Lo anotaste en este dispositivo' + (a.x ? ' · ' + a.x : '') }); });
    return ev;
  }

  // ---------- la pantalla ----------
  function el(d, tag, clase, texto) { var n = d.createElement(tag); if (clase) n.className = clase; if (texto) n.textContent = texto; if (tag === 'button') n.type = 'button'; return n; }
  function pintar(d, caja, marca, F, D, V) {
    var ev = propios(F), avisos = [], pagos = {};
    ['chat', 'cuenta', 'entrega'].forEach(function (k) { if (D[k]) ev = ev.concat(D[k].ev); });
    if (F.priv) ev = ev.filter(function (e) { return e.tipo !== 'pago'; });
    // El mismo pago puede venir del recibo cruzado y del estado de cuenta: queda el recibo, que trae el monto.
    ev.forEach(function (e) { (e.notas || []).forEach(function (n) { pagos[n + '|' + e.t] = 1; }); });
    var docs = {};
    ev = ev.filter(function (e) { if (e.nota && pagos[e.nota + '|' + e.t]) return false; if (e.doc) { if (docs[e.doc]) return false; docs[e.doc] = 1; } return e.t > 0; }).sort(function (a, b) { return b.t - a.t; });
    var ven = V.f ? ev.filter(function (e) { return e.tipo === V.f; }) : ev, faltan = !D.chat || !D.cuenta || !D.entrega;
    caja.textContent = '';
    var fil = el(d, 'div', 'cz-fil');
    fil.setAttribute('role', 'group'); fil.setAttribute('aria-label', 'Qué ver de su historia');
    FILTROS.forEach(function (f) {
      if (f[0] === 'pago' && F.priv) return;
      var b = el(d, 'button', '', f[1]);
      b.setAttribute('aria-pressed', V.f === f[0]);
      b.onclick = function () { V.f = f[0]; V.n = 20; pintar(d, caja, marca, F, D, V); var x = caja.querySelector('[aria-pressed=true]'); if (x) x.focus({ preventScroll: true }); };
      fil.appendChild(b);
    });
    caja.appendChild(fil);
    if ((!V.f || V.f === 'chat') && D.chat) avisos.push(D.chat);
    if ((!V.f || V.f === 'pago') && D.cuenta && D.cuenta.falla) avisos.push(D.cuenta);
    if (V.f === 'pago') avisos.push({ aviso: 'POS Gold solo dice la fecha del último abono de cada nota.' });
    avisos.forEach(function (a) {
      if (!a.falla && !a.aviso) return;
      var p = el(d, 'p', 'cz-aviso', a.falla || a.aviso);
      if (a.falla) { var b = el(d, 'button', '', 'Intentar de nuevo'); b.onclick = function () { delete guardado[marca + F.c.k]; traer(d, caja, marca, F, V); }; p.appendChild(b); }
      caja.appendChild(p);
    });
    if (faltan) { var q = el(d, 'p', 'cz-aviso', 'Buscando el resto de su historia…'); q.setAttribute('role', 'status'); caja.appendChild(q); }
    if (!ven.length && !faltan && !(V.f === 'chat' && (D.chat.aviso || D.chat.falla)) && !(V.f === 'pago' && D.cuenta.falla)) caja.appendChild(el(d, 'p', 'cz-aviso', NADA[V.f]));
    ven.slice(0, V.n).forEach(function (e) {
      var r = el(d, e.num || e.chat ? 'button' : 'div', 'cz-ev'), i = el(d, 'i'), m = el(d, 'span'), t = el(d, 'time', '', fecha(e.t));
      i.setAttribute('aria-hidden', 'true');
      i.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + DIBUJOS[e.tipo] + '</svg>';
      m.appendChild(el(d, 'b', '', e.txt));
      if (e.sub) m.appendChild(el(d, 'small', '', e.sub));
      t.dateTime = new Date(e.t).toISOString().slice(0, 10);
      r.appendChild(i); r.appendChild(m); r.appendChild(t);
      caja.appendChild(r);
      // Tocar una compra abre su factura; tocar un día de chat lo despliega ahí mismo.
      if (e.num) { r.dataset.verfx = e.num; r.title = 'Ver la factura'; r.addEventListener('click', function () { V.vuelve = true; }); }
      if (!e.chat) return;
      var l = el(d, 'div', 'cz-dia');
      l.hidden = V.dia !== e.chat + '|' + e.t;
      function llenar() {
        if (l.firstChild) return;
        e.msj.forEach(function (x) { l.appendChild(el(d, 'p', x.entrante ? '' : 'yo', x.texto || 'Archivo')); });
        var b = el(d, 'button', '', 'Abrir el chat en el CRM'); b.onclick = function () { window.hubChat(marca, e.chat); }; l.appendChild(b);
      }
      if (!l.hidden) llenar();
      r.setAttribute('aria-expanded', !l.hidden);
      r.onclick = function () { llenar(); l.hidden = !l.hidden; V.dia = l.hidden ? '' : e.chat + '|' + e.t; r.setAttribute('aria-expanded', !l.hidden); };
      caja.appendChild(l);
    });
    if (ven.length > V.n) { var mas = el(d, 'button', 'cz-mas', 'Ver más (' + (ven.length - V.n) + ')'); mas.onclick = function () { V.n += 30; pintar(d, caja, marca, F, D, V); }; caja.appendChild(mas); }
  }

  function traer(d, caja, marca, F, V) {
    var k = marca + F.c.k, D = guardado[k], w = d.defaultView, gx = w.__gbx && w.__gbx();
    if (!D || Date.now() - D.cuando > DURA) {
      D = guardado[k] = { cuando: Date.now() };
      D.pide = [['chat', chats(marca, F.c)], ['cuenta', gx && !F.priv ? cuenta(gx, marca, F.c, F.pref) : Promise.resolve({ ev: [] })], ['entrega', gx ? entregas(gx, marca, F.c) : Promise.resolve({ ev: [] })]]
        .map(function (p) { return p[1].catch(function (e) { console.error('historia', p[0], e); return { ev: [] }; }).then(function (r) { D[p[0]] = r; }); });
    }
    pintar(d, caja, marca, F, D, V);
    D.pide.forEach(function (p) { p.then(function () { if (caja.isConnected && guardado[k] === D) pintar(d, caja, marca, F, D, V); }); });
  }

  function poner(d, marca) {
    var s = d.getElementById('sxshc'), h = s && s.querySelector(':scope>.hx-fh'), F = d.defaultView.__ficha;
    if (s && F && vista.vuelve) {
      // Desde la factura se vuelve a la historia donde se dejó, sin buscar otra vez al cliente.
      if (d.getElementById('sxsheet').hidden) vista.vuelve = false;
      else if (d.getElementById('sxfxv') && !s.querySelector('.cz-volver')) { var v = el(d, 'button', 'cz-volver', '‹ Volver a ' + F.c.n); v.dataset.hx = 'ficha'; v.dataset.k = F.c.k; s.prepend(v); }
    }
    if (!h || !F || s.querySelector('.cz-hist')) return;
    vista.vuelve = false;
    if (!d.getElementById('cz-historia-css')) { var e = d.createElement('style'); e.id = 'cz-historia-css'; e.__ceniza = true; e.textContent = CSS; d.head.appendChild(e); }
    var c = F.c, V = vista.k === marca + c.k ? vista : (vista = { k: marca + c.k, f: '', n: 20, abierto: false });
    var hijos = [].slice.call(s.children), por = s.querySelector(':scope>.hx-why'), cifras = s.querySelector(':scope>.hx-st'), botones = s.querySelector(':scope>.hx-pills');
    var dice = [!F.priv && c.car && c.car.s > 0.009 && 'Debe ' + $$(c.car.s) + (c.car.v > c.car.s - 0.01 ? ', todo vencido' : c.car.v > 0.5 ? ' (' + $$(c.car.v) + ' vencido)' : ''), !F.priv && c.saf > 0.5 && $$(c.saf) + ' a favor']
      .concat(c.r.filter(function (r) { return r.t !== 'fav' && r.t !== 'cob'; }).map(function (r) { return r.x; })).filter(Boolean);
    var res = el(d, 'p', 'cz-res', dice.join(' · ') || 'Al día, sin nada pendiente.'), caja = el(d, 'div', 'cz-hist'), resto = el(d, 'details', 'cz-resto');
    resto.open = V.abierto;
    resto.appendChild(el(d, 'summary', '', 'Anotar, precios, gustos y datos'));
    resto.addEventListener('toggle', function () { V.abierto = resto.open; });
    if (cifras) resto.appendChild(cifras);
    var desde = hijos.findIndex(function (x) { return x.classList.contains('hx-sc'); }), hasta = hijos.findIndex(function (x) { return x.textContent === 'Últimas notas'; });
    hijos.forEach(function (x, i) {
      // Las notas y lo anotado ya están en la historia.
      if ((hasta > 0 && i >= hasta) || x.classList.contains('hx-log')) x.remove();
      else if (desde > 0 && i >= desde) resto.appendChild(x);
    });
    if (por) por.remove();
    h.after(res);
    (botones || res).after(caja);
    caja.after(resto);
    traer(d, caja, marca, F, V);
  }
  window.Historia = { poner: poner };
})();
