// Puente entre la pantalla de Conciliación y el conector.
window.addEventListener('message', (ev) => {
  if (ev.source !== window || ev.origin !== location.origin || !ev.data || !/^conector-(hola|conectar)$/.test(ev.data.tipo)) return;
  chrome.runtime.sendMessage({ tipo: ev.data.tipo, llave: ev.data.llave }, (r) => { if (r) window.postMessage(r, location.origin); });
});
chrome.runtime.sendMessage({ tipo: 'conector-hola' }, (r) => { if (r) window.postMessage(r, location.origin); });
