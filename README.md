# finTB

Osobná appka na financie: import bankových výpisov, kategorizácia, analýza výdavkov
(pivot, trendy, spotreba vs. odložené), pohľadávky a zdieľané výdavky, voliteľné moduly
(rozpočet, ciele, pravidelné platby, dashboard).

- **Beží ako** PWA na GitHub Pages (primárne Android, desktop na analýzu).
- **Technológie:** vanilla JS bez frameworku a bez buildu, dáta v `localStorage`
  zariadenia, SheetJS z CDN, grafy na Canvase. Appka nemá backend. Záloha je do súboru
  alebo na Google Drive používateľa.

## Spustenie lokálne
```
python -m http.server 8000
```
Potom otvor `http://localhost:8000/`. Cez `file://` appka funguje tiež, ale bez
service workera.

## Testy
```
cd tests
npm install
npm test
```
Spustia sa syntax check, jsdom smoke test a golden snapshot pivotu. Podrobnosti sú v [`tests/README.md`](tests/README.md).

## Kde čo nájdeš
| | |
|---|---|
| [`AGENTS.md`](AGENTS.md) | ako sa na projekte pracuje (proces, build, bezpečnosť) — pre ľudí aj AI agentov |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | ako je appka postavená, invarianty, rozhodnutia |
| [`docs/FUNKCIE.md`](docs/FUNKCIE.md) | ako fungujú jednotlivé funkcie |
| [`docs/ROADMAP.md`](docs/ROADMAP.md) | čo je rozbehnuté a čo je ďalej |
| [`docs/CHANGELOG.md`](docs/CHANGELOG.md) | história verzií |

Nasadenie: `git push` na `main` = nová verzia na GitHub Pages.
