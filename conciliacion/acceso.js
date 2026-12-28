// Entrada a Conciliación. La usan esta pantalla y la portada del hub, para que la clave se escriba una sola vez.
// La clave nunca sale del navegador: viaja un derivado que el servidor puede comprobar.
window.Conciliacion = (function () {
  'use strict';
  var LLAVE = 'aurita_conc_llave', PERSONAS = ['juanpablo', 'miller', 'kelwin', 'gabriela'];
  var PREFIJOS = { aura: 'aura-equipo:', italiana: 'italiana-equipo:' };
  var base = document.currentScript.src.replace(/[^/]*$/, ''), TE = new TextEncoder();
  var servidor = fetch(base + 'config.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (c) { return c.servidor; }).catch(function () { return ''; });

  function limpio(u) { return String(u || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
  function es(u) { return PERSONAS.indexOf(limpio(u)) >= 0; }

  async function derivar(clave, sal) {
    var k = await crypto.subtle.importKey('raw', TE.encode(clave.trim()), 'PBKDF2', false, ['deriveBits']);
    var b = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: sal, iterations: 310000, hash: 'SHA-256' }, k, 256);
    return btoa(String.fromCharCode.apply(null, new Uint8Array(b)));
  }
  function propia(usuario, clave) { return derivar(clave, TE.encode('aurita-conciliacion:' + limpio(usuario))); }

  async function pedir(ruta, cuerpo) {
    var s = await servidor, llave = localStorage.getItem(LLAVE), como = null, r, d;
    // «Ver como» del hub: el servidor responde lo que ve esa persona y no deja guardar nada.
    try { como = JSON.parse(sessionStorage.getItem('hub_como')); } catch (e) { /* sin nadie elegido */ }
    if (como && como.u && !/^(entrar|salir|invitacion|aceptar)$/.test(ruta)) ruta += (ruta.indexOf('?') < 0 ? '?' : '&') + 'como=' + encodeURIComponent(como.u);
    if (!s) throw new Error('Conciliación todavía no está encendida.');
    try {
      r = await fetch(s + '/api/' + ruta, { method: cuerpo ? 'POST' : 'GET', headers: Object.assign({ 'content-type': 'application/json' }, llave ? { authorization: 'Bearer ' + llave } : {}), body: cuerpo && JSON.stringify(cuerpo) });
      d = await r.json();
    } catch (e) { throw Object.assign(new Error('Sin conexión. Intenta de nuevo.'), { red: true }); }
    if (!r.ok) throw Object.assign(new Error(d.error || 'Algo falló. Intenta de nuevo.'), { estado: r.status });
    return d;
  }

  async function entrar(usuario, clave) {
    var u = limpio(usuario), llaves = {};
    if (!es(u)) throw Object.assign(new Error('Usuario o clave incorrectos.'), { estado: 401 });
    var mapa = await fetch(base + '../llaves.json', { cache: 'no-store' }).then(function (r) { return r.json(); });
    for (var m in PREFIJOS) {
      var h = await crypto.subtle.digest('SHA-256', TE.encode(PREFIJOS[m] + u));
      var e = (mapa[m] || {})[Array.from(new Uint8Array(h), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('')];
      if (e) llaves[m] = await derivar(clave, Uint8Array.from(atob(e[0]), function (c) { return c.charCodeAt(0); }));
    }
    localStorage.removeItem(LLAVE);
    var r = await pedir('entrar', { usuario: u, llaves: llaves, clave: await propia(u, clave) });
    localStorage.setItem(LLAVE, r.llave);
  }

  // Juan Pablo y Miller entran con la sesión que este aparato ya tiene abierta: ni clave ni códigos.
  function deCasa(u) { return /^(juanpablo|miller)$/.test(limpio(u)); }
  async function sola() {
    var s = localStorage.getItem('aurita_crm_llave');
    if (!s || !deCasa(localStorage.getItem('hub_usuario') || '')) throw new Error('');
    localStorage.setItem(LLAVE, (await pedir('entrar', { crm: s })).llave);
  }

  return { LLAVE: LLAVE, es: es, deCasa: deCasa, sola: sola, servidor: servidor, pedir: pedir, entrar: entrar, propia: propia, abierta: function () { return !!localStorage.getItem(LLAVE); } };
})();
