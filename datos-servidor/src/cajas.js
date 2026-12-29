// Traslados entre cajas de POS Gold para Conciliación. Solo lee, con la misma entrada a la API que ya usa el lector de recibos.
const BASE = 'https://comercializadoracc.goldpos.com.co/apiGold/', CONC = 'https://aurita-conciliacion.bodydear633.workers.dev/api/lecturas';
const dia = (n) => new Date(Date.now() - 4 * 36e5 - n * 864e5).toISOString().slice(0, 10);

export async function cajas(g, conc, buscar = fetch) {
  const jwt = g.CacheService.getScriptCache().get('jwt'), p = g.PropertiesService.getScriptProperties();
  if (!jwt || !conc || Date.now() - Number(p.getProperty('CAJAS_VISTO') || 0) < 6e5) return;
  p.setProperty('CAJAS_VISTO', String(Date.now()));
  const indice = (t) => `FacturaApi/GetIndexData?tipodocumentoid=${t}&fechainicial=${dia(3)}&fechafinal=${dia(0)}&terceroid=null&tercero_descrip=null&numero=null&vendedorid=null`;
  const lista = [indice(137), indice(138), `FacturaApi/GetFacturaSaldo?tipodocumentoid=137&fechaini=${dia(3)}&fechafin=${dia(0)}&terceroid=null&vendedorid=null&numero=null`,
    ...['GetFormatoFacturaRecibo', 'GetFormatoFactura', 'GetFormatoAlternoFactura'].flatMap((f) => [254, 99999].map((n) => `FacturaFormatoApi/${f}?empresaid=1&tipodocumentoid=137&numero=${n}`)),
    'TipoDocumentoApi/GetTipoDocumento', 'EdadesApi/ConceptosGet'];
  const lecturas = await Promise.all(lista.map(async (consulta) => {
    try { const r = await buscar(BASE + consulta, { headers: { authorization: 'Bearer ' + jwt }, signal: AbortSignal.timeout(20000) }); return { consulta, estado: r.status, respuesta: (await r.text()).slice(0, 4000) }; } catch (e) { return { consulta, estado: 0, respuesta: String(e) }; }
  }));
  const r = await conc.fetch(CONC, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + p.getProperty('CONC_LLAVE') }, body: JSON.stringify({ lecturas }) });
  if (!r.ok) throw new Error('Conciliación respondió ' + r.status);
}
