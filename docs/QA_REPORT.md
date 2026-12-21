# QA Report — Pax Industria (independent QA, Dec 20 2026)

Scope: verified from scratch, builders' claims not trusted. Only this file and
`docs/qa/screenshots/` were written; no `src/` or `tests/` edits. Defects below
have repro steps for the owning workstreams. Note: an observer batch
(seeds 14–20) was running throughout; timings are inflated by CPU contention
(1.5 shared CPUs), and no other processes were killed.

## 1. Test suite

`node --test tests/*.test.js` — **82 tests, 82 pass, 0 fail** (74s wall under
contention; slowest: AI soak 5y observer ~50s, observer world outcomes ~46s,
migration 20y ~22s). FEATURE_PARITY.md says "77 tests at last full run" —
stale, now 82.

Headline parity counts independently verified in Node: **325 provinces,
69 nations, 25 goods, 12 companies, 43 Romanian-region provinces, 192 events
(all unique ids), 88 unique decisions (153 entries), 62 flavor nations** —
all match FEATURE_PARITY.md.

## 2. Scripted Wallachia playthrough (seed 1836, Node, engine APIs)

Policy: resolve every player event with choice 0 (historical/first), research
a sensible priority list, build when treasury > £350k, recruit toward a growing
cap, enact laws with support > −12, take available decisions (claim decisions
only from 1877), mobilize + front-order "advance" in war. Ran 1836→1890
(363s under contention, `aiErrors=0`, 70 player events resolved).

**Headline: unification AND independence both happened in January 1848, in one
decision click, with no war and no imperial reaction.** The
`unify_principalities` decision unlocks at 1848 with a trivial gate
(WAL+MOL prestige ≥ 30 — WAL alone had 34 by 1846), and `formNation` sets
`ROM.suzerain = null` unconditionally. The whole 1848→1859→1877 arc collapses
into one click (see Major defect 1). I continued to 1890 to observe the rest.

| Jan | Nation | Treasury £k | Weekly | Pop | GDP | Brigades | Prestige (rank) | SoL | Radicals | Literacy | Provs | Suzerain |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1836 | WAL | 380 | 0.0 | 3,120k | 0 | 3 | 16 (#56) | 14.0 | 5 | 20% | 13 | OTT |
| 1846 | WAL | 119 | +13.9 | 3,478k | 3,818 | 4 | 34 (#22) | 15.8 | 11 | 25% | 13 | OTT |
| 1848 | ROM (formed) | 646 | +9.3 | 6,095k | 3,601 | 9 | **99 (#12)** | 15.5 | 5 | 25% | 23 | **none** |
| 1856 | ROM | 5,147 | +24.8 | 6,596k | 7,312 | 11 | 92 (#14) | 16.4 | 6 | 29% | 23 | none |
| 1866 | ROM | 13,582 | +13.3 | 7,250k | 5,883 | 13 | 137 (#10) | 15.9 | 0 | 34% | 23 | none |
| 1876 | ROM | 24,418 | +26.9 | 8,456k | 9,384 | 16 | 131 (#10) | 17.5 | 0 | 39% | 25 | none |
| 1886 | ROM | 38,722 | +40.9 | 9,810k | 12,519 | 19 | 120 (#13) | 17.9 | 0 | 43% | 25 | none |
| 1890 | ROM | **50,213** | **+48.3** | 10,676k | 13,848 | 19 | 103 (#15) | 18.1 | 0 | 45% | 25 | none |

Milestones / log highlights:

- 1836–38: all 8 starting decisions taken within 2.5 years (secularize
  monasteries, Danube ports, abolish boyar privilege, colonists, national
  bank, military reform, railway programme…). Early economy is genuinely
  tight: £380k treasury vs £320k textile mill / £360k construction sector /
  ~£125k infantry brigade; treasury repeatedly dipped negative 1841–44 while
  building. This part plays well.
- Laws enacted: public schools, interventionism, limited conscription, free
  labor, constitutional monarchy, census suffrage, tolerated minorities,
  professional army. **Trade protectionism failed ~12 enactment attempts over
  54 years** (support −0.0 to −4.3) and never passed; mercantilism stuck.
- 1848-01: Islaz Proclamation event → `unify_principalities` decision →
  ROM formed, player correctly switched WAL→ROM, suzerain null, prestige 99,
  rank 12. No Ottoman/Russian/Austrian response of any kind.
- 1848-02: oil concessions decision taken (pre-oil-tech, +£220k). 1850:
  foreign prince invited (Carol, 16 years early). Cuza secularization/land
  reform/education and Carol events still fired on schedule 1862–65.
- **Wars fought: exactly one in 54 years.** 1876-01 `independence_war_1877`
  event (fired a year early, and despite independence since 1848) declared
  ROM→OTT humiliate war. Battles: Târgoviște 1876-02 (Ottomans invaded
  Wallachia; hills, defender terrain +2, home defense +1, dice 8v8) and Niș
  1876-03 (ROM counter-invasion; hills, fort +0.8, dice 0v0). War ended
  1876-06. Berlin Congress 1878 and Kingdom 1880 events fired; provinces
  23→25 sometime 1866–76 (not explained by any player-facing log I captured).
- 1877: claim decisions for Transylvania/Bessarabia/Bukovina taken — no war,
  no consequence beyond relations text.
- Techs by 1890: 27, incl. breech/bolt-action rifles, machine guns,
  quick-firing artillery, oil drilling/refining.
- Neighbor pressure: **OTT/RUS/AUS brigade counts were 17/17/18 in 1846 and
  still 17/17/18 in 1890.** ROM (19 brigades) outnumbered the Ottoman Empire
  by 1886. Nobody ever threatened the player.

Short runs (same policy): **Moldavia 1836–46** — treasury £539k, pop 2,629k,
GDP 3,275, 8 brigades, prestige 38 (rank 19), still Ottoman suzerain, no
wars, aiErrors 0. **France 1836–46** — treasury £1,586k, pop 10,728k,
GDP 9,515, 20 brigades, prestige 88 but **rank fell #2 → #10** while growing;
no wars; slavery still allowed in 1846 (1848 abolition event exists).

### Is the Romania campaign fun / survivable?

Survivable: trivially. Fun: the first decade yes — tight money, boyar
politics, excellent flavor text, real build/research/law choices. After
unification the campaign has no antagonist: independence is free, the empires
never push back, the treasury snowballs until costs are rounding errors
(£50k banked, +£48k/week, radicals pinned at 0), and the only war is
event-forced in 1876. War geography that did occur worked (Danube crossing,
hills/fort modifiers, Ottoman invasion reaching Târgoviște), but no
Carpathian-pass battle ever happened because Austria never fights you.
The teaching layer (province history, event text) is the strongest part.

## 3. Browser QA

`node tools/browser-qa.mjs` (local): **9/9 checks PASS, zero console/page
errors.** Nation select, observer card, Wallachia start, 3-year tick
(1839, treasury £525k), panels clickable (tabs: Province/Economy/Build/
Politics/Tech/Military/Diplomacy/Ledger/Log), build/research/mobilize/
demobilize respond, save to localStorage, observer mode + outcomes
(1840: Ottomans rank 8, 25 provs), 800px no horizontal overflow.

Screenshots (regenerated this run): `docs/qa/screenshots/01-nation-select.png`,
`02-wallachia-start.png`, `03-wallachia-1839.png`, `04-panels.png`,
`05-observer.png`, `06-france-800px.png`. Visually inspected 01/02/04/06:
nation select is polished; map is readable by owner color with dense Romania,
but province labels overlap heavily in the Wallachian core
(București/Giurgiu/Pitești/Târgoviște illegible at default zoom), province
hex sizes vary wildly (Kiev dwarfs neighbours), top bar shows GDP £0k at
start, and both starting armies warn "organisation low (30)" on day one.
800px layout stacks panel below map correctly.

Caveat: two browser checks are weak — "panels clickable" is hardcoded
`check(..., true)`, and "build/research/recruit/mobilize respond" passed even
though recruit returned `{ok:false, "Not enough treasury: need £111k, have
£-155k"}`. The tool proves the page loads and ticks, not that every control
works.

## 4. Feature-parity spot checks (10 claimed ✅ features)

All verified independently in Node (fresh `createGame` states, not test fakes
except where noted). First pass 9/10; both initial failures were my test
design and passed on a corrected setup — evidence below is the corrected run.

| # | Feature | Verdict | Evidence |
|---|---|---|---|
| 1 | Diplomatic play | ✅ PASS | FRA→BEL annex play, GBR backs defender with humiliate goal, BEL backs down → Brussels transfers BEL→FRA without war. Second play FRA→SPA escalation forced to 99.9 → war declared, phase `war`. (Note: back-down still raised FRA infamy 2→5.9.) |
| 2 | Front orders | ✅ PASS | WAL at war with OTT, `setFrontOrder(advance)` marched Bucharest army into Ottoman Ruse unopposed; bogus order rejected. |
| 3 | War support | ✅ PASS | IG breakdown sane (military 92, rural folk 32, trade unions ~30); support 52.8→27.8 after 26 ticks at exhaustion 80; `shouldCapitulate` true at computed support 8.7 with capital occupied. (It reads computed support, not the `nation.warSupport` field — setting the field to 0 does nothing.) |
| 4 | Colonization | ✅ PASS | GBR colonized UNC Seattle: quoted ~46 months/£471k, owner flipped UNC→GBR after exactly 46 settleMonths; capacity 2; 21 UNC provinces at start. (Seattle colonizable in 1836 is a flavor stretch.) |
| 5 | Migration | ✅ PASS | 3 years settleWeek/Month: totalMoved 871k, USA inflow 243k, USA pop 14,820k→15,668k. Volume looks high for the 1830s. |
| 6 | Slavery abolition | ✅ PASS | BRA enslaved pops 1,922k → 0 after `convertSlaves`; `hasSlavery(BRA)` true at start. Law field itself unchanged by conversion (event/law path owns that). |
| 7 | Companies | ✅ PASS | East India Company chartered by GBR (£900k, +prestige); De Beers rejected pre-1888, Krupp rejected for GBR, duplicate rejected. |
| 8 | Movements | ✅ PASS (weak) | FRA under sustained radical pressure (radicals 60, SoL 6) formed only `separatism` (strength 22) in 24 months — no liberal/socialist movement from conditions; those arrive via events (seen in campaign: movement_liberal_reform, movement_socialism). Parties formed (Conservative/Liberal/Labour). |
| 9 | Battle modifiers | ✅ PASS | WAL vs OTT both ordered to Ruse: battle record `["plains (front width 10)", "fort +0.8", "dice 2 vs 9"]`, casualties att 1,229 / def 215. Campaign battles showed hills/defender-terrain/home-defense modifiers. Unopposed invasion produces occupation, no battle (correct). |
| 10 | Observer take-control | ✅ PASS | `createGame(null)` ticked 365 days, never blocked on pendingEvent, aiErrors 0; after `state.player='FRA'` (what `ui.takeControl` does) a player event (`movement_liberal_reform`) pended within 2 years. Browser QA also exercised observer mode + outcomes. |

## 5. Defects ranked

### Blocker
None. Game loads, ticks 54 years headless and in browser, tests 82/82,
save/load works, no crashes or NaNs observed (`aiErrors=0` in every run).

### Major
1. **Flagship arc collapses: unification + independence in one click,
   Jan 1848.** Repro: start WAL, play to Jan 1848, take "Unify the
   Principalities" decision → ROM formed with `suzerain=null`, prestige 99,
   rank 12, zero imperial reaction. Causes: decision gate is trivial
   (prestige sum ≥ 30, year ≥ 1848); `sim.formNation` unconditionally sets
   `nation.suzerain = null`; the `declare_independence` decision doesn't
   clear suzerain at all (only prestige/relations) and is moot. Observer
   seeds show the same: Romania 1857–62, `romaniaIndependent: true` in every
   seed — because formation grants independence, not because 1877 happens.
   Fix direction: ROM should inherit Ottoman suzerainty; independence via
   1877 war/Berlin or a real independence play; unify gate needs the
   Crimean/Paris-convention moment or a much higher bar; empires should react.
2. **Economy snowball removes all choices after ~1855.** ROM treasury
   £646k (1848) → £5,147k (1856) → £50,213k (1890), weekly +£48k, radicals 0,
   while building constantly. Building/brigade costs (£260–600k) stop
   mattering within a decade of unification. Income/upkeep/tribute balance
   needs a pass (also: no suzerain tribute once defect 1 is fixed will help).
3. **AI great powers stagnate; no pressure on the player.** OTT/RUS/AUS
   brigades 17/17/18 flat from 1846 to 1890; ROM outnumbers OTT by 1886.
   Starting placement compounds it: OTT armies in Istanbul/Mecca/Tunis/Izmir
   (none in the Balkans — WAL walked into Ruse unopposed), RUS has two stacks
   in Siberia (Novosibirsk/Krasnoyarsk). One war in a 54-year campaign, and
   it was event-forced. AI recruitment/placement/goals need work.
4. **Population & prestige scale distortion.** 1836 pops: FRA 9,550k (11
   provs), GBR 8,440k, PRU 5,100k vs WAL 3,120k (13 provs), MOL 2,300k,
   QIN 358,820k. ROM reaches 10,676k by 1890 — larger than 1846 France.
   Prestige inflates for minors (WAL rank #56→#22 by 1846, MOL #19, ROM #12
   at formation) while France falls #2→#10 in a decade of growth. Rankings
   and GP status (observer seeds: Austria rarely GP, Japan rank 1–2) inherit
   this.
5. **Relations are asymmetric.** `addRelation(state,a,b,δ)` writes only
   `a|b`; `getRelation` prefers `a|b`. At start WAL→OTT 25 but OTT→WAL 10;
   after `addRelation(WAL,OTT,+10)`: 35 vs still 10. Every event relation
   change is one-directional, so AI attitude checks reading the other
   direction see stale values. Repro in Node with `diplomacy.js` directly.

### Minor
6. `sim.lawSupport(state, 'WAL', …)` crashes (expects nation object, unlike
   every sibling API which takes nationId). Exported API footgun.
7. Law enactment failure loop: protectionism failed ~12 times in 54 years at
   support −0…−4.3 with no progress/feedback change; event-driven law flips
   (workers_protections) cause endless re-enactment attempts of free_labor /
   limited_conscription.
8. Event repetition & timeline blindness: danube_flood ×6, harvest_failure
   ×7, cholera ×6, railway_mania ×5 in one campaign; Cuza/Carol/constitution
   events fire on schedule even after 1848 unification + 1850 foreign prince;
   independence-war event fires when already independent; oil concessions
   decision available 1848 before oil tech.
9. Defeated army vanishes instead of retreating: WAL 2 brigades lost at Ruse
   (1,229 casualties of 6,000) and the army object was gone entirely — no
   retreat to Giurgiu/Bucharest.
10. Movements from conditions are thin (only separatism under extreme
    pressure); liberal/socialist movements are event-only.
11. Diplomatic-play back-down still charges the initiator infamy (2→5.9) —
    verify intended.
12. Colonization pace: observer seeds end 87–100% of Africa colonized and
    Ethiopia usually dead — Scramble completes too early/total; Seattle is
    UNC and colonizable by GBR in 1836.
13. Docs stale: FEATURE_PARITY "77 tests" (now 82); `docs/QA_OBSERVER_RUNS.md`
    referenced but does not exist; screenshots live in `docs/qa/screenshots/`,
    not `docs/qa/`.
14. UI polish: Romanian-core label overlap at default zoom; GDP £0k on day
    one; starting armies org 30 trigger warnings immediately; browser-QA
    checks 2 of 9 are near-tautological (see §3).

## 6. Honest gaps in this QA

- One seed (1836) for the campaign; choice-0 event policy only — alternate
  choices and a hostile/expansionist player (early Danube invasion, claim
  wars vs AUS/RUS) were not played through.
- No Carpathian-pass battle occurred in campaign; pass/river modifiers were
  only verified via plains/hills/fort battles and front-order movement.
- Browser QA is the shipped tool plus visual inspection of 4 screenshots;
  I did not click through every panel control, map mode, peace builder, or
  save/load round-trip in the browser (Node tests cover save/load).
- Naval/blockade, customs unions, megaprojects, and late-game (1886–1900)
  systems were not spot-checked beyond the test suite passing.
- Province count 23→25 for ROM between 1866–76 was not traced to a cause.
