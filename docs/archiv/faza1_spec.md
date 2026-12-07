# finTB — Fáza 1 „dôvera v čísla": čo presne sa zmení

> **Stav: implementované vo v165 (30. 11. 2026).** Tento dokument ostáva ako záznam
> toho, čo sa menilo a prečo — čísla nižšie sú merania PRED zmenou.
> Nadväzuje na `docs/archiv/ux_audit.md` §3.
> Všetky čísla merané na mock dátach (676 transakcií, 14 mesiacov) v živej appke v164.

---

## 1. Jedna veta

**Sporenie a investície prestanú byť výdavkom, nezaradené prestanú ticho miznúť,
a „výdavky za mesiac" začnú znamenať na všetkých obrazovkách to isté.**

Žiadne dáta sa nemenia. Mení sa **agregácia a zobrazenie**. Je to plne vratné.

---

## 2. Prečo to dnes nefunguje — koreň

Appka na **77 miestach** v **24 funkciách** samostatne rozhoduje, čo je výdavok
(`amount<0`). Neexistuje jedno miesto, cez ktoré by to prechádzalo.

`CLAUDE.md` pritom deklaruje `anTx()` ako kanonický filter a `getTxCatAmounts()` ako
jediný zdroj per-kategória súm. Tá architektúra je správna — len sa nad ňou 77-krát
robí vlastný test navyše.

**Dôsledok:** každá obrazovka môže odpovedať inak a aj odpovedá.

---

## 3. Mechanizmus — jeden príznak, jeden helper

### 3.1 Príznak na kategórii

Kategórie dostanú príznak **„nie je spotreba"** (pracovne `notSpend`). Zapína sa
v editore kategórie, rovnako ako dnešný `isInvestment`.

Predvolene zapnutý pre:
- vstavanú kategóriu **Sporenie**
- každú kategóriu s **`isInvestment: true`**

Príznak je **per kategória a prepínateľný** — appka nič nepredpokladá natvrdo.

### 3.2 Helper

Jedna funkcia, cez ktorú idú všetky súčty výdavkov. Rozdelí sumu transakcie na
**spotrebu** a **odložené**, namiesto dnešného `amount<0`.

Invariant, ktorý musí platiť (a bude testovaný):

```
spotreba + odložené  ===  dnešné „výdavky"
```

Nič sa nestratí ani nepribudne — len sa rozdelí na dve veci s rôznym významom.

---

## 4. Čo konkrétne uvidíš inak

### 4.1 Výdavky za mesiac

| mesiac | dnes | odložené | **spotreba** | podiel |
|---|---|---|---|---|
| 2026-11 | 2 760,99 € | 350,00 € | **2 410,99 €** | 12,7 % |
| 2026-10 | 2 085,85 € | 350,00 € | **1 735,85 €** | 16,8 % |
| 2026-09 | 2 205,37 € | 350,00 € | **1 855,37 €** | 15,9 % |
| 2026-08 | 2 468,20 € | 350,00 € | **2 118,20 €** | 14,2 % |
| 2026-07 | 1 917,05 € | 350,00 € | **1 567,05 €** | 18,3 % |
| 2026-06 | 1 987,21 € | 350,00 € | **1 637,21 €** | 17,6 % |

Dlaždica „Výdavky / mesiac" klesne o 13–18 % a dostane pod seba druhý riadok
**„odložené: 350 €"**.

### 4.2 Miera úspor — najväčší posun

| mesiac | dnes | **po oprave** | posun |
|---|---|---|---|
| 2026-10 | 12,2 % | **26,9 %** | +14,7 b.b. |
| 2026-09 | 8,2 % | **22,8 %** | +14,6 b.b. |
| 2026-08 | **−5,2 %** | **+9,7 %** | +14,9 b.b. |
| 2026-07 | 17,4 % | **32,5 %** | +15,1 b.b. |

**August je ukážkový prípad:** appka dnes tvrdí, že si prerobil, hoci si odložil
9,7 % príjmu. Miera úspor je systematicky podhodnotená o ~15 b.b., lebo sporenie
sa počíta ako míňanie.

### 4.3 Nezaradené prestanú miznúť

Dnes: 241,78 € nezaradených výdavkov (nov 2026) Dashboard počíta, Budget nie,
a nikde nie je riadok, ktorý by to priznal.

Po oprave: **vlastný riadok „nezaradené"** v každom súčte, kde sa vyskytujú.
Klik naň otvorí tie transakcie.

### 4.4 Rozpady na klik

Každé veľké číslo sa dá rozobrať na to, z čoho je. Nedôvera vzniká tam, kde sa
číslo nedá overiť pohľadom.

---

## 5. Dotknuté plochy — úplný zoznam

### 5.1 Zmenia sa viditeľne (číslo sa posunie)

| Plocha | Funkcia | Čo sa stane |
|---|---|---|
| Dashboard — dlaždica Výdavky | `rDash` | klesne o odložené, pribudne riadok |
| Dashboard — Kategórie (donut) | `rCatChart` | Sporenie a ETF von z koláča |
| Analýza — mesačný a ročný pivot | `buildPivotData` | Sporenie a ETF do vlastného bloku, nie medzi výdavky |
| Analýza — koláč a stohované výdavky | `renderAnPie`, `renderAnStack` | to isté |
| Prehľady — porovnanie období | `renderComparison` | obe strany klesnú |
| Prehľady — cashflow a miera úspor | `renderCashflow`, `renderSavings` | **najväčší posun, viď 4.2** |
| Tagy — report a grafy | `renderTagReport`, `_renderTagReportMulti`, `renderTagCharts` | ak má tag sporiacu tx |

### 5.2 Nezmenia sa (zámerne)

| Plocha | Prečo |
|---|---|
| **Zostatky účtov** | prevod na sporenie z účtu naozaj odišiel — zostatok je zostatok |
| **Zoznam transakcií** | ukazuje transakcie, nie agregát |
| **Majetok** | už dnes rieši sporenie správne, ako aktívum |
| **Kreditná karta — cyklus** | na karte sa nesporí |
| **Pohľadávky** | nesúvisí |
| **Import a dedup** | nesúvisí |

### 5.3 Vyžaduje samostatné rozhodnutie — Budget

**Budget sa nedá len „opraviť", lebo je to iný model.**

Zistenie z kódu: `renderFlexBudget()` **nesčítava transakcie podľa kategórií**.
`FIXNÉ` odvodzuje z `recurDefs` (definícií pravidelných platieb), `FLEXIBLE`
z `budgetLimits`. **Čo nie je ani pravidelná platba, ani kategória s limitom, v Budgete
neexistuje.**

Preto Dashboard a Budget nemôžu súhlasiť ani po tejto oprave — odpovedajú na dve
rôzne otázky z dvoch rôznych zdrojov, ale obe sa tvária ako „tvoje výdavky za mesiac".
Dnešný rozdiel 316,81 € nie je chyba, je to dôsledok dvoch nezlučiteľných modelov.

**✅ Rozhodnuté (25. 11. 2026): Budget sa prizná ako pokrytie plánu.**
Namiesto konkurenčného súčtu ukáže *„rozpočtom pokryté 2 444 € z 2 411 € spotreby"*
plus riadok **„mimo rozpočtu"** s tým, čo do plánu nespadá. Budget tým prestane
vyzerať, že klame — len povie, čo naozaj meria. Je to menší zásah a nepredbieha
rozhodnutie, či Budget vôbec chceš ďalej používať.

---

## 6. Čo tým získaš a čo stratíš

**Získaš**
- jedno číslo, ktoré znamená všade to isté a dá sa rozobrať
- mieru úspor, ktorá zodpovedá realite (+15 b.b.)
- priznané nezaradené namiesto ticho zmiznutých peňazí
- „koľko ma stál mesiac" prestane kolísať podľa toho, koľko si odložil

**Stratíš**
- **historické čísla sa posunú.** Keď sa na starý mesiac pozrieš po zmene, uvidíš
  iné výdavky než predtým. Dáta sa nemenia, mení sa ich čítanie — ale treba s tým
  počítať, aby to neprekvapilo.
- jeden príznak navyše v editore kategórií

---

## 7. Riziká a ako sa to overí

| Riziko | Guard |
|---|---|
| niečo vypadne zo súčtov úplne | invariant `spotreba + odložené === dnešné výdavky`, ako test |
| rozíde sa pivot | **golden pivot snapshot** — ak sa pohne inak, než čakáme, zásah vytiekol |
| 77 miest sa nezmigruje celé | test, že žiadne user-facing agregovanie neobchádza helper |
| zmena sa nedá vrátiť | príznak je dáta, nie kód — vypnutím sa appka správa ako dnes |

✅ **Výsledok (v165): golden snapshot ostal byte-identický.** Čakal som, že sa pohne —
nepohol, lebo testovací seed žiadnu sporiacu ani investičnú transakciu neobsahuje.
Je to silnejší dôkaz, než aká bola pôvodná ambícia: zásah sa nikam nerozliezol.
Na mock dátach (676 tx) invariant `spotreba + odložené === pôvodné výdavky` vyšiel
na 0,00 € vo všetkých 14 mesiacoch.

---

## 8. Rozhodnutý rozsah (25. 11. 2026)

| # | Bod | Rozhodnutie |
|---|---|---|
| 1 | Čo je „nie spotreba" | **Sporenie + všetko s `isInvestment`**, prepínateľné per kategória |
| 2 | Budget | **priznať ako pokrytie plánu** (§5.3), neprerábať na súčet transakcií |
| 3 | Rozsah teraz | **Dashboard + Analýza (oba pivoty) + Prehľady** |

### Čo je v rozsahu

- Dashboard — dlaždica Výdavky, riadok „odložené", koláč Kategórie
- Analýza — mesačný aj ročný pivot, koláč a stohované výdavky
- Prehľady — porovnanie období, cashflow, **miera úspor**
- Budget — iba textové priznanie pokrytia + riadok „mimo rozpočtu"
- Riadok „nezaradené" všade, kde sa vyskytujú
- Rozpady na klik na dotknutých dlaždiciach

### Čo zámerne ostáva na neskôr

- Tagy — report a grafy (`renderTagReport`, `renderTagCharts`)
- Ostatné grafy Dashboardu (Výdavky v čase, Top obchodníci, Stav účtu v čase)
- Prerobenie Budgetu na súčet transakcií
- Čokoľvek vizuálne — to je Fáza 2 (tokeny, presun mono na čísla)

Dôvod užšieho rozsahu: menšia plocha znamená, že sa rýchlo overí, či nové čísla
sedia s tvojou realitou. Ak sedia, zvyšok je mechanické dotiahnutie.

### Otvorené, neblokuje

- Má medzi „nie spotreba" patriť ešte niečo? Splátka istiny úveru by tam logicky
  patrila, ale appka dnes taký pojem nemá.
