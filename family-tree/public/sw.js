'use strict';
// Eri-Fam service worker: makes the app installable, keeps the app shell available offline,
// and shows local notifications. It never caches /api (private data).
const CACHE = 'erifam-shell-v22';
const SHELL = ['/', '/style.css', '/i18n.js', '/phrases.js', '/translate.js', '/app.js', '/extras.js', '/feed.js', '/v4.js', '/social.js', '/v6.js', '/v7.js', '/v8.js', '/qrcode.js', '/v9.js', '/v11.js', '/editor.js', '/v13.js', '/v14.js', '/v15.js', '/v16.js', '/v17.js', '/v18.js', '/worldmap.js', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/logo.svg', '/favicon.svg'];

self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // network first (so updates arrive), fall back to the cached shell when offline
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok && (SHELL.includes(url.pathname) || e.request.mode === 'navigate')) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request.mode === 'navigate' ? '/' : e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request.mode === 'navigate' ? '/' : e.request)));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) if ('focus' in c) return c.focus();
    return self.clients.openWindow('/');
  }));
});

// Real push: the server sends an encrypted payload even when the app is closed.
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Eri-Fam', {
    body: d.body || '', tag: d.tag || 'erifam', icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', data: { url: d.url || '/' },
  }));
});
