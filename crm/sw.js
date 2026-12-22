// Muestra los avisos del CRM aunque Somos Aurita esté cerrado. El aviso llega sin datos del cliente. No guarda páginas ni archivos.
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (ev) { ev.waitUntil(self.clients.claim()); });
self.addEventListener('push', function (ev) {
  ev.waitUntil(self.registration.showNotification('Somos Aurita', { body: 'Tienes clientes esperando respuesta o una tarea para hoy.', icon: '/img/icono-192.png', badge: '/img/icono-192.png', tag: 'crm', renotify: true }));
});
self.addEventListener('notificationclick', function (ev) {
  ev.notification.close();
  ev.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (l) {
    return l.length ? l[0].focus() : self.clients.openWindow('/?crm');
  }));
});
