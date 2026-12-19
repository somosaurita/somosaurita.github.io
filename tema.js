/**
 * Tema gris ceniza para los paneles abiertos dentro del hub.
 *
 * Los paneles de AURA e Italiana traen un diseño negro. Aquí no se tocan: cuando el hub abre uno,
 * Ceniza.vestir(ventana) convierte sus estilos a gris ceniza y después revisa el contraste
 * de lo que se va pintando, para que ningún texto quede claro sobre claro u oscuro sobre oscuro.
 */
window.Ceniza = (function () {
  'use strict';
  var PAGINA = '#a1a4a9', TINTA = '#0d1d35', SUAVE = '#2c3648', TARJETA = '#f1f2f4', N = '13,29,53';
  var VARS = {
    '--bg': PAGINA, '--ink': TINTA, '--soft': SUAVE, '--sup': TINTA, '--card': TARJETA, '--card2': '#ffffff',
    '--line': 'rgba(' + N + ',.16)', '--sky': '#24405f',
    '--sxc': TARJETA, '--sxl': 'rgba(' + N + ',.14)', '--sxm': SUAVE,
    '--sh': '0 10px 28px rgba(' + N + ',.14)',
    '--anf-s1': '0 6px 18px rgba(' + N + ',.12)', '--anf-s2': '0 16px 38px rgba(' + N + ',.2)'
  };
  var BASE =
    'html{color-scheme:light;background:' + PAGINA + '!important;scrollbar-color:#6d737d transparent}' +
    'body{background:' + PAGINA + '!important}' +
    // El logo oficial de AURA trae letras claras: va sobre una placa azul noche para que se lea.
    '.mbar img{filter:none!important}' +
    'html[data-ceniza=aura] .mbar img{box-sizing:border-box;height:42px!important;padding:5px 8px;border-radius:10px;background:' + TINTA + '}' +
    // Inicio sencillo: quedan el saludo, los avisos y las ventas en vivo. Lo demás se abre con «Ver más».
    'html:not([data-completo]) :is(#gbhome,#gbcob,#gbuso,#vcomo,#sxst,.sx-feed){display:none!important}' +
    '#ceniza-mas{display:block;min-height:44px;margin:18px auto;padding:0 22px;border:1.5px solid ' + TINTA + ';border-radius:99px;background:transparent;color:' + TINTA + ';font:700 14px Montserrat,system-ui,sans-serif;cursor:pointer}' +
    'html[data-ceniza=aura] .sx-logo img{background:' + TINTA + ';border-radius:10px;padding:6px 8px;box-sizing:content-box}';
  var COLOR = /#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi;
  var FOTO = /url\((?!\s*["']?data:image\/svg)/i;
  var CAPA_NEGRA = /--bg:\s*#0a0a0b/i;

  // ---------- color ----------
  function leer(c) {
    if (c[0] === '#') {
      c = c.slice(1);
      if (c.length < 5) c = c.replace(/./g, '$&$&');
      return [0, 2, 4].map(function (i) { return parseInt(c.substr(i, 2), 16); })
        .concat(c.length > 6 ? parseInt(c.substr(6, 2), 16) / 255 : 1);
    }
    var m = (c.match(/[\d.]+/g) || [0, 0, 0, 0]).map(Number);
    return [m[0], m[1], m[2], m[3] === undefined ? 1 : m[3]];
  }
  function info(c) {
    var v = leer(c), a = Math.max(v[0], v[1], v[2]), b = Math.min(v[0], v[1], v[2]);
    return { v: v, al: v[3], l: (a + b) / 510, tono: a - b, neutro: a - b <= 16 };
  }
  function oscurecer(v) {
    var r = v[0] / 255, g = v[1] / 255, b = v[2] / 255, a = Math.max(r, g, b), d = a - Math.min(r, g, b), h = 0;
    if (d) h = a === r ? ((g - b) / d + 6) % 6 : a === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return 'hsl(' + Math.round(h * 60) + ' 80% 25%)';
  }
  function colores(x) { return (x || '').match(COLOR) || []; }

  // ---------- reglas de estilo ----------
  function fondo(c) {
    var i = info(c);
    if (!i.neutro) return c;
    if (i.l > 0.8) {
      if (i.al < 0.45) return 'rgba(255,255,255,' + Math.min(0.92, 0.5 + i.al * 2.2).toFixed(2) + ')';
      return i.al > 0.9 ? TINTA : c;
    }
    if (i.l < 0.3) {
      if (i.al < 0.6) return c;
      return i.al < 1 ? 'rgba(176,179,184,' + Math.max(0.92, i.al) + ')' : TARJETA;
    }
    return i.al > 0.9 && i.l < 0.5 ? '#c9ccd1' : c;
  }
  function texto(c) {
    var i = info(c);
    if (i.al < 0.2) return c;
    // Los grises azulados o rosados muy claros del diseño negro también cuentan como gris.
    if (i.neutro || (i.l > 0.7 && i.tono <= 45)) return i.l > 0.8 ? TINTA : i.l > 0.35 ? SUAVE : c;
    return i.l > 0.55 ? oscurecer(i.v) : c;
  }
  function linea(c) {
    var i = info(c);
    if (!i.neutro || i.l <= 0.8) return c;
    return i.al > 0.9 ? TINTA : 'rgba(' + N + ',' + Math.min(0.5, i.al * 1.3 + 0.05).toFixed(2) + ')';
  }
  function sombra(c) {
    var i = info(c);
    return i.neutro && i.l < 0.2 ? 'rgba(' + N + ',' + (i.al * 0.35).toFixed(2) + ')' : c;
  }

  // Degradado que se funde con la página (las barras que quedan fijas al bajar).
  var velo = /^linear-gradient\((?!.*radial).*(transparent|,\s*0\))/i;

  function regla(r) {
    if (r.cssRules && r.cssRules.length) Array.prototype.forEach.call(r.cssRules, regla);
    if (!r.style || !r.selectorText) return;
    var s = r.style, bg = colores(s.getPropertyValue('background') || s.getPropertyValue('background-image') || s.getPropertyValue('background-color')).map(info);
    // Un fondo con color propio (el morado de GangaBeast, un botón verde) se respeta con su texto.
    var propio = bg.some(function (i) { return !i.neutro && i.al > 0.55; });
    var blanco = !propio && bg.some(function (i) { return i.neutro && i.l > 0.8 && i.al > 0.9; });
    Array.prototype.slice.call(s).forEach(function (p) {
      var x = s.getPropertyValue(p), pr = s.getPropertyPriority(p), f;
      if (!x) return;
      if (p === 'color-scheme') { if (/dark/.test(x)) s.setProperty(p, 'light', pr); return; }
      if (p.slice(0, 2) === '--') { if (VARS[p]) s.setProperty(p, VARS[p], pr); return; }
      if (!colores(x).length) return;
      if (/^background/.test(p)) { if (propio) return; f = velo.test(x) ? function (c) { var i = info(c); return i.neutro && i.l < 0.3 && i.al > 0.99 ? PAGINA : i.al === 0 ? 'rgba(161,164,169,0)' : fondo(c); } : fondo; }
      else if (/^(color|fill|stroke|caret-color|stop-color|-webkit-text-fill-color)$/.test(p)) {
        if (propio) return;
        f = p === 'color' && blanco ? function (c) { var i = info(c); return i.neutro && i.l < 0.3 ? '#fff' : texto(c); } : texto;
      } else if (/^(border|outline|column-rule)/.test(p)) f = linea;
      else if (/shadow/.test(p)) f = sombra;
      else return;
      var n = x.replace(COLOR, f);
      if (n !== x) s.setProperty(p, n, pr);
    });
  }

  function hojas(d) {
    var empezo = d.__cenizaEmpezo;
    Array.prototype.forEach.call(d.styleSheets, function (h) {
      var nodo = h.ownerNode, rr;
      if (!nodo || nodo.__ceniza) return;
      try { rr = Array.prototype.slice.call(h.cssRules); } catch (e) { return; }
      var i = empezo ? 0 : rr.findIndex(function (x) { return CAPA_NEGRA.test(x.cssText); });
      nodo.__ceniza = true;
      if (i < 0) return;
      empezo = d.__cenizaEmpezo = true;
      rr.slice(i).forEach(regla);
    });
  }

  // ---------- contraste de lo ya pintado ----------
  function luz(v) {
    var t = [0, 1, 2].map(function (i) { var c = v[i] / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
    return 0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2];
  }
  function contraste(a, b) { a = luz(a); b = luz(b); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); }
  function sobre(v, base) { return [0, 1, 2].map(function (i) { return v[i] * v[3] + base[i] * (1 - v[3]); }).concat(1); }

  // Foto puesta como capa detrás del contenido (un <img> o un div con imagen que llena la caja).
  function tieneFoto(w, el) {
    return Array.prototype.some.call(el.children, function (h) {
      var cs = w.getComputedStyle(h);
      if (cs.position !== 'absolute' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
      if (!/^(IMG|PICTURE|VIDEO|CANVAS)$/.test(h.tagName) && !FOTO.test(cs.backgroundImage)) return false;
      return h.offsetWidth >= el.clientWidth * 0.85 && h.offsetHeight >= el.clientHeight * 0.85;
    }) || FOTO.test(w.getComputedStyle(el, '::before').backgroundImage);
  }

  // Color real que queda detrás de un elemento; null si es una foto.
  function detras(w, el, memoria) {
    if (!el || el.nodeType !== 1) return leer(PAGINA);
    if (memoria.has(el)) return memoria.get(el);
    var cs = w.getComputedStyle(el), propio = leer(cs.backgroundColor), img = cs.backgroundImage, r;
    if (FOTO.test(img) || (cs.position !== 'static' && tieneFoto(w, el))) r = null;
    else {
      img = img.replace(/url\("[^"]*"\)/g, 'none');
      var pila = img === 'none' ? [] : colores(img).map(leer);
      if (pila.length) {
        var suma = [0, 0, 0, 0];
        pila.forEach(function (v) { suma[0] += v[0] * v[3]; suma[1] += v[1] * v[3]; suma[2] += v[2] * v[3]; suma[3] += v[3]; });
        pila = suma[3] ? [[suma[0] / suma[3], suma[1] / suma[3], suma[2] / suma[3], suma[3] / pila.length]] : [];
      }
      var opaco = propio[3] >= 0.85 || (pila[0] && pila[0][3] >= 0.85);
      var base = opaco ? [255, 255, 255, 1] : detras(w, el.parentElement, memoria);
      if (!base) r = null;
      else { r = sobre(propio, base); if (pila[0]) r = sobre(pila[0], r); }
    }
    memoria.set(el, r);
    return r;
  }

  function revisar(w, raices) {
    var memoria = new Map(), lista = [], cambios = [], barras;
    raices.forEach(function (raiz) {
      if (!raiz.isConnected || raiz.nodeType !== 1) return;
      lista.push(raiz);
      Array.prototype.push.apply(lista, raiz.querySelectorAll('*'));
    });
    lista = Array.from(new Set(lista));
    barras = lista.filter(function (el) { return /^(I|B|SPAN|DIV)$/.test(el.tagName) && !el.firstChild && !el.__cenizaBarra; });
    lista = lista.filter(function (el) {
      if (el.namespaceURI !== 'http://www.w3.org/1999/xhtml' || /^(SCRIPT|STYLE|OPTION|IMG|BR|CANVAS)$/.test(el.tagName)) return false;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return true;
      for (var n = el.firstChild; n; n = n.nextSibling) {
        if (n.nodeType === 3 && n.nodeValue.trim()) return true;
        if (n.nodeName.toLowerCase() === 'svg') return true;
      }
      return false;
    });
    lista.forEach(function (el) {
      if (el.__cenizaColor !== undefined) {
        el.style.setProperty('color', el.__cenizaColor[0], el.__cenizaColor[1]);
        if (!el.__cenizaColor[0]) el.style.removeProperty('color');
        el.__cenizaColor = undefined;
      }
    });
    lista.forEach(function (el) {
      // Mi mes explica una marca que en negro era blanca y aquí es oscura.
      el.childNodes.forEach(function (n) {
        if (n.nodeType === 3 && n.nodeValue.indexOf('rayita blanca') >= 0) n.nodeValue = n.nodeValue.replace('rayita blanca', 'rayita oscura');
      });
      var b = detras(w, el, memoria);
      var cs = w.getComputedStyle(el), c = leer(cs.color);
      if (c[3] < 0.2 || /text/.test(cs.webkitBackgroundClip || '')) return;
      // Sobre una foto el diseño original siempre escribe en claro.
      if (!b) { if (luz(c) < 0.4) cambios.push([el, '#fff']); return; }
      if (contraste(sobre(c, b), b) >= 4) return;
      var claro = contraste([255, 255, 255], b), oscuro = contraste(leer(TINTA), b), i = info(cs.color);
      cambios.push([el, oscuro >= claro ? (i.tono <= 60 || luz(b) < 0.3 ? TINTA : oscurecer(i.v)) : '#fff']);
    });
    cambios.forEach(function (x) {
      x[0].__cenizaColor = [x[0].style.getPropertyValue('color'), x[0].style.getPropertyPriority('color')];
      x[0].style.setProperty('color', x[1], 'important');
    });
    // Barras de avance que eran blancas sobre un fondo con color oscuro (la tarjeta de GangaBeast).
    barras.forEach(function (el) {
      if (leer(w.getComputedStyle(el).backgroundColor).join() !== leer(TINTA).join()) return;
      var riel = el.parentElement, fino = riel && riel.offsetHeight <= 20 && riel.parentElement;
      var b = detras(w, fino || riel, memoria);
      if (!b || luz(b) > 0.16) return;
      if (fino) riel.style.setProperty('background', 'rgba(255,255,255,.22)', 'important');
      el.__cenizaBarra = true;
      el.style.setProperty('background', '#fff', 'important');
    });
    return cambios.length;
  }

  // ---------- entrada ----------
  function listo(w) {
    var d = w.document;
    if (!d || !d.body || d.readyState === 'loading') return false;
    return d.__ceniza || Array.prototype.some.call(d.querySelectorAll('style'), function (s) { return CAPA_NEGRA.test(s.textContent); });
  }

  function vestir(w, marca) {
    var d = w.document;
    if (d.__ceniza) return;
    if (marca) d.documentElement.dataset.ceniza = marca;
    d.__ceniza = true;
    hojas(d);
    var e = d.createElement('style');
    e.__ceniza = true;
    e.textContent = BASE;
    d.head.appendChild(e);

    // El inicio se vuelve a pintar solo: el botón se repone cada vez que falta.
    var mas = d.createElement('button');
    mas.type = 'button'; mas.id = 'ceniza-mas';
    function rotular() { var si = 'completo' in d.documentElement.dataset; mas.textContent = si ? 'Ver menos' : 'Ver más'; mas.setAttribute('aria-expanded', si); }
    mas.addEventListener('click', function () {
      if ('completo' in d.documentElement.dataset) { delete d.documentElement.dataset.completo; w.scrollTo(0, 0); } else d.documentElement.dataset.completo = '';
      rotular(); pedir(d.body);
    });
    rotular();
    function poner() { var v = d.getElementById('sxvivo'); if (v && v.nextElementSibling !== mas) v.after(mas); }

    var sucios = new Set([d.body]), reloj = 0;
    function pasar() { reloj = 0; poner(); var r = Array.from(sucios); sucios.clear(); revisar(w, r); }
    function pedir(el) { if (el && el.nodeType === 1) sucios.add(el); if (!reloj) reloj = w.setTimeout(pasar, 60); }
    new w.MutationObserver(function (ms) {
      var hoja = false;
      ms.forEach(function (m) {
        if (m.type === 'attributes') return pedir(m.target);
        m.addedNodes.forEach(function (n) {
          if (n.nodeName === 'STYLE') hoja = true;
          pedir(n.nodeType === 3 ? m.target : n);
        });
      });
      if (hoja) { hojas(d); pedir(d.body); }
    }).observe(d.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'aria-pressed', 'aria-selected'] });
    pasar();
  }

  return { listo: listo, vestir: vestir };
})();
