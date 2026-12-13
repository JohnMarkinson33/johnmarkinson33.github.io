// finTB service worker — MUSÍ byť samostatný súbor (blob:/inline Chrome odmieta)
const CACHE = 'fintb-v187';
const CORE = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './js/pwa.js?v=187',
  './css/base.css?v=187',
  './css/analyza.css?v=187',
  './css/detail.css?v=187',
  './css/data.css?v=187',
  './css/pohladavky.css?v=187',
  './css/report.css?v=187',
  './js/store.js?v=187',
  './js/bank-sync.js?v=187',
  './js/inbox.js?v=187',
  './js/reconcile.js?v=187',
  './js/pdf-report.js?v=187',
  './js/xlsx-export.js?v=187',
  './js/state.js?v=187',
  './js/parsers.js?v=187',
  './js/merge.js?v=187',
  './js/bulk.js?v=187',
  './js/subcat.js?v=187',
  './js/analytics-core.js?v=187',
  './js/file-import.js?v=187',
  './js/nav.js?v=187',
  './js/format.js?v=187',
  './js/dashboard.js?v=187',
  './js/networth.js?v=187',
  './js/period.js?v=187',
  './js/dash-cards.js?v=187',
  './js/transactions.js?v=187',
  './js/tags.js?v=187',
  './js/tag-compare.js?v=187',
  './js/tx-list.js?v=187',
  './js/detail.js?v=187',
  './js/category-edit.js?v=187',
  './js/categories.js?v=187',
  './js/backup.js?v=187',
  './js/budget.js?v=187',
  './js/goals.js?v=187',
  './js/budget-flex.js?v=187',
  './js/analysis.js?v=187',
  './js/pivot.js?v=187',
  './js/theme-badges.js?v=187',
  './js/prehlady.js?v=187',
  './js/recurring.js?v=187',
  './js/detail-swipe.js?v=187',
  './js/balance-chart.js?v=187',
  './js/ui-global.js?v=187',
  './js/debts.js?v=187',
  './js/gdrive.js?v=187',
  './js/split.js?v=187',
  './js/main.js?v=187'
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    // Appka sa skladá z viacerých súborov (v186+): bez ktoréhokoľvek js/css offline nenabehne.
    // Preto zlyhanie povinného súboru ZRUŠÍ inštaláciu → prehliadač ponechá starý SW aj jeho
    // cache a skúsi to pri ďalšej návšteve. Ikony sú nepovinné: ich zlyhanie len zalogujeme.
    const optional = u => u.endsWith('.png');
    await Promise.all(CORE.map(u => {
      const p = c.add(new Request(u, { cache: 'reload' }));
      return optional(u)
        ? p.catch(err => console.warn('SW: nepodarilo sa cachovať', u, err && err.message))
        : p;
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const ks = await caches.keys();
    await Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

// Network-first pre vlastné súbory → po deploy vždy najnovšia verzia.
// Cache = offline záloha. CDN (SheetJS) a Google idú priamo na sieť.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch (_) { return; }
  if (url.origin !== self.location.origin) return;

  e.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (res && res.status === 200 && res.type === 'basic') {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
      }
      return res;
    } catch (_) {
      const hit = await caches.match(req);
      if (hit) return hit;
      // navigácia offline → vráť appku
      if (req.mode === 'navigate') {
        const shell = await caches.match('./index.html') || await caches.match('./');
        if (shell) return shell;
      }
      return new Response('Offline', { status: 503, statusText: 'Offline' });
    }
  })());
});
