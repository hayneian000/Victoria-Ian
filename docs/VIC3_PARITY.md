# Victoria 3 feature parity — Pax Industria

Audit date: 2026-12-21. Source of truth for the target system list: the
Victoria 3 Wiki concept taxonomy (main page plus the "Game concepts" footer
shared by concept pages), crawled 2026-12-21:
https://vic3.paradoxwikis.com/Victoria_3_Wiki

Version note: the wiki tracks a moving game. Its main page listed patch
1.15.3 (2026-12-01) as current, while many concept pages were last verified
for 1.13. Several systems were reworked after launch — notably trade
(world market + trade centers replacing player-drawn trade routes),
companies (charters, executives, prestige goods), diplomacy (treaties,
power blocs, lobbies) and characters (national cast). This audit grades
against the wiki's current structure, and flags where Pax Industria
implements an older Vic3 model instead. All descriptions below are
paraphrased system structure; no wiki or Paradox text is reproduced.

Scope rulings applied (Ian): Vic2-style province stacks replace Vic3
fronts by design, so front warfare is **Out of scope**, not a gap. The
game ends in 1900, so post-1900 content (tanks, aircraft, dreadnoughts,
late techs/flavor) is **Out of scope**. Round 4 additions in flight are
counted as present: investment pool + autonomous private construction,
budget breakdown + slider previews, diplomatic focus, decision cards with
requirements, summary stats/tooltips, army orders rename, exclave repair,
icons/flags, onboarding advisor.

Status definitions:

- **Implemented** — the core player-facing loop exists in sim + UI + AI,
  even if numbers/scale are simplified.
- **Partial** — a recognizable version exists, but a major Vic3
  sub-mechanic is absent or the model is materially different.
- **Missing** — no mechanic; at most flavor text or a proxy.
- **Out of scope** — excluded by ruling above.

Scale context (why "Partial" is common): Pax Industria has 325 provinces /
242 states / 69 nations, 45 goods, 26 building types, 41 technologies,
10 law groups (37 laws), 8 interest groups, 12 companies, 201 events
(`src/data.js`, `src/events.js`; see `docs/FEATURE_PARITY.md`). Vic3 is
several times larger on every axis (700+ states, ~175 technologies,
~25 law groups). Parity here means system structure, not content volume.

## Summary counts

37 systems audited (the 32 requested, plus treaties, power blocs,
lobbies, front warfare and post-1900 content from the wiki taxonomy):

| Status | Count |
|---|---|
| Implemented | 7 |
| Partial | 23 |
| Missing | 5 |
| Out of scope | 2 |

Implemented: market, interest groups, political movements, diplomatic
plays, decisions, prestige/rank, budget/debt.
Missing: institutions, decrees, treaties (as articles), power blocs,
political lobbies.

## Society: pops and professions

Wiki: https://vic3.paradoxwikis.com/Pops ·
https://vic3.paradoxwikis.com/Standard_of_living

| System | Status | Evidence in Pax Industria | What parity still needs |
|---|---|---|---|
| Pops | Partial | Province aggregates: `pop`, `professions`, `cultures`, single `religion`, `sol`, `radicals`, `loyalists`, `literacy` per province (`src/sim.js` createGame/settleMonth) | Vic3 pops are units keyed by profession × culture × religion × workplace per state, with wealth, workforce/dependents split, wages, political strength, birth/death rates. None of that granularity exists; culture is shares, religion is one label per province |
| Professions | Partial | 15 professions (`PROFESSIONS` in `src/sim.js`): farmers, peasants, laborers, craftsmen, machinists, clerks, engineers, shopkeepers, capitalists, aristocrats, bureaucrats, soldiers, officers, clergy, slaves; profession migration + state qualification pools in settleWeek | No academics/servicemen-style professions, no strata/class hierarchy object, no per-profession wage or qualification requirements beyond literacy-scaled fill ratios, no pop-level job seeking/firing |
| Needs / standard of living | Partial | Tiered consumption basket (`CONSUMPTION`, staple/mid/luxury factors), SoL target from income vs basket cost, expected SoL rising with literacy/era, radicals/loyalists from the gap (settleMonth) | No buy packages by wealth level, no need categories with good substitution (heating = wood/coal/oil…), no pop wealth accumulation, no obsessions/taboos, no food-security measure. SoL is a province average, not per-pop |
| Migration | Partial | International monthly flows by SoL/wage/law/famine/distance, culture carried, Americas assimilation, `migrationStats` (`settleMigration`) | No internal state-to-state migration attraction, no mass-migration waves, no per-culture migration controls/attraction, assimilation only in the Americas and only toward the majority culture; no religious conversion |
| Discrimination | Partial | Citizenship/religion law feeds separatist movement strength (`movementConditions` in `src/politics.js`); minority share vs capital culture computed there | No acceptance levels per culture/religion, no discrimination effects on wages, job access, political strength or radicalism per pop, no cultural/religious movements, no homeland mechanics |

## Economy: buildings, goods, market, trade

Wiki: https://vic3.paradoxwikis.com/Building ·
https://vic3.paradoxwikis.com/Production_method ·
https://vic3.paradoxwikis.com/Goods ·
https://vic3.paradoxwikis.com/Market ·
https://vic3.paradoxwikis.com/Trade

| System | Status | Evidence in Pax Industria | What parity still needs |
|---|---|---|---|
| Buildings | Partial | 26 building types with levels, employment fill, profit (`BUILDINGS` in `src/data.js`, settleWeek); RGOs for farm/mine output | No urban centers, subsistence buildings, government administration, arts academies, trade centers, power plants, ranches/fisheries as buildings; no throughput/economy-of-scale, cash reserves, subsidies, downsizing, building caps from arable land/resources, urbanization, pollution or devastation |
| Production methods | Partial | 2–5 PMs per building, tech-gated, switchable per province (`setProductionMethod`) | Single PM choice per building vs Vic3 PM groups (base/secondary/automation/organization/ownership/military); no nationwide PM switching with predictive balance/employment tooltips (round 4 tooltips only partly close this), no PMs gated by laws/goods availability |
| Goods | Partial | 45 goods, dynamic prices, era ramps for late goods, military goods on-market (`GOODS`, `ERA_RAMP`) | No local goods (services, transportation, electricity), no groceries/fruit/lead/hardwood/fertilizer/gold as distinct goods, no prestige goods, no good categories driving consumption-tax cost, price band is 0.25×–4× base vs Vic3's tighter band |
| Market | Implemented | 54 market areas at start, per-market prices, subjects/customs unions pool into leader, market access, blockade cuts access/trade (`ensureMarkets`, `marketPrice`, settleWeek) | Buy/sell orders are implicit in price formation rather than explicit; no regional markets inside very large states (Russia/Qing); local-goods pricing absent (see Goods) |
| Trade | Partial | Player trade routes between markets with transport+tariff wedge, implicit merchant arbitrage, tariffs, trade laws (`createTradeRoute`, settleWeek) | This is the pre-1.9 Vic3 model. Current Vic3: world market, autonomous trade centers, trade capacity/advantage, per-good tariffs and subventions, embargoes, transit rights, convoy/merchant-marine capacity. Pax has one tariff rate, no subventions/embargoes, no shipping capacity constraint |
| Construction | Partial | Construction sectors, queue, capacity split gov/private by economic law (round 4), construction goods demand (`queueConstruction`, settleWeek) | Cost is paid largely upfront from treasury/pool instead of weekly construction-goods + wages; no max weekly progress per building, no construction efficiency per state, no pause/reorder of queue, no unique buildings/canals as construction (Suez/Panama are megaproject timers) |
| Investment pool / ownership | Partial | Round 4: dividends feed pool by economic law, autonomous private construction scored by shortage/profit/resources (`privateConstructionRules`, `investorScore`, `tickPrivateConstruction`); ownership shares by law (`ownershipShares`) | Ownership is a national share split, not per-building-level owners; no ownership buildings (manor houses/financial districts), no privatization/nationalization actions, no foreign investment or regional HQs, no dividend income to specific owner pops |
| Companies | Partial | 12 historical chartered companies with HQ, prosperity, dividends, throughput/PM sponsorship (`COMPANIES`, `src/politics.js` settleCompanies, `charterCompany`) | No generic/basic companies, no company slots unlocked by society tech, no charters (industry/trade/colonization/investment/monopoly), no executives, no prestige-good unlock, no company-owned building levels or foreign expansion. Cap is a flat 3 |

## Government: capacities, laws, institutions, decrees

Wiki: https://vic3.paradoxwikis.com/Capacity ·
https://vic3.paradoxwikis.com/Laws ·
https://vic3.paradoxwikis.com/Institutions ·
https://vic3.paradoxwikis.com/Decrees ·
https://vic3.paradoxwikis.com/Treasury

| System | Status | Evidence in Pax Industria | What parity still needs |
|---|---|---|---|
| Bureaucracy / influence / authority | Partial | Three capacities computed monthly (`settlePoliticsMonthly` in `src/politics.js`, `adminResources`); bureaucracy deficit leaks tax revenue, authority/bureaucracy speed law enactment | Capacities are derived balances, not spent/maintained resources: no institution upkeep, no authority spent on decrees/consumption taxes/bolster-suppress, no influence upkeep for pacts/subjects/interests, no tax waste from deficit beyond a corruption leak, no rivalries feeding influence |
| Laws | Partial | 10 groups / 37 laws with IG support and effects, enactment over months with stall/fail/cooldown (`LAW_GROUPS`, `startLawEnactment`, settleMonth) | Missing whole Vic3 groups: taxation, bureaucracy, colonization, policing, health system, welfare, women's rights, children's rights, free speech, land reform (folded into labor), church-and-state vs citizenship (merged here), army vs navy model, internal security, labor associations. No enactment negotiation/amendments/promises, no law prerequisites beyond IG support |
| Institutions | Missing | Education law + gov-spending slider act as proxies; literacy/research effects in settleMonth | No institution objects with investment levels paid in bureaucracy (education, law enforcement, health, welfare, colonial affairs, home affairs). This is the largest single missing government system |
| Decrees | Missing | "Decree" appears only in event/flavor text | No per-state decrees costing authority (road maintenance, encourage industry, greener grass, promote social mobility/national values, violent suppression, emergency relief…) |
| Taxation | Partial | One tax-rate slider + tariff slider, tax efficiency from bureaucracy/literacy/laws, round 4 slider previews (`setTax`, `projectBudget`) | No taxation law types (land/per-capita/proportional/graduated), no consumption taxes per good, no per-state tax capacity, no government/military wage levels, no minting |
| Budget / debt | Implemented | Weekly budget breakdown (tax, tariffs, dividends, trade, gov cost, upkeep, tribute, interest), debt limit, default restructuring with penalties, round 4 breakdown + previews (settleWeek, `projectBudget`) | No gold-reserve vs debt distinction, no subsidies, interest is a flat rate (not rank/recognition-based), no bankruptcy choice vs forced restructuring |

## Politics: interest groups, movements, elections, characters

Wiki: https://vic3.paradoxwikis.com/Interest_group ·
https://vic3.paradoxwikis.com/Political_movement ·
https://vic3.paradoxwikis.com/Elections ·
https://vic3.paradoxwikis.com/Political_party ·
https://vic3.paradoxwikis.com/Characters ·
https://vic3.paradoxwikis.com/Lobby

| System | Status | Evidence in Pax Industria | What parity still needs |
|---|---|---|---|
| Interest groups | Implemented | 8 IGs, clout drifting from profession shares, approval from law fit/SoL/tax, government/opposition via parties, war support by IG (settleMonth, `src/politics.js`, `igWarSupport`) | No IG leaders or leader ideologies, no IG traits/ideology stances per law beyond support numbers, no marginalized/powerful states, no bolster/suppress, no IGs in government chosen directly (party-mediated only) |
| Political movements | Implemented | 7 movement types formed from conditions, strength stages protest→strike→crisis→revolution, concede/repress/ignore, revolution secession (`movementTargets`, `respondToMovement`, `resolveRevolutions`) | No cultural/religious/secessionist-by-culture movements (separatism is generic), no agitators attached to movements, no activism/supporter-pop accounting |
| Elections / parties | Partial | 4 party templates with platforms, franchise-weighted support, 4-year elections, coalition under 42%, legitimacy, platform law support (`computeParties`, `holdElection`) | Parties are fixed templates, not dynamically formed IG alliances; no vote clout flowing back to IGs, no election events/campaign, no party types beyond the four, government formation is automatic (no player choice of coalition) |
| Characters | Partial | 35 named generals, era-gated, traits/popularity/coup flag (`GENERALS`, `availableGenerals`, `tickGeneralPopularity`); rulers exist in flavor/event text | No character objects for ruler/heir, IG leaders/politicians, agitators, company executives, admirals, magnates; no traits/ideology/popularity/prominence system, no character interactions (exile, invite, grant command), no succession |
| Political lobbies | Missing | — | No pro/anti-country or loyalist/independence lobbies, no appeasement, no fund-lobbies action |

## Diplomacy and expansion

Wiki: https://vic3.paradoxwikis.com/Diplomacy ·
https://vic3.paradoxwikis.com/Diplomatic_play ·
https://vic3.paradoxwikis.com/Subject ·
https://vic3.paradoxwikis.com/Colonization ·
https://vic3.paradoxwikis.com/Treaty ·
https://vic3.paradoxwikis.com/Power_bloc ·
https://vic3.paradoxwikis.com/Ranks

| System | Status | Evidence in Pax Industria | What parity still needs |
|---|---|---|---|
| Diplomacy | Partial | Relations, attitudes, 10 pact types, acceptance preview, round 4 diplomatic focus (`src/diplomacy.js`: `pactAcceptance`, `proposePact`, `tickDiplomaticFocus`) | No declared interests / strategic regions gating interaction, no rivalries, obligations, bankrolling, embargoes, improve/harm-relations as ongoing actions (focus is a one-target simplification), no diplomatic catalysts/strategic desires in AI |
| Diplomatic plays | Implemented | Primary goal, backers with concession goals, escalation with mobilization, back-down concedes, infamy discount vs direct CB (`startPlay`, `backPlay`, `backDown`, `tickPlays`) | Fewer goal types than Vic3 (no transfer subject, annex subject, cut down to size, ban slavery, protect minorities as play goals); no opening-moves/maneuvering phase structure |
| Subjects | Partial | Protectorate/dominion/puppet/colony pacts, tribute, subject joins overlord market, subjects fight in overlord wars (`SUBJECT_PACTS`, `overlordOf`, settleWeek tribute) | No autonomy levels or liberty desire, no overlord/subject actions (annex, increase/decrease autonomy, regime change, debt takeover), no subject payments/influence upkeep detail, independence is event/war-driven rather than a standing pressure |
| Colonization | Partial | Uncolonized (UNC) provinces, colonial capacity, cost/time by resistance/interior/era, resistance events (`queueColonization`, `settleColonization`) | No decentralized nations as actors, no colonization laws/institution, no tension → native-uprising plays, no competing colonies/split states, no colonial-state status or colonial migration attraction; target is whole provinces, not province-by-province growth within a state |
| Treaties | Missing | Pacts are single-type agreements (counted under Diplomacy) | No multi-article treaties with duration, negotiation, goods transfer, tariff/transit/monopoly articles, or enforce-treaty war goal |
| Power blocs | Missing | Customs unions pool markets (`joinCustomsUnion`) but are not blocs | No power blocs with identity, principles, cohesion, leverage, bloc subjects/members, or bloc-level diplomacy |
| Prestige / rank | Implemented | Prestige drifts to GDP/industry/military/tech weight, rankings, Great/Major/Minor/Unrecognized tiers, recognition effects (`rankings`, `powerRank`, settleMonth) | No prestige from goods-production leadership or prestige goods, no rank-based influence/interests, recognition is a score threshold rather than a diplomatic status with tiers of rights |

## Technology, journal, decisions, states

Wiki: https://vic3.paradoxwikis.com/Technology ·
https://vic3.paradoxwikis.com/Journal ·
https://vic3.paradoxwikis.com/Decisions ·
https://vic3.paradoxwikis.com/State ·
https://vic3.paradoxwikis.com/Infrastructure

| System | Status | Evidence in Pax Industria | What parity still needs |
|---|---|---|---|
| Technology | Partial | 41 techs in production/military/society trees, prerequisites, university+literacy research, diffusion bonus from neighbors/partners (`TECHS`, settleMonth research, `diffusionBonus`) | ~175 techs in Vic3 vs 41 here; one active research total vs one per tree plus passive spread of a separate tech per tree; no innovation cap/overflow-to-spread, no era structure, many unlocks (laws, PMs, institutions, decrees) have nothing to unlock into |
| Journal entries | Partial | Nation objectives with completion prestige, 201 scripted events, journal panel in UI (`objectivesHtml` in `src/ui.js`, `checkEvents` in `src/events.js`) | No journal-entry objects: no activation conditions, progress bars, timeouts/failure states, monthly pulses, entry-granted decisions/modifiers, or global entries. Objectives are a checklist; events are one-shot popups |
| Decisions | Implemented | Decision cards with requirements checklist, costs/effects preview, confirm step (round 4) (`availableDecisions`, `decisionRequirements`, `takeDecisionResult` in `src/events.js`) | Decisions are mostly nation-flavor one-offs; few generic/systemic decisions (canals/expeditions exist as megaprojects/events), no decision categories tied to journal entries |
| States / infrastructure / market access | Partial | 242 states over 325 provinces, state aggregates, incorporation % cutting market access/fiscal reach, access from coast/port/rail/blockade (`stateStats`, `incorporationCap`, settleWeek) | Infrastructure is a market-access input, not supply-vs-usage per state; no state traits, arable-land/resource caps and discovery, urbanization, devastation, split-state handling beyond aggregates, incorporated/unincorporated as a binary with bureaucracy cost (here a continuous %) |

## Out of scope by ruling

| System | Status | Note |
|---|---|---|
| Vic3 front warfare (formations, fronts, mobilization options, naval missions) | Out of scope | Replaced by Vic2 province stacks, daily province combat, army orders (round 4 rename). Wiki: https://vic3.paradoxwikis.com/Warfare |
| Post-1900 content (era-5 techs, tanks/aircraft, dreadnoughts/submarines, 1901–1936 flavor) | Out of scope | Game ends 1900; 13 post-1900 events are sandbox-gated flavor only |

## Ranked round-5 gap list

Effort: S = days, M = one workstream round, L = multi-round.
Impact: effect on Vic3-like play, not just checklist completeness.

| # | Gap | Effort | Impact | Why / sketch |
|---|---|---|---|---|
| 1 | Institutions + decrees + spendable capacities | M | High | Closes 2 Missing + upgrades capacities/taxation. Institution levels (education, law enforcement, health, welfare, colonial affairs) paid in bureaucracy; decrees paid in authority per state. Gives the three capacities a reason to exist and makes laws bite gradually instead of binary |
| 2 | Law-group expansion | M | High | Add taxation, church/citizenship split, land reform, policing, health, welfare, women's/children's rights, free speech, colonization, bureaucracy, army/navy split. Mostly data + effect keys + IG support; pairs with #1 (laws unlock institutions) and unblocks discrimination/taxation parity |
| 3 | Characters: ruler + IG leaders + agitators | M–L | High | Reuse the generals pattern (named pool, traits, popularity). Leader ideology shifting law support is the missing politics engine; agitators attach to existing movements; ruler traits feed authority/legitimacy. Executives can wait for companies work |
| 4 | Discrimination/acceptance + conversion | M | High | Acceptance per culture/religion from citizenship + church laws, affecting wages, radicals, movement strength, migration; assimilation/conversion everywhere (not just Americas), cultural movements. Makes multi-ethnic empires (Ottomans, Austria, Russia, Romania's minorities) play differently |
| 5 | Journal entries proper | M | High | Convert objectives + key event chains into entries with activation, progress, timeout, success/failure. Biggest narrative-structure gain; decisions already exist to hang off entries |
| 6 | Needs substitution + local goods | L | High | Buy-package tiers with need categories and substitution, plus services/transportation/electricity as local goods with urban-center/railway/power-plant buildings. Deep economy change; do after #1–#2 so institutions/decrees can modify it |
| 7 | Trade decision: modernize or commit | L | Medium–High | Either adopt world market + trade centers (current Vic3) or keep routes and add per-good tariffs, subventions, embargoes, shipping capacity. Needs an explicit Ian ruling; half-measures waste effort. Cheaper path: keep routes, add the missing levers |
| 8 | Ownership depth + companies | L | Medium | Per-level owners, privatize/nationalize, foreign investment; generic companies, tech-gated slots, charters, prestige goods. Round 4 pool is the foundation; this is the superstructure |
| 9 | Diplomacy depth: interests, rivalries, subject autonomy | M | Medium | Declared interests gating plays/pacts, rivalries feeding influence, liberty desire + overlord actions (annex/autonomy). Treaty articles and power blocs are L and can wait |
| 10 | Technology depth | M | Medium | 41 → ~90 era-gated techs to 1900, one research per tree + passive spread, innovation cap. Mostly data once #1/#2 create things for techs to unlock |
| 11 | State depth: infrastructure usage, traits, caps | M | Medium | Infrastructure supply vs usage, state traits, arable/resource caps + discovery, urbanization, devastation/pollution/harvest conditions as state modifiers |
| 12 | Internal migration + mass migration | S–M | Medium | State-to-state attraction flows and culture-based mass-migration waves on top of existing international migration |
| 13 | Power blocs + lobbies | L | Low–Medium | Real Vic3 systems, but late-game/diplomatic flavor at Pax scale; customs unions + focus cover the early game. Defer until #9 lands |

Deliberately not ranked: front warfare and post-1900 content (out of
scope), content volume for its own sake (more events/decisions/companies
without the systems above), and map density (325 provinces is a scope
ruling, tracked in `docs/FEATURE_PARITY.md`).
