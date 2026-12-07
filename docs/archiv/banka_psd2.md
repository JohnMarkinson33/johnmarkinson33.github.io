# Banková synchronizácia cez PSD2 (Enable Banking) — archív

> Pôvodne `finTB_kontext.md` §3. Kód: `SYNCHRONIZÁCIA S BANKOU` v `index.html`, `fintb_worker/worker.js`.

> **Stav: archivované, 15. 8. 2026.** Rozhodnutie zastaviť aktívne používanie — dáta
> z Enable Banking cez PSD2 sú neúplné (kartové platby bez mena obchodníka, kreditka
> nedostupná vôbec), takže sync generoval viac ručnej práce, než ušetril. `worker.js`
> ostáva v repe funkčný, len nepoužívaný — ak PSD3 (~2027) prinesie plné dáta, dá sa
> oživiť. UI sekcia 🔄 Synchronizácia v modáli Účty ostáva v kóde, len sa nepoužíva —
> **nemazať, kým sa nerozhodne inak.**

Zvyšok sekcie je zachovaný ako technická pamäť: JWT signing, PSD2 limity, dedup logika
a chybové hlášky z ladenia majú hodnotu, keby sa sync niekedy oživoval.

**Aktuálny workflow: ručné nahrávanie výpisov** (XLS/XLSX bežný účet, CSV kreditka).

## 1. Preverené cesty
- Vlastná AISP licencia (NBS, eIDAS) → nereálne.
- GoCardless/Nordigen free tier → **zrušený** pre nové registrácie.
- Tatra Premium API → sandbox funkčný, produkcia **ZAMIETNUTÁ** (len firemní klienti).
- **Enable Banking → vybraný ako víťaz, bežal v produkcii do 8/2026.**
- Scraping → nie (zakázaný, PSD3 to potvrdzuje).

## 2. Ako to fungovalo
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

## 3. Bolestivé lekcie z ladenia
- `invalid_redirect_uri` → redirect URI musí byť **presná zhoda** vrátane `https://` a `/callback`.
- `invalid_scope` pri Premium API → autorizácia je pod `/premium/{env}/auth/oauth/v2`.
- `kid is missing in JWT` → chýbajúci secret `EB_APP_ID` (JSON prázdnu hodnotu vypustí).
- `Application does not exist` → `EB_APP_ID` nesedí (pozor na `.pem` príponu / zdvojené vloženie).
- **`#` v APP_KEY** rozbije `?k=` v URL (fragment) → appka posiela kľúč hlavičkou `x-app-key`.
- Schránka opakovane **zdvojuje** kopírované hodnoty — kontrolovať dĺžky (worker index ich vypisuje).

## 4. Integrácia v appke (v156–v159)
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

## 5. ⚠️ Reálne limity Tatry cez PSD2 (overené na surových dátach)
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
