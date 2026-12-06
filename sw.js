const CACHE_IMAGENES = 'zonapet-imagenes-v1';

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith('zonapet-imagenes-') && key !== CACHE_IMAGENES)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  const esImagenCatalogo =
    url.origin === self.location.origin &&
    /\/img\/[^/]+\.(webp|png|jpe?g)$/i.test(url.pathname);

  if (!esImagenCatalogo) return;

  event.respondWith(
    caches.open(CACHE_IMAGENES).then(async (cache) => {
      const enCache = await cache.match(event.request);
      if (enCache) return enCache;

      const respuesta = await fetch(event.request);
      if (respuesta && respuesta.ok) {
        cache.put(event.request, respuesta.clone());
      }
      return respuesta;
    })
  );
});
