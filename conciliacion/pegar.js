// Entiende renglones copiados del Excel del equipo y los convierte en movimientos por revisar. No guarda nada.
(function (C) {
  'use strict';
  // Acepta 52.800,50 y 52800.50.
  function numero(s) {
    s = String(s == null ? '' : s).replace(/[^\d.,-]/g, '');
    s = /^-?\d+\.\d{1,2}$/.test(s) ? s : s.replace(/\./g, '').replace(',', '.');
    var n = Math.abs(Number(s)); return n > 0 ? n : 0;
  }
  // Excel pone entre comillas las celdas que tienen un salto de línea.
  function celdas(t) {
    var filas = [[]], x = '', dentro = false, i, c;
    function celda() { filas[filas.length - 1].push(x.replace(/\s+/g, ' ').trim()); x = ''; }
    t = t.replace(/\r\n?/g, '\n');
    for (i = 0; i < t.length; i++) {
      c = t[i];
      if (dentro) { if (c !== '"') x += c; else if (t[i + 1] === '"') { x += c; i++; } else dentro = false; }
      else if (c === '"' && !x) dentro = true;
      else if (c === '\t') celda(); else if (c === '\n') { celda(); filas.push([]); } else x += c;
    }
    celda(); return filas.filter(function (f) { return f.some(Boolean); });
  }
  function fecha(s) {
    var p = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4}|\d{2})$/.exec(s); if (!p) return '';
    var d = Number(p[1]), m = Number(p[2]), a = p[3].length === 2 ? '20' + p[3] : p[3];
    if (m > 12 && d <= 12) { var y = d; d = m; m = y; }
    return m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(Number(a), m, 0)).getUTCDate() ? a + '-' + ('0' + m).slice(-2) + '-' + ('0' + d).slice(-2) : '';
  }
  function salida(t) {
    return /TRA(N)?SLADO/i.test(t) ? 'TRC' : /BODEGA|PROVEEDOR|MERCANC/i.test(t) ? 'PP' : /N[OÓ]MINA|PERSONAL|SUELDO|SALARIO|VALE\b|AGUINALDO|LIQUIDACI|DELIVERY|APOYO|QUINCENA/i.test(t) ? 'GP' : /ARRIENDO|ALQUILER|CONDOMINIO|INTERNET/i.test(t) ? 'GF' : 'GV';
  }

  /** texto pegado → { lista: [movimiento], sin: renglones que no se entendieron }. «caja» es la que está elegida en la pantalla, si hay. */
  C.leerFilas = function (texto, cajas, caja) {
    var r = { lista: [], sin: 0 }, ultima = '';
    var banco = cajas.find(function (c) { return c.bolivares; });
    function llamada(re) { return cajas.find(function (c) { return !c.bolivares && re.test(c.nombre); }); }
    celdas(texto).forEach(function (f) {
      var dia = fecha(f[0] || ''), desc = f[2] || '', tasa = numero(f[4]), v = [5, 6, 7].map(function (i) { return numero(f[i]); }), bs = tasa > 1 && v.some(Boolean), monto = 0, ebc = false, entra;
      var asesor = (f[1] || '').toUpperCase();
      if (bs) { entra = !v[2]; ebc = !v[0] && v[1] > 0; monto = v[2] || v[0] || v[1]; }
      else {
        for (var i = 4; i < f.length && !monto; i++) if (/\d/.test(f[i]) && /^[^\w]*(USD|\$)?\s*-?[\d.,]+\s*\$?$/i.test(f[i])) monto = numero(f[i]);
        entra = /^PAGO/i.test(desc) && asesor !== 'IT'; ebc = /EBC/i.test(desc + ' ' + (f[3] || '')) && !/\bIT/i.test(desc + ' ' + (f[3] || ''));
      }
      if (!monto || !desc || !(dia || ultima)) { r.sin++; return; }
      ultima = dia = dia || ultima;
      var de = caja && !!caja.bolivares === bs ? caja : bs ? banco : llamada(/^(CAJA )?USD$/) || llamada(/USD/) || cajas.find(function (c) { return !c.bolivares; });
      if (!de) { r.sin++; return; }
      var tipo = entra ? (ebc ? 'RCEBC' : bs ? 'RCBS' : 'RC') : salida(desc), ref = /^-*$/.test(f[3] || '') ? '' : f[3], factura = '';
      if (/^\W*(IT|EBC|IYC)\b|^\W*(IT|EBC|IYC)\d/i.test(ref)) { factura = ref; ref = ''; }
      var quien = desc.replace(/^PAGO\s+(DE\s+)?/i, function (x) { return entra ? '' : x; }), nota = '';
      if (entra) {
        var en = /(^|\s)(IT|EBC|IYC)[\s:-]*\d[\s\S]*$/i.exec(quien);
        if (en) { factura = factura || en[0].trim(); quien = quien.slice(0, en.index).trim(); }
        if (/\bABONO\b/i.test(factura)) { nota = 'ABONO'; factura = factura.replace(/\s*\bABONO\b\s*/i, ' ').trim(); }
      }
      var destino = null;
      if (tipo === 'TRC') {
        var a = /USDT[^A-Z]*$/i.test(desc) || /\bA USDT/i.test(desc) ? llamada(/USDT/) : /ZELLE/i.test(desc) ? llamada(/ZELLE/) : /DIVISA|EFECTIVO|USD\b/i.test(desc) ? llamada(/^(CAJA )?USD$/) : null;
        destino = a && a.id !== de.id ? a.id : null; nota = desc; quien = '';
      }
      r.lista.push({ tipo: tipo, fecha: dia, caja: de.id, destino: destino, quien: quien, asesor: entra ? asesor : '', monto: monto, tasa: bs ? tasa : 0, comision: bs ? numero(f[8]) : 0, referencia: ref, factura: factura, nota: nota });
    });
    return r;
  };

  function palabras(s) { return String(s || '').toUpperCase().normalize('NFD').replace(/[^A-Z ]/g, '').split(' ').filter(function (x) { return x.length > 2; }); }
  /** Marca con «ya» los que ya están en POS Gold o anotados aquí. Cada documento sirve para un solo renglón. */
  C.marcarYa = function (lista, pos, anotados) {
    var hay = pos.filter(function (p) { return p.cuenta === 1; }).map(function (p) { return { doc: p.documento, caja: p.caja, entra: p.nat === 'D', fecha: p.fecha, bs: p.bolivares, usd: p.valor_total, ref: p.referencia, quien: palabras(p.tercero + ' ' + p.detalle) }; })
      .concat(anotados.map(function (a) { return { doc: 'anotado por ' + a.por, caja: a.caja, entra: a.sentido === 'entra', fecha: a.fecha, bs: a.moneda === 'VES' ? a.monto : null, usd: a.dolares, ref: a.referencia, quien: palabras(a.quien) }; }));
    var limpia = function (x) { return String(x || '').replace(/^0+/, '').toUpperCase(); };
    [2, 1].forEach(function (vuelta) {
      lista.forEach(function (d) {
        if (d.ya) return;
        var c = Math.round(d.monto * 100), entra = /^RC/.test(d.tipo), q = palabras(d.quien || d.nota);
        var i = hay.findIndex(function (h) {
          var dias = Math.abs(Date.parse(h.fecha) - Date.parse(d.fecha)) / 864e5, nombre = h.quien.some(function (x) { return q.indexOf(x) >= 0; });
          if (h.entra !== entra || h.caja !== d.caja || (d.tasa ? h.bs !== c : h.usd !== c)) return false;
          if (d.referencia && h.ref) return limpia(d.referencia) === limpia(h.ref) && dias <= 40;
          return dias <= 3 && (vuelta === 1 ? !d.tasa || dias <= 1 : nombre);
        });
        if (i >= 0) d.ya = hay.splice(i, 1)[0].doc;
      });
    });
    return lista;
  };
})(window.Conciliacion = window.Conciliacion || {});
