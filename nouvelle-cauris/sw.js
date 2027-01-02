/* Cauris, service worker : l'appli s'ouvre sans réseau.
   Les données ne passent jamais par ici : elles restent dans le stockage du téléphone. */
const VERSION = 'cauris-2027-01-04y';
const SHELL = [
  './', './index.html', './app.css', './app.js', './xlsx.js', './manifest.webmanifest',
  './icons/apple-touch-icon.png', './icons/icon-192.png', './icons/icon-512.png', './icons/favicon-32.png',
  './icons/acc-wave.png', './icons/acc-om.png', './icons/acc-djamo.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== 'cauris-fonts').map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Polices Google : cache puis réseau
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open('cauris-fonts').then(c => c.match(req).then(hit => {
      const net = fetch(req).then(res => { if (res.ok || res.type === 'opaque') c.put(req, res.clone()); return res; }).catch(() => hit);
      return hit || net;
    })));
    return;
  }
  if (url.origin !== location.origin) return;
  if (url.pathname.includes('/api/')) return; // sauvegarde en ligne : toujours le réseau, jamais le cache

  // Navigation (y compris ?montant=... pour la saisie rapide) : la page de l'appli
  if (req.mode === 'navigate') {
    e.respondWith(caches.open(VERSION).then(c => c.match('./index.html').then(hit => {
      const net = fetch('./index.html', {cache: 'no-cache'}).then(res => { if (res.ok) c.put('./index.html', res.clone()); return res; }).catch(() => hit);
      return hit || net;
    })));
    return;
  }

  // Fichiers de l'appli : cache d'abord, mise à jour en arrière-plan
  e.respondWith(caches.open(VERSION).then(c => c.match(req, {ignoreSearch: true}).then(hit => {
    const net = fetch(req).then(res => { if (res.ok) c.put(req, res.clone()); return res; }).catch(() => hit);
    return hit || net;
  })));
});
