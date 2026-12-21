// Servidor de datos de Somos Aurita: reemplazo del de Google Apps Script.
// Primer paso: comprobar que POS Gold contesta desde Cloudflare. Sin llave, así que no devuelve datos.
const BASE = 'https://comercializadoracc.goldpos.com.co';
const RUTAS = ['/apiGold/FacturaFormatoApi/GetFormatoFacturaRecibo?empresaid=1&tipodocumentoid=117&numero=1', '/apiGold/ProductoApi/GetProduct_V6?empresaid=1&pagina=1&items_x_pagina=1'];

export default {
  async fetch(req) {
    if (new URL(req.url).pathname !== '/api/salud') return new Response('No existe', { status: 404 });
    const r = await Promise.all(RUTAS.map(async (x) => {
      const t = Date.now();
      try {
        const q = await fetch(BASE + x), c = await q.text();
        return { estado: q.status, tipo: q.headers.get('content-type'), servidor: q.headers.get('server'), ms: Date.now() - t, inicio: c.slice(0, 160) };
      } catch (e) { return { error: String(e), ms: Date.now() - t }; }
    }));
    return Response.json({ posgold: r, desde: req.cf?.colo });
  },
};
