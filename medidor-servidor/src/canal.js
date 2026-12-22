/** De dónde vino la visita. Un enlace de Instagram o Facebook sin etiqueta no se cuenta como anuncio: no se puede saber. */
export function canal(o) {
  const s = String(o.s || '').toLowerCase(), m = String(o.m || '').toLowerCase(), r = String(o.r || '').toLowerCase();
  const red = (x) => (/insta|^ig$/.test(x) ? 'Instagram' : /face|^fb$/.test(x) ? 'Facebook' : /threads/.test(x) ? 'Threads' : /tiktok/.test(x) ? 'TikTok' : /google/.test(x) ? 'Google' : '');
  if (/(cpc|ppc|paid|^ads?$|cpm)/.test(m)) return 'Anuncio ' + (/^(an|audience_network)$/.test(s) ? 'fuera de Meta' : red(s) || 'sin red');
  if (/linktree|linktr\.ee/.test(s + ' ' + r) || m === 'bio' || /bio/.test(String(o.t || ''))) return 'Enlace de la bio';
  if (/wa\.me|whatsapp/.test(s + ' ' + r)) return 'WhatsApp';
  if (s) return red(s) || s.slice(0, 30);
  if (red(r)) return red(r);
  if (o.f) return 'Facebook o Instagram';
  return r ? r.replace(/^www\./, '').slice(0, 40) : 'Directo';
}
