// Service worker de SIGET.
// Estrategia:
//  * Interfaz (HTML, CSS, JS, íconos): se guarda en caché para abrir rápido y funcionar como app.
//  * API (/api/...): SIEMPRE va a la red y NUNCA se guarda en caché. El inventario debe ser el
//    dato real de la base de datos; mostrar existencias viejas sería un error de negocio.
const VERSION = 'siget-v4';
const INTERFAZ = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/css/estilos.css',
  '/js/app.js',
  '/js/api.js',
  '/js/ui.js',
  '/js/views/login.js',
  '/js/views/panel.js',
  '/js/views/productos.js',
  '/js/views/producto.js',
  '/js/views/formularios.js',
  '/js/views/movimientos.js',
  '/js/views/auditorias.js',
  '/js/views/usuarios.js',
  '/js/views/bitacora.js',
  '/icons/icono.svg',
  '/icons/icono-96.png',
  '/icons/icono-192.png',
  '/icons/icono-512.png',
];

self.addEventListener('install', (evento) => {
  evento.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(INTERFAZ)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches.keys()
      .then((claves) => Promise.all(claves.filter((c) => c !== VERSION).map((c) => caches.delete(c))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (evento) => {
  const url = new URL(evento.request.url);
  if (evento.request.method !== 'GET' || url.origin !== self.location.origin) return;

  // Datos: solo red.
  if (url.pathname.startsWith('/api/')) return;

  // Interfaz: red primero (para recibir actualizaciones) y caché si no hay conexión.
  evento.respondWith(
    fetch(evento.request)
      .then((respuesta) => {
        if (respuesta.ok) {
          const copia = respuesta.clone();
          caches.open(VERSION).then((cache) => cache.put(evento.request, copia));
        }
        return respuesta;
      })
      .catch(async () => (await caches.match(evento.request)) ?? caches.match('/index.html')),
  );
});
