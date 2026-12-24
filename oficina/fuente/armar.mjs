// node oficina/fuente/armar.mjs -> junta todo en oficina/oficina.js (Three.js incluido). Necesita three y esbuild en esta computadora.
import { execFileSync } from 'node:child_process'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const aqui = path.dirname(fileURLToPath(import.meta.url)), r = path.join(aqui, '../../..');
execFileSync(process.env.ESBUILD || path.join(r, 'artcraft-es/frontend/node_modules/@esbuild/win32-x64/esbuild.exe'), [path.join(aqui, 'oficina.js'), '--bundle', '--minify', '--format=esm', '--target=es2020', '--charset=utf8', '--log-level=warning', '--outfile=' + path.join(aqui, '../oficina.js')], { env: { ...process.env, NODE_PATH: process.env.NODE_PATH || path.join(r, 'escuela/demo_3d_diorama/node_modules') }, stdio: 'inherit' });
