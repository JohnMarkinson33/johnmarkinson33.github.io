# finTB — architektúra

> Ako je appka postavená a aké pravidlá v nej platia. Proces práce je v [`/AGENTS.md`](../AGENTS.md),
> popis jednotlivých funkcií v [`FUNKCIE.md`](FUNKCIE.md).
> Zmena pravidla alebo rozhodnutia sa zapisuje sem, v tom istom commite ako kód.

## 1. Prehľad

```
index.html          celá appka: <style> · markup · <script>   (~12 900 riadkov)
sw.js               service worker (network-first, offline záloha)
manifest.json, icon-*.png, privacy.html, terms.html
fintb_worker/       Cloudflare Worker (Enable Banking adaptér) — archivované, docs/archiv/banka_psd2.md
tests/              jsdom testy: syntax · smoke · golden pivot (tests/README.md)
tools/mock/         pomocné dáta na vývoj
docs/               dokumentácia (mapa v AGENTS.md)
```

Vanilla JS bez buildu. Dáta v `localStorage` cez `Store` (`window.storage` → `localStorage`),
voliteľná záloha na Google Drive. SheetJS z CDN (import/export XLSX), grafy na Canvase.
Plánované rozdelenie na modulárny monolit: [`plans/rozdelenie_na_moduly.md`](plans/rozdelenie_na_moduly.md).

## 2. Mapa kódu `index.html`

Hľadaj podľa sekčného komentára (`grep -n "== STORAGE ==" index.html`), nie podľa čísla
riadku, lebo čísla sa posúvajú. Poradie v súbore:

| Oblasť | Sekčné komentáre (kotvy) |
|---|---|
| PWA (v `<head>`) | `PWA: service worker + inštalácia`, `PWA diagnostika` |
| CSS | `FÁZA 2: dizajnové tokeny`, `FÁZA 3 (pilot)`, `v171: detail transakcie`, `Kategórie & pravidlá`, `Mesačný report` |
| Úložisko, sync, exporty | `STORAGE`, `SYNCHRONIZÁCIA S BANKOU`, `REKONCILIÁCIA ZOSTATKOV`, `SLSP STÁVKOVÁ KNIHA`, `MESAČNÝ PDF REPORT`, `XLSX EXPORT` (tu je aj `loadAll()`) |
| Stav a kategórie | `STATE`, `CATEGORIES`, `COLUMNS`, `SUBCATEGORY HELPERS` |
| Import | `PARSERS`, `SEKUNDÁRNE BANKY: PARSERY`, `PÁROVÉ PRESUNY MEDZI ÚČTAMI`, `MERGE (count-based upsert)`, `FILE HANDLING` |
| Analytické jadro | `Kanonický analytický filter` (`anTx`), `SPOTREBA vs. ODLOŽENÉ` (`txSpendParts`), `period helpers` |
| Navigácia | `NAVIGATION`, `v169: MODULY A DOMOV`, podzáložky Transakcií a Dát |
| Dashboard, majetok | `DASHBOARD`, `CASHFLOW FORECAST`, `NADCHÁDZAJÚCE PLATBY`, `MAJETOK / NET WORTH`, `XTB IMPORT` |
| Transakcie, tagy | `TRANSACTIONS`, `BULK SELECTION MODE`, `TAGS`, `Tag Report`, `SPRÁVA TAGOV` |
| Detail transakcie | `DETAIL MODAL`, `v171: detail transakcie v troch vrstvách`, `SPLIT TRANSACTIONS`, `DETAIL SWIPE` |
| Kategórie & pravidlá | `CATEGORY EDIT MODAL`, `CUSTOM CATEGORIES` |
| Moduly | `BUDGET`, `FLEX BUDGET`, `GOALS / SAVINGS`, `RECURRING DEFS`, `RECURRING HELPERS`, `RECURRING AUTO-DETEKCIA`, `PREHĽADY` |
| Analýza | `ANALYSIS / PIVOT`, `VŠETKY KATEGÓRIE ZA OBDOBIE`, `SANKEY`, `ZDIEĽANÉ VÝPOČTOVÉ JADRO PIVOTU` |
| Ostatné | `BACKUP`, `THEME`, `BADGES`, `STAV ÚČTU CHART`, `SHARED EXPENSES & POHĽADÁVKY`, `GOOGLE DRIVE SYNC` |
| Štart | `INIT` (`loadAll().then(...)`), `GLOBÁLNY ERROR OVERLAY` |

Sekčné komentáre nie vždy presne sedia s obsahom. Pri neistote hľadaj priamo názov funkcie.

## 3. Dátový model — invarianty (porušenie = tiché chyby)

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
| `txSpendParts` / `sumSpendParts` | **jediný** zdroj delenia výdavku na spotrebu a odložené. Invariant: `spend + saved === \|txMyAmount\|` pre `amount<0`. Nové agregovanie výdavkov v UI musí ísť cezeň, nie cez `amount<0`. |
| sTx/dTx | pass-through spread → nové polia tx sa perzistujú automaticky. |

**BUILTIN kategórie:** potraviny, doprava, restauracie, nakupy, byvanie, zdravie,
zabava, cestovanie, sluzby, sporenie, ostatne. Testovacie dáta **nesmú** kolidovať s týmito ID.

## 4. Architektonické rozhodnutia (nemeniť bez diskusie)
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
- Párovanie pravidelných platieb s transakciami robí **jedine** `recurMonthTx` (v176),
  zásahy do mesiaca jediné okno „Upraviť mesiac" (FUNKCIE.md §10).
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
- **Rozpočet** ostáva „pokrytie plánu", nie súčet transakcií (rozhodnuté 1. 12. 2026).
- **Mesačný a ročný pivot sa nezlučujú** — zdieľajú výpočtové jadro `buildPivotData`,
  líšia sa buckety, navigácia a sekcia „Vyrovnané".

## 5. Dizajnová vrstva (od v166)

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

## 6. Perzistencia
Nové nastavenia sa musia pridať na **všetkých 7 miest** perzistencie
(vzor: `reconciliations`, `syncCfg`). Pred pridaním nového kľúča si nájdi všetkých 7
cez `grep -n "reconciliations" index.html` a doplň analogicky. Zoznam miest a kľúčov:
[`FUNKCIE.md`](FUNKCIE.md) §1. Je to známy dlh; zjednotenie do jedného registra je
v ROADMAP.md.

## 7. Testy
`tests/` (podrobne v [`tests/README.md`](../tests/README.md)): `syntax.mjs` (syntax inline
skriptov), `smoke.mjs` (jsdom: kľúčové obrazovky, id `md-*`, invarianty), `golden.mjs`
(vyrenderovaný pivot nad pevnými dátami a pevným dneškom musí byť byte-identický).
Spustenie: `cd tests && npm test`.

## 8. Známy dlh
- Jeden ~12 900-riadkový súbor → plán rozdelenia v `plans/rozdelenie_na_moduly.md`.
- 7 miest perzistencie namiesto jedného registra (§6).
- Modály a staré tooltipy mimo dizajnovej vrstvy (§5).
- Podozrivé miesta v starších funkciách: [`FUNKCIE.md`](FUNKCIE.md) §17.
