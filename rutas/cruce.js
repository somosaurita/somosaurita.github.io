// De quién es cada pedido de DI RUTA: se busca por el nombre del cliente entre los pedidos de POS Gold.
// No importan acentos, mayúsculas ni nombres incompletos. El teléfono solo desempata clientes de nombre parecido.
(function (raiz) {
  'use strict';
  // Palabras que no dicen quién es: «Inventada» y «Importadora Inventada, C.A.» son el mismo cliente.
  var RELLENO = /^(de|del|la|las|los|el|y|e|ca|sa|srl|rl|fp|cia|c|a|importadora|inversiones|comercial|comercializadora|distribuidora|distribuciones|corporacion|grupo|multiservicios|variedades|tienda|perfumeria|perfumes|fragancias|italiana|aura|market|cliente|sr|sra)$/;
  function palabras(t) {
    return String(t || '').replace(/\([^)]*\)/g, ' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/\b([a-z])\.\s*(?=[a-z]\b)/g, '$1').split(/[^a-z0-9]+/).filter(Boolean);
  }
  function propias(t) { var l = palabras(t), p = l.filter(function (x) { return !RELLENO.test(x); }); return p.length ? p : l; }
  function unaLetra(a, b) {
    if (Math.abs(a.length - b.length) > 1) return false;
    var i = 0, j = 0;
    while (i < a.length && a[i] === b[i]) i++;
    while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
    return Math.max(a.length, b.length) - i - j <= 1;
  }
  function casi(a, b) { return Math.min(a.length, b.length) >= 5 && a[0] === b[0] && (a.indexOf(b) === 0 || b.indexOf(a) === 0 || unaLetra(a, b)); }

  /** 2 = es ese cliente; 1 = se parece y hay que confirmarlo; 0 = no. */
  function igual(uno, otro) {
    var a = propias(uno), b = propias(otro), corto = a.length <= b.length ? a : b, largo = (corto === a ? b : a).slice(), justo = true, total = largo.length;
    if (!corto.length) return 0;
    for (var x of corto) {
      var i = largo.indexOf(x);
      if (i < 0) { justo = false; i = largo.findIndex(function (y) { return casi(x, y); }); }
      if (i < 0) return 0;
      largo.splice(i, 1);
    }
    // Con un solo nombre («Juan») no basta para saber qué Juan es.
    return justo && (corto.length > 1 || total === 1) ? 2 : 1;
  }
  function numeros(t) { return (String(t || '').match(/\+?\d[\d\s().-]{5,}\d/g) || []).map(function (x) { return x.replace(/\D/g, '').slice(-10); }).filter(function (x) { return x.length >= 7; }); }
  function mismoTelefono(a, b) { b = numeros(b); return numeros(a).some(function (x) { return b.some(function (y) { return x.slice(-7) === y.slice(-7) && (x.length < 10 || y.length < 10 || x === y); }); }); }
  function clave(p) { return propias(p.c).slice().sort().join(' '); }
  function clientes(l) { return l.map(clave).filter(function (x, i, a) { return a.indexOf(x) === i; }); }

  /**
   * viaje: { cliente, telefono, notas, fin } y pedidos de POS Gold: { m, doc, c, f, e, tel? }.
   * tipo: «uno» (asociado), «varios» (del mismo cliente: falta elegir), «parecido» (falta confirmar quién es) o «nada».
   */
  function cruzar(viaje, pedidos) {
    var l = pedidos.filter(function (p) { return p.e !== 'ANULADO' && !(viaje.fin && p.f > viaje.fin); });
    // Si alguien escribió el número en las indicaciones, no hay nada que averiguar.
    var escritos = Array.from(String(viaje.notas || '').toUpperCase().matchAll(/\b(OP[A-Z]{2})\s*[-–#:.]?\s*0*(\d{1,7})\b/g), function (m) { return m[1] + '-' + m[2]; });
    var dichos = l.filter(function (p) { return escritos.indexOf(p.doc) >= 0 && igual(viaje.cliente, p.c); });
    if (dichos.length) return { tipo: 'uno', pedidos: dichos };
    var con = l.map(function (p) { return [igual(viaje.cliente, p.c), p]; }), seguros = con.filter(function (x) { return x[0] === 2; });
    var hay = (seguros.length ? seguros : con.filter(function (x) { return x[0]; })).map(function (x) { return x[1]; }), seguro = seguros.length > 0;
    if (!hay.length) return { tipo: 'nada', pedidos: [] };
    if (!seguro || clientes(hay).length > 1) {
      var suyos = hay.filter(function (p) { return p.tel && mismoTelefono(p.tel, viaje.telefono); });
      if (!suyos.length || clientes(suyos).length > 1) return { tipo: 'parecido', pedidos: suyos.length ? suyos : hay };
      hay = suyos;
    }
    return { tipo: hay.length === 1 ? 'uno' : 'varios', pedidos: hay };
  }
  raiz.Cruce = { cruzar: cruzar, igual: igual, mismoTelefono: mismoTelefono, clave: clave };
})(typeof window === 'undefined' ? globalThis : window);
