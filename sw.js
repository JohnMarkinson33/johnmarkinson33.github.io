// finTB service worker — MUSÍ byť samostatný súbor (blob:/inline Chrome odmieta)
const CACHE = 'fintb-v188';
const CORE = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './js/pwa.js?v=188',
  './css/base.css?v=188',
  './css/analyza.css?v=188',
  './css/detail.css?v=188',
  './css/data.css?v=188',
  './css/pohladavky.css?v=188',
  './css/report.css?v=188',
  './js/store.js?v=188',
  './js/bank-sync.js?v=188',
  './js/inbox.js?v=188',
  './js/reconcile.js?v=188',
  './js/pdf-report.js?v=188',
  './js/xlsx-export.js?v=188',
  './js/state.js?v=188',
  './js/parsers.js?v=188',
  './js/merge.js?v=188',
  './js/bulk.js?v=188',
  './js/subcat.js?v=188',
  './js/analytics-core.js?v=188',
  './js/file-import.js?v=188',
  './js/nav.js?v=188',
  './js/format.js?v=188',
  './js/dashboard.js?v=188',
  './js/networth.js?v=188',
  './js/period.js?v=188',
  './js/dash-cards.js?v=188',
  './js/transactions.js?v=188',
  './js/tags.js?v=188',
  './js/tag-compare.js?v=188',
  './js/tx-list.js?v=188',
  './js/detail.js?v=188',
  './js/category-edit.js?v=188',
  './js/categories.js?v=188',
  './js/backup.js?v=188',
  './js/budget.js?v=188',
  './js/goals.js?v=188',
  './js/budget-flex.js?v=188',
  './js/analysis.js?v=188',
  './js/pivot.js?v=188',
  './js/theme-badges.js?v=188',
  './js/prehlady.js?v=188',
  './js/recurring.js?v=188',
  './js/detail-swipe.js?v=188',
  './js/balance-chart.js?v=188',
  './js/ui-global.js?v=188',
  './js/debts.js?v=188',
  './js/gdrive.js?v=188',
  './js/split.js?v=188',
  './js/main.js?v=188'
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
