// Service worker mínimo: permite instalar los cursos como app. No guarda nada en caché
// (los videos y el aula siempre se piden al servidor, así nadie ve contenido viejo).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
