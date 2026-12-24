// Oficina 3D: los GangaBeast de una marca, para cualquiera del equipo que tenga su llave.
// El porcentaje de la meta va solo con lo propio; el de todos lo ven Juan Pablo, Miller y Misael. Nunca salen montos.
const JEFES = ['juanpablo', 'miller', 'misael'];
const GENTE = { aura: ['raul', 'reyner', 'leonel', 'mariaangela', 'thomas'], italiana: ['luis', 'lucia', 'yerson', 'gabriel', 'angeles'] };
const AMBAS = ['luis', 'lucia'];
const limpio = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** `manejar` es la entrada de siempre de la marca: ella misma comprueba la llave. */
export async function oficina(marca, p, manejar) {
  const yo = limpio(p.u), r = await manejar({ t: p.t, a: 'beast', u: 'juanpablo', op: 'todos' });
  if (!r.ok) return r;
  if (![...JEFES, ...GENTE[marca], ...AMBAS].includes(yo)) return { ok: false, error: 'Sin acceso' };
  return { ok: true, todos: r.todos.filter((t) => JEFES.includes(t.u) || GENTE[marca].includes(t.u) || t.u === yo).map((t) => {
    const M = t.b ? t.b.meta : t.m, o = { u: t.u, tiene: !!t.b };
    if (t.b) Object.assign(o, { n: t.b.n, m: t.b.m, ev: t.b.ev, w: t.b.w });
    if (M && (t.u === yo || JEFES.includes(yo))) o.pct = M.pct;
    return o;
  }) };
}
