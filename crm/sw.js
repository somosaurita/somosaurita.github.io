// Muestra los avisos del CRM aunque Somos Aurita esté cerrado. Llegan cifrados y solo traen cifras: nunca el nombre ni el mensaje del cliente. No guarda páginas ni archivos.
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (ev) { ev.waitUntil(self.clients.claim()); });
function rato(ms) { var m = Math.round(ms / 60000); return m < 60 ? m + ' minutos' : m < 1440 ? Math.round(m / 60) + (m < 90 ? ' hora' : ' horas') : Math.round(m / 1440) + (m < 2160 ? ' día' : ' días'); }
function clientes(n) { return n === 1 ? '1 cliente' : n + ' clientes'; }
function texto(d) {
  var marca = { aura: ' de AURA', italiana: ' de Italiana' }[d.marca] || '', va = d.n === 1 ? ' lleva ' : ' esperan. El más viejo lleva ';
  if (d.t === 'nuevo') return [d.n === 1 ? 'Mensaje nuevo' + marca : d.n + ' chats con mensajes nuevos', 'Tócalo para responder.'];
  if (d.t === 'espera') return [clientes(d.n) + (d.n === 1 ? ' espera tu respuesta' : ' esperan tu respuesta'), (d.n === 1 ? 'Lleva ' : 'El más viejo lleva ') + rato(d.hace) + '.'];
  if (d.t === 'tarea') return [d.n === 1 ? 'Tienes una tarea para ahora' : 'Tienes ' + d.n + ' tareas para ahora', 'Tócalo para ver al cliente.'];
  if (d.t === 'equipo') return [clientes(d.n) + ' del equipo' + (d.n === 1 ? ' pasó' : ' pasaron') + ' 1 hora sin respuesta', 'En total hay ' + d.total + ' esperando más de una hora.'];
  if (d.t === 'recordar') return [(d.de || 'Tu supervisor') + ' te recuerda responder', clientes(d.n) + va + rato(d.hace) + '.'];
  if (d.t === 'caida') return [d.n === 1 ? 'Se desconectó ' + ({ whatsapp: 'el WhatsApp de ', instagram: 'Instagram ', facebook: 'Facebook ', tiktok: 'TikTok ' }[d.tipo] || '') + d.nombre : 'Hay ' + d.n + ' cuentas desconectadas', 'No entran ni salen mensajes. Abre el CRM para volver a conectar.'];
  if (d.t === 'cajas') return ['POS Gold cerró la sesión de las cajas', 'Toca aquí y escribe las letras para que las cajas sigan al día.'];
  return ['Somos Aurita', 'Tienes clientes esperando respuesta o una tarea para hoy.'];
}
self.addEventListener('push', function (ev) {
  var d = {};
  try { d = (ev.data && ev.data.json()) || {}; } catch (e) { /* aviso sin cifras */ }
  var t = texto(d);
  ev.waitUntil(self.registration.showNotification(t[0], { body: t[1], icon: '/img/icono-192.png', badge: '/img/icono-192.png', tag: 'crm-' + (d.t || 'crm'), renotify: true, data: { chat: d.id || 0, marca: d.marca || '', cajas: d.t === 'cajas' } }));
});
self.addEventListener('notificationclick', function (ev) {
  var d = ev.notification.data || {};
  ev.notification.close();
  ev.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (l) {
    // La ventana de afuera: el CRM también cuenta como una, pero va dentro de ella.
    var v = l.filter(function (x) { return x.frameType !== 'nested'; })[0];
    if (!v && d.cajas) return self.clients.openWindow('/?conciliacion');
    if (!v) return self.clients.openWindow('/?crm' + (d.chat ? '=' + d.marca + '.' + d.chat : ''));
    if (d.chat || d.cajas) v.postMessage(d);
    return v.focus();
  }));
});
