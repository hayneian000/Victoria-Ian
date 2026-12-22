# Feature parity — Pax Industria (Victoria-Ian)

Scope ruling (Ian): first 50 years (1836–1886) deepest, game ends **1900**, late game
lighter. Graded-density world map: Romania densest (43 provinces), Europe/Americas
medium, Asia/Africa coarser — **325 provinces, 242 states, 69 nations** total, not the spec's
north-star ~700 states/~3,500 provinces. Provinces are the movement layer; states
(groupings, 193 single-province outside the dense core) carry aggregates, qualification
pools, incorporation and war goals - a scoped state layer, documented honestly below.
Two axes: **systems parity** (everywhere) vs **flavor coverage** (Romania deepest,
Great Powers + USA/Qing/Japan next, generic elsewhere).

Legend: ✅ implemented · 🟡 approximated/simplified · ❌ missing/deferred

## Spec §3 Pops/society
- ✅ Professions incl. officers, engineers, machinists, shopkeepers, peasants, slaves, soldiers
- ✅ Culture/religion shares per province, literacy, SoL, radicals/loyalists
- 🟡 Tiered SoL needs (basket model, not per-good tiers); qualifications via literacy
- ✅ Migration (SoL/jobs/law/famine push, culture retention + assimilation, tracked stats)
- 🟡 Citizenship discrimination (law effects on radicals/SoL; job restrictions partial)

## Spec §4 Economy
- ✅ Buildings (agri/resource/manufacturing/infrastructure/government/military), PMs, construction sector consuming goods, queue + capacity
- 🟡 Ownership (state/capitalist/aristocrat/co-op shares by law, state dividends; reinvestment simplified)
- ✅ 45 goods dynamic prices (spec ~50 target; late goods era-ramped), military goods are market goods, wartime demand spikes
- ✅ Market areas: 54 markets at start, per-market prices, subjects join overlord, customs unions pool, trade routes + merchant arbitrage with tariff/transport wedge, market access by port/rail/coast/incorporation, blockade cuts access (🟡 derived RGO for new goods; no regional markets inside RUS/QIN)
- ✅ Trade routes, tariffs, trade laws; 12 chartered companies with HQ, prosperity levels, dividends, PM sponsorship
- ✅ Treasury: taxes/tariffs/state buildings, wages/upkeep/construction, debt interest + limit + default penalties
- 🟡 Bureaucracy/influence/authority simplified administrative resources

## Spec §5 Politics
- ✅ 8 IGs, clout/approval, laws incl. army model/conscription/officer selection/funding, enactment over months with stall/fail
- 🟡 IG leaders/ideologies (events shift positions; no persistent leader objects); ✅ parties with platforms, elections, government/coalition constraining law support
- ✅ Political movements form from conditions (liberal/chartism/suffrage/socialist/abolitionist/separatist/reactionary), stages protest→strike→crisis→revolution risk, concede/repress/ignore, revolution secession machinery
- 🟡 Revolutions/civil wars split states/armies (CSA/Taiping/Mahdist/1848; regiment defection modeled in secession)

## Spec §6 Diplomacy
- ✅ Relations/attitudes, pacts (alliance/defensive/guarantee/trade/customs/access/protectorate/dominion/puppet/colony), power rankings GP/Major/Minor/Unrecognized
- 🟡 Interests/spheres: AI backing uses proximity/relations, no declared interest regions
- ✅ Diplomatic plays: primary goal, backers + concessions, escalation with visible mobilization, back-down concedes, else war; direct CB at full infamy (plays refund 40%)

## Spec §7 Land military (Victoria 2)
- ✅ Regiments/brigades 3,000 soldier pops from home province, recruitment goods cost + training time, casualties kill pops
- ✅ Unit types to 1900 ceiling: irregulars, infantry, guards, cavalry/hussars/cuirassiers, dragoons, artillery, engineers, machine-gun companies (1880s). ❌ tanks/aircraft/armored cars (post-1900, cut by ruling)
- ✅ Stacks moved province-to-province; adjacency derived from drawn borders (shared-border geometry + flagged passes/rivers/straits with penalties wired into movement/battles), pathfinding, sea links + blockade interdiction
- 🟡 Generals with traits (named pool of 35, era-gated both ends: nobody commands before max(rank year, birth+18) or after death year; invalid assignments pruned on load/tick, so no Carol I in 1836; officer-pop origin abstracted), IG affiliation/popularity/coup flag; admirals simplified. Pool thins late-game for some nations (no named British general after Raglan d.1855) — expansion is a future flavor task
- 🟡 Fog of war/recon: partial (composition visible; recon modifiers in battle)
- ✅ Daily province combat: front width by terrain, front/back rows, dice + modifiers, strength/org, rout/retreat, entrenchment, battle report explaining modifiers
- ✅ Supply limits, over-limit + tropical disease attrition, reinforcement from home pops/goods; 🟡 supply lines (distance/port/rail factor, no depot objects)
- ✅ Mobilization by conscription law, drains workers/output, demobilization approval cost
- ✅ Front orders Defend/Advance/Hold Line per-army toggle (automation optional)

## Spec §8 Naval
- ✅ Fleet stacks of 9 ship classes (man-o'-war, frigate, clipper/steam transport, commerce raider, ironclad, monitor, cruiser, early battleship), tech+shipyard gated, goods-basket build cost, slipway queues; ❌ dreadnoughts/submarines/carriers (post-1900 cut)
- ✅ Naval combat by class/range/armor, blockade strength by composition cutting market access/trade/warscore, transport capacity + interception, coaling range with effectiveness/attrition (🟡 no fleet travel time/admirals)

## Spec §9 War/peace
- ✅ War goals (annex/humiliate/reparations/liberate/puppet/law/treaty port/independence), warscore battles/occupation/blockade/goal, siege occupation, occupied extraction/damage
- ✅ War support by IG tolerance, capitulation at zero (AI), peace builder + white peace
- 🟡 Great Power intervention via diplomatic-play backing + AI balancing (no separate intervention mechanic)

## Spec §10 Integration (most important)
- ✅ Soldier/officer pops ↔ IGs/budget; equipment shortages penalize combat; conscription laws set mobilization; mobilization drains economy; railways speed/supply/market access; blockades cut trade; occupation damages SoL/radicals; victories/defeats move prestige/legitimacy; military spending in budget
- 🟡 Barracks PM quality link simplified

## Spec §11 Technology
- ✅ Production/Military/Society trees, military sub-lines (doctrine/weapons/artillery/naval/logistics) truncated 1900, society unlocks, tech diffusion from neighbors/partners

## Spec §12 UI
- ✅ Map layers (political/culture/terrain/population/industry/military), military screen, live battle view + report, production/construction, market with military shortage highlight, politics (IGs/laws/movements/elections), diplomatic play screen, war overview (warscore/war support by IG/peace builder), outliner with supply warnings, observer mode + History watch, region jumps, save/load
- ✅ Mobile (round 3): map-first full-screen, panels as draggable bottom sheet (peek/half/full), condensed top bar + ☰ overflow (save/load/restart/text size/help/observer), scroll-strip map modes/region jumps, ≥44px targets, safe-area insets, 16px inputs (no iOS focus zoom), modals as bottom sheets, tables horizontally scrollable, label density reduced at phone zoom, tick budget caps days/interval so top speed stays responsive
- ✅ Touch input: one-finger pan, pinch zoom centred on pinch (+ midpoint pan), tap select, tap-tap move orders, long-press province = full panel, double-tap zoom, enlarged army-counter hit areas, no hover dependence
- ✅ Laptop: adaptive side-panel width, collapsible panel/outliner, top bar fits 1024px up, Compact/Comfortable text scale (persisted), full keyboard set (Space, 1–5, ,/., +/−, R, 0, M, [ ], O, Ctrl/Cmd+S, ?, Esc), wheel zoom on cursor, right-click move, resize/orientation reflow with camera preserved
- ✅ PWA: manifest + icons + theme colour, home-screen installable. ❌ No service worker/offline: deliberate — avoids serving stale code after deploys on GitHub Pages; needs connection to load

## Flavor coverage (separate axis)
- Romania: 43 provinces with history notes, 33-event arc 1836–1900, journals/objectives, decisions, language notes
- Great Powers + USA/QIN/JPN: deep events/decisions/objectives (200 events total, 88 unique decisions, 62 flavor nations)
- Ian's lists covered: Europe (1848 conditional, Corn Laws, GER/ITA unification incl. Gross/Klein fork + Garibaldi, Crimean intervention, emancipation, Paris Commune, Irish Famine/Home Rule, Eastern Question), Americas (Civil War/CSA, Texas/Mexican-American War, War of Pacific, Paraguayan War, French Mexico, abolition→Brazil 1888, immigration), Asia (Opium Wars, Taiping, 1857/Crown rule, Meiji, Self-Strengthening), Africa/ME (Suez, Berlin/Scramble, Zulu/Adwa/Mahdist resistance, Boer War)
- Flavor research pass: docs/SOURCES.md bibliography, src/flavor.js tips/quotes/bios/headlines, fact-check notes
- ❌ Post-1900 flavor gated sandbox-only (13 events)

## QA
- Unit/soak tests: `npm test` (170 tests, round 3)
- Observer dry runs 1836–1900, seeded: docs/QA_OBSERVER_RUNS.md
- Browser QA: Playwright click-through incl. responsive matrix (tools/browser-qa-responsive.mjs), screenshots in docs/qa/screenshots/, round reports docs/QA_REPORT*.md

## Round 4 (legibility + private construction + exclaves)
- ✅ Decisions: requirement checklists with current values, costs/effects on
  cards, Available/Almost/Locked/Taken states, confirmation modals, named
  feedback; audit in docs/QA_DECISIONS.md (372 instances, 0 no-ops, 1 broken
  Montenegro claim fixed)
- ✅ Diplomatic focus (real mechanic: +2 relations/month to +100, £2k/month,
  switch setup, cap feedback) + pact acceptance % with reasons
- ✅ Investment pool: owners reinvest dividends; private investors queue
  profitable buildings autonomously (shortage/resources/labour scoring with
  shown reasoning), law-determined share of construction capacity
  (traditionalism 25% / interventionism 50% / laissez-faire 75% /
  cooperative 50%), paid from pool not treasury; gov/private queues split
- ✅ Budget breakdown + live slider previews; market-benefits summary;
  summary strips/scorecard/tooltips on every panel; advisor + onboarding
- ✅ Army orders (renamed from front orders; Vic2 stack battles unchanged,
  attacker/defender labelled with reasons)
- ✅ Map graphics polish + exclave repair (80 components reassigned;
  docs/QA_EXCLAVES.md); quiet line icons + simplified flags; compact speed
- ✅ Event pacing tiers (major/minor/flavour, calm/normal/lively setting)
- 🟡 Vic3 parity checklist vs the wiki: docs/VIC3_PARITY.md (7 implemented,
  23 partial, 5 missing, 2 out of scope of 37 systems)

## Round 5 (flags + observer/general QA + Ian playtest fixes)
- ✅ Flags: 68/68 nations era-aware historical flags (1836 audit, era changes
  e.g. Romania 1859 horizontal -> 1867 vertical, Germany 1867, USA stars);
  docs/FLAGS.md; coverage test enumerates data ids, no color-chip fallback
- ✅ Observer re-confirmation seeds 11-20 vs round-2 baseline:
  docs/QA_OBSERVER_RUNS.md (GER 9/10, ITA/ROM 10/10, Civil War 10/10,
  Japan GP 9/10, ITA survival >=8 provs 8/10; Austria GP regressed 1/10,
  Qing/Netherlands rank distortion persists; code-in-flux caveat)
- ✅ General QA: docs/QA_REPORT_R5.md; event pause state machine (restore
  prior playing/paused after decision); building IO cards + detail + good
  popup reconciling with settlement; Buildings menu tabs/capacity/subsidy;
  custom detailed pickers (zero native select); main menu + map country
  selection; generals promotion from officer pops + admirals
- ✅ Overseas warfare: embarked-only sea crossing, transport capacity,
  expedition range, interception, fleet sailing time; Qing takes London
  0/10 Opium War seeds (was: free merchant lift + direct sea links)
- ✅ Politics: change-driven radicals/loyalists, IG approval with named
  reasons summing exactly, angry powerful IGs drive movements/revolution
  risk; Politics panel leads with IG cards
- ✅ Map: blue tiered rivers + labels, alive animation (flow, march arrows,
  battle pulse, construction pins, trade arcs) with toggle; nation label
  zoom tiers fixed; culture mode (saturation=share, minority hatch);
  Ireland full UK colour; Iceland/Crimea clickable; Budapest/Habsburg and
  global states audit vs Vic2 state logic (docs/STATES_AUDIT.md), spurious
  frontier length 15,700 -> 303 map units
- 🟡 Known open: Austria GP frequency, Qing/Netherlands GDP rank distortion,
  Oceania unmodelled, Iceland/Crimea merged into Denmark/Odessa provinces,
  mobile pan fps unverified on real device, responsive harness re-run due
