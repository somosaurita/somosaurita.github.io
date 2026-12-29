// Los chats de un WhatsApp que se quitó no se borran: quedan escondidos con su cuenta. Aquí se devuelven.
import { exigir } from './falla.js';

const FALTA = 'Falta conectar el teléfono. Toca «Ver estado» y escanea el código.';

/** Los WhatsApp quitados que todavía guardan chats. */
export const quitados = async (env, u) => (await env.DB.prepare(`SELECT c.id, c.marca, c.nombre, c.atiende, c.creado, COUNT(*) AS chats, MAX(v.ultimo) AS ultimo,
    (SELECT COUNT(*) FROM conversaciones x CROSS JOIN mensajes m ON m.conv_id=x.id WHERE x.canal_id=c.id) AS mensajes
  FROM canales c JOIN conversaciones v ON v.canal_id=c.id WHERE c.tipo='whatsapp' AND c.activo=0 AND c.marca IN (SELECT value FROM json_each(?)) GROUP BY c.id ORDER BY c.creado`).bind(JSON.stringify(u.marcas)).all()).results;

/**
 * Sin «a», vuelve la misma cuenta con sus chats y queda esperando que se escanee su código.
 * Con «a», sus chats pasan a otra cuenta ya conectada: es el mismo número, vinculado de nuevo.
 */
export async function recuperar(env, u, b) {
  const canal = (id, activo) => env.DB.prepare("SELECT * FROM canales WHERE id=? AND tipo='whatsapp' AND activo=?").bind(Number(id) || 0, activo).first();
  const de = await canal(b.de, 0);
  exigir(de && u.marcas.includes(de.marca), 404, 'No encontré ese WhatsApp entre los quitados.');
  if (!b.a) {
    await env.DB.prepare("UPDATE canales SET activo=1, falla=?, visto=0, cayo=0, aviso=0 WHERE id=?").bind(FALTA, de.id).run();
    return { ok: true, id: de.id };
  }
  const a = await canal(b.a, 1), ahora = Date.now();
  exigir(a && a.marca === de.marca, 400, 'Elige un WhatsApp conectado de la misma marca.');
  // El cliente que ya escribió a la cuenta nueva tiene dos chats: queda el viejo, que trae su historia, con los mensajes de los dos.
  const pares = (await env.DB.prepare('SELECT n.id AS n, v.id AS v, n.vez FROM conversaciones n CROSS JOIN conversaciones v ON v.canal_id=?1 AND v.ext_id=n.ext_id WHERE n.canal_id=?2').bind(de.id, a.id).all()).results;
  // Solo mirar: si es el mismo número, los clientes repetidos traen mensajes con el mismo código en las dos cuentas.
  if (b.probar) {
    const x = await env.DB.prepare("SELECT COUNT(*) AS n FROM json_each(?1) j CROSS JOIN mensajes m ON m.conv_id=j.value->>'n' CROSS JOIN mensajes o ON o.conv_id=j.value->>'v' AND o.ext_id=m.ext_id").bind(JSON.stringify(pares)).first();
    return { probar: true, repetidos: pares.length, mismosMensajes: x.n };
  }
  exigir(pares.every((x) => x.vez === 1), 409, 'Un cliente ya tiene varias compras en la cuenta nueva. Hay que unirlo a mano.');
  const j = JSON.stringify(pares), dueno = /^[^,]+$/.test(a.atiende) ? a.atiende : '';
  const unir = (sql) => env.DB.prepare(sql).bind(j);
  const pasa = (tabla, extra = '', donde = '') => unir(`UPDATE ${tabla} SET conv_id=j.value->>'v'${extra} FROM json_each(?1) j WHERE ${tabla}.conv_id=j.value->>'n'${donde}`);
  const vez = ", vez=(SELECT vez FROM conversaciones WHERE id=j.value->>'v')";
  // Todo junto: o queda completo, o no cambia nada.
  await env.DB.batch([
    ...(pares.length ? [
      unir("DELETE FROM mensajes WHERE id IN (SELECT m.id FROM json_each(?1) j CROSS JOIN mensajes m ON m.conv_id=j.value->>'n' CROSS JOIN mensajes o ON o.conv_id=j.value->>'v' AND o.ext_id=m.ext_id)"),
      pasa('mensajes'), pasa('respuestas'), pasa('rutas'), pasa('tareas', vez), pasa('tarjetas', vez), pasa('pagos', vez),
      unir("UPDATE notas SET ref=j.value->>'v', vez=(SELECT vez FROM conversaciones WHERE id=j.value->>'v') FROM json_each(?1) j WHERE notas.de='lead' AND notas.ref=j.value->>'n'"),
      unir(`UPDATE conversaciones SET ultimo=n.ultimo, ultimo_texto=n.ultimo_texto, sin_leer=n.sin_leer, espera=n.espera, falta=n.falta, nombre=CASE WHEN conversaciones.nombre IN ('', conversaciones.telefono) THEN n.nombre ELSE conversaciones.nombre END
        FROM json_each(?1) j CROSS JOIN conversaciones n ON n.id=j.value->>'n' WHERE conversaciones.id=j.value->>'v' AND n.ultimo>=conversaciones.ultimo`),
      unir("DELETE FROM conversaciones WHERE id IN (SELECT value->>'n' FROM json_each(?1))"),
    ] : []),
    env.DB.prepare('UPDATE OR IGNORE rutas SET canal_id=? WHERE canal_id=?').bind(a.id, de.id),
    // Quien no atiende la cuenta nueva no puede quedarse con sus chats.
    env.DB.prepare("UPDATE conversaciones SET canal_id=?1, cambio=?3, asignado=CASE WHEN asignado<>'' AND instr(','||?4||',', ','||asignado||',')>0 THEN asignado ELSE ?5 END WHERE canal_id=?2").bind(a.id, de.id, ahora, a.atiende, dueno),
  ]);
  const n = await env.DB.prepare('SELECT COUNT(*) AS chats FROM conversaciones WHERE canal_id=?').bind(a.id).first();
  return { ok: true, id: a.id, unidos: pares.length, chats: n.chats };
}
