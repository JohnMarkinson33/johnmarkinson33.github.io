---
description: Implementácia schváleného plánu
argument-hint: <plán: cesta k súboru alebo popis>
---
Rola: **Implementácia** podľa `AGENTS.md` → Roly, bod 2, a „Build postup".

Schválený plán: $ARGUMENTS

- Implementuj **len schválený rozsah**. Nemeň architektúru, dátový model ani nesúvisiace
  časti. Ak to zmena vyžaduje, zastav sa a opýtaj sa.
- Dodržuj invarianty a rozhodnutia z `docs/ARCHITECTURE.md` §3–§6.
- Minimálny diff, edit s unikátnou kotvou, bugfix dostane regresný test.
- Spusti `node tests/syntax.mjs` a `npm test` v `tests/`.
- Výstup: čo sa zmenilo a prečo, výsledok testov doslovne, čo sa nepodarilo overiť.
- **Nevyhlasuj prácu za hotovú, ak testy neprešli alebo neboli spustené.**
- Commit a push (= deploy) len po súhlase; potom doplň `docs/CHANGELOG.md` a `docs/ROADMAP.md`.
