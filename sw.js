// finTB service worker — MUSÍ byť samostatný súbor (blob:/inline Chrome odmieta)
const CACHE = 'fintb-v186';
const CORE = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './js/pwa.js?v=186',
  './css/base.css?v=186',
  './css/analyza.css?v=186',
  './css/detail.css?v=186',
  './css/data.css?v=186',
  './css/pohladavky.css?v=186',
  './css/report.css?v=186',
  './js/store.js?v=186',
  './js/bank-sync.js?v=186',
  './js/reconcile.js?v=186',
  './js/pdf-report.js?v=186',
  './js/xlsx-export.js?v=186',
  './js/state.js?v=186',
  './js/parsers.js?v=186',
  './js/merge.js?v=186',
  './js/bulk.js?v=186',
  './js/subcat.js?v=186',
  './js/analytics-core.js?v=186',
  './js/file-import.js?v=186',
  './js/nav.js?v=186',
  './js/format.js?v=186',
  './js/dashboard.js?v=186',
  './js/networth.js?v=186',
  './js/period.js?v=186',
  './js/dash-cards.js?v=186',
  './js/transactions.js?v=186',
  './js/tags.js?v=186',
  './js/tag-compare.js?v=186',
  './js/tx-list.js?v=186',
  './js/detail.js?v=186',
  './js/category-edit.js?v=186',
  './js/categories.js?v=186',
  './js/backup.js?v=186',
  './js/budget.js?v=186',
  './js/goals.js?v=186',
  './js/budget-flex.js?v=186',
  './js/analysis.js?v=186',
  './js/pivot.js?v=186',
  './js/theme-badges.js?v=186',
  './js/prehlady.js?v=186',
  './js/recurring.js?v=186',
  './js/detail-swipe.js?v=186',
  './js/balance-chart.js?v=186',
  './js/ui-global.js?v=186',
  './js/debts.js?v=186',
  './js/gdrive.js?v=186',
  './js/split.js?v=186',
  './js/main.js?v=186'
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
