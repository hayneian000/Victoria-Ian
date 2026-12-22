// Pax Industria politics depth (round 2, workstream 3): movements formed
// from conditions, parties/elections/governments, chartered companies with
// headquarters/prosperity/expansion, and revolution resolution feeding the
// existing secession (sim.formNation) + war (military.declareWar) machinery.
// Round 5: Vic3-style radicals/loyalists flow (SoL falls -> radicals, SoL
// rises -> loyalists, decay/assimilation) and interest-group approval as a
// sum of named reasons; angry powerful IGs drive movements, legitimacy,
// law opposition and revolution risk. See the round-5 section below.
//
// Dependency rule: this module imports ONLY data.js. sim.js calls
// settlePoliticsMonthly() from settleMonth and passes hooks (charterCompany);
// engine.js calls resolveRevolutions() with { formNation, declareWar }.
// That keeps the sim <-> military import graph acyclic. All state written
// here is plain JSON (save/load safe); legacy shapes are migrated in place:
//   nation.movements: [{type, strength}]            -> + stage/demand/...
//   nation.parties:   [{name, support}]             -> + id/platform/igs
//   nation.companies: [companyId] (kept)            -> + nation.companyState
//   nation.government: 'Liberal' (string, kept as governmentParty)
//                                                   -> + government object
import {
  COMPANIES, COMPANY_DETAILS, MOVEMENT_DEFS, PARTY_TEMPLATES, PARTY_NAMES,
  LAW_GROUPS, BUILDINGS, NATIONS, INTEREST_GROUPS,
} from './data.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const finite = (v, d = 0) => (Number.isFinite(v) ? v : d);

// Same deterministic LCG as sim.rng (shared state.rngState stream).
function rng(state) {
  state.rngState = (Math.imul((state.rngState || 1836) >>> 0, 1664525) + 1013904223) >>> 0;
  return state.rngState / 4294967296;
}
function notify(state, text, kind = 'politics') {
  state.notifications = state.notifications || [];
  state.notifications.push({ day: state.day || 0, text, kind });
  if (state.notifications.length > 200) state.notifications.splice(0, state.notifications.length - 200);
}
function logEvent(state, title, text, nationId) {
  state.eventLog = state.eventLog || [];
  const d = state.date || { y: 1836, m: 1, d: 1 };
  state.eventLog.push({ day: state.day || 0, date: `${d.d}/${d.m}/${d.y}`, title, text, nation: nationId });
}
export function provincesOfNation(state, nationId) {
  return Object.values(state.provinces || {}).filter((p) => p.owner === nationId);
}
function lawName(group, lawId) {
  return (LAW_GROUPS[group]?.laws || []).find((l) => l.id === lawId)?.name || lawId;
}

// ---------------- state migration / accessors ----------------
export function ensurePoliticsState(state, nation) {
  if (!nation) return nation;
  // In-place migration: object identity is preserved so callers holding a
  // movement/party reference across months keep seeing live state.
  nation.movements = (nation.movements || []).filter((m) => MOVEMENT_DEFS[m.type || m.id]);
  for (const m of nation.movements) {
    m.type = m.type || m.id;
    m.strength = clamp(finite(m.strength, 0), 0, 100);
    m.stage = m.stage || movementStage(m.strength);
    m.demand = m.demand || MOVEMENT_DEFS[m.type]?.demand?.label || '';
    m.monthsAtStage = m.monthsAtStage || 0;
    m.monthsHigh = m.monthsHigh || 0; // consecutive months at strength >= 55
    m.repression = finite(m.repression, 0);
    m.lastResponseDay = m.lastResponseDay ?? -9999;
    m.ignoredUntil = m.ignoredUntil || 0;
    m.revolutionCooldownUntil = m.revolutionCooldownUntil || 0;
  }
  nation.parties = nation.parties || [];
  for (const p of nation.parties) {
    p.id = p.id || Object.keys(PARTY_TEMPLATES).find((k) => PARTY_TEMPLATES[k].name === p.name) || 'liberal';
    const tpl = PARTY_TEMPLATES[p.id] || PARTY_TEMPLATES.liberal;
    p.name = p.name || PARTY_NAMES[nation.id]?.[p.id] || tpl.name;
    p.support = clamp(finite(p.support, 0), 0, 100);
    p.platform = p.platform || { ...tpl.platform };
    p.igs = p.igs || [...tpl.igs];
    p.inGovernment = !!p.inGovernment;
  }
  nation.companies = nation.companies || [];
  nation.companyState = nation.companyState || {};
  for (const cid of nation.companies) {
    if (!nation.companyState[cid]) {
      nation.companyState[cid] = {
        hq: pickCompanyHq(state, nation, cid), prosperity: 45, level: 1,
        charteredDay: state.day || 0, dividendsPaid: 0,
      };
    }
  }
  if (typeof nation.government === 'string') {
    nation.governmentParty = nation.government;
    nation.government = null;
  }
  if (nation.legitimacy == null) nation.legitimacy = 60;
  if (nation.lastElectionDay == null) nation.lastElectionDay = -1460;
  // Round 5 IG fields: grievance memory + stored reason breakdown.
  nation.igs = nation.igs || {};
  for (const ig of Object.keys(INTEREST_GROUPS)) {
    const entry = nation.igs[ig] || (nation.igs[ig] = { clout: 5, approval: 0 });
    if (entry.grievance == null) entry.grievance = 0;
  }
  return nation;
}

export function movementsOf(state, nationId) {
  const n = state.nations?.[nationId];
  if (!n) return [];
  ensurePoliticsState(state, n);
  return n.movements;
}
export function partiesOf(state, nationId) {
  const n = state.nations?.[nationId];
  if (!n) return [];
  ensurePoliticsState(state, n);
  return n.parties;
}
export function governmentOf(state, nationId) {
  const n = state.nations?.[nationId];
  if (!n) return null;
  ensurePoliticsState(state, n);
  return n.government || null;
}

// ---------------- movements ----------------
export function movementStage(strength) {
  // Thresholds lowered in R2 QA fix: suffrage pinned at 63 and socialism
  // at 51 for decades never reached the old 65 crisis line, so movements
  // never bit the player. Crisis now starts where a sustained movement
  // plainly dominates the street; revolution risk stays exceptional.
  if (strength >= 80) return 'revolution_risk';
  if (strength >= 58) return 'crisis';
  if (strength >= 42) return 'strike';
  if (strength >= 25) return 'protest';
  return 'organizing';
}
// Movement fatigue: a movement parked at the same middling strength for
// years (QA: reactionary ~41 for 44 years) normalizes - its target
// decays until it resolves downward instead of pinning forever. Crisis
// movements (>=58) do not fatigue; they must be answered.
export function movementFatigue(monthsAtStage, strength) {
  if (strength >= 58 || monthsAtStage <= 18) return 0;
  return Math.min(18, (monthsAtStage - 18) * 0.35);
}
export const STAGE_LABELS = {
  organizing: 'Organizing', protest: 'Protest', strike: 'Strikes & unrest',
  crisis: 'Crisis', revolution_risk: 'Revolution risk',
};

// Condition snapshot a movement target is computed from. Exported so tests
// (and the UI tooltip) can see WHY a movement is growing.
export function movementConditions(state, nation, provs) {
  const pop = Math.max(1, provs.reduce((a, p) => a + (p.pop || 0), 0));
  const share = (prof) => provs.reduce((a, p) => a + (p.professions?.[prof] || 0), 0) / pop;
  const cap = state.provinces[nation.capital] || provs[0];
  const capCulture = cap ? Object.entries(cap.cultures || {}).sort((a, b) => b[1] - a[1])[0]?.[0] : null;
  // Discrimination: minority population share, weighted by citizenship law.
  let minorityPop = 0, minorityMax = 0;
  for (const p of provs) {
    const entries = Object.entries(p.cultures || {});
    const top = entries.length ? Math.max(...entries.map(([, v]) => v)) : 1;
    minorityMax = Math.max(minorityMax, 1 - top);
    if (capCulture) minorityPop += (p.pop || 0) * (1 - (p.cultures?.[capCulture] || 0));
  }
  const citizenship = nation.laws.religion_citizenship;
  const discrimination = clamp((minorityPop / pop)
    * (citizenship === 'state_religion' ? 1.25 : citizenship === 'tolerated_minorities' ? 0.9
      : citizenship === 'separation_church_state' ? 0.7 : 0.45), 0, 1);
  const igApproval = (ig) => nation.igs?.[ig]?.approval || 0;
  const igClout = (ig) => nation.igs?.[ig]?.clout || 0;
  return {
    pop, radicals: nation.radicals || 0, loyalists: nation.loyalists || 0,
    sol: nation.solAvg ?? 14, literacy: nation.literacy || 0,
    slaveShare: share('slaves'),
    industrialShare: share('craftsmen') + share('machinists') + share('laborers'),
    craftsmenShare: share('craftsmen') + share('machinists'),
    peasantShare: share('peasants') + share('farmers'),
    minorityShare: minorityPop / pop, minorityMax, discrimination,
    warExhaustion: nation.warExhaustion || 0,
    taxRate: nation.taxRate || 0.22,
    year: state.date?.y ?? 1836,
    igApproval, igClout,
    unhappy: (igs) => igs.reduce((s, ig) => s + Math.max(0, -igApproval(ig)) * igClout(ig), 0) / 100,
  };
}

// Monthly strength target (0..100) per movement type from conditions only.
// Deliberately conservative at the top end: revolution_risk (>85 sustained)
// needs several bad conditions at once, so observer history is not derailed
// by a single unhappy decade.
export function movementTargets(state, nation, provs) {
  const c = movementConditions(state, nation, provs);
  const laws = nation.laws;
  const solGap = Math.max(0, 15 - c.sol);
  const targets = {};
  // Liberalism: literate middle classes under autocracy / closed franchise.
  targets.liberalism = (laws.governance === 'absolute_monarchy' || laws.voting === 'no_voting')
    ? clamp(6 + c.literacy * 0.55 + c.igClout('intelligentsia') * 0.7 + c.igClout('industrialists') * 0.35
      + c.unhappy(['intelligentsia', 'industrialists']) * 0.5 + c.radicals * 0.25, 0, 92)
    : clamp(c.literacy * 0.12 + c.unhappy(['intelligentsia']) * 0.3 - 6, 0, 40);
  // Suffrage (chartism): workers/peasants locked out of the franchise.
  const franchiseGap = laws.voting === 'no_voting' ? 1 : laws.voting === 'landed_voting' ? 0.75 : 0; // census -> suffrage movement takes over
  targets.chartism = franchiseGap > 0
    ? clamp((8 + c.craftsmenShare * 190 + c.radicals * 0.65 + c.literacy * 0.22 + solGap * 1.6) * franchiseGap, 0, 92)
    : 0;
  // Universal suffrage: the next step once census suffrage + literacy exist.
  targets.suffrage = laws.voting === 'census_suffrage' && c.literacy > 32
    ? clamp(4 + (c.literacy - 32) * 0.7 + c.igClout('trade_unions') * 0.8 + c.radicals * 0.35
      + (nation.techs.includes('suffrage_movement') ? 14 : 0), 0, 88)
    : 0;
  // Socialism: industrial workforce, low SoL, no workers' protections.
  const laborGap = laws.labor === 'workers_protections' ? 0.25 : laws.labor === 'free_labor' ? 0.8 : 1;
  targets.socialism = c.industrialShare > 0.12
    ? clamp((4 + c.industrialShare * 95 + c.radicals * 0.75 + solGap * 2.0
      + c.igClout('trade_unions') * 0.7 + (nation.techs.includes('socialism') ? 12 : 0)
      + Math.max(0, c.year - 1860) * 0.22) * laborGap * (c.year < 1848 ? 0.55 : 1), 0, 94)
    : clamp(c.radicals * 0.2 - 4, 0, 25);
  // Abolitionism: slavery present + literate/religious opposition.
  targets.abolitionism = laws.slavery !== 'abolition' && c.slaveShare > 0.008
    ? clamp(10 + c.literacy * 0.62 + c.slaveShare * 130 + c.igClout('intelligentsia') * 0.4
      + Math.max(0, c.year - 1836) * 0.3, 0, 94)
    : 0;
  // Separatism: discriminated minorities, nationalism tech, weak legitimacy.
  targets.separatism = c.minorityShare > 0.06
    ? clamp(c.discrimination * 56 + c.minorityMax * 20 + c.radicals * 0.3
      + (nation.techs.includes('nationalism') ? 7 : 0)
      + Math.max(0, 55 - (nation.legitimacy ?? 60)) * 0.22 - 13, 0, 94)
    : clamp(c.minorityMax * 18 - 8, 0, 30);
  // Reaction: privileged IGs frightened by reform already enacted.
  const reformScore = (laws.governance !== 'absolute_monarchy' ? 1 : 0)
    + (laws.voting === 'census_suffrage' || laws.voting === 'universal_suffrage' ? 1 : 0)
    + (laws.labor === 'free_labor' || laws.labor === 'workers_protections' ? 1 : 0)
    + (laws.slavery === 'abolition' ? 1 : 0)
    + (laws.education === 'public_schools' || laws.education === 'compulsory_education' ? 1 : 0);
  targets.reactionary = reformScore >= 2
    ? clamp(4 + reformScore * 7 + c.unhappy(['landowners', 'clergy', 'military']) * 0.8
      + c.igClout('landowners') * 0.35 + c.warExhaustion * 14, 0, 88)
    : clamp(c.unhappy(['landowners', 'clergy']) * 0.4 - 4, 0, 30);
  const era = c.year < 1840 ? 0.76 : c.year < 1848 ? 0.88 : 1;
  for (const type of ['liberalism', 'chartism', 'suffrage', 'separatism']) targets[type] *= era;
  if (c.year < 1850) targets.abolitionism *= 0.72; else if (c.year < 1860) targets.abolitionism *= 0.88;
  targets.reactionary = Math.min(targets.reactionary * 0.88, 72);
  // Round 5: angry interest groups are the engine of movements. Each
  // movement draws strength from how furious its backing IGs are and how
  // much clout they wield; a powerful IG at approval <= -25 organizes a
  // movement even when raw conditions are mild (boyars after abolition,
  // industrialists under a tariff wall). Guards keep impossible movements
  // impossible: no abolitionism without slavery, no suffrage movement
  // under universal suffrage, etc. (their condition target is exactly 0).
  for (const [type, def] of Object.entries(MOVEMENT_DEFS)) {
    let anger = 0, powerfulFurious = false;
    for (const ig of def.igs || []) {
      const approval = c.igApproval(ig), clout = c.igClout(ig);
      anger += Math.max(0, -approval - 8) * clout / 100;
      if (clout >= 15 && approval <= -25) powerfulFurious = true;
    }
    if (targets[type] > 0) targets[type] = clamp(targets[type] + Math.min(18, anger * 1.1), 0, 95);
    const organizable = targets[type] > 2 || type === 'reactionary' || type === 'liberalism';
    if (powerfulFurious && organizable) targets[type] = Math.max(targets[type], 38);
  }
  targets.reactionary = Math.min(targets.reactionary, 80);
  return { targets, conditions: c };
}

function demandFor(state, nation, type) {
  const def = MOVEMENT_DEFS[type];
  if (!def) return { group: null, lawId: null, label: '' };
  // Dynamic next-step demands: suffrage movements ask for the next rung.
  if (type === 'chartism') {
    const next = nation.laws.voting === 'no_voting' ? 'landed_voting' : 'census_suffrage';
    return { group: 'voting', lawId: next, label: `${lawName('voting', next)}` };
  }
  if (type === 'liberalism' && nation.laws.governance !== 'absolute_monarchy') {
    return { group: 'voting', lawId: 'census_suffrage', label: 'census suffrage and a free press' };
  }
  if (type === 'socialism' && (state.date?.y ?? 1836) >= 1870 && nation.laws.labor === 'workers_protections') {
    return { group: 'economy', lawId: 'cooperative_ownership', label: 'cooperative ownership of industry' };
  }
  return { ...def.demand };
}

function shiftIg(nation, igs, delta) {
  // Round 5: approval is a computed sum of reasons (see igApprovalBreakdown),
  // so one-off shifts (concessions, repression, elections) land in the
  // decaying `grievance` memory instead of overwriting approval. The bump
  // is applied to approval immediately too, and _approvalBase moves with it
  // so the monthly recompute does not fold it in a second time. External
  // bumps that only touch approval (events.js igShift, sim abolition) are
  // detected against _approvalBase at recompute and folded into grievance.
  for (const ig of igs || []) {
    const entry = nation.igs?.[ig];
    if (!entry) continue;
    const base = entry._approvalBase ?? (entry.approval || 0);
    const oldApproval = entry.approval || 0;
    entry.grievance = clamp((entry.grievance || 0) + delta, -45, 45);
    entry.approval = clamp(oldApproval + delta, -60, 60);
    entry._approvalBase = base + delta;
    delta = entry.approval - oldApproval; // reason list tracks the clamped move
    // Keep the stored reason list summing to approval between settles.
    if (Array.isArray(entry.reasons)) {
      const line = entry.reasons.find((r) => r.kind === 'events'
        && (r.label === 'Recent grievances' || r.label === 'Recent favours'));
      if (line) {
        line.value += delta;
        line.label = line.value < 0 ? 'Recent grievances' : 'Recent favours';
      } else if (delta) {
        entry.reasons.push({ label: delta < 0 ? 'Recent grievances' : 'Recent favours',
          value: delta, kind: 'events' });
      }
      entry.reasons.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
    }
  }
}
function shiftRadicals(provs, delta) {
  // Positive shifts saturate like the monthly inflow: a crisis cannot
  // radicalize the already-radical forever (round 5 feedback guard).
  for (const p of provs) {
    const r = p.radicals || 0;
    p.radicals = clamp(r + (delta > 0 ? delta * (1 - r / 110) : delta), 0, 90);
  }
}

// Player/AI interaction: concede the demand law, repress, or ignore.
// Costs are real in every direction; there is no free button.
export function respondToMovement(state, nationId, type, action) {
  const nation = state.nations?.[nationId];
  if (!nation?.alive) return { ok: false, msg: 'Nation does not exist.' };
  ensurePoliticsState(state, nation);
  const mv = nation.movements.find((m) => m.type === type);
  if (!mv) return { ok: false, msg: 'No such movement.' };
  const def = MOVEMENT_DEFS[type];
  const provs = provincesOfNation(state, nationId);
  const pop = provs.reduce((a, p) => a + (p.pop || 0), 0);
  const cooldown = action === 'repress' ? 180 : action === 'ignore' ? 90 : 30;
  if (state.day - mv.lastResponseDay < cooldown && action !== 'concede') {
    return { ok: false, msg: `The government only just answered the ${def.name}; wait before acting again.` };
  }
  mv.lastResponseDay = state.day;
  if (action === 'concede') {
    const demand = demandFor(state, nation, type);
    const cost = Math.round(60 + pop * 0.012 + mv.strength * 1.6);
    if (nation.treasury < cost * 0.4) return { ok: false, msg: `Conceding costs £${cost}k in compensation and reform; treasury too low.` };
    nation.treasury -= cost;
    let lawMsg = '';
    if (demand.group && demand.lawId && nation.laws[demand.group] !== demand.lawId) {
      if (mv.strength >= 62) {
        // Crisis concession: the law passes now, over the old guard's heads.
        nation.laws[demand.group] = demand.lawId;
        if (demand.group === 'slavery' && demand.lawId === 'abolition') freeSlaves(state, nation);
        if (nation.lawEnactment?.group === demand.group) nation.lawEnactment = null;
        lawMsg = ` ${lawName(demand.group, demand.lawId)} is enacted at once.`;
      } else {
        nation.lawEnactment = { group: demand.group, lawId: demand.lawId, progress: 38, support: 12, debate: 0 };
        lawMsg = ` Enactment of ${lawName(demand.group, demand.lawId)} begins with government backing.`;
      }
    } else if (type === 'separatism') {
      nation.modifiers = (nation.modifiers || []).filter((m) => m.id !== 'autonomy_concession');
      nation.modifiers.push({ id: 'autonomy_concession', label: 'Regional autonomy conceded', untilDay: state.day + 10 * 365, effects: { radicals: -0.03, bureaucracy: -0.04 } });
      nation.prestige = clamp(nation.prestige - 3, 0, 150);
      lawMsg = ' Regional autonomy, language rights and local assemblies are conceded.';
    } else {
      lawMsg = ' The demand is already law; the movement is recognised and thanked.';
    }
    mv.strength = clamp(mv.strength - 28, 0, 100);
    mv.stage = movementStage(mv.strength);
    mv.monthsAtStage = 0; mv.monthsHigh = 0;
    shiftRadicals(provs, -3.5);
    shiftIg(nation, def.igs, +9);
    shiftIg(nation, def.opposedBy, -7);
    nation.legitimacy = clamp((nation.legitimacy ?? 60) + 4, 0, 100);
    notify(state, `${nation.name} concedes to the ${def.name} (£${cost}k).${lawMsg}`, 'politics');
    logEvent(state, 'Movement concession', `${nation.name} conceded to the ${def.name}:${lawMsg}`, nationId);
    return { ok: true, msg: `Conceded to the ${def.name} (£${cost}k).${lawMsg}`, cost };
  }
  if (action === 'repress') {
    const cost = Math.round(40 + pop * 0.008 + mv.strength * 0.9);
    if (nation.treasury < cost * 0.4) return { ok: false, msg: `Repression costs £${cost}k in police, troops and prisons; treasury too low.` };
    nation.treasury -= cost;
    mv.repression = clamp(mv.repression + 14, 0, 60);
    const backfire = mv.strength >= 72 && rng(state) < 0.45;
    if (backfire) {
      mv.strength = clamp(mv.strength + 9, 0, 100);
      shiftRadicals(provs, +5);
      nation.prestige = clamp(nation.prestige - 4, 0, 150);
      notify(state, `Repression of the ${def.name} in ${nation.name} backfires: martyrs, barricades, foreign outrage.`, 'politics');
      logEvent(state, 'Repression backfires', `${nation.name}'s crackdown on the ${def.name} radicalised the streets.`, nationId);
      return { ok: true, msg: `Repression backfired (£${cost}k): the ${def.name} grows stronger.`, cost, backfire: true };
    }
    mv.strength = clamp(mv.strength - 19, 0, 100);
    mv.stage = movementStage(mv.strength);
    mv.monthsAtStage = 0; mv.monthsHigh = 0;
    shiftRadicals(provs, +3);
    for (const p of provs) p.loyalists = clamp((p.loyalists || 0) - 2, 0, 70);
    shiftIg(nation, def.igs, -10);
    shiftIg(nation, def.opposedBy, +5);
    nation.prestige = clamp(nation.prestige - 2, 0, 150);
    nation.legitimacy = clamp((nation.legitimacy ?? 60) - 3, 0, 100);
    notify(state, `${nation.name} represses the ${def.name} (£${cost}k). The streets quieten; the prisons fill.`, 'politics');
    return { ok: true, msg: `Repressed the ${def.name} (£${cost}k). Strength falls, radicalism rises.`, cost };
  }
  if (action === 'ignore') {
    mv.ignoredUntil = state.day + 120;
    mv.strength = clamp(mv.strength + 5, 0, 100);
    shiftRadicals(provs, +1);
    shiftIg(nation, def.igs, -4);
    return { ok: true, msg: `The ${def.name} is ignored. It will not ignore the government back.` };
  }
  return { ok: false, msg: `Unknown response ${action}.` };
}
function freeSlaves(state, nation) {
  // Local abolition conversion (sim.convertSlaves does the same on its
  // monthly sweep; doing it here makes the concession immediate).
  for (const prov of provincesOfNation(state, nation.id)) {
    const slaves = prov.professions?.slaves || 0;
    if (slaves <= 0) continue;
    prov.professions.laborers = (prov.professions.laborers || 0) + slaves * 0.62;
    prov.professions.farmers = (prov.professions.farmers || 0) + slaves * 0.38;
    prov.professions.slaves = 0;
  }
}

// AI governments answer movements the way their regime/treasury suggests:
// autocracies repress early, constitutional governments concede in crisis,
// broke governments ignore and hope. Called monthly for non-player nations.
function aiRespondToMovements(state, nation) {
  const worst = [...nation.movements].sort((a, b) => b.strength - a.strength)[0];
  if (!worst || worst.strength < 52) return;
  if (state.day - worst.lastResponseDay < 150) return;
  const autocratic = nation.laws.governance === 'absolute_monarchy' || nation.laws.voting === 'no_voting';
  const roll = rng(state);
  let action = 'ignore';
  if (worst.strength >= 68) {
    // Crisis: concede unless the demand is existential for the regime
    // (separatist independence / reactionary rollback) - then repress.
    action = (worst.type === 'separatism' || worst.type === 'reactionary')
      ? (roll < 0.72 ? 'repress' : 'concede')
      : (roll < (autocratic ? 0.45 : 0.78) ? 'concede' : 'repress');
  } else if (worst.strength >= 56) {
    action = autocratic ? (roll < 0.6 ? 'repress' : 'ignore') : (roll < 0.5 ? 'concede' : 'ignore');
  } else {
    action = autocratic && roll < 0.35 ? 'repress' : 'ignore';
  }
  if (worst.type === 'abolitionism' && action === 'concede') {
    const gate = { USA: 1860, CSA: 1905, BRA: 1882, SPA: 1868, FRA: 1848, POR: 1858, NLD: 1860 }[nation.id] ?? 1850;
    if ((state.date?.y ?? 1836) < gate) action = roll < 0.55 ? 'repress' : 'ignore';
  }
  if (action !== 'ignore' && nation.treasury < 60) action = 'ignore';
  respondToMovement(state, nation.id, worst.type, action);
}

function settleMovements(state, nation, provs) {
  const { targets } = movementTargets(state, nation, provs);
  const isPlayer = state.player === nation.id;
  for (const [type, target] of Object.entries(targets)) {
    let mv = nation.movements.find((m) => m.type === type);
    if (!mv) {
      if (target < 16) continue; // not yet a movement, just grumbling
      mv = { type, strength: Math.min(14, target * 0.4), stage: 'organizing', demand: '',
        monthsAtStage: 0, repression: 0, lastResponseDay: -9999, ignoredUntil: 0, revolutionCooldownUntil: 0 };
      nation.movements.push(mv);
      if (isPlayer) notify(state, `A ${MOVEMENT_DEFS[type].name} is organizing in ${nation.name}: ${demandFor(state, nation, type).label}.`, 'politics');
    }
    const demand = demandFor(state, nation, type);
    mv.demand = demand.label;
    mv.demandGroup = demand.group; mv.demandLaw = demand.lawId;
    mv.target = Math.round(target);
    // Repression backlash: yesterday's crackdown is tomorrow's recruiting
    // sergeant, decaying over ~2 years.
    const effectiveTarget = clamp(target + mv.repression * 0.55
      - movementFatigue(mv.monthsAtStage || 0, mv.strength), 0, 100);
    mv.repression = Math.max(0, mv.repression - 1.4);
    const ignored = state.day < (mv.ignoredUntil || 0);
    let delta = clamp((effectiveTarget - mv.strength) * 0.085, -3.2, 4.2);
    if (ignored && delta > 0) delta *= 1.55;
    const beforeStage = mv.stage;
    mv.strength = clamp(mv.strength + delta, 0, 100);
    mv.stage = movementStage(mv.strength);
    mv.monthsAtStage = mv.stage === beforeStage ? (mv.monthsAtStage || 0) + 1 : 0;
    mv.monthsHigh = mv.strength >= 55 ? (mv.monthsHigh || 0) + 1 : 0;
    if (isPlayer && mv.stage !== beforeStage && mv.strength >= 42) {
      notify(state, `The ${MOVEMENT_DEFS[type].name} escalates to ${STAGE_LABELS[mv.stage].toLowerCase()} (strength ${Math.round(mv.strength)}). Demand: ${mv.demand}.`, 'politics');
    }
    // Stage bite: protest radicalises, strikes cost output/treasury,
    // crisis shakes legitimacy and IG approval.
    if (mv.stage === 'protest') shiftRadicals(provs, 0.06);
    else if (mv.stage === 'strike') {
      shiftRadicals(provs, 0.15);
      nation.treasury -= 1.5 + mv.strength * 0.045;
      upsertModifier(state, nation, 'movement_strikes', 'Strikes and unrest', 45, { industry: -0.05, radicals: 0.015 });
    } else if (mv.stage === 'crisis' || mv.stage === 'revolution_risk') {
      // Sustained crisis compounds: ignoring a movement at strength 60+
      // for a year costs roughly triple the first month (strikes spread,
      // credit dries up, legitimacy bleeds). Concede or repress.
      const grind = 1 + Math.min(1.5, (mv.monthsHigh || 0) / 12);
      shiftRadicals(provs, (mv.stage === 'crisis' ? 0.18 : 0.3) * grind);
      nation.treasury -= (3 + mv.strength * 0.08) * grind;
      nation.legitimacy = clamp((nation.legitimacy ?? 60) - (mv.stage === 'crisis' ? 0.8 : 1.6) * grind, 0, 100);
      shiftIg(nation, MOVEMENT_DEFS[type].igs, -0.4);
      upsertModifier(state, nation, 'movement_crisis', 'Political crisis', 45, { industry: -0.09, trade: -0.06, radicals: 0.025 });
    }
    // Revolution trigger: sustained revolution-risk movement strength AND
    // a regime actually at risk - powerful angry IGs with radical member
    // pops (revolutionRisk), not bare radical % alone. Queued for
    // engine.resolveRevolutions (needs formNation / declareWar);
    // cooldown stops civil-war spam.
    if (mv.stage === 'revolution_risk' && mv.monthsAtStage >= 3
      && ((nation.revolutionRisk ?? 0) >= 30
        || ((nation.radicals || 0) > 34 && (nation.revolutionRisk ?? 0) >= 20))
      && state.day >= (mv.revolutionCooldownUntil || 0)
      && provs.length >= 1) {
      state.pendingRevolutions = state.pendingRevolutions || [];
      if (!state.pendingRevolutions.some((r) => r.nation === nation.id && r.type === type)) {
        state.pendingRevolutions.push({ nation: nation.id, type, day: state.day, strength: mv.strength });
        mv.revolutionCooldownUntil = state.day + 12 * 365;
        mv.strength = 42; mv.stage = 'protest'; mv.monthsAtStage = 0;
        notify(state, `REVOLUTION in ${nation.name}: the ${MOVEMENT_DEFS[type].name} takes to the streets and the regiments must choose.`, 'major');
        logEvent(state, 'Revolution', `The ${MOVEMENT_DEFS[type].name} rose in ${nation.name}.`, nation.id);
      }
    }
  }
  nation.movements = nation.movements.filter((m) => m.strength > 2.5 || (targets[m.type] || 0) > 16);
  // Legitimacy recovers slowly when no crisis is burning.
  const worstStage = nation.movements.reduce((s, m) => Math.max(s, m.strength), 0);
  if (worstStage < 42) nation.legitimacy = clamp((nation.legitimacy ?? 60) + 0.5, 0, 100);
}
function upsertModifier(state, nation, id, label, days, effects) {
  nation.modifiers = (nation.modifiers || []).filter((m) => m.id !== id);
  nation.modifiers.push({ id, label, untilDay: state.day + days, effects });
}

// ---------------- parties, elections, governments ----------------
export function hasElections(nation) {
  return ['landed_voting', 'census_suffrage', 'universal_suffrage'].includes(nation.laws.voting);
}
// Party support from IG clout/approval, movement strength, franchise shape
// and incumbent performance. Returns parties sorted by support (sum ~100).
export function computeParties(state, nation) {
  if (!hasElections(nation)) return [];
  const franchise = nation.laws.voting;
  const parties = Object.entries(PARTY_TEMPLATES).map(([id, tpl]) => {
    let support = 2;
    for (const ig of tpl.igs) {
      const entry = nation.igs?.[ig] || { clout: 0, approval: 0 };
      let weight = entry.clout * (1 + clamp(entry.approval, -60, 60) / 110);
      // Franchise shape: landed voting over-weights landowners; universal
      // suffrage finally counts trade-union/rural numbers.
      if (franchise === 'landed_voting' && ig === 'landowners') weight *= 1.9;
      if (franchise === 'landed_voting' && (ig === 'trade_unions' || ig === 'rural_folk')) weight *= 0.3;
      if (franchise === 'census_suffrage' && (ig === 'trade_unions' || ig === 'rural_folk')) weight *= 0.55;
      if (franchise === 'universal_suffrage' && (ig === 'trade_unions' || ig === 'rural_folk')) weight *= 1.45;
      support += Math.max(0, weight);
    }
    const mv = (nation.movements || []).find((m) => m.type === tpl.movement);
    if (mv) support += mv.strength * 0.16;
    // Incumbency: governments are rewarded/punished for SoL and order.
    if (nation.government?.partyId === id) {
      support *= clamp(0.82 + ((nation.solAvg ?? 14) - 12) * 0.03 - Math.max(0, (nation.radicals || 0) - 18) * 0.008, 0.55, 1.3);
    }
    return {
      id, name: PARTY_NAMES[nation.id]?.[id] || tpl.name, color: tpl.color,
      support, platform: { ...tpl.platform }, igs: [...tpl.igs],
      inGovernment: nation.government?.partyId === id
        || (nation.government?.coalition || []).includes(id),
    };
  });
  const total = parties.reduce((a, p) => a + p.support, 0) || 1;
  for (const p of parties) p.support = Math.round(p.support / total * 1000) / 10;
  return parties.sort((a, b) => b.support - a.support);
}

function platformDistance(a, b) {
  let d = 0;
  for (const group of Object.keys(a || {})) if (a[group] !== b?.[group]) d += 1;
  return d;
}
// Hold an election now (also called by the monthly settle every 4 years).
// Largest party governs; under 42% it needs a coalition partner, chosen by
// platform proximity. Opposition parties are recorded for approval effects.
export function holdElection(state, nationId, opts = {}) {
  const nation = typeof nationId === 'string' ? state.nations?.[nationId] : nationId;
  if (!nation?.alive) return { ok: false, msg: 'Nation does not exist.' };
  ensurePoliticsState(state, nation);
  if (!hasElections(nation)) {
    nation.parties = []; nation.government = null; nation.governmentParty = null;
    return { ok: false, msg: 'No elections under the current franchise.' };
  }
  const parties = computeParties(state, nation);
  nation.parties = parties;
  const winner = parties[0];
  const coalition = [winner.id];
  if (winner.support < 42) {
    const partner = parties.slice(1)
      .sort((a, b) => platformDistance(winner.platform, a.platform) - platformDistance(winner.platform, b.platform)
        || b.support - a.support)[0];
    if (partner) coalition.push(partner.id);
  }
  const govShare = parties.filter((p) => coalition.includes(p.id)).reduce((a, p) => a + p.support, 0);
  for (const p of parties) p.inGovernment = coalition.includes(p.id);
  const previous = nation.government?.partyId;
  nation.government = {
    partyId: winner.id, name: winner.name, coalition,
    opposition: parties.filter((p) => !coalition.includes(p.id)).map((p) => p.id),
    share: Math.round(govShare * 10) / 10, sinceDay: state.day,
  };
  nation.governmentParty = winner.name;
  nation.lastElectionDay = state.day;
  nation.legitimacy = clamp(38 + govShare * 0.75 + (franchiseLegitimacy(nation)), 5, 100);
  // Opposition approval effect: losing parties' IGs sour, winners' preen.
  for (const p of parties) shiftIg(nation, p.igs, p.inGovernment ? +4 : -3.5);
  if (!opts.quiet) {
    if (state.player === nation.id) {
      notify(state, `Election in ${nation.name}: ${winner.name} forms a ${coalition.length > 1 ? 'coalition ' : ''}government (${winner.support}%${coalition.length > 1 ? `, coalition ${Math.round(govShare)}%` : ''}).`, 'politics');
    }
    logEvent(state, 'Election', `${nation.name}: ${winner.name} wins ${winner.support}% and forms a government${previous && previous !== winner.id ? ' (change of government)' : ''}.`, nation.id);
  }
  return { ok: true, winner: winner.id, name: winner.name, support: winner.support, coalition, share: govShare };
}
function franchiseLegitimacy(nation) {
  return nation.laws.voting === 'universal_suffrage' ? 12
    : nation.laws.voting === 'census_suffrage' ? 7 : 2;
}

// Government composition bends law enactment: platform laws get a tailwind,
// anti-platform laws face the whips. Opposition counts for less. This is
// added to sim.lawSupport (IG-clout support), so AI law choice feels it too.
export function partyLawSupport(state, nation, group, lawId) {
  if (!nation || !hasElections(nation) || !nation.government) return 0;
  ensurePoliticsState(state, nation);
  // Parties are an aggregation of the same IG clout sim.lawSupport already
  // counts, so this is a whip/platform modifier, not a second full vote:
  // the old weights (gov 0.16 x support, clamp +-14) double-counted and
  // swamped IG support (WAL public_schools: IG -1.5, party -7.8, a mildly
  // opposed reform that debate momentum should grind through failed in
  // 9 months). Narrow franchises also whip less: a landed-voting assembly
  // is an oligarchic talking shop, universal suffrage a real mandate.
  const franchise = nation.laws.voting === 'universal_suffrage' ? 1
    : nation.laws.voting === 'census_suffrage' ? 0.8 : 0.5; // landed_voting
  let support = 0;
  for (const party of nation.parties || []) {
    const preferred = party.platform?.[group];
    if (!preferred) continue;
    const alignment = preferred === lawId ? 1 : nation.laws[group] === preferred ? -0.85 : -0.25;
    const weight = party.inGovernment ? 0.055 : 0.02;
    support += alignment * party.support * weight;
  }
  // A weak/illegitimate government cannot whip its own programme through.
  support *= franchise * clamp((nation.legitimacy ?? 60) / 70, 0.45, 1.25);
  return clamp(support, -5, 5);
}

function settleParties(state, nation) {
  if (!hasElections(nation)) {
    nation.parties = []; nation.government = null; nation.governmentParty = null;
    return;
  }
  // Refresh support monthly; seat a government on the 4-year cycle, when
  // the franchise first opens, or if the government has collapsed
  // (legitimacy in the gutter -> early election).
  nation.parties = computeParties(state, nation);
  const due = state.day - (nation.lastElectionDay ?? -1460) >= 1460;
  const collapsed = nation.government && (nation.legitimacy ?? 60) < 22
    && state.day - (nation.government.sinceDay || 0) > 365;
  if (!nation.government || due || collapsed) {
    holdElection(state, nation, { quiet: !nation.government && state.day < 60 });
    return;
  }
  // Keep government/opposition flags in sync with refreshed support list.
  for (const p of nation.parties) {
    p.inGovernment = (nation.government.coalition || [nation.government.partyId]).includes(p.id);
  }
  // Round 5: government/opposition approval is a named reason term in
  // igApprovalBreakdown (+3 in government / -2 in opposition); the old
  // monthly shiftIg drift is gone so approval stays a clean sum.
}

// ---------------- chartered companies ----------------
export function pickCompanyHq(state, nation, companyId) {
  const comp = COMPANIES[companyId];
  const provs = provincesOfNation(state, nation.id);
  if (!provs.length) return nation.capital || null;
  const scored = provs.map((p) => {
    let score = (p.pop || 0) / 900;
    for (const bid of comp?.buildings || []) {
      const b = p.buildings?.[bid];
      if (b) score += b.level * 3 * (0.4 + 0.6 * (b.employment ?? 0.8));
    }
    if (p.id === nation.capital) score += 1.2;
    if (p.port) score += p.port * 0.5;
    return { p, score };
  }).sort((a, b) => b.score - a.score);
  return scored[0].p.id;
}
export function initCompanyState(state, nation, companyId) {
  ensurePoliticsState(state, nation);
  if (!nation.companyState[companyId]) {
    nation.companyState[companyId] = {
      hq: pickCompanyHq(state, nation, companyId), prosperity: 45, level: 1,
      charteredDay: state.day || 0, dividendsPaid: 0,
    };
  }
  return nation.companyState[companyId];
}
export function companiesOf(state, nationId) {
  const nation = state.nations?.[nationId];
  if (!nation) return [];
  ensurePoliticsState(state, nation);
  return (nation.companies || []).map((cid) => ({
    id: cid, ...COMPANIES[cid], detail: COMPANY_DETAILS[cid] || {},
    state: nation.companyState[cid],
    effect: companyEffect(state, nation, cid),
  }));
}
// Unique effect of one chartered company at its current prosperity/level.
export function companyEffect(state, nation, companyId) {
  const comp = COMPANIES[companyId];
  const detail = COMPANY_DETAILS[companyId] || {};
  const cs = nation.companyState?.[companyId] || { prosperity: 45, level: 1 };
  const scale = (0.35 + clamp(cs.prosperity, 0, 100) / 100) * (0.7 + 0.3 * clamp(cs.level, 1, 5));
  return {
    throughput: (comp?.bonus || 0) * scale,
    prestigePerMonth: (detail.prestige || 0.03) * clamp(cs.prosperity, 0, 100) / 50 * cs.level,
    dividendPerMonth: (detail.dividend || 0.08) * clamp(cs.prosperity, 0, 100) * cs.level * 0.16,
    prosperity: cs.prosperity, level: cs.level, hq: cs.hq,
  };
}
// Total throughput bonus for a building from all chartered companies
// (sim.settleWeek hook: replaces the old flat comp.bonus).
export function companyThroughputBonus(state, nation, buildingId) {
  let bonus = 0;
  for (const cid of nation.companies || []) {
    if (COMPANIES[cid]?.buildings.includes(buildingId)) {
      bonus += companyEffect(state, nation, cid).throughput;
    }
  }
  return bonus;
}
export function expandCompany(state, nationId, companyId) {
  const nation = state.nations?.[nationId];
  const comp = COMPANIES[companyId];
  if (!nation?.alive || !comp) return { ok: false, msg: 'Unknown nation or company.' };
  ensurePoliticsState(state, nation);
  if (!(nation.companies || []).includes(companyId)) return { ok: false, msg: `${comp.name} is not chartered here.` };
  const cs = initCompanyState(state, nation, companyId);
  if (cs.level >= 5) return { ok: false, msg: `${comp.name} is already a level-5 combine.` };
  const cost = Math.round(comp.cost * 0.55 * cs.level);
  if (nation.treasury < cost) return { ok: false, msg: `Expanding ${comp.name} costs £${cost}k.` };
  nation.treasury -= cost;
  cs.level += 1;
  cs.prosperity = clamp(cs.prosperity + 5, 0, 100);
  // Branch offices follow the industry: HQ may move to the bigger centre.
  cs.hq = pickCompanyHq(state, nation, companyId);
  nation.prestige = clamp(nation.prestige + 1.5, 0, 150);
  notify(state, `${comp.name} expands to level ${cs.level} (HQ ${state.provinces[cs.hq]?.name || cs.hq}).`, 'company');
  return { ok: true, msg: `${comp.name} expanded to level ${cs.level} (£${cost}k).`, cost, level: cs.level };
}

function settleCompanies(state, nation, provs) {
  for (const cid of nation.companies || []) {
    const comp = COMPANIES[cid];
    if (!comp) continue;
    const cs = initCompanyState(state, nation, cid);
    // Prosperity feeds on relevant industry (levels x employment x profit),
    // output prices, HQ development and peace; blockade/war at HQ hurts.
    let industry = 0, profit = 0;
    for (const p of provs) {
      for (const bid of comp.buildings) {
        const b = p.buildings?.[bid];
        if (b) { industry += b.level * (b.employment ?? 0.8); profit += (b.profit || 0) * b.level; }
      }
    }
    const hq = state.provinces[cs.hq];
    const atWar = (state.wars || []).some((w) => w.attackers.includes(nation.id) || w.defenders.includes(nation.id));
    let target = 18 + Math.min(46, industry * 5.2) + clamp(profit * 2.2, -12, 18)
      + (hq ? clamp((hq.pop || 0) / 160, 0, 10) + (hq.marketAccess ?? 0.7) * 7 : 0)
      + (nation.tradeRoutes?.length || 0) * 1.1
      - (atWar ? 9 : 0) - (hq?.blockaded ? 16 : 0);
    target = clamp(target, 4, 97);
    cs.prosperity = clamp(cs.prosperity + (target - cs.prosperity) * 0.07, 0, 100);
    const effect = companyEffect(state, nation, cid);
    nation.treasury += effect.dividendPerMonth;
    cs.dividendsPaid = (cs.dividendsPaid || 0) + effect.dividendPerMonth;
    if (cs.prosperity > 62) nation.prestige = clamp(nation.prestige + effect.prestigePerMonth, 0, 150);
    // PM sponsorship: a prosperous, expanded company drags its HQ industry
    // one production method up the ladder even before the state has the
    // tech (company engineers, imported machinery, foreign foremen).
    if (cs.prosperity >= 62 && cs.level >= 2 && hq && rng(state) < 0.3) {
      for (const bid of comp.buildings) {
        const b = hq.buildings?.[bid];
        const pms = BUILDINGS[bid]?.pms || [];
        if (!b || pms.length < 2) continue;
        const idx = pms.findIndex((pm) => pm.id === b.pm);
        if (idx >= 0 && idx < pms.length - 1) {
          b.pm = pms[idx + 1].id;
          if (state.player === nation.id) {
            notify(state, `${comp.name} sponsors ${pms[idx + 1].name} at its ${hq.name} works.`, 'company');
          }
          break;
        }
      }
    }
  }
}

// ---------------- round 5: radicals/loyalists + IG approval ----------------
// Ian: "the radicals system should be more like victoria 3 and have
// interest groups that are upset instead." Two linked changes:
//
// (1) Radicals/loyalists are a FLOW, not a static SoL-gap share. Each month
// a province's pops radicalize in proportion to how fast their standard of
// living is FALLING (plus unmet needs, discrimination, slavery, tax and war
// pressure), loyalize when SoL RISES, and both stocks decay/assimilate
// (~2.5%/mo radicals, ~1.2%/mo loyalists) so yesterday's spike fades unless
// conditions keep feeding it. Formula (pp = percentage points of pops):
//   trend   = EMA of monthly SoL change (0.75 old + 0.25 new)
//   inflow  = 6.0*max(0,-trend)                    falling living standards
//           + 0.10*max(0,expectedSoL-sol)          unmet needs/expectations
//           + 0.06*max(0,10-sol)                   outright hardship
//           + 0.3*discrimination                   minority share x citizenship law
//           + 1.6*slaveShare + 2.2*max(0,tax-0.24) + 0.4*warExhaustion(0..1)
//           + 3.5*max(0,law/tech/modifier radical effects)
//   radicals += inflow*(1-radicals/110)            saturation
//             - radicals*(0.03 + 0.25*max(0,trend))    assimilation, faster
//                                                       when life improves
//   loyalists += [4.0*max(0,trend) + 0.05*max(0,sol-expectedSoL)
//             + 6.0*max(0,-radicalEffects)]*(1-loyalists/90)
//             - loyalists*0.012 - 3.0*max(0,-trend)   disillusionment
// Equilibrium: calm nation inflow ~0.25pp/mo -> ~8% radicals; prosperous
// ~0.03 -> ~1%; serfdom+autocracy+discrimination inflow ~0.9 -> ~25%
// before movement-crisis feedback, which saturates (see shiftRadicals).
// A SoL slide of 0.15/mo adds ~0.9pp/mo on top until it stops.
//
// (2) The player-facing politics layer is the interest groups. Approval is
// a sum of named reasons (laws loved/hated, member-pop SoL and radical
// share, taxes, war, government/opposition, recent grievances) that add up
// exactly; angry powerful IGs feed movements, legitimacy loss, law
// opposition and revolution risk (see revolutionRisk). Bare radical % is
// now a secondary stat: what matters is WHO is angry and how much clout
// and how many radical member pops stand behind them.

// Which professions belong to which IG (weights; a pop can be courted by
// more than one group, as in Vic3 where pops split political strength).
export const IG_MEMBERS = {
  landowners: { aristocrats: 1, farmers: 0.1 },
  industrialists: { capitalists: 1, engineers: 0.5 },
  intelligentsia: { clerks: 0.6, engineers: 0.5, bureaucrats: 0.4 },
  clergy: { clergy: 1 },
  military: { officers: 1, soldiers: 0.7 },
  rural_folk: { peasants: 1, farmers: 0.8, slaves: 0.5 },
  trade_unions: { craftsmen: 0.8, machinists: 1, laborers: 0.6 },
  petite_bourgeoisie: { shopkeepers: 1, craftsmen: 0.2, clerks: 0.2 },
};
// Province SoL is an average; strata live above/below it (Vic3 wealth
// levels, approximated). Applied to member SoL only, never to prov.sol.
const IG_SOL_OFFSET = {
  landowners: 6, industrialists: 5, intelligentsia: 2, clergy: 1,
  military: 1, rural_folk: -2, trade_unions: -1.5, petite_bourgeoisie: 1.5,
};
// How much each IG feels the tax rate (military/clergy are paid by it).
const IG_TAX_SENSITIVITY = {
  landowners: 0.7, industrialists: 1.2, intelligentsia: 0.6, clergy: 0.4,
  military: 0.2, rural_folk: 0.9, trade_unions: 0.8, petite_bourgeoisie: 1.1,
};
export const LAW_APPROVAL_WEIGHT = 2.2; // per igSupport point (-2..+2 per law)
// Ideology tags shown on IG cards (Vic3-style panel layout; descriptive,
// derived from each group's law-support profile in data.js).
export const IG_IDEOLOGIES = {
  landowners: ['Traditionalist', 'Agrarian', 'Authoritarian'],
  industrialists: ['Liberal', 'Free Trade', 'Industrial'],
  intelligentsia: ['Liberal', 'Reformist', 'Secular'],
  clergy: ['Devout', 'Traditionalist'],
  military: ['Militarist', 'Authoritarian', 'Nationalist'],
  rural_folk: ['Agrarian', 'Populist'],
  trade_unions: ['Socialist', 'Labour'],
  petite_bourgeoisie: ['Protectionist', 'Nationalist', 'Shopkeeper'],
};

function capitalCulture(state, nation) {
  if (nation._capCultureFor === nation.capital && nation._capCulture) return nation._capCulture;
  const cap = state.provinces?.[nation.capital];
  const top = cap ? Object.entries(cap.cultures || {}).sort((a, b) => b[1] - a[1])[0]?.[0] : null;
  nation._capCulture = top; nation._capCultureFor = nation.capital;
  return top;
}
export function discriminationFactor(nation) {
  const c = nation.laws?.religion_citizenship;
  return c === 'state_religion' ? 1.25 : c === 'tolerated_minorities' ? 0.9
    : c === 'separation_church_state' ? 0.7 : 0.45;
}

// Monthly radical/loyalist flow for one province. Called from
// sim.settleMonth after prov.sol moves; ctx carries the two things only
// sim knows (urban share, summed law/tech/modifier radical effects).
export function updateProvinceRadicals(state, prov, nation, ctx = {}) {
  const urbanShare = ctx.urbanShare ?? 0;
  const effectsRadicals = ctx.effectsRadicals ?? 0;
  if (prov.solPrev == null) { prov.solPrev = prov.sol; prov.solTrend = 0; }
  const dSol = prov.sol - prov.solPrev;
  prov.solPrev = prov.sol;
  prov.solTrend = (prov.solTrend || 0) * 0.75 + dSol * 0.25;
  const trend = prov.solTrend;
  const year = state.date?.y ?? 1836;
  // Rising expectations (kept from the old model): a stagnant SoL that
  // delighted 1836 radicalizes 1880.
  const expectedSol = 11.5 + (prov.literacy || 0) * 0.085
    + Math.max(0, year - 1850) * 0.035 + urbanShare * 2.2;
  const capCulture = capitalCulture(state, nation);
  const minorityShare = capCulture ? 1 - (prov.cultures?.[capCulture] || 0) : 0;
  const discrimination = clamp(minorityShare * discriminationFactor(nation), 0, 1);
  const slaveShare = (prov.professions?.slaves || 0) / Math.max(1, prov.pop || 1);
  const inflow = 6.0 * Math.max(0, -trend)
    + 0.10 * Math.max(0, expectedSol - prov.sol)
    + 0.06 * Math.max(0, 10 - prov.sol)
    + 0.3 * discrimination
    + 1.6 * slaveShare
    + 2.2 * Math.max(0, (nation.taxRate ?? 0.22) - 0.24)
    + 0.4 * (nation.warExhaustion || 0) // 0..1 scale
    + 3.5 * Math.max(0, effectsRadicals);
  const radicals = clamp(prov.radicals || 0, 0, 90);
  prov.radicals = clamp(radicals
    + inflow * (1 - radicals / 110)
    - radicals * (0.03 + 0.25 * Math.max(0, trend)), 0, 90);
  const loyalInflow = 4.0 * Math.max(0, trend)
    + 0.05 * Math.max(0, prov.sol - expectedSol)
    + 6.0 * Math.max(0, -effectsRadicals);
  const loyalists = clamp(prov.loyalists || 0, 0, 70);
  prov.loyalists = clamp(loyalists
    + loyalInflow * (1 - loyalists / 90)
    - loyalists * 0.012
    - 3.0 * Math.max(0, -trend), 0, 70);
  return prov;
}

// Member-pop aggregates per IG: pop, share of nation, SoL (with strata
// offset), radical/loyalist share among members. Province aggregates only
// (no per-pop objects); a province's radicals are apportioned to IGs by
// member weight, which is the documented approximation.
export function igMemberStats(state, nation, provs) {
  const totalPop = Math.max(1, provs.reduce((a, p) => a + (p.pop || 0), 0));
  const out = {};
  for (const ig of Object.keys(INTEREST_GROUPS)) {
    let pop = 0, solW = 0, radW = 0, loyW = 0, trendW = 0;
    for (const p of provs) {
      let members = 0;
      for (const [prof, w] of Object.entries(IG_MEMBERS[ig] || {})) {
        members += (p.professions?.[prof] || 0) * w;
      }
      if (members <= 0) continue;
      pop += members;
      solW += members * (p.sol ?? 14);
      radW += members * (p.radicals || 0);
      loyW += members * (p.loyalists || 0);
      trendW += members * (p.solTrend || 0);
    }
    out[ig] = {
      pop, share: pop / totalPop,
      sol: pop > 0 ? solW / pop + (IG_SOL_OFFSET[ig] || 0) : 14,
      radicals: pop > 0 ? radW / pop : 0,
      loyalists: pop > 0 ? loyW / pop : 0,
      solTrend: pop > 0 ? trendW / pop : 0,
    };
  }
  return out;
}

function atWar(state, nationId) {
  return (state.wars || []).some((w) => (w.attackers || []).includes(nationId)
    || (w.defenders || []).includes(nationId));
}
function lawOf(group, lawId) {
  return (LAW_GROUPS[group]?.laws || []).find((l) => l.id === lawId) || null;
}

// Approval as a sum of named reasons. Pure read (no state writes) so the
// UI and tests can call it; settleIgApproval() is what stores the result.
// opts.laws overrides nation.laws (appeasement prediction); opts.stats
// reuses a precomputed igMemberStats.
export function igApprovalBreakdown(state, nation, provs, ig, opts = {}) {
  const laws = opts.laws || nation.laws || {};
  const stats = (opts.stats || igMemberStats(state, nation, provs))[ig]
    || { pop: 0, share: 0, sol: 14, radicals: 0, loyalists: 0, solTrend: 0 };
  const entry = nation.igs?.[ig] || { clout: 0, approval: 0 };
  const reasons = [];
  const add = (label, value, kind) => {
    if (Number.isFinite(value) && Math.abs(value) >= 0.05) reasons.push({ label, value, kind });
  };
  // Laws loved/hated, one line per law group so the top grievance names
  // the actual law ("Serfdom -4.4"), not an abstract law-fit number.
  for (const [group, lawId] of Object.entries(laws)) {
    const law = lawOf(group, lawId);
    const support = law?.igSupport?.[ig] || 0;
    if (support) add(law.name, support * LAW_APPROVAL_WEIGHT, 'law');
  }
  add('Members\' standard of living', clamp((stats.sol - 14) * 1.1, -12, 12), 'sol');
  add('Living standards moving', clamp(stats.solTrend * 18, -8, 8), 'sol');
  add('Radicals among members', -clamp(Math.max(0, stats.radicals - 8) * 0.35, 0, 14), 'radicals');
  add('Loyalists among members', clamp(stats.loyalists * 0.12, 0, 6), 'loyalists');
  add('Tax burden', -Math.max(0, (nation.taxRate ?? 0.22) - 0.24) * 55
    * (IG_TAX_SENSITIVITY[ig] ?? 0.8), 'tax');
  if (ig === 'military') {
    add('Government funding', clamp(((nation.govSpending ?? 0.5) - 0.45) * 14, -6, 8), 'tax');
  }
  if (atWar(state, nation.id)) {
    const exhaustion = nation.warExhaustion || 0;
    if (ig === 'military') add('War footing', 4 - exhaustion * 5, 'war');
    else {
      add('War weariness', -exhaustion * 12
        - Math.max(0, 50 - (nation.warSupport ?? 100)) * 0.08, 'war');
    }
  }
  // Government/opposition (party-mediated; IGs of governing parties are
  // inside the tent, opposition IGs are not).
  if (nation.government && (nation.parties || []).length) {
    const govIgs = new Set();
    for (const p of nation.parties) if (p.inGovernment) for (const g of p.igs || []) govIgs.add(g);
    if (govIgs.size) add(govIgs.has(ig) ? 'In government' : 'In opposition',
      govIgs.has(ig) ? 3 : -2, 'government');
  }
  // Active modifiers (events/decisions/movement crisis) with radical
  // effects read as regime climate for every IG.
  let modifierEffect = 0;
  for (const m of nation.modifiers || []) {
    if (m.untilDay != null && m.untilDay < state.day) continue;
    modifierEffect += m.effects?.radicals || 0;
  }
  add('Decrees & recent events', clamp(-modifierEffect * 40, -6, 6), 'events');
  const grievance = entry.grievance || 0;
  add(grievance < 0 ? 'Recent grievances' : 'Recent favours', grievance, 'events');
  reasons.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const raw = reasons.reduce((a, r) => a + r.value, 0);
  const approval = clamp(raw, -60, 60);
  // Keep the books exact even at the clamp: the cap is itself a reason.
  if (approval !== raw) reasons.push({ label: 'Approval capped', value: approval - raw, kind: 'cap' });
  return { ig, approval, reasons, stats, clout: entry.clout || 0 };
}

// Monthly: fold external approval bumps into grievance, decay grievance,
// recompute every IG's approval from reasons, store the breakdown for UI.
export function settleIgApproval(state, nation, provs) {
  const stats = igMemberStats(state, nation, provs);
  nation.igs = nation.igs || {};
  for (const ig of Object.keys(INTEREST_GROUPS)) {
    const entry = nation.igs[ig] || (nation.igs[ig] = { clout: 5, approval: 0 });
    // Events/sim bump approval directly; anything approval moved beyond
    // our last computed base is a one-off favour/grievance.
    const external = (entry.approval || 0) - (entry._approvalBase ?? entry.approval ?? 0);
    entry.grievance = clamp(((entry.grievance || 0) + external) * 0.88, -45, 45);
    const bd = igApprovalBreakdown(state, nation, provs, ig, { stats });
    entry.approval = bd.approval;
    entry._approvalBase = bd.approval;
    entry.reasons = bd.reasons;
    entry.memberShare = bd.stats.share;
    entry.memberSol = bd.stats.sol;
    entry.memberRadicals = bd.stats.radicals;
    entry.memberLoyalists = bd.stats.loyalists;
  }
  return nation;
}

export function igMood(approval) {
  if (approval <= -25) return 'Furious';
  if (approval <= -12) return 'Angry';
  if (approval <= -4) return 'Unhappy';
  if (approval < 4) return 'Wary';
  if (approval < 12) return 'Content';
  if (approval < 25) return 'Pleased';
  return 'Loyal';
}
// Anger weighted by power: the sort key for the panel and the headline.
export function igAngerScore(entry) {
  return Math.max(0, -(entry?.approval || 0)) * (entry?.clout || 0);
}
export function mostAngryIg(nation) {
  let best = null;
  for (const ig of Object.keys(INTEREST_GROUPS)) {
    const entry = nation?.igs?.[ig];
    if (!entry) continue;
    const score = igAngerScore(entry);
    if (!best || score > best.score) best = { ig, entry, score };
  }
  return best && best.entry.approval < 0 ? best : null;
}

// What would appease this IG: the law changes (one per group) with the
// largest predicted approval gain, plus a tax cut if taxes are the wound.
// Prediction is exact for the law term: delta = (new-old support) x weight.
export function igAppeasement(state, nation, provs, ig) {
  const options = [];
  for (const [group, def] of Object.entries(LAW_GROUPS)) {
    const current = lawOf(group, nation.laws?.[group]);
    const curSupport = current?.igSupport?.[ig] || 0;
    for (const law of def.laws) {
      if (law.id === nation.laws?.[group]) continue;
      const delta = ((law.igSupport?.[ig] || 0) - curSupport) * LAW_APPROVAL_WEIGHT;
      if (delta > 0.5) {
        options.push({ kind: 'law', group, lawId: law.id, lawName: law.name,
          fromName: current?.name || nation.laws?.[group], delta });
      }
    }
  }
  options.sort((a, b) => b.delta - a.delta);
  const bestPerGroup = [];
  const seen = new Set();
  for (const o of options) {
    if (seen.has(o.group)) continue;
    seen.add(o.group); bestPerGroup.push(o);
    if (bestPerGroup.length >= 2) break;
  }
  const taxDelta = Math.min(Math.max(0, (nation.taxRate ?? 0.22) - 0.24), 0.05)
    * 55 * (IG_TAX_SENSITIVITY[ig] ?? 0.8);
  if (taxDelta > 1) {
    bestPerGroup.push({ kind: 'tax', label: 'Cut taxes 5 points', delta: taxDelta });
  }
  return bestPerGroup.sort((a, b) => b.delta - a.delta).slice(0, 3);
}

// Revolution risk 0..100, driven by powerful angry IGs with radical
// member pops behind them - not by the bare national radical share.
// The same 30% radicals spread across weak, mildly-unhappy IGs is a
// grumble; concentrated behind a furious 32%-clout landowner bloc it is
// a regime crisis. Movement strength adds street pressure on top.
export function revolutionRisk(state, nation, provs) {
  const stats = igMemberStats(state, nation, provs || provincesOfNation(state, nation.id));
  let angryPower = 0;
  for (const ig of Object.keys(INTEREST_GROUPS)) {
    const entry = nation.igs?.[ig];
    if (!entry) continue;
    const anger = Math.max(0, -(entry.approval || 0) - 10) / 50; // 0 at -10, 1 at -60
    if (!anger) continue;
    const memberRadicals = stats[ig]?.radicals ?? nation.radicals ?? 0;
    angryPower += (entry.clout || 0) * anger * (0.5 + memberRadicals / 40);
  }
  const worstMovement = (nation.movements || []).reduce((s, m) => Math.max(s, m.strength || 0), 0);
  const risk = angryPower * 1.6
    + Math.max(0, (nation.radicals || 0) - 15) * 0.5
    + Math.max(0, worstMovement - 55) * 0.35
    - (nation.loyalists || 0) * 0.25
    - Math.max(0, (nation.legitimacy ?? 60) - 50) * 0.15;
  return clamp(risk, 0, 100);
}

// Angry IGs bend law enactment beyond their static law preference: an IG
// already furious at the regime fights a law it hates harder, and pushes
// a law it loves as a lever against the status quo. Added to
// sim.lawSupport, so AI law choice (which reads lawSupport) feels it too.
export function igLawPressure(state, nation, group, lawId) {
  const law = lawOf(group, lawId);
  const current = lawOf(group, nation?.laws?.[group]);
  if (!law || !nation) return 0;
  let support = 0, totalClout = 0;
  for (const ig of Object.keys(INTEREST_GROUPS)) {
    const entry = nation.igs?.[ig];
    if (!entry) continue;
    const delta = (law.igSupport?.[ig] || 0) - (current?.igSupport?.[ig] || 0);
    totalClout += entry.clout || 0;
    const anger = clamp((-(entry.approval || 0) - 8) / 32, 0, 1);
    if (!anger || !delta) continue;
    support += delta * (entry.clout || 0) * anger * (delta < 0 ? 0.8 : 0.45);
  }
  return totalClout > 0 ? clamp(support / totalClout * 22, -6, 6) : 0;
}

// One-call report for the UI: IG cards sorted by anger x clout, the
// headline angry IG, revolution risk. Reads stored breakdowns when the
// monthly settle has run; recomputes live otherwise (new game / load).
export function igReport(state, nationId) {
  const nation = state.nations?.[nationId];
  if (!nation) return { cards: [], mostAngry: null, revolutionRisk: 0 };
  const provs = provincesOfNation(state, nationId);
  const stats = igMemberStats(state, nation, provs);
  const cards = Object.keys(INTEREST_GROUPS).map((ig) => {
    const entry = nation.igs?.[ig] || { clout: 0, approval: 0 };
    const bd = entry.reasons
      ? { approval: entry.approval, reasons: entry.reasons }
      : igApprovalBreakdown(state, nation, provs, ig, { stats });
    return {
      ig, name: INTEREST_GROUPS[ig].name, desc: INTEREST_GROUPS[ig].desc,
      ideologies: IG_IDEOLOGIES[ig] || [],
      clout: entry.clout || 0, approval: bd.approval, mood: igMood(bd.approval),
      angerScore: igAngerScore({ approval: bd.approval, clout: entry.clout || 0 }),
      reasons: bd.reasons, stats: stats[ig],
      appeasement: bd.approval < -4 ? igAppeasement(state, nation, provs, ig) : [],
    };
  }).sort((a, b) => b.angerScore - a.angerScore || b.clout - a.clout);
  const top = cards[0];
  return {
    cards,
    mostAngry: top && top.approval < 0 ? top : null,
    revolutionRisk: revolutionRisk(state, nation, provs),
    radicals: nation.radicals || 0, loyalists: nation.loyalists || 0,
  };
}

// ---------------- monthly settle (called from sim.settleMonth) ----------------
// hooks: { charterCompany(state, nationId, companyId) } for AI auto-charter.
export function settlePoliticsMonthly(state, owners, hooks = {}) {
  state.pendingRevolutions ||= [];
  for (const nation of Object.values(state.nations || {})) {
    if (!nation.alive || nation.playable === false) continue;
    const provs = owners?.[nation.id] || provincesOfNation(state, nation.id);
    if (!provs.length) continue;
    ensurePoliticsState(state, nation);
    const pop = provs.reduce((a, p) => a + (p.pop || 0), 0);
    const share = (prof) => pop > 0 ? provs.reduce((a, p) => a + (p.professions?.[prof] || 0), 0) / pop : 0;
    // Administrative resources (moved verbatim from sim.settlePolitics).
    const bureaucrats = share('bureaucrats') * pop;
    nation.admin = {
      bureaucracy: clamp(Math.round(bureaucrats * 0.15 * (0.5 + nation.govSpending) - provs.length * 1.15 - Object.keys(nation.laws || {}).length * 0.4), -60, 220),
      influence: clamp(Math.round(nation.prestige * 0.9 + nation.tradeRoutes.length * 6 + (nation.companies?.length || 0) * 8), 0, 220),
      authority: clamp(Math.round((nation.laws.governance === 'absolute_monarchy' ? 95
        : nation.laws.governance === 'constitutional_monarchy' ? 55 : 32)
        + nation.loyalists * 0.7 - nation.radicals * 0.5), 0, 220),
    };
    // Round 5: IG approval from reasons first, so movements, legitimacy
    // and revolution risk this month all read fresh anger.
    settleIgApproval(state, nation, provs);
    nation.revolutionRisk = revolutionRisk(state, nation, provs);
    // Legitimacy bleeds when powerful IGs are furious at the regime and
    // recovers when the powerful are content (on top of movement-crisis
    // drain and election resets).
    let legitimacyDelta = 0;
    for (const ig of Object.keys(INTEREST_GROUPS)) {
      const entry = nation.igs?.[ig];
      if (!entry) continue;
      legitimacyDelta -= (entry.clout || 0) * Math.max(0, -(entry.approval || 0) - 15) / 100 * 0.06;
      if ((entry.approval || 0) > 10) legitimacyDelta += (entry.clout || 0) * 0.004;
    }
    nation.legitimacy = clamp((nation.legitimacy ?? 60) + clamp(legitimacyDelta, -1.2, 0.35), 0, 100);
    settleMovements(state, nation, provs);
    if (state.player !== nation.id) aiRespondToMovements(state, nation);
    settleParties(state, nation);
    settleCompanies(state, nation, provs);
    // Auto-charter eligible companies when rich (observer/AI depth; the
    // player charters manually). Same gate as the old sim code.
    if (state.player !== nation.id && hooks.charterCompany) {
      for (const [cid, comp] of Object.entries(COMPANIES)) {
        if (comp.nations.includes(nation.id) && state.date.y >= comp.year
          && !(nation.companies || []).includes(cid) && (nation.companies || []).length < 3
          && nation.treasury > comp.cost * 2.4) {
          hooks.charterCompany(state, nation.id, cid);
          break;
        }
      }
    }
  }
  return state;
}

// ---------------- revolution resolution ----------------
// Formable successor states a revolution can proclaim through the existing
// secession machinery instead of a generic rebel regime.
const REVOLUTION_FORMABLES = {
  OTT: { separatist: 'BUL' },
  USA: { reactionary: 'CSA' },
  QIN: { socialist: 'TPG', separatist: 'TPG', liberalism: 'TPG' },
  EGY: { separatist: 'MAH', reactionary: 'MAH' },
};
export function revolutionProvinces(state, nation, type) {
  const provs = provincesOfNation(state, nation.id);
  if (provs.length <= 1) return [];
  const cap = state.provinces[nation.capital] || provs[0];
  const capCulture = Object.entries(cap.cultures || {}).sort((a, b) => b[1] - a[1])[0]?.[0];
  const totalPop = provs.reduce((a, p) => a + (p.pop || 0), 0);
  let scored;
  if (type === 'separatist') {
    scored = provs.filter((p) => p.id !== nation.capital)
      .map((p) => ({ p, score: 1 - (p.cultures?.[capCulture] || 0) + (p.radicals || 0) / 220 }))
      .filter((x) => x.score > 0.42)
      .sort((a, b) => b.score - a.score);
  } else {
    scored = provs.filter((p) => p.id !== nation.capital)
      .map((p) => ({ p, score: (p.radicals || 0) + (p.pop || 0) / 260 }))
      .sort((a, b) => b.score - a.score);
  }
  const chosen = [];
  let chosenPop = 0;
  for (const { p } of scored) {
    if (chosen.length >= Math.max(1, Math.floor(provs.length * 0.45))) break;
    if (chosenPop + (p.pop || 0) > totalPop * 0.46 && chosen.length) break;
    chosen.push(p.id);
    chosenPop += p.pop || 0;
  }
  return chosen;
}

function rebelRegime(state, nation, type, provIds) {
  const id = `REV_${nation.id}_${Math.floor(state.day / 365)}`;
  if (state.nations[id]?.alive) return id;
  const adj = { liberalism: 'Liberal', chartism: 'Suffrage', suffrage: 'Democratic',
    socialism: 'Socialist', abolitionism: 'Abolitionist', separatist: 'National',
    reactionary: 'Restoration' }[type] || 'Revolutionary';
  const rebel = JSON.parse(JSON.stringify(nation));
  rebel.id = id;
  rebel.name = `${adj} ${nation.name}`;
  rebel.capital = provIds[0];
  rebel.treasury = Math.max(150, nation.treasury * 0.22);
  rebel.prestige = clamp(nation.prestige * 0.5, 5, 80);
  rebel.infamy = 0; rebel.warExhaustion = 0;
  rebel.suzerain = null; rebel.customsUnion = null;
  rebel.lawEnactment = null; rebel.constructionQueue = [];
  rebel.tradeRoutes = []; rebel.movements = []; rebel.parties = [];
  rebel.government = null; rebel.governmentParty = null;
  rebel.companies = []; rebel.companyState = {};
  rebel.objectivesDone = []; rebel.decisionsTaken = [];
  rebel.mobilized = false; rebel.alive = true; rebel.playable = true;
  rebel.rebelOf = nation.id; rebel.rebelMovement = type;
  // The regime enacts its movement's demand on day one.
  const demand = demandFor(state, nation, type);
  if (demand.group && demand.lawId) rebel.laws[demand.group] = demand.lawId;
  if (type === 'reactionary') { rebel.laws.governance = 'absolute_monarchy'; rebel.laws.voting = 'landed_voting'; }
  if (type === 'socialism') rebel.laws.economy = 'interventionism';
  state.nations[id] = rebel;
  for (const pid of provIds) {
    const p = state.provinces[pid];
    p.owner = id; p.controller = id; p.occupation = 0;
    p.radicals = clamp((p.radicals || 0) * 0.55, 0, 90);
    p.loyalists = clamp((p.loyalists || 0) + 8, 0, 70);
  }
  // Regiments stationed in rebel provinces defect; if none do, the
  // movement arms its own brigades (military.seedFormedNationArmies would
  // also raise militia, but a revolution cannot wait a month).
  const idSet = new Set(provIds);
  let defected = 0;
  for (const army of Object.values(state.armies || {})) {
    if (army.nation === nation.id && idSet.has(army.province)) { army.nation = id; defected += army.brigades.length; }
  }
  for (const fleet of Object.values(state.fleets || {})) {
    if (fleet.nation === nation.id && idSet.has(fleet.province)) fleet.nation = id;
  }
  if (defected < 2) {
    const armyId = `army${state.nextId++}`;
    const brigades = [0, 1, 2].map(() => ({
      type: 'infantry', strength: 2600, org: 42, home: provIds[0], reserve: false, readyDay: state.day,
    }));
    state.armies[armyId] = {
      id: armyId, nation: id, province: provIds[0], name: `${adj} Army`,
      general: null, brigades, move: null, inBattle: null, stance: 'normal',
      enteredDay: state.day, riverCrossing: false, shattered: false,
    };
  }
  nation.treasury -= rebel.treasury * 0.5;
  return id;
}

// Resolve queued revolutions. hooks: { formNation, declareWar } from
// sim/military (engine passes them; tests can too). Without hooks the
// queue is left intact and reported, never silently dropped.
export function resolveRevolutions(state, hooks = {}) {
  const queue = state.pendingRevolutions || [];
  const results = [];
  if (!queue.length) return results;
  if (!hooks.declareWar) return [{ ok: false, msg: 'declareWar hook missing; revolutions remain queued.' }];
  state.pendingRevolutions = [];
  for (const rev of queue) {
    const nation = state.nations[rev.nation];
    if (!nation?.alive) continue;
    ensurePoliticsState(state, nation);
    const provIds = revolutionProvinces(state, nation, rev.type);
    if (!provIds.length) {
      // One-province state: palace revolution / regime change, no civil war.
      const demand = demandFor(state, nation, rev.type);
      if (demand.group && demand.lawId) nation.laws[demand.group] = demand.lawId;
      nation.legitimacy = 45;
      shiftRadicals(provincesOfNation(state, nation.id), -14);
      notify(state, `Palace revolution in ${nation.name}: the ${MOVEMENT_DEFS[rev.type].name} seizes the ministry.`, 'major');
      results.push({ ok: true, nation: rev.nation, type: rev.type, regimeChange: true });
      continue;
    }
    let rebelId = null;
    const formable = REVOLUTION_FORMABLES[rev.nation]?.[rev.type];
    if (formable && hooks.formNation && !state.nations[formable]?.alive
      && NATIONS[formable] && provIds.includes(NATIONS[formable].capital)
      && state.provinces[NATIONS[formable].capital]?.owner === rev.nation) {
      const res = hooks.formNation(state, [rev.nation], formable, provIds);
      if (res?.ok) rebelId = formable;
    }
    if (!rebelId) rebelId = rebelRegime(state, nation, rev.type, provIds);
    const war = hooks.declareWar(state, rebelId, rev.nation,
      { nation: rebelId, type: 'independence', target: rev.nation });
    notify(state, `Civil war in ${nation.name}: ${state.nations[rebelId].name} proclaims itself in ${provIds.length} province(s) and takes up arms.`, 'major');
    logEvent(state, 'Civil war', `${state.nations[rebelId].name} rose against ${nation.name} (${MOVEMENT_DEFS[rev.type].name}).`, rev.nation);
    results.push({ ok: !!war?.ok, nation: rev.nation, type: rev.type, rebel: rebelId, provinces: provIds, warId: war?.warId });
  }
  return results;
}
