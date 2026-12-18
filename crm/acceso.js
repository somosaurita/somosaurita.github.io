// Entra al CRM con el usuario y la clave de Somos Aurita. Lo usan la portada y la pantalla del CRM.
// La clave no sale del navegador: se envía la llave que resulta de ella.
(function () {
  'use strict';
  var TE = new TextEncoder(), PREFIJOS = { aura: 'aura-equipo:', italiana: 'italiana-equipo:' };
  function limpio(u) { return u.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
  function red() { throw new Error('Sin conexión. Revisa tu internet.'); }

  function llaveDe(marca, mapa, u, p) {
    return crypto.subtle.digest('SHA-256', TE.encode(PREFIJOS[marca] + limpio(u))).then(function (h) {
      var hex = Array.prototype.map.call(new Uint8Array(h), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
      var e = mapa[marca][hex];
      if (!e) return null;
      return crypto.subtle.importKey('raw', TE.encode(p.trim()), 'PBKDF2', false, ['deriveBits']).then(function (pk) {
        var sal = Uint8Array.from(atob(e[0]), function (c) { return c.charCodeAt(0); });
        return crypto.subtle.deriveBits({ name: 'PBKDF2', salt: sal, iterations: 310000, hash: 'SHA-256' }, pk, 256);
      }).then(function (b) { return btoa(String.fromCharCode.apply(null, new Uint8Array(b))); });
    });
  }

  window.AccesoCrm = {
    LLAVE: 'aurita_crm_llave',
    entrar: function (servidor, u, p) {
      var marcas = Object.keys(PREFIJOS), guardar = this.LLAVE;
      return fetch('/llaves.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).catch(red).then(function (mapa) {
        return Promise.all(marcas.map(function (m) { return llaveDe(m, mapa, u, p); }));
      }).then(function (l) {
        var llaves = {};
        marcas.forEach(function (m, i) { if (l[i]) llaves[m] = l[i]; });
        return fetch(servidor + '/api/entrar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ usuario: u, llaves: llaves }) }).catch(red);
      }).then(function (r) {
        return r.json().then(function (j) {
          if (!r.ok) throw new Error(j.error);
          localStorage.setItem(guardar, j.llave);
        });
      });
    }
  };
})();
