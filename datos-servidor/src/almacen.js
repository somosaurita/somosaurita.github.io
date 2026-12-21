// GangaBeast: almacén único de las dos marcas (antes, la biblioteca «GangaBeast - almacen» de Google).
// UNA sola copia de cada mascota. Cada función corre de corrido, sin esperas: nadie se mete en el medio.
export default function almacen(P, C) {
  const lee = (k, x) => { const v = P.getProperty(k); return v ? JSON.parse(v) : x; };
  const sube = () => { const n = String(Math.max(Date.now(), (+P.getProperty('rv') || 0) + 1)); P.setProperty('rv', n); C.put('rv', n, 21600); };
  return {
    todo: () => P.getProperties(),
    /** Guarda solo si nadie la cambió mientras tanto (r = versión). Devuelve la versión nueva, o 0 si hay que volver a leer. */
    guardar(u, json, r) {
      const k = 'gb_' + u, s = JSON.parse(json);
      if ((lee(k, {}).r || 0) !== (r || 0)) return 0;
      s.r = (r || 0) + 1; P.setProperty(k, JSON.stringify(s)); C.put('r_' + u, String(s.r), 21600); return s.r;
    },
    /** 1 si quedó suya, 0 si esa persona ya tenía mascota, -1 si otro la eligió primero. */
    nacer(u, json) {
      const T = P.getProperties(), s = JSON.parse(json);
      if (T['gb_' + u]) return 0;
      if (Object.keys(T).some((k) => k.startsWith('gb_') && JSON.parse(T[k]).m === s.m)) return -1;
      s.r = 1; P.setProperty('gb_' + u, JSON.stringify(s)); C.put('r_' + u, '1', 21600); sube(); return 1;
    },
    meta(u, mes, v) { const M = lee('metas', {}); M[u] = M[u] || {}; M[u][mes] = v; P.setProperty('metas', JSON.stringify(M)); sube(); },
    /** Ventas por mes y asesor de una empresa: reemplaza solo los meses que llegan. */
    ventas(marca, V, desde) {
      const k = 'v_' + marca, o = lee(k, { V: {}, desde: '' }), a = JSON.stringify([o.V, o.desde]);
      Object.keys(V).forEach((m) => { o.V[m] = V[m]; }); if (desde) o.desde = desde;
      Object.keys(o.V).sort().slice(0, -14).forEach((m) => { delete o.V[m]; });
      const cambio = JSON.stringify([o.V, o.desde]) !== a;
      if (!cambio && Date.now() - (o.t || 0) < 216e5) return;
      o.t = Date.now(); P.setProperty(k, JSON.stringify(o)); if (cambio) sube();
    },
    tareas(marca, L) { const k = 't_' + marca, v = JSON.stringify(L); if (P.getProperty(k) !== v) { P.setProperty(k, v); sube(); } },
    rev(u) {
      let r = C.get('r_' + u), v = C.get('rv');
      if (r == null) { r = String(lee('gb_' + u, {}).r || 0); C.put('r_' + u, r, 21600); }
      if (v == null) { v = P.getProperty('rv') || '0'; C.put('rv', v, 21600); }
      return r + '.' + v;
    },
  };
}
