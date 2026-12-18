/**
 * Arma el hub a partir de los paneles EN VIVO (no guarda copias en el repositorio).
 *   node armar.js <carpeta de salida>
 * Genera:
 *   index.html        portada: un solo inicio de sesión y selector de marca
 *   aura/index.html   panel de AURA, sin la tienda alrededor
 *   italiana/index.html  panel de Italiana
 *   crm/              pantalla del CRM (su servidor está en crm-servidor/)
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
    '<meta name="robots" content="noindex,nofollow"><title>AURA equipo</title></head><body>\n' +
    partes.map((p) => '<script>' + p + '</script>').join('\n') +
    '\n</body></html>';
  return { pagina, usuarios: leerUsuarios(login, 'AURA') };
}

function armarItaliana(html) {
  exigir(html.includes('ita_eq_k'), 'Italiana: no encontré el acceso del panel');
  const pagina = html
    .replace(/<script id="wix-site-script"[\s\S]*?<\/script>/, '')
    .replace(/<script src="\/js\/limpia\.js"><\/script>/, '')
    .replace(/(["'])\/archivos\//g, '$1' + ITALIANA + '/archivos/');
  return { pagina, usuarios: leerUsuarios(html, 'Italiana') };
}

function escribir(salida, aura, italiana) {
  const poner = (nombre, texto) => {
    const destino = path.join(salida, nombre);
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.writeFileSync(destino, texto);
  };
  poner('index.html', fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8'));
  poner('tema.js', fs.readFileSync(path.join(__dirname, 'tema.js'), 'utf8'));
  fs.cpSync(path.join(__dirname, 'img'), path.join(salida, 'img'), { recursive: true });
  fs.cpSync(path.join(__dirname, 'crm'), path.join(salida, 'crm'), { recursive: true });
  poner('aura/index.html', aura.pagina);
  poner('italiana/index.html', italiana.pagina);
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
  escribir(salida, aura, italiana);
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
