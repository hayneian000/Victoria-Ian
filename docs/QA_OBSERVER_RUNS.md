# Observer dry runs — Pax Industria

AI-only seeded simulations, 1836–1900, no player (`node tools/observer-runs.mjs <seed>`, deterministic per seed).

## Round 2 (current code at commit 4f8c713; seeds 11–20, raw JSON in docs/qa/r2-seed-*.json)

| Outcome | Frequency |
|---|---|
| German unification | 10/10 (1864–1871) |
| Italian unification | 10/10 (1857–1867) |
| Romanian unification | 10/10 (1855–1867) |
| Romania independent by 1900 | 10/10 |
| Bulgaria emerges | 9/10 (1875) |
| Ottomans lose majority of European provinces | 9/10 (10 → 0–5 provs) |
| US Civil War | 7/10 (1861; Union wins 6, CSA survives 1) |
| USA reaches Pacific | 8/10 |
| Texas annexed | 9/10 |
| Taiping Rebellion | 8/10 (1852) |
| Qing survives to 1900 | 10/10 |
| Japan Great Power by 1900 | 6/10 (ranks 6–11) |
| Suez Canal opens | 10/10 (1867–68) |
| Ethiopia survives | 9/10 |
| Brazil abolishes slavery | 10/10 |
| Austria Great Power 1900 | 5/10 |
| Russia / France Great Power 1900 | 10/10 / 10/10 |
| Britain Great Power 1900 | 9/10 |

Africa colonized by 1900: avg 90% (85–96%). Immigration to USA: avg 3.1M.
Formation years now vary (AI personalities + event jitter): GER [1867,1871,1869,1871,1869,1871,1864,1866,1871,1865],
ROM [1855,1857,1857,1859,1858,1860,1860,1867,1856,1857] — vs round 1's GER 1866–67 ×10, ROM 1857–58 ×10.
Wars per run 52–101, 0–6 active at 1900. AI errors 0, NaN violations 0. Max nation 32–44/325 provinces (no world conquest).
Known issue being tuned: formed Germany/Italy often erode by 1900 (GER provs [25,14,20,0,1,3,18,44,0,7],
ITA [1,0,2,1,0,0,9,0,5,8]) — unification reliable, survival not yet.

## Round 1 (seeds 11–20, pre-round-2 code)

German/Italian/Romanian unification 10/10, Romania independent 10/10, Bulgaria 10/10,
Ottoman European majority lost 8/10, Civil War 10/10 (Union 8/10), USA Pacific 7/10, Texas 8/10,
Taiping 9/10, Qing survives 10/10, Japan GP 7/10, Suez 10/10, Ethiopia 10/10, Brazil abolition 9/10,
Austria GP 9/10, Russia GP 9/10, France GP 10/10, Britain GP 9/10. Africa avg 92% colonized,
US immigration avg 4.9M. Formation years tightly clustered (GER 1866–67, ROM 1857–58).

### Post-tuning validation (seeds 11–16, after QA-defect fixes + GER/ITA concert tuning)
GER ≥10 provs at 1900: 5/6 (was 3/6); ITA ≥8: 2/6 (was 0/6, still collapsing via debt/revolution);
Japan GP 5/6 (was 2/6); Austria GP 1/6 and Ottoman majority-loss 2/6 in this 6-seed sample
(regressed/noisy — 6-seed majorities swing; full 10-seed table above remains the headline record).
GER/ITA/ROM formation, ROM independence, Civil War, Suez, Ethiopia: 6/6. aiErrors 0, NaN 0.

## Round 5 (seeds 11–20, raw JSON in docs/qa/r5-seed-*.json) — CODE IN FLUX, re-run at integration

Run 2026-12-21 21:54 UTC to 2026-12-22 00:33 UTC, max 2 parallel, on the uncommitted
working tree (no .git in this tree; no commit hash). Sim code was changing under the
batch (politics IG, overseas warfare, generals, states regrouping; e.g. `src/sim.js`
mtime 22:46 UTC, mid-batch, after seed 11 finished and while seeds 12/13 were running),
so seeds are not all on identical code. Treat as directional only; coordinator re-runs
the final batch at integration. Metrics extended additively in `tools/observer-runs.mjs`
(legacy fields unchanged): ROM independence year, Civil War winner, GP ranks/GDP for
GER/ITA/AUS/RUS/FRA/GBR/ROM/OTT/QIN/NLD, top-8/top-12, Qing/Netherlands provs/literacy/
techs, world GDP, daily-tracked wars + longest/eternal wars, NaN nation fields, and
Qing-ever-controls-London (daily controller/owner check).

| Outcome | R5 | R2 baseline |
|---|---|---|
| German unification | 9/10 (1864–1871; seed 18 never) | 10/10 |
| Italian unification | 10/10 (1857–1860) | 10/10 |
| Romanian unification | 10/10 (1855–1870) | 10/10 |
| Romania independent by 1900 | 10/10 (indep. year 1876–1879) | 10/10 |
| Bulgaria emerges | 10/10 (1875–1880; 0 provs left in 3/10) | 9/10 |
| Ottomans lose majority of European provinces | 7/10 (10 → 0–7 provs, avg 3.4) | 9/10 (avg 2.2) |
| US Civil War | 10/10 (1861; Union 9, CSA survives 1) | 7/10 |
| USA reaches Pacific / Texas annexed | 8/10 / 9/10 | 8/10 / 9/10 |
| Taiping Rebellion | 10/10 (1852) | 8/10 |
| Qing survives to 1900 | 10/10 (11–21 provs) | 10/10 |
| Japan Great Power by 1900 | 9/10 (ranks 4–9) | 6/10 |
| Suez Canal opens | 10/10 (1867–68, except seed 12: 1883) | 10/10 |
| Ethiopia survives | 10/10 (3–4 provs) | 9/10 |
| Brazil abolishes slavery | 10/10 | 10/10 |
| Austria Great Power 1900 | 1/10 (ranks 6–21, 1 unranked) | 5/10 |
| Russia / France Great Power 1900 | 7/10 / 8/10 | 10/10 / 10/10 |
| Britain Great Power 1900 | 8/10 (ranks 2–10) | 9/10 |
| Germany / Italy Great Power 1900 | 5/10 / 1/10 (new metric) | — |
| Qing / Netherlands Great Power 1900 | 6/10 / 10/10 (new metric) | — |
| Qing ever controls London | 0/10 (London GBR-owned 1900 in 10/10) | — |

Survival (the R2 weak spot) improved markedly: GER provs 1900
[18,15,17,19,11,50,18,0,10,15] (≥10 in 9/10; R2 avg 13.2 → R5 avg 17.3, seed 16 GER
rank 1 with 50 provs), ITA provs [12,10,1,10,9,4,9,9,9,10] (≥8 in 8/10; R2 avg 2.6 →
R5 avg 8.3), but ITA still rarely a GP (1/10, ranks 8–32) and seed 13 ITA collapses
to 1 prov / rank 32. ROM provs avg 23.2 (14–26), ranks 12–21.
Qing/Netherlands distortion persists: Qing ranks 4–10 with GDP 83k–289k (avg ~227k,
~2.6× USA avg ~87k) on only 11–21 provs, literacy ~59, 35–36 techs; Netherlands is
GP 10/10 at ranks 1–4 (seed 19 rank 1) with GDP 62k–127k on 9–18 provs.
Regressions vs R2: Austria GP 5/10 → 1/10, Russia/France GP 10/10 → 7/10 and 8/10
(seed 11 France rank 31, GDP 984 — collapse), Ottoman majority-loss 9/10 → 7/10,
GER formation 10/10 → 9/10. Improvements: Civil War 7/10 → 10/10, Japan GP
6/10 → 9/10, Taiping/Ethiopia/Bulgaria → 10/10.
Africa colonized avg 90.9% (85–96%). Immigration to USA avg 2.63M (R2 3.1M).
Wars: legacy Jan-1-sampled 81–125 (avg 106; R2 52–101), daily-tracked 149–206,
1–4 active at 1900, longest war 3.0–6.1 years, eternal (≥10y, still active) wars 0/10.
Max nation 26–50/325 provs. World pop 1900 avg 1003M, world GDP avg ~1.22M.
AI errors 0, NaN violations 0, NaN nation fields 0 in all 10 runs.
Perf: 877–2120s per seed (avg 1420s, 37–89 ms/day) at 2-parallel under heavy
parallel-worker load on a 1.5-CPU-shared VM, vs R2 avg 247s — wall-clock is mostly
contention (plus two VM restarts killed in-flight seeds, re-run), not a clean
code-speed measurement; re-measure unloaded at integration.


## Round 6 (seeds 11-16, final build; see QA_REPORT_R6.md)

6 clean seeds (20 not feasible: ~15 min CPU/seed on shared 1.5-CPU VM).
Austria GP 1/6 (dead 2/6), Britain 4/6, France 6/6, Russia 5/6,
Germany 5/6, Italy 2/6, Japan 5/6, Netherlands GP 6/6 ranks 1-8,
Qing GP 1/6 ranks 8-17 GDP ~110k. GER/ITA/ROM formation 6/6,
Romania independent 6/6, Civil War 6/6 Union 6/6, Suez/Bulgaria/
Taiping 6/6, Ethiopia 5/6, Brazil abolition 6/6, Ottoman Europe
1-5/10 provs, Africa 89-93%, US immigration 1.67-2.57M, AI errors 0,
NaN 0, no eternal wars. Raw: docs/qa/r6-seed-11..16.json.
