# finTB — pravidlá vývoja

> **Kanonický súbor pravidiel** pre ľudí aj AI agentov (Claude Code ho číta cez `CLAUDE.md`,
> Codex, Cursor či Copilot priamo). Ak si niečo odporuje s iným dokumentom, platí tento súbor.
> Ako je appka postavená, je v [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Jazyk
Komunikácia **po slovensky**, vrátane komentárov v kóde, UI textov a dokumentácie.

## Projekt v skratke
Appka na osobné financie. Vanilla JS, localStorage, SheetJS z CDN, Canvas grafy.
**Žiadny framework, žiadny build step, žiadny backend v appke.**
Vývojár aj jediný používateľ = Mato. Primárne Android PWA, desktop na vývoj a analýzu.

Nasadenie: GitHub Pages, repo `johnmarkinson33.github.io`, `git push` na `main` = deploy.
V koreni **nemazať**: `manifest.json`, `sw.js`, `icon-192.png`, `icon-512.png`,
`icon-maskable-512.png`, `privacy.html`, `terms.html`.

## Mapa dokumentácie

| Súbor | Čo obsahuje | Kedy čítať |
|---|---|---|
| `AGENTS.md` | proces, build, bezpečnosť | vždy |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | mapa kódu, dátový model, invarianty, rozhodnutia, dizajnová vrstva, perzistencia | pred každou zmenou kódu (príslušnú časť) |
| [`docs/FUNKCIE.md`](docs/FUNKCIE.md) | ako fungujú jednotlivé funkcie (sync, zálohy, ciele, pohľadávky…) | keď sa zmena dotýka danej funkcie |
| [`docs/ROADMAP.md`](docs/ROADMAP.md) | čo je rozbehnuté, čo je ďalej, otvorené úlohy, rozhodnuté „nerobiť" | na začiatku novej práce |
| [`docs/CHANGELOG.md`](docs/CHANGELOG.md) | história verzií s dôvodmi zmien | keď treba vedieť, prečo je niečo tak |
| `docs/plans/` | rozpracované návrhy väčších zmien | keď sa na pláne pracuje |
| `docs/archiv/` | uzavreté návrhy a audity (len história) | výnimočne |
| [`tests/README.md`](tests/README.md) | ako fungujú testy | pri zmene testov |

## Čítanie kódu — šetri kontext
Kód je v `js/*.js` (≈40 súborov po 10–1 000 riadkov) a `css/*.css`. `index.html` obsahuje
už len markup a zoznam súborov. **Ktorý súbor čo obsahuje, je v `docs/ARCHITECTURE.md` §2.**
Postup: nájdi súbor podľa mapy alebo `grep -n "nazovFunkcie" js/*.js` → čítaj len dotknutú
funkciu a jej priamych volajúcich → až potom edit. Väčšie súbory (`budget-flex.js`,
`pivot.js`, `debts.js`, `tags.js`) nečítaj celé.
Všetky skripty zdieľajú jeden globálny scope (klasické `<script>`, nie ES moduly). Funkcia
z iného súboru je dostupná, ale **top-level kód nesmie volať funkcie zo súborov načítaných
neskôr**. Štart appky je jedine v `js/main.js` (posledný skript).

## Proces podľa veľkosti zmeny

| Úroveň | Príklady | Postup |
|---|---|---|
| **S** | bugfix, kozmetika, text, jasne zadaná drobnosť | rovno implementácia → testy → deploy |
| **M** | zmena logiky v jednej oblasti, nová drobná funkcia | krátky plán v konverzácii → implementácia → review |
| **L** | nový dátový koncept, zmena výpočtu, zásah do viacerých oblastí, architektúra | analýza → plán v `docs/plans/` → **čakať na „poďme"** → implementácia → review → porovnanie pred/po |

- Pri pochybnosti o úrovni zvoľ vyššiu.
- Pri M a L **čakaj na schválenie** („poďme" / „podľa odporúčaní"), až potom píš kód.
- Počas testovania u Mata máš **stále povolenie pokračovať v práci**.

### Roly
Môže ich hrať jeden agent v rôznych krokoch alebo rôzne agenty či modely. Dôležité je,
aby **review bežalo v čerstvom kontexte**, teda nie v konverzácii, ktorá kód písala.

**1. Analýza / návrh** — nemení kód.
- Opíš súčasný stav s odkazmi na konkrétne funkcie (`js/subor.js:riadok`).
- Uveď dotknuté funkcie, invarianty (ARCHITECTURE §3) a miesta perzistencie.
- Navrhni riešenie s **rozhodovacími bodmi a odporúčaním**.
- Pridaj riziká, testovacie scenáre a čo sa nepodarilo overiť.
- Nevymýšľaj funkcie ani štruktúru, ktoré si neoveril v kóde. Neistotu označ výslovne.
- Pri L zapíš plán do `docs/plans/<tema>.md`.

**2. Implementácia** — len schválený rozsah.
- Nemeň architektúru, dátový model ani nesúvisiace časti. Ak to zmena vyžaduje,
  **zastav sa a opýtaj sa**.
- Minimálny diff. Žiadne „upratovanie popri tom".
- Bugfix dostane regresný test, ak sa dá napísať v jsdom.
- Výstup: čo sa zmenilo a prečo, výsledok testov (doslovne), čo sa nepodarilo overiť.
- **Nevyhlasuj prácu za hotovú, ak testy neprešli alebo neboli spustené.**

**3. Nezávislé review** — dostane diff a pravidlá, nie závery autora. Hľadá reálne problémy:
- zlé čísla (porušené invarianty, `t.date` namiesto `eDate`, súčty mimo `txSpendParts`),
- stratu alebo poškodenie dát (perzistencia na všetkých 7 miestach, záloha, Drive sync),
- regresie v iných obrazovkách, ktoré zdieľajú funkciu,
- bezpečnosť (XSS cez `innerHTML` s textom z bankových výpisov, tajomstvá v repe),
- úniky (listenery a timery pri prekresľovaní, rastúce cache),
- porušenie architektonických rozhodnutí (ARCHITECTURE §4).

Každé zistenie má **súbor:riadok, dôkaz, scenár zlyhania a odporúčanú opravu**. Závažnosť:
**Kritické** (dáta, zlé čísla, bezpečnosť) · **Vysoké** (regresia, porušený invariant) ·
**Stredné** (okrajový prípad, výkon, únik) · **Nízke** (čitateľnosť). Hypotézy bez dôkazu
neuvádzaj. Review nič neopravuje, najprv prezentuje nálezy.

**4. Porovnanie pred/po** (po L zmene): porovnaj správanie pred a po zmene. Identifikuj
regresie, zmeny výstupov, dátových formátov a vedľajšie efekty. Spusti testy a označ všetko,
čo sa nepodarilo overiť.

## Build postup (nemenný)
1. Čítať kód pred editom (`grep -n` / `sed -n`), nikdy needitovať naslepo.
2. Edit s unikátnou kotvou. Ak kotva nie je unikátna, **rozšír ju** o okolitý riadok.
   Problém nikdy nerieš tak, že sa nahradí prvý výskyt.
3. Bump verzie: **`node tools/bump.mjs NN`** (sekvenčne: v186 → v187 → …). Zmení naraz
   `title="verzia buildu"`, `?v=NN` pri všetkých `js/`/`css/` a `CACHE` + `CORE` v `sw.js`.
   Ručne sa to nerobí, `tests/consistency.mjs` stráži zhodu.
4. `npm test` v `tests/`: syntax všetkých skriptov · consistency · invarianty · jsdom
   smoke · **golden pivot snapshot musí byť byte-identický**.
   V git worktree chýba `tests/node_modules` (je v `.gitignore`). Namiesto inštalácie ho
   prepoj z hlavného checkoutu (junction na `C:\Claude\fitTB\tests\node_modules`).
5. Nový súbor v `js/` alebo `css/` = pridať `<script>`/`<link>` do `index.html` na správne
   miesto v poradí a spustiť `bump.mjs`, ktorý ho doplní aj do `CORE`.
6. Commit s popisom zmeny, `git push` = deploy na GitHub Pages.
7. Doplň `docs/CHANGELOG.md` a `docs/ROADMAP.md` (pozri nižšie).

Ak sa golden snapshot zmenil **zámerne** (zmena výpočtu), regeneruj ho (`npm run golden`),
ale v commit message to výslovne uveď a vysvetli prečo.

Pri deployi vždy vysvetli: **root cause → čo sa zmenilo → ako to otestovať na desktope**.

## Bezpečnosť
Repo je **verejné** (GitHub Pages). Nikdy necommitni `APP_KEY`, `EB_PRIVATE_KEY`, `EB_APP_ID`,
IBAN ani reálne bankové dáta v testoch. Secrets workera žijú výhradne v Cloudflare env.
`syncCfg` žije v localStorage používateľa. Testovacie dáta nesmú kolidovať s ID vstavaných
kategórií (ARCHITECTURE §3).

## Dokumentácia — ako ju udržiavať
- Dokumenty opisujú **súčasný stav**. História patrí do `CHANGELOG.md` a gitu.
- **Po každom deployi:** záznam verzie do `CHANGELOG.md` (root cause, čo sa zmenilo, ako
  otestovať) a aktualizácia `ROADMAP.md` (stav, ďalší krok).
- Zmena pravidla, invariantu alebo rozhodnutia → `ARCHITECTURE.md` v tom istom commite.
- Plán L zmeny vzniká v `docs/plans/`. Po nasadení sa trvalé časti presunú do
  `ARCHITECTURE.md` / `FUNKCIE.md` a plán sa presunie do `docs/archiv/`.
- **Nové `.md` súbory nezakladaj** mimo tejto štruktúry. Patrí to do existujúceho dokumentu.
