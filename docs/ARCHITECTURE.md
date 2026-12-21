# Victoria-Ian — architecture & interface contract

Dependency-free vanilla JS ES modules. No build step. GitHub Pages from repo root.
Pure simulation modules must run in Node (no DOM) for tests.

## Files & ownership
- `index.html`, `styles.css`, `src/main.js`, `src/ui.js` — map rendering + UI (UI workstream)
- `src/data.js` — static data: goods, buildings, techs, laws, IGs, nations, provinces, generals, unit types (data workstream, shared)
- `src/sim.js` — createGame, economy/market/pops/politics/laws/tech/construction/budget/trade, save/load, rankings (sim workstream)
- `src/military.js` — brigades, stacks, movement/pathfinding, generals, mobilization, battles, occupation, wars/peace, fleets/blockade (military workstream)
- `src/events.js` — historical events + nation flavor/objectives/decisions (events workstream)
- `src/ai.js` — AI nations (military workstream)
- `src/engine.js` — tickDay orchestration (coordinator)
- `tests/*.test.js` — Node built-in test runner (`node --test tests/`)

## State shape (plain JSON-serializable object; save/load = JSON round-trip)
```js
state = {
  version: 1, seed, rngState, day,            // day = days since 1836-01-01
  date: { y, m, d }, player: nationId,
  nations: { [id]: {
    id, name, color, capital, treasury, prestige, infamy, warExhaustion,
    taxRate, tariffRate, govSpending,        // 0..1-ish sliders
    techs: [techId], research: { id, progress } | null,
    laws: { [lawGroup]: lawId }, lawEnactment: { group, lawId, progress, support } | null,
    igs: { [igId]: { clout, approval } },
    constructionQueue: [{ province, building, progress, cost }],
    tradeRoutes: [{ good, partner, level, importing }],
    mobilized: bool, modifiers: [{ id, label, untilDay, effects }],
    objectivesDone: [id], decisionsTaken: [id], alive: bool,
    gdp, weeklyBalance, literacy, radicals, loyalists, solAvg, // cached stats
  }},
  provinces: { [id]: {
    id, name, state, owner, controller, x, y, terrain, coastal, port, fort,
    pop,                       // thousands
    professions: { farmers, laborers, craftsmen, clerks, capitalists, aristocrats, bureaucrats, soldiers, clergy, slaves },
    culture, religion, sol, radicals, loyalists, literacy,
    resources: { [goodId]: amount },          // RGO potential
    buildings: { [buildingId]: { level, pm, employment, profit } },
    occupation: 0..1,                          // siege progress by controller!=owner
  }},
  market: { [goodId]: { price, supply, demand, basePrice } },
  armies: { [id]: {
    id, nation, province, name, general: generalId|null,
    brigades: [{ type, strength /*0..3000*/, org /*0..100*/, home, reserve: bool }],
    move: { path: [provinceId...], progress } | null, // progress 0..1 to next
    inBattle: battleId | null, stance: 'normal'|'retreat'
  }},
  fleets: { [id]: { id, nation, province, ships, strength, blockading: provinceId|null } },
  wars: [{ id, attackers: [nationId], defenders: [nationId],
           goals: [{ nation, type: 'annex_state'|'humiliate'|'liberate'|'reparations', target, state }],
           score: { [nationId]: number }, startDay, battles: [] }],
  battles: { [id]: { id, province, attackerArmies: [], defenderArmies: [], day,
                     attCasualties, defCasualties, attOrg, defOrg, modifiers: [string] } },
  relations: { [`${a}|${b}`]: number },        // -200..200
  eventLog: [{ day, date, title, text, nation }],
  firedEvents: [eventId], pendingEvent: { eventId, nation } | null,
  notifications: [{ day, text, kind }],
  nextId: number,
}
```
IDs are strings. Money in £k-ish abstract units; pop in thousands. Keep numbers bounded.

## Module APIs (exact names)
### data.js
`GOODS` (id->{name, basePrice, category}), `BUILDINGS` (id->{name, inputs, outputs, jobs:{prof:perLevel}, pms:[{id,name,inputs,outputs,jobs,tech?}], constructionCost, tech?}),
`TECHS` (id->{name, category:'production'|'military'|'society', cost, prereq, effects, desc}),
`LAW_GROUPS` (id->{name, laws:[{id,name,effects,igSupport:{ig:+-}}]}),
`INTEREST_GROUPS` (id->{name}), `UNIT_TYPES` (id->{name, attack, defense, org, cost, upkeep, tech?, frontage}),
`NATIONS` (id->{name, color, capital, leader, govType, briefing, objectives:[{id,label,check}], startingLaws, igStrength, treasury, prestige, techs, taxRate...}),
`PROVINCES` (array of province defs incl. owner1836, x/y on 1000x560 map space, terrain, pop, resources, buildings, fort/port),
`GENERALS` (id->{name, nation, attack, defense, trait}), `neighborsOf(provinceId)` computed adjacency (distance + manual straits list), `PROVINCE_BY_ID`.

### sim.js
`createGame(playerId, seed=1836) -> state`, `rng(state) -> [0,1)` deterministic,
`settleWeek(state)`, `settleMonth(state)`, `queueConstruction(state, nation, province, building) -> {ok,msg}`,
`cancelConstruction(state, nation, index)`, `setProductionMethod(state, province, building, pmId)`,
`startLawEnactment(state, nation, group, lawId)`, `setResearch(state, nation, techId)`,
`setTax(state,nation,v)`, `setTariff(...)`, `setGovSpending(...)`,
`createTradeRoute(state, nation, good, partner, importing)`, `deleteTradeRoute(state,nation,index)`,
`nationStats(state, nationId) -> {pop,gdp,treasury,weeklyBalance,prestige,militaryScore,industryScore,totalScore,rank,sol,radicals,literacy,provinces}`,
`rankings(state) -> [nationStats...] sorted`, `serialize(state)`, `deserialize(json)`,
`addNotification(state, text, kind)`, `dateString(state)`, `provincesOf(state, nationId)`, `isGreatPower(state, id)`.

### military.js
`recruitBrigade(state, nation, province, type) -> {ok,msg,armyId}` (creates/joins stack in province; draws soldier pops),
`splitArmy(state, armyId, brigadeIndexes) -> newArmyId`, `mergeArmies(state, armyId, otherId)`,
`assignGeneral(state, armyId, generalId)`, `availableGenerals(state, nation)`,
`orderMove(state, armyId, destProvince) -> {ok,msg,path}` (BFS; blocked by neutral borders unless at war/access),
`mobilize(state, nation)`, `demobilize(state, nation)`,
`declareWar(state, attacker, defender, goal) -> {ok,msg,warId}`, `addWarGoal(state, warId, goal)`,
`peaceOffer(state, warId, fromNation) -> {score, terms, acceptable}`, `makePeace(state, warId, opts)`,
`tickMilitary(state)` (daily: movement, battles, occupation, attrition, reinforcement, blockade),
`militaryScore(state, nationId)`, `armiesOf(state, nationId)`, `atWar(state, a, b)`, `warBetween(state,a,b)`,
`recruitFleet(state, nation, province)`, `orderBlockade(state, fleetId, province)`.
Battle model (Vic2): front width from terrain/tech; brigades in front line by type priority; daily dice 0-9 + general + terrain/river/fort modifiers; casualties & org loss; retreat at low org; occupation ticks when unopposed in enemy province; warscore from battles + occupation + war goal control.

### events.js
`EVENTS` array {id, title, nation|'any', trigger(state)->bool, dateWindow, choices:[{label, effects(state,nation)->string}], text(state,nation), historical:bool, major:bool},
`checkEvents(state)` sets state.pendingEvent for player / auto-resolves AI, `applyEventChoice(state, choiceIndex) -> resultText`,
`NATION_FLAVOR` {nationId: {objectives, decisions:[{id,label,desc,canTake(state),take(state)}], modifier}} — decisions also exposed via `availableDecisions(state, nation)`, `takeDecision(state, nation, id)`.

### ai.js
`aiTick(state)` called weekly: construction, PMs, laws, research, taxes, recruitment, army movement in war, war declaration (opportunistic, infamy-aware), peace acceptance, mobilization in war, trade routes.

### engine.js (coordinator)
`tickDay(state)`: advance date; tickMilitary daily; settleWeek every 7d + aiTick; settleMonth every 30d; checkEvents; end-of-game flag at 1936 (`state.gameOver`, continue allowed).

## UI contract
- Nation select screen first (majors + minors, briefing, stats), then map-first game.
- SVG map: province polygons (hex-ish tiles around x/y), pan (drag) + zoom (wheel/buttons), click select province/army, right-click or "move mode" click destination for selected army; map modes political/terrain/population/industry/military; army counters, movement arrows, battle icons, occupation stripes.
- Top bar: date, pause/play, speeds 1-5, treasury, weekly balance, GDP, prestige/rank, pop, radicals; save/load/restart/help buttons.
- Left/bottom panels (tabs): Province, Economy/Market, Construction, Pops/Politics/Laws, Technology, Military, Diplomacy, Ledger. Event modal with choices. Battle panel when battle selected/ongoing. War overview + peace button. Tutorial/objectives + how-to overlay. Keyboard space/+/-/Esc.
- Every control wired to sim/military/events APIs; no dead buttons. `window.__game` exposed for QA automation (state + api handles).
- Responsive: desktop + ~800px tablet; panels collapsible.

## QA
`node --test tests/` must pass. Soak test: AI-only multi-year runs, invariants (finite numbers, bounded prices, pop>0, wars end). Browser QA via Playwright (~/workspace/browser-fix). docs/FEATURE_PARITY.md kept truthful.

## SCOPE UPDATE (Ian, supersedes breadth-first assumptions)
- Playable theatre: Europe + Ottoman/Russian borderlands (Britain, France, Prussia, Austria, Russia,
  Ottomans, Italy states, Spain, Balkans, Scandinavia, Low Countries, Switzerland, Greece, Egypt edge).
  Rest of world abstracted: off-map trade/colonial pressure, events, Great Power context. No shallow world map.
- FLAGSHIP: Romania region. 1836 fragmentation: Wallachia (WAL) + Moldavia (MOL) Ottoman-suzerain
  principalities (featured playable starts), Transylvania/Banat/Bukovina under Austria, Bessarabia under
  Russia, Dobruja under Ottomans. Dense provinces (~35) in Romanian lands: Bucharest, Iasi, Craiova,
  Galati, Braila, Ploiesti, Brasov, Sibiu, Cluj, Timisoara, Cernauti, Chisinau, Constanta, Suceava,
  Alba Iulia, Targu Mures, Oradea, Arad, Drobeta, Giurgiu, Focsani, Bacau, Pitesti, Buzau, Tulcea,
  Balti, Ismail, Resita, Deva, Bistrita, Satu Mare, etc. Carpathian passes (Predeal, Bran, Oituz,
  Turnu Rosu, Iron Gates), Prut/Siret/Danube rivers as battle/movement modifiers.
- Formable Romania (ROM) via unification arc: 1848, Crimean War/Paris Convention, Cuza double election
  1859, Cuza reforms, Carol I 1866, independence 1877-78, Kingdom 1881, oil, Balkan Wars, WWI/Greater
  Romania 1918. Suzerainty: WAL/MOL pay tribute, limited diplomacy until independence; unification
  decision/event when conditions met (control/union of WAL+MOL, prestige, relations).
- Teaching layer: every Romanian-region province has `history` note (original text, deep-dive, causes/
  consequences); event text explains; journal/objectives walk unification; culture map mode; Romanian
  terms with pronunciation + Spanish/German comparisons where natural; mark divergence from history.
- Minorities: province `cultures: {romanian, hungarian, german_saxon, szekler, jewish, roma, ukrainian,
  bulgarian, turkish, greek, serbian, polish, russian, french, italian, spanish, british, dutch...}` shares.
- QA must playtest Wallachia -> unification -> independence (automated scripted + browser).

## PARITY CLARIFICATION (Ian)
"can you still try to get to partiy elsewhere? just focus on flavor for romania and the great powers."
Systems parity (Vic3 economy/politics + Vic2 military) applies across the playable map/nations
generally — France/Prussia/Russia/Austria/Britain/Ottomans/Balkan minors get the full game, not stubs.
FLAVOR concentrates: Romania deepest, then Great Powers (GBR/FRA/PRU-GER/AUS/RUS/OTT; ITA/SPA next).
Other nations: correct starts, generic events/decisions, full systems. FEATURE_PARITY.md tracks
systems parity and flavor coverage as two separate axes.

## OBSERVER MODE + HISTORICAL DRY RUNS (Ian)
Observer mode shipped in-game: no player nation (state.player=null), all AI, pan/zoom/speed,
inspect any nation/province/army, take control mid-run, "History watch" checklist (German/Italian/
Romanian unification, Ottoman Balkan loss, GP status). Events auto-resolve in observer mode.
QA: tools/observer-runs.mjs, >=10 seeded AI-only runs 1836->1914/1936, deterministic per seed,
results in docs/QA_OBSERVER_RUNS.md. Targets (majority of runs, not 100%): German unification
~1860s-80s, Italian unification ~1860s-80s, Ottoman loss of most Balkan territory + successor
states by ~1914, Romania unified ~1850s-70s + independent by ~1880s; Austria/Russia/France/Britain
remain GPs, no world conquest, wars end, economies grow. Tune AI goals/event triggers iteratively;
outcomes emerge from objectives+conditions, player can derail; document determinism per path.

## WORLD MAP EXPANSION (Ian: Europe + Americas + Asia + Africa/ME event lists)
Graded density world map 1800x900: Romania densest, Europe/Americas medium, Asia/Africa coarser.
~320 provinces, ~60 nations incl USA/MEX/TEX/BRA/ARG/CHL/PER/BOL/PRY/URY/COL/VEN/ECU/CAN/CSA,
QIN/JPN/IND/PRI/SIA/IRN/AFG/KOR/VIE/BUR, ETH/ZUL/TRV/MOR/SOK/LBR/MAH/TPG/UNC(uncolonized).
Systems additions: slavery law+enslaved pops+abolition, mass migration, colonization of UNC
provinces with native resistance, Suez megaproject, opium/rubber/nitrate goods, SEA_LINKS army
transport, colonial attrition. Flavor: Romania deepest; GPs + USA/QIN/JPN next; specified event
chains: 1848 conditional, Corn Laws, GER/ITA unification (Bismarck/Garibaldi/Gross-vs-Klein),
Crimean intervention, Russian emancipation, Paris Commune, Irish Famine/Home Rule, Eastern
Question system; Civil War (slave/free balance, CSA), westward expansion/Texas/Mexican-American
War, War of Pacific, Paraguayan War, French Mexico/Maximilian, abolition to Brazil 1888, mass
immigration; Opium Wars/unequal treaties, Taiping, Indian Rebellion/Crown rule, Meiji,
Self-Strengthening; Suez, Berlin Conference/Scramble, Zulu/Adwa/Mahdist resistance (natives can
win), Boer War. Observer targets extended accordingly (see QA_OBSERVER_RUNS.md).
