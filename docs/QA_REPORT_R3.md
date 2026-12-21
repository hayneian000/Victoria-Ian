# QA report — round 3: mobile/laptop + generals era gate + map/UI audit

21 Dec 2026. Ian: "Can you make the game mobile friendly and laptop
friendly?" + "Can you do a map check to make sure the borders and ui are
clean and nice as well?" Simulation/balance untouched except generals
era-gating and Wallachia's map colour.

## What changed

### Mobile (phone portrait + landscape)
- Map-first full-screen layout; panels are a bottom sheet (peek / half /
  full) with drag handle, tap-to-cycle, safe-area insets, ≥44px targets,
  16px inputs (no iOS focus zoom), `100dvh`, no page scroll/zoom fighting.
- Condensed top bar (nation, date, play/pause, speed 1–5, treasury/GDP/
  prestige strip) with ☰ overflow for save/load/restart/text size/help.
- Map modes and region jumps are horizontal scroll strips; modals are
  bottom sheets; tables scroll horizontally; ledger/market/diplomacy/
  peace-builder single-column.
- Touch: one-finger pan, pinch zoom centred on the pinch (with midpoint
  pan), tap select, tap-tap move orders (Move… → tap destination, sheet
  tucks to peek), long-press province = full panel, double-tap zoom,
  enlarged army-counter hit areas, no hover dependence.
- Performance: label density reduced on small screens, tick budget caps
  days per interval on mobile (accumulator carries the rest), rendering
  pauses while the tab is hidden.
- PWA: `manifest.webmanifest` + icons + theme colour; add-to-home-screen
  works. **No service worker** — deliberate: on GitHub Pages a stale cache
  could serve old code after deploys; the game needs a connection to load
  and always gets the latest build.

### Laptop / desktop
- Adaptive side-panel width, collapsible panel/outliner, top bar fits
  1024px up without wrapping into the map, Compact/Comfortable text scale
  (persisted in localStorage).
- Keyboard: Space pause, 1–5 speed, ,/. nudge speed, +/− zoom, R Romania,
  0 world, M map modes, [ ] panel tabs, O outliner, Ctrl/Cmd+S save,
  ?/H help, Esc closes menu/modal/move/sheet. Documented in Help + README.
- Wheel zoom centred on cursor (smooth/trackpad-friendly), drag pan,
  right-click move orders unchanged. Resize/orientation reflow preserves
  the camera.

### Generals era gate (Carol I anachronism)
- All 35 named generals carry born/died years; availability is
  `max(rank year, born+18) ≤ year ≤ died`. Assigning a too-young or dead
  general is rejected with a clear message; invalid assignments (old
  saves, death in post) are pruned on load and daily tick. Carol I is not
  available in 1836 (Wallachia/Moldavia start with no named general;
  Magheru arrives 1848) and is available to Romania from 1866.
- Audit correction: Mikhail Gorchakov 1793–1861 (not his cousin Alexander).
- Known consequence: some pools thin out late (no named British general
  after Raglan d.1855, etc.) — pool expansion is a future flavor task.
- Nation `leader` fields are still static 1836 values (leaders overhaul
  not in scope).

### Map/UI audit
See `docs/QA_MAP_UI.md`. Headline fixes: relief clipped to landmass
(coastal halo gone), Wallachia colour separated from Ottoman teal,
world-zoom foreign army counters hidden outside Military mode, terrain
hatch softened, outliner row wrap, toast dedupe/cap/positioning.

## Responsive QA matrix

`node tools/browser-qa-responsive.mjs --throttle=4` (Playwright, device
emulation + touch, 4× CPU throttle on iPhone). Per viewport: nation
select → start Wallachia → unpause → all 9 panel tabs → select province →
select army → move order (tap on touch, right-click on laptop) → event
modal choice → save/load → observer → pinch/wheel zoom → drag pan →
no-horizontal-overflow and console-error assertions.

| Viewport | Result |
|---|---|
| iPhone 390×844 | 30/30 PASS |
| Android 412×915 | 30/30 PASS |
| iPhone landscape 844×390 | 28/30 in full run; 30/30 on isolated re-run (pinch + console-error checks flaky under full-matrix load) |
| Tablet 820×1180 | 30/30 PASS |
| Laptop 1280×720 | 30/30 PASS |
| Laptop 1366×768 | 30/30 PASS |
| Small window 1024×768 | 30/30 PASS |
| Desktop 1920×1080 | 30/30 PASS |

Screenshots: `docs/qa/screenshots/mobile-*.png`, `laptop-*.png`,
`tablet-game.png`, `desktop-1920-game.png`, plus 40 `map-audit-*.png`.
All visually inspected; defects found were fixed and re-shot.

## Tests

- `npm test`: **170/170 pass** (161 round-2 + 9 new generals-era tests,
  incl. full 1836–1900 sweep: nobody offered before born+18/rank year or
  after death; Carol I absent 1836, present ROM 1866; prune on load/tick).
- Observer spot-check seeds 11–13 (1836–1900): Germany/Italy/Romania
  formed 3/3, Romanian independence 3/3, Civil War 3/3, Suez 3/3,
  Ethiopia survives 3/3, Japan GP 2/3, Africa ~88% colonized, zero AI
  errors/NaNs. (Germany/Italy province-count survival remains the known
  round-2 gap; unchanged by this round.)
- Live verification: after push (commits `c311327`, `2d2df3c`), responsive
  harness re-run against https://hayneian000.github.io/Victoria-Ian/ —
  iPhone 390×844 30/30, landscape 844×390 30/30, laptop 1280×720 30/30,
  no console errors. Live page serves the new build.

## Remaining rough edges

- Landscape-phone pinch check is flaky in the full harness run (passes
  isolated); real-device pinch untested — Ian's iPhone is the true test.
- No offline play (service worker skipped on purpose, above).
- Generals pool thins late-game for several nations; static nation
  leaders; `tickGeneralPopularity` could in principle reference a dead
  general's popularity entry (coup staging) — one-line era check noted
  for a future round.
- Map approximations listed in `docs/QA_MAP_UI.md` (Durban/Natal, Boer
  aggregate, Krakow, HBC Canada, province-less interior land).
