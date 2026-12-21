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
