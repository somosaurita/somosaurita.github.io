// Entrada a Rutas. La usan esta pantalla y la portada del hub. La clave nunca sale del navegador.
window.Rutas = (function () {
  'use strict';
  var LLAVE = 'aurita_rutas_llave', CONC = 'aurita_conc_llave';
  var PREFIJOS = { aura: 'aura-equipo:', italiana: 'italiana-equipo:' };
  var base = document.currentScript.src.replace(/[^/]*$/, ''), TE = new TextEncoder();
  var servidor = fetch(base + 'config.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (c) { return c.servidor; }).catch(function () { return ''; });

  function limpio(u) { return String(u || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, ''); }

  async function pedir(ruta, cuerpo, foto) {
    var s = await servidor, llave = localStorage.getItem(LLAVE), r, d;
    if (!s) throw new Error('Rutas todavía no está encendido.');
    try {
      r = await fetch(s + '/api/' + ruta, { method: cuerpo ? 'POST' : 'GET', headers: Object.assign({ 'content-type': 'application/json' }, llave ? { authorization: 'Bearer ' + llave } : {}), body: cuerpo && JSON.stringify(cuerpo) });
      d = await (foto && r.ok ? r.blob() : r.json());
    } catch (e) { throw new Error('Sin conexión. Intenta de nuevo.'); }
    if (!r.ok) throw Object.assign(new Error(d.error || 'Algo falló. Intenta de nuevo.'), { estado: r.status });
    return d;
  }
  async function guardar(cuerpo, ruta) { localStorage.setItem(LLAVE, (await pedir(ruta || 'entrar', cuerpo)).llave); }

  async function entrar(usuario, clave) {
    var u = limpio(usuario), llaves = {};
    var mapa = await fetch(base + '../llaves.json', { cache: 'no-store' }).then(function (r) { return r.json(); });
    for (var m in PREFIJOS) {
      var h = await crypto.subtle.digest('SHA-256', TE.encode(PREFIJOS[m] + u));
      var e = (mapa[m] || {})[Array.from(new Uint8Array(h), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('')];
      if (!e) continue;
      var k = await crypto.subtle.importKey('raw', TE.encode(clave.trim()), 'PBKDF2', false, ['deriveBits']);
      var b = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: Uint8Array.from(atob(e[0]), function (c) { return c.charCodeAt(0); }), iterations: 310000, hash: 'SHA-256' }, k, 256);
      llaves[m] = btoa(String.fromCharCode.apply(null, new Uint8Array(b)));
    }
    return guardar({ usuario: u, llaves: llaves });
  }
  // Juan Pablo entra con su Conciliación, y esa con la sesión que el aparato ya tiene: no se le pide nada.
  async function conConciliacion() {
    var c = localStorage.getItem(CONC);
    try { if (c) return await guardar({ conciliacion: c }); } catch (e) { if (e.estado !== 401) throw e; }
    await window.Conciliacion.sola();
    return guardar({ conciliacion: localStorage.getItem(CONC) });
  }

  return { LLAVE: LLAVE, servidor: servidor, pedir: pedir, entrar: entrar, conConciliacion: conConciliacion, guardar: guardar,
    es: function (u) { return limpio(u) === 'juanpablo'; }, abierta: function () { return !!localStorage.getItem(LLAVE); } };
})();
