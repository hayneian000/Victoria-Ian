# QA Report R2 — Pax Industria (independent QA, Dec 21 2026)

Scope: round-2 verification from scratch, builders' claims not trusted. Only
this file and `docs/qa/screenshots/` were written; no `src/`/`tests/` edits, no
push. Commit under test per coordinator: 4f8c713 (this workspace copy is not a
git checkout, so the hash itself could not be re-verified locally; live Pages
behaviour matched local exactly, see §3). Note: an observer batch (seeds
11–15) was running during the test suite (load avg ~14 on 1.5 CPUs), inflating
wall times; the VM also restarted once mid-QA, wiping `/tmp` scratch (spot-check
results already captured; campaign script rewritten and rerun).

## Verdict up front

Round 2 fixed the round-1 headline defects: the Romania arc no longer
collapses in 1848 (unification May 1856, still Ottoman tributary; independence
1866 by decision), the treasury snowball is gone (if anything it overshot —
see Major 2), AI neighbours now grow (OTT 17→33, RUS 21→45, AUS 18→46
brigades), markets/movements/naval/state layer all work as claimed in spot
checks, and the map colours/enclaves are fixed. The remaining big problem is
the same shape as R1's, inverted: **in 54 years the player fought zero wars
and zero battles** — nobody ever threatens Romania, independence and the 1877
claims have no teeth, and movements pile up to strength 63 without ever
forcing a crisis. No blockers; game is stable, deterministic local-vs-live,
zero console errors.

## 1. Test suite

`node --test tests/*.test.js` — **143 tests, 143 pass, 0 fail** (307s wall
under observer-batch contention; slowest: AI soak 5y observer 154s, 20y market
soak 127s, migration 20y 58s). Coordinator's 143/143 confirmed independently.

Headline counts independently verified in Node (fresh `createGame`):
**325 provinces, 61 nations (59 alive), 45 goods, 41 techs, 9 ship classes,
12 companies, 242 states, 54 markets, 740 undirected adjacency edges, 62
flagged links (14 pass / 26 river / 13 strait / 9 sea)**.

Perf (uncontended, after restart): createGame+initArmies 62ms; **~4.9s per
game-year** headless Node (~13ms/day); 54-year campaign 239s. Playable, but an
observer run to 1900 is ~5 minutes of pure ticking; the `ensure()` fix claim
itself can't be re-verified without the old code, only the absolute number.

## 2. Scripted Wallachia campaign (seed 1836, Node, 1836→1890)

Policy: choice-0 events (58 resolved), sensible research/law/build priorities,
decisions when available (claims from 1877), recruit when treasury > £600k,
mobilize + front-order advance in war. Two policy flaws of mine, flagged so
the numbers aren't misread: my tech order put `sanitation` before its prereq
`industrial_chemistry`, so `setResearch` was rejected monthly and research
stalled at 13 techs from 1859 (game correctly reports "Requires Industrial
Chemistry" — a UI player would not do this); and my £600k recruit buffer was
never met pre-unification, so brigades sat at 3 until 1856. `aiErrors` null,
no policy errors, no crashes in 54 years.

**Arc: unification 2 May 1856** (first month the Paris-Convention window
opened; prestige 59), **ROM remained Ottoman suzerain and in the Ottoman
market**. Foreign prince 1862 (correctly gated). **Independence 2 May 1866**
via `declare_independence` decision (£250k, prestige ≥45, year ≥1860; the
Ottoman war-reaction roll — 55% pre-1870 in code — came up no-war). No
independence war, no Berlin-style recognition fight; Berlin Congress 1878 and
Kingdom 1881 events still fired on schedule afterwards.

| Jan | Nation | Treasury £k | Weekly | Pop k | GDP | Brig | Prestige (rank) | SoL | Rad | Lit | Provs | Suzerain | Market |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1836 | WAL | 380 | 0.0 | 3,120 | 2,039 | 3 | 16 (#51) | 14.0 | 5 | 20% | 13 | OTT | OTT |
| 1846 | WAL | 346 | +7.5 | 3,384 | 4,325 | 3 | 25 (#36) | 17.4 | 9 | 25% | 13 | OTT | OTT |
| 1856 | WAL | 44 | +4.7 | 3,657 | 3,290 | 3 | 27 (#34) | 16.4 | 7 | 29% | 13 | OTT | OTT |
| 1858 | ROM | 22 | +1.9 | 6,606 | 5,903 | 7 | 45 (#23) | 16.5 | 3 | 32% | 24 | OTT | OTT |
| 1866 | ROM | 182 | +5.6 | 7,046 | 5,992 | 7 | 37 (#22) | 16.8 | 3 | 36% | 24 | OTT→none May | OTT→ROM |
| 1876 | ROM | 213 | +10.0 | 8,041 | 6,574 | 7 | 64 (#18) | 16.3 | 5 | 40% | 26 | none | ROM |
| 1886 | ROM | −105 | +10.1 | 8,390 | 7,275 | 10 | 75 (#17) | 16.4 | 5 | 45% | 25 | none | ROM |
| 1890 | ROM | −313 | +14.5 | 8,644 | 8,243 | 10 | 68 (#16) | 16.8 | 9 | 46% | 25 | none | ROM |

- **Wars fought by player: 0. Battles: 0.** (Worldwide: 133 wars, 495 battles
  — the AI fights each other, just never Romania.) So no Carpathian/Danube
  battle occurred in campaign; river/pass modifiers verified by spot check
  (§4.7) and the integration test instead. Claims on Transylvania/Bessarabia/
  Bukovina taken Jan 1877: no war, no consequence observed.
- Neighbours grew all game (OTT 17→33, RUS 21→45, AUS 18→46 brigades) vs ROM
  10 — R1 stagnation fixed, but the imbalance never converts into pressure.
- Economy: no snowball (R1 ended £50,213k; R2 ends −£313k while building
  whenever treasury > £350k). Treasury was negative at most January snapshots
  despite +£10–14k/week late — construction/decision costs eat everything.
  GDP 2,039→8,243, pop 3,120k→8,644k. Provinces 24→26 by 1876 then 25 by
  1880 (pop jump 7,484k→8,041k 1874–76) — cause not traced (Dobruja/Berlin
  transfer presumably; no player-facing log captured it).
- Market: WAL/ROM in Ottoman market (OTT, SRB, WAL, MOL, EGY) until
  independence, then own ROM market. 1890 prices sane and diverged from GBR
  (timber 17.95 vs 22.45, clothes 58.66 vs 48.76, steel 53.24 vs 47.58).
- Politics alive on paper: movements liberalism/chartism/reactionary/
  socialism/suffrage seen; parties Boyar Conservative → PNL/Peasants/
  Conservative/Social Democratic after unification. But reactionary pinned at
  strength ~40–41 from 1846 to 1890, suffrage reached 63, socialism 51 —
  no crisis, revolution, or forced concession for the player ever (while the
  late-game log spams AI nations conceding to movements). Laws: protectionism
  passed (R1: failed ~12×); universal suffrage and compulsory education
  attempted 4× each, never passed, backoff prevented a failure loop.
- Events: 58 resolved; repeats cholera ×4, danube_flood ×5, railway_mania ×5,
  ig_leader_ideology ×5, reform_agitation ×5 (per-nation quotas reset on
  WAL→ROM formation, exceeding `maxFires: 3` — Minor 5). Cuza/Carol timeline
  guards held (no Cuza chain pre-union; oil concessions 1870 via the
  tech-or-1870 gate). Decisions double-dip after formation (Major 3).
- Rankings 1890: USA #1, **NLD #2**, GBR #3, FRA #4, AUS #5, QIN #6, SPA #7,
  RUS #8, JPN #9, BRA #10, MEX #11, **REV_BRA_26 #12**. ROM prestige volatile
  (102 in Jan 1877 → 68 by 1890).

### Fun / survivable vs R1?

Survivable: yes, but now genuinely tight — money is a real constraint for 54
years, which is a big improvement over R1's snowball. The arc timing is fixed
and the flavour/teaching layer remains the strongest part. But the campaign
still has **no antagonist**: zero wars, independence is a £250k decision plus
a coin flip, claims are free, and three empires with 3–4× your army never
look at you. A player who wants the 1877 war has to start it themselves
against 33 Ottoman brigades with 7–10 of their own. Movements/parties/markets
give peacetime texture; nothing gives jeopardy.

## 3. Browser QA

Shipped tool `node tools/browser-qa.mjs`, local **and** live
https://hayneian000.github.io/Victoria-Ian/ — **19/22 checks both, zero
console/page errors both, identical deterministic results** (WAL treasury
−£159k after 3 idle years in both) — deployed build matches local. The 3
failures are tool/balance artefacts, not page breakage:

- `panel province renders` FAIL is a tool bug: expected-title map has
  `province: null`, then `?? label` turns it into "Province", but the panel
  title is correctly "București" (3,215 chars rendered).
- `build ok` / `recruit ok` FAIL because idle WAL is at −£159k by 1839
  (structural deficit, Major 2) — the tool doesn't fund the treasury first.
  With treasury funded, my own Playwright run verified build queue +1,
  research set, recruit +1 brigade, mobilize 4→6, demobilize 6→4: **13/13
  checks, zero errors**.

Panel content verified by reading rendered text, not just clicks:
- Economy: "Market — Ottoman Empire market area… Members: Ottoman Empire ·
  Serbia · Wallachia · Moldavia · Egypt. Openness 27%…" with per-good local
  price beside world average and base (grain 8.76 vs world 9.01; food 23.28
  vs 31.93; iron 21.38 vs 16.32) — local-vs-world section works. Spurious
  "Explosives (none produced). Wartime demand…" shortage warning in peacetime
  with equipment factor 1.00× (Minor 4).
- Politics: movements with stage/demand/strength and Concede/Repress/Ignore,
  parties with support %, government/opposition, platform-vs-law notes,
  legitimacy 93, elections every 4 years.
- Military: WAL armies org 44 (R1 day-one org-30 warnings gone), front
  orders, generals, fleets & blockade section, 9 ship classes with tech
  gating text; as GBR, fleet composition lines ("4× Man-o'-War · 5× Frigate
  · 2× Commerce Raider · 4× Steam Transport · 3× Clipper Transport — 18
  ships · power 136 · coaling in range").
- Province (București): state section (Wallachia, 9 provs, GDP £1,749k after
  a year, incorporation 100%, market access 43%), professions, cultures,
  buildings with PMs, build/recruit lists.
- Day one top bar: GDP £2,039k (R1 £0k fixed), prestige 16 (#51).
- Save/load round-trip via UI buttons: save 771,528 chars to localStorage,
  tick 60 days, Load restored date/player. Observer mode + outcomes work
  (1839: OTT rank 11, 24 provs; GPs USA/GBR/FRA/QIN/AUS/NLD/RUS/SPA).
- 800px: no horizontal overflow, panel stacks below map.

Screenshots regenerated and visually inspected (1600×1000 unless noted):
`docs/qa/screenshots/map-romania.png`, `map-world.png`, `map-europe.png`,
`map-americas.png`, `map-asia.png`, `map-africa.png`, plus tool shots
`01-nation-select.png` … `06-france-800px.png` and `map-romania-800px.png`.
Visual verdict: real coastline/border map, **Russia (dark green #205c33) vs
Ottoman (teal #0f8a8a) clearly distinct**, Moldavia one dusty-red bloc west of
the Prut with **no enclaves east of it** (Bessarabia uniformly Russian green),
Austria gold, Wallachia blue. Country labels legible at region zoom; province
labels in the Romanian core are still tiny at default zoom. Visible UI
defects in every shot: the General `<select>` overflows the right panel edge,
and outliner army lines clip ("Drobeta-Turnu Severin · 1 brig…").

## 4. Independent spot checks (fresh `createGame`, Node)

| # | Feature | Verdict | Evidence |
|---|---|---|---|
| 1 | Adjacency from drawn borders | ✅ PASS | 325 provs, 740 edges, **0 asymmetric**, none isolated, degree 1–10. No Black Sea land link: constanta–odessa is sea-route only, varna/tulcea/galati–odessa not neighbours at all; ismail–odessa land (Bessarabian coast, correct). MOL = 10 provs, single component; chisinau/bender/ismail/odessa all RUS. No same-colour neighbouring nation pairs anywhere. |
| 2 | Per-market prices | ✅ PASS | 54 markets; WAL leader OTT, members [OTT, SRB, WAL, MOL, EGY]. After 2y **all 45 goods diverged** WAL vs GBR, none extreme vs base (grain 8.71/9.58, timber 14.65/22.10, arms 34.47/54.06). Trade route GBR grain←RUS created ok. Customs union: BEL→GBR pools and leaves correctly; **but subject join is a silent no-op** (Major 4). |
| 3 | Movements from conditions | ✅ PASS | FRA with SoL crushed/radicals 55 for 36 months formed suffrage 37, socialism 35, abolitionism 40, reactionary 34, separatism 17 — all from conditions, no events. (R1: only separatism.) |
| 4 | Naval classes/gating/combat | ✅ PASS | 9 classes man_o_war→early_battleship. Ironclad build 1836 rejected ("Requires Ironclads"); frigate laid down ok, ready ~6mo. GBR/FRA start with steam classes + `naval_steam` tech (consistent). Fleet combat GBR vs FRA at London: 6 rounds, ships sunk both sides, power 136→50 / 147→62. Blockade order on Marseille ok, strength 56%. Coaling: steam fleet teleported to Tokyo still "in range" via Rangoon, effectiveness 1.0 (Minor 7). |
| 5 | State layer / stateStats | ✅ PASS | 242 states; WAL = Wallachia (9 provs, 2,220k) + Oltenia (4, 900k). stateStats aggregates pop/industry/SoL/incorporation/market access; split-state handling in tests. **GDP reads 0 before first settleWeek** (Minor 3), £1,615k after. |
| 6 | Incorporation | ✅ PASS (cheap) | 65 provinces start <100%. RUS Tiflis Governorate 77.6% → 98.6% in **one click for £58k** (ceiling = passive cap +15pts by design). Works, but trivially cheap/fast. |
| 7 | Parties / elections / law effect | ✅ PASS | GBR election: Liberal wins, coalition liberal+agrarian 62.6%, 4 parties with platforms. WAL after 1 month: Boyar Conservative 60.6% government, Unionist/National Liberal/Peasantist opposition. `partyLawSupport` bounded (−2.85) vs total law support −14.29 — modifier, not second vote. `lawSupport(state,'WAL',…)` by id works (R1 crash fixed); relations now symmetric (WAL→OTT = OTT→WAL = 20, +10 moves both). |
| 8 | linkInfo river/pass penalty | ✅ PASS | giurgiu–ruse river penalty 2, ploiesti–brasov pass penalty 4 (Predeal), iasi–chisinau Prut river 2. moveDays: bucharest→giurgiu 6d, giurgiu→ruse 8d, ploiesti→brasov **19d**, iasi→chisinau 11d. Penalty is wired into movement, not just metadata. |

Also rechecked R1 minors: garrisons — OTT stacks istanbul/tripoli/erzurum/
sarajevo/**tulcea** (Danube frontier present, no Mecca army), RUS warsaw west
but still omsk/irkutsk in Siberia, AUS brasov+cernauti facing Romania; org 44
everywhere checked; GDP day one £2,039k; law-failure backoff held in campaign.

## 5. Defects ranked

### Blocker
None. Loads, ticks 54 years headless and in browser, 143/143 tests, save/load
works, zero console errors local and live, no NaNs/crashes observed.

### Major
1. **No antagonist: zero player wars/battles in 54 years.** Repro: campaign
   §2. Independence (1866) rolled no Ottoman reaction; 1877 claims free;
   neighbours at 33–46 brigades vs ROM 10 never threaten. The arc's timing is
   fixed but its jeopardy isn't: independence gate is 1860 + prestige 45 +
   £250k + a 55% war coin flip, and nothing else in the game ever pushes the
   player. Fix direction: Ottoman/Russian/Austrian goals on the principalities
   (tribute enforcement, claim reactions, Eastern Crisis scripted pressure),
   or make independence recognition require surviving the reaction war when
   taken before ~1876.
2. **Starting Wallachia is structurally insolvent idle; economy overshot from
   snowball to perma-tight.** WAL weekly −£1.7k at start: treasury 380→67 in
   one idle year, −159 by 1839 (breaks shipped browser-QA build/recruit
   checks). Campaign policy that took every money decision in Feb 1836 still
   spent most of 54 years with negative January treasury. A new player who
   unpauses before reading decisions is in debt within ~2 years. Either the
   starting budget needs to be near-balanced or the guided start must force
   the rescue decisions first.
3. **Decisions double-dip after nation formation.** `formNationSafe` resets
   `decisionsTaken`, so June 1856 ROM re-took secularize_monasteries,
   build_danube_ports, invite_german_colonists, national bank, military
   reform, immigration, railway programme — all already taken as WAL in 1836,
   effects and money again. Generic decisions (military reform ×3, railway
   programme ×3 total) also re-take with stacking modifiers. Repro: campaign
   decision log §2.
4. **Customs-union join silently no-ops for subjects.** `joinCustomsUnion`
   returns `{ok:true, "Wallachia joins France's customs union market"}` but
   market leader stays OTT (suzerain link outranks customsUnion in
   `marketLinkOf`); same for SRB→GBR. Non-subject BEL→GBR works. Either
   reject with a reason for subjects or let customs union override — the
   success message currently lies to exactly the flagship nations.
5. **Movements never bite the player.** Reactionary ~41 for 44 years,
   suffrage 63, socialism 51 by 1890: no crisis escalation, revolution, or
   forced concession in the whole campaign, while AI nations concede
   constantly in the late log. Movement depth exists (spot check 3) but the
   player-facing consequence loop doesn't.

### Minor
1. Shipped `tools/browser-qa.mjs` reports 19/22 with 2 false failures
   (province title expectation bug; unfunded build/recruit after idle
   deficit) — a green/red signal nobody can trust as-is.
2. Military panel General `<select>` overflows the panel's right edge at
   1600px and 800px; outliner army text clips. Carol I (b.1839) is an
   assignable WAL general in 1836; same generals listed for every army.
3. `stateStats` GDP = 0 until first `settleWeek` (nation GDP is primed,
   state GDP isn't) — province panel state section shows £0k on day one.
4. Peacetime "Explosives shortage — wartime demand…" warning with equipment
   factor 1.00× in 1837 WAL economy panel.
5. Generic-event `maxFires` quotas are per-nation-id, so WAL→ROM formation
   resets them: cholera ×4 and danube_flood ×5 for the player vs
   `maxFires: 3`.
6. Rankings/scale residue: NLD #2 and a Brazilian revolt tag #12 in 1890;
   QIN GDP £130k / IND £56k vs GBR £8.6k at start; ROM prestige swings
   102→68. Plausible top-5, silly tail.
7. Coaling range (310) rarely binds empires: GBR steam fleet at Tokyo is
   "in range" via Rangoon at effectiveness 1.0. Blockade/transport verified
   working; coaling is close to decorative for GBR/FRA.
8. Incorporation is one cheap click (+21–30pts, £58k for a governorate);
   province labels tiny in Romanian core at default zoom; WAL blue vs OTT
   teal are the closest neighbour pair on the flagship map; ROM province
   count 24→26→25 (1874–80) unexplained in any player-facing log.
9. Perf: ~4.9s/game-year headless; full test suite is minutes even
   uncontended. Fine for play, slow for observer/soak iteration.

## 6. Honest gaps in this QA

- One campaign seed (1836), choice-0 events, peaceful policy: no player-
  initiated war (Danube/Carpathian battle in campaign), no alternate event
  choices, no hostile/expansionist run, no Moldavia/France rerun this round.
  My tech-order and recruit-buffer policy flaws (§2) understate techs/brigades.
- Companies never chartered in campaign (policy didn't try); company depth
  verified only via test suite + R1 spot check, not independently in R2.
- Blockade market-access cut and trade-route price convergence verified via
  test suite names + order/creation spot checks, not a full blockade soak.
- Late-game (1886–1900) techs/events, formation-year variance across seeds,
  and AI personality variance not independently sampled (single seed);
  observer outcomes checked only to 1839/1841 in browser.
- Browser QA clicked every panel tab and read panel text, but did not click
  through peace builder, diplomatic play UI, map modes, or army move orders
  in the browser (Node/tests cover the mechanics).
- Commit hash 4f8c713 taken from coordinator; workspace is not a git
  checkout. Live-vs-local determinism (identical treasury/panel text) is the
  evidence the deployed build matches what was tested.
