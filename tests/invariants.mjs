// Grep strážcovia invariantov (docs/ARCHITECTURE.md §3) nad js/*.js.
//   node invariants.mjs          → kontrola
//   node invariants.mjs --write  → prepíše východiskový stav (invariants_baseline.json)
//
// Pravidlá:
//  1. Dátumový kľúč nesmie vzniknúť z UTC: toISOString().slice/substr/split → localDateKey().
//     (toISOString na časovú pečiatku/serializáciu je v poriadku.)
//  2. fabs() už obsahuje „€" — žiadne fabs(…) + ' €' ani `${fabs(…)} €`.
//  3. Priame `x.date` namiesto eDate(x) — POISTKA: existujúce výskyty (parsery, merge,
//     serializácia…) sú v baseline; zlyhá len NOVÝ výskyt. Ak je nový výskyt oprávnený
//     (nejde o analytiku/sort podľa dátumu), pridaj ho cez --write a zdôvodni v commite.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT } from './lib/dom.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BASE = path.join(HERE, 'invariants_baseline.json');
const WRITE = process.argv.includes('--write');

const files = fs.readdirSync(path.join(ROOT, 'js')).filter(f => f.endsWith('.js')).sort();
const hits = { utcKey: [], fabsEuro: [], rawDate: [] };
for (const f of files) {
  fs.readFileSync(path.join(ROOT, 'js', f), 'utf8').split(/\r?\n/).forEach((line, i) => {
    const at = `js/${f}:${i + 1}`;
    if (/^\s*\/\//.test(line)) return; // komentár
    if (/toISOString\(\)\s*\.(slice|substr|substring|split)\b/.test(line)) hits.utcKey.push(at);
    // fabs( … jedna úroveň vnorených zátvoriek … ) + ' €'  alebo  `${fabs(…)} €`
    if (/fabs\((?:[^()]|\([^()]*\))*\)\s*\+\s*['"`]\s*€|fabs\([^}]*\)\}\s*€/.test(line)) hits.fabsEuro.push(at);
    // kľúč = súbor + obsah riadku (nie číslo riadku), aby baseline prežil posun kódu
    if (/\b\w+\.date\b/.test(line)) hits.rawDate.push(`js/${f} | ${line.trim()}`);
  });
}

// baseline = počet výskytov na kľúč → zlyhá aj nová kópia už povoleného riadku
const count = list => list.reduce((m, k) => (m[k] = (m[k] || 0) + 1, m), {});
const cur = count(hits.rawDate);
const old = fs.existsSync(BASE) ? JSON.parse(fs.readFileSync(BASE, 'utf8')).rawDate : {};
const over = Object.entries(cur).filter(([k, n]) => n > (old[k] || 0))
  .map(([k, n]) => `${k}  (${old[k] || 0} → ${n})`);

if (WRITE) {
  over.forEach(o => console.log(`  + ${o}`));
  fs.writeFileSync(BASE, JSON.stringify({ rawDate: cur }, null, 2) + '\n');
  console.log(`✓ baseline zapísaný (${hits.rawDate.length} výskytov x.date, ${over.length} nových kľúčov vypísaných vyššie)`);
  process.exit(0);
}

let fail = 0;
const rule = (name, list, hint) => {
  if (!list.length) return console.log(`  ✓ ${name}`);
  fail++; console.error(`  ✗ ${name} — ${hint}`); list.forEach(h => console.error(`      ${h}`));
};
console.log(`finTB invarianty — ${files.length} súborov\n`);
rule('žiadny dátumový kľúč z UTC (toISOString().slice/split)', hits.utcKey, 'použi localDateKey(d)');
rule('fabs() bez pridaného „€"', hits.fabsEuro, 'fabs už € obsahuje');
rule('žiadne nové priame x.date', over, 'v analytike/sorte použi eDate(x); ak je to oprávnené: node invariants.mjs --write');
const gone = Object.keys(old).filter(k => !cur[k]).length;
if (gone) console.log(`  ℹ ${gone} výskytov z baseline už v kóde nie je — pri najbližšej príležitosti spusti --write`);
if (fail) process.exit(1);
console.log('\nOK');
