// Lee la copia de datos que entrega TikTok (ZIP o JSON) en el propio navegador y saca los mensajes directos.
(function () {
  'use strict';
  async function abrirZip(b) {
    var d = new DataView(b), t = new Uint8Array(b), fin = b.byteLength - 22, mayor = null;
    while (fin >= 0 && d.getUint32(fin, true) !== 0x06054b50) fin--;
    if (fin < 0) throw new Error('No se pudo abrir ese ZIP.');
    for (var i = 0, p = d.getUint32(fin + 16, true); i < d.getUint16(fin + 10, true) && d.getUint32(p, true) === 0x02014b50; i++) {
      var largo = d.getUint16(p + 28, true), nombre = new TextDecoder().decode(t.subarray(p + 46, p + 46 + largo)), peso = d.getUint32(p + 24, true);
      if (/\.json$/i.test(nombre) && (!mayor || peso > mayor.peso)) mayor = { peso: peso, modo: d.getUint16(p + 10, true), chico: d.getUint32(p + 20, true), en: d.getUint32(p + 42, true) };
      p += 46 + largo + d.getUint16(p + 30, true) + d.getUint16(p + 32, true);
    }
    if (!mayor) throw new Error('Ese ZIP no trae la copia en JSON. Pídela otra vez eligiendo JSON.');
    var desde = mayor.en + 30 + d.getUint16(mayor.en + 26, true) + d.getUint16(mayor.en + 28, true), trozo = new Blob([t.subarray(desde, desde + mayor.chico)]);
    return mayor.modo ? new Response(trozo.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : trozo.text();
  }
  // Los títulos cambian según el idioma de la cuenta; lo que no cambia es la forma de cada mensaje.
  function buscar(x, chats) {
    if (!x || typeof x !== 'object') return;
    Object.keys(x).forEach(function (k) {
      var v = x[k];
      if (Array.isArray(v) && v.length && v[0] && v[0].From !== undefined && v[0].Date) chats.push([k, v]); else buscar(v, chats);
    });
  }
  async function leer(archivo, cuenta) {
    var b = await archivo.arrayBuffer(), datos, chats = [], salida = [], mia = String(cuenta).replace(/^@/, '').toLowerCase();
    var texto = new Uint8Array(b, 0, Math.min(2, b.byteLength)).join() === '80,75' ? await abrirZip(b) : new TextDecoder().decode(b);
    try { datos = JSON.parse(texto); } catch (e) { throw new Error('Ese archivo no es la copia de TikTok en JSON.'); }
    buscar(datos, chats);
    chats.forEach(function (c) {
      var otros = {}, veces = {};
      c[1].forEach(function (m) { var f = String(m.From).toLowerCase(); if (f !== mia) otros[f] = 1; });
      otros = Object.keys(otros);
      if (otros.length > 1) return; // un grupo
      var de = otros[0] || (String(c[0]).trim().replace(/:$/, '').split(/\s+/).pop() || '').toLowerCase();
      c[1].forEach(function (m) {
        var fecha = Date.parse(String(m.Date).replace(/ ?UTC$/, '').trim().replace(' ', 'T') + 'Z'), entrante = String(m.From).toLowerCase() !== mia, k = fecha + '.' + entrante;
        if (!fecha) return;
        veces[k] = (veces[k] || 0) + 1;
        salida.push({ de: de, entrante: entrante, fecha: fecha, n: veces[k], texto: String(m.Content || '') });
      });
    });
    if (!salida.length) throw new Error('Ese archivo no trae mensajes directos. Pide la copia marcando los mensajes.');
    return salida;
  }
  window.HistoriaTiktok = { leer: leer };
})();
