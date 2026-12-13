# finTB — roadmapa a otvorené úlohy

> Čo je rozbehnuté, čo je ďalej a čo sa vedome nerobí. **Po každom deployi** aktualizuj
> stav a ďalší krok. História hotových vecí je v [`CHANGELOG.md`](CHANGELOG.md).
> Stav: v186 (december 2026).

## 1. Teraz a ďalej

| # | Krok | Stav | Plán |
|---|---|---|---|
| 1 | **Proces a dokumentácia** — `AGENTS.md`, `ARCHITECTURE.md`, príkazy `/analyza` `/implementuj` `/review` `/porovnaj`, upratanie `docs/` | ✅ | — |
| 2 | **Rozdelenie `index.html` na modulárny monolit** — ✅ fáza 1 mechanický rez (v186); ďalej fáza 2 presun do vrstiev, fáza 3 test hraníc | fáza 2 čaká; najprv b-mail (bod 4) | [`plans/rozdelenie_na_moduly.md`](plans/rozdelenie_na_moduly.md) |
| 3 | **Porovnanie účtov vedľa seba** — ďalší pohľad v Trendoch | ⏸ odložené (7. 12. 2026) | nižšie |
| 4 | **Zber dát bez ručného nahrávania výpisov** (b-mail) | Fáza B, **variant A** (appka číta samostatný Gmail cez Gmail API; B a C ponechané v pláne §6.3): ✅ parser (v187), ✅ b-mail Gmail + Gmail API (13. 12.), ✅ sťahovanie z Gmailu a skúšobná stránka `inbox.html` (v188), ✅ prvý živý test 13. 12. 2026 — prihlásenie, pohyby, sumy aj reťaz sedia s aplikáciou banky. **Teraz: skúšobný beh** aspoň cez jeden cyklus kreditky (porovnať s výpisom). Pred zápisom (L1): kontrola `iban`/`cardNo` proti vlastným účtom, `_ibMapTx`, `_ibApply` | [`plans/zber_dat.md`](plans/zber_dat.md) |

Zdedený dlh (prerábka obrazoviek na tokeny) je **splatený v177–v185**; čo vedome ostalo,
je v ARCHITECTURE §5.

**Porovnanie účtov — pripravený návrh pre prípad návratu** (kód sa nepísal): karta
v Trendoch, stĺpce = účty za `_periodRange()`; riadky príjmy · spotreba · odložené ·
čistý tok · presuny dnu/von · zostatok začiatok/koniec; výpočet cez nový parameter
`anTx({bank:id})` (nie prepínanie `_anBank`); prepínač účtu karta ignoruje; Slsp mimo
porovnania (výsledok v riadku pod tabuľkou); kreditka pod Tatrou; top 5 kategórií
spotreby na účet ako `.rank`; graf zostatkov všetkých účtov (mesačne, `.chart-leg`).
Mato chcel body upraviť, ešte nepovedal ktoré.

## 2. Otvorené úlohy
- **Diakritika v dátach kreditky (v178–v179):** Mato overí na reálnych dátach, koľko „?"
  ostalo; ak má z banky čisté CSV za postihnuté mesiace, naimportuje ich znova.
- 🔐 ~~`APP_KEY` vo verejnom repe~~ — worker v Cloudflare **vypnutý** (7. 12. 2026).
  Kľúč ostáva v git histórii: ak sa worker niekedy znova zapne, najprv **vymeniť
  `APP_KEY`** (a overiť `EB_PRIVATE_KEY`).
- **Mobil:** Mato prejde appku na Androide sám (vrátane bottom sheetu detailu) a nahlási
  nálezy. UX audit prebehol len na desktope.
- **Perzistencia v jednom registri** namiesto 7 miest (ARCHITECTURE §6) — po rozdelení
  na moduly, s vlastným plánom; spolu s verziou schémy dát a migráciami.
- Podozrivé miesta v starších funkciách: [`FUNKCIE.md`](FUNKCIE.md) §17 (čakajú na rozhodnutie).
- Odložené z fázy 1 UX auditu ([`archiv/faza1_spec.md`](archiv/faza1_spec.md) §8):
  splátka istiny ako „nie spotreba".
- Z UX auditu §4.4, nerealizované: kategorizácia len pri nových obchodníkoch / sume nad prahom.

## 3. Odložené
- **Bottom sheet** detailu na Androide (Mato testuje mobil sám a nahlási).
- **PDF report s presetmi období.**
- **2b Share Target** — nahradí ho nový spôsob zberu dát (krok 5).

## 4. Rozhodnuté nerobiť
- **Rozpočet ako súčet transakcií** — ostáva „pokrytie plánu" (1. 12. 2026).
- **Swipe kategorizácia** — vyradená (robila problémy, appka je primárne desktop).
- **Zlúčenie mesačného a ročného pivotu** — render funkcie sa zhodujú len na ~26 %,
  výpočtové jadro (`buildPivotData`) už zdieľajú.
- **Webhooky, multibank sync, obohacovanie pri importe** — odpadli s archivovaním
  bankovej synchronizácie ([`archiv/banka_psd2.md`](archiv/banka_psd2.md)).
- Neschválené nápady: Word (docx) export.
