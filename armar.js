/**
 * Arma el hub a partir de los paneles EN VIVO (no guarda copias en el repositorio).
 *   node armar.js <carpeta de salida>
 * Genera:
 *   index.html        portada: un solo inicio de sesión y selector de marca
 *   aura/index.html   panel de AURA, sin la tienda alrededor
 *   italiana/index.html  panel de Italiana
 *   crm/              pantalla del CRM (su servidor está en crm-servidor/)
 *   conciliacion/     pagos, recibos y cajas (su servidor está en conciliacion-servidor/)
 *   candados/         algo ya público y cifrado de cada panel: el CRM comprueba con él una sesión abierta
 *   llaves.json       mapa cifrado de usuarios (el mismo que ya publica cada panel)
 * Si algo no cuadra termina con error, y queda publicada la versión anterior.
 */
const fs = require('fs');
const path = require('path');

const AURA = 'https://www.auramarketve.com/?equipo';
const ITALIANA = 'https://www.italianadefragancia.com';

function exigir(ok, mensaje) {
  if (!ok) throw new Error(mensaje);
}

async function traer(url) {
  const r = await fetch(url, { cache: 'no-store' });
  exigir(r.ok, 'HTTP ' + r.status + ' en ' + url);
  return r.text();
}

/** Lee el objeto JSON que sigue a `USR=`. Los valores son cadenas base64, sin llaves dentro. */
function leerUsuarios(js, marca) {
  const ini = js.lastIndexOf('USR={');
  exigir(ini >= 0, 'No encontré los usuarios de ' + marca);
  const usr = JSON.parse(js.slice(ini + 4, js.indexOf('}', ini) + 1));
  exigir(Object.keys(usr).length > 0, 'La lista de usuarios de ' + marca + ' está vacía');
  return usr;
}

/**
 * Los servidores de AURA e Italiana viven en Cloudflare desde el 21-dic-2026 (datos-servidor/).
 * Los paneles todavía traen la dirección de Google: aquí se cambia al salir, también en el marco interno de AURA.
 */
const DATOS = 'https://aurita-datos.bodydear633.workers.dev/api/';
// El asistente de voz de los paneles piensa con la IA de Cloudflare del CRM (orden de Juan Pablo, 22-dic-2026).
const CRM = 'https://aurita-crm.bodydear633.workers.dev';
const PUENTE = '<script>(' + function (base, crm) {
  // Las llaves reales de esta sesión, aunque «Ver como» disfrace lo que lee el panel.
  var G = Storage.prototype.getItem, P = Storage.prototype.setItem, Q = Storage.prototype.removeItem, red = window.fetch;
  function ls(k) { return G.call(localStorage, k); }
  function llaveCrm() {
    var k = ls('aurita_crm_llave'), u = ls('hub_usuario') || ls('aura_eq_u') || ls('ita_eq_u'), s = {};
    if (k) return Promise.resolve(k);
    if (ls('aura_eq_k')) s.aura = ls('aura_eq_k');
    if (ls('ita_eq_k')) s.italiana = ls('ita_eq_k');
    if (!u || !Object.keys(s).length) return Promise.reject(new Error('sin sesión'));
    return red.call(window, crm + '/api/entrar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ usuario: u, sesion: s }) })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('sin sesión')); })
      .then(function (j) { P.call(localStorage, 'aurita_crm_llave', j.llave); return j.llave; });
  }
  // El panel contestaba con una frase fija apenas oía «venta», «meta» o «cobrar». Ahora esa cuenta es un dato para la IA, que contesta lo que de verdad se preguntó.
  // Si el panel cambia y un trozo ya no está, no se toca nada: sigue contestando como antes.
  // Ficha del cliente: «Últimas notas» era solo texto. Cada nota lleva su botón para ver, imprimir o descargar la factura (pedido de Juan Pablo, 26-dic-2026).
  function notasConFactura(h) {
    var viejo = "'</span><em>'+(priv?'':M2(x[2]))+'</em></div>').join('')+'</div>')};", nuevo = "'</span><em>'+(priv?'':M2(x[2]))+'</em>'+(conGas()?'<button type=\"button\" class=\"sx-more\" style=\"width:auto;margin:0;height:44px;padding:0 14px;flex:none\" data-verfx=\"'+x[1]+'\">Ver factura</button>':'')+'</div>').join('')+'</div>')};";
    if (h.split(viejo).length !== 2) { console.warn('ficha: el panel cambió, las notas quedan sin botón'); return h; }
    return h.split(viejo).join(nuevo).replace("c.nums.slice(0,6).map(x=>'<div><span>'", "c.nums.slice(0,6).map(x=>'<div style=\"align-items:center;flex-wrap:wrap\"><span style=\"flex:1 1 auto\">'");
  }
  // «Vendido hoy» puede dar negativo cuando se devuelve una nota de otro día: abajo van lo facturado y lo devuelto (pedido de Juan Pablo, 28-dic-2026).
  function devueltoAparte(h) {
    var viejo = "' · menos '+M2(o.d)+' devuelto'", nuevo = "' · Facturado '+M2(o.v+o.d)+' · Devuelto '+M2(o.d)";
    if (h.split(viejo).length !== 2) { console.warn('vendido hoy: el panel cambió, se queda el texto de antes'); return h; }
    return h.split(viejo).join(nuevo);
  }
  // Las notas viejas NE y FIT de Italiana llegan con su código en «p»: se muestran con él y no abren la nota IT del mismo número (29-dic-2026).
  function codigoPropio(h) {
    var a = "SX.pref+'-'+n.n", b = 'docN(SX.pref,n.n)', c = "class=\"sx-ecn sx-ech\" data-verfx=\"'+n.n+'\"";
    if ([a, b, c].some(function (x) { return h.indexOf(x) < 0; })) { console.warn('estado de cuenta: el panel cambió, NE y FIT salen con el código de siempre'); return h; }
    return h.split(a).join("(n.p||SX.pref)+'-'+n.n").split(b).join('docN(n.p||SX.pref,n.n)').split(c).join("class=\"sx-ecn sx-ech\" '+(n.p?'disabled':'data-verfx=\"'+n.n+'\"')+'");
  }
  // Cada sección que se abría quedaba anotada en el historial del marco: al tocar «atrás» en el teléfono el marco volvía a su página vacía y el panel quedaba en blanco.
  // Aquí el panel cambia de sección sin anotarla; el historial lo lleva Somos Aurita (index.html) para toda la plataforma (29-dic-2026).
  function sinHistorial(h) {
    if (!/<head[^>]*>/.test(h)) return h;
    var s = '<script>Object.defineProperty(window,"__h",{configurable:true,set:function(v){v=String(v);location.replace(location.href.split("#")[0]+(v.charAt(0)==="#"?v:"#"+v))}});' +
      'addEventListener("click",function(e){var a=!e.defaultPrevented&&!e.ctrlKey&&!e.metaKey&&e.target.closest&&e.target.closest("a[href^=\\"#\\"]");if(a&&!a.target){e.preventDefault();window.__h=a.getAttribute("href")}})<\/script>';
    return h.replace(/location\.hash=(?!=)/g, 'window.__h=').replace(/<head[^>]*>/, function (x) { return x + s; });
  }
  // Textos: montos con coma en todas las pantallas y en los mensajes al cliente, el nombre bien escrito y «1 listo» en singular.
  function textos(h) {
    [["const m2=n=>'$'+(+n||0).toFixed(2);", "const m2=n=>'$'+(+n||0).toLocaleString('es-VE',{minimumFractionDigits:2,maximumFractionDigits:2});"],
      ["n=hmYo().split(' ')[0];", "n=({juanpablo:'Juan Pablo',mariaangela:'María Angela',raul:'Raúl',lucia:'Lucía',angeles:'Ángeles'})[hmYo().normalize('NFD').replace(/[^A-Za-z]/g,'').toLowerCase()]||hmYo().split(' ')[0];"],
      ["[cnt(['FACTURADO','TERMINADO']),'listos']", "[cnt(['FACTURADO','TERMINADO']),cnt(['FACTURADO','TERMINADO'])===1?'listo':'listos']"]
    ].forEach(function (p) { if (h.split(p[0]).length === 2) h = h.split(p[0]).join(p[1]); else if (/<head/.test(h)) console.warn('textos: el panel cambió', p[0]); });
    return h;
  }
  // La ficha del cliente deja a la vista de historia.js el cliente que se abrió: sus notas, lo anotado y si esa persona puede ver montos (29-dic-2026).
  function conHistoria(h) {
    var viejo = 'const ficha=k=>{const c=agrupar().find(x=>x.k===k);if(!c)return;';
    if (h.split(viejo).length !== 2) { if (/<head/.test(h)) console.warn('historia: el panel cambió, la ficha queda como antes'); return h; }
    return h.split(viejo).join(viejo + 'window.__ficha={c,priv:SINFX(),pref:SX.pref,acts:actsDe(k).map(a=>({ts:a.ts,t:a.t,x:a.x,q:(ACTS[a.t]||[a.t])[0]}))};');
  }
  window.__asis = function (h) {
    // Italiana ya no tiene el catálogo de la web vieja: el asistente usa el inventario en vivo y la lista de fragancias guardada junto al panel.
    // El inventario puede mostrar solo lo que se está acabando (el botón lo pone tema.js).
    h = h.split('(!INVS||p[3]>0)').join("(!INVS||p[3]>0)&&(!window.__poco||estado(p[3],p)[0]==='poco')");
    h = h.split('const hbCargar=async f=>{').join('window.__biblio=()=>hbCargar();const hbCargar=async f=>{');
    if (h.indexOf('cargarFragancias=') >= 0) h = h.split("await fetch(B+'/pages/fragancias')").join("await fetch('fragancias.html')")
      .split('pintarModo();cargarCatalogo();cargarFragancias();').join('pintarModo();cargarFragancias();')
      .split("' · cargando catálogo…'").join("' · con el inventario en vivo'+(FRGN?' y '+FRGN+' fragancias':'')");
    h = conHistoria(textos(sinHistorial(codigoPropio(devueltoAparte(notasConFactura(h))))));
    var hechos = function (q, R) {
      var l = [], v = {}, mete = function (t) { if (t && !v[t]) { v[t] = 1; l.push('- ' + t); } };
            ['cuanto vendi hoy', 'cuanto vendi ayer', 'cuanto vendi esta semana', 'cuanto vendi este mes', 'cuanto falta para la meta', 'a quien le escribo hoy', 'quien debe mas'].forEach(function (x) { try { var r = local(x); mete(r && r.t); } catch (e) {} });
      return (R ? '\n\nLO QUE ENCONTRÓ EL BUSCADOR POR PALABRAS SUELTAS (si no viene al caso, ignóralo y no lo menciones): ' + R.t : '') + '\n\nCUENTAS EXACTAS DEL PANEL AHORA MISMO (úsalas solo si la pregunta las necesita):\n' + l.join('\n') +
        '\n\nCÓMO CONTESTAS:\n- Contesta exactamente lo que se acaba de preguntar. Si piden un consejo, una idea, un mensaje o una explicación, da eso, no el total vendido ni la meta.' +
        '\n- No repitas una respuesta anterior de esta conversación. Si insisten o preguntan «¿y entonces?», avanza: da otro ángulo, un dato nuevo o el paso siguiente.' +
        '\n- Sé concreto: usa nombres y montos de los datos cuando ayuden a lo que se preguntó.' +
        '\n- Si te saludan o conversan, conversa. Si la pregunta no se entiende, pide que la aclaren.' +
        '\n- Las cifras, los clientes, los horarios y las promesas de despacho salen solo de lo que está arriba. Si no está, di que no lo tienes.';
    };
    var pares = [
      ["if(R){HXH.push({r:'ia',t:R.t,a:R.a,s:R.s});", "if(/^(hola|epa|hey|saludos|gracias|que tal|como estas|buen[oa]s)( (hola|que tal|como estas?|como te va|buen[oa]s|dias|tardes|noches|gracias|mi|amigo|pana|muchas))*$/.test(sinAc(q).replace(/[^a-z ]/g,' ').replace(/ +/g,' ').trim()))R=null;if(R&&(SUG.includes(q)||/foto|anaquel|estante/.test(sinAc(q)))){HXH.push({r:'ia',t:R.t,a:R.a,s:R.s});"],
      ["const sis=(typeof sisFull==='function'?sisFull():'')", "const sis=(typeof SIS==='string'?SIS.split('FORMATO:')[0]:'')"],
      ["PRODUCTOS QUE COINCIDEN CON LA PREGUNTA:\\n'+P:'')", "PRODUCTOS QUE COINCIDEN CON LA PREGUNTA:\\n'+P:'')+(" + hechos + ")(q,R)"],
      ["yo.s='Respuesta de la IA';", "yo.s='Respuesta de la IA';if(R)yo.a=R.a;"],
      ["catch(e){yo.t=e.message||'No pude responder.';pintarChat()}};", "catch(e){yo.t=R?R.t:e.message||'No pude responder.';if(R)yo.a=R.a;pintarChat()}};"]
    ];
    var falta = pares.filter(function (p) { return h.split(p[0]).length !== 2; });
    if (falta.length) { console.warn('asistente: el panel cambió', falta.map(function (p) { return p[0]; })); return h; }
    return pares.reduce(function (t, p) { return t.split(p[0]).join(p[1]); }, h);
  };
  // Recibe la pregunta tal como el panel se la mandaba a Gemini y devuelve la respuesta con la misma forma.
  function asistente(w, cuerpo) {
    var b = JSON.parse(cuerpo), texto = function (x) { return ((x && x.parts) || []).map(function (p) { return p.text || ''; }).join(''); };
    var pide = JSON.stringify({ sistema: texto(b.system_instruction), mensajes: (b.contents || []).map(function (c) { return { rol: c.role === 'model' ? 'ia' : 'yo', texto: texto(c) }; }) });
    function una(otra) {
      return llaveCrm().then(function (k) {
        return red.call(window, crm + '/api/asistente', { method: 'POST', headers: { authorization: 'Bearer ' + k, 'content-type': 'application/json' }, body: pide });
      }).then(function (r) {
        if (r.status === 401 && otra) { Q.call(localStorage, 'aurita_crm_llave'); return una(false); }
        return r.ok ? r.json() : Promise.reject(new Error('IA ' + r.status));
      });
    }
    return una(true).then(function (j) {
      return new w.Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: j.texto }] } }] }), { headers: { 'content-type': 'application/json' } });
    });
  }

  // «Ver como»: el panel cree que entró esa persona. Lo que guarde se queda en la memoria y nada de lo que cambia datos sale al servidor.
  var como = null, memoria = Object.create(null);
  try { como = JSON.parse(sessionStorage.getItem('hub_como')); } catch (e) {}
  if (!como || !como.u) como = null;
  var LEE = { datos: 1, panel: 1, factura: 1, estado: 1, reels: 1, reel: 1, vivo: 1, inv: 1, control: 1, ventas: 1, detalle: 1, ping: 1, cuota: 1, cliente: 1, prod: 1,
    tareas: ',', beast: ',todos,', uso: ',ver,', logi: ',ver,det,item,cli,fac,pts,mov,', desp: 'ver,det,img,seg,' };
  function freno(u, o) {
    var p = {};
    try { if (o && typeof o.body === 'string') p = JSON.parse(o.body); else new URL(u).searchParams.forEach(function (v, k) { p[k] = v; }); } catch (e) {}
    var l = Object.prototype.hasOwnProperty.call(LEE, p.a) ? LEE[p.a] : 0, op = String(p.op || '');
    if (l === 1 || (l && (op ? (',' + l).indexOf(',' + op + ',') >= 0 : l.charAt(0) === ','))) return null;
    return p.a === 'uso' ? { ok: true } : { ok: false, error: 'Estás viendo como ' + como.n + ': aquí no se cambia nada.' };
  }
  function disfrazar(w) {
    var S = w.Storage.prototype, g = S.getItem, s = S.setItem, r = S.removeItem, yo = { aura_eq_u: como.u, ita_eq_u: como.u, ita_eq_n: como.n, hub_usuario: como.u };
    S.getItem = function (k) {
      if (this !== w.localStorage) return g.call(this, k);
      k = String(k);
      return k in memoria ? memoria[k] : k in yo ? yo[k] : /_eq_kp?$/.test(k) ? g.call(this, k) : null;
    };
    S.setItem = function (k, v) { if (this !== w.localStorage) s.call(this, k, v); else if (!(String(k) in yo)) memoria[String(k)] = String(v); };
    S.removeItem = function (k) { if (this !== w.localStorage) r.call(this, k); else memoria[String(k)] = null; };
  }
  function poner(w) {
    try {
      if (!w || w.__datos || !w.fetch) return;
      var pedir = w.fetch;
      if (como) disfrazar(w);
      w.fetch = function (u, o) {
        // Si Cloudflare no contesta o se acabó su parte del día, la pregunta sigue a Gemini como antes.
        if (/generativelanguage\.googleapis\.com/.test(String((u && u.url) || u)) && o && typeof o.body === 'string' && o.body.indexOf('VOZ DEL PANEL') >= 0) {
          var args = arguments;
          return asistente(w, o.body).catch(function (e) { console.warn('asistente', e.message); return pedir.apply(w, args); }).then(function (r) {
            // Gemini saturado: un segundo intento antes de rendirse.
            return r.status !== 503 ? r : new Promise(function (ya) { setTimeout(ya, 1500); }).then(function () { return pedir.apply(w, args); });
          });
        }
        var m = /script\.google\.com\/macros\/s\/(AKfycbyIYV|AKfycbxA6yQ7)/.exec(String((u && u.url) || u)), no = m && como && freno(String(u), o);
        if (no) return Promise.resolve(new w.Response(JSON.stringify(no), { headers: { 'content-type': 'application/json' } }));
        return pedir.call(w, m ? base + (m[1] === 'AKfycbyIYV' ? 'aura' : 'italiana') + (String(u).split('?')[1] ? '?' + String(u).split('?')[1] : '') : u, o);
      };
      w.__datos = 1;
    } catch (e) {}
  }
  function marcos() { for (var i = 0; i < window.frames.length; i++) { try { poner(window.frames[i]); } catch (e) {} } }
  poner(window);
  ['appendChild', 'insertBefore'].forEach(function (f) {
    var v = Node.prototype[f];
    Node.prototype[f] = function (n) { var r = v.apply(this, arguments); if (n && n.tagName === 'IFRAME') poner(n.contentWindow); return r; };
  });
  new MutationObserver(marcos).observe(document, { childList: true, subtree: true });
  setInterval(marcos, 1000);
} + ')(' + JSON.stringify(DATOS) + ',' + JSON.stringify(CRM) + ')</script>';

function armarAura(html) {
  // Solo los fragmentos del panel (los que se activan con ?equipo), en su orden original.
  const partes = [];
  for (const m of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) {
    if (/^(\(function\(\)\{\s*)?if\(!?\/\[\?&\]equipo/.test(m[1].trim())) partes.push(m[1]);
  }
  exigir(partes.length >= 10, 'AURA: solo encontré ' + partes.length + ' fragmentos del panel');
  const login = partes.find((p) => p.includes('aura_eq_k') && p.includes('USR={'));
  exigir(login, 'AURA: no encontré el fragmento de acceso');
  const pagina =
    '<!doctype html><html lang="es"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="robots" content="noindex,nofollow"><title>AURA equipo</title>' + PUENTE + '</head><body>\n' +
    partes.map((p) => '<script>' + p.replace('function escribir(h){var d=f.contentDocument;', 'function escribir(h){h=window.__asis?window.__asis(h):h;var d=f.contentDocument;') + '</script>').join('\n') +
    '\n</body></html>';
  return { pagina, usuarios: leerUsuarios(login, 'AURA') };
}

function armarItaliana(html) {
  exigir(html.includes('ita_eq_k'), 'Italiana: no encontré el acceso del panel');
  exigir(/<head[^>]*>/.test(html), 'Italiana: no encontré la cabecera');
  const pagina = html
    .replace('document.open();document.write(h);document.close()', 'h=window.__asis?window.__asis(h):h;document.open();document.write(h);document.close()')
    .replace(/<head[^>]*>/, (x) => x + PUENTE)
    .replace(/<script id="wix-site-script"[\s\S]*?<\/script>/, '')
    .replace(/<script src="\/js\/limpia\.js"><\/script>/, '')
    .replace(/(["'])\/archivos\//g, '$1' + ITALIANA + '/archivos/');
  return { pagina, usuarios: leerUsuarios(html, 'Italiana') };
}

/** Si falta un candado el hub se publica igual; el CRM pedirá la clave en esa marca. */
async function candados(aura, italiana) {
  const c = {};
  const kpk = /var KPK="([^"]+)"/.exec(aura), url = /EURL="([^"]+)"/.exec(italiana);
  if (kpk) c.aura = kpk[1];
  if (url) c.italiana = await traer(new URL(url[1], ITALIANA).href).catch(() => '');
  for (const m of ['aura', 'italiana']) if (!c[m]) console.warn('::warning::Falta el candado de ' + m);
  return c;
}

function escribir(salida, aura, italiana, cerrados = {}) {
  const poner = (nombre, texto) => {
    const destino = path.join(salida, nombre);
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.writeFileSync(destino, texto);
  };
  poner('index.html', fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8').replace(/src="(tema\.js|guiones-italiana\.js|historia\.js|diruta\/partes\.js|(?:conciliacion|rutas|crm)\/acceso\.js)(?:\?v=\d+)?"/g, 'src="$1?v=' + Date.now() + '"'));
  poner('tema.js', fs.readFileSync(path.join(__dirname, 'tema.js'), 'utf8'));
  poner('guiones-italiana.js', fs.readFileSync(path.join(__dirname, 'guiones-italiana.js'), 'utf8'));
  poner('historia.js', fs.readFileSync(path.join(__dirname, 'historia.js'), 'utf8'));
  fs.cpSync(path.join(__dirname, 'img'), path.join(salida, 'img'), { recursive: true });
  fs.cpSync(path.join(__dirname, 'crm'), path.join(salida, 'crm'), { recursive: true });
  fs.copyFileSync(path.join(__dirname, 'manifest.json'), path.join(salida, 'manifest.json'));
  // Cada publicación cambia la dirección de los archivos del CRM, para que nadie se quede con una copia vieja.
  const crm = fs.readFileSync(path.join(__dirname, 'crm/index.html'), 'utf8');
  const version = String(Date.now()), programa = fs.readFileSync(path.join(__dirname, 'crm/crm.js'), 'utf8');
  exigir(programa.includes("'__VERSION__'"), 'crm.js perdió su versión');
  poner('crm/index.html', crm.replace(/(src|href)="((?:crm|acceso|audio|historia-tiktok)\.(?:js|css))"/g, '$1="$2?v=' + version + '"'));
  poner('crm/crm.js', programa.replace("'__VERSION__'", "'" + version + "'"));
  fs.cpSync(path.join(__dirname, 'conciliacion'), path.join(salida, 'conciliacion'), { recursive: true });
  const conc = fs.readFileSync(path.join(__dirname, 'conciliacion/index.html'), 'utf8');
  poner('conciliacion/index.html', conc.replace(/(src|href)="((?:conciliacion|acceso|cuadrar|pegar)\.(?:js|css))(?:\?v=\d+)?"/g, '$1="$2?v=' + Date.now() + '"'));
  fs.cpSync(path.join(__dirname, 'rutas'), path.join(salida, 'rutas'), { recursive: true });
  fs.cpSync(path.join(__dirname, 'diruta'), path.join(salida, 'diruta'), { recursive: true });
  for (const f of ['diruta/index.html', 'diruta/repartidor/index.html', 'diruta/seguir/index.html']) poner(f, fs.readFileSync(path.join(__dirname, f), 'utf8').replace(/(src|href)="((?:\.\.\/)?(?:conciliacion\/)?(?:diruta|acceso|partes|crm|repartidor|seguir)\.(?:js|css))"/g, '$1="$2?v=' + Date.now() + '"'));
  fs.cpSync(path.join(__dirname, 'visitas'), path.join(salida, 'visitas'), { recursive: true });
  for (const f of ['index.html', 'oficina.js']) poner('oficina/' + f, fs.readFileSync(path.join(__dirname, 'oficina', f), 'utf8').replace(/(src)="((?:\.\.\/crm\/acceso|oficina)\.js)"/g, '$1="$2?v=' + version + '"'));
  fs.cpSync(path.join(__dirname, 'informes'), path.join(salida, 'informes'), { recursive: true });
  const rutas = fs.readFileSync(path.join(__dirname, 'rutas/index.html'), 'utf8');
  poner('rutas/index.html', rutas.replace(/(src|href)="((?:\.\.\/conciliacion\/)?(?:rutas|acceso|cruce)\.(?:js|css))(?:\?v=\d+)?"/g, '$1="$2?v=' + Date.now() + '"'));
  poner('aura/index.html', aura.pagina);
  poner('italiana/index.html', italiana.pagina);
  for (const m in cerrados) if (cerrados[m]) poner('candados/' + m + '.bin', Buffer.from(cerrados[m].trim(), 'base64'));
  poner('llaves.json', JSON.stringify({ aura: aura.usuarios, italiana: italiana.usuarios }));
}

async function principal(salida) {
  const marca = Date.now();
  const [a, i] = await Promise.all([
    traer(AURA + '&v=' + marca),
    traer(ITALIANA + '/equipo-panel.html?v=' + marca),
  ]);
  const aura = armarAura(a);
  const italiana = armarItaliana(i);
  // El asistente de Italiana lee la lista de fragancias de la web; desde el hub el navegador no puede pedirla, así que va guardada aquí.
  const frg = /<script[^>]*id="frg-datos"[^>]*>[\s\S]*?<\/script>/.exec(await traer(ITALIANA + '/fragancias.html').catch(() => ''));
  if (!frg) console.warn('::warning::Italiana: sin lista de fragancias');
  escribir(salida, aura, italiana, await candados(a, i));
  if (frg) fs.writeFileSync(path.join(salida, 'italiana/fragancias.html'), frg[0]);
  console.log(
    'Hub armado: AURA ' + Object.keys(aura.usuarios).length +
    ' usuarios, Italiana ' + Object.keys(italiana.usuarios).length + ' usuarios'
  );
}

module.exports = { armarAura, armarItaliana, escribir, traer, AURA, ITALIANA };

if (require.main === module) {
  principal(process.argv[2] || 'publico').catch((e) => {
    console.error('NO se armó el hub: ' + e.message);
    process.exit(1);
  });
}
