// WhatsApp por QR dentro de Cloudflare, gratis. Al CRM le habla igual que WAHA, para que sirva con los dos.
// No es una conexión oficial: ni envíos masivos, ni grupos, ni mensajes a quien no escribió.
import { DurableObject, WorkerEntrypoint } from 'cloudflare:workers';
import { makeWASocket, Browsers, DisconnectReason, jidNormalizedUser, proto } from '@whiskeysockets/baileys';
import QRCode from 'qrcode';
import { llaves } from './llaves.js';
import { contenido, desconocido, ordenar, persona } from './mensajes.js';
import { subirFoto, subirArchivo } from './fotos.js';
import { abrirArchivo, fichaDe } from './archivos.js';

const PULSO = 50000; // Cloudflare apaga un objeto quieto a los 70 segundos
const DIA = 86400000;
const PAQUETE = 6e6; // un paquete de historial más grande no cabe en los 128 MB del objeto
const LISTAS = "('Favoritos','Grupos','No leídos','Favorites','Groups','Unread')"; // listas propias de WhatsApp, no son etiquetas del equipo
const MINUTO = 60000, ESPERAS = [1, 5, 30, 180, 720, 1440]; // minutos entre un pedido y el siguiente
const SIN_ABRIR = 'nota:WhatsApp todavía no dejó abrir este mensaje. Míralo en el teléfono; si el teléfono lo entrega, aparecerá aquí solo';
const NUNCA = 'nota:El cliente protegió este mensaje y WhatsApp solo lo muestra en el teléfono';
const RARO = 'nota:Mensaje que el CRM no sabe mostrar. Míralo en el teléfono';
// DI RUTA es otro negocio: sus avisos van a su propio servidor, y no se copian chats de antes, ni etiquetas, ni la agenda.
const deRuta = (sesion) => sesion.startsWith('diruta_');
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
let ultimaFalla = ''; // solo la descripción técnica, nunca el contenido de un mensaje
const mudo = { level: 'silent', child: () => mudo, trace() {}, debug() {}, info() {}, warn() {}, error(o, m) { ultimaFalla = new Date().toISOString() + ' ' + [m, o && (o.err || o.error || o).message].filter(Boolean).join(': ').slice(0, 200); console.error('wa', ultimaFalla); } };
async function firmar(clave, texto) {
  const c = new TextEncoder(), k = await crypto.subtle.importKey('raw', c.encode(clave), { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
  return Buffer.from(await crypto.subtle.sign('HMAC', k, c.encode(texto))).toString('hex');
}

export class Numeros extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.vivos = new Map();
    for (const t of [
      'sesiones (nombre TEXT PRIMARY KEY, unido INTEGER NOT NULL DEFAULT 0, creado INTEGER NOT NULL)',
      'llaves (sesion TEXT, k TEXT, n INTEGER, v TEXT NOT NULL, PRIMARY KEY (sesion, k, n)) WITHOUT ROWID',
      'mensajes (id TEXT PRIMARY KEY, sesion TEXT NOT NULL, contacto TEXT NOT NULL, nombre TEXT NOT NULL, texto TEXT NOT NULL, mio INTEGER NOT NULL, fecha INTEGER NOT NULL)',
      'enviados (id TEXT PRIMARY KEY, sesion TEXT NOT NULL, m TEXT NOT NULL, fecha INTEGER NOT NULL)',
      'salud (sesion TEXT, dia TEXT, bien INTEGER NOT NULL DEFAULT 0, mal INTEGER NOT NULL DEFAULT 0, cortes INTEGER NOT NULL DEFAULT 0, mensajes INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (sesion, dia))',
    ]) this.sql.exec('CREATE TABLE IF NOT EXISTS ' + t);
    if (!this.sql.exec("SELECT 1 FROM pragma_table_info('sesiones') WHERE name='dueno'").toArray().length) this.sql.exec("ALTER TABLE sesiones ADD COLUMN dueno TEXT NOT NULL DEFAULT ''");
    // Los números del CRM traen su clave para firmar; el de la prueba no, y sus mensajes nunca salen de aquí.
    if (!this.sql.exec("SELECT 1 FROM pragma_table_info('sesiones') WHERE name='clave'").toArray().length) this.sql.exec("ALTER TABLE sesiones ADD COLUMN clave TEXT NOT NULL DEFAULT ''");
    if (!this.sql.exec("SELECT 1 FROM pragma_table_info('sesiones') WHERE name='cierre'").toArray().length) {
      this.sql.exec("ALTER TABLE sesiones ADD COLUMN cierre TEXT NOT NULL DEFAULT ''");
      // Antes un simple relevo contaba como desvinculación: esos números se intentan otra vez con sus llaves.
      this.sql.exec('UPDATE sesiones SET unido=1 WHERE unido=-1');
    }
    for (const t of [
      'tandas (n INTEGER PRIMARY KEY, sesion TEXT NOT NULL, aviso TEXT NOT NULL)',
      'contactos (sesion TEXT, contacto TEXT, nombre TEXT NOT NULL DEFAULT \'\', n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (sesion, contacto)) WITHOUT ROWID',
      'paquetes (sesion TEXT, id TEXT, intentos INTEGER NOT NULL, PRIMARY KEY (sesion, id)) WITHOUT ROWID',
    ]) this.sql.exec('CREATE TABLE IF NOT EXISTS ' + t);
    if (!this.sql.exec("SELECT 1 FROM pragma_table_info('sesiones') WHERE name='portada'").toArray().length) this.sql.exec('ALTER TABLE sesiones ADD COLUMN portada INTEGER NOT NULL DEFAULT 0');
    for (const t of [
      'etiquetas (sesion TEXT, id TEXT, nombre TEXT NOT NULL, color INTEGER NOT NULL, PRIMARY KEY (sesion, id)) WITHOUT ROWID',
      'marcados (sesion TEXT, contacto TEXT, etiqueta TEXT, PRIMARY KEY (sesion, contacto, etiqueta)) WITHOUT ROWID',
    ]) this.sql.exec('CREATE TABLE IF NOT EXISTS ' + t);
    if (!this.sql.exec("SELECT 1 FROM pragma_table_info('sesiones') WHERE name='etiquetado'").toArray().length) this.sql.exec("ALTER TABLE sesiones ADD COLUMN etiquetado INTEGER NOT NULL DEFAULT 0");
    if (!this.sql.exec("SELECT 1 FROM pragma_table_info('contactos') WHERE name='agenda'").toArray().length) this.sql.exec('ALTER TABLE contactos ADD COLUMN agenda INTEGER NOT NULL DEFAULT 0');
    this.sql.exec('CREATE TABLE IF NOT EXISTS archivos (sesion TEXT, id TEXT, ficha TEXT NOT NULL, PRIMARY KEY (sesion, id)) WITHOUT ROWID');
    // Mensajes que llegaron sin contenido: antes se perdían sin dejar rastro.
    this.sql.exec("CREATE TABLE IF NOT EXISTS perdidos (sesion TEXT, id TEXT, jid TEXT NOT NULL, contacto TEXT NOT NULL, mio INTEGER NOT NULL, fecha INTEGER NOT NULL, nombre TEXT NOT NULL, motivo TEXT NOT NULL, intentos INTEGER NOT NULL DEFAULT 0, proximo INTEGER NOT NULL, llego INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (sesion, id)) WITHOUT ROWID");
    // Números de los mensajes que ya pasaron por aquí, para reconocer uno que alguien leyó y nunca llegó.
    this.sql.exec('CREATE TABLE IF NOT EXISTS vistos (sesion TEXT, id TEXT, fecha INTEGER NOT NULL, PRIMARY KEY (sesion, id)) WITHOUT ROWID');
    this.sql.exec('CREATE TABLE IF NOT EXISTS cola (n INTEGER PRIMARY KEY, sesion TEXT NOT NULL, id TEXT NOT NULL, aviso TEXT NOT NULL, UNIQUE (sesion, id))');
    for (const { nombre } of this.sql.exec('SELECT nombre FROM sesiones WHERE unido=1').toArray()) this.conectar(nombre);
  }

  sesion(nombre) { return this.sql.exec('SELECT * FROM sesiones WHERE nombre=?', nombre).toArray()[0]; }

  contar(nombre, campo) {
    this.sql.exec(`INSERT INTO salud (sesion, dia, ${campo}) VALUES (?,?,1) ON CONFLICT DO UPDATE SET ${campo}=${campo}+1`, nombre, new Date().toISOString().slice(0, 10));
  }

  /** Un objeto con una conexión abierta sigue con el código viejo: se reinicia cuando hay una versión más nueva. */
  renovar(version) {
    if (version > this.env.VERSION.timestamp) this.ctx.abort('versión nueva');
    return this.env.VERSION.timestamp;
  }

  /** Los chats de un número solo los ve quien lo vinculó, aunque otros también administren. */
  suyo(nombre, usuario) {
    const s = this.sesion(nombre);
    if (s && !s.dueno) this.sql.exec('UPDATE sesiones SET dueno=? WHERE nombre=?', usuario, nombre);
    return !s || !s.dueno || s.dueno === usuario;
  }

  async ver(nombre) {
    const s = this.sesion(nombre);
    if (!s) return { estado: 'VACIO' };
    const v = s.unido === 1 ? this.conectar(nombre) : this.vivos.get(nombre);
    return {
      estado: s.unido < 0 ? 'DESCONECTADO' : v ? v.estado : 'VENCIDO',
      qr: v && v.qr ? await QRCode.toString(v.qr, { type: 'svg', margin: 2 }) : '',
      numero: v && v.estado === 'CONECTADO' ? (v.sock.user?.id || '').split(/[:@]/)[0] : '',
      cierre: s.cierre,
      salud: this.sql.exec('SELECT dia, bien, mal, cortes, mensajes FROM salud WHERE sesion=? ORDER BY dia DESC LIMIT 7', nombre).toArray(),
      mensajes: this.sql.exec('SELECT id, contacto, nombre, texto, mio, fecha FROM mensajes WHERE sesion=? ORDER BY fecha DESC LIMIT 40', nombre).toArray(),
    };
  }

  /** Pide un QR nuevo. */
  async agregar(nombre, dueno, clave = '') {
    if (this.sesion(nombre)?.unido === 1) return {};
    if (this.sesion(nombre)) await this.quitar(nombre);
    // Los que nadie escaneó en 10 minutos dejan su puesto.
    for (const x of this.sql.exec('SELECT nombre FROM sesiones WHERE unido=0 AND creado<?', Date.now() - 600000).toArray()) await this.quitar(x.nombre);
    if (this.sql.exec('SELECT COUNT(*) c FROM sesiones').one().c >= Number(this.env.MAXIMO)) return { error: 'Ya están ocupados todos los números.' };
    this.sql.exec('INSERT INTO sesiones (nombre, dueno, clave, creado) VALUES (?,?,?,?)', nombre, dueno, clave, Date.now());
    this.conectar(nombre);
    return {};
  }

  /** Estado para el CRM. Si WhatsApp cerró la sesión, prepara un código nuevo para el mismo número. */
  async estado(nombre) {
    const s = this.sesion(nombre);
    if (!s) return null;
    if (s.unido < 0) {
      this.sql.exec('DELETE FROM llaves WHERE sesion=?', nombre);
      this.sql.exec('UPDATE sesiones SET unido=0, creado=? WHERE nombre=?', Date.now(), nombre);
    }
    const v = this.conectar(nombre);
    return { estado: v.estado, qr: v.qr ? await QRCode.toString(v.qr, { type: 'svg', margin: 2 }) : '', tandas: this.sql.exec('SELECT COUNT(*) c FROM tandas WHERE sesion=?', nombre).one().c, paquetes: this.sql.exec('SELECT COUNT(*) c FROM paquetes WHERE sesion=?', nombre).one().c, chats: this.sql.exec('SELECT COUNT(*) c FROM contactos WHERE sesion=? AND n>0', nombre).one().c, etiquetados: this.sql.exec('SELECT COUNT(DISTINCT contacto) c FROM marcados WHERE sesion=?', nombre).one().c, sinchat: this.sql.exec('SELECT COUNT(DISTINCT contacto) c FROM marcados WHERE sesion=?1 AND contacto NOT IN (SELECT contacto FROM contactos WHERE sesion=?1 AND n>0)', nombre).one().c, falla: ultimaFalla,
      perdidos: this.sql.exec('SELECT motivo, llego, COUNT(*) AS n, MAX(fecha) AS ultimo FROM perdidos WHERE sesion=? GROUP BY 1,2', nombre).toArray(), repaso: v.repaso || null };
  }

  async quitar(nombre) {
    const v = this.vivos.get(nombre);
    this.vivos.delete(nombre);
    if (v) {
      if (v.estado === 'CONECTADO') await Promise.race([v.sock.logout().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
      try { await v.sock.end(undefined); } catch { /* ya estaba cerrada */ }
    }
    this.sql.exec('DELETE FROM sesiones WHERE nombre=?', nombre);
    for (const t of ['llaves', 'mensajes', 'cola', 'tandas', 'contactos', 'paquetes', 'etiquetas', 'marcados', 'enviados', 'salud', 'archivos', 'perdidos', 'vistos']) this.sql.exec(`DELETE FROM ${t} WHERE sesion=?`, nombre);
    return {};
  }

  conectar(nombre) {
    const ya = this.vivos.get(nombre);
    if (ya) return ya;
    const l = llaves(this.sql, nombre);
    const v = { estado: 'PREPARANDO', qr: '', intentos: 0 };
    this.vivos.set(nombre, v);
    this.abrir(nombre, v, l);
    return v;
  }

  abrir(nombre, v, l) {
    const sock = (v.sock = makeWASocket({
      auth: { creds: l.creds, keys: l.keys },
      logger: mudo,
      browser: Browsers.ubuntu('Chrome'),
      // El teléfono sigue sonando. Del historial se pide lo reciente, como WhatsApp Web.
      markOnlineOnConnect: false,
      emitOwnEvents: false,
      syncFullHistory: false,
      shouldSyncHistoryMessage: (h) => this.cabe(nombre, h),
      shouldIgnoreJid: (j) => !!j && !persona(j),
      generateHighQualityLinkPreview: false,
      getMessage: async ({ id }) => {
        const f = this.sql.exec('SELECT m FROM enviados WHERE id=?', id).toArray()[0];
        return f && proto.Message.decode(Buffer.from(f.m, 'base64'));
      },
    }));
    sock.ev.on('creds.update', (c) => { Object.assign(l.creds, c); if (this.sesion(nombre)) l.guardar(); });
    sock.ev.on('connection.update', (c) => this.cambio(nombre, v, l, sock, c));
    sock.ev.on('messaging-history.set', (d) => { this.ctx.waitUntil((v.historia = (v.historia || Promise.resolve()).then(() => this.guardarViejos(nombre, sock, d)).catch((e) => mudo.error(e, 'historial')))); });
    sock.ev.on('contacts.upsert', (c) => this.ctx.waitUntil(this.agenda(nombre, sock, c).catch((e) => mudo.error(e, 'agenda'))));
    sock.ev.on('labels.edit', (e) => {
      if (!this.sesion(nombre)?.clave) return;
      if (e.deleted) {
        this.sql.exec('DELETE FROM etiquetas WHERE sesion=? AND id=?', nombre, e.id);
        this.sql.exec('DELETE FROM marcados WHERE sesion=? AND etiqueta=?', nombre, e.id);
      } else this.sql.exec('INSERT OR REPLACE INTO etiquetas (sesion, id, nombre, color) VALUES (?,?,?,?)', nombre, e.id, String(e.name || '').slice(0, 60), Number(e.color) || 0);
      this.etiquetar(nombre, v);
    });
    sock.ev.on('labels.association', (e) => this.ctx.waitUntil(this.marcar(nombre, v, sock, e).catch((x) => mudo.error(x, 'etiqueta'))));
    sock.ev.on('messages.upsert', ({ messages }) => { this.ctx.waitUntil(this.llegaron(nombre, sock, messages).catch((e) => console.error('mensaje', e.message))); });
    sock.ev.on('messages.update', (l) => { this.ctx.waitUntil(this.leidos(nombre, sock, l).catch((e) => mudo.error(e, 'leídos'))); });
    this.ctx.storage.getAlarm().then((a) => a || this.ctx.storage.setAlarm(Date.now() + PULSO));
  }

  cambio(nombre, v, l, sock, { connection, lastDisconnect, qr }) {
    if (v.sock !== sock || this.vivos.get(nombre) !== v) return;
    if (qr) { v.qr = qr; v.estado = 'QR'; }
    if (connection === 'open') {
      Object.assign(v, { qr: '', estado: 'CONECTADO', intentos: 0 });
      this.sql.exec('UPDATE sesiones SET unido=1 WHERE nombre=?', nombre);
      this.avisar(nombre, 'estado', { event: 'session.status', session: nombre, payload: { status: 'WORKING' } });
      setTimeout(() => this.ctx.waitUntil(this.pedirEtiquetas(nombre, v, l, sock).catch((e) => mudo.error(e, 'etiquetas'))), 8000);
    }
    if (connection !== 'close') return;
    const codigo = lastDisconnect?.error?.output?.statusCode, unido = this.sesion(nombre)?.unido;
    console.log('corte', codigo, lastDisconnect?.error?.message);
    if (v.estado === 'CONECTADO') this.contar(nombre, 'cortes');
    Object.assign(v, { qr: '', estado: 'PREPARANDO' });
    this.sql.exec('UPDATE sesiones SET cierre=? WHERE nombre=?', [new Date().toISOString(), codigo, lastDisconnect?.error?.message].join(' '), nombre);
    if (codigo === DisconnectReason.loggedOut || codigo === DisconnectReason.forbidden) {
      this.vivos.delete(nombre);
      this.sql.exec('UPDATE sesiones SET unido=-1 WHERE nombre=?', nombre);
      this.avisar(nombre, 'estado', { event: 'session.status', session: nombre, payload: { status: 'FAILED' } });
      return;
    }
    // Nadie escaneó: se apaga, y vuelve solo si alguien abre el QR otra vez.
    if (!unido && codigo !== DisconnectReason.restartRequired) { this.vivos.delete(nombre); return; }
    // Un relevo pasa cuando dos versiones se solapan al publicar: se espera a que la vieja termine.
    const espera = codigo === DisconnectReason.restartRequired ? 0 : codigo === DisconnectReason.connectionReplaced ? 30000 : Math.min(60000, 2000 * 2 ** v.intentos++);
    setTimeout(() => { if (this.vivos.get(nombre) === v && v.sock === sock) this.abrir(nombre, v, l); }, espera);
  }

  /** Deja un aviso para el CRM. Uno solo se borra de aquí cuando el CRM confirma que lo guardó. */
  avisar(nombre, id, aviso) {
    if (!this.sesion(nombre)?.clave) return false;
    this.sql.exec(`INSERT INTO cola (sesion, id, aviso) VALUES (?,?,?) ON CONFLICT DO UPDATE SET aviso=excluded.aviso`, nombre, id, JSON.stringify(aviso));
    this.ctx.waitUntil(this.entregar());
    return true;
  }

  async entregar() {
    if (this.entregando) { this.otra = true; return; }
    this.entregando = true;
    try {
      do {
        this.otra = false;
        // Cada servidor lleva su propia fila: si el de DI RUTA no contesta, los mensajes de los asesores siguen entrando, y al revés.
        for (const ruta of [0, 1]) for (const f of this.sql.exec("SELECT c.n, c.id, c.sesion, c.aviso, s.clave FROM cola c JOIN sesiones s ON s.nombre=c.sesion WHERE (substr(c.sesion,1,7)='diruta_')=? ORDER BY c.n LIMIT 100", ruta).toArray()) {
          const r = await this.alCrm(f);
          if (!r.ok) { console.error('entrega', ruta ? 'DI RUTA' : 'CRM', r.status); break; }
          // 2 = el CRM no lo tenía: de verdad se había perdido, y ya entró.
          if (r.causa === 'nuevo') this.sql.exec('UPDATE perdidos SET llego=2 WHERE sesion=? AND id=? AND llego=1', f.sesion, f.id);
          this.sql.exec('DELETE FROM cola WHERE n=? AND aviso=?', f.n, f.aviso);
        }
      } while (this.otra);
    } catch (e) { console.error('entrega', e.message); } finally { this.entregando = false; }
  }

  /** Un número que ya estaba vinculado solo manda cambios: una vez se le pide la lista completa de etiquetas y la agenda. */
  async pedirEtiquetas(nombre, v, l, sock) {
    const s = this.sesion(nombre);
    if (!s?.clave || deRuta(nombre) || s.etiquetado > 1 || v.sock !== sock || !l.creds.myAppStateKeyId) return;
    await l.keys.set({ 'app-state-sync-version': { regular: null, critical_unblock_low: null } });
    await sock.resyncAppState(['regular', 'critical_unblock_low'], true);
    if ((await l.keys.get('app-state-sync-version', ['regular'])).regular) this.sql.exec('UPDATE sesiones SET etiquetado=2 WHERE nombre=?', nombre);
    this.etiquetar(nombre, v);
  }

  async marcar(nombre, v, sock, { type, association: a }) {
    if (a.type !== 'label_jid' || !persona(a.chatId) || !this.sesion(nombre)?.clave) return;
    const tel = a.chatId.endsWith('@lid') && (await sock.signalRepository.lidMapping.getPNForLID(a.chatId).catch(() => null));
    const contacto = jidNormalizedUser(tel || a.chatId);
    if (type === 'add') this.sql.exec('INSERT OR IGNORE INTO marcados (sesion, contacto, etiqueta) VALUES (?,?,?)', nombre, contacto, a.labelId);
    else this.sql.exec('DELETE FROM marcados WHERE sesion=? AND contacto=? AND etiqueta=?', nombre, contacto, a.labelId);
    this.etiquetar(nombre, v);
  }

  /** Las etiquetas llegan de a muchas: se espera a que paren y se manda al CRM la lista entera, en un solo aviso. */
  etiquetar(nombre, v) {
    if (deRuta(nombre)) return;
    clearTimeout(v.reloj);
    v.reloj = setTimeout(() => {
      const chats = {};
      for (const { contacto, nombre: e } of this.sql.exec('SELECT m.contacto, e.nombre FROM marcados m JOIN etiquetas e ON e.sesion=m.sesion AND e.id=m.etiqueta WHERE m.sesion=? AND e.nombre NOT IN ' + LISTAS + ' ORDER BY e.nombre', nombre)) (chats[contacto] ||= []).push(e);
      // Con etiqueta pero sin mensajes en la copia: entran solo con su nombre, cuando la copia ya tuvo tiempo de llegar.
      const solos = {};
      if (this.sesion(nombre)?.portada) {
        for (const c of Object.keys(chats)) {
          const x = this.sql.exec('SELECT nombre, n FROM contactos WHERE sesion=? AND contacto=?', nombre, c).toArray()[0];
          if (!x?.n) solos[c] = x?.nombre || '';
        }
      }
      this.avisar(nombre, 'etiquetas', { event: 'labels', session: nombre, payload: { etiquetas: this.sql.exec('SELECT nombre, color FROM etiquetas WHERE sesion=? AND nombre NOT IN ' + LISTAS + ' ORDER BY nombre', nombre).toArray(), chats, solos } });
    }, 3000);
  }

  /** ¿Se baja este paquete del historial? Solo para el CRM, y no más de dos veces: si tumba el objeto, no entra en un ciclo. */
  cabe(nombre, h) {
    if (!this.sesion(nombre)?.clave || deRuta(nombre) || h.syncType === proto.HistorySync.HistorySyncType.FULL) return false;
    if (!h.directPath && !h.initialHistBootstrapInlinePayload) return true; // Baileys solo pregunta por el tipo
    const id = h.directPath || 'inicial', peso = Number(h.fileLength) || 0;
    const { intentos } = this.sql.exec('INSERT INTO paquetes (sesion, id, intentos) VALUES (?,?,1) ON CONFLICT DO UPDATE SET intentos=intentos+1 RETURNING intentos', nombre, id).one();
    console.log('historial', h.syncType, h.chunkOrder, peso, intentos);
    return intentos <= 2 && peso <= PAQUETE;
  }

  async guardarViejos(nombre, sock, datos) {
    const pedido = datos.syncType === proto.HistorySync.HistorySyncType.ON_DEMAND;
    const ya = (c) => this.sql.exec('SELECT nombre, n FROM contactos WHERE sesion=? AND contacto=?', nombre, c).toArray()[0] || { nombre: '', n: 0 };
    const r = await ordenar(datos, jidNormalizedUser(sock.user?.id), (j) => sock.signalRepository.lidMapping.getPNForLID(j).catch(() => null), (c) => (pedido ? 0 : ya(c).n));
    if (!this.sesion(nombre)) return;
    for (const f of r.fichas) this.anotarArchivo(nombre, f);
    if (pedido) {
      // Respuesta del teléfono a «traer»: los mensajes ya están en el CRM, solo faltaba cómo abrir sus archivos.
      const por = {};
      for (const m of r.tandas.flat()) if (m.adjunto.startsWith('wa:')) (por[m.contacto] ||= {})[m.id] = m.adjunto;
      console.log('archivos', r.tandas.flat().length, r.fichas.length);
      for (const [contacto, archivos] of Object.entries(por)) this.avisar(nombre, 'archivos ' + Object.keys(archivos)[0], { event: 'files', session: nombre, payload: { contacto, archivos } });
      // Lo que el CRM no tenga entra ahora; lo que ya está no se repite.
      const v = this.vivos.get(nombre), l = r.tandas.flat();
      if (v?.repaso) for (const c of r.cuantos.keys()) v.repaso.hechos.add(c);
      if (l.length) this.sql.exec('INSERT INTO tandas (sesion, aviso) VALUES (?,?)', nombre, JSON.stringify({ event: 'history', session: nombre, payload: { mensajes: l, repaso: 1 } }));
      return;
    }
    const poner = (payload) => this.sql.exec('INSERT INTO tandas (sesion, aviso) VALUES (?,?)', nombre, JSON.stringify({ event: 'history', session: nombre, payload }));
    for (const mensajes of r.tandas) poner({ mensajes });
    for (const [c, n] of r.cuantos) this.sql.exec('INSERT INTO contactos (sesion, contacto, n) VALUES (?1,?2,?3) ON CONFLICT DO UPDATE SET n=?3', nombre, c, n);
    this.nombres(nombre, r.nombres);
  }

  anotarArchivo(nombre, f) {
    this.sql.exec('INSERT INTO archivos (sesion, id, ficha) VALUES (?1,?2,?3) ON CONFLICT DO UPDATE SET ficha=?3', nombre, f.id, JSON.stringify(f));
  }

  ficha(nombre, id) {
    const f = this.sql.exec('SELECT ficha FROM archivos WHERE sesion=? AND id=?', nombre, id).toArray()[0];
    return f ? JSON.parse(f.ficha) : null;
  }

  /** WhatsApp borra su copia a las semanas: se le pide al teléfono que la suba otra vez. Quien abra lo mismo a la vez espera la misma respuesta. */
  async renovarArchivo(nombre, id, viejo) {
    const f = this.ficha(nombre, id), v = this.vivos.get(nombre);
    if (!f || f.d !== viejo) return f;
    if (v?.estado !== 'CONECTADO') return null;
    const enCurso = (v.subiendo ||= new Map());
    if (!enCurso.has(id)) {
      // Al teléfono solo le llega el número del mensaje: el tipo de archivo no cambia el pedido.
      const m = { key: { id, remoteJid: f.de, fromMe: f.mio }, message: { imageMessage: { mediaKey: Buffer.from(f.k, 'base64'), directPath: f.d, url: '' } } };
      enCurso.set(id, Promise.race([v.sock.updateMediaMessage(m).then((x) => x.message.imageMessage.directPath), new Promise((r) => setTimeout(r, 25000))])
        .catch((e) => { console.log('archivo', e.message); }).finally(() => enCurso.delete(id)));
    }
    const d = await enCurso.get(id);
    if (!d) return null;
    f.d = d;
    this.anotarArchivo(nombre, f);
    return f;
  }

  /** Le pregunta algo al propio teléfono. Contesta después, como un mensaje más. */
  preguntar(sock, tipo, datos) {
    const { Type } = proto.Message.ProtocolMessage, pide = proto.Message.PeerDataOperationRequestType[tipo];
    // Así lo pide WhatsApp Web: el historial va marcado como privado. Baileys no lo marca y el teléfono no contesta (su cambio 2853).
    return sock.relayMessage(jidNormalizedUser(sock.user.id), { protocolMessage: { type: Type.PEER_DATA_OPERATION_REQUEST_MESSAGE, peerDataOperationRequestMessage: { peerDataOperationRequestType: pide, ...datos } } }, {
      additionalAttributes: { category: 'peer', push_priority: 'high_force', ...(tipo === 'HISTORY_SYNC_ON_DEMAND' && { privacy_sensitive: '1' }) },
      additionalNodes: [{ tag: 'meta', attrs: { appdata: 'default' } }],
    });
  }

  /**
   * Busca cómo abrir archivos que entraron al CRM sin su clave. Primero se piden los 50 mensajes anteriores a uno,
   * con el teléfono del cliente y luego con su «lid», porque cada aparato guarda el chat de una forma. Lo que falte se pide uno por uno.
   */
  async traer(nombre, { contacto, id, mio, fecha, faltan }) {
    const v = this.vivos.get(nombre);
    if (v?.estado !== 'CONECTADO') return { error: 'El número no está conectado.' };
    const pedidos = (v.pedidos ||= new Map()), marca = faltan[0].id;
    if (pedidos.get(marca) > Date.now() - 600000) return {};
    if (pedidos.size > 500) pedidos.clear();
    pedidos.set(marca, Date.now());
    const quedan = () => faltan.filter((x) => !this.ficha(nombre, x.id)), esperar = () => new Promise((r) => setTimeout(r, 8000));
    const tanda = (chatJid) => this.preguntar(v.sock, 'HISTORY_SYNC_ON_DEMAND', { historySyncOnDemandRequest: { chatJid, oldestMsgFromMe: mio, oldestMsgId: id, oldestMsgTimestampMs: Math.floor(fecha / 1000), onDemandMsgCount: 50 } });
    this.ctx.waitUntil((async () => {
      const antes = quedan().length;
      await tanda(contacto);
      await esperar();
      const uno = quedan().length, lid = uno === antes && (await v.sock.signalRepository.lidMapping.getLIDForPN(contacto).catch(() => null));
      if (lid) { await tanda(jidNormalizedUser(lid)); await esperar(); }
      const dos = quedan();
      if (dos.length) {
        await this.preguntar(v.sock, 'PLACEHOLDER_MESSAGE_RESEND', { placeholderMessageResendRequest: dos.map((x) => ({ messageKey: { remoteJid: contacto, fromMe: x.mio, id: x.id } })) });
        await esperar();
      }
      console.log('traer', nombre, antes, uno, !!lid, dos.length, quedan().length);
    })().catch((e) => mudo.error(e, 'traer')));
    return {};
  }

  /** Pide al teléfono los últimos mensajes de cada chat para comparar con el CRM. Va despacio, de a un chat. */
  repasar(nombre, chats) {
    const v = this.vivos.get(nombre);
    if (v?.estado !== 'CONECTADO') return { error: 'El número no está conectado.' };
    if (v.repaso && !v.repaso.fin) return { ok: true, ya: true };
    const p = (v.repaso = { inicio: Date.now(), total: chats.length, van: 0, hechos: new Set(), fin: 0 });
    this.ctx.waitUntil((async () => {
      for (const c of chats) {
        const pedir = async (chatJid) => {
          await this.preguntar(v.sock, 'HISTORY_SYNC_ON_DEMAND', { historySyncOnDemandRequest: { chatJid, oldestMsgFromMe: c.mio, oldestMsgId: c.id, oldestMsgTimestampMs: Math.floor(c.fecha / 1000), onDemandMsgCount: 50 } });
          for (let i = 0; i < 6 && !p.hechos.has(c.contacto); i++) await dormir(1000);
        };
        await pedir(c.contacto);
        const lid = !p.hechos.has(c.contacto) && (await v.sock.signalRepository.lidMapping.getLIDForPN(c.contacto).catch(() => null));
        if (lid) await pedir(jidNormalizedUser(lid));
        p.van++;
      }
    })().catch((e) => mudo.error(e, 'repaso')).finally(() => { p.fin = Date.now(); console.log('repaso', p.total, p.hechos.size); }));
    return { ok: true };
  }

  /** Un mensaje llegó sin contenido: se anota, para pedírselo al teléfono y para que el CRM avise que existe. */
  anotarPerdido(nombre, m, contacto, fecha) {
    const nunca = ['sender_drop', 'hosted'].includes(m.messageStubParameters?.[1]), motivo = nunca ? 'protegido' : /absent/.test(m.messageStubParameters?.[0] || '') ? 'escondido' : 'cifrado';
    const nuevo = this.sql.exec('INSERT OR IGNORE INTO perdidos (sesion, id, jid, contacto, mio, fecha, nombre, motivo, proximo) VALUES (?,?,?,?,?,?,?,?,?)',
      nombre, m.key.id, m.key.remoteJid, contacto, m.key.fromMe ? 1 : 0, fecha, String(m.pushName || '').slice(0, 80), motivo, nunca ? Number.MAX_SAFE_INTEGER : Date.now() + MINUTO).rowsWritten;
    if (nuevo) console.log('perdido', motivo);
    if (nuevo && nunca) this.contarPerdido(nombre, { id: m.key.id, contacto, mio: !!m.key.fromMe, fecha, nombre: m.pushName || '' }, NUNCA);
  }

  /** WhatsApp avisa cuando alguien lee un mensaje. Si es uno que nunca llegó aquí, se le pide al teléfono; el CRM no lo repite si ya lo tenía. */
  async leidos(nombre, sock, lista) {
    if (!this.sesion(nombre)?.clave) return;
    for (const { key: k, update: u } of lista) {
      if (!k?.id || !persona(k.remoteJid) || !(u?.status >= proto.WebMessageInfo.Status.READ)) continue;
      if (this.sql.exec('SELECT 1 FROM vistos WHERE sesion=?1 AND id=?2 UNION ALL SELECT 1 FROM enviados WHERE id=?2 LIMIT 1', nombre, k.id).toArray().length) continue;
      const contacto = await this.quienEs(sock, k);
      if (contacto === jidNormalizedUser(sock.user?.id)) continue;
      const ahora = Date.now();
      this.sql.exec("INSERT OR IGNORE INTO perdidos (sesion, id, jid, contacto, mio, fecha, nombre, motivo, proximo) VALUES (?,?,?,?,?,?,'','leido',?)", nombre, k.id, k.remoteJid, contacto, k.fromMe ? 1 : 0, Math.floor(ahora / 1000), ahora + MINUTO);
    }
  }

  /** WhatsApp a veces esconde el teléfono detrás de un «lid»: el CRM usa siempre el teléfono si se conoce. */
  async quienEs(sock, k) {
    const tel = k.remoteJid.endsWith('@lid') && (k.remoteJidAlt || (await sock.signalRepository.lidMapping.getPNForLID(k.remoteJid).catch(() => null)));
    return jidNormalizedUser(tel || k.remoteJid);
  }

  contarPerdido(nombre, x, nota) {
    this.avisar(nombre, x.id, { event: 'message.any', session: nombre, payload: { id: x.id, from: x.mio ? '' : x.contacto, to: x.mio ? x.contacto : '', fromMe: !!x.mio, timestamp: x.fecha, body: '', hasMedia: false, archivo: nota, _data: { pushName: x.mio ? '' : x.nombre } } });
  }

  /** Baileys ya lo pidió una vez al llegar. Si al minuto no hay respuesta, el CRM lo muestra como pendiente y se sigue pidiendo durante un día. */
  async pedirPerdidos() {
    const ahora = Date.now();
    for (const x of this.sql.exec('SELECT * FROM perdidos WHERE llego=0 AND proximo<=? ORDER BY proximo LIMIT 20', ahora).toArray()) {
      const v = this.vivos.get(x.sesion);
      if (v?.estado !== 'CONECTADO') continue;
      if (!x.intentos && x.motivo !== 'leido') this.contarPerdido(x.sesion, x, SIN_ABRIR);
      const falta = x.motivo === 'leido' && x.intentos >= 2 ? 0 : ESPERAS[x.intentos + 1];
      this.sql.exec('UPDATE perdidos SET intentos=intentos+1, proximo=? WHERE sesion=? AND id=?', falta ? ahora + falta * MINUTO : Number.MAX_SAFE_INTEGER, x.sesion, x.id);
      await this.preguntar(v.sock, 'PLACEHOLDER_MESSAGE_RESEND', { placeholderMessageResendRequest: [{ messageKey: { remoteJid: x.jid, fromMe: !!x.mio, id: x.id } }] }).catch((e) => mudo.error(e, 'perdidos'));
    }
  }

  /** Anota cómo se llama cada contacto. El de la agenda manda sobre el que la persona se puso en WhatsApp. */
  nombres(nombre, lista, agenda = 0) {
    let nuevos = 0;
    for (const [c, n] of lista) {
      nuevos += this.sql.exec(`INSERT INTO contactos (sesion, contacto, nombre, agenda) VALUES (?1,?2,?3,?4) ON CONFLICT DO UPDATE SET nombre=?3, agenda=?4
        WHERE nombre<>?3 AND (agenda=0 OR ?4=1)`, nombre, c, n, agenda).rowsWritten ? 1 : 0;
    }
    const v = this.vivos.get(nombre);
    if (!nuevos || !v || deRuta(nombre)) return;
    clearTimeout(v.relojNombres);
    v.relojNombres = setTimeout(() => {
      const todos = this.sql.exec("SELECT contacto, nombre FROM contactos WHERE sesion=? AND nombre<>'' ORDER BY contacto", nombre).toArray();
      for (let k = 0; k < todos.length; k += 500) this.avisar(nombre, 'nombres' + k, { event: 'history', session: nombre, payload: { nombres: Object.fromEntries(todos.slice(k, k + 500).map((x) => [x.contacto, x.nombre])) } });
    }, 5000);
  }

  async agenda(nombre, sock, contactos) {
    if (!this.sesion(nombre)?.clave) return;
    const lista = [];
    for (const c of contactos) {
      if (!c.name || !persona(c.id)) continue;
      const tel = c.phoneNumber || (c.id.endsWith('@lid') && (await sock.signalRepository.lidMapping.getPNForLID(c.id).catch(() => null)));
      lista.push([jidNormalizedUser(tel || c.id), String(c.name).slice(0, 80)]);
    }
    this.nombres(nombre, lista, 1);
  }

  /** Pone de primero el último mensaje de cada chat: así aparecen todos enseguida y lo demás entra después. */
  adelantar(nombre) {
    const ultimo = new Map();
    for (const { aviso } of this.sql.exec('SELECT aviso FROM tandas WHERE sesion=? AND n>0', nombre))
      for (const m of JSON.parse(aviso).payload.mensajes || []) if (!(ultimo.get(m.contacto)?.fecha >= m.fecha)) ultimo.set(m.contacto, m);
    const lista = [...ultimo.values()].sort((a, b) => b.fecha - a.fecha);
    let n = Math.min(0, this.sql.exec('SELECT IFNULL(MIN(n),0) m FROM tandas').one().m);
    for (let i = 0; i < lista.length; i += 100) this.sql.exec('INSERT INTO tandas (n, sesion, aviso) VALUES (?,?,?)', --n, nombre, JSON.stringify({ event: 'history', session: nombre, payload: { portada: 1, mensajes: lista.slice(i, i + 100) } }));
  }

  /** Diez tandas por vuelta, por turnos entre los números. Si el CRM ya gastó su cupo del día, se espera media hora y se sigue. */
  async entregarViejos() {
    const tope = this.pausa > Date.now() ? 0 : Number.MAX_SAFE_INTEGER; // las adelantadas tienen número negativo y no esperan
    const turnos = this.sql.exec('SELECT n, n<0 AS ya, ROW_NUMBER() OVER (PARTITION BY sesion, n<0 ORDER BY ABS(n)) AS turno FROM tandas WHERE n<? ORDER BY ya DESC, turno, ABS(n) LIMIT 10', tope).toArray();
    for (const { n } of turnos) {
      const f = this.sql.exec('SELECT t.n, t.aviso, t.sesion, s.clave FROM tandas t JOIN sesiones s ON s.nombre=t.sesion WHERE t.n=?', n).toArray()[0];
      if (!f) continue;
      // Cada chat entra ya con su nombre.
      const a = JSON.parse(f.aviso), nombres = {};
      for (const c of new Set((a.payload.mensajes || []).map((m) => m.contacto))) {
        const x = this.sql.exec("SELECT nombre FROM contactos WHERE sesion=? AND contacto=? AND nombre<>''", f.sesion, c).toArray()[0];
        if (x) nombres[c] = x.nombre;
      }
      Object.assign(a.payload, { nombres: { ...a.payload.nombres, ...nombres } });
      const r = await this.alCrm({ sesion: f.sesion, clave: f.clave, aviso: JSON.stringify(a) });
      if (r.status === 429) this.pausa = Date.now() + 1800000;
      if (!r.ok) return mudo.error({ message: r.status + ' ' + r.causa }, 'tandas');
      this.sql.exec('DELETE FROM tandas WHERE n=?', f.n);
      // Un chat que acaba de entrar al CRM todavía no tiene sus etiquetas.
      if (!this.sql.exec('SELECT 1 FROM tandas WHERE sesion=? AND (n<0 OR ?>0) LIMIT 1', f.sesion, f.n).toArray().length) this.etiquetar(f.sesion, this.conectar(f.sesion));
    }
  }

  async alCrm({ sesion, clave, aviso }) {
    const r = await (deRuta(sesion) ? this.env.DIRUTA : this.env.CRM).fetch('https://crm/entrada/whatsapp', { method: 'POST', body: aviso, headers: { 'content-type': 'application/json', 'x-webhook-hmac': await firmar(clave, aviso) } }).catch((e) => new Response(e.message, { status: 503 }));
    return { ok: r.ok, status: r.status, causa: (await r.text()).slice(0, 150) };
  }

  async llegaron(nombre, sock, mensajes) {
    const yo = jidNormalizedUser(sock.user?.id);
    for (const m of mensajes) {
      const k = m.key || {}, sinAbrir = !m.message && m.messageStubType === proto.WebMessageInfo.StubType.CIPHERTEXT;
      let c = contenido(m.message, k);
      if (!k.id || !persona(k.remoteJid)) continue;
      this.sql.exec('INSERT OR IGNORE INTO vistos (sesion, id, fecha) VALUES (?,?,?)', nombre, k.id, Date.now());
      if (!c && !sinAbrir) {
        const tipo = desconocido(m.message);
        if (!tipo) continue;
        console.log('tipo sin leer', tipo);
        c = { texto: '', archivo: false, aviso: RARO };
      }
      const contacto = await this.quienEs(sock, k);
      if (contacto === yo) continue;
      if (sinAbrir) {
        if (this.sesion(nombre)?.clave) this.anotarPerdido(nombre, m, contacto, Number(m.messageTimestamp) || Math.floor(Date.now() / 1000));
        continue;
      }
      this.sql.exec('UPDATE perdidos SET llego=1 WHERE sesion=? AND id=?', nombre, k.id);
      if (c.ficha && this.sesion(nombre)?.clave) this.anotarArchivo(nombre, c.ficha);
      const fecha = Number(m.messageTimestamp) || Math.floor(Date.now() / 1000);
      if (this.avisar(nombre, k.id, { event: 'message.any', session: nombre, payload: {
        id: k.id, from: k.fromMe ? yo : contacto, to: k.fromMe ? contacto : yo, fromMe: !!k.fromMe, timestamp: fecha, body: c.texto, hasMedia: c.archivo, archivo: c.aviso, _data: { pushName: k.fromMe ? '' : this.sql.exec('SELECT nombre FROM contactos WHERE sesion=? AND contacto=?', nombre, contacto).toArray()[0]?.nombre || m.pushName || '' },
      } })) {
        this.contar(nombre, 'mensajes');
        // Primer mensaje de un chat que ya tenía etiqueta: se le pone también en el CRM.
        if (this.sql.exec('SELECT 1 FROM marcados WHERE sesion=? AND contacto=? LIMIT 1', nombre, contacto).toArray().length
          && this.sql.exec('INSERT OR IGNORE INTO contactos (sesion, contacto) VALUES (?,?)', nombre, contacto).rowsWritten) this.etiquetar(nombre, this.vivos.get(nombre));
        continue;
      }
      const r = this.sql.exec('INSERT OR IGNORE INTO mensajes (id, sesion, contacto, nombre, texto, mio, fecha) VALUES (?,?,?,?,?,?,?)',
        k.id, nombre, contacto, k.fromMe ? '' : m.pushName || '', c.texto || '(archivo)', k.fromMe ? 1 : 0, fecha * 1000);
      if (r.rowsWritten) this.contar(nombre, 'mensajes');
    }
  }

  /** Solo se le responde a quien escribió primero. */
  /** Pregunta a WhatsApp si ese teléfono tiene cuenta. No le escribe. */
  async existe(nombre, telefono) {
    const v = this.sesion(nombre) && this.vivos.get(nombre);
    if (v?.estado !== 'CONECTADO') return { error: 'El número no está conectado.' };
    const r = await v.sock.onWhatsApp(telefono + '@s.whatsapp.net').catch(() => null);
    return r ? { numberExists: r.some((x) => x.exists) } : { error: 'WhatsApp no contestó. Intenta otra vez.' };
  }

  async responder(nombre, contacto, texto, foto, otro) {
    const v = this.sesion(nombre) && this.vivos.get(nombre);
    if (!v || v.estado !== 'CONECTADO') return { error: 'El número no está conectado.' };
    // El CRM ya solo deja responder dentro de una conversación que existe.
    if (!this.sesion(nombre).clave && !this.sql.exec('SELECT 1 FROM mensajes WHERE sesion=? AND contacto=? AND mio=0 LIMIT 1', nombre, contacto).toArray().length) return { error: 'Esa persona todavía no ha escrito.' };
    let r, archivo = '';
    if (otro) {
      let m;
      try { m = await subirArchivo(v.sock, otro, texto); } catch (e) { return { error: e.message }; }
      const message = proto.Message.fromObject(m);
      r = { message, key: { id: await v.sock.relayMessage(contacto, message, {}) } };
      // Para que también se pueda abrir desde el CRM.
      const [tipo] = Object.keys(m), f = fichaDe(tipo, m[tipo], { id: r.key.id, remoteJid: contacto, fromMe: true });
      if (f) { this.anotarArchivo(nombre, f.ficha); archivo = f.aviso; }
    } else if (foto) {
      let imageMessage;
      try { imageMessage = await subirFoto(v.sock, foto, texto); } catch (e) { return { error: e.message }; }
      const message = proto.Message.fromObject({ imageMessage });
      r = { message, key: { id: await v.sock.relayMessage(contacto, message, {}) } };
    } else r = await v.sock.sendMessage(contacto, { text: texto }, { linkPreview: null });
    this.sql.exec('INSERT OR REPLACE INTO enviados (id, sesion, m, fecha) VALUES (?,?,?,?)', r.key.id, nombre, Buffer.from(proto.Message.encode(r.message).finish()).toString('base64'), Date.now());
    if (!this.sesion(nombre).clave) this.sql.exec('INSERT OR IGNORE INTO mensajes (id, sesion, contacto, nombre, texto, mio, fecha) VALUES (?,?,?,?,?,1,?)', r.key.id, nombre, contacto, '', texto || '(archivo)', Date.now());
    return { id: r.key.id, archivo };
  }

  /** Cada 50 segundos: mantiene encendido el objeto, reconecta y anota si estaba conectado. */
  async alarm() {
    const unidos = this.sql.exec('SELECT nombre FROM sesiones WHERE unido=1').toArray();
    for (const { nombre } of unidos) this.contar(nombre, this.conectar(nombre).estado === 'CONECTADO' ? 'bien' : 'mal');
    this.sql.exec('DELETE FROM enviados WHERE fecha<?', Date.now() - 2 * DIA);
    this.sql.exec('DELETE FROM mensajes WHERE fecha<?', Date.now() - 7 * DIA);
    for (const { nombre } of this.sql.exec("SELECT nombre FROM sesiones WHERE unido=1 AND clave<>'' AND portada=0 AND creado<?", Date.now() - 600000).toArray()) {
      this.sql.exec('UPDATE sesiones SET portada=1 WHERE nombre=?', nombre);
      this.adelantar(nombre);
      this.etiquetar(nombre, this.conectar(nombre));
    }
    if (!(this.limpio > Date.now() - DIA)) { this.limpio = Date.now(); this.sql.exec('DELETE FROM vistos WHERE fecha<?', Date.now() - 14 * DIA); }
    this.sql.exec('DELETE FROM perdidos WHERE fecha<?', Math.floor((Date.now() - 14 * DIA) / 1000));
    await this.pedirPerdidos().catch((e) => mudo.error(e, 'perdidos'));
    await this.entregar();
    await this.entregarViejos().catch((e) => mudo.error(e, 'tandas'));
    if (unidos.length || this.vivos.size) await this.ctx.storage.setAlarm(Date.now() + PULSO);
  }
}

const objeto = (env) => env.NUMEROS.get(env.NUMEROS.idFromName('todos'));
const di = (o, status = 200) => Response.json(o, { status });

/** Puerta del CRM, con las mismas rutas de WAHA. No tiene dirección pública: solo le llega el servidor del CRM. */
export class ParaElCrm extends WorkerEntrypoint {
  async fetch(req) {
    const [, , a, b] = new URL(req.url).pathname.split('/').map(decodeURIComponent), m = req.method, n = objeto(this.env);
    if (a === 'sessions' && !b && m === 'POST') {
      const { name, config } = await req.json(), r = await n.agregar(name, 'crm', config.webhooks[0].hmac.key);
      return r.error ? di(r, 409) : di({ name, status: 'STARTING' }, 201);
    }
    if (a === 'contacts' && b === 'check-exists' && m === 'GET') {
      const q = new URL(req.url).searchParams, r = await n.existe(q.get('session'), String(q.get('phone')).replace(/\D/g, ''));
      return di(r, r.error ? 503 : 200);
    }
    if (a === 'sendText' && m === 'POST') {
      const { session, chatId, text } = await req.json(), r = await n.responder(session, String(chatId).replace(/@c\.us$/, '@s.whatsapp.net'), String(text));
      return di(r, r.error ? 503 : 201);
    }
    if (a === 'sendImage' && m === 'POST') {
      const { session, chatId, caption, file, mini, ancho, alto } = await req.json();
      const r = await n.responder(session, String(chatId).replace(/@c\.us$/, '@s.whatsapp.net'), String(caption || ''), { datos: String(file.data), mini, ancho, alto });
      return di(r, r.error ? 503 : 201);
    }
    if (a === 'sendArchivo' && m === 'POST') {
      const { session, chatId, caption, archivo } = await req.json();
      const r = await n.responder(session, String(chatId).replace(/@c\.us$/, '@s.whatsapp.net'), String(caption || ''), null, archivo);
      return di(r, r.error ? 503 : 201);
    }
    if (a === 'traer' && m === 'POST') {
      const { session, ...pedido } = await req.json(), r = await n.traer(session, { ...pedido, contacto: String(pedido.contacto).replace(/@c\.us$/, '@s.whatsapp.net') });
      return di(r, r.error ? 503 : 200);
    }
    if (a === 'repasar' && m === 'POST') {
      const { session, chats } = await req.json(), r = await n.repasar(session, chats);
      return di(r, r.error ? 503 : 200);
    }
    if (a === 'archivo' && m === 'GET') {
      // Los bytes pasan por aquí y no por el objeto que sostiene las conexiones, para no llenarle la memoria.
      const id = new URL(req.url).pathname.split('/')[4], rango = req.headers.get('range');
      let f = id && (await n.ficha(b, decodeURIComponent(id))), r = f && (await abrirArchivo(f, rango));
      if (r === 'vencido') { f = await n.renovarArchivo(b, f.id, f.d); r = f && (await abrirArchivo(f, rango)); }
      return r && r !== 'vencido' ? r : di({ error: 'Ese archivo ya no está en WhatsApp.' }, 404);
    }
    if (a === 'sessions' && m === 'DELETE') return di(await n.quitar(b));
    const r = await n.estado(a === 'sessions' ? b : a);
    if (!r) return di({ error: 'Ese número ya no está. Quítalo y agrégalo otra vez.' }, 404);
    if (a !== 'sessions') return r.qr ? di({ mimetype: 'image/svg+xml', data: btoa(r.qr) }) : di({ error: 'Todavía no hay código.' }, 404);
    return di({ name: b, status: { CONECTADO: 'WORKING', QR: 'SCAN_QR_CODE' }[r.estado] || 'STARTING', tandas: r.tandas, paquetes: r.paquetes, chats: r.chats, etiquetados: r.etiquetados, sinchat: r.sinchat, falla: r.falla, perdidos: r.perdidos, repaso: r.repaso && { ...r.repaso, hechos: r.repaso.hechos.size } });
  }
}

/** Solo administradores, con la sesión que ya tienen abierta en Somos Aurita. Se le pregunta al CRM cada 5 minutos. */
const vistos = new Map();
async function puerta(env, req) {
  const llave = req.headers.get('authorization') || '';
  if (llave.length < 39) return { r: 401 };
  const visto = vistos.get(llave);
  if (visto && visto.hasta > Date.now()) return visto;
  const x = await env.CRM.fetch('https://crm/api/yo', { headers: { authorization: llave } }), u = await x.json();
  const r = !x.ok ? x.status : u.admin ? 200 : 403, v = { r, usuario: u.usuario || 'administrador', hasta: Date.now() + (r === 200 ? 300000 : 10000) };
  if (vistos.size > 100) vistos.clear();
  if (r < 500) vistos.set(llave, v);
  return v;
}

const NOMBRE = 'prueba';
const ERRORES = { 401: 'Entra de nuevo con tu usuario de Somos Aurita.', 403: 'Solo un administrador puede ver esta prueba.' };

async function atender(req, env) {
  if (new URL(req.url).pathname === '/renovar') return [200, { version: await objeto(env).renovar(env.VERSION.timestamp) }];
  if (new URL(req.url).pathname !== '/api/prueba' || !['GET', 'POST'].includes(req.method)) return [404, { error: 'No existe.' }];
  const { r: p, usuario } = await puerta(env, req);
  if (p !== 200) return [p, { error: ERRORES[p] || 'El CRM no contestó. Intenta de nuevo.' }];
  const n = objeto(env);
  if (!(await n.suyo(NOMBRE, usuario))) return [403, { error: 'Este número lo vinculó otra persona. Solo ella ve sus mensajes.' }];
  if (req.method === 'GET') return [200, await n.ver(NOMBRE)];
  const b = await req.json().catch(() => ({})), texto = String(b.texto || '').trim().slice(0, 2000);
  let r = { error: 'No existe.' };
  if (b.accion === 'conectar') r = await n.agregar(NOMBRE, usuario);
  if (b.accion === 'quitar') r = await n.quitar(NOMBRE);
  if (b.accion === 'responder') r = texto ? await n.responder(NOMBRE, String(b.contacto), texto) : { error: 'Escribe el mensaje.' };
  return [r.error ? 400 : 200, r];
}

export default {
  async fetch(req, env) {
    const headers = { 'access-control-allow-origin': env.ORIGEN, 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST', 'access-control-max-age': '86400', 'cache-control': 'no-store' };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    const [status, o] = await atender(req, env).catch((e) => { console.error(e.stack); return [500, { error: 'Algo falló. Intenta de nuevo.', causa: String(e.message).slice(0, 200) }]; });
    return Response.json(o, { status, headers });
  },
};
