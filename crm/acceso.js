// Entra al CRM con la sesión ya abierta en Somos Aurita, sin pedir nada.
// Si no hay sesión, entra con usuario y clave; la clave no sale del navegador, se envía la llave que resulta de ella.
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

  function pedir(servidor, cuerpo) {
    return fetch(servidor + '/api/entrar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) }).catch(red).then(function (r) {
      return r.json().then(function (j) {
        if (!r.ok) throw new Error(j.error);
        localStorage.setItem(window.AccesoCrm.LLAVE, j.llave);
      });
    });
  }

  window.AccesoCrm = {
    LLAVE: 'aurita_crm_llave',
    conSesion: function (servidor) {
      var L = localStorage, sesion = {}, u = L.getItem('hub_usuario') || L.getItem('aura_eq_u') || L.getItem('ita_eq_u');
      if (L.getItem('aura_eq_k')) sesion.aura = L.getItem('aura_eq_k');
      if (L.getItem('ita_eq_k')) sesion.italiana = L.getItem('ita_eq_k');
      return u && Object.keys(sesion).length ? pedir(servidor, { usuario: u, sesion: sesion }) : Promise.reject(new Error(''));
    },
    entrar: function (servidor, u, p) {
      var marcas = Object.keys(PREFIJOS);
      return fetch('/llaves.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).catch(red).then(function (mapa) {
        return Promise.all(marcas.map(function (m) { return llaveDe(m, mapa, u, p); }));
      }).then(function (l) {
        var llaves = {};
        marcas.forEach(function (m, i) { if (l[i]) llaves[m] = l[i]; });
        return pedir(servidor, { usuario: u, llaves: llaves });
      });
    }
  };
})();
