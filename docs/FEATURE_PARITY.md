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
- 🟡 Generals with traits (named pool; officer-pop origin abstracted), IG affiliation/popularity/coup flag; admirals simplified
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

## Flavor coverage (separate axis)
- Romania: 43 provinces with history notes, 33-event arc 1836–1900, journals/objectives, decisions, language notes
- Great Powers + USA/QIN/JPN: deep events/decisions/objectives (200 events total, 88 unique decisions, 62 flavor nations)
- Ian's lists covered: Europe (1848 conditional, Corn Laws, GER/ITA unification incl. Gross/Klein fork + Garibaldi, Crimean intervention, emancipation, Paris Commune, Irish Famine/Home Rule, Eastern Question), Americas (Civil War/CSA, Texas/Mexican-American War, War of Pacific, Paraguayan War, French Mexico, abolition→Brazil 1888, immigration), Asia (Opium Wars, Taiping, 1857/Crown rule, Meiji, Self-Strengthening), Africa/ME (Suez, Berlin/Scramble, Zulu/Adwa/Mahdist resistance, Boer War)
- Flavor research pass: docs/SOURCES.md bibliography, src/flavor.js tips/quotes/bios/headlines, fact-check notes
- ❌ Post-1900 flavor gated sandbox-only (13 events)

## QA
- Unit/soak tests: `npm test` (161 tests at last full run, round 2)
- Observer dry runs 1836–1900, seeded: docs/QA_OBSERVER_RUNS.md
- Browser QA: Playwright click-through, screenshots in docs/qa/
