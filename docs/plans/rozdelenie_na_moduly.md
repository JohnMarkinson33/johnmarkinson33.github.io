# Plán: rozdelenie `index.html` na modulárny monolit

> Stav: **fáza 1 hotová (v186)**, fáza 2 a 3 čakajú. Úroveň zmeny: **L** (zasahuje celú appku).
> Po dokončení všetkých fáz sa podstatné presunie do `docs/ARCHITECTURE.md` a plán do `docs/archiv/`.

## 1. Cieľ

- Úprava funkcie = čítanie **jedného súboru so stovkami riadkov**, nie hľadanie v 12 700 riadkoch.
- Hranice medzi vrstvami (dáta → doména → UI) sú **viditeľné v štruktúre a strážené testom**.
- Žiadny framework, žiadny build step, GitHub Pages ostáva.
- **Správanie appky sa nemení.** Golden snapshot ostáva byte-identický vo všetkých fázach.

## 2. Súčasný stav (overené v kóde, v176)

> Čísla riadkov sú z v176. Vo v177–v185 sa `index.html` zmenil (~1 700 riadkov diffu),
> pred fázou 1 ich treba znova overiť. Závery o štruktúre platia.

| Časť | Riadky | Poznámka |
|---|---|---|
| `<script>` v `<head>` (PWA, SW registrácia) | 17–145 | beží pred SheetJS a pred markupom |
| SheetJS z CDN | 146 | |
| `<style>` | 147–867 | ~720 riadkov, poradie kaskády je dôležité |
| markup (stránky, modály) | 869–2198 | |
| **hlavný `<script>`** | 2199–12613 | ~10 400 riadkov, ~600 funkcií, 104 top-level `let/const/var` |
| markup za scriptom (cat-picker, bulk-bar, m-pwa, m-export, m-report) | 12614–12690 | |

Fakty dôležité pre rozdelenie:

- **Inline handlery:** 263 v markupe + 218 v JS šablónach (`onclick="foo()"`). Funkcie musia ostať
  dostupné globálne.
- **Top-level `let/const` inicializátory** volajú len vstavané API (`new Set()`, `new Date()`,
  `localStorage`), nie funkcie appky. Poradie súborov je preto pre ne bezpečné.
- **Top-level vykonávaný kód** je len na pár miestach: listenery (`beforeinstallprompt`, `click`,
  `keydown`, `error`, `unhandledrejection`, cat-picker) a štart **`loadAll().then(...)`** (r. 11398).
- `Store` (r. 2201) už abstrahuje úložisko (`window.storage` → `localStorage`), takže je to
  prirodzený šev pre prípadný budúci prechod na IndexedDB.
- Sekčné komentáre (`// ==== X ====`) nie vždy sedia s obsahom. Napr. `loadAll()` (r. 2935)
  leží v sekcii „XLSX EXPORT".
- **Testy** (`tests/lib/dom.mjs`) načítavajú `index.html` ako reťazec do jsdom a cez `w.eval`
  siahajú na top-level `let` premenné. `syntax.mjs` kontroluje len inline `<script>` bloky.
- **`sw.js`:** `CACHE = 'fintb-v148'` sa od v148 nemenil a `CORE` pozná len `index.html`,
  manifest a ikony. Stratégia je network-first.

## 3. Rozhodovacie body

### R1 — Mechanizmus modulov
| Možnosť | + | − |
|---|---|---|
| **a) klasické `<script src>`** (zdieľaný globálny scope) | správanie identické, inline handlery fungujú, testy cez `w.eval` fungujú, bez buildu | hranice stráži test, nie jazyk |
| b) ES moduly (`import/export`) | hranice stráži jazyk | 481 handlerov treba vystaviť na `window`, testy cez `w.eval` prestanú vidieť stav, `type=module` je defer, čiže iné poradie štartu |
| c) build step (esbuild) | ES moduly + jeden výstupný súbor | porušuje „žiadny build", pribudne krok pri deployi |

**Odporúčanie: a).** Oproti môjmu prvému návrhu tu mením názor. Po zmapovaní (481 inline
handlerov, testy cez `w.eval`) by ES moduly stáli veľa a priniesli málo. Hranice vrstiev
postráži **test závislostí** (fáza 3). K ES modulom sa môžeme vrátiť neskôr, ak to bude dávať zmysel.

### R2 — Konzistentná verzia súborov po deployi
GitHub Pages posiela `Cache-Control: max-age=600`. Bez opatrenia môže prehliadač 10 minút
kombinovať nový `index.html` so starým `js/*.js`. Pri jednom súbore tento problém neexistoval.

**Odporúčanie:** každý `src`/`href` dostane `?v=NNN` rovnaké ako verzia buildu, `sw.js` dostane
`CACHE = 'fintb-vNNN'` a `CORE` bude obsahovať všetky súbory. Bump verzie mení **tri miesta**,
preto ich zosúladenie stráži test (`tests/consistency.mjs`), nie pamäť.

### R3 — CSS
**Odporúčanie:** rozdeliť aj CSS, ale **súvislými výrezmi v pôvodnom poradí** (kaskáda ostane
rovnaká), v samostatnom commite toho istého buildu.

### R4 — Markup
**Odporúčanie:** markup (~1 400 riadkov) **ostáva v `index.html`**. Šablóny alebo načítavanie
HTML za behu by zmenili správanie a nič by nepriniesli.

### R5 — Archivovaný kód bankovej synchronizácie (Enable Banking, v185 r. 2456–2659)
Neviem overiť, či je ešte dosiahnuteľný z UI. **Odporúčanie:** pri rozdelení ho len presunúť do
`js/sync/bank-sync.js` a o zmazaní rozhodnúť samostatne.

## 4. Cieľová štruktúra

```
index.html            markup + zoznam <link>/<script> (poradie = poradie načítania)
css/                  tokens.css, base.css, analyza.css, detail.css, kategorie.css, report.css
js/
  pwa.js              (ostáva v <head>)
  core/               store.js · state.js · format.js (fabs, fe, localDateKey) · errors.js
  domain/             BEZ DOM. tx.js (eDate, txMyAmount, getTxCatAmounts) · analytics.js
                      (anTx, _inAnScope, isCCRepayment, txSpendParts, _periodRange) ·
                      categories.js · debts.js (getDebtLinks, _returnMap) · recurring.js ·
                      cc.js (ccCycleStats) · networth.js
  import/             file.js · parsers.js · parsers-secondary.js · merge.js · transfers.js · xtb.js
  ui/                 nav.js · transactions.js · detail.js · split.js · bulk.js · categories.js ·
                      tags.js · debts.js · dashboard.js · budget.js · goals.js · recurring.js ·
                      networth.js · backup.js · theme.js
  ui/analysis/        period.js · pivot.js · trends.js · charts.js · sankey.js · home-strip.js
  sync/               gdrive.js · bank-sync.js
  export/             xlsx.js · pdf-report.js · reconcile.js
  main.js             štart: loadAll().then(...) + globálne listenery — VŽDY POSLEDNÝ
```

**Pravidlá vrstiev** (stráži test vo fáze 3):
`core` ← `domain` ← `import`/`export`/`sync` ← `ui` ← `main`. `domain` nesmie obsahovať `document.`,
`innerHTML` ani volať `ui`. Funkcie, ktoré dnes miešajú výpočet a DOM, idú do `ui/` a sú zapísané
ako dlh. **Pri rozdelení sa neprepisujú.**

## 5. Fázy

Každá fáza = samostatný build, deploy a otestovanie na telefóne. Nič sa nerobí naraz.

### Fáza 1 — mechanický rez (v186 ✅), čistý refaktor
1. **Testy najprv:** `dom.mjs` pred podaním HTML do jsdom nahradí `<script src="js/…">` obsahom
   súboru, takže testy uvidia to isté ako prehliadač. `syntax.mjs` skontroluje aj `js/**/*.js`.
   `FINTB_APP` ostal: skripty sa berú z adresára vedľa zadaného `index.html`, takže staršia
   rozdelená verzia sa testuje cez `git worktree` (nie cez `git show` do samostatného súboru).
   Chyba skriptu pri načítaní test zhodí (`VirtualConsole`), lebo pri viacerých súboroch
   SyntaxError zahodí len jeden súbor a zvyšok appky beží ďalej.
2. **Rez robí skript, nie model.** Jednorazový `tools/split.mjs` vyreže riadky podľa tabuľky
   rozsahov a zapíše súbory. Model 10 000 riadkov neprepisuje: šetrí to tokeny a vylúči preklep.
3. Výrezy sú **súvislé a v pôvodnom poradí**, pozdĺž existujúcich sekcií a pomenované podľa
   prevažujúceho obsahu. Vo fáze 1 sú **ploché v `js/` a `css/`** (bez priečinkov vrstiev):
   sú to výrezy, nie ešte moduly. Priečinky vzniknú až vo fáze 2.
4. **Dôkaz zhody:** zreťazenie `js/*` v poradí `<script>` tagov (s `main.js` vráteným na
   pôvodné miesto) sa musí **byte-presne** rovnať pôvodnému bloku. To isté platí pre CSS.
   Overí sa skriptom.
5. `?v=NNN`, `sw.js` (`CACHE`, `CORE`), `tests/consistency.mjs`.
6. **Grep pravidlá invariantov** (z fázy 3 vytiahnuté dopredu, nezávisia od vrstiev):
   `t.date` mimo `eDate`/parserov, `toISOString()`, `fabs(…)` + `' €'`. Najprv sa spustia na
   súčasnom kóde. Ak niečo nájdu, nálezy idú do review ako samostatné body a **v rámci rezu
   sa neopravujú** (rez nemení kód).

#### Tabuľka rozsahov (overené na v185, `index.html` = 12 911 riadkov)

Overené skriptom: každý výrez sa **samostatne skompiluje** (`vm.Script`), zreťazenie sa
**rovná originálu** a žiadny CSS rez nepadne dovnútra bloku `{ }`.

| Súbor `js/` | Riadky | Počet | Obsah |
|---|---|---|---|
| `pwa.js` | 18–144 | 127 | PWA v `<head>` (ostáva v `<head>`, pred SheetJS) |
| `store.js` | 2350–2455 | 106 | `Store`, `scheduleSave` |
| `bank-sync.js` | 2456–2659 | 204 | archivovaný sync (R5) |
| `reconcile.js` | 2660–2778 | 119 | rekonciliácia zostatkov + stávková kniha SLSP |
| `pdf-report.js` | 2779–2908 | 130 | mesačný PDF report |
| `xlsx-export.js` | 2909–3150 | 242 | XLSX export, **aj `loadAll()`** (presun vo fáze 2) |
| `state.js` | 3151–3248 | 98 | STATE, CATEGORIES, COLUMNS |
| `parsers.js` | 3249–3613 | 365 | parsery výpisov vrátane sekundárnych bánk |
| `merge.js` | 3614–4042 | 429 | párové presuny, merge (upsert) |
| `bulk.js` | 4043–4160 | 118 | hromadný režim |
| `subcat.js` | 4161–4306 | 146 | podkategórie, vlastný účet |
| `analytics-core.js` | 4307–4386 | 80 | `anTx`, `txSpendParts` |
| `file-import.js` | 4387–4495 | 109 | načítanie súborov |
| `nav.js` | 4496–4651 | 156 | navigácia, moduly, podzáložky |
| `format.js` | 4652–4661 | 10 | formátovanie (`fabs`, `fe`) |
| `dashboard.js` | 4662–4952 | 291 | dashboard, cashflow, nadchádzajúce platby, projekcia |
| `networth.js` | 4953–5309 | 357 | majetok, XTB import |
| `period.js` | 5310–5445 | 136 | pomocníci obdobia |
| `dash-cards.js` | 5446–5692 | 247 | karty dashboardu, cyklus kreditky (**aj `ccCycleStats`**) |
| `transactions.js` | 5693–5786 | 94 | transakcie |
| `tags.js` | 5787–6416 | 630 | tagy, tag report, správa tagov |
| `tag-compare.js` | 6417–6640 | 224 | porovnanie viacerých tagov |
| `tx-list.js` | 6641–6869 | 229 | zoznam transakcií (`renderTx`, `setCat`) |
| `detail.js` | 6870–7449 | 580 | detail transakcie |
| `category-edit.js` | 7450–7565 | 116 | úprava kategórie |
| `categories.js` | 7566–8165 | 600 | Kategórie & pravidlá |
| `backup.js` | 8166–8239 | 74 | záloha do súboru |
| `budget.js` | 8240–8336 | 97 | rozpočet, flex budget (začiatok) |
| `goals.js` | 8337–8548 | 212 | ciele |
| `budget-flex.js` | 8549–9578 | 1030 | rozpočet (flex, grafy, drill, presuny) |
| `analysis.js` | 9579–9818 | 240 | Analýza, Za obdobie, Sankey |
| `pivot.js` | 9819–10688 | 870 | výpočtové jadro + render pivotu |
| `theme-badges.js` | 10689–10716 | 28 | téma, odznaky |
| `prehlady.js` | 10717–10936 | 220 | stránka Pravidelné platby |
| `recurring.js` | 10937–11418 | 482 | definície, „Upraviť mesiac", auto-detekcia |
| `detail-swipe.js` | 11419–11443 | 25 | swipe / klávesy v detaile |
| `balance-chart.js` | 11444–11581 | 138 | graf stavu účtu |
| `ui-global.js` | 11582–11652 | 61 | globálne listenery, inštalácia PWA, error overlay (bez 11618–11627) |
| `debts.js` | 11653–12319 | 667 | zdieľané výdavky a pohľadávky |
| `gdrive.js` | 12320–12668 | 349 | Google Drive sync |
| `split.js` | 12669–12832 | 164 | split transakcií, listenery cat-pickera |
| **`main.js`** | 11618–11627 | 10 | `loadAll().then(...)` — **jediný presun**, na koniec |

CSS (`<style>` 148–1013): `base.css` 148–503 (tokeny + základ) · `analyza.css` 504–523 ·
`detail.css` 524–816 · `data.css` 817–955 (kategórie, tagy, tag report) ·
`pohladavky.css` 956–985 · `report.css` 986–1013.

Nesúrodé výrezy (`xlsx-export.js` s `loadAll`, `dash-cards.js` s `ccCycleStats`, `budget.js`
oddelený od `budget-flex.js` cieľmi) sú zámerné: fáza 1 nič nepresúva. Upratanie je fáza 2.

**Prečo je presun `loadAll().then(...)` bezpečný:** v jednom skripte sa callback spúšťa až
po dobehnutí celého skriptu. Synchrónna časť `loadAll()` pred prvým `await` nesiaha na nič,
čo inicializuje kód za ňou. Jediný rozdiel: listenery `error`/`unhandledrejection`
sa zaregistrujú pred štartom `loadAll()` namiesto po ňom, takže zachytia o niečo viac.

**Prečo `main.js` musí byť posledný:** prehliadač po každom `<script>` spracuje microtasky.
Ak by `loadAll().then(...)` bežal v strednom súbore, callback by sa mohol spustiť skôr, než sa
načítajú funkcie zo zvyšných súborov. V jednom súbore tento problém nebol, lebo sa zdvíhali
všetky deklarácie funkcií.

### Fáza 2 — presun funkcií do správnych vrstiev (niekoľko verzií, po vrstvách)
Poradie: `core` → `domain` → `import/export/sync` → `ui`. V každom kroku sa presúvajú **celé
funkcie bez úprav tela** a golden ostáva byte-identický. Pri klasických skriptoch je presun
bezpečný, lebo funkcie sa volajú až po načítaní všetkých súborov (overené v §2). Výnimku tvorí
top-level kód. Okrem štartu v `main.js` je to (v186): listenery v `ui-global.js` a `split.js`,
registrácia SW v `pwa.js`, IIFE čítajúce localStorage v `categories.js` a `debts.js`
a inicializátor v `parsers.js`. Pri presune treba zachovať ich vzájomné poradie (poradie
listenerov na `document`), preto sa top-level riadky presúvajú len spolu s celým súborom
alebo do `ui-global.js` v tom istom poradí.

### Fáza 3 — strážcovia hraníc
`tests/architecture.mjs`:
- mapa „globálny názov → súbor" a zakázané smery závislostí (`domain` → `ui` = chyba),
- grep pravidlá z invariantov: `t.date` mimo `eDate`, `toISOString()` v `domain/` a `ui/analysis/`,
  `fabs(…) + ' €'`,
- duplicitné top-level názvy naprieč súbormi (v jednom súbore ich zachytil parser, po rozdelení
  by sa prejavili až za behu).

Až potom sa mení dokumentácia (ARCHITECTURE.md, AGENTS.md) a postup z CLAUDE.md
„nikdy nečítaj celý `index.html`" prestane byť potrebný.

**Mimo rozsahu tohto plánu:** zjednotenie „7 miest perzistencie" do jedného registra (mení
správanie, dostane vlastný plán), verzia schémy a migrácie, IndexedDB, ES moduly.

## 6. Riziká

| Riziko | Pravdepodobnosť | Ochrana |
|---|---|---|
| Init beží pred načítaním všetkých súborov | vysoká, ak sa prehliadne | `main.js` posledný + test, že posledný `<script>` je `main.js` |
| Zmes starých a nových súborov po deployi (HTTP cache, SW) | stredná | `?v=NNN` + bump `CACHE` + `consistency.mjs` |
| Offline prvé spustenie bez JS súborov v cache | stredná | `CORE` obsahuje všetky súbory (oba smery stráži test); zlyhanie stiahnutia ktoréhokoľvek js/css **zruší inštaláciu SW**, takže ostane stará verzia aj s cache (nájdené v review v186) |
| Chyba v jednom súbore už nezastaví zvyšok (iný spôsob zlyhania) | nízka | error overlay ukáže názov súboru; testy pri chybe načítania padnú (review v186) |
| Dlhšie okno pri prvom načítaní bez cache: UI je vykreslené, ale 41 skriptov sa ešte sťahuje (klik na `onclick` → ReferenceError) | nízka (len prvé načítanie na pomalej sieti) | zatiaľ nič; `defer` mení sémantiku, prípadne vo fáze 2 |
| Error overlay sa registruje až na konci, takže chyby pri načítaní nezachytí | existuje už dnes | dá sa riešiť presunom do `core/errors.js` ako prvého súboru (mení správanie, preto vo fáze 2) |
| Testy načítajú iný obsah ako prehliadač | nízka | jsdom loader inlinuje rovnaké súbory, plus test zhody zreťazenia |
| Duplicitný top-level `let` naprieč súbormi | nízka vo fáze 1 (rez = pôvodný kód) | `architecture.mjs` |

**Rollback:** `git revert` + push. SW je network-first, takže po revertnutí sa vráti pôvodný jeden súbor.

## 7. Testovacie scenáre

Automatické (každá fáza): `npm test` (syntax všetkých súborov, smoke, golden byte-identický),
test zhody zreťazenia (fáza 1), `consistency.mjs`, od fázy 3 aj `architecture.mjs`.

Ručne na desktope (`python -m http.server` v koreni, nie `file://` — SW tam nebeží):
1. Čistý profil: appka sa načíta, konzola je bez chýb, Domov/Analýza/pivot ukazujú rovnaké čísla ako predchádzajúca verzia.
2. **Update:** profil s nainštalovanou starou verziou → nasadiť novú → reload. V DevTools → Network majú
   všetky `js/*` nové `?v=NNN` a v Application → Cache Storage je len nový `fintb-vNNN`.
3. **Offline:** po načítaní DevTools → Offline → reload. Appka beží celá.
4. Klik na každú položku navigácie, otvoriť detail transakcie, import vzorového výpisu, export XLSX.
5. Android PWA: aktualizácia nainštalovanej appky, potom offline štart.

## 8. Otvorené otázky
- R5: zmazať archivovaný kód bankovej synchronizácie? (samostatné rozhodnutie)
- Má `?v=` a bump `CACHE` robiť malý skript (`tools/bump.mjs`), alebo ručne + test?
  Odporúčanie: skript, lebo bump bude meniť tri miesta.
