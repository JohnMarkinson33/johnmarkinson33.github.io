# finTB — pravidlá práce

## Jazyk
Komunikácia **po slovensky**, vrátane komentárov v kóde a UI textov.

## Čo je tento projekt
`index.html` = celá appka na osobné financie. Vanilla JS, localStorage, SheetJS z CDN,
Canvas grafy. **Žiadny framework, žiadny build step, žiadny backend v appke.**
Vývojár aj jediný používateľ = Mato. Primárne Android PWA, desktop na vývoj a analýzu.

Nasadenie: GitHub Pages, repo `johnmarkinson33.github.io`, appka je `index.html` v koreni.
Vedľa nej **nemazať**: `manifest.json`, `sw.js`, `icon-192.png`, `icon-512.png`,
`icon-maskable-512.png`, `privacy.html`, `terms.html`.

## ⚠️ Čítanie súboru — kritické
`index.html` je obrovský jednosúborový dokument. **Nikdy ho nečítaj celý.**
Postup vždy: `grep -n "kotva"` → `sed -n 'X,Yp'` na cieľový blok → až potom edit.
Čítanie celého súboru spáli kontext a nič nepridá.

## Štýl spolupráce
- **Priama implementácia** pri UI, kozmetike, bugfixoch a jasne zadaných veciach.
- **Návrh s rozhodovacími bodmi + odporúčaním** pri architektúre alebo novom dátovom
  koncepte — počkaj na „poďme" / „podľa odporúčaní", až potom píš kód.
- Pri deployi vždy vysvetli: **root cause → čo sa zmenilo → ako to otestovať na desktope**.
- Máš **stále povolenie pokračovať v práci**, kým Mato testuje.

## Build postup (nemenný)
1. Čítať kód pred editom (`grep -n` / `sed -n`) — nikdy needitovať naslepo.
2. Edit tool s unikátnou kotvou. Ak kotva nie je unikátna, **rozšír ju** o okolitý riadok;
   nikdy neriešiť problém tým, že sa nahradí prvý výskyt.
3. Syntax check inline scriptov: `node tests/syntax.mjs`
4. `npm test` v `tests/` — jsdom smoke + **golden pivot snapshot musí byť byte-identický**.
   V git worktree chýba `tests/node_modules` (je v `.gitignore`) — namiesto inštalácie
   ho prepoj z hlavného checkoutu (junction na `C:\Claude\fitTB\tests\node_modules`).
5. Bump verzie v `title="verzia buildu">vNN` (sekvenčne: v159 → v160 → …).
6. Commit s popisom zmeny, `git push` = deploy na GitHub Pages.

Ak sa golden snapshot zmenil **zámerne** (zmena výpočtu), regeneruj ho
(`npm run golden`), ale v commit message to výslovne uveď a vysvetli prečo.

## Dátový model — INVARIANTY (porušenie = tiché chyby)

| Invariant | Popis |
|---|---|
| `eDate(t)` | = `t.dateOverride \|\| t.date`. Používať **všade** vrátane sortov. Nikdy `t.date` priamo v analýze. |
| `txMyAmount(t)` | môj podiel (shared výdavky, vrátky pohľadávok). |
| `getTxCatAmounts(tx)` | **jediný** zdroj per-kategória súm; Σ === `txMyAmount`. |
| `anTx({...})` | **kanonický** analytický filter: scope účtu + excluded + CC splátky + vylúčené tagy. |
| `_inAnScope(t)` | kontrola scope pri multi-bank. |
| `isCCRepayment(t)` | splátky kreditky von zo všetkých výdavkov. |
| `localDateKey(d)` | namiesto `toISOString()` (UTC posun by menil dátumy v CE(S)T). |
| `fabs(n)` | **už obsahuje €** — nikdy nepridávať „ €" navyše. `fe(n)` so znamienkom. |
| `getDebtLinks(tx)` | kompatibilita starý `debtLink` ↔ nový `debtLinks[]`. |
| `anMonth` | **0-indexovaný** (jún = 5). Nikdy nepridávať `-1`. |
| `_returnMap` | cache → nastaviť `null` v `saveD()` a všade, kde sa menia debtLinks. |
| `isNotSpendCat(cid)` | kategória s príznakom `notSpend` (sporenie/investície) **nie je spotreba**. |
| `txSpendParts` / `sumSpendParts` | **jediný** zdroj delenia výdavku na spotrebu a odložené. Invariant: `spend + saved === |txMyAmount|` pre `amount<0`. Nové agregovanie výdavkov v UI musí ísť cezeň, nie cez `amount<0`. |
| sTx/dTx | pass-through spread → nové polia tx sa perzistujú automaticky. |

**BUILTIN kategórie:** potraviny, doprava, restauracie, nakupy, byvanie, zdravie,
zabava, cestovanie, sluzby, sporenie, ostatne. Testovacie dáta **nesmú** kolidovať s týmito ID.

## Architektonické rozhodnutia (nemeniť bez diskusie)
- Analytické funkcie **nikdy** nečítajú goals/budgetMoves (bráni dvojitému počítaniu).
- Priradenie k cieľu **nemutuje** transakcie.
- Detekcia opakujúcich sa platieb len **navrhuje**, plná manuálna kontrola ostáva.
- Sporiace ciele **mimo** net worth (double-counting).
- TX splits: `tx.splits=[{category,amount}]`, žiadne virtuálne záznamy.
- Shared: `tx.shared={people:[{name,amount}]}` na výdavku,
  `tx.debtLinks=[{expTxId,personName,amount}]` na príjme.
- `categoryLocked` nastavuje `setCat()` / `_setCatLocked()` — **nie** `autoSaveDet()`
  (ten beží pri každej zmene poľa).
- CSS base rules musia byť **pred** media queries pri rovnakej špecificite.
- Pivot má **viac builderov** príjmových riadkov — zmena v jednom nestačí.
- **Domov = Analýza** (`homePage()`, v169). Nad pivotom je pás kľúčových čísel
  (`renderHomeStrip()`) — počíta sa cez `anTx`/`sumSpendParts`/`ccCycleStats`/
  `getUpcomingPayments`, **nikdy** vlastným výpočtom.
- **Moduly** (`modules`: dashboard, budget, goals, recurring) sú predvolene vypnuté.
  Vypnutý modul = skryté tlačidlo v navigácii (`data-mod` + `applyModules()`),
  **nie** zmazané dáta ani kód. Nový voliteľný modul = položka v `MODULES_DEFAULT`,
  `MODULE_INFO` a `data-mod` na tlačidle.
- Stránka `pg-prehlady` je dnes modul **Pravidelné platby**; porovnanie období,
  cashflow a miera úspor žijú v Analýze → tab **Trendy** (`#an-trends`, `renderTrends()`).
- Čerpanie cyklu kreditky počíta **jedine** `ccCycleStats()`.
- **Obdobie Analýzy je jedno** (v175): `_periodPreset` + `anYear`/`anMonth` (zdieľané
  s pivotom), rozsah **jedine** cez `_periodRange()`, lišta `renderAnPeriodBar()`.
  Nová záložka Analýzy si nesmie zaviesť vlastný výber obdobia — číta `_periodRange()`
  a prekresľuje sa cez `_periodRerender()`.
- **Detail transakcie** (`#m-det`, v171) má tri vrstvy: prilepená hlavička
  (`_renderDetHead`) · časté polia (kategória, poznámka, tagy) · pokročilé **čipy**
  (`#md-chips .dchip[data-panel]`) · zbalené `<details>` (Údaje z banky, Upraviť
  zobrazenie). **Každý čip otvára inline panel** (`data-panel-body`) — žiadne mini-modály,
  `prompt` ani `alert`. Nová pokročilá funkcia = čip + panel + kľúč v `_detAvail`
  (kedy je dostupná, vrátane modulov), `_detActive` (kedy je zapnutá → panel otvorený
  pri otvorení) a prípadne `_detRenderPanel` (obsah sa skladá pri otvorení). Výnimka:
  split má súhrn priamo v riadku Kategória, jeho panel sa sám neotvára.
  Id `md-*` sa viažu na `openDet`/`autoSaveDet`/shared/debtLinks — **nepremenovávať**
  (smoke test stráži ich prítomnosť).
- Split editor je **jeden kód** pre modál `m-split` (zo zoznamu) aj panel v detaile:
  `openSplitModal(id, inDet)` + `_spEl()` prepína `split-*` ↔ `md-split-*`.
- **Grafy Analýzy** (v172): mesačné rozlíšenie (nikdy denné), max 5 sérií + „Zvyšok",
  zvyšok cez malé násobky. Dáta jedine z `_anCatByMonth()`; súčet poradia = spotreba
  v pivote (stráži test). Žiadne koláče.

## Dizajnová vrstva (od v166)

Tokeny žijú v `:root`. **Nové UI berie hodnoty výhradne odtiaľto** — žiadne nové
natvrdo písané px.

| Skupina | Tokeny |
|---|---|
| Fonty | `--S` Inter (telo, UI, popisky) · `--M` DM Mono (**čísla**) · `--H` Syne (displej, nadpisy) |
| Veľkosti | `--fs-xs` 10 · `--fs-sm` 11 · `--fs-md` 13 · `--fs-lg` 16 · `--fs-xl` 20 · `--fs-2xl` 24 · `--fs-3xl` 32 |
| Raster | `--sp-1` 4 · `--sp-2` 8 · `--sp-3` 12 · `--sp-4` 16 · `--sp-5` 24 · `--sp-6` 32 |
| Tvar | `--r-1` 4 · `--r-2` 8 · `--r-3` 12 · `--bd-soft` · `--el-1` · `--el-2` |

**Pravidlo fontu:** mono je na **čísla**, nie na text. Suma, dátum, počet, percento →
`var(--M)`. Popisok, nadpis, tlačidlo, poznámka → zdedí `--S`, nepísať font-family.
Keď číslo nedostane `--M` výslovne, vyjde v sanse — a stĺpce sa rozídu.

**Komponenty (z pilotu Analýzy, v168)** — pri prerábaní ďalšej obrazovky použiť tieto,
nie vymýšľať nové: `.pg-head/.pg-title/.pg-sub` (hlavička stránky), `.filter-row` +
`.chip` (filtre), `.card-hd` (hlavička karty), `.grid-2` (dve karty vedľa seba),
`.ctip` (tooltip grafu), `.cs` (karta). Grafy Analýzy (v172): `.rank` (poradie — pruhy
namiesto koláča), `.chart-leg` (HTML legenda), `.sm-grid/.sm` (malé násobky). V pivote: `tr.psec` = hlavička sekcie,
`td.cat-cell.sub` = podkategória, heatmapu počíta **`_pivotHeat()`** po vykreslení
(odtieň = sekcia, intenzita = suma / max sekcie) — generátory buniek sa jej netýkajú.
**Z detailu transakcie (v171):** `.dchip` (čip s panelom; `.open` = rozbalený,
`.act` = funkcia zapnutá, `.warn` = negatívny stav), `.det-box` + `.det-ptitle` +
`.det-sub` (panel), `.det-check` (zaškrtávatko s popisom), `.det-actions` (tlačidlá
panelu), `.det-grid2`, `.det-list/.det-li` (zoznam s číslami vpravo), `.det-sel`
(select s vlastnou šípkou). Ovládacie prvky v detaile majú výšku **36 px** (40 px mobil).
**Zo zoznamu Transakcií (v177):** `.tx-badge` + `sh/dl/ms/tp/ex` (štítok stavu),
`.tx-tag` (tag), `.chip.warn` (upozornenie, napr. nezaradené), `.icon-b.on` (zapnutý
nástroj), `tr.sel`/`.tx-card.sel` (výber), `.tx-empty` (prázdny stav), `.bulk-bar`.
**Z prerábky v180–v185:** `.kt-chart` (obal plátna s `.ctip`), `.cy-sel` (select mesiaca
medzi ‹ › v `.per-nav`), `.sum-row` + `.drill-sum` (súčtové riadky), `.nw-strip` (pás
dlaždíc `.sc`), `.nw-amt`/`.nw-num` (sumy a čísla v mono), `.rank-row.rank-static`
(poradie bez kliku), `.chart-leg i.dash` (čiarkovaná séria). Výber v skupine čipov
= `_chipSel(btn)`. Koláče nikde — poradie `.rank`.

**Zdedený dlh (splatený v177–v185):** všetky obrazovky sú na tokenoch a komponentoch.
Vedome ostali: modály (okrem detailu transakcie), staré tooltipy v Trendoch a tag
reporte (`cmp-tip`, `sv-tip`, `tr-*-tip`) a v moduloch Pravidelné platby, Rozpočet,
Dashboard inline štýly — ich hodnoty sú už na tokenoch. Nové UI ide výhradne cez triedy.
**Plátno grafu:** pred meraním `cv.style.width=''`, inak vykreslenie na skrytej stránke
zamkne šírku.

## Perzistencia
Nové nastavenia sa musia pridať na **všetkých 7 miest** perzistencie
(vzor: `reconciliations`, `syncCfg`). Pred pridaním nového kľúča si nájdi všetkých 7
cez `grep -n "reconciliations" index.html` a doplň analogicky.

## Bezpečnosť
Repo je **verejné** (GitHub Pages). Nikdy necommitni:
`APP_KEY`, `EB_PRIVATE_KEY`, `EB_APP_ID`, IBAN, ani reálne bankové dáta v testoch.
Secrets workera žijú výhradne v Cloudflare env. `syncCfg` žije v localStorage používateľa.

## Ďalší kontext
- `docs/finTB_kontext.md` — história verzií (§1), stav roadmapy (§2), banková
  synchronizácia (§3, archív), otvorené úlohy (§4). Čítaj **len keď je téma
  relevantná**, nie preventívne. **Po každom deployi** doplň záznam verzie do §1
  a ďalší krok do §2.
- `docs/finTB_ux_audit.md` — audit UI/UX a fázy redizajnu (§7 má stav fáz).
- `docs/finTB_detail_tx_navrh.md` — návrh detailu transakcie (implementovaný v171).
- `docs/finTB_funkcie.md` — popis funkcií spred v134 (Drive sync, Majetok, Ciele,
  pravidelné platby, pohľadávky, tagy, kôš…). Čítaj, keď sa ich týka zmena.
- Samostatná roadmapa neexistuje — jej úlohu plní `finTB_kontext.md` §2.
- `fintb_worker/worker.js` — Cloudflare Worker (Enable Banking adaptér).
