---
description: Nezávislé review posledných zmien (nič neopravuje)
argument-hint: "[rozsah: commit, rozsah commitov alebo prázdne = neuložené zmeny + posledný commit]"
---
Rola: **Nezávislé review** podľa `AGENTS.md` → Roly, bod 3.

Rozsah: $ARGUMENTS

1. Zisti diff (`git diff`, `git show` alebo zadaný rozsah).
2. Spusti **subagenta v čerstvom kontexte**. Odovzdaj mu len rozsah diffu, odkaz na
   `AGENTS.md` (Roly, bod 3) a `docs/ARCHITECTURE.md`, **nie tvoje závery ani zámer
   autora**. Nech si dotknuté funkcie a ich volajúcich prečíta sám.
3. Nálezy over (každý musí mať súbor:riadok, dôkaz a scenár zlyhania) a nepotvrdené vyraď.
4. Prezentuj ich podľa závažnosti: Kritické · Vysoké · Stredné · Nízke, s odporúčanou opravou.
5. **Nič neopravuj**, kým to Mato neschváli.
