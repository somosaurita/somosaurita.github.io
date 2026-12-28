// Convierte una copia de seguridad (el archivo que se baja en Ajustes) en órdenes para volver a llenar la base.
// Uso: node restaurar.mjs copia.json > restaurar.sql   y luego   wrangler d1 execute aurita-conciliacion --remote --file restaurar.sql
// Borra lo que haya en esas tablas y pone lo de la copia. No toca personas, claves ni sesiones.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const valor = (v) => (v === null ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replaceAll("'", "''")}'`);
export function ordenes({ tablas }) {
  // Las cajas van primero: otras tablas dependen de ellas.
  const nombres = Object.keys(tablas).sort((a, b) => (b === 'cajas') - (a === 'cajas'));
  return [...nombres.toReversed().map((t) => `DELETE FROM "${t}";`),
    ...nombres.flatMap((t) => tablas[t].map((f) => `INSERT INTO "${t}" (${Object.keys(f).map((k) => `"${k}"`)}) VALUES (${Object.values(f).map(valor)});`))].join('\n');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.stdout.write(ordenes(JSON.parse(readFileSync(process.argv[2], 'utf8'))) + '\n');
