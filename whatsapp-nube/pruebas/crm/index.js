// CRM de mentira para las pruebas: reconoce a un administrador y a alguien que no lo es.
export default {
  fetch(req, env) {
    // Para la prueba, /puente deja hablar con la puerta interna que en la nube solo tiene el CRM.
    const u = new URL(req.url);
    if (u.pathname.startsWith('/puente/')) return env.WHATSAPP.fetch(new Request('https://whatsapp' + u.pathname.slice(7), req));
    if (u.hostname !== 'crm') return env.PUBLICO.fetch(req); // lo que vería cualquiera desde internet
    const l = req.headers.get('authorization') || '';
    if (u.pathname !== '/api/yo' || !/(jef|otro)/.test(l)) return Response.json({ error: 'no' }, { status: 401 });
    return Response.json({ admin: l.includes('jef'), usuario: l.slice(7, 12) });
  },
};
