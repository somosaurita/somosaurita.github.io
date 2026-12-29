// Muestra los avisos de DI RUTA aunque esté cerrada. No guarda páginas ni archivos.
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (ev) { ev.waitUntil(self.clients.claim()); });
self.addEventListener('push', function (ev) {
  var d = {};
  try { d = (ev.data && ev.data.json()) || {}; } catch (e) { /* aviso sin datos */ }
  ev.waitUntil(self.registration.showNotification(d.t || 'DI RUTA', { body: d.c || 'Hay una novedad en tus pedidos.', icon: '/diruta/icono.png', tag: 'diruta-' + (d.rol || '') + '-' + (d.pedido || 0), renotify: true, vibrate: [200, 100, 200], data: { rol: d.rol || '' } }));
});
self.addEventListener('notificationclick', function (ev) {
  var rol = ev.notification.data.rol, va = { jefe: '/?diruta', comercio: '/diruta/?comercio', repartidor: '/diruta/repartidor/' }[rol] || '/diruta/';
  ev.notification.close();
  ev.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (l) {
    // Si ya está abierta, se trae al frente. A Juan Pablo se le abre dentro de Somos Aurita.
    var v = l.filter(function (x) { var u = new URL(x.url); return x.frameType !== 'nested' && (rol === 'jefe' ? u.pathname === '/' || u.pathname === '/diruta/' && !/comercio/.test(u.search) : u.pathname === va.split('?')[0] && (rol !== 'comercio' || /comercio/.test(u.search))); })[0];
    if (!v) return self.clients.openWindow(va);
    if (rol === 'jefe') v.postMessage({ diruta: true });
    return v.focus();
  }));
});
