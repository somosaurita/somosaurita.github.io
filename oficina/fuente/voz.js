// Voz directa de un aparato al otro. Quien queda lejos o fuera de la oficina cerrada deja de recibirla: se corta desde quien habla, no solo desde quien oye.
const IOS = (() => { const a = document.createElement('audio'); a.volume = 0.5; return a.volume !== 0.5; })(); // allá el volumen no se deja tocar
export function crearVoz({ yo, hielo, enviar, alHablar, alEstado }) {
  const pares = new Map(); let pista = null, flujo = null, ctx = null, medir = 0, habla = false, bajo = 0, trabado = false;
  const audio = () => { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state !== 'running') ctx.resume().catch(() => {}); return ctx; };
  const tocar = (p) => p.el.play().then(() => { if (trabado) { trabado = false; alEstado(); } }).catch((e) => { if (e.name === 'NotAllowedError') { trabado = true; alEstado(); } });
  const destrabar = () => { if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); if (trabado) pares.forEach(tocar); };
  addEventListener('pointerdown', destrabar);
  const subir = (p) => { const t = p.pc.getTransceivers()[0], q = p.vol > 0 ? pista : null; if (t && t.sender.track !== q) t.sender.replaceTrack(q).catch(() => {}); };
  const sonar = (p) => { if (p.gana) p.gana.gain.setTargetAtTime(p.vol, ctx.currentTime, 0.08); else p.el.volume = p.vol; };
  function abrir(id, s, ofrece) {
    const pc = new RTCPeerConnection({ iceServers: hielo }), p = { id, s, pc, vol: 0, cola: [], el: document.createElement('audio'), nace: Date.now() };
    p.el.autoplay = true; p.el.setAttribute('playsinline', ''); pares.set(id, p);
    pc.onicecandidate = (e) => { if (e.candidate) enviar(id, { s, c: e.candidate.toJSON() }); };
    pc.ontrack = (e) => {
      const m = new MediaStream([e.track]); p.el.srcObject = m;
      if (IOS) { const c = audio(); p.el.muted = true; p.gana = c.createGain(); p.gana.gain.value = 0; c.createMediaStreamSource(m).connect(p.gana).connect(c.destination); }
      sonar(p); tocar(p);
    };
    pc.onconnectionstatechange = () => { if (pares.get(id) !== p) return; if (pc.connectionState === 'connected') { p.listo = true; p.veces = 0; } else if (pc.connectionState === 'failed') caer(p); alEstado(); };
    if (ofrece) { pc.addTransceiver('audio', { direction: 'sendrecv' }); (async () => { try { await pc.setLocalDescription(await pc.createOffer()); enviar(id, { s, o: pc.localDescription.sdp }); } catch (e) { console.warn('voz', e); } })(); }
    return p;
  }
  const fallas = new Map();
  function cerrar(p) { if (pares.get(p.id) === p) pares.delete(p.id); p.pc.onconnectionstatechange = null; p.pc.close(); p.el.srcObject = null; }
  function caer(p) { cerrar(p); fallas.set(p.id, (fallas.get(p.id) || 0) + 1); p.espera = 0; if (yo > p.id) enviar(p.id, { otra: 1 }); alEstado(); }
  return {
    /** Al volver la conexión: líneas nuevas, el micrófono sigue como estaba. */
    renovar(id, h) { [...pares.values()].forEach(cerrar); fallas.clear(); yo = id; hielo = h; },
    /** l: [{ id, vol }] de todos los que están; aquí se decide con quién hay línea. */
    actualizar(l) {
      const t = Date.now(), vistos = new Set();
      for (const { id, vol } of l) {
        vistos.add(id); let p = pares.get(id);
        if (!p) { if (!vol || yo > id || (fallas.get(id) || 0) > 6) continue; p = abrir(id, Math.random().toString(36).slice(2, 10), true); }
        if (p.vol !== vol) { p.vol = vol; sonar(p); } subir(p);
        if (vol) p.solo = 0; else if (!p.solo) p.solo = t; else if (t - p.solo > 8000) { cerrar(p); continue; }
        if (vol && !p.listo && t - p.nace > 9000 && yo < id) caer(p);
      }
      for (const p of [...pares.values()]) if (!vistos.has(p.id)) cerrar(p);
      for (const id of [...fallas.keys()]) if (!l.some((x) => x.id === id && x.vol)) fallas.delete(id);
    },
    async senal(id, d) {
      let p = pares.get(id);
      try {
        if (d.otra) { if (p) cerrar(p); return; }
        if (d.o) {
          if (yo < id) return; if (p) cerrar(p); p = abrir(id, d.s, false);
          await p.pc.setRemoteDescription({ type: 'offer', sdp: d.o }); p.pc.getTransceivers()[0].direction = 'sendrecv';
          await p.pc.setLocalDescription(await p.pc.createAnswer()); enviar(id, { s: d.s, r: p.pc.localDescription.sdp });
        } else if (!p || p.s !== d.s) return;
        else if (d.r) await p.pc.setRemoteDescription({ type: 'answer', sdp: d.r });
        else if (d.c) { if (!p.pc.remoteDescription) { p.cola.push(d.c); return; } await p.pc.addIceCandidate(d.c); return; }
        for (const c of p.cola.splice(0)) await p.pc.addIceCandidate(c);
      } catch (e) { console.warn('voz', e); }
    },
    despertar: audio,
    async microfono(si) {
      clearInterval(medir); if (habla) { habla = false; alHablar(false); }
      if (!si) { if (flujo) flujo.getTracks().forEach((t) => t.stop()); flujo = pista = null; pares.forEach(subir); return false; }
      flujo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); pista = flujo.getAudioTracks()[0]; pares.forEach(subir);
      const c = audio(), a = c.createAnalyser(), b = new Float32Array(512); a.fftSize = 512; c.createMediaStreamSource(flujo).connect(a);
      medir = setInterval(() => { a.getFloatTimeDomainData(b); let s = 0; for (const v of b) s += v * v; const n = Math.sqrt(s / b.length) > 0.018; if (n) bajo = 0; else bajo++; const h = n || (habla && bajo < 5); if (h !== habla) { habla = h; alHablar(h); } }, 120);
      return true;
    },
    alTerminar(f) { if (pista) pista.onended = f; },
    encendido: () => !!pista, trabado: () => trabado,
    lineas: () => [...pares.values()].map((p) => ({ id: p.id, vol: p.vol, estado: p.pc.connectionState, pc: p.pc })),
    sinLinea: () => [...fallas].filter(([id, n]) => n > 1 && !(pares.get(id) || {}).listo).map(([id]) => id),
    cerrar() { this.microfono(false); removeEventListener('pointerdown', destrabar); [...pares.values()].forEach(cerrar); fallas.clear(); },
  };
}
