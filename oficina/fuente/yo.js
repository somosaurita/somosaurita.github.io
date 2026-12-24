// Quién mira la oficina y qué marcas le tocan: las de su sesión en Somos Aurita, o las de la persona elegida en «Ver como».
const L = localStorage, LLAVES = { aura: 'aura_eq_k', italiana: 'ita_eq_k' };
const limpio = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
export const PRUEBA = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const q = new URLSearchParams(PRUEBA ? location.search : '');
// Quien llega con un enlace de reunión: solo ve la sala, sin sesión, sin CRM y sin el resto de la oficina.
export const INVITADO = (/^#reunion=([0-9a-f]{32})$/.exec(location.hash) || [])[1] || '';
let c = null; try { c = JSON.parse(sessionStorage.getItem('hub_como')); } catch { /* nadie elegido */ }
export const COMO = c && c.u ? c.u : '';
export const YO = INVITADO ? '' : q.get('u') || limpio(COMO || L.getItem('hub_usuario') || L.getItem('aura_eq_u') || L.getItem('ita_eq_u')) || (PRUEBA ? 'juanpablo' : '');
export const JEFE = ['juanpablo', 'miller', 'misael'].includes(YO);
export const SIN_CRM = q.has('sincrm');
// Los GangaBeast de AURA piden la llave del panel; Italiana tiene una sola.
export const llave = (m) => L.getItem(m === 'aura' ? 'aura_eq_kp' : LLAVES[m]) || '';
export const MIAS = INVITADO ? [] : PRUEBA ? (q.get('marcas') || 'aura,italiana').split(',') : Object.keys(LLAVES).filter((m) => L.getItem(LLAVES[m]) && (!COMO || (c.marcas || []).includes(m)));
