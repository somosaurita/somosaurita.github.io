const TE = new TextEncoder();
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
export const u8 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export const sha256 = async (t) => hex(await crypto.subtle.digest('SHA-256', TE.encode(t)));
export const aleatoria = () => hex(crypto.getRandomValues(new Uint8Array(32)));

/** Huella con el secreto del servidor: una copia de la base no sirve para probar claves. */
export async function huella(secreto, texto) {
  const k = await crypto.subtle.importKey('raw', TE.encode(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, TE.encode(texto)));
}

export function iguales(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
