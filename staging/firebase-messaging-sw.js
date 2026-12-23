importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey:"AIzaSyD_t1YLxXZG932zBCX9neP802qQETtVPdU",
  authDomain:"proton-egypt-staging.firebaseapp.com",
  projectId:"proton-egypt-staging",
  storageBucket:"proton-egypt-staging.firebasestorage.app",
  messagingSenderId:"525119750974",
  appId:"1:525119750974:web:e2e913b738c717ab6686e7"
});

const messaging = firebase.messaging();
const CACHE_NAME = 'proton-egypt-shell-v2';

messaging.onBackgroundMessage(function(payload){
  const title = (payload.notification && payload.notification.title) || 'Proton Egypt';
  const body  = (payload.notification && payload.notification.body)  || '';
  const scope = self.registration.scope;
  const icon  = (payload.notification && payload.notification.icon) || new URL('icon-192x192.png', scope).href;
  const link  = (payload.data && payload.data.url) || scope;
  return self.registration.showNotification(title, {
    body, icon,
    badge: new URL('icon-72x72.png', scope).href,
    tag: 'proton-notif',
    data: { url: link },
    vibrate: [200,100,200],
    requireInteraction: false
  });
});

self.addEventListener('install', function(event) {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(function(cache) {
      return cache.addAll([new URL('./', self.registration.scope).href]);
    }).catch(function() {})
  );
});

self.addEventListener('activate', function(event) {
  event.waitUntil(
    caches.keys().then(function(keys) {
      return Promise.all(keys.filter(function(key) {
        return key !== CACHE_NAME;
      }).map(function(key) {
        return caches.delete(key);
      }));
    }).then(function() {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function(event) {
  if (event.request.method !== 'GET') return;
  // r20.4: الصفحة الرئيسية تُطلب دائماً بالتحقق من الخادم (no-cache) حتى يصل كل تحديث فوراً بدل انتظار ذاكرة المتصفح ~10 دقائق
  const nav = event.request.mode === 'navigate';
  event.respondWith(
    (nav ? fetch(event.request.url, { cache: 'no-cache', credentials: 'same-origin' }) : fetch(event.request)).then(function(response) {
      if (response && response.ok && new URL(event.request.url).origin === self.location.origin) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(function(cache) {
          cache.put(event.request, copy);
        }).catch(function() {});
      }
      return response;
    }).catch(function() {
      return caches.match(event.request);
    })
  );
});

self.addEventListener('notificationclick', function(event){
  event.notification.close();
  let url = 'https://protonegypt.github.io/Proton-Egypt/staging/';
  try {
    const u = new URL((event.notification.data && event.notification.data.url) || '', self.registration.scope);
    if (u.origin === self.location.origin) url = u.href; // لا تفتح روابط خارج النطاق
  } catch(_u) {}
  event.waitUntil(
    clients.matchAll({type:'window',includeUncontrolled:true}).then(function(list){
      for(var c of list){ if(c.url === url && 'focus' in c) return c.focus(); }
      if(clients.openWindow) return clients.openWindow(url);
    })
  );
});
