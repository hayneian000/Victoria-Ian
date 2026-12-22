# QA Report - Round 5 (general QA + buildings IO + event pause + design pass)

Date: 2026-12-21. Tree: `~/workspace/victoria-ian/` (local serve, headless Chromium
via Playwright + `~/workspace/browser-fix` setup). Round 4 claims treated as
guilty until verified.

## ⚠️ SIM EDITS - observer seeds may need a re-run

`src/sim.js` was edited (additive, intended behavior-preserving except the new
player-only subsidy). Coordinator: re-run observer seeds if exact comparability
matters.

1. Extracted `computeBuildingEcon(ctx)` as the single source for building IO;
   `settleWeek` now calls it and stores last-settlement actuals on `b._econ`,
   `prov._rgoValue`, and `b._profitHistory` (52 weekly total-profit values).
   Settlement formulas preserved for normal, plantation, RGO-boost
   (logging/mine), railway/port service-fee, and service buildings.
2. New exported read-only `buildingEconomics(state, provinceId, buildingId,
   opts)` preview at local prices (PM/level/employment overrides).
3. `serialize` strips `_econ`/`_profitHistory` (rebuilt after load + settle).
4. Subsidy mechanic (new, player-only; AI never sets it, observer untouched):
   `setSubsidy(state, nationId, buildingId, on)`; subsidized buildings do not
   shed employment for losses; treasury pays the weekly shortfall;
   `nation._subsidyCost` + budget line `nation._budget.subsidies`.
5. `demolishBuilding(state, provinceId, buildingId)` (level -1, delete at 0).
6. `constructionCapacity(state, nationId)` + `constructionQueueInfo(state,
   nationId)` for the Buildings header and map construction pins. Queue info
   fields: `index, province, building, private, investor, reason, progress,
   cost, progressPct, pointsPerWeek, weeksRemaining, paused`. There is no
   per-item pause mechanic, so `paused` is honestly always `false`. Raw queue
   also lives at `nation.constructionQueue`.

## Parent-flagged fixes

1. **Province Buildings clipping - FIXED, then superseded by IO redesign.**
   Before: panel `scrollWidth=409` vs `clientWidth=395` at 1280, `409` vs `330`
   at 1024; rows wrapped tall; Jobs showed `1k` (employment is a 0-1 fraction,
   was formatted as thousands); Profit showed per-level profit labelled as
   total. Now: IO flow cards (below), no clipping at 1280/1024/390 (verified
   in browser QA; one 1024 overflow found and fixed during QA - IO number
   columns now wrap instead of overlapping).
2. **Nation labels at Romania zoom - left to map-life worker** per boundary
   update. Diagnosis handed over: label records used `maxK: 6.5` (small) /
   `3.2` (large) while Romania framing is `k≈26-31`, so labels were hidden by
   zoom tier before collision layout. Verified after their work: labels
   AUSTRIA / RUSSIA / OTTOMANS / PRINCIPALITY OF WALLACHIA / MOLDAVIA / SERBIA
   visible at Romania zoom in QA measurements and screenshots
   (`r5-after-romania-laptop.png`, `r5-design-province-laptop.png`).
3. **Mobile top bar - slimmed.** 105px before. Icon-only Play, tighter
   padding, overflow menu for secondary actions, stats row readable at 390px.
   Laptop top bar 95px -> 53px at 1280 (one row, with top-strip boxes).
   44px touch targets kept on mobile controls. Honest note: mobile top still
   reads as three visual rows (nation/date, controls, stats) - slimmer, not
   single-row; map mode strips above the map remain chunky (map-life owned).

## Event pause state machine (Ian, HIGH)

Implemented exactly: playing -> event (clock held) -> decision -> playing;
paused -> event -> decision -> paused. Pure state machine in
`src/pause-state.js`, unit tests in `tests/event-pause.test.js` (both
branches, manual unpause/pause during event stands, queued events restore
only after queue empties, override during queue, no poisoning from toggles
outside modal). Browser QA verifies all three flows on laptop + iPhone,
including unpause via topbar Play while the modal stays open (day advances),
topbar showing paused truthfully.

Defects found and fixed along the way: loop blocked on `modalOpen` so manual
unpause could not run the game; Space blocked during modal; Esc/overlay click
could orphan a `pendingEvent`; help key could replace an event modal; modal
overlay covered the topbar so Play was unreachable during an event (overlay
now starts below the topbar, hint text added).

Modal audit (which modals auto-pause):
- Event modal: auto-pause + restore (above).
- Confirm dialogs and help: same auto-pause/restore rule.
- Game-over modal: terminal, pauses, never auto-resumes.
- Diplomatic play escalation / war declaration / peace offer: no dedicated
  modals exist (banner/toasts/panels). New player war auto-pauses once as a
  notification (no restore); player declare-war also pauses. Documented in
  help text.

## Building IO (province view, Build panel, Buildings menu, detail)

- Province cards: inputs (icon+name, units/wk at current level+employment,
  local unit price, total £k/wk, shortage flag at price/base >= 1.3),
  outputs, wages, revenue - inputs - wages = profit, margin, ownership split.
  Headline total profit/wk visible by default; "Last week" actuals from
  settlement snapshot, else labelled estimate.
- PM switcher previews IO/cost/profit deltas before applying (apply/cancel);
  locked PMs disabled with tech reason. Picker worker replaced the native
  select with their custom picker keeping `data-bind="pm-preview"` semantics;
  QA drives the picker.
- Build cards show level-1/next-level IO at local prices in the target
  province. Nation buildings browser merged into the Buildings menu (below).
- `tests/building-io.test.js`: settlement reconciliation across provinces/
  nations (>200 buildings, >20 nations, >10 kinds): line sums, qty x price,
  revenue - inputs - wages = profit, profit/level x level = total, snapshot
  matches settled `b.profit`, line prices equal local market prices used in
  settlement; preview helper, ownership sums, service/RGO explanations,
  save-strip, subsidy cost = sum of losses + budget line + toggle off,
  demolish, construction capacity/queue info.

## Buildings menu (Vic3-structure reference, original parchment UI)

- Header: construction capacity used/total prominent (e.g. `5.5/5.5
  construction pts/wk`), gov/private queue counts, investment pool + inflow,
  private-construction rule.
- Tabs Urban / Rural / Development / Construction. Category mapping:
  Urban = textile/steel/tool/furniture/paper/glass/arms/shipyard/food/luxury/
  chemical/cement/tannery/distillery/electrical/vehicle/oil (17);
  Rural = logging camp, mine, plantation, winery (4);
  Development = railway, port, university, barracks, construction sector (5);
  Construction = government + private queues. Total 26 building types.
- Nationwide aggregate rows: icon with total level (+under construction),
  name, profit range min-max £/wk red/green, PM tier buttons (current
  highlighted, locked disabled with tech tooltip) with nationwide IO preview
  + apply-to-all/cancel, expand (+), subsidy toggle (real mechanic, above),
  ownership button (law-derived shares explained; no fake toggle - change the
  economy law in Politics).
- Expand -> per-province rows (level, staffing, input->output totals, profit);
  tap opens building detail. Build-new cards under Urban/Rural/Development.
  Construction tab separates gov/private queues with progress, weeks left,
  cost, funding source, cancel; recently opened private projects listed.
- Screenshots: `r5-buildings-{urban,rural,development,construction,expanded}-
  {laptop,iphone}.png` (viewed: urban iPhone, detail iPhone).

## Building detail + good popup

Click/tap a building in province view or a Buildings province row:
- Header: name, "Building in <Province>, <State> · <Nation>", owner flag via
  era-aware `flagHtml` (flags worker's, untouched), level -/+ (demolish with
  confirm modal, expand queues construction), under-construction weeks,
  subsidy toggle. Auto-expand omitted: no such mechanic (private investors
  already expand autonomously) - reported, not faked.
- Tabs Information / Workforce / Modifiers. Information: weekly balance,
  rank in nation/world, average wage, employment filled/total + bar, profit
  trend sparkline (cash reserves are not modeled - trend shown instead),
  ownership shares, subsidy state, PM tiers with IO preview, process flow
  inputs -> outputs with wages, tappable input/output goods.
- Workforce: jobs by profession filled/total bars, vacancy/qualification
  note, wage level. Modifiers: market access, railway/port/coastal,
  throughput factors, congestion, occupation, subsidy; honest note that
  infrastructure usage/urbanization are not separate per-building resources.
- Good popup: local vs base vs world price (%), province
  production/consumption/balance, market sell/buy balance, produced-by
  buildings, producer rank. Price history is not tracked - omitted with an
  honest note in the popup, no fake chart.
- Back navigation preserves panel tab + scroll; mobile full sheet, laptop
  side panel. Screenshots `r5-building-detail-{laptop,iphone}.png`,
  `r5-building-detail-good-{laptop,iphone}.png`.

## Laptop top strip (Vic2-structure reference)

Clickable mini-boxes, 1-2 numbers + trend, tooltip, click opens panel; data
reuses round-4 summary stats/history, no new per-frame sim computation.
Responsive collapse (clipping fix after Ian feedback): 3 boxes at 1280
(Production, Budget, Politics), 5 at >=1400 (+Tech, Military), 8 at >=1500
(+Population, Trade, Diplomacy); none on phone (slim mobile top bar stands).
Screenshot `r5-topstrip-laptop.png`. Outliner armies show men + brigades +
org, fleets show ships (verified in screenshots; men strength added).

## Design pass (Vic3 design language, mobile-friendly)

Reference screenshots were supplied as URLs; image fetch returned no
extractable content, so the pass follows the parent's design-language brief
plus the two Vic3 screenshots Ian supplied directly (Buildings menu, building
detail). Layout/design language only - no copied assets, art, or text.

Matched/adapted:
- Dark slate/teal top bar, panel headers, and rails with gold trim; parchment
  panel bodies; gold selected highlights; red/green deltas; dense scannable
  rows; dark data-table headers; diplomacy-play side cards with teal tops.
- Laptop: left vertical panel rail (60px, dark slate, gold active tab),
  panel content beside it. Mobile: sheet tabs become a dark rail strip;
  bottom-sheet peek/half/full, 44px targets, condensed top bar unchanged.
- Tech panel is now a tiered tree: tier columns with connector arrows and
  horizontal scroll on laptop, stacked tier list on phone; current research
  progress on the node; locked nodes greyed with prereqs in tooltip.
- Market/economy, politics, diplomacy, military panels inherit the chrome
  (headers, cards, tables); their internal layouts are other workers' and
  were not rewritten. Prefixed worker CSS (pick-/gen-/menu-/sel-/ig-/
  maplife-) untouched.
- Deliberately not copied: Paradox art/icons/fonts, exact Vic3 layouts,
  country-selection screen (start-flow worker), map rendering (map-life).
- Screenshots each menu mobile+laptop: `r5-design-{province,economy,
  construction,politics,technology,diplomacy,military}-{laptop,iphone}.png`
  (viewed: province/economy/technology laptop, province iPhone). Interim
  batches ready for parent relay as they landed: design laptop set, design
  iPhone set, tech-tree laptop after Ian feedback, videos (below).

## Videos (for Ian quick feedback)

Playwright `recordVideo` works in this Chromium setup. In
`docs/qa/videos/`:
- `r5-event-laptop.webm` (15.3 MB), `r5-event-iphone.webm` (4.1 MB):
  event pops, clock held, unpause during event, decision, manual unpause stands.
- `r5-buildings-laptop.webm` (17.7 MB), `r5-buildings-iphone.webm` (5.3 MB):
  Buildings menu tabs -> expand -> building detail -> good popup -> back.
Zero console errors during recording. Laptop clips are large (1280px webm);
compress before sending if size matters.

## General QA flows (tools/browser-qa-round5.mjs)

Real-browser, local serve, laptop 1280x720 + iPhone 390x844. Documented
state manipulation: settled start via `__game.start/tick` with events
auto-resolved; scripted pendingEvent injection through the real
`checkPendingEvent` path; `power_loom` tech granted so an alternate PM is
unlocked in 1836; investment pool seeded for private construction; 1859
state setup for the confirm modal; scripted war declaration via API +
`orderMove`, then real ticking to battle and peace. Panel/tab clicks use DOM
`el.click()` (real handler) because Playwright synthetic clicks intermittently
hang in "performing click" while the clock runs / under parallel-worker CPU
saturation (load average hit 42 during the round); assertions are on state
and rendered content, not click mechanics.

Flows: new game Wallachia, onboarding/advisor, decisions locked/available/
confirm modal, diplomacy focus + relations move, budget slider preview vs
settlement, private construction appears + completes/queued, province
buildings IO, Buildings tabs/expand/subsidy/PM preview, building detail +
good popup + back, event pacing at speed 5 (modals counted over 2 game-years),
save/load round-trip, observer start, war -> battle -> peace, mobile pan FPS
sanity, zero console errors asserted.

RESULTS:
- Round-5 browser QA (`tools/browser-qa-round5.mjs`, laptop + iPhone):
  **77/78 passed, 0 console errors.** Only failure: mobile pan rAF fps = 2
  headless (synthetic drag, deviceScaleFactor 2, parallel-worker load) -
  see Open below. Event pacing at speed 5: **2 event modals in 738
  game-days** (126s real headless; tick cost dominates, see perf).
  Top bars: laptop 53px at 1280, iPhone 78px at 390 (was 95/105).
  Nation labels visible at Romania zoom; panel no clipping 1280/1024/390.
- Responsive harness (`tools/browser-qa-responsive.mjs`, all viewports):
  run timed out at 900s under parallel-worker CPU saturation before the
  last viewports; at last count 70+ PASS / 13 FAIL. Fails seen:
  nation-select visible (start-flow worker), ledger tab empty (real bug,
  fixed - see Defects), Android military tab not clickable + army move
  destination covered by sheet. Ledger fix not yet re-verified in the
  harness; coordinator should re-run responsive when the tree is quiet.
- Unit tests (`npm test`): **259/260 pass.** Baseline at round start was
  183/183; new tests include event-pause + building-io (13). The one
  failure is `save/load round-trip` in tests/sim.test.js: deserialize now
  adds `grievance: 0` to interest groups that lacked it (politics worker's
  IG rework), so re-serialize differs by 112 bytes. Not fixed here -
  politics-owned; flagged for coordinator/politics worker.
- Performance (`tools/perf-round5.mjs`, Node, quiet machine):
  early 1836 **62.5 ms/day**; 1846 observer (10y evolved) **39.2 ms/day**;
  1890 date-jumped (economy evolved to 1846, caveat) **76.2 ms/day**.
  Observer fast-forward 1836->1846 took 178.8s. Tick cost is the pacing
  bottleneck at speed 5 and likely contributes to headless pan fps.
  A true evolved-1890s bench was not run (fast-forward alone would take
  ~20 min at current tick cost) - plainly not verified.

## Defects by severity

Fixed:
- HIGH: event pause never restored prior state (Ian report) - state machine.
- HIGH: province Buildings table clipped + wrong Jobs/profit numbers.
- MED: modal overlay covered topbar Play during events.
- MED: Esc/overlay orphaned pendingEvent; help replaced event modal.
- MED: IO columns overlapped at 1024 panel width (found in QA screenshot).
- MED: top-strip boxes crowded/clipped at 1280 (Ian feedback) - fewer boxes.
- LOW: tech panel was a flat list (Ian feedback) - tiered tree.
- LOW: outliner armies lacked men strength - added.
- MED: Ledger panel crashed/empty (`rows.find` on a string) - fixed.

Open / not mine / not verified:
- Nation labels, rivers, map strips, legend size: map-life worker (labels
  verified fixed from QA side; legend flagged to them by parent).
- Politics panel internals, generals section, start flow, picker internals:
  tested through flows, not edited. Decisions UI verified working.
- Price history, cash reserves, auto-expand, per-item construction pause,
  infrastructure usage: not modeled in sim; UI says so honestly.
- Reference design screenshots at supplied URLs could not be viewed (image
  fetch has no extractable text); design pass followed the written brief.
- Mobile pan fps = 2 in headless QA (target >=20): could be headless +
  deviceScaleFactor 2 + CPU saturation, could be map animation cost
  (map-life) or tick/render cost. Not isolated; needs a quiet-machine
  re-measure and a real-device check. Do not ship-claim mobile smoothness.
- Responsive harness did not complete all viewports (timeout under load);
  Android sheet-covering-map move issue and nation-select visibility are
  other workers' areas, reported not fixed.
- npm test 1 failure (politics grievance round-trip, above).

## Files changed (this worker)

- `src/ui.js` (except FLAGS block, map-rendering section, Politics panel,
  generals section, start-flow functions), `styles.css`, `src/sim.js`
  (flagged above), `src/pause-state.js` (new),
  `tests/event-pause.test.js` (new), `tests/building-io.test.js` (new),
  `tools/browser-qa-round5.mjs` (new; `--shots=before`, `--design`,
  `--video`, `--only=` modes), `tools/perf-round5.mjs` (new),
  `docs/QA_REPORT_R5.md` (this file), screenshots `docs/qa/screenshots/r5-*.png`,
  videos `docs/qa/videos/r5-*.webm`.
- Not edited: `docs/QA_OBSERVER_RUNS.md`, `docs/FLAGS.md`, `docs/SOURCES.md`.
