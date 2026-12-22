// Lo que la IA del CRM puede saber de cada marca: qué hay y cuánto cuesta. Sale de la copia que ya guarda el panel: no le pregunta nada nuevo a POS Gold.
const WIX = 'https://www.wixapis.com', TIENDA_AURA = '3339ac94-e519-4466-8168-277f104117c3', MEDIA_HORA = 1800000;

function copia(g) {
  const c = g.CacheService.getScriptCache(), U = g.Utilities;
  const abrir = (s) => JSON.parse(U.ungzip(U.newBlob(U.base64Decode(s))).getDataAsString('UTF-8'));
  const z = c.get('inv');
  if (z) return abrir(z);
  const n = Number(c.get('d_n') || 0), l = [];
  for (let i = 0; i < n; i++) l.push(c.get('d' + i));
  return n && l.every((x) => x != null) ? abrir(l.join('')).inv : null;
}

/** Nombres y precios de la tienda de AURA: son los que ve el cliente. */
async function tienda(g, pedir) {
  const c = g.CacheService.getScriptCache(), v = JSON.parse(c.get('ia_web') || 'null');
  if (v && Date.now() - v.t < MEDIA_HORA) return v.l;
  try {
    const manda = async (ruta, b, h = {}) => {
      const r = await pedir(WIX + ruta, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(b), signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error('la tienda contestó ' + r.status);
      return r.json();
    };
    const { access_token } = await manda('/oauth2/token', { clientId: TIENDA_AURA, grantType: 'anonymous' }), l = [];
    for (let cursor, i = 0; i < 12; i++) {
      const r = await manda('/stores/v3/products/query', { fields: ['CURRENCY'], query: { cursorPaging: cursor ? { limit: 100, cursor } : { limit: 100 } } }, { authorization: access_token });
      for (const p of r.products || []) if (p.visible !== false) l.push([p.name, Number(p.actualPriceRange?.minValue?.amount) || 0, p.inventory?.availabilityStatus !== 'OUT_OF_STOCK']);
      cursor = r.pagingMetadata?.cursors?.next;
      if (!cursor) break;
    }
    if (!l.length) throw new Error('la tienda vino vacía');
    c.put('ia_web', JSON.stringify({ t: Date.now(), l }), 21600);
    return l;
  } catch (e) { console.warn('tienda de AURA:', String(e)); return v ? v.l : []; }
}

/** [nombre, línea, existencia en las tres bodegas] */
export const existencias = (g) => (copia(g)?.productos || []).map((x) => [x[1], x[2], x.slice(3, 6).reduce((a, b) => a + Math.max(0, Number(b) || 0), 0)]);

/** productos: [nombre, línea, existencia, precios]. En AURA los precios de POS Gold son internos: no salen de aquí. */
export async function catalogo(marca, g, pedir = fetch) {
  const inv = copia(g);
  const productos = (inv?.productos || []).map((x) => [x[1], x[2], x.slice(3, 6).reduce((a, b) => a + Math.max(0, Number(b) || 0), 0), marca === 'italiana' ? x.slice(6, 9).map((n) => Number(n) || 0) : []]);
  return { actualizado: inv?.actualizado || '', productos, tienda: marca === 'aura' ? await tienda(g, pedir) : [] };
}
