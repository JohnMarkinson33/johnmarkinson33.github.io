# finTB — zber dát cez b-mail (plán L, v4, december 2026)

> Návrh s rozhodovacími bodmi. Nič sa neimplementuje, kým nepríde „poďme".
> Nadväzuje na `docs/archiv/banka_psd2.md` (archivovaná banková synchronizácia).
>
> **v2** — prepísané po overení reálnych b-mail vzoriek. Oproti v1 sa zmenil celý §5:
> pôvodný návrh pároval b-mail s výpisom, v2 ich zámerne nepáruje vôbec.
>
> **v3** — návrh overený proti kódu po v186 (`js/*.js`). Odkazy na `index.html` a v162
> sú nahradené súbormi v `js/`. Pribudol §12 (mapovanie na kód) a §13 (nálezy z overenia).
> Podstatne sa zmenili dve veci: **šifrovanie** (dnes §6.3.2: worker nemôže šifrovať kľúčom, ktorý
> má len appka → asymetrická schéma, parser sa sťahuje do appky) a **kreditka**
> (§13: dnešný kód by splátku z mailu rátal ako vrátku a autorizované tx ako navždy nezúčtované).
>
> **v4** — príjem mailov: **variant A** (appka číta samostatný Gmail cez Gmail API, §6.1).
> Worker, doména a šifrovanie (varianty B a C) sú ponechané ako alternatíva v §6.3.

---

## 1. Zadanie

Dnešný stav: **ručné nahrávanie výpisov** — otvoriť internet banking, nafiltrovať obdobie,
stiahnuť súbor, otvoriť appku, Dáta → import. Robené v ročnej kadencii. Nepohodlné.

Predchádzajúci pokus (Enable Banking cez PSD2, v156–v159) bol v auguste archivovaný, lebo
dáta boli neúplné a pokrývali jediný zdroj.

Cieľ: **čo najjednoduchšie a čo najblbuvzdornejšie.**

---

## 2. Prečo predchádzajúci pokus padol

Nie „API nefunguje". Diagnóza je ostrejšia a určuje, čo musí spĺňať každý ďalší návrh:

| Kanál | Čo dáva | Čo nedáva |
|---|---|---|
| PSD2 / Enable Banking | zúčtované sumy, zostatky, stabilné ID, čerstvosť | **meno obchodníka pri karte**, **kreditku** |
| Ručný XLS/CSV výpis | mená obchodníkov, kreditku, úplnosť vrátane poplatkov | čerstvosť, bezprácnosť, ID |

Hybrid kombinoval **slabiny oboch**: výpisy bolo treba nahrávať tak či tak, takže sync
neušetril ani jeden ručný krok a pridal len ďalšiu vrstvu párovania — presne tam vznikli
chyby v160 (claim zožral tx kreditky) a v161 (re-import zdvojoval rozdelené platby).

**Poučenie, ktoré v2 berie vážne:** pokusy párovať dva kanály riadok po riadku zlyhali
trikrát (v160, v161, v162). Štvrtý pokus by dopadol rovnako. Návrh preto stojí na tom,
že sa páruje **nulový počet** kanálov.

---

## 3. Inventár kanálov

| Kanál | Účet | Kreditka | Meno obchodníka | ID | Latencia | Ručná práca |
|---|---|---|---|---|---|---|
| PSD2 (Enable Banking) | ✅ | ❌ | ❌ | ✅ | hodiny | žiadna |
| XLS/XLSX + CSV výpis | ✅ | ✅ | ✅ | ❌ | dni–mesiace | **vysoká** |
| camt.053 XML | ✅ | ❓ | ✅ | ✅ `AcctSvcrRef` | dni | stredná |
| **b-mail notifikácie** | ✅ | ✅ | ✅ | ✅ `ID=` v predmete | **sekundy** | **žiadna** |
| Push notifikácie (Android) | ✅ | ✅ | ✅ | ? | sekundy | žiadna (krehké) |
| Scraping / RPA | ✅ | ✅ | ✅ | ❌ | — | zakázané |

**b-mail** je jediný kanál, ktorý má súčasne kreditku, meno obchodníka, ID, sekundovú
latenciu a nulovú ručnú prácu. Je zadarmo, nastavuje sa v IB a e-mail môže ísť na
ľubovoľnú adresu — slovenské fakturačné služby na tom stoja roky, nie je to hack.

---

## 4. Čo o b-maile vieme z reálnych vzoriek

### 4.1 Katalóg typov správ

Zozbieraných **šesť** typov. Predmet nesie typ aj `ID=`, takže routing sa rozhodne
z predmetu *pred* parsovaním tela — keby banka prekopala telo, identita aj zaradenie prežijú.

| # | Predmet | Tvar ID | Pohyb | Kľúčové polia tela |
|---|---|---|---|---|
| 1 | `Debet na ucte (ID=…)` — prevod | `031226/100001-1` | −, účet | `Popis transakcie: Platba <kód>/<predč>-<účet>`, `Informacia pre prijemcu`, `Ucet protistrany` |
| 2 | `Debet na ucte (ID=…)` — **platba kartou** | to isté | −, účet | **rovnaký tvar ako typ 1** (potvrdené 13. 12. 2026) |
| 3 | `Kredit na ucte (ID=…)` | to isté | +, účet | `Popis transakcie: PLATBA …`, **`Referencia platitela`**, `Ucet protistrany` |
| 4 | `debet na kreditnej karte (ID=…)` | 10 číslic | −, karta | `Cislo karty`, `Popis transakcie: <OBCHODNÍK>, <mesto> <SK>, dom nakup - autorizovana`, `Disponibilny zostatok` |
| 5 | `uhrada dlznej sumy na kreditnej karte (ID=…)` | 10 číslic | +, karta | **`Meno karty`**, `Popis transakcie: Vasa platba - dakujeme`, `Disponibilny zostatok` |
| 6 | `Informácia o mesačnej uzavierke kreditnej karty` | 8 číslic, **v tele** | **žiadny** | dlžná suma, minimálna splátka, dátum splatnosti |

**Doplnené zo vzoriek z 9. 12. 2026** (anonymizované v `tests/fixtures/bmail/`):

| # | Predmet | Tvar ID | Pohyb | Kľúčové polia tela |
|---|---|---|---|---|
| 7 | `kredit na kreditnej karte (ID=…)` — vrátka / reverz | 10 číslic | +, karta | `Cislo karty`, `Popis transakcie: <OBCHODNÍK>, <miesto> <KRAJINA>, int nakup reverz`, `Disponibilny zostatok` |

- Predmet typu 5 začína veľkým `Uhrada`, typ 4 a 7 malým — pasca 5 platí naplno.
- Debet na účte môže mať **aj** `Referencia platitela`, kredit ju nemusí mať vôbec (pasca 3
  je teda „ktorékoľvek z polí, alebo žiadne").
- `Ucet protistrany` je **meno**, nie číslo účtu. Číslo protiúčtu je v `Popis transakcie:
  Platba <kód banky>/<predčíslie>-<číslo>`; pri platbách bez neho je tam referencia.
- Dátum v ID (`231126/…`) je dátum spracovania, nie transakcie (tx 22. 11. 06:37) —
  dátum sa berie z tela, nikdy z ID.
- Zahraničná platba kartou má `int nakup` (otvorená otázka 2 zodpovedaná), vrátka
  `int nakup reverz` bez stavu.
- Platba debetnou kartou z účtu (typ 2) aj debet na účte pri úhrade kreditky majú **rovnaký
  tvar ako bežný debet** (potvrdené 13. 12. 2026). Osobitný tvar z v2 neplatí.

Dve zistenia z toho menia návrh k lepšiemu:

- **Úhrada dlžnej sumy kreditky JE notifikovaná** (typ 5). Otvorená otázka z v2 §5.4 je
  zodpovedaná — štvrtá nenotifikovaná položka neexistuje. A keďže druhá noha (debet na
  účte) príde tiež, kartová noha sa označí ako splátka (`isSplatka`) priamo z typu správy. Účtová noha je bežný
  debet — rozpozná sa podľa protiúčtu, ktorý uvádza mesačná uzávierka (`na ucet c: …`), viď §13
  bod 2. `isCCRepayment` (`js/subcat.js:54`) sám nič nepáruje, je to textová heuristika nad jednou tx.
- **Mesačná uzávierka (typ 6) je mesačná rekonciliácia kreditky zadarmo.** Nie je to
  transakcia a do účtovnej knihy nesmie, ale nesie **dlžnú sumu za obdobie**. Súčet
  notifikovaných pohybov na karte za cyklus mínus dlžná suma = **presne poplatok za kartu
  (prípadne znížený o 50 % vrátku)**. Poplatok sa tým nielen odhalí, ale aj **vyčísli** —
  mesačne, bez výpisu. Pre kreditku tým výpis prestáva byť potrebný úplne.

### 4.2 Overené vlastnosti

| Vlastnosť | Stav |
|---|---|
| meno obchodníka pri karte | ✅ `OBCHOD ZETA, MESTO B - SK` |
| stav transakcie v texte | ✅ `autorizovana` |
| presná časová pečiatka vykonania | ✅ dátum **aj čas** |
| ID transakcie | ✅ v predmete |
| zostatok po transakcii | ✅ v každom maile |
| ID sa nachádza aj vo výpise | ❌ **nie** |
| druhý mail o zúčtovaní | ❌ **nepríde** — jeden mail = jedna udalosť |
| úhrada dlžnej sumy kreditky | ✅ notifikovaná (typ 5) |
| mesačná uzávierka kreditky s dlžnou sumou | ✅ (typ 6) |
| poplatky za vedenie účtu a karty | ❌ nenotifikované |
| vrátenie 50 % poplatku za kartu pri splnení limitu | ❌ nenotifikované |

### 4.3 Sémantika zostatkov — účet a kreditka sú iné veci

- **Účet:** `účtovný`, `aktuálny`, `disponibilný`. ✅ **Overené: všetky tri sú rovnaké** —
  pri prevodoch aj pri platbách kartou z účtu (typ 2). Kotva reťaze = **účtovný**,
  zvyšné dva slúžia len na varovanie, keby sa niekedy rozišli.
  Dôsledok: účtový kanál nepotrebuje žiadne rozlišovanie autorizácie a zúčtovania —
  stav `autorizovana` má len kreditka (typ 4). Keby sa zúčtovaná suma predsa líšila od
  notifikovanej, reťaz to zachytí ako `bmGap`, takže ani to nie je samostatný prípad.
- **Kreditka:** `Disponibilný zostatok` **nie je zostatok**, je to **zvyšok úverového
  rámca** — limit mínus minutá suma v účtovnom období. Semanticky opačné číslo než
  pri účte.

Toto je presne ten typ rozdielu, ktorý v v160 spôsobil, že `txBank()` vracalo `'tatra'`
tam, kde žiadna banka nebola. Dve čísla s rovnakým názvom a opačným významom nesmú skončiť
v jednom poli bez rozlíšenia zdroja.

### 4.4 Pasce v parsovaní

Dvanásť nástrah z iba šiestich vzoriek. To je zároveň odpoveď na otázku, prečo má zmysel
postaviť testovaciu sadu skôr než parser.

| # | Pasca | Dôsledok, ak sa prehliadne |
|---|---|---|
| 1 | **Dva desatinné oddeľovače.** Účet používa čiarku (`12,34`), kreditka bodku (`56.78`). | `parseFloat('12,34')` = 12 → tichá strata centov |
| 2 | **To isté pole, dva názvy.** `Cislo karty:` (typ 4) vs `Meno karty:` (typ 5) | maska karty sa pri úhradách stratí |
| 3 | **Protistrana má dva názvy.** `Informacia pre prijemcu:` (debet) vs `Referencia platitela:` (kredit) | príjmy prídu o popis |
| 4 | **`NOT PROVIDED`** ako hodnota | do poznámky sa zapíše text „NOT PROVIDED" |
| 5 | **Veľkosť písmen kolíše.** `Platba` vs `PLATBA`, `Debet na ucte` vs `debet na kreditnej karte` | routing minie polovicu typov |
| 6 | **Diakritika kolíše.** Typy 1–5 bez nej, typ 6 s ňou (`Informácia o mesačnej uzavierke`) | typ 6 sa nerozpozná |
| 7 | **Typ 6 má `ID=`, ale nie je transakcia** — a ID je v **tele**, nie v predmete | slepé hľadanie `ID=` vyrobí fantómovú transakciu raz mesačne |
| 8 | **Tri rôzne tvary ID** (`031226/100001-1`, 10 číslic, 8 číslic) | kolízia kľúčov bez `bmSrc` |
| 9 | **Obchodníka nemožno splitnúť na čiarke.** `OBCHOD ETA, Mesto C SK, …` vs `OBCHOD ZETA, MESTO B - SK, …` — mesto raz s pomlčkou, raz bez; meno samo môže obsahovať čiarku (`FIRMA, s.r.o.`) | zmrzačené mená obchodníkov |
| 10 | **Čas `00:00` pri systémových udalostiach** (typ 5) | poradie v rámci dňa sa nedá oprieť o čas → rozhodcom je reťaz zostatkov |
| 11 | **Pätička na každom maile** (odkaz, poznámka, odporúčanie mazať notifikácie) | parser ju zoberie ako obsah |
| 12 | ~~Platba kartou na účte má iný tvar než prevod~~ — **neplatí**, tvar je rovnaký ako pri prevode (13. 12. 2026) | — |

Odporúčanie k bodu 9: neparsovať zľava, ale **odstrihnúť známy chvost od konca**
(`, <mesto> <KRAJINA>, <typ> - <stav>`), zvyšok = meno obchodníka.

Banka v pätičke odporúča notifikácie po prečítaní mazať. Nevadí — worker si parsovaný
záznam aj surový mail odloží sám, poštová schránka nie je archív.

---

## 5. Návrh: b-mail ako účtovná kniha

Dva kanály sa neprekrývajú tak, aby sa dali párovať — mail má ID a čas, výpis ich nemá;
výpis má zúčtovanú sumu a úplnosť, mail ich nemá. Preto sa **nepárujú**. Dostanú rôzne role:

- **b-mail = účtovná kniha.** Jediný zdroj nových transakcií.
- **Zostatok v maile = kotva.** Nie kontrola, kotva.
- **Výpis = voliteľný audit.** Nespúšťa sa pravidelne a nič nepridáva.

### 5.1 Tri princípy

**1. Dedup na `bmId`, exaktne.** `ID=` z predmetu. Tx z mailu **neprechádzajú cez
`mergeTransactions`** (`js/merge.js:105`) — teda ani cez kľúč `dátum|suma|merchant`
(`:283`), `_crossFormatMatch` (±3 dni + IBAN, `:299`), ani claim ±4 dni zo `_syncApply`
(`js/bank-sync.js:68`). Celá fuzzy mašinéria sa pre nové dáta prestane používať — nie
opraví, prestane používať.

**2. Zostatok banky je kotva, súčet sa k nej dorovnáva.** Dnes `accountBalance('tatra')`
(`js/store.js:79`) zostatok **dopočítava** z `openingBalance` + tx účtu, takže jedna
chýbajúca alebo zdvojená tx posunie všetko navždy — presne to Mato zažil pri v160/v161.
Mail nesie zostatok banky po **každej** transakcii.

v3 spresnenie: `accountBalance` sa **nemení**. Reťaz (§5.2) každú medzeru zaúčtuje ako
`bmGap`, takže vypočítaný súčet sa po každom mail-e rovná zostatku banky. Výsledok je
rovnaký ako „nastaviť", ale analytické jadro ostáva nedotknuté a zostatok má stále
vysvetlenie v transakciách. **Čo sa dorovnáva, to nedrifuje.**

**3. Absolútne čísla len tam, kde sú naozaj absolútne.** Na účte je zostatok skutočný
zostatok → smie byť kotvou. Na kreditke je to zvyšok rámca → **použiť len rozdiely medzi
dvoma mailmi**, nikdy absolútnu úroveň. Viď 5.3.

### 5.2 Reťaz zostatkov a `bmGap`

Pre dva po sebe idúce maily musí platiť:

```
zostatok_N − zostatok_N−1 = suma_N
```

Keď to nesedí, rozdiel je **presne** súčet toho, čo appka nevidela: poplatok, úrok,
nedoručený mail alebo rozdiel medzi autorizovanou a zúčtovanou sumou (FX, sprepitné,
tankovanie — tie zúčtovací mail nedohlási, lebo žiadny nechodí).

Appka ten rozdiel zaúčtuje ako **`bmGap`** — riadok so správnou sumou a neznámou
kategóriou, viditeľný a kategorizovateľný.

**Dôsledok, ktorý je jadrom celého návrhu: súčet je vždy správny, aj keď jeden riadok nie
je pomenovaný.** Dnešný import má opačnú vlastnosť — riadky vyzerajú dobre a tichý drift
sa odhalí o rok. Toto je presne tá výmena, o ktorú ide.

Reťaz zároveň zachytáva veci, na ktoré by sa inak muselo myslieť zvlášť: nedoručený mail,
maily mimo poradia (zoradiť podľa času, reťaz overí), rozdiel autorizácie a zúčtovania.
Jeden mechanizmus, nie štyri.

### 5.3 Kreditka — len rozdiely

Na kreditke by sa minutá suma dala rátať ako `limit − disponibilný`. **Neodporúčam.**
Limit je uložená konštanta; keby ho banka zmenila a appka o tom nevedela, **každé** číslo
by bolo odvtedy ticho zlé — jediná cesta, ako by do návrhu mohla vstúpiť trvalá chyba,
ktorú reťaz neodhalí.

Namiesto toho: kreditka sa vedie ako každý iný účet, zo zoznamu transakcií, a
`disponibilný zostatok` sa používa **len na rozdielovú kontrolu** medzi dvoma mailmi
(`disp_N−1 − disp_N = suma_N`), kde sa limit vôbec nevyskytuje. Limit ostáva nepovinný
údaj na zobrazenie „koľko ešte môžem minúť"; keď nesedí, appka to **ohlási na kontrolu**
ako možnú zmenu limitu, nie prepíše dáta.

Tým z návrhu mizne posledná cesta k tichej chybe.

### 5.4 Nenotifikované položky sú uzavretý a krátky zoznam

Nie sú to náhodné záhady. Sú tri a všetky sú pravidelné:

| Položka | Kde | Kadencia |
|---|---|---|
| poplatok za vedenie účtu | účet | mesačne |
| poplatok za kreditnú kartu | kreditka | mesačne |
| vrátenie 50 % poplatku pri splnení limitu prečerpania | kreditka | mesačne, podmienené |

Preto `bmGap` nemusí znamenať „choď nahrať výpis". Appka vie zo sumy a načasovania
**navrhnúť** vinníka: *„Rozdiel −4,00 € na účte, 1. v mesiaci → poplatok za vedenie účtu?"*
Jedno kliknutie, zaradené, hotovo. Je to presne vzor, ktorý v projekte už je — detekcia
opakujúcich sa platieb **navrhuje** a nechá plnú manuálnu kontrolu (architektonické
rozhodnutie z `CLAUDE.md`).

Ak to bude fungovať, výpis nebude treba ani ako audit — jediné, čo by odhalil, sú tie tri
riadky. Ostane ako ročná kontrola zdravého rozumu, nie ako workflow.

✅ **Vyriešené:** úhrada dlžnej sumy kreditky **je** notifikovaná (typ 5), takže štvrtá
položka do tabuľky nepribúda a obe nohy prídu mailom (označenie viď §13 bod 2).

**Na kreditke sa poplatok dokonca vyčísli sám.** Mesačná uzávierka (typ 6) nesie dlžnú
sumu za cyklus, takže:

```
Σ notifikovaných pohybov na karte za cyklus − dlžná suma = poplatok (− prípadná 50 % vrátka)
```

Pre kreditku tým výpis prestáva byť potrebný úplne — nielen ako workflow, ale aj ako audit.
Na účte poplatok za vedenie ostáva ako `bmGap` v reťazi, bez samostatného vyčíslenia.

### 5.5 Prechod bez migrácie

Zvolí sa dátum **D**. Všetko pred ním ostáva tak, ako je naimportované. Od D idú
transakcie **výhradne** z mailu, počiatočný zostatok sa vezme z prvého mailu po D.

Žiadne obdobie, kde by do appky tiekli oba zdroje naraz — a teda žiadna šanca na duplikát.
Žiadny migračný skript, žiadne prepisovanie histórie.

### 5.6 Čo z toho odpadá

- **Fáza C (oživenie PSD2) je zbytočná.** Mail dáva čerstvosť aj zostatok, kvôli ktorým
  by sa sync kriesil. Menej pohyblivých častí = menej miest na chybu.
- **Pravidelný import výpisov** prestáva byť workflow.
- **Fuzzy párovanie medzi kanálmi** sa nepoužíva. Kód ostáva pre staré dáta, nie pre nové.

---

## 6. Architektúra

> **Rozhodnuté 13. 12. 2026: variant A (Gmail API).** Varianty B a C nie sú zahodené.
> Ostávajú zdokumentované v §6.3 ako pripravená cesta pre prípad, že A nebude stačiť.

### 6.1 Variant A — appka číta b-maily priamo z Gmailu

```
Tatra banka ──b-mail──► samostatný Gmail len na b-maily (nastavené v aplikácii Tatry)
                                   │   (Gmail overí DKIM a mail uchová — archív)
                                   │
           finTB pri otvorení      │  Gmail API, scope gmail.readonly, token z GIS
           (alebo tlačidlom)       ▼
   messages.list q=from:b-mail@tatrabanka.sk after:<posledné načítanie − 2 dni>
   → messages.get format=raw → kontrola DKIM → _ibParse → dedup bmSrc+bmId
   → „N nových pohybov" → kontrola reťaze → potvrdenie → _matchRule
```

- **Žiadna nová infraštruktúra.** Bez domény, Email Routingu, workera, KV aj šifrovania.
  Dáta idú z Gmailu rovno do telefónu cez TLS; nikde inde sa neukladajú.
- **Prihlásenie:** rovnaký mechanizmus ako Drive záloha (`gdAuth`, `js/gdrive.js:56`,
  `google.accounts.oauth2.initTokenClient`), ten istý Client ID, ale **samostatný token
  klient** so scope `https://www.googleapis.com/auth/gmail.readonly` a nápovedou na
  b-mail účet (`hint`). Drive ostáva na hlavnom účte, Gmail na b-mail účte, tokeny sa
  nemiešajú. Token platí ~1 h a neukladá sa (rovnako ako `_gdToken`).
- **Gmail je archív.** Maily sa nemažú a nič sa v Gmaile nemení (len čítanie). Dá sa
  kedykoľvek stiahnuť znova celá história, napr. pri reťazi zostatkov alebo po strate
  telefónu. Žiadny 30-dňový limit, žiadne `ack`.
- **Kontrola odosielateľa (`_ibDkimOk`, v188):** platí len **prvá** hlavička
  `Authentication-Results` (pridáva ju Gmail, `mx.google.com`; nižšie si môže odosielateľ
  podvrhnúť vlastné). Vyžaduje sa `dkim=pass header.i=@tatrabanka.sk` aj
  `dmarc=pass header.from=tatrabanka.sk` (presne doména, nie `tatrabanka.sk.niečo`),
  `From: b-mail@tatrabanka.sk` a **`To` = b-mail účet** ako jediný adresát. Iné ide
  „na dorovnanie". Overené na 7 reálnych mailoch.
- **Prihlásenie (`_ibGmailAuth`):** bez zadanej adresy b-mail účtu sa o prístup ani
  nežiada; `login_hint` = táto adresa; po prihlásení `users/me/profile` musí vrátiť
  presne ju. Iný účet → súhlas sa hneď odvolá (`revoke` — odvolá všetky scope appky na
  tom účte, Drive záloha si naň potom znova vypýta súhlas) a nič sa nečíta.
- **Dotaz:** `from:b-mail@tatrabanka.sk after:<unix čas>` (Gmail by `Y/M/D` bral ako polnoc
  v PST), `includeSpamTrash=true` — mail v Spame/Koši sa načíta s varovaním. 429/5xx a
  výpadok siete: 2 opakovania. Nad 5 000 správ výsledok označí `truncated`.
- **Kedy sa sťahuje:** pri otvorení appky, keď je inbox zapnutý (L2), inak tlačidlom (L1).
  Pri zatvorenej appke sa nedeje nič — maily čakajú v Gmaile. Toto platí pre všetky
  varianty, appka nemá server.
- **Jediná slabina oproti B/C:** občasné okno prihlásenia Google (po vypršaní tokenu), to
  isté ako pri Drive zálohe.

**Nastavenie (robí Mato, raz):**
1. Založiť samostatný Gmail len na b-maily, v aplikácii Tatry nastaviť notifikácie naň.
2. V Google Cloud konzole (projekt Drive zálohy): zapnúť **Gmail API**, na OAuth consent
   screen pridať scope `gmail.readonly` a b-mail účet ako **testovacieho používateľa**.
   Aplikácia ostáva v režime Testing — Google pri prihlásení ukáže „neoverená aplikácia",
   pre osobné použitie je to v poriadku. *Neistota: overiť v konzole, že restricted scope
   v režime Testing prejde bez verifikácie.*
3. V b-mail Gmaile nič nemazať (pätička banky to odporúča — tu neplatí).

### 6.2 Bezpečnosť variantu A

- `gmail.readonly` sa nedá zúžiť na vybrané maily — token číta **celú schránku**. Preto
  **samostatný Gmail len na b-maily**: aj pri zneužití tokenu (napr. XSS cez text z výpisu)
  je vidno len bankové notifikácie, nie osobnú poštu.
- Token sa neukladá do localStorage, zálohy ani na Drive. Client ID nie je tajomstvo
  (verejný OAuth klient, ako pri Drive).
- Podvrhnutý mail: Gmail overí DKIM, appka ho vyžaduje; reťaz zostatkov podvrh odhalí;
  nič sa nezapisuje bez potvrdenia.
- **Replay** (nález review v188): pravý b-mail *iného* klienta Tatry preposlaný na b-mail
  adresu prejde DKIM aj DMARC (podpis prežije preposlanie). Zachytí ho podpísaná hlavička
  `To` — musí to byť b-mail účet. Pred L1 (zápis) navyše porovnať `iban`/`cardNo` so
  zoznamom vlastných účtov a kariet.
- `APP_KEY` a worker sa variantu A netýkajú (rotácia ostáva otvorená úloha pre sync, nie
  podmienka spustenia A).

### 6.3 Ponechané alternatívy — varianty B a C

Nezahadzujú sa. Parser, reťaz aj zápis do appky (`js/inbox.js`) sú pre všetky tri varianty
**rovnaké**; mení sa len, odkiaľ appka surový mail berie. Prechod z A na B/C = nová
funkcia na stiahnutie + worker, nič iné.

| | A — Gmail API (zvolené) | B — Apps Script → worker | C — doména → worker |
|---|---|---|---|
| Otvorenie appky | občas prihlásenie Google | ticho, kľúčom k workeru | ticho, kľúčom k workeru |
| Pohyblivé časti | Gmail + prihlásenie | Gmail + skript + worker + KV | doména + Email Routing + worker + KV |
| Šifrovanie | netreba | treba (§6.3.2) | treba (§6.3.2) |
| História | v Gmaile neobmedzene | 30 dní vo workeri | 30 dní vo workeri |
| Push na telefón pri zatvorenej appke | nie | dá sa doplniť | dá sa doplniť |
| Oneskorenie mailu | sekundy | minúty (interval skriptu) | sekundy |
| Cena | 0 € | 0 € | ~10 €/rok |

**Kedy prejsť z A na B alebo C:**
- prihlasovacie okno pri otváraní začne otravovať → **B** (bez nákladov, Gmail ostáva),
- treba push upozornenie, kým je appka zavretá, alebo nezávislosť od Gmailu → **C**.

#### 6.3.1 Tok pri B a C

```
C: Tatra ──b-mail──► Cloudflare Email Routing (vlastná doména, tajná adresa) ──► email() handler
B: Tatra ──b-mail──► Gmail ──► Apps Script (časový spúšťač) ──POST /inbox/push──► worker
                                   │
          worker: kontrola odosielateľa → ID z predmetu → zašifruj surový mail
                    (verejný kľúč appky) → KV inbox (kľúč = ID)
                                   │
                finTB pri otvorení │ GET /inbox  (x-app-key)
                                   ▼
     dešifruj → _ibParse → „N nových pohybov" → kontrola reťaze → potvrdenie → _matchRule
```

- **Worker už existuje** (`fintb_worker/worker.js`, v3 = adaptér Enable Banking). KV binding
  `TOKENS`, `checkKey` (od v187 len hlavička, konštantný čas), CORS allowlist. Email Worker
  je ďalší export vedľa `fetch`. `wrangler.jsonc` v koreni repa k workeru nepatrí — worker
  sa nasadzuje cez dashboard; neistota, overiť.
- **Kľúč v KV je `ID` z predmetu** → idempotencia, aj keby mail prišiel dvakrát. Typ 6
  (uzávierka) nemá ID v predmete → kľúč z hlavičky `Message-ID`.
- **Worker je hlúpa schránka: neparsuje**, parser ostáva v appke.
- Retencia 30 dní (`expirationTtl`), po potvrdení `POST /inbox/ack` zmaže (CORS doplniť `POST`).
- C: Email Routing vyžaduje vlastnú doménu na Cloudflare (adresa `…workers.dev` maily
  neprijme), ~10 €/rok. Bezplatné domény (eu.org a pod.) — neoverené, nespoľahlivé.
- **Rotácia `APP_KEY` je pri B/C podmienka spustenia** — kľúč by chránil uložené transakcie.

#### 6.3.2 Šifrovanie pri B a C

Do KV **zapisuje worker**, appka len číta — symetrický kľúč, ktorý má iba appka, worker
nemá čím použiť. Schéma je preto **asymetrická** (WebCrypto na oboch stranách):

- appka raz vygeneruje pár ECDH P-256; **verejný kľúč** sa vloží do workera ako premenná
  (nie je tajný), **súkromný** ostáva v appke,
- worker pre každý mail: efemérny ECDH → HKDF → AES-GCM, uloží `{epk, iv, ct}`,
- appka dešifruje súkromným kľúčom.

Chráni obsah KV pri úniku `APP_KEY` alebo prístupu do Cloudflare účtu. Nechráni pred tým,
že Cloudflare vidí mail v čase doručenia. Súkromný kľúč **mimo `syncCfg`** a mimo 7 miest
perzistencie (vlastný kľúč ako `colWidths`), aby neodchádzal v zálohe — tak, ako dnes
odchádza `APP_KEY` (FUNKCIE §13).

---

## 7. Riziká a guardy

| Riziko | Dopad | Guard |
|---|---|---|
| nenotifikované poplatky a vrátky | ledger by driftoval | `bmGap` z reťaze zostatkov + návrh vinníka (5.4) |
| autorizovaná ≠ zúčtovaná suma, zúčtovací mail nechodí | nesedí suma | `bmGap` — ten istý mechanizmus |
| nedoručený mail | chýbajúca transakcia | `bmGap` — ten istý mechanizmus |
| zmena limitu kreditky | **tichá trvalá chyba** | limit sa nepoužíva na výpočet, len na kontrolu (5.3) |
| banka zmení text tela | parser prestane sedieť | typ aj ID sú v **predmete**; surový mail ostáva v Gmaile, neparsovateľné ide do „na dorovnanie", nie do koša |
| dve čísla s názvom „disponibilný zostatok", opačný význam | zámena účtu a kreditky | `bmSrc: 'acct' \| 'card'` povinne pri každom zázname |
| token `gmail.readonly` číta celú schránku | pri XSS únik pošty | samostatný Gmail len na b-maily; token sa neukladá (§6.2) |
| b-maily sa v Gmaile zmažú (pätička banky to odporúča) | chýbajú tx | Gmail nemazať; chýbajúci mail zachytí reťaz ako `bmGap` |
| Google v režime Testing / zmena podmienok pre `gmail.readonly` | prihlásenie prestane fungovať | prechod na B (§6.3) — parser a zápis sa nemenia |
| *(len B/C)* celý cashflow tečie cez Cloudflare KV | súkromie | asymetrické šifrovanie vo workeri (§6.3.2) |
| **podvrhnutý mail** — ktokoľvek, kto pozná adresu, pošle „Kredit na ucte" | falošná tx v knihe | appka prijme len `From: b-mail@tatrabanka.sk` s `dkim=pass` v `Authentication-Results` od Gmailu (overené na vzorkách); reťaz zostatkov podvrh odhalí; nič sa nezapisuje bez potvrdenia. Pri C overiť, či Email Routing hlavičku pridáva |
| worker prijímal kľúč aj v URL (`?k=`) a 401 prezrádzal dĺžku `APP_KEY` | kľúč v logoch, ľahší útok | ✅ opravené v repe (v187), do Cloudflare nasadiť pri najbližšej práci na workeri |
| výpis sa po dátume D predsa naimportuje (zvyk, audit) | **duplikáty** — výpis nemá `bmId`, `mergeTransactions` ho s mailom nespáruje | import výpisu pre Tatru/kreditku po D: riadky s dátumom ≥ D sa nepridajú, len porovnajú (režim audit) |
| tx kreditky z mailu sú `autorizovana` | v Cykle navždy „čaká na zúčtovanie" (`isSettled`, `js/dash-cards.js:161`) | §13 bod 3 |
| splátka kreditky z mailu má text bez diakritiky | `ccCycleStats` ju nespozná (hľadá `'Vaša platba'`, `js/dash-cards.js:137`) → ráta sa ako vrátka | `_ibMapTx` nastaví `isSplatka:true` priamo z typu 5 |
| repo je verejné | únik | parser nesmie obsahovať IBANy ani reálne vzorky; testy na anonymizovaných |
| *(len B/C)* kompromitovaný `APP_KEY` (otvorená úloha 7.2) | cudzí prístup k inboxu | **rotácia je podmienka spustenia B/C** — pri A sa kľúč nepoužíva |

---

## 8. Izolácia a návrat do pôvodného stavu

### 8.1 Tri úrovne izolácie

| Úroveň | Čo sa mení v appke | Čo to dá |
|---|---|---|
| **L0 — samostatná stránka** `inbox.html` | **nič** | Stránka vedľa appky načíta `js/inbox.js` (parser + reťaz), prihlási sa do b-mail Gmailu, ukáže pohyby a reťaz zostatkov. **Nič nezapisuje a nič neexportuje** — export do súboru pre import by ich poslal cez `mergeTransactions`, teda presne cez fuzzy párovanie, ktoré návrh opúšťa. Appka sa správa ako v186 (od v187 má len nevolaný parser). |
| **L1 — sekcia za flagom** | nový `js/inbox.js` + `<script>`, sekcia v modáli 🗂️ Dáta, všetko za `syncCfg.inbox.enabled` | Načítanie schránky, zoznam, kontrola reťaze, hromadné potvrdenie, zápis cez `_ibApply`. |
| **L2 — plná integrácia** | auto-pull pri otvorení, badge „N nových" | Až keď L1 mesiac beží bez prekvapenia. |

Odporúčanie: **L0 počas tieňového mesiaca**, potom L1, L2 nakoniec. L0 ostáva ako plnohodnotný
fallback, keby L1 niekedy zlyhalo.

Tieňový beh by mal trvať **aspoň jeden celý zúčtovací cyklus kreditky** — inak sa poplatky,
vrátka 50 % ani splátka v dátach vôbec neobjavia a reťaz sa na nich neotestuje.

### 8.2 Pravidlá, ktoré držia zásah oddelený

- **Jeden súbor `js/inbox.js`, namespace `_ib*`.** Celá feature je v ňom (ako `_sync*`
  v `js/bank-sync.js`); odstránenie súboru + `<script>` = čistý návrat kódu.
- **Flag `syncCfg.inbox.enabled`.** `syncCfg` (`js/store.js:73`) je už perzistovaný na
  všetkých 7 miestach, takže nový podkľúč nestojí nič. Pozor: na miestach 2, 4 a 7 sa
  robí plytký `Object.assign({url,key,iban,last}, …)`, takže `inbox` sa prenesie celý, ale
  bez predvolených podkľúčov → `js/inbox.js` číta cez vlastný getter s defaultmi.
  Flag vypnutý = kód mŕtvy, appka sa správa ako v186.
- **Analytické jadro sa nedotýka.** Žiadna zmena v `anTx`, `txMyAmount`,
  `getTxCatAmounts`, pivot ani rozpočte.
- **Golden pivot snapshot musí ostať byte-identický.** Ak sa pohne, zásah vytiekol tam,
  kam nemal — najlepší strážca izolácie, aký v projekte je.
- **Vetva `feat/inbox` pre L1.** L0 (`inbox.html`) musí byť na `main`: Google prihlásenie
  funguje len z povoleného originu `johnmarkinson33.github.io` a Client ID je v jeho
  localStorage. Stránka nič nezapisuje, appka sa jej nedotýka. Zápis do knihy (L1) pôjde
  cez vetvu.

### 8.3 Šesť nezávislých vypínačov

| # | Vypínač | Kde | Čo vráti |
|---|---|---|---|
| 1 | b-mail notifikácie | IB Tatra banky | prestanú chodiť maily |
| 2 | prístup appky ku Gmailu | Google účet → Zabezpečenie → aplikácie tretích strán | appka prestane čítať maily |
| 3 | Gmail API | Google Cloud konzola → vypnúť API | to isté pre všetky zariadenia |
| 4 | `syncCfg.inbox.enabled` | appka, jedno kliknutie | appka ako v186 |
| 5 | `_ibPurge()` | appka | **zmaže dáta** — viď 8.4 |
| 6 | `git revert` / nemergnutá vetva | repo | kód späť |

### 8.4 Návrat dát, nie len kódu

Vypnutie flagu ani revert kódu **neodstráni transakcie**, ktoré sa už zapísali do
localStorage. Preto vzor z v158 (`_syncPurge()`):

- každá tx z inboxu dostane **`ibAdded: true`**, **`bmId`** a **`bmSrc`**
- `_ibPurge()` zmaže výhradne `ibAdded:true`. Nikdy nič, čo prišlo z importu.
- `bmId` robí zápis exaktne idempotentným

⚠️ **`bmId` má byť vlastné pole, nie prepoužitý `tbId`.** `tbId` znamená „ID z Enable
Banking" a stoja na ňom `_syncApply` (`js/bank-sync.js:55`) aj `_syncFixBadIds()`
(`:165`). Pole, ktoré znamená dve veci podľa pôvodu, je presne chyba z root cause A vo v160.
`_ibApply` má vlastný dedup na `bmSrc+bmId`; `_syncApply` sa nemení.

Nové polia sa perzistujú samé — `sTx`/`dTx` (`js/xlsx-export.js:172`) sú pass-through spread.
`mergeTransactions` pri refreshi zachováva len `tbId`/`syncAdded` (`js/merge.js:345`); keďže
tx z mailu cez merge nejdú a výpis po D sa nepridáva, netreba ho meniť (overiť testom).

A dve veci okolo:

1. **Záloha pred prvým ostrým behom.** Appka export zálohy má — spraviť ho a odložiť mimo
   telefónu.
2. **Tieňový beh nezapisuje vôbec.** Pohyby sa len ukážu a porovnajú s výpisom. Kým sedí
   reťaz, nie je čo vracať.

---

## 9. Fázy

**Fáza A — quick wins, žiadna nová infra.** Nezávislé od všetkého, nič nezablokuje.

- **A1 — Web Share Target** (odložený balík 2b). Na Androide „Zdieľať → finTB" priamo zo
  stiahnutého súboru. Odpadá „otvor appku → Dáta → import".
- **A2 — mesačná kadencia + pripomienka** („posledný import pred N dňami").
- **A3 — camt.053 XML ako import formát.** Štruktúrovaný `Cdtr/Nm`, VS/SS/KS, jedno
  kódovanie, a `AcctSvcrRef` ako stabilné ID *v rámci výpisového kanála*.
  ⚠️ V novom návrhu **klesá na prioritě** — ak sa výpisy prestanú pravidelne nahrávať,
  zlepšovať ich parser má oveľa menšiu hodnotu. Spraviť, len ak A1 a A2 nestačia
  a Fáza B sa odkladá.

**Fáza B — b-mail pipeline.** Krok, ktorý ručnú prácu skutočne ruší.

1. ✅ Parser `_ibParse` + testy na syntetických vzorkách (v187). Sprísnenie `checkKey` vo workeri (pre B/C).
2. Mato: samostatný Gmail + b-maily naň + Gmail API a testovací používateľ v Cloud konzole (§6.1).
3. `_ibGmailAuth` + `_ibGmailFetch` (list + raw) + kontrola DKIM, test na zmockovanom `fetch`.
4. ✅ L0 stránka `inbox.html` (v188); prvý živý test 13. 12. 2026 sedí s aplikáciou banky.
   Tieňový beh pokračuje cez celý cyklus kreditky (poplatky, 50 % vrátka, splátka, uzávierka).
5. Kontrola reťaze + `bmGap` + návrh vinníka.
6. L1 sekcia v appke, dátum D, ostrý režim.

**Fáza D — Slsp a 365.bank.** Slsp: e-mailové notifikácie sa pre retail cez George
samoobslužne nenastavia, vybavuje sa to na pobočke alebo cez klientske centrum.
365.bank: e-mailový výpis je PDF chránené heslom, push je lepší kanál.
**Inbox navrhnúť rovno ako multi-bank** (`{bank, iban, …}`) — nezopakovať chybu workera,
ktorý drží jednu banku a všetko hádže pod „Tatra" (otvorená úloha 7.3).

*(Fáza C z v1 — oživenie PSD2 — odpadá, viď 5.6.)*

*Varianty B a C (worker + schránka + šifrovanie) — ponechané v §6.3, spustiť len ak A nestačí.*

---

## 10. Čo neodporúčam

- **Čakať na PSD3/PSR.** Provizórna dohoda 27. 11. 2025, texty do Úradného vestníka v H1
  2026, účinnosť 2027 + 21-mesačný prechod → reálne druhá polovica 2027 až 2028, kým to
  banky implementujú. Data-access parity aj súhlas na 365 dní sú potvrdené a výhľad z §3.5
  `docs/archiv/banka_psd2.md` platí — ale nie je to plán na najbližší rok.
- **Iný agregátor.** GoCardless/Nordigen free tier je pre nové registrácie zrušený, ostatní
  účtujú per-call (~0,05–0,15 €) alebo per-account. A hlavne: všetci čítajú **to isté**
  PSD2 rozhranie Tatry, takže meno obchodníka nedodá ani jeden.
- **Scraping / RPA nad IB.** Zakázané podmienkami, SCA to robí krehkým, PSD3 to uzatvára.
- **Android notification listener ako primárny kanál.** Funguje a existujú hotové
  open-source appky, ktoré forwardujú notifikácie na webhook. Ale visí na jednom telefóne,
  Android agresívne killuje listenery a pri výmene telefónu to padne. Dobrá **záloha**
  k b-mailu a plán B, ak by nebola doména — nie základ.
- **Rátať minutú sumu kreditky z limitu.** Viď 5.3.
- **Párovať b-mail s výpisom riadok po riadku.** Trikrát skúšané, trikrát chyba.

---

## 11. Rozhodovacie body

1. **Ide sa Fázou B, alebo najprv len A?** Odporúčam B — A1/A2 zlepšujú workflow, ktorý
   má B zrušiť.
2. **Úroveň izolácie na štart** — L0 (`inbox.html`, appka nedotknutá) alebo rovno L1 za
   flagom? Odporúčam L0 na tieňový cyklus; stojí to pár hodín a riziko je nulové.
3. **Dátum D** — od kedy ide ledger z mailu? Odporúčam prvý deň nasledujúceho
   zúčtovacieho cyklu kreditky, nie prvý deň mesiaca.
4. **Šifrovať inbox v KV?** Pri A nie je čo šifrovať (žiadne KV). Pri B/C áno, asymetricky (§6.3.2).
5. **A3 (camt.053)** — robiť vôbec? Odporúčam odložiť do rozhodnutia o B.
6. **Rotácia `APP_KEY`** — podmienka len pre B/C, nie pre A.
7. ✅ **Kde sa parsuje** — v appke (v187). Pôvodné zdôvodnenie: šifrovanie
   end-to-end, oprava parsera = deploy appky, test v existujúcom `tests/` (§6).
8. **Vstup do knihy** — vlastné `_ibApply` alebo `mergeTransactions`? Odporúčam **vlastné
   `_ibApply`** (dedup len `bmSrc+bmId`, žiadne fuzzy). Cena: tvar tx musí presne
   napodobniť výstup `parseAccXLS` / `parseCCcsv` (§12) — stráži to test.
9. **Prechod v deň D** — rozdiel medzi `accountBalance('tatra')` a zostatkom z prvého mailu
   (mínus jeho suma) zaúčtovať ako (a) jeden `bmGap` „prechod", alebo (b) posunúť
   `openingBalance` ako `_syncAdoptBalance` (`js/bank-sync.js:127`)? Odporúčam **(a)** —
   rozdiel ostane viditeľný a dá sa kategorizovať; (b) prepisuje históriu potichu.
10. **Výpis po D** — import Tatry/kreditky riadky s dátumom ≥ D (a) preskočí a len porovná,
    alebo (b) zablokuje celý import? Odporúčam **(a)** — import ostáva použiteľný pre obdobie
    pred D a ako audit.
11. **Uzávierka kreditky (typ 6)** — v MVP len zobraziť v inboxe, alebo uložiť (nový kľúč =
    7 miest perzistencie)? Odporúčam **len zobraziť**, uloženie až keď bude jasné, čo s ním
    appka robí okrem výpočtu poplatku.

12. ✅ **Odkiaľ appka berie maily** — rozhodnuté 13. 12. 2026: **A, Gmail API** zo samostatného
    Gmailu. B a C ostávajú ako alternatíva (§6.3).

**Otvorené otázky — už len drobnosti, žiadna neblokuje návrh:**

1. 🔵 Chodí mail pri **prevode medzi vlastnými účtami**? Kvôli párovým presunom z v134.
2. 🔵 Tvar `Popis transakcie` pri **zahraničnej platbe kartou** (`zahr nakup`?) — zatiaľ
   videné len `dom nakup`.

Vyriešené: úhrada dlžnej sumy (typ 5), mesačná uzávierka (typ 6), kredit na účte (typ 3),
platba kartou z účtu (typ 2), **sémantika troch zostatkov** (§4.3 — sú rovnaké).

**Ďalší krok:** ✅ testovacia sada a parser hotové (v187, 7 syntetických vzoriek). Ďalej
nastavenie Gmailu (§6.1, robí Mato) a `_ibGmailFetch` — Fáza B krok 3.

---

## 12. Mapovanie na kód (stav v186)

### 12.1 Čo sa nemení

`accountBalance` (`js/store.js:79`), `txBank` (`:77`), `anTx` (`js/analytics-core.js:6`),
`txMyAmount`, `getTxCatAmounts`, `txSpendParts`, pivot, rozpočet, `ccCycleStats`
(`js/dash-cards.js:136`), `mergeTransactions` (`js/merge.js:105`), celé `js/bank-sync.js`.
Golden pivot snapshot musí ostať byte-identický.

### 12.2 Čo pribúda

| Kde | Čo |
|---|---|
| `fintb_worker/worker.js` | ✅ sprísnenie `checkKey` a 401 (v187). Pre A nič ďalšie; pri B/C `email()` / `/inbox/push`, `GET /inbox`, `POST /inbox/ack`, CORS `POST` |
| `js/inbox.js` (nový, za `bank-sync.js`) | ✅ `_ibParse(raw)` (v187); ďalej `_ibGmailAuth`, `_ibGmailFetch`, `_ibDkimOk`, → `{bmSrc, bmId, typ, date, amount, balance, …}`, `_ibChain` (reťaz + `bmGap`), `_ibMapTx` (→ tvar tx), `_ibApply`, `_ibPurge`, `_renderIbSec` |
| `index.html` | `<script src="js/inbox.js">` + host sekcie v 🗂️ Dáta; `tools/bump.mjs` doplní `sw.js` CORE |
| `js/file-import.js` / `js/merge.js` | jediný zásah mimo `inbox.js`: pri importe Tatry/kreditky preskočiť riadky ≥ D, keď je inbox zapnutý (rozhod. bod 10) |
| `tests/inbox.mjs` + `tests/fixtures/bmail/*.eml` | ✅ parser na 7 syntetických vzorkách (v187); ďalej reťaz, dedup, tvar tx proti `parseAccXLS`/`parseCCcsv` |
| `inbox.html` (L0) | samostatná stránka nad `js/inbox.js`, nič nezapisuje |

### 12.3 Tvar tx z mailu

Účet (podľa `parseAccXLS`, `js/parsers.js:165`): `{date, amount, merchant, description,
info, iban, cardNo, type, source:'account'}` + `bmId, bmSrc:'acct', ibAdded:true,
bmBalance`. Bez poľa `bank` → `txBank` = `'tatra'`, ako pri importe.

Kreditka (podľa `parseCCcsv`, `js/parsers.js:36`): `{date, amount, merchant, description,
place, status, cardNo, source:'credit_card', isSettled, dateProcParsed}` + `bmId,
bmSrc:'card', ibAdded:true`.

`bmGap`: `{date, amount, merchant:'Rozdiel zostatku', source, bmGap:true, ibAdded:true}`,
kategória prázdna (nezaradené) — **nie** `excluded` ako `reconAdjust`, lebo sú to reálne
peniaze (poplatok), ktoré do spotreby patria.

Perzistencia: nové polia tx idú samé cez `sTx`/`dTx`; nový je len podkľúč
`syncCfg.inbox = {enabled, D, lastFetch}` (7 miest už `syncCfg` nesú). Gmail token sa
neukladá. Adresa b-mail účtu je nastavenie zariadenia: `localStorage` `fintb_ib_gmail`
(ako `fintb_gd_cid`), mimo zálohy a Drive (v188). Pri B/C navyše `url`, `lastAck` a súkromný kľúč mimo 7 miest (§6.3.2).

## 13. Nálezy z overenia v kóde

1. **Kreditka nie je účet.** Tx kreditky majú `source:'credit_card'` bez `bank`, `txBank`
   vráti `'tatra'` a `accountBalance` ich vylúči cez `source==='account'`. Pre návrh je to
   v poriadku (`bmSrc:'card'` → `source:'credit_card'`), ale reťaz kreditky sa nesmie
   miešať do zostatku účtu — `_ibChain` vedie dve reťaze podľa `bmSrc`.
2. **Splátka kreditky by sa rátala ako vrátka.** `ccCycleStats` (`js/dash-cards.js:137`)
   spozná splátku podľa `isSplatka` alebo textu `'Vaša platba'` s diakritikou; mail typ 5
   má `Vasa platba - dakujeme`. Oprava v `_ibMapTx`: typ 5 → `isSplatka:true`. Účtová noha
   (debet na úhradu karty) je bežný debet na účte. Rozpozná sa podľa protiúčtu: mesačná
   uzávierka (typ 6) uvádza `na ucet c: <číslo>` a debet s týmto `counterNumber` → `isSplatka:true`.
   Záloha: existujúce pravidlo v `_matchRule` (`js/categories.js:424`, vracia aj `isSplatka`).
   Parser uzávierky číslo vracia ako `payAccount`; párovanie s debetom spraví `_ibMapTx`.
3. **Autorizovaná tx kreditky nikdy nezúčtuje.** Mail neposiela zúčtovanie, Cyklus ukazuje
   `!isSettled` ako čakajúce (`js/dash-cards.js:161`) a do cyklu radí podľa
   `dateProcParsed || date` (`js/merge.js:424`). Návrh: `isSettled:true` a
   `dateProcParsed = date` — kniha z mailu nemá stav „čaká", rozdiel zúčtovania zachytí
   `bmGap`. Riziko: tx tesne pred koncom cyklu sa môže zaradiť o cyklus skôr než v banke
   (neistota, overí tieňový beh na type 6).
4. **`_syncApply` už nie je dobrý vzor na kopírovanie** — obsahuje claim ±4 dni
   (`js/bank-sync.js:68`), ktorý viedol k v160. `_ibApply` si z neho berie len kostru
   (množina ID → skip → push → sort → `saveD()`).
5. **Infraštruktúra na unit test parsera chýba.** Testy sú jsdom nad celým `index.html`.
   Parser sa dá testovať dvojako: cez existujúci jsdom harness (`tests/lib/dom.mjs`),
   alebo novým `vm.runInContext` len nad `js/inbox.js`. Odporúčam jsdom harness — žiadny
   nový vzor; `_ibParse` musí byť čistá funkcia bez DOM.
6. **Dokumentácia po v186 zastarala**, nezávisle od tohto plánu: `FUNKCIE.md` §1 vedie
   7 miest perzistencie na riadkoch `index.html:~2240…12275`; aktuálne sú
   `js/store.js:52`, `js/xlsx-export.js:224`, `js/backup.js:10/40/61`, `js/gdrive.js:109/141`.

### 13.1 Testovacie scenáre (akceptácia Fázy B)

- 6 vzoriek → očakávaný výstup parsera; všetkých 12 pascí zo §4.4 má vlastný assert.
- rovnaký mail dvakrát → jedna tx; ten istý ID na účte a karte (`bmSrc`) → dve tx.
- vypadnutý mail v strede reťaze → presne jeden `bmGap` so správnou sumou.
- maily mimo poradia → reťaz po zoradení sedí, žiadny `bmGap`.
- typ 6 → žiadna tx.
- podvrh (iný odosielateľ / nesediaci zostatok) → odmietnutý alebo `bmGap` + upozornenie.
- splátka (typ 5 + debet účtu) → `ccCycleStats` ju vedie ako splátku, `anTx` ju vylúči.
- import XLS po D s inboxom zapnutým → riadky ≥ D nepribudnú.
- `_ibPurge` → zmaže len `ibAdded:true`, importované tx nedotknuté.
- flag vypnutý → golden pivot a smoke byte-identické s v186.

---

## Zdroje

- [B-mail — transaction notifications, Tatra banka](https://www.tatrabanka.sk/en/personal/account-payments/internet-banking/b-mail/)
- [Výpis do účtovníctva (camt.053), Tatra banka](https://www.tatrabanka.sk/en/personal/account-payments/internet-banking/statement-accounting-records/)
- [SuperFaktúra — nastavenie e-mailových notifikácií v IB slovenských bánk](https://pomoc.superfaktura.sk/automaticke-parovanie-uhrad-ako-si-nastavim-email-v-internet-bankingu/)
- [Cloudflare Email Workers — dokumentácia](https://developers.cloudflare.com/email-routing/email-workers/)
- [PSD3/PSR — stav a časová os](https://crassula.io/guides/licenses/psd3-psr/)
- [Five ways to access European bank data in 2026 (ceny agregátorov)](https://dev.to/johnfrandsen/five-ways-to-access-european-bank-data-in-2026-and-what-each-actually-costs-130d)
- [Migrating off Nordigen — zrušený free tier](https://dev.to/johnfrandsen/migrating-off-nordigen-a-field-guide-for-indie-builders-2026-4o3j)
- [Push notifikácie George, Slovenská sporiteľňa](https://www.slsp.sk/sk/ludia/elektronicke-bankovnictvo/push-notifikacie)
- [NotificationWebhook — Android notification interceptor (open source)](https://github.com/kas-cor/NotificationWebhook)
