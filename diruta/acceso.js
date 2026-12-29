// Entrada a DI RUTA. La usan la pantalla de Juan Pablo y la del repartidor.
window.DiRuta = (function () {
  'use strict';
  var base = document.currentScript.src.replace(/[^/]*$/, '');
  var servidor = fetch(base + 'config.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (c) { return c.servidor; }).catch(function () { return ''; });
  function cliente(LLAVE) {
    async function pedir(ruta, cuerpo) {
      var s = await servidor, llave = localStorage.getItem(LLAVE), r, d;
      if (!s) throw new Error('DI RUTA todavía no está encendida.');
      try {
        r = await fetch(s + '/api/' + ruta, { method: cuerpo ? 'POST' : 'GET', headers: Object.assign({ 'content-type': 'application/json' }, llave ? { authorization: 'Bearer ' + llave } : {}), body: cuerpo && JSON.stringify(cuerpo) });
        d = await r.json();
      } catch (e) { throw Object.assign(new Error('Sin conexión. Intenta de nuevo.'), { red: true }); }
      if (!r.ok) throw Object.assign(new Error(d.error || 'Algo falló. Intenta de nuevo.'), { estado: r.status });
      return d;
    }
    return { LLAVE: LLAVE, pedir: pedir };
  }
  return {
    cliente: cliente,
    // «0414-123.45.67» → 584141234567, como lo pide WhatsApp.
    whatsapp: function (t) { var n = String(t || '').replace(/\D/g, ''); return n.length === 11 && n[0] === '0' ? '58' + n.slice(1) : n.length === 10 ? '58' + n : n; },
    el: function (t, clase, texto) { var n = document.createElement(t); if (clase) n.className = clase; if (texto != null) n.textContent = texto; return n; },
    hora: function (t) { return new Date(t).toLocaleTimeString('es-VE', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Caracas' }); },
    dinero: function (n) { return '$' + Number(n).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); },
    mapa: function (id) {
      var m = L.map(id).setView([10.4806, -66.9036], 12);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
      return m;
    },
    alfiler: function (letra, clase) { return L.divIcon({ html: '<div class="alfiler ' + (clase || '') + '">' + letra + '</div>', className: '', iconSize: [30, 30] }); },
    moto: function (viva) { return L.divIcon({ html: '<div class="alfiler moto' + (viva ? '' : ' quieta') + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="5" cy="17" r="3"/><circle cx="19" cy="17" r="3"/><path d="M8 17h5l3-6h-5l-3 3H4M13 6h3l3 8"/></svg></div>', className: 'desliza', iconSize: [42, 42] }); }
  };
})();
