// Lo que el código usaba de Google Apps Script, hecho sobre un Durable Object.
// Propiedades y caché viven en su SQLite, que responde al instante; solo esperan las consultas por internet y los candados.
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';

const firmados = (b) => Array.from(new Int8Array(b.buffer, b.byteOffset, b.length));
const buf = (x) => typeof x === 'string' ? Buffer.from(x, 'utf8') : x instanceof Blob_ ? x.b : ArrayBuffer.isView(x) ? Buffer.from(x.buffer, x.byteOffset, x.byteLength) : Buffer.from(Int8Array.from(x).buffer);
const texto = (v) => v === null || v === undefined ? String(v) : String(v);

class Blob_ {
  constructor(b, tipo, nombre) { this.b = buf(b); this.tipo = tipo; this.nombre = nombre; }
  getBytes() { return new Int8Array(this.b.buffer, this.b.byteOffset, this.b.length); }
  getDataAsString() { return this.b.toString('utf8'); }
}

const DOS = (n) => String(n).padStart(2, '0');
export function formatDate(fecha, zona, patron) {
  // Venezuela está siempre en UTC−4.
  const d = new Date(+fecha - (zona === 'America/Caracas' ? 4 * 3600000 : 0)), H = d.getUTCHours();
  const v = { yyyy: d.getUTCFullYear(), MM: DOS(d.getUTCMonth() + 1), dd: DOS(d.getUTCDate()), HH: DOS(H), H, hh: DOS(H % 12 || 12), h: H % 12 || 12, mm: DOS(d.getUTCMinutes()), m: d.getUTCMinutes(), ss: DOS(d.getUTCSeconds()), a: H < 12 ? 'AM' : 'PM' };
  return patron.replace(/yyyy|[a-zA-Z]+/g, (x) => { if (!(x in v)) throw new Error('Fecha: no conozco «' + x + '»'); return v[x]; });
}

const Utilities = {
  formatDate, getUuid: () => randomUUID(),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  base64Encode: (x) => buf(x).toString('base64'),
  base64Decode: (s) => { const b = Buffer.from(s, 'base64'); return new Int8Array(b.buffer, b.byteOffset, b.length); },
  newBlob: (b, t, n) => new Blob_(b, t, n),
  gzip: (b) => new Blob_(gzipSync(b.b)), ungzip: (b) => new Blob_(gunzipSync(b.b)),
  DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
  computeDigest: (a, s) => firmados(createHash(a).update(buf(s)).digest()),
  computeHmacSha256Signature: (v, k) => firmados(createHmac('sha256', buf(k)).update(buf(v)).digest()),
};

function respuesta(estado, cuerpo) {
  return { getResponseCode: () => estado, getContentText: () => cuerpo.toString('utf8'), getContent: () => cuerpo };
}
export function internet(especiales = {}) {
  async function pedir(url, o = {}) {
    const headers = { ...o.headers }, c = { method: (o.method || 'get').toUpperCase(), headers, signal: AbortSignal.timeout(60000) };
    if (o.payload !== undefined && c.method !== 'GET') {
      c.body = typeof o.payload === 'string' ? o.payload : new URLSearchParams(o.payload).toString();
      headers['Content-Type'] = o.contentType || headers['Content-Type'] || 'application/x-www-form-urlencoded';
    }
    const casa = new URL(url).host, r = await (especiales[casa] || fetch)(url, c), b = Buffer.from(await r.arrayBuffer());
    if (r.status >= 400 && !o.muteHttpExceptions) throw new Error('La consulta a ' + casa + ' devolvió ' + r.status);
    return respuesta(r.status, b);
  }
  return {
    fetch: pedir,
    // De 12 en 12: POS Gold no recibe un golpe de consultas.
    async fetchAll(L) {
      const R = new Array(L.length); let i = 0;
      await Promise.all(Array.from({ length: Math.min(12, L.length) }, async () => { while (i < L.length) { const n = i++; R[n] = await pedir(L[n].url, L[n]); } }));
      return R;
    },
  };
}

/** Un candado por marca. Google lo soltaba al terminar; aquí vence a los 3 minutos por si algo queda colgado. */
function candados() {
  let dueno = null, hasta = 0;
  return () => {
    const yo = {};
    const tryLock = async (ms) => {
      const fin = Date.now() + ms;
      while (dueno && dueno !== yo && Date.now() < hasta) { if (Date.now() >= fin) return false; await Utilities.sleep(60); }
      dueno = yo; hasta = Date.now() + 180000; return true;
    };
    return { tryLock, waitLock: async (ms) => { if (!await tryLock(ms)) throw new Error('Candado ocupado'); }, hasLock: () => dueno === yo, releaseLock: () => { if (dueno === yo) dueno = null; } };
  };
}

export function google(sql, { secretos = {}, especiales } = {}) {
  sql.exec('CREATE TABLE IF NOT EXISTS props (sitio TEXT, k TEXT, v TEXT, PRIMARY KEY (sitio, k)) WITHOUT ROWID');
  sql.exec('CREATE TABLE IF NOT EXISTS cache (k TEXT PRIMARY KEY, v TEXT, vence INTEGER) WITHOUT ROWID');
  sql.exec('CREATE TABLE IF NOT EXISTS fotos (id TEXT PRIMARY KEY, nombre TEXT, v BLOB, creado INTEGER)');
  sql.exec('CREATE TABLE IF NOT EXISTS hoja (n INTEGER PRIMARY KEY AUTOINCREMENT, fila TEXT)');
  const uno = (q, ...a) => sql.exec(q, ...a).toArray()[0];

  const propiedades = (sitio) => {
    const P = {
      getProperty: (k) => k in secretos ? secretos[k] || null : uno('SELECT v FROM props WHERE sitio=? AND k=?', sitio, k)?.v ?? null,
      setProperty: (k, v) => { sql.exec('INSERT INTO props VALUES (?1,?2,?3) ON CONFLICT DO UPDATE SET v=?3', sitio, k, texto(v)); return P; },
      setProperties: (o) => { for (const k in o) P.setProperty(k, o[k]); return P; },
      deleteProperty: (k) => { sql.exec('DELETE FROM props WHERE sitio=? AND k=?', sitio, k); return P; },
      getProperties: () => Object.fromEntries(sql.exec('SELECT k, v FROM props WHERE sitio=?', sitio).toArray().map((x) => [x.k, x.v])),
    };
    return P;
  };
  const script = propiedades('script'), user = propiedades('user');
  const cache = {
    get: (k) => uno('SELECT v FROM cache WHERE k=? AND vence>?', k, Date.now())?.v ?? null,
    getAll: (ks) => { const o = {}; for (const k of ks) { const v = cache.get(k); if (v !== null) o[k] = v; } return o; },
    put: (k, v, s = 600) => { sql.exec('INSERT INTO cache VALUES (?1,?2,?3) ON CONFLICT DO UPDATE SET v=?2, vence=?3', k, texto(v), Date.now() + s * 1000); },
    putAll: (o, s) => { for (const k in o) cache.put(k, o[k], s); },
    remove: (k) => { sql.exec('DELETE FROM cache WHERE k=?', k); },
    removeAll: (ks) => ks.forEach(cache.remove),
  };
  const nuevo = candados(), nuevoU = candados();

  // Fotos de entregas y registro de despachos: antes iban a Drive y a una hoja.
  const archivo = (id) => ({ getId: () => id, moveTo() {}, getBlob: () => { const f = uno('SELECT v FROM fotos WHERE id=?', id); if (!f) throw new Error('No encuentro esa foto.'); return new Blob_(Buffer.from(f.v)); } });
  const carpeta = {
    getId: () => 'fotos', getUrl: () => '', isTrashed: () => false, createFolder: () => carpeta, getFoldersByName: () => ({ hasNext: () => true, next: () => carpeta }),
    createFile: (b) => { const id = randomUUID(); sql.exec('INSERT INTO fotos VALUES (?,?,?,?)', id, b.nombre || '', new Uint8Array(b.b).buffer, Date.now()); return archivo(id); },
  };
  const hoja = { appendRow: (f) => { sql.exec('INSERT INTO hoja (fila) VALUES (?)', JSON.stringify(f)); return hoja; }, setFrozenRows() {} };
  const libro = { getId: () => 'hoja', getSheets: () => [hoja] };

  return {
    Utilities, UrlFetchApp: internet(especiales),
    PropertiesService: { getScriptProperties: () => script, getUserProperties: () => user },
    CacheService: { getScriptCache: () => cache }, LockService: { getScriptLock: nuevo, getUserLock: nuevoU },
    DriveApp: { getFolderById: () => carpeta, createFolder: () => carpeta, getFileById: archivo },
    SpreadsheetApp: { openById: () => libro, create: () => libro },
    limpiar: () => sql.exec('DELETE FROM cache WHERE vence<?', Date.now()),
  };
}
