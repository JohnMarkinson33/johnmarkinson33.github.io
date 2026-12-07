# finTB — referenčný kontext (stav v172, november 2026)

> Tento súbor sa **nenačítava automaticky**. Otvor ho, len keď je téma relevantná.
> Trvalé pravidlá sú v `/CLAUDE.md`.

---

## 1. História v134 → v172

**v134–v137 (Balík 8 — multibank):** `_anBank` scope ('tatra' default), párové presuny,
Revolut poplatky, Slsp `bankCat`, `_accClearTxs`, Slsp stávková kniha.

**v138–v141 (Balík 9 — reporty):** PDF mesačný report (canvas grafy → PNG, print CSS),
XLSX export (3 hárky so vzorcami), tab **📅 Za obdobie** (presety + vlastný rozsah),
tab **🔀 Tok** (Sankey inline SVG).

**v142–v143 (Balík 10 — správnosť):** rekonciliácia zostatkov (`reconciliations` na 7
miestach, korekčná tx `reconAdjust:true, excluded:true`); **splits audit** — opravené 3
úniky (rozpočet čítal surové TX → ignoroval excluded/CC/scope!, budget drill, investície).

**v144:** shared → **net** zjednotenie (PDF report, Za obdobie, XLSX Mesačný) — súčty
konečne sedia s dashboardom.

**v145:** CSS zladenie pivotu; overené, že Budget vs actual je hotový a správny.

**v146–v148 (PWA fix):** pôvodne blob: manifest **aj** blob: SW → Chrome oboje odmieta,
inštalácia nikdy nemohla fungovať (chyby prehltnuté v prázdnom `.catch`). Riešenie:
statické `manifest.json` + `sw.js` + 3 ikony, `beforeinstallprompt` → tlačidlo ⬇ v hlavičke,
**📲 PWA diagnostika** v Dátach. Bug v SW: `caches.addAll` je atomický → cachovanie po
jednom (v148). Rozuzlenie: Pixel neponúkal inštaláciu, lebo **Pixel Launcher nebol
predvolený** (Chrome vtedy prompt potichu potlačí). Boli to **dve nezávislé chyby**.

**v149–v150 (dizajn):** tri úrovne ovládačov — pohľady = **podčiarknuté taby**, filtre
období/účtu = **`.seg` segmented control**, tagy = **999px pill chipy**. Pivot: `.hc` =
**cell-tint** (color-mix 11 %), hairline oddeľovače. **Cashflow presunutý do Prehľadov**;
`_syncAnLineToPivot()` — graf Vývoj kategórií sleduje zvolené obdobie pivotu.

**v151:** Sankey label vo vyhradenom páse (TOP=34); drill kategórie v Za obdobie; goal
picker **len príjmy** (Math.abs by výdavok chybne pripočítal); strop presunu prebytku
`_catAvailForMove()` + hint `#mv-avail`.

**v152:** **📅 Rozdelenie platby medzi mesiace** — `splitTxAcrossMonths()`, 2–12 častí,
centové delenie, `dateOverride` dozadu, day-clamp na kratší mesiac,
`monthSplitGroup`/`monthSplitPart`, opätovný klik = zlúčenie späť.
Guardy: transferPair/splits/shared/debtLinks.

**v153 (audit):** Porovnanie období aj Cashflow cez `anTx({})` + `txMyAmount` (predtým
surové TX → presuny nafukovali obe strany); Top obchodníci a Výdavky v čase na net; goal
picker vylučuje excluded/transferPair/CC; budget drill sort podľa `eDate`.

**v154:** XLSX stĺpec **Môj podiel**; `avgMonths = dni/30.44`; backup filename cez
`localDateKey`; riadok „VYLÚČIŤ TAGY" skrytý na tabe Tagy; scope selektor na Prehľadoch;
`_anRerender` rozšírený (bol slepý na period/sankey/prehlady).

**v155:** 📅 badge v analýza drille + pole v detaile; detail Suma cez `txMyAmount` →
„tvoj príjem (zostatok po vrátkach)" + fix dvojitého €€; 🎯 presun prebytku priamo z
budget drillu; **ročný aj mesačný pivot: príjmovo-dominantné kategórie ukazujú čistý tok
každý mesiac** (príčina: clamp `Math.max(0,-v)` orezával záporné mesiace na „—").

**v156–v159:** banková synchronizácia — viď §3.

**v160 (oprava nesedícich zostatkov po importe):** dve tiché chyby zavedené so syncom (v156).

*Root cause A — sync claim bral aj transakcie kreditky.* Filter kandidátov v `_syncApply`
používal `txBank(t)==='tatra'`, ale `txBank()` = `t.bank || 'tatra'` a transakcie kreditky
sa vytvárajú **bez** poľa `bank` → vrátil im 'tatra'. Filtru zároveň chýbalo
`source==='account'`. Sync tak mohol „claimnúť" tx kreditky (zhodná suma, dátum ±4 dni):
claim robí `return`, takže sa **účtová tx vôbec nepridala**, a `accountBalance('tatra')`
(ráta len `source==='account'`) o ňu natrvalo prišiel. Navyše dostala `tbId`, takže ju
každý ďalší sync preskočil — chyba sa sama neopravila. Fix: `source==='account'` +
`!reconAdjust` vo filtri (korekčné riadky rekonciliácie nemajú náprotivok v banke).

*Root cause B — import vyžadoval presnú zhodu mena obchodníka.* Sync placeholdery majú
merchant `'Kartová platba'` / `'Výber hotovosti'`, XLSX skutočné meno → zhoda zlyhala →
import pridal **duplikát** a zostatok narástol. Sync smerom von je pritom fuzzy, takže
vznikla asymetria: „import → sync" fungovalo, „sync → import" vyrábalo duplikáty.
Fix: import teraz pri zlyhaní presnej zhody hľadá `syncPlaceholder` (suma + dátum ±4 dni)
a **doplní doň meno** namiesto pridania novej tx; `tbId`/`syncAdded` ostávajú. Tým je
vyriešená aj dlho otvorená úloha §4.1 — pravidlo „najprv import, potom sync" už neplatí.

*Root cause C (latentná)* — refresh existujúceho riadku pri re-importe nezachovával `tbId`
ani `syncAdded`, takže opakovaný import strhol bankové ID a ďalší sync pridal duplikát.
Fix: oba kľúče sa zachovávajú rovnakým patternom ako `splits`/`shared`.

Náprava už poškodených dát: tlačidlo **🩹 Opraviť chybné bankové ID** (`_syncFixBadIds()`)
odoberie `tbId` transakciám s `source!=='account'` a resetne `syncCfg.last`, aby sa
chýbajúce účtové transakcie stiahli nanovo.

Regresné testy v `tests/smoke.mjs` (5 nových asercií) — overené, že na v159 kóde padajú
(`FINTB_APP=… node smoke.mjs` proti `git show HEAD:index.html`). Golden pivot nedotknutý.

**v161 (re-import zdvojoval platby rozdelené medzi mesiace):** skutočná príčina toho,
prečo Matovi po **ručnom importe** nesedel zostatok ani čerpanie — v160 opravoval síce
reálne, ale iné chyby (sync), ktoré sa ho pri čisto manuálnom workflow netýkali.

*Root cause:* `splitTxAcrossMonths()` mení `amount` jednotlivých častí (−300 € → 3× −100 €)
a časti sú `{...tx}` kópie, takže **dátum aj obchodník ostávajú z originálu**. Import ale
páruje na `dátum + suma + obchodník` (účet: `mergeTransactions`, kreditka: `existingSigMap`
so zhodou na presnú sumu). Pôvodný riadok vo výpise (−300 €) tak nesedel so žiadnou časťou
→ import ho pridal **znova popri častiach** → zostatok aj čerpanie narástli o celú sumu.
Pri každom ďalšom importe prekrývajúceho obdobia sa to zopakovalo.

*Fix:* `_monthSplitGroups(source)` poskladá skupiny z dát (súčet častí + dátum a obchodník
z originálu) a obe vetvy importu pred pridaním novej tx overia, či ju už nepokrýva
rozdelená platba. Skupiny sa počítajú z existujúcich dát, takže to funguje **aj na platby
rozdelené pred v161** — netreba migráciu. Navyše refresh aj CC upgrade teraz zachovávajú
`monthSplitGroup`/`monthSplitPart`/`amount`, inak by re-import časť prepísal plnou sumou
z výpisu a skupina by prestala sedieť. Import to hlási: „N už rozdelených medzi mesiace".

Regresné testy: 4 nové asercie, overené proti v159 — tam padajú s posunom zostatku
**−300 €** (presne plná suma rozdelenej platby) a duplikátom v účte aj na kreditke.

**v162 (import bežného účtu aj z CSV):** dropzone „Bežný účet" berie popri XLS/XLSX aj
**CSV** (Tatra), parser sa volí podľa prípony. Nový `parseAccCSV()` + `_decodeCsv()`.

*Formát:* stĺpce `Dátum spracovania | Dátum zúčtovania | Suma | Mena | Typ | Predčíslie |
Číslo účtu | Kód banky | IBAN | VS | ŠS | KS | Referencia platiteľa | Informácia pre
príjemcu | Popis`. Suma je vždy kladná, **znamienko nesie stĺpec `Typ`** (Kredit/Debet).

*Dve pasce, ktoré CSV prináša:*
1. **Kódovanie.** Výpis účtu chodí v **UTF-8**, výpis kreditky vo **windows-1250** —
   `doImport` pritom čítal text natvrdo ako 1250. `_decodeCsv()` skúsi striktný UTF-8
   a pri páde spadne na 1250 (CP1250 diakritika tvorí neplatné UTF-8 sekvencie).
2. **CSV nemá stĺpec `Príjemca` ani `Obchodné miesto`.** Tá istá platba preto z CSV vyjde
   s **iným `merchant` stringom** než z XLS → kľúč `dátum|suma|merchant` ju minie a import
   by pridal duplikát (rovnaká trieda chyby ako v160/v161 → nesedel by zostatok).
   Riešenie: **zhoda cez protiúčet** — `_crossFormatMatch()` páruje na rovnakú sumu +
   rovnaký IBAN + dátum do 3 dní, VS musí sedieť, ak ho poznajú obe strany. Nájdený
   existujúci riadok sa **neprepíše** (XLS meno je bohatšie), len sa doplnia prázdne polia;
   hlási sa ako „N už evidovaných z iného formátu". `_monthSplitGroups()` preto nesie aj
   `iban`, inak by rozdelená platba z CSV pribudla znova celá.

*„Informácia pre príjemcu" má dva významy:* pri prevode je to poznámka používateľa
(„Azifood"), pri karte reťazec banky `<maska karty> <MIESTO> <RRRRMMDD> <čas> <suma>`.
`_accCsvCardInfo()` rozoberie kartový tvar, inak sa pole berie ako poznámka.
⚠️ Kartová vetva je odvodená z XLS správania — **vzorka CSV s kartovými platbami zatiaľ
nebola k dispozícii**, po prvom reálnom importe overiť mená a dátumy.

Testy: 16 nových asercií (41 celkovo), golden pivot nedotknutý. Overené aj end-to-end
v prehliadači: prvý import 3 nové, re-import 0 nových, import nad XLS dátami 0 nových
a nulový posun zostatku.

**v163 (čisté čerpanie kreditky):** dlaždica cyklu ukazuje čisté čerpanie (debety mínus
vrátky), hrubá suma ostáva v podriadku; v rolldowne transakcií sú vrátky zelené.
Limit zostáva zámerne na hrubom čerpaní — banka ho tak počíta.

**v164 (obnova zálohy ticho strácala dáta):** `importBackup()` aj `_gdApplyData()`
priraďovali `reconciliations`, `syncCfg` a limit kreditky do pamäte a DOMu, ale
**neukladali** ich. Prežili len do najbližšieho `saveD()` — kto po obnove reloadol skôr,
než čokoľvek zmenil, prišiel o rekonciliácie aj o limit. Doplnené tri `Store.set()`.
Testy: 4 nové asercie (45 celkovo); proti `HEAD~1` padajú presne tri „v úložisku",
kým „v pamäti" prechádza — presný podpis tejto chyby.

**v165 (spotreba vs. odložené — fáza 1 UX auditu):** sporenie a investície prestali byť
výdavkom. Nový príznak kategórie **`notSpend`** (predvolene zapnutý pre `sporenie` a pre
každú kategóriu s `isInvestment`, podkategórie dedia; prepínateľný v editore kategórie)
a tri helpery: `isNotSpendCat()`, `txSpendParts()`, `sumSpendParts()`.

*Invariant, ktorý to celé drží:* `spotreba + odložené === pôvodné „výdavky"`. Nič sa
nestráca ani nepribúda, len sa delí na dve veci s rôznym významom. Je to **zmena čítania
dát, nie dát** — vypnutím príznaku sa appka správa ako predtým.

*Kde to vidno:*
- **Dashboard** — dlaždica „Výdavky / mesiac" klesla o odložené a dostala podriadok
  „+ odložené"; kliknutie otvorí mesačný pivot. Koláč Kategórie ukazuje spotrebu.
- **Analýza** — mesačný aj ročný pivot majú nový blok **„Odložené — nie je spotreba"**
  (fialový) pod ∑ Výdavky. Riadok „Čistý zostatok" sa pri odloženom premenuje na
  **„Príjem − spotreba"**, aby netvrdil, že tie peniaze sú ešte na účte.
  Koláč aj stohovaný graf výdavkov kreslia spotrebu; nezaradené už nekončia v „ostatne",
  ale majú vlastnú pseudo-kategóriu.
- **Prehľady** — porovnanie období, cashflow aj miera úspor počítajú spotrebu.
  **Miera úspor stúpla o ~15 b.b.** (august na mocku: −5,2 % → +9,7 %) — appka predtým
  tvrdila, že si prerobil, hoci si odložil.
- **Budget** — nepredstiera, že je súčet transakcií. Priznáva pokrytie:
  *„Rozpočtom pokryté X z Y spotreby · mimo rozpočtu · nezaradené · odložené"*, plus nový
  blok **„Mimo rozpočtu"** so zoznamom kategórií bez limitu (klik otvorí ich transakcie).

*Prečo to bolo treba:* appka na **77 miestach v 24 funkciách** samostatne rozhodovala, čo
je výdavok (`amount<0`), takže každá obrazovka mohla odpovedať inak — a odpovedala.
Časť plôch sporenie vynechávala (stohovaný graf, graf porovnania), iná nie (dlaždice,
pivoty, miera úspor). Detaily a merania: `docs/finTB_ux_audit.md`, rozsah a rozhodnutia:
`docs/finTB_faza1_spec.md`.

Testy: 15 nových asercií (60 celkovo) vrátane invariantu. **Golden pivot ostal
byte-identický** — seed nemá sporiacu transakciu, takže zásah nikam nevytiekol.
Overené na mock dátach (676 tx / 14 mesiacov): rozdiel invariantu 0,00 € vo všetkých
mesiacoch a súčty naprieč Dashboardom, pivotom aj Budgetom sedia na jedno číslo.

*Zámerne mimo rozsahu (fáza 2):* tagy, ostatné grafy Dashboardu, prerobenie Budgetu
na súčet transakcií a celá vizuálna vrstva (dizajnové tokeny, typografická škála,
presun monospace len na čísla).

**v166 (dizajnové tokeny, mono z tela na čísla — fáza 2 UX auditu):** poznámka
„vyzerá to ako spravené s AI" mala merateľné príčiny, nie dojmové: telo appky bežalo
v DM Mono, 16 rôznych veľkostí písma, 75 % textu pod 12 px, padding používal každé celé
číslo 1–14 px a **1 572 inline `style=` proti 509 riadkom CSS**. Pri takom pomere je
konzistencia technicky nemožná — nie je ju kde držať.

*Token vrstva v `:root`:* `--S` Inter (telo a UI), `--M` DM Mono (**čísla**),
`--H` Syne (displej); typografická škála `--fs-xs…--fs-3xl`; raster 4 px
`--sp-1…--sp-6`; rádiusy `--r-1…--r-3`, mäkký okraj `--bd-soft`, elevácia
`--el-1/--el-2`. Pravidlá sú v `CLAUDE.md` → *Dizajnová vrstva*.

*Čo sa zmenilo viditeľne:* 29 pravidiel UI (nav, taby, tlačidlá, formuláre, popisky)
prešlo do Inter. Čísla ostali v mono a pribudli tam, kde predtým len **dedili** mono
z `<body>` a po prepnutí by vypadli do sansu: sumy v tabuľke transakcií, dátumy,
bunky pivotu, drilldown, rozpočtové čísla, hodnoty v modáli, dedup log, číselné vstupy.
`body` dostalo `font-variant-numeric:tabular-nums`. Dlaždicové čísla (`.sc-v`)
zo Syne do mono — Syne je displejový font, na scanovanie čísel zlý. Povrchy (karty,
modál, pivot) majú mäkší okraj a jemný tieň namiesto tvrdého rámčeka.

*Čo sa zámerne NEzmenilo:* 785 inline `font-size` deklarácií a off-raster paddingy.
Prepísať ich plošne by znamenalo, že CSS beží na škále a inline štýly na starých
hodnotách — teda **viac** nejednotnosti, nie menej. Patria do fázy 3, kde sa preberá
obrazovka po obrazovke. Tokeny sú zatiaľ použité len tam, kde hodnota už na škále
sedela, takže sa nič neposunulo.

*Overené:* golden pivot byte-identický (presne tá kontrola, ktorú si audit pýta —
ak sa pri dizajnovej zmene pohne, zásah vytiekol), 60/60 testov, žiadny vodorovný
pretok ani orezaný text na 375 px ani 1 100 px na šiestich obrazovkách, svetlý
aj tmavý režim.

**v167 (hlavička pivotu):** posledný týždeň mesiaca sa vypisoval zle („30.11–6.11"
namiesto „30.11–6.12") — `getWeeks()` chcel koniec orezať na mesiac, ale
`Math.min(6,30)` nič neoreže a mesiac sa natvrdo nastavil na aktuálny. Popis je teraz
skutočný rozsah týždňa. Golden zámerne regenerovaný — zmenila sa jedna bunka hlavičky.

**v168 (Analýza na tokenoch — fáza 3, pilot):** prvá obrazovka prerobená naplno na
token vrstve z v166. Overuje, že systém funguje na reálnej ploche, než sa rozlezie.

- **Skutočná heatmapa.** Predtým mala každá bunka farbu svojej kategórie a rovnakú
  intenzitu bez ohľadu na sumu — dúhová mriežka, z ktorej sa nedalo vyčítať, kde sú
  veľké peniaze. Teraz `_pivotHeat()`: odtieň = sekcia, intenzita = suma / maximum
  sekcie. Mimo výdavkov stlmená (×0,45), inak by osamotená bunka (jediný príjem,
  rovnaké sporenie každý mesiac) bola najťažší prvok obrazovky. Počíta sa **po**
  vykreslení z textu buniek — 13 generátorov buniek v oboch pivotoch sa nemenilo.
- **Sekcie** (Výdavky / Odložené / Príjmy / Vyrovnané) sú text v priestore, nie
  farebný pruh; pivot nie je karta v karte.
- **Čitateľnosť:** kategórie 13 px (bolo 10,5), čísla 11 px mono (bolo 10–10,5),
  hlavička 10 px (bolo 8,5), riadky na rastri 8 px.
- **Poriadok na obrazovke:** taby (navigácia) pred filtrom, filter tagov ako tichý
  riadok čipov namiesto kričiaceho „VYLÚČIŤ TAGY Z VÝPOČTU:", emoji preč z tabov
  (mali ich tri z piatich), duplicitná nápoveda „klikni na riadok" preč.
- **Mobil:** prepínač podkategórií sedí v ľavom žliabku (štvorčeky kategórií pod sebou,
  všetky riadky 34 px), taby skrolujú namiesto lámania, hlavička sekcie vľavo aj
  v kompaktnom režime.
- **Inline štýly v markupe Analýzy: 39 → 17.** Päťkrát skopírovaný tooltip je `.ctip`.

Golden pivot ostal byte-identický cez celý redizajn — text buniek sa nezmenil ani
o znak. Zámerne mimo: obsah grafov (fáza 5) — napr. koláč „Podiel príjmov" s jediným
zdrojom ukazuje 100 %, „Vývoj kategórií v čase" je stále 14 čiar v dennom rozlíšení.

**v169 (Analýza ako domov, moduly za prepínačom — fáza 4 UX auditu):** appka sa točila
okolo 8 rovnocenných obrazoviek, hoci reálne sa používala jedna (Analýza). Dashboard
bol domov, ale z 10 sekcií sa sledovali dve-tri; Budget, Ciele a Pravidelné platby
pýtali údržbu a nevracali nič.

*Matove rozhodnutia (30. 11. 2026):* moduly skryť za prepínač · domov = Analýza +
kľúčové čísla · hore stav účtu, spotreba mesiaca, kreditka (čisté), nadchádzajúce
platby · Prehľady ako tab „Trendy".

*Čo sa zmenilo:*
- **Navigácia: 8 → 4 položky** — Analýza · Transakcie · Majetok · Dáta. Appka sa po
  štarte otvorí na Analýze (predtým zostávala na Dátach/Importe).
- **Pás kľúčových čísel** nad Analýzou: stav účtu (podľa zvoleného účtu), spotreba
  mesiaca + odložené (klik → mesačný pivot), čisté čerpanie posledného cyklu
  kreditky, nadchádzajúce platby na 14 dní. Žiadny vlastný výpočet — ide cez
  `anTx`, `sumSpendParts`, `ccCycleStats`, `getUpcomingPayments`.
- **Moduly** Rozpočet, Ciele, Pravidelné platby, Dashboard sú predvolene vypnuté;
  zapínajú sa v Dáta → Moduly. Nič sa nemaže ani nemigruje. Nadchádzajúce platby
  bežia aj pri vypnutom module Pravidelné platby — z existujúcich definícií.
- **Tab Trendy** v Analýze: porovnanie období, cashflow, miera úspor + report/export
  (presunuté zo stránky Prehľady, ktorá je teraz modul Pravidelné platby).
- **`ccCycleStats()`** — výpočet čerpania cyklu kreditky vytiahnutý z `renderCycle`,
  aby pás čísel a dlaždica v Transakciách nemohli dať dve rôzne čísla.
- Dlaždice porovnania sa volajú „Spotreba" (od v165 to spotreba je).
- Nastavenie `modules` je na všetkých 7 miestach perzistencie vrátane zálohy a Drive.

*Overené:* 69/69 testov (9 nových vrátane „obnova zálohy uloží moduly" — presne trieda
chyby z v164), golden byte-identický, štart na Analýze po reloade, zapnutie/vypnutie
modulu sa prejaví v navigácii aj v úložisku, na 375 px bez pretoku.

**v170 (regresia z v169 — kontrola s bankou a pohľadávky späť):** v169 skryl Dashboard
a s ním aj stav účtu v čase, cyklus kreditky a pohľadávky. Pri plánovaní fázy 4 som
chybne vyhodnotil (z čísel riadkov), že cyklus a pohľadávky už sú v Transakciách.
Teraz: Transakcie majú podzáložky **Zoznam · Kontrola s bankou · Pohľadávky**; dlaždice
Stav účtu a Kreditka v páse čísel vedú na Kontrolu. Nový smoke test stráži, že tieto
sekcie nie sú v `pg-dashboard`.

**v171 (detail transakcie v troch vrstvách, nasadené 30. 11. 2026):** podľa
`docs/finTB_detail_tx_navrh.md`, rozhodnutia 1a / 2a / 3 áno. Pravidlá pre ďalšiu
prácu na detaile sú v `CLAUDE.md` (Architektonické rozhodnutia + Komponenty).

- **Hlavička** (prilepená, `_renderDetHead`): názov, suma `--M` veľká, tvoja časť cez
  `txMyAmount`, účtovný dátum · zdroj · kategória, štítky „časť N/M" a „mimo analýz".
- **Časté** vždy viditeľné: kategória (+ 🔒 len pri ručnej, ＋, ✂), poznámka, tagy.
  Pri splite riadok Kategória namiesto vypnutého selectu ukáže súhrn rozdelenia
  (klik = editor).
- **Pokročilé ako čipy, všetky jeden vzor — klik rozbalí inline panel:**
  Zdieľať / Vrátky pohľadávok (podľa znamienka) · Rozdeliť · Medzi mesiace ·
  Vylúčiť · Splátka (len kreditka) · Pravidlo · Cieľ · Pravidelná. Panely idú
  v poradí čipov. Aktívna funkcia (`.act`) = panel otvorený pri otvorení detailu
  (okrem splitu). Stav: `_detAvail` / `_detActive` / `_detInitPanels` /
  `detTogglePanel` / `detOpenPanel` / `_detSyncChips`.
  - *Rozdeliť:* split editor inline cez `openSplitModal(id, true)` (`_spEl`); modál
    `m-split` ostáva pre zoznam. Zrušenie splitu vráti kategóriu najväčšej časti
    (`splitSave` ju nuluje).
  - *Medzi mesiace:* počet 2–12, smer **predchádzajúce / nasledujúce** mesiace,
    náhľad častí (`_monthsPlan`); pri rozdelenej platbe zoznam častí (klik = detail
    časti) a Zlúčiť späť. Nahradilo `splitTxAcrossMonths` (`prompt`/`alert`).
  - *Pravidlo:* inline formulár (`detSaveRule`) s paritou k Upraviť pravidlo —
    kľúčové slovo, pole, podmienka sumy `<`/`>`/`=` (absolútna suma), kategória,
    Splátka KK (len pri kreditke) a voliteľne „Použiť na existujúce" (`reapplyRules`).
    **Oprava** `TypeError`: starý `addRuleFromTx` písal do zmiznutého `#r-kw`.
    Pozor, Pravidlo (kategorizácia) ≠ Pravidelná (pravidelná platba, `markRecurringFromTx`).
- **Moduly:** Cieľ len pri zapnutom module alebo už priradenej tx, Pravidelná len pri
  zapnutom module.
- **Fakty** zbalené v `<details>`: Údaje z banky (`#md-f`, meno IBAN) a Upraviť
  zobrazenie (názov, dátum; príznak „✎ upravené" naživo). Suma a Zdroj vypadli
  z `DET_FIELDS_ALL` (sú v hlavičke).
- **Vzhľad:** ovládacie prvky 36 px (40 px mobil), okraj `--bd-soft`, `.det-sel`.
  Mobil: bottom sheet na celú výšku.
- Ukazovateľ „N / M" a šípky ←/→ sa prepočítajú aj po úprave (`_detPos`) — zmena
  dátumu presunie tx v zozname.
- Žiadna zmena dátového modelu, golden byte-identický. Smoke testy: čipy a panely,
  moduly, prítomnosť `md-*` id, uloženie pravidla aj s podmienkou sumy, rozdelenie
  a zlúčenie medzi mesiace zachová sumu. Prejdené klikaním v prehliadači na desktope
  aj 375 px; reálny Android nie.
- Známe drobnosti (pôvodné, nemenené): „Môj podiel" v zdieľaní píše `40.00 €`
  (bodka, nie `fabs`).

**v172 (grafy Analýzy — fáza 5 UX auditu, posledná):** grafy pod pivotom odpovedali
na otázky, ktoré si Mato nekladie. Koláč „Podiel príjmov" s jediným zdrojom ukazoval
100 %, stĺpce aj čiary boli v **dennom** rozlíšení (väčšinu dní nula) a „Vývoj
kategórií" kreslil 14 čiar cez seba.

- **Koláče → poradie** („Kam idú peniaze" / „Odkiaľ prichádzajú"): vodorovné pruhy,
  suma + %, klik = drill (`drillCat`), top 6 + „ďalšie N".
- **Spotreba po mesiacoch:** vždy 12 mesiacov — ročný pohľad = mesiace roka, mesačný =
  posledných 12 so zvýrazneným zvoleným. Top 5 kategórií + „Zvyšok (N)". Os Y na
  pekných hodnotách. Príjmový stĺpcový graf vypadol (cashflow žije v Trendoch).
- **Vývoj kategórií → malé násobky:** každá kategória vlastný mini graf vo vlastnej
  mierke, suma obdobia, priemer (v mesačnom pohľade **bez** zvoleného mesiaca)
  a odchýlka; nad 3× priemer ukazuje násobok namiesto „+1180 %". Zmizli selecty
  rok/mesiac a „Zobraziť/Skryť všetky" — graf sleduje obdobie pivotu.
- Výpočet: jediný zdroj `_anCatByMonth()` (anTx + getTxCatAmounts, odložené von,
  podkategórie do rodiča, vrátky znižujú, záporný mesiac = 0). **Test:** súčet poradia
  = spotreba v pivote (mock nov 2026: 2 410,99 € v oboch). Golden identický.
- Upratané: `renderAnPie/renderAnStack/renderAnLine`, `anLineHidden`, zatúlaný
  `</div><!-- /an-charts -->` za `</html>`.

**UX audit (fázy 1–5) je tým uzavretý.** Mimo Analýzy ostávajú staré grafy (Majetok,
Rozpočet, tag report, Kontrola s bankou) — tie sú na overovanie, nie na prehľad, a
dlh sa preberá obrazovka po obrazovke.

### v173 — opravy z code review (december 2026)
- **XSS:** názvy obchodníkov, poznámky, popisy a mená v pohľadávkach z importovaných
  výpisov išli do `innerHTML` bez `esc()` (zoznam transakcií, karty na mobile,
  drilldowny, kôš, drill Rozpočtu, vrátky). Teraz všade cez `esc()`.
- **Rozpočet:** hlavičky „Fixné" a „Flexible" mali dvojité „€" (`fabs()+' €'`).
- **Môj podiel** v zdieľaní cez `fabs` (`1 234,56 €` namiesto `40.00 €`).
- **Trendy:** tlačidlo ► bolo v karte Cashflow, ale posúvalo mesiac v karte Miera
  úspor (tá mala len ◄). Presunuté k `#sv-month`.
- **Zrušenie zdieľania** výdavku mazalo príjmu **všetky** `debtLinks` (aj väzby na iné
  výdavky a neminuté vrátky). Teraz sa odstránia len väzby na tento výdavok.
- **Obnova zálohy** (súbor aj Drive) nulovala nič z cache `_returnMap`,
  `_selfRefundMap`, `_notSpendSet` → staré hodnoty do najbližšieho `saveD()`.
- Hromadný tag s apostrofom rozbil `onclick` (`escA`); log duplicít pri importe cez `esc()`.
- Nájdené a **neopravené** (čakajú na rozhodnutie) sú v `finTB_funkcie.md` §17.

### v174 — spotreba aj mimo pivotu, preč mŕtvy odznak (december 2026)
- **Tag report** (jeden aj viac tagov): „Výdavky" → **Spotreba** cez `sumSpendParts`,
  nová dlaždica **Odložené**, rozpad kategórií a časové stĺpce bez kategórií `notSpend`.
- **Analýza → Za obdobie:** dlaždica Spotreba + Odložené; „Rozdiel" ostáva peňažný
  (príjmy − spotreba − odložené), rozpad bez kategórií `notSpend`.
- **Dashboard → Výdavky v čase:** stĺpce = spotreba.
- **Tok (Sankey) zámerne bez zmeny** — je to tok peňazí, sporenie je v ňom legitímny
  výstup (rovnako ako „Úspory"), nie spotreba.
- Zrušený odznak „neoverené" na Transakciách aj filter „🔵 Neoverené": `reviewed`
  nikde nebolo nastavené na true, odznak ukazoval počet všetkých transakcií. Pole
  `reviewed` v dátach ostáva (import ho len prenáša), nič ho nečíta.
- Test: smoke 9b (Za obdobie = `sumSpendParts`, odznak preč) — na v173 padá. Golden identický.

### v175 — jedno obdobie pre celú Analýzu (december 2026)
- **Lišta obdobia** `#an-per-bar` (`renderAnPeriodBar`) pod záložkami Analýzy — na
  Tagoch, Za obdobie, Toku a Trendoch. Na pivotoch je skrytá, tam ostáva ‹ mesiac ›
  pivotu. Čipy: *Tento mesiac · Minulý mesiac · 3 mes. · 12 mes. · Tento rok · Minulý
  rok · Všetko · Vlastné…* + ‹ názov › pri mesiaci/roku. Vybraný čip = `.chip.sel`
  (`.chip.on` je „vylúčený tag", prečiarknutý — iný význam).
- **Stav:** `_periodPreset` = `month` | `year` | `3m` | `12m` | `all` | `custom`.
  `month`/`year` čítajú **`anYear`/`anMonth` — ten istý stav ako pivot**, takže
  zmena mesiaca v pivote sa prenesie všade. „Tento/Minulý mesiac" len nastavia
  `anYear/anMonth`. Predvolené = `month` (= mesiac pivotu). Prechod na Ročný prehľad
  prepne `month→year`, späť na Mesačný `year→month`. Rozsah: `_periodRange()`.
- **Tagy** idú po novom podľa obdobia (predtým celá história tagu); prázdne obdobie
  ponúkne „Zobraziť všetko". **Trendy:** Cashflow a Miera úspor stratili vlastné
  selecty rok/mesiac (`_anTrendSel()`); Porovnanie období ostáva A vs B (dva mesiace).
- Za obdobie a Tok stratili vlastné lišty (`_periodPresetBarHTML` zmazané), predvoľba
  „6 mes." vypadla zo slovníka. Mŕtve `svMonStep` zmazané.
- **Mimo Analýzy** len slovník: 7D/1M/3M/1R/∞ → 7 dní · 1 mes. · 3 mes. · 12 mes. ·
  Všetko (Dashboard, Kontrola s bankou, Rozpočet, projekcia); ◄ ► → ‹ › (Rozpočet,
  Pravidelné platby). Logika nezmenená; stav účtu má ďalej „4 mes.".
- Za obdobie ukazovalo nezaradené ako „null" (`_rpCatName`) — opravené.
- Overené v prehliadači nad mock dátami; test smoke 9c. Golden identický.

### v176 — pravidelné platby: jedno párovanie, jedno okno (december 2026)
- `recurMonthTx()` = jediný zdroj párovania pre Rozpočet, stránku Pravidelné platby,
  nadchádzajúce platby, predpoveď a projekciu. `findRecurTx`/`findRecurTxAll` zmazané.
- Jedno okno **„Upraviť mesiac"** (✎ upraviť) namiesto 4 zásahov; tlačidlá
  **↺ Vrátiť automatike** a **✕ Žiadna platba**. Dáta (`recurMarks`) bez migrácie.
- Príjmové definície sa po novom párujú; automatika vyberie platbu najbližšiu k dňu
  splatnosti; jedna tolerancia 30 %; bez vylúčených tx a splátok KK.
- Podrobný popis (tabuľka akcií, čo sa môže posunúť): `finTB_funkcie.md` §10.
- Test smoke 9d. Overené v prehliadači nad mock dátami. Golden identický.
- ⚠️ **Golden test závisí od dátumu:** seed je v aktuálnom mesiaci a snapshot ukladá
  týždne, takže v decembri 2026 zlyháva aj na nezmenenom v172 (súčty sedia).
  Výstup v173 je byte-identický s v172. Opravené hneď po v173: testy bežia s pevným dneškom 18. 11. 2026 (`tests/lib/clock.mjs`, prepísať cez `FINTB_NOW`).
- Zmazaný `docs/finTB_novy_chat_prompt.md` — zastaraný a obsahoval `APP_KEY`
  v čitateľnej podobe (repo je verejné, kľúč ostáva v git histórii → **vymeniť
  alebo zrušiť worker**).
- Nový `docs/finTB_funkcie.md` — dokumentácia funkcií spred v134.

### v177 — zoznam Transakcií na tokenoch (zdedený dlh, časť 1) (december 2026)
- Stránka `#pg-transactions` → Zoznam prebratá na dizajnovú vrstvu: v statickom HTML
  ostali len `style="display:none"`, ktoré prepína JS; v `renderTx`, `renderTxPage`,
  `_txCardHTML`, `_renderTxBankTabs` len dynamické farby kategórií.
- Hlavička `.pg-head/.pg-sub`; účty sú `.chip` (`.sel` = vybraný, zostatok `.chip-n`
  v mono; na mobile jeden riadok s posunom); filtre v jednom riadku, pod nimi riadok
  akcií (počet v mono · `.chip.warn` nezaradené · Reset · počet na stránku · nástroje
  vpravo). Rozsah dátumov: rýchle voľby sú čipy, aktívny rozsah = `.tx-date-btn.act`.
- Nové triedy: `.tx-badge` (+ `sh/dl/ms/tp/ex`) a `.tx-tag` namiesto inline štítkov,
  `.icon-b.on` (zapnutý hromadný režim), `tr.sel` / `.tx-card.sel`, `.bulk-bar`,
  `.bulk-tag-pk`, `.cat-dot/.cat-emo/.cat-lk`, `.tx-empty`, `.pg-ell`. Tabuľka
  zoznamu má škálu cez `#tx-tbl …` (spoločné `.tbl/.td/.ts` sa inde nemenia).
- Opravy popri tom: hlavička tabuľky v hromadnom režime nemala stĺpec zaškrtávatka
  (posunuté nadpisy) → hlavičku kreslí `renderTxPage` (`_renderTxHead`); na mobile
  sa ťuknutím v hromadnom režime karta neoznačila (menil sa len riadok tabuľky);
  Reset nezrušil filter tagu; prázdny výsledok filtra v tabuľke ukazoval prázdno →
  „Filtru nezodpovedá žiadna transakcia"; stĺpce Info/Miesto/IBAN/VS/Ref idú cez
  `esc()`; hlavičky stĺpcov Kategória/Suma sú prilepené rovnako ako bunky.
- Výpočty nezmenené, golden identický. Overené v prehliadači nad mock dátami
  (desktop, 375 px, svetlý režim, hromadný režim, výber dátumov).

### v178 — opravy z používania: cyklus kreditky, rozbitá diakritika v CSV, splátka z účtu (december 2026)
- **Zmena dátumu nezmenila cyklus kreditky.** `cycDate()` brala vždy `dateProcParsed`
  (dátum zúčtovania), `dateOverride` ignorovala. Teraz má ručne zmenený dátum prednosť
  → transakcia sa presunie do cyklu toho mesiaca (`cycMKey`, `ccCycleStats`, pás na Domov).
  Platí aj pre časti „Medzi mesiace" na kreditke — rozídu sa do svojich cyklov.
- **CSV kreditky s „Z??tovan?".** Import čítal súbor natvrdo ako windows-1250; teraz
  `_decodeCsv` (striktné UTF-8, inak 1250) ako pri účte. Pevné texty banky (stav,
  „Vaša platba") opravuje `_repairCcText` — pri importe aj pri každom načítaní (`dTx`),
  takže sa opravia aj staré záznamy; stav „Zúčtovaná" sa rozpozná aj s „?"/„�"
  (`_ccIsSettled`) → staré transakcie prestanú visieť ako „čaká", rozbité „Va?a platba"
  sa opäť ráta ako splátka. Mojibake („ZĂşÄŤtovanĂˇ") cez `_fixCp1250`.
  Mená obchodníkov s „?" sa nehádajú — tá informácia v súbore nie je.
  Najčastejšia príčina „?": CSV otvorené a uložené v Exceli (ANSI).
- **Čip „Splátka" v detaile** aj pre odchádzajúcu platbu z účtu (`_detAvail.splatka`) —
  `isCCRepayment` príznak `isSplatka` rešpektoval vždy, len UI ho ponúkalo iba na kreditke.
  Popis panelu sa mení podľa zdroja (`#md-splatka-sub`). Pravidlá stále nastavujú
  splátku len na kreditke.
- Golden identický; 5 nových smoke testov (9e).

### v179 — diakritika v menách obchodníkov a popisoch kreditky (december 2026)
- **Slovník** (`_repairCcWords`, pri načítaní aj po importe kreditky): slovo s „?"/„�"
  sa nahradí slovom s diakritikou, ktoré má rovnaký „kľúč" (malé písmená, znak mimo
  ASCII → „?"). Zdroj: slová z ostatných transakcií (váha 3 — staršie čisté importy,
  vlastné premenovania, poznámky) + zabudovaný zoznam `_SK_WORDS` (mestá, bežné slová
  z obchodov). Nahrádza sa len jednoznačne (jediný kandidát alebo 5× prevláda);
  slová s menej ako 2 ASCII písmenami sa nehádajú. Opravuje `merchant`, `place`,
  `description` len na kreditke; `merchantOverride` sa nemení.
- **Opätovný import čistého CSV** opraví staré záznamy: `normM` v dedupe kreditky berie
  „?" a znaky s diakritikou ako zhodné (predtým by „?ILINA" vs „ŽILINA" vytvorilo
  duplikát), a pri preskočení už evidovanej transakcie `refreshText` prepíše rozbité
  meno/miesto/popis čistými. Hlásenie importu: „N opravených mien (diakritika)".
- Golden identický; 3 nové smoke testy (9f).

### v180 — Kontrola s bankou na tokenoch (zdedený dlh, časť 2) (december 2026)
- Transakcie → Kontrola s bankou: obe karty majú `.card-hd` s `.st` (bez inline
  `margin:0`). Obdobie stavu účtu = `.chip.sel` v `#bal-chips` (predtým `.pb`);
  zobrazený výber sedí s `balPeriod` (HTML predtým zvýrazňoval „7 dní", kým graf
  kreslil „1 mes."). Cyklus: ‹ select › a Limit v `.per-nav` vpravo v hlavičke.
- Tooltipy grafov = `.ctip`. Dlaždice cyklu bez inline štýlov (`#cy-stats .sc`,
  `.cy-open`, pruh limitu `.cy-bar`).
- Zoznam čerpania (klik na dlaždicu) je drilldown Analýzy: `.drow` (dátum v mono,
  kategória ako `.tx-badge` s `--c`), súčty `.drill-sum` / `.drill-sum-total`.
  Mená obchodníkov a kategórií idú cez `esc()`.
- Graf cyklu kreditky má farby mriežky a popisov podľa témy (vo svetlom režime bol tmavý).
- Výpočty nezmenené (`ccCycleStats`, `rBalanceChart`), golden identický. Overené
  v prehliadači nad mock dátami (desktop, 375 px, svetlý režim).

### v181 — stránka Dáta na tokenoch (zdedený dlh, časť 3) (december 2026)
- Import, Kategórie & pravidlá, Tagy a Záloha majú hlavičku `.pg-head/.pg-title/.pg-sub`
  (predtým inline 22 px titulok a `.sec-title/.sec-sub`). V statickom HTML stránky ostali
  len `style="display:none"`, ktoré prepína JS.
- Import: riadok `.imp-opts` (počiatočný zostatok v mono + Sekundárne účty + PWA
  diagnostika), poznámka o inštalácii `.data-note`, počet transakcií `.tx-stat`.
- Záloha: dve karty `.cs` s `.card-hd`/`.st` (export/import a Google Drive); PIN
  `.gd-pin`, „zamknúť" je tlačidlo `.gd-lock`. `.backup-box` zrušený.
- CSS tried stránky (`.dz*`, `.fi`, `.imp-btn`, `.log`, `.dup-*`, `.bk-*`, `.cr-*`,
  `.crl-*`, `.crg-*`, `.crp-*` — výsuvný panel, `.cat-grid`, `.tg-*`) prevedené na
  tokeny: písmo na `--fs-*`, odsadenia a medzery na raster `--sp-*`, rádiusy na `--r-*`;
  okraje kariet zoznamu a tagov `--bd-soft`.
- Názvy čakajúcich súborov idú cez `esc()`.
- Výpočty nezmenené, golden identický. Overené v prehliadači nad mock dátami
  (import, kategórie v zozname aj dlaždiciach s panelom, tagy, záloha; desktop aj 375 px).

### v182 — Majetok na komponentoch (zdedený dlh, časť 4) (december 2026)
- Hlavička `.pg-head` s akciami vpravo; súhrn = tri dlaždice `.sc` (`.nw-strip`: čistý
  majetok, aktíva, pasíva) namiesto centrovaného 30 px čísla.
- Aktíva a pasíva: karta `.cs` + `.card-hd` + zoznam `.det-list/.det-li` (sumy v mono).
- **Koláč pozícií zrušený → poradie `.rank`**: pruh = hodnota pozície voči najväčšej,
  vpravo výnos v %; klik na riadok rozbalí podrobnosti (podiel na portfóliu, zisk,
  objem, ceny, dátumy, „Zadať názov fondu"). Predtým bol koláč a pod ním zvlášť zoznam.
  `_drawNwPie` zmazaný.
- Investície: súhrn `.drill-sum`, prepínače „Vývoj hodnoty" / „Pozície" sú čipy
  (`.sel` = otvorené, `_nwToggle`). Grafy vývoja majetku a investícií: tooltip `.ctip`,
  legenda `.chart-leg` (nová čiarkovaná značka `i.dash`).
- Modál položky (`#m-nwitem`) ostal po starom. Výpočty nezmenené, golden identický.
  Overené v prehliadači nad mock dátami (pozície XTB doplnené len dočasne v pamäti),
  desktop aj 375 px.

### v183 — moduly Pravidelné platby a Ciele na tokenoch (zdedený dlh, časť 5a+5b) (december 2026)
- **Pravidelné platby:** hlavička `.pg-head`, karta s `.card-hd` a výberom mesiaca ako
  v Kontrole s bankou (‹ `.cy-sel` › v `.per-nav`), pätička súčtu `.drill-sum` (`.recur-foot`).
  Inline štýly v `renderRecurring`/`renderRecurSuggestions` ostali, ale hodnoty sú
  prevedené na tokeny (`--fs-*`, `--sp-*`, `--r-*`). Názvy definícií, obchodníkov
  a kategórií idú cez `esc()`.
- **Ciele:** hlavička `.pg-head` s tlačidlom vpravo, každý cieľ je karta `.cs` +
  `.card-hd`, pruh `.goal-bar`, čísla v mono; prázdny stav `.empty-state`.
- Modály (`#m-add-recur`, `#m-goal`, „Upraviť mesiac") ostali. Výpočty nezmenené,
  golden identický. Overené v prehliadači nad mock dátami.

### v184 — modul Rozpočet na tokenoch (zdedený dlh, časť 5c) (december 2026)
- Len vizuál, funkčne bez zmeny (rozhodnutie Mata). Hlavička `.pg-head` („Rozpočet"
  namiesto „Budget"), prepínače Flex/Klasický a Reálne/Plán sú `.seg` (predtým `.pb`),
  mesiac ‹ `.cy-sel` › v `.per-nav`, súhrn Flex `.bg-sum`.
- CSS `.bg-*` a inline štýly v `renderFlexBudget`, `renderBudgetCharts`,
  `_renderBudgetCore` majú hodnoty na tokenoch (inline ostali — obsah je hustý a
  funkčne citlivý).
- Oprava: v tabuľke „Plán vs Skutočnosť" sa sumy nad 1 000 € zalamovali (pevná šírka
  64 px) → `min-width` v em + `nowrap`. Chybová hláška Flex rozpočtu ide cez `esc()`.
- Modály (`#m-budget-drill`, `#m-move-money`) ostali. Golden identický. Overené
  v prehliadači (Flex aj Klasický, desktop aj 375 px).

### v185 — modul Dashboard na tokenoch (zdedený dlh, časť 5d — koniec dlhu) (december 2026)
- Prepínače obdobia (Výdavky v čase, Kategórie, Top obchodníci, Projekcia) sú čipy
  `.chip.sel` v `.card-hd`; trieda `.pb` už nikde nie je, CSS `.pb/.pb-row` zmazané.
  Oprava: `setPeriod` zhasínal výber aj v ostatných kartách a HTML zvýrazňovalo
  „7 dní", hoci predvolené obdobie je „1 mes." → `_chipSel()` v rámci skupiny.
- **Koláč kategórií zrušený → poradie `.rank`** (rovnako ako Analýza v172; výpočet
  spotreby bez zmeny). Top obchodníci tiež ako `.rank` (mená cez `esc()`).
- Dve karty vedľa seba = `.grid-2`, tooltipy `.ctip` (aj graf projekcie a grafy Rozpočtu).
- Oprava grafov (projekcia, výdavky v čase, stav účtu, cyklus kreditky): inline
  `style.width` z vykreslenia na skrytej stránke zamkol šírku plátna (graf bol užší než
  karta) → pred meraním sa šírka uvoľní.
- Inline hodnoty v `rDash`, predpovedi, nadchádzajúcich platbách a projekcii na tokenoch.
  Golden identický. Overené v prehliadači nad mock dátami.

---

## 2. Stav roadmapy

> Samostatná roadmapa neexistuje — tento paragraf je jej náhrada. Po každom deployi
> sem doplň, čo je hotové a čo je ďalší krok.

**UX audit je uzavretý (v172).** Po code review (v173) Mato 1. 12. 2026 schválil
ďalší plán. Poradie a stav:

| # | Krok | Stav | Verzia |
|---|---|---|---|
| 0 | Golden test s pevným dátumom (`tests/lib/clock.mjs`) | ✅ | — |
| 1 | Zrušiť mŕtvy odznak „neoverené"; tag report, Za obdobie a Výdavky v čase cez `txSpendParts` (odložené zvlášť; Tok zámerne nie) | ✅ | v174 |
| 2 | **Jeden prepínač obdobia** — v Analýze jedno zdieľané obdobie pre všetky záložky (zdedí mesiac/rok pivotu), mimo Analýzy len jednotný slovník. Slovník: *Tento mesiac · Minulý mesiac · 3 mes. · 12 mes. · Tento rok · Minulý rok · Všetko · Vlastné…*, šípky ‹ › všade | ✅ | v175 |
| 3 | **Pravidelné platby** — jeden algoritmus párovania pre Rozpočet aj stránku, jeden panel „Upraviť mesiac" namiesto 4 mechanizmov; popis zjednotenia do `finTB_funkcie.md` §10 | ✅ | v176 |
| 4 | **Zdedený dlh** obrazovka po obrazovke (nižšie) — všetkých 5 častí hotových | ✅ | v177–v185 |
| 5 | **Porovnanie účtov vedľa seba** — ďalší pohľad v Trendoch | ⏸ odložené (7. 12. 2026) | — |

**Zdedený dlh — rozdelenie** (každá časť = jedna verzia; výpočty sa nemenia, golden stráži):
1. ✅ v177 — Zoznam Transakcií (filtre, tabuľka, karty, hromadný režim).
2. ✅ v180 — Transakcie → Kontrola s bankou (graf stavu účtu, cyklus kreditky).
3. ✅ v181 — Dáta (import, kategórie, pravidlá, tagy, záloha; modál účtov ostal).
4. ✅ v182 — Majetok (koláč → poradie `.rank`, grafy s `.chart-leg`).
5. ✅ Moduly — Pravidelné platby + Ciele (v183), Rozpočet (v184), Dashboard (v185).

**Čo z dlhu ostalo vedome:** modály (účty, položka majetku, cieľ, pravidelná platba,
rozpočet/presun, „Upraviť mesiac") a staré tooltipy v Trendoch a tag reporte Analýzy
(`cmp-tip`, `sv-tip`, `tr-*-tip`). V moduloch Pravidelné platby, Rozpočet a Dashboard
ostali inline štýly, ale s hodnotami na tokenoch. Bod 5 je odložený — roadmapa nemá
ďalší schválený krok, čaká sa na zadanie od Mata.

**Rozhodnuté nechať / odložiť (1. 12. 2026):**
- **Rozpočet** ostáva ako „pokrytie plánu" — neprerábať na súčet transakcií.
- **Bottom sheet** detailu na Androide — odložené (Mato testuje mobil sám a nahlási).
- **PDF report s presetmi období** — odložené.
- **2b Share Target** — nahradí ho nový spôsob zberu dát, rieši sa v samostatnej session.
- **Porovnanie účtov vedľa seba (bod 5)** — odložené celé (7. 12. 2026), kód sa nepísal.
  Pripravený návrh pre prípad návratu: karta v Trendoch, stĺpce = účty za `_periodRange()`;
  riadky príjmy · spotreba · odložené · čistý tok · presuny dnu/von · zostatok začiatok/koniec;
  výpočet cez nový parameter `anTx({bank:id})` (nie prepínanie `_anBank`); prepínač účtu
  karta ignoruje; Slsp mimo porovnania (výsledok v riadku pod tabuľkou); kreditka pod Tatrou;
  top 5 kategórií spotreby na účet ako `.rank`; graf zostatkov všetkých účtov (mesačne,
  `.chart-leg`). Mato chcel body upraviť, ešte nepovedal ktoré.

**Opravy z používania (v178, popri zdedenom dlhu):** cyklus kreditky podľa zmeneného
dátumu, CSV kreditky s rozbitou diakritikou (aj oprava starých záznamov), čip Splátka
pre platbu z účtu; v179 dopĺňanie diakritiky v menách obchodníkov (slovník + opätovný
import čistého CSV). Ďalší krok: Mato overí na reálnych dátach, koľko „?" ostalo,
a ak má z banky čisté CSV za postihnuté mesiace, naimportuje ich znova.

**Redizajn podľa UX auditu** (`docs/finTB_ux_audit.md`):

| Fáza | Stav | Verzia |
|---|---|---|
| 1. Dôvera (jedna spotreba, sporenie/investície von, nezaradené, klikateľné čísla) | ✅ | v165 |
| 2. Tokeny (škála, raster, fonty) | ✅ | v166 |
| 3. Pilot (Analýza na tokenoch) | ✅ | v168 |
| 4. IA (Analýza ako domov, moduly za prepínačom) | ✅ | v169–v170 |
| ➕ Detail transakcie (mimo pôvodných fáz, vložené pred 5) | ✅ | v171 |
| 5. Grafy (poradie, 12 mesiacov, malé násobky) | ✅ | v172 |

**Zdedený dlh** z `CLAUDE.md`: ostatné obrazovky (zoznam Transakcií, Dáta, Majetok,
moduly) prebrať na tokeny a komponenty obrazovku po obrazovke. Detail transakcie
(v171) a Analýza (v168, v172) už sú hotové; staré grafy mimo Analýzy (Majetok,
Rozpočet, tag report, Kontrola s bankou) ostávajú, kým sa nepreberie ich obrazovka.

**Funkčné balíky 1–10 hotové** (3 zrušený, 2b Share Target odložený).

Vedome vynechané:
- **Swipe kategorizácia** — VYRADENÁ (robila problémy, appka je primárne desktop).
- **Zlúčenie mesačného a ročného pivotu** — POTVRDENÉ nezlučovať: render funkcie sa
  zhodujú len na ~26 %, výpočtové jadro (`buildPivotData`) už zdieľajú; líšia sa buckety
  (týždne vs 12 mesiacov), navigácia a sekcia „Vyrovnané".

Neschválené nápady: Word (docx) export.

---

## 3. Banková synchronizácia — ARCHIVOVANÉ

> **Stav: archivované, 15. 8. 2026.** Rozhodnutie zastaviť aktívne používanie — dáta
> z Enable Banking cez PSD2 sú neúplné (kartové platby bez mena obchodníka, kreditka
> nedostupná vôbec), takže sync generoval viac ručnej práce, než ušetril. `worker.js`
> ostáva v repe funkčný, len nepoužívaný — ak PSD3 (~2027) prinesie plné dáta, dá sa
> oživiť. UI sekcia 🔄 Synchronizácia v modáli Účty ostáva v kóde, len sa nepoužíva —
> **nemazať, kým sa nerozhodne inak.**

Zvyšok sekcie je zachovaný ako technická pamäť: JWT signing, PSD2 limity, dedup logika
a chybové hlášky z ladenia majú hodnotu, keby sa sync niekedy oživoval.

**Aktuálny workflow: ručné nahrávanie výpisov** (XLS/XLSX bežný účet, CSV kreditka).

### 3.1 Preverené cesty
- Vlastná AISP licencia (NBS, eIDAS) → nereálne.
- GoCardless/Nordigen free tier → **zrušený** pre nové registrácie.
- Tatra Premium API → sandbox funkčný, produkcia **ZAMIETNUTÁ** (len firemní klienti).
- **Enable Banking → vybraný ako víťaz, bežal v produkcii do 8/2026.**
- Scraping → nie (zakázaný, PSD3 to potvrdzuje).

### 3.2 Ako to fungovalo
```
finTB (GitHub Pages) ──► Cloudflare Worker ──► Enable Banking API ──► Tatra banka
   „🔄 Synchronizovať"    JWT RS256, session v KV     licencovaný AISP     SCA v IB
```

**Worker:** `https://fintb-worker.martin-ksinsky1.workers.dev`
Zdroj: `fintb_worker/worker.js` (v3 — Enable Banking adaptér, ~220 riadkov).
Navonok drží **rovnaký kontrakt ako Tatra Premium API tvar**, takže finTB o zmene
poskytovateľa nevie.

**Endpointy:** `/`, `/connect`, `/callback`, `/status`, `/accounts`,
`/sync?iban=…&from=…[&raw=1]`, `/banks?country=SK`, `/disconnect`.

**Cloudflare:**
- Secrets: `EB_APP_ID` (UUID = názov .pem súboru), `EB_PRIVATE_KEY` (obsah .pem, PKCS#8), `APP_KEY`
- Variables: `EB_ASPSP_NAME` = `Tatra banka`, `EB_ASPSP_COUNTRY` = `SK`, `EB_VALID_DAYS` (179)
- KV binding: `TOKENS`
- ⚠️ Zmeny premenných vyžadujú **Deploy** (dashboard ich len „pripraví").

**Enable Banking:** produkčná appka registrovaná (sandbox ostáva na testy).
Privacy/Terms: `https://johnmarkinson33.github.io/privacy.html` a `/terms.html`.
Súhlas platí **180 dní** (do 18. 1. 2027).
V SK registri je 25 bánk vrátane Slsp, Revolut, 365, ČSOB, VÚB, mBank, Wise, PayPal.

### 3.3 Bolestivé lekcie z ladenia
- `invalid_redirect_uri` → redirect URI musí byť **presná zhoda** vrátane `https://` a `/callback`.
- `invalid_scope` pri Premium API → autorizácia je pod `/premium/{env}/auth/oauth/v2`.
- `kid is missing in JWT` → chýbajúci secret `EB_APP_ID` (JSON prázdnu hodnotu vypustí).
- `Application does not exist` → `EB_APP_ID` nesedí (pozor na `.pem` príponu / zdvojené vloženie).
- **`#` v APP_KEY** rozbije `?k=` v URL (fragment) → appka posiela kľúč hlavičkou `x-app-key`.
- Schránka opakovane **zdvojuje** kopírované hodnoty — kontrolovať dĺžky (worker index ich vypisuje).

### 3.4 Integrácia v appke (v156–v159)
Sekcia **🔄 Synchronizácia s bankou** v modáli 🏦 Účty:
- polia URL workera + APP_KEY (`syncCfg` — perzistované na 7 miestach)
- **▶ Pripojiť banku**, **Načítať účty** (platnosť súhlasu, červené varovanie ≤7 dní)
- **🔄 Synchronizovať teraz** — prvý beh 90 dní, ďalšie od `syncCfg.last` s 5-dňovým presahom
- **📥 Prevziať zostatok z banky** (v157) — `_syncAdoptBalance()` upraví `openingBalance`
- **🧹 Odstrániť synchronizované** (v158) — `_syncPurge()`: maže len tx s `syncAdded:true`

**Funkcie:** `_syncFetch`, `_syncMapTx`, `_syncApply`, `_syncRuleCat`, `_syncLoadAccounts`,
`_syncNow`, `_syncAdoptBalance`, `_syncPurge`, `_renderSyncSec`.

**Dedup (`_syncApply`):**
1. `tbId` už v TX → skip. Sync je **idempotentný**.
2. PENDING sa preskakujú.
3. **Claim:** zhodná suma + dátum **±4 dni** + tatra + bez `tbId` → nepridá duplikát, len
   doplní `tbId` (najbližší dátum vyhráva). Tolerancia nutná: banka posiela dátum
   zaúčtovania, výpis dátum transakcie.
4. Nové tx dostanú `syncAdded:true` a prejdú `_matchRule`.

### 3.5 ⚠️ Reálne limity Tatry cez PSD2 (overené na surových dátach)
- **Kartové platby nemajú meno obchodníka** — `creditor: null`,
  `remittance_information: []`, `note: null`. Len suma, dátum a `bank_transaction_code`
  (`PMNT` / `CCRD` / `OTHR` / `CWDL`). **Žiadny iný poskytovateľ to nezlepší.**
  v159 mapuje: `CCRD+CWDL` → „Výber hotovosti", `CCRD` → „Kartová platba",
  flag `syncPlaceholder:true`.
- **Prevody od ľudí fungujú dobre** (`creditor.name` / `debtor.name` vyplnené).
- **Kreditná karta nie je cez PSD2 dostupná** — `/accounts` vracia len `CACC`.
  → kreditka ostáva na CSV importe.
- **Výhľad:** PSD3/PSR (~2027) zavádza data-access parity → mená obchodníkov by mali
  pribudnúť; súhlas sa predĺži na 365 dní.

**Dôsledok:** vynútený **hybrid** — sync = prevody, zostatky, čerstvosť;
XLSX/CSV import = mená obchodníkov a kreditka. Práve táto polovičatosť viedla
k archivovaniu: keďže výpisy bolo treba nahrávať tak či tak, sync pridával už len
ďalšiu vrstvu párovania a dedupu (viď v160/v161 chyby) namiesto úspory práce.

---

## 4. Otvorené úlohy

Úlohy naviazané na bankový sync (obohacovanie pri importe, multibank, rotácia `APP_KEY`)
sú **uzavreté** — buď hotové, alebo bezpredmetné archivovaním §3.

### 4.1 🔵 Ostatné
- ~~`docs/finTB_roadmap.md` neexistuje~~ — vyriešené v171: odkaz z `CLAUDE.md`
  odstránený, roadmapu nahrádza §2 tohto súboru.
- ~~„Môj podiel" cez `fabs`~~ — v173.
- **Mobil:** Mato prejde appku na Androide sám (vrátane bottom sheetu detailu) a
  nahlási nálezy. Audit (§9) prebehol len na desktope.
- ~~`finTB_novy_chat_prompt.md`~~ — zmazaný v173. 🔐 **Overiť, či je `APP_KEY`
  vymenený alebo worker zrušený** — hodnota bola vo verejnom repe.
- ~~Nezdokumentovaná pre-v134 vrstva~~ — `docs/finTB_funkcie.md` (v173).
- **Jeden prepínač obdobia** s jednotným slovníkom (audit §5.4 bod 4) — Mato chce,
  čaká na návrh s rozhodovacími bodmi.
- Odložené z fázy 1 (`finTB_faza1_spec.md` §8): tag report a grafy cez novú
  definíciu spotreby; Rozpočet ako súčet transakcií; splátka istiny ako „nie spotreba".
- Z auditu §4.4, nerealizované: kategorizácia len pri nových obchodníkoch / sume nad
  prahom; zjednotiť override mechanizmy pravidelných platieb.
- Voliteľné: PDF report s periódovými presetmi, Word export, porovnanie účtov vedľa seba.
- ~~Webhooky~~ — odpadá spolu s archivovaným syncom (§3).
