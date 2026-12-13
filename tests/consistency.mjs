// Zosúladenie verzie a súborov po rozdelení appky (fáza 1):
//  - každý lokálny <script>/<link> má ?v= rovné verzii buildu (inak prehliadač môže
//    10 min kombinovať nový index.html so starými js/css z HTTP cache GitHub Pages),
//  - sw.js má CACHE 'fintb-v<verzia>' a CORE obsahuje všetky lokálne súbory (offline štart),
//  - každý súbor v js/ a css/ je naozaj načítaný (žiadny zabudnutý výrez),
//  - posledný skript je main.js (štart appky až po načítaní všetkých funkcií).
// Oprava takmer vždy = `node tools/bump.mjs <verzia>`.
import fs from 'node:fs';
import path from 'node:path';
import { APP, ROOT, appVersion, localScripts } from './lib/dom.mjs';

const html = fs.readFileSync(APP, 'utf8');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const ver = appVersion().replace(/^v/, '');

let fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`  ✓ ${name}`);
  else { fail++; console.error(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

const refs = [...html.matchAll(/(?:src|href)="((?:js|css)\/[^"?]+)(?:\?v=(\d+))?"/g)]
  .map(m => ({ file: m[1], v: m[2] }));
const scripts = [...html.matchAll(/<script\s+src="(js\/[^"?]+)/g)].map(m => m[1]);

console.log(`finTB consistency — v${ver}, ${refs.length} lokálnych súborov\n`);

const badV = refs.filter(r => r.v !== ver);
ok('všetky lokálne súbory majú ?v= verzie buildu', !badV.length, badV.map(r => `${r.file}?v=${r.v}`).join(', '));

const missing = refs.filter(r => !fs.existsSync(path.join(ROOT, r.file)));
ok('všetky odkazované súbory existujú', !missing.length, missing.map(r => r.file).join(', '));

const onDisk = ['js', 'css'].flatMap(d => fs.existsSync(path.join(ROOT, d))
  ? fs.readdirSync(path.join(ROOT, d)).map(f => `${d}/${f}`) : []);
const unused = onDisk.filter(f => !refs.some(r => r.file === f));
ok('každý súbor v js/ a css/ sa načítava', !unused.length, unused.join(', '));

const dup = refs.map(r => r.file).filter((f, i, a) => a.indexOf(f) !== i);
ok('žiadny súbor nie je načítaný dvakrát', !dup.length, dup.join(', '));

const tags = (html.match(/src="js\//g) || []).length;
ok('každý <script src="js/…"> rozpozná loader testov', localScripts(html).length === tags,
  `${localScripts(html).length} z ${tags} — tag má tvar, ktorý lib/dom.mjs nevloží`);

ok('posledný skript je js/main.js', scripts.at(-1) === 'js/main.js', scripts.at(-1));

const cache = sw.match(/const CACHE = '([^']*)'/)?.[1];
ok(`sw.js CACHE = fintb-v${ver}`, cache === `fintb-v${ver}`, cache);

const core = [...(sw.match(/const CORE = \[([\s\S]*?)\];/)?.[1] || '').matchAll(/'([^']+)'/g)].map(m => m[1]);
const notCached = refs.filter(r => !core.includes(`./${r.file}?v=${ver}`));
ok('sw.js CORE obsahuje všetky súbory v aktuálnej verzii', !notCached.length, notCached.map(r => r.file).join(', '));
const BASE = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];
const stale = core.filter(u => !BASE.includes(u) && !refs.some(r => u === `./${r.file}?v=${ver}`));
ok('sw.js CORE nemá nič navyše (zastarané súbory = zlyhaná inštalácia SW)', !stale.length, stale.join(', '));

const inboxPath = path.join(ROOT, 'inbox.html');
if (fs.existsSync(inboxPath)) {
  const ih = fs.readFileSync(inboxPath, 'utf8');
  const iRefs = [...ih.matchAll(/(?:src|href)="((?:js|css)\/[^"?]+)(?:\?v=(\d+))?"/g)].map(m => ({ file: m[1], v: m[2] }));
  const iBad = iRefs.filter(r => r.v !== ver);
  ok('inbox.html: lokálne súbory majú ?v= verzie buildu', iRefs.length && !iBad.length, iBad.map(r => `${r.file}?v=${r.v}`).join(', '));
}

if (fail) { console.error(`\n${fail} zlyhalo — spusti: node tools/bump.mjs ${ver}`); process.exit(1); }
console.log('\nOK');
