# finTB — audit UI/UX a návrh zjednotenia (november 2026)

> ✅ **Fázy 1–5 implementované** (v165–v172, 30. 11. 2026) — priebeh v `finTB_kontext.md` §1–§2,
> stav fáz aj v tabuľke §7 nižšie.
> Pôvodne: návrh s rozhodovacími bodmi.
> Podklad: prechod celej appky v prehliadači nad mock dátami (676 transakcií, 14 mesiacov)
> + meranie zdrojového kódu v163.

---

## 1. Zadanie a východisko

Matova spätná väzba po niekoľkých týždňoch reálneho používania:

- Appka **vie** to, čo sa od nej čakalo. Funkčne je hotová.
- Ale **vyžaduje podstatne viac práce s dátami a údržby**, než sa čakalo.
- Prestal používať **Budget, mesačné rozklady, pravidelné platby, ciele** — prišli mu
  neprehľadné a nie celkom privetivé, najmä keď k tomu pribudlo opravovanie starých dát.
- Grafy nesledoval. Reálne používa **Analýzu — mesačný a ročný prehľad, tabuľky**.
- „Vývoj kategórií v čase" bol dobrý nápad, ale realizácia zadrháva.
- Externý pohľad: *„vyzerá to príliš ako spravené s AI, bez ľudského citu a nereflektuje
  moderné UI štandardy."*

Toto nie je kozmetický problém. Je to **nepomer medzi cenou a výnosom**: appka pýta
dennú údržbu, ale hodnotu vracia sústredene na jednom mieste.

---

## 2. Diagnóza — tri rôzne problémy, tri rôzne lieky

Tieto tri veci sa ľahko zlejú do „treba to zredizajnovať". Nezlievať — každá má inú
príčinu, iný liek a inú naliehavosť.

| | Problém | Prejav | Liek |
|---|---|---|---|
| **A** | **Dôvera v čísla** | tá istá vec má na dvoch obrazovkách iné číslo | jedna definícia, všade rovnaká |
| **B** | **Cena údržby** | appka pýta vstup, inak chátra | znížiť záväzok, hĺbka voliteľná |
| **C** | **Vizuálny jazyk** | „vyzerá to ako od AI" | dizajnový systém namiesto inline štýlov |

**Poradie dôležitosti je A → B → C.** Krajšia appka, ktorej čísla si neveríš, je stále
nepoužiteľná. Tento poriadok je zároveň v rozpore s inštinktom (chce sa začať od C).

---

## 3. Problém A — čísla si navzájom protirečia

### 3.1 Nález: ten istý mesiac, dve rôzne sumy

Zmerané na mock dátach, november 2026:

| Obrazovka | Výdavky za mesiac |
|---|---|
| Dashboard — dlaždica „Výdavky / mesiac" | **2 760,99 €** |
| Budget — fixné + flexible + nepravidelné | **2 444,18 €** |
| **rozdiel** | **316,81 €** |

Na obrazovke nie je **nič**, čo by ten rozdiel vysvetlilo. Používateľ, ktorý si to raz
všimne, prestane veriť obom. To je presne to, čo sa stalo.

Príčina: štyri kategórie so skutočnými výdavkami nemajú rozpočtový limit, takže do
rámca Budgetu nevstupujú rovnako ako na Dashboard:

```
➜ mimo limitov   (nezaradené)      241,78
➜ mimo limitov   Sporenie          200,00
➜ mimo limitov   ETF portfólio     150,00
➜ mimo limitov   Služby             46,90
```

### 3.2 Nález: sporenie a investície sa rátajú ako výdavok

Z tých 2 760,99 € je **200 € prevod na sporenie a 150 € nákup ETF**. To nie sú výdavky —
sú to peniaze, ktoré stále máš, len inde. Reálna spotreba mesiaca je **2 410,99 €**.

Appka pritom pojem „toto nie je spotreba" **už pozná** — kategórie majú príznak
`isInvestment` a `_nwInvestedTotal()` ho používa. Len ho `anTx()` pri výdavkoch neberie
do úvahy.

Dôsledok: headline číslo celej appky je nadhodnotené o ~15 % a mení sa podľa toho, koľko
si v danom mesiaci odložil. Čím viac sporíš, tým horšie to vyzerá.

### 3.3 Nález: nezaradené ticho vypadnú

241,78 € nezaradených výdavkov Dashboard počíta, Budget nie. Nikde nie je riadok
„nezaradené", ktorý by to priznal. Chýbajúce peniaze sa nedajú nájsť pohľadom —
treba ísť filtrovať do Transakcií.

### 3.4 Čo s tým

1. **Jedna kanonická definícia „spotreba mesiaca"**, použitá na všetkých obrazovkách.
   Appka na to už má infraštruktúru (`anTx()` je deklarovaný ako kanonický filter v
   `CLAUDE.md`) — len ju Budget obchádza.
2. **Sporenie a investície von zo spotreby.** Zobraziť ako samostatný riadok
   *„odložené: 350 €"*, nie ako výdavok. Rozšíriť `isInvestment` o `isSavings`, alebo
   zaviesť jeden príznak `nieJeSpotreba`.
3. **Nezaradené vždy viditeľné ako riadok**, nikdy nie ticho vynechané. Ak má Budget
   zmysel, musí priznať, že 241,78 € nevie zaradiť.
4. **Každé veľké číslo klikateľné na rozpad.** Keď dlaždica povie 2 410,99 €, klik
   ukáže, z čoho to je. Nedôvera vzniká tam, kde sa číslo nedá rozobrať.

Toto je **najlacnejší balík s najväčším dopadom** — nemení dizajn ani architektúru,
mení definície a pridáva jeden riadok na dvoch miestach.

---

## 4. Problém B — appka pýta viac, než vraciate

### 4.1 Rozsah UI (merané na v163)

| | počet |
|---|---|
| modálne okná | **24** |
| tlačidlá v HTML | **281** |
| `onclick` handlery | **371** |
| canvas grafy | **22** |
| kartové sekcie | **25** |
| hlavné pohľady | 8 |

Pre appku s **jedným používateľom**. Každý prvok je mikro-záväzok: niečo sa tam dá
nastaviť, teda to treba udržiavať.

### 4.2 Koľko mechanizmov drží „stav" transakcie

Na jednu transakciu môže pôsobiť: `category`, `categoryLocked`, `reviewed`, `excluded`,
`tags` + vylúčené tagy, `splits`, `shared`, `debtLinks`, `monthSplitGroup`,
`dateOverride`, `merchantOverride`, `noteOverride`, `isSplatka`, `transferPair`.
Opakované platby majú navyše **štyri** per-mesiac override mechanizmy
(`recurMarks.pins / blocks / excl / incl`).

Každý je obhájiteľný samostatne. Spolu tvoria systém, ktorý si treba pamätať.

### 4.3 Čo appka reálne vracia

Podľa Matovho používania: **Analýza — mesačný prehľad, ročný prehľad, tabuľky.**
Zvyšok platí nájom, ktorý nezarába.

### 4.4 Čo s tým — znížiť záväzok, nie pridať funkcie

**Princíp: appka musí byť užitočná pri nulovej údržbe. Hĺbka je voliteľná.**

| Funkcia | Dnes | Návrh |
|---|---|---|
| Analýza (pivot, tabuľky) | jeden z 8 pohľadov | **domovská obrazovka** |
| Dashboard | 10 sekcií | 3 sekcie, zvyšok preč alebo inde |
| Budget | vždy viditeľný, pýta limity | **za prepínačom** („chcem rozpočty") |
| Ciele | vždy viditeľné, pýtajú príspevky | **za prepínačom** |
| Pravidelné platby | vždy, 4 override mechanizmy | **za prepínačom**, override zjednotiť na jeden |
| Rekonciliácia | v modáli Účty | nechať, je lacná a vracia dôveru |
| Pohľadávky | widget na Dashboarde | nechať — jediná funkcia s tvrdým termínom |

**Prepínač, nie mazanie.** Dáta ostávajú, kód ostáva, len sa nezobrazuje. Vzor
`syncCfg.inbox.enabled` z analýzy zberu dát je presne tento pattern. Vratné, bez migrácie.

**Kategorizácia:** namiesto „zaraď 31 transakcií" pýtať len to, na čom záleží — nové
obchodné miesto alebo suma nad prahom. Zvyšok nechať v „ostatné" a nepripomínať.
Odznak „82 neskontrolovaných" je dnes psychologický dlh, nie informácia.

---

## 5. Problém C — prečo to vyzerá „ako od AI"

Tá poznámka je oprávnená a má **merateľné príčiny**, nie dojmové.

### 5.1 Merania zo zdrojového kódu v163

| Nález | Hodnota | Prečo to vadí |
|---|---|---|
| **telo appky je v monospace** | `font-family: var(--M)` = DM Mono na `html, body` | Mono v celom UI je estetika vývojárskeho nástroja. Moderné UI používa mono **len na čísla v tabuľkách**, nikdy na popisky a text. **Toto je najsilnejší jediný signál.** |
| **16 rôznych veľkostí písma** | 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 20, 22, 23, 30 px | žiadna typografická škála |
| **75 % textu je pod 12 px** | 585 z 778 deklarácií je 9–11 px | hustota a únava; appka pôsobí „stlačene" |
| **padding používa každé celé číslo 1–14 px** | 1,2,3,4,5,6,7,8,9,10,12,14 | žiadny priestorový raster |
| **1 534 inline `style=`** | vs **509 riadkov CSS** | neexistuje komponentová vrstva — každý prvok si vymýšľa vzhľad na mieste |
| **dva displejové fonty** | Syne 700/800 + DM Mono | Syne je výrazný geometrický font; v kombinácii s mono pôsobí „poskladane" |
| **všetko orámované** | `1px solid var(--bd)`, `--bd:#2d4a63` | moderné UI oddeľuje priestorom a jemnou elevaciou, nie rámčekmi |

Pointa: nejde o zlý vkus, ale o **absenciu systému**. 1 534 inline štýlov znamená, že
konzistencia je technicky nemožná — nie je kde ju držať.

### 5.2 Nejednotnosti, ktoré to potvrdzujú

**Šesť samostatných prepínačov obdobia** (`setPeriod`, `setCatPeriod`, `setTopMPeriod`,
`setBalPeriod`, `setProjMonths`, `setBgChartFilter`) s **dvoma rôznymi slovníkmi hodnôt**:

```
'week' | 'month' | 'quarter' | 'year' | 'all'
'7d'   | '1m'    | '3m'      | '1y'   | 'all'
```

`getPeriodKeys()` musí prijímať oba (`period==='week'||period==='7d'`) — **kód sám
kompenzuje vlastnú nejednotnosť.**

Navonok to vidno takto:

| Sekcia | Možnosti |
|---|---|
| Výdavky v čase | 7D · 1M · 3M · 1R · **Všetko** |
| Kategórie | 7D · 1M · 3M · 1R · **∞** |
| Top obchodníci | 7D · 1M · 3M · 1R · **∞** |
| Stav účtu v čase | 7D · 1M · **4M** · 1R · Všetko |
| Projekcia zostatku | 3M · 6M · 12M |

To isté sa volá raz „Všetko", raz „∞". Jeden prepínač má 4M tam, kde ostatné 3M.

### 5.3 Grafy — dobrý nápad, zlá otázka

**„Vývoj kategórií v čase"** kreslí **14 kategórií ako čiary v dennom rozlíšení za jeden
mesiac**. Výsledok je spletenec čiar pri nule s občasnými špičkami.

Nie je to chyba vykresľovania. Denný výdavok na kategóriu je **zo svojej podstaty riedky**
— väčšinu dní nula. Otázka „ako sa vyvíja táto kategória" potrebuje **mesačné rozlíšenie
za 6–12 mesiacov**, nie denné za jeden. A 14 sérií je nad perceptuálnym limitom (~5–7).

Rovnaký problém má „Výdavky — Nov 2026" (denné stohované stĺpce).

**Návrh:** mesačné rozlíšenie, max 5 sérií + „ostatné", zvyšok cez malé násobky
(small multiples) namiesto jedného preplneného grafu.

### 5.4 Čo s tým

1. **Dizajnové tokeny**: jedna typografická škála (4–5 veľkostí), 4px priestorový raster,
   základ **14–15 px**, nie 13.
2. **Font**: telo do humanistického sans-serifu, **mono ponechať na čísla** (tabular
   figures v tabuľkách a sumách). Mono je dnes identita appky — nestráca sa, len sa
   presúva tam, kde funguje.
3. **Komponentová vrstva**: `.card`, `.stat`, `.seg`, `.table` namiesto inline štýlov.
4. **Jeden prepínač obdobia** s jedným slovníkom, použitý všade.
5. **Menej rámčekov**, viac priestoru a jemnej elevacie.

---

## 6. Návrh: „Analýza ako domov"

Nerobiť redizajn všetkého. **Otočiť appku okolo toho, čo sa reálne používa.**

```
dnes:   Dáta · Dashboard · Transakcie · Analýza · Budget · Ciele · Majetok · Prehľady
                                          ↑ tu je hodnota, ale je to 4. položka z 8

návrh:  Prehľad · Transakcie · Majetok · Dáta        + voliteľné: Rozpočet · Ciele
        ↑ pivot a tabuľky sú domov
```

- **Prehľad** = dnešná Analýza (pivot + tabuľky) + 3 kľúčové čísla zhora.
  Dashboard sa v nej rozpustí; z 10 sekcií prežijú tri, ktoré odpovedajú na otázku,
  ktorú si naozaj kladieš.
- **Transakcie** ostávajú ako sú — fungujú.
- **Majetok** ostáva, je nezávislý a lacný na údržbu.
- **Dáta** ostávajú (import, kategórie, tagy, záloha).
- **Rozpočet, Ciele, Pravidelné platby** → voliteľné moduly za prepínačom.

Čo z Dashboardu prežije: stav účtu, spotreba mesiaca s rozpadom, pohľadávky.
Čo zmizne alebo sa presunie: projekcia zostatku, výdavky v čase, kategórie donut,
top obchodníci, stav účtu v čase, cyklus kreditky (patrí k Transakciám/kreditke).

---

## 7. Fázy

| Fáza | Obsah | Prečo v tomto poradí | Stav |
|---|---|---|---|
| **1. Dôvera** | jedna definícia spotreby, sporenie a investície von, riadok „nezaradené", klikateľné čísla | najlacnejšie, najväčší dopad, nemení dizajn | ✅ v165 |
| **2. Tokeny** | typografická škála, 4px raster, font, komponenty `.card/.stat/.table` | neviditeľné, ale odomyká všetko ďalšie | ✅ v166 |
| **3. Pilot** | **jedna obrazovka** (Analýza) prerobená naplno na nových tokenoch | overí systém na reálnej ploche, než sa rozlezie | ✅ v168 |
| **4. IA** | Analýza ako domov, Dashboard rozpustiť, moduly za prepínač | až keď je jasné, ako vyzerá hotový pohľad | ✅ v169–v170 |
| **5. Grafy** | mesačné rozlíšenie, max 5 sérií, small multiples | najmenej súrne, závisí od 2 a 3 | ✅ v172 |

Medzi fázy 4 a 5 bol vložený **detail transakcie** (v171, `docs/finTB_detail_tx_navrh.md`) —
formulár sa používa pri každej transakcii, grafy zriedka.

**Fázu 1 sa oplatí spraviť aj vtedy, keď sa redizajn nikdy nezačne.**

### Čo chráni zásah

`tests/` + **golden pivot snapshot** sú v tomto veľká výhoda: výpočtové jadro je
otestované, takže vizuálnu vrstvu sa dá prerábať s istotou, že čísla ostanú. Pravidlo
z `CLAUDE.md` platí dvojnásobne — **ak sa golden pohne pri dizajnovej zmene, zásah
vytiekol tam, kam nemal.**

---

## 8. Rozhodovacie body

1. **Rozsah.** (a) len vizuál, (b) vizuál + zúženie funkcií, (c) plná prestavba IA.
   **Odporúčam (c), ale po fázach** — fáza 1 a 2 majú hodnotu aj samostatne.
2. **Nevyužívané funkcie.** Zmazať / skryť za prepínač / nechať.
   **Odporúčam skryť za prepínač** — vratné, bez straty dát, bez migrácie.
3. **Font.** Ponechať mono všade (identita) / presunúť mono na čísla.
   **Odporúčam presunúť** — je to najsilnejší jediný dôvod, prečo to pôsobí strojovo.
4. **Kde začať.** Tokeny naprieč appkou / pilot na jednej obrazovke.
   **Odporúčam pilot na Analýze** — je to obrazovka, ktorú reálne používaš.
5. **Dashboard.** Zúžiť / rozpustiť do Prehľadu / nechať.
   **Odporúčam rozpustiť.**
6. **Grafy.** Opraviť existujúce / nahradiť menším počtom lepších.
   **Odporúčam nahradiť** — polovica z 22 grafov odpovedá na otázku, ktorú si nekladieš.

---

## 9. Čo tento audit zámerne nerieši

- **Konkrétne vizuály.** Paleta, presné veľkosti a rozostupy patria do fázy 2, nie sem.
- **Mobilné zobrazenie.** Appka je primárne Android PWA; audit prebehol na desktope.
  Mobilný pohľad treba prejsť zvlášť a môže zmeniť priority.
- **Fáza B (b-mail pipeline).** Beží nezávisle a tento návrh jej neprekáža — naopak,
  automatický zber dát znižuje údržbu, teda rieši problém B z inej strany.
