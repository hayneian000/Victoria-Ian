# QA Report Round 6 — Austria + Qing/Netherlands rank tuning, observer re-run

Ian's choice: tuning over institutions/decrees. Baseline commits
a32099e+08372a8, 260 tests. Diagnosis first, mechanism fixes, no blind buffs.

## Diagnosis (seed 11 decomposition, tools/r6-diagnose.mjs)

Rank score = prestige*0.75 + 55*(1-exp(-industry/85)) + sqrt(military)*6.5
+ 38*(1-exp(-GDP/20000)), literacy-scaled. Snapshots 1836/1860/1880:

| Nation | 1836 | 1860 | 1880 | What moved |
|---|---|---|---|---|
| AUS | #3 (144) | #14 (140) | #14 (148), 0 brigades, 17 provs | army hollowed then vanished; prestige stuck ~76-97 while peers hit 100+ |
| NLD | #10 (93) | #2 (203), GDP 42k, prestige 98 | #2 (231), GDP 72k | colonial pop/GDP + fleet tonnage + prestige drift |
| QIN | #6, GDP 130k (15x GBR) | GDP 138k, lit 31, 18 techs | GDP 190k, lit 47, 29 techs, treasury 118k | headcount GDP + free literacy/research |
| FRA | #2 | #4 | #11, 7 provs, GDP 14k | territorial losses; industry raw flat 52 since 1836 |
| RUS | #4 | #3 | #4 | healthy; R5 GP dip is others inflating past it |
| GBR | #1 | #5 | #3 | prestige/GDP terms saturate while NLD/QIN/USA inflate |

Root causes, with numbers:

1. **GDP is headcount at market prices.** Province pops are unevenly
   compressed (Qing 359M vs France 9.6M) and Qing resource amounts scale
   with pop (Beijing grain 1180 vs London 18), so RGO value-added at
   market prices reads Qing GDP £130k vs Britain £8.6k in 1836, £190k by
   1880 (~2.6x USA in R5). Subsistence output never marketed was counted
   as GDP. Same mechanism, smaller: Dutch Java pop makes NLD GDP £42k by
   1860 on 8 provinces.
2. **Literacy/research have no institutional friction.** Literacy gain
   depended only on gov spending + universities: Qing 11% -> 31% (1860)
   -> 47% (1880) with religious schools and no reform. Research pop
   factor counted raw headcount, so Qing reached 29 techs by 1880,
   level with France. Prestige target then rewards the inflated GDP/tech.
3. **Prestige drifts to a generous formula target everyone reaches**
   (NLD 98 by 1860) and was ~40% of a GP score, so rank churn is mostly
   prestige-target arithmetic, not earned power.
4. **Fleet tonnage rivals land armies in military score.** NLD military
   raw 98 (1860) on 26 brigades; the rest is hulls. sqrt() then converts
   that into GP-scale score.
5. **Austria's army hollows out and AI counts shells.** 1860: 41
   brigades, military raw 27 (peers ~90) — average brigade ~1/3 strength.
   AI establishment check counted brigade count, so it never recruited
   back; by 1880 Austria had **zero brigades**, 17 provinces, treasury
   £85k. That, not rank formula, is Austria's GP collapse (5/10 -> 1/10).
6. **Perf**: 52 ms/day early (profile: armiesOf 8.7%, availableCommanders
   5.2%, settleWeek 9.3%). Observer seed ~15 min unloaded; 20 seeds
   needs the perf fixes below.

## Mechanism changes

- **Marketed-share GDP** (sim.js settleWeek): RGO value-added counts
  toward GDP only in proportion to market access x incorporation
  (subsistence/barter is not market GDP); colonial building VA counts
  45-100% by incorporation. Supply, prices, tax base unchanged.
  Day-one GDP priming scales sub-linearly past 20M pop. Qing still
  primes largest (~3x Britain), not 15x.
- **Education-law literacy friction**: religious-schools states gain
  literacy at 42% rate until they reform to public/compulsory schools.
  Qing/Russia/Austria must actually reform to modernize; Japan's Edo
  literacy head start is untouched.
- **Research pop factor gated by literacy**: headcount only counts as
  research capacity in proportion to literacy/45.
- **Prestige recognition**: literacy scaling of prestige target
  steepened (0.72 + lit/200).
- **Rank rebalance**: prestige weight 0.75 -> 0.55, industry term
  55 -> 62, GDP term x1.15, military sqrt 6.5 -> 6.0, and fleet score
  discounted x0.55 capped at 38 raw (a colonial navy is not a GP army;
  Britain's dominant navy still registers).
- **AI establishment = effective strength**: recruit while
  sum(strength/3000) < target, shell cap target*1.35+6. Austria refills
  instead of parading hollow brigades.
- **Opium treaty** (R5 leftover): Nanjing trigger now requires Britain
  actually winning (war score >= 10, treaty ports held after 1.5y, or
  blockade stalemate after 2.5y). No treaty while Qing winning, none
  with no war. Test fixture updated + negative case.
- **Colonization range parity** (R5 leftover): queueColonization (the
  single choke point for player/AI/events) enforces expedition range
  + 120 from nearest own port, adjacent-owned exempt — same rule AI
  already self-gated with. Range table mirrored in sim.js (import cycle
  prevents sharing military.js; comment says keep in sync).
- **Perf**: per-day membership indexes for armiesOf/fleetsOf/
  provincesOwned; named-commander index by nation. Early tick
  52 -> ~31 ms/day before observer batch.

## Observer re-run (final build, seeds 11-16; 20 seeds not feasible)

Perf reality: one seed is ~15 min CPU unloaded and the VM shares 1.5
CPUs with other agents; three 6-seed batches took ~65-110 min wall each.
20 seeds would have been ~7h wall. Final batch is 6 clean seeds on the
settled build (raw: docs/qa/r6-seed-11..16.json; earlier tuning batches
in docs/qa/r6-batch1..3/ with their verdicts below).

| Metric | R5 (10 seeds) | R6 final (6 seeds) |
|---|---|---|
| Austria GP 1900 | 1/10 | 1/6 (ranks 8,12,26,35, dead x2) |
| Britain / France / Russia GP | 8/10, 8/10, 7/10 | 4/6, 6/6, 5/6 |
| Germany / Italy GP | 5/10, 1/10 | 5/6, 2/6 |
| Japan GP | 9/10 | 5/6 |
| Netherlands GP (rank) | 10/10 (1-4) | 6/6 (1,3,3,4,5,8) |
| Qing GP (rank, GDP) | 6/10 (4-10, ~227k) | 1/6 (8-17, ~110k) |
| GER/ITA/ROM formation | 9/10, 10/10, 10/10 | 6/6 each (1866-68, 1859-61, 1855-60) |
| Romania independent | 10/10 | 6/6 |
| Civil War / Union wins | 10/10, 9/10 | 6/6, 6/6 |
| Suez / Bulgaria / Taiping | 10/10 each | 6/6 each |
| Ethiopia / Brazil abolition | 10/10, 10/10 | 5/6, 6/6 |
| Ottoman Europe provs 1900 | majority lost 7/10 | 1,1,3,4,4,5 of 10 |
| Africa colonized | ~91% | 89-93% |
| US immigration | 2.63M | 1.67-2.57M |
| AI errors / NaN / eternal wars | 0 / 0 / 0 | 0 / 0 / 0 (1-3 wars active 1900) |

Verdict vs targets, bluntly: **Qing rank distortion fixed** (GP 1/6,
ranks 8-17, GDP halved to ~110k though still largest single GDP);
**Netherlands improved not fixed** (still GP 6/6, top-4 in 4/6, ranks
now spread to 8); **Austria not fixed** (1/6, annexed outright in 2/6 -
territorial survival, not rank arithmetic, is the binding problem);
Britain/France/Russia/Germany/Japan GP majority preserved or improved;
Italy GP still weak (2/6).

Tuning batches that were tried and rejected on evidence:
- Batch 1 (marketed GDP + literacy friction + rank rebalance): AUS
  0/6, NLD top-4 5/6, QIN GP 5/6.
- Batch 2 (+ industrial/colonial GDP share in rank, subject score cut):
  AUS 0/6, GER 5/6, FRA 6/6, QIN GP 5/6.
- Batch 3 (+ early concert guarantees GBR/FRA for AUS/OTT vs GP
  attackers): AUS 2/6 but GER GP 0/6, GBR 2/6, FRA 3/6 - the guarantee
  bloc wrecked German unification politics. Reverted.
- Final (+ recognition discount for low-literacy Asia/Africa in rank,
  colonial-share GDP discount): table above.

Additional mechanism changes beyond the first list: marketed share
steepened (access^2.5), university literacy reach scales down with
province pop, AI education reform gated pre-1860 for low-literacy
QIN/OTT/RUS, industrialShare/colonialShare tracked per nation and used
in rank+prestige GDP terms, subject rank score x0.45 (IND ranked #5
raw), recognition discount x0.82 for Asia/Africa below 55% literacy
(Japan escapes via real literacy).

## Remaining gaps (honest)

- Austria territorial survival is THE remaining problem: annexed in
  2/6 final seeds, rank 26-35 in two more. Army refill + rank formula
  were not enough; concert guarantees fixed Austria by breaking
  Germany. Next round needs war/peace dynamics (who carves Austria,
  peace terms, revolution splits), not more rank weights.
- Netherlands still GP 6/6: Dutch colonial GDP/pop is real in the
  data model (Java); further discounting becomes a thumb on the scale.
- Qing GDP still ~110k, largest in world: marketed-share accounting
  halved it and recognition discount fixed its rank, but RGO amounts
  scale with pop in province data.
- France industry raw flat since 1836 in seed 11; AI construction
  priorities not retuned this round.
- Qing treasury still accumulates (tax base is real even if GDP
  accounting was inflated); idle-balance drag exists but is gentle.
