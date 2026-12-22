// Arma un PDF de verdad en el mismo aparato y lo descarga: sin ventana de imprimir y sin mandar los datos a ningún lado.
// PDF.bajar(archivo, { titulo, sub, partes: [{ marca, titulo, nota, lista: [], cajas: [[nombre, valor, detalle]], tablas: [{ t, c, f }], barras: [{ t, f: [[nombre, número, texto]] }] }] })
window.PDF = (function () {
  'use strict';
  var A = 595, L = 842, M = 40, W = A - 2 * M;
  // Anchos de Helvetica, normal y negrita, de la letra 32 a la 126.
  var N = '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584'.split(' ').map(Number);
  var B = '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584'.split(' ').map(Number);
  var RAROS = { '€': 128, '…': 133, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '™': 153 };
  var TINTA = '.11 .10 .09', SUAVE = '.34 .32 .29', CREMA = '.97 .945 .90', DURAZNO = '.85 .56 .41', RAYA = '.86 .84 .80';

  function limpio(s) { return String(s == null ? '' : s).normalize('NFC').replace(/▲ ?/g, '+').replace(/▼ ?/g, '-').replace(/\s+/g, ' ').replace(/[^\x20-\x7e\xa0-\xff€…‘’“”•–—™]/g, '').trim(); }
  function ancho(s, t, neg) { var w = 0, T = neg ? B : N; s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); for (var i = 0; i < s.length; i++) w += T[s.charCodeAt(i) - 32] || (s[i] === '·' ? 278 : s[i] === '…' ? 1000 : 580); return w * t / 1000; }
  function corta(s, t, w, neg) { s = limpio(s); if (ancho(s, t, neg) <= w) return s; while (s && ancho(s + '…', t, neg) > w) s = s.slice(0, -1); return s.trim() + '…'; }
  function renglones(s, t, w, neg) {
    var l = [], r = '';
    limpio(s).split(' ').forEach(function (p) { var j = r ? r + ' ' + p : p; if (r && ancho(j, t, neg) > w) { l.push(r); r = p; } else r = j; });
    return l.concat(r).map(function (x) { return corta(x, t, w, neg); });
  }
  function bytes(s) { var b = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) b[i] = RAROS[s[i]] || s.charCodeAt(i); return b; }

  function armar(d) {
    var hojas = [], o, y;
    function hoja() { o = []; hojas.push(o); y = L - M; }
    function cabe(h) { if (y - h < M + 14) hoja(); }
    function f(n) { return (Math.round(n * 100) / 100).toString(); }
    function texto(s, x, yy, t, neg, color, der) { s = limpio(s); if (der) x -= ancho(s, t, neg); o.push('BT ' + (color || TINTA) + ' rg /F' + (neg ? 2 : 1) + ' ' + t + ' Tf ' + f(x) + ' ' + f(yy) + ' Td (' + s.replace(/[\\()]/g, '\\$&') + ') Tj ET'); }
    function caja(x, yy, w, h, c) { o.push(c + ' rg ' + [x, yy, w, h].map(f).join(' ') + ' re f'); }
    function parrafo(s, t, neg, color, x, w) { renglones(s, t, w || W, neg).forEach(function (r) { cabe(t * 1.4); y -= t * 1.4; texto(r, x || M, y, t, neg, color); }); }

    function tabla(t) {
      if (!t.f.length) return;
      var T = 8.5, F = t.f.map(function (r) { return r.map(limpio); }), an = t.c.map(function (c, i) { return i ? Math.max.apply(null, F.map(function (r) { return ancho(r[i], T); }).concat(ancho(limpio(c), 8))) + 14 : 0; });
      var otras = an.reduce(function (a, b) { return a + b; }, 0), k = otras > W - 130 ? (W - 130) / otras : 1; an = an.map(function (a) { return a * k; }); an[0] = W - otras * k;
      function cabeza() { y -= 13; var x = M; t.c.forEach(function (c, i) { x += an[i]; texto(corta(c, 8, an[i] - 4), i ? x : M, y, 8, false, SUAVE, i > 0); }); y -= 5; caja(M, y, W, .6, RAYA); }
      cabe(70); y -= 20; texto(t.t, M, y, 11, true); cabeza();
      F.forEach(function (r) {
        var p = renglones(r[0], T, an[0] - 8), h = p.length * 11 + 6;
        if (y - h < M + 14) { hoja(); cabeza(); }
        var x = M; r.forEach(function (v, i) { x += an[i]; if (i) texto(corta(v, T, an[i] - 6), x, y - 11, T, false, TINTA, true); });
        p.forEach(function (s, i) { texto(s, M, y - 11 - i * 11, T); });
        y -= h; caja(M, y, W, .4, RAYA);
      });
      y -= 6;
    }
    function barras(b) {
      if (!b.f.length) return;
      var m = Math.max.apply(null, b.f.map(function (r) { return r[1]; }).concat(1)), der = Math.min(170, Math.max.apply(null, b.f.map(function (r) { return ancho(limpio(r[2]), 8.5, true); })) + 10), izq = 190, w = W - izq - der;
      cabe(60); y -= 20; texto(b.t, M, y, 11, true); y -= 4;
      b.f.forEach(function (r) { cabe(15); y -= 14; texto(corta(r[0], 8.5, izq - 10), M, y, 8.5); if (r[1] > 0) caja(M + izq, y, Math.max(1, w * r[1] / m), 6, DURAZNO); texto(corta(r[2], 8.5, der, true), M + W, y, 8.5, true, TINTA, true); });
      y -= 8;
    }
    function cajas(l) {
      for (var i = 0; i < l.length; i += 4) {
        cabe(58); y -= 56;
        l.slice(i, i + 4).forEach(function (c, j) { var w = (W - 24) / 4, x = M + j * (w + 8); caja(x, y, w, 50, CREMA); texto(corta(c[0], 8, w - 16), x + 8, y + 36, 8, false, SUAVE); texto(corta(c[1], 15, w - 16, true), x + 8, y + 19, 15, true); if (c[2]) texto(corta(c[2], 7.5, w - 16), x + 8, y + 7, 7.5, false, SUAVE); });
      }
      if (l.length) y -= 4;
    }

    hoja(); parrafo(d.titulo, 19, true); y -= 2; parrafo(d.sub, 9, false, SUAVE);
    d.partes.forEach(function (p) {
      if (p.marca) { cabe(90); y -= 16; caja(M, y - 26, W, 26, TINTA); texto(p.marca, M + 10, y - 18, 13, true, '1 1 1'); y -= 30; }
      if (p.titulo) { cabe(100); y -= 12; parrafo(p.titulo, 15, true); }
      if (p.nota) parrafo(p.nota, 8.5, false, SUAVE);
      (p.lista || []).forEach(function (s) { y -= 3; cabe(14); texto('•', M + 2, y - 13.3, 9.5); parrafo(s, 9.5, false, TINTA, M + 14, W - 14); });
      y -= 2; cajas(p.cajas || []); (p.tablas || []).forEach(tabla); (p.barras || []).forEach(barras);
    });
    hojas.forEach(function (h, i) { o = h; texto('Somos Aurita', M, 26, 8, false, SUAVE); texto('Página ' + (i + 1) + ' de ' + hojas.length, M + W, 26, 8, false, SUAVE, true); });

    var obj = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Count ' + hojas.length + ' /Kids [' + hojas.map(function (_, i) { return 5 + 2 * i + ' 0 R'; }).join(' ') + '] >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
    hojas.forEach(function (h, i) { var s = h.join('\n'); obj.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + A + ' ' + L + '] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' + (6 + 2 * i) + ' 0 R >>', '<< /Length ' + s.length + ' >>\nstream\n' + s + '\nendstream'); });
    obj.push('<< /Title (' + limpio(d.titulo).replace(/[\\()]/g, '\\$&') + ') /Producer (Somos Aurita) >>');
    var s = '%PDF-1.4\n', donde = obj.map(function (x, i) { var p = s.length; s += (i + 1) + ' 0 obj\n' + x + '\nendobj\n'; return p; }), x = s.length;
    s += 'xref\n0 ' + (obj.length + 1) + '\n0000000000 65535 f \n' + donde.map(function (p) { return String(p).padStart(10, '0') + ' 00000 n \n'; }).join('') + 'trailer\n<< /Size ' + (obj.length + 1) + ' /Root 1 0 R /Info ' + obj.length + ' 0 R >>\nstartxref\n' + x + '\n%%EOF';
    return bytes(s);
  }

  async function bajar(nombre, d) {
    var a = new File([armar(d)], nombre, { type: 'application/pdf' });
    // En iPhone la app instalada no deja bajar archivos directo: se abre su hoja de «Guardar en Archivos».
    if ((/iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1)) && navigator.canShare && navigator.canShare({ files: [a] })) {
      try { await navigator.share({ files: [a] }); return; } catch (x) { if (x.name === 'AbortError') return; }
    }
    var u = URL.createObjectURL(a), l = document.createElement('a');
    l.href = u; l.download = nombre; document.body.appendChild(l); l.click(); l.remove();
    setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
  }
  return { armar: armar, bajar: bajar };
})();
