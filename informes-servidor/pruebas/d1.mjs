// La base de Cloudflare, de mentira, para probar sin internet.
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
export function base(carpeta, hasta = 'z') {
  const d = new DatabaseSync(':memory:');
  for (const f of readdirSync(carpeta).sort()) if (f < hasta) d.exec(readFileSync(new URL(f, carpeta), 'utf8'));
  const pre = (q, v = []) => ({ bind: (...a) => pre(q, a), all: async () => ({ results: d.prepare(q).all(...v) }), first: async () => d.prepare(q).get(...v) ?? null, run: async () => { d.prepare(q).run(...v); return {}; } });
  return { d, prepare: pre, batch: (l) => Promise.all(l.map((x) => x.all())) };
}
