// Spoločný jsdom loader pre finTB.
// Overený boilerplate — canvas stub, localStorage seed, eval helper.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';
import { FixedDate } from './clock.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// FINTB_APP umožní pustiť testy proti inej verzii súboru (napr. `git show HEAD:index.html`)
// — slúži na overenie, že regresný test na starom kóde naozaj padá.
export const APP = process.env.FINTB_APP || path.resolve(HERE, '../../index.html');
export const ROOT = path.dirname(APP);

// Lokálne <script src="js/…?v=NN"> a <link rel="stylesheet" href="css/…"> (nie CDN).
// Tolerantné na ďalšie atribúty. Vracia [{tag, src, file}].
const LOCAL_SCRIPT = /<script\b[^>]*\bsrc="((?!https?:)[^"?]+)(?:\?[^"]*)?"[^>]*><\/script>/g;
const LOCAL_CSS = /<link\b[^>]*\brel="stylesheet"[^>]*\bhref="((?!https?:)[^"?]+)(?:\?[^"]*)?"[^>]*>/g;
const scan = (html, re) => [...html.matchAll(re)].map(m => ({ tag: m[0], src: m[1], file: path.join(ROOT, m[1]) }));
export const localScripts = html => scan(html, LOCAL_SCRIPT);
export const localStyles = html => scan(html, LOCAL_CSS);

/**
 * HTML appky s lokálnymi skriptami a štýlmi vloženými inline — jsdom tak spustí presne
 * ten istý kód v tom istom poradí ako prehliadač (jsdom bez `resources` externé súbory
 * nenačíta). CSS sa vkladá kvôli getComputedStyle (CSS premenné v grafoch).
 */
export function readAppHtml() {
  let html = fs.readFileSync(APP, 'utf8');
  for (const s of localScripts(html)) {
    const code = fs.readFileSync(s.file, 'utf8');
    if (/<\/script/i.test(code)) throw new Error(`${s.src} obsahuje „</script" — inline vloženie by rozbilo HTML`);
    html = html.replace(s.tag, () => `<script>${code}</script>`);
  }
  for (const s of localStyles(html)) {
    const css = fs.readFileSync(s.file, 'utf8');
    html = html.replace(s.tag, () => `<style>${css}</style>`);
  }
  return html;
}

/**
 * Načíta appku v jsdom.
 * Appka na štarte spúšťa `loadAll().then(...)` (async, cez Store.get/localStorage) —
 * musíme počkať, kým sa TX/customCats naozaj naplnia, inak testy bežia proti prázdnemu
 * stavu. loadAll() nepoužíva reálne časovače, len reťaz microtaskov, takže stačí počkať
 * na najbližší macrotask (setTimeout 0), aby sa celá reťaz stihla odvíjať.
 * @param {object} seed  objekt {kluc: hodnota} do localStorage (hodnoty sa JSON.stringify-ujú)
 * @returns {Promise<{dom, w, doc, E}>}  E = eval v kontexte okna (nutné pre module-level `let`)
 */
export async function loadApp(seed = {}) {
  const html = readAppHtml();

  // Chyby skriptov pri načítaní musia test zhodiť. Pri viacerých súboroch SyntaxError
  // alebo výnimka zahodí len jeden súbor a zvyšok appky beží ďalej, takže by test
  // inak mohol prejsť bez celého modulu. „Not implemented" sú len medzery jsdom.
  const loadErrors = [];
  const vc = new VirtualConsole();
  vc.sendTo(console, { omitJSDOMErrors: true });
  vc.on('jsdomError', e => {
    if (/^Not implemented/.test(e.message)) return;
    loadErrors.push(e);
    console.error('jsdom:', e.message, e.detail?.message || '');
  });

  const dom = new JSDOM(html, {
    virtualConsole: vc,
    url: 'https://localhost/',          // POVINNÉ — inak SecurityError na localStorage
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse(w) {
      w.Date = FixedDate; // pevný dnešok (lib/clock.mjs)
      // --- canvas stub ---
      w.HTMLCanvasElement.prototype.getContext = function () {
        return new Proxy({}, {
          get: (t, p) => {
            if (p === 'measureText') return () => ({ width: 10 });
            if (p === 'createLinearGradient' || p === 'createRadialGradient')
              return () => ({ addColorStop: () => {} });
            return () => {};
          },
          set: () => true
        });
      };
      w.HTMLCanvasElement.prototype.toDataURL = () => 'data:,';

      // --- ostatné stuby ---
      // jsdom nevystavuje TextDecoder na window, hoci v prehliadači je bežne dostupný.
      // Appka ho potrebuje na detekciu kódovania CSV (_decodeCsv) a na opravu Revolut
      // mojibake (_fixCp1250) — bez neho by testy merali iné prostredie než realitu.
      if (!w.TextDecoder) w.TextDecoder = TextDecoder;
      if (!w.TextEncoder) w.TextEncoder = TextEncoder;
      w.HTMLElement.prototype.scrollIntoView = () => {};
      w.alert = () => {};
      w.confirm = () => true;
      w.print = () => {};
      w.prompt = () => '2';
      w.matchMedia = w.matchMedia || (() => ({
        matches: false,
        addEventListener() {}, removeEventListener() {},
        addListener() {}, removeListener() {}
      }));

      // --- seed localStorage PRED spustením skriptov appky ---
      // Dátumy musia byť ISO stringy, nie Date objekty.
      for (const [k, v] of Object.entries(seed)) {
        w.localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
      }
    }
  });

  const w = dom.window;
  const E = s => w.eval(s);

  // saveD stubneme, aby testy nezapisovali do localStorage medzi krokmi
  try { E('saveD = function(){}'); } catch { /* funkcia sa môže volať inak */ }

  // Počkaj, kým appka dobehne loadAll().then(...) (async reťaz bez reálnych timerov —
  // stačí uvoľniť aktuálny macrotask, aby sa všetky microtasky vykonali).
  await new Promise(r => setTimeout(r, 0));
  await new Promise(r => setTimeout(r, 0));

  if (loadErrors.length) {
    throw new Error(`Appka hodila pri načítaní ${loadErrors.length} chýb (prvá: ${loadErrors[0].detail?.message || loadErrors[0].message})`);
  }

  return { dom, w, doc: w.document, E };
}

/** Normalizácia textu pre snapshoty — zjednotí whitespace a NBSP. */
export function norm(s) {
  return String(s).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Verzia buildu z title atribútu. */
export function appVersion() {
  const html = fs.readFileSync(APP, 'utf8');
  const m = html.match(/title="verzia buildu"[^>]*>\s*(v\d+)/);
  return m ? m[1] : 'unknown';
}
