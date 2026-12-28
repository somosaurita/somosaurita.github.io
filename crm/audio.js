/* Notas de voz. Chrome graba en WebM y WhatsApp solo entiende Ogg: el sonido es el mismo (Opus), así que se pasa de un envase al otro sin volver a grabar. */
(function (raiz) {
  'use strict';
  function leer(b) {
    var i = 0, cabeza = null, trozos = [];
    function numero(quitar) {
      var x = b[i], largo = 1, m = 0x80;
      while (largo <= 8 && !(x & m)) { m >>= 1; largo++; }
      if (largo > 8) throw new Error('audio');
      var v = quitar ? x & (m - 1) : x, unos = quitar && v === m - 1;
      for (var k = 1; k < largo; k++) { v = v * 256 + b[i + k]; if (b[i + k] !== 255) unos = false; }
      i += largo;
      return unos ? -1 : v; // -1: sin largo conocido, como lo deja una grabación en vivo
    }
    var DENTRO = { 0x18538067: 1, 0x1F43B675: 1, 0x1654AE6B: 1, 0xAE: 1, 0xA0: 1 };
    while (i < b.length - 1) {
      var id = numero(false), n = numero(true);
      if (DENTRO[id]) continue;
      if (n < 0) throw new Error('audio');
      if (id === 0x63A2) cabeza = b.slice(i, i + n);
      // Un bloque: pista, tiempo (2) y marcas (1); el resto es sonido.
      if (id === 0xA3 || id === 0xA1) { var p = i; numero(true); trozos.push(b.slice(i + 3, Math.min(p + n, b.length))); i = p; }
      i += n;
    }
    if (!cabeza || !trozos.length) throw new Error('audio');
    return { cabeza: cabeza, trozos: trozos };
  }
  // Cuánto dura un trozo de Opus, en muestras a 48 kHz.
  function muestras(t) {
    var c = t[0] >> 3, d = c < 12 ? [480, 960, 1920, 2880][c & 3] : c < 16 ? [480, 960][c & 1] : [120, 240, 480, 960][c & 3], q = t[0] & 3;
    return d * (q === 0 ? 1 : q < 3 ? 2 : t[1] & 63);
  }
  var TABLA = [];
  for (var i = 0; i < 256; i++) { var r = i << 24; for (var j = 0; j < 8; j++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1; TABLA[i] = r >>> 0; }
  function pagina(trozos, granos, n, marca) {
    var seg = [], cuerpo = 0;
    trozos.forEach(function (t) { var l = t.length; while (l >= 255) { seg.push(255); l -= 255; } seg.push(l); cuerpo += t.length; });
    var p = new Uint8Array(27 + seg.length + cuerpo), v = new DataView(p.buffer), k = 27 + seg.length, c = 0;
    p.set([79, 103, 103, 83, 0, marca]);
    v.setUint32(6, granos % 4294967296, true); v.setUint32(10, Math.floor(granos / 4294967296), true);
    v.setUint32(14, 1, true); v.setUint32(18, n, true);
    p[26] = seg.length; p.set(seg, 27);
    trozos.forEach(function (t) { p.set(t, k); k += t.length; });
    for (var x = 0; x < p.length; x++) c = ((c << 8) ^ TABLA[((c >>> 24) ^ p[x]) & 255]) >>> 0;
    v.setUint32(22, c, true);
    return p;
  }
  /** Recibe el WebM y devuelve el Ogg con su duración. */
  function aOgg(buffer) {
    var a = leer(new Uint8Array(buffer)), partes = [pagina([a.cabeza], 0, 0, 2)], granos = 0, n = 2;
    var et = new Uint8Array(20); et.set([79, 112, 117, 115, 84, 97, 103, 115, 4, 0, 0, 0, 99, 114, 109, 32, 0, 0, 0, 0]); // «OpusTags», autor «crm », sin etiquetas
    partes.push(pagina([et], 0, 1, 0));
    var junta = [], seg = 0;
    a.trozos.forEach(function (t, q) {
      var s = Math.floor(t.length / 255) + 1;
      if (seg + s > 255 || junta.length >= 50) { partes.push(pagina(junta, granos, n++, 0)); junta = []; seg = 0; }
      junta.push(t); seg += s; granos += muestras(t);
      if (q === a.trozos.length - 1) partes.push(pagina(junta, granos, n++, 4));
    });
    var total = new Uint8Array(partes.reduce(function (x, y) { return x + y.length; }, 0)), k = 0;
    partes.forEach(function (x) { total.set(x, k); k += x.length; });
    return { bytes: total, segundos: Math.max(1, Math.round(granos / 48000)) };
  }

  /** Empieza a grabar. «formato» es ogg (WhatsApp) o mp4 (Instagram y Facebook). Devuelve cómo terminar o cancelar. */
  function grabar(formato) {
    if (!raiz.MediaRecorder || !navigator.mediaDevices) return Promise.reject(new Error('Este navegador no puede grabar. Prueba con Chrome.'));
    var opciones = formato === 'ogg' ? ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus'] : ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4'];
    var tipo = opciones.filter(function (t) { return MediaRecorder.isTypeSupported(t); })[0];
    // El iPhone no graba en Opus; su audio también lo abre WhatsApp, como archivo de sonido.
    if (!tipo && MediaRecorder.isTypeSupported('audio/mp4')) tipo = 'audio/mp4';
    if (!tipo) return Promise.reject(new Error('Este navegador no graba en un formato que esa red acepte. Prueba con Chrome.'));
    return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } }).catch(function (e) {
      throw new Error(e.name === 'NotFoundError' ? 'No encontré un micrófono en este equipo.' : 'El navegador no dio permiso para el micrófono. Actívalo en el candado de la barra de direcciones.');
    }).then(function (s) {
      var g = new MediaRecorder(s, { mimeType: tipo, audioBitsPerSecond: 32000 }), l = [], inicio = Date.now(), soltar = function () { s.getTracks().forEach(function (t) { t.stop(); }); };
      g.ondataavailable = function (ev) { if (ev.data.size) l.push(ev.data); };
      g.start(1000);
      return {
        inicio: inicio,
        cancelar: function () { g.onstop = soltar; if (g.state !== 'inactive') g.stop(); soltar(); },
        terminar: function () {
          return new Promise(function (bien, mal) {
            g.onstop = function () {
              soltar();
              var seg = Math.max(1, Math.round((Date.now() - inicio) / 1000)), base = tipo.split(';')[0];
              new Blob(l).arrayBuffer().then(function (b) {
                if (base !== 'audio/webm') return { blob: new Blob([b], { type: base }), segundos: seg, voz: base === 'audio/ogg' };
                var o = aOgg(b);
                return { blob: new Blob([o.bytes], { type: 'audio/ogg' }), segundos: o.segundos, voz: true };
              }).then(bien, function () { mal(new Error('No se pudo preparar el audio. Grábalo otra vez.')); });
            };
            if (g.state !== 'inactive') g.stop(); else g.onstop();
          });
        }
      };
    });
  }
  raiz.AudioCrm = { aOgg: aOgg, grabar: grabar };
})(typeof window === 'undefined' ? globalThis : window);
