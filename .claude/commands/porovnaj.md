---
description: Porovnanie správania pred a po väčšej zmene
argument-hint: "[základ porovnania: commit alebo verzia, prázdne = predchádzajúci deploy]"
---
Rola: **Porovnanie pred/po** podľa `AGENTS.md` → Roly, bod 4.

Základ: $ARGUMENTS

- Porovnaj správanie appky pred zmenou a po nej.
- Identifikuj všetky potenciálne regresie, zmeny výstupov (čísla v pivote, Analýze,
  exportoch), dátových formátov (localStorage, záloha, Drive) a vedľajšie efekty.
- Spusti testy na oboch verziách (`FINTB_APP` v `tests/lib/dom.mjs` vie pustiť testy
  proti staršiemu súboru) a porovnaj výsledky.
- Výstup: tabuľka zmien (zámerná / nezámerná), výsledky testov doslovne a zoznam všetkého,
  čo sa **nepodarilo overiť** (napr. Android, offline, Drive sync).
