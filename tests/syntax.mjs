// Syntax check všetkých skriptov appky: inline <script> bloky v index.html
// aj lokálne súbory načítané cez <script src="js/…">.
import fs from 'node:fs';
import vm from 'node:vm';
import { APP, appVersion, localScripts } from './lib/dom.mjs';

const html = fs.readFileSync(APP, 'utf8');
const blocks = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)];
const files = localScripts(html);

if (!blocks.length && !files.length) {
  console.error('✗ Nenašiel som žiadny skript — skontroluj regex alebo súbor.');
  process.exit(1);
}

let fail = 0;
const check = (code, filename) => {
  try { new vm.Script(code, { filename }); }
  catch (e) { fail++; console.error(`✗ Syntax error v ${filename}:\n  ${e.message}`); }
};

blocks.forEach((m, i) => {
  // číslo riadku, kde blok začína — pre zmysluplnú chybovú hlášku
  const line = html.slice(0, m.index).split('\n').length;
  check(m[1], `index.html:<script #${i + 1}> @riadok ${line}`);
});

for (const s of files) {
  if (!fs.existsSync(s.file)) { fail++; console.error(`✗ Chýba súbor ${s.src}`); continue; }
  check(fs.readFileSync(s.file, 'utf8'), s.src);
}

if (fail) process.exit(1);
console.log(`✓ syntax OK — ${blocks.length} inline, ${files.length} súborov, ${appVersion()}`);
