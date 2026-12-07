# finTB — funkčná vrstva (referencia)

Dokumentácia funkcií, ktoré vznikli pred v134 a doteraz neboli nikde popísané.
Bankovú synchronizáciu (Enable Banking / Worker) tu nepopisujem — je archivovaná
v `docs/archiv/banka_psd2.md`.

> **Čísla riadkov sú orientačné** (stav okolo v172, `index.html` ~12 750 riadkov).
> Pri každej zmene sa posúvajú — vždy si ich over cez `grep -n "nazovFunkcie" index.html`.
> Kde som si niečo nevedel overiť z kódu, je to označené **neoverené**.

## Obsah

1. [Perzistencia — 7 miest a zoznam kľúčov](#1-perzistencia--7-miest-a-zoznam-kľúčov)
2. [Záloha do súboru (exportBackup v5)](#2-záloha-do-súboru-exportbackup-v5)
3. [Google Drive sync](#3-google-drive-sync)
4. [Import výpisov a pravidlá](#4-import-výpisov-a-pravidlá)
5. [Účty a rekonciliácia](#5-účty-a-rekonciliácia)
6. [Stávková kniha (SLSP)](#6-stávková-kniha-slsp)
7. [Majetok (net worth)](#7-majetok-net-worth)
8. [XTB import a investície](#8-xtb-import-a-investície)
9. [Ciele (sporiace)](#9-ciele-sporiace)
10. [Pravidelné platby](#10-pravidelné-platby)
11. [Zdieľané výdavky a pohľadávky](#11-zdieľané-výdavky-a-pohľadávky)
12. [Tagy, vylúčené tagy, tag report](#12-tagy-vylúčené-tagy-tag-report)
13. [Hromadný (bulk) režim](#13-hromadný-bulk-režim)
14. [História úprav (edit log)](#14-história-úprav-edit-log)
15. [Kôš (zmazané transakcie)](#15-kôš-zmazané-transakcie)
16. [Moduly](#16-moduly)
17. [Súhrn podozrivých miest](#17-súhrn-podozrivých-miest)

---

## 1. Perzistencia — 7 miest a zoznam kľúčov

**Úložisko:** objekt `Store` (`index.html:~2218`). `Store.get/set(k)` číta/píše
`'fintb_'+k` — ak existuje `window.storage` (artefaktové úložisko), ide tam, inak
`localStorage`. `Store.set` vracia `false` pri zlyhaní (plné úložisko) → červený banner
`_warnSaveFail()`.

`saveD()` (`~2283`) = `scheduleSave()` (debounce 600 ms) + zneplatní cache
`_returnMap`, `_selfRefundMap`, `_notSpendSet` + zapíše `fintb_data_modified`
(čas poslednej lokálnej zmeny, používa ho GDrive dialóg).

**7 miest**, ktoré treba pri novom kľúči upraviť (vzor `reconciliations`, `syncCfg`):

| # | Miesto | Riadok (~) |
|---|---|---|
| 1 | `scheduleSave()` — zápis všetkých kľúčov | 2240 |
| 2 | načítanie pri štarte (`Store.get` blok) | 2955–3015 |
| 3 | `exportBackup()` — objekt zálohy | 7955 |
| 4 | `importBackup()` — priradenie do premenných | 7975 |
| 5 | `importBackup()` — `Store.set` po obnove | 8000 |
| 6 | `_gdBuildPayload()` — payload na Drive | 12262 |
| 7 | `_gdApplyData()` — priradenie + `Store.set` | 12275 |

**Kľúče v Store** (prefix `fintb_` sa doplní automaticky):

| Kľúč | Premenná | Poznámka |
|---|---|---|
| `tx` / `deleted` | `TX` / `deletedTX` | cez `sTx`/`dTx` (dátumy ↔ ISO) |
| `editlog` | `editLog` | orezané na 500 |
| `budgets`, `budgetlimits`, `budgetmoves` | rozpočet | modul Rozpočet |
| `goals` | `goals` | ciele |
| `networthitems`, `networthsnaps`, `fundnames` | majetok | |
| `ob` | `openingBalance` | počiatočný zostatok Tatra |
| `rules`, `customcats`, `builtincats` | pravidlá, kategórie | |
| `cols`, `dethidden`, `cclim` | UI nastavenia | `cclim` = limit kreditky z inputu `#cc-lim` |
| `recurDefs`, `recurignored`, `recurmarks` | pravidelné platby | pozor na veľké `D` v `recurDefs` |
| `exctags` | `excludedTags` (Set) | |
| `accounts`, `reconciliations`, `modules`, `syncCfg` | | |
| `colWidths` | | **nie je** v `scheduleSave` — ukladá sa priamo pri resize (`~3970`) |
| `ibanNames` | adresár IBAN → meno | **nie je** v `scheduleSave` — ukladá sa priamo (`~6224`) |
| `preload_backup` | snímka pred obnovou z Drive | len GDrive rollback |
| `theme` | | len lokálne, nie v zálohe |

**Len v surovom `localStorage`** (nie v zálohách, viazané na zariadenie):
`fintb_gd_cid`, `fintb_gd_last`, `fintb_gd_synced`, `fintb_has_preload`,
`fintb_data_modified`, `fintb_crView`, `fintb_debtView`, `fintb_bsPeople`, `fintb_lasterr`.

---

## 2. Záloha do súboru (exportBackup v5)

**Čo robí:** stiahne celý stav ako JSON `fintb_zaloha_YYYY-MM-DD.json`; import ho celý
nahradí (žiadne zlúčenie).

**UI:** Dáta → podzáložka *Záloha* (`dataSub('backup')`) → „Export" / „Import"
(`#bk-inp`). Stav `#bk-stat` (`updateBkInfo()`).

**Funkcie:** `exportBackup()` `~7955`, `importBackup(inp)` `~7972`, `updateBkInfo()` `~8018`.

**Formát:** `version:5`, `exported` (ISO) + všetky kľúče z §1 okrem `theme`
a `preload_backup`. `ibanNames` chýba v starších zálohách → import vtedy zachová
existujúce. `migrateDebtLinks()` sa volá na `tx` aj `deletedTX`.

**Pozor:**
- `version` sa pri importe **nečíta** — nie je žiadna migrácia podľa verzie, len
  defaulty `|| []` / `|| {}`.
- Import nevolá `saveD()`, ale `Store.set` po jednom → **nezneplatní `_returnMap` /
  `_selfRefundMap` / `_notSpendSet`** (pozri §17). Nasleduje `go(homePage())`, ktoré
  prepočíta, ale cache môže byť z predošlých dát.
- v164 doplnilo `Store.set` pre `reconciliations`, `modules`, `syncCfg`, `cclim`
  (predtým sa po obnove stratili pri reloade).

---

## 3. Google Drive sync

**Čo robí:** ručné „Zálohovať na Drive" / „Načítať z Drive" jedného súboru
`fintb-backup.json` v skrytom `appDataFolder`. Žiadna automatická synchronizácia.

**UI:** Dáta → Záloha → sekcia *GOOGLE DRIVE SYNC*: PIN (`#gd-pin-inp`) → „Odomknúť",
potom `gdSave()` / `gdLoad()`, tlačidlo `↩ Vrátiť späť` (`#gd-rollback-btn`), stav `#gd-stat`.

**Funkcie** (`~12160–12450`):
- `_GD_ENC` + `_xorDecrypt(hex,pin)` + `gdUnlockPin()` — OAuth Client ID je v kóde
  XOR-nutý PIN-om. Platný PIN = výsledok končí na `.apps.googleusercontent.com`; potom
  sa uloží do `localStorage.fintb_gd_cid`. `gdLockDrive()` ho zmaže.
- `gdAuth()` — Google Identity Services (`<script src="accounts.google.com/gsi/client">`,
  riadok 16), scope `drive.appdata`, token v pamäti (`_gdToken`, expirácia −60 s).
- `gdFetch()` — pri 401 raz obnoví token.
- `gdFindFile()` — hľadá súbor v `appDataFolder`.
- `_gdBuildPayload()` / `_gdApplyData()` — rovnaký formát ako `exportBackup` (v5).
- `gdSave()` — **ochrana pred prepísaním:** ak je `modifiedTime` na Drive o >60 s novší než
  `fintb_gd_synced`, pýta potvrdenie (`_gdSaveConfirmMsg`). Multipart upload POST/PATCH.
- `gdLoad()` — porovná `exported` zálohy s `fintb_data_modified`; ak sú lokálne dáta
  novšie, varuje (`_gdLoadConfirmMsg`). Pred aplikovaním `gdSnapshotLocal()` uloží
  celý stav do `preload_backup` a nastaví `fintb_has_preload`.
- `gdRollback()` — obnoví `preload_backup`.
- `gdInitUI()` (`~12441`, volané pri štarte `~11470`).

**Bezpečnosť:** Client ID nie je tajomstvo (OAuth pre verejného klienta); XOR + PIN je
len obfuskácia, aby sa Drive nedal použiť bez PIN-u na cudzom zariadení. Token sa
neukladá. Payload obsahuje aj `syncCfg` (URL workera + `APP_KEY`) → **APP_KEY sa tak
dostáva do zálohy na Drive aj do JSON exportu** — pri zdieľaní záloh pamätať.

**Pozor:** rovnako ako `importBackup` nevolá `saveD()` → cache `_returnMap` sa
nezneplatní (§17).

---

## 4. Import výpisov a pravidlá

**Čo robí:** načíta výpisy Tatra banky (bežný účet XLS/XLSX/CSV, kreditka CSV),
zlúči ich s existujúcimi transakciami bez duplicít a automaticky kategorizuje podľa pravidiel.

**UI:** Dáta → *Import* (drop zóny `#dz-a` účet, `#dz-c` karta, `#ob` počiatočný zostatok,
`doImport()`), log duplicít `#dup-box`. Sekundárne účty: modál Účty → 📥 (§5).
Pravidlá a kategórie: Dáta → *Kategórie a pravidlá* (`dataSub('catrules')`).

**Funkcie:**
- Parsery `~3129–3380`: `parseCCcsv`, `parseAccXLS`, `parseAccCSV` (+ `_decodeCsv`,
  `_fixCp1250`), sekundárne `parse365`, `parseSlsp`, `parseRevolut`.
- `mergeTransactions(newTxs, source)` `~3501` — dedup: kreditka páruje
  Autorizovaná→Zúčtovaná (fuzzy `normM` = prvé 2 slová obchodníka), účet rieši
  doplnenie k synchronizovaným, cross-format (XLS vs CSV) a `monthSplitGroup`
  (`_monthSplitGroups`). Zachováva `categoryLocked` a ručné polia existujúcej tx.
- `doImport()` `~4163` — beh importu, zápis logu.
- `autocat(tx)` `~3074` — prvé pravidlo, ktoré sedí, vyhráva (`rules` v poradí).
  Pole `r.field` (`any|merchant|description|place|info|iban|vs|ref|type`),
  voliteľne `amtOp` (`lt|gt|eq`) + `amtVal`, `isSplatka`.
- `_matchRule(tx)` `~7776` — **kópia logiky `autocat`** (vracia `null` namiesto
  `{category:null}`). Pri zmene matchovania upraviť **obe**.
- `reapplyRules()` `~7802` — aplikuje pravidlá na všetky tx; pri `categoryLocked`
  a inej kategórii zbiera konflikty → `showConflictModal`.
- `migrateManualCats()` `~7757` — jednorazovo zamkne tx, ktorých kategória sa nezhoduje s pravidlom.
- Pravidlo z detailu (čip „＋ Pravidlo") ide cez `rules.unshift` → **najvyššia priorita**.

**Dátový model tx (výber):** `id, date, amount, source ('account'|'credit_card'),
bank, merchant, description, place, info, iban, vs, ref, type, category,
categoryLocked, isSplatka, isSettled, dateProcParsed, monthSplitGroup, tbId` +
overrides `merchantOverride, noteOverride, dateOverride`.

**Invarianty:** `categoryLocked` nastavuje len `setCat()` / `_setCatLocked()`
(+ bulk §13, `migrateManualCats`). `TX.sort((a,b)=>b.date-a.date)` po importe triedi
podľa `t.date`, nie `eDate` — ide o úložné poradie, analytika triedi sama.

**Pozor:**
- Sekundárne účty (`_importSecondaryTxs` `~3382`) **nespúšťajú `autocat`** — kategória len
  z bankovej kategórie (`_resolveCatByLabel(t.bankCat)`). Dedup kľúč =
  dátum|suma|obchodník.
- `clearAll()` `~4243` maže len `TX, budgets, openingBalance, rules, recurDefs`.
  Ciele, majetok, kôš, účty, kategórie, tagy ostávajú — napriek textu „všetky transakcie a nastavenia".
- Log duplicít vkladá `tx.merchant` do HTML bez `esc()` (`~4225`).

---

## 5. Účty a rekonciliácia

**Čo robí:** okrem primárneho Tatra účtu spravuje sekundárne účty (365.bank, SLSP,
Revolut, CSV) s vlastným počiatočným zostatkom; kontrola, či vypočítaný zostatok sedí
s bankou, a prípadná vyrovnávacia transakcia.

**UI:** Dáta → Import → „Účty" (`openAccounts()`, modál `#m-accounts`). Kontrola
zostatkov je aj v Transakcie → *Kontrola s bankou*.

**Dátový model:** `accounts = [{id,name,purpose,bankType,openingBalance}]`,
`reconciliations = {bankId: {balance, date}}`. Na tx: `bank` (chýba = `'tatra'`,
`txBank(t)`), `transferPair` (id protinohy presunu), `reconAdjust:true`.

**Funkcie:** `allAccounts()`, `accountBalance(bankId)` `~2296`; `_renderReconciliation`
`~2535`, `_reconcileCheck` `~2557`, `_reconcileAdjust` `~2568`; `_renderAccountsList`
`~2581`; `_accClearTxs` `~2615`; párovanie presunov `_findTransferPairs`,
`_markTransferPair`, `openTransferReview` `~3400–3485`.

**Pozor:**
- `accountBalance('tatra')` počíta len `source==='account'` (kreditka mimo), sekundárne
  účty všetky tx daného `bank`.
- `_reconcileAdjust` pridá tx `excluded:true, category:'ostatne', date:new Date()`
  (s časom, nie polnoc).
- `_accClearTxs` maže **natrvalo**, nie do koša; pri `transferPair` odpojí protinohu
  a zruší jej `excluded`.

---

## 6. Stávková kniha (SLSP)

**Čo robí:** pre sekundárny účet typu `slsp` (stávkový účet) ukáže čistý výsledok
výbery − vklady, mesačný rozpad a koľko sa dofinancovalo z iných účtov.

**UI:** modál Účty → pri SLSP účte tlačidlo 📊 → modál `#m-betting`.

**Funkcie:** `_slspStats(accountId)` `~2633`, `openBettingBook` `~2645`,
`_renderBettingBook` `~2855`.

**Logika:** stávkové pohyby = tx účtu **bez** `transferPair`; `amount<0` = vklad,
`>0` = výber; `funding` = kladné tx s `transferPair` (presuny z vlastných účtov).
Žiadne vlastné dáta — počíta sa z `TX`.

**Pozor:** nepoužíva `anTx` → zahrnie aj `excluded` tx vrátane `reconAdjust` korekcií
na tomto účte. `d.getFullYear()` padne, ak tx nemá dátum (neoverené, či to môže nastať).

---

## 7. Majetok (net worth)

**Čo robí:** čistý majetok = zostatky všetkých účtov (automaticky) + ručné aktíva −
pasíva; graf vývoja z mesačných snímok.

**UI:** navigácia *Majetok* (`go('networth')`, `#pg-networth`) → „+ Pridať položku"
(modál `#m-nwitem`), klik na riadok = úprava.

**Dátový model:**
- `netWorthItems = [{id,name,side:'asset'|'liability',kind,value, xtbPositions?, xtbUpdated?}]`,
  `kind` z `NW_KINDS` (`savings, investment, cash, property, other` / `creditcard, loan, mortgage, other`).
- `netWorthSnapshots = [{ym:'YYYY-MM', net, assets, liabilities, invValue, invested}]` — jedna na mesiac.

**Funkcie** (`~4706–4905`): `_nwAccountValue`, `_nwInvestedTotal`, `_nwTotals`,
`_nwSnapshotNow`, `openNetWorthItem`, `saveNetWorthItem`, `deleteNetWorthItem`,
`renderNetWorth` `~4776`, `_renderNwChart` `~4870`.

**Invarianty:** sporiace **ciele nie sú v net worth** (double-counting). Účty idú cez
`accountBalance`.

**Pozor:**
- Snímka (`_nwSnapshotNow`) vzniká **len** pri uložení/zmazaní položky alebo XTB importe —
  nie pri importe transakcií ani automaticky mesačne. Graf preto môže mať medzery
  a hodnota účtu v snímke je z momentu poslednej úpravy položky.
- `_nwInvestedTotal` sčítava cez `TX.filter(t=>t.date)` + `getTxCatAmounts` kategórií
  s `isInvestment` — **nie cez `anTx`** (zahŕňa excluded, všetky účty).
- Grafy Majetku sú staré canvasové (vrátane koláča `_drawNwPie`) — mimo pravidiel v172
  pre Analýzu, zdedený dlh.

---

## 8. XTB import a investície

**Čo robí:** z XTB xlsx exportu prečíta *Equity* (hodnotu účtu) a otvorené pozície;
aktualizuje (alebo vytvorí) položku majetku „XTB" a zobrazí sekciu Investície
(hodnota vs. vložené, zisk/strata, rozpad podľa symbolu).

**UI:** Majetok → „📥 Import z XTB" (`#xtb-file`). V sekcii 📈 INVESTÍCIE klik na symbol
→ `setFundName(symbol)` (prompt na čitateľný názov fondu).

**Funkcie:** `parseXTB(wb)` `~4915`, `importXTB(file)` `~4961`, `setFundName` `~4976`,
`_fundLabel`, `_drawNwPie` `~4984`.

**Parsovanie:** hľadá bunku `equity` / `balance` a berie hodnotu **pod ňou**; hárok
s názvom obsahujúcim `OPEN POSITION`, hlavička musí mať `symbol`, `volume` a
`purchase value` alebo `market price`; koniec pri `total`. Pozície agreguje podľa
symbolu (`purchaseValue, grossPL, marketValue = pv+pl, volume, count, firstBuy, lastBuy, avgBuyPrice`).

**Dátový model:** na položke `xtbPositions[]`, `xtbUpdated` (ms); `fundNames = {symbol: názov}`.
„Vložené" = súčet tokov do kategórií s príznakom `isInvestment` (💹 v editore kategórie).

**Pozor:** XTB položka sa hľadá regexom `/xtb/i` v názve (`side:'asset', kind:'investment'`)
— premenovanie položky spôsobí, že import vytvorí novú. Excel dátum sa prevádza
`(v-25569)*86400000` (UTC, bez lokálnej korekcie — pre zobrazenie dňa zanedbateľné).

---

## 9. Ciele (sporiace)

**Čo robí:** sporiace ciele s cieľovou sumou a termínom; príspevky ručne, z konkrétnej
príjmovej transakcie alebo presunom prebytku z rozpočtu. Ukáže potrebné tempo/mesiac.

**UI:** modul *Ciele* (`go('goals')`, `#goals-list`, modál `#m-goal`); v detaile
transakcie čip **🎯 Cieľ** (dostupný pri zapnutom module alebo ak je tx už priradená).

**Dátový model:** `goals = [{id,name,target,deadline:'YYYY-MM',color,contributions:[{id,amount,date,source:'manual'|'tx',txId?,note}]}]`.
Presuny z rozpočtu žijú v `budgetMoves` (`to:'goal:'+id`) a do súčtu sa pripočítajú
(`_goalBudgetMoves`).

**Funkcie** (`~8123–8335`): `_ensureContribs` (migrácia zo starého `saved`/`linkedCat`),
`_goalSaved`, `renderGoals`, `openGoalModal`, `_renderGoalTxSearch`, `addGoalContrib`,
`delGoalContrib`, `saveGoal`, `deleteGoal`, `_txGoal`, `_openDetGoal`, `linkTxToGoal`,
`unlinkTxFromGoal`.

**Invarianty:** priradenie k cieľu **nemutuje transakciu** (odkaz je len `txId`
v príspevku). Analytika ciele nečíta. Ciele sú mimo net worth. Suma z tx je
obmedzená na `|txMyAmount|`; ponúkajú sa len príjmy, nie excluded / presuny / CC splátky.

**Pozor:**
- Zmazanie tx (kôš) **neodstráni** príspevok s jej `txId` → príspevok ostane a ráta sa.
- `delGoalContrib` na položke `bm_*` zmaže celý `budgetMove` (vráti peniaze kategórii).

---

## 10. Pravidelné platby

**Čo robí:** definície opakovaných platieb/príjmov, mesačný stav (zaplatené/čaká),
predpoveď a nadchádzajúce platby; detekcia z histórie **len navrhuje**.

**UI:** modul *Pravidelné platby* (`go('prehlady')`, `#pg-prehlady`, `initPrehlady()`
`~10458`), návrhy `#recur-suggestions`, modál `#m-recur-edit`. V detaile čip
**🔁 Pravidelná** (`markRecurringFromTx`). Nadchádzajúce platby sa zobrazujú v páse
nad Analýzou aj pri vypnutom module (`getUpcomingPayments`).

**Dátový model:**
- `recurDefs = [{id,name,keyword,amount,frequency:'monthly'|'quarterly'|'yearly'|'weekly',isIncome,dayOfMonth,category,note,refMonth,startMonth,endMonth,active}]`
- `recurIgnored = [kľúč]` — skryté návrhy.
- `recurMarks = {pins,blocks,excl,incl}` s kľúčom `recId_rok_mesiac` (`_rmK`) — ručné
  priradenie tx k výskytu, blokovanie, týždenné vylúčenia/pridania. Starý formát
  `rec_*` v surovom localStorage sa pri štarte jednorazovo migruje (`~2970`).

**Funkcie:** helpery `~3009–3016`; `getUpcomingPayments`, `renderForecast`;
`recMonthlyEq`, **`recurMonthTx` + `_recurCands`** (v176, nižšie), `isPaymentMonth`, `detectRefMonth`, `openRecurEdit`,
`saveRecurEdit` `~10768`; detekcia `_recurKey`, `detectRecurring` `~11056`,
`getRecurringSuggestions`, `renderRecurSuggestions`, `addRecurFromSuggestion`,
`ignoreRecurSuggestion`; `renderRecurring` `~11141`.

**Detekcia:** skupiny podľa prvých 2 slov obchodníka, min. 3 výskyty, priemerný
interval v pásmach (6–8,5 / 25–35 / 84–98 / 350–380 dní), smerodajná odchýlka ≤ 40 %,
≥ 60 % súm v ±15 %. Nič sa nepridá automaticky — „+ Pridať" len predvyplní formulár.

### Párovanie s transakciami — zjednotené vo v176

**Jedna funkcia:** `recurMonthTx(rec, rok, mesiac)` (mesiac 1–12) povie, ktoré transakcie
patria definícii v danom mesiaci. Vracia `{txs, sum, paid, blocked, inPay, expected,
manual, touched}`. Volajú ju **všetci**: Rozpočet (fixné + jeho grafy), stránka
Pravidelné platby, nadchádzajúce platby (pás nad Analýzou), predpoveď zostatku aj
cashflow projekcia. Predtým existovali dve hľadania (`findRecurTx` ±10 dní / 30 % a
`findRecurTxAll` mesiac / 35 %) a každá obrazovka poznala iný kus ručných zásahov.

**Automatika** (`_recurCands`):
- Smer podľa definície: výdavok `amount<0`, **príjem `amount>0`** (príjmy sa predtým
  nepárovali nikdy).
- Obchodník obsahuje kľúčové slovo; suma v tolerancii **30 %** (ak je suma zadaná).
- Bez vylúčených transakcií a splátok kreditky.
- **Jedna platba** (mesačná, štvrťročná, ročná): okno ±10 dní okolo mesiaca, vyberie
  sa **jedna — najbližšia k dňu splatnosti** (`dayOfMonth`, inak 15.). Predtým prvá
  v poradí poľa `TX`. Štvrťročná/ročná sa mimo mesiaca platby automaticky nepáruje.
- **Týždenná:** všetky zhody v kalendárnom mesiaci; „zaplatené" = počet ≥ počet týždňov.

**Ručné zásahy — jedno okno „Upraviť mesiac"** (`recurEditMonth`, modál `#m-recur-match`).
Otvára sa tlačidlom **✎ upraviť** pri každej definícii (aj ⏳ v Rozpočte). Ukáže
transakcie mesiaca (±10 dní) so zaškrtnutím; pri vybraných je „automaticky" / „ručne".

| Akcia v okne | Jedna platba | Týždenná |
|---|---|---|
| klik na nevybranú | nahradí automatiku touto (pin) | pridá k automatike |
| klik na vybranú | odoberie ju (ak bola automatická, automatika skúsi ďalšiu) | odoberie |
| **✕ Žiadna platba** | mesiac je bez platby, zmaže ručné výbery | to isté |
| **↺ Vrátiť automatike** | zmaže všetky ručné úpravy mesiaca | to isté |

Nahrádza štyri staré mechanizmy (priradiť/↻, „✕ Žiadna platba / Zrušiť", ✕ pri
týždennom výskyte, „+ pridať" / „✕ vyčistiť" / „↺ obnoviť").

**Dáta sa nemigrovali** — `recurMarks` ostáva, mení sa len jeho čítanie:
`blocks` = žiadna platba · `pins` + `incl` = ručne vybrané · `excl` = ručne odobrané
z automatiky. Staré zálohy fungujú bez zmeny.

**Čo sa môže po v176 posunúť:** príjmové definície sa po novom zobrazia ako zaplatené;
pri viacerých kandidátoch sa môže vybrať iná (bližšia k dňu) transakcia; týždenné
s odchýlkou sumy 30–35 % sa už nechytia; nadchádzajúce platby a projekcia vynechajú
aj automaticky spárované (už zaplatené) položky, nielen ručne priradené.

**Pozor:**
- `detectRefMonth` stále berie len `amount<0` (ref. mesiac štvrťročnej/ročnej príjmovej definície treba zadať ručne).
- Párovanie ide cez `TX` (bez vylúčených a splátok KK), nie `anTx` — vylúčené tagy a scope účtu nerieši.
- `saveRecurEdit` prepíše celý objekt a vždy nastaví `active:true`.
- `openRecurEdit` pri každom otvorení pridá nový `change` listener na `#re-freq` (hromadia sa; neškodné).

---

## 11. Zdieľané výdavky a pohľadávky

**Čo robí:** výdavok rozdelený s inými ľuďmi — do analýzy ide len môj podiel; príjmy
od nich sa viažu na konkrétne výdavky a evidujú sa ako vyrovnanie pohľadávky.

**UI:** detail tx → čip **👥 Zdieľať** (výdavok) a **↩ Vrátky pohľadávok** (príjem,
vrátane „hromadne priradiť" `openBulkLink`, modál `#m-bulk-link`). Prehľad:
Transakcie → *Pohľadávky* (`#debt-widget`, prepínač podľa osoby / výdavku).
Hromadné zdieľanie z bulk lišty (`openBulkShare`, `applyBulkShare` `~12140`).

**Dátový model:**
- Výdavok: `tx.shared = {people:[{name, amount}]}` — `amount` = podiel **ostatných**.
- Príjem: `tx.debtLinks = [{expTxId, personName, amount, selfRefund?}]`; starý
  `tx.debtLink` (jeden objekt) sa migruje `migrateDebtLinks()` (`~2951`) pri načítaní/obnove.
- `selfRefund:true` = neminutá časť poslaná späť na vlastný účet (bez osoby).

**Funkcie:** `getDebtLinks` `~3987`, `isDebtLink`, `debtLinkAmount`, `getReturnMap`
(`_returnMap`) `~4019`, `getSelfRefundMap` `~4035`, `txMyAmount` `~4050`,
`getTxCatAmounts` `~4094`; UI `~11500–12160`: `_openDetShared`, `_refreshLinkedSection`,
`linkIncomeTxFromExpense` `~11627`, `_personOutstanding` `~11805`, `applyBulkLink`
`~11852`, `_debtExpenses` `~12007`, `renderDebtWidget` `~12021`.

**Model A (`txMyAmount`):**
- zdieľaný výdavok: `−max(0, |amount| − Σ podielov ostatných − selfRefund)` — nezávisí
  od toho, či už vrátili;
- príjem s debtLinks: len zvyšok nad naviazanou sumou;
- nezdieľaný výdavok so selfRefund: odráta selfRefund.

**Invarianty:** `getDebtLinks()` všade (nie `tx.debtLinks` priamo); po zmene väzieb
`_returnMap=null` (robí to `saveD()` aj väčšina UI funkcií ručne).
`linkIncomeTxFromExpense` zruší kategóriu príjmu, ak nie je zamknutá.

**Pozor:**
- **Vypnutie zdieľania** v `autoSaveDet` (`~6826`) zmaže **všetky** `debtLinks` každého
  príjmu, ktorý mal väzbu na tento výdavok — vrátane väzieb na **iné** výdavky
  a selfRefund. Pravdepodobne malo filtrovať len väzby s `expTxId===tx.id`.
- Zmazanie výdavku do koša nechá na príjmoch siroté `debtLinks` → príjem ďalej
  „neráta" naviazanú sumu ako príjem.
- `_debtExpenses`, `_personOutstanding` počítajú z `TX` (vrátane excluded) — zámerne
  (dlh je reálny), ale nezávisle od scope účtu.
- `linkIncomeTxFromExpense` nastavuje `categoryLocked=false`, inde sa používa `undefined`.

---

## 12. Tagy, vylúčené tagy, tag report

**Čo robí:** voľné štítky na tx (napr. „dovolenka-2025"); tagy vieš vylúčiť z celej
analytiky (pivot, pás čísel) a pozrieť report pre tag (výdavky, kategórie, priebeh).

**UI:** tagy v detaile tx (`renderMdTags`, autocomplete `tagAC`); filter v Transakciách
(`updateTagFilter`); Analýza → riadok čipov vylúčených tagov (`#an-excl-tags`) a tab
**Tagy** (`setAnView('tags')`, `#an-tag-report`); správa (premenovať/zlúčiť/zmazať):
Dáta → *Tagy* (`renderTagManager`).

**Dátový model:** `tx.tags = [string]` (prázdne pole sa maže); `excludedTags` (Set,
kľúč `exctags`).

**Funkcie** (`~5596–6540`): `getAllTags`, `addTag`/`removeTag`, `_tagsInPeriod`,
`renderExclTagChips`, `toggleExclTag`, `renameTag` (mapuje aj `deletedTX`
a `excludedTags`), `tgMerge`, `tgDelete`, `_afterTagChange`, `renderTagReport` `~5840`,
`_renderTagReportMulti` `~6304` (porovnanie viacerých tagov).

**Invarianty:** vylúčenie tagov rieši `anTx()` (`withExcludedTags:true` ho obíde).

**Pozor:**
- Tag report počíta „minuté" cez `|txMyAmount|` a `getTxCatAmounts` — **nie cez
  `sumSpendParts`**, takže zahŕňa aj `notSpend` kategórie (sporenie/investície).
  Porušuje pravidlo „nové agregovanie výdavkov cez `txSpendParts`".
- `_tagsInPeriod` (počty pri čipoch) nefiltruje `excluded` ani `_inAnScope` — počty sa
  môžu líšiť od pivotu.

---

## 13. Hromadný (bulk) režim

**Čo robí:** výber viacerých tx a hromadné nastavenie kategórie, pridanie tagu alebo
rozdelenie (zdieľanie) medzi ľudí.

**UI:** Transakcie → ikona ☑ (`#bulk-mode-btn`), alebo pravý klik / dlhé podržanie
(480 ms) na riadku. Spodná lišta `#bulk-bar` (Vybrať všetko, Kategória, Tag, Zdieľať).

**Stav:** `bulkMode`, `bulkSelected` (Set id), `_cpBulkMode` — nič sa neperzistuje.

**Funkcie** (`~3805–3921`): `toggleBulkMode`, `_bulkToggle`, `bulkSelectAll` (len
viditeľné riadky), `_enterBulkAndSelect`, `_txLongPressInit`, `bulkApplyCat` → výber
v `_cpPick` `~12498`, `_toggleBulkTagInput`, `_bulkTagPick`; zdieľanie
`openBulkShare` / `applyBulkShare` `~12102–12160` (metódy rovným dielom / váhy,
posledné mená v `fintb_bsPeople`).

**Pozor:**
- Hromadná kategória nastaví `categoryLocked=true` aj pri `null` (Nezaradené);
  `setCat()` vtedy dáva `undefined`.
- Hromadné zmeny sa **nezapisujú do edit logu**.
- `_toggleBulkTagInput`: `t.replace(/'/g,"\'")` nič neescapuje (`"\'" === "'"`) —
  tag s apostrofom rozbije `onclick`; chýba `escA()`.

---

## 14. História úprav (edit log)

**Čo robí:** zoznam ručných zmien v detaile tx (kategória, obchodník, poznámka,
dátum override, splátka KK) so starou a novou hodnotou.

**UI:** Transakcie → ikona 📝 (`openEditedModal()` `~6988`, modál `#m-edited`); tlačidlo vymazať histórie (`~7010`).

**Dátový model:** `editLog = [{ts, txId, txDesc, txAmt, field, oldVal, newVal}]`, najnovšie
prvé, ukladá sa max 500 (`editlog`).

**Funkcie:** `logEdit` `~6771`, `_snapDet`, `_doDetLog` (debounce cez `_detLogTimer`),
`autoSaveDet` `~6805`.

**Pozor:** nelogujú sa tagy, splity, zdieľanie, debtLinks, vylúčenie, bulk zmeny ani
`reapplyRules`. Pamäť `editLog` nie je orezaná, orezáva sa len pri zápise.

---

## 15. Kôš (zmazané transakcie)

**Čo robí:** zmazaná tx ide do koša, odkiaľ sa dá obnoviť alebo kôš natrvalo vyprázdniť.

**UI:** detail tx → zmazať (`deleteTx()` `~7135`); Transakcie → ikona 🗑
(`openDeletedModal()` `~7144`, modál `#m-deleted`) → „↩ Obnoviť" / vyprázdniť.

**Dátový model:** `deletedTX` (kľúč `deleted`), na tx `deletedAt` (ISO), pri obnove sa maže.

**Funkcie:** `deleteTx`, `deleteTxById` `~6623`, `restoreTx` `~7157`, `purgeAllDeleted` `~7166`.

**Pozor:**
- Kôš nemá limit ani expiráciu — rastie v localStorage.
- Zmazanie nerieši väzby: príspevky cieľov (§9), `debtLinks` na príjmoch (§11),
  `transferPair` protinohy, `recurMarks.pins` (neoverené, či to niekde vadí).
- `restoreTx` triedi `TX` podľa `t.date`.
- `_accClearTxs` a `clearAll` kôš obchádzajú (mažú natrvalo).

---

## 16. Moduly

**Čo robí:** voliteľné obrazovky (Rozpočet, Ciele, Pravidelné platby, Dashboard) sú
predvolene vypnuté; vypnutie len skryje tlačidlo v navigácii, dáta a kód ostávajú.

**UI:** Dáta → *Moduly* (`renderModuleList()`, `#mod-list`).

**Dátový model:** `modules` (kľúč `modules`) = `{...MODULES_DEFAULT}` =
`{dashboard:false, budget:false, goals:false, recurring:false}` (`~2288`), pri načítaní
sa zlúči s defaultom (nový modul = automaticky `false`).

**Funkcie** (`~4254–4275`): `MODULE_INFO`, `homePage()` (= `'analyza'`),
`applyModules()` (podľa `data-mod` na `.nav .nb`), `setModule(id,on)`.
Detail tx: `_detAvail` skryje čip 🎯 / 🔁 pri vypnutom module (cieľ ostane viditeľný,
ak je tx už priradená).

**Nový modul:** položka v `MODULES_DEFAULT` + `MODULE_INFO` + `data-mod` na tlačidle
navigácie (+ prípadne `_detAvail`).

---

## 17. Súhrn podozrivých miest

| # | Kde (~riadok) | Čo |
|---|---|---|
| 1 | `autoSaveDet` ~6826 | Vypnutie zdieľania zmaže **všetky** `debtLinks` dotknutých príjmov, aj väzby na iné výdavky / selfRefund.  ✅ **opravené v173** |
| 2 | `importBackup` ~7972, `_gdApplyData` ~12275 | Nevolajú `saveD()` ani nenulujú `_returnMap`/`_selfRefundMap`/`_notSpendSet` → stará cache po obnove (do najbližšieho `saveD`).  ✅ **opravené v173** |
| 3 | `findRecurTx` ~10708, `findRecurTxAll` ~10973 | Len `amount<0` → príjmové pravidelné platby sa automaticky nespárujú. ✅ **opravené v176** (`recurMonthTx`) |
| 4 | `renderTagReport` ~5865 | „Minuté" cez `txMyAmount`, nie `sumSpendParts` (zahŕňa sporenie/investície). ✅ **opravené v174** |
| 5 | `deleteTx` ~7135 | Osirotené príspevky cieľov a `debtLinks` po zmazaní tx. |
| 6 | `_toggleBulkTagInput` ~3890 | Neúčinné escapovanie apostrofu v `onclick`, chýba `escA`.  ✅ **opravené v173** |
| 7 | `_cpPick` ~12502 | Bulk „Nezaradené" nastaví `categoryLocked=true`. |
| 8 | `_nwSnapshotNow` ~4724 | Snímky majetku len pri zmene položky / XTB importe — graf nie je mesačne pravidelný. |
| 9 | `autocat` ~3074 vs `_matchRule` ~7776 | Duplicitná logika matchovania pravidiel. |
| 10 | `clearAll` ~4243 | Maže len časť dát; text sľubuje „všetko". |
| 11 | `doImport` ~4225 | `tx.merchant` v logu duplicít bez `esc()`.  ✅ **opravené v173** |
| 12 | `_importSecondaryTxs` ~3382 | Sekundárne účty bez `autocat` pravidiel. |
| 13 | `exportBackup` / `_gdBuildPayload` | Záloha obsahuje `syncCfg.key` (APP_KEY) v čistom texte. |
