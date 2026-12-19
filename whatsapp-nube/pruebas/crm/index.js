// CRM de mentira para las pruebas: reconoce a un administrador y a alguien que no lo es.
export default {
  fetch(req) {
    const l = req.headers.get('authorization') || '';
    if (new URL(req.url).pathname !== '/api/yo' || !/(jef|otro)/.test(l)) return Response.json({ error: 'no' }, { status: 401 });
    return Response.json({ admin: l.includes('jef'), usuario: l.slice(7, 12) });
  },
};
