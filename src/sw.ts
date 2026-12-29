/// <reference lib="webworker" />
/**
 * Service worker unico dell'app:
 *  - cache dei file per apertura istantanea e funzionamento offline
 *  - ricezione delle notifiche push (Firebase Cloud Messaging)
 */
import { cleanupOutdatedCaches, precacheAndRoute, createHandlerBoundToURL } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst, StaleWhileRevalidate } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { initializeApp } from 'firebase/app';
import { getMessaging, onBackgroundMessage } from 'firebase/messaging/sw';

declare const self: ServiceWorkerGlobalScope;

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

// Tutte le pagine dell'app → index.html (tranne server e file)
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), { denylist: [/^\/__/, /^\/api\//, /^\/files\//, /^\/s\//] }));

// Foto e documenti: cache con scadenza, così le schede si riaprono anche senza rete
registerRoute(
  ({ url }) => url.origin === self.location.origin && url.pathname.startsWith('/files/'),
  new CacheFirst({ cacheName: 'allegati', plugins: [new ExpirationPlugin({ maxEntries: 400, maxAgeSeconds: 30 * 24 * 3600 })] }),
);
registerRoute(
  ({ url }) => url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com',
  new StaleWhileRevalidate({ cacheName: 'font' }),
);

self.addEventListener('message', (e) => {
  if (e.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

// --- Notifiche push ---
// Registrato PRIMA di Firebase, così ha la precedenza sul suo gestore del tocco.
// Tocco sulla notifica: porta in primo piano l'app già aperta, se c'è
self.addEventListener('notificationclick', (event) => {
  const link: string = event.notification?.data?.FCM_MSG?.fcmOptions?.link || event.notification?.data?.FCM_MSG?.data?.link || event.notification?.data?.link || '/';
  event.stopImmediatePropagation(); // gestiamo noi il tocco, non il gestore predefinito di Firebase
  event.notification.close();
  event.waitUntil((async () => {
    const url = new URL(link, self.location.origin).href;
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = windows.find((w) => new URL(w.url).origin === self.location.origin);
    if (existing) {
      try {
        await existing.focus();
        return await existing.navigate(url);
      } catch { /* finestra non controllata: ne apriamo una nuova */ }
    }
    return self.clients.openWindow(url);
  })());
});


// I messaggi arrivano con il blocco "notification": Firebase li mostra da solo
// e all'apertura porta al link indicato dal server (fcmOptions.link).
const app = initializeApp({
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
});
const messaging = getMessaging(app);
onBackgroundMessage(messaging, () => { /* mostrata automaticamente */ });

