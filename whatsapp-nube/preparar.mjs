// Cloudflare no deja compilar WebAssembly mientras corre: hay que entregárselo ya compilado.
// Copia el núcleo oficial de Baileys cambiando solo cómo se carga. Si una versión nueva cambia esa parte, se detiene.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';

const de = new URL('node_modules/baileys-core/dist/', import.meta.url), a = new URL('src/generado/', import.meta.url);
let s = readFileSync(new URL('index.js', de), 'utf8').replaceAll('\r\n', '\n');
const cambiar = (viejo, nuevo) => {
  if (s.split(viejo).length !== 2) throw new Error('baileys-core cambió: revisar preparar.mjs (' + viejo.slice(0, 50) + ')');
  s = s.replace(viejo, () => nuevo);
};
cambiar('import { readFileSync } from "node:fs";', 'import nucleo from "./nucleo.wasm";');
cambiar('return readFileSync(location);', 'return nucleo;');
cambiar(/var wasmLocations = \{[\s\S]*?\n\};/.exec(s)[0], 'var wasmLocations = {};');
cambiar('var __wasmSimdActive = initializeWasm(resolveWasm);', 'initSync({ module: nucleo });\nvar __wasmSimdActive = true;');
mkdirSync(a, { recursive: true });
writeFileSync(new URL('nucleo.js', a), s);
copyFileSync(new URL('wasm/simd.wasm', de), new URL('nucleo.wasm', a));
console.log('Núcleo listo.');
