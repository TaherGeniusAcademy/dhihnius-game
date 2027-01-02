/* =========================================================
   sw.js — Lightweight Safe Service Worker for Dhihnius PWA
   - Network-first for HTML/JS/CSS/JSON (always fresh updates)
   - Cache-first for local static images
   - NEVER caches Firebase, Auth, Firestore, or external TTS/APIs
   ========================================================= */
'use strict';

const CACHE_NAME = 'dhihnius-pwa-v20270102a';
const SHELL_ASSETS = [
  './manifest.json',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/genius-academy-logo.png'
];

self.addEventListener('install', function (event) {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(SHELL_ASSETS).catch(function () {});
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.map(function (key) {
          if (key !== CACHE_NAME && key.indexOf('dhihnius-pwa-') === 0) {
            return caches.delete(key);
          }
          return Promise.resolve();
        })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

function shouldBypassCache(url) {
  const href = url.href || '';
  const host = url.hostname || '';
  if (url.origin !== self.location.origin) return true;
  if (href.indexOf('firestore') !== -1 || href.indexOf('firebase') !== -1) return true;
  if (host.indexOf('googleapis.com') !== -1 || host.indexOf('gstatic.com') !== -1) return true;
  if (href.indexOf('translate_tts') !== -1) return true;
  return false;
}

self.addEventListener('fetch', function (event) {
  const req = event.request;
  if (!req || req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }

  if (shouldBypassCache(url)) return;

  const isStaticImage = /\.(png|jpe?g|webp|svg|ico)$/i.test(url.pathname);

  if (isStaticImage) {
    event.respondWith(
      caches.match(req).then(function (cached) {
        if (cached) return cached;
        return fetch(req).then(function (res) {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then(function (c) { c.put(req, copy).catch(function () {}); });
          }
          return res;
        });
      })
    );
    return;
  }

  // Network-first for HTML / JS / CSS / JSON so deployments appear immediately
  event.respondWith(
    fetch(req).then(function (res) {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE_NAME).then(function (c) { c.put(req, copy).catch(function () {}); });
      }
      return res;
    }).catch(function () {
      return caches.match(req);
    })
  );
});
