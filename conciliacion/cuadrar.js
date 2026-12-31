// Cuadrar las cajas con POS Gold. Su API no entrega los traslados, redondea los centavos y no avisa todo lo que anulan.
// El favorito «Cuadrar cajas» lee «Control de cajas» con la sesión de POS Gold ya abierta y le pasa los movimientos a esta pantalla.
// Allá solo lee: nunca escribe, ni toca claves.
(function (C) {
  'use strict';
  var CIERRE = '2026-12-21', TIPOS = ['RC', 'RCBS', 'RCEBC', 'GV', 'GF', 'GP', 'PP', 'TRC'];
  function centavos(n) { return Math.round(Number(n) * 100); }
  function suma(l, f) { return l.reduce(function (t, x) { return t + f(x); }, 0); }
  function agrupar(l, f) { var r = new Map(); l.forEach(function (x) { var k = f(x); if (!r.has(k)) r.set(k, []); r.get(k).push(x); }); return r; }

  /** Compara documento por documento. Devuelve qué enviar y, aparte, lo que una persona tiene que mirar. */
  C.plan = function (pos, cajas, paquete, hoy) {
    var r = { enviar: [], traslados: [], centavos: [], anulados: [], recientes: [], revisar: [] }, mueve = {}, saldo = {}, alla = [];
    var hizo = {}; (paquete.traslados || []).forEach(function (x) { hizo[String(x[0]).replace(/\s*-\s*/, ' ')] = String(x[1] || ''); });
    var haceDias = new Date(Date.parse(hoy + 'T12:00Z') - 5 * 864e5).toISOString().slice(0, 10);
    cajas.forEach(function (c) { saldo[c.id] = c.saldo; mueve[c.id] = 0; });
    paquete.cajas.forEach(function (c) {
      var l = c.movimientos.map(function (m) {
        // POS Gold da la fecha a medianoche de Colombia.
        return { caja: c.id, id: m.contabdetid, tipo: String(m.prefijo), numero: m.numero, nat: m.nat, fecha: new Date(Number(/\d{10,}/.exec(m.fecha)[0]) - 5 * 36e5).toISOString().slice(0, 10), valor: m.valor, tercero: m.tercero || '', obs: m.observacion_general || '' };
      });
      // Si faltara un movimiento, parecería anulado: con la lectura incompleta no se toca nada.
      if (Math.abs(centavos(c.inicial) + suma(l, function (x) { return centavos(x.valor); }) - centavos(c.final)) > 5) throw new Error('POS Gold no entregó todos los movimientos. No cambié nada: vuelve a tocar «Cuadrar cajas» allá.');
      if (!(c.id in saldo)) { if (centavos(c.final)) r.revisar.push({ documento: 'Una caja nueva', caja: c.id, aqui: null, alla: centavos(c.final) }); return; }
      alla = alla.concat(l);
    });
    function clave(doc, caja) { return doc + '|' + caja; }
    var G = agrupar(alla, function (x) { return clave(x.tipo + ' ' + x.numero, x.caja); }), P = agrupar(pos, function (x) { return clave(x.documento, x.caja); });
    function firmado(p) { return (p.nat === 'D' ? 1 : -1) * p.valor; }
    G.forEach(function (g, k) {
      var x = g[0], p = P.get(k), doc = k.split('|')[0], a = suma(g, function (y) { return centavos(y.valor); }), b = p ? suma(p, firmado) : 0, uno = g.length === 1 && (!p || (p.length === 1 && p[0].nat === x.nat)), nuevo = x.fecha > CIERRE;
      if (a === b) return;
      if (!p && x.tipo === 'TRC' && uno && nuevo) { r.enviar.push(x); r.traslados.push(doc); }
      else if (!p && x.tipo !== 'TRC' && TIPOS.indexOf(x.tipo) >= 0 && x.fecha >= haceDias) r.recientes.push(doc);
      else if (p && uno && a === 0 && (x.tipo !== 'TRC' || nuevo)) { r.enviar.push(Object.assign({}, x, { valor: 0 })); r.anulados.push(doc); }
      else if (p && uno && x.tipo !== 'TRC' && Math.abs(a - b) <= 100) { r.enviar.push(x); r.centavos.push(doc); }
      else { r.revisar.push({ documento: doc, caja: x.caja, aqui: p ? b : null, alla: a }); }
      mueve[x.caja] += a - b;
    });
    // Lo que está aquí y ya no está allá. Lo de hoy se deja: pudo entrar mientras se leía POS Gold.
    agrupar(pos.filter(function (p) { return p.caja in saldo && p.fecha >= paquete.desde && p.fecha < hoy && !G.has(clave(p.documento, p.caja)); }), function (p) { return p.caja; }).forEach(function (l, caja) {
      var c = paquete.cajas.find(function (x) { return x.id === caja; });
      // Solo se quita si al quitarlo la caja da exacto.
      var exacto = c && centavos(c.final) === saldo[caja] + mueve[caja] - suma(l, firmado) && l.every(function (p) { return P.get(clave(p.documento, caja)).length === 1 && (p.tipo !== 'TRC' || p.fecha > CIERRE); });
      l.forEach(function (p) {
        if (!exacto) { r.revisar.push({ documento: p.documento, caja: caja, aqui: firmado(p), alla: null }); return; }
        r.enviar.push({ caja: caja, id: 1, tipo: p.tipo, numero: Number(p.documento.split(' ')[1]), nat: p.nat, fecha: p.fecha, valor: 0 });
        r.anulados.push(p.documento);
      });
    });
    r.enviar.forEach(function (x) { var q = x.tipo === 'TRC' && hizo[x.tipo + ' ' + x.numero]; if (q) x.usuario = q; });
    ['traslados', 'centavos', 'anulados', 'recientes'].forEach(function (k) { r[k] = Array.from(new Set(r[k])); });
    return r;
  };

  /** Quién guardó cada recibo o pago, como [documento, usuario, cuándo, 1 si quitó montos o anuló]. Cada cambio queda sin número, y enseguida la misma persona vuelve a abrir ese documento. */
  C.quienes = function (paquete) {
    var doc = {}, falta = {}, r = [];
    (paquete.docs || []).forEach(function (x) { doc[x[0]] = String(x[1]).replace(/\s*-\s*/, ' '); });
    (paquete.registro || []).forEach(function (x) {
      var m = /^(\d\d)-(\d\d)-(\d{4}) (\d\d:\d\d:\d\d)$/.exec(x[1]), u = /\/(Recibo|Pago)\/(\w+)(?:\/(\d+)|.*[?&]id=(\d+))?/i.exec(x[3]);
      if (!m || !u || !x[0]) return;
      // El registro de POS Gold está en hora de Colombia.
      var t = Date.parse(m[3] + '-' + m[2] + '-' + m[1] + 'T' + m[4] + '-05:00'), k = x[0] + '|' + u[1], id = u[3] || u[4], p = falta[k];
      // Una anulación solo cuenta si trae su número: adivinarlo podría culpar a quien no fue.
      if (/^Anular/i.test(u[2])) { if (doc[id]) r.push([doc[id], x[0], t, 1]); return; }
      if (x[2] === 'POST') { falta[k] = { t: t, quita: /^Delete/i.test(u[2]) || p && p.quita ? 1 : 0 }; return; }
      if (p && t - p.t > 3e5) p = null;
      if (!id || !(/^ReContabilizar/i.test(u[2]) || p)) return;
      delete falta[k];
      if (doc[id]) r.push([doc[id], x[0], t, p ? p.quita : 0]);
    });
    return r;
  };

  // Esto es lo que corre en POS Gold al tocar el favorito. Va entero dentro del enlace: allá no se carga nada de afuera. Sin comentarios adentro: queda en una sola línea.
  // «traslados» dice quién hizo cada uno; «registro» y «docs», quién guardó cada recibo o pago (POS Gold lo borra a los 3 días y entrega 300 por búsqueda). Son extras: si esas pantallas fallan, el cuadre sigue igual.
  // Después mira los saldos cada 30 segundos mientras esa pestaña siga abierta. Si uno cambió, o cada 5 minutos, trae todo; quién hizo cada recibo se busca una vez por hora.
  // El reloj va en un Worker: a una pestaña que no se está viendo, Chrome le atrasa el suyo.
  async function enPosGold(H, A) {
    if (location.origin !== H) { open(H + '/Tesoreria/CajaControl/Index'); alert('Te abrí POS Gold en otra pestaña. Cuando cargue, toca allá «Cuadrar cajas».'); return; }
    var W = open(A + 'conciliacion/?cuadrar=' + Date.now(), 'auritaCuadre'), O = new URL(A).origin;
    if (!W) { alert('Chrome bloqueó la ventana. Permite las ventanas emergentes de POS Gold y toca otra vez «Cuadrar cajas».'); return; }
    var lista = new Promise(function (r) { addEventListener('message', function (e) { if (e.source === W && e.origin === O && e.data === 'aurita-lista') r(); }); });
    var d, hoy, desde, hasta, vuelta = 0, ultimo = '', completa = 0, andando = false, dos = function (n) { return ('0' + n).slice(-2); }, f = function (x) { return x.getFullYear() + '-' + dos(x.getMonth() + 1) + '-' + dos(x.getDate()); };
    var h = 'T12:00:00.000Z';
    var leer = async function (u) { var r = await fetch('/Tesoreria/CajaControl/' + u); return r.json(); };
    var ronda = async function () {
    hoy = new Date(); desde = f(new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1)); hasta = f(hoy);
    try {
      var i = await leer('GetDataIndex?Fecha=' + hasta + h + '&Sucursalid=null'), l = Array.isArray(i) ? i : Object.values(i).find(Array.isArray), s = JSON.stringify(l.map(function (c) { return [c.cajaid, c.saldo]; }));
      if (s === ultimo && Date.now() - completa < 3e5) return;
      d = { desde: desde, cajas: await Promise.all(l.map(async function (c) {
        var m = await leer('GetMovimientos?cajaid=' + c.cajaid + '&fechaini=' + desde + h + '&fechafin=' + hasta + h);
        return { id: c.cajaid, inicial: m.SaldoInicial_vr, final: m.SaldoFinal_vr, movimientos: m.Movimientos };
      })) };
      if (!d.cajas.length) throw 0;
      ultimo = s; completa = Date.now();
      try {
        var t = await fetch('/Tesoreria/CajaTraslado/DataIndex?caja_destinoid=null&caja_origenid=null&fechafinal=' + f(new Date(hoy.getTime() + 864e5)) + h + '&fechainicial=' + desde + h).then(function (r) { return r.json(); });
        d.traslados = (Array.isArray(t) ? t : Object.values(t).find(Array.isArray)).map(function (x) { return [x.Documento, x.Usuario_Creacion]; });
      } catch (e) {}
      if (vuelta++ % 12 === 0) try {
        var saca = async function (u) { var j = await (await fetch(u)).json(); return Array.isArray(j) ? j : Object.values(j).find(Array.isArray); };
        var hc = function (n) { return new Date(n - 18e6).toISOString().slice(0, 19); };
        var busca = async function (p, a, b) {
          var l = await saca('/AuditoriaPeticion/GetData?FechaFinal=' + hc(b) + '&FechaInicial=' + hc(a) + '&Peticion=' + encodeURIComponent(p));
          if (l.length < 300 || b - a < 6e4) return l;
          var c = (a + b) / 2;
          return (await busca(p, c, b)).concat(await busca(p, a, c));
        };
        var ya = Date.now(), fin = '&fechafinal=' + f(new Date(ya + 864e5)) + h + '&fechainicial=' + desde + h;
        var z = await Promise.all([busca('/Tesoreria/Recibo/', ya - 4 * 864e5, ya + 6e4), busca('/Tesoreria/Pago/', ya - 4 * 864e5, ya + 6e4), saca('/Tesoreria/Recibo/DataIndex?aprobado=null&cajaid=null&recaudo_vendedorid=null&revisado=null&tipodocumentoid=null' + fin), saca('/Tesoreria/Pago/DataIndex?cajaid=null&tipodocumentoid=null' + fin)]);
        d.registro = z[0].reverse().concat(z[1].reverse()).filter(function (x) { return x.metodo === 'POST' || /GetDetalles|ReContabilizar|Anular/i.test(x.url); }).map(function (x) { return [x.usuario, x.Inicio, x.metodo, x.url]; });
        d.docs = z[2].concat(z[3]).map(function (x) { return [x.id, x.Documento]; });
      } catch (e) {}
    } catch (e) { d = { error: 1 }; }
    await lista;
    W.postMessage(d, O);
    };
    await ronda();
    if (window.auritaReloj) clearInterval(window.auritaReloj);
    if (window.auritaObrero) { window.auritaObrero.terminate(); window.auritaObrero = null; }
    document.title = 'NO CERRAR · Cuadrando cajas';
    var toca = async function () {
      if (W.closed) { clearInterval(window.auritaReloj); if (window.auritaObrero) window.auritaObrero.terminate(); document.title = 'Cuadre detenido'; return; }
      if (andando) return;
      andando = true;
      try { await ronda(); } finally { andando = false; }
    };
    try {
      window.auritaObrero = new Worker(URL.createObjectURL(new Blob(['setInterval(function () { postMessage(1); }, 30000);'], { type: 'text/javascript' })));
      window.auritaObrero.onmessage = toca;
      window.auritaObrero.onerror = function () { window.auritaObrero = null; window.auritaReloj = setInterval(toca, 3e4); };
    } catch (e) { window.auritaReloj = setInterval(toca, 3e4); }
  }
  // Va en la página y no en config.json: ese archivo se reescribe solo al publicar el servidor.
  if (typeof document === 'undefined') return;
  C.posgold = document.currentScript.dataset.posgold;
  C.favorito = function () {
    return 'javascript:' + encodeURIComponent('(' + enPosGold.toString().replace(/\n\s*/g, ' ') + ')(' + JSON.stringify(C.posgold) + ',' + JSON.stringify(new URL('../', location.href).href) + ')');
  };
  // El servidor usa esta misma comparación, sin pantalla.
})(typeof window === 'undefined' ? (globalThis.Conciliacion = {}) : window.Conciliacion);
