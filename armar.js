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
const { execFileSync } = require('child_process');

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
const PUENTE = '<script>(' + function (base) {
  function poner(w) {
    try {
      if (!w || w.__datos || !w.fetch) return;
      var pedir = w.fetch;
      w.fetch = function (u, o) {
        var m = /script\.google\.com\/macros\/s\/(AKfycbyIYV|AKfycbxA6yQ7)/.exec(String((u && u.url) || u));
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
} + ')(' + JSON.stringify(DATOS) + ')</script>';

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
    partes.map((p) => '<script>' + p + '</script>').join('\n') +
    '\n</body></html>';
  return { pagina, usuarios: leerUsuarios(login, 'AURA') };
}

function armarItaliana(html) {
  exigir(html.includes('ita_eq_k'), 'Italiana: no encontré el acceso del panel');
  exigir(/<head[^>]*>/.test(html), 'Italiana: no encontré la cabecera');
  const pagina = html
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

/** El conector se descarga comprimido. Sin «zip» (en Windows) se publica lo demás. */
function empacar(carpeta, destino) {
  fs.rmSync(destino, { force: true });
  try { execFileSync('zip', ['-q', '-r', destino, '.'], { cwd: carpeta }); }
  catch (e) { exigir(!process.env.CI, 'No pude comprimir el conector: ' + e.message); console.warn('Sin «zip»: falta conector.zip'); }
}

function escribir(salida, aura, italiana, cerrados = {}) {
  const poner = (nombre, texto) => {
    const destino = path.join(salida, nombre);
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.writeFileSync(destino, texto);
  };
  poner('index.html', fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8'));
  poner('tema.js', fs.readFileSync(path.join(__dirname, 'tema.js'), 'utf8'));
  fs.cpSync(path.join(__dirname, 'img'), path.join(salida, 'img'), { recursive: true });
  fs.cpSync(path.join(__dirname, 'crm'), path.join(salida, 'crm'), { recursive: true });
  // Cada publicación cambia la dirección de los archivos del CRM, para que nadie se quede con una copia vieja.
  const crm = fs.readFileSync(path.join(__dirname, 'crm/index.html'), 'utf8');
  poner('crm/index.html', crm.replace(/(src|href)="((?:crm|acceso)\.(?:js|css))"/g, '$1="$2?v=' + Date.now() + '"'));
  fs.cpSync(path.join(__dirname, 'conciliacion'), path.join(salida, 'conciliacion'), { recursive: true });
  fs.rmSync(path.join(salida, 'conciliacion/conector'), { recursive: true, force: true });
  const conc = fs.readFileSync(path.join(__dirname, 'conciliacion/index.html'), 'utf8');
  poner('conciliacion/index.html', conc.replace(/(src|href)="((?:conciliacion|acceso|qr)\.(?:js|css))"/g, '$1="$2?v=' + Date.now() + '"'));
  empacar(path.join(__dirname, 'conciliacion/conector'), path.resolve(salida, 'conciliacion/conector.zip'));
  fs.cpSync(path.join(__dirname, 'rutas'), path.join(salida, 'rutas'), { recursive: true });
  const rutas = fs.readFileSync(path.join(__dirname, 'rutas/index.html'), 'utf8');
  poner('rutas/index.html', rutas.replace(/(src|href)="((?:rutas|acceso|cruce)\.(?:js|css))"/g, '$1="$2?v=' + Date.now() + '"'));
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
  escribir(salida, aura, italiana, await candados(a, i));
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
