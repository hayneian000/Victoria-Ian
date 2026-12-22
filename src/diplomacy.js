// Pax Industria diplomacy layer (SPEC §6, §7.8, §9, §10).
//
// Diplomatic plays are the normal bridge to war: startPlay -> backers join ->
// visible mobilization -> escalation 100 = war with the play's goals, or one
// side backs down and concedes the primary goal without a shot. A play war
// costs discounted infamy (40% refunded after military.declareWar charges it)
// and backers are committed. Declaring war DIRECTLY via military.declareWar
// (casus belli, no play) remains legal but pays full infamy and gives allies
// and guarantors a reason to stay out — that asymmetry is intentional.
//
// Pure JS, Node-testable, no DOM, no Math.random: randomness comes from
// sim.rng(state) (deterministic LCG on state.rngState), with a seeded LCG
// fallback. Every function guards missing nations/provinces/APIs.
//
// Test/coordinator injection: state.diplomacyHooks may override any of
// { declareWar, mobilize, orderMove, makePeace, addWarGoal, rankings }.
// Defaults are the real military.js / sim.js functions, called guarded.
import * as SIM from './sim.js';
import * as MIL from './military.js';
import * as DATA from './data.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const round1 = (v) => Math.round(v * 10) / 10;

export const PACT_TYPES = ['alliance', 'defensive', 'guarantee', 'trade',
  'customs_union', 'military_access', 'protectorate', 'dominion', 'puppet', 'colony'];
export const SUBJECT_PACTS = ['protectorate', 'dominion', 'puppet', 'colony'];
// Directional pacts: a = senior party (overlord / guarantor), b = junior.
const DIRECTIONAL = new Set([...SUBJECT_PACTS, 'guarantee']);
export const FRONT_ORDERS = ['manual', 'defend', 'advance', 'hold'];

// War tolerance by interest group (SPEC §9: Armed Forces fight on, Trade
// Unions / Rural Folk want peace). Keys cover data.js ids + spec aliases.
export const IG_WAR_TOLERANCE = {
  military: 95, armed_forces: 95, landowners: 70, petite_bourgeoisie: 65,
  industrialists: 55, clergy: 50, devout: 50, intelligentsia: 45,
  rural_folk: 35, trade_unions: 30,
};
const GOAL_ALIASES = {
  annex: 'annex_state', take_state: 'annex_state', conquer: 'annex_state',
  make_puppet: 'puppet', puppet_state: 'puppet', make_protectorate: 'protectorate',
  force_law: 'law_change', change_law: 'law_change', impose_law: 'law_change',
  concede_treaty_port: 'treaty_port', port: 'treaty_port',
  independence: 'independence', break_suzerainty: 'independence',
};
// Goal types military.makePeace already knows how to apply.
const MILITARY_GOALS = new Set(['annex_state', 'humiliate', 'reparations', 'liberate']);

// ---------- plumbing ----------
function hooks(state) { return state?.diplomacyHooks || {}; }
function hookFn(state, name, fallback) {
  const h = hooks(state)[name];
  return typeof h === 'function' ? h : fallback;
}
function rng(state) {
  if (typeof SIM.rng === 'function') {
    try { const r = SIM.rng(state); if (isNum(r)) return clamp(r, 0, 0.999999); } catch { /* fallback */ }
  }
  state.rngState = (Math.imul((state.rngState || state.seed || 1836) >>> 0, 1664525) + 1013904223) >>> 0;
  return state.rngState / 4294967296;
}
function notify(state, text, kind = 'diplomacy') {
  if (typeof SIM.addNotification === 'function' && Array.isArray(state.notifications)) {
    try { SIM.addNotification(state, text, kind); return; } catch { /* fall through */ }
  }
  (state.notifications ||= []).push({ day: state.day || 0, text, kind });
}
function nation(state, id) { return state?.nations?.[id] || null; }
function alive(state, id) { const n = nation(state, id); return !!n && n.alive !== false; }
function nationName(state, id) { return nation(state, id)?.name || DATA.NATIONS?.[id]?.name || id; }
function provincesList(state) { return Object.values(state?.provinces || {}); }
function provincesOwned(state, id) { return provincesList(state).filter((p) => p.owner === id); }
function newId(state, prefix) {
  if (!isNum(state.nextId)) state.nextId = 1;
  return `${prefix}${state.nextId++}`;
}

export function getRelation(state, a, b) {
  const r = state?.relations || {};
  return r[`${a}|${b}`] ?? r[`${b}|${a}`] ?? 0;
}
export function addRelation(state, a, b, delta) {
  if (!a || !b || a === b) return 0;
  state.relations ||= {};
  // Relations are symmetric: one value per pair, written both ways, so no
  // reader ever sees a stale one-directional attitude.
  const v = clamp(getRelation(state, a, b) + delta, -200, 200);
  state.relations[`${a}|${b}`] = v;
  state.relations[`${b}|${a}`] = v;
  return v;
}
export function setRelation(state, a, b, value) {
  if (!a || !b || a === b) return 0;
  state.relations ||= {};
  const v = clamp(value, -200, 200);
  state.relations[`${a}|${b}`] = v;
  state.relations[`${b}|${a}`] = v;
  return v;
}

// ---------- diplomatic focus (round 4) ----------
// Your envoys court ONE nation at a time: relations +2/month, up to a
// +100 ceiling from focus alone, for £2k/month in missions and gifts.
// Switching target is free but the new mission needs a month to set up
// (no gain that month) and accumulated progress resets. Player-facing
// tool; the AI does not use it, so observer balance is untouched.
export const FOCUS_GAIN_PER_MONTH = 2;
export const FOCUS_CAP = 100;
export const FOCUS_UPKEEP = 2;
export function diplomaticFocus(state, nationId) {
  return state?.diploFocus?.[nationId] || null;
}
export function setDiplomaticFocus(state, nationId, targetId) {
  ensure(state);
  if (!alive(state, nationId) || !alive(state, targetId) || nationId === targetId) {
    return { ok: false, msg: 'That nation cannot be courted.' };
  }
  state.diploFocus ||= {};
  const prev = state.diploFocus[nationId];
  if (prev?.target === targetId) return { ok: true, msg: `Envoys already court ${nationName(state, targetId)}.`, focus: prev };
  const rel = getRelation(state, nationId, targetId);
  state.diploFocus[nationId] = { target: targetId, sinceDay: state.day || 0,
    gained: 0, startRel: rel, setupUntilDay: (state.day || 0) + (prev ? 30 : 0), capped: rel >= FOCUS_CAP };
  const msg = prev
    ? `Envoys recalled from ${nationName(state, prev.target)} and dispatched to ${nationName(state, targetId)}. The new mission needs a month to set up; then relations rise +${FOCUS_GAIN_PER_MONTH}/month (upkeep £${FOCUS_UPKEEP}k/month).`
    : `Envoys dispatched to ${nationName(state, targetId)} — relations will rise +${FOCUS_GAIN_PER_MONTH}/month, up to +${FOCUS_CAP} (upkeep £${FOCUS_UPKEEP}k/month).`;
  if (nationId === state.player) {
    notify(state, msg, 'diplomacy');
    (state.eventLog ||= []).push({ day: state.day || 0, date: state.date ? { ...state.date } : null,
      title: 'Diplomatic focus', text: msg, nation: nationId, eventId: 'diplo-focus' });
  }
  return { ok: true, msg, focus: state.diploFocus[nationId] };
}
export function clearDiplomaticFocus(state, nationId) {
  const prev = state?.diploFocus?.[nationId];
  if (!prev) return { ok: false, msg: 'No diplomatic focus is set.' };
  delete state.diploFocus[nationId];
  const msg = `Envoys recalled from ${nationName(state, prev.target)}. Relations there will no longer rise from focus (gained +${prev.gained} while focused).`;
  if (nationId === state.player) notify(state, msg, 'diplomacy');
  return { ok: true, msg };
}
// Monthly tick (engine, on the 1st). Returns changes for UI/tests.
export function tickDiplomaticFocus(state) {
  const changes = [];
  if (!state?.diploFocus) return changes;
  for (const [nationId, f] of Object.entries(state.diploFocus)) {
    if (!alive(state, nationId) || !alive(state, f.target)) { delete state.diploFocus[nationId]; continue; }
    if ((state.day || 0) < (f.setupUntilDay || 0)) continue;
    const n = nation(state, nationId);
    const rel = getRelation(state, nationId, f.target);
    if (rel >= FOCUS_CAP) {
      if (!f.capped) {
        f.capped = true;
        if (nationId === state.player) {
          notify(state, `Relations with ${nationName(state, f.target)} are maxed by focus (+${FOCUS_CAP}). Point your envoys elsewhere, or use gifts and pacts to go further.`, 'diplomacy');
          (state.eventLog ||= []).push({ day: state.day || 0, date: state.date ? { ...state.date } : null,
            title: 'Diplomatic focus complete', text: `Relations with ${nationName(state, f.target)} reached the focus ceiling of +${FOCUS_CAP}.`, nation: nationId, eventId: 'diplo-focus-cap' });
        }
      }
      continue;
    }
    if ((n.treasury || 0) < FOCUS_UPKEEP) {
      if (!f.broke) { f.broke = true; if (nationId === state.player) notify(state, `The treasury cannot fund the mission to ${nationName(state, f.target)} (£${FOCUS_UPKEEP}k/month) — relations are not rising.`, 'diplomacy'); }
      continue;
    }
    f.broke = false;
    n.treasury -= FOCUS_UPKEEP;
    const gain = Math.min(FOCUS_GAIN_PER_MONTH, FOCUS_CAP - rel);
    const after = addRelation(state, nationId, f.target, gain);
    f.gained += gain;
    if (after >= FOCUS_CAP && !f.capped && nationId === state.player) {
      notify(state, `Relations with ${nationName(state, f.target)} are maxed by focus (+${FOCUS_CAP}). Point your envoys elsewhere, or use gifts and pacts to go further.`, 'diplomacy');
    }
    f.capped = after >= FOCUS_CAP;
    changes.push({ nation: nationId, target: f.target, before: rel, after });
    if (nationId === state.player && [25, 50, 75].some(m => rel < m && after >= m)) {
      notify(state, `Relations with ${nationName(state, f.target)} reached +${Math.round(after)} (diplomatic focus, +${FOCUS_GAIN_PER_MONTH}/month).`, 'diplomacy');
    }
  }
  return changes;
}
// Why relations sit where they do, for tooltips.
export function relationBreakdown(state, a, b) {
  ensure(state);
  const rel = getRelation(state, a, b);
  const rows = [{ label: 'Current relations', value: Math.round(rel) }];
  const f = diplomaticFocus(state, a);
  if (f?.target === b) rows.push({ label: 'Diplomatic focus', value: `+${FOCUS_GAIN_PER_MONTH}/month to +${FOCUS_CAP}` });
  for (const p of state.pacts.filter(p => (p.a === a && p.b === b) || (p.a === b && p.b === a))) {
    rows.push({ label: `${p.type.replace(/_/g, ' ')} pact`, value: 'in force' });
  }
  if (overlordOf(state, a) === b) rows.push({ label: 'Suzerain', value: 'you pay tribute' });
  if (overlordOf(state, b) === a) rows.push({ label: 'Your subject', value: 'pays you tribute' });
  rows.push({ label: 'Their attitude', value: attitudeOf(state, b, a) });
  return rows;
}
// Acceptance model for pact offers, shown BEFORE clicking.
export function pactAcceptance(state, a, b, type) {
  ensure(state);
  const rel = getRelation(state, a, b);
  const att = attitudeOf(state, b, a);
  const ratio = nationStrength(state, a) / Math.max(0.1, nationStrength(state, b));
  const infamy = nation(state, a)?.infamy || 0;
  const reasons = [];
  let score = { alliance: -20, defensive: -5, guarantee: 10, trade: 25, customs_union: -10, military_access: 0 }[type] ?? 0;
  score += rel * 0.7;
  reasons.push(`Relations ${Math.round(rel)} (${rel >= 40 ? 'warm' : rel >= 0 ? 'correct' : 'cold'})`);
  if (att === 'friendly') { score += 20; reasons.push('They regard you as friendly'); }
  if (att === 'hostile' || att === 'belligerent') { score -= 45; reasons.push(`They regard you as ${att}`); }
  if (type === 'alliance' || type === 'defensive') {
    if (ratio > 1.4) { score += 12; reasons.push('Your strength makes you a valuable ally'); }
    if (ratio < 0.4) { score -= 18; reasons.push('You look too weak to be worth an alliance'); }
  }
  if (infamy > 10) { score -= infamy; reasons.push(`Your infamy (${Math.round(infamy)}) frightens them`); }
  if (hasPact(state, a, b, type)) return { chance: 0, label: 'Already signed', reasons: ['This pact already exists'] };
  const chance = clamp(Math.round(50 + score), 2, 97);
  const label = chance >= 75 ? 'Likely to accept' : chance >= 50 ? 'Uncertain' : chance >= 25 ? 'Unlikely' : 'Almost certain refusal';
  return { chance, label, reasons };
}
export function proposePact(state, a, b, type) {
  ensure(state);
  const acc = pactAcceptance(state, a, b, type);
  if (acc.chance <= 0) return { ok: false, msg: acc.label, ...acc };
  const roll = rng(state) * 100;
  if (roll < acc.chance) {
    const r = signPact(state, a, b, type);
    return { ...r, accepted: r.ok, chance: acc.chance,
      msg: r.ok ? `${nationName(state, b)} accepts: ${type.replace(/_/g, ' ')} pact signed. Relations ${Math.round(getRelation(state, a, b))}.` : r.msg };
  }
  addRelation(state, a, b, -5);
  const msg = `${nationName(state, b)} refuses the ${type.replace(/_/g, ' ')} pact (${acc.label.toLowerCase()}, ~${acc.chance}%): ${acc.reasons.join('; ')}. Relations slip to ${Math.round(getRelation(state, a, b))}. Improve relations (focus, gifts) and ask again.`;
  if (a === state.player) {
    notify(state, msg, 'diplomacy');
    (state.eventLog ||= []).push({ day: state.day || 0, date: state.date ? { ...state.date } : null,
      title: 'Pact refused', text: msg, nation: a, eventId: 'pact-refused' });
  }
  return { ok: false, accepted: false, chance: acc.chance, msg };
}

// Ensure diplomacy state exists; seed protectorate pacts from suzerainty in
// data (WAL/MOL/SRB/EGY -> OTT at start). Idempotent; safe to call any time.
export function initDiplomacy(state) {
  if (!state || typeof state !== 'object') return state;
  state.plays ||= []; state.pacts ||= []; state.wars ||= [];
  state.armies ||= {}; state.fleets ||= {}; state.battles ||= {};
  state.relations ||= {}; state.notifications ||= []; state.truces ||= [];
  state.generalPopularity ||= {};
  if (!isNum(state.day)) state.day = 0;
  if (!isNum(state.nextId)) state.nextId = 1;
  // Suzerainty cleared by an event/decision/peace (n.suzerain = null) must
  // also dissolve the protectorate pact, or overlordOf() resurrects it.
  state.pacts = state.pacts.filter((pact) => {
    if (!SUBJECT_PACTS.includes(pact.type)) return true;
    const subject = nation(state, pact.b);
    if (!subject || subject.alive === false) return false;
    return subject.suzerain === pact.a || subject.overlord === pact.a;
  });
  for (const n of Object.values(state.nations || {})) {
    if (n.warSupport == null) n.warSupport = 100;
    const suz = n.suzerain || n.overlord || null;
    if (!suz || suz === n.id || !alive(state, suz) || n.alive === false) continue;
    const existing = state.pacts.find((p) => SUBJECT_PACTS.includes(p.type) && p.b === n.id);
    if (!existing) {
      state.pacts.push({ id: newId(state, 'pact'), type: 'protectorate', a: suz, b: n.id, sinceDay: state.day });
    } else if (existing.a !== suz) {
      existing.a = suz; // suzerainty changed hands (event/formable): pact follows
    }
  }
  state._diplomacyInit = true;
  state._diplomacySyncDay = state.day;
  return state;
}
function ensure(state) {
  // Perf: initDiplomacy rescans every nation/pact; after first init the
  // suzerainty-pact sync only needs to run when a caller explicitly calls
  // initDiplomacy (observer/UI start, tests). ensure() is called daily
  // (tickPlays) and per query, so keep it to cheap defaults.
  if (state && state._diplomacyInit && Array.isArray(state.plays) && Array.isArray(state.pacts)
      && !(state.day % 7 === 0 && state._diplomacySyncDay !== state.day)) {
    // (weekly fall-through to full init keeps suzerainty-pact sync fresh)
    state.wars ||= []; state.armies ||= {}; state.fleets ||= {}; state.battles ||= {};
    state.relations ||= {}; state.notifications ||= []; state.truces ||= [];
    state.generalPopularity ||= {};
    if (!isNum(state.day)) state.day = 0;
    if (!isNum(state.nextId)) state.nextId = 1;
    return state;
  }
  return initDiplomacy(state);
}

// ---------- power ranking & attitude (SPEC §6) ----------
function fallbackScore(state, id) {
  const n = nation(state, id);
  if (!n) return 0;
  const provs = provincesOwned(state, id);
  const pop = provs.reduce((s, p) => s + (p.pop || 0), 0);
  return (n.prestige || 0) + provs.length * 3 + pop / 60 + (n.gdp || 0) / 160;
}
// Cached per day: rankings() is O(nations^2) and tickPlays asks often.
function rankMap(state) {
  const cache = state._diplomacyRankCache;
  if (cache && cache.day === state.day && cache.count === Object.keys(state.nations || {}).length) {
    return cache.map;
  }
  let order = null;
  const rankingsFn = hookFn(state, 'rankings', SIM.rankings);
  if (typeof rankingsFn === 'function') {
    try {
      const r = rankingsFn(state);
      if (Array.isArray(r) && r.length) order = r.map((s) => s.id).filter(Boolean);
    } catch { order = null; }
  }
  if (!order) {
    order = Object.values(state.nations || {}).filter((n) => n.alive !== false)
      .map((n) => n.id).sort((x, y) => fallbackScore(state, y) - fallbackScore(state, x));
  }
  const map = {};
  order.forEach((id, i) => { map[id] = i + 1; });
  state._diplomacyRankCache = { day: state.day, count: Object.keys(state.nations || {}).length, map };
  return map;
}
export function powerRank(state, nationId) {
  ensure(state);
  const n = nation(state, nationId);
  if (!n || n.alive === false) return 'Unrecognized';
  const provs = provincesOwned(state, nationId).length;
  if (n.recognized === false || n.unrecognized || /decentral|unrecogn/i.test(n.govType || '')) return 'Unrecognized';
  if (!provs) return 'Unrecognized';
  const rank = rankMap(state)[nationId] || 999;
  if (rank <= 8) return 'Great Power';
  if (rank <= 16) return 'Major';
  if ((n.prestige || 0) < 8 && provs <= 3) return 'Unrecognized';
  return 'Minor';
}
export function isRecognized(state, nationId) { return powerRank(state, nationId) !== 'Unrecognized'; }

// Rough comparable strength for AI decisions (brigades + fleets + prestige).
export function nationStrength(state, nationId) {
  ensure(state);
  if (!alive(state, nationId)) return 0;
  let s = 0;
  if (typeof MIL.militaryScore === 'function' && !hooks(state).militaryScore) {
    try { s = MIL.militaryScore(state, nationId) || 0; } catch { s = 0; }
  }
  if (!s) {
    for (const army of Object.values(state.armies)) {
      if (army.nation !== nationId) continue;
      for (const b of army.brigades || []) s += clamp((b.strength || 0) / 3000, 0, 1.5);
    }
    for (const fleet of Object.values(state.fleets)) {
      if (fleet.nation === nationId) s += (fleet.ships || 0) * 0.35;
    }
  }
  const n = nation(state, nationId);
  return s + (n.prestige || 0) / 25 + provincesOwned(state, nationId).length * 0.15 + 1;
}

export function attitudeOf(state, a, b) {
  ensure(state);
  if (!alive(state, a) || !alive(state, b) || a === b) return 'cautious';
  if (overlordOf(state, b) === a) return 'protective';
  if (state.pacts.some((p) => p.type === 'guarantee' && p.a === a && p.b === b)) return 'protective';
  const rel = getRelation(state, a, b);
  const ratio = nationStrength(state, a) / Math.max(0.1, nationStrength(state, b));
  const atWar = typeof MIL.atWar === 'function'
    ? (() => { try { return MIL.atWar(state, a, b); } catch { return false; } })()
    : state.wars.some((w) => (w.attackers.includes(a) && w.defenders.includes(b))
      || (w.attackers.includes(b) && w.defenders.includes(a)));
  if (atWar) return 'belligerent';
  if (rel <= -100 && ratio > 0.8) return 'belligerent';
  const allied = state.pacts.some((p) => ['alliance', 'defensive', 'customs_union'].includes(p.type)
    && ((p.a === a && p.b === b) || (p.a === b && p.b === a)));
  if (allied || rel >= 60) return 'friendly';
  if (rel <= -50) return 'hostile';
  if (overlordOf(state, a) === b) return rel >= 0 ? 'friendly' : 'cautious';
  if (ratio < 0.5) return 'cautious'; // much weaker: tread carefully
  if (rel >= 25) return 'friendly';
  return 'cautious';
}

// ---------- pacts & subjects ----------
function pactMatches(p, a, b, type) {
  if (type && p.type !== type) return false;
  if (DIRECTIONAL.has(p.type)) return p.a === a && p.b === b;
  return (p.a === a && p.b === b) || (p.a === b && p.b === a);
}
export function signPact(state, a, b, type) {
  ensure(state);
  if (!PACT_TYPES.includes(type)) return { ok: false, msg: `Unknown pact type ${type}.` };
  if (!alive(state, a) || !alive(state, b)) return { ok: false, msg: 'Nation not found or no longer exists.' };
  if (a === b) return { ok: false, msg: 'A nation cannot sign a pact with itself.' };
  if (state.pacts.some((p) => pactMatches(p, a, b, type))) {
    return { ok: false, msg: `${nationName(state, a)} and ${nationName(state, b)} already have a ${type} pact.` };
  }
  if (SUBJECT_PACTS.includes(type)) {
    // One overlord at a time: replace any previous subject relationship.
    state.pacts = state.pacts.filter((p) => !(SUBJECT_PACTS.includes(p.type) && p.b === b));
    nation(state, b).suzerain = a;
  }
  const pact = { id: newId(state, 'pact'), type, a, b, sinceDay: state.day };
  state.pacts.push(pact);
  addRelation(state, a, b, SUBJECT_PACTS.includes(type) ? 10 : 20);
  notify(state, `${nationName(state, a)} and ${nationName(state, b)} sign a ${type.replace(/_/g, ' ')} pact.`);
  return { ok: true, msg: `${type} pact signed.`, pact };
}
export function breakPact(state, a, b, type = null) {
  ensure(state);
  const idx = state.pacts.findIndex((p) => pactMatches(p, a, b, type)
    || (DIRECTIONAL.has(p.type) && p.a === b && p.b === a && (!type || p.type === type)));
  if (idx < 0) return { ok: false, msg: 'No such pact.' };
  const [pact] = state.pacts.splice(idx, 1);
  if (SUBJECT_PACTS.includes(pact.type)) {
    const subject = nation(state, pact.b);
    if (subject && subject.suzerain === pact.a) subject.suzerain = null;
  }
  addRelation(state, a, b, -30);
  const breaker = nation(state, a);
  if (breaker && ['alliance', 'defensive', 'guarantee', ...SUBJECT_PACTS].includes(pact.type)) {
    breaker.prestige = Math.max(0, (breaker.prestige || 0) - 5);
  }
  notify(state, `${nationName(state, a)} breaks the ${pact.type.replace(/_/g, ' ')} pact with ${nationName(state, b)}.`);
  return { ok: true, msg: `${pact.type} pact broken.`, pact };
}
export function pactsOf(state, nationId) {
  ensure(state);
  return state.pacts.filter((p) => p.a === nationId || p.b === nationId);
}
export function hasPact(state, a, b, type = null) {
  ensure(state);
  return state.pacts.some((p) => pactMatches(p, a, b, type)
    || (DIRECTIONAL.has(p.type) && p.a === b && p.b === a && (!type || p.type === type)));
}
// Who nationId is a subject of (overlord id or null). subjectsOf is the
// reverse direction: everyone subject to nationId.
export function overlordOf(state, nationId) {
  ensure(state);
  const pact = state.pacts.find((p) => SUBJECT_PACTS.includes(p.type) && p.b === nationId);
  if (pact && alive(state, pact.a)) return pact.a;
  const n = nation(state, nationId);
  const suz = n?.suzerain || n?.overlord || null;
  return suz && suz !== nationId && alive(state, suz) ? suz : null;
}
export function subjectOf(state, nationId) { return overlordOf(state, nationId); }
export function subjectsOf(state, nationId) {
  ensure(state);
  const ids = new Set(state.pacts
    .filter((p) => SUBJECT_PACTS.includes(p.type) && p.a === nationId).map((p) => p.b));
  for (const n of Object.values(state.nations || {})) {
    if ((n.suzerain || n.overlord) === nationId && n.alive !== false) ids.add(n.id);
  }
  return [...ids].filter((id) => id !== nationId);
}

// ---------- war goals: normalize, cost, apply ----------
export function normalizeGoal(state, goal, winner, loser) {
  if (!goal) return null;
  const g = typeof goal === 'string' ? { type: goal } : { ...goal };
  g.type = GOAL_ALIASES[g.type] || g.type || 'humiliate';
  g.nation = g.nation || winner;
  if (!g.target && g.type !== 'liberate') g.target = loser;
  if (g.type === 'liberate' && !g.recipient) g.recipient = g.target || null;
  if ((g.type === 'annex_state' || g.type === 'treaty_port' || g.type === 'liberate')
      && !g.state && g.province) {
    g.state = state?.provinces?.[g.province]?.state || null;
  }
  if (g.type === 'annex_state' && !g.state && loser) {
    // Default: a loser border state next to the winner, else capital state.
    const mine = new Set(provincesOwned(state, winner).map((p) => p.id));
    const border = provincesOwned(state, loser).find((p) => {
      try { return (MIL.neighborsOf?.(state, p.id) || []).some((id) => mine.has(id)); }
      catch { return false; }
    });
    g.state = border?.state || state?.provinces?.[nation(state, loser)?.capital]?.state || null;
  }
  return g;
}
export function goalCost(state, goal) {
  if (!goal) return 0;
  if (MILITARY_GOALS.has(goal.type) && typeof MIL.goalCost === 'function') {
    try { const c = MIL.goalCost(state, goal); if (isNum(c) && c > 0) return c; } catch { /* fallback */ }
  }
  switch (goal.type) {
    case 'humiliate': return 10;
    case 'reparations': return 15;
    case 'law_change': return 20;
    case 'treaty_port': return 25;
    case 'liberate': return 25;
    case 'protectorate': return 30;
    case 'dominion': return 35;
    case 'puppet': return 40;
    case 'colony': return 45;
    case 'independence': return 30;
    case 'annex_state': {
      const provs = provincesList(state).filter((p) => p.state === goal.state);
      const pop = provs.reduce((s, p) => s + (p.pop || 0), 0);
      return clamp(12 + provs.length * 3.5 + pop / 100, 16, 60);
    }
    default: return 15;
  }
}
export function goalLabel(state, goal) {
  if (!goal) return 'no stated goal';
  if (MILITARY_GOALS.has(goal.type) && typeof MIL.goalLabel === 'function') {
    try { return MIL.goalLabel(state, goal); } catch { /* fallback */ }
  }
  const t = nationName(state, goal.target);
  switch (goal.type) {
    case 'annex_state': return `annex ${goal.state || 'border state'} from ${t}`;
    case 'puppet': case 'protectorate': case 'dominion': case 'colony':
      return `make ${t} a ${goal.type} of ${nationName(state, goal.nation)}`;
    case 'law_change': return `force ${t} to adopt ${goal.lawId || 'a new law'}${goal.lawGroup ? ` (${goal.lawGroup})` : ''}`;
    case 'treaty_port': return `take a treaty port from ${t}${goal.state ? ` in ${goal.state}` : ''}`;
    case 'independence': return `win independence from ${t}`;
    case 'reparations': return `extract reparations from ${t}`;
    case 'humiliate': return `humiliate ${t}`;
    case 'liberate': return `liberate ${nationName(state, goal.recipient || goal.target)}${goal.state ? ` (${goal.state})` : ''}`;
    default: return goal.type;
  }
}
function transferProvince(p, to) {
  p.owner = to; p.controller = to; p.occupation = 0; p.occupyingNation = null; p.blockaded = false;
}
function ensureNationEntry(state, id) {
  if (nation(state, id)) { nation(state, id).alive = true; return nation(state, id); }
  const def = DATA.NATIONS?.[id];
  state.nations[id] = {
    id, name: def?.name || id, color: def?.color || '#888', capital: def?.capital || null,
    treasury: def?.treasury ?? 300, prestige: def?.prestige ?? 10, infamy: 0, warExhaustion: 0,
    warSupport: 100, taxRate: def?.taxRate ?? 0.25, tariffRate: 0.1, govSpending: 0.5,
    techs: [...(def?.techs || [])], research: null, laws: { ...(def?.startingLaws || {}) },
    lawEnactment: null, igs: {}, constructionQueue: [], tradeRoutes: [],
    mobilized: false, modifiers: [], objectivesDone: [], decisionsTaken: [],
    alive: true, suzerain: null, gdp: 0, weeklyBalance: 0, radicals: 5, loyalists: 10,
  };
  return state.nations[id];
}
// Apply one goal directly (back-down concessions, peace fallback, and goal
// types military.makePeace does not know). loserIds = nations the goal is
// taken from (defaults to goal.target).
export function applyGoal(state, goal, loserIds = null) {
  ensure(state);
  if (!goal) return '';
  const winner = goal.nation;
  const losers = loserIds?.length ? loserIds : [goal.target].filter(Boolean);
  const W = nation(state, winner);
  switch (goal.type) {
    case 'annex_state': {
      let provs = provincesList(state).filter((p) => p.state === goal.state && losers.includes(p.owner));
      if (!provs.length && goal.province && losers.includes(state.provinces[goal.province]?.owner)) {
        provs = [state.provinces[goal.province]];
      }
      for (const p of provs) transferProvince(p, winner);
      if (W) W.prestige = (W.prestige || 0) + provs.length * 2;
      return provs.length
        ? `${nationName(state, winner)} annexes ${goal.state} (${provs.length} provinces).`
        : `Annexation of ${goal.state || 'the claimed state'} yields nothing (already held).`;
    }
    case 'treaty_port': {
      let p = goal.province ? state.provinces[goal.province] : null;
      if (!p || !losers.includes(p.owner)) {
        p = provincesList(state)
          .filter((q) => losers.includes(q.owner) && (q.coastal || q.port)
            && (!goal.state || q.state === goal.state))
          .sort((x, y) => (y.pop || 0) - (x.pop || 0))[0]
          || provincesList(state).filter((q) => losers.includes(q.owner))
            .sort((x, y) => (y.pop || 0) - (x.pop || 0))[0];
      }
      if (!p) return 'Treaty port concession yields nothing.';
      const from = p.owner;
      transferProvince(p, winner);
      signPact(state, winner, from, 'trade');
      if (W) W.prestige = (W.prestige || 0) + 5;
      return `${nationName(state, winner)} takes ${p.name} as a treaty port from ${nationName(state, from)}.`;
    }
    case 'puppet': case 'protectorate': case 'dominion': case 'colony': {
      const subject = goal.target;
      if (!alive(state, subject) || subject === winner) return '';
      signPact(state, winner, subject, goal.type);
      if (W) W.prestige = (W.prestige || 0) + 8;
      return `${nationName(state, subject)} becomes a ${goal.type} of ${nationName(state, winner)}.`;
    }
    case 'independence': {
      const overlord = overlordOf(state, winner) || goal.target;
      if (overlord) breakPact(state, overlord, winner);
      const n = nation(state, winner);
      if (n) {
        n.suzerain = null;
        if (n.customsUnion === overlord) n.customsUnion = null;
        n.prestige = (n.prestige || 0) + 10;
      }
      return `${nationName(state, winner)} wins independence${overlord ? ` from ${nationName(state, overlord)}` : ''}.`;
    }
    case 'law_change': {
      const L = nation(state, goal.target);
      if (!L) return '';
      const group = goal.lawGroup || 'trade';
      const lawId = goal.lawId || 'free_trade';
      L.laws ||= {};
      const valid = !DATA.LAW_GROUPS?.[group]
        || DATA.LAW_GROUPS[group].laws.some((l) => l.id === lawId);
      if (!valid) return `Imposed law ${lawId} is not a known ${group} law; nothing changes.`;
      L.laws[group] = lawId;
      L.lawEnactment = null;
      return `${nationName(state, goal.target)} is forced to adopt ${lawId} (${group}).`;
    }
    case 'reparations': {
      const L = nation(state, goal.target);
      const amount = isNum(goal.amount) ? goal.amount
        : L ? clamp((L.treasury || 0) * 0.25, 50, 600) : 0;
      if (L) L.treasury = (L.treasury || 0) - amount;
      if (W) W.treasury = (W.treasury || 0) + amount;
      return `${nationName(state, goal.target)} pays £${Math.round(amount)}k in reparations.`;
    }
    case 'humiliate': {
      const L = nation(state, goal.target);
      if (L) L.prestige = Math.max(0, (L.prestige || 0) - 20);
      if (W) W.prestige = (W.prestige || 0) + 10;
      return `${nationName(state, goal.target)} is humiliated (-20 prestige).`;
    }
    case 'liberate': {
      const recipient = goal.recipient || goal.target || winner;
      const entry = ensureNationEntry(state, recipient);
      let provs = provincesList(state).filter((p) => p.state === goal.state && losers.includes(p.owner));
      if (!provs.length && goal.province && state.provinces[goal.province]) {
        provs = [state.provinces[goal.province]];
      }
      for (const p of provs) transferProvince(p, recipient);
      if (entry) {
        entry.alive = true;
        if (!entry.capital || state.provinces[entry.capital]?.owner !== recipient) {
          const biggest = provs.slice().sort((a, b) => (b.pop || 0) - (a.pop || 0))[0];
          if (biggest) entry.capital = biggest.id;
        }
        entry.treasury = (entry.treasury || 0) + 200;
      }
      return `${nationName(state, recipient)} is liberated in ${goal.state || 'its homeland'} (${provs.length} provinces).`;
    }
    default: return '';
  }
}

// ---------- diplomatic plays (SPEC §6) ----------
export function activePlays(state) {
  ensure(state);
  return state.plays.filter((p) => p.phase === 'escalation');
}
function playById(state, playId) { return state.plays.find((p) => p.id === playId) || null; }
function sideOf(play, nationId) {
  if (nationId === play.initiator || play.backers[nationId]?.side === 'initiator') return 'initiator';
  if (nationId === play.target || play.backers[nationId]?.side === 'target') return 'target';
  return null;
}
function sideMembers(play, side) {
  return [side === 'initiator' ? play.initiator : play.target,
    ...Object.entries(play.backers).filter(([, b]) => b.side === side).map(([id]) => id)];
}
function sideStrength(state, play, side) {
  return sideMembers(play, side).reduce((s, id) => s + nationStrength(state, id), 0);
}
function resolvePlay(state, play, phase, note) {
  play.phase = phase;
  play.resolvedDay = state.day;
  if (note) play.resolution = note;
  // Prune old resolved plays so saves stay small; active ones always kept.
  const resolved = state.plays.filter((p) => p.phase !== 'escalation');
  if (resolved.length > 40) {
    const drop = new Set(resolved.slice(0, resolved.length - 40).map((p) => p.id));
    state.plays = state.plays.filter((p) => !drop.has(p.id));
  }
}

export function startPlay(state, initiator, target, goal) {
  ensure(state);
  if (!alive(state, initiator) || !alive(state, target)) {
    return { ok: false, msg: 'Nation not found or no longer exists.' };
  }
  if (initiator === target) return { ok: false, msg: 'A nation cannot start a play against itself.' };
  const atWar = state.wars.some((w) => (w.attackers.includes(initiator) && w.defenders.includes(target))
    || (w.attackers.includes(target) && w.defenders.includes(initiator)));
  if (atWar) return { ok: false, msg: `${nationName(state, initiator)} is already at war with ${nationName(state, target)}.` };
  if (activePlays(state).some((p) => (p.initiator === initiator && p.target === target)
      || (p.initiator === target && p.target === initiator))) {
    return { ok: false, msg: 'A diplomatic play between these nations is already escalating.' };
  }
  if (typeof MIL.truceBetween === 'function') {
    try {
      const truce = MIL.truceBetween(state, initiator, target);
      if (truce) return { ok: false, msg: `Truce with ${nationName(state, target)} holds until day ${truce.untilDay}.` };
    } catch { /* ignore */ }
  }
  const primaryGoal = normalizeGoal(state, goal || { type: 'humiliate' }, initiator, target);
  // Overseas-warfare reachability: no play demanding territory the initiator
  // cannot land on (no land border, landing beyond expedition range).
  if (typeof MIL.warGoalReachable === 'function') {
    try {
      const reach = MIL.warGoalReachable(state, initiator, target, primaryGoal);
      if (!reach.ok) return { ok: false, code: reach.code, msg: reach.msg };
    } catch { /* military layer unavailable: play proceeds */ }
  }
  const play = {
    id: newId(state, 'play'), initiator, target, primaryGoal,
    backers: {}, phase: 'escalation', escalation: 0,
    startDay: state.day, mobilized: {},
  };
  play.infamyCharged = 2;
  state.plays.push(play);
  addRelation(state, initiator, target, -25);
  nation(state, initiator).infamy = clamp((nation(state, initiator).infamy || 0) + 2, 0, 60);
  notify(state, `Diplomatic play: ${nationName(state, initiator)} demands to ${goalLabel(state, primaryGoal)}. `
    + `${nationName(state, target)} must concede, find backers, or prepare for war.`, 'diplomacy');
  return { ok: true, msg: `Play started: ${goalLabel(state, primaryGoal)}.`, playId: play.id, play };
}

export function backPlay(state, playId, nationId, side, goal = null) {
  ensure(state);
  const play = playById(state, playId);
  if (!play || play.phase !== 'escalation') return { ok: false, msg: 'Play not found or already resolved.' };
  if (!alive(state, nationId)) return { ok: false, msg: 'Nation not found or no longer exists.' };
  const normSide = { initiator: 'initiator', attacker: 'initiator', target: 'target', defender: 'target' }[side];
  if (!normSide) return { ok: false, msg: `Unknown side ${side}.` };
  if (nationId === play.initiator || nationId === play.target) {
    return { ok: false, msg: 'The principals are already in the play.' };
  }
  if (play.backers[nationId]) return { ok: false, msg: `${nationName(state, nationId)} already backs a side.` };
  const leader = normSide === 'initiator' ? play.initiator : play.target;
  const opponent = normSide === 'initiator' ? play.target : play.initiator;
  // Only recognized powers may intervene (SPEC §6), unless bound to the leader.
  if (!isRecognized(state, nationId)
      && overlordOf(state, nationId) !== leader && overlordOf(state, leader) !== nationId) {
    return { ok: false, msg: `${nationName(state, nationId)} is unrecognized and cannot intervene in plays.` };
  }
  if (state.wars.some((w) => (w.attackers.includes(nationId) && w.defenders.includes(opponent))
      || (w.attackers.includes(opponent) && w.defenders.includes(nationId)))) {
    return { ok: false, msg: `${nationName(state, nationId)} is already at war with ${nationName(state, opponent)}.` };
  }
  const backerGoal = goal ? normalizeGoal(state, goal, nationId, opponent) : null;
  if (backerGoal && typeof MIL.warGoalReachable === 'function') {
    try {
      const reach = MIL.warGoalReachable(state, nationId, opponent, backerGoal);
      if (!reach.ok) return { ok: false, code: reach.code, msg: reach.msg };
    } catch { /* ignore */ }
  }
  play.backers[nationId] = { side: normSide, goal: backerGoal, joinedDay: state.day };
  addRelation(state, nationId, leader, 15);
  addRelation(state, nationId, opponent, -20);
  notify(state, `${nationName(state, nationId)} backs ${nationName(state, leader)} in the play against `
    + `${nationName(state, opponent)}${backerGoal ? `, demanding to ${goalLabel(state, backerGoal)}` : ''}.`, 'diplomacy');
  return { ok: true, msg: `${nationName(state, nationId)} backs the ${normSide} side.`, play };
}

// Backing down: the target concedes the primary goal without war; the
// initiator abandoning its play loses face; a backer simply walks away.
export function backDown(state, playId, nationId) {
  ensure(state);
  const play = playById(state, playId);
  if (!play || play.phase !== 'escalation') return { ok: false, msg: 'Play not found or already resolved.' };
  const side = sideOf(play, nationId);
  if (!side) return { ok: false, msg: `${nationName(state, nationId)} is not in this play.` };
  const cost = goalCost(state, play.primaryGoal);
  if (nationId === play.target) {
    const applied = applyGoal(state, play.primaryGoal, sideMembers(play, 'target'));
    const loser = nation(state, play.target), winner = nation(state, play.initiator);
    loser.prestige = Math.max(0, (loser.prestige || 0) - clamp(cost / 2, 4, 20));
    winner.prestige = (winner.prestige || 0) + clamp(cost / 3, 3, 12);
    winner.infamy = clamp((winner.infamy || 0) + clamp(cost / 6, 1, 6), 0, 60);
    addRelation(state, play.initiator, play.target, -40);
    resolvePlay(state, play, 'backed_down', applied);
    notify(state, `${nationName(state, play.target)} backs down. ${applied}`, 'diplomacy');
    return { ok: true, msg: `${nationName(state, play.target)} concedes: ${applied}`, play, termsApplied: [applied].filter(Boolean) };
  }
  if (nationId === play.initiator) {
    const n = nation(state, play.initiator);
    // Infamy choice (documented): an initiator who abandons its own play
    // gained nothing, so the +2 play infamy is refunded in full - the cost
    // is prestige/face. A target who backs down concedes the goal, so the
    // initiator keeps (and adds to) its infamy: conquest by threat counts.
    n.infamy = Math.max(0, (n.infamy || 0) - (play.infamyCharged ?? 2));
    n.prestige = Math.max(0, (n.prestige || 0) - 8);
    nation(state, play.target).prestige = (nation(state, play.target).prestige || 0) + 5;
    addRelation(state, play.initiator, play.target, 10);
    resolvePlay(state, play, 'backed_down', 'Initiator abandoned the play.');
    notify(state, `${nationName(state, play.initiator)} abandons its play against ${nationName(state, play.target)}.`, 'diplomacy');
    return { ok: true, msg: `${nationName(state, play.initiator)} backs down; no concessions.`, play, termsApplied: [] };
  }
  delete play.backers[nationId];
  const n = nation(state, nationId);
  if (n) n.prestige = Math.max(0, (n.prestige || 0) - 3);
  notify(state, `${nationName(state, nationId)} withdraws its backing from the play.`, 'diplomacy');
  return { ok: true, msg: `${nationName(state, nationId)} withdraws from the play.`, play, termsApplied: [] };
}

function capitalDistance(state, a, b) {
  const pa = state.provinces[nation(state, a)?.capital];
  const pb = state.provinces[nation(state, b)?.capital];
  if (!pa || !pb || !isNum(pa.x) || !isNum(pb.x)) return 9999;
  return Math.hypot(pa.x - pb.x, pa.y - pb.y);
}
// Why an AI nation would back a side: pacts first, then relations, interest
// (proximity), and opportunism against a hated opponent.
function backingScore(state, play, candidate, side) {
  const leader = side === 'initiator' ? play.initiator : play.target;
  const opponent = side === 'initiator' ? play.target : play.initiator;
  let score = 0;
  if (overlordOf(state, candidate) === leader || overlordOf(state, leader) === candidate) score += 90;
  for (const p of pactsOf(state, candidate)) {
    const other = p.a === candidate ? p.b : p.a;
    if (other !== leader) continue;
    if (p.type === 'alliance') score += 65;
    else if (p.type === 'defensive') score += side === 'target' ? 70 : 25;
    else if (p.type === 'guarantee' && p.a === candidate) score += side === 'target' ? 75 : 0;
    else if (p.type === 'customs_union') score += 25;
    else if (p.type === 'trade') score += 12;
  }
  score += (getRelation(state, candidate, leader) - getRelation(state, candidate, opponent)) / 3;
  if (capitalDistance(state, candidate, opponent) < 320) score += 18; // declared interest, roughly
  if ((nation(state, opponent)?.infamy || 0) > 20) score += 12;
  // Balance of power: an annexation play against a great-power core
  // draws concert backing for the defender and cools opportunists.
  if (play.primaryGoal?.type === 'annex_state' &&
      ['GER', 'ITA', 'FRA', 'AUS', 'RUS', 'GBR'].includes(play.target)) {
    score += side === 'target' ? 28 : -28;
  }
  if (powerRank(state, candidate) === 'Great Power') score += 10;
  return score;
}
function aiBackerGoal(state, play, candidate, side) {
  const opponent = side === 'initiator' ? play.target : play.initiator;
  // Backers do not demand annexation of a great-power core: limited war
  // aims (money/face) are the concert norm, irredenta aside.
  if (['GER', 'ITA', 'FRA', 'AUS', 'RUS', 'GBR'].includes(opponent)) {
    return normalizeGoal(state, { type: rng(state) < 0.5 ? 'reparations' : 'humiliate' }, candidate, opponent);
  }
  // Opportunists demand land if they border the opponent, else money/face.
  const oppProvs = new Set(provincesOwned(state, opponent).map((p) => p.id));
  const borders = provincesOwned(state, candidate).some((p) => {
    try { return (MIL.neighborsOf?.(state, p.id) || []).some((id) => oppProvs.has(id)); }
    catch { return false; }
  });
  if (borders && side === 'initiator') return normalizeGoal(state, { type: 'annex_state' }, candidate, opponent);
  return normalizeGoal(state, { type: rng(state) < 0.5 ? 'reparations' : 'humiliate' }, candidate, opponent);
}
function tryMobilize(state, play, nationId) {
  if (play.mobilized[nationId]) return;
  const n = nation(state, nationId);
  if (!n || n.alive === false) return;
  if (n.mobilized) { play.mobilized[nationId] = true; return; }
  const mobilize = hookFn(state, 'mobilize', MIL.mobilize);
  if (typeof mobilize !== 'function') return;
  try {
    const res = mobilize(state, nationId);
    if (res?.ok !== false) {
      play.mobilized[nationId] = true;
      notify(state, `${nationName(state, nationId)} mobilizes as the play escalates.`, 'war');
    }
  } catch { /* military module not ready: escalation continues unmobilized */ }
}
function escalateToWar(state, play, events) {
  const attackers = sideMembers(play, 'initiator');
  const defenders = sideMembers(play, 'target');
  // Alliances across the line are void the moment war starts.
  for (const a of attackers) for (const d of defenders) {
    for (const type of ['alliance', 'defensive', 'guarantee']) {
      if (hasPact(state, a, d, type)) breakPact(state, a, d, type);
    }
  }
  const declareWar = hookFn(state, 'declareWar', MIL.declareWar);
  if (typeof declareWar !== 'function') {
    resolvePlay(state, play, 'cancelled', 'No military module to declare war.');
    events.push({ type: 'cancelled', playId: play.id });
    return;
  }
  const infamyBefore = nation(state, play.initiator)?.infamy || 0;
  let res;
  try { res = declareWar(state, play.initiator, play.target, play.primaryGoal); }
  catch (err) { res = { ok: false, msg: err.message }; }
  if (!res?.ok) {
    const already = state.wars.some((w) => w.attackers.includes(play.initiator) && w.defenders.includes(play.target));
    resolvePlay(state, play, already ? 'war' : 'cancelled', res?.msg || 'War declaration failed.');
    events.push({ type: already ? 'war' : 'cancelled', playId: play.id, msg: res?.msg });
    return;
  }
  // Play discount: refund 40% of the infamy declareWar charged.
  const charged = (nation(state, play.initiator)?.infamy || 0) - infamyBefore;
  if (charged > 0) nation(state, play.initiator).infamy = Math.max(0, infamyBefore + charged * 0.6);
  const war = state.wars.find((w) => w.id === res.warId)
    || state.wars.find((w) => w.attackers.includes(play.initiator) && w.defenders.includes(play.target));
  if (war) {
    war.fromPlay = play.id;
    for (const id of attackers) if (!war.attackers.includes(id)) war.attackers.push(id);
    for (const id of defenders) if (!war.defenders.includes(id)) war.defenders.push(id);
    war.attackers = war.attackers.filter((id) => !war.defenders.includes(id) || id === play.initiator);
    const addWarGoal = hookFn(state, 'addWarGoal', MIL.addWarGoal);
    for (const [id, backer] of Object.entries(play.backers)) {
      if (!backer.goal) continue;
      let added = false;
      if (typeof addWarGoal === 'function') {
        try { added = addWarGoal(state, war.id, backer.goal)?.ok; } catch { added = false; }
      }
      if (!added) war.goals.push(backer.goal);
    }
    if (!war.goals.some((g) => g.nation === play.initiator)) war.goals.unshift(play.primaryGoal);
  }
  resolvePlay(state, play, 'war', res.msg || 'War declared.');
  events.push({ type: 'war', playId: play.id, warId: res.warId });
}

// Daily play tick: AI backers, visible mobilization, escalation, AI
// back-downs, and war at escalation 100. Player principals are never
// auto-backed-down or auto-mobilized.
export function tickPlays(state) {
  ensure(state);
  const events = [];
  for (const play of [...activePlays(state)]) {
    if (!alive(state, play.initiator) || !alive(state, play.target)) {
      resolvePlay(state, play, 'cancelled', 'A principal ceased to exist.');
      events.push({ type: 'cancelled', playId: play.id });
      continue;
    }
    // AI backers join by pacts / relations / interests / power.
    for (const candidate of Object.values(state.nations)) {
      const id = candidate.id;
      if (candidate.alive === false || id === state.player || sideOf(play, id)) continue;
      const sInit = backingScore(state, play, id, 'initiator');
      const sTarg = backingScore(state, play, id, 'target');
      const side = sInit >= sTarg ? 'initiator' : 'target';
      const score = Math.max(sInit, sTarg);
      if (score < 55) continue;
      // Pact obligations (score >= 85) join deterministically once the play
      // is visibly serious; opportunists trickle in probabilistically.
      const joins = score >= 85 ? play.escalation >= 15 : rng(state) < (score - 50) / 350;
      if (joins) {
        const res = backPlay(state, play.id, id, side, aiBackerGoal(state, play, id, side));
        if (res.ok) events.push({ type: 'backed', playId: play.id, nation: id, side });
      }
    }
    // Visible mobilization: defenders first, then initiators, then anyone
    // whose opponent has mobilized. Player mobilizes by hand.
    for (const side of ['initiator', 'target']) {
      const threshold = side === 'target' ? 35 : 55;
      const oppMobilized = sideMembers(play, side === 'target' ? 'initiator' : 'target')
        .some((id) => play.mobilized[id] || nation(state, id)?.mobilized);
      if (play.escalation < threshold && !oppMobilized) continue;
      for (const id of sideMembers(play, side)) {
        if (id !== state.player) tryMobilize(state, play, id);
      }
    }
    if (state.player && sideOf(play, state.player) && play.escalation >= 50
        && !play._playerWarned) {
      play._playerWarned = true;
      notify(state, `The play against ${nationName(state, play.target)} is past halfway to war. `
        + 'Mobilize, find backers, or back down.', 'war');
    }
    // AI back-down: hopeless odds + serious escalation = concede.
    let resolved = false;
    for (const [leader, side] of [[play.target, 'target'], [play.initiator, 'initiator']]) {
      if (leader === state.player || play.escalation < 65) continue;
      const own = sideStrength(state, play, side);
      const opp = sideStrength(state, play, side === 'target' ? 'initiator' : 'target');
      const ratio = opp / Math.max(0.1, own);
      const support = nation(state, leader)?.warSupport ?? 100;
      if (ratio > 2.2 || (ratio > 1.7 && support < 45) || (ratio > 1.45 && play.escalation >= 90 && support < 35)) {
        const res = backDown(state, play.id, leader);
        if (res.ok) { events.push({ type: 'backed_down', playId: play.id, nation: leader }); resolved = true; }
        break;
      }
    }
    if (resolved) continue;
    const backerCount = Object.keys(play.backers).length;
    const mobilizedCount = Object.values(play.mobilized).filter(Boolean).length;
    play.escalation = clamp(play.escalation + 1.5 + backerCount * 0.25
      + mobilizedCount * 0.2 + rng(state) * 0.6, 0, 100);
    if (play.escalation >= 100) escalateToWar(state, play, events);
  }
  return events;
}

// ---------- war support (SPEC §9/§10) ----------
function ownCasualties(state, war, nationId) {
  if (!war) return 0;
  const c = war.casualties;
  if (isNum(c)) {
    const side = war.attackers?.includes(nationId) ? war.attackers : war.defenders || [];
    return side.length ? c / side.length : c;
  }
  if (c && typeof c === 'object' && isNum(c[nationId])) return c[nationId];
  // Fall back to battle records (war.battles may hold ids or objects).
  let total = 0;
  const isAttacker = war.attackers?.includes(nationId);
  for (const ref of war.battles || []) {
    const b = typeof ref === 'string' ? state.battles?.[ref] : ref;
    if (!b) continue;
    total += isAttacker ? (b.attCasualties || 0) : (b.defCasualties || 0);
  }
  const sideSize = (isAttacker ? war.attackers : war.defenders)?.length || 1;
  return total / sideSize;
}
export function warSupportBreakdown(state, nationId, war) {
  ensure(state);
  const n = nation(state, nationId);
  if (!n) return { support: 100, base: 100, penalties: {}, ig: {} };
  // Clout-weighted IG tolerance is the starting will to fight.
  let weighted = 0, clout = 0;
  const igIds = Object.keys(n.igs || {});
  for (const ig of igIds) {
    const tol = IG_WAR_TOLERANCE[ig];
    if (tol == null) continue;
    const c = Math.max(0, n.igs[ig]?.clout || 0);
    weighted += tol * c; clout += c;
  }
  const base = clout > 0 ? weighted / clout : 60;
  const penalties = { casualties: 0, occupation: 0, blockade: 0, treasury: 0, duration: 0, exhaustion: 0, score: 0 };
  let bonus = 0;
  if (war && (war.attackers?.includes(nationId) || war.defenders?.includes(nationId))) {
    const defenders = war.defenders.includes(nationId);
    bonus += defenders ? 10 : -3; // defending the homeland rallies people
    if (!defenders && (n.infamy || 0) > 25) bonus -= 5;
    const provs = provincesOwned(state, nationId);
    const pop = provs.reduce((s, p) => s + (p.pop || 0), 0); // thousands
    const cas = ownCasualties(state, war, nationId);
    const denom = Math.max(4000, pop * 18);
    penalties.casualties = 38 * cas / (cas + denom);
    const enemySide = defenders ? war.attackers : war.defenders;
    const occupied = provs.filter((p) => p.controller && p.controller !== nationId
      && enemySide.includes(p.controller));
    penalties.occupation = provs.length ? (occupied.length / provs.length) * 45 : 45;
    if (occupied.some((p) => p.id === n.capital)) penalties.occupation += 15;
    const ports = provs.filter((p) => p.coastal || p.port);
    const blockaded = ports.filter((p) => p.blockaded).length
      + Object.values(state.fleets).filter((f) => f.blockading
        && state.provinces[f.blockading]?.owner === nationId
        && enemySide.includes(f.nation)).length;
    penalties.blockade = ports.length
      ? clamp((blockaded / ports.length) * 15, 0, 15) : clamp(blockaded * 4, 0, 15);
    if ((n.treasury || 0) < 0) penalties.treasury += clamp(-n.treasury / 80, 0, 15);
    if ((n.weeklyBalance || 0) < 0) penalties.treasury += clamp(-n.weeklyBalance / 15, 0, 10);
    if (n.mobilized) penalties.treasury += 3;
    const years = Math.max(0, (state.day - (war.startDay || state.day)) / 365);
    penalties.duration = clamp(years * 4, 0, 20);
    penalties.exhaustion = clamp((n.warExhaustion || 0) * 25, 0, 25);
    const score = war.score?.[nationId];
    if (isNum(score)) {
      if (score < 0) penalties.score = clamp(-score / 4, 0, 15);
      else bonus += clamp(score / 6, 0, 10);
    }
  }
  const totalPenalty = Object.values(penalties).reduce((s, v) => s + v, 0);
  const support = clamp(base + bonus - totalPenalty, 0, 100);
  // Per-IG support: tolerant IGs shrug off the same penalties.
  const ig = {};
  for (const igId of igIds.length ? igIds : Object.keys(IG_WAR_TOLERANCE)) {
    const tol = IG_WAR_TOLERANCE[igId];
    if (tol == null) continue;
    ig[igId] = round1(clamp(tol + bonus - totalPenalty * (1.25 - tol / 125), 0, 100));
  }
  return { support: round1(support), base: round1(base), bonus: round1(bonus), penalties, ig };
}
export function warSupport(state, nationId, war = null) {
  ensure(state);
  const n = nation(state, nationId);
  if (!n) return 100;
  const w = war || state.wars.find((x) => x.attackers?.includes(nationId) || x.defenders?.includes(nationId));
  if (!w) return round1(clamp(n.warSupport ?? 100, 0, 100));
  return warSupportBreakdown(state, nationId, w).support;
}
export function igWarSupport(state, nationId, war = null) {
  const w = war || state?.wars?.find((x) => x.attackers?.includes(nationId) || x.defenders?.includes(nationId));
  return warSupportBreakdown(state, nationId, w).ig;
}
export function shouldCapitulate(state, nationId, war) {
  ensure(state);
  if (!war || !alive(state, nationId)) return false;
  const support = warSupport(state, nationId, war);
  const provs = provincesOwned(state, nationId);
  if (!provs.length) return true;
  const enemySide = war.defenders?.includes(nationId) ? war.attackers : war.defenders;
  const occupied = provs.filter((p) => enemySide?.includes(p.controller));
  if (occupied.length >= provs.length) return true;
  if (support <= 5) return true;
  const score = war.score?.[nationId];
  if (support <= 12 && isNum(score) && score <= -35) return true;
  if (support < 25 && occupied.some((p) => p.id === nation(state, nationId)?.capital)) return true;
  return false;
}

// Weekly: refresh nation.warSupport, IG approval drift, threshold
// notifications, AI capitulation at rock bottom. Call from engine weekly.
export function tickWarSupport(state) {
  ensure(state);
  const events = [];
  for (const n of Object.values(state.nations || {})) {
    if (n.alive === false) continue;
    const wars = state.wars.filter((w) => w.attackers?.includes(n.id) || w.defenders?.includes(n.id));
    if (!wars.length) {
      n.warSupport = clamp((n.warSupport ?? 100) + 2, 0, 100);
      n._warSupportBand = null;
      continue;
    }
    const support = Math.min(...wars.map((w) => warSupport(state, n.id, w)));
    n.warSupport = support;
    // IG approval: hawks rally while support holds, doves turn as it falls.
    const drift = (ig, delta) => {
      const entry = n.igs?.[ig];
      if (entry) entry.approval = clamp((entry.approval || 0) + delta, -100, 100);
    };
    drift('military', clamp((support - 55) / 60, -0.8, 0.5));
    drift('armed_forces', clamp((support - 55) / 60, -0.8, 0.5));
    if (support < 45) { drift('trade_unions', -0.7); drift('rural_folk', -0.6); drift('intelligentsia', -0.4); }
    if (support < 25) {
      n.radicals = clamp((n.radicals || 0) + 0.4, 0, 60);
      drift('trade_unions', -0.7); drift('rural_folk', -0.7);
    }
    const band = support <= 10 ? 10 : support <= 25 ? 25 : support <= 50 ? 50 : 100;
    if (n._warSupportBand != null && band < n._warSupportBand && n.id === state.player) {
      notify(state, `War support in ${n.name} has fallen to ${Math.round(support)}%. `
        + (band <= 10 ? 'Capitulation looms.' : 'The home front is cracking.'), 'war');
    }
    n._warSupportBand = band;
    // AI capitulates rather than fight to annihilation (player decides;
    // in observer mode everyone is AI).
    if (n.id !== state.player) {
      for (const war of wars) {
        if (state.day - (war.startDay || 0) < 90) continue;
        if (warSupport(state, n.id, war) <= 2 && shouldCapitulate(state, n.id, war)) {
          const enemySide = war.defenders.includes(n.id) ? war.attackers : war.defenders;
          const indexes = (war.goals || [])
            .map((g, i) => (enemySide.includes(g.nation) ? i : -1)).filter((i) => i >= 0);
          const res = enforcePeace(state, war.id, indexes);
          if (res.ok) {
            events.push({ type: 'capitulation', nation: n.id, warId: war.id });
            notify(state, `${n.name} capitulates: war support has collapsed.`, 'war');
          }
          break;
        }
      }
    }
  }
  return events;
}

// ---------- peace builder (SPEC §9) ----------
function sideScoreOf(state, war, nationId) {
  if (isNum(war.score?.[nationId])) return war.score[nationId];
  if (typeof MIL.sideScore === 'function') {
    try { const s = MIL.sideScore(state, war, nationId); if (isNum(s)) return s; } catch { /* fallback */ }
  }
  return 0;
}
export function peaceTerms(state, warId) {
  ensure(state);
  const war = state.wars.find((w) => w.id === warId);
  if (!war) return { ok: false, msg: 'War not found.', terms: [], whitePeace: null };
  const terms = (war.goals || []).map((goal, index) => {
    const side = war.attackers.includes(goal.nation) ? war.attackers : war.defenders;
    const oppSide = side === war.attackers ? war.defenders : war.attackers;
    const score = sideScoreOf(state, war, goal.nation);
    const oppExhaustion = Math.max(0, ...oppSide.map((id) => nation(state, id)?.warExhaustion || 0));
    const oppSupport = Math.min(100, ...oppSide.map((id) => warSupport(state, id, war)));
    // What the score can buy: warscore + enemy exhaustion + collapsing will.
    const available = Math.max(0, score) + oppExhaustion * 45 + (oppSupport < 25 ? 25 : oppSupport < 45 ? 10 : 0);
    const cost = goalCost(state, goal);
    return {
      index, goal, label: goalLabel(state, goal), cost: round1(cost),
      side: side === war.attackers ? 'attackers' : 'defenders',
      nation: goal.nation, score: round1(score), available: round1(available),
      enforceable: cost <= available,
    };
  });
  return {
    ok: true, warId, terms,
    score: Object.fromEntries([...war.attackers, ...war.defenders]
      .map((id) => [id, round1(sideScoreOf(state, war, id))])),
    totalCost: round1(terms.reduce((s, t) => s + t.cost, 0)),
    whitePeace: { label: 'White peace (status quo ante bellum)', cost: 0, enforceable: true },
  };
}
function endWarDirect(state, war) {
  state.wars = state.wars.filter((w) => w.id !== war.id);
  for (const a of war.attackers) for (const d of war.defenders) {
    state.truces = state.truces.filter((t) => !((t.a === a && t.b === d) || (t.a === d && t.b === a)));
    state.truces.push({ a, b: d, untilDay: state.day + 5 * 365 });
    addRelation(state, a, d, -10);
  }
  for (const battle of Object.values(state.battles)) {
    const ids = [...(battle.attackerArmies || []), ...(battle.defenderArmies || [])];
    if (ids.some((id) => state.armies[id]
        && [...war.attackers, ...war.defenders].includes(state.armies[id].nation))) {
      for (const id of ids) if (state.armies[id]) state.armies[id].inBattle = null;
      delete state.battles[battle.id];
    }
  }
  for (const fleet of Object.values(state.fleets)) {
    if (fleet.blockading && [...war.attackers, ...war.defenders].includes(fleet.nation)) {
      fleet.blockading = null;
    }
  }
  for (const id of [...war.attackers, ...war.defenders]) {
    const n = nation(state, id);
    if (n && n.alive !== false && !provincesOwned(state, id).length) n.alive = false;
  }
}
// Enforce selected war goals (indexes into war.goals, as listed by
// peaceTerms). Empty selection = white peace. Extra goal types (puppet,
// law change, treaty port, independence...) are applied here; the classic
// four go through military.makePeace when available.
export function enforcePeace(state, warId, selectedGoalIndexes = []) {
  ensure(state);
  const war = state.wars.find((w) => w.id === warId);
  if (!war) return { ok: false, msg: 'War not found.', termsApplied: [] };
  const indexes = [...new Set(selectedGoalIndexes || [])]
    .filter((i) => Number.isInteger(i) && war.goals?.[i]);
  const goals = indexes.map((i) => war.goals[i]);
  const applied = [];
  const extra = goals.filter((g) => !MILITARY_GOALS.has(g.type));
  const classic = goals.filter((g) => MILITARY_GOALS.has(g.type));
  for (const g of extra) {
    const loserSide = war.attackers.includes(g.nation) ? war.defenders : war.attackers;
    const text = applyGoal(state, g, loserSide);
    if (text) applied.push(text);
  }
  const makePeace = hookFn(state, 'makePeace', MIL.makePeace);
  let peaceOk = false;
  if (typeof makePeace === 'function') {
    try {
      const res = makePeace(state, warId, { terms: classic });
      if (res?.ok) { peaceOk = true; applied.push(...(res.termsApplied || [])); }
    } catch { peaceOk = false; }
  }
  if (!peaceOk) {
    for (const g of classic) {
      const loserSide = war.attackers.includes(g.nation) ? war.defenders : war.attackers;
      const text = applyGoal(state, g, loserSide);
      if (text) applied.push(text);
    }
    endWarDirect(state, war);
    const headline = `Peace between ${war.attackers.map((id) => nationName(state, id)).join(', ')} `
      + `and ${war.defenders.map((id) => nationName(state, id)).join(', ')}.`;
    notify(state, applied.length ? `${headline} ${applied.join(' ')}` : `${headline} Status quo ante bellum.`, 'war');
    return { ok: true, msg: headline, termsApplied: applied };
  }
  return { ok: true, msg: 'Peace enforced.', termsApplied: applied };
}

// ---------- front orders (SPEC §7.8, optional automation) ----------
export function setFrontOrder(state, armyId, order) {
  ensure(state);
  const army = state.armies[armyId];
  if (!army) return { ok: false, msg: 'Army not found.' };
  if (!FRONT_ORDERS.includes(order)) return { ok: false, msg: `Unknown army order ${order}.` };
  army.order = order;
  if (order === 'hold') {
    army.move = null;
    army._frontDest = null;
    army.entrenchment = clamp((army.entrenchment || 0) + 1, 0, 5);
  }
  if (order === 'manual') army._frontDest = null;
  const ORDER_LABEL = { manual: 'Manual (you command)', defend: 'Defend (staff guards home soil)', advance: 'Advance (staff attacks toward war goals)', hold: 'Hold position (entrench here)' };
  return { ok: true, msg: `${army.name || armyId}: army order set to ${ORDER_LABEL[order]}. Battles are still stack-vs-stack in a province; this only automates marching.`, army };
}
function dist(state, fromId, toId) {
  const a = state.provinces[fromId], b = state.provinces[toId];
  if (!a || !b || !isNum(a.x) || !isNum(b.x)) return 0;
  return Math.hypot(a.x - b.x, a.y - b.y);
}
function enemyNationsOf(state, nationId) {
  const enemies = new Set();
  for (const w of state.wars) {
    if (w.attackers.includes(nationId)) w.defenders.forEach((id) => enemies.add(id));
    if (w.defenders.includes(nationId)) w.attackers.forEach((id) => enemies.add(id));
  }
  return enemies;
}
function frontCandidates(state, army) {
  const me = army.nation;
  const enemies = enemyNationsOf(state, me);
  const provs = provincesList(state);
  const byDist = (list) => list.slice().sort((x, y) => dist(state, army.province, x.id) - dist(state, army.province, y.id));
  if (army.order === 'defend') {
    // 1) retake occupied home provinces, 2) home provinces bordering the
    // enemy (owned or occupied), 3) the capital.
    const occupied = byDist(provs.filter((p) => p.owner === me && p.controller && p.controller !== me));
    if (occupied.length) return occupied;
    const enemyHeld = new Set(provs.filter((p) => enemies.has(p.owner) || enemies.has(p.controller)).map((p) => p.id));
    const border = byDist(provs.filter((p) => p.owner === me && (() => {
      try { return (MIL.neighborsOf?.(state, p.id) || []).some((id) => enemyHeld.has(id)); }
      catch { return false; }
    })()));
    if (border.length) return border;
    const cap = state.provinces[nation(state, me)?.capital];
    return cap ? [cap] : [];
  }
  if (army.order === 'advance') {
    if (!enemies.size) return [];
    // 1) war-goal provinces still in enemy hands, 2) nearest enemy province
    // not yet occupied by us.
    const goalStates = new Set();
    for (const w of state.wars) {
      for (const g of w.goals || []) {
        if (g.nation === me && g.state) goalStates.add(g.state);
      }
    }
    const goalProvs = byDist(provs.filter((p) => goalStates.has(p.state)
      && enemies.has(p.owner) && p.controller !== me));
    const enemyProvs = byDist(provs.filter((p) => enemies.has(p.owner) && p.controller !== me));
    const seen = new Set();
    return [...goalProvs, ...enemyProvs].filter((p) => !seen.has(p.id) && seen.add(p.id));
  }
  return [];
}
// Weekly (or daily; cheap) automation for PLAYER armies with a front order.
// AI armies are ai.js's business; observer mode skips everything. An army
// already marching (manual order or a previous front order) is left alone —
// automation never fights the player's hand.
export function tickFrontOrders(state) {
  ensure(state);
  const result = { ordered: [], held: 0, skipped: 0 };
  if (!state.player) return result; // observer: ai.js drives everyone
  const orderMove = hookFn(state, 'orderMove', MIL.orderMove);
  for (const army of Object.values(state.armies)) {
    if (army.nation !== state.player) continue;
    const order = army.order || 'manual';
    if (order === 'manual' || army.inBattle) { result.skipped++; continue; }
    if (order === 'hold') {
      if (!army.move) army.entrenchment = clamp((army.entrenchment || 0) + 1, 0, 5);
      result.held++;
      continue;
    }
    if (army.move?.path?.length) { result.skipped++; continue; }
    const candidates = frontCandidates(state, army);
    let placed = false;
    for (const dest of candidates.slice(0, 6)) {
      if (dest.id === army.province) {
        army.entrenchment = clamp((army.entrenchment || 0) + 1, 0, 5);
        army._frontDest = dest.id;
        placed = true;
        break;
      }
      if (typeof orderMove !== 'function') break;
      // Staff orders obey the same overseas rules as manual orders, and the
      // staff will not launch a hopeless transoceanic expedition on its own
      // (out of range, no lift, steam gap, naval inferiority). The player can
      // still order it manually where mechanically legal.
      if (typeof MIL.expeditionAssessment === 'function') {
        try {
          const assess = MIL.expeditionAssessment(state, army, dest.id);
          if (!assess.ok && assess.chains?.length) continue;
        } catch { /* fall through to orderMove validation */ }
      }
      let res;
      try { res = orderMove(state, army.id, dest.id); } catch { res = null; }
      if (res?.ok) {
        army._frontDest = dest.id;
        army._orderReason = order === 'defend'
          ? (dest.owner === army.nation && dest.controller !== army.nation
            ? 'retaking occupied home soil' : 'guarding a threatened border province')
          : 'advancing toward the war goal / nearest enemy province';
        if (army.nation === state.player) {
          notify(state, `Staff order: ${army.name || army.id} marches to ${dest.name || dest.id} — ${order === 'defend' ? 'Defend' : 'Advance'} order: ${army._orderReason}.`, 'military');
        }
        result.ordered.push({ armyId: army.id, dest: dest.id, order });
        placed = true;
        break;
      }
    }
    if (!placed) result.skipped++;
  }
  return result;
}

// ---------- integration hooks (SPEC §10) ----------
// Combat multiplier from military-goods shortage: 1 = fully equipped,
// 0.5 = rifles are a rumor. Military tick should multiply attack/defense
// (or org recovery) by this. Price/supply come from the nation's LOCAL
// market area (state.markets via sim.marketPrice; diplomacy already
// imports sim, so no new cycle), not the world aggregate: a blockaded
// or arms-poor market feels its own shortage. Domestic arms industry,
// import routes, trade pacts and a solvent treasury cushion it.
export function equipmentShortageDetail(state, nationId) {
  ensure(state);
  const detail = { factor: 1, shortage: 0, goods: {} };
  if (!alive(state, nationId)) return detail;
  let shortage = 0, counted = 0;
  const leaderId = state.nations[nationId]?.marketId;
  const localMarket = (leaderId && state.markets?.[leaderId]) || null;
  for (const goodId of ['arms', 'artillery']) {
    const local = localMarket?.goods?.[goodId];
    const m = local || state.market?.[goodId];
    const base = m?.basePrice || DATA.GOODS?.[goodId]?.basePrice;
    if (!m || !base) continue;
    counted++;
    const localPrice = typeof SIM.marketPrice === 'function'
      ? SIM.marketPrice(state, nationId, goodId) : (m.price || base);
    const priceRatio = (localPrice || base) / base;
    const supplyRatio = (m.demand || 0) > 0 ? (m.supply || 0) / m.demand : 1;
    const goodShortage = clamp(0.35 * Math.max(0, priceRatio - 1)
      + 0.4 * Math.max(0, 1 - supplyRatio), 0, 0.5);
    detail.goods[goodId] = { priceRatio: round1(priceRatio * 100) / 100, supplyRatio: round1(supplyRatio * 100) / 100, shortage: round1(goodShortage * 100) / 100 };
    shortage += goodId === 'arms' ? goodShortage * 0.7 : goodShortage * 0.3;
  }
  if (!counted) return detail;
  // Cushions.
  let cushion = 0;
  for (const p of provincesOwned(state, nationId)) {
    for (const [bid, b] of Object.entries(p.buildings || {})) {
      if (/arms|artillery|munition|weapon|arsenal/.test(bid)) cushion += 0.02 * (b.level || 1);
    }
  }
  const n = nation(state, nationId);
  for (const route of n.tradeRoutes || []) {
    if (route.importing && ['arms', 'artillery'].includes(route.good)) cushion += 0.05;
  }
  if (pactsOf(state, nationId).some((p) => ['trade', 'customs_union'].includes(p.type))) cushion += 0.03;
  if ((n.treasury || 0) < 0) cushion -= 0.08; // cannot pay suppliers
  shortage = clamp(shortage - clamp(cushion, -0.1, 0.25), 0, 0.5);
  detail.shortage = round1(shortage * 100) / 100;
  detail.factor = round1((1 - shortage) * 100) / 100;
  return detail;
}
export function equipmentShortage(state, nationId) {
  return equipmentShortageDetail(state, nationId).factor;
}

export function legitimacyOf(state, nationId) {
  const n = nation(state, nationId);
  if (!n) return 50;
  if (isNum(n.legitimacy)) return clamp(n.legitimacy, 0, 100);
  const approvals = Object.values(n.igs || {}).map((ig) => ig.approval || 0);
  const avg = approvals.length ? approvals.reduce((s, v) => s + v, 0) / approvals.length : 0;
  return clamp(50 + avg / 2 - (n.radicals || 0), 0, 100);
}
function adjustIg(state, nationId, ig, delta) {
  const entry = nation(state, nationId)?.igs?.[ig];
  if (entry) entry.approval = clamp((entry.approval || 0) + delta, -100, 100);
}
export function recordGeneralVictory(state, generalId, nationId, scale = 1) {
  ensure(state);
  if (!generalId) return null;
  const entry = state.generalPopularity[generalId]
    || (state.generalPopularity[generalId] = { popularity: 0, nation: nationId, wins: 0, lastWinDay: null });
  entry.nation = nationId || entry.nation;
  entry.wins = (entry.wins || 0) + 1;
  entry.popularity = clamp((entry.popularity || 0) + 8 * scale, 0, 100);
  entry.lastWinDay = state.day;
  return entry;
}
// Battle outcome -> prestige / legitimacy / IG approval / radicals (SPEC §10:
// victories legitimize, defeats radicalize — France 1870, Russia 1905).
// scale ~1 for a normal battle, 2-3 for a war-deciding one. opts may be a
// number (scale) or { scale, winnerGeneral, loserGeneral }.
export function onBattleOutcome(state, winner, loser, opts = 1) {
  ensure(state);
  const scale = clamp(isNum(opts) ? opts : (opts?.scale ?? 1), 0.1, 5);
  const W = nation(state, winner), L = nation(state, loser);
  if (!W || !L) return { ok: false, msg: 'Nation not found.' };
  W.prestige = (W.prestige || 0) + 2 * scale;
  L.prestige = Math.max(0, (L.prestige || 0) - 2 * scale);
  W.legitimacy = clamp(legitimacyOf(state, winner) + 3 * scale, 0, 100);
  L.legitimacy = clamp(legitimacyOf(state, loser) - 4 * scale, 0, 100);
  adjustIg(state, winner, 'military', 2 * scale);
  adjustIg(state, winner, 'armed_forces', 2 * scale);
  adjustIg(state, winner, 'petite_bourgeoisie', 1 * scale);
  adjustIg(state, loser, 'military', -2 * scale);
  adjustIg(state, loser, 'armed_forces', -2 * scale);
  adjustIg(state, loser, 'trade_unions', -1.5 * scale);
  adjustIg(state, loser, 'rural_folk', -1.5 * scale);
  L.radicals = clamp((L.radicals || 0) + 0.4 * scale, 0, 60);
  W.loyalists = clamp((W.loyalists || 0) + 0.3 * scale, 0, 60);
  addRelation(state, winner, loser, -5);
  if (opts && typeof opts === 'object') {
    if (opts.winnerGeneral) recordGeneralVictory(state, opts.winnerGeneral, winner, scale);
    if (opts.loserGeneral && state.generalPopularity[opts.loserGeneral]) {
      const e = state.generalPopularity[opts.loserGeneral];
      e.popularity = clamp((e.popularity || 0) - 6 * scale, 0, 100);
    }
  }
  return {
    ok: true, winner, loser, scale,
    winnerLegitimacy: round1(W.legitimacy), loserLegitimacy: round1(L.legitimacy),
  };
}
// Weekly: popularity decays; a very popular general + a shaky regime =
// coup risk. Sets state.pendingCoup for events.js to consume, adds a
// modifier, and notifies. One pending coup per nation, with a cooldown.
export function tickGeneralPopularity(state) {
  ensure(state);
  const events = [];
  for (const [generalId, entry] of Object.entries(state.generalPopularity)) {
    entry.popularity = clamp((entry.popularity || 0) * 0.985, 0, 100);
    const nationId = entry.nation || DATA.GENERALS?.[generalId]?.nation;
    if (!nationId || !alive(state, nationId)) continue;
    if (entry.popularity < 70) continue;
    if (legitimacyOf(state, nationId) >= 40) continue;
    if (state.pendingCoup?.nation === nationId) continue;
    if (entry.coupCooldownUntil && state.day < entry.coupCooldownUntil) continue;
    entry.coupCooldownUntil = state.day + 365;
    const generalName = DATA.GENERALS?.[generalId]?.name || generalId;
    state.pendingCoup = {
      nation: nationId, general: generalId, generalName,
      popularity: round1(entry.popularity), day: state.day,
    };
    const n = nation(state, nationId);
    n.modifiers ||= [];
    if (!n.modifiers.some((m) => m.id === 'popular_general')) {
      n.modifiers.push({
        id: 'popular_general',
        label: `${generalName} looms over the government`,
        untilDay: state.day + 365,
        effects: { radicals: 0.03, military: 0.05 },
      });
    }
    notify(state, `${generalName} returns a hero to a government nobody believes in. `
      + `Coup talk is open in ${nationName(state, nationId)}.`, 'politics');
    events.push({ type: 'coup_risk', nation: nationId, general: generalId });
  }
  return events;
}
