// Las llaves de la sesión de WhatsApp, guardadas en el propio objeto de Cloudflare.
import { BufferJSON, initAuthCreds, proto } from '@whiskeysockets/baileys';

const TROZO = 100000; // cada valor guardado admite hasta 2 MB; así queda holgado
const aTexto = (v) => JSON.stringify(v, BufferJSON.replacer);
const deTexto = (t) => JSON.parse(t, BufferJSON.reviver);

export function llaves(sql, sesion) {
  const leer = (k) => {
    const f = sql.exec('SELECT v FROM llaves WHERE sesion=? AND k=? ORDER BY n', sesion, k).toArray();
    return f.length ? deTexto(f.map((x) => x.v).join('')) : undefined;
  };
  const borrar = (k) => sql.exec('DELETE FROM llaves WHERE sesion=? AND k=?', sesion, k);
  const poner = (k, v) => {
    const t = aTexto(v);
    const antes = sql.exec('SELECT COUNT(*) c FROM llaves WHERE sesion=? AND k=?', sesion, k).one().c;
    if (antes > 1 || t.length > TROZO) borrar(k);
    for (let n = 0; n * TROZO < t.length; n++) sql.exec('INSERT OR REPLACE INTO llaves (sesion, k, n, v) VALUES (?,?,?,?)', sesion, k, n, t.slice(n * TROZO, (n + 1) * TROZO));
  };
  const creds = leer('creds') || initAuthCreds();
  return {
    creds,
    guardar: () => poner('creds', creds),
    keys: {
      get: async (tipo, ids) => Object.fromEntries(ids.map((id) => [id, leer(tipo + ':' + id)]).filter(([, v]) => v !== undefined)
        .map(([id, v]) => [id, tipo === 'app-state-sync-key' ? proto.Message.AppStateSyncKeyData.fromObject(v) : v])),
      set: async (datos) => {
        for (const [tipo, valores] of Object.entries(datos))
          for (const [id, v] of Object.entries(valores)) v ? poner(tipo + ':' + id, v) : borrar(tipo + ':' + id);
      },
    },
  };
}
