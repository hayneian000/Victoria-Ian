# Pax Industria (Victoria-Ian)

A browser grand-strategy game, 1836–1900 (first 50 years deepest): **Victoria 3-style** economy and politics
(pops, market prices, buildings & production methods, construction queue, interest
groups, laws, technology) with **Victoria 2-style** warfare (individual brigades,
player-moved army stacks, generals, mobilization, province battles with front width,
occupation, war goals and warscore). No front-line automation — you move the stacks.

**Flagship campaign: Romania.** The map is the whole world at graded density
(Romania densest, Europe/Americas medium, Asia/Africa coarser; 325 provinces, 242 states, 69 nations, 45 goods, per-market prices). Start as **Wallachia** or
**Moldavia** in 1836 — Ottoman-suzerain principalities under boyar rule, with
Transylvania under Austria, Bessarabia under Russia, and Dobruja under the Ottomans —
and walk the historical arc: 1848, the Crimean War, Cuza's double election and union,
independence in 1877–78, the Kingdom, and the oil boom. Province panels and events teach the history and
geography (Carpathian passes, Danube ports, Prut frontier) as you play. Systems parity applies everywhere; flavor concentrates on Romania, then the
Great Powers (incl. USA/Qing/Japan). Observer mode lets you watch AI-only history
1836–1900 and take control mid-run.

▶ **Play:** https://hayneian000.github.io/Victoria-Ian/

## How to play
- Pick a nation (Wallachia/Moldavia recommended).
- **Phone/tablet:** one finger pans, pinch zooms, double-tap zooms in, tap a province
  or army to select it, long-press a province for its full panel. March with
  select army → **Move…** → tap destination. Panels live in a bottom sheet
  (tap a tab, or drag/tap the handle: peek / half / full); the outliner
  (armies, fleets, battles, warnings) is a Panels tab on phones, not a
  floating card. Toasts sit above the sheet and dismiss on tap. Save, load, restart,
  text size and help are under the **☰** top-bar menu. Add to home screen from
  the browser menu for an app-like launch (manifest + icons included; no service
  worker, so it needs a connection to load and always gets the latest deploy).
- **Laptop/desktop:** drag to pan, wheel zooms on the cursor, click a province for
  details; click an army counter to select the stack, then right-click (or Move,
  then click) a destination province. Keys: **Space** pause, **1–5** speed
  (**,**/**.** nudge), **+/−** zoom, **R** Romania, **0** world, **M** map modes,
  **[**/**]** panel tabs, **O** outliner, **Ctrl/Cmd+S** save, **?** help,
  **Esc** close/cancel. Text size (Compact/Comfortable) is in the top bar.
- Build via the province panel / Construction tab; watch market prices before building.
  Buildings sit in a province. Capitalists/aristocrats also build on their own:
  owners reinvest dividends into an **investment pool** and queue profitable
  projects (private queue in Build, pool summary in Economy). Your economic
  law sets their share of construction capacity.
- **Decisions** (Politics tab) show requirements with current values, cost and
  effects before you commit; locked cards are greyed with the missing piece
  named. **Diplomatic focus** (Diplomacy) courts one nation at a time,
  +2 relations/month — court Moldavia first as Wallachia to advance Unite.
- Every panel opens with summary stats; hover (laptop) or tap (phone) any
  number for a tooltip. Economy shows the full weekly budget, and dragging
  tax/tariff/spending sliders previews revenue and balance before you commit.
- Event frequency (calm/normal/lively) is in the ☰ menu; major historical
  events always interrupt, flavour goes to the journal on calm/normal.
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
| `src/ai.js` | AI nations (seeded personalities) |
| `src/politics.js` | Movements from conditions, parties/elections, companies |
| `src/diplomacy.js` | Diplomatic plays, pacts, subjects, war support |
| `src/flavor.js` | Tips, quotes, leader bios, headlines |
| `src/engine.js` | Day-tick orchestration |
| `src/main.js`, `src/ui.js` | Map rendering + UI |
| `src/mapgeo.js`, `src/relief.webp` | Generated real-geography map geometry + relief base (see `tools/build-mapgeo.mjs`) |
| `docs/SPEC.md` | Architecture/interface contract |
| `docs/FEATURE_PARITY.md` | Honest feature-parity checklist |

## Tests
```sh
node --test tests/
```
Unit tests plus headless soak runs (AI-only multi-year simulations with invariant
checks). Browser QA is done with Playwright against the real page.

## Map data credits

Real-geography atlas map (no tiles): Natural Earth coastlines, lakes,
rivers, admin-1 boundaries and HYP_50M_SR shaded relief (public domain,
naturalearthdata.com); Romanian-theatre province building blocks from
geoBoundaries gbOpen (Romania counties CC BY 4.0 / World Bank; Moldova
districts CC BY 3.0 IGO / UNHCR-OCHA; Ukraine raions and Bulgaria
municipalities public domain as reported; Serbia municipalities
© OpenStreetMap contributors, ODbL 1.0). Full citations, licences and
the 1836 frontier check are in `docs/SOURCES.md`; geometry is generated
by `tools/build-mapgeo.mjs` into `src/mapgeo.js` + `src/relief.webp`.

Original code, data, and event text. Not affiliated with Paradox Interactive.
