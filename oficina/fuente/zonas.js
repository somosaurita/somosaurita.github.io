// Reglas de quién oye a quién. Las usan la pantalla y el servidor: una sola verdad para los dos.
// Medidas en metros, las mismas del plano.
export const PRIVADAS = {
  misael: [-5, -11.8, 5, -4.6], juanpablo: [-5, -3.6, 5, 4.4], miller: [-5, 5.4, 5, 13.8],
  reunion: [-5, 15.4, 5, 23.4],
};
export const CERCA = 3, LEJOS = 9; // hasta CERCA se oye completo; en LEJOS ya no se oye
export const zona = (x, z) => Object.keys(PRIVADAS).find((k) => { const [a, b, c, d] = PRIVADAS[k]; return x >= a && x <= c && z >= b && z <= d; }) || '';
/** Volumen de 0 a 1. Dentro de una oficina cerrada se oyen todos los de adentro y nadie de afuera. */
export function volumen(a, b) {
  const p = zona(a.x, a.z), q = zona(b.x, b.z);
  if (p || q) return p === q ? 1 : 0;
  const d = Math.hypot(a.x - b.x, a.z - b.z);
  return d <= CERCA ? 1 : d >= LEJOS ? 0 : ((LEJOS - d) / (LEJOS - CERCA)) ** 1.6;
}
/** AURA e Italiana no se cruzan. Un invitado solo existe dentro de la sala de reuniones. */
export function seVen(a, b) {
  if (a.invitado || b.invitado) return zona(a.x, a.z) === 'reunion' && zona(b.x, b.z) === 'reunion';
  return a.marcas.some((m) => b.marcas.includes(m));
}
