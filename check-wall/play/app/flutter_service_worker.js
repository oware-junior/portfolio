self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('flutter-')) await caches.delete(k);
  await self.registration.unregister();
})()));
