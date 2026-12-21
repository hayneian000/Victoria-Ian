# QA — Decisions audit (round 4)

Ian's report: "decisions seem not to work. I can click unite principalities
and maybe it works? not even sure what it does."

## Diagnosis (verified in real browser + code)

The engine was mostly fine; the UI lied twice:

1. `decisionsHtml()` computed `can = !!d.canTake(state, player)`. `canTake`
   returns a verdict object `{ok:false, reason}` — truthy even when locked.
   **Every decision button rendered enabled**, including Unite the
   Principalities in January 1836, and the lock reason was never shown.
   (Ian's later note "the decisions are always enabled so it looks hard"
   was literally true.)
2. Clicking locked Unite correctly refused in the engine and returned the
   reason string — but `callApi` toasted the generic success message
   "Decision taken." and ignored the reason. Nothing changed; Ian was told
   it worked.
3. Even on success the toast was generic, and cards showed only a label and
   description: no requirements, costs, effects, or disabled reason.
   The same disease in diplomacy: the "Focus" button only selected a target
   nation — there was **no diplomatic-focus mechanic at all** behind it.

## Audit numbers

Enumerated `availableDecisions` for all 61 alive nations in a fresh game,
forced prerequisites, executed each, diffed state:

- **372 decision instances, 74 unique IDs** available at start;
  **82 unique decision IDs** in source (incl. formable-only nations).
  The earlier "88 decisions" claim was overstated.
- **369/372 instances produced a real state effect; 0 true no-ops.**
- **3 locked-all-years instances**, all one genuinely broken decision:
  Montenegro `mne_claim_coast` targeted province IDs `podgorica`/`mostar`
  that do not exist. Fixed: retargeted to `sarajevo`, renamed
  "Claim Herzegovina".
- AI does not call `takeDecision` (formation runs through `src/ai.js`), so
  observer balance is insulated from decision-UI changes.

## What changed

- Every decision has metadata (`DECISION_META` in `src/events.js`):
  category, cost in £k (negative = gain, null = varies), plain-language
  effects with exact numbers/risks, confirm flag for consequential ones.
- Cards show: state badge (Available / Locked / Taken), cost, description,
  requirements checklist with met/unmet + current values, effects list,
  readiness bar for Unite, missing requirements named on the card face,
  truly-disabled button with lock reason. Groups: Available now /
  Almost there (one missing) / Locked (collapsed) / Taken, plus search and
  category filter, pinned Next-goal card, badge count on the Politics tab.
- Confirmation modal for consequential/irreversible decisions.
- `takeDecisionResult()` structured result; refusal toasts the reason,
  success toasts the named decision + result, formation proclaims and
  switches to Politics. Journal/event-log entries on execution.
- `unifyReadiness()`: both principalities exist; Paris Convention window
  1856+; WAL–MOL relations with current value; post-1848 reforms; treasury.
  Courting Moldavia via diplomatic focus visibly advances readiness.
- Diplomatic focus is now a real mechanic (+2 relations/month to +100,
  £2k/month, 30-day setup on switch, cap/broke notifications), redesigned
  UX: focus card at top of Diplomacy, searchable picker, envoy badge on
  nation rows, pact proposals with acceptance % and reasons.
- Summary strips + scorecard + one tooltip system (hover laptop, tap
  phone); army orders renamed from "front orders" (battles remain Vic2
  stack-vs-stack, attacker moved in / defender holding).
- Investment pool + autonomous private construction, budget breakdown with
  slider previews, market-benefits summary, province buildings at top of
  the province panel, nation buildings browser, quiet line icons + flags,
  compact speed control, onboarding (60-second guide, advisor, panel
  hints), event pacing tiers (calm/normal/lively).
- Map graphics polish (label halos/tiers, water depth + shelf, borders/
  coast, counters, vignette) and exclave repair (docs/QA_EXCLAVES.md).

## QA evidence

- `tests/round4-legibility.test.js`: decision metadata/gating, locked-Unite
  refusal, Unite end-to-end (Romania forms, still Ottoman tributary,
  save/load), cheap-decision cost/taken, focus gain/cap/switch/stop/upkeep,
  pact acceptance/refusal, army-order language, exclave whitelist pin,
  investment pool law shares + pool-pays-not-treasury, investor shortage
  preference, budget projection, event pacing.
- `tools/browser-qa-round4.mjs --prefix=after`: Wallachia flow on laptop
  1280×720 + iPhone 390×844 (locked Unite, cheap decision, focus →
  relations rise, economy/build/province panels, confirm modal,
  post-unification), screenshots in `docs/qa/screenshots/`
  (`map-before-*` vs `map-after-*` at identical framing, `decisions-*`,
  `diplomacy-*`, `economy-*`, `build-*`, `province-*`).
