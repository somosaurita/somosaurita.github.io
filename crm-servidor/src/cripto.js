const TE = new TextEncoder(), TD = new TextDecoder();
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b)));
const u8 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export const sha256 = async (t) => hex(await crypto.subtle.digest('SHA-256', TE.encode(t)));

export async function hmac(clave, texto, hash = 'SHA-256') {
  const k = await crypto.subtle.importKey('raw', TE.encode(clave), { name: 'HMAC', hash }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, TE.encode(texto)));
}

/** Comparación en tiempo constante. */
export function iguales(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export const aleatoria = () => hex(crypto.getRandomValues(new Uint8Array(32)));

const llaveAes = async (secreto, uso) =>
  crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', TE.encode('canales:' + secreto)), 'AES-GCM', false, [uso]);

/** Las claves de Meta, TikTok y WhatsApp se guardan cifradas en la base. */
export async function cifrar(secreto, objeto) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await llaveAes(secreto, 'encrypt'), TE.encode(JSON.stringify(objeto)));
  return b64(iv) + '.' + b64(c);
}

export async function descifrar(secreto, texto) {
  const [iv, c] = texto.split('.');
  return JSON.parse(TD.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u8(iv) }, await llaveAes(secreto, 'decrypt'), u8(c))));
}
