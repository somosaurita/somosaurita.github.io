const TE = new TextEncoder();
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
export const sha256 = async (t) => hex(await crypto.subtle.digest('SHA-256', TE.encode(t)));
export const aleatoria = (n = 32) => hex(crypto.getRandomValues(new Uint8Array(n)));
