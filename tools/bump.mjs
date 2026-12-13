// Bump verzie buildu na všetkých miestach naraz. Spúšťa sa z koreňa repa:
//   node tools/bump.mjs 187
// Mení: title="verzia buildu">vNN v index.html, ?v=NN pri lokálnych <script>/<link> (aj v inbox.html),
// a v sw.js CACHE ('fintb-vNN') + zoznam CORE (odvodený z index.html, nič ručne).
// Zosúladenie stráži tests/consistency.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const V = process.argv[2];
if (!/^\d+$/.test(V || '')) { console.error('Použitie: node tools/bump.mjs <číslo verzie>'); process.exit(2); }

const P_HTML = path.join(ROOT, 'index.html');
const P_SW = path.join(ROOT, 'sw.js');
let html = fs.readFileSync(P_HTML, 'utf8');
let sw = fs.readFileSync(P_SW, 'utf8');

const swap = (s, re, to, what) => {
  if (!re.test(s)) { console.error(`✗ Nenašiel som ${what}`); process.exit(1); }
  return s.replace(re, to);
};

html = swap(html, /(title="verzia buildu"[^>]*>\s*)v\d+/, `$1v${V}`, 'title="verzia buildu"');
// lokálne súbory = cesty bez schémy (js/…, css/…)
const LOCAL = /((?:src|href)="(?!https?:|data:)[^"?]+\.(?:js|css))(?:\?v=\d+)?"/g;
html = html.replace(LOCAL, `$1?v=${V}"`);

const assets = [...html.matchAll(/(?:src|href)="((?:js|css)\/[^"]+)"/g)].map(m => './' + m[1]);
const core = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', ...assets];

sw = swap(sw, /const CACHE = '[^']*';/, `const CACHE = 'fintb-v${V}';`, 'const CACHE v sw.js');
sw = swap(sw, /const CORE = \[[\s\S]*?\];/,
  `const CORE = [\n  ${core.map(u => `'${u}'`).join(',\n  ')}\n];`, 'const CORE v sw.js');

fs.writeFileSync(P_HTML, html);
fs.writeFileSync(P_SW, sw);

// Samostatné stránky, ktoré načítavajú js/ z appky (nie sú v CORE — bežia len online).
for (const extra of ['inbox.html']) {
  const p = path.join(ROOT, extra);
  if (fs.existsSync(p)) fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(LOCAL, `$1?v=${V}"`));
}
console.log(`✓ v${V}: index.html (title + ${assets.length} súborov ?v=${V}), sw.js (CACHE, CORE ${core.length})`);
