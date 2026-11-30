# finTB — detail transakcie: návrh prerobenia

> ✅ Implementované a nasadené vo v171 (30. 11. 2026) podľa odporúčaní: 1a, 2a, 3 áno.
> Odchýlky po teste: sekcia „Výsledok" na konci.
> Poradie: **pred fázou 5 (grafy)** — formulár sa používa pri každej transakcii,
> grafy podľa Matových slov skoro vôbec.

## Prečo

Matova spätná väzba: *„je dosť preplnený a vizuálne neatraktívny, postupne sme naň
prilepili dosť robustné funkcionality — zdieľaná platba, súvisiace platby, sporiaci
cieľ, tagy, kategórie… je to funkčné, ale škrípe to."*

Merania (modál `#m-det`, v170):

| | |
|---|---|
| funkčných blokov, **všetky stále rozbalené** | 14 |
| inline `style=` len v statickom markupe | 59 |
| polí v informačnej mriežke `#md-f` | 5–9 rámčekov (dátum, suma, rozdelená platba, zdroj, obchodník raw, …) |

Bloky: info mriežka · kategória (+ zámok, + nová, ✂ split) · vlastný obchodník ·
dátum override · poznámka · meno IBAN · tagy · vylúčiť z analýz · pravidelná platba ·
sporiaci cieľ · zdieľaná platba · vrátky pohľadávok · súvisiace platby · pätička
(pravidlo, rozdeliť medzi mesiace, zmazať).

**Koreň:** všetko má rovnakú váhu. Fakty z banky (len na čítanie), časté úpravy
(kategória, poznámka, tagy) a zriedkavé pokročilé funkcie (zdieľanie, cieľ, split,
rozdelenie medzi mesiace) sú v jednom dlhom stĺpci rovnako hlasno.

## Návrh: tri vrstvy podľa frekvencie

```
┌─────────────────────────────────────────────┐
│ BILLA 113 BRATISLAVA                   ✕    │  ← hlavička: kto, koľko, kedy
│ −27,55 €   tvoja časť 17,55 €               │     (suma mono, veľká)
│ 22. 11. 2026 · Bežný účet · [Potraviny ▾]   │
├─────────────────────────────────────────────┤
│ Kategória  [Potraviny        ▾] 🔒 ✂        │  ← ČASTÉ: vždy viditeľné
│ Poznámka   [                          ]     │
│ Tagy       [+ pridaj tag            ]       │
├─────────────────────────────────────────────┤
│ [Zdieľať] [Rozdeliť] [Medzi mesiace]        │  ← POKROČILÉ: čipy; panel sa
│ [Vylúčiť] [Pravidlo] [Cieľ*] [Pravidelná*]  │     rozbalí po kliknutí.
│                                             │     Aktívny čip = panel otvorený
│ ▾ Zdieľaná platba ─ Peter 10 € · môj 17,55  │     (napr. zdieľaná je zapnutá)
├─────────────────────────────────────────────┤
│ Súvisiace platby                            │  ← len ak existujú
│ ↩ VLASTNY PREVOD (Peter)  +10,00 €  24.11.  │
├─────────────────────────────────────────────┤
│ ▸ Údaje z banky (obchodník raw, IBAN, VS…)  │  ← FAKTY: zbalené
│ ▸ Upraviť zobrazenie (názov, dátum)         │  ← zriedkavé overrides
│                                    [Zmazať] │
└─────────────────────────────────────────────┘
 * len ak je zapnutý modul Ciele / Pravidelné platby
```

## Rozhodovacie body

1. **Rozloženie.** (a) tri vrstvy podľa frekvencie, pokročilé ako čipy ·
   (b) záložky v modáli (Základ / Rozdelenie / Väzby) · (c) len vizuálne upratanie
   na tokenoch. **Odporúčam (a)** — záložky schovajú stav (nevidíš, že je platba
   zdieľaná), (c) nerieši preplnenosť.
2. **Mobil.** (a) bottom sheet na celú výšku s prilepenou hlavičkou ·
   (b) modál ako dnes. **Odporúčam (a)** — appka je primárne Android PWA.
3. **Moduly.** Pri vypnutom module Ciele / Pravidelné platby skryť ich ovládanie
   v detaile — **okrem** transakcie, ktorá už je k cieľu/platbe priradená (tam
   ukázať stav, nech sa nestratí). **Odporúčam áno** — dnes vypnuté moduly „presakujú".

## Čo chráni zásah

- Žiadna zmena dátového modelu ani funkcií — len rozloženie a prezentácia.
  Všetky `id="md-*"` ostávajú (viažu sa na ne `openDet`, `autoSaveDet`, split,
  shared, debtLinks), menia sa len obaly a poradie.
- `categoryLocked` nastavuje `setCat()` / `_setCatLocked()`, nie `autoSaveDet()`
  (invariant z `CLAUDE.md`) — pri presune poľa kategórie nezmeniť handlery.
- Smoke testy + golden; navyše pridať test, že každý blok je dosiahnuteľný
  (čip otvorí panel) a že aktívna zdieľaná platba je po otvorení viditeľná.
- Overiť na 375 px aj desktope s transakciou, ktorá má naraz split, zdieľanie,
  vrátku a tagy (najhorší prípad).

## Výsledok (v171) — odchýlky od návrhu

Návrh platil, pri teste sa upresnil v troch bodoch:

- **Čipy sa správajú jednotne.** Návrh počítal s tým, že niektoré čipy budú len akcie
  (Rozdeliť → mini-modál, Medzi mesiace → `prompt`, Pravidlo → skok do Dát). Mato
  po teste: „ideálne aby sa všetky čipy správali jednotne". Teraz **každý čip otvára
  inline panel** podľa vzoru Zdieľať — vrátane split editora, rozdelenia medzi mesiace
  (s náhľadom a smerom predchádzajúce / nasledujúce) a pravidla.
- **Split nemá panel otvorený automaticky** — jeho súhrn je priamo v riadku Kategória
  (vypnutý select pôsobil „nepekne"), editor sa otvorí klikom.
- **Pravidlo ≠ Pravidelná.** Pôvodné „+ Pravidlo z transakcie" je kategorizačné pravidlo;
  inline panel dostal paritu s formulárom Upraviť pravidlo (podmienka sumy, Splátka KK).

Implementačné detaily a stavové funkcie: `docs/finTB_kontext.md` §1 (v171),
pravidlá pre ďalšie zmeny: `CLAUDE.md` (Architektonické rozhodnutia, Komponenty).
