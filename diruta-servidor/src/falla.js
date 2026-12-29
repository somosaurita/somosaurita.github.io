/** Error que la pantalla puede enseñar tal cual. */
export class Falla extends Error {
  constructor(estado, mensaje) { super(mensaje); this.estado = estado; }
}
export const exigir = (ok, estado, mensaje) => { if (!ok) throw new Falla(estado, mensaje); };
