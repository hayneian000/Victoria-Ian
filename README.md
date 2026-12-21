# Pax Industria (Victoria-Ian)

A browser grand-strategy game, 1836–1900 (first 50 years deepest): **Victoria 3-style** economy and politics
(pops, market prices, buildings & production methods, construction queue, interest
groups, laws, technology) with **Victoria 2-style** warfare (individual brigades,
player-moved army stacks, generals, mobilization, province battles with front width,
occupation, war goals and warscore). No front-line automation — you move the stacks.

**Flagship campaign: Romania.** The map is the whole world at graded density
(Romania densest, Europe/Americas medium, Asia/Africa coarser; 325 provinces, 69 nations). Start as **Wallachia** or
**Moldavia** in 1836 — Ottoman-suzerain principalities under boyar rule, with
Transylvania under Austria, Bessarabia under Russia, and Dobruja under the Ottomans —
and walk the historical arc: 1848, the Crimean War, Cuza's double election and union,
independence in 1877–78, the Kingdom, and the oil boom. Province panels and events teach the history and
geography (Carpathian passes, Danube ports, Prut frontier) as you play. Systems parity applies everywhere; flavor concentrates on Romania, then the
Great Powers (incl. USA/Qing/Japan). Observer mode lets you watch AI-only history
1836–1900 and take control mid-run.

▶ **Play:** https://hayneian000.github.io/Victoria-Ian/

## How to play
- Pick a nation (Wallachia/Moldavia recommended). Space = pause, +/− = speed, Esc = close panel.
- Drag to pan, wheel to zoom. Click a province for details; click an army counter to
  select the stack, then right-click (or Move, then click) a destination province.
- Build via the province panel / Construction tab; watch market prices before building.
- Enact laws in Politics; research in Technology; recruit brigades from soldier pops in
  the province or Military tab; mobilize reserves in a big war (it hurts your economy).
- Declare war in Diplomacy with a war goal; occupy the goal, win battles, then offer peace.
- Save/Load in the top bar (localStorage).

## Architecture
Dependency-free vanilla JS ES modules, no build step (GitHub Pages serves repo root).
Pure simulation modules run in Node for tests:

| File | Role |
|---|---|
| `src/data.js` | Goods, buildings, techs, laws, nations, provinces, generals |
| `src/sim.js` | Economy/market/pops/politics/laws/tech/construction, save/load |
| `src/military.js` | Brigades, stacks, movement, battles, occupation, wars/peace, fleets |
| `src/events.js` | Historical events, nation flavor, decisions, objectives |
| `src/ai.js` | AI nations |
| `src/engine.js` | Day-tick orchestration |
| `src/main.js`, `src/ui.js` | Map rendering + UI |
| `docs/SPEC.md` | Architecture/interface contract |
| `docs/FEATURE_PARITY.md` | Honest feature-parity checklist |

## Tests
```sh
node --test tests/
```
Unit tests plus headless soak runs (AI-only multi-year simulations with invariant
checks). Browser QA is done with Playwright against the real page.

Original code, map, data, and event text. Not affiliated with Paradox Interactive.
