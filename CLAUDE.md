# finTB — pokyny pre Claude Code

Všetky pravidlá projektu (proces, build, bezpečnosť, mapa dokumentácie) sú v `AGENTS.md`,
aby platili pre každého agenta rovnako. Tu je len to, čo je špecifické pre Claude Code.

@AGENTS.md

## Claude Code
- Príkazy procesu (`.claude/commands/`): `/analyza <téma>`, `/implementuj <plán>`,
  `/review`, `/porovnaj`. Text postupov je v `AGENTS.md` → „Proces podľa veľkosti zmeny".
- **Review spúšťaj v čerstvom kontexte**, teda cez subagenta, ktorý dostane diff a pravidlá,
  nie tvoje závery. Review v tej istej konverzácii, ktorá kód písala, nie je nezávislé.
- Rozsiahle hľadanie v `index.html` deleguj na subagenta (Explore) a nechaj si vrátiť len
  záver s číslami riadkov. Do hlavného kontextu nečítaj veľké bloky.
- Úlohu procesu (S/M/L) urči hneď na začiatku a povedz ju jednou vetou.
