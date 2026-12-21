# Observer dry runs — Pax Industria

AI-only seeded simulations, 1836–1900, no player (`node tools/observer-runs.mjs <seed>`, deterministic per seed).
Final tuned code: **10 runs, seeds [11, 12, 13, 14, 15, 16, 17, 18, 19, 20]** (raw JSON in docs/qa/).
Pre-tuning seeds 1–7 failed Civil War (0/7), Ethiopia (1/7), Africa 100% colonized; tuning iterations fixed those (see git history/QA_REPORT.md).

| Outcome | Frequency |
|---|---|
| German unification | 10/10 (100%) |
| Italian unification | 10/10 (100%) |
| Romanian unification | 10/10 (100%) |
| Romania independent by 1900 | 10/10 (100%) |
| Bulgaria emerges | 10/10 (100%) |
| Ottomans lose majority of European provinces | 8/10 (80%) |
| US Civil War | 10/10 (100%) |
| Union wins (CSA gone by 1900) | 8/10 (80%) |
| USA reaches Pacific | 7/10 (70%) |
| Texas annexed | 8/10 (80%) |
| Taiping Rebellion | 9/10 (90%) |
| Qing survives to 1900 | 10/10 (100%) |
| Japan Great Power by 1900 | 7/10 (70%) |
| Suez Canal opens | 10/10 (100%) |
| Ethiopia survives | 10/10 (100%) |
| Brazil abolishes slavery | 9/10 (90%) |
| Austria Great Power 1900 | 9/10 (90%) |
| Russia Great Power 1900 | 9/10 (90%) |
| France Great Power 1900 | 10/10 (100%) |
| Britain Great Power 1900 | 9/10 (90%) |

Africa colonized by 1900: avg 92% (range 87–96%).
Immigration to USA: avg 4.9M over the run.
Formation years are tightly clustered (GER [1867, 1867, 1867, 1867, 1867, 1867, 1867, 1867, 1867, 1866], ROM [1857, 1858, 1858, 1858, 1858, 1858, 1858, 1858, 1858, 1858]) — condition windows + 85% AI historical choice make outcomes reliable but less varied than ideal; player intervention derails them.
Wars per run 55–86, typically 0–2 active at 1900 (wars end). AI errors 0, NaN violations 0 in all runs. No nation conquers the map (max ~46/325 provinces).
