---
description: Analýza a návrh pred väčšou zmenou (nemení kód)
argument-hint: <funkcionalita alebo zmena>
---
Rola: **Analýza / návrh** podľa `AGENTS.md` → „Proces podľa veľkosti zmeny" → Roly, bod 1.

Téma: $ARGUMENTS

- Zatiaľ **nemeň kód**.
- Najprv urči úroveň zmeny (S/M/L) a povedz ju jednou vetou.
- Čítaj len potrebné bloky (`grep -n` → `sed -n`), mapa sekcií je v `docs/ARCHITECTURE.md` §2.
  Rozsiahle hľadanie deleguj na subagenta.
- Nevymýšľaj existujúce funkcie ani štruktúru. Čo nevieš overiť, označ ako neistotu.
- Výstup: súčasný stav (`index.html:riadok`), dotknuté funkcie, invarianty a miesta
  perzistencie, návrh s rozhodovacími bodmi a odporúčaním, riziká, testovacie scenáre,
  neistoty.
- Pri úrovni L zapíš plán do `docs/plans/<tema>.md` a počkaj na „poďme".
