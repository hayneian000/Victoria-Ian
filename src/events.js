// events.js — historical events, nation flavor, objectives, decisions.
// All text original. Deep-dive teaching level; Romanian terms glossed.
// Robust by design: every lookup guarded; sim/military are loaded lazily so a
// missing/renamed export can never break event firing (local fallbacks below).

let SIM = null, MIL = null, DIP = null, POL = null;
try { import('./sim.js').then(m => { SIM = m; }).catch(() => {}); } catch (e) { /* fallback */ }
try { import('./military.js').then(m => { MIL = m; }).catch(() => {}); } catch (e) { /* fallback */ }
try { import('./diplomacy.js').then(m => { DIP = m; }).catch(() => {}); } catch (e) { /* fallback */ }
try { import('./politics.js').then(m => { POL = m; }).catch(() => {}); } catch (e) { /* fallback */ }

// ---------- guarded helpers ----------
export const N = (s, id) => (s && s.nations && id && s.nations[id]) || null;
export const alive = (s, id) => { const n = N(s, id); return !!(n && n.alive !== false); };
export const year = s => (s && s.date && s.date.y) || 1836;
export const yearBetween = (s, a, b) => year(s) >= a && year(s) <= b;
export const owns = (s, nation, prov) => !!(s && s.provinces && s.provinces[prov] && s.provinces[prov].owner === nation);
export const ownerOf = (s, prov) => (s && s.provinces && s.provinces[prov] && s.provinces[prov].owner) || null;
export const ownsAny = (s, nation, provs) => (provs || []).some(p => owns(s, nation, p));
export const provinceCount = (s, nation) => !s || !s.provinces ? 0 :
  Object.values(s.provinces).filter(p => p && p.owner === nation).length;
export const hasTech = (s, nation, tech) => { const n = N(s, nation); return !!(n && Array.isArray(n.techs) && n.techs.includes(tech)); };
export const lawIs = (s, nation, group, law) => { const n = N(s, nation); return !!(n && n.laws && n.laws[group] === law); };
export function rel(s, a, b) {
  if (!s || !s.relations || !a || !b) return 0;
  const v = s.relations[`${a}|${b}`] ?? s.relations[`${b}|${a}`];
  return typeof v === 'number' && isFinite(v) ? v : 0;
}
export function addRel(s, a, b, delta) {
  if (!s || !a || !b || a === b) return;
  s.relations = s.relations || {};
  const clamp = v => Math.max(-200, Math.min(200, v));
  s.relations[`${a}|${b}`] = clamp(rel(s, a, b) + delta);
  s.relations[`${b}|${a}`] = s.relations[`${a}|${b}`];
}
export const atWarWith = (s, a, b) => !!(s && Array.isArray(s.wars) && s.wars.some(w => w &&
  ((w.attackers || []).includes(a) && (w.defenders || []).includes(b)) ||
  ((w.attackers || []).includes(b) && (w.defenders || []).includes(a))));
export const atWar = (s, a) => !!(s && Array.isArray(s.wars) && s.wars.some(w => w &&
  ((w.attackers || []).includes(a) || (w.defenders || []).includes(a))));
export const warBetween = (s, a, b) => (s?.wars || []).find(w => w &&
  (((w.attackers || []).includes(a) && (w.defenders || []).includes(b)) ||
   ((w.attackers || []).includes(b) && (w.defenders || []).includes(a)))) || null;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, isFinite(v) ? v : lo));
function bump(n, key, delta, lo = -1e9, hi = 1e9) {
  if (!n) return 0; n[key] = clamp((typeof n[key] === 'number' ? n[key] : 0) + delta, lo, hi); return n[key];
}
export function rngSafe(s) {
  if (SIM && typeof SIM.rng === 'function') { try { const v = SIM.rng(s); if (typeof v === 'number') return v; } catch (e) {} }
  if (!s) return Math.random();
  s.rngState = ((s.rngState ?? s.seed ?? 1836) * 1664525 + 1013904223) >>> 0;
  return s.rngState / 4294967296;
}
export function notifySafe(s, text, kind = 'event') {
  if (!s) return;
  if (SIM && typeof SIM.addNotification === 'function') { try { SIM.addNotification(s, text, kind); return; } catch (e) {} }
  s.notifications = s.notifications || [];
  s.notifications.push({ day: s.day || 0, text, kind });
}
export function addModifier(s, nation, id, label, days, effects) {
  const n = N(s, nation); if (!n) return;
  n.modifiers = Array.isArray(n.modifiers) ? n.modifiers : [];
  n.modifiers = n.modifiers.filter(m => m && m.id !== id);
  const fx = { ...(effects || {}) };
  // Translate to sim's effect keys (industry/agriculture/trade/military/growth/...).
  if (fx.production) { fx.industry = (fx.industry || 0) + fx.production; fx.agriculture = (fx.agriculture || 0) + fx.production; fx.trade = (fx.trade || 0) + fx.production / 2; }
  if (fx.militaryMorale) fx.military = (fx.military || 0) + fx.militaryMorale;
  if (fx.popGrowth) fx.growth = (fx.growth || 0) + fx.popGrowth;
  n.modifiers.push({ id, label, untilDay: (s.day || 0) + days, effects: fx });
}
export function igShift(s, nation, ig, approval = 0, clout = 0) {
  const n = N(s, nation); if (!n) return;
  n.igs = n.igs || {}; n.igs[ig] = n.igs[ig] || { clout: 5, approval: 0 };
  bump(n.igs[ig], 'approval', approval, -100, 100);
  bump(n.igs[ig], 'clout', clout * 100, 0, 60); // sim clout ~5-24
}
export function setLaw(s, nation, group, law) { const n = N(s, nation); if (n) { n.laws = n.laws || {}; n.laws[group] = law; } }
export function transferProvince(s, prov, to) {
  if (!s || !s.provinces || !s.provinces[prov] || !alive(s, to)) return false;
  s.provinces[prov].owner = to; s.provinces[prov].controller = to; s.provinces[prov].occupation = 0;
  return true;
}
// The state that speaks for the Romanian principalities right now (divergence-aware).
export function romanianState(s) {
  if (alive(s, 'ROM')) return 'ROM';
  if (s && (s.player === 'WAL' || s.player === 'MOL') && alive(s, s.player)) return s.player;
  if (alive(s, 'WAL')) return 'WAL';
  if (alive(s, 'MOL')) return 'MOL';
  return null;
}
const isRomanian = (s, n) => n === 'ROM' || n === 'WAL' || n === 'MOL';
const GP = ['GBR', 'FRA', 'PRU', 'GER', 'AUS', 'RUS', 'OTT'];
// Deterministic hash-chance for repeatable events (triggers must be side-effect free).
function hashChance(s, nation, id, p) {
  let h = 2166136261; const str = `${id}|${nation}|${year(s)}|${s && s.date ? s.date.m : 1}`;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) / 4294967296) < p;
}
// Per-run timing jitter for historical windows: deterministic in
// (seed, eventId), so the same crisis lands a year or two early/late in
// different runs instead of on the same January every time.
function seedJitter(s, id, lo, hi) {
  let h = 2166136261; const str = `${(s && s.seed) ?? 1836}|${id}|jitter`;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return lo + Math.floor(((h >>> 0) / 4294967296) * (hi - lo + 1));
}
const FORMABLE_NAMES = { BUL: ['Bulgaria', 'sofia'], ALB: ['Albania', 'cetinje'], ROM: ['Romania', 'bucharest'],
  GER: ['Germany', 'berlin'], ITA: ['Italy', 'rome'], CSA: ['Confederate States', 'richmond'],
  TPG: ['Taiping Heavenly Kingdom', 'nanjing'], MAH: ['Mahdist Sudan', 'khartoum'],
  NGC: ['North German Confederation', 'berlin'], USA: ['United States', 'washington'],
  IND: ['India', 'delhi'], ETH: ['Ethiopia', 'addis_ababa'], ZUL: ['Zululand', 'zululand'] };
// Formation continuity, local mirror of sim.carryFormationContinuity
// (QA R2 Major 3 / Minor 5): decisions taken, objectives, modifiers
// (merged by id, latest expiry) and per-nation event quotas carry from
// predecessors to the successor, so WAL->ROM cannot re-take secularize /
// ports / colonists / bank with stacking modifiers, and maxFires quotas
// (cholera x3) do not reset under the new tag.
export function carryContinuity(s, fromIds, toId) {
  const tgt = N(s, toId);
  const from = (fromIds || []).filter(id => id && id !== toId && N(s, id));
  if (!tgt || !from.length) return tgt;
  if (SIM && typeof SIM.carryFormationContinuity === 'function') {
    try { return SIM.carryFormationContinuity(s, from, toId, tgt); } catch (e) { /* local below */ }
  }
  const union = key => [...new Set([...(tgt[key] || []),
    ...from.flatMap(id => N(s, id)[key] || [])])];
  tgt.decisionsTaken = union('decisionsTaken');
  tgt.objectivesDone = union('objectivesDone');
  const mods = new Map();
  for (const m of [...from.flatMap(id => N(s, id).modifiers || []), ...(tgt.modifiers || [])]) {
    if (!m || !m.id) continue;
    const prev = mods.get(m.id);
    if (!prev || (m.untilDay ?? Infinity) > (prev.untilDay ?? Infinity)) mods.set(m.id, m);
  }
  tgt.modifiers = [...mods.values()];
  for (const store of ['eventCounts', 'eventCooldowns']) {
    if (!s[store]) continue;
    for (const [key, v] of Object.entries(s[store])) {
      const i = key.lastIndexOf(':');
      if (i < 0 || !from.includes(key.slice(i + 1))) continue;
      const nk = `${key.slice(0, i)}:${toId}`;
      s[store][nk] = Math.max(s[store][nk] || 0, v || 0);
    }
  }
  if (Array.isArray(s.firedEvents)) {
    for (const key of [...s.firedEvents]) {
      const i = String(key).lastIndexOf(':');
      if (i < 0 || !from.includes(String(key).slice(i + 1))) continue;
      const nk = `${String(key).slice(0, i)}:${toId}`;
      if (!s.firedEvents.includes(nk)) s.firedEvents.push(nk);
    }
  }
  return tgt;
}
// formNationSafe(s, fromIds, toId, provinceIds?, templateId?)
// - No provinceIds: classic merger (predecessors absorbed, as before).
// - With provinceIds: SECESSION/emergence — target is created (or revived) from
//   a template nation, only the listed provinces transfer, predecessors stay
//   alive. This is how CSA / TPG / MAH become real nations without killing
//   USA / QIN / EGY. Sim's formNation(state, from, to, provinceIds) is tried
//   first when present (typeof-guarded); local fallback mirrors its contract.
export function formNationSafe(s, fromIds, toId, provinceIds, templateId) {
  if (!s || !toId) return false;
  s.nations = s.nations || {};
  const from = (fromIds || []).filter(id => alive(s, id) && id !== toId);
  // Suzerainty inheritance: unification of tributaries does not abolish the
  // suzerain. Romania formed from WAL+MOL remains an Ottoman tributary
  // (tribute continues) until independence is won separately; Bulgaria
  // carved from Ottoman land likewise starts as a tributary principality.
  const inheritedSuzerain = () => {
    const suzs = [...new Set(from.map(id => (N(s, id) || {}).suzerain).filter(Boolean))];
    if (suzs.length === 1 && !from.includes(suzs[0]) && alive(s, suzs[0])) return suzs[0];
    if (toId === 'ROM' && alive(s, 'OTT') && from.some(id => id === 'WAL' || id === 'MOL')) return 'OTT';
    if (toId === 'BUL' && alive(s, 'OTT') && (from.includes('OTT') || !from.length)) return 'OTT';
    return null;
  };
  const applySuzerainty = () => {
    const tgt = N(s, toId);
    if (tgt) {
      const suz = inheritedSuzerain();
      if (suz) { tgt.suzerain = suz; tgt.customsUnion = suz; }
    }
  };
  const provs = Array.isArray(provinceIds) ? provinceIds.filter(p => s.provinces && s.provinces[p]) : null;
  if (provs) {
    if (SIM && typeof SIM.formNation === 'function' && !alive(s, toId)) {
      try { SIM.formNation(s, from, toId, provs); if (alive(s, toId)) {
        for (const p of provs) if (ownerOf(s, p) !== toId) transferProvince(s, p, toId);
        applySuzerainty(); carryContinuity(s, from, toId);
        return true; } } catch (e) { /* fall through to local secession */ }
    }
    if (!alive(s, toId)) {
      const template = N(s, templateId) || N(s, from[0]) || N(s, 'SRB') || N(s, 'GRE') ||
        Object.values(s.nations).find(x => x && x.alive);
      if (!template) return false;
      const tgt = JSON.parse(JSON.stringify(template));
      tgt.id = toId; tgt.name = (FORMABLE_NAMES[toId] || [toId])[0];
      if (FORMABLE_NAMES[toId] && FORMABLE_NAMES[toId][1]) tgt.capital = FORMABLE_NAMES[toId][1];
      tgt.alive = true; tgt.suzerain = inheritedSuzerain(); tgt.customsUnion = tgt.suzerain;
      tgt.treasury = Math.max(150, Math.round((template.treasury || 300) * 0.35));
      tgt.prestige = Math.max(15, Math.round((template.prestige || 30) * 0.6));
      tgt.infamy = 0; tgt.warExhaustion = 0; tgt.mobilized = false;
      tgt.modifiers = []; tgt.decisionsTaken = []; tgt.objectivesDone = [];
      tgt.constructionQueue = []; tgt.tradeRoutes = []; tgt.research = null; tgt.lawEnactment = null;
      s.nations[toId] = tgt;
      carryContinuity(s, from, toId);
    }
    let moved = 0;
    for (const p of provs) if (transferProvince(s, p, toId)) moved++;
    const tgt = N(s, toId);
    if (tgt && (!s.provinces[tgt.capital] || ownerOf(s, tgt.capital) !== toId) && provs.length)
      tgt.capital = provs.find(p => ownerOf(s, p) === toId) || tgt.capital;
    notifySafe(s, `${(tgt && tgt.name) || toId} has been proclaimed${moved ? ` (${moved} province(s))` : ''}.`, 'major');
    return alive(s, toId);
  }
  // Normal formation via sim when target does not yet exist.
  if (from.length && !alive(s, toId) && SIM && typeof SIM.formNation === 'function') {
    try { SIM.formNation(s, from, toId); if (alive(s, toId)) { applySuzerainty(); carryContinuity(s, from, toId); return true; } } catch (e) { /* fall through */ }
  }
  if (!from.length && alive(s, toId)) return true;
  if (!from.length && !alive(s, toId)) {
    // Predecessor-less emergence (e.g. Bulgaria from Ottoman Rumelia): clone a
    // full nation object from a living minor so sim fields are all present.
    const template = N(s, templateId) || N(s, 'SRB') || N(s, 'GRE') || Object.values(s.nations).find(x => x && x.alive);
    if (!template) return false;
    const tgt = JSON.parse(JSON.stringify(template));
    tgt.id = toId; tgt.name = (FORMABLE_NAMES[toId] || [toId])[0];
    if (FORMABLE_NAMES[toId] && FORMABLE_NAMES[toId][1]) tgt.capital = FORMABLE_NAMES[toId][1];
    tgt.alive = true; tgt.suzerain = inheritedSuzerain(); tgt.customsUnion = tgt.suzerain;
    tgt.treasury = 350; tgt.prestige = 22;
    tgt.infamy = 0; tgt.warExhaustion = 0; tgt.mobilized = false;
    tgt.modifiers = []; tgt.decisionsTaken = []; tgt.objectivesDone = [];
    tgt.constructionQueue = []; tgt.tradeRoutes = []; tgt.research = null; tgt.lawEnactment = null;
    s.nations[toId] = tgt;
    notifySafe(s, `${tgt.name} has been proclaimed.`, 'major');
    return true;
  }
  // Merge predecessors into target (target may already exist, e.g. ITA absorbing PAP).
  const base = N(s, from[0]) || {};
  const existed = alive(s, toId);
  const tgt = s.nations[toId] = existed ? s.nations[toId] : JSON.parse(JSON.stringify(base));
  tgt.id = toId; tgt.alive = true;
  if (!existed) tgt.suzerain = inheritedSuzerain();
  tgt.customsUnion = tgt.suzerain || null;
  if (!existed) {
    tgt.treasury = Math.max(-350, from.reduce((a, id) => a + (N(s, id).treasury || 0), 0));
    tgt.prestige = Math.min(150, Math.max(...from.map(id => N(s, id).prestige || 0)) + 6);
    tgt.techs = [...new Set(from.flatMap(id => N(s, id).techs || []))];
  } else {
    tgt.treasury = Math.max(-350, (tgt.treasury || 0) + from.reduce((a, id) => a + (N(s, id).treasury || 0), 0) / 2); // debt consolidation, as sim.formNation
  }
  tgt.modifiers = Array.isArray(tgt.modifiers) ? tgt.modifiers : [];
  tgt.decisionsTaken = tgt.decisionsTaken || []; tgt.objectivesDone = tgt.objectivesDone || [];
  carryContinuity(s, from, toId);
  if (s.provinces) for (const p of Object.values(s.provinces))
    if (p && from.includes(p.owner)) { p.owner = toId; if (from.includes(p.controller)) p.controller = toId; }
  if (s.armies) for (const a of Object.values(s.armies)) if (a && from.includes(a.nation)) a.nation = toId;
  if (s.fleets) for (const f of Object.values(s.fleets)) if (f && from.includes(f.nation)) f.nation = toId;
  // Diplomatic continuity in the merge path too (sim.formNation does the
  // same): wars/truces/pacts of absorbed predecessors re-point to the
  // successor, and a war between two absorbed states (ITA vs PAP as Rome
  // is absorbed) does not become a war of the successor against itself.
  const remap = id => (from.includes(id) ? toId : id);
  if (Array.isArray(s.wars)) {
    for (const war of s.wars) {
      war.attackers = [...new Set((war.attackers || []).map(remap))];
      war.defenders = [...new Set((war.defenders || []).map(remap))];
      for (const g of war.goals || []) {
        g.nation = remap(g.nation);
        if (g.target) g.target = remap(g.target);
      }
    }
    s.wars = s.wars.filter(w => !w.attackers.some(id => w.defenders.includes(id)));
  }
  if (Array.isArray(s.truces)) {
    s.truces = s.truces.map(t => ({ ...t, a: remap(t.a), b: remap(t.b) }))
      .filter(t => t.a !== t.b);
  }
  if (Array.isArray(s.pacts)) {
    s.pacts = s.pacts.map(p => ({ ...p, a: remap(p.a), b: remap(p.b) }))
      .filter(p => p.a !== p.b);
  }
  for (const id of from) { const n = N(s, id); if (n) n.alive = false; }
  if (from.includes(s.player)) s.player = toId;
  notifySafe(s, `${tgt.name || toId} has been formed.`, 'major');
  return true;
}
export function declareWarSafe(s, attacker, defender, goalType = 'humiliate') {
  if (!alive(s, attacker) || !alive(s, defender) || attacker === defender) return false;
  if (atWarWith(s, attacker, defender)) return true;
  if (MIL && typeof MIL.declareWar === 'function') {
    try {
      MIL.declareWar(s, attacker, defender, { nation: attacker, type: goalType, target: defender });
      if (atWarWith(s, attacker, defender)) return true;
    } catch (e) { /* fall through */ }
  }
  s.wars = Array.isArray(s.wars) ? s.wars : [];
  s.nextId = (s.nextId || 1);
  s.wars.push({ id: 'war' + (s.nextId++), attackers: [attacker], defenders: [defender],
    goals: [{ nation: attacker, type: goalType, target: defender }], score: {}, startDay: s.day || 0, battles: [] });
  notifySafe(s, `${attacker} has declared war on ${defender}.`, 'war');
  return true;
}
export function brigadeCount(s, nation) {
  let n = 0;
  for (const a of Object.values((s && s.armies) || {}))
    if (a && a.nation === nation) n += (a.brigades || []).length;
  return n;
}
// Start a diplomatic play if diplomacy.js has loaded; returns playId or
// null. Plays are the antagonist mechanism: visible escalation, backers,
// a back-down option, and war at 100 - not a coin flip in the dark.
export function startPlaySafe(s, initiator, target, goal) {
  if (!alive(s, initiator) || !alive(s, target) || initiator === target) return null;
  if (atWarWith(s, initiator, target)) return null;
  if (DIP && typeof DIP.startPlay === 'function') {
    try {
      const r = DIP.startPlay(s, initiator, target, goal);
      if (r && r.ok) return r.playId || (r.play && r.play.id) || true;
    } catch (e) { /* fall through */ }
  }
  return null;
}
// Independence is not a flat £250k (QA R2 Major 1): recognition diplomacy
// and the war chest scale with how strong and how hostile the suzerain
// is, and get cheaper once the Eastern Crisis makes the Porte's Balkan
// position untenable (1876+) or it is already at war.
export function independenceCost(s, n) {
  const self = N(s, n);
  const suzerain = self && self.suzerain;
  if (!suzerain) return 250;
  const ottBrig = brigadeCount(s, suzerain);
  const ottAtWar = (s.wars || []).some(w => [...(w.attackers || []), ...(w.defenders || [])].includes(suzerain));
  let cost = 250 + Math.max(0, ottBrig - 16) * 14
    + Math.max(0, -rel(s, n, suzerain)) * 1.2
    - Math.max(0, rel(s, n, suzerain)) * 0.8;
  if (year(s) >= 1876) cost -= 110;
  if (ottAtWar) cost -= 90;
  if ((N(s, suzerain)?.warExhaustion || 0) > 0.3) cost -= 60;
  return Math.round(clamp(cost, 170, 680));
}
// Probability the suzerain answers a proclamation with a diplomatic play
// (protectorate goal: back down and suzerainty is restored, or fight).
// Early + strong + hostile Porte = near-certain reaction; 1877, a
// distracted/exhausted Porte, good relations, a real army of your own,
// or a great-power patron all buy safety. Player-facing only: the AI
// independence path (ai.js war goals) is unchanged, so observer
// headlines do not move.
export function independenceReactionChance(s, n) {
  const self = N(s, n);
  const suzerain = self && self.suzerain;
  if (!suzerain || !alive(s, suzerain)) return 0;
  let p = year(s) < 1870 ? 0.82 : year(s) < 1877 ? 0.58 : 0.32;
  const ottAtWar = (s.wars || []).some(w => [...(w.attackers || []), ...(w.defenders || [])].includes(suzerain));
  if (ottAtWar) p *= 0.38;
  if ((N(s, suzerain)?.warExhaustion || 0) > 0.3) p *= 0.55;
  const ratio = brigadeCount(s, n) / Math.max(1, brigadeCount(s, suzerain));
  if (ratio >= 0.5) p *= 0.55; else if (ratio >= 0.3) p *= 0.75; else if (ratio < 0.15) p = Math.min(0.95, p * 1.15);
  p -= clamp(rel(s, n, suzerain), -80, 80) * 0.0022;
  if ((self.prestige || 0) >= 70) p *= 0.75;
  if (rel(s, n, 'FRA') >= 50 || rel(s, n, 'GBR') >= 50) p *= 0.7;
  return clamp(p, 0.03, 0.95);
}
export function mobilizeSafe(s, nation) {
  if (!alive(s, nation)) return false;
  if (MIL && typeof MIL.mobilize === 'function') { try { MIL.mobilize(s, nation); return true; } catch (e) {} }
  N(s, nation).mobilized = true; return true;
}
// ---------- world-expansion helpers (all guarded; sim/military APIs optional) ----------
export const fired = (s, id) => !!(s && Array.isArray(s.firedEvents) &&
  s.firedEvents.some(x => x === id || String(x).startsWith(id + ':')));
export const getFlag = (s, k) => !!(s && s.flags && s.flags[k]);
export function setFlag(s, k, v = true) { if (s) { s.flags = (s.flags && typeof s.flags === 'object') ? s.flags : {}; s.flags[k] = v; } }
export const radicalsOf = (s, n) => { const x = N(s, n); return x && typeof x.radicals === 'number' ? x.radicals : 0; };
export const solOf = (s, n) => { const x = N(s, n); return x && typeof x.solAvg === 'number' ? x.solAvg : 10; };
export const igClout = (s, n, ig) => { const x = N(s, n); return x && x.igs && x.igs[ig] && typeof x.igs[ig].clout === 'number' ? x.igs[ig].clout : 0; };
// Social pressure proxy: radicals + low standard of living + repressive laws.
// Condition-based triggers use this so 1848-style crises emerge from the sim
// state rather than a calendar, with a monthly hash so they usually arrive.
export function pressure(s, n) {
  if (!alive(s, n)) return 0;
  let p = radicalsOf(s, n) + Math.max(0, 12 - solOf(s, n)) * 1.5;
  if (lawIs(s, n, 'voting', 'no_voting') || lawIs(s, n, 'governance', 'absolute_monarchy')) p += 4;
  if (lawIs(s, n, 'labor', 'serfdom')) p += 4;
  if (hasSlavery(s, n)) p += 3;
  return p;
}
export const crisisLikely = (s, n, id, p = 0.09) => pressure(s, n) >= 14 || hashChance(s, n, id, p);
export function transferList(s, provs, to, fromOwner) {
  let moved = 0;
  for (const p of provs || []) {
    if (!s || !s.provinces || !s.provinces[p]) continue;
    if (fromOwner && ownerOf(s, p) !== fromOwner) continue;
    if (ownerOf(s, p) === to) continue;
    if (transferProvince(s, p, to)) moved++;
  }
  return moved;
}
export function joinWarSafe(s, joiner, ally, enemy, goalType = 'humiliate') {
  if (!alive(s, joiner) || !alive(s, enemy) || joiner === enemy) return false;
  if (atWarWith(s, joiner, enemy)) return true;
  const w = (s.wars || []).find(x => x && ((x.attackers || []).includes(ally) && (x.defenders || []).includes(enemy)) ||
    ((x.defenders || []).includes(ally) && (x.attackers || []).includes(enemy)));
  if (w) {
    if ((w.attackers || []).includes(ally)) { w.attackers = [...new Set([...w.attackers, joiner])]; }
    else { w.defenders = [...new Set([...(w.defenders || []), joiner])]; }
    w.goals = Array.isArray(w.goals) ? w.goals : [];
    w.goals.push({ nation: joiner, type: goalType, target: enemy });
    notifySafe(s, `${joiner} joins the war alongside ${ally}.`, 'war');
    return true;
  }
  return declareWarSafe(s, joiner, enemy, goalType);
}
export function endWarSafe(s, a, b) {
  if (!s || !Array.isArray(s.wars)) return false;
  const before = s.wars.length;
  s.wars = s.wars.filter(w => !(w && (((w.attackers || []).includes(a) && (w.defenders || []).includes(b)) ||
    ((w.attackers || []).includes(b) && (w.defenders || []).includes(a)))));
  return s.wars.length !== before;
}
// Spawn brigades: military.recruitBrigade when the province is owned and the
// API is loaded; otherwise a direct army object (rebels/communards holding a
// province they do not legally own). Never throws, returns brigades created.
export function spawnArmySafe(s, nation, province, count = 3, type = 'infantry', name) {
  if (!alive(s, nation) || !s.provinces || !s.provinces[province]) return 0;
  let made = 0;
  if (MIL && typeof MIL.recruitBrigade === 'function' && owns(s, nation, province)) {
    for (let i = 0; i < count; i++) {
      try { const r = MIL.recruitBrigade(s, nation, province, type); if (r && r.ok === false) break; made++; }
      catch (e) { break; }
    }
    if (made >= count) return made;
  }
  s.armies = (s.armies && typeof s.armies === 'object') ? s.armies : {};
  s.nextId = (s.nextId || 1);
  const id = 'army' + (s.nextId++);
  const brigades = [];
  for (let i = made; i < count; i++)
    brigades.push({ type, strength: 3000, org: type === 'irregular' ? 40 : 65, home: province, reserve: false });
  s.armies[id] = { id, nation, province, name: name || `${nation} Army`, general: null,
    brigades, move: null, inBattle: null, stance: 'normal' };
  return count;
}
// Revolution/civil-war army split: a fraction of `from`'s armies defect to
// `to` (deterministic: armies in/near listed provinces first, then alternate).
export function defectArmies(s, from, to, fraction = 0.4, nearProvinces) {
  if (!s || !s.armies || !alive(s, to)) return 0;
  const mine = Object.values(s.armies).filter(a => a && a.nation === from);
  if (!mine.length) return 0;
  const near = new Set(nearProvinces || []);
  mine.sort((a, b) => (near.has(b.province) ? 1 : 0) - (near.has(a.province) ? 1 : 0));
  const k = Math.max(1, Math.round(mine.length * clamp(fraction, 0, 0.9)));
  let moved = 0;
  for (let i = 0; i < k && i < mine.length; i++) { mine[i].nation = to; moved++; }
  return moved;
}
// Population loss in listed provinces (famine/war/reconquest), fraction 0..1.
export function popLoss(s, provs, fraction) {
  let lost = 0;
  for (const p of provs || []) {
    const prov = s && s.provinces && s.provinces[p];
    if (!prov || typeof prov.pop !== 'number') continue;
    const d = prov.pop * clamp(fraction, 0, 0.9);
    prov.pop = Math.max(1, prov.pop - d); lost += d;
    if (typeof prov.radicals === 'number') prov.radicals = clamp(prov.radicals + fraction * 20, 0, 100);
  }
  return Math.round(lost);
}
export const nationProvinces = (s, n) => !s || !s.provinces ? [] :
  Object.values(s.provinces).filter(p => p && p.owner === n).map(p => p.id);
// Slavery law group (sim addition in parallel; ids guessed defensively).
const SLAVERY_LAWS = ['slavery_allowed', 'slave_trade', 'chattel_slavery', 'legacy_slavery', 'slavery', 'debt_slavery'];
export function hasSlavery(s, n) {
  const x = N(s, n); if (!x || x.slaveryAbolished) return false;
  if (x.laws && SLAVERY_LAWS.includes(x.laws.slavery)) return true;
  // Slave pops present in owned provinces also count, whatever the law says.
  return nationProvinces(s, n).some(p => { const pr = s.provinces[p];
    return pr.professions && typeof pr.professions.slaves === 'number' && pr.professions.slaves > 0; });
}
export function abolishSlavery(s, n, compensated = false) {
  const x = N(s, n); if (!x) return 0;
  x.laws = x.laws || {}; x.laws.slavery = 'slavery_banned'; x.slaveryAbolished = true;
  let freed = 0;
  for (const p of nationProvinces(s, n)) {
    const pr = s.provinces[p];
    if (pr.professions && typeof pr.professions.slaves === 'number' && pr.professions.slaves > 0) {
      freed += pr.professions.slaves;
      pr.professions.farmers = (pr.professions.farmers || 0) + pr.professions.slaves * 0.7;
      pr.professions.laborers = (pr.professions.laborers || 0) + pr.professions.slaves * 0.3;
      pr.professions.slaves = 0;
    }
  }
  if (compensated) T(s, n, -180);
  igShift(s, n, 'landowners', compensated ? -8 : -18, -0.03);
  igShift(s, n, 'rural_folk', 12, 0.03); igShift(s, n, 'intelligentsia', 10);
  addModifier(s, n, 'abolition', 'Abolition of slavery', 10 * 365,
    { production: -0.02, radicals: -0.02, growth: 0.01 });
  return Math.round(freed);
}
// Migration system hook (sim addition): record push/pull + modifier fallback.
export function migrationShift(s, n, amount, label) {
  if (!alive(s, n)) return;
  if (s.migrationStats && typeof s.migrationStats === 'object') {
    const ms = s.migrationStats;
    if (typeof ms.emigration === 'number' && amount < 0) ms.emigration += Math.abs(amount);
    if (typeof ms.immigration === 'number' && amount > 0) ms.immigration += amount;
    ms[n] = (typeof ms[n] === 'number' ? ms[n] : 0) + amount;
  }
  addModifier(s, n, amount < 0 ? 'emigration_push' : 'immigration_pull',
    label || (amount < 0 ? 'Emigration push' : 'Immigration pull'), 6 * 365,
    { growth: amount < 0 ? -0.02 : 0.025, production: amount > 0 ? 0.02 : 0 });
}
// Colonization hook (sim addition): queueColonization API if present.
export function colonizeSafe(s, n, prov) {
  if (!alive(s, n) || !prov) return false;
  if (SIM && typeof SIM.queueColonization === 'function') {
    try { const r = SIM.queueColonization(s, n, prov); if (!r || r.ok !== false) return true; } catch (e) { /* fallback */ }
  }
  if (s.provinces && s.provinces[prov] && ownerOf(s, prov) === 'UNC' && !SIM) return transferProvince(s, prov, n);
  addModifier(s, n, 'colonial_claim_' + prov, `Colonial claim: ${prov}`, 8 * 365, { production: 0.01 });
  return true;
}
export function openSuez(s) { if (s) s.suezOpen = true; }
// Start the sim megaproject when available (holder + treasury gated there);
// the opening event remains the fallback completion path.
export function startSuezSafe(s, n) {
  if (!s || s.suezOpen) return false;
  if ((s.megaprojects || []).some(m => m.id === 'suez')) return true;
  const holder = ['suez', 'cairo', 'alexandria'].map(id => ownerOf(s, id)).find(id => id && alive(s, id));
  const who = holder || n;
  if (SIM && typeof SIM.startMegaproject === 'function' && who) {
    try { const r = SIM.startMegaproject(s, who, 'suez'); if (r && r.ok) return true; } catch (e) { /* fallback */ }
  }
  return false;
}

// Small effect shorthands returning nothing; choices compose them + a result string.
const P = (s, n, v) => bump(N(s, n), 'prestige', v, 0, 100000);
const T = (s, n, v) => bump(N(s, n), 'treasury', v);
const RAD = (s, n, v) => bump(N(s, n), 'radicals', v * 100, 0, 100); // sim scale: percent
const LOY = (s, n, v) => bump(N(s, n), 'loyalists', v * 100, 0, 100);
const INF = (s, n, v) => bump(N(s, n), 'infamy', v, 0, 100);
const WE = (s, n, v) => bump(N(s, n), 'warExhaustion', v, 0, 1);
const C = (label, desc, effects) => ({ label, desc, effects });
const E = e => Object.assign({ once: true, major: false, historical: true, category: 'theatre' }, e);

// ================= ROMANIA ARC =================
const ROMANIA_EVENTS = [
E({ id: 'wal_organic_statutes', category: 'romania', nation: 'WAL', major: true,
  title: 'The Organic Statutes: A State on Paper',
  trigger: s => alive(s, 'WAL') && yearBetween(s, 1836, 1839),
  text: () => `Wallachia — Țara Românească (TSAH-ra roh-muh-NYAS-kuh), literally "the Romanian Land," compare Spanish tierra — is not a province of the Ottoman Empire but a tributary principality: it pays the Sultan, flies no foreign policy of its own, and since the Russo-Turkish war of 1828-29 is watched by a Russian protectorate. The Organic Statutes (Regulamentul Organic, 1831-32), drafted under Russian occupation, gave it something new: a written quasi-constitution, a budget, ministries, a national militia, and an assembly dominated by the great boyars (boieri, boy-YAIR — landed magnates, closer to Polish szlachta than to a Western aristocracy of title). The paradox that will drive the next thirty years is already visible: the Statutes modernize the machinery of the state while entrenching the men who profit from corvée labour (clacă, KLAH-kuh) on their estates. Every reformer after Tudor Vladimirescu's failed 1821 rising — whose Pandur militia first demanded that boyars pay taxes like everyone else — has had to decide whether to work through this gilded cage or break it.`,
  choices: [
    C('Govern through the Statutes', 'Legality and Russian goodwill; boyars keep their grip.', (s, n) => { P(s, n, 5); addRel(s, n, 'RUS', 15); igShift(s, n, 'landowners', 10, 0.03); addModifier(s, n, 'organic_order', 'Organic Statute order', 5 * 365, { taxEfficiency: 0.05, radicals: -0.02 }); return 'The ministries function, the budget balances on paper, and St. Petersburg approves. The boyars note, with satisfaction, that reform has been made safe for them.'; }),
    C('Quietly court the liberals', 'Young boyars educated in Paris want a national state, not a protectorate.', (s, n) => { addRel(s, n, 'RUS', -10); addRel(s, n, 'FRA', 10); igShift(s, n, 'intelligentsia', 12, 0.03); igShift(s, n, 'landowners', -8); RAD(s, n, 0.02); return 'Salons in Bucharest (București, boo-koo-RESHT) now debate constitutions in French. The Russian consul reports home that the principality is becoming unreliable.'; }),
  ] }),
E({ id: 'mol_organic_statutes', category: 'romania', nation: 'MOL', major: true,
  title: 'Moldavia Between Two Empires',
  trigger: s => alive(s, 'MOL') && yearBetween(s, 1836, 1839),
  text: () => `Moldavia (Moldova, mol-DOH-va) has been amputated twice in living memory: Bukovina to Austria in 1775, Bessarabia — everything east of the Prut river — to Russia in 1812. What remains, capital Iași (YASH), is an Ottoman tributary under Russian protection, governed under its own Organic Statute. Its boyars are poorer and more factional than Wallachia's, its towns more heavily Jewish and Armenian in trade, its peasants squeezed between estate dues and the grain merchants of Galați on the Danube. The Prut is now an imperial frontier: cousins farm either bank under different sovereigns, different calendars of obligation, the same language. Whether Moldavia's future lies in union with Wallachia, in a restored greater Moldavia, or in survival as a buffer is the open question of your reign. Note the language itself: Romanian is a Romance tongue marooned among Slavic and Hungarian neighbours — apă is water (Spanish agua, but the p shows Latin aqua worn differently), and the definite article glues to the end of the noun, omul "the man," a Balkan habit German would render with a separate der.`,
  choices: [
    C('Lean on the Russian protectorate', 'Security against the Porte; dependence on St. Petersburg.', (s, n) => { addRel(s, n, 'RUS', 20); addRel(s, n, 'OTT', -5); P(s, n, 3); addModifier(s, n, 'russian_protection', 'Russian protection', 5 * 365, { radicals: -0.02 }); return 'Russian officers inspect the militia; Russian consuls veto inconvenient appointments. Iași is safe, and knows the price.'; }),
    C('Balance Porte against protector', 'Play the two suzerains off; keep a Moldavian policy.', (s, n) => { addRel(s, n, 'OTT', 10); addRel(s, n, 'RUS', -5); igShift(s, n, 'intelligentsia', 8, 0.02); P(s, n, 6); return 'Tribute arrives in Istanbul punctually and flattery arrives in St. Petersburg just as punctually. For now, both empires prefer a quiet Moldavia to a contested one.'; }),
  ] }),
E({ id: 'wal_boyar_liberal_struggle', category: 'romania', nation: 'WAL',
  title: 'Boyars, Princes, and the Paris Generation',
  trigger: s => alive(s, 'WAL') && yearBetween(s, 1839, 1847),
  text: () => `The reigning prince rules at the pleasure of two masters and the sufferance of the great boyar families, who treat ministries as family property and the assembly as a veto machine. Against them stands a new type: the bonjourist — so called because he greets you in French — a young boyar or merchant's son back from Paris with ideas about constitutions, property law, and a Romanian nation that includes Transylvania. The conflict is not simply reaction versus progress. Many great boyars genuinely want railways, ports, and predictable courts; what they do not want is land reform, equal taxation, or a prince strong enough to impose either. Every measure you pass will teach one camp that the state is theirs to capture.`,
  choices: [
    C('Buy boyar cooperation', 'Offices and tax exemptions in exchange for a working assembly.', (s, n) => { T(s, n, -40); igShift(s, n, 'landowners', 15); addModifier(s, n, 'boyar_bargain', 'Boyar bargain', 4 * 365, { taxEfficiency: -0.05, radicals: -0.03 }); return 'The assembly votes your budget. It also votes itself another exemption. Government by purchase is expensive but, this year, quiet.'; }),
    C('Build a princely administration', 'Salaried officials answerable to you, not to their families.', (s, n) => { T(s, n, -60); igShift(s, n, 'bureaucrats', 10, 0.04); igShift(s, n, 'landowners', -12); addModifier(s, n, 'princely_admin', 'Princely administration', 6 * 365, { taxEfficiency: 0.08 }); return 'Prefects now owe their posts to the prince. The boyars call it tyranny; the tax receipts call it a beginning.'; }),
    C('Encourage the national press', 'Newspapers in Romanian make "the nation" a daily fact.', (s, n) => { igShift(s, n, 'intelligentsia', 15, 0.04); RAD(s, n, 0.03); P(s, n, 8); return 'Editors discover that printing "Romania" as one word, for one people across three empires, sells papers and alarms consuls in equal measure.'; }),
  ] }),
E({ id: 'mol_boyar_liberal_struggle', category: 'romania', nation: 'MOL',
  title: 'The Iași Opposition',
  trigger: s => alive(s, 'MOL') && yearBetween(s, 1839, 1847),
  text: () => `Moldavia's politics run through Iași salons, the prince's court, and the counting-houses of Galați. The liberal opposition — Mihail Kogălniceanu's circle above all — argues that Moldavia cannot reform alone: too small a market, too exposed a frontier, too many boyars for too little land. Union with Wallachia is already their horizon, which makes every purely Moldavian reform feel provisional. The conservative boyars answer that union means rule from Bucharest and the end of Moldavia as a state with its own throne, church, and customs. Both sides are, in their own terms, patriots; that is what makes the argument bitter.`,
  choices: [
    C('Tolerate the unionist press', 'Kogălniceanu prints; the idea of union gains a public.', (s, n) => { igShift(s, n, 'intelligentsia', 15, 0.04); addRel(s, n, 'WAL', 20); RAD(s, n, 0.02); return 'Dacia Literară and its successors teach readers to think of the Carpathians as a spine, not a wall. Bucharest notices.'; }),
    C('Defend Moldavian particularism', 'Our throne, our church, our customs — no Bucharest tutelage.', (s, n) => { igShift(s, n, 'landowners', 10); igShift(s, n, 'clergy', 8); addRel(s, n, 'WAL', -10); LOY(s, n, 0.03); return 'The metropolitan blesses Moldavian distinctness. Unionists mutter that particularism is boyar selfishness dressed in a cassock.'; }),
  ] }),
E({ id: 'danube_grain_boom', category: 'romania', nation: 'any', perNation: true,
  title: 'The Danube Grain Boom',
  trigger: (s, n) => isRomanian(s, n) && yearBetween(s, 1837, 1865) && ownsAny(s, n, ['braila', 'galati', 'giurgiu', 'constanta']),
  text: (s, n) => `Since the Treaty of Adrianople (1829) freed Danube navigation, Brăila and Galați have become the granaries of the Mediterranean: British and French buyers pay cash for wheat and maize (porumb, poh-ROOMB — the crop that made mămăligă, cornmeal mush, the peasant staple). The boom is transformative and corrosive at once. Land that grew subsistence now grows exports, so boyars demand more corvée days to work it; peasants eat worse in a richer country. Foreign merchants, Greek and Jewish and Armenian, run the export houses because native capital is thin. The state can tax the flow, build the ports, or merely watch the money pass through other hands.${n === 'ROM' ? ' (In this timeline a united Romania already collects these customs itself — historically the two principalities competed for the trade.)' : ''}`,
  choices: [
    C('Invest in ports and silos', 'Quays, warehouses, dredging: keep the margin at home.', (s, n) => { T(s, n, -80); addModifier(s, n, 'danube_ports', 'Danube port investment', 10 * 365, { production: 0.06, taxEfficiency: 0.04 }); igShift(s, n, 'industrialists', 10, 0.03); return 'Cranes rise over Brăila. Export houses grumble at the dues and pay them; the treasury, for once, shares in the harvest.'; }),
    C('Tax the export houses hard', 'Immediate revenue; merchants threaten to move to Odessa.', (s, n) => { T(s, n, 120); igShift(s, n, 'industrialists', -10); addRel(s, n, 'GBR', -5); return 'The customs receipts are splendid this year. Two British firms quietly open offices across the river.'; }),
    C('Let the boyars expand estates', 'More grain, more corvée, more peasant anger stored for later.', (s, n) => { T(s, n, 60); igShift(s, n, 'landowners', 12); RAD(s, n, 0.05); addModifier(s, n, 'corvee_pressure', 'Corvée pressure', 6 * 365, { production: 0.04, radicals: 0.03 }); return 'Estate acreage swells and so do the dues lists. The villages keep their own ledger, and it does not balance.'; }),
  ] }),
E({ id: 'wal_1848_revolution', category: 'romania', nation: 'WAL', major: true,
  title: '1848: The Islaz Proclamation',
  trigger: s => alive(s, 'WAL') && yearBetween(s, 1848, 1849),
  text: () => `Paris, Vienna, Berlin, Budapest — and now Islaz, a Danube village where on 9 June 1848 revolutionaries proclaim a constitution: equality before the law, abolition of boyar privilege and corvée, land for the peasants who work it, freedom of the press, a national guard. The provisional government that reaches Bucharest is liberal, nationalist, and fatally exposed: the Ottoman suzerain and the Russian protector both regard 1848 as a contagion, and Russian troops are already in Moldavia. The revolutionaries' dilemma is real, not theatrical. Land reform makes the peasantry theirs but unites every boyar and both empires against them; moderation buys time but betrays the proclamation. Historically the Porte, pressed by Russia, sent troops under Fuad Pasha and the revolution collapsed into exile — but the exiles spent the next decade in Paris and Istanbul making the Romanian cause a European question, which is why 1848 lost the summer and won the argument.`,
  choices: [
    C('Stand by the full proclamation', 'Land reform and equality; dare the empires to intervene.', (s, n) => { RAD(s, n, -0.06); LOY(s, n, 0.05); igShift(s, n, 'landowners', -25, -0.05); igShift(s, n, 'intelligentsia', 20); addRel(s, n, 'RUS', -40); addRel(s, n, 'OTT', -30); addModifier(s, n, 'islaz', 'Islaz proclamation', 3 * 365, { radicals: -0.04, production: -0.03 }); return 'Peasants burn dues registers; boyars flee to Brașov; Russian and Ottoman columns converge. Whatever happens next, no one will again call the peasant question theoretical.'; }),
    C('Negotiate: constitution without land reform', 'Keep the Porte neutral by shelving the social programme.', (s, n) => { addRel(s, n, 'OTT', 10); addRel(s, n, 'RUS', -15); igShift(s, n, 'intelligentsia', 5); RAD(s, n, 0.04); P(s, n, 10); return 'Fuad Pasha is received with honours and the constitution survives on paper. The villages, promised land in June and patience in September, draw their own conclusions.'; }),
    C('Suppress it ourselves', 'Order first: arrest the committee before the empires do it for us.', (s, n) => { addRel(s, n, 'RUS', 25); addRel(s, n, 'OTT', 15); igShift(s, n, 'landowners', 15); RAD(s, n, 0.08); P(s, n, -10); return 'The prince keeps his throne by doing the protectorate\'s work. A generation of liberals learns to hate the regime more than the empires behind it.'; }),
  ] }),
E({ id: 'mol_1848_movement', category: 'romania', nation: 'MOL', major: true,
  title: '1848: The Iași Petitioners',
  trigger: s => alive(s, 'MOL') && yearBetween(s, 1848, 1849),
  text: () => `Moldavia's 1848 begins not with barricades but with a petition: boyars and intellectuals in Iași ask Prince Sturdza for legal reform, an end to corruption, and a national bank. Sturdza arrests the petitioners; Russian troops cross the Prut "to preserve order" and stay for years. The contrast with Wallachia's revolution is instructive. Moldavia's liberals, many of them boyars themselves, wanted reform without social upheaval — and discovered that even that was too much for a protectorate that equated any constitution with revolution. Kogălniceanu, exiled, writes the programme anyway: union, land reform, emancipation. Exile politics will do what Iași salons could not.`,
  choices: [
    C('Back the petitioners', 'Reform from above before it comes from below.', (s, n) => { igShift(s, n, 'intelligentsia', 15); igShift(s, n, 'landowners', -10); addRel(s, n, 'RUS', -25); RAD(s, n, -0.03); return 'The prince signs reforms with Russian bayonets in the street outside. St. Petersburg files Moldavia under "ungrateful" and waits for a pretext.'; }),
    C('Arrest and exile the leaders', 'Quiet now; the programme goes underground and abroad.', (s, n) => { addRel(s, n, 'RUS', 20); RAD(s, n, 0.05); igShift(s, n, 'intelligentsia', -15); return 'Iași is calm. In Paris and Chernivtsi the exiles found newspapers, and the calm starts to look temporary.'; }),
  ] }),
E({ id: 'blaj_assembly_1848', category: 'romania', nation: 'AUS', major: true,
  title: '1848: The Blaj Assembly and Transylvania',
  trigger: s => alive(s, 'AUS') && yearBetween(s, 1848, 1849) && ownsAny(s, 'AUS', ['brasov', 'sibiu', 'cluj', 'alba_iulia']),
  text: () => `Transylvania (Transilvania) is governed as a land of three privileged "nations" — Hungarian nobles, Székely, and Saxon Germans — while its Romanian majority, mostly Orthodox or Greek-Catholic peasants, has no corporate political existence at all. In May 1848 some 40,000 Romanians gather on the Field of Liberty at Blaj (BLAZH) and demand recognition as a fourth nation, abolition of serfdom, and Romanian schools and courts. Budapest, proclaiming a liberal Hungary, answers by voting Transylvania's union with Hungary without asking the Romanians. The result is a civil war inside the revolution: Avram Iancu's peasant legions in the Apuseni mountains fight Hungarian forces while Vienna, cynically and effectively, arms them. The lesson Transylvanian Romanians absorb is durable: Hungarian liberalism means Magyar nation-building, and their protector, if any, is the Emperor — or Bucharest.`,
  choices: [
    C('Arm the Romanians against Budapest', 'Vienna\'s classic divide-and-rule; Iancu gets rifles.', (s, n) => { addRel(s, n, 'WAL', 10); addRel(s, n, 'MOL', 10); RAD(s, n, 0.03); addModifier(s, n, 'transylvania_armed', 'Transylvanian legions armed', 2 * 365, { militaryMorale: 0.05, radicals: 0.02 }); return 'Imperial officers distribute muskets in the mountains. The Hungarian revolution now has a second front, and the Romanians have a debt Vienna will not honour.'; }),
    C('Promise recognition as a fourth nation', 'Reform the Transylvanian constitution before it explodes.', (s, n) => { igShift(s, n, 'landowners', -10); RAD(s, n, -0.03); P(s, n, 5); addRel(s, n, 'WAL', 15); return 'Blaj celebrates; the Hungarian Diet denounces Vienna for betraying the union. You have bought Transylvanian loyalty at the price of Hungarian fury.'; }),
    C('Ignore Blaj; trust the Hungarian union', 'One liberal Hungary is simpler to govern than four nations.', (s, n) => { RAD(s, n, 0.06); addRel(s, n, 'WAL', -15); addRel(s, n, 'MOL', -15); return 'The Field of Liberty disperses unanswered. Iancu\'s men keep their scythes, and remember who refused them.'; }),
  ] }),
E({ id: 'blaj_echo', category: 'romania', nation: 'any', perNation: true,
  title: 'News from Blaj: Romanians Beyond the Carpathians',
  trigger: (s, n) => (n === 'WAL' || n === 'MOL') && alive(s, n) && yearBetween(s, 1848, 1850),
  text: () => `Refugees, newspapers, and students carry the Blaj programme over the Carpathian passes: two million Romanians under the Habsburgs demand schools, courts, and a political existence. For Bucharest and Iași the implication is explosive. If "the Romanian nation" includes Transylvania, then the principalities are not the nation-state but its fragment — and union of Wallachia and Moldavia becomes step one, not the destination. Every later claim on Transylvania, Bessarabia, and Bukovina is already implicit in the language of 1848. The empires understand this perfectly well, which is why they police the passes for pamphlets as carefully as for rifles.`,
  choices: [
    C('Fund Transylvanian schools and press', 'Cultural nation-building across the frontier.', (s, n) => { T(s, n, -30); P(s, n, 8); addRel(s, n, 'AUS', -10); igShift(s, n, 'intelligentsia', 10); return 'Romanian primers printed in Brașov (Kronstadt to its Saxons) circulate in villages Vienna barely administers. The nation is being built in classrooms first.'; }),
    C('Keep quiet; we have empires enough', 'No provocations while Russian troops are near.', (s, n) => { addRel(s, n, 'AUS', 10); RAD(s, n, 0.02); return 'Officially, Transylvania is an Austrian internal affair. Unofficially, every student who crosses the Predeal pass carries the idea with him.'; }),
  ] }),
E({ id: 'crimean_principalities', category: 'romania', nation: 'any', perNation: true, major: true,
  title: 'The Crimean War Reaches the Principalities',
  trigger: (s, n) => (n === 'WAL' || n === 'MOL') && alive(s, n) && yearBetween(s, 1853, 1856) &&
    (atWarWith(s, 'RUS', 'OTT') || year(s) >= 1854),
  text: () => `Russia, claiming to protect Orthodox Christians in the Ottoman Empire, occupies the principalities in 1853 as a "material guarantee." Britain and France, determined to check Russian expansion toward the Straits, declare war; Austria, terrified of a Russian Danube, forces a Russian evacuation and occupies the principalities itself. For Romanians the war is a catastrophe and an opening. Armies requisition grain, cholera follows the camps — but the old Russo-Ottoman condominium is broken. At Paris in 1856 the peacemakers will put the principalities under a collective European guarantee and ask, through ad-hoc assemblies (divanuri ad-hoc), what the inhabitants actually want. The unionist exiles of 1848, now seasoned lobbyists in Paris, intend to make sure the answer is "union."`,
  choices: [
    C('Provision the occupiers, protest on paper', 'Survive the war; keep the legal claim intact.', (s, n) => { T(s, n, -60); P(s, n, 5); addRel(s, n, 'FRA', 10); addRel(s, n, 'GBR', 10); return 'Requisitions are paid in receipts and resentment. Your protests, filed in Paris and London, are worth more than the grain.'; }),
    C('Lobby Paris and London for union', 'Make the Romanian question a clause in the peace.', (s, n) => { T(s, n, -40); addRel(s, n, 'FRA', 25); addRel(s, n, 'GBR', 15); addRel(s, n, 'RUS', -15); igShift(s, n, 'intelligentsia', 12); return 'Napoleon III, who fancies himself patron of nationalities, listens. The word "union" enters the diplomatic vocabulary of the peace congress.'; }),
  ] }),
E({ id: 'paris_convention_bessarabia', category: 'romania', nation: 'MOL', major: true,
  title: '1856: Southern Bessarabia Returns',
  trigger: s => alive(s, 'MOL') && yearBetween(s, 1856, 1859),
  text: () => `The Treaty of Paris strips Russia of the Danube mouths: southern Bessarabia — the Budjak, with Ismail and the Kilia channel — is retroceded to Moldavia, so that no Russian fortress commands the river's exit to the Black Sea. It is a strategic amputation dressed as a border adjustment, and St. Petersburg will nurse the grievance for twenty years until it can reverse it in 1878. For Moldavia the gain is real: a Danube frontage, the port of Ismail, and proof that European congresses can move borders in Romania's favour. The Paris Convention of 1858 then does something subtler: it keeps Wallachia and Moldavia formally separate, each with its own prince and assembly, but gives them identical institutions and a joint commission at Focșani. The loophole is obvious to everyone who reads it. Nothing forbids the two assemblies from electing the same man.`,
  choices: [
    C('Take possession and fortify the Budjak', 'Ismail and the Kilia channel under Moldavian administration.', (s, n) => { let got = 0; for (const p of ['ismail']) if (transferProvince(s, p, 'MOL')) got++; T(s, n, -40); P(s, n, 15); addRel(s, n, 'RUS', -20); return got ? 'Moldavian officials raise the flag at Ismail. Russia records the insult in the ledger it keeps for 1878.' : 'The congress award is proclaimed; on the ground the transfer is contested and incomplete in this timeline. The claim, at least, is now European law.'; }),
    C('Trade the claim for Russian goodwill', 'Decline the Budjak; buy a quiet Prut frontier.', (s, n) => { addRel(s, n, 'RUS', 30); P(s, n, -10); RAD(s, n, 0.04); return 'St. Petersburg is pleasantly surprised. Moldavian patriots are not, and say so in print.'; }),
  ] }),
];
ROMANIA_EVENTS.push(
E({ id: 'cuza_double_election', category: 'romania', nation: 'any', major: true,
  title: '1859: The Double Election of Alexandru Ioan Cuza',
  trigger: (s, n) => {
    if (alive(s, 'ROM')) return false;
    if (!alive(s, 'WAL') || !alive(s, 'MOL') || !yearBetween(s, 1858 + seedJitter(s, 'cuza_double_election', -1, 2), 1870)) return false;
    const recipient = (s.player === 'WAL' || s.player === 'MOL') ? s.player : 'WAL';
    if (n !== recipient) return false;
    // Condition-based, not forced: unionist sentiment proxied by relations/prestige, waived by 1861.
    return year(s) >= 1860 || rel(s, 'WAL', 'MOL') >= -20 || (N(s, 'WAL').prestige || 0) + (N(s, 'MOL').prestige || 0) >= 20;
  },
  text: s => `The Paris Convention kept two thrones and forgot to forbid one man from sitting on both. On 5 January 1859 the Moldavian assembly elects Colonel Alexandru Ioan Cuza (KOO-za) — a Moldavian officer and 1848 veteran, chosen precisely because he is nobody's great boyar. On 24 January the Wallachian assembly, deadlocked between rival candidates, elects him too, to scenes of popular pressure outside the chamber. It is a legalistic coup: union achieved by exploiting the letter of an international settlement against its intent. Austria and the Porte protest; France backs the fait accompli; Britain shrugs; Russia calculates that a united principality weakens Turkey more than it threatens her. The new state calls itself, pointedly, Romania (România) — a name that claims Transylvanians and Bessarabians as much as it describes the two principalities joined.${alive(s, 'ROM') ? ' (Divergence: Romania already exists in this timeline, so this becomes a ratification rather than a founding.)' : ''}`,
  choices: [
    C('Proclaim the union under Cuza', 'Wallachia and Moldavia become Romania.', (s, n) => {
      const ok = formNationSafe(s, ['WAL', 'MOL'], 'ROM');
      const r = alive(s, 'ROM') ? 'ROM' : n;
      P(s, r, 15); LOY(s, r, 0.06); RAD(s, r, -0.03);
      addRel(s, r, 'FRA', 20); addRel(s, r, 'AUS', -20); addRel(s, r, 'OTT', -15);
      addModifier(s, r, 'union_1859', 'Union of the Principalities', 8 * 365, { radicals: -0.03, taxEfficiency: 0.03 });
      return ok ? 'Two assemblies, one prince, one state: Romania exists. Istanbul demands explanations and receives, instead, a government.' : 'The assemblies vote union, but the machinery of state resists merger in this timeline; the union remains a proclamation awaiting enforcement.';
    }),
    C('Accept a personal union only', 'One prince, two governments: safer, and half a state.', (s, n) => { addRel(s, 'WAL', 'MOL', 40); P(s, n, 15); addRel(s, n, 'AUS', 5); return 'Cuza reigns in both capitals with separate ministries. Unionists call it a waiting room; the empires call it tolerable. The decision to merge can still be taken later.'; }),
    C('Reject the double election', 'Each principality keeps its own prince and its own future.', (s, n) => { addRel(s, 'WAL', 'MOL', -30); RAD(s, n, 0.06); igShift(s, n, 'intelligentsia', -20); return 'The assemblies are made to vote again, correctly this time. The crowds outside learn that union will need another road — perhaps a decision, perhaps a war.'; }),
  ] }),
E({ id: 'cuza_secularization', category: 'romania', nation: 'any', major: true,
  title: '1863: Secularizing the Monastery Estates',
  trigger: (s, n) => n === 'ROM' && alive(s, 'ROM') && yearBetween(s, 1862, 1867)
    && !(N(s, n)?.decisionsTaken || []).includes('secularize_monasteries'),
  text: s => `A quarter of the arable land is owned by monasteries — much of it "dedicated" (închinate) to holy places abroad: Mount Athos, Jerusalem, Sinai — so its revenues leave the country entirely and its abbots answer to foreign patriarchs. ${alive(s, 'ROM') ? 'Cuza\'s government' : 'The princely government (in this timeline union has not yet produced a single Romanian state, so the reform proceeds principality by principality)'} proposes secularization: the state takes the estates, compensates the Church, and gains both revenue and the land bank needed for peasant reform. The Orthodox hierarchy is split — parish clergy are poor and often nationalist, the great abbots are landlords. Russia, posing as protector of Orthodoxy, objects; the Ecumenical Patriarch threatens excommunication. The issue is really sovereignty: can this state tax and legislate over every acre inside its borders, or are there enclaves answerable elsewhere?`,
  choices: [
    C('Secularize, with compensation offered', 'Estates to the state; a payment the Patriarch will refuse.', (s, n) => { T(s, n, 200); igShift(s, n, 'clergy', -15, -0.04); igShift(s, n, 'intelligentsia', 10); P(s, n, 15); addRel(s, n, 'RUS', -10); addModifier(s, n, 'secularized', 'Secularized estates', 10 * 365, { taxEfficiency: 0.07 }); return 'The law passes in a day. Monastery land — a fiscal state within the state — becomes the treasury\'s, and the land-reform fund with it.'; }),
    C('Tax the dedicated monasteries only', 'Half a sovereignty, half a quarrel.', (s, n) => { T(s, n, 80); igShift(s, n, 'clergy', -5); return 'Athos pays a levy and keeps its estates. The treasury gains something; the principle gains nothing.'; }),
    C('Leave the estates untouched', 'Avoid a church conflict the state may not win.', (s, n) => { igShift(s, n, 'clergy', 12); P(s, n, -8); return 'The abbots bless the government. Every finance minister after you will curse the revenue that sails to Athos.'; }),
  ] }),
E({ id: 'cuza_land_reform_1864', category: 'romania', nation: 'any', major: true,
  title: '1864: The Land Reform',
  trigger: (s, n) => n === 'ROM' && alive(s, 'ROM') && yearBetween(s, 1863, 1868)
    && !['free_labor', 'workers_protections'].includes(N(s, n)?.laws?.labor),
  text: () => `The rural law of 1864 is the social foundation of modern Romania and its original sin. Corvée (clacă) is abolished; peasants receive title to the plots they work — some two million hectares to half a million families — compensating boyars through state bonds. But the allotments are small, the best land stays with the estates, peasants owe redemption payments for fifteen years, and boyars keep forests, mills, and the tavern monopoly. Kogălniceanu, the reform's architect, knew the arithmetic: a peasant with three hectares and no pasture or woodland is legally free and economically dependent, hiring himself back to the estate he was just "liberated" from. The alternative readings still structure Romanian politics: emancipation betrayed, or the maximum a boyar assembly — dissolved by Cuza's coup of 2 May 1864 to pass it — would ever concede. Note the word for peasant, țăran (tsuh-RAHN), from țară, land/country: in Romanian the peasant is literally "the man of the country," which is why every ideology here claims him.`,
  choices: [
    C('Enact the full reform', 'Abolish corvée, allot land, compensate with bonds.', (s, n) => { T(s, n, -150); RAD(s, n, -0.08); LOY(s, n, 0.06); igShift(s, n, 'landowners', -20, -0.05); igShift(s, n, 'rural_folk', 20, 0.04); addModifier(s, n, 'land_reform_1864', '1864 land reform', 12 * 365, { production: 0.04, radicals: -0.03 }); return 'Half a million families receive title deeds and a debt. The village celebrates; the estate office opens a new ledger for hired labour.'; }),
    C('Abolish corvée, allot nothing', 'Legal freedom without land: boyars keep the soil.', (s, n) => { RAD(s, n, 0.05); igShift(s, n, 'landowners', 8); igShift(s, n, 'rural_folk', -15); return 'The peasant is free to starve on his own account. Emigration and resentment both rise.'; }),
    C('Delay: the assembly will never pass it', 'Avoid the coup; keep boyar government.', (s, n) => { igShift(s, n, 'landowners', 12); RAD(s, n, 0.07); P(s, n, -10); return 'The dues lists survive another decade. So does the memory of Islaz, where land was promised in 1848.'; }),
  ] }),
E({ id: 'cuza_education_law', category: 'romania', nation: 'any',
  title: 'Schools, Codes, and a University',
  trigger: (s, n) => n === 'ROM' && alive(s, 'ROM') && yearBetween(s, 1863, 1870),
  text: () => `The 1860s state-building package is easy to underrate because it lacks battles: a civil code modelled on France's, a penal code, compulsory primary education on paper, universities at Iași (1860) and Bucharest (1864), a national army law, the metric system, the Latin alphabet replacing Cyrillic — a cultural declaration that Romanian is a Western, Romance language (compare: școală, school, is transparent beside Spanish escuela; the Cyrillic it replaced had made the language look Slavic to every foreign chancellery). Literacy will take generations, and the school law is honoured mainly in towns. But the direction matters: this state intends to be legible to Paris, not to the Phanar.`,
  choices: [
    C('Fund schools and the universities', 'Teachers, primers, inspectors: nation-building by classroom.', (s, n) => { T(s, n, -70); bump(N(s, n), 'literacy', 4, 0, 100); igShift(s, n, 'intelligentsia', 12, 0.03); addModifier(s, n, 'education_drive', 'Education drive', 10 * 365, { literacy: 0.02 }); return 'Village schools open faster than teachers can be trained for them. A generation will read its first newspaper in Romanian Latin letters.'; }),
    C('Codes and courts first', 'Predictable law for property and contracts.', (s, n) => { T(s, n, -40); igShift(s, n, 'industrialists', 8); addModifier(s, n, 'legal_codes', 'Modern legal codes', 10 * 365, { taxEfficiency: 0.03, production: 0.02 }); return 'Notaries replace custom. Foreign capital, which fears arbitrary courts more than high taxes, takes note.'; }),
  ] }),
E({ id: 'cuza_abdication_carol', category: 'romania', nation: 'any', major: true,
  title: '1866: Cuza Falls — A Foreign Prince?',
  trigger: (s, n) => n === 'ROM' && alive(s, 'ROM') && yearBetween(s, 1865, 1869)
    && !(N(s, n)?.decisionsTaken || []).includes('invite_foreign_prince'),
  text: s => `${alive(s, 'ROM') ? 'Cuza has made enemies in every direction: boyars whose land and monasteries he took, liberals who want a constitution he rules without, conservatives who want their assembly back.' : 'The princely regime has exhausted its credit with boyars and liberals alike.'} On 11 February 1866 a coalition of both — the "monstrous coalition," contemporaries called it — forces an abdication at gunpoint in his own bedroom. The conspirators\' plan is audacious: import a foreign prince from a European dynasty, whose family connections will guarantee the union internationally and who stands above local factions. Their first choice, Philip of Flanders, refuses. Their second is a 27-year-old Prussian officer, Karl of Hohenzollern-Sigmaringen, who travels incognito through Austria with a false passport, arrives to a plebiscite, and reigns as Carol I for 48 years. The alternative — a native prince — means reopening the boyar succession struggle that made the principalities a plaything of empires.`,
  choices: [
    C('Invite Carol of Hohenzollern', 'A foreign dynasty as insurance for the union.', (s, n) => { P(s, n, 25); addRel(s, n, 'PRU', 30); addRel(s, n, 'FRA', 5); LOY(s, n, 0.04); addModifier(s, n, 'carol_i', 'Reign of Carol I', 15 * 365, { radicals: -0.02, militaryMorale: 0.04 }); return 'Carol arrives with a soldier\'s habits and a German sense of the state as an institution. The plebiscite ratifies him overwhelmingly; the dynasty will outlast every party.'; }),
    C('Elect a native prince', 'No foreigner on a Romanian throne.', (s, n) => { RAD(s, n, 0.04); igShift(s, n, 'landowners', 10); P(s, n, -5); addModifier(s, n, 'native_prince', 'Native prince, factional court', 6 * 365, { radicals: 0.02 }); return 'A great boyar takes the throne and every other great boyar takes offence. The empires watch the succession quarrel with professional interest.'; }),
    C('Proclaim a republic', '1848 fulfilled: no prince at all.', (s, n) => { RAD(s, n, -0.03); igShift(s, n, 'intelligentsia', 15); addRel(s, n, 'RUS', -25); addRel(s, n, 'AUS', -25); addRel(s, n, 'OTT', -20); P(s, n, 5); return 'Bucharest celebrates a republic surrounded by three empires that regard republics as contagious. Recognition will be the first war.'; }),
  ] }),
E({ id: 'constitution_1866', category: 'romania', nation: 'any', major: true,
  title: 'The Constitution of 1866',
  trigger: (s, n) => n === 'ROM' && alive(s, 'ROM') && yearBetween(s, 1866, 1871)
    && !['constitutional_monarchy', 'parliamentary_republic', 'presidential_republic'].includes(N(s, n)?.laws?.governance),
  text: () => `The 1866 constitution, modelled on Belgium's liberal charter of 1831, is strikingly advanced for a state still nominally an Ottoman vassal: separation of powers, freedoms of press and assembly, a bicameral parliament, ministerial responsibility. Its franchise, however, is censitary — four electoral colleges weighted so that a few thousand great landowners outweigh the peasant millions, whose college votes indirectly. And Article 7 restricts citizenship to Christians, a clause aimed at Jewish residents that will become an international incident in 1878. The pattern is the era's Romanian signature: European forms adopted whole, social content rationed. Whether the forms eventually generate their own content — parties, press, courts that occasionally rule against the government — is the experiment of the next fifty years.`,
  choices: [
    C('Adopt the Belgian model whole', 'Liberal forms, censitary franchise, Article 7 included.', (s, n) => { P(s, n, 20); igShift(s, n, 'intelligentsia', 10); igShift(s, n, 'landowners', 5); addModifier(s, n, 'const_1866', '1866 constitution', 12 * 365, { radicals: -0.02 }); return 'Europe applauds the text. The electoral colleges ensure the applause does not disturb the seating plan.'; }),
    C('Widen the franchise', 'Fewer colleges, more voters: risk the boyars\' veto.', (s, n) => { RAD(s, n, -0.05); igShift(s, n, 'landowners', -15); igShift(s, n, 'intelligentsia', 15); return 'Peasant deputies arrive in Bucharest in national dress and are patronized by everyone. They also vote, which concentrates minds wonderfully.'; }),
  ] }),
E({ id: 'jewish_emancipation_question', category: 'romania', nation: 'any', major: true,
  title: 'The Jewish Question and Article 7',
  trigger: (s, n) => n === 'ROM' && alive(s, 'ROM') && yearBetween(s, 1866, 1879),
  text: () => `Romania's Jewish population — concentrated in Moldavian towns, where Jews may form a third or more of Iași — lives under a legal fiction: Article 7 of the constitution bars non-Christians from citizenship, so native-born Jews are classified as foreigners in the only country they have known, barred from owning rural land and many professions. The politics are tangled. Boyars lease estates to Jewish leaseholders (arendași) and then blame them for peasant misery; liberal nationalists who demand emancipation for Romanians in Transylvania deny it at home; governments expel "vagabond" Jews across the Danube to applause. Western Jewish organizations and, at Berlin in 1878, the Great Powers themselves will make emancipation a condition of recognizing independence. How a state that claims to be Europe's liberal outpost in the East treats its own minorities is not a side issue — it is the test its neighbours will quote back at it for a century.`,
  choices: [
    C('Emancipate: citizenship regardless of faith', 'Repeal Article 7 before Europe imposes it.', (s, n) => { P(s, n, 20); addRel(s, n, 'GBR', 15); addRel(s, n, 'FRA', 15); RAD(s, n, 0.03); igShift(s, n, 'intelligentsia', 8); addModifier(s, n, 'emancipation', 'Jewish emancipation', 10 * 365, { production: 0.02 }); return 'The chamber votes citizenship by birth and residence. Antisemitic newspapers call it national suicide; the foreign press calls Romania, for once, ahead of the congress.'; }),
    C('Individual naturalization only', 'Citizenship by special law, case by case — the 1879 compromise.', (s, n) => { P(s, n, -5); addRel(s, n, 'GBR', -5); return 'A handful of Jewish veterans and notables are naturalized by name. The principle survives; the population does not benefit.'; }),
    C('Defend Article 7 as national defence', 'Romania for Romanians; foreign pressure is interference.', (s, n) => { RAD(s, n, -0.02); LOY(s, n, 0.03); addRel(s, n, 'GBR', -20); addRel(s, n, 'FRA', -15); P(s, n, -15); return 'The chamber thunders about sovereignty. In London and Paris, Romania\'s file acquires a permanent annotation.'; }),
  ] }),
E({ id: 'strousberg_railway_scandal', category: 'romania', nation: 'any',
  title: 'The Strousberg Railway Concession',
  trigger: (s, n) => n === 'ROM' && alive(s, 'ROM') && yearBetween(s, 1868, 1874),
  text: () => `Romania needs railways the way it needs an army: to move grain to the Danube and troops to the frontier, and to prove it is a modern state. It lacks the capital to build them, so it grants concessions — to the Prussian entrepreneur Bethel Henry Strousberg, whose consortium promises a network from Roman to Vârciorova at prices that assume the state will guarantee bonds it cannot audit. The lines get built, badly and late; the company collapses in 1871 amid fraud; the state assumes the debt; Bismarck, whose subjects hold the bonds, applies pressure that humiliates Bucharest and teaches it the real price of "free" foreign capital. The pattern — infrastructure as sovereignty test — will repeat with oil concessions a generation later.`,
  choices: [
    C('Grant the concession, guarantee the bonds', 'Railways now, reckoning later.', (s, n) => { T(s, n, -100); addModifier(s, n, 'railway_concession', 'Strousberg railways', 8 * 365, { production: 0.05, taxEfficiency: -0.03 }); addRel(s, n, 'PRU', 10); return 'Trains run from Bucharest to Galați. So do the bondholders\' lawyers, in the other direction.'; }),
    C('Build slowly with state funds', 'Fewer kilometres, no foreign mortgage on the budget.', (s, n) => { T(s, n, -160); addModifier(s, n, 'state_railways', 'State-built railways', 10 * 365, { production: 0.03 }); P(s, n, 8); return 'The line advances at the speed of the treasury, which is to say slowly and honestly. Grain merchants curse the delay and keep the profit at home.'; }),
  ] }),
E({ id: 'independence_war_1877', category: 'romania', nation: 'any', major: true,
  title: '1877: The War of Independence',
  trigger: (s, n) => n === romanianState(s) && yearBetween(s, 1876 + seedJitter(s, 'independence_war_1877', -1, 2), 1885) && alive(s, 'OTT')
    && !!(N(s, n) && N(s, n).suzerain), // already independent: no second proclamation
  text: s => `Russia is going to war with the Ottoman Empire over the Balkan Christians, and its armies must cross Romania to reach the Danube. Bucharest's price for passage is a convention recognizing Romania's rights; when the Porte responds to the crisis by proclaiming a constitution that lists Romania as an Ottoman province, parliament answers on 9 May 1877 with a declaration of independence — before a shot is fired, a legal act awaiting military ratification. Then the war nearly stalls at Plevna, where Osman Pasha's entrenched army repels three Russian assaults, and St. Petersburg, swallowing its pride, begs for Romanian troops. ${alive(s, 'ROM') ? 'Carol takes command of the combined force before Plevna.' : 'In this timeline the principalities have not united, so whichever of them marches will claim the independence for itself — and the other will remember.'} The choice is the founding gamble of the modern state: blood for recognition, or neutrality and continued vassalage.`,
  choices: [
    C('Declare independence and march with Russia', 'Cross the Danube; earn recognition at Plevna.', (s, n) => {
      const self = N(s, n);
      if (self) { self.suzerain = null; if (self.customsUnion === 'OTT') self.customsUnion = null; }
      declareWarSafe(s, n, 'OTT', 'independence'); mobilizeSafe(s, n);
      addRel(s, n, 'RUS', 30); P(s, n, 30); LOY(s, n, 0.05);
      addModifier(s, n, 'independence_war', 'War of Independence', 2 * 365, { militaryMorale: 0.08, radicals: -0.03 });
      return 'The army crosses at Corabia under fire. Whatever the congress afterwards decides, no one will again describe Romania as a province with a flag.';
    }),
    C('Armed neutrality: sell passage dearly', 'Russian gold and guarantees, no Romanian dead.', (s, n) => { T(s, n, 150); addRel(s, n, 'RUS', 5); addRel(s, n, 'OTT', -10); P(s, n, -5); return 'Russian columns pay their way across the bridges. Independence remains a claim to be granted by others, at their convenience.'; }),
    C('Stand by the Sultan', 'Loyalty to the suzerain against the protector.', (s, n) => { addRel(s, n, 'OTT', 30); addRel(s, n, 'RUS', -40); RAD(s, n, 0.05); return 'Bucharest chooses the Porte. The army watches the war from the north bank, and the national movement draws its conclusions about the dynasty.'; }),
  ] }),
E({ id: 'plevna_grivita', category: 'romania', nation: 'any', major: true,
  title: 'Grivița and Plevna: The Army Proves Itself',
  trigger: (s, n) => n === romanianState(s) && yearBetween(s, 1877, 1879) && atWarWith(s, n, 'OTT'),
  text: () => `The Romanian army of 1877 is a militia-heavy force with modern rifles, French-trained officers, and no battle experience since Stephen the Great. At Grivița (gree-VEE-tsa), a redoubt in Plevna's ring, Romanian infantry take the position at heavy cost — the attack in which Major Șonțu and Captain Valter Mărăcineanu die carrying the flag, instantly canonized in schoolbooks. Carol, commanding the siege, proves a methodical soldier; Osman Pasha surrenders in December. The military significance is modest beside the political: a state that fields 40,000 men, sustains a siege, and buries its dead under its own flag cannot be returned to vassalage by a congress footnote. Dorobanți — the peasant infantry in their turkey-feather caps (the name is popularly linked to dor, longing, though that derivation is folk etymology) — become the national soldier archetype.`,
  choices: [
    C('Press the siege to the end', 'Casualties now, unanswerable legitimacy later.', (s, n) => { WE(s, n, 0.08); P(s, n, 35); LOY(s, n, 0.06); addModifier(s, n, 'plevna_glory', 'Glory of Plevna', 6 * 365, { militaryMorale: 0.06, radicals: -0.03 }); return 'Plevna falls and the Romanian flag flies over Grivița. The casualty lists are read in every village; so is the independence proclamation.'; }),
    C('Conserve the army; let Russia bleed', 'A intact army is a bargaining chip at the congress.', (s, n) => { P(s, n, 10); addRel(s, n, 'RUS', -10); return 'Romanian divisions hold their sector and their strength. Russian generals note the economy and remember it at the peace table.'; }),
  ] }),
E({ id: 'berlin_congress_1878', category: 'romania', nation: 'any', major: true,
  title: '1878: The Congress of Berlin',
  trigger: (s, n) => n === romanianState(s) && yearBetween(s, 1878, 1881)
    && (fired(s, 'independence_war_1877') || !(N(s, n) && N(s, n).suzerain) || atWarWith(s, n, 'OTT')),
  text: () => `Bismarck's congress redraws the Balkans and presents Romania with its bill. Independence is recognized — conditional on Jewish emancipation. The Dobruja (Dobrogea, DOB-roh-ja), between Danube and Black Sea with the port of Constanța, is awarded to Romania. And southern Bessarabia, retroceded in 1856, is taken back by Russia, the ally whose war Romania just helped win. The exchange is strategically rational — a sea coast for a river strip — and politically poisonous: it teaches that congresses trade Romanian land without Romanian consent, and it leaves Bessarabia as the open wound of the national programme. Kogălniceanu protests to deaf ears; the army that bled at Plevna is asked to hand over Ismail without firing. Whether to swallow the settlement or defy it is a decision about what kind of state this will be: one that banks gains, or one that treats every border as provisional.`,
  choices: [
    C('Accept: Dobruja gained, Bessarabia mourned', 'Bank independence and the coast; protest for the record.', (s, n) => {
      let gained = 0; for (const p of ['constanta', 'tulcea']) if (ownerOf(s, p) === 'OTT' && transferProvince(s, p, n)) gained++;
      if (ownerOf(s, 'ismail') === n) transferProvince(s, 'ismail', 'RUS');
      P(s, n, N(s, n)?.suzerain ? 32 : 12); addRel(s, n, 'RUS', -25); addRel(s, n, 'FRA', 18); addRel(s, n, 'GBR', 18); addRel(s, n, 'GER', 12); RAD(s, n, 0.03);
      if (N(s, n)) N(s, n).suzerain = null;
      spawnArmySafe(s, n, 'bucharest', 3, 'infantry', 'Army of Independence');
      addModifier(s, n, 'berlin_settlement', 'Berlin settlement & guarantees', 18 * 365, { production: 0.035, militaryMorale: 0.04 });
      return gained ? 'Constanța\'s harbour becomes Romania\'s window on the sea. The Bessarabian regiments march out of Ismail in silence, and the silence is remembered.' : 'The congress terms are accepted; territorial transfers on the ground are incomplete in this timeline, but independence is now European law.';
    }),
    C('Resist the Bessarabian cession', 'Refuse to evacuate; dare Russia to take it.', (s, n) => { addRel(s, n, 'RUS', -60); P(s, n, 15); RAD(s, n, -0.03); addModifier(s, n, 'bessarabia_defiance', 'Defiance over Bessarabia', 4 * 365, { militaryMorale: 0.04, radicals: 0.02 }); return 'The flag stays over Ismail and Russian columns halt at the Prut to await orders. Europe, which just settled the Balkans, discovers the settlement has a Romanian exception.'; }),
  ] }),
E({ id: 'kingdom_1881', category: 'romania', nation: 'any', major: true,
  title: '1881: The Kingdom of Romania',
  trigger: (s, n) => n === romanianState(s) && yearBetween(s, 1880, 1885) && !atWar(s, n)
    && !(N(s, n) && N(s, n).suzerain), // a tributary does not crown a king
  text: () => `On 10 May 1881 Carol is crowned King of Romania with a crown forged, pointedly, from steel of a cannon captured at Plevna. The symbolism is the programme: monarchy legitimated not by divine right or Ottoman firman but by the army's blood and parliament's vote. Romania is now a kingdom in the European order — recognized, bordered, dynastic — and simultaneously a state whose national programme points beyond every one of its borders: Transylvania under Hungary, Bessarabia under Russia, Bukovina under Austria. Carol, a Hohenzollern, will secretly ally the kingdom to Germany and Austria-Hungary in 1883, an alliance public opinion would reject if it knew, since it guarantees the very frontier that keeps Transylvania Hungarian. The tension between the state's alliances and the nation's map is now the central fact of Romanian foreign policy.`,
  choices: [
    C('Crown Carol; join the European order', 'Kingdom, dynasty, and quiet alignment with Berlin and Vienna.', (s, n) => { P(s, n, 45); addRel(s, n, 'GER', 25); addRel(s, n, 'PRU', 20); addRel(s, n, 'AUS', 20); addRel(s, n, 'FRA', 10); LOY(s, n, 0.04); addModifier(s, n, 'kingdom_guarantee', 'Kingdom & Triple Alliance alignment', 18 * 365, { militaryMorale: 0.04, production: 0.03 }); return 'The steel crown is placed to cannon salutes. In Vienna the foreign ministry files Romania under "reliable, for now."' ; }),
    C('Kingdom without secret alliances', 'Crown, but keep hands free between the blocs.', (s, n) => { P(s, n, 30); addRel(s, n, 'FRA', 10); return 'Bucharest celebrates and signs nothing. Both alliance systems begin bidding for a neutrality they cannot yet buy.'; }),
  ] }),
E({ id: 'ploiesti_oil_boom', category: 'romania', nation: 'any',
  title: 'Ploiești: Black Gold',
  trigger: (s, n) => isRomanian(s, n) && yearBetween(s, 1885, 1914) && owns(s, n, 'ploiesti')
    && (hasTech(s, n, 'oil_drilling') || year(s) >= 1892),
  text: () => `Ploiești (ploy-ESHT), on the Prahova valley below the Carpathian passes, sits over one of Europe's first great oilfields. Romanian engineers were refining lamp oil in the 1850s — Bucharest had oil street lighting before most capitals — but industrial extraction needs capital, and capital arrives German, Dutch, British, and American: Steaua Română, Astra Română, Standard Oil's Româno-Americană. By 1914 Romania is among the world's top producers, and oil is a strategic substance navies burn. The dilemma repeats the railway concession at higher stakes: royalties and jobs now, or a national industry that takes decades to capitalize. It also paints a target on the Prahova valley that every general staff in Europe can read on a map — as 1916 and 1944 will both demonstrate.`,
  choices: [
    C('Open concessions to foreign majors', 'Royalties, refineries, and dependence.', (s, n) => { T(s, n, 250); addModifier(s, n, 'oil_concessions', 'Foreign oil concessions', 12 * 365, { production: 0.07, taxEfficiency: 0.03 }); addRel(s, n, 'GER', 10); addRel(s, n, 'GBR', 10); return 'Derricks forest the Prahova valley. The treasury drinks royalties; the strategic map acquires a new colour over Ploiești.'; }),
    C('Reserve the fields for national capital', 'Slower money, Romanian-owned industry.', (s, n) => { T(s, n, -120); addModifier(s, n, 'national_oil', 'National oil industry', 12 * 365, { production: 0.04 }); igShift(s, n, 'industrialists', 12, 0.03); P(s, n, 10); return 'Romanian firms drill with borrowed rigs and nationalist prospectuses. Output lags the majors\' fields — and belongs to Romanians.'; }),
  ] }),
E({ id: 'peles_sinaia', category: 'romania', nation: 'any',
  title: 'Peleș and Sinaia: The King Builds',
  trigger: (s, n) => n === romanianState(s) && yearBetween(s, 1883, 1902),
  text: () => `At Sinaia (see-NY-a), in a Carpathian valley named for its monastery, Carol builds Peleș (PEH-lesh) Castle — a German-romantic palace of carved wood, stained glass, and, tellingly, central heating and a vacuum-cleaning system: modernity in fancy dress. The court summering at Sinaia makes the Prahova valley a diplomatic address; foreign princes hunt bears and sign understandings. Critics note the cost against village schools. Defenders answer that a dynasty without a palace is a mayoralty. Both are right, which is why Peleș remains the perfect artifact of Carol's Romania: European form, imported craftsmen, Romanian taxes, and a king who genuinely believed the state was a thing you built like a house, room by room.`,
  choices: [
    C('Build Peleș in splendour', 'A palace as a statement of permanence.', (s, n) => { T(s, n, -90); P(s, n, 20); LOY(s, n, 0.02); return 'Foreign envoys ride the new railway to Sinaia and report a court that looks like it intends to stay. That was the point.'; }),
    C('A modest residence; schools instead', 'Dynastic thrift as its own statement.', (s, n) => { T(s, n, -30); bump(N(s, n), 'literacy', 2, 0, 100); RAD(s, n, -0.02); return 'The king summers plainly and the education budget grows. Republican newspapers are briefly disarmed.'; }),
  ] }),
E({ id: 'transylvanian_memorandum_1892', category: 'romania', nation: 'AUS', major: true,
  title: '1892: The Transylvanian Memorandum',
  trigger: s => alive(s, 'AUS') && yearBetween(s, 1892, 1896) && ownsAny(s, 'AUS', ['brasov', 'cluj', 'sibiu']),
  text: () => `Since the Ausgleich of 1867, Transylvania is ruled from Budapest, and Hungarian governments pursue Magyarization: Romanian schools starved, the franchise rigged so Romanians elect a handful of deputies, place-names and then surnames pressed into Hungarian forms. In 1892 the Romanian National Party carries a Memorandum to Emperor Franz Joseph in Vienna, cataloguing grievances and asking for the autonomy promised in 1848. The Emperor refuses to receive it — the Ausgleich forbids him to hear his Hungarian subjects' complaints over Budapest's head — and the signatories are tried at Cluj and imprisoned. The trial backfires: it makes martyrs, draws European press, and teaches Transylvanian Romanians that the road to rights runs not through Vienna but through Bucharest. Every year of Magyarization manufactures unionists faster than any Romanian propaganda could.`,
  choices: [
    C('Let Budapest prosecute', 'The Ausgleich is sacred; Hungary governs its half.', (s, n) => { RAD(s, n, 0.04); addRel(s, n, 'ROM', -20); addRel(s, n, 'WAL', -20); return 'The Cluj court sentences the memorandists. Romanian newspapers across Europe print their portraits; the Dual Monarchy prints a precedent.'; }),
    C('Receive the Memorandum; pressure Budapest', 'Imperial mediation before Transylvania radicalizes.', (s, n) => { RAD(s, n, -0.03); addRel(s, n, 'ROM', 15); igShift(s, n, 'landowners', -8); return 'Franz Joseph hears the deputation. Budapest fumes at the interference, but Transylvanian schools get their subsidies and the temperature drops.'; }),
  ] }),
E({ id: 'memorandum_echo_romania', category: 'romania', nation: 'any',
  title: 'The Memorandum Trial Echoes in Bucharest',
  trigger: (s, n) => n === romanianState(s) && yearBetween(s, 1892, 1897),
  text: () => `Students demonstrate outside the Austro-Hungarian legation; the Liga Culturală raises funds for Transylvanian schools; newspapers print the Cluj defendants as national martyrs. The government, secretly allied to Austria-Hungary since 1883, must perform outrage for the street and reassurance for Vienna simultaneously — the defining hypocrisy, or statecraft, of Carol's foreign policy. Irredentism is becoming mass politics: a generation raised on school maps showing "Romania" larger than the kingdom will not indefinitely accept an alliance that guarantees Transylvania's Hungarian rule.`,
  choices: [
    C('Fund the Liga Culturală quietly', 'Schools and scholarships across the passes.', (s, n) => { T(s, n, -40); P(s, n, 10); addRel(s, n, 'AUS', -10); igShift(s, n, 'intelligentsia', 10); return 'Money crosses the Predeal pass in schoolbook bindings. Vienna protests; Bucharest denies; the schools open.'; }),
    C('Restrain the demonstrations', 'The alliance comes first; Transylvania must wait.', (s, n) => { addRel(s, n, 'AUS', 15); RAD(s, n, 0.03); return 'Police clear the legation street. Students learn the alliance exists by watching who the police protect.'; }),
  ] }),
E({ id: 'balkan_wars_1913', sandboxOnly: true, category: 'romania', nation: 'any', major: true,
  title: '1913: The Second Balkan War and Southern Dobruja',
  trigger: (s, n) => n === romanianState(s) && yearBetween(s, 1912, 1914),
  text: () => `The Balkan League has smashed Ottoman Europe in 1912; in 1913 the victors fall on each other over Macedonia, and Bulgaria, fighting Serbia, Greece, Montenegro, and a returning Turkey, leaves its northern frontier bare. Romania — which stayed out in 1912 and gained nothing — mobilizes and marches into Southern Dobruja, taking the Silistra-Dobrich quadrilateral (the Cadrilater) without a battle, and hosts the peace at Bucharest, where Carol poses as arbiter of the Balkans. The gain is a strip of largely Bulgarian-inhabited land taken by threat rather than combat. It secures the Danube-Black Sea corner and poisons Bulgarian relations for a generation: Sofia will join the Central Powers in 1915 with Dobruja first on its list, and 1916 will collect the debt. Statesmanship and opportunism are, here, the same act described from different capitals.`,
  choices: [
    C('Mobilize and take Southern Dobruja', 'The Cadrilater without a battle; Bulgaria remembers.', (s, n) => { mobilizeSafe(s, n); P(s, n, 30); INF(s, n, 8); addModifier(s, n, 'southern_dobruja', 'Southern Dobruja annexed', 10 * 365, { production: 0.02, radicals: 0.01 }); return 'Romanian columns occupy Silistra unopposed and the Bucharest treaty ratifies it. Carol is photographed as the Balkans\' arbiter; Sofia develops the photograph differently.'; }),
    C('Arbitrate without annexing', 'Prestige as mediator; no Bulgarian grievance.', (s, n) => { P(s, n, 20); addRel(s, n, 'OTT', 10); return 'The peace is signed in Bucharest and Romania takes only the credit. Bulgaria, unrobbed, keeps its options open — which may matter more than a quadrilateral.'; }),
  ] }),
E({ id: 'wwi_neutrality_1914', sandboxOnly: true, category: 'romania', nation: 'any', major: true,
  title: '1914: Neutrality — The Crown Council at Sinaia',
  trigger: (s, n) => n === romanianState(s) && yearBetween(s, 1914, 1916),
  text: () => `War in Europe forces the question Carol's secret alliance was designed to avoid. The 1883 treaty binds Romania to Austria-Hungary if attacked — but Vienna has attacked Serbia, and Romanian opinion, from street to general staff, regards Transylvania as the national goal and Hungary as the enemy. At the Crown Council at Sinaia on 3 August 1914, the old king argues for honouring the alliance; nearly every party leader argues neutrality. Carol, broken, accepts: "I will not oppose the country's will." He dies that October. His nephew Ferdinand inherits a neutrality that is really an auction: both blocs bid territory — Transylvania and Bukovina from the Entente, Bessarabia from the Central Powers — while Brătianu's government waits for the price and the moment. Neutrality is not indecision; it is the most profitable policy available to a state whose claims lie on both sides.`,
  choices: [
    C('Armed neutrality; auction our entry', 'Sell grain to both, promise nothing, rearm.', (s, n) => { T(s, n, 180); addModifier(s, n, 'neutrality_auction', 'Neutrality auction', 3 * 365, { production: 0.04, militaryMorale: 0.02 }); return 'German buyers pay in gold for grain that may feed armies Romania later fights. Both embassies keep bidding; the army keeps drilling.'; }),
    C('Honour the 1883 alliance', 'March with Austria-Hungary; claim Bessarabia from Russia.', (s, n) => { declareWarSafe(s, n, 'RUS', 'humiliate'); addRel(s, n, 'AUS', 30); addRel(s, n, 'GER', 30); RAD(s, n, 0.08); return 'The king\'s honour is satisfied and the street is not. Romanian soldiers march east while their brothers in Transylvania march west in Hungarian uniform.'; }),
    C('Join the Entente at once', 'Transylvania is the prize; strike while Austria reels.', (s, n) => { declareWarSafe(s, n, 'AUS', 'humiliate'); mobilizeSafe(s, n); addRel(s, n, 'FRA', 30); addRel(s, n, 'RUS', 20); return 'The army crosses the passes in 1914 instead of 1916, against an Austria already bleeding in Galicia and Serbia. History, this time, may be kinder.'; }),
  ] }),
E({ id: 'entry_1916', sandboxOnly: true, category: 'romania', nation: 'any', major: true,
  title: '1916: Entry — The Transylvania Offensive',
  trigger: (s, n) => n === romanianState(s) && yearBetween(s, 1916, 1917) && !atWarWith(s, n, 'AUS'),
  text: () => `Brusilov's offensive has torn the Austrian front; the Entente offers Transylvania, Bukovina, and the Banat to the Tisza. On 27 August 1916 Romania declares war on Austria-Hungary alone — pointedly not on Germany — and three armies cross the Carpathian passes (Predeal, Bran, Oituz, Turnu Roșu) into Transylvania, welcomed by Romanian villagers and advancing faster than their supply lines. The gamble's flaw is arithmetic: Bulgaria, unreconciled since 1913, joins the Central Powers; Mackensen crosses the Danube into Dobruja; German divisions transferred from Verdun and the Somme counterattack through the passes in autumn snow. Bucharest falls in December. The state retreats to Moldavia — Iași becomes capital again, as in the old principality — and the army, re-equipped by French mission under Berthelot, prepares to hold the Siret line. Entry was not folly; it was a bet on Russian staying power, placed one year before Russia collapsed.`,
  choices: [
    C('Declare war and cross the passes', 'Transylvania now; trust the Entente and Russia.', (s, n) => { declareWarSafe(s, n, 'AUS', 'annex_state'); mobilizeSafe(s, n); addRel(s, n, 'FRA', 25); addRel(s, n, 'GBR', 15); WE(s, n, 0.05); addModifier(s, n, 'transylvania_offensive', 'Transylvania offensive', 2 * 365, { militaryMorale: 0.05 }); return 'Flags over Brașov and Făgăraș; church bells in villages that have waited since Blaj. Behind the advance, Mackensen is already reading the Dobruja map.'; }),
    C('Wait one more year', 'The price may rise; Russia may not last.', (s, n) => { addRel(s, n, 'FRA', -15); T(s, n, 80); return 'Neutrality continues and the bidding with it. In Petrograd, the regime that guarantees the offer is visibly rotting.'; }),
  ] }),
E({ id: 'marasti_marasesti_1917', sandboxOnly: true, category: 'romania', nation: 'any', major: true,
  title: '1917: Mărăști, Mărășești, Oituz — The Siret Holds',
  trigger: (s, n) => n === romanianState(s) && yearBetween(s, 1917, 1918) && atWar(s, n),
  text: () => `With Russia collapsing into revolution, the Romanian front in Moldavia is the Entente's last eastern bastion. In July 1917 Averescu's Second Army attacks at Mărăști (muh-RUSHT) and breaks the Austro-Hungarian line; the offensive is halted when Kerensky's Russia disintegrates. Mackensen then strikes at Mărășești (muh-ruh-SHESHT) to knock Romania out before winter: weeks of artillery and infantry assaults against Eremia Grigorescu's First Army, which holds — "Pe aici nu se trece," "They shall not pass here," borrowed from Verdun and made local. At Oituz pass the same story in miniature. The 1917 battles matter beyond their scale: an army written off in 1916, retrained and re-armed, stops a German-led offensive in open battle. When the separate peace comes in 1918, Romania negotiates as a state that was beaten by Russia's collapse, not by its own army's failure — a distinction the 1918 unions will cash in.`,
  choices: [
    C('Stand on the Siret: pe aici nu se trece', 'Hold Moldavia whatever Russia does.', (s, n) => { WE(s, n, 0.1); P(s, n, 35); LOY(s, n, 0.06); addModifier(s, n, 'siret_holds', 'The Siret holds', 3 * 365, { militaryMorale: 0.08 }); return 'Mackensen\'s offensive dies in the vineyards of Mărășești. Iași remains a capital, not a refugee camp, and the army remains an argument.'; }),
    C('Seek an armistice while we still have an army', 'Russia is leaving; negotiate before encirclement.', (s, n) => { WE(s, n, -0.05); P(s, n, -10); addRel(s, n, 'GER', 10); return 'Envoys cross the lines. The army survives intact; the Entente\'s promises, and Transylvania, recede into the conditional tense.'; }),
  ] }),
E({ id: 'unions_1918', sandboxOnly: true, category: 'romania', nation: 'any', major: true,
  title: '1918: The Unions — Greater Romania',
  trigger: (s, n) => n === romanianState(s) && yearBetween(s, 1918, 1925) &&
    (!alive(s, 'AUS') || (N(s, 'AUS').warExhaustion || 0) > 0.25 || year(s) >= 1919) &&
    (!alive(s, 'RUS') || (N(s, 'RUS').warExhaustion || 0) > 0.25 || year(s) >= 1919),
  text: s => `The empires that partitioned the Romanian lands collapse within months of each other. In March 1918 the Sfatul Țării in Chișinău (kee-shee-NOW) votes Bessarabia's union with Romania as Russian authority dissolves into civil war. In November, Bukovina's congress at Cernăuți votes union as Austria-Hungary disintegrates. On 1 December 1918, at Alba Iulia — where Michael the Brave briefly held Transylvania in 1600 — over 100,000 Romanians proclaim Transylvania's union, with promises of minority rights and autonomy that the new state will keep unevenly. ${alive(s, 'ROM') ? 'Greater Romania (România Mare) doubles the kingdom\'s territory and population.' : 'In this timeline the principalities never fully united before the empires fell, so the unions accrue to whichever Romanian state survived to receive them — a stranger, more fragile Greater Romania.'} The achievement is real and so is its price: a state now one-third minorities, bordered by Hungary, Bulgaria, and a Soviet Russia that never accepts Bessarabia's loss. 1918 solves the nineteenth-century national programme and creates the twentieth century's problems.`,
  choices: [
    C('Proclaim the unions; Greater Romania', 'Bessarabia, Bukovina, Transylvania join the kingdom.', (s, n) => {
      let got = 0;
      for (const p of ['chisinau', 'balti', 'ismail', 'cernauti', 'suceava', 'brasov', 'sibiu', 'cluj', 'alba_iulia', 'targu_mures', 'oradea', 'arad', 'timisoara', 'bistrita', 'satu_mare', 'deva', 'resita'])
        if (ownerOf(s, p) && ownerOf(s, p) !== n && transferProvince(s, p, n)) got++;
      if (!alive(s, 'ROM')) formNationSafe(s, [n], 'ROM');
      const r = alive(s, 'ROM') ? 'ROM' : n;
      P(s, r, 80); LOY(s, r, 0.08); INF(s, r, 10);
      addModifier(s, r, 'greater_romania', 'Greater Romania', 12 * 365, { production: 0.05, radicals: 0.02 });
      return got ? `Alba Iulia's proclamation is ratified province by province (${got} transferred). România Mare exists — larger, richer, and responsible now for everyone inside its borders.` : 'The unions are proclaimed; on this map the provinces were already Romanian or beyond reach, but the legal act of Greater Romania is complete.';
    }),
    C('Negotiate federative autonomy for the new lands', 'Union with the Alba Iulia promises kept in full.', (s, n) => { P(s, n, 50); RAD(s, n, -0.04); addModifier(s, n, 'federative_union', 'Federative union', 12 * 365, { radicals: -0.03, taxEfficiency: -0.02 }); return 'Transylvania keeps its diet, Bessarabia its Sfatul, minorities their schools. Centralists call it a state within the state; the new citizens call it the promise kept.'; }),
  ] }),
E({ id: 'interwar_reform_1923', sandboxOnly: true, category: 'romania', nation: 'any', major: true,
  title: '1919-23: Land Reform, Universal Suffrage, a New Constitution',
  trigger: (s, n) => n === romanianState(s) && yearBetween(s, 1919, 1927),
  text: () => `Greater Romania must be governed, and the old kingdom's censitary politics cannot govern it. Ferdinand's promise to the soldiers at Mărășești — land and vote — is redeemed: universal male suffrage in 1918, the great land reform of 1921 expropriating estates over 100-500 hectares (harsher in Transylvania and Bessarabia, where the landlords are Hungarian and Russian), and the 1923 constitution declaring Romania a unitary national state. The reform creates a nation of smallholders and destroys the boyar class as a political force; it also fragments farms below efficiency and leaves the peasantry exposed to the coming Depression. The National Liberal Party of the Brătianu dynasty builds the new state in its image — centralized, protectionist, "through ourselves" (prin noi înșine) — while the National Peasant Party, heir of Transylvanian Romanian politics, demands decentralization. Interwar Romania's argument is set: Bucharest centralism versus the provinces that joined in 1918 expecting a partnership.`,
  choices: [
    C('Enact reform and the 1923 constitution', 'Land, suffrage, unitary state.', (s, n) => { T(s, n, -120); RAD(s, n, -0.07); igShift(s, n, 'landowners', -25, -0.08); igShift(s, n, 'rural_folk', 20, 0.05); P(s, n, 25); return 'Estates become villages of smallholders; every man votes; the constitution proclaims one nation. The boyars retire to memoirs and litigation.'; }),
    C('Gradual reform; protect large property', 'Stability and export agriculture first.', (s, n) => { RAD(s, n, 0.06); igShift(s, n, 'landowners', 10); return 'The soldiers of Mărășești wait for their land. Parties that promise it faster begin to grow.'; }),
  ] }),
);

// ================= GREAT POWERS / THEATRE =================
const THEATRE_EVENTS = [
E({ id: 'gbr_victoria_chartism', category: 'great_power', nation: 'GBR', major: true,
  title: '1837: A Young Queen and the Chartist Challenge',
  trigger: s => alive(s, 'GBR') && yearBetween(s, 1837, 1843),
  text: () => `Victoria succeeds at eighteen, inheriting an industrial state whose politics have not caught up with its economy. The Reform Act of 1832 enfranchised the middle class and left the men who work the mills outside; Chartism — universal male suffrage, secret ballot, annual parliaments, payment of MPs — becomes the first mass working-class movement in history, with petitions of millions and, in 1839 and 1842, strikes that shade into insurrection. Britain's nineteenth century is largely the story of absorbing this pressure without a revolution: factory acts, repeal of the Corn Laws, successive reform acts conceding in instalments what Chartists demanded at once. The alternative, visible across the Channel in 1848, is the barricade.`,
  choices: [
    C('Reform in instalments', 'Factory acts, education grants, eventual franchise extension.', (s, n) => { RAD(s, n, -0.05); igShift(s, n, 'trade_unions', 10, 0.03); P(s, n, 10); return 'Parliament concedes enough, slowly enough, that revolution keeps missing its appointment.'; }),
    C('Repress Chartism', 'Troops, transportations, and a frightened middle class.', (s, n) => { RAD(s, n, 0.06); igShift(s, n, 'landowners', 8); addModifier(s, n, 'chartist_repression', 'Chartist repression', 4 * 365, { radicals: 0.03 }); return 'The petitions are rejected and the leaders transported. The demands, inconveniently, remain.'; }),
  ] }),
E({ id: 'gbr_opium_war_news', category: 'great_power', nation: 'GBR',
  title: '1839-42: The Opium War and the China Trade',
  trigger: s => alive(s, 'GBR') && yearBetween(s, 1839, 1844),
  text: () => `Off the edge of this map, British gunboats are forcing China open: the war fought to protect the opium trade ends with Hong Kong ceded and treaty ports imposed. The European consequences matter here. Colonial trade profits underwrite the free-trade consensus at home; the Royal Navy's global reach is the silent premise of every Mediterranean and Danube calculation; and the spectacle of a great empire humbled by industrial sea power is studied in St. Petersburg, Istanbul, and Tokyo. For the Romanian principalities, whose grain now sails to British buyers, the lesson is commercial: the world's largest market pays cash and asks, for now, only for wheat.`,
  choices: [
    C('Celebrate free trade at gunpoint', 'Treaty ports, Hong Kong, and a trading system with Britain at its centre.', (s, n) => { T(s, n, 200); P(s, n, 20); INF(s, n, 5); addModifier(s, n, 'china_trade', 'China treaty trade', 10 * 365, { production: 0.03 }); return 'The China trade booms and the Treasury with it. Moralists note the cargo; merchants note the margin.'; }),
    C('Restrain the opium traffic', 'Morality over margin; the China lobby revolts.', (s, n) => { T(s, n, -60); P(s, n, 5); igShift(s, n, 'industrialists', -10); return 'Parliament debates conscience while the trade continues under other flags. Britain keeps the ports and loses only the hypocrisy premium.'; }),
  ] }),
E({ id: 'ott_tanzimat', category: 'great_power', nation: 'OTT', major: true,
  title: '1839: The Tanzimat — Reforming an Empire',
  trigger: s => alive(s, 'OTT') && yearBetween(s, 1839, 1850),
  text: () => `The Gülhane Edict of 1839 launches the Tanzimat: security of life and property for all subjects, regular taxation replacing tax-farming, conscription by lot, and — implicitly — legal equality of Muslim and non-Muslim. The reformers around Mustafa Reşid Pasha understand the stakes precisely. The empire is losing provinces to nationalism and wars to Russia; only a modern fiscal-military state, legible to European lenders and defensible in European congresses, can hold the Balkans and Anatolia together. But every reform alienates a constituency: ulema who see infidel law, ayan notables who lose tax farms, Muslims who lose legal supremacy, Christians who discover equality on paper is not equality in the kadi's court. The Tanzimat is the Ottoman version of the century's universal dilemma: modernize and dissolve the old legitimacies, or refuse and be partitioned.`,
  choices: [
    C('Press the Tanzimat', 'Equality edicts, new taxes, a conscript army.', (s, n) => { T(s, n, -80); RAD(s, n, 0.03); P(s, n, 15); addRel(s, n, 'GBR', 15); addRel(s, n, 'FRA', 10); addModifier(s, n, 'tanzimat', 'Tanzimat reforms', 12 * 365, { taxEfficiency: 0.06, militaryMorale: 0.03 }); return 'New codes, new uniforms, new tax registers. The empire becomes harder to partition and harder to govern in the old way, simultaneously.'; }),
    C('Reform the army only', 'Modern rifles, traditional society.', (s, n) => { T(s, n, -60); addModifier(s, n, 'ottoman_army_reform', 'Army reform', 8 * 365, { militaryMorale: 0.05 }); igShift(s, n, 'clergy', 8); return 'The regiments drill by Prussian manuals. The tax farmers keep their farms, and the treasury keeps its deficit.'; }),
  ] }),
E({ id: 'egy_modernization', category: 'great_power', nation: 'EGY',
  title: 'Muhammad Ali\'s Egypt: The Empire Within',
  trigger: s => alive(s, 'EGY') && yearBetween(s, 1836, 1848),
  text: () => `Egypt under Muhammad Ali is the Ottoman world\'s most successful modernizer and its greatest internal threat: a conscript army that has beaten the Sultan\'s twice, cotton exports financing arsenals and schools, and a dynasty in all but name. The Great Powers\' intervention in 1840-41 — Britain above all, fearing for the India route — will confine Egypt to hereditary governorship within the empire. The precedent matters for every tributary watching, Bucharest and Iași included: modernize enough to be indispensable, and Europe will still cap your sovereignty at the point where it disturbs the balance.`,
  choices: [
    C('Build the cotton-and-arsenal state', 'Exports fund the army; the army guarantees the dynasty.', (s, n) => { T(s, n, 100); addModifier(s, n, 'egypt_modernization', 'Muhammad Ali reforms', 10 * 365, { production: 0.05, militaryMorale: 0.04 }); addRel(s, n, 'OTT', -15); return 'Alexandria\'s cotton wharves pay for foundries. Istanbul watches its vassal out-modernize it and shops for European guarantors.'; }),
    C('Reconcile with the Porte', 'Hereditary rule in exchange for loyalty and tribute.', (s, n) => { addRel(s, n, 'OTT', 25); P(s, n, 10); return 'The dynasty is recognized and the army capped. Egypt becomes a state inside the empire, waiting for the empire to weaken.'; }),
  ] }),
E({ id: 'gre_megali_idea', category: 'great_power', nation: 'GRE',
  title: '1844: The Megali Idea',
  trigger: s => alive(s, 'GRE') && yearBetween(s, 1843, 1852),
  text: () => `The Greek kingdom of 1832 contains a minority of Greeks; most live under Ottoman rule in Thessaly, Macedonia, Thrace, the Aegean islands, and Constantinople itself. In 1844 Prime Minister Kolettis gives the irredentist programme its name: the Megali Idea, the Great Idea of a Greece embracing all Greek-inhabited lands, capital at Constantinople. It will drive Greek foreign policy for eighty years, through expansions that succeed (Ionian Islands, Thessaly, Macedonia, Crete) to the catastrophe of 1922 in Anatolia. Every Balkan state now has its version — Greater Romania, Greater Serbia, Greater Bulgaria — and the maps overlap in Macedonia, which is why the peninsula\'s wars are never only about the province being fought over.`,
  choices: [
    C('Adopt the Megali Idea as state doctrine', 'All Greeks under one flag, however long it takes.', (s, n) => { P(s, n, 15); LOY(s, n, 0.04); addRel(s, n, 'OTT', -25); addModifier(s, n, 'megali', 'Megali Idea', 15 * 365, { radicals: -0.02, militaryMorale: 0.03 }); return 'School maps now show a Greece three times the kingdom\'s size. Children grow up regarding the actual borders as a draft.'; }),
    C('Consolidate the little kingdom first', 'Roads, budgets, and a state that works.', (s, n) => { T(s, n, -40); addModifier(s, n, 'greek_consolidation', 'Consolidation', 8 * 365, { taxEfficiency: 0.04 }); return 'Athens builds ministries instead of claims. Irredentists call it betrayal; the treasury calls it solvency.'; }),
  ] }),
E({ id: 'srb_constitutionalists', category: 'great_power', nation: 'SRB',
  title: 'Serbia: Princes, Constitutions, and the Ottoman Garrisons',
  trigger: s => alive(s, 'SRB') && yearBetween(s, 1838, 1850),
  text: () => `Serbia is an autonomous principality still garrisoned by Ottoman troops in Belgrade and the fortress towns — a sovereignty with foreign soldiers inside it. The Obrenović and Karađorđević dynasties alternate by coup; the Constitutionalists (Ustavobranitelji) try to build institutions between them. Serbia\'s programme mirrors Romania\'s with a different geography: expel the garrisons (achieved 1867), win full independence (1878), and gather Serb-inhabited lands — Bosnia, the Sanjak, Kosovo, Macedonia — which puts it on collision course with Austria-Hungary, the Ottomans, Bulgaria, and eventually the whole alliance system in July 1914.`,
  choices: [
    C('Build institutions; bide time on the garrisons', 'Schools, codes, and a national army in embryo.', (s, n) => { T(s, n, -40); P(s, n, 10); addModifier(s, n, 'serbian_statebuilding', 'Serbian state-building', 10 * 365, { taxEfficiency: 0.04, militaryMorale: 0.03 }); return 'Belgrade acquires ministries and a military academy. The Ottoman garrison watches from the fortress, an anachronism with artillery.'; }),
    C('Demand the garrisons leave now', 'Sovereignty is not negotiable in instalments.', (s, n) => { addRel(s, n, 'OTT', -30); RAD(s, n, -0.03); P(s, n, 8); return 'The Porte refuses and the fortresses stay. The demand, repeated annually, becomes a national liturgy.'; }),
  ] }),
E({ id: 'fra_1848', category: 'great_power', nation: 'FRA', major: true,
  title: '1848: Paris — Republic, Again',
  trigger: s => alive(s, 'FRA') && yearBetween(s, 1848, 1850) && crisisLikely(s, 'FRA', 'fra1848', 0.14),
  text: () => `The July Monarchy of bankers falls in three February days; the Second Republic proclaims universal male suffrage and, fatefully, National Workshops for the unemployed. When the workshops are closed in June, Paris workers rise and General Cavaignac\'s army shoots the republic\'s social promise dead in four days of street fighting — the first modern class war inside a revolution. The peasantry, terrified of Parisian socialism and remembering the other Napoleon, elects Louis-Napoleon president in December. France\'s nineteenth-century cycle — revolution, republic, empire, repeat — is not inconstancy; it is a society where no regime can simultaneously satisfy Paris, the provinces, property, and glory. Every Romanian liberal educated in Paris absorbs both the ideals and the warning.`,
  choices: [
    C('Defend the Republic', 'Universal suffrage, order, and no Bonaparte.', (s, n) => { RAD(s, n, -0.04); igShift(s, n, 'intelligentsia', 12); P(s, n, 10); return 'The Republic survives its first year with barricades in living memory. Louis-Napoleon waits, patient as his uncle\'s legend.'; }),
    C('Order first: a strong presidency', 'Property and provinces against Parisian socialism.', (s, n) => { RAD(s, n, 0.04); igShift(s, n, 'landowners', 10); addModifier(s, n, 'party_of_order', 'Party of Order', 4 * 365, { radicals: 0.02 }); return 'The Party of Order governs through fear of June. It is manufacturing, vote by vote, the emperor it claims to prevent.'; }),
  ] }),
E({ id: 'aus_1848_vienna', category: 'great_power', nation: 'AUS', major: true,
  title: '1848: Vienna — Metternich Falls',
  trigger: s => alive(s, 'AUS') && yearBetween(s, 1848, 1850) && crisisLikely(s, 'AUS', 'aus1848', 0.14),
  text: () => `In March 1848 Vienna\'s students and workers topple Metternich, architect of the post-1815 order, and the Habsburg Monarchy discovers it is several revolutions at once: German liberals in Vienna, Hungarian nationalists in Budapest, Czechs in Prague, Italians in Milan and Venice, Romanians at Blaj, Croats under Jelačić marching to save the Emperor from the Hungarians. The dynasty survives by the classic method — conceding constitutions, then using each nationality against the others, then Russian bayonets in Hungary in 1849. The lesson Franz Joseph carries for sixty-eight years: never again let the nationalities combine, and never trust a constitution you cannot revoke. The Ausgleich of 1867, splitting the monarchy in two, is 1848\'s delayed settlement.`,
  choices: [
    C('Divide the nationalities; restore the dynasty', 'Croats against Hungarians, Romanians against Budapest, Russia in reserve.', (s, n) => { RAD(s, n, 0.03); addRel(s, n, 'RUS', 20); addModifier(s, n, 'neoabsolutism', 'Neo-absolutist restoration', 6 * 365, { radicals: 0.02, taxEfficiency: 0.03 }); return 'By 1849 the revolutions are crushed in sequence. The monarchy survives, having learned everything except how to reform itself in peacetime.'; }),
    C('Federalize: a constitution of nations', 'Kremsier\'s draft made real: autonomy for each crownland people.', (s, n) => { RAD(s, n, -0.06); P(s, n, 15); igShift(s, n, 'landowners', -10); addModifier(s, n, 'federal_monarchy', 'Federal monarchy', 12 * 365, { radicals: -0.04 }); return 'Vienna becomes capital of a federation of nations instead of their jailer. Budapest and the court both call it dissolution; the nationalities call it the first honest offer.'; }),
  ] }),
E({ id: 'pru_1848_berlin', category: 'great_power', nation: 'PRU', major: true,
  title: '1848: Berlin and the Frankfurt Parliament',
  trigger: s => alive(s, 'PRU') && yearBetween(s, 1848, 1851) && crisisLikely(s, 'PRU', 'pru1848', 0.14),
  text: () => `Berlin\'s March barricades force Frederick William IV to promise a constitution; the Frankfurt Parliament of professors drafts a united, liberal Germany and offers him its crown — which he refuses as a "crown of clay" from the gutter. The choice defines the next twenty years: German unity will not come from a parliament but, as Bismarck will say in 1862, from blood and iron, Prussian-led and authoritarian. The liberals\' failure is not merely cowardice; they feared the workers below them more than the princes above, a pattern from Paris to Bucharest. Prussia emerges from 1848 with a constitution, a three-class franchise rigged for property, and an army that has learned it can shoot its way out of revolution.`,
  choices: [
    C('Reject Frankfurt; Prussia leads or nobody does', 'Unity by Prussian arms, on Prussian terms.', (s, n) => { igShift(s, n, 'landowners', 10); RAD(s, n, 0.03); addModifier(s, n, 'prussian_path', 'The Prussian path', 10 * 365, { militaryMorale: 0.04 }); return 'The Frankfurt deputies go home. The question of Germany is postponed to a battlefield, where Prussia intends to answer it.'; }),
    C('Accept the Frankfurt crown', 'A liberal, united Germany under Prussian leadership.', (s, n) => { P(s, n, 30); RAD(s, n, -0.05); addRel(s, n, 'AUS', -25); return 'The king takes the crown from parliament\'s hands. Austria mobilizes its objections; German liberals weep with joy and start arguing about the franchise.'; }),
  ] }),
E({ id: 'fra_second_empire_1851', category: 'great_power', nation: 'FRA', major: true,
  title: '1851: Louis-Napoleon\'s Coup — The Second Empire',
  trigger: s => alive(s, 'FRA') && yearBetween(s, 1851, 1854),
  text: () => `Barred from re-election, Louis-Napoleon dissolves the Assembly by coup on 2 December 1851 — his uncle\'s coronation anniversary — arrests the opposition, and submits the deed to a plebiscite that ratifies it overwhelmingly. A year later he is Napoleon III. The Second Empire is authoritarian modernization: Haussmann rebuilding Paris, railways and credit banks, free-trade treaty with Britain, and a foreign policy of nationalities that will help unite Italy and Romania while accidentally helping unite Germany. For Bucharest, Napoleon III is the patron who backed the double election; for Europe, he is the revisionist who keeps redrawing the 1815 map until Prussia redraws him out of it at Sedan.`,
  choices: [
    C('Empire and modernization', 'Order, railways, glory, and plebiscites.', (s, n) => { RAD(s, n, 0.02); P(s, n, 25); addModifier(s, n, 'second_empire', 'Second Empire', 10 * 365, { production: 0.05, radicals: 0.01 }); return 'Paris is rebuilt in boulevards wide enough for cavalry. The Empire delivers prosperity and asks, in return, not to be questioned.'; }),
    C('Restore the Republic', 'The coup fails; legality survives.', (s, n) => { RAD(s, n, -0.04); igShift(s, n, 'intelligentsia', 15); P(s, n, 5); return 'The Assembly\'s resistance holds and the prince-president is exiled again. France tries republicanism a generation early, with the army watching.'; }),
  ] }),
E({ id: 'crimean_war_outbreak', category: 'great_power', nation: 'RUS', major: true,
  title: '1853: The Crimean War — Russia Against Europe',
  trigger: s => alive(s, 'RUS') && yearBetween(s, 1853, 1856) && alive(s, 'OTT') && (fired(s, 'crimean_holy_places') || atWarWith(s, 'RUS', 'OTT')),
  text: () => `Nicholas I, calling the Ottoman Empire the "sick man of Europe," demands a protectorate over its Orthodox Christians and occupies the Romanian principalities as a guarantee. He misreads everyone: Britain and France see a bid for the Straits, Austria sees a Russian Danube, and the Porte, stiffened by British support, declares war. The Crimean War that follows — Sevastopol, Balaclava, Florence Nightingale, war correspondents — exposes Russian backwardness in logistics, rifles, and railways, and kills Nicholas with the knowledge. Defeat in 1856 costs Russia the Danube mouths and Black Sea fleet, and forces the reform era: emancipation of the serfs, zemstvos, judicial reform. For the principalities, the war breaks the Russo-Ottoman condominium and puts union on the European agenda. Empires rarely intend the futures they create.`,
  choices: [
    C('Press the protectorate; occupy the principalities', 'War with the Porte, and probably with Britain and France.', (s, n) => { declareWarSafe(s, n, 'OTT', 'humiliate'); mobilizeSafe(s, n); addRel(s, n, 'GBR', -30); addRel(s, n, 'FRA', -30); addRel(s, n, 'AUS', -20); return 'Russian columns cross the Prut. London and Paris begin, to St. Petersburg\'s astonishment, to coordinate fleets.'; }),
    C('Accept a negotiated guarantee', 'Prestige without war; the Straits stay closed to all.', (s, n) => { P(s, n, 5); addRel(s, n, 'GBR', 10); addRel(s, n, 'OTT', 5); return 'Diplomats invent a formula and the armies stand down. The sick man survives another generation, and the principalities stay a condominium.'; }),
  ] }),
E({ id: 'gbr_indian_rebellion', category: 'great_power', nation: 'GBR',
  title: '1857: The Indian Rebellion',
  trigger: s => alive(s, 'GBR') && yearBetween(s, 1857, 1860),
  text: () => `Off-map but not off-ledger: sepoys of the East India Company mutiny, Delhi and Lucknow become battlefields, and Britain reconquers India at a cost in money and reputation that ends Company rule — the Crown takes direct control in 1858, and Victoria will be Empress of India in 1876. The European effects are structural. India becomes the empire\'s military reservoir and the fixed point of British strategy: the Suez route, the Straits, and a Russian advance toward either are the contingencies every cabinet plans around. When Britain backs Ottoman integrity or Romanian independence, it is usually thinking about the road to India.`,
  choices: [
    C('Reconquer and annex to the Crown', 'Direct rule, a reorganized army, and the bill.', (s, n) => { T(s, n, -250); P(s, n, 10); addModifier(s, n, 'raj', 'Crown rule in India', 12 * 365, { production: 0.03, militaryMorale: 0.02 }); return 'The Company is abolished and the Raj proclaimed. India pays for its own garrison thereafter, which London counts as reform.'; }),
    C('Negotiate a looser India', 'Princely autonomy and a smaller commitment.', (s, n) => { T(s, n, -80); P(s, n, -10); return 'Britain keeps the ports and the princes keep their thrones. The India route looks less secure in every staff college in Europe.'; }),
  ] }),
E({ id: 'sar_italian_unification', category: 'great_power', nation: 'SAR', major: true,
  once: false, cooldownYears: 7,
  title: '1859-61: Italy Is Made — Piedmont Leads',
  trigger: s => alive(s, 'SAR') && !alive(s, 'ITA') && yearBetween(s, 1858 + seedJitter(s, 'sar_italian_unification', -1, 2), 1885) &&
    (year(s) >= 1861 || atWarWith(s, 'SAR', 'AUS') || getFlag(s, 'plombieres') ||
     (N(s, 'SAR').prestige || 0) >= 30),
  text: () => `Cavour\'s Piedmont-Sardinia has done everything Romania\'s unionists study: a liberal constitution kept through 1848, railways and budgets that impress London, troops sent to the Crimea to buy a seat at the peace congress, and a secret alliance with Napoleon III at Plombières. War with Austria in 1859 wins Lombardy; plebiscites annex Tuscany and Emilia; Garibaldi\'s Thousand conquer Sicily and Naples in 1860 and hand them to Victor Emmanuel. In March 1861 a Kingdom of Italy is proclaimed — without Rome (French garrison) and without Venetia (Austrian), the two unfinished items that will drive Italian policy to 1870. The parallel with Romania is exact and instructive: a small, well-governed core state, a foreign patron, plebiscitary annexations, and irredenta left for later.`,
  choices: [
    C('Proclaim the Kingdom of Italy', 'Piedmont, Lombardy, the centre, and Garibaldi\'s south united.', (s, n) => {
      const from = ['SAR', 'SIC', 'TUS'].filter(id => alive(s, id) && id !== s.player);
      const ok = formNationSafe(s, from, 'ITA');
      const r = alive(s, 'ITA') ? 'ITA' : n;
      P(s, r, 60); addRel(s, r, 'FRA', 15); addRel(s, r, 'AUS', -25); LOY(s, r, 0.05);
      if (alive(s, 'ITA')) addModifier(s, r, 'italian_unification', 'Italian unification', 12 * 365, { production: 0.04, militaryMorale: 0.04 });
      return ok ? 'Victor Emmanuel II is King of Italy. "We have made Italy," d\'Azeglio is supposed to have said; "now we must make Italians."' : 'The proclamation is issued but the merger stalls in this timeline; Piedmont remains the core awaiting a second chance.';
    }),
    C('A confederation of Italian states', 'Unity without annexation; the Pope and Naples keep thrones.', (s, n) => { P(s, n, 15); addRel(s, n, 'PAP', 15); addRel(s, n, 'FRA', 10); return 'Italy becomes a league of sovereigns. Nationalists call it a waiting room with flags.'; }),
  ] }),
E({ id: 'rus_emancipation_1861', category: 'great_power', nation: 'RUS', major: true,
  title: '1861: Emancipation of the Serfs',
  trigger: s => alive(s, 'RUS') && yearBetween(s, 1859, 1868) && lawIs(s, 'RUS', 'labor', 'serfdom') && (pressure(s, 'RUS') >= 10 || year(s) >= 1861),
  text: () => `Alexander II, taught by Crimea that serfdom is a military liability, emancipates twenty-three million privately owned serfs. The terms, like Romania\'s 1864 reform, are emancipation with a mortgage: peasants receive land through the commune (mir) and owe redemption payments for forty-nine years, while landlords keep the best soil and the state keeps the commune as a tax-collecting cage. The reform is simultaneously the century\'s largest liberation and a machine for rural grievance that populists, then Social Revolutionaries, then Bolsheviks will harvest. A Russia that frees its peasants and builds railways is a different neighbour for Romania than Nicholas\'s gendarme state — more dynamic, more nationalist, and eventually more revolutionary.`,
  choices: [
    C('Emancipate with redemption payments', 'Freedom, commune land, and a 49-year debt.', (s, n) => { setLaw(s, n, 'labor', 'free_labor'); T(s, n, -200); RAD(s, n, -0.04); bump(N(s, n), 'literacy', 3, 0, 100); igShift(s, n, 'landowners', -15); igShift(s, n, 'rural_folk', 15, 0.04); addModifier(s, n, 'emancipation_1861', 'Emancipation', 15 * 365, { production: 0.03, growth: 0.01, militaryMorale: 0.02 }); return 'Twenty-three million people become legal persons. The commune, the redemption ledger, and the land hunger remain.'; }),
    C('Delay: the nobility will not bear it', 'Serfdom survives; so does the backwardness Crimea exposed.', (s, n) => { RAD(s, n, 0.06); igShift(s, n, 'landowners', 12); P(s, n, -10); return 'The committees report and the Tsar hesitates. Every year of delay teaches the peasantry that freedom will not be granted, only taken.'; }),
  ] }),
E({ id: 'pru_danish_war_1864', category: 'great_power', nation: 'PRU', major: true,
  title: '1864: Schleswig-Holstein — Bismarck\'s First War',
  trigger: s => alive(s, 'PRU') && yearBetween(s, 1863, 1866) && alive(s, 'DEN'),
  text: () => `The Schleswig-Holstein question — duchies with mixed Danish and German populations tied to the Danish crown — is, Palmerston joked, understood by three men, one dead, one mad, one himself who has forgotten. Bismarck understands its use perfectly: a war against Denmark, fought jointly with Austria, that accustoms Europe to Prussian revisionism, tests the reformed army, and creates a condominium with Vienna designed to generate the next quarrel. In 1864 Prussian and Austrian troops storm Dybbøl and Denmark cedes both duchies. German nationalists celebrate; the careful observer notes that Bismarck has arranged for Austria to co-own a problem on Prussia\'s border.`,
  choices: [
    C('War with Denmark, Austria as partner', 'Take the duchies; store up the Austrian quarrel.', (s, n) => { declareWarSafe(s, n, 'DEN', 'annex_state'); P(s, n, 25); addRel(s, n, 'AUS', 10); addRel(s, n, 'DEN', -40); return 'Dybbøl falls and Denmark cedes Schleswig-Holstein. Bismarck files the joint administration under "future pretexts."' ; }),
    C('Negotiate a partition', 'Northern Schleswig Danish, the rest German, no war.', (s, n) => { P(s, n, 8); addRel(s, n, 'DEN', 5); return 'A tidy border and no glory. German nationalists denounce the compromise; the army denounces the lost exercise.'; }),
  ] }),
E({ id: 'pru_austro_prussian_1866', category: 'great_power', nation: 'PRU', major: true,
  title: '1866: Königgrätz — Austria Expelled from Germany',
  trigger: s => alive(s, 'PRU') && yearBetween(s, 1865 + seedJitter(s, 'pru_austro_prussian_1866', -1, 2), 1869) && alive(s, 'AUS'),
  text: () => `Bismarck isolates Austria diplomatically — Italian alliance, French neutrality bought with hints, Russian goodwill banked since 1863 — then manufactures the quarrel over Schleswig-Holstein. The Seven Weeks\' War is decided at Königgrätz (Sadowa) by Prussian needle guns, railways, and Moltke\'s staff work. Bismarck\'s peace is the masterstroke: Austria loses Venetia to Italy and its place in Germany, but no Habsburg land to Prussia, because he needs Vienna as a future ally, not a permanent enemy. North of the Main, Prussia annexes Hanover, Hesse, Nassau, and Frankfurt and forms the North German Confederation. German unification is now a question of the southern states and of France. Romania, crowning Carol that same summer, acquires a Prussian prince precisely as Prussia becomes Europe\'s rising power — a hedge that pays for fifty years.`,
  choices: [
    C('War for mastery in Germany', 'Königgrätz, then a lenient peace for Austria.', (s, n) => { declareWarSafe(s, n, 'AUS', 'humiliate'); mobilizeSafe(s, n); P(s, n, 40); addModifier(s, n, 'north_german_conf', 'North German Confederation', 8 * 365, { militaryMorale: 0.05, production: 0.03 }); return 'Austria is expelled from Germany in seven weeks. Bismarck restrains the generals\' annexation lists with an eye on 1870 and beyond.'; }),
    C('Dualism: share Germany with Vienna', 'A Prussian north and Austrian south, indefinitely.', (s, n) => { addRel(s, n, 'AUS', 20); P(s, n, 5); return 'The German Confederation creaks on. Nationalists in both halves regard dualism as a armistice, not a settlement.'; }),
  ] }),
E({ id: 'aus_ausgleich_1867', category: 'great_power', nation: 'AUS', major: true,
  title: '1867: The Ausgleich — Dual Monarchy',
  trigger: s => alive(s, 'AUS') && yearBetween(s, 1866, 1870),
  text: () => `Beaten by Prussia and bankrupt, Franz Joseph settles with Hungary: the Ausgleich creates Austria-Hungary, two states under one crown, sharing foreign policy, army, and finance, divided in everything else. Hungary gains Transylvania outright — the Romanian majority there now faces Budapest\'s Magyarization without even Vienna\'s court of appeal, which is why the Memorandum generation turns to Bucharest. The settlement stabilizes the monarchy for fifty years by privileging two nations over the other nine. Czechs demand the same for Bohemia and are refused; the refusal defines Cisleithanian politics until 1918. Dualism is a brilliant postponement, and postponement, for the Habsburgs, is a governing philosophy.`,
  choices: [
    C('Sign the Ausgleich', 'Hungary satisfied; Transylvania to Budapest; the rest wait.', (s, n) => { RAD(s, n, -0.04); P(s, n, 28); addRel(s, n, 'GER', 18); addRel(s, n, 'PRU', 18); addRel(s, n, 'ROM', 10); addModifier(s, n, 'ausgleich', 'Ausgleich', 25 * 365, { taxEfficiency: 0.05, radicals: -0.03, production: 0.03 }); return 'The Dual Monarchy is proclaimed. In Cluj and Brașov, Romanian leaders read the text and start writing to Bucharest.'; }),
    C('Refuse: federalize all nations equally', 'No Hungarian privilege; autonomy for Czechs, Romanians, Croats alike.', (s, n) => { RAD(s, n, -0.05); igShift(s, n, 'landowners', -12); addRel(s, n, 'ROM', 15); return 'Budapest threatens secession and the nationalities celebrate. The monarchy attempts the honest solution a half-century before history forces the dishonest one.'; }),
  ] }),
E({ id: 'srb_garrisons_leave_1867', category: 'great_power', nation: 'SRB',
  title: '1867: The Ottoman Garrisons Leave Serbia',
  trigger: s => alive(s, 'SRB') && yearBetween(s, 1866, 1870),
  text: () => `Prince Mihailo Obrenović, the ablest Balkan ruler of his generation, negotiates what armies could not take: in 1867 the Ottoman garrisons evacuate Belgrade and the fortress towns, and Serbia becomes de facto independent a decade before Berlin ratifies it. Mihailo\'s larger design — a Balkan alliance of Serbia, Greece, Romania, and Montenegro to partition Ottoman Europe — dies with his assassination in 1868. The pattern recurs: Balkan states can combine against the Porte, but their overlapping maps of Macedonia and Albania make every alliance a negotiation over spoils not yet won. Romania watches Belgrade the way Belgrade watches Bucharest: proof that vassalage can be negotiated away in stages.`,
  choices: [
    C('Negotiate the evacuation; propose a Balkan alliance', 'Garrisons out, and a league against the Porte.', (s, n) => { P(s, n, 25); addRel(s, n, 'GRE', 15); addRel(s, n, 'ROM', 15); addRel(s, n, 'WAL', 15); addRel(s, n, 'MNE', 15); return 'The Turkish flag comes down over Belgrade fortress. Mihailo\'s envoys ride to Athens, Bucharest, and Cetinje with a map and a proposal.'; }),
    C('Take the fortresses; avoid entanglements', 'Independence in fact, caution in policy.', (s, n) => { P(s, n, 15); addRel(s, n, 'OTT', 5); return 'Serbia is master in its own house. The Balkan alliance remains a memorandum.'; }),
  ] }),
E({ id: 'pru_franco_prussian_1870', category: 'great_power', nation: 'PRU', major: true,
  title: '1870: The Franco-Prussian War',
  trigger: s => alive(s, 'PRU') && !alive(s, 'GER') && yearBetween(s, 1869, 1873) && alive(s, 'FRA'),
  text: () => `The Hohenzollern candidacy for the Spanish throne — a cousin of Carol of Romania, which is why Bucharest holds its breath — gives Bismarck his edited Ems Dispatch and France its declaration of war. Moltke\'s mobilization, railways, and Krupp artillery destroy the French armies at Sedan, where Napoleon III is captured, and besiege Paris. The southern German states, bound by defensive treaties and nationalist enthusiasm, march with Prussia; unification is achieved in the act of fighting France. The price is set in the Hall of Mirrors at Versailles: a German Empire proclaimed on French soil, Alsace-Lorraine annexed against Bismarck\'s own better judgment about permanent French enmity. Europe\'s centre of gravity moves to Berlin, and every small state\'s alliance arithmetic — Romania\'s included — is recalculated around it.`,
  choices: [
    C('War with France; unite Germany in arms', 'Sedan, Paris, and an empire proclaimed at Versailles.', (s, n) => { declareWarSafe(s, n, 'FRA', 'humiliate'); mobilizeSafe(s, n); P(s, n, 50); addModifier(s, n, 'victory_1870', 'Victory over France', 6 * 365, { militaryMorale: 0.06 }); return 'The French armies are encircled at Sedan and Metz. The southern states discover, mid-campaign, that they are Germans.'; }),
    C('Decline the quarrel; keep the Confederation', 'No war, no empire, no Alsace-Lorraine grievance.', (s, n) => { P(s, n, 5); addRel(s, n, 'FRA', 10); return 'Bismarck pockets the dispatch. Germany remains a confederation with an army, and France remains the continent\'s arbiter a while longer.'; }),
  ] }),
E({ id: 'ger_empire_proclaimed', category: 'great_power', nation: 'PRU', major: true,
  once: false, cooldownYears: 7,
  title: '1871: The German Empire',
  trigger: s => alive(s, 'PRU') && !alive(s, 'GER') && yearBetween(s, 1870, 1885) &&
    (year(s) >= 1871 || getFlag(s, 'south_joined') || atWarWith(s, 'PRU', 'FRA') || (s.firedEvents || []).some(id => String(id).startsWith('pru_franco_prussian')) || (N(s, 'PRU').prestige || 0) >= 60),
  text: () => `On 18 January 1871, in the Hall of Mirrors, Wilhelm I is proclaimed German Emperor — a title carefully chosen ("Emperor of Germany" was refused as implying sovereignty over the princes; he is "German Emperor," first among federal sovereigns). The Empire that results is a federation of kingdoms and free cities under Prussian hegemony: universal male suffrage for the Reichstag, an authoritarian chancellor responsible to the Kaiser, the world\'s best general staff, and within a generation its largest industrial economy. Bismarck\'s foreign policy thereafter is conservative — satiate Germany, isolate France, keep Austria and Russia from war — and it holds until his dismissal in 1890. For Romania, a Hohenzollern king and a German Empire mean the 1883 alliance; for Europe, it means the alliance system whose failure in 1914 no one yet imagines.`,
  choices: [
    C('Proclaim the Empire at Versailles', 'Prussia and the southern states become Germany.', (s, n) => {
      const ok = formNationSafe(s, ['PRU','BAV','WUR','HAN','SAX'].filter(id => alive(s, id) && id !== s.player), 'GER');
      const r = alive(s, 'GER') ? 'GER' : n;
      P(s, r, 80); LOY(s, r, 0.06); addRel(s, r, 'FRA', -40); addRel(s, r, 'AUS', 15);
      addModifier(s, r, 'german_empire', 'German Empire', 15 * 365, { production: 0.05, militaryMorale: 0.05 });
      return ok ? 'The Empire is proclaimed. Bismarck, in cuirassier uniform, has made Germany; the rest of his career is spent preventing Europe from unmaking it.' : 'The proclamation falters in this timeline; Prussia remains the core of a Germany still to be formalized.';
    }),
    C('Remain the North German Confederation', 'Unity postponed; the south keeps its kings and options.', (s, n) => { P(s, n, 10); addRel(s, n, 'FRA', 5); return 'Berlin declines the imperial crown. German nationalists regard the map as unfinished business.'; }),
  ] }),
E({ id: 'ita_rome_1870', category: 'great_power', nation: 'ITA', major: true,
  title: '1870: Rome — The Breach of Porta Pia',
  trigger: s => alive(s, 'ITA') && alive(s, 'PAP') && yearBetween(s, 1869, 1882),
  text: () => `France\'s garrison has protected the Pope\'s temporal power for twenty years; in 1870, with French armies collapsing before Prussia, it sails home. Italian troops breach the Aurelian Walls at Porta Pia on 20 September and Rome becomes Italy\'s capital. Pius IX declares himself a prisoner in the Vatican and forbids Catholics to vote in Italian elections — the "Roman Question" that poisons church-state relations until the Lateran Treaty of 1929. Unification is territorially complete except for the "unredeemed" Trento and Trieste under Austria, the irredenta that will pull Italy into the First World War on the Entente side. Note the mechanism, familiar from Bucharest: a great-power war elsewhere removes the guarantor, and the national state walks through the open door.`,
  choices: [
    C('Take Rome; make it the capital', 'Porta Pia, a plebiscite, and the Roman Question.', (s, n) => {
      formNationSafe(s, ['PAP'], 'ITA'); P(s, n, 40); igShift(s, n, 'clergy', -15);
      addRel(s, n, 'FRA', -10); LOY(s, n, 0.04);
      return 'Rome is Italy\'s capital and the Pope its self-declared prisoner. The Risorgimento is complete enough to argue about.';
    }),
    C('Leave the Pope his city', 'A confederal Italy with a papal Rome.', (s, n) => { addRel(s, n, 'PAP', 20); P(s, n, -5); RAD(s, n, 0.04); return 'Italian troops halt at the walls. Nationalists regard the capital question as a debt unpaid.'; }),
  ] }),
E({ id: 'meiji_news', category: 'great_power', nation: 'any', perNation: true,
  title: '1868: News of Meiji — Japan Modernizes',
  trigger: (s, n) => GP.includes(n) && alive(s, n) && yearBetween(s, 1868, 1874),
  text: () => `Dispatches from the far side of the world report a revolution of a new type: Japan\'s Meiji government abolishes the feudal domains, conscripts a national army, sends missions to study every European institution, and hires foreign experts to build arsenals, railways, and a constitution — modernization as a deliberate state project to avoid China\'s fate. The example is quoted in every reform debate from Istanbul to Bucharest: if an Asian island state can import the century wholesale, what excuse has a European principality? It also creates, within a generation, a Pacific great power whose victory over Russia in 1905 will announce that the European monopoly on modern war is over.`,
  choices: [
    C('Study the Japanese model', 'Missions, experts, and institutional borrowing.', (s, n) => { T(s, n, -30); addModifier(s, n, 'meiji_lessons', 'Meiji lessons', 8 * 365, { production: 0.02, militaryMorale: 0.02 }); return 'Your officers tour Yokosuka arsenal and your economists translate Japanese budgets. The lesson is uncomfortable and useful.'; }),
    C('Dismiss it as Asiatic imitation', 'Europe has nothing to learn from Japan.', (s, n) => { P(s, n, -3); return 'The reports are filed under curiosities. In 1905 the file will be reopened in a hurry.'; }),
  ] }),
E({ id: 'bulgarian_emergence_1878', category: 'great_power', nation: 'OTT', major: true,
  title: '1877-78: Bulgaria Emerges; the Balkans Rearranged',
  trigger: s => alive(s, 'OTT') && yearBetween(s, 1877, 1886) &&
    (atWarWith(s, 'OTT', 'RUS') || year(s) >= 1879),
  text: () => `The Russo-Turkish war and the Berlin Congress between them dismantle Ottoman Europe\'s northern tier: Serbia, Montenegro, and Romania are recognized independent; a Bulgarian principality is created north of the Balkan range, with Eastern Rumelia autonomous to its south — San Stefano\'s Greater Bulgaria cut down by Bismarck\'s congress to a size Austria and Britain can tolerate. Bosnia passes to Austro-Hungarian occupation. The Porte retains Macedonia, Albania, Thrace, and Constantinople, but the logic is set: each Balkan nation-state now claims the remaining Ottoman provinces as its unredeemed territory, and Macedonia, claimed by all, becomes the peninsula\'s cockpit. The Eastern Question is no longer whether the Ottoman Empire leaves Europe, but who inherits, and at whose expense.`,
  choices: [
    C('Accept the Berlin settlement', 'Bulgaria autonomous, Serbia and Romania independent, Bosnia occupied.', (s, n) => {
      // BUL is a formable: absent from state.nations until created here.
      let bul = formNationSafe(s, [], 'BUL') && alive(s, 'BUL');
      if (bul) for (const p of ['sofia', 'plovdiv', 'varna', 'ruse', 'plevna', 'vidin', 'silistra'])
        if (ownerOf(s, p) === 'OTT') transferProvince(s, p, 'BUL');
      if (!bul) { // No Bulgaria in data: Balkan neighbours gain at Ottoman expense instead.
        for (const [p, to] of [['skopje', 'SRB'], ['salonica', 'GRE'], ['ioannina', 'GRE'], ['podgorica', 'MNE']])
          if (ownerOf(s, p) === 'OTT' && alive(s, to)) transferProvince(s, p, to);
        addModifier(s, n, 'balkan_autonomies', 'Balkan autonomies conceded', 10 * 365, { radicals: 0.02, taxEfficiency: -0.03 });
      }
      P(s, n, -20); addRel(s, n, 'RUS', -10);
      return bul ? 'A Bulgarian prince will reign in Sofia under Ottoman suzerainty in name only. The map of the Balkans has acquired its most dissatisfied state.' : 'Autonomies and cessions shrink Ottoman Europe. Every neighbour leaves Berlin with a claim on what remains.';
    }),
    C('Defy the congress; hold the Balkans by force', 'No Bulgaria, no cessions: the empire fights on.', (s, n) => { WE(s, n, 0.08); RAD(s, n, 0.05); addRel(s, n, 'RUS', -30); addRel(s, n, 'GBR', -15); return 'The Porte refuses the settlement and keeps its garrisons. Europe, having just imposed peace, contemplates imposing it again at higher cost.'; }),
  ] }),
E({ id: 'berlin_conference_scramble', category: 'great_power', nation: 'any', perNation: true,
  title: '1884-85: The Berlin Conference and the Scramble for Africa',
  trigger: (s, n) => ['GBR', 'FRA', 'GER', 'PRU', 'ITA', 'SPA', 'POR', 'BEL'].includes(n) && alive(s, n) && yearBetween(s, 1884, 1888),
  text: () => `Bismarck hosts the powers to regulate the partition of Africa: effective occupation, free trade in the Congo basin, notification of annexations — rules for a scramble already under way, in which European states claim a continent in twenty years with Maxim guns, quinine, and treaties signed by chiefs who cannot read them. Off this map, but its pressures reach it: colonial rivalry poisons Anglo-French and Franco-German relations, colonial lobbies demand navies, and the prestige economy of empire makes Balkan questions harder to settle because no cabinet can afford to look weak anywhere. For states without colonies — Romania above all — the scramble is a spectator sport that raises the price of every European crisis.`,
  choices: [
    C('Claim a share of Africa', 'Colonies as prestige, markets, and strategic depth.', (s, n) => { T(s, n, -100); P(s, n, 25); INF(s, n, 6); for (const p of ['lagos', 'dar_es_salaam', 'zanzibar', 'libreville', 'abidjan', 'mogadishu']) { if (s.provinces && s.provinces[p] && ownerOf(s, p) === 'UNC') { colonizeSafe(s, n, p); break; } } addModifier(s, n, 'colonial_empire', 'Colonial empire', 12 * 365, { production: 0.03 }); return 'Flags rise over coasts your merchants barely know. The colonial lobby demands a navy to defend them, and gets one.'; }),
    C('Stay continental', 'No colonies; spend on the army and industry at home.', (s, n) => { addModifier(s, n, 'continental_focus', 'Continental focus', 8 * 365, { militaryMorale: 0.03 }); return 'You leave Africa to the others. Nationalist newspapers call it abdication; the general staff calls it concentration.'; }),
  ] }),
E({ id: 'spa_american_war_1898', category: 'great_power', nation: 'SPA', major: true,
  title: '1898: The Spanish-American War — Empire Lost',
  trigger: s => alive(s, 'SPA') && yearBetween(s, 1898, 1900),
  text: () => `Spain\'s American empire ends in a summer: Dewey destroys the Pacific squadron at Manila, the Atlantic squadron is annihilated off Santiago, and the Treaty of Paris cedes Cuba, Puerto Rico, and the Philippines to the United States. The "Disaster of 1898" detonates in Spanish culture — the Generation of \'98 writers ask what Spain is, if not an empire — and accelerates Catalan and Basque nationalism, army reform debates, and a turn toward Morocco as compensation. For Europe the lesson is that a new great power has arrived across the Atlantic with a navy and an appetite; for every declining empire on this map, Spain is a preview.`,
  choices: [
    C('Accept the loss; regenerate at home', 'Schools, budgets, and a smaller, honest state.', (s, n) => { P(s, n, -25); RAD(s, n, 0.04); addModifier(s, n, 'regeneration', 'Regeneration', 10 * 365, { taxEfficiency: 0.03, radicals: -0.02 }); return 'Spain buries its empire and argues about its soul. The argument, unlike the empire, proves durable.'; }),
    C('Compensate in Morocco', 'A new African empire to replace the American one.', (s, n) => { T(s, n, -80); P(s, n, 5); addRel(s, n, 'FRA', -10); addModifier(s, n, 'morocco_venture', 'Moroccan venture', 10 * 365, { militaryMorale: 0.02, radicals: 0.02 }); return 'Troops land in northern Morocco. The army regains a mission; the treasury regains a haemorrhage.'; }),
  ] }),
E({ id: 'gbr_boer_war', category: 'great_power', nation: 'GBR', major: true,
  title: '1899-1902: The Boer War',
  trigger: s => alive(s, 'GBR') && yearBetween(s, 1899, 1900),
  text: () => `Britain fights the Boer republics for South Africa\'s gold and imperial supremacy, and nearly loses the opening: Black Week, besieged Ladysmith and Mafeking, a guerrilla war answered with farm-burning and concentration camps whose mortality scandalizes Europe. Victory costs 22,000 British dead and £200 million, and teaches the army reforms (Haldane\'s) and the cabinet a larger lesson: splendid isolation is a luxury. Within a few years Britain settles with France (Entente Cordiale, 1904) and Russia (1907), aligning against Germany. The road from the veldt to the Marne runs through those agreements — and through the alliance arithmetic that will decide Romania\'s 1916.`,
  choices: [
    C('Fight to annexation', 'The republics become colonies; the bill is enormous.', (s, n) => { T(s, n, -300); WE(s, n, 0.06); P(s, n, 5); addModifier(s, n, 'boer_war', 'Boer War', 5 * 365, { militaryMorale: 0.03, radicals: 0.02 }); return 'The Boer republics surrender and are annexed. Europe notes both the victory and how long it took.'; }),
    C('Negotiate Boer autonomy', 'Suzerainty without annexation; gold without guerrillas.', (s, n) => { T(s, n, -80); P(s, n, -10); return 'The republics keep their flags under British supremacy. Imperialists call it surrender; the Treasury calls it arithmetic.'; }),
  ] }),
E({ id: 'boxer_rebellion_news', category: 'great_power', nation: 'any', perNation: true,
  title: '1900: The Boxer Rebellion and the Eight-Nation Alliance',
  trigger: (s, n) => GP.includes(n) && alive(s, n) && yearBetween(s, 1899, 1900),
  text: () => `In China, the Boxer movement besieges the Beijing legations; eight powers — Britain, France, Germany, Russia, Japan, America, Italy, Austria-Hungary — relieve them in the last great concert of the old European order, and impose an indemnity that cripples Qing finances. Wilhelm II\'s "Hun speech" to the German contingent announces a new style of imperial brutality. Within a decade the concert is two armed camps. The episode\'s Balkan relevance is indirect but real: Russia\'s Manchurian adventure, fed by the indemnity politics, leads to war with Japan, defeat, and the 1905 revolution — after which St. Petersburg turns back to the Balkans, where 1908 and 1912 await.`,
  choices: [
    C('Send a contingent to Beijing', 'Prestige, indemnity share, and a seat at the carve-up.', (s, n) => { T(s, n, 60); P(s, n, 15); INF(s, n, 4); return 'Your flag flies over a sector of Beijing. The indemnity arrives in instalments; the resentment is paid in full at once.'; }),
    C('Stay out of the China expedition', 'No troops, no indemnity, no complicity.', (s, n) => { P(s, n, -5); return 'You watch the concert from the audience. It is the last performance of its kind.'; }),
  ] }),
// ---- Late-game depth (1886-1900), round 2 wave B: crises and statecraft
// of the century's last decade that the earlier chains only mention.
E({ id: 'fashoda_1898', category: 'great_power', nation: 'any', perNation: true, major: true,
  title: '1898: Fashoda — Two Flags on the Nile',
  trigger: (s, n) => ['FRA', 'GBR'].includes(n) && alive(s, n) && alive(s, 'FRA') && alive(s, 'GBR') && yearBetween(s, 1898, 1900),
  text: () => `Major Marchand has marched from the Congo to the Upper Nile and planted the tricolour at Fashoda; Kitchener, fresh from Omdurman, arrives by gunboat and plants the Union Jack beside it. Two expeditions share a swamp and a standoff while London and Paris mobilize fleets over a fort neither public could find on a map a month earlier. France, isolated and mid-Dreyfus-crisis, cannot fight Britain for the Sudan; Delcassé backs down in November, and the humiliation teaches Paris the lesson Bismarck always feared it would learn: settle with Britain, and face Germany with friends. Fashoda is the last Anglo-French colonial crisis because it nearly became a war - the Entente Cordiale of 1904 is its child.`,
  choices: [
    C('Back down; settle the colonial quarrel', 'The Nile is not worth a European war.', (s, n) => { P(s, n, -12); addRel(s, n, n === 'FRA' ? 'GBR' : 'FRA', 25); addModifier(s, n, 'fashoda_settlement', 'Colonial settlement with ' + (n === 'FRA' ? 'Britain' : 'France'), 10 * 365, { trade: 0.03 }); return 'The flag comes down and the diplomats take over. Within six years the two empires are signing the Entente Cordiale.'; }),
    C('Stand firm; let the fleets decide', 'Prestige is indivisible, even in a swamp.', (s, n) => { P(s, n, 10); WE(s, n, 0.04); addRel(s, n, n === 'FRA' ? 'GBR' : 'FRA', -45); addModifier(s, n, 'fashoda_crisis', 'Fashoda crisis', 4 * 365, { militaryMorale: 0.03, radicals: 0.02 }); return 'Squadrons concentrate and newspapers demand war. The crisis passes, but Anglo-French reconciliation is postponed a generation.'; }),
  ] }),
E({ id: 'usa_splendid_little_war_1898', category: 'americas', nation: 'USA', major: true,
  title: '1898: A Splendid Little War',
  trigger: s => alive(s, 'USA') && yearBetween(s, 1898, 1900),
  text: () => `The battleship Maine explodes in Havana harbour, yellow journalism supplies the culprit, and Congress supplies the war. Dewey annihilates Spain's Pacific squadron at Manila Bay before breakfast; Roosevelt's Rough Riders charge up Kettle Hill into American mythology; the Treaty of Paris hands the United States Puerto Rico, Guam, and the Philippines - an overseas empire acquired almost by accident, then defended in a brutal three-year counterinsurgency against Filipino independence fighters who had expected liberation, not a new flag. The republic that defined itself against empire now debates, in Senate and pulpit, whether it has become one. The navy that won in a summer will demand a canal across Panama and a fleet of battleships to match.`,
  choices: [
    C('Keep the Philippines; become a Pacific power', 'Empire, with coaling stations and a canal to dig.', (s, n) => { P(s, n, 30); INF(s, n, 6); T(s, n, -120); addModifier(s, n, 'pacific_empire', 'Pacific empire', 12 * 365, { trade: 0.04, militaryMorale: 0.03 }); return 'Manila, Guam and Puerto Rico fly the Stars and Stripes. Anti-imperialists lose the vote and win the argument posterity remembers.'; }),
    C('Liberate Cuba and the Philippines alike', 'A war for independence, not annexation.', (s, n) => { P(s, n, 18); addRel(s, n, 'GBR', 10); RAD(s, n, -0.02); return 'American troops sail home behind two new republics. The navy lobby notes, correctly, that coaling stations would have been useful.'; }),
  ] }),
E({ id: 'fra_dreyfus_affair', category: 'great_power', nation: 'FRA', major: true,
  title: '1894-99: The Dreyfus Affair',
  trigger: s => alive(s, 'FRA') && yearBetween(s, 1894, 1899),
  text: () => `Captain Alfred Dreyfus, a Jewish artillery officer, is convicted of treason on forged evidence and shipped to Devil's Island; when the real traitor, Esterhazy, is identified, the army staff covers up rather than confess error. Émile Zola's "J'accuse...!" in January 1898 splits France into two armed camps of print: Dreyfusards for the Republic of rights, anti-Dreyfusards for army, church and nation against the supposed syndicate. The affair is a stress test of whether the Third Republic's institutions - courts, press, parliament - can overrule its own general staff. They can, barely: a retrial, a pardon, eventual rehabilitation, and a generation of officers taught that the Republic, not the army, is sovereign. The Catholic-nationalist right, discredited, watches the separation of church and state follow in 1905.`,
  choices: [
    C('Let justice run: retrial and rehabilitation', 'The Republic is stronger than its general staff.', (s, n) => { P(s, n, 15); RAD(s, n, -0.03); igShift(s, n, 'intelligentsia', 12); igShift(s, n, 'military', -8); addModifier(s, n, 'dreyfus_resolution', 'Republican legality vindicated', 10 * 365, { radicals: -0.02 }); return 'Dreyfus is pardoned, then cleared. Zola is buried in the Panthéon; the army learns civilian supremacy the hard way.'; }),
    C('Protect the army; the verdict stands', 'Honour of the flag above one officer.', (s, n) => { P(s, n, -15); RAD(s, n, 0.05); igShift(s, n, 'military', 10); igShift(s, n, 'intelligentsia', -12); addModifier(s, n, 'dreyfus_wound', 'The Dreyfus wound', 10 * 365, { radicals: 0.03 }); return 'Devil\'s Island keeps its prisoner and France keeps its wound. Every future crisis will reopen it.'; }),
  ] }),
E({ id: 'rus_witte_industrialization', category: 'great_power', nation: 'RUS', major: true,
  title: '1892-99: Witte\'s System — Industry by Decree',
  trigger: s => alive(s, 'RUS') && yearBetween(s, 1892, 1899),
  text: () => `Sergei Witte, finance minister from 1892, sets out to industrialize an autocracy without liberalizing it: protective tariffs, the gold standard in 1897 to lure French capital, state orders for rails and steel, the Trans-Siberian Railway crawling toward Vladivostok, and a vodka monopoly to fund it all. Growth rates rival Germany's; so do the dislocations. Peasants pay for industry through taxes and dear manufactures, a factory proletariat concentrates in St. Petersburg and the Donbass, and the regime that sponsors modernization arrests the modernizers. Witte's wager - that economic power can be had without political change - is the central gamble of late imperial Russia, and 1905 will present the bill.`,
  choices: [
    C('Full Witte system: gold, tariffs, Trans-Siberian', 'Industry first; politics can wait.', (s, n) => { T(s, n, -200); P(s, n, 20); addRel(s, n, 'FRA', 15); addModifier(s, n, 'witte_system', 'Witte industrialization', 12 * 365, { production: 0.06, radicals: 0.02 }); return 'French loans pour in, blast furnaces multiply, and the Siberian rails advance a verst a day. So does the factory inspectorate\'s file of strikes.'; }),
    C('Slow down; protect the peasant commune', 'Stability over smokestacks.', (s, n) => { RAD(s, n, -0.03); addModifier(s, n, 'agrarian_caution', 'Agrarian caution', 8 * 365, { production: -0.02 }); return 'The treasury breathes easier and the villages stay quiet. German steel output pulls away, and the general staff notices.'; }),
  ] }),
E({ id: 'ger_naval_laws_1898', category: 'great_power', nation: 'GER', major: true,
  title: '1898: Weltpolitik and the Naval Laws',
  trigger: s => alive(s, 'GER') && yearBetween(s, 1897, 1900),
  text: () => `Bismarck is gone, the Reinsurance Treaty with Russia has lapsed, and Wilhelm II demands Germany's "place in the sun." Admiral Tirpitz sells the Reichstag a Naval Law in 1898 - and a doubled one in 1900 - for a battle fleet that can only be aimed at one opponent: Britain, whose two-power standard now has a named challenger building hulls twenty minutes from the North Sea. Tirpitz's "risk theory" holds that Britain will conciliate rather than fight a fleet strong enough to wound it. Instead Britain settles with France and Russia, and the fleet built to win respect manufactures the encirclement it was meant to break. It is the century's most expensive lesson in how prestige weapons create the coalition they deter.`,
  choices: [
    C('Pass the Naval Laws; build the risk fleet', 'A place in the sun, at dreadnought prices.', (s, n) => { T(s, n, -250); P(s, n, 25); addRel(s, n, 'GBR', -35); addModifier(s, n, 'naval_race', 'Naval race with Britain', 12 * 365, { militaryMorale: 0.04 }); return 'Keels are laid at Kiel and Wilhelmshaven. In London, the Admiralty quietly reclassifies Germany as the probable enemy.'; }),
    C('Army first; keep Britain neutral', 'Bismarck\'s satiated Germany, maintained.', (s, n) => { P(s, n, 5); addRel(s, n, 'GBR', 15); addModifier(s, n, 'continental_primacy', 'Continental primacy', 10 * 365, { militaryMorale: 0.03 }); return 'The Reichstag funds corps instead of hulls. London, unthreatened, keeps its quarrels with France and Russia.'; }),
  ] }),
E({ id: 'jpn_triple_intervention', category: 'asia', nation: 'JPN', major: true,
  title: '1895: The Triple Intervention',
  trigger: s => alive(s, 'JPN') && yearBetween(s, 1895, 1898) && (fired(s, 'sino_japanese_war:JPN') || fired(s, 'sino_japanese_war') || year(s) >= 1896),
  text: () => `Victory over Qing China brings Japan Taiwan and the Liaodong Peninsula - for six days. Russia, Germany and France then "advise" Tokyo to return Liaodong, with fleets to underline the advice, and Japan, its treasury empty and its army exhausted, obeys. The humiliation is seared into a generation: the powers that preach international law practise it as a cartel. Tokyo's answer is methodical - a ten-year military expansion funded by the Chinese indemnity, an alliance sought with Britain (signed 1902), and a fixed intention to settle accounts with Russia in Manchuria and Korea. Every Japanese schoolchild learns the phrase "Triple Intervention" the way Romanian ones learn the Memorandum trial: as proof that right without power is a petition.`,
  choices: [
    C('Swallow it; rearm for the rematch', 'Liaodong returned, lesson learned.', (s, n) => { P(s, n, -10); RAD(s, n, 0.03); addRel(s, n, 'RUS', -30); addRel(s, n, 'GBR', 15); addModifier(s, n, 'triple_intervention_lesson', 'Lesson of the Triple Intervention', 12 * 365, { militaryMorale: 0.05, production: 0.03 }); return 'The indemnity becomes battleships and divisions. In St. Petersburg they lease Port Arthur and call it prudence.'; }),
    C('Defy the three powers', 'Hold Liaodong and dare them to take it.', (s, n) => { P(s, n, 15); WE(s, n, 0.05); addRel(s, n, 'RUS', -50); addRel(s, n, 'GER', -30); addRel(s, n, 'FRA', -30); return 'Tokyo refuses and the cartel must choose between war and embarrassment. Europe discovers Japan will not be advised twice.'; }),
  ] }),
E({ id: 'aus_badeni_crisis_1897', category: 'great_power', nation: 'AUS', major: true,
  title: '1897: The Badeni Crisis — Language as Dynamite',
  trigger: s => alive(s, 'AUS') && yearBetween(s, 1897, 1900),
  text: () => `Count Badeni, minister-president of Cisleithania, decrees that officials in Bohemia must work in both German and Czech - a modest reform that detonates the empire's nationality politics. German deputies filibuster the Reichsrat with whistles and inkpots, Viennese students riot, Czech crowds answer in Prague, and Badeni falls within the year. The monarchy that governs eleven nationalities discovers it cannot change the language of a tax form without a constitutional crisis. Parliamentary government in the Austrian half effectively dies here; emperors will rule by emergency decree while national parties perfect obstruction. Franz Joseph's empire still functions - trains run, budgets pass by paragraph 14 - but it has stopped being able to reform itself, which in this century is the same as a death sentence postponed.`,
  choices: [
    C('Impose the language ordinances', 'Czech equality in Bohemia, whatever Vienna says.', (s, n) => { RAD(s, n, 0.04); igShift(s, n, 'intelligentsia', 8); addModifier(s, n, 'badeni_ordinances', 'Badeni language ordinances', 8 * 365, { radicals: 0.02, taxEfficiency: 0.02 }); return 'Bilingual officials take their posts under police guard. Prague celebrates; German Bohemia begins looking to Berlin.'; }),
    C('Withdraw them; govern by decree', 'Order first, reform never.', (s, n) => { RAD(s, n, -0.02); P(s, n, -10); addModifier(s, n, 'paragraph_14', 'Rule by emergency decree', 10 * 365, { radicals: 0.02 }); return 'Badeni resigns and the ordinances die with him. The Reichsrat becomes theatre; the bureaucracy becomes the state.'; }),
  ] }),
E({ id: 'rom_constitutional_era', category: 'romania', nation: 'any', major: true,
  title: '1888-1900: The Constitutional Era — Rotation and Oil',
  trigger: (s, n) => n === romanianState(s) && yearBetween(s, 1888, 1900)
    && !(N(s, n) && N(s, n).suzerain) && owns(s, n, 'bucharest'),
  text: () => `Carol's Romania settles into its mature rhythm: National Liberals under the Brătianu dynasty and Conservatives under Catargiu and Carp rotate in office by royal appointment first and elections after - the rotativă, in which the king chooses a government and the government manufactures its majority through the census colleges. The 1884 constitutional revision widened the franchise without breaking the system. Beneath the rotation, the state builds: the 1887 tariff shelters infant industry, railways bind the grain ports to the interior, Constanța rises as a Black Sea harbour, and Prahova oil begins its climb from lamp fuel to strategic substance. The unbuilt thing is the village: peasant land hunger, usury and the great estates wait beneath the constitutional façade, and 1907 is already legible to anyone who rides through a Moldavian village in spring.`,
  choices: [
    C('Protectionist industry: tariffs, railways, oil', 'Build a national economy behind the 1887 tariff.', (s, n) => { T(s, n, -100); P(s, n, 15); igShift(s, n, 'industrialists', 10); addModifier(s, n, 'constitutional_industry', 'Constitutional-era industrial promotion', 12 * 365, { production: 0.05 }); return 'Textile mills and refineries rise behind the tariff wall. Boyar exporters curse dear manufactures and sell grain anyway.'; }),
    C('Agrarian free trade; land reform first', 'Feed Europe, and quiet the villages before they march.', (s, n) => { RAD(s, n, -0.04); igShift(s, n, 'rural_folk', 10); igShift(s, n, 'landowners', -8); addModifier(s, n, 'village_settlement', 'Village settlement', 10 * 365, { radicals: -0.03, production: 0.02 }); return 'Credit banks and land purchases reach the villages a generation early. The estates shrink; so does the crowd available for a 1907.'; }),
  ] }),
E({ id: 'rus_japanese_war_1904', sandboxOnly: true, category: 'great_power', nation: 'RUS', major: true,
  title: '1904-05: War with Japan — Tsushima',
  trigger: s => alive(s, 'RUS') && yearBetween(s, 1904, 1907),
  text: () => `Russia\'s Manchurian and Korean ambitions collide with Japan\'s; Tokyo attacks Port Arthur without declaring war, besieges it, wins at Mukden, and annihilates the Baltic Fleet — sailed halfway around the world — at Tsushima. It is the first modern defeat of a European great power by an Asian state, and it detonates at home: Bloody Sunday, the 1905 Revolution, a Duma conceded and then tamed. Strategically, defeat turns Russia back toward Europe and the Balkans, where its rivalry with Austria-Hungary over Serbia and the Straits becomes the alliance system\'s most dangerous friction. Romania, between Russia and Austria, reads Tsushima as both reassurance and warning: the protector of 1877 can be beaten; the neighbour of 1916 will be desperate to recover prestige somewhere.`,
  choices: [
    C('Fight for Manchuria', 'Port Arthur, Mukden, and the Baltic Fleet\'s long voyage.', (s, n) => { T(s, n, -250); WE(s, n, 0.1); RAD(s, n, 0.08); P(s, n, -30); addModifier(s, n, 'tsushima_shock', 'Shock of Tsushima', 6 * 365, { radicals: 0.04, militaryMorale: -0.03 }); return 'Tsushima destroys the fleet and the regime\'s prestige in an afternoon. The Duma is conceded within the year.'; }),
    C('Settle with Japan early', 'Korea conceded; Manchuria shared; no revolution.', (s, n) => { P(s, n, -10); addRel(s, n, 'GBR', 5); return 'A humiliating peace preserves the fleet and the throne\'s authority. The Balkans, not Manchuria, become Russia\'s arena.'; }),
  ] }),
E({ id: 'ott_young_turks_1908', sandboxOnly: true, category: 'great_power', nation: 'OTT', major: true,
  title: '1908: The Young Turk Revolution',
  trigger: s => alive(s, 'OTT') && yearBetween(s, 1908, 1911),
  text: () => `Army officers of the Committee of Union and Progress march from Salonika and force Abdülhamid II to restore the constitution suspended since 1878. For a season, Ottomanism blooms: Muslims, Christians, and Jews embrace in the streets as equal citizens of a constitutional empire. Then the bills arrive — Bulgaria declares full independence, Austria-Hungary annexes Bosnia, Crete unites with Greece, Italy takes Libya in 1911 — and the CUP radicalizes toward Turkish nationalism and centralization, alienating Arabs, Albanians, and Balkan Christians alike. The Young Turks are the last Ottoman modernizers, and their tragedy is the Tanzimat\'s: reform from above, in an empire whose nationalities no longer believe the centre can reform fast enough to deserve them.`,
  choices: [
    C('Constitutional Ottomanism', 'Equal citizenship; hold the empire by consent.', (s, n) => { RAD(s, n, -0.05); P(s, n, 15); addModifier(s, n, 'young_turks', 'Young Turk constitution', 8 * 365, { radicals: -0.03, taxEfficiency: 0.03 }); return 'Elections, a parliament, and fraternity in Salonika. The provinces wait to see if Constantinople means it.'; }),
    C('Turkish nationalist centralization', 'The empire survives as a Turkish state or not at all.', (s, n) => { RAD(s, n, 0.05); addModifier(s, n, 'cup_centralization', 'CUP centralization', 8 * 365, { militaryMorale: 0.04, radicals: 0.03 }); return 'Turkish becomes the language of command and promotion. Arab and Albanian deputies draw the obvious conclusion.'; }),
  ] }),
E({ id: 'aus_bosnian_annexation_1908', sandboxOnly: true, category: 'great_power', nation: 'AUS', major: true,
  title: '1908: The Bosnian Annexation Crisis',
  trigger: s => alive(s, 'AUS') && yearBetween(s, 1908, 1911),
  text: () => `Austria-Hungary, occupying Bosnia-Herzegovina since 1878, annexes it outright in October 1908 — timed to the Young Turk revolution, agreed in principle with Russia\'s Izvolsky at Buchlau, then sprung before Russia can collect its price (Straits revision). Serbia mobilizes in fury, Russia humiliated backs down under German pressure, and the crisis leaves every party rehearsed for 1914: Vienna learns it can act unilaterally, Belgrade learns it needs Russia, St. Petersburg learns it must not back down again. Aehrenthal\'s annexation gains two provinces whose Serb population regards the monarchy as a jailer, and purchases them with the monarchy\'s diplomatic credit. Gavrilo Princip, a Bosnian Serb, is fourteen years old.`,
  choices: [
    C('Annex Bosnia-Herzegovina', 'Sovereignty over the occupied provinces; Serbia enraged.', (s, n) => { P(s, n, 10); INF(s, n, 10); addRel(s, n, 'SRB', -50); addRel(s, n, 'RUS', -35); addRel(s, n, 'GER', 15); return 'The annexation is proclaimed and, after months of crisis, accepted. Belgrade and St. Petersburg keep the receipt.'; }),
    C('Keep the occupation; negotiate with Serbia', 'No annexation; trade concessions instead.', (s, n) => { addRel(s, n, 'SRB', 10); addRel(s, n, 'RUS', 10); P(s, n, -5); return 'Bosnia remains occupied-but-Ottoman in law. The crisis that rehearses 1914 never happens — this time.'; }),
  ] }),
E({ id: 'balkan_wars_1912_ottoman_collapse', sandboxOnly: true, category: 'great_power', nation: 'OTT', major: true,
  title: '1912-13: The Balkan Wars — Ottoman Europe Falls',
  trigger: s => alive(s, 'OTT') && yearBetween(s, 1912, 1916) && (alive(s, 'SRB') || alive(s, 'GRE')),
  text: () => `Serbia, Bulgaria, Greece, and Montenegro combine in the Balkan League and, in eight weeks of 1912, destroy Ottoman power in Europe: Kirk Kilisse, Lüleburgaz, Kumanovo, the Greeks in Salonika, the Serbs in Skopje and Kosovo, the Bulgarians at Adrianople. The empire that took Constantinople in 1453 is pushed to the Çatalca lines before its own capital. The victors then fight each other over Macedonia in 1913, and Turkey recovers Adrianople — but the structural fact stands: Ottoman Europe is gone, and the successor states\' overlapping claims, above all Serbia\'s against Austria-Hungary in Bosnia, are now the continent\'s most likely casus belli. Romania, taking Southern Dobruja in 1913, completes the pattern: every Balkan state has grown at a neighbour\'s expense within living memory.`,
  choices: [
    C('Fight the League; concede Macedonia', 'Hold Thrace and Constantinople; lose the west.', (s, n) => {
      for (const [p, to] of [['salonica', 'GRE'], ['ioannina', 'GRE'], ['skopje', 'SRB'], ['pristina', 'SRB'], ['podgorica', 'MNE'], ['sofia', 'BUL']])
        if (ownerOf(s, p) === 'OTT' && alive(s, to)) transferProvince(s, p, to);
      WE(s, n, 0.1); P(s, n, -30); addModifier(s, n, 'ottoman_europe_lost', 'Ottoman Europe lost', 10 * 365, { radicals: 0.03 });
      return 'Salonika, Skopje, and Kosovo are gone. The empire retrenches behind Çatalca and Adrianople, and the CUP vows regeneration.';
    }),
    C('Buy off Bulgaria; split the League', 'Concessions in Thrace to detach Sofia from Belgrade and Athens.', (s, n) => { T(s, n, -100); P(s, n, -10); return 'Bulgaria is bought and the League cracks before it marches. Ottoman Europe survives another decade on borrowed divisions.'; }),
  ] }),
E({ id: 'july_crisis_1914', sandboxOnly: true, category: 'great_power', nation: 'AUS', major: true,
  title: 'July 1914: Sarajevo and the Ultimatum',
  trigger: s => alive(s, 'AUS') && alive(s, 'SRB') && yearBetween(s, 1914, 1915),
  text: () => `Archduke Franz Ferdinand, heir to the throne and advocate of trialist reform that might have reconciled the South Slavs, is assassinated in Sarajevo on 28 June 1914 by Gavrilo Princip, a Bosnian Serb armed through Serbian nationalist networks. Vienna, backed by Berlin\'s "blank cheque," sends Serbia an ultimatum designed to be rejected — including Austrian officials investigating on Serbian soil — and declares war on 28 July when Belgrade accepts nearly all of it. The alliance system then does what it was built to do: Russia mobilizes for Serbia, Germany declares war on Russia and France, invades Belgium, and Britain enters. Every capital believes it is acting defensively; every general staff\'s timetable punishes hesitation. The monarchy that survived 1848 by dividing its nationalities now gambles its existence on crushing one of them.`,
  choices: [
    C('Ultimatum and war on Serbia', 'The blank cheque cashed; Europe mobilizes.', (s, n) => { declareWarSafe(s, n, 'SRB', 'humiliate'); mobilizeSafe(s, n); addRel(s, n, 'RUS', -50); addRel(s, n, 'GER', 25); return 'Austria-Hungary declares war on Serbia. Within a week the alliance system has converted a Balkan quarrel into a world war.'; }),
    C('Halt in Belgrade; negotiate', 'Occupy the capital as a pledge, then a congress.', (s, n) => { P(s, n, 5); addRel(s, n, 'GBR', 15); addRel(s, n, 'RUS', -10); return 'Grey\'s conference proposal gets its chance. The general staffs rage; Europe, this once, steps back from the timetable.'; }),
  ] }),
E({ id: 'great_war_escalation_1914', sandboxOnly: true, category: 'great_power', nation: 'any', perNation: true, major: true,
  title: '1914: The Great War Engulfs Europe',
  trigger: (s, n) => GP.includes(n) && alive(s, n) && yearBetween(s, 1914, 1916) &&
    (atWarWith(s, 'AUS', 'SRB') || year(s) >= 1915),
  text: (s, n) => `The alliance blocs — Germany and Austria-Hungary against France, Russia, and Britain — convert the Balkan war into a continental one. ${n === 'GER' || n === 'PRU' ? 'Berlin\'s Schlieffen logic demands France be beaten before Russia mobilizes, through Belgium if necessary.' : n === 'RUS' ? 'St. Petersburg cannot abandon Serbia without abandoning its Balkan position and great-power status together.' : n === 'GBR' ? 'London cannot watch France crushed and Belgium annexed without ceasing to be the arbiter of Europe.' : n === 'FRA' ? 'Paris cannot abandon Russia without facing Germany alone next time.' : 'Every capital\'s defensive logic points at the same war.'} Mass conscript armies, industrial artillery, and blockade will consume a generation and four empires. The nineteenth century\'s state-building projects — including Romania\'s — will be settled, one way or another, by this war\'s outcome.`,
  choices: [
    C('Mobilize and honour the alliances', 'War on the opposing bloc.', (s, n) => {
      mobilizeSafe(s, n);
      const central = ['GER', 'PRU', 'AUS', 'OTT'].includes(n);
      const foes = central ? ['FRA', 'RUS', 'GBR'] : ['GER', 'PRU', 'AUS'];
      for (const f of foes) if (alive(s, f)) { declareWarSafe(s, n, f, 'humiliate'); break; }
      WE(s, n, 0.03); LOY(s, n, 0.04);
      return 'Mobilization orders go out by telegraph and railway timetable. The crowds cheer; the staffs know the arithmetic.';
    }),
    C('Armed neutrality', 'Let the blocs bleed; sell to both.', (s, n) => { T(s, n, 120); P(s, n, -10); return 'Neutrality is proclaimed and fortified. Both blocs note the defection and price it into the peace.'; }),
  ] }),
E({ id: 'russian_revolution_1917', sandboxOnly: true, category: 'great_power', nation: 'RUS', major: true,
  title: '1917: Revolution in Russia',
  trigger: s => alive(s, 'RUS') && yearBetween(s, 1917, 1919) && (atWar(s, 'RUS') || (N(s, 'RUS').radicals || 0) > 15 || year(s) >= 1918),
  text: () => `Three years of industrial war break the Tsarist state: bread queues in Petrograd, mutinous garrisons, Nicholas II abdicating in March 1917, a Provisional Government that insists on continuing the war, and in October the Bolsheviks seizing power on "Peace, Land, Bread." The separate peace of Brest-Litovsk (March 1918) amputates Ukraine, the Baltic, Poland, and the Caucasus districts; civil war follows. For Romania the revolution is both catastrophe — the Russian ally vanishes, the front collapses, a humiliating separate peace is forced in May 1918 — and opportunity, as Bessarabia\'s Sfatul Țării votes union while Russia dissolves. Every border state from Finland to the Caucasus now defines itself against the Bolsheviks, and anti-communism becomes a founding legitimacy.`,
  choices: [
    C('The Provisional Government fights on', 'Democracy and the alliance, whatever the cost.', (s, n) => { RAD(s, n, 0.08); WE(s, n, 0.08); addRel(s, n, 'FRA', 15); addRel(s, n, 'GBR', 15); return 'Kerensky keeps Russia in the war and loses the streets. The Bolsheviks count the bread queues and wait.'; }),
    C('Peace and land: the Bolshevik programme', 'Brest-Litovsk, civil war, and a new state.', (s, n) => { RAD(s, n, -0.05); WE(s, n, -0.05); P(s, n, -20); addModifier(s, n, 'bolshevik_revolution', 'Bolshevik revolution', 10 * 365, { radicals: -0.03, production: -0.05 }); return 'The war ends in the east and begins at home. Russia exits Europe\'s war and enters its own.'; }),
  ] }),
];

// ================= GENERIC / DYNAMIC =================
const generic = e => E(Object.assign({ category: 'generic', nation: 'any', perNation: true, once: false, historical: false, maxFires: 4 }, e));
const GENERIC_EVENTS = [
generic({ id: 'harvest_failure', title: 'Harvest Failure', cooldownYears: 8, maxFires: 3,
  trigger: (s, n) => alive(s, n) && year(s) >= 1837 && hashChance(s, n, 'harvest', 0.035),
  text: () => `Drought, hail, or a wet autumn has cut the grain harvest across whole districts. In an economy where most people eat what they grow and the state taxes what they sell, a failed harvest is simultaneously a food crisis, a revenue crisis, and a recruiting crisis: bread prices spike in towns, peasants eat seed corn, and landlords demand dues in kind from empty barns. The politics of hunger are older than any ideology — granaries, export bans, and relief works are the state's oldest tools, and using them late is remembered longer than using them badly.`,
  choices: [
    C('Open granaries; ban grain exports', 'Feed people first; merchants and revenue suffer.', (s, n) => { T(s, n, -70); RAD(s, n, -0.04); return 'State grain reaches the towns and prices ease. Export houses protest; the villages survive to sow again.'; }),
    C('Let prices ration the grain', 'The market allocates; the poor go hungry quietly.', (s, n) => { T(s, n, 40); RAD(s, n, 0.06); return 'Grain flows to whoever pays, including abroad. Bread riots are policed, and remembered.'; }),
  ] }),
generic({ id: 'railway_mania', title: 'Railway Mania', cooldownYears: 6,
  trigger: (s, n) => alive(s, n) && yearBetween(s, 1840, 1890) && hashChance(s, n, 'railway', 0.06),
  text: () => `Promoters crowd the ministry with railway schemes: every provincial town demands its station, every banker a concession, every general a strategic line. Railways are the century's transformative technology — they collapse internal distances, make national markets and national armies possible, and standardize time itself — and also its favourite speculative bubble, as Britain's 1840s mania and Romania's Strousberg affair both show. The state must decide what it is buying: kilometres, or sovereignty over the network that will move its grain and its soldiers.`,
  choices: [
    C('Guarantee railway bonds', 'Fast construction; the state underwrites the risk.', (s, n) => { T(s, n, -90); addModifier(s, n, 'railway_boom', 'Railway boom', 8 * 365, { production: 0.05, taxEfficiency: -0.02 }); return 'Lines radiate from the capital. So, eventually, do the bondholders\' claims.'; }),
    C('Build a state network slowly', 'Fewer lines, publicly owned, strategically chosen.', (s, n) => { T(s, n, -130); addModifier(s, n, 'state_network', 'State railway network', 10 * 365, { production: 0.03, militaryMorale: 0.02 }); return 'The network grows at treasury speed and answers to the general staff. Promoters curse; quartermasters bless.'; }),
  ] }),
generic({ id: 'cholera_outbreak', title: 'Cholera', cooldownYears: 9, maxFires: 3,
  trigger: (s, n) => alive(s, n) && year(s) >= 1836 && hashChance(s, n, 'cholera', 0.032),
  text: () => `Cholera arrives along the trade routes — down the Danube, through the ports, along the new railways — and kills by dehydration in days. The century's medicine argues miasma versus germs while the century's cities, with their shared wells and open sewers, decide the outcome. Epidemics are state-building events in disguise: quarantine cordons, sanitary boards, waterworks, and statistics all advance because cholera frightens elites who ignore peasant mortality. It also frightens armies; more soldiers in this century die of disease than of bullets, a fact every mobilization plan quietly assumes.`,
  choices: [
    C('Quarantines and sanitary boards', 'Cordons, clean water, and burial reform.', (s, n) => { T(s, n, -60); RAD(s, n, -0.02); addModifier(s, n, 'sanitary_reform', 'Sanitary reform', 8 * 365, { popGrowth: 0.02 }); return 'The outbreak burns out behind cordons. The waterworks, once built, keep saving lives no one counts.'; }),
    C('Prayer and denial', 'Processions, closed borders on paper, open graves.', (s, n) => { RAD(s, n, 0.05); igShift(s, n, 'clergy', 6); addModifier(s, n, 'cholera_toll', 'Cholera toll', 2 * 365, { popGrowth: -0.03, production: -0.03 }); return 'The clergy lead processions and the wells stay foul. Mortality does the arguing.'; }),
  ] }),
generic({ id: 'stock_crash', title: 'Stock Market Crash', cooldownYears: 7,
  trigger: (s, n) => alive(s, n) && year(s) >= 1847 && hashChance(s, n, 'crash', 0.05),
  text: () => `A crash in Vienna, Berlin, or London — 1857, 1873, 1893 are the century's metronome — freezes credit, bankrupts railway and building companies, and throws urban workers onto the street. The Gründerkrach of 1873 ends liberalism's first golden age across Central Europe and feeds protectionism, antisemitic scapegoating of Jewish financiers, and socialist organization in equal measure. Governments discover they are responsible for an economy they do not control: bail out the banks and enrage the taxpayers, or let the liquidation run and enrage everyone else.`,
  choices: [
    C('Bail out the banks; public works', 'Stabilize credit; socialize the losses.', (s, n) => { T(s, n, -150); RAD(s, n, -0.02); igShift(s, n, 'industrialists', 8); return 'The panic stops at the treasury door. Taxpayers note whose losses were public and whose profits were private.'; }),
    C('Let the liquidation run', 'Sound money, bankrupt firms, radicalized workers.', (s, n) => { RAD(s, n, 0.07); igShift(s, n, 'trade_unions', 8, 0.03); addModifier(s, n, 'depression', 'Depression', 4 * 365, { production: -0.05, radicals: 0.03 }); return 'The cleansing is thorough and the politics poisonous. Unions and socialist parties harvest the unemployed.'; }),
  ] }),
generic({ id: 'reform_agitation', title: 'Reform Agitation', cooldownYears: 5,
  trigger: (s, n) => alive(s, n) && year(s) >= 1840 && hashChance(s, n, 'reform', 0.055),
  text: () => `Petitions, banquets, newspaper campaigns, and deputations converge on the same demand: widen the franchise, curb the executive, make ministers answerable. The century's political rhythm is this pressure and its management — concede early and take credit, concede late and take blame, refuse and store up 1848. What the agitators want varies by country, but the form is universal because print and railways have made it so: a national public now exists that no ministry can uninvent.`,
  choices: [
    C('Concede a reform package', 'Franchise, press law, ministerial responsibility.', (s, n) => { RAD(s, n, -0.06); igShift(s, n, 'intelligentsia', 12); P(s, n, 8); return 'Reform passes with government votes and opposition applause. The agitators become parliamentarians, which is the point.'; }),
    C('Ban the banquets; censor the press', 'Order now, pressure later.', (s, n) => { RAD(s, n, 0.06); igShift(s, n, 'intelligentsia', -12); return 'The meetings move to private houses and the newspapers to coded language. Everyone learns the code.'; }),
  ] }),
generic({ id: 'transylvania_minority_tension', title: 'Minority Tension in Transylvania', cooldownYears: 4,
  trigger: (s, n) => n === 'AUS' && alive(s, n) && ownsAny(s, n, ['brasov', 'cluj', 'sibiu', 'alba_iulia']) && hashChance(s, n, 'transylvania', 0.09),
  text: () => `A school-language ordinance, a rigged county election, a Romanian priest arrested, a Hungarian gendarme's insult at a fair: Transylvania's friction is granular before it is ideological. Romanians, Hungarians, Saxons, and Székely share markets and intermarry at the edges while their national movements — schools, churches, newspapers, parties — teach them to count heads. Budapest's Magyarization and Bucharest's cultural subsidies are both, in village terms, arguments about what language a child learns to read in. That is not a small argument; it is the whole national question at household scale.`,
  choices: [
    C('Fund minority schools; police even-handedly', 'De-escalate at village level.', (s, n) => { T(s, n, -40); RAD(s, n, -0.03); addRel(s, n, 'ROM', 8); return 'Romanian and Saxon schools get subsidies and the gendarmes get instructions. The temperature drops a degree.'; }),
    C('Back Magyarization', 'One state language, one administration, no exceptions.', (s, n) => { RAD(s, n, 0.05); addRel(s, n, 'ROM', -15); return 'County offices switch to Hungarian and Romanian petitions go unanswered. Bucharest\'s school subsidies double.'; }),
  ] }),
generic({ id: 'danube_flood', title: 'Danube Flood', cooldownYears: 8, maxFires: 3,
  trigger: (s, n) => alive(s, n) && ownsAny(s, n, ['galati', 'braila', 'giurgiu', 'tulcea', 'constanta']) && hashChance(s, n, 'flood', 0.045),
  text: () => `The Danube in spring flood is a second geography: levees overtop, the Brăila and Galați waterfronts go under, grain in riverside silos rots, and the delta villages take to boats. The river that carries the export economy also periodically confiscates it. Flood control — embankments, dredging, the international Danube Commission's works at the Sulina mouth — is unglamorous statecraft with a higher return than most palaces, and a test of whether the state exists for its river towns or only taxes them.`,
  choices: [
    C('Relief and embankments', 'Spend now; the river will be back.', (s, n) => { T(s, n, -70); RAD(s, n, -0.03); addModifier(s, n, 'danube_works', 'Danube embankments', 8 * 365, { production: 0.02 }); return 'Engineers raise the levees and the relief boats reach the delta. Next spring is a test, not a catastrophe.'; }),
    C('Minimal relief; blame the river', 'The treasury is not a charity.', (s, n) => { T(s, n, -15); RAD(s, n, 0.05); return 'The waters recede and the resentment does not. River towns keep their own accounts.'; }),
  ] }),
generic({ id: 'oil_discovery', title: 'Oil Discovery', cooldownYears: 8,
  trigger: (s, n) => alive(s, n) && year(s) >= 1857 && ownsAny(s, n, ['ploiesti', 'baku', 'galicia', 'hanover'])
    && (hasTech(s, n, 'oil_drilling') || year(s) >= 1875) && hashChance(s, n, 'oil', 0.08),
  text: () => `Drillers strike oil in commercial quantity. Within a decade the substance moves from lamp fuel to strategic resource: navies convert from coal, motor transport appears, and general staffs begin marking oilfields the way they mark fortresses. The political economy is immediate — concessions, royalties, foreign majors with more capital than the state, and a new kind of nationalist argument about subsoil wealth. Whoever governs the oilfield governs a piece of the next war's logistics.`,
  choices: [
    C('License foreign majors', 'Royalties now; dependence later.', (s, n) => { T(s, n, 150); addModifier(s, n, 'oil_boom', 'Oil boom', 10 * 365, { production: 0.05 }); return 'Derricks rise and royalties flow. Foreign engineers know your subsoil better than your ministry does.'; }),
    C('State oil company', 'Slow capital, national control.', (s, n) => { T(s, n, -100); addModifier(s, n, 'state_oil', 'State oil company', 10 * 365, { production: 0.03 }); igShift(s, n, 'industrialists', 8); return 'The state drills its own wells. Output lags; sovereignty does not.'; }),
  ] }),
generic({ id: 'emigration_wave', title: 'Emigration Wave', cooldownYears: 6,
  trigger: (s, n) => alive(s, n) && year(s) >= 1860 && hashChance(s, n, 'emigration', 0.05),
  text: () => `Steamships and cheap steerage tickets drain villages toward America: Italians, Poles, Jews fleeing pogroms, Romanians from Transylvania and Bukovina, Germans, Scandinavians. Emigration is a safety valve and an indictment — it relieves land hunger, sends back remittances that rebuild villages, and announces that the state cannot feed its people. Governments oscillate between banning agents and taxing tickets. The diaspora, meanwhile, becomes a political actor: American Romanian newspapers fund schools in Transylvania and lobby Washington, a preview of twentieth-century ethnic politics.`,
  choices: [
    C('Regulate agents; protect emigrants', 'Licensed shipping, inspected steerage, remittance banks.', (s, n) => { T(s, n, 40); RAD(s, n, -0.03); return 'Emigrants leave legally and remit reliably. The villages they left acquire brick houses and American cousins.'; }),
    C('Ban emigration agents', 'Keep the taxpayers and conscripts at home.', (s, n) => { RAD(s, n, 0.04); return 'The agents go underground and the tickets get dearer. The ships still sail.'; }),
  ] }),
];

// ================= EUROPE (world expansion) =================
const EUROPE_EVENTS = [
E({ id: 'gbr_corn_laws_repeal', category: 'europe', nation: 'GBR', major: true,
  title: '1846: Repeal of the Corn Laws',
  trigger: s => alive(s, 'GBR') && yearBetween(s, 1844, 1852) &&
    !lawIs(s, 'GBR', 'trade', 'free_trade') &&
    (fired(s, 'irish_famine_blight') || pressure(s, 'GBR') >= 10 || year(s) >= 1846),
  text: () => `Since 1815 the Corn Laws have taxed imported grain to protect landed rents, which means bread — the working family's largest expense — is dear by statute. The Anti-Corn Law League has turned repeal into a moral crusade of manufacturers and dissenters; the Irish potato blight now turns it into an emergency. Sir Robert Peel, a Tory prime minister, concludes that protection is indefensible while Ireland starves and splits his party to repeal it. The choice is structural, not merely fiscal: cheap bread means higher real wages, an industrial export economy, and the political demotion of the landed interest; protection means rents, rural deference, and hungry towns. Britain's answer will set the template for a century of free-trade argument.`,
  choices: [
    C('Repeal: cheap bread and free trade', 'Peel splits the Tories; landowners lose their tariff wall.', (s, n) => { setLaw(s, n, 'trade', 'free_trade'); const x = N(s, n); if (x) x.tariffRate = Math.min(x.tariffRate ?? 0.1, 0.05); RAD(s, n, -0.05); igShift(s, n, 'landowners', -18, -0.05); igShift(s, n, 'industrialists', 15, 0.04); addModifier(s, n, 'free_trade', 'Free trade', 15 * 365, { production: 0.05, growth: 0.01 }); return 'The Corn Laws are repealed. Bread cheapens, imports surge, and the landed interest discovers it no longer owns the state.'; }),
    C('Keep protection; relieve Ireland by other means', 'Rents defended; famine answered with charity and coercion.', (s, n) => { RAD(s, n, 0.06); igShift(s, n, 'landowners', 12); igShift(s, n, 'industrialists', -12); addModifier(s, n, 'corn_law_protection', 'Corn Law protection', 8 * 365, { production: -0.02, radicals: 0.03 }); return 'Protection survives and the League redoubles its campaign. Every loaf now carries a political argument.'; }),
    C('Compromise: sliding scale, lower duties', 'Half a loaf, literally.', (s, n) => { RAD(s, n, -0.01); igShift(s, n, 'landowners', -6); igShift(s, n, 'industrialists', 6); return 'Duties fall but the principle survives. Neither League nor landlords are satisfied, which both call betrayal.'; }),
  ] }),
E({ id: 'irish_famine_blight', category: 'europe', nation: 'GBR', major: true,
  title: '1845: The Blight — Ireland\'s Potato Fails',
  trigger: s => alive(s, 'GBR') && yearBetween(s, 1845, 1848) && ownsAny(s, 'GBR', ['dublin', 'belfast', 'cork']),
  text: () => `A third of Ireland's people depend almost entirely on the potato, grown on tiny plots rented from landlords many of whom are absentee; the island exports grain and cattle to Britain while its cottier class eats one crop. In autumn 1845 a fungal blight (Phytophthora infestans) rots the potato in the ground, and it will return, worse, in 1846 and 1848. This is not a natural disaster in any simple sense: the vulnerability was manufactured by a land system of subdivision, rack-rents, and no poor law worth the name, inside the richest state on earth. What London does in the next five years — relief works, soup kitchens, laissez-faire doctrine, evictions — will kill or save on a scale of hundreds of thousands, and will be remembered in Ireland and its diaspora for generations.`,
  choices: [
    C('Emergency relief: imports, works, soup kitchens', 'Spend heavily now; suspend doctrine.', (s, n) => { T(s, n, -220); popLoss(s, ['dublin', 'cork'], 0.03); RAD(s, n, -0.02); addModifier(s, n, 'famine_relief', 'Famine relief', 4 * 365, { taxEfficiency: -0.03 }); setFlag(s, 'famine_relieved'); return 'Indian corn ships dock at Cork and public works employ the starving. Mortality is checked, though the blight is not finished.'; }),
    C('Laissez-faire: the market will adjust', 'Trevelyan\'s doctrine: relief corrupts, prices allocate.', (s, n) => { popLoss(s, ['dublin', 'cork', 'belfast'], 0.10); RAD(s, n, 0.07); migrationShift(s, n, -40, 'Famine emigration'); addModifier(s, n, 'famine_laissez_faire', 'Famine laissez-faire', 5 * 365, { radicals: 0.04, growth: -0.02 }); return 'Grain continues to leave Irish ports under guard while workhouses fill. The doctrine is pure; the graveyards are full.'; }),
    C('Coercion and clearances', 'Evict the insolvent; consolidate estates; police the rest.', (s, n) => { popLoss(s, ['dublin', 'cork'], 0.08); RAD(s, n, 0.09); igShift(s, n, 'landowners', 10); migrationShift(s, n, -60, 'Clearance emigration'); return 'Bailiffs and crowbars level cabins across the west. Estates are consolidated; a diaspora is created, and it votes with its memory.'; }),
  ] }),
E({ id: 'irish_famine_peak', category: 'europe', nation: 'GBR', major: true,
  title: '1847: Black \'47 — The Famine at Its Height',
  trigger: s => alive(s, 'GBR') && yearBetween(s, 1846, 1850) && fired(s, 'irish_famine_blight'),
  text: s => `The second failure is total. Fever follows hunger into the workhouses; coffin ships carry the desperate to Liverpool, Quebec, and New York; landlords, themselves bankrupted by unpaid rents, evict to escape poor rates. ${getFlag(s, 'famine_relieved') ? 'Earlier relief has kept the worst at bay in the towns, but the western seaboard is beyond the reach of soup kitchens.' : 'With relief doctrinally restrained, mortality is now a matter of parish registers no one can keep.'} The policy argument in London is really about what kind of union this is: if Ireland is part of the United Kingdom, its starvation is a British failure; if it is a colony, it can be left to the market. The Famine will settle that question in Irish minds for a century, whatever Parliament decides.`,
  choices: [
    C('Massive state relief, whatever the doctrine', 'Feed Ireland first; argue economics later.', (s, n) => { T(s, n, -300); popLoss(s, ['dublin', 'belfast', 'cork'], 0.04); RAD(s, n, -0.03); igShift(s, n, 'landowners', -8); return 'Relief on a scale no peacetime state has attempted. Ireland survives diminished; the Union survives, barely, with it.'; }),
    C('Hold the laissez-faire line', 'Private charity and the workhouse test.', (s, n) => { popLoss(s, ['dublin', 'belfast', 'cork'], 0.14); RAD(s, n, 0.08); migrationShift(s, n, -80, 'Famine emigration'); addModifier(s, n, 'famine_memory', 'Famine memory', 20 * 365, { radicals: 0.03 }); return 'A million dead and a million gone is the eventual ledger. Irish nationalism acquires its founding grievance, exportable to America.'; }),
  ] }),
E({ id: 'irish_emigration_clearances', category: 'europe', nation: 'GBR',
  title: '1848-52: The Coffin Ships and the Emptying West',
  trigger: s => alive(s, 'GBR') && yearBetween(s, 1848, 1854) && fired(s, 'irish_famine_blight'),
  text: () => `Emigration becomes Ireland's permanent institution: prepaid tickets from America, remittances home, whole townlands transplanted to Boston and New York. The population, over eight million in 1841, will fall for a century — a demographic wound no other European country suffers in peacetime. For Britain the diaspora is a strategic fact: Irish-American money and votes will fund Fenianism, Home Rule, and eventually independence, beyond London's reach. For the Irish who remain, land hunger eases as holdings consolidate, and the political demand shifts from survival to ownership: the Three Fs — fair rent, fixity of tenure, free sale.`,
  choices: [
    C('Regulate emigrant shipping; protect the departing', 'Inspected ships, honest agents, remittance banks.', (s, n) => { T(s, n, 30); migrationShift(s, n, -50, 'Irish emigration'); RAD(s, n, -0.02); return 'The ships still sail, but fewer arrive as floating graveyards. America gains citizens; Ireland gains a lobby.'; }),
    C('Encourage clearance emigration', 'Assisted passages to empty the congested districts.', (s, n) => { T(s, n, -60); popLoss(s, ['cork', 'dublin'], 0.05); RAD(s, n, 0.05); migrationShift(s, n, -70, 'Assisted emigration'); return 'Landlords and the state pay passages to Canada. The west empties; the memory of why does not.'; }),
  ] }),
E({ id: 'irish_home_rule_pressure', category: 'europe', nation: 'GBR', once: false, cooldownYears: 9,
  title: 'Home Rule: The Irish Question Returns',
  trigger: s => alive(s, 'GBR') && year(s) >= 1870 && ownsAny(s, 'GBR', ['dublin', 'belfast', 'cork']) &&
    (pressure(s, 'GBR') >= 10 || hashChance(s, 'GBR', 'homerule', 0.10)),
  text: () => `Parnell's Irish Parliamentary Party, disciplined and obstructionist at Westminster, makes Home Rule the price of Irish votes, while the Land League fights the rent war at home and Ulster Protestants organize against a Dublin parliament they fear will be Rome-ruled. Gladstone's conversion to Home Rule splits the Liberals; the Lords will kill what the Commons passes. The recurring cost of ignoring the question is now structural: Irish obstruction paralyses Parliament, coercion acts poison British liberalism, and every decade of delay radicalizes the demand from autonomy toward separation. The unionist answer — kill Home Rule with kindness, land purchase, local government — buys time at a price.`,
  choices: [
    C('Concede Home Rule: a Dublin parliament', 'Autonomy within the Empire; Ulster unionists mobilize.', (s, n) => { RAD(s, n, -0.05); P(s, n, 5); igShift(s, n, 'landowners', -8); addModifier(s, n, 'home_rule', 'Irish Home Rule', 15 * 365, { radicals: -0.03 }); setFlag(s, 'home_rule_granted'); return 'A Dublin parliament legislates for Irish affairs. Unionists drill in Ulster and call it the first step to separation; nationalists call it the first step, full stop.'; }),
    C('Kill Home Rule with kindness', 'Land purchase, local councils, no parliament.', (s, n) => { T(s, n, -150); RAD(s, n, -0.01); addModifier(s, n, 'constructive_unionism', 'Constructive unionism', 10 * 365, { radicals: -0.01, taxEfficiency: -0.02 }); return 'Tenants become owners with state loans and county councils are elected. The demand for a parliament subsides — for a generation.'; }),
    C('Coercion: suspend juries, jail agitators', 'Order in Ireland by emergency law.', (s, n) => { RAD(s, n, 0.07); addModifier(s, n, 'irish_coercion', 'Irish coercion acts', 6 * 365, { radicals: 0.04 }); return 'The Land League is suppressed and its leaders jailed. Westminster obstruction worsens; America funds the next campaign.'; }),
  ] }),
E({ id: 'hun_1848_revolution', category: 'europe', nation: 'AUS', major: true,
  title: '1848: Hungary Rises — Kossuth and the April Laws',
  trigger: s => alive(s, 'AUS') && yearBetween(s, 1848, 1850) && crisisLikely(s, 'AUS', 'hun1848', 0.12),
  text: () => `Budapest's March revolution wins the April Laws: a responsible Hungarian ministry, abolition of serfdom, equality before the law — and a Hungarian state within the monarchy claiming Transylvania and Croatia. Lajos Kossuth becomes the revolution's voice; when Vienna recovers and Jelačić's Croats invade, Hungary fights a war of independence through 1849, winning battles under Görgey before Russian intervention at Világos ends it. The Hungarian question is the monarchy's central problem in embryo: a historic kingdom with its own constitution and a nationalism that liberalizes for Magyars while Magyarizing Slovaks, Romanians, and Croats. Every later settlement — Ausgleich included — is an answer to 1848.`,
  choices: [
    C('Crush Hungary with Croat and Russian help', 'Világos, executions at Arad, neo-absolutism.', (s, n) => { RAD(s, n, 0.05); addRel(s, n, 'RUS', 20); addModifier(s, n, 'hungary_crushed', 'Hungary crushed', 6 * 365, { radicals: 0.03, militaryMorale: 0.02 }); return 'Hungary surrenders to the Russians, not to Vienna — a distinction Kossuth\'s exiles never forget. The monarchy survives on borrowed bayonets.'; }),
    C('Accept the April Laws: a Hungarian state in the monarchy', 'Dualism twenty years early, on liberal terms.', (s, n) => { RAD(s, n, -0.05); P(s, n, 10); addModifier(s, n, 'april_laws', 'April Laws settlement', 12 * 365, { radicals: -0.03 }); return 'Budapest governs Hungary and Vienna keeps foreign policy and the army. Transylvania\'s Romanians ask who governs them, and get no good answer.'; }),
  ] }),
E({ id: 'ita_1848_revolutions', category: 'europe', nation: 'any', perNation: true, major: true,
  title: '1848: Italy in Revolution — Milan, Venice, Rome',
  trigger: (s, n) => ['SAR', 'SIC', 'PAP'].includes(n) && alive(s, n) && yearBetween(s, 1848, 1850) && crisisLikely(s, n, 'ita1848', 0.12),
  text: () => `Milan expels the Austrians in the Five Days; Venice proclaims a republic under Manin; Charles Albert of Piedmont declares war for Italian independence and is beaten at Custoza and Novara; in Rome, Mazzini's republic holds out against French troops until July 1849. The revolutions fail militarily and succeed politically: they prove Austria can be expelled from the cities, that Piedmont's constitution makes it the national rallying point, and that republican and monarchist nationalists must somehow combine. Cavour's whole career is the lesson of 1848 applied: diplomacy and a modern state first, then war with a great-power ally.`,
  choices: [
    C('Lead the national war against Austria', 'Piedmont (or Rome, or Naples) as Italy\'s sword.', (s, n) => { if (alive(s, 'AUS')) declareWarSafe(s, n, 'AUS', 'annex_state'); P(s, n, 20); RAD(s, n, -0.03); return 'War is declared amid national enthusiasm. Radetzky, eighty-two and unhurried, prepares the counterstroke.'; }),
    C('Concede a constitution; avoid war', 'Reform at home, irredentism postponed.', (s, n) => { RAD(s, n, -0.04); igShift(s, n, 'intelligentsia', 10); return 'A constitution is granted and the crowds disperse. Nationalists mark the regime as timid; it survives, which timid regimes sometimes do.'; }),
  ] }),
E({ id: 'german_states_1848', category: 'europe', nation: 'any', perNation: true,
  title: '1848: The German States and the Frankfurt Idea',
  trigger: (s, n) => ['BAV', 'WUR', 'SAX', 'HAN'].includes(n) && alive(s, n) && yearBetween(s, 1848, 1851),
  text: () => `In the middle German states, March ministries, civic guards, and Frankfurt deputies pose the question Prussia and Austria both fear: will Germany be made by its princes or its parliaments? The Frankfurt constitution's basic rights — equality, free press, abolition of noble privilege — are the liberal programme in full. The states' choice is never free: each weighs its dynasty's survival against national enthusiasm, and most discover that a constitution granted in March can be revised by 1851 once Prussian and Austrian troops are again available. The failure teaches German liberals to seek unity from a strong state rather than against the states — Bismarck will collect on that lesson.`,
  choices: [
    C('Back Frankfurt: constitution and national unity', 'Basic rights and a German parliament above the princes.', (s, n) => { RAD(s, n, -0.05); igShift(s, n, 'intelligentsia', 12); addRel(s, n, 'PRU', -10); return 'Your deputies sit at Frankfurt and your ministry governs by the March programme. The princes wait for the weather to change.'; }),
    C('Restore princely authority', 'Revise the constitution; lean on Vienna or Berlin.', (s, n) => { RAD(s, n, 0.05); igShift(s, n, 'landowners', 8); return 'The March ministry falls and the old officials return. Emigration to America spikes among the disappointed.'; }),
  ] }),
E({ id: 'revolutions_1848_counterrevolution', category: 'europe', nation: 'any', perNation: true,
  title: '1849-51: Counter-Revolution and the Exiles',
  trigger: (s, n) => ['FRA', 'AUS', 'PRU', 'RUS'].includes(n) && alive(s, n) && yearBetween(s, 1849, 1852) &&
    (fired(s, 'fra_1848') || fired(s, 'aus_1848_vienna') || fired(s, 'pru_1848_berlin') || year(s) >= 1850),
  text: () => `The revolutions are defeated in sequence — Paris in June 1848, Vienna in October, Hungary in August 1849, the German campaigns of 1849 — and Europe enters a decade of reaction: press laws, police surveillance, constitutions revoked or hollowed. Yet 1848 permanently changes the continent. Serfdom is abolished almost everywhere it was challenged; universal suffrage has been practised in France; national programmes are written down and carried into exile in London, Paris, and New York, where Kossuth, Mazzini, Marx, and the Romanian forty-eighters keep them in print. The next round of state-building — Italian, German, Romanian — is staffed by 1848's survivors applying its lessons about armies, diplomacy, and timing.`,
  choices: [
    C('Reaction: police, censorship, revoked charters', 'Order restored; grievances stored.', (s, n) => { RAD(s, n, 0.04); addModifier(s, n, 'reaction_1850s', 'Post-1848 reaction', 6 * 365, { radicals: 0.02, taxEfficiency: 0.02 }); return 'The exiles write memoirs in London. At home, the police files grow thicker than the statute book.'; }),
    C('Keep the reforms, drop the revolution', 'Abolish serfdom, keep constitutions, concede the century.', (s, n) => { RAD(s, n, -0.05); setLaw(s, n, 'labor', 'free_labor'); P(s, n, 10); return 'The regime survives by adopting its enemies\' programme minus the barricades. It is the most durable trick of the century.'; }),
  ] }),
E({ id: 'crimean_holy_places', category: 'europe', nation: 'RUS', major: true,
  title: '1852-53: The Holy Places and the Menshikov Mission',
  trigger: s => alive(s, 'RUS') && alive(s, 'OTT') && yearBetween(s, 1852, 1854),
  text: () => `A quarrel between Orthodox and Catholic monks over keys and silver stars in Bethlehem becomes, through French pressure and Russian counter-pressure, a crisis of empire. Prince Menshikov arrives in Constantinople demanding a Russian protectorate over all Ottoman Orthodox Christians — twelve million people, a state within the state. The Porte, stiffened by the British ambassador Stratford Canning, refuses the protectorate while conceding the holy places. Nicholas I must choose between humiliation and the occupation of the Romanian principalities as a "material guarantee." Behind the monks stand the real stakes: the Straits, the Danube mouths, and whether Russia or the maritime powers will dominate the eastern Mediterranean.`,
  choices: [
    C('Occupy the principalities as a guarantee', 'Cross the Prut; dare Britain and France to respond.', (s, n) => { declareWarSafe(s, n, 'OTT', 'humiliate'); mobilizeSafe(s, n); addRel(s, n, 'GBR', -25); addRel(s, n, 'FRA', -25); addRel(s, n, 'WAL', -15); addRel(s, n, 'MOL', -15); return 'Russian troops occupy Bucharest and Iași. London and Paris, to St. Petersburg\'s astonishment, begin coordinating fleets.'; }),
    C('Accept the holy-places settlement; drop the protectorate', 'Prestige saved, expansion postponed.', (s, n) => { P(s, n, 5); addRel(s, n, 'GBR', 10); addRel(s, n, 'OTT', 5); return 'The monks keep their keys and Russia keeps the peace. The Eastern Question sleeps another generation.'; }),
  ] }),
E({ id: 'crimean_intervention', category: 'europe', nation: 'any', perNation: true, major: true,
  title: '1854: Britain, France (and Piedmont) Intervene',
  trigger: (s, n) => ['GBR', 'FRA', 'SAR'].includes(n) && alive(s, n) && yearBetween(s, 1853, 1857) && atWarWith(s, 'RUS', 'OTT'),
  text: (s, n) => `${n === 'SAR' ? 'Cavour sends 15,000 Piedmontese to the Crimea — not for the Crimea, but for a seat at the peace congress where Italy can be put on the agenda. It is the century\'s shrewdest small-state investment.' : 'London and Paris decide that a Russian protectorate over Ottoman Christians means Russian control of the Straits and the road to India. Fleets enter the Black Sea; armies land in the Crimea to besiege Sevastopol.'} The war exposes everyone: Russian logistics collapse, British administration scandals fill the newspapers, French generalship disappoints, and the Ottoman army, supposedly the sick man, fights stubbornly on the Danube. Its political product is larger than its battles: Russia checked, the principalities internationalized, and reform forced on both empires.`,
  choices: [
    C('Intervene in force for the Ottomans', 'Fleets, expeditionary armies, and a seat at the peace.', (s, n) => { joinWarSafe(s, n, 'OTT', 'RUS'); mobilizeSafe(s, n); T(s, n, -150); P(s, n, 20); addRel(s, n, 'OTT', 25); return 'Your flag flies over the Crimean camps. Sevastopol becomes a siege of engineers, disease, and newspaper correspondents.'; }),
    C('Armed neutrality; mediate', 'Let Russia and the Porte bleed; sell to both.', (s, n) => { T(s, n, 60); P(s, n, -8); addRel(s, n, 'RUS', 10); return 'Neutrality is profitable and inglorious. The peace congress will not ask your opinion.'; }),
  ] }),
E({ id: 'crimean_paris_black_sea', category: 'europe', nation: 'RUS', major: true,
  title: '1856: Paris — Black Sea Neutralized, Danube Freed',
  trigger: s => alive(s, 'RUS') && yearBetween(s, 1855, 1861) &&
    (fired(s, 'crimean_war_outbreak') || fired(s, 'crimean_holy_places') || year(s) >= 1857),
  text: () => `The Treaty of Paris neutralizes the Black Sea — no Russian or Ottoman war fleets, no coastal arsenals — strips Russia of southern Bessarabia and the Danube mouths, and places the Romanian principalities under collective European guarantee. For St. Petersburg the Black Sea clauses are a national humiliation to be reversed at the first opportunity (Gorchakov will denounce them in 1870, during the Franco-Prussian War). For the principalities, the settlement is the doorway to union: the ad-hoc divans, the Paris Convention, and Cuza all follow from this congress. Defeat also forces the reform era at home: a serf army and a serf economy have been weighed against industrial sea power and found wanting.`,
  choices: [
    C('Accept Paris; reform to recover', 'Emancipation, railways, and patience on the Black Sea clauses.', (s, n) => { P(s, n, -15); addModifier(s, n, 'black_sea_neutralized', 'Black Sea neutralized', 12 * 365, { militaryMorale: -0.03 }); addRel(s, n, 'WAL', 10); addRel(s, n, 'MOL', 10); setFlag(s, 'paris_1856'); return 'Russia signs and begins the great reforms. Gorchakov\'s memorandum — Russia is not sulking, she is concentrating — becomes policy.'; }),
    C('Reject the Black Sea clauses; fight on', 'No neutralized sea on Russia\'s own coast.', (s, n) => { WE(s, n, 0.08); RAD(s, n, 0.05); if (alive(s, 'OTT')) declareWarSafe(s, n, 'OTT', 'humiliate'); return 'The war continues into exhaustion. Europe\'s coalition, inconveniently, holds together.'; }),
  ] }),
E({ id: 'eastern_question_balkan_nationalism', category: 'europe', nation: 'OTT', once: false, cooldownYears: 8,
  title: 'The Eastern Question: Balkan Nationalism',
  trigger: s => alive(s, 'OTT') && year(s) >= 1856 && provinceCount(s, 'OTT') >= 3 &&
    (pressure(s, 'OTT') >= 10 || hashChance(s, 'OTT', 'balkan_nat', 0.10)),
  text: () => `Every Balkan schoolroom now teaches a map larger than the state that contains it: Greater Serbia, Greater Bulgaria, the Megali Idea, Greater Romania, Greater Albania — and the maps overlap in Macedonia, Kosovo, and Thrace. Churches split along national lines (the Bulgarian Exarchate of 1870 breaks with the Greek Patriarchate), comitadji bands raid across frontiers, and each Ottoman reform is read by Christians as too late and by Muslims as betrayal. The empire's problem is no longer defeating an army; it is that its European provinces have become irredenta of neighbouring nation-states, each with a great-power patron. Holding them costs more every decade, in garrisons, in loans, and in diplomatic credit.`,
  choices: [
    C('Tanzimat harder: equality, schools, railways', 'Make Ottoman citizenship worth more than nationalism.', (s, n) => { T(s, n, -100); RAD(s, n, -0.04); addModifier(s, n, 'ottoman_reform_drive', 'Ottoman reform drive', 8 * 365, { radicals: -0.03, taxEfficiency: 0.03 }); return 'New schools and courts open in Salonika and Skopje. Nationalist teachers compete with Ottoman ones for the same children.'; }),
    C('Garrison and repress the committees', 'Bashi-bazouks, arrests, and exemplary punishment.', (s, n) => { RAD(s, n, 0.06); WE(s, n, 0.03); addRel(s, n, 'RUS', -15); addRel(s, n, 'GBR', -10); return 'The bands are hunted and the villages squeezed. European newspapers acquire a permanent Balkan atrocity column.'; }),
    C('Concede autonomies before they are taken', 'Bulgarian, Albanian, Macedonian autonomies under the Sultan.', (s, n) => { P(s, n, -10); RAD(s, n, -0.03); addRel(s, n, 'GBR', 10); return 'Autonomous provinces stay Ottoman in name and drift in fact. The empire shrinks by instalments it chooses, rather than by wars it loses.'; }),
  ] }),
E({ id: 'pan_slav_pressure', category: 'europe', nation: 'RUS', once: false, cooldownYears: 9,
  title: 'Pan-Slavism: Russia\'s Balkan Mission',
  trigger: s => alive(s, 'RUS') && year(s) >= 1860 && alive(s, 'OTT') &&
    (hashChance(s, 'RUS', 'panslav', 0.10) || pressure(s, 'RUS') >= 12),
  text: () => `Slavophile publicists, the Moscow Slavic Committee, and volunteers with rifles argue that Russia's mission is to liberate Orthodox Slavs from Ottoman rule — and, not incidentally, to reach Constantinople and the Straits. The government is divided: pan-Slavism is a lever against Austria and a claim on Balkan gratitude, but also a force that can drag a cautious foreign ministry into wars (1877) and a standing provocation to Vienna, whose own Slavs listen. Serbia and Bulgaria, the supposed beneficiaries, intend to be states, not Russian provinces, which St. Petersburg repeatedly discovers after paying for their liberation.`,
  choices: [
    C('Fund the Slav committees; arm the Balkan Christians', 'Influence in Belgrade and Sofia; fury in Vienna.', (s, n) => { T(s, n, -80); addRel(s, n, 'SRB', 25); addRel(s, n, 'BUL', 20); addRel(s, n, 'AUS', -20); addRel(s, n, 'OTT', -20); P(s, n, 10); return 'Russian rifles and roubles flow south. Balkan governments accept both and pursue their own maps.'; }),
    C('Restrain the pan-Slavs; state interest first', 'No crusades; the Straits by diplomacy or not at all.', (s, n) => { addRel(s, n, 'AUS', 10); RAD(s, n, 0.03); igShift(s, n, 'intelligentsia', -8); return 'The committees are muzzled and Vienna is reassured. Nationalist newspapers call it betrayal of the Slav cause.'; }),
  ] }),
E({ id: 'austro_russian_rivalry', category: 'europe', nation: 'any', perNation: true, once: false, cooldownYears: 10,
  title: 'Austro-Russian Rivalry in the Balkans',
  trigger: (s, n) => ['AUS', 'RUS'].includes(n) && alive(s, n) && year(s) >= 1866 &&
    alive(s, n === 'AUS' ? 'RUS' : 'AUS') && hashChance(s, n, 'ausrus', 0.10),
  text: () => `Vienna and St. Petersburg want incompatible Balkans: Austria needs a quiet south-eastern frontier and Serbian subordination; Russia needs Balkan clients and the Straits. Their periodic agreements — Reichstadt, the Three Emperors' League, Mürzsteg — partition influence on paper and collapse on contact with Serbian or Bulgarian ambitions. Bismarck's whole system rests on keeping this rivalry managed; after 1890, with Germany committed to Austria and Russia to France, a Balkan crisis becomes a European one by alliance arithmetic. Sarajevo is where the arithmetic is finally done.`,
  choices: [
    C('Seek a spheres-of-influence agreement', 'Partition the Balkans on paper; manage the rivalry.', (s, n) => { addRel(s, 'AUS', 'RUS', 25); P(s, n, 8); return 'Diplomats draw lines through other people\'s countries. The lines hold until a Balkan government objects with artillery.'; }),
    C('Compete openly for Balkan clients', 'Loans, rifles, and railway concessions as weapons.', (s, n) => { T(s, n, -70); addRel(s, 'AUS', 'RUS', -25); P(s, n, 12); return 'Belgrade and Sofia auction their allegiance. Both empires pay; neither owns what it bought.'; }),
  ] }),
E({ id: 'congress_berlin_style', category: 'europe', nation: 'OTT', major: true,
  title: 'A Congress of the Powers: The Balkans on the Table',
  trigger: s => alive(s, 'OTT') && yearBetween(s, 1877, 1887) &&
    (atWarWith(s, 'OTT', 'RUS') || fired(s, 'bulgarian_emergence_1878') || year(s) >= 1879),
  text: () => `When a Balkan war ends, the powers convene to revise the result — Berlin in 1878 being the type specimen, Bismarck presiding as "honest broker" while taking his fee in influence. The congress method has a logic: it prevents a general war by compensating everyone at Ottoman expense. It also has a cost: borders drawn for great-power convenience (a Bulgaria cut in two, Bosnia handed to Austria, Macedonia returned to the Porte) guarantee the next war's causes. Small states learn to lobby congresses the way they once besieged fortresses; Romania's diplomats, arguing over Dobruja and Bessarabia, become virtuosos of the form.`,
  choices: [
    C('Accept the congress settlement', 'Lose provinces, gain a decade of peace and European guarantees.', (s, n) => { P(s, n, -12); addRel(s, n, 'GBR', 12); addRel(s, n, 'GER', 10); addModifier(s, n, 'congress_settlement', 'Congress settlement', 10 * 365, { radicals: -0.02 }); return 'The map is redrawn over Ottoman protests. The empire survives the congress, which is more than the alternative promised.'; }),
    C('Reject the congress; appeal to arms and Islam', 'No dictated peace; the empire fights for its European provinces.', (s, n) => { WE(s, n, 0.07); RAD(s, n, 0.04); addRel(s, n, 'RUS', -25); addRel(s, n, 'GBR', -15); return 'The Porte refuses the settlement. The powers, having assembled to prevent a general war, contemplate enforcing peace by one.'; }),
  ] }),
E({ id: 'tanzimat_counterpath', category: 'europe', nation: 'OTT', major: true,
  title: 'The Tanzimat Counter-Path: An Empire That Reforms in Time',
  trigger: s => alive(s, 'OTT') && yearBetween(s, 1860, 1890) &&
    (fired(s, 'ott_tanzimat') || (N(s, 'OTT').modifiers || []).some(m => m && m.id === 'tanzimat')),
  text: () => `The counterfactual worth taking seriously: an Ottoman Empire that completes the Tanzimat — regular taxation, legal equality enforced in provincial courts, railways binding Anatolia and the Balkans, a parliament that gives Christians and Muslims a common arena before nationalism monopolizes politics. The obstacles are real (ulema, tax farmers, capitulations, foreign debt, a Sultan who suspends the constitution in 1878), but so are the assets: a large market, a strategic capital, and subjects who, offered genuine citizenship, might choose it over secession. Whether this path was ever open is the great might-have-been of the Eastern Question.`,
  choices: [
    C('Complete the reforms: constitution and equality', 'Ottoman citizenship as a real offer.', (s, n) => { T(s, n, -120); RAD(s, n, -0.06); P(s, n, 25); setLaw(s, n, 'religion_citizenship', 'multicultural_citizenship'); addModifier(s, n, 'tanzimat_completed', 'Tanzimat completed', 15 * 365, { taxEfficiency: 0.06, radicals: -0.04 }); return 'A parliament of all the empire\'s peoples debates budgets in Constantinople. Nationalists must now argue against citizenship, not just against the Sultan.'; }),
    C('Suspend the constitution; rule by palace', 'Abdülhamid\'s choice: surveillance, pan-Islam, and delay.', (s, n) => { RAD(s, n, 0.05); igShift(s, n, 'clergy', 10); addModifier(s, n, 'hamidian_absolutism', 'Hamidian absolutism', 12 * 365, { radicals: 0.03, taxEfficiency: 0.02 }); return 'The parliament is prorogued for thirty years. The empire is held together by police files and the Sultan\'s telegraph network.'; }),
  ] }),
E({ id: 'rus_emancipation_pressure', category: 'europe', nation: 'RUS',
  title: 'After Crimea: The Serf Question Cannot Wait',
  trigger: s => alive(s, 'RUS') && yearBetween(s, 1855, 1862) && lawIs(s, 'RUS', 'labor', 'serfdom'),
  text: () => `Defeat in Crimea has made the argument Alexander II repeats to the nobility: better to abolish serfdom from above than wait for it to abolish itself from below. A serf economy cannot produce the railways, rifles, or tax revenue a great power now needs; serf soldiers serve twenty-five years and return broken; peasant disturbances multiply. The committees debate terms — land or no land, redemption or gift, commune or individual title — while landowners lobby to keep the best soil and be paid for the rest. The decision, when it comes in 1861, will free twenty-three million people and structure Russian politics for two generations.`,
  choices: [
    C('Prepare emancipation with land and redemption', 'Committees, statistics, and a manifesto drafted.', (s, n) => { igShift(s, n, 'landowners', -10); igShift(s, n, 'intelligentsia', 10); P(s, n, 8); return 'The drafting committees work through the winter. Every landowner in Russia calculates what freedom will cost him.'; }),
    C('Reassure the nobility; postpone', 'No emancipation this reign, whatever Crimea taught.', (s, n) => { RAD(s, n, 0.05); igShift(s, n, 'landowners', 12); return 'The committees are dissolved. Peasant disturbances answer in the only language left to them.'; }),
  ] }),
E({ id: 'rus_emancipation_aftermath', category: 'europe', nation: 'RUS',
  title: '1861 and After: Freedom with a Mortgage',
  trigger: s => alive(s, 'RUS') && yearBetween(s, 1861, 1872) && fired(s, 'rus_emancipation_1861'),
  text: () => `The manifesto is read in the churches; peasants who expected land without payment discover redemption dues, cut-off lands, and the commune (mir) as collective guarantor. There are disturbances — Bezdna, where troops fire on peasants who believe the Tsar's real manifesto was hidden by landlords — and a productivity dip as estates lose free labour before wage labour organizes. The gains are slower and larger: labour mobility to the cities, a conscript army of short-service reservists after 1874, zemstvo schools, literacy climbing from a low base. Emancipation is simultaneously the regime's greatest achievement and the source of the land hunger that populists, and later revolutionaries, will harvest.`,
  choices: [
    C('Fund the transition: credit, zemstvos, schools', 'Ease redemption; build rural institutions.', (s, n) => { T(s, n, -150); RAD(s, n, -0.04); bump(N(s, n), 'literacy', 4, 0, 100); addModifier(s, n, 'emancipation_transition', 'Emancipation transition', 12 * 365, { production: 0.04, growth: 0.01 }); return 'Peasant banks and zemstvo doctors reach the villages. The redemption ledger remains, but so does a state that finally invests in its peasants.'; }),
    C('Collect redemption strictly; police the villages', 'The treasury first; unrest answered with troops.', (s, n) => { T(s, n, 80); RAD(s, n, 0.06); addModifier(s, n, 'redemption_burden', 'Redemption burden', 10 * 365, { radicals: 0.03, production: -0.02 }); return 'Arrears are collected by selling peasant livestock. The village learns that freedom has a price list.'; }),
  ] }),
E({ id: 'rus_serfdom_delay_cost', category: 'europe', nation: 'RUS', once: false, cooldownYears: 6,
  title: 'Serfdom Persists: The Mounting Bill',
  trigger: s => alive(s, 'RUS') && year(s) >= 1863 && lawIs(s, 'RUS', 'labor', 'serfdom'),
  text: () => `Every year serfdom survives past the Crimean lesson, the bill compounds: industry starved of free labour, railways unbuilt for want of capital and workers, peasant disturbances answered by troops, and a European reputation as the continent's gendarme rather than a modern power. The nobility's veto is understandable — emancipation without compensation ruins them, with compensation burdens the treasury — but the alternative is not stability. It is a larger explosion later, on worse terms, as 1905 and 1917 will demonstrate in the timeline where emancipation came late and land hunger was never answered.`,
  choices: [
    C('Emancipate now, on the 1861 terms', 'Late freedom beats no freedom.', (s, n) => { setLaw(s, n, 'labor', 'free_labor'); T(s, n, -200); RAD(s, n, -0.04); igShift(s, n, 'landowners', -15); igShift(s, n, 'rural_folk', 15, 0.04); addModifier(s, n, 'emancipation_1861', 'Emancipation', 15 * 365, { production: 0.04 }); return 'The manifesto is finally read. Twenty-three million people become legal persons, a generation late.'; }),
    C('Hold the line for the nobility', 'Serfdom defended; disturbances policed.', (s, n) => { RAD(s, n, 0.07); igShift(s, n, 'landowners', 10); addModifier(s, n, 'serfdom_persists', 'Serfdom persists', 6 * 365, { production: -0.03, radicals: 0.04 }); return 'Estate discipline is enforced by the knout and the garrison. The countryside keeps its own calendar of grievances.'; }),
  ] }),
E({ id: 'sar_cavour_plombieres', category: 'europe', nation: 'SAR', major: true,
  title: '1858: Cavour at Plombières — The French Alliance',
  trigger: s => alive(s, 'SAR') && yearBetween(s, 1855, 1861) && alive(s, 'FRA'),
  text: () => `Cavour's statecraft is a curriculum for small states: keep the constitution through 1848 so liberals rally to Piedmont; build railways and budgets so London lends; send troops to the Crimea so the peace congress must hear the Italian question; then, at Plombières in 1858, trade Nice and Savoy for Napoleon III's promise of 200,000 men against Austria. The price is real — French-speaking Savoy, Garibaldi's Nice — and the ally unreliable, as Villafranca will show. But no Italian state can expel Austria alone, and Cavour knows the arithmetic that Mazzini's republicans refuse: unification will be a diplomatic-military operation or it will not be.`,
  choices: [
    C('Sign with France: Nice and Savoy for an army', 'Plombières terms; war with Austria next spring.', (s, n) => { addRel(s, n, 'FRA', 35); addRel(s, n, 'AUS', -30); P(s, n, 20); setFlag(s, 'plombieres'); return 'The secret alliance is signed. Cavour provokes Vienna with border incidents and waits for Austria to declare war first, as the treaty requires.'; }),
    C('Refuse to cede Nice and Savoy', 'No Italian land for French promises.', (s, n) => { addRel(s, n, 'FRA', -10); RAD(s, n, -0.02); P(s, n, 5); return 'Piedmont keeps its patrimony and its isolation. Austria keeps Lombardy.'; }),
  ] }),
E({ id: 'ita_war_austria_1859', category: 'europe', nation: 'SAR', major: true,
  title: '1859: War with Austria — Magenta and Solferino',
  trigger: s => alive(s, 'SAR') && alive(s, 'AUS') && yearBetween(s, 1858, 1862) &&
    (getFlag(s, 'plombieres') || atWarWith(s, 'SAR', 'AUS') || year(s) >= 1859),
  text: () => `Austria, provoked past endurance, declares war and walks into Cavour's treaty. French and Piedmontese armies win at Magenta and Solferino — battles so bloody that Henri Dunant, witnessing the aftermath, founds the Red Cross. Napoleon III, frightened by Prussian mobilization on the Rhine and the butcher's bill, signs the Villafranca armistice without consulting Piedmont: Lombardy to Piedmont, Venetia stays Austrian, Italy to be a confederation under the Pope. Cavour resigns in fury, then returns to undo Villafranca by plebiscite: Tuscany and Emilia vote themselves into Piedmont. The lesson — allies stop wars for their own reasons; facts on the ground outlast armistices — is one Bucharest studies closely.`,
  choices: [
    C('War alongside France; then plebiscites to undo Villafranca', 'Lombardy by battle, the centre by ballot.', (s, n) => { declareWarSafe(s, n, 'AUS', 'annex_state'); joinWarSafe(s, 'FRA', n, 'AUS'); transferList(s, ['milan'], n, 'AUS'); P(s, n, 35); addRel(s, n, 'FRA', 10); return 'Solferino is won and Villafranca endured; then the plebiscites annex the centre. Italy is becoming a fact diplomats must price.'; }),
    C('Accept a confederation under the Pope', 'Villafranca as settlement, not betrayal.', (s, n) => { P(s, n, 8); addRel(s, n, 'PAP', 15); addRel(s, n, 'AUS', 10); return 'Italy becomes a league of sovereigns with Piedmont first among them. Nationalists call it a waiting room with flags.'; }),
  ] }),
E({ id: 'garibaldi_thousand', category: 'europe', nation: 'any', perNation: true, major: true,
  title: '1860: Garibaldi and the Expedition of the Thousand',
  trigger: (s, n) => ['SAR', 'ITA'].includes(n) && alive(s, n) && alive(s, 'SIC') && yearBetween(s, 1859, 1864),
  text: () => `With Piedmont's tacit blessing and British naval benevolence, Garibaldi sails from Quarto with a thousand red-shirt volunteers, lands at Marsala, and conquers Sicily and Naples in a summer — Bourbon armies dissolving before irregulars who fight like the future. It is the Risorgimento's romantic peak and its political crisis: Garibaldi intends Rome next, which means war with France; Cavour must annex the south by plebiscite and intercept the hero at Teano, where Garibaldi salutes Victor Emmanuel as King of Italy and retires to Caprera with a sack of seed beans. Volunteer war, legitimized after the fact by ballots, is a technique the century will reuse from the Balkans to Cuba.`,
  choices: [
    C('Bless the expedition; annex the south by plebiscite', 'Red shirts conquer; ballots legitimize; Teano reconciles.', (s, n) => { spawnArmySafe(s, n, ownerOf(s, 'naples') === 'SIC' ? 'naples' : (s.provinces && s.provinces.rome ? 'rome' : 'naples'), 4, 'irregular', 'Garibaldi\'s Thousand'); const moved = transferList(s, ['naples', 'palermo', 'sicily', 'bari', 'taranto'], n, 'SIC'); if (alive(s, 'SIC') && provinceCount(s, 'SIC') === 0) N(s, 'SIC').alive = false; P(s, n, 40); LOY(s, n, 0.04); return moved ? 'The Bourbon kingdom collapses and plebiscites ratify annexation. Garibaldi hands over a kingdom and asks for nothing.' : 'The Thousand sail and fight; in this timeline the south\'s transfer is contested and incomplete, but the Bourbon state is mortally wounded.'; }),
    C('Restrain Garibaldi; negotiate with Naples', 'No volunteer wars; diplomacy with the Bourbons.', (s, n) => { RAD(s, n, 0.04); addRel(s, n, 'SIC', 15); addRel(s, n, 'FRA', 10); return 'The expedition is interned and the south stays Bourbon. Nationalists learn to hate Piedmontese caution as much as Austrian rule.'; }),
  ] }),
E({ id: 'ita_plebiscites', category: 'europe', nation: 'any', perNation: true,
  title: 'Plebiscites: Annexation by Ballot',
  trigger: (s, n) => ['SAR', 'ITA'].includes(n) && alive(s, n) && yearBetween(s, 1859, 1867),
  text: () => `Tuscany, Emilia, Sicily, Naples, the Marches: each annexation is ratified by a plebiscite with majorities above ninety percent, organized by the annexing state and denounced as theatre by its enemies. The theatre matters. Plebiscitary annexation converts conquest into national self-determination in the language Europe is learning to speak — the same language the Romanian divans use in 1857 and the Transylvanian Memorandum will use in 1892. It also commits the new Italy to governing southerners who voted, or were voted, into a state whose taxes, conscription, and Piedmontese officials arrive faster than its schools. Brigandage in the south is the plebiscite's shadow.`,
  choices: [
    C('Hold plebiscites; annex and administer', 'Legitimacy by ballot, integration by prefect.', (s, n) => { const moved = transferList(s, ['florence'], n, 'TUS') + transferList(s, ['bologna'], n, 'PAP'); if (alive(s, 'TUS') && provinceCount(s, 'TUS') === 0) N(s, 'TUS').alive = false; P(s, n, 25); LOY(s, n, 0.03); addModifier(s, n, 'plebiscitary_annexation', 'Plebiscitary annexation', 8 * 365, { radicals: -0.02, taxEfficiency: 0.02 }); return (moved ? 'Tuscany and the Romagna vote themselves into Piedmont. ' : '') + 'The ballots are counted and the prefects dispatched. "We have made Italy; now we must make Italians" becomes the governing problem.'; }),
    C('Federal Italy: regions keep their institutions', 'Unity without Piedmontization.', (s, n) => { RAD(s, n, -0.03); P(s, n, 10); addModifier(s, n, 'federal_italy', 'Federal Italy', 10 * 365, { radicals: -0.03, taxEfficiency: -0.02 }); return 'Naples and Florence keep their administrations under one crown. Southern brigandage finds fewer grievances to feed on.'; }),
  ] }),
E({ id: 'ita_roman_question', category: 'europe', nation: 'ITA', major: true,
  title: 'The Roman Question: A Capital Held by France',
  trigger: s => alive(s, 'ITA') && alive(s, 'PAP') && yearBetween(s, 1861, 1872),
  text: () => `Italy is proclaimed with Rome as its declared capital, while French troops garrison the city for the Pope. Garibaldi's attempt in 1862 is stopped by Italian troops at Aspromonte — the national hero shot by the national army to preserve the French alliance. The September Convention of 1864 moves the capital to Florence as a pledge not to take Rome by force. Every Italian government lives or falls on this question: Rome is simultaneously a strategic necessity, a nationalist sacrament, and a quarrel with Catholic Europe. Only a Franco-German war can open the door, which is why Italian diplomacy watches the Rhine as intently as Berlin does.`,
  choices: [
    C('Wait for France to be distracted; prepare to take Rome', 'Patience, then Porta Pia when the garrison sails.', (s, n) => { P(s, n, 10); setFlag(s, 'rome_waiting'); addRel(s, n, 'FRA', 5); return 'The army plans the breach and the diplomats watch Paris. When France marches to the Rhine, Rome\'s garrison will march home.'; }),
    C('Guarantee the Pope\'s Rome permanently', 'Reconcile with the Church; capital at Florence for good.', (s, n) => { igShift(s, n, 'clergy', 15); RAD(s, n, 0.05); addRel(s, n, 'PAP', 25); return 'The Roman Question is settled by surrendering it. Nationalists regard the capital question as a debt unpaid, and collect interest in politics.'; }),
  ] }),
E({ id: 'pru_schleswig_plebiscite', category: 'europe', nation: 'any', perNation: true,
  title: 'Schleswig: The Plebiscite That Never Happened',
  trigger: (s, n) => ['PRU', 'GER', 'DEN'].includes(n) && alive(s, n) && yearBetween(s, 1864, 1872) && fired(s, 'pru_danish_war_1864'),
  text: () => `Northern Schleswig is Danish in speech and sympathy; the Treaty of Prague promises its population a plebiscite on returning to Denmark — a clause Prussia simply never implements, until Versailles imposes it in 1920. The duchies' fate is the national principle applied selectively: Germans are liberated from Danish rule by war, Danes are kept under German rule by administration. Bismarck, who understands nationality as an instrument rather than a faith, sees no contradiction. Copenhagen does, and Danish irredentism becomes a permanent minor key in northern diplomacy.`,
  choices: [
    C('Hold the plebiscite; return Danish Schleswig', 'Nationality honoured even when inconvenient.', (s, n) => { addRel(s, 'DEN', 'PRU', 25); addRel(s, 'DEN', 'GER', 25); P(s, n, 8); return 'Northern Schleswig votes itself back to Denmark. German nationalists rage; Europe notes a great power keeping a treaty clause.'; }),
    C('Keep all Schleswig; Germanize the north', 'The plebiscite clause is filed and forgotten.', (s, n) => { addRel(s, 'DEN', 'PRU', -25); RAD(s, n, 0.02); return 'Danish schools and newspapers are policed in Aabenraa and Haderslev. The grievance outlives the empire that created it.'; }),
  ] }),
E({ id: 'pru_gross_vs_klein', category: 'europe', nation: 'PRU', major: true, aiWeights: [0.85, 0.10, 0.05],
  title: '1866: Grossdeutschland or Kleindeutschland?',
  trigger: s => alive(s, 'PRU') && !alive(s, 'GER') && yearBetween(s, 1865, 1870) &&
    (fired(s, 'pru_austro_prussian_1866') || atWarWith(s, 'PRU', 'AUS') || year(s) >= 1867),
  text: () => `The oldest German question takes institutional form. Grossdeutschland — a Greater Germany including Austria's German lands, historically the Frankfurt liberals' and Vienna's formula — means a Catholic, Habsburg-weighted empire stretching to Trieste and Galicia, ungovernable by Berlin. Kleindeutschland — a Lesser Germany excluding Austria — means Prussian hegemony, a Protestant-majority industrial state, and Austria pushed south-east into the Balkans. Bismarck's answer is Kleindeutschland achieved by expelling Austria in 1866 while sparing her territory, so she can be an ally later. The alternative is not fantasy: a victorious Austria in 1866, or a negotiated dualism, produces a different Europe — one where the Balkan rivalry is internal to a German super-state.`,
  choices: [
    C('Kleindeutschland: Austria excluded, Prussia hegemon', 'Bismarck\'s road: North German Confederation, then empire.', (s, n) => { P(s, n, 30); addModifier(s, n, 'north_german_conf', 'North German Confederation', 8 * 365, { militaryMorale: 0.05, production: 0.03 }); setFlag(s, 'kleindeutschland'); return 'Austria is expelled from Germany and compensated with a free hand in the Balkans. The southern states are next.'; }),
    C('Grossdeutschland: unite with Austria', 'One German empire from the North Sea to the Adriatic.', (s, n) => { const ok = alive(s, 'AUS') && formNationSafe(s, ['PRU', 'AUS'], 'GER'); if (alive(s, 'GER')) { P(s, 'GER', 60); RAD(s, 'GER', 0.05); } return ok ? 'Berlin and Vienna merge into a Greater Germany. Europe confronts a colossus of eighty million, and every chancellery reaches for its alliance files.' : 'The Greater German proclamation cannot be enforced against Habsburg particularism in this timeline; Kleindeutschland remains the practical road.'; }),
    C('Dualism: two German powers indefinitely', 'Prussian north, Austrian south, shared confederation.', (s, n) => { addRel(s, n, 'AUS', 20); P(s, n, 5); return 'The German Confederation creaks on. Nationalists in both halves regard dualism as an armistice, not a settlement.'; }),
  ] }),
E({ id: 'ngc_formation', category: 'europe', nation: 'PRU', major: true,
  title: '1867: The North German Confederation',
  trigger: s => alive(s, 'PRU') && !alive(s, 'GER') && yearBetween(s, 1866, 1871) && getFlag(s, 'kleindeutschland'),
  text: () => `North of the Main, Prussia annexes Hanover, Hesse, Nassau, and Frankfurt and federates the rest into the North German Confederation: universal male suffrage for its Reichstag, a Prussian chancellor, common army, post, and customs. It is the German Empire in all but name and southern membership — Bismarck's waiting room, designed so that Bavaria, Württemberg, and Baden can join a going concern rather than negotiate a new state. The constitution's authoritarian executive paired with democratic suffrage is Bismarck's signature: the people vote, the Kaiser and chancellor govern. (Modelled as a modifier and flag rather than a separate nation, so Prussia remains the unification core.)`,
  choices: [
    C('Found the Confederation; court the south', 'Annexations, federation, and defensive treaties with Munich and Stuttgart.', (s, n) => { P(s, n, 35); addModifier(s, n, 'north_german_conf', 'North German Confederation', 10 * 365, { militaryMorale: 0.05, production: 0.04 }); setFlag(s, 'ngc'); addRel(s, n, 'BAV', 15); addRel(s, n, 'WUR', 15); return 'The Confederation functions as a state. Southern particularists negotiate terms; French diplomats negotiate against the inevitable.'; }),
    C('Annex the north outright into Prussia', 'No federation, no Reichstag: Greater Prussia.', (s, n) => { RAD(s, n, 0.04); P(s, n, 15); addModifier(s, n, 'greater_prussia', 'Greater Prussia', 8 * 365, { militaryMorale: 0.04, radicals: 0.02 }); return 'Hanoverians and Frankfurters become Prussian subjects by decree. The south, watching, resolves to keep its distance.'; }),
  ] }),
E({ id: 'south_german_states_join', category: 'europe', nation: 'any', perNation: true, major: true,
  title: 'The Southern States: Munich, Stuttgart, Karlsruhe Decide',
  trigger: (s, n) => ['PRU', 'GER', 'BAV', 'WUR'].includes(n) && alive(s, n) && yearBetween(s, 1867, 1874) &&
    (getFlag(s, 'ngc') || atWarWith(s, 'PRU', 'FRA') || alive(s, 'GER')),
  text: () => `Bavaria, Württemberg, and Baden weigh particularism — their kings, armies, railways, and Catholic majorities — against national enthusiasm and the French threat on the Rhine. Bismarck buys them with reserved rights: Bavaria keeps its army in peacetime, its railways, its beer tax. The Franco-Prussian War settles the argument in the act of fighting it; southern contingents march under Prussian command and southern parliaments vote accession amid victory. German unification is thus a negotiated federation wrapped in a war of national defence, which is why its constitution preserves state rights the Empire will spend fifty years hollowing out.`,
  choices: [
    C('Accession with reserved rights', 'The south joins; Bavaria keeps its army and beer tax.', (s, n) => { const core = alive(s, 'GER') ? 'GER' : 'PRU'; if (core === 'GER') formNationSafe(s, ['BAV','WUR','HAN','SAX'].filter(id => alive(s, id) && id !== s.player), 'GER'); P(s, core, 30); LOY(s, core, 0.04); setFlag(s, 'south_joined'); addRel(s, core, 'BAV', 20); return 'Munich and Stuttgart sign the accession treaties. Germany is now a question of proclamation, not of borders.'; }),
    C('Southern confederation under French guarantee', 'A third Germany between Berlin and Vienna.', (s, n) => { addRel(s, 'BAV', 'FRA', 25); addRel(s, 'PRU', 'FRA', -20); RAD(s, n, 0.03); return 'The south organizes separately under French protection. Bismarck files the arrangement under problems a war can solve.'; }),
  ] }),
E({ id: 'fra_defeat_republic_1871', category: 'europe', nation: 'FRA', major: true,
  title: '1870-71: Sedan, Siege, and the Third Republic',
  trigger: s => alive(s, 'FRA') && yearBetween(s, 1870, 1875) &&
    (fired(s, 'pru_franco_prussian_1870') || atWarWith(s, 'FRA', 'PRU') || atWarWith(s, 'FRA', 'GER')),
  text: () => `Napoleon III is captured at Sedan with an entire army; Paris proclaims the Republic, endures a four-month siege and bombardment, and Gambetta escapes by balloon to raise provincial armies that fight on past the point of hope. The peace costs Alsace-Lorraine and five billion francs, paid off with astonishing speed by a thrifty, furious France. The Third Republic is born of defeat and will outlast every French regime since 1789, because monarchists cannot agree on a king and republicans learn to govern. Its founding emotions — revenge for 1871, fear of Parisian revolution — structure French politics until 1914, and its Russian alliance, when it comes, is Sedan's grandchild.`,
  choices: [
    C('Proclaim the Republic; pay and rebuild', 'Indemnity, army reform, and revenge deferred to diplomacy.', (s, n) => { T(s, n, -180); RAD(s, n, -0.03); P(s, n, 22); addModifier(s, n, 'third_republic', 'Third Republic', 22 * 365, { radicals: -0.03, production: 0.045, research: 0.1 }); setFlag(s, 'fra_defeated_1871'); return 'The Republic pays the indemnity early and reforms the army. Alsace-Lorraine is draped in mourning in every schoolroom map.'; }),
    C('Restore a monarchy: order after catastrophe', 'Legitimists and Orleanists bargain over a throne.', (s, n) => { RAD(s, n, 0.05); igShift(s, n, 'landowners', 10); igShift(s, n, 'clergy', 10); setFlag(s, 'fra_defeated_1871'); return 'The monarchist majority discovers its candidate will not accept the tricolour. The Republic survives by its enemies\' disagreements.'; }),
  ] }),
E({ id: 'balkan_independence_wars', category: 'europe', nation: 'OTT', major: true,
  title: '1875-78: The Balkan Independence Wars',
  trigger: s => alive(s, 'OTT') && yearBetween(s, 1874, 1882) &&
    (alive(s, 'SRB') || alive(s, 'GRE') || alive(s, 'ROM') || alive(s, 'WAL')),
  text: () => `Herzegovina rises in 1875, Bulgaria in 1876 — suppressed with massacres that Gladstone's pamphlets make a European scandal — and Serbia, Montenegro, Romania, and finally Russia go to war. The Ottoman army fights better than its reputation (Plevna holds for five months) and loses anyway to numbers and Russian weight. San Stefano would have created a Greater Bulgaria to the Aegean; Berlin cuts it back, but Serbia, Montenegro, and Romania emerge independent, Bulgaria autonomous, Bosnia under Austrian occupation. Ottoman Europe, which in 1836 reached the Danube, now holds Thrace, Macedonia, and Albania — a rump whose remaining provinces every neighbour claims. The majority of the Balkans is lost by 1878, a generation before the final wars.`,
  choices: [
    C('Fight, then accept the Berlin revision', 'Plevna, then congress: independence recognized, Bulgaria cut down.', (s, n) => {
      for (const [p, to] of [['skopje', 'SRB'], ['salonica', 'GRE'], ['ioannina', 'GRE'], ['podgorica', 'MNE'], ['constanta', 'ROM'], ['tulcea', 'ROM']])
        if (ownerOf(s, p) === 'OTT' && alive(s, to)) transferProvince(s, p, to);
      if (!alive(s, 'BUL')) { formNationSafe(s, [], 'BUL'); if (alive(s, 'BUL')) for (const p of ['sofia', 'plovdiv', 'varna', 'ruse']) if (ownerOf(s, p) === 'OTT') transferProvince(s, p, 'BUL'); }
      WE(s, n, 0.08); P(s, n, -25); addModifier(s, n, 'balkan_losses', 'Balkan losses', 15 * 365, { radicals: 0.03 });
      return 'Serbia, Romania, and Montenegro are independent, Bulgaria autonomous, Bosnia occupied. The empire retrenches to Thrace and Macedonia.';
    }),
    C('Crush the risings; defy Russia and the congress', 'No independence, no Bulgaria, war with everyone.', (s, n) => { WE(s, n, 0.1); RAD(s, n, 0.06); if (alive(s, 'RUS')) declareWarSafe(s, 'RUS', n, 'humiliate'); addRel(s, n, 'GBR', -20); return 'The Porte refuses the settlement and keeps its garrisons. Europe contemplates enforcing the map by coalition.'; }),
  ] }),
E({ id: 'greco_turkish_war_1897', category: 'europe', nation: 'GRE', major: true,
  title: '1897: The Greco-Turkish War — Crete and Thessaly',
  trigger: s => alive(s, 'GRE') && alive(s, 'OTT') && yearBetween(s, 1896, 1900),
  text: () => `Crete's Christians revolt against Ottoman rule and Greece, swept by nationalist fervour and the Ethniki Etaireia, lands troops and declares union; the powers blockade Crete and impose autonomy, while the Ottoman army, German-trained, routs the Greeks in Thessaly in thirty days. Greece pays an indemnity and accepts international financial control; Crete becomes autonomous under a Greek prince, union deferred to 1913. The war teaches Athens that the Megali Idea requires a modern army and great-power patrons, lessons applied in the Balkan Wars — and teaches the Porte that its army, reformed, can still beat a Balkan neighbour, if not a coalition.`,
  choices: [
    C('War for Crete and Thessaly', 'National enthusiasm against a reformed Ottoman army.', (s, n) => { declareWarSafe(s, n, 'OTT', 'annex_state'); mobilizeSafe(s, n); WE(s, n, 0.06); P(s, n, -12); T(s, n, -80); return 'Thessaly is overrun in a month and the powers impose peace. Crete gains autonomy; Greece gains a financial commission.'; }),
    C('Accept Cretan autonomy; reform the army first', 'The Megali Idea postponed to competence.', (s, n) => { P(s, n, 8); addModifier(s, n, 'greek_army_reform', 'Greek army reform', 10 * 365, { militaryMorale: 0.04 }); return 'Greece swallows the humiliation and hires French instructors. The next war will be fought differently.'; }),
  ] }),
E({ id: 'fra_paris_commune', category: 'europe', nation: 'FRA', major: true,
  title: '1871: The Paris Commune',
  trigger: s => alive(s, 'FRA') && yearBetween(s, 1870, 1874) &&
    (getFlag(s, 'fra_defeated_1871') || fired(s, 'pru_franco_prussian_1870') ||
     atWarWith(s, 'FRA', 'PRU') || atWarWith(s, 'FRA', 'GER') ||
     (s.provinces && s.provinces.paris && ownerOf(s, 'paris') !== 'FRA')) &&
    (radicalsOf(s, 'FRA') >= 8 || igClout(s, 'FRA', 'trade_unions') >= 8 || pressure(s, 'FRA') >= 14),
  text: () => `Defeat, siege, and a National Assembly of rural monarchists at Versailles that ends the rent moratorium and moves the capital out of Paris: the ingredients are exact. When Thiers sends troops to seize the National Guard's cannon on Montmartre, Paris rises and elects the Commune — a municipal socialist republic that separates church and state, remits rents, and arms its workers, while Prussian troops watch from the eastern forts. Versailles besieges its own capital; the Bloody Week of May 1871 kills perhaps twenty thousand Communards. The Commune becomes socialism's martyrology and the French bourgeoisie's nightmare, quoted in every later argument about what Parisian workers might do. It happens only here, only after this defeat: no Sedan, no Commune.`,
  choices: [
    C('Besiege Paris: Versailles restores order', 'The Bloody Week; the Commune crushed, socialism martyred.', (s, n) => { spawnArmySafe(s, n, 'paris', 5, 'irregular', 'Communard National Guard'); if (s.provinces && s.provinces.paris) s.provinces.paris.occupation = 0.6; popLoss(s, ['paris'], 0.05); RAD(s, n, 0.06); igShift(s, n, 'trade_unions', -15, -0.05); igShift(s, n, 'landowners', 10); addModifier(s, n, 'commune_crushed', 'Commune crushed', 8 * 365, { radicals: 0.03 }); return 'Versailles troops retake Paris street by street. The Père Lachaise wall becomes a pilgrimage site; the Republic is saved for property.'; }),
    C('Negotiate: municipal autonomy and amnesty', 'Paris governs itself; the Republic avoids civil war.', (s, n) => { RAD(s, n, -0.05); igShift(s, n, 'trade_unions', 15, 0.04); igShift(s, n, 'landowners', -12); addModifier(s, n, 'commune_compromise', 'Commune compromise', 10 * 365, { radicals: -0.04 }); return 'Thiers swallows municipal socialism to avoid a second siege. France acquires a Parisian autonomy its provinces immediately demand for themselves.'; }),
    C('Amnesty and social reform from Versailles', 'Concede the programme, dissolve the Commune by ballot.', (s, n) => { T(s, n, -80); RAD(s, n, -0.04); igShift(s, n, 'trade_unions', 10, 0.03); setLaw(s, n, 'labor', 'workers_protections'); return 'Rent relief, secular schools, and amnesty dissolve the Commune into elections. The martyrology is denied its martyrs.'; }),
  ] }),
];

// ================= AMERICAS =================
const SOUTHERN_PROVINCES = ['richmond', 'atlanta', 'charleston', 'new_orleans', 'nashville', 'memphis',
  'savannah', 'mobile', 'jackson', 'little_rock', 'dallas', 'houston', 'austin', 'montgomery', 'raleigh', 'columbia'];
const AMERICAS_EVENTS = [
E({ id: 'usa_texas_annexation', category: 'americas', nation: 'USA', major: true,
  title: '1845: Texas — Annexation and the Mexican Claim',
  trigger: s => alive(s, 'USA') && yearBetween(s, 1843, 1850) &&
    (alive(s, 'TEX') || ownsAny(s, 'TEX', ['austin', 'houston']) || (alive(s, 'MEX') && year(s) >= 1845)),
  text: () => `Texas won independence from Mexico at San Jacinto in 1836 and has sought American annexation ever since; Mexico has never recognized the loss and warns that annexation means war. For Washington the question is sectional as much as territorial: Texas enters as a slave state, upsetting the Senate balance the Missouri Compromise froze, which is why annexation was shelved for a decade. Polk's expansionist mandate forces it. The border dispute — Rio Grande versus Nueces — gives both sides a casus belli they can present as defence. Every later crisis over slavery in the territories begins here, because expansion keeps asking the question the compromises exist to postpone: will new land be slave or free?`,
  choices: [
    C('Annex Texas as a slave state', 'Statehood now; Mexico protests and mobilizes.', (s, n) => { if (alive(s, 'TEX')) formNationSafe(s, ['TEX'], 'USA'); else transferList(s, ['austin', 'houston'], 'USA', 'MEX'); P(s, n, 20); RAD(s, n, 0.03); addRel(s, n, 'MEX', -40); setFlag(s, 'texas_annexed'); return 'Texas enters the Union and the Senate balance tilts. Mexico breaks relations and moves troops to the Rio Grande.'; }),
    C('Decline annexation; guarantee Texan independence', 'A buffer republic; no new slave state, no war.', (s, n) => { addRel(s, n, 'TEX', 25); addRel(s, n, 'MEX', 5); RAD(s, n, -0.02); return 'Texas stays a republic under American guarantee. Expansionists rage; the sectional balance survives another decade.'; }),
    C('Annex Texas as a free state', 'Statehood without slavery: the South explodes.', (s, n) => { if (alive(s, 'TEX')) formNationSafe(s, ['TEX'], 'USA'); RAD(s, n, 0.08); igShift(s, n, 'landowners', -20); addRel(s, n, 'MEX', -30); setFlag(s, 'texas_annexed'); return 'Texas enters free and Southern senators talk nullification. The sectional crisis arrives fifteen years early.'; }),
  ] }),
E({ id: 'usa_oregon_question', category: 'americas', nation: 'USA', major: true,
  title: '1846: Oregon — Fifty-Four Forty or Fight?',
  trigger: s => alive(s, 'USA') && alive(s, 'GBR') && yearBetween(s, 1844, 1850),
  text: () => `American settlers pour into the Willamette Valley while the Hudson's Bay Company runs the Columbia trade; joint occupation since 1818 is collapsing under demography. Expansionists demand the whole coast to 54°40', the Alaska panhandle line, which means war with Britain — the one power the United States cannot fight while also confronting Mexico. Polk, who bluffed on Oregon to win the Northwest, settles at the 49th parallel in 1846. The episode teaches the era's rule: American expansion proceeds fastest where the opponent is weak (Mexico, Spain) and negotiates where it is strong (Britain), a selectivity later dressed as Manifest Destiny's inevitability.`,
  choices: [
    C('Compromise at the 49th parallel', 'The Northwest without a British war.', (s, n) => { transferList(s, ['seattle'], n, 'GBR'); P(s, n, 15); addRel(s, n, 'GBR', 15); migrationShift(s, n, 30, 'Oregon Trail migration'); return 'The border is drawn at 49 degrees and settlers flood the Willamette and Puget Sound. Britain keeps Vancouver Island and the peace.'; }),
    C('Fifty-four forty or fight', 'Demand the whole coast; risk war with Britain.', (s, n) => { P(s, n, 10); RAD(s, n, 0.03); addRel(s, n, 'GBR', -40); if (hashChance(s, n, 'oregon_war', 0.5)) declareWarSafe(s, n, 'GBR', 'annex_state'); return 'The slogan outruns the navy. London reinforces Canada and Washington discovers the price of bluffing a sea power.'; }),
  ] }),
E({ id: 'usa_mexican_american_war', category: 'americas', nation: 'USA', major: true,
  title: '1846: War with Mexico — California, New Mexico, the Rio Grande',
  trigger: s => alive(s, 'USA') && alive(s, 'MEX') && yearBetween(s, 1845, 1852) &&
    (getFlag(s, 'texas_annexed') || rel(s, 'USA', 'MEX') <= -20 || year(s) >= 1847),
  text: () => `Polk sends Taylor into the disputed Nueces-Rio Grande strip; Mexican cavalry ambushes an American patrol; Congress declares war on a message claiming American blood on American soil — a claim a young Illinois congressman named Lincoln challenges with his "spot resolutions." The war that follows is a demonstration of industrial-age logistics against a brave but bankrupt opponent: Scott lands at Veracruz and marches on Mexico City, Kearny takes New Mexico and California almost without battle, and the Treaty of Guadalupe Hidalgo (1848) cedes half of Mexico's territory for fifteen million dollars. Ulysses Grant, who fought in it, later called it one of the most unjust wars ever waged by a stronger against a weaker nation — and noted that the Civil War was its punishment, since every acre won reopened the slavery question.`,
  choices: [
    C('War for California, New Mexico, and the Rio Grande border', 'Scott to Mexico City; Kearny to Santa Fe and Monterey.', (s, n) => { declareWarSafe(s, n, 'MEX', 'annex_state'); mobilizeSafe(s, n); spawnArmySafe(s, n, 'new_orleans', 4, 'infantry', 'Army of Occupation'); P(s, n, 15); INF(s, n, 8); return 'American columns converge on Mexico City, Santa Fe, and California. Mexico fights hard at Buena Vista and Churubusco and loses anyway.'; }),
    C('Negotiate: buy California, settle the border', 'Cash instead of conquest; expansionists furious.', (s, n) => { T(s, n, -120); transferList(s, ['san_francisco', 'los_angeles'], n, 'MEX'); addRel(s, n, 'MEX', 10); P(s, n, 8); return 'Mexico sells California and accepts the Rio Grande line. The republic gains a Pacific coast without a war of conquest on its conscience.'; }),
    C('No expansion: respect the Nueces border', 'Texas contained; Manifest Destiny denied.', (s, n) => { RAD(s, n, 0.04); addRel(s, n, 'MEX', 20); return 'Washington withdraws to the Nueces. California stays Mexican, gold and all, and American expansion turns north or inward.'; }),
  ] }),
E({ id: 'usa_guadalupe_hidalgo', category: 'americas', nation: 'USA', major: true,
  title: '1848: Guadalupe Hidalgo — Half of Mexico',
  trigger: s => alive(s, 'USA') && alive(s, 'MEX') && yearBetween(s, 1847, 1854) &&
    (atWarWith(s, 'USA', 'MEX') || fired(s, 'usa_mexican_american_war')),
  text: () => `The treaty cedes California, Nevada, Utah, Arizona, New Mexico, and parts of Colorado and Wyoming — over half a million square miles — for fifteen million dollars and the assumption of claims. Gold is discovered at Sutter's Mill days before the signing, making California instantly the prize of the continent. The domestic consequence dwarfs the foreign one: the Wilmot Proviso's demand to ban slavery in the cession, the Compromise of 1850, the Kansas-Nebraska Act, and the rise of a Republican Party dedicated to containment all follow from deciding what these acres will be. Mexico, meanwhile, loses its north and gains a permanent national grievance that shapes its politics toward the United States for a century.`,
  choices: [
    C('Ratify the cession; pay the indemnity', 'California and the Southwest enter the Union\'s future.', (s, n) => { const moved = transferList(s, ['san_francisco', 'los_angeles', 'santa_fe', 'denver'], n, 'MEX'); T(s, n, -100); P(s, n, 30); RAD(s, n, 0.04); endWarSafe(s, n, 'MEX'); addRel(s, n, 'MEX', -20); migrationShift(s, n, 50, 'Gold Rush migration'); return moved ? 'The cession is ratified and the Gold Rush floods California. Congress immediately begins fighting over whether the new land will be slave or free.' : 'The treaty is signed; on the ground the transfer is contested in this timeline, but the claim and the Gold Rush are real.'; }),
    C('All Mexico movement: annex the whole republic', 'Expansionists demand everything; occupation without end.', (s, n) => { INF(s, n, 20); RAD(s, n, 0.07); WE(s, n, 0.06); addRel(s, n, 'MEX', -50); return 'Annexing eight million Catholic Spanish-speakers breaks the sectional arithmetic and the occupation budget alike. The movement collapses under its own implications.'; }),
  ] }),
E({ id: 'usa_manifest_destiny', category: 'americas', nation: 'USA',
  title: 'Manifest Destiny: The Ideology of Expansion',
  trigger: s => alive(s, 'USA') && yearBetween(s, 1845, 1860),
  text: () => `John O'Sullivan's phrase of 1845 — America's "manifest destiny to overspread the continent allotted by Providence" — gives expansion a theology. It justifies Texas, Oregon, California, and filibuster expeditions against Cuba and Nicaragua, and it fuses with slavery's expansion and free-soil homesteading alike: both sections want the West, for opposite labour systems. Native nations stand in the way of both, and the century's policy toward them — removal, treaty-breaking, reservation, allotment — is the domestic face of the same doctrine. A republic founded on consent governs a continent acquired largely without it; the contradiction is managed by not counting the dispossessed as part of the political nation.`,
  choices: [
    C('Embrace Manifest Destiny', 'Continental republic, coast to coast, whatever the cost to others.', (s, n) => { P(s, n, 20); INF(s, n, 6); migrationShift(s, n, 40, 'Westward migration'); addModifier(s, n, 'manifest_destiny', 'Manifest Destiny', 15 * 365, { growth: 0.02, militaryMorale: 0.02 }); return 'Settlers, railroads, and cavalry move west in that order and then together. The map fills in; the treaties do not survive contact with it.'; }),
    C('A republic of limited extent', 'Consolidate; no filibusters, no new conquests.', (s, n) => { RAD(s, n, 0.03); addRel(s, n, 'MEX', 15); addRel(s, n, 'GBR', 10); return 'Washington renounces further annexation. Expansionists call it national decline; the Treasury and the Army call it sanity.'; }),
  ] }),
E({ id: 'usa_gadsden_purchase', category: 'americas', nation: 'USA',
  title: '1853: The Gadsden Purchase',
  trigger: s => alive(s, 'USA') && alive(s, 'MEX') && yearBetween(s, 1852, 1858),
  text: () => `A southern transcontinental railroad needs a low, snow-free route through what is now southern Arizona and New Mexico, still Mexican. James Gadsden negotiates the purchase for ten million dollars — Santa Anna, desperate for cash, sells; the Senate trims the area and the price. It is the last major continental acquisition, and its modesty is instructive: after 1848, expansion by purchase from a weakened neighbour is acceptable, expansion by war is a sectional crisis. The railroad, when built, will be a northern one anyway, the Civil War having settled which section's route the nation builds first.`,
  choices: [
    C('Buy the strip for the railroad route', 'Ten million for southern Arizona and New Mexico.', (s, n) => { T(s, n, -60); transferList(s, ['tucson', 'el_paso'], n, 'MEX'); addRel(s, n, 'MEX', 5); P(s, n, 8); return 'The border is straightened and the railroad surveyors follow. Santa Anna spends the money and falls anyway.'; }),
    C('Decline: no more Mexican land', 'The border stands where Guadalupe Hidalgo left it.', (s, n) => { addRel(s, n, 'MEX', 10); return 'The purchase is refused. Southern railroad promoters curse the Senate and wait for a war to settle routes.'; }),
  ] }),
E({ id: 'usa_native_resistance', category: 'americas', nation: 'USA', once: false, cooldownYears: 7,
  title: 'The Frontier Wars: Native Resistance',
  trigger: s => alive(s, 'USA') && year(s) >= 1840 && year(s) <= 1890 &&
    (hashChance(s, 'USA', 'native_wars', 0.11) || pressure(s, 'USA') >= 14),
  text: () => `Expansion is not settlement of empty land. The Comanche control the southern plains horse economy; the Sioux, Cheyenne, and Arapaho contest the northern plains and the Bozeman Trail; the Apache raid across the new Mexican border; the Nez Perce will fight a thousand-mile retreat in 1877. The United States answers with a sequence of treaties it breaks when gold or railroads demand, winter campaigns against villages, and the deliberate destruction of the buffalo herds that feed plains independence. The cost is real on both sides — Little Bighorn destroys Custer's command in 1876 — but the demographic and industrial arithmetic is one-directional. Honest accounting calls this conquest; the era calls it pacification.`,
  choices: [
    C('Army campaigns and reservation policy', 'Cavalry, winter offensives, and forced concentration.', (s, n) => { T(s, n, -90); INF(s, n, 5); popLoss(s, ['denver', 'santa_fe'], 0.02); addModifier(s, n, 'frontier_wars', 'Frontier wars', 6 * 365, { militaryMorale: 0.02, growth: 0.01 }); return 'The plains are cleared for railroads and cattle at the price of broken treaties and destroyed herds. Resistance continues in smaller, sadder wars.'; }),
    C('Honour the treaties; police the settlers', 'Keep the permanent Indian frontier; arrest trespassing miners.', (s, n) => { RAD(s, n, 0.04); P(s, n, 5); migrationShift(s, n, -10, 'Frontier restraint'); return 'Federal troops evict white trespassers from treaty land, to frontier fury. Native nations keep a homeland; expansion slows to negotiation speed.'; }),
  ] }),
E({ id: 'usa_sectional_crisis', category: 'americas', nation: 'USA', major: true, aiWeights: [0.30, 0.60, 0.10],
  title: '1850-60: The Sectional Crisis — Slave State, Free State',
  trigger: s => alive(s, 'USA') && !alive(s, 'CSA') && yearBetween(s, 1850, 1862) &&
    (hasSlavery(s, 'USA') || radicalsOf(s, 'USA') >= 8 || year(s) >= 1856),
  text: () => `Every territory forces the same Senate arithmetic. The Compromise of 1850 admits California free and strengthens the Fugitive Slave Act; Kansas-Nebraska (1854) repeals the Missouri line and produces Bleeding Kansas, where settlers shoot each other over the labour system of a future state; Dred Scott (1857) declares Congress cannot ban slavery in the territories; John Brown raids Harpers Ferry in 1859 to arm a slave insurrection. The parties that managed the question by evasion — Whigs, then Democrats — shatter, and a Republican Party pledged to containment wins the presidency in 1860 without a single Southern electoral vote. The crisis is not a misunderstanding: two labour systems, two expansion programmes, and one federal government cannot indefinitely share a continent.`,
  choices: [
    C('Compromise again: Crittenden-style guarantees', 'Protect slavery where it is; buy another decade.', (s, n) => { RAD(s, n, -0.03); igShift(s, n, 'landowners', 10); addModifier(s, n, 'sectional_compromise', 'Sectional compromise', 8 * 365, { radicals: -0.02 }); setFlag(s, 'sectional_compromise'); return 'Guarantees are entrenched and the crisis cools. Abolitionists call it surrender; unionists call it the price of the republic.'; }),
    C('Containment: no slavery in the territories', 'The Republican platform; the South reads it as a death sentence.', (s, n) => { RAD(s, n, 0.06); igShift(s, n, 'intelligentsia', 12); igShift(s, n, 'landowners', -15); setFlag(s, 'containment_platform'); return 'Containment wins the North and convinces the cotton states that their future in the Union is a shrinking minority. Secession conventions begin to be discussed openly.'; }),
    C('Popular sovereignty in every territory', 'Let settlers decide; Kansas decides with rifles.', (s, n) => { RAD(s, n, 0.05); popLoss(s, ['st_louis', 'chicago'], 0.01); return 'Settlers flood Kansas from both sections, armed. Popular sovereignty produces a small civil war as a rehearsal for the large one.'; }),
  ] }),
E({ id: 'usa_civil_war_secession', category: 'americas', nation: 'USA', major: true, aiWeights: [0.85, 0.10, 0.05],
  title: '1861: Secession — The Confederate States',
  trigger: s => alive(s, 'USA') && !alive(s, 'CSA') && yearBetween(s, 1858, 1880) &&
    // Slavery persisting + a real slave-state bloc in the Union is enough:
    // the slave/free balance, not radicals alone, drives secession.
    ((hasSlavery(s, 'USA') && SOUTHERN_PROVINCES.filter(p => owns(s, 'USA', p)).length >= 4) ||
     getFlag(s, 'containment_platform') || radicalsOf(s, 'USA') >= 10) &&
    (year(s) >= 1861 || (year(s) === 1860 && hashChance(s, 'USA', 'secession', 0.05))),
  text: () => `South Carolina secedes in December 1860, six more cotton states follow, and a Confederate government forms at Montgomery, then Richmond, under Jefferson Davis. Its vice-president Alexander Stephens declares slavery the cornerstone of the new state — a candour later Lost Cause memory will labour to forget. Lincoln's inaugural promises not to interfere with slavery where it exists but to hold federal property; Confederate batteries fire on Fort Sumter in April 1861, and four more states, including Virginia, secede rather than coerce their neighbours. The war that follows kills some 750,000 soldiers, emancipates four million people, and decides whether the American republic is one nation or a league dissoluble at will. The armies begin as militia enthusiasms; they end as industrial organizations.`,
  choices: [
    C('The Union will be preserved: war for restoration', 'CSA forms; defecting regiments join it; the North mobilizes.', (s, n) => {
      const provs = SOUTHERN_PROVINCES.filter(p => owns(s, 'USA', p));
      formNationSafe(s, ['USA'], 'CSA', provs.length ? provs : SOUTHERN_PROVINCES, 'USA');
      if (alive(s, 'CSA')) { setLaw(s, 'CSA', 'slavery', 'slavery_allowed'); defectArmies(s, 'USA', 'CSA', 0.35, provs);
        spawnArmySafe(s, 'CSA', 'richmond', 5, 'infantry', 'Army of Northern Virginia');
        spawnArmySafe(s, 'CSA', 'atlanta', 3, 'infantry', 'Army of Tennessee');
        declareWarSafe(s, 'USA', 'CSA', 'annex_state'); mobilizeSafe(s, 'USA'); mobilizeSafe(s, 'CSA'); }
      spawnArmySafe(s, 'USA', 'washington', 5, 'infantry', 'Army of the Potomac');
      WE(s, n, 0.05); LOY(s, n, 0.04);
      return 'Fort Sumter falls and Lincoln calls for volunteers. The Confederacy is a real state with real armies; restoring the Union will take four years and three-quarters of a million lives.';
    }),
    C('Let the cotton states go in peace', 'No coercion; two republics on one continent.', (s, n) => {
      const provs = SOUTHERN_PROVINCES.filter(p => owns(s, 'USA', p));
      formNationSafe(s, ['USA'], 'CSA', provs.length ? provs : SOUTHERN_PROVINCES, 'USA');
      if (alive(s, 'CSA')) setLaw(s, 'CSA', 'slavery', 'slavery_allowed');
      P(s, n, -30); RAD(s, n, 0.05); addRel(s, n, 'CSA', -10);
      return 'Secession is accepted and the Confederacy takes its place among nations, slavery intact. The continent now has two republics and a permanent border question.';
    }),
    C('Last compromise: constitutional guarantees for slavery', 'Entrench slavery forever to save the Union now.', (s, n) => { RAD(s, n, -0.02); igShift(s, n, 'landowners', 15); igShift(s, n, 'intelligentsia', -15); addModifier(s, n, 'sectional_compromise', 'Sectional compromise', 10 * 365, { radicals: -0.02 }); setFlag(s, 'secession_averted'); return 'The guarantees pass and the secession conventions adjourn. The Union survives with slavery constitutionally armoured — a peace whose price is paid by four million people.'; }),
  ] }),
E({ id: 'usa_secession_renewed', category: 'americas', nation: 'USA', major: true,
  title: 'The Secession Crisis Returns',
  trigger: s => alive(s, 'USA') && !alive(s, 'CSA') && yearBetween(s, 1862, 1885) &&
    hasSlavery(s, 'USA') && (getFlag(s, 'secession_averted') || getFlag(s, 'sectional_compromise') ||
      getFlag(s, 'containment_platform')),
  text: () => `Compromises postpone; they do not repeal arithmetic. Free states keep entering the Union, the cotton states' Senate veto keeps shrinking, and a new generation of Southern politicians concludes that the guarantees of the last settlement are wasting assets. Secession talk returns, now with the knowledge of how the last crisis was managed and what mobilization requires. The question is the same as 1861 with the dates changed: coercion, separation, or another purchase of time at slavery's price.`,
  choices: [
    C('Secession and war, a decade late', 'The Confederacy forms; the Union fights for restoration.', (s, n) => { const provs = SOUTHERN_PROVINCES.filter(p => owns(s, 'USA', p)); formNationSafe(s, ['USA'], 'CSA', provs.length ? provs : SOUTHERN_PROVINCES, 'USA'); if (alive(s, 'CSA')) { setLaw(s, 'CSA', 'slavery', 'slavery_allowed'); defectArmies(s, 'USA', 'CSA', 0.35, provs); spawnArmySafe(s, 'CSA', 'richmond', 5, 'infantry', 'Army of Northern Virginia'); declareWarSafe(s, 'USA', 'CSA', 'annex_state'); mobilizeSafe(s, 'USA'); } return 'The delayed war arrives with breech-loaders and railroads on both sides. The issues have not aged; the weapons have.'; }),
    C('Buy time again', 'More guarantees, more postponement.', (s, n) => { RAD(s, n, 0.03); addModifier(s, n, 'sectional_compromise', 'Sectional compromise', 10 * 365, { radicals: -0.01 }); return 'Another settlement, another decade. Everyone under forty understands the bill is still coming.'; }),
  ] }),
E({ id: 'usa_emancipation_proclamation', category: 'americas', nation: 'USA', major: true,
  title: '1863: The Emancipation Proclamation',
  trigger: s => alive(s, 'USA') && alive(s, 'CSA') && yearBetween(s, 1861, 1867) && hasSlavery(s, 'USA'),
  text: () => `Lincoln, having waited for a military success to avoid the appearance of desperation, issues the preliminary proclamation after Antietam: on 1 January 1863, slaves in states in rebellion are free. It is a war measure with a lawyer's limits — loyal slave states are exempt — and a revolutionary fact: 200,000 Black men will serve in Union uniform, European recognition of the Confederacy becomes politically impossible, and the war's purpose is redefined from restoration to restoration with freedom. The Thirteenth Amendment will make it universal and permanent. Emancipation is also self-liberation: enslaved people fleeing to Union lines forced the question on a government that began the war promising not to touch slavery.`,
  choices: [
    C('Issue the Proclamation; arm Black regiments', 'Freedom as a war aim; Europe cannot recognize the CSA now.', (s, n) => { const freed = abolishSlavery(s, n, false); spawnArmySafe(s, n, 'washington', 3, 'infantry', 'United States Colored Troops'); P(s, n, 25); addRel(s, n, 'GBR', 20); addRel(s, n, 'FRA', 15); RAD(s, 'CSA', 0.05); return `The Proclamation is issued${freed ? ` and ${freed}k enslaved people in Union-held territory are freed at a stroke` : ''}. The war is now about what kind of republic survives it.`; }),
    C('Restoration only: no emancipation', 'Hold the border states; keep the war limited.', (s, n) => { RAD(s, n, 0.05); igShift(s, n, 'intelligentsia', -12); addRel(s, n, 'GBR', -10); return 'The war remains for Union alone. European cabinets keep the recognition option open, and enslaved people keep fleeing to an army ordered not to free them.'; }),
  ] }),
E({ id: 'usa_civil_war_outcome', category: 'americas', nation: 'any', perNation: true, major: true, aiWeights: [0.85, 0.075, 0.075],
  title: 'The Civil War Decided: Restoration, Independence, or Compromise',
  trigger: (s, n) => {
    const recipient = (s.player === 'CSA' && alive(s, 'CSA')) ? 'CSA' : 'USA';
    return n === recipient && alive(s, 'USA') && alive(s, 'CSA') && yearBetween(s, 1863, 1880) &&
      (atWarWith(s, 'USA', 'CSA') || year(s) >= 1865);
  },
  text: () => `Four years of industrial war — railroads, rifled artillery, ironclads, entrenchment from Petersburg to Atlanta — have consumed the Confederacy's manpower and the North's patience in roughly equal measure. Grant's attrition and Sherman's march break the Southern war economy; Lee's surrender at Appomattox is the military form of a political fact. The alternatives were real: a negotiated peace in 1864 on a Democratic victory, European mediation, or a Confederacy that survives as a slave republic allied to European cotton buyers. What is decided here decides the continent: one industrial republic, or two armed neighbours with slavery on the border.`,
  choices: [
    C('Union restoration: Appomattox and Reconstruction', 'CSA dissolved; the South re-enters under federal terms.', (s, n) => { const provs = nationProvinces(s, 'CSA'); formNationSafe(s, ['CSA'], 'USA'); for (const p of provs) transferProvince(s, p, 'USA'); endWarSafe(s, 'USA', 'CSA'); WE(s, 'USA', -0.05); P(s, 'USA', 40); addModifier(s, 'USA', 'reconstruction', 'Reconstruction', 10 * 365, { radicals: 0.02, production: 0.02 }); setFlag(s, 'union_restored'); return 'Lee surrenders and the Confederacy dissolves. Reconstruction — freedmen voting, federal troops in the South, and the long backlash — begins.'; }),
    C('Confederate independence recognized', 'Two republics; slavery survives on the continent.', (s, n) => { endWarSafe(s, 'USA', 'CSA'); P(s, 'CSA', 40); P(s, 'USA', -25); addRel(s, 'USA', 'CSA', -30); addRel(s, 'CSA', 'GBR', 15); addRel(s, 'CSA', 'FRA', 15); setFlag(s, 'csa_independent'); return 'The Confederacy wins its independence and European recognition. Cotton, slavery, and a militarized border define the continent\'s future.'; }),
    C('Negotiated reunion with slavery protected', 'The Union restored at emancipation\'s expense.', (s, n) => { const provs = nationProvinces(s, 'CSA'); formNationSafe(s, ['CSA'], 'USA'); for (const p of provs) transferProvince(s, p, 'USA'); endWarSafe(s, 'USA', 'CSA'); setLaw(s, 'USA', 'slavery', 'slavery_allowed'); if (N(s, 'USA')) N(s, 'USA').slaveryAbolished = false; RAD(s, 'USA', 0.06); return 'Reunion is purchased by guaranteeing slavery. The flag is one again; the cause of the war is entrenched in the constitution.'; }),
  ] }),
E({ id: 'usa_reconstruction', category: 'americas', nation: 'USA', major: true,
  title: 'Reconstruction: What Freedom Will Mean',
  trigger: s => alive(s, 'USA') && !alive(s, 'CSA') && yearBetween(s, 1865, 1878) &&
    (getFlag(s, 'union_restored') || fired(s, 'usa_emancipation_proclamation')),
  text: () => `Four million freedpeople, a defeated white South, and a Northern electorate whose commitment to racial equality is thinner than its commitment to Union: Reconstruction is the attempt to build an interracial democracy on that foundation. Freedmen vote, hold office, and found schools; the Fourteenth and Fifteenth Amendments write citizenship and suffrage into the constitution. Against it stand Black Codes, the Ku Klux Klan, and eventually a North tired of occupation, which trades Southern home rule for the presidency in 1877. The century-long sequel — disenfranchisement, Jim Crow, the Great Migration — is decided by how much of Reconstruction survives its abandonment.`,
  choices: [
    C('Radical Reconstruction: troops, suffrage, schools', 'Federal power behind freedmen\'s citizenship.', (s, n) => { T(s, n, -120); RAD(s, n, -0.02); bump(N(s, n), 'literacy', 3, 0, 100); addModifier(s, n, 'radical_reconstruction', 'Radical Reconstruction', 12 * 365, { radicals: -0.02, production: 0.02 }); return 'Freedmen vote and govern in the South under federal protection. The amendments are enforced, not merely ratified.'; }),
    C('Reconciliation: home rule and amnesty', 'White reunion at freedpeople\'s expense.', (s, n) => { RAD(s, n, 0.04); LOY(s, n, 0.03); addModifier(s, n, 'jim_crow', 'Jim Crow settlement', 20 * 365, { radicals: 0.03 }); return 'Federal troops withdraw and Southern governments disenfranchise by law and terror. The sections reconcile; the freedpeople pay.'; }),
  ] }),
E({ id: 'usa_homestead_frontier', category: 'americas', nation: 'USA',
  title: '1862: The Homestead Act — Free Land, Free Labour',
  trigger: s => alive(s, 'USA') && yearBetween(s, 1860, 1872),
  text: () => `With Southern congressmen gone, the wartime Congress passes the programme the sections had blocked for decades: the Homestead Act (160 acres for five years' residence), the Morrill land-grant colleges, and the Pacific railroad. Free land is the Republican answer to slavery's expansion — the West filled with independent farmers rather than plantations — and it works demographically, drawing immigrants by the million. It is also, necessarily, land taken from Native nations and distributed to settlers, the largest transfer of wealth in American history, financed by dispossession. Both facts belong in the same paragraph, because they were the same policy.`,
  choices: [
    C('Pass the Homestead Act', '160 acres to settlers; the West fills with free farmers.', (s, n) => { migrationShift(s, n, 60, 'Homestead migration'); RAD(s, n, -0.03); addModifier(s, n, 'homestead_act', 'Homestead Act', 15 * 365, { growth: 0.03, production: 0.03 }); return 'Homesteaders stake claims from Kansas to Dakota. The slave/free balance of new states is settled by demography.'; }),
    C('Sell the public lands for revenue', 'Speculators and railroads buy; settlers rent.', (s, n) => { T(s, n, 150); RAD(s, n, 0.03); igShift(s, n, 'industrialists', 10); return 'Railroad land grants and speculator purchases fill the Treasury. Tenancy, not homesteading, defines the plains.'; }),
  ] }),
E({ id: 'fra_abolition_1848', category: 'americas', nation: 'FRA', major: true,
  title: '1848: France Abolishes Slavery — Again',
  trigger: s => alive(s, 'FRA') && yearBetween(s, 1848, 1854) && hasSlavery(s, 'FRA'),
  text: () => `The Second Republic, in its first weeks, decrees abolition in all French colonies — Victor Schoelcher's commission doing in 1848 what the First Republic did in 1794 and Napoleon undid in 1802. A quarter-million people in Martinique, Guadeloupe, Réunion, and Senegal become citizens, and the new republic, to its credit, makes them voters. Planters receive compensation bonds; the freed receive land hunger and the vote, a combination that shapes Caribbean politics thereafter. France's abolition, Britain's in 1833, and the coming American one form the sequence that isolates slaveholding Brazil, Cuba, and the American South as the institution's last redoubts.`,
  choices: [
    C('Abolish everywhere, with citizenship', 'Schoelcher\'s decree: freedom and the vote.', (s, n) => { abolishSlavery(s, n, true); P(s, n, 20); return 'Abolition is decreed across the empire. Former slaves vote in French elections while American ones are still property.'; }),
    C('Gradual emancipation over a decade', 'Planters appeased; freedom postponed.', (s, n) => { RAD(s, n, 0.04); igShift(s, n, 'landowners', 8); return 'A timetable is published and the colonies seethe. Gradualism, as everywhere, is read by the enslaved as a date to wait for and by planters as a date to sabotage.'; }),
  ] }),
E({ id: 'abolition_pressure', category: 'americas', nation: 'any', perNation: true, once: false, cooldownYears: 8,
  title: 'Abolitionism: The Movement Against Slavery',
  trigger: (s, n) => ['MEX', 'ARG', 'CHL', 'PER', 'COL', 'VEN', 'ECU', 'BOL', 'PRY', 'URY', 'NLD', 'POR'].includes(n) && // USA/BRA/SPA/FRA have dedicated abolition chains
    alive(s, n) && hasSlavery(s, n) && year(s) >= 1836 && year(s) <= 1895 &&
    (pressure(s, n) >= 9 || hashChance(s, n, 'abolition', 0.10)),
  text: () => `Abolitionism is the century's first transnational movement: pamphlets, lecture circuits, slave narratives, and parliamentary petitions coordinated across the Atlantic, powered by evangelical conscience, liberal political economy, and the resistance of enslaved people themselves — revolts, escapes, and the daily sabotage that made slavery expensive to police. Planters answer with racial ideology hardening into science, and with the argument that cotton, sugar, and coffee make abolition economic suicide. The movement's pressure is measurable in law: Britain 1833, France 1848, the United States 1863-65, Cuba and Puerto Rico in the 1870s-80s, Brazil last in 1888. Each abolition raises the cost of being next.`,
  choices: [
    C('Abolish with compensation to owners', 'Buy freedom; planters paid, treasury strained.', (s, n) => { abolishSlavery(s, n, true); P(s, n, 15); return 'Abolition passes with compensation bonds. The freed gain liberty without land; the owners gain capital without labour.'; }),
    C('Abolish immediately, without compensation', 'Freedom is not purchased from those who stole it.', (s, n) => { abolishSlavery(s, n, false); P(s, n, 20); RAD(s, n, 0.04); return 'Immediate abolition. Planters talk rebellion; freedpeople talk land. The state must now govern both.'; }),
    C('Defend slavery as property and order', 'Abolitionists jailed; the institution entrenched.', (s, n) => { RAD(s, n, 0.06); igShift(s, n, 'landowners', 12); addModifier(s, n, 'slavery_defended', 'Slavery defended', 8 * 365, { radicals: 0.04, production: 0.01 }); return 'The movement is suppressed and slavery defended as a positive good. The Atlantic world notes, and prices, the isolation.'; }),
  ] }),
E({ id: 'spa_cuba_puerto_rico_abolition', category: 'americas', nation: 'SPA', major: true,
  title: '1870-86: Abolition in Cuba and Puerto Rico',
  trigger: s => alive(s, 'SPA') && yearBetween(s, 1868, 1890) &&
    (hasSlavery(s, 'SPA') || ownsAny(s, 'SPA', ['havana'])),
  text: () => `Spain's remaining slave colonies are its richest: Cuban sugar worked by enslaved Africans, in an island already in revolt (the Ten Years' War from 1868, where independence and abolition march together). The Moret Law of 1870 frees children and the elderly; Puerto Rico abolishes in 1873; Cuba follows through the patronato, a disguised apprenticeship, to final abolition in 1886. Madrid's fear is Haiti's precedent and Cuba's wealth in equal measure. Abolition without independence satisfies neither planters nor patriots, and within a decade the United States will settle Cuba's status by war.`,
  choices: [
    C('Abolish in both islands', 'Moret Law to full abolition; planters compensated.', (s, n) => { abolishSlavery(s, n, true); P(s, n, 12); RAD(s, n, 0.02); return 'Slavery ends in the Spanish Caribbean. Cuban patriots note that freedom arrived without independence and keep organizing.'; }),
    C('Patronato: gradual apprenticeship', 'Freedom in name, coerced labour in fact, for a decade.', (s, n) => { RAD(s, n, 0.05); igShift(s, n, 'landowners', 8); return 'The patronato preserves plantation discipline under a new name. Enslaved Cubans flee to the insurgents, who offer real freedom.'; }),
  ] }),
E({ id: 'bra_golden_law', category: 'americas', nation: 'BRA', major: true,
  title: '1888: The Golden Law — Brazil Abolishes Slavery',
  trigger: s => alive(s, 'BRA') && yearBetween(s, 1880, 1892) &&
    (hasSlavery(s, 'BRA') || year(s) >= 1888),
  text: () => `Brazil imported more enslaved Africans than any country in the Americas and abolishes last. By the 1880s the institution is collapsing from below — mass escapes to abolitionist provinces, army officers refusing to hunt fugitives, the Princess Isabel's regency sympathetic — and the Golden Law of 13 May 1888 frees some 700,000 people without compensation. Planters, betrayed as they see it by the monarchy that protected slavery for sixty years, withdraw their loyalty; within eighteen months the Empire falls to a republican coup. Abolition without land or schools leaves freedpeople to compete with subsidized European immigrants for plantation work, a racial settlement whose consequences run through modern Brazil.`,
  choices: [
    C('Sign the Golden Law: immediate, uncompensated abolition', 'Isabel\'s signature; planters desert the monarchy.', (s, n) => { abolishSlavery(s, n, false); P(s, n, 25); RAD(s, n, 0.03); setFlag(s, 'brazil_abolished'); return 'Slavery ends in the Americas\' last redoubt. The Empire, having alienated its planter base, has a year to live.'; }),
    C('Compensated gradual abolition', 'Buy planter loyalty; freedom by instalments.', (s, n) => { abolishSlavery(s, n, true); RAD(s, n, 0.02); return 'Abolition with compensation preserves the monarchy\'s base and the treasury\'s pain. Freedpeople wait on the timetable.'; }),
    C('Defend slavery; repress abolitionism', 'The planters\' veto held by force.', (s, n) => { RAD(s, n, 0.08); igShift(s, n, 'landowners', 12); addModifier(s, n, 'slavery_defended', 'Slavery defended', 8 * 365, { radicals: 0.05 }); return 'Escapes become insurrections and the army refuses slave-catching duty. The institution is defended past the point of governability.'; }),
  ] }),
E({ id: 'bra_republic_1889', category: 'americas', nation: 'BRA', major: true,
  title: '1889: The Empire Falls — Republic in Brazil',
  trigger: s => alive(s, 'BRA') && yearBetween(s, 1888, 1895) &&
    (getFlag(s, 'brazil_abolished') || pressure(s, 'BRA') >= 12 || year(s) >= 1890),
  text: () => `Pedro II, learned, tired, and sixty-four years on the throne, is deposed by a military-republican coup in November 1889 that surprises almost everyone, including, reportedly, the Emperor. The coalition is odd: positivist officers, São Paulo coffee planters alienated by abolition, and republican ideologues who regard monarchy as an American anachronism. The republic they found — federal, oligarchic, coffee-and-milk politics alternating São Paulo and Minas Gerais — will last until 1930. Brazil's transition is the mirror of abolition's: a modernizing state built by elites who freed the slaves and then imported European labour to avoid employing them.`,
  choices: [
    C('Proclaim the republic', 'Deodoro\'s coup; a federal republic of planter states.', (s, n) => { setLaw(s, n, 'governance', 'presidential_republic'); P(s, n, 15); RAD(s, n, -0.02); igShift(s, n, 'military', 12, 0.03); return 'The Emperor sails into exile and the republic is proclaimed. Order and Progress goes on the flag; the planters keep the country.'; }),
    C('Save the monarchy with reform', 'Isabel\'s succession, land reform, planter reconciliation.', (s, n) => { RAD(s, n, 0.04); igShift(s, n, 'landowners', -8); P(s, n, 8); return 'The Empire survives by promising what republicans demand. Whether a Braganza throne can outlast the century in America is now the wager.'; }),
  ] }),
E({ id: 'mex_la_reforma', category: 'americas', nation: 'MEX', major: true,
  title: '1857-61: La Reforma — Juárez Against the Church',
  trigger: s => alive(s, 'MEX') && yearBetween(s, 1855, 1863),
  text: () => `Benito Juárez, a Zapotec lawyer from Oaxaca, leads the liberal Reforma: confiscation of Church lands, civil marriage, religious toleration, and a constitution the conservatives answer with civil war. The War of the Reform (1858-61) bankrupts the treasury, suspends foreign debt payments, and gives France, Britain, and Spain their pretext to land at Veracruz in 1861. Juárez's liberalism is nation-building by law against corporate privilege — the same fight Cuza wages with monastery estates in Romania, in a Catholic key. His victory makes him the symbol of Mexican sovereignty; his debt suspension nearly ends it.`,
  choices: [
    C('Enact La Reforma in full', 'Church lands sold, constitution defended by arms.', (s, n) => { T(s, n, 120); RAD(s, n, 0.04); igShift(s, n, 'clergy', -18, -0.04); igShift(s, n, 'intelligentsia', 15); addModifier(s, n, 'la_reforma', 'La Reforma', 12 * 365, { taxEfficiency: 0.05, radicals: 0.02 }); return 'Church property floods the market and the constitution survives its war. The treasury, however, suspends debt payments — and European fleets assemble.'; }),
    C('Compromise with the Church', 'Reform slowed; civil war avoided; debt serviced.', (s, n) => { igShift(s, n, 'clergy', 10); RAD(s, n, 0.03); addRel(s, n, 'FRA', 5); return 'The Church keeps its lands and Mexico keeps the peace. Liberals call it betrayal; creditors call it solvency.'; }),
  ] }),
E({ id: 'fra_mexican_intervention', category: 'americas', nation: 'FRA', major: true,
  title: '1862: France Intervenes in Mexico — A Habsburg Throne',
  trigger: s => alive(s, 'FRA') && alive(s, 'MEX') && yearBetween(s, 1861, 1868) &&
    (atWarWith(s, 'USA', 'CSA') || alive(s, 'CSA') || year(s) >= 1863),
  text: () => `With the United States consumed by civil war, Napoleon III seizes the chance to plant a client monarchy in Mexico: debt collection as pretext, a Latin Catholic empire as programme, and Archduke Maximilian of Austria — Franz Joseph's brother — as the imported emperor. French troops take Mexico City in 1863 after the famous repulse at Puebla on 5 May 1862. The enterprise rests on three assumptions, all false: that Mexicans want a monarch, that Juárez can be finished, and that Washington will stay distracted. It is the Second Empire's prestige politics at maximum extension, and its collapse will help bring down the Empire itself.`,
  choices: [
    C('Install Maximilian; occupy Mexico City', 'A Habsburg emperor under French bayonets.', (s, n) => { declareWarSafe(s, n, 'MEX', 'humiliate'); mobilizeSafe(s, n); spawnArmySafe(s, n, 'veracruz', 4, 'infantry', 'French Expeditionary Corps'); P(s, n, 15); INF(s, n, 10); setFlag(s, 'maximilian'); addRel(s, n, 'USA', -30); return 'Maximilian lands at Veracruz to thin crowds. Juárez retreats north with the republic in his carriage and waits for the American war to end.'; }),
    C('Collect the debt and withdraw', 'Customs house seized, no empire attempted.', (s, n) => { T(s, n, 80); P(s, n, 5); addRel(s, n, 'MEX', -10); return 'France takes the Veracruz customs and sails home. Napoleon\'s Mexican design dies in committee.'; }),
  ] }),
E({ id: 'mex_juarez_resistance', category: 'americas', nation: 'MEX', major: true,
  title: 'Juárez in the North: The Republic Refuses to Die',
  trigger: s => alive(s, 'MEX') && yearBetween(s, 1863, 1869) && getFlag(s, 'maximilian'),
  text: () => `Juárez governs from Chihuahua and El Paso del Norte, a republic reduced to a carriage, a cabinet, and legitimacy. Maximilian, liberal by conviction, tries to rule as a Mexican reformer — confirming Reforma laws, inviting Juárez to join him — and alienates the conservatives who invited him without winning the liberals who fight him. Guerrilla war bleeds the French; American arms and volunteers cross the border once the Civil War ends; Seward's diplomacy turns insistent. The empire's fate is decided less in Mexico than in Washington and Paris: when Napoleon withdraws the troops in 1866-67, Maximilian stays, is captured at Querétaro, and is executed in June 1867 despite European pleas.`,
  choices: [
    C('Guerrilla resistance until France withdraws', 'No negotiation with the usurper; the republic endures.', (s, n) => { spawnArmySafe(s, n, 'monterrey', 3, 'irregular', 'Republican guerrillas'); RAD(s, n, -0.03); LOY(s, n, 0.05); addRel(s, n, 'USA', 25); setFlag(s, 'juarez_resists'); return 'The republic refuses every compromise. French columns hold the cities and lose the countryside, month by month.'; }),
    C('Negotiate with Maximilian: liberal empire', 'Reforma under a Habsburg; civil war ended.', (s, n) => { RAD(s, n, 0.05); addRel(s, n, 'FRA', 20); P(s, n, -10); return 'Juárez treats with the emperor and splits his own movement. Mexico gains peace under a foreign crown, at sovereignty\'s price.'; }),
  ] }),
E({ id: 'usa_pressure_france_mexico', category: 'americas', nation: 'USA', major: true,
  title: '1865-67: Washington Presses France Out of Mexico',
  trigger: s => alive(s, 'USA') && alive(s, 'FRA') && yearBetween(s, 1865, 1870) && getFlag(s, 'maximilian'),
  text: () => `The Civil War over, Seward informs Paris that French troops in Mexico violate the Monroe Doctrine, and 50,000 American soldiers under Sheridan camp on the Rio Grande to underline the note. Napoleon III, facing Prussia in Europe, withdraws; Maximilian, abandoned, is executed at Querétaro. The episode establishes the postwar order in the Americas: no European empire-planting while the United States can object, a doctrine enforced selectively thereafter — against Spain in 1898, in Panama in 1903 — but never again challenged by a European army on the mainland. Mexico's republic, restored, canonizes Juárez as the father of the nation.`,
  choices: [
    C('Demand French withdrawal; mass troops on the border', 'Monroe Doctrine with an army behind it.', (s, n) => { addRel(s, n, 'FRA', -25); addRel(s, n, 'MEX', 30); P(s, n, 20); setFlag(s, 'maximilian_falls'); if (alive(s, 'MEX')) { P(s, 'MEX', 25); endWarSafe(s, 'FRA', 'MEX'); } return 'France withdraws and Maximilian falls at Querétaro. The hemisphere is, by American declaration and Mexican sacrifice, closed to European thrones.'; }),
    C('Acquiesce in a Mexican monarchy', 'A stable neighbour, whatever its crown.', (s, n) => { addRel(s, n, 'FRA', 15); addRel(s, n, 'MEX', -15); P(s, n, -10); return 'Washington accepts Maximilian. The Monroe Doctrine becomes a dead letter, and European cabinets take note for Cuba and Venezuela.'; }),
  ] }),
E({ id: 'paraguayan_war', category: 'americas', nation: 'any', perNation: true, major: true,
  title: '1864-70: The Paraguayan War — The Triple Alliance',
  trigger: (s, n) => ['ARG', 'BRA', 'PRY'].includes(n) && alive(s, n) && alive(s, 'PRY') && yearBetween(s, 1863, 1871),
  text: () => `Francisco Solano López, Paraguay's dictator, invades Brazil and Argentina in a bid for regional power and a sea outlet, and unites Argentina, Brazil, and Uruguay against him in the Triple Alliance. The war lasts six years and destroys Paraguay: perhaps half its population dead, its army annihilated at Cerro Corá in 1870, its territory trimmed by both victors. It is South America's bloodiest war and a demonstration of what industrial-age firepower does to a small state that fights to the end. Brazil's army emerges professionalized and politically conscious — the institution that will overthrow the Empire in 1889 learns its trade here.`,
  choices: [
    C('Triple Alliance: war until López falls', 'Argentina, Brazil, and Uruguay combine; Paraguay is devastated.', (s, n) => { if (n !== 'PRY') { declareWarSafe(s, n, 'PRY', 'humiliate'); joinWarSafe(s, 'BRA', n, 'PRY'); joinWarSafe(s, 'ARG', n, 'PRY'); joinWarSafe(s, 'URY', n, 'PRY'); } else { declareWarSafe(s, 'PRY', 'BRA', 'humiliate'); } mobilizeSafe(s, n); popLoss(s, ['asuncion'], 0.25); WE(s, n, 0.06); setFlag(s, 'paraguayan_war'); return 'The alliance grinds Paraguay down over six years. Asunción falls, López dies in the hills, and a generation of Paraguayan men is gone.'; }),
    C('Negotiate: López contained, Paraguay intact', 'Border settlement without annihilation.', (s, n) => { addRel(s, 'ARG', 'PRY', 10); addRel(s, 'BRA', 'PRY', 10); P(s, n, 5); return 'Mediation contains López and spares Paraguay. The River Plate balance survives without its catastrophe.'; }),
  ] }),
E({ id: 'war_of_the_pacific', category: 'americas', nation: 'CHL', major: true,
  title: '1879: The War of the Pacific — Nitrates and the Sea',
  trigger: s => alive(s, 'CHL') && (alive(s, 'PER') || alive(s, 'BOL')) && yearBetween(s, 1878, 1885),
  text: () => `The Atacama desert, worthless until chemistry made its nitrate and guano deposits the world's fertilizer and explosives feedstock, is claimed by Chile, Bolivia, and Peru in overlapping strips. Bolivia's tax on a Chilean nitrate company triggers war in 1879; Chile's navy wins command of the sea, its army marches up the coast, Lima is occupied in 1881, and the Treaty of Ancón (1883) gives Chile Tarapacá and Antofagasta. Bolivia loses its coastline entirely — a grievance it still presses — and Peru loses its nitrate wealth and a decade to occupation and civil war. Resource frontiers, like oil a generation later, redraw maps around substances.`,
  choices: [
    C('War for the nitrate coast', 'Navy first, then the march on Lima.', (s, n) => { if (alive(s, 'BOL')) declareWarSafe(s, n, 'BOL', 'annex_state'); if (alive(s, 'PER')) declareWarSafe(s, n, 'PER', 'annex_state'); mobilizeSafe(s, n); const moved = transferList(s, ['antofagasta'], n, 'BOL'); transferList(s, ['iquique', 'arica'], n, 'PER'); if (alive(s, 'BOL')) addModifier(s, 'BOL', 'landlocked', 'Landlocked: coast lost', 25 * 365, { production: -0.04, radicals: 0.03 }); T(s, n, 150); P(s, n, 30); return moved ? 'Antofagasta falls and Bolivia becomes landlocked. Nitrate revenues will fund the Chilean state for fifty years.' : 'Chile wins the coast war; the nitrate provinces change hands in fact if not yet in every treaty line.'; }),
    C('Arbitrate the Atacama claims', 'Divide the nitrates by commission, not cannon.', (s, n) => { addRel(s, n, 'BOL', 15); addRel(s, n, 'PER', 15); T(s, n, 50); return 'Arbitration partitions the desert. Bolivia keeps its sea outlet; Chile keeps its nitrate companies and its peace.'; }),
  ] }),
E({ id: 'can_confederation', category: 'americas', nation: 'CAN', major: true,
  title: '1867: Canadian Confederation',
  trigger: s => alive(s, 'CAN') && yearBetween(s, 1864, 1872),
  text: () => `British North America federates in 1867, driven by Fenian raids from the United States, the end of imperial trade preference, and the spectacle of the American Civil War: unite or be absorbed piecemeal. The British North America Act creates a dominion — self-governing, loyal, and deliberately not a republic — which then buys Rupert's Land from the Hudson's Bay Company and builds a transcontinental railway to bind British Columbia. Canada is the counter-model to American expansion: a northern federation under the Crown, expanding by purchase and negotiation, whose existence proves the continent had more than one political future.`,
  choices: [
    C('Confederate; buy the Northwest; build the railway', 'Dominion from sea to sea under the Crown.', (s, n) => { P(s, n, 25); T(s, n, -100); addRel(s, n, 'GBR', 25); addRel(s, n, 'USA', 5); migrationShift(s, n, 30, 'Canadian immigration'); addModifier(s, n, 'confederation', 'Confederation', 15 * 365, { production: 0.03, growth: 0.02 }); return 'Confederation is proclaimed and the railway surveyors head west. The northern half of the continent chooses federation over annexation.'; }),
    C('Remain separate colonies under London', 'No federation; each province its own bargain.', (s, n) => { RAD(s, n, 0.03); addRel(s, n, 'USA', -5); return 'The colonies stay separate and exposed. American annexationists circle the Maritimes and the Red River.'; }),
  ] }),
E({ id: 'hai_french_debt', category: 'americas', nation: 'HAI',
  title: 'Haiti: The Independence Debt',
  trigger: s => alive(s, 'HAI') && yearBetween(s, 1836, 1860),
  text: () => `Haiti, the first Black republic, won independence from France in 1804 and was made to pay for it: in 1825 French warships extracted an indemnity of 150 million francs for the "loss" of enslaved property, a debt that consumed most of the Haitian budget for generations and was refinanced by French banks at punishing rates. The United States refused recognition until 1862, fearing the example to its own enslaved population. Haiti's poverty is thus not a mystery of culture but an accounting identity: a poor country servicing a rich country's claim for having been enslaved. The debt's final payments run into the twentieth century.`,
  choices: [
    C('Service the debt; seek recognition', 'Pay France; court Washington and London.', (s, n) => { T(s, n, -80); P(s, n, 8); addRel(s, n, 'FRA', 10); return 'Payments continue and recognition slowly follows. The treasury\'s largest line item is the price of freedom already won.'; }),
    C('Repudiate the indemnity', 'No payment for emancipation; dare France to collect.', (s, n) => { RAD(s, n, -0.04); LOY(s, n, 0.05); addRel(s, n, 'FRA', -35); P(s, n, 12); return 'Haiti repudiates the debt. French banks howl and gunboats are mentioned; the budget, for once, belongs to Haitians.'; }),
  ] }),
E({ id: 'usa_nativist_backlash', category: 'americas', nation: 'USA', once: false, cooldownYears: 10,
  title: 'Nativism: Know-Nothings and the Immigrant Question',
  trigger: s => alive(s, 'USA') && year(s) >= 1845 && year(s) <= 1900 && hashChance(s, 'USA', 'nativism', 0.10),
  text: () => `Irish famine immigration, then Germans, then Italians, Jews, and Chinese: each wave produces a nativist politics — the Know-Nothing Party of the 1850s, Chinese exclusion in 1882, literacy-test campaigns — arguing that the republic's character is being dissolved by newcomers who vote, drink, worship, or work wrongly. The economics cut both ways: immigrants build the railroads and staff the mills whose owners fund both parties, while native workers see wage competition. The pattern is permanent because the immigration is: a nation of immigrants perpetually deciding that the last wave was the acceptable one.`,
  choices: [
    C('Restrict immigration; protect native labour', 'Exclusion acts and literacy tests.', (s, n) => { RAD(s, n, -0.02); migrationShift(s, n, -20, 'Immigration restriction'); igShift(s, n, 'trade_unions', 8); return 'Restriction passes and the gates narrow. Employers recruit harder in the next country not yet excluded.'; }),
    C('Open gates: immigrants build the republic', 'Land, jobs, and naturalization for newcomers.', (s, n) => { migrationShift(s, n, 50, 'Mass immigration'); RAD(s, n, 0.03); addModifier(s, n, 'mass_immigration', 'Mass immigration', 10 * 365, { growth: 0.03, production: 0.03 }); return 'Ships dock weekly at Castle Garden and the cities grow by whole languages. Nativists organize; so do the immigrants, faster.'; }),
  ] }),
E({ id: 'usa_ellis_island_era', category: 'americas', nation: 'USA',
  title: '1892: Ellis Island — The Golden Door, Inspected',
  trigger: s => alive(s, 'USA') && yearBetween(s, 1890, 1900),
  text: () => `The federal immigration station at Ellis Island processes the largest migration in history: Italians, Poles, Jews fleeing pogroms, Greeks, Scandinavians — twelve million people through one harbour in three decades. The inspections are medical, financial, and ideological in embryo; the welcome is real and conditional. Remittances reshape villages from Sicily to Galicia; American cities acquire the ethnic politics that will define the next century; and the Statue of Liberty's poem is quoted by everyone, including those voting to close the door. Mass migration is the demographic engine that makes the United States a great power by 1900.`,
  choices: [
    C('Keep the golden door open', 'Inspection without exclusion; naturalization in five years.', (s, n) => { migrationShift(s, n, 70, 'Ellis Island immigration'); P(s, n, 15); addModifier(s, n, 'mass_immigration', 'Mass immigration', 12 * 365, { growth: 0.03, production: 0.03 }); return 'Ellis Island processes thousands a day. The republic grows by a city a year.'; }),
    C('Tighten inspection into exclusion', 'Literacy tests, head taxes, quotas in embryo.', (s, n) => { migrationShift(s, n, -10, 'Immigration restriction'); RAD(s, n, -0.01); return 'The door narrows by regulation. Shipping companies sell tickets to Argentina and Brazil instead.'; }),
  ] }),
E({ id: 'arg_immigration_promotion', category: 'americas', nation: 'ARG',
  title: 'Argentina: To Govern Is to Populate',
  trigger: s => alive(s, 'ARG') && yearBetween(s, 1853, 1895),
  text: () => `Alberdi's maxim — gobernar es poblar, to govern is to populate — becomes Argentine state policy: subsidized passages, immigration hotels in Buenos Aires, land laws, and toleration for the Italians and Spaniards who arrive by the million. The pampas, cleared of indigenous peoples in Roca's Conquest of the Desert (1879), fill with wheat and cattle for European markets; Buenos Aires becomes a European city in the southern hemisphere, with anarchist unions and opera houses to match. Immigration is Argentina's shortcut to great-power status, and by 1900 it nearly works: among the world's richest countries per head, built on beef, wheat, and newcomers.`,
  choices: [
    C('Subsidize passages; open the pampas', 'Immigration hotels, land laws, and wheat exports.', (s, n) => { T(s, n, -70); migrationShift(s, n, 60, 'Argentine immigration'); addModifier(s, n, 'pampas_boom', 'Pampas boom', 15 * 365, { growth: 0.03, production: 0.05 }); return 'Italians and Spaniards flood the pampas and Buenos Aires. Argentina exports wheat to the countries its people left.'; }),
    C('Restrict settlement; protect the old order', 'Estancia Argentina without the immigrant flood.', (s, n) => { igShift(s, n, 'landowners', 10); RAD(s, n, 0.02); return 'The estancieros keep their Argentina. The pampas grow cattle, not cities.'; }),
  ] }),
E({ id: 'bra_immigration_promotion', category: 'americas', nation: 'BRA',
  title: 'Brazil: Immigrants for the Coffee Plantations',
  trigger: s => alive(s, 'BRA') && yearBetween(s, 1870, 1900),
  text: () => `As slavery dies, São Paulo's coffee planters demand subsidized European labour and get it: Italians above all, shipped under state contracts to colonos' plots on the fazendas, in conditions that sometimes resemble the slavery they replaced and provoke Italian government bans. The policy is frankly racial — branqueamento, whitening, as national improvement — and economically transformative, making São Paulo the engine of Brazil. German colonies in the south, Japanese arrivals after 1908, and internal migration complete a demographic revolution. Brazil modernizes by importing people while marginalizing the freed population already there.`,
  choices: [
    C('Subsidize Italian immigration for coffee', 'State passages, colono contracts, São Paulo booms.', (s, n) => { T(s, n, -80); migrationShift(s, n, 55, 'Brazilian immigration'); addModifier(s, n, 'coffee_boom', 'Coffee boom', 15 * 365, { growth: 0.025, production: 0.05 }); return 'Italian ships dock at Santos weekly and coffee exports soar. Freedpeople, unsubsidized, compete for the same work at worse wages.'; }),
    C('Employ freedpeople; land reform instead', 'Wages and plots for the emancipated.', (s, n) => { RAD(s, n, -0.04); igShift(s, n, 'landowners', -12); addModifier(s, n, 'freedmen_land', 'Freedmen\'s land', 12 * 365, { production: 0.02, radicals: -0.03 }); return 'The state settles freed families on land instead of importing labour. Planters rage; Brazil\'s racial settlement takes a different road.'; }),
  ] }),
];
// ================= ASIA =================
const TAIPING_PROVINCES = ['nanjing', 'wuhan', 'hangzhou', 'suzhou', 'changsha', 'hefei'];
const ASIA_EVENTS = [
E({ id: 'qin_opium_prohibition', category: 'asia', nation: 'QIN', major: true,
  title: '1839: Commissioner Lin and the Opium Question',
  trigger: s => alive(s, 'QIN') && yearBetween(s, 1838, 1844),
  text: () => `British merchants, balancing the tea trade with Indian opium, have addicted millions and drained China's silver; the Daoguang Emperor sends Lin Zexu to Canton to end the trade. Lin blockades the foreign factories and destroys 20,000 chests of opium in lime pits — a moral act and a property claim London will answer with gunboats. The Qing court's dilemma is structural: prohibition requires coastal enforcement the dynasty cannot sustain against steam warships, while legalization concedes both revenue and sovereignty. Behind the drug stands the larger question of whether China will trade on European terms or be forced to. The answer arrives by squadron.`,
  choices: [
    C('Prohibit: destroy the opium, expel the traders', 'Lin\'s course; Britain answers with war.', (s, n) => { if (alive(s, 'GBR')) declareWarSafe(s, 'GBR', n, 'humiliate'); P(s, n, 10); RAD(s, n, -0.02); addRel(s, n, 'GBR', -40); setFlag(s, 'opium_prohibited'); return 'The opium burns in the lime pits and the British fleet assembles. China has chosen sovereignty over solvency, and will pay in both.'; }),
    C('Legalize and tax the trade', 'Revenue and regulation; addiction as fiscal policy.', (s, n) => { T(s, n, 150); RAD(s, n, 0.05); addRel(s, n, 'GBR', 15); addModifier(s, n, 'opium_revenue', 'Opium revenue', 10 * 365, { taxEfficiency: 0.03, radicals: 0.03, growth: -0.01 }); return 'Opium is taxed like tea. The treasury recovers, the addicts multiply, and the moralists of two empires denounce the bargain.'; }),
    C('Compromise: confine trade to Canton, squeeze slowly', 'The old system, enforced harder.', (s, n) => { addRel(s, n, 'GBR', -15); T(s, n, 40); return 'The Canton system creaks on under stricter inspection. Smugglers and gunboats both test its edges.'; }),
  ] }),
E({ id: 'qin_opium_war_treaty', category: 'asia', nation: 'QIN', major: true,
  title: '1842: The Treaty of Nanjing — Unequal Treaties Begin',
  // R6: Nanjing is dictated by gunboats, not the calendar. The old
  // trigger fired in 1842 with no war, or while Qing was winning.
  // Now Britain must actually be able to enforce terms: war score,
  // treaty ports held, or a long blockade stalemate. If Qing repels
  // Britain, no Nanjing - correct alt-history.
  trigger: s => {
    if (!alive(s, 'QIN') || !alive(s, 'GBR') || !yearBetween(s, 1840, 1848)) return false;
    const w = warBetween(s, 'GBR', 'QIN');
    if (!w) return false;
    const gbr = w.score?.GBR ?? 0;
    const yrs = ((s.day || 0) - (w.startDay || 0)) / 365;
    const ports = ['hong_kong', 'guangzhou', 'shanghai', 'fuzhou']
      .filter(p => s.provinces?.[p]?.controller === 'GBR').length;
    return gbr >= 10
      || (yrs >= 1.5 && gbr > 0 && ports > 0)
      || (yrs >= 2.5 && gbr >= -5 && (w.blockadeScore || 0) > 6);
  },
  text: () => `British steam gunboats ascend the Yangtze and dictate peace: five treaty ports open, Hong Kong ceded in perpetuity, a 21-million-dollar indemnity, and the Canton system abolished. The Treaty of Nanjing is the first of the "unequal treaties" — extraterritoriality, fixed tariffs, most-favoured-nation clauses — that will structure China's foreign relations for a century and furnish the founding grievance of modern Chinese nationalism, the "century of humiliation." The Qing court reads the defeat as a coastal disturbance; the more perceptive officials understand that a military-technological gap has opened that no amount of classical learning closes. That understanding, delayed a generation, becomes Self-Strengthening.`,
  choices: [
    C('Sign Nanjing: ports, Hong Kong, indemnity', 'Peace at sovereignty\'s price.', (s, n) => { transferList(s, ['hong_kong'], 'GBR', 'QIN'); T(s, n, -200); P(s, n, -30); endWarSafe(s, n, 'GBR'); addModifier(s, n, 'unequal_treaties', 'Unequal treaties', 20 * 365, { taxEfficiency: -0.04, radicals: 0.03 }); setFlag(s, 'nanjing_treaty'); return 'Hong Kong is ceded and five ports open. The dynasty survives; the tribute order does not.'; }),
    C('Refuse; fight on with coastal militias', 'No cessions; war without end against sea power.', (s, n) => { WE(s, n, 0.08); RAD(s, n, 0.05); if (alive(s, 'GBR')) declareWarSafe(s, 'GBR', n, 'humiliate'); return 'The court refuses terms and the blockade tightens. Coastal trade strangles while the interior arms with matchlocks.'; }),
  ] }),
E({ id: 'qin_second_opium_war', category: 'asia', nation: 'QIN', major: true,
  title: '1856-60: The Second Opium War — Beijing Occupied',
  trigger: s => alive(s, 'QIN') && yearBetween(s, 1855, 1863) && getFlag(s, 'nanjing_treaty'),
  text: () => `A pretext over a seized lorcha brings Britain back, France joining for its own grievances; Canton is occupied, the Taku forts stormed, and in 1860 an Anglo-French army enters Beijing and burns the Summer Palace on Lord Elgin's orders as reprisal for murdered envoys. The Convention of Peking opens more ports, legalizes opium, cedes Kowloon, and admits foreign legations in the capital — the tribute system's final collapse. Simultaneously the Taiping hold the lower Yangtze, so the dynasty fights foreigners and rebels at once and learns to use the former against the latter: the Ever Victorious Army under Western officers is the template of a humiliating, effective bargain.`,
  choices: [
    C('Sign the Convention of Peking; learn from the defeat', 'Legations, ports, and a reforming faction at court.', (s, n) => { T(s, n, -180); P(s, n, -25); addRel(s, n, 'GBR', 5); addRel(s, n, 'FRA', 5); addModifier(s, n, 'convention_peking', 'Convention of Peking', 15 * 365, { taxEfficiency: -0.03, radicals: 0.02 }); setFlag(s, 'peking_convention'); return 'Foreign legations open in Beijing. Prince Gong\'s faction concludes that China must master Western arms or perish by them.'; }),
    C('Expel the barbarians; total resistance', 'No legations, no ports, no compromise.', (s, n) => { WE(s, n, 0.1); RAD(s, n, 0.06); if (alive(s, 'GBR')) joinWarSafe(s, 'FRA', 'GBR', n); return 'The court chooses resistance and the allies choose Beijing. The Summer Palace burns as the argument\'s conclusion.'; }),
  ] }),
E({ id: 'qin_century_humiliation', category: 'asia', nation: 'QIN',
  title: 'The Century of Humiliation: A National Programme',
  trigger: s => alive(s, 'QIN') && yearBetween(s, 1843, 1895) && getFlag(s, 'nanjing_treaty'),
  text: () => `Every indemnity, cession, and extraterritorial court is entered in a ledger Chinese patriots will recite for a hundred years. The political product is a new kind of legitimacy: the dynasty is judged not by the Mandate of Heaven in the abstract but by whether it can recover sovereignty — abolish the unequal treaties, build arsenals and railways, and make China a power other powers must negotiate with. Reformers and revolutionaries will compete for that mandate; the Qing, foreign Manchus ruling Han China, carry the additional burden of proving they are China's defenders rather than its occupiers. Recovery, when it comes, will be measured against this ledger.`,
  choices: [
    C('Make recovery of sovereignty the state programme', 'Arsenals, translation bureaus, and treaty revision as goals.', (s, n) => { P(s, n, 10); LOY(s, n, 0.03); addModifier(s, n, 'sovereignty_recovery', 'Sovereignty recovery programme', 15 * 365, { militaryMorale: 0.03, radicals: -0.02 }); return 'The court adopts recovery as its mission. Every arsenal and school is now justified as an instalment on the ledger.'; }),
    C('Blame the foreigners; change nothing', 'Humiliation as rhetoric, stagnation as policy.', (s, n) => { RAD(s, n, 0.05); return 'Memorials denounce the barbarians in classical parallel prose. The gunboats remain unimpressed by the style.'; }),
  ] }),
E({ id: 'taiping_outbreak', category: 'asia', nation: 'QIN', major: true, aiWeights: [0.85, 0.15],
  title: '1851: The Taiping Rebellion — A Heavenly Kingdom',
  trigger: s => alive(s, 'QIN') && !alive(s, 'TPG') && yearBetween(s, 1849, 1862) &&
    (pressure(s, 'QIN') >= 9 || year(s) >= 1851),
  text: () => `Hong Xiuquan, a failed examination candidate who believes himself Christ's younger brother, builds the God Worshipping Society among Hakka villagers in Guangxi — a region of famine, clan feuds, corruption, and demobilized soldiers. In 1851 he proclaims the Taiping Heavenly Kingdom; by 1853 his armies take Nanjing and make it the Heavenly Capital. The Taiping programme mixes radical egalitarianism — land shared, women unbound and armed, opium and footbinding banned — with theocratic discipline. The war that follows is the century's deadliest: twenty to thirty million dead across the lower Yangtze, cities starved and massacred by both sides. The Qing survive by decentralizing power to Han provincial armies under Zeng Guofan and Li Hongzhang — a cure that permanently weakens the dynasty it saves.`,
  choices: [
    C('The Heavenly Kingdom takes Nanjing; the Qing fight for survival', 'TPG becomes a real state; provincial armies are raised.', (s, n) => {
      const provs = TAIPING_PROVINCES.filter(p => owns(s, 'QIN', p));
      formNationSafe(s, ['QIN'], 'TPG', provs.length ? provs : TAIPING_PROVINCES, 'QIN');
      if (alive(s, 'TPG')) { defectArmies(s, 'QIN', 'TPG', 0.3, provs);
        spawnArmySafe(s, 'TPG', 'nanjing', 6, 'irregular', 'Taiping Heavenly Army');
        spawnArmySafe(s, 'TPG', 'wuhan', 3, 'irregular', 'Taiping Western Expedition');
        declareWarSafe(s, 'QIN', 'TPG', 'annex_state'); mobilizeSafe(s, 'QIN'); }
      popLoss(s, TAIPING_PROVINCES, 0.15); WE(s, n, 0.08); RAD(s, n, 0.05); setFlag(s, 'taiping');
      return 'Nanjing falls to the Heavenly Kingdom and the Yangtze valley becomes a charnel house. Zeng Guofan raises the Hunan Army because the dynasty\'s own banners cannot fight.';
    }),
    C('Crush the God Worshippers in Guangxi early', 'Pre-emptive repression before the movement marches.', (s, n) => { T(s, n, -100); RAD(s, n, 0.06); popLoss(s, ['guangzhou'], 0.05); return 'Provincial troops massacre the God Worshippers in their villages. The south seethes, but no Heavenly Capital is proclaimed — this time.'; }),
  ] }),
E({ id: 'taiping_foreign_intervention', category: 'asia', nation: 'any', perNation: true, major: true,
  title: 'The Powers and the Taiping: Whom to Back?',
  trigger: (s, n) => ['GBR', 'FRA', 'USA'].includes(n) && alive(s, n) && alive(s, 'TPG') && yearBetween(s, 1853, 1866),
  text: () => `Foreign merchants and missionaries weigh the Heavenly Kingdom: Christian in vocabulary, hostile to opium, promising to open China — or a theocratic rebellion that will destroy the treaty-port trade. Shanghai's foreign community arms its defence; Ward and then Gordon lead the Ever Victorious Army for the Qing; London concludes that a weak, treaty-bound dynasty is a better counterparty than a victorious prophet. The decision helps decide the war and establishes the pattern of foreign intervention in Chinese civil wars, repeated with the Boxers and beyond: the powers back the government that honours the treaties, whatever its other merits.`,
  choices: [
    C('Back the Qing: officers, arms, and the Ever Victorious Army', 'Treaties honoured; Shanghai defended.', (s, n) => { joinWarSafe(s, n, 'QIN', 'TPG'); T(s, n, 60); addRel(s, n, 'QIN', 20); return 'Western officers drill Qing troops and Shanghai holds. The dynasty owes its survival partly to foreign rifles.'; }),
    C('Recognize the Taiping; trade with the Heavenly Kingdom', 'A Christian China as counterparty.', (s, n) => { addRel(s, n, 'TPG', 25); addRel(s, n, 'QIN', -25); T(s, n, 40); return 'Recognition is extended to Nanjing. Missionaries rejoice; opium merchants discover the Heavenly Kingdom means its prohibition.'; }),
    C('Strict neutrality; defend the treaty ports only', 'Let Chinese decide China\'s war.', (s, n) => { P(s, n, 3); return 'The ports are fortified and the interior left to its fate. Both sides buy arms through your merchants anyway.'; }),
  ] }),
E({ id: 'taiping_outcome', category: 'asia', nation: 'any', perNation: true, major: true, aiWeights: [0.80, 0.10, 0.10],
  title: '1864: The Fall of Nanjing — Or the Kingdom Endures',
  trigger: (s, n) => {
    const recipient = (s.player === 'TPG' && alive(s, 'TPG')) ? 'TPG' : 'QIN';
    return n === recipient && alive(s, 'QIN') && alive(s, 'TPG') && yearBetween(s, 1862, 1875);
  },
  text: () => `Zeng Guofan's Hunan Army, Li Hongzhang's Huai Army with Western arms, and Zuo Zongtang's campaigns strangle the Heavenly Kingdom city by city; Nanjing falls in July 1864 amid massacre, Hong Xiuquan already dead by his own hand. The Qing reconquest restores the dynasty and ruins its finances and its central power: provincial governors now command the armies and the likin taxes that pay them. The lower Yangtze's population has fallen by tens of millions; whole counties are resettled by immigrants. A Taiping remnant, a partitioned China of warlord provinces, or a victorious Heavenly Kingdom were all live possibilities in 1853 — which is why the war, not the Opium Wars, is the century's Chinese catastrophe.`,
  choices: [
    C('Qing reconquest: Nanjing retaken, dynasty restored weakened', 'Zeng and Li win; the provinces keep the armies.', (s, n) => { const provs = nationProvinces(s, 'TPG'); formNationSafe(s, ['TPG'], 'QIN'); for (const p of provs) transferProvince(s, p, 'QIN'); endWarSafe(s, 'QIN', 'TPG'); popLoss(s, TAIPING_PROVINCES, 0.12); WE(s, 'QIN', -0.04); addModifier(s, 'QIN', 'tongzhi_restoration', 'Tongzhi Restoration', 12 * 365, { production: 0.03, radicals: -0.02 }); setFlag(s, 'taiping_crushed'); return 'Nanjing falls and the Heavenly Kingdom ends. The dynasty is restored on provincial bayonets it will never fully reclaim.'; }),
    C('Taiping remnant: a Heavenly Kingdom on the Yangtze', 'Partition by exhaustion; two Chinas.', (s, n) => { endWarSafe(s, 'QIN', 'TPG'); P(s, 'TPG', 30); P(s, 'QIN', -20); addRel(s, 'QIN', 'TPG', -40); return 'The war ends in partition. A Taiping state holds the lower Yangtze and China enters the modern age divided.'; }),
    C('Foreign-brokered partition into spheres', 'The powers guarantee zones; China as condominium.', (s, n) => { endWarSafe(s, 'QIN', 'TPG'); INF(s, 'QIN', 5); addModifier(s, 'QIN', 'spheres_of_influence', 'Spheres of influence', 15 * 365, { taxEfficiency: -0.04 }); return 'The powers freeze the front lines into spheres. China survives as a map other empires annotate.'; }),
  ] }),
E({ id: 'ind_sepoy_rebellion', category: 'asia', nation: 'any', perNation: true, major: true, aiWeights: [0.85, 0.15],
  title: '1857: The Sepoy Rebellion — Delhi, Awadh, Jhansi',
  trigger: (s, n) => {
    const recipient = alive(s, 'IND') ? 'IND' : 'GBR';
    return n === recipient && alive(s, n) && yearBetween(s, 1856, 1861) &&
      (ownsAny(s, n, ['delhi', 'lucknow', 'bombay', 'calcutta']) || alive(s, 'PRI') || year(s) >= 1857);
  },
  text: () => `A century of East India Company conquest — annexations by lapse doctrine, Awadh swallowed in 1856, land settlements squeezing peasants, sepoys' caste and pay grievances — ignites over greased cartridges rumoured to be tallowed with cow and pig fat. Meerut mutinies, Delhi is seized and the aged Mughal emperor proclaimed, Awadh rises under its dispossessed taluqdars, the Rani of Jhansi fights and dies a nationalist saint. The British reconquest, with Sikh and Gurkha troops and exemplary hangings, restores control at the price of the Company itself: Crown rule from 1858, an army reorganized by "martial races," and a Raj that thereafter governs through princes and caution. Fragmented India — a restored Mughal centre, independent Awadh and Maratha states — was the road not taken.`,
  choices: [
    C('Reconquer; Crown rule replaces the Company', 'Delhi retaken; the Raj proclaimed; princes guaranteed.', (s, n) => { T(s, n, -250); popLoss(s, ['delhi', 'lucknow'], 0.08); P(s, n, 10); addModifier(s, n, 'raj', 'Crown rule in India', 15 * 365, { production: 0.03, militaryMorale: 0.02 }); setFlag(s, 'crown_rule_india'); if (alive(s, 'PRI')) addRel(s, n, 'PRI', 15); return 'Delhi and Lucknow are retaken and the East India Company abolished. India becomes the Crown\'s, governed more cautiously and no less firmly.'; }),
    C('The rebellion fragments India', 'Delhi, Awadh, and the princes divide the subcontinent.', (s, n) => { if (!alive(s, 'IND')) formNationSafe(s, [], 'IND', ['delhi', 'lucknow', 'lahore'].filter(p => s.provinces && s.provinces[p]), n); else transferList(s, ['delhi', 'lucknow'], 'IND'); if (alive(s, 'IND')) { spawnArmySafe(s, 'IND', 'delhi', 5, 'irregular', 'Sepoy Army'); if (alive(s, 'GBR')) declareWarSafe(s, 'GBR', 'IND', 'annex_state'); } P(s, n, -25); return 'The Mughal standard flies over Delhi and the subcontinent fragments into successor states. Britain holds the ports and plans a reconquest it may never afford.'; }),
  ] }),
E({ id: 'ind_congress_founding', category: 'asia', nation: 'any', perNation: true,
  title: '1885: The Indian National Congress',
  trigger: (s, n) => ['IND', 'GBR'].includes(n) && alive(s, n) && yearBetween(s, 1884, 1892),
  text: () => `Seventy-two delegates — lawyers, journalists, merchants, mostly English-educated — meet in Bombay under a retired British civil servant's presidency to petition for Indian representation in the councils that govern them. The early Congress is loyalist, asking for examinations in India and a voice in budgets; its significance is structural. Railways, telegraphs, a common administrative language, and the memory of 1857 have created an all-India political class where none existed, and its demands will escalate by generation from representation to dominion status to independence. The Raj has built the infrastructure of its own successor.`,
  choices: [
    C('Tolerate Congress; concede council seats', 'Representation in instalments.', (s, n) => { RAD(s, n, -0.03); igShift(s, n, 'intelligentsia', 12); P(s, n, 8); return 'Indian members enter the legislative councils. Congress learns parliamentary procedure and the uses of a national platform.'; }),
    C('Suppress nationalist politics', 'Sedition laws and surveillance of delegates.', (s, n) => { RAD(s, n, 0.05); igShift(s, n, 'intelligentsia', -12); return 'Congress is harassed into radicalism. The moderate petitioners are replaced, in time, by men with larger demands.'; }),
  ] }),
E({ id: 'jpn_perry_black_ships', category: 'asia', nation: 'JPN', major: true,
  title: '1853: Perry\'s Black Ships — Sakoku Ends',
  trigger: s => alive(s, 'JPN') && yearBetween(s, 1852, 1858),
  text: () => `Commodore Perry's steam squadron anchors in Edo Bay with a letter from the American president and guns that make the argument. Japan's two centuries of sakoku — controlled seclusion, Dutch and Chinese trade at Nagasaki only — have preserved the Tokugawa peace and left its coastal defences as matchlock batteries facing shell guns. The shogunate's dilemma is China's lesson read correctly: resist and be beaten in detail, open and dissolve the feudal order that opening enriches and arms. The unequal treaties follow — ports, extraterritoriality, fixed tariffs — and with them the slogan that will destroy the bakufu: sonnō jōi, revere the emperor, expel the barbarians.`,
  choices: [
    C('Open the ports; sign the treaties; learn fast', 'Unequal treaties now, revision as national programme.', (s, n) => { T(s, n, 60); P(s, n, -15); RAD(s, n, 0.05); addRel(s, n, 'USA', 10); addModifier(s, n, 'unequal_treaties_jpn', 'Unequal treaties', 15 * 365, { taxEfficiency: -0.03, radicals: 0.02, research: 0.14 }); setFlag(s, 'japan_opened'); return 'Shimoda and Hakodate open, then Yokohama and Nagasaki. Foreign merchants arrive; so do foreign books, rifles, and the argument that Japan must change or be colonized.'; }),
    C('Resist: expel the barbarians', 'Coastal batteries against steam frigates.', (s, n) => { WE(s, n, 0.06); RAD(s, n, -0.02); if (alive(s, 'USA')) declareWarSafe(s, 'USA', n, 'humiliate'); addModifier(s, n, 'sakoku_defended', 'Sakoku defended', 6 * 365, { radicals: -0.02, production: -0.02 }); return 'The batteries fire and the squadron replies. Japan learns the price of seclusion in a single bombardment.'; }),
  ] }),
E({ id: 'jpn_bakufu_crisis', category: 'asia', nation: 'JPN', major: true,
  title: '1858-68: Bakufu or Emperor? The Westernization Choice',
  trigger: s => alive(s, 'JPN') && yearBetween(s, 1858, 1869) && getFlag(s, 'japan_opened'),
  text: () => `Opening enriches the great southwestern domains — Satsuma and Chōshū buy Western arms, send students abroad, and discover that the shogunate can neither expel the barbarians nor lead modernization. Imperial loyalists rally to the young Emperor Meiji; the bakufu's last shogun, Yoshinobu, resigns his powers in 1867 hoping to survive as first among daimyo. The choice is not really tradition versus modernity — both camps want Western arms — but who will wield the modern state: a reformed shogunate, a domain confederation, or an imperial government that abolishes the domains themselves. Japan's answer determines whether modernization is feudal, federal, or revolutionary.`,
  choices: [
    C('Imperial restoration: the emperor as modernizer', 'Satsuma-Chōshū alliance; the bakufu must go.', (s, n) => { RAD(s, n, 0.03); LOY(s, n, 0.04); setFlag(s, 'imperial_restoration'); return 'The court proclaims direct imperial rule. Tokugawa loyalists must decide whether to fight for a shogunate that has already resigned.'; }),
    C('Reformed shogunate leads westernization', 'Yoshinobu modernizes; domains keep their lords.', (s, n) => { igShift(s, n, 'landowners', 10); RAD(s, n, 0.04); addModifier(s, n, 'bakufu_reform', 'Bakufu reform', 10 * 365, { production: 0.02 }); return 'The shogunate hires French advisers and builds Yokosuka arsenal. Satsuma and Chōshū arm anyway, in the emperor\'s name.'; }),
  ] }),
E({ id: 'jpn_boshin_war', category: 'asia', nation: 'JPN', major: true,
  title: '1868-69: The Boshin War',
  trigger: s => alive(s, 'JPN') && yearBetween(s, 1867, 1871) && getFlag(s, 'japan_opened'),
  text: () => `The imperial army — Satsuma and Chōshū troops with Minié rifles, Armstrong guns, and the imperial brocade banner that makes resistance treason — defeats the shogunate at Toba-Fushimi, takes Edo without a sack (Saigō Takamori's negotiation spares the city), and finishes Tokugawa loyalists in the north and at Hakodate. It is a civil war of perhaps 8,000 dead, remarkably contained, whose victors immediately set about abolishing the order they came from: domains, samurai stipends, caste itself. The Meiji oligarchs understand that beating the bakufu was the easy part; building a state that can revise the unequal treaties is the work of a generation.`,
  choices: [
    C('Imperial victory: Edo surrenders, domains to be abolished', 'Restoration by arms; revolution by decree next.', (s, n) => { spawnArmySafe(s, n, 'kyoto', 4, 'infantry', 'Imperial Army'); P(s, n, 25); LOY(s, n, 0.05); setFlag(s, 'meiji_restoration'); addModifier(s, n, 'meiji_restoration', 'Meiji Restoration', 14 * 365, { production: 0.04, militaryMorale: 0.04, research: 0.18 }); return 'Edo becomes Tokyo, the eastern capital. The emperor moves in; the domains\' days are numbered.'; }),
    C('Bakufu victory: a Tokugawa modernization', 'The shogunate survives and reforms on its own terms.', (s, n) => { RAD(s, n, 0.05); igShift(s, n, 'landowners', 12); setFlag(s, 'bakufu_survives'); return 'Imperial forces are checked and the shogunate endures, chastened and arming. Japan modernizes as a feudal federation, slower and more brittle.'; }),
  ] }),
E({ id: 'jpn_meiji_reforms', category: 'asia', nation: 'JPN', major: true,
  title: '1871-76: The Meiji Reforms — Abolish the Han, Conscript the Nation',
  trigger: s => alive(s, 'JPN') && yearBetween(s, 1869, 1880) &&
    (getFlag(s, 'meiji_restoration') || getFlag(s, 'imperial_restoration') || year(s) >= 1872),
  text: () => `In five years the oligarchs dismantle feudal Japan: domains abolished for prefectures (1871), the Iwakura Mission tours the West studying everything, a land tax in cash replaces rice dues, conscription creates a national army of commoners, samurai stipends are commuted to bonds and sword-wearing banned, compulsory schooling proclaimed, railways and telegraphs built by the state. It is the century's most deliberate modernization, executed by men who had been samurai against the samurai order. The costs are real — peasant tax revolts, samurai rebellions, inflation — and the catch-up bonuses enormous: within thirty years Japan fields a modern army and navy, a constitution, and an industrial base no other Asian state approaches.`,
  choices: [
    C('Full programme: han abolished, conscription, land tax, schools', 'Revolution from above, at speed.', (s, n) => { T(s, n, -150); bump(N(s, n), 'literacy', 10, 0, 100); igShift(s, n, 'landowners', -15, -0.04); igShift(s, n, 'military', 12, 0.03); setLaw(s, n, 'military_service', 'universal_conscription'); setLaw(s, n, 'education', 'public_schools'); P(s, n, 25); addModifier(s, n, 'meiji_modernization', 'Meiji modernization', 26 * 365, { production: 0.11, militaryMorale: 0.06, growth: 0.01, research: 0.55, prestige: 0.16 }); setFlag(s, 'meiji_modernizing'); return 'Prefectures replace domains and conscripts replace samurai. Japan is being rebuilt as a machine for revising the unequal treaties.'; }),
    C('Gradual reform: keep domains and stipends', 'Modernize without revolutionizing society.', (s, n) => { igShift(s, n, 'landowners', 8); addModifier(s, n, 'gradual_modernization', 'Gradual modernization', 15 * 365, { production: 0.03 }); return 'The domains survive as modernizing provinces. Japan changes at the speed its lords permit.'; }),
  ] }),
E({ id: 'jpn_satsuma_rebellion', category: 'asia', nation: 'JPN', major: true,
  title: '1877: The Satsuma Rebellion — The Samurai\'s Last War',
  trigger: s => alive(s, 'JPN') && yearBetween(s, 1876, 1881) && getFlag(s, 'meiji_modernizing'),
  text: () => `Saigō Takamori, hero of the Restoration, leads Satsuma's dispossessed samurai in rebellion against the conscript state they made possible — over Korea policy, stipend commutation, and the dishonour of a Japan that no longer needs swordsmen. The imperial conscript army, commoners with rifles, defeats the finest samurai in Japan at Tabaruzaka and Kumamoto, proving the reforms in blood. Saigō's death becomes national myth, and the oligarchs learn to channel samurai energy outward: into the officer corps, the bureaucracy, and eventually continental expansion. Every modernizing state must survive its own founders.`,
  choices: [
    C('Crush the rebellion with the conscript army', 'Commoner rifles end the samurai age.', (s, n) => { T(s, n, -100); WE(s, n, 0.04); igShift(s, n, 'military', 10); addModifier(s, n, 'conscription_proven', 'Conscription proven', 10 * 365, { militaryMorale: 0.04 }); return 'Satsuma falls and Saigō dies by his own hand. The conscript army is now the state\'s foundation, and everyone knows it.'; }),
    C('Compromise: restore stipends, invade Korea', 'Buy samurai loyalty with foreign war.', (s, n) => { RAD(s, n, 0.03); if (alive(s, 'KOR')) { declareWarSafe(s, n, 'KOR', 'humiliate'); } igShift(s, n, 'landowners', 10); return 'The government channels samurai discontent into a Korean expedition. The bill for modernization is exported.'; }),
  ] }),
E({ id: 'jpn_constitution_industry', category: 'asia', nation: 'JPN', major: true,
  title: '1889-94: Constitution, Industry, and Treaty Revision',
  trigger: s => alive(s, 'JPN') && yearBetween(s, 1885, 1897) && getFlag(s, 'meiji_modernizing'),
  text: () => `The Meiji Constitution of 1889 — Prussian-modelled, emperor-sovereign, with a Diet the oligarchs expect to manage — crowns the institutional programme; state-built factories are sold to private combines that become zaibatsu; textile exports earn the foreign exchange for steel and warships. In 1894 Britain agrees to revise the unequal treaties, extraterritoriality to end in 1899: the founding national goal achieved in forty years. Japan enters the 1890s as the only non-Western state the powers must treat as a peer, and immediately tests the status against China over Korea. Modernization's success creates its own next question: empire, or satiation?`,
  choices: [
    C('Promulgate the constitution; revise the treaties', 'A peer among powers by 1894.', (s, n) => { P(s, n, 75); bump(N(s, n), 'literacy', 6, 0, 100); setLaw(s, n, 'governance', 'constitutional_monarchy'); addModifier(s, n, 'meiji_constitution', 'Meiji Constitution', 18 * 365, { production: 0.06, radicals: -0.02, research: 0.25, prestige: 0.16 }); setFlag(s, 'japan_great_power_track'); return 'The constitution is promulgated and Britain signs treaty revision. Japan has done in a generation what China has not in three.'; }),
    C('Delay constitutionalism; oligarchy unbound', 'No Diet to trouble the genrō.', (s, n) => { RAD(s, n, 0.05); igShift(s, n, 'intelligentsia', -12); return 'The oligarchs rule without a constitution. The freedom-and-people\'s-rights movement radicalizes in reply.'; }),
  ] }),
E({ id: 'qin_self_strengthening', category: 'asia', nation: 'QIN', major: true,
  title: '1861-72: Self-Strengthening — Arsenals and Steamships',
  trigger: s => alive(s, 'QIN') && yearBetween(s, 1860, 1875) &&
    (getFlag(s, 'peking_convention') || getFlag(s, 'taiping_crushed') || year(s) >= 1865),
  text: () => `Prince Gong, Zeng Guofan, Li Hongzhang, and Zuo Zongtang pursue ziqiang, self-strengthening: the Jiangnan and Fuzhou arsenals, steamship lines, a translation bureau rendering Western science, foreign-language schools, and a modern navy on paper. The formula — Chinese learning for essence, Western learning for use (ti-yong) — tries to import technique without institutions: no parliament, no joint-stock law worth the name, no fiscal reform, and conservative officials who regard railways as feng shui violations and telegraphs as barbarian tricks. Success depends entirely on funding continuity and court protection against the conservative faction around the Empress Dowager Cixi. The comparison with Meiji Japan, starting later with less, will be merciless.`,
  choices: [
    C('Fund the arsenals, steamships, and translation bureaus', 'Li Hongzhang\'s programme, protected at court.', (s, n) => { T(s, n, -180); igShift(s, n, 'industrialists', 10, 0.03); igShift(s, n, 'clergy', -8); addModifier(s, n, 'self_strengthening', 'Self-Strengthening', 15 * 365, { production: 0.05, militaryMorale: 0.04 }); setFlag(s, 'self_strengthening'); return 'Rifles and steamers roll out of Jiangnan arsenal. Whether technique without institutions can save the dynasty is now an empirical question.'; }),
    C('Conservatives prevail: technique corrupts the essence', 'Arsenals starved; classical learning defended.', (s, n) => { RAD(s, n, 0.03); igShift(s, n, 'clergy', 10); addModifier(s, n, 'conservative_court', 'Conservative court', 10 * 365, { production: -0.02, radicals: 0.02 }); return 'The reformers are checked and the arsenals decay. The dynasty chooses cultural purity over survival equipment.'; }),
  ] }),
E({ id: 'qin_beiyang_fleet', category: 'asia', nation: 'QIN',
  title: '1875-88: The Beiyang Fleet — Modernization\'s Test Piece',
  trigger: s => alive(s, 'QIN') && yearBetween(s, 1874, 1890) && getFlag(s, 'self_strengthening'),
  text: () => `Li Hongzhang builds the Beiyang Fleet around German-built ironclads, the Dingyuan and Zhenyuan — on paper the strongest navy in Asia. The reality is institutional: divided regional fleets that will not cooperate, corrupt procurement, shells filled with sand or not at all, and funds diverted to Cixi's Summer Palace marble boat. A fleet is a system — training, logistics, command, industry — and Self-Strengthening has bought the hulls without the system. The test, when it comes against Japan in 1894, will measure the difference between purchasing modernity and building it.`,
  choices: [
    C('Fund the fleet properly: training, shells, dockyards', 'A navy as a system, not a purchase.', (s, n) => { T(s, n, -200); addModifier(s, n, 'beiyang_fleet', 'Beiyang Fleet', 12 * 365, { militaryMorale: 0.05 }); setFlag(s, 'beiyang_strong'); return 'The ironclads drill with live shells and full bunkers. For once, the paper strength and the real one coincide.'; }),
    C('Buy hulls; divert the rest to the court', 'Prestige ships, empty magazines.', (s, n) => { T(s, n, -80); P(s, n, 10); addModifier(s, n, 'beiyang_fleet', 'Beiyang Fleet (hollow)', 12 * 365, { militaryMorale: 0.01 }); return 'The fleet reviews beautifully. Its shell rooms tell another story, which only battle will publish.'; }),
  ] }),
E({ id: 'sino_japanese_war', category: 'asia', nation: 'any', perNation: true, major: true,
  title: '1894-95: The First Sino-Japanese War — Korea and the Yalu',
  trigger: (s, n) => {
    const recipient = alive(s, 'JPN') ? 'JPN' : 'QIN';
    return n === recipient && alive(s, 'JPN') && alive(s, 'QIN') && yearBetween(s, 1893, 1898);
  },
  text: () => `Korea — China's tributary, Japan's "dagger pointed at the heart" — is the prize. The Donghak rebellion gives both armies a pretext to land; Japan, having planned the war for a decade, destroys the Beiyang Fleet at the Yalu, takes Port Arthur with massacre, and dictates the Treaty of Shimonoseki: Korean independence (under Japanese influence), Taiwan and the Liaodong Peninsula ceded, a huge indemnity. Russia, France, and Germany then force Japan to return Liaodong — the Triple Intervention — teaching Tokyo that it needs allies and a bigger navy. For China the defeat by a former tributary is a civilizational shock that discredits Self-Strengthening and launches both the Hundred Days reform and revolutionary republicanism.`,
  choices: [
    C('War for Korea: the modernized state tests itself', 'Yalu, Port Arthur, Shimonoseki.', (s, n) => { declareWarSafe(s, 'JPN', 'QIN', 'humiliate'); mobilizeSafe(s, 'JPN'); mobilizeSafe(s, 'QIN');
      if (getFlag(s, 'beiyang_strong')) { P(s, 'QIN', 15); WE(s, 'JPN', 0.06); addModifier(s, 'QIN', 'beiyang_vindicated', 'Beiyang vindicated', 8 * 365, { militaryMorale: 0.04 }); }
      else { transferList(s, ['taipei'], 'JPN', 'QIN'); T(s, 'QIN', -250); T(s, 'JPN', 150); P(s, 'JPN', 45); P(s, 'QIN', -35); }
      setFlag(s, 'sino_japanese_war'); return getFlag(s, 'beiyang_strong') ? 'The Beiyang Fleet fights as a system and Japan\'s timetable breaks. Self-Strengthening, funded properly, has passed its examination.' : 'The Beiyang Fleet is destroyed and Taiwan ceded. Japan is a great power; China\'s reform debate becomes a survival debate.'; }),
    C('Negotiate Korean neutrality', 'A buffer kingdom guaranteed by both empires.', (s, n) => { addRel(s, 'JPN', 'QIN', 15); P(s, 'JPN', 8); P(s, 'QIN', 8); return 'Korea is neutralized by agreement. Both armies stand down, and the test of modernizations is postponed.'; }),
  ] }),
E({ id: 'qin_hundred_days', category: 'asia', nation: 'QIN', major: true,
  title: '1898: The Hundred Days — Reform or Coup',
  trigger: s => alive(s, 'QIN') && yearBetween(s, 1896, 1900) &&
    (getFlag(s, 'sino_japanese_war') || pressure(s, 'QIN') >= 12 || year(s) >= 1898),
  text: () => `The young Guangxu Emperor, advised by Kang Youwei and Liang Qichao, issues a flood of reform edicts in the summer of 1898: modern schools, abolition of the eight-legged essay, railways, a budget, streamlined administration — Meiji in a hundred days. The conservative faction around Cixi, whose power the reforms threaten, answers with a coup: the emperor confined, six reformers executed, Kang and Liang exiled to argue China's future from abroad. The fork is real. A reforming Qing might have become a constitutional monarchy that survived; the coup instead radicalizes a generation toward republican revolution and leaves the court to the Boxer catastrophe of 1900.`,
  choices: [
    C('The coup: Cixi crushes the reforms', 'Six gentlemen executed; the emperor a prisoner.', (s, n) => { RAD(s, n, 0.07); igShift(s, n, 'intelligentsia', -18, -0.04); igShift(s, n, 'clergy', 10); addModifier(s, n, 'conservative_coup', 'Conservative coup', 8 * 365, { radicals: 0.04 }); return 'Reform is beheaded in the marketplace. Exiled reformers and revolutionary students now compete to inherit China.'; }),
    C('The reforms stand: constitutional modernization', 'Guangxu\'s programme, Meiji-style, a generation late.', (s, n) => { T(s, n, -150); bump(N(s, n), 'literacy', 6, 0, 100); setLaw(s, n, 'governance', 'constitutional_monarchy'); addModifier(s, n, 'hundred_days', 'Hundred Days reforms', 15 * 365, { production: 0.06, radicals: -0.03 }); setFlag(s, 'qin_reforming'); return 'Schools, railways, and a constitution proceed under imperial authority. The dynasty attempts to become its own successor.'; }),
  ] }),
E({ id: 'kor_opening', category: 'asia', nation: 'KOR',
  title: '1876-94: Korea — The Hermit Kingdom Pried Open',
  trigger: s => alive(s, 'KOR') && yearBetween(s, 1874, 1896),
  text: () => `Korea, Confucian tributary of China and determinedly closed, is opened by Japanese gunboat diplomacy in 1876 (the Treaty of Ganghwa, copying the unequal treaties Japan itself suffered), then courted by Russia, Britain, and America as a buffer. The court splits into pro-Chinese conservatives, pro-Japanese reformers, and the Donghak religious movement of the peasantry. Every neighbour's modernization programme includes Korea: Japan's security, China's tributary prestige, Russia's warm-water port. Korean reformers — the Independence Club, a newspaper, a parliament campaign — try to build a state fast enough to be a subject rather than an object of this competition.`,
  choices: [
    C('Reform and balance the neighbours', 'Independence Club programme; play Japan against Russia.', (s, n) => { P(s, n, 15); addModifier(s, n, 'korean_reform', 'Korean reform', 10 * 365, { production: 0.03, radicals: -0.02 }); return 'Seoul acquires newspapers, a tramway, and a reform movement. The neighbours\' rivalry is Korea\'s only shield.'; }),
    C('Cling to the Chinese tributary order', 'Confucian loyalty; no reforms, no opening.', (s, n) => { addRel(s, n, 'QIN', 20); RAD(s, n, 0.04); return 'The court reaffirms the old order while gunboats chart its coasts. Donghak peasants draw their conclusions.'; }),
  ] }),
E({ id: 'sia_rama_v_modernization', category: 'asia', nation: 'SIA',
  title: 'Siam: Rama V Modernizes Between Two Empires',
  trigger: s => alive(s, 'SIA') && yearBetween(s, 1868, 1895),
  text: () => `Siam survives the colonial century by the most skilful statecraft in Southeast Asia: Mongkut and Chulalongkorn abolish slavery gradually, build railways and a modern bureaucracy, hire Western advisers, and — crucially — cede peripheral claims to Britain and France (Laos in 1893 after French gunboats force the Chao Phraya) to preserve the core. Bangkok plays London against Paris so that each prefers a buffer to the other's colony. The result is the only Southeast Asian state never colonized, at the price of territory and of a modernization directed from the throne.`,
  choices: [
    C('Modernize and concede the periphery', 'Railways, abolition, and buffer diplomacy.', (s, n) => { abolishSlavery(s, n, true); T(s, n, -80); P(s, n, 25); addRel(s, n, 'GBR', 15); addRel(s, n, 'FRA', 10); addModifier(s, n, 'siamese_modernization', 'Siamese modernization', 15 * 365, { production: 0.04 }); return 'Siam reforms, cedes Laos and the Malay claims, and keeps its throne. The buffer strategy works because both empires prefer it.'; }),
    C('Defend every claim; no concessions', 'Territorial integrity against both empires at once.', (s, n) => { WE(s, n, 0.05); addRel(s, n, 'FRA', -30); addRel(s, n, 'GBR', -20); return 'Gunboats ascend the Chao Phraya and the palace is under their guns. Integrity defended everywhere is lost somewhere.'; }),
  ] }),
E({ id: 'irn_tobacco_constitutional', category: 'asia', nation: 'IRN',
  title: '1891-1906: Persia — Tobacco Protest and Constitutionalism',
  trigger: s => alive(s, 'IRN') && yearBetween(s, 1889, 1900),
  text: () => `The Qajar shahs finance their court by selling concessions — customs, railways, a tobacco monopoly to a British company in 1890 — until the ulama declare tobacco use forbidden and a nationwide boycott forces cancellation: the first mass movement in modern Iran, and a lesson that foreign concessions can be reversed by popular-religious mobilization. Russia and Britain meanwhile divide Persia into spheres by loan and pressure; the constitutional movement gathering by 1900 demands a majlis to control concessions and budgets. Persia's century is the struggle to modernize without being partitioned, a game it plays better than most.`,
  choices: [
    C('Cancel the tobacco concession; heed the ulama', 'Popular sovereignty in religious dress.', (s, n) => { T(s, n, -60); RAD(s, n, -0.04); igShift(s, n, 'clergy', 15, 0.04); addRel(s, n, 'GBR', -15); return 'The monopoly is cancelled and the boycott lifts. Tehran learns that concessions have a domestic price.'; }),
    C('Sell more concessions; balance Russia and Britain', 'Loans from both empires, sovereignty mortgaged.', (s, n) => { T(s, n, 150); RAD(s, n, 0.06); addRel(s, n, 'RUS', 10); addRel(s, n, 'GBR', 10); addModifier(s, n, 'concessions_economy', 'Concessions economy', 10 * 365, { taxEfficiency: -0.03, radicals: 0.03 }); return 'Customs and railways are pledged to foreign lenders. The court is solvent; the country is collateral.'; }),
  ] }),
E({ id: 'afg_great_game', category: 'asia', nation: 'AFG',
  title: 'The Great Game: Afghanistan Between Empires',
  trigger: s => alive(s, 'AFG') && yearBetween(s, 1838, 1895),
  text: () => `Britain invades Afghanistan in 1839 to install a client against Russian influence and loses an entire army in the retreat from Kabul in 1842 — the century's most famous imperial disaster. A second war in 1878-80 ends with a buffer settlement: Britain controls Afghan foreign policy, the Amir Abdur Rahman centralizes the state with British subsidies and ruthless methods, and the Durand Line of 1893 cuts through Pashtun lands. Russia advances through Central Asia to the Afghan border meanwhile. Afghanistan's survival as a buffer is thus both its protection and its curse: too important to be left alone, too hard to digest.`,
  choices: [
    C('Buffer settlement: subsidies and a strong Amir', 'British money, Afghan centralization, Russian border quiet.', (s, n) => { T(s, n, 80); addRel(s, n, 'GBR', 15); addRel(s, n, 'RUS', -10); addModifier(s, n, 'buffer_state', 'Buffer state', 15 * 365, { militaryMorale: 0.04 }); return 'Kabul centralizes on British subsidies. The passes stay closed to both empires, which is the arrangement\'s point.'; }),
    C('Defy both empires; tribal independence', 'No subsidies, no foreign policy control.', (s, n) => { RAD(s, n, -0.02); LOY(s, n, 0.04); addRel(s, n, 'GBR', -20); addRel(s, n, 'RUS', -15); return 'The tribes keep their independence and their feuds. Empires probe the passes and count the cost of the last retreat.'; }),
  ] }),
E({ id: 'vie_french_indochina', category: 'asia', nation: 'VIE',
  title: '1858-85: France Conquers Vietnam',
  trigger: s => alive(s, 'VIE') && yearBetween(s, 1857, 1888),
  text: () => `France, seeking a base to rival British Hong Kong and a route to China via the Mekong, takes Saigon in 1859, annexes Cochinchina, and by 1885, after war with China over Tonkin, establishes protectorates over Annam and Tonkin — French Indochina. The Nguyen court, Confucian and fiscally brittle, alternates resistance and collaboration; mandarin-led Can Vuong resistance fights on for a decade. Vietnam's fate is Siam's counterfactual: a state that could not modernize fast enough, facing an empire that wanted a colony more than a buffer.`,
  choices: [
    C('Resist: Can Vuong and Chinese alliance', 'Mandarin resistance; war with France over Tonkin.', (s, n) => { if (alive(s, 'FRA')) declareWarSafe(s, 'FRA', n, 'annex_state'); spawnArmySafe(s, n, 'saigon', 3, 'irregular', 'Can Vuong resistance'); WE(s, n, 0.06); return 'Resistance spreads through Annam and Tonkin. French columns hold the deltas and bleed in the hills.'; }),
    C('Protectorate: preserve the throne under France', 'Nguyen dynasty survives as French client.', (s, n) => { addRel(s, n, 'FRA', 15); P(s, n, -15); addModifier(s, n, 'french_protectorate', 'French protectorate', 15 * 365, { taxEfficiency: -0.03 }); return 'The emperor reigns in Hue under a French resident. Indochina is assembled around the throne it hollowed.'; }),
  ] }),
E({ id: 'bur_british_annexation', category: 'asia', nation: 'BUR',
  title: '1852-85: Burma Annexed in Instalments',
  trigger: s => alive(s, 'BUR') && yearBetween(s, 1851, 1888),
  text: () => `Britain takes Lower Burma in 1852 for its rice and teak and its position between India and China; in 1885, alarmed by French intrigue at Mandalay, it annexes the rest in a fortnight's campaign and exiles King Thibaw. Burma becomes a province of British India, its rice delta developed for export, its monarchy abolished, its resistance — dacoit bands and monk-led movements — continuing for years. The annexation completes the colonial encirclement of Siam and demonstrates the era's rule: a state bordering a great empire's possessions survives only if the empire prefers a buffer, as with Siam, or cannot digest it, as with Afghanistan.`,
  choices: [
    C('Resist annexation; guerrilla war from the hills', 'Mandalay falls; the countryside does not.', (s, n) => { if (alive(s, 'GBR')) declareWarSafe(s, 'GBR', n, 'annex_state'); spawnArmySafe(s, n, 'rangoon', 3, 'irregular', 'Burmese resistance'); WE(s, n, 0.06); return 'The king is exiled and the delta occupied. Resistance bands make the annexation expensive for a decade.'; }),
    C('Negotiate a protectorate; keep the throne', 'Thibaw reigns under British resident.', (s, n) => { addRel(s, n, 'GBR', 15); P(s, n, -12); return 'Burma survives as a protected kingdom. Rangoon\'s rice trade is British in all but flag.'; }),
  ] }),
];
// ================= AFRICA & MIDDLE EAST =================
const AFRICA_EVENTS = [
E({ id: 'egy_suez_concession', category: 'africa', nation: 'any', perNation: true, major: true,
  title: '1854: The Suez Concession — De Lesseps and the Canal Company',
  trigger: (s, n) => {
    const recipient = alive(s, 'EGY') ? 'EGY' : (alive(s, 'FRA') ? 'FRA' : 'GBR');
    return n === recipient && yearBetween(s, 1853, 1868) && !getFlag(s, 'suez_concession');
  },
  text: () => `Ferdinand de Lesseps, French consul turned promoter, persuades Said Pasha to grant a 99-year concession for a canal through the Isthmus of Suez — a ditch that will cut the London-Bombay voyage by weeks and make Egypt the hinge of world trade. The terms favour the company: Egypt provides labour and land, takes a minority of shares, and guarantees the enterprise against its own treasury. Britain, fearing a French-controlled artery to India, opposes the project diplomatically for a decade. The canal is simultaneously Egypt's modernization showcase and the instrument of its financial subjugation: the debt incurred to build it leads, by a straight line, to British occupation in 1882.`,
  choices: [
    C('Grant the concession to the Suez Canal Company', 'French capital, Egyptian labour, 99 years.', (s, n) => { T(s, n, -80); P(s, n, 15); addRel(s, n, 'FRA', 25); addRel(s, n, 'GBR', -15); setFlag(s, 'suez_concession'); return 'The concession is signed and surveyors fan out across the isthmus. London begins calculating how to control a canal it failed to prevent.'; }),
    C('Build the canal as an Egyptian state work', 'Egyptian finance, Egyptian sovereignty, slower digging.', (s, n) => { T(s, n, -250); P(s, n, 20); addRel(s, n, 'FRA', -10); setFlag(s, 'suez_concession'); setFlag(s, 'suez_egyptian'); return 'The canal proceeds as a state enterprise. The debt is Egypt\'s, but so, crucially, is the canal.'; }),
    C('Refuse: no canal through Egypt', 'The isthmus stays desert; trade sails around Africa.', (s, n) => { addRel(s, n, 'GBR', 10); P(s, n, -5); return 'The concession is refused. World trade keeps the Cape route and Egypt keeps its independence a while longer.'; }),
  ] }),
E({ id: 'egy_suez_construction', category: 'africa', nation: 'any', perNation: true, major: true,
  title: '1859-69: Digging the Canal — Corvée and Debt',
  trigger: (s, n) => {
    const recipient = alive(s, 'EGY') ? 'EGY' : (alive(s, 'FRA') ? 'FRA' : 'GBR');
    return n === recipient && yearBetween(s, 1859, 1874) && getFlag(s, 'suez_concession');
  },
  text: () => `Tens of thousands of Egyptian fellahin are conscripted by corvée to dig with picks and baskets in the desert; cholera and exhaustion kill thousands whose names no company report records. Ismail Pasha, succeeding Said, borrows in Paris and London at ruinous rates to buy Egypt's shares and modernize Cairo for the opening — palaces, opera house, Haussmann boulevards. The canal is an engineering triumph built on coerced labour and foreign loans, the characteristic finance of the century's megaprojects. When it opens, Egypt will own a minority stake in the world's most strategic waterway and debts it cannot service.`,
  choices: [
    C('Corvée labour and foreign loans: finish on schedule', 'The ditch dug by conscripts; the debt by bankers.', (s, n) => { T(s, n, 250); RAD(s, n, 0.06); popLoss(s, ['suez', 'cairo'], 0.03); setFlag(s, 'suez_building'); startSuezSafe(s, n); addModifier(s, n, 'suez_debt', 'Suez debt', 15 * 365, { taxEfficiency: -0.04, radicals: 0.02 }); return 'The canal advances through the desert on conscript labour. European bondholders acquire a mortgage on Egypt\'s future.'; }),
    C('Paid labour and slower construction', 'Wages instead of corvée; opening delayed, legitimacy kept.', (s, n) => { T(s, n, 120); RAD(s, n, -0.02); setFlag(s, 'suez_building'); startSuezSafe(s, n); return 'Workers are hired, not conscripted, and the digging slows. The canal that opens will not be a graveyard with a waterway through it.'; }),
  ] }),
E({ id: 'suez_opening', category: 'africa', nation: 'any', perNation: true, major: true,
  title: '1869: The Suez Canal Opens',
  trigger: (s, n) => {
    const recipient = alive(s, 'EGY') ? 'EGY' : (alive(s, 'GBR') ? 'GBR' : 'FRA');
    return n === recipient && yearBetween(s, 1868, 1882) &&
      (getFlag(s, 'suez_concession') || getFlag(s, 'suez_building'));
  },
  text: () => `Empress Eugénie leads the procession of yachts through the canal in November 1869; Verdi's Aida is commissioned for Cairo's new opera house. The voyage from London to Bombay falls from three months around the Cape to three weeks. Steamships, which need coaling stations, now thread the Mediterranean, Red Sea, and Indian Ocean into a single imperial artery — and Egypt, astride it, becomes too strategic for any power to leave in weak hands. The canal's opening is thus both Egypt's apotheosis and the beginning of its occupation: within thirteen years British troops will land to secure the waterway from the Egyptians.`,
  choices: [
    C('Open the canal to world shipping', 'Tolls, trade, and strategic centrality.', (s, n) => { openSuez(s); const egy = alive(s, 'EGY') ? 'EGY' : n; T(s, egy, 150); P(s, egy, 30); addModifier(s, egy, 'suez_tolls', 'Suez tolls', 20 * 365, { production: 0.05, taxEfficiency: 0.03 }); for (const g of ['GBR', 'FRA']) if (alive(s, g)) addModifier(s, g, 'suez_route', 'Suez route to India', 20 * 365, { production: 0.03 }); setFlag(s, 'suez_open'); return 'Ships transit from Port Said to Suez in a day. Egypt collects tolls and the attention of every admiralty in Europe.'; }),
    C('Restrict transit: Egyptian control, high tolls', 'Sovereignty priced into every passage.', (s, n) => { openSuez(s); const egy = alive(s, 'EGY') ? 'EGY' : n; T(s, egy, 90); addRel(s, egy, 'GBR', -20); addRel(s, egy, 'FRA', -15); setFlag(s, 'suez_open'); return 'Tolls are set for revenue and control. London and Paris begin discussing the canal\'s security in terms that exclude Egypt.'; }),
  ] }),
E({ id: 'gbr_suez_shares', category: 'africa', nation: 'GBR', major: true,
  title: '1875: Disraeli Buys the Suez Shares',
  trigger: s => alive(s, 'GBR') && alive(s, 'EGY') && yearBetween(s, 1874, 1880) && getFlag(s, 'suez_open'),
  text: () => `Ismail Pasha, bankrupt, offers Egypt's 44 percent of Suez Canal shares for sale; Disraeli, without consulting Parliament, borrows four million pounds from the Rothschilds overnight and buys them, announcing to Queen Victoria: "You have it, Madam." The purchase makes Britain the canal's largest shareholder and gives London a direct stake in Egypt's solvency — which becomes, within seven years, a rationale for occupation. It is also a model of the era's finance-imperialism: shares, loans, and debt commissions as instruments of control cheaper than armies, until armies are needed to protect them.`,
  choices: [
    C('Buy Egypt\'s shares with Rothschild money', 'Four million overnight; the canal is half-British.', (s, n) => { T(s, n, -200); P(s, n, 25); addRel(s, n, 'EGY', 10); addRel(s, n, 'FRA', -15); setFlag(s, 'britain_suez_shares'); if (alive(s, 'EGY')) T(s, 'EGY', 150); return 'The shares are Britain\'s and the Rothschilds are repaid with interest. Egypt\'s debt, and Britain\'s interest in collecting it, both deepen.'; }),
    C('Let France buy the shares', 'A French canal; Britain relies on sea power.', (s, n) => { addRel(s, n, 'FRA', 10); P(s, n, -10); return 'Paris acquires the Egyptian stake. The road to India runs through a French company\'s toll booths.'; }),
  ] }),
E({ id: 'egy_debt_urabi', category: 'africa', nation: 'EGY', major: true,
  title: '1876-82: Debt, the Dual Control, and Urabi\'s Revolt',
  trigger: s => alive(s, 'EGY') && yearBetween(s, 1876, 1885) && getFlag(s, 'suez_open'),
  text: () => `Egypt defaults; Britain and France impose a Dual Control of its finances, foreign controllers approving every budget line while fellahin taxes rise to service European bonds. Colonel Ahmed Urabi leads an army-and-nation movement — "Egypt for the Egyptians" — demanding a constitution and an end to foreign tutelage and Turco-Circassian officer privilege. The Khedive temporizes, Alexandria riots kill Europeans in June 1882, and the British fleet bombards the city in July. Debt collection has become regime change: the bondholders' Egypt cannot be governed against Egyptians indefinitely without troops, and troops are coming.`,
  choices: [
    C('Back Urabi: constitution and debt repudiation', 'Egypt for the Egyptians; Europe answers with fleets.', (s, n) => { RAD(s, n, -0.04); LOY(s, n, 0.05); igShift(s, n, 'military', 15, 0.04); addRel(s, n, 'GBR', -35); addRel(s, n, 'FRA', -25); setFlag(s, 'urabi_revolt'); spawnArmySafe(s, n, 'cairo', 4, 'infantry', 'Urabi\'s Army'); return 'Urabi\'s government proclaims a constitution and audits the debt. British warships assemble off Alexandria.'; }),
    C('Submit to the Dual Control; pay the bondholders', 'Solvency under foreign controllers.', (s, n) => { T(s, n, -120); RAD(s, n, 0.06); addRel(s, n, 'GBR', 15); addModifier(s, n, 'dual_control', 'Anglo-French Dual Control', 10 * 365, { taxEfficiency: -0.04, radicals: 0.03 }); return 'Foreign controllers balance the budget on fellahin backs. The army\'s Egyptian officers plot in the barracks.'; }),
  ] }),
E({ id: 'gbr_occupation_egypt', category: 'africa', nation: 'GBR', major: true,
  title: '1882: Britain Occupies Egypt',
  trigger: s => alive(s, 'GBR') && alive(s, 'EGY') && yearBetween(s, 1881, 1888) &&
    (getFlag(s, 'urabi_revolt') || getFlag(s, 'britain_suez_shares') || year(s) >= 1883),
  text: () => `Wolseley's expedition lands, defeats Urabi at Tel el-Kebir in a dawn attack, and occupies Cairo — officially temporarily, to restore the Khedive and secure the canal. The occupation lasts seventy years. Evelyn Baring, Lord Cromer, rules as consul-general through Egyptian ministers, reforming finances and irrigation while vetoing the nationalism his reforms educate. France, which declined to join the expedition, nurses the grievance to Fashoda in 1898. Egypt's case becomes the type specimen of informal empire: no annexation, complete control, and a nationalist movement — Mustafa Kamil, then the Wafd — that occupation itself creates.`,
  choices: [
    C('Occupy Egypt; rule through the Khedive', 'Tel el-Kebir, then Cromer\'s veiled protectorate.', (s, n) => { declareWarSafe(s, n, 'EGY', 'humiliate'); spawnArmySafe(s, n, 'alexandria', 5, 'infantry', 'Egyptian Expeditionary Force'); T(s, n, -120); P(s, n, 20); INF(s, n, 8); if (alive(s, 'EGY')) { addModifier(s, 'EGY', 'british_occupation', 'British occupation', 20 * 365, { taxEfficiency: 0.03, radicals: 0.03 }); RAD(s, 'EGY', 0.05); } setFlag(s, 'egypt_occupied'); return 'Cairo is occupied and the canal secured. The temporary occupation acquires the permanence of all such arrangements.'; }),
    C('Bombard Alexandria, then withdraw', 'Punish, collect, and leave Egypt to Egyptians.', (s, n) => { T(s, n, 60); P(s, n, 5); addRel(s, n, 'EGY', -10); return 'The fleet shells Alexandria and sails. Urabi\'s Egypt survives, indebted and defiant, astride the canal.'; }),
  ] }),
E({ id: 'congo_free_state', category: 'africa', nation: 'any', perNation: true, major: true,
  title: '1885: The Congo Free State — Leopold\'s Private Colony',
  trigger: (s, n) => ['BEL', 'GBR', 'FRA', 'GER'].includes(n) && alive(s, n) && yearBetween(s, 1884, 1892),
  text: () => `At Berlin, the powers award the Congo basin to Leopold II of Belgium as his personal property — the Congo Free State, justified as a free-trade, anti-slavery philanthropy. It becomes instead a rubber terror: quotas enforced by hostage-taking, mutilation, and massacre, perhaps ten million dead, exposed by Roger Casement's report and E. D. Morel's campaign until Belgium annexes it in 1908. The Congo is the Scramble's moral centre: the rules of effective occupation and free trade, proclaimed at Berlin, administered as extraction. Every colonial power's hands are dirty; Leopold's are simply the most documented.`,
  choices: [
    C('Recognize Leopold\'s Congo; claim free-trade access', 'The Berlin settlement honoured in the breach.', (s, n) => { colonizeSafe(s, n, 'kinshasa'); T(s, n, 60); P(s, n, 8); INF(s, n, 4); return 'The Congo Free State is recognized and rubber flows. Reports of the quota system are filed and disbelieved, for now.'; }),
    C('Demand international administration of the Congo', 'Free trade and native protection enforced.', (s, n) => { P(s, n, 12); addRel(s, n, 'BEL', -15); return 'An international commission governs the basin. Leopold\'s philanthropy is denied its private empire.'; }),
  ] }),
E({ id: 'scramble_race', category: 'africa', nation: 'any', perNation: true, once: false, cooldownYears: 5,
  title: 'The Scramble: Effective Occupation',
  trigger: (s, n) => ['GBR', 'FRA', 'GER', 'ITA', 'SPA', 'POR', 'BEL'].includes(n) && alive(s, n) &&
    yearBetween(s, 1884, 1900) && hashChance(s, n, 'scramble', 0.07),
  text: () => `The Berlin rules require effective occupation — flags, treaties, stations — so columns race for the interior: French from Senegal toward Chad and the Nile, British from the Cape toward Cairo in Rhodes's dream, Germans into East and South-West Africa, Italians toward Ethiopia. African states resist with varying success: Samori's empire fights France for a decade, the Ashanti hold out to 1900, Ethiopia destroys an Italian army at Adwa. By 1900 perhaps ninety percent of Africa is under European rule, partitioned by straight lines through peoples who were not consulted. The race's endpoint is Fashoda in 1898, where French and British columns meet on the Nile and nearly start the war the alliance system later manages.`,
  choices: [
    C('Race for the interior: columns, treaties, stations', 'Effective occupation before a rival flag arrives.', (s, n) => { T(s, n, -90); P(s, n, 18); INF(s, n, 5); const targets = ['lagos', 'dar_es_salaam', 'zanzibar', 'abidjan', 'libreville', 'mogadishu', 'kinshasa', 'nairobi', 'windhoek', 'harare']; for (const p of targets) { if (s.provinces && s.provinces[p] && ownerOf(s, p) === 'UNC') { colonizeSafe(s, n, p); break; } } addModifier(s, n, 'scramble_claims', 'Scramble claims', 10 * 365, { production: 0.02 }); return 'Columns march and treaties are signed with chiefs who cannot read them. The map fills with your colour.'; }),
    C('Consolidate existing colonies; skip the race', 'Depth over breadth in Africa.', (s, n) => { addModifier(s, n, 'colonial_consolidation', 'Colonial consolidation', 8 * 365, { production: 0.03 }); return 'Existing colonies get railways and administrators instead of new flags. Rivals take the interior and the incidents that come with it.'; }),
  ] }),
E({ id: 'zulu_war', category: 'africa', nation: 'GBR', major: true, aiWeights: [0.80, 0.10, 0.10],
  title: '1879: The Zulu War — Isandlwana',
  trigger: s => alive(s, 'GBR') && yearBetween(s, 1878, 1884) &&
    (alive(s, 'ZUL') || ownsAny(s, 'GBR', ['cape_town', 'durban'])),
  text: () => `Sir Bartle Frere, seeking a South African confederation, manufactures an ultimatum to Cetshwayo's Zulu kingdom — disband the impi system that is the state — and invades with a column too small and too dispersed. At Isandlwana, 20,000 Zulu warriors with assegais and captured rifles annihilate a British camp, killing over 1,300; Rorke's Drift's defence the same day becomes the empire's consoling legend. Reinforced, Britain wins at Ulundi, captures Cetshwayo, and partitions Zululand. The war demonstrates both African military capacity — the impi system was a formidable national army — and the industrial gap: Gatling guns and logistics against courage and numbers.`,
  choices: [
    C('Commit in force: reinforcements, Ulundi, annexation', 'The empire answers Isandlwana with an army corps.', (s, n) => { if (alive(s, 'ZUL')) declareWarSafe(s, n, 'ZUL', 'annex_state'); spawnArmySafe(s, n, 'durban', 5, 'infantry', 'Zululand Expedition'); T(s, n, -120); transferList(s, ['zululand'], n, 'ZUL'); if (alive(s, 'ZUL') && provinceCount(s, 'ZUL') === 0) N(s, 'ZUL').alive = false; P(s, n, 12); return 'Ulundi breaks the impi and Zululand is partitioned. Isandlwana is avenged and never quite explained away.'; }),
    C('Limited invasion: the Isandlwana disaster', 'Undercommit; the impi destroys a column.', (s, n) => { if (alive(s, 'ZUL')) { declareWarSafe(s, n, 'ZUL', 'humiliate'); spawnArmySafe(s, 'ZUL', 'zululand', 6, 'irregular', 'Zulu Impi'); P(s, 'ZUL', 30); } P(s, n, -25); WE(s, n, 0.05); return 'Isandlwana destroys the invasion column and the government\'s credibility. Cetshwayo negotiates from strength, for now.'; }),
    C('Recognize Zululand; confederate by negotiation', 'Cetshwayo as partner, not target.', (s, n) => { addRel(s, n, 'ZUL', 25); P(s, n, 5); return 'Zululand enters a South African confederation as a protected kingdom. The impi keeps its spears and its king.'; }),
  ] }),
E({ id: 'eth_modernization', category: 'africa', nation: 'ETH', major: true,
  title: 'Ethiopia Modernizes: Tewodros, Yohannes, Menelik',
  trigger: s => alive(s, 'ETH') && yearBetween(s, 1850, 1892),
  text: () => `Ethiopia — an ancient Christian empire of highland kingdoms — reunifies under Tewodros II, who builds cannon, courts British help, and dies at Magdala in 1868 when that help arrives as an invasion to rescue hostages. Yohannes IV defeats Egyptians and Mahdists; Menelik II, expanding south and buying modern rifles with coffee and ivory revenues, plays Italy, France, and Russia against each other for arms. The pattern is the successful version of Self-Strengthening: a centralized monarchy taxing trade to import weapons, adopting technique without surrendering sovereignty, and preparing for the colonial test everyone knows is coming.`,
  choices: [
    C('Arms imports, centralization, southern expansion', 'Menelik\'s programme: rifles for coffee, empire for survival.', (s, n) => { T(s, n, -100); spawnArmySafe(s, n, 'addis_ababa', 6, 'infantry', 'Imperial Army'); spawnArmySafe(s, n, 'gondar', 3, 'infantry', 'Northern Host'); for (const p of ['addis_ababa','gondar','harar']) if (s.provinces && s.provinces[p] && owns(s, n, p)) s.provinces[p].fort = (s.provinces[p].fort || 0) + 1; const eth = N(s, n); if (eth) { eth.techs = eth.techs || []; for (const t of ['percussion_rifles','army_professionalism']) if (!eth.techs.includes(t)) eth.techs.push(t); } addRel(s, n, 'FRA', 18); addRel(s, n, 'RUS', 18); addModifier(s, n, 'ethiopian_modernization', 'Ethiopian modernization', 26 * 365, { militaryMorale: 0.09, production: 0.04, research: 0.16 }); setFlag(s, 'ethiopia_armed'); P(s, n, 28); return 'Rifles and artillery reach Addis Ababa by caravan. Ethiopia is arming for the test Italy is preparing.'; }),
    C('Traditional levy and diplomacy', 'The highland host and foreign friendships.', (s, n) => { addRel(s, n, 'FRA', 10); addRel(s, n, 'RUS', 10); return 'Ethiopia relies on numbers, terrain, and patrons. The patrons\' rifles, when needed, may not arrive.'; }),
  ] }),
E({ id: 'eth_adwa', category: 'africa', nation: 'ETH', major: true, aiWeights: [0.85, 0.15],
  title: '1896: Adwa — Ethiopia Destroys an Italian Army',
  trigger: s => alive(s, 'ETH') && yearBetween(s, 1894, 1900) && (alive(s, 'ITA') || year(s) >= 1896),
  text: () => `Italy, claiming a protectorate over Ethiopia from a mistranslated treaty clause, invades from Eritrea to enforce it. Menelik mobilizes the empire — perhaps 100,000 men with modern rifles bought from France and Russia — and at Adwa on 1 March 1896 annihilates the Italian army, killing or capturing some 11,000. It is the Scramble's decisive African victory: Italy recognizes Ethiopian independence, the Crispi government falls, and Ethiopia becomes the symbol of African sovereignty for a century, its flag the source of pan-African colours. Native states could win — with centralization, arms imports, numbers, and terrain, against an overextended colonial army.`,
  choices: [
    C('Total mobilization: Adwa', 'The imperial host destroys the invasion.', (s, n) => { const armed = getFlag(s, 'ethiopia_armed'); if (alive(s, 'ITA')) { declareWarSafe(s, 'ITA', n, 'humiliate'); P(s, 'ITA', armed ? -48 : -25); WE(s, 'ITA', armed ? 0.14 : 0.06); addRel(s, n, 'ITA', -20); if (armed) { for (const p of ['addis_ababa','gondar','harar']) if (ownerOf(s, p) === 'ITA') transferProvince(s, p, n); endWarSafe(s, 'ITA', n); } } spawnArmySafe(s, n, 'gondar', armed ? 8 : 6, 'infantry', 'Menelik\'s Host'); if (s.provinces && s.provinces.addis_ababa && owns(s, n, 'addis_ababa')) s.provinces.addis_ababa.fort = (s.provinces.addis_ababa.fort || 0) + 1; P(s, n, armed ? 62 : 38); LOY(s, n, 0.06); addModifier(s, n, 'adwa_guarantee', 'Adwa: independence recognized', 18 * 365, { militaryMorale: 0.05, prestige: 0.08 }); setFlag(s, 'adwa_victory'); return armed ? 'Adwa annihilates the Italian army and the protectorate claim with it; Rome recognizes Ethiopian independence and the highlands stay Ethiopian.' : 'The imperial host meets the invasion in the mountains; without Menelik\'s imported rifles the issue is still in doubt, and the war goes on.'; }), // armed Adwa ends the invasion; unarmed, it can still fail
    C('Accept the Italian protectorate', 'Sovereignty surrendered to avoid invasion.', (s, n) => { P(s, n, -25); addRel(s, n, 'ITA', 15); addModifier(s, n, 'italian_protectorate', 'Italian protectorate', 15 * 365, { radicals: 0.04 }); return 'The treaty clause is accepted and Ethiopia becomes an Italian protectorate. The highland lords begin planning the revolt.'; }),
  ] }),
E({ id: 'mahdist_revolt', category: 'africa', nation: 'any', perNation: true, major: true,
  title: '1881-85: The Mahdi — Sudan in Revolt',
  trigger: (s, n) => {
    const recipient = alive(s, 'EGY') ? 'EGY' : 'GBR';
    return n === recipient && alive(s, n) && !alive(s, 'MAH') && yearBetween(s, 1880, 1888);
  },
  text: () => `Muhammad Ahmad, proclaiming himself the Mahdi — the guided one who will restore Islam — raises the Sudan against Egyptian tax collectors and the Turco-Egyptian regime that has squeezed the country for sixty years. His Ansar destroy Egyptian armies at El Obeid and Shaykan, annihilating Hicks Pasha's expedition; Khartoum is besieged. The Mahdist state that emerges — theocratic, slave-raiding, expansionist toward Ethiopia and Egypt — is a real state with a capital at Omdurman, a treasury, and armies that will take the British Empire a decade and a railway to destroy. It is also a warning about governing the Sudan from Cairo on European bondholders' behalf.`,
  choices: [
    C('The Mahdi takes Khartoum; Mahdist Sudan proclaimed', 'Ansar armies destroy the Egyptian expeditions.', (s, n) => {
      const provs = ['khartoum', 'darfur', 'kordofan'].filter(p => s.provinces && s.provinces[p]);
      formNationSafe(s, [n], 'MAH', provs.length ? provs : ['khartoum'], n);
      if (alive(s, 'MAH')) { spawnArmySafe(s, 'MAH', 'khartoum', 6, 'irregular', 'Ansar Army'); defectArmies(s, n, 'MAH', 0.25, provs); declareWarSafe(s, n, 'MAH', 'annex_state'); }
      popLoss(s, ['khartoum'], 0.1); WE(s, n, 0.06); setFlag(s, 'mahdist_state');
      return 'Khartoum falls and the Mahdist state rules the Sudan. Egypt\'s southern empire is gone; reconquest will cost a decade.';
    }),
    C('Crush the revolt early with a proper expedition', 'No Hicks disaster: logistics, river steamers, money.', (s, n) => { T(s, n, -150); RAD(s, n, 0.03); return 'A properly supplied expedition disperses the Ansar before Khartoum is threatened. The Sudan stays Egyptian, taxed, and resentful.'; }),
  ] }),
E({ id: 'khartoum_gordon', category: 'africa', nation: 'GBR', major: true,
  title: '1884-85: Gordon at Khartoum',
  trigger: s => alive(s, 'GBR') && yearBetween(s, 1883, 1887) && getFlag(s, 'mahdist_state'),
  text: () => `General Charles Gordon, sent to evacuate Khartoum, instead holds it and demands relief, trapping Gladstone's government between public opinion and strategic sense. The relief expedition under Wolseley, delayed by cabinet dithering, arrives two days after Khartoum falls and Gordon is killed on the palace steps in January 1885. The martyrdom destroys Gladstone's government and fixes the Sudan in British politics as a debt of honour — to be repaid by Kitchener's reconquest a decade later, at Omdurman, with Maxim guns against Ansar charges. Imperial prestige, once committed by a charismatic proconsul, becomes a mortgage on future wars.`,
  choices: [
    C('Relief expedition up the Nile', 'Wolseley races the river; Gordon holds Khartoum.', (s, n) => { T(s, n, -150); spawnArmySafe(s, n, 'cairo', 4, 'infantry', 'Nile Expedition'); P(s, n, 10); WE(s, n, 0.04); return 'The expedition fights its way up the Nile. Whether it arrives in time decides a government and a legend.'; }),
    C('Evacuate the Sudan; abandon Gordon\'s stand', 'No relief; the Mahdist state recognized de facto.', (s, n) => { P(s, n, -20); RAD(s, n, 0.04); if (alive(s, 'MAH')) P(s, 'MAH', 25); return 'Khartoum is abandoned and Gordon recalled or lost. The Sudan is Mahdist, and British politics acquires its grievance.'; }),
  ] }),
E({ id: 'mahdist_reconquest', category: 'africa', nation: 'GBR', major: true, aiWeights: [0.85, 0.15],
  title: '1896-98: Kitchener Reconquers the Sudan',
  trigger: s => alive(s, 'GBR') && alive(s, 'MAH') && yearBetween(s, 1895, 1900),
  text: () => `Kitchener builds a railway across the desert, advances by gunboat and entrenched camp, and at Omdurman in September 1898 destroys the Khalifa's army — some 11,000 Ansar dead against 48 British and Egyptian — with Maxim guns, artillery, and magazine rifles. A young Winston Churchill rides in the last great cavalry charge and writes it up. The reconquest is motivated by Gordon's memory, the Nile waters Egypt depends on, and French columns approaching Fashoda from the west. The Anglo-Egyptian Sudan that results is a condominium in law and a British colony in fact, governed by soldier-administrators until 1956.`,
  choices: [
    C('Railway, gunboats, Omdurman: reconquer the Sudan', 'Industrial war against the Ansar; Fashoda forestalled.', (s, n) => { declareWarSafe(s, n, 'MAH', 'annex_state'); spawnArmySafe(s, n, 'khartoum', 6, 'infantry', 'Kitchener\'s Army'); const provs = nationProvinces(s, 'MAH'); const to = alive(s, 'EGY') ? 'EGY' : n; for (const p of provs) transferProvince(s, p, to); if (alive(s, 'MAH') && provinceCount(s, 'MAH') === 0) N(s, 'MAH').alive = false; endWarSafe(s, n, 'MAH'); T(s, n, -180); P(s, n, 30); return 'Omdurman annihilates the Khalifa\'s army and the Sudan is reconquered. The Nile is secured from source to sea, in British hands.'; }),
    C('Leave the Mahdist state; guard Egypt\'s border', 'No reconquest; the Sudan stays independent.', (s, n) => { P(s, n, -12); if (alive(s, 'MAH')) P(s, 'MAH', 20); return 'The Mahdist state survives into the twentieth century. French columns, however, are marching for the Upper Nile.'; }),
  ] }),
E({ id: 'boer_gold_diamonds', category: 'africa', nation: 'any', perNation: true, major: true,
  title: '1886-95: Gold and Diamonds — The Boer Republics Transformed',
  trigger: (s, n) => ['TRV', 'GBR', 'UNC'].includes(n) && alive(s, n) && yearBetween(s, 1885, 1897),
  text: () => `Diamonds at Kimberley (1867) and gold on the Witwatersrand (1886) transform South Africa's politics: the Transvaal, a bankrupt Boer republic Britain annexed in 1877 and handed back after Majuba in 1881, becomes the world's largest gold producer, flooded with uitlander miners whom Kruger's government taxes and disenfranchises. Cecil Rhodes's Chartered Company takes Rhodesia; the Jameson Raid of 1895, a filibuster to trigger an uitlander rising, fails and poisons Anglo-Boer relations. Imperial pressure, Boer riflemen who know the veldt, and gold that makes the prize worth a war: the Boer War is being loaded like a rifle.`,
  choices: [
    C('Imperial pressure: uitlander rights and supremacy', 'Rhodes, the Chartered Company, and ultimatums.', (s, n) => { if (alive(s, 'TRV')) addRel(s, 'GBR', 'TRV', -30); T(s, n, 100); P(s, n, 15); setFlag(s, 'boer_crisis'); return 'Uitlander grievances become imperial policy. Kruger arms with German Mausers and French artillery, expecting the war everyone denies planning.'; }),
    C('Accommodate the republics; share the gold economy', 'Customs union and franchise reform without annexation.', (s, n) => { addRel(s, 'GBR', 'TRV', 20); T(s, n, 60); return 'A South African customs union and uitlander franchise defuse the crisis. The republics keep their flags; the gold keeps flowing.'; }),
  ] }),
E({ id: 'boer_guerrilla_camps', category: 'africa', nation: 'GBR', major: true,
  title: '1900: Guerrilla War and the Concentration Camps',
  trigger: s => alive(s, 'GBR') && yearBetween(s, 1899, 1900) && fired(s, 'gbr_boer_war'),
  text: () => `The conventional war is won by mid-1900 — Pretoria taken, republics annexed — and the real war begins: Boer commandos under Botha, de Wet, and Smuts wage two years of guerrilla war across a subcontinent, cutting railways and living off the veldt. Kitchener answers with blockhouse lines, farm burning, and concentration camps for Boer women and children, where some 26,000 die of disease — Emily Hobhouse's reports scandalize Britain and Europe, and the word "concentration camp" enters politics. The war costs Britain £200 million and 22,000 dead, teaches army reform, and ends in a peace that, remarkably, leads within a decade to a united, self-governing South Africa under the generals Britain fought.`,
  choices: [
    C('Blockhouses, drives, and camps: win at any moral price', 'The guerrillas starved of support; Europe scandalized.', (s, n) => { T(s, n, -200); WE(s, n, 0.07); P(s, n, -15); RAD(s, n, 0.05); addModifier(s, n, 'boer_war_cost', 'Boer War cost', 8 * 365, { radicals: 0.03, militaryMorale: 0.02 }); return 'The commandos are ground down and the camps fill. Britain wins South Africa and loses the moral argument in every European newspaper.'; }),
    C('Negotiate: Boer autonomy within the Empire', 'Generous peace before the guerrilla war metastasizes.', (s, n) => { T(s, n, -60); P(s, n, -8); if (alive(s, 'TRV')) P(s, 'TRV', 20); return 'Peace preserves Boer self-government under the Crown. The republics survive in substance, and the camps are never built.'; }),
  ] }),
E({ id: 'sokoto_resistance', category: 'africa', nation: 'SOK',
  title: 'The Sokoto Caliphate Faces the Scramble',
  trigger: s => alive(s, 'SOK') && yearBetween(s, 1880, 1900),
  text: () => `The Sokoto Caliphate, founded by Usman dan Fodio's jihad in 1804, is West Africa's largest state — a federation of emirates, scholarly, slave-raiding, and rich on trans-Saharan trade now diverted to the coast. British companies push up the Niger, French columns advance from Senegal, and the caliphate must choose between accommodation that preserves the emirates under a protectorate and resistance that risks conquest in detail. Lugard's Northern Nigeria protectorate (1900) will rule through the emirs, preserving the caliphate's structure under British supremacy — indirect rule's classic case, and a survival of sorts.`,
  choices: [
    C('Accommodate: protectorate through the emirs', 'Indirect rule; the caliphate\'s structure survives.', (s, n) => { addRel(s, n, 'GBR', 15); P(s, n, -8); addModifier(s, n, 'indirect_rule', 'Indirect rule', 15 * 365, { radicals: -0.01, taxEfficiency: 0.02 }); return 'British residents advise and emirs govern. Sokoto survives as a protected caliphate inside Nigeria.'; }),
    C('Resist the columns', 'Jihad against the invaders from coast and desert.', (s, n) => { spawnArmySafe(s, n, 'sokoto_city', 5, 'irregular', 'Caliphate Cavalry'); WE(s, n, 0.05); return 'Emirate cavalry meets Maxim guns at the walls. Resistance is heroic, fragmented, and outgunned.'; }),
  ] }),
E({ id: 'madagascar_french', category: 'africa', nation: 'MAD',
  title: '1883-96: Madagascar — The Merina Kingdom Falls',
  trigger: s => alive(s, 'MAD') && yearBetween(s, 1882, 1898),
  text: () => `Madagascar's Merina kingdom, modernizing under Ranavalona II and her prime minister Rainilaiarivony — abolishing slavery, building schools and an army — is claimed by France on the basis of old coastal rights. War in 1883-85 imposes a protectorate; in 1895 a French expedition marches on Antananarivo, the queen is exiled, and the island annexed, followed by years of Menalamba resistance. Madagascar is the Scramble in miniature: a reforming African state, not reforming fast enough, annexed for prestige and position on the route to India.`,
  choices: [
    C('Resist the French expedition', 'Merina army and Menalamba guerrillas.', (s, n) => { if (alive(s, 'FRA')) declareWarSafe(s, 'FRA', n, 'annex_state'); spawnArmySafe(s, n, 'antananarivo', 4, 'irregular', 'Merina Army'); WE(s, n, 0.06); return 'French columns march on the capital through fever country. Resistance continues in the hills for years after the palace falls.'; }),
    C('Protectorate: preserve the throne', 'Ranavalona reigns under French resident.', (s, n) => { addRel(s, n, 'FRA', 12); P(s, n, -12); return 'The Merina throne survives as a French protectorate. Annexation is postponed, perhaps indefinitely.'; }),
  ] }),
E({ id: 'lbr_survival', category: 'africa', nation: 'LBR',
  title: 'Liberia: The Republic That Survived the Scramble',
  trigger: s => alive(s, 'LBR') && yearBetween(s, 1847, 1895),
  text: () => `Liberia, founded by freed American slaves and independent since 1847, survives the Scramble through American patronage, British and French preference for a buffer, and its own diplomacy — losing border territory to both neighbours' colonies while keeping its flag. The Americo-Liberian elite governs an indigenous majority it largely excludes, replicating in miniature the settler politics of the hemisphere it came from. Its survival, with Ethiopia's, proves the rule that African states endured where great-power rivalry made a buffer preferable to a colony, or where arms and centralization raised the price of conquest.`,
  choices: [
    C('Play the patrons; concede the borders, keep the republic', 'Buffer diplomacy and American friendship.', (s, n) => { addRel(s, n, 'USA', 25); addRel(s, n, 'GBR', 10); addRel(s, n, 'FRA', 10); P(s, n, 12); return 'Liberia trims its borders and keeps its independence. Monrovia\'s flag flies over the Scramble\'s exception.'; }),
    C('Expand inland; incorporate the interior', 'A larger Liberia, governed from Monrovia.', (s, n) => { RAD(s, n, 0.04); T(s, n, -50); return 'Expeditions push inland and the interior peoples resist incorporation. The republic grows and its politics strain.'; }),
  ] }),
E({ id: 'mor_morocco_pressure', category: 'africa', nation: 'MOR',
  title: 'Morocco: The Sultanate Between France and Spain',
  trigger: s => alive(s, 'MOR') && yearBetween(s, 1880, 1900),
  text: () => `Morocco, unconquered since the seventeenth century, faces French Algeria on its border, Spanish presidios on its coast, and European loans, arms sales, and "protection" of subjects eroding the Sultan's authority. The Madrid Convention of 1880 internationalizes the Moroccan question; every power with a consul and a claim watches the others. Morocco survives the century independent because France, Spain, Britain, and Germany cannot agree on the spoils — the same buffer logic that saves Siam and Liberia, here powered by rivalry rather than reform. The reckoning, when it comes after 1900, will be an international crisis.`,
  choices: [
    C('Balance the powers; reform the makhzen', 'Loans, arms, and rivalry as shield.', (s, n) => { addRel(s, n, 'GBR', 12); addRel(s, n, 'GER', 10); P(s, n, 10); addModifier(s, n, 'moroccan_balance', 'Balancing the powers', 12 * 365, { radicals: -0.01 }); return 'The Sultan plays consuls against each other and buys rifles with the proceeds. Independence survives another decade.'; }),
    C('French protectorate by invitation', 'Order under Paris before partition by all.', (s, n) => { addRel(s, n, 'FRA', 20); P(s, n, -15); return 'France protects Morocco from everyone, including Moroccans. Spain demands its share of the coast.'; }),
  ] }),
E({ id: 'ashanti_war', category: 'africa', nation: 'GBR',
  title: '1873-1900: The Ashanti Wars',
  trigger: s => alive(s, 'GBR') && yearBetween(s, 1872, 1900) && ownsAny(s, 'GBR', ['accra']),
  text: () => `The Ashanti empire, rich on gold and forest trade, contests the British Gold Coast through a series of wars: Wolseley's march on Kumasi in 1874, the exile of Prempeh in 1896, and the final rising of 1900 over the demand for the Golden Stool, the Ashanti nation's soul. Yaa Asantewaa, queen mother, leads the last resistance. Ashanti statecraft — a confederacy with a bureaucracy, gold-dust currency, and diplomacy — was sophisticated; it faced an empire that wanted the coast road to the interior and would pay, repeatedly, the fever price of taking it.`,
  choices: [
    C('March on Kumasi; annex Ashanti', 'Wolseley\'s expedition and the Golden Stool demanded.', (s, n) => { T(s, n, -80); P(s, n, 12); INF(s, n, 5); colonizeSafe(s, n, 'accra'); return 'Kumasi falls and Ashanti is annexed. The Golden Stool is hidden by its guardians and never surrendered.'; }),
    C('Treaty of friendship; trade without annexation', 'Gold and cocoa by agreement.', (s, n) => { T(s, n, 50); P(s, n, 5); return 'Trade flows under treaty and the Ashanti state survives as a partner. The coast road stays open without a garrison.'; }),
  ] }),
];

export function worstMovement(s, n) {
  const mv = (N(s, n) && N(s, n).movements) || [];
  return [...mv].sort((a, b) => (b.strength || 0) - (a.strength || 0))[0] || null;
}
function movementCrisisChoice(s, n, action) {
  const w = worstMovement(s, n);
  if (!w) return 'The movement has dispersed on its own.';
  if (POL && typeof POL.respondToMovement === 'function') {
    try {
      const r = POL.respondToMovement(s, n, w.type, action);
      if (r && r.ok) return r.msg;
      if (r && !r.ok) {
        // Treasury too low for the full price: the forced choice still
        // does something (partial concession / bare-bones repression)
        // instead of wasting the crisis event.
        if (action === 'concede') { T(s, n, -60); RAD(s, n, -0.03); w.strength = Math.max(0, w.strength - 14); w.monthsHigh = 0;
          return `${r.msg} A partial concession is improvised anyway: promises, a commission, and the street goes home for now.`; }
        T(s, n, -50); RAD(s, n, 0.04); w.strength = Math.max(0, w.strength - 10); w.monthsHigh = 0;
        return `${r.msg} Bare-bones repression follows: gendarmes, arrests, and a radicalised opposition.`; }
    } catch (e) { /* fallback below */ }
  }
  // Fallback if politics.js has not loaded: apply the cost directly.
  if (action === 'concede') { T(s, n, -120); RAD(s, n, -0.05); w.strength = Math.max(0, w.strength - 28); w.monthsHigh = 0;
    return 'The government concedes under pressure. The street demobilizes; the old guard calls it surrender.'; }
  T(s, n, -90); RAD(s, n, 0.05); w.strength = Math.max(0, w.strength - 19); w.monthsHigh = 0;
  return 'Troops clear the streets and the prisons fill. Order is restored at the usual price.';
}
// ================= POLITICS: MOVEMENTS, LEADERS, COUPS (spec §5) =================
const POLITICS_EVENTS = [
// Movement crisis (QA R2 Major 5): a movement sustained at crisis
// strength forces a concede/repress choice with real costs instead of
// pinning at 51-63 forever. Player-facing (AI governments already
// answer via politics.aiRespondToMovements, so observer history is
// untouched); the AI threshold is near-revolution only.
E({ id: 'movement_crisis', category: 'politics', nation: 'any', perNation: true, once: false,
  cooldownYears: 3, maxFires: 6, major: true,
  title: 'Movement Crisis: The Street Demands an Answer',
  trigger: (s, n) => {
    if (!alive(s, n)) return false;
    const worst = worstMovement(s, n);
    if (!worst) return false;
    return n === s.player
      ? worst.strength >= 58 && (worst.monthsHigh || 0) >= 5
      : worst.strength >= 85 && (worst.monthsHigh || 0) >= 10;
  },
  text: (s, n) => { const w = worstMovement(s, n);
    return `The ${w ? w.type : 'movement'} movement has held crisis strength (${w ? Math.round(w.strength) : '?'}) for months: strikes spread, credit dries up, and legitimacy bleeds every month the government does nothing. Its demand: ${w && w.demand ? w.demand : 'reform'}. Concede and pay in money and law, or repress and pay in money, radicals and prestige. Ignoring it is no longer on the table.`; },
  choices: [
    C('Concede the demand', 'Reform under pressure: compensation, and the law moves.', (s, n) => movementCrisisChoice(s, n, 'concede')),
    C('Repress the movement', 'Police, troops, prisons: order now, radicalism later.', (s, n) => movementCrisisChoice(s, n, 'repress')),
  ] }),
E({ id: 'movement_socialism', category: 'politics', nation: 'any', perNation: true, once: false, cooldownYears: 9,
  title: 'The Socialist Movement Organizes',
  trigger: (s, n) => alive(s, n) && year(s) >= 1860 && year(s) <= 1900 &&
    (igClout(s, n, 'trade_unions') >= 7 || pressure(s, n) >= 13) && hashChance(s, n, 'socialism', 0.11),
  text: () => `Trade unions, socialist parties, and the Second International (1889) give industrial workers a politics of their own: eight-hour day, universal suffrage, factory inspection, and, in the Marxist parties, eventual socialization. Bismarck answers with anti-socialist laws and the world's first welfare state — insurance as counter-revolution; Britain absorbs labour into Liberal politics until the Labour Representation Committee of 1900; France and Italy oscillate between repression and reform. The movement's strength is a direct readout of industrialization and of how completely other parties have ignored the men in the mills.`,
  choices: [
    C('Welfare and suffrage: absorb the movement', 'Insurance, factory acts, and votes.', (s, n) => { T(s, n, -90); RAD(s, n, -0.06); igShift(s, n, 'trade_unions', 15, 0.04); setLaw(s, n, 'labor', 'workers_protections'); return 'Social insurance and the franchise split moderate labour from revolution. Bismarck\'s formula travels.'; }),
    C('Anti-socialist laws; ban the parties', 'Repression as policy; the movement goes underground.', (s, n) => { RAD(s, n, 0.06); igShift(s, n, 'trade_unions', -12); addModifier(s, n, 'anti_socialist_laws', 'Anti-socialist laws', 8 * 365, { radicals: 0.04 }); return 'Parties are banned and newspapers seized. The unions grow anyway, now with martyrs.'; }),
  ] }),
E({ id: 'movement_separatism', category: 'politics', nation: 'any', perNation: true, once: false, cooldownYears: 9,
  title: 'Separatist Movement: A Nation Within the State',
  trigger: (s, n) => alive(s, n) && year(s) >= 1848 && year(s) <= 1900 && provinceCount(s, n) >= 6 &&
    pressure(s, n) >= 12 && hashChance(s, n, 'separatism', 0.10),
  text: () => `A minority nation inside your borders — its language schooled against, its deputies gerrymandered, its young men conscripted into regiments officered in another tongue — organizes as a movement: newspapers, cultural societies, a party demanding autonomy, and, at the edge, men with rifles and a neighbouring patron. Separatism is the century's solvent: it dissolved Ottoman Europe, threatens Austria-Hungary and Russia's western borderlands, and waits inside every empire that governs peoples it will not enfranchise. Autonomy conceded early is federalism; conceded late, it is a waystation to independence.`,
  choices: [
    C('Concede autonomy: language, schools, a diet', 'Federalism as the price of unity.', (s, n) => { RAD(s, n, -0.05); P(s, n, 5); addModifier(s, n, 'regional_autonomy', 'Regional autonomy', 12 * 365, { radicals: -0.04, taxEfficiency: -0.01 }); return 'The minority governs its schools and courts in its own language. Separatists become autonomists; the state survives by sharing itself.'; }),
    C('Assimilate: one language, one administration', 'Magyarization/Russification as state policy.', (s, n) => { RAD(s, n, 0.07); addModifier(s, n, 'assimilation_drive', 'Assimilation drive', 10 * 365, { radicals: 0.04 }); return 'Schools and offices switch to the state language. The minority\'s movement acquires a grievance with a date on it.'; }),
    C('Repress the movement; arrest its leaders', 'Order by police file and prison.', (s, n) => { RAD(s, n, 0.05); igShift(s, n, 'military', 8); return 'Leaders are jailed and newspapers closed. The movement goes abroad and returns with patrons.'; }),
  ] }),
E({ id: 'movement_liberal_reform', category: 'politics', nation: 'any', perNation: true, once: false, cooldownYears: 9,
  title: 'The Liberal Movement: Constitutions and a Free Press',
  trigger: (s, n) => alive(s, n) && year(s) >= 1836 && year(s) <= 1900 &&
    (igClout(s, n, 'intelligentsia') >= 7 || pressure(s, n) >= 11) && hashChance(s, n, 'liberalism', 0.10),
  text: () => `Lawyers, journalists, professors, and merchants organize the century's first modern movement: constitutions, free press, equality before the law, secular schools, and parliaments that control budgets. Liberalism wins in instalments — 1830, 1848, the 1860s constitutions from Bucharest to Tokyo — and loses whenever it fears the workers below more than the throne above. Its programme is the operating system of the modern state, which is why even authoritarian modernizers steal its parts: codes, schools, budgets, and courts, minus the parliament.`,
  choices: [
    C('Concede the liberal programme', 'Constitution, press law, ministerial responsibility.', (s, n) => { RAD(s, n, -0.06); igShift(s, n, 'intelligentsia', 15, 0.04); P(s, n, 12); return 'Reform passes and liberals become the governing class. The state gains legitimacy it can spend in crises.'; }),
    C('Reform the administration, refuse the parliament', 'Codes and schools without accountability.', (s, n) => { RAD(s, n, 0.02); addModifier(s, n, 'authoritarian_modernization', 'Authoritarian modernization', 10 * 365, { taxEfficiency: 0.04, radicals: 0.02 }); return 'The state modernizes its machinery and keeps its masters. Liberals note the theft and organize accordingly.'; }),
  ] }),
E({ id: 'ig_leader_ideology', category: 'politics', nation: 'any', perNation: true, once: false, cooldownYears: 8,
  title: 'A New Leader, A New Ideology',
  trigger: (s, n) => alive(s, n) && year(s) >= 1840 && year(s) <= 1900 && hashChance(s, n, 'ig_leader', 0.10),
  text: () => `Interest groups are not monoliths: a charismatic leader — a liberal landowner, a reactionary general, a socialist trade unionist, a nationalist priest — captures one and bends its programme. Gladstone remakes Liberalism around moral foreign policy; Bismarck bends Prussian conservatism to unification; Parnell disciplines Irish nationalism; Bebel builds German Social Democracy under the anti-socialist laws. Who leads the landowners, the unions, or the intelligentsia this decade decides which laws are passable and which movements turn revolutionary.`,
  choices: [
    C('A liberal reformer captures a major interest group', 'Reform becomes respectable; laws move.', (s, n) => { RAD(s, n, -0.04); igShift(s, n, 'intelligentsia', 12, 0.03); igShift(s, n, 'industrialists', 8); return 'The new leader makes reform the programme of property. Parliament discovers it can pass what it feared.'; }),
    C('A reactionary captures the landowners and officers', 'Order, hierarchy, and the old constitution defended.', (s, n) => { RAD(s, n, 0.04); igShift(s, n, 'landowners', 12, 0.03); igShift(s, n, 'military', 10); return 'The reactionary leader unites estate and barracks. Reform stalls; the movements below radicalize.'; }),
    C('A socialist captures the trade unions', 'The eight-hour day becomes a national demand.', (s, n) => { RAD(s, n, 0.02); igShift(s, n, 'trade_unions', 15, 0.05); igShift(s, n, 'industrialists', -10); return 'Union membership surges under militant leadership. Employers and the state must now bargain or repress.'; }),
  ] }),
E({ id: 'general_popularity_coup', category: 'politics', nation: 'any', perNation: true, once: false, cooldownYears: 11,
  title: 'The Popular General: Coup or Caesarism?',
  trigger: (s, n) => alive(s, n) && year(s) >= 1840 && year(s) <= 1900 &&
    (igClout(s, n, 'military') >= 9 || (N(s, n) && (N(s, n).warExhaustion || 0) >= 0.25)) &&
    pressure(s, n) >= 11 && hashChance(s, n, 'coup', 0.10),
  text: () => `A victorious or merely famous general — Boulanger in France, Prim and the pronunciamiento tradition in Spain, the caudillos of Spanish America, Deodoro in Brazil — becomes the vessel for every discontent: veterans, nationalists, the petite bourgeoisie tired of parliamentary deadlock. Armies in this century are political actors with corporate interests and, in civil wars, split by regiment between factions. The government's choice is to buy the general with honours and budgets, retire him, or discover whether the regiments obey the ministry or the man.`,
  choices: [
    C('Buy him off: honours, budget, a distant command', 'The general is gilded into harmlessness.', (s, n) => { T(s, n, -70); igShift(s, n, 'military', 10); RAD(s, n, -0.02); return 'The popular general accepts a marshal\'s baton and a colonial command. The republic survives its saviour.'; }),
    C('Retire and prosecute him', 'Civilian supremacy asserted; barracks resentful.', (s, n) => { RAD(s, n, 0.04); igShift(s, n, 'military', -15); igShift(s, n, 'intelligentsia', 10); return 'The general is cashiered and his supporters purged. The army obeys, this time, and remembers.'; }),
    C('The coup succeeds: military government', 'Pronunciamiento; regiments split, the capital occupied.', (s, n) => { const cap = N(s, n) && N(s, n).capital; if (cap) spawnArmySafe(s, n, cap, 3, 'infantry', 'Coup Regiments'); RAD(s, n, 0.06); igShift(s, n, 'military', 18, 0.05); setLaw(s, n, 'governance', 'absolute_monarchy'); addModifier(s, n, 'military_government', 'Military government', 8 * 365, { militaryMorale: 0.04, radicals: 0.04 }); return 'Troops occupy the capital and the general proclaims national regeneration. Some regiments refuse orders; the split is the next crisis.'; }),
  ] }),
E({ id: 'revolution_law_change', category: 'politics', nation: 'any', perNation: true, once: false, cooldownYears: 10,
  title: 'Revolution over a Law: The Country Splits',
  trigger: (s, n) => alive(s, n) && year(s) >= 1840 && year(s) <= 1900 && provinceCount(s, n) >= 6 &&
    pressure(s, n) >= 16 && hashChance(s, n, 'revolution', 0.09),
  text: () => `A contested law — abolition, conscription, church lands, the franchise — pushes an interest group from opposition to insurrection, and the country splits into factions that inherit provinces, armies, and resources. Regiments defect by garrison and by the culture of their rank and file; the capital may hold while the provinces revolt, or the reverse. This is the century's recurring mechanism, from the Carlist wars to the American Civil War to the Paris Commune: politics by other means, with the state's own weapons. How the government answers decides whether the split is a crisis or a new map.`,
  choices: [
    C('Concede the law; negotiate with the rebels', 'Reform under duress; the state survives whole.', (s, n) => { RAD(s, n, -0.06); P(s, n, -8); addModifier(s, n, 'revolutionary_settlement', 'Revolutionary settlement', 10 * 365, { radicals: -0.04 }); return 'The law is withdrawn or amended and the rebels demobilize. Everyone has learned the price of the next attempt.'; }),
    C('Fight: loyal regiments against defected ones', 'Civil war in miniature; armies split by garrison.', (s, n) => { const cap = N(s, n) && N(s, n).capital; if (cap) spawnArmySafe(s, n, cap, 4, 'irregular', 'Rebel Regiments'); WE(s, n, 0.06); RAD(s, n, 0.05); popLoss(s, cap ? [cap] : [], 0.03); addModifier(s, n, 'civil_strife', 'Civil strife', 5 * 365, { radicals: 0.04, production: -0.03 }); return 'Regiments fire on regiments. The government holds the capital and learns which provinces it actually governs.'; }),
  ] }),
];
export const EVENTS = [...ROMANIA_EVENTS, ...THEATRE_EVENTS, ...GENERIC_EVENTS, ...EUROPE_EVENTS, ...AMERICAS_EVENTS, ...ASIA_EVENTS, ...AFRICA_EVENTS, ...POLITICS_EVENTS];
export const eventById = id => EVENTS.find(e => e.id === id) || null;
const firedKey = (e, nation) => (e.perNation ? `${e.id}:${nation}` : e.id);
export const isObserver = s => !s || !s.player || s.player === 'OBSERVER' || !alive(s, s.player);

function ensureState(s) {
  if (!s || typeof s !== 'object') return false;
  s.firedEvents = Array.isArray(s.firedEvents) ? s.firedEvents : [];
  s.eventLog = Array.isArray(s.eventLog) ? s.eventLog : [];
  s.notifications = Array.isArray(s.notifications) ? s.notifications : [];
  s.eventCooldowns = (s.eventCooldowns && typeof s.eventCooldowns === 'object') ? s.eventCooldowns : {};
  s.eventCounts = (s.eventCounts && typeof s.eventCounts === 'object') ? s.eventCounts : {};
  if (s.pendingEvent === undefined) s.pendingEvent = null;
  return true;
}
function eligible(s) {
  const out = [];
  // Perf: alive list + fired set once per scan (was rebuilt per event).
  const aliveIds = Object.keys(s.nations || {}).filter(id => alive(s, id));
  const aliveSet = new Set(aliveIds);
  const firedSet = new Set(s.firedEvents || []);
  for (const e of EVENTS) {
    if (e.sandboxOnly && !s.sandboxMode) continue; // Pax Industria ends 1900
    const nations = e.nation === 'any' ? aliveIds : [e.nation];
    for (const nation of nations) {
      if (!aliveSet.has(nation)) continue;
      const key = firedKey(e, nation);
      if (e.once && firedSet.has(key)) continue;
      if (!e.once && e.maxFires && (s.eventCounts?.[key] || 0) >= e.maxFires) continue;
      if ((s.eventCooldowns[key] || 0) > (s.day || 0)) continue;
      let ok = false;
      try { ok = !!e.trigger(s, nation); } catch (err) { ok = false; }
      if (ok) out.push({ event: e, nation, key });
    }
  }
  const rank = x => (x.event.major ? 0 : 1) * 10 + (x.event.category === 'romania' ? 0 : x.event.category === 'generic' ? 2 : 1);
  return out.sort((a, b) => rank(a) - rank(b));
}
function resolveEvent(s, event, nation, choiceIndex) {
  const choices = Array.isArray(event.choices) && event.choices.length ? event.choices : [{ label: 'OK', effects: () => '' }];
  const idx = clamp(Math.floor(choiceIndex) || 0, 0, choices.length - 1);
  let result = '';
  try { result = choices[idx].effects(s, nation) || ''; } catch (err) { result = `(${event.title}: effects could not be applied.)`; }
  const key = firedKey(event, nation);
  if (event.once && !s.firedEvents.includes(key)) s.firedEvents.push(key);
  if (!event.once) {
    s.eventCooldowns[key] = (s.day || 0) + (event.cooldownYears || 3) * 365;
    s.eventCounts = s.eventCounts || {};
    s.eventCounts[key] = (s.eventCounts[key] || 0) + 1;
  }
  let text = '';
  try { text = typeof event.text === 'function' ? event.text(s, nation) : String(event.text || ''); } catch (err) { text = ''; }
  s.eventLog.push({ day: s.day || 0, date: s.date ? { ...s.date } : null, title: event.title,
    text: result ? `${result}` : text, nation, eventId: event.id, choice: choices[idx].label });
  if (event.major || nation === s.player) notifySafe(s, `${event.title} — ${choices[idx].label}`, event.major ? 'major' : 'event');
  return result;
}
function aiChoiceIndex(s, event) {
  const n = event.choices.length;
  if (n <= 1) return 0;
  // Historical (first) choice heavily weighted for observer-majority outcomes,
  // but alternate history happens: default 85% first choice.
  let w = Array.isArray(event.aiWeights) && event.aiWeights.length === n
    ? [...event.aiWeights] : [0.85, ...Array(n - 1).fill(0.15 / (n - 1))];
  const total = w.reduce((a, b) => a + b, 0) || 1;
  let r = rngSafe(s) * total;
  for (let i = 0; i < n; i++) { r -= w[i]; if (r <= 0) return i; }
  return 0;
}
// Sets state.pendingEvent for the player (one at a time, major first, ~20-day
// cooldown unless major); auto-resolves AI events. Observer mode
// (player null/'OBSERVER'/dead): everything auto-resolves, never blocks.
export function checkEvents(state) {
  const summary = { pending: null, resolved: [] };
  if (!ensureState(state)) return summary;
  if (year(state) > 1900 && !state.sandboxMode) return summary; // game ends 1900
  const observer = isObserver(state);
  const list = eligible(state);
  // Player event first (so AI resolution cannot consume a shared once-event).
  if (!observer && !state.pendingEvent) {
    const mine = list.find(x => x.nation === state.player);
    // Round-4 pacing (Ian: events too frequent): tiers + minimum gap.
    // MAJOR historical/war/revolution events always interrupt. Minor
    // choices queue behind a gap (calm 75d / normal 45d / lively 20d);
    // generic flavour events only interrupt on lively, otherwise they
    // resolve into the journal with the historical choice.
    const pacing = state.eventPacing || 'normal';
    const gap = pacing === 'calm' ? 75 : pacing === 'lively' ? 20 : 45;
    const isFlavor = mine && !mine.event.major && mine.event.category === 'generic';
    const cooldownOk = !mine || mine.event.major ||
      (state.day || 0) - (state.lastPlayerEventDay ?? -9999) >= gap;
    if (mine && isFlavor && pacing !== 'lively' && cooldownOk) {
      resolveEvent(state, mine.event, mine.nation, aiChoiceIndex(state, mine.event));
      state.lastPlayerEventDay = state.day || 0;
    } else if (mine && cooldownOk) {
      const waiting = list.filter(x => x.nation === state.player).length - 1;
      state.pendingEvent = { eventId: mine.event.id, nation: mine.nation,
        tier: mine.event.major ? 'major' : 'minor', waiting: Math.max(0, waiting) };
      summary.pending = state.pendingEvent;
    }
  }
  let aiBudget = 6;
  for (const x of list) {
    if (aiBudget <= 0) break;
    if (!observer && x.nation === state.player) continue;
    if (state.pendingEvent && state.pendingEvent.eventId === x.event.id && !x.event.perNation) continue;
    // Re-check fired/cooldown: an earlier resolution this call may have consumed it.
    if (x.event.once && state.firedEvents.includes(x.key)) continue;
    if (!alive(state, x.nation)) continue;
    const idx = aiChoiceIndex(state, x.event);
    const result = resolveEvent(state, x.event, x.nation, idx);
    summary.resolved.push({ eventId: x.event.id, nation: x.nation, choice: idx, result });
    aiBudget--;
  }
  if (state.pendingEvent) summary.pending = state.pendingEvent;
  return summary;
}
export function applyEventChoice(state, choiceIndex) {
  if (!ensureState(state) || !state.pendingEvent) return '';
  const event = eventById(state.pendingEvent.eventId);
  const nation = state.pendingEvent.nation || state.player;
  state.pendingEvent = null;
  state.lastPlayerEventDay = state.day || 0;
  if (!event || !alive(state, nation)) return '';
  return resolveEvent(state, event, nation, choiceIndex);
}

// ================= FLAVOR / OBJECTIVES / DECISIONS =================
const D = (id, label, desc, canTake, take) => ({ id, label, desc, canTake, take, once: true });
const need = (cond, reason) => cond ? { ok: true, reason: '' } : { ok: false, reason };
const canPay = (s, n, cost) => need(((N(s, n) || {}).treasury || 0) >= cost, `Needs £${cost}k in treasury.`);
const pay = (s, n, cost) => T(s, n, -cost);
function claimDecision(id, label, provs, holder, desc) {
  return D(id, label, desc,
    (s, n) => need(alive(s, n) && provs.some(p => ownerOf(s, p) && ownerOf(s, p) !== n),
      'Claim already satisfied or no target provinces exist.'),
    (s, n) => { addRel(s, n, holder, -40); P(s, n, 10); INF(s, n, 6);
      addModifier(s, n, id, label, 10 * 365, { militaryMorale: 0.03, radicals: -0.02 });
      // Imperial reaction (QA R2 Major 1): a proclaimed irredentist claim
      // against a stronger empire is an antagonist trigger, not free
      // prestige. Player-facing: the holder may open a diplomatic play
      // (reparations/indemnity ultimatum) scaled by relative strength
      // and hostility; a holder distracted by war only protests.
      let reaction = '';
      if (n === s.player && alive(s, holder) && !atWarWith(s, n, holder)) {
        const holderAtWar = (s.wars || []).some(w => [...(w.attackers || []), ...(w.defenders || [])].includes(holder));
        const ratio = brigadeCount(s, holder) / Math.max(1, brigadeCount(s, n));
        let p = ratio >= 2.5 ? 0.55 : ratio >= 1.6 ? 0.4 : ratio >= 1 ? 0.22 : 0.08;
        if (rel(s, n, holder) < -50) p += 0.15;
        if (holderAtWar) p *= 0.3;
        if (rngSafe(s) < p) {
          const playId = startPlaySafe(s, holder, n,
            { nation: holder, type: 'reparations', target: n, amount: 150 });
          reaction = playId
            ? ` ${holder} answers with an ultimatum: a diplomatic play demands an indemnity and a public retraction. Back down, find backers, or prepare for war.`
            : ` ${holder} mobilizes on the frontier and demands a retraction; the claim now has a price.`;
          if (!playId) { addRel(s, n, holder, -20); }
        } else {
          reaction = ` ${holder} protests formally and reinforces the frontier garrisons. The claim is noted, and remembered.`;
        }
      }
      return `${label}: the claim is proclaimed in parliament, printed on school maps, and noted with displeasure in ${holder}. War goals against ${holder} now carry national legitimacy.${reaction}`; });
}
const ROMANIAN_DECISIONS_COMMON = [
  D('secularize_monasteries', 'Secularize the Monastery Estates',
    'Take the dedicated-monastery estates (a quarter of the arable land) into state hands, with compensation offered to the Patriarchate.',
    (s, n) => need(alive(s, n), 'Nation is not alive.'),
    (s, n) => { T(s, n, 180); igShift(s, n, 'clergy', -15, -0.04); P(s, n, 12);
      addModifier(s, n, 'secularized', 'Secularized estates', 10 * 365, { taxEfficiency: 0.07 });
      return 'Monastery estates become state land; revenues that sailed to Athos now fund the budget and a future land reform.'; }),
  D('build_danube_ports', 'Build Up the Danube Ports',
    'Quays, silos, and dredging at Brăila, Galați, and Giurgiu so the grain margin stays at home.',
    (s, n) => ownsAny(s, n, ['braila', 'galati', 'giurgiu', 'constanta']) ? canPay(s, n, 80) : need(false, 'Requires a Danube or Black Sea port province.'),
    (s, n) => { pay(s, n, 80); addModifier(s, n, 'danube_ports', 'Danube port investment', 10 * 365, { production: 0.06, taxEfficiency: 0.04 });
      return 'Cranes and silos rise over the waterfronts. Export houses pay dues to a state that finally owns its own quays.'; }),
  D('invite_german_colonists', 'Invite German Colonists',
    'Settle German farmers and craftsmen on underused land, as the Banat and Bessarabian colonies did: skills, capital, and a loyal middle peasantry.',
    (s, n) => canPay(s, n, 40),
    (s, n) => { pay(s, n, 40); addModifier(s, n, 'german_colonists', 'German colonists', 12 * 365, { production: 0.03, popGrowth: 0.02 });
      addRel(s, n, 'GER', 10); addRel(s, n, 'PRU', 10); addRel(s, n, 'AUS', 5);
      return 'Colonist villages with straight streets and full barns appear on the steppe. Neighbours grumble, then copy their ploughs.'; }),
  D('invite_foreign_prince', 'Invite a Foreign Prince',
    'Import a prince from a European dynasty to stand above boyar factions and guarantee the state internationally — the Carol solution.',
    (s, n) => need(alive(s, n) && year(s) >= 1862 && (alive(s, 'ROM') || (N(s, n)?.prestige || 0) >= 50),
      'No dynasty will send a prince before 1862, and not to a state without standing (unify, or reach prestige 50).'),
    (s, n) => { P(s, n, 25); addRel(s, n, 'PRU', 25); addRel(s, n, 'GER', 15); LOY(s, n, 0.04);
      addModifier(s, n, 'foreign_dynasty', 'Foreign dynasty', 15 * 365, { radicals: -0.02, militaryMorale: 0.03 });
      return 'A Hohenzollern prince arrives incognito and is ratified by plebiscite. The throne is now above the boyar succession struggle.'; }),
];
const unifyDecision = D('unify_principalities', 'Unify the Principalities',
  'Merge Wallachia and Moldavia into Romania - still an Ottoman tributary until independence is won. The historical road runs through 1848, the Crimean War and the 1856 Paris Convention; forcing union earlier demands exceptional prestige, a French patron, reforms at home and a distracted Porte. Costs £120k to merge two administrations.',
  (s, n) => {
    if (!alive(s, 'WAL') || !alive(s, 'MOL')) return need(false, 'Both Wallachia and Moldavia must exist.');
    if (alive(s, 'ROM')) return need(false, 'Romania already exists.');
    if (atWarWith(s, 'WAL', 'MOL')) return need(false, 'The principalities are at war with each other.');
    const prestigeSum = (N(s, 'WAL').prestige || 0) + (N(s, 'MOL').prestige || 0);
    const laws = N(s, n)?.laws || {};
    const reforms = [
      ['free_labor', 'workers_protections'].includes(laws.labor),
      ['public_schools', 'compulsory_education'].includes(laws.education),
      laws.governance && laws.governance !== 'absolute_monarchy',
      ['tolerated_minorities', 'separation_church_state'].includes(laws.religion_citizenship),
    ].filter(Boolean).length;
    const ott = N(s, 'OTT');
    const ottWeak = !alive(s, 'OTT') || (ott?.warExhaustion || 0) > 0.2
      || (s.wars || []).some(w => [...(w.attackers || []), ...(w.defenders || [])].includes('OTT')
        && [...(w.attackers || []), ...(w.defenders || [])].some(id => GP.includes(id) && id !== 'OTT'));
    if (year(s) < 1856) {
      // The one-click 1848 union is gone: only a major, deliberate effort
      // (prestige, patron, reforms, Ottoman distraction) forces it early.
      const exceptional = year(s) >= 1850 && prestigeSum >= 105 && rel(s, 'WAL', 'MOL') >= 45
        && rel(s, n, 'FRA') >= 35 && reforms >= 3 && ottWeak;
      return need(exceptional,
        'Union needs the Crimean/Paris Convention window (1856+) - or, before that, exceptional effort: combined prestige 105+, WAL-MOL relations 45+, French patronage (relations 35+), 3+ reforms, and the Porte distracted by a great-power war.');
    }
    if (rel(s, 'WAL', 'MOL') < -10 && prestigeSum < 60) {
      return need(false, 'Relations between the principalities are too poor and combined prestige too low (need relations -10+ or prestige 60+).');
    }
    if (reforms < 1 && year(s) < 1862) {
      return need(false, 'The unionist programme needs at least one post-1848 reform (free labour, public schools, constitutional government, or tolerated minorities) before 1862.');
    }
    return need(((N(s, n) || {}).treasury || 0) >= 120, 'Merging two administrations costs £120k.');
  },
  (s, n) => {
    pay(s, n, 120);
    const ok = formNationSafe(s, ['WAL', 'MOL'], 'ROM');
    if (alive(s, 'ROM')) {
      P(s, 'ROM', 15); LOY(s, 'ROM', 0.05); INF(s, 'ROM', 4);
      addRel(s, 'ROM', 'OTT', -25); addRel(s, 'ROM', 'AUS', -15);
      addRel(s, 'ROM', 'RUS', -10); addRel(s, 'ROM', 'FRA', 15);
      addModifier(s, 'ROM', 'union_1859', 'Union of the Principalities', 8 * 365, { radicals: -0.03, taxEfficiency: 0.03 });
    }
    return ok
      ? 'The two assemblies proclaim one state: România - still paying tribute to Istanbul, which demands explanations and receives a government instead. Vienna and St. Petersburg protest; Paris applauds. Independence remains to be won.'
      : 'Union is proclaimed but the merger cannot be enforced in this timeline.';
  });

const GENERIC_DECISIONS = [
  D('generic_national_bank', 'Found a National Bank', 'A central bank to stabilize credit, issue notes, and fund the state without foreign syndicates.',
    (s, n) => canPay(s, n, 100),
    (s, n) => { pay(s, n, 100); addModifier(s, n, 'national_bank', 'National bank', 15 * 365, { taxEfficiency: 0.04, production: 0.02 });
      return 'The national bank opens its doors. Credit steadies; foreign bankers lose their veto over the budget.'; }),
  D('generic_military_reform', 'Military Reform', 'General staff, breech-loaders, railway mobilization tables: the Prussian lesson, learned in time.',
    (s, n) => canPay(s, n, 90),
    (s, n) => { pay(s, n, 90); addModifier(s, n, 'military_reform', 'Military reform', 10 * 365, { militaryMorale: 0.06 });
      return 'Staff rides, war games, and mobilization timetables replace parade-ground soldiering.'; }),
  D('generic_encourage_immigration', 'Encourage Immigration', 'Land grants and toleration to attract settlers, craftsmen, and capital.',
    (s, n) => canPay(s, n, 30),
    (s, n) => { pay(s, n, 30); addModifier(s, n, 'immigration', 'Immigration encouraged', 10 * 365, { popGrowth: 0.03, production: 0.02 });
      return 'New villages and workshops appear. Nativists complain; the tax rolls grow.'; }),
  D('generic_railway_programme', 'State Railway Programme', 'A planned network linking capital, ports, and frontiers.',
    (s, n) => canPay(s, n, 140),
    (s, n) => { pay(s, n, 140); addModifier(s, n, 'railway_programme', 'Railway programme', 12 * 365, { production: 0.05, militaryMorale: 0.02 });
      return 'Surveyors fan out from the capital. Distances that took weeks now take a timetable.'; }),
];

const obj = (id, label, check) => ({ id, label, check });
export const NATION_FLAVOR = {
  WAL: { name: 'Wallachia',
    flavor: 'Țara Românească: Ottoman tributary, Russian protectorate, Danube grain exporter, and the larger half of a nation that does not yet exist as a state. Bucharest, Brăila, and the boyar assembly are your instruments; union with Moldavia is your horizon.',
    journal: ['Survive between Porte and protectorate', '1848: Islaz and its aftermath', 'Crimean War: break the condominium', '1859: double election and union', 'Reforms, Carol, independence 1877', 'Kingdom 1881, Ploiesti oil, Balkan pressure to 1900'],
    objectives: [
      obj('wal_survive', 'Remain independent of direct Ottoman/Russian rule', s => alive(s, 'WAL') || alive(s, 'ROM')),
      obj('wal_union', 'Unify with Moldavia into Romania', s => alive(s, 'ROM')),
      obj('wal_independence', 'Win full independence (Romania, prestige 40+)', s => alive(s, 'ROM') && (N(s, 'ROM').prestige || 0)  >= 40),
      obj('wal_greater', 'Greater Romania: hold Brașov, Chișinău, and Cernăuți', s => owns(s, 'ROM', 'brasov') && owns(s, 'ROM', 'chisinau') && owns(s, 'ROM', 'cernauti')),
      obj('wal_oil', 'Hold Ploiești and develop the oilfields', s => owns(s, 'ROM', 'ploiesti') || owns(s, 'WAL', 'ploiesti')),
    ],
    decisions: [unifyDecision, ...ROMANIAN_DECISIONS_COMMON,
      D('wal_abolish_boyar_privilege', 'Abolish Boyar Tax Privilege', 'Make the great boyars pay taxes like everyone else — Tudor Vladimirescu\'s demand of 1821.',
        (s, n) => need(alive(s, n), 'Nation is not alive.'),
        (s, n) => { igShift(s, n, 'landowners', -18, -0.04); RAD(s, n, -0.04); addModifier(s, n, 'equal_taxation', 'Equal taxation', 10 * 365, { taxEfficiency: 0.06 });
          return 'Boyar exemptions are abolished. The assembly howls; the treasury, for once, fills from the top.'; })],
    modifier: { id: 'danube_grain', label: 'Danube grain exporter', effects: { production: 0.03 } } },
  MOL: { name: 'Moldavia',
    flavor: 'Moldova: amputated by Austria (Bukovina, 1775) and Russia (Bessarabia, 1812), capital Iași, port Galați. Union with Wallachia, recovery of the lost lands, and survival between empires define the Moldavian question.',
    journal: ['Survive between Porte and protectorate', '1848: the Iași petitioners', '1856: southern Bessarabia returns', '1859: elect Cuza in Iași first', 'Union, reforms, independence', 'Recover Bessarabia and Bukovina'],
    objectives: [
      obj('mol_survive', 'Remain independent of direct Ottoman/Russian rule', s => alive(s, 'MOL') || alive(s, 'ROM')),
      obj('mol_union', 'Unify with Wallachia into Romania', s => alive(s, 'ROM')),
      obj('mol_bessarabia', 'Recover Bessarabia (hold Chișinău)', s => owns(s, 'MOL', 'chisinau') || owns(s, 'ROM', 'chisinau')),
      obj('mol_bukovina', 'Recover Bukovina (hold Cernăuți)', s => owns(s, 'MOL', 'cernauti') || owns(s, 'ROM', 'cernauti')),
      obj('mol_greater', 'Greater Romania: hold Brașov, Chișinău, and Cernăuți', s => owns(s, 'ROM', 'brasov') && owns(s, 'ROM', 'chisinau') && owns(s, 'ROM', 'cernauti')),
    ],
    decisions: [unifyDecision, ...ROMANIAN_DECISIONS_COMMON],
    modifier: { id: 'prut_frontier', label: 'Prut frontier', effects: { militaryMorale: 0.02 } } },
  ROM: { name: 'Romania',
    flavor: 'România: born of the 1859 double election, crowned in 1881, oil-rich and irredentist. Transylvania, Bessarabia, and Bukovina lie outside the borders; the national programme points at all three.',
    journal: ['Cuza reforms: monasteries, land, schools', 'Carol I and the 1866 constitution', 'Independence war 1877-78', 'Kingdom 1881, Ploiești oil', 'Dobruja, oil, and the Transylvania question to 1900'],
    objectives: [
      obj('rom_independence', 'Full independence recognized (prestige 40+)', s => alive(s, 'ROM') && (N(s, 'ROM').prestige || 0)  >= 40),
      obj('rom_transylvania', 'Hold Transylvania (Brașov and Cluj)', s => owns(s, 'ROM', 'brasov') && owns(s, 'ROM', 'cluj')),
      obj('rom_bessarabia', 'Hold Bessarabia (Chișinău)', s => owns(s, 'ROM', 'chisinau')),
      obj('rom_bukovina', 'Hold Bukovina (Cernăuți)', s => owns(s, 'ROM', 'cernauti')),
      obj('rom_greater', 'Greater Romania achieved', s => owns(s, 'ROM', 'brasov') && owns(s, 'ROM', 'chisinau') && owns(s, 'ROM', 'cernauti')),
      obj('rom_oil_power', 'Oil power: hold Ploiești with prestige 60+', s => owns(s, 'ROM', 'ploiesti') && (N(s, 'ROM').prestige || 0) >= 60),
    ],
    decisions: [
      claimDecision('claim_transylvania', 'Claim Transylvania', ['brasov', 'cluj', 'sibiu', 'alba_iulia'], 'AUS',
        'Proclaim the Romanian claim to Transylvania, where Romanians are the majority under Hungarian rule since the Ausgleich.'),
      claimDecision('claim_bessarabia', 'Claim Bessarabia', ['chisinau', 'balti', 'ismail'], 'RUS',
        'Proclaim the claim to Bessarabia, taken by Russia in 1812 and again in 1878.'),
      claimDecision('claim_bukovina', 'Claim Bukovina', ['cernauti', 'suceava'], 'AUS',
        'Proclaim the claim to Bukovina, taken by Austria in 1775.'),
      D('oil_concessions', 'Grant Oil Concessions', 'License foreign majors in the Prahova valley for royalties and refineries.',
        (s, n) => need(owns(s, n, 'ploiesti') && year(s) >= 1857 && (hasTech(s, n, 'oil_drilling') || year(s) >= 1870),
          'Requires Ploiești, the oil era (1857+), and oil-drilling technology (or 1870+).'),
        (s, n) => { T(s, n, 220); addModifier(s, n, 'oil_concessions', 'Foreign oil concessions', 12 * 365, { production: 0.07 });
          return 'Steaua Română and Astra Română drill the Prahova valley. Royalties fund the state; Ploiești enters every general staff\'s target list.'; }),
      D('fortify_carpathian_passes', 'Fortify the Carpathian Passes', 'Forts and military roads at Predeal, Bran, Oituz, and Turnu Roșu.',
        (s, n) => canPay(s, n, 100),
        (s, n) => { pay(s, n, 100); let f = 0;
          for (const p of ['brasov', 'ploiesti', 'bacau', 'sibiu']) if (s.provinces && s.provinces[p] && owns(s, n, p)) { s.provinces[p].fort = (s.provinces[p].fort || 0) + 1; f++; }
          addModifier(s, n, 'carpathian_forts', 'Carpathian fortifications', 15 * 365, { militaryMorale: 0.04 });
          return `Pass fortifications strengthened${f ? ` in ${f} province(s)` : ''}. Any army crossing the Carpathians will now pay the toll.`; }),
      D('declare_independence', 'Declare Full Independence', 'End Ottoman suzerainty by proclamation: tribute stops, the customs union ends, and the Porte will very likely answer with a diplomatic play to restore the protectorate - back down, find backers, or fight the independence war. Recognition diplomacy and the war chest scale with Ottoman strength and hostility (cheaper in the 1876+ Eastern Crisis, or while the Porte is at war).',
        (s, n) => {
          const self = N(s, n);
          if (!alive(s, n) || !self?.suzerain) return need(false, 'Already independent - no suzerainty to throw off.');
          if (year(s) < 1860) return need(false, 'No proclamation before 1860 will be recognized.');
          const ottDistracted = (s.wars || []).some(w => [...(w.attackers || []), ...(w.defenders || [])].includes('OTT'));
          if ((self.prestige || 0) < 45 && year(s) < 1876 && !ottDistracted) {
            return need(false, 'Needs prestige 45+, a distracted Porte, or the 1876+ Eastern Crisis.');
          }
          const cost = independenceCost(s, n);
          return need((self.treasury || 0) >= cost,
            `Recognition diplomacy and a war chest cost £${cost}k (scaled by Ottoman strength/hostility).`);
        },
        (s, n) => {
          const self = N(s, n);
          const suzerain = self.suzerain;
          const chance = independenceReactionChance(s, n); // before suzerainty ends
          pay(s, n, independenceCost(s, n));
          self.suzerain = null;
          if (self.customsUnion === suzerain) self.customsUnion = null;
          P(s, n, 20); INF(s, n, 5); LOY(s, n, 0.04);
          addRel(s, n, suzerain, -60); addRel(s, n, 'AUS', -15); addRel(s, n, 'RUS', -10);
          addRel(s, n, 'FRA', 10); addRel(s, n, 'GBR', 10);
          // Ottoman reaction: a diplomatic play to restore the
          // protectorate, not a coin flip. The player can back down
          // (suzerainty restored, proclamation spent for now), gather
          // backers while it escalates, or fight at escalation 100.
          if (alive(s, suzerain) && rngSafe(s) < chance) {
            const playId = startPlaySafe(s, suzerain, n,
              { nation: suzerain, type: 'protectorate', target: n });
            mobilizeSafe(s, n);
            if (playId) {
              return `Parliament proclaims independence - and Istanbul answers with an ultimatum. A diplomatic play demands restoration of the protectorate: back down and tribute resumes, find great-power backers, or let it escalate to the independence war.`;
            }
            declareWarSafe(s, suzerain, n, 'protectorate');
            return `Parliament proclaims independence - and Istanbul answers with an army. Tribute is ended; recognition will follow the army's performance, as it did in 1877.`;
          }
          return 'Parliament proclaims independence. The Porte protests, the tribute stops, and Paris and London recognize the fact. The suzerainty is ended.';
        }),
      ...ROMANIAN_DECISIONS_COMMON,
    ],
    modifier: { id: 'national_programme', label: 'National programme', effects: { militaryMorale: 0.02 } } },
  GBR: { name: 'United Kingdom', flavor: 'Workshop of the world, mistress of the seas, and the status-quo power whose navy underwrites every calculation on this map.',
    objectives: [obj('gbr_supremacy', 'Remain a top great power (prestige 90+)', s => (N(s, 'GBR') || {}).prestige  >= 90),
      obj('gbr_free_trade', 'Free-trade empire (treasury 500+)', s => ((N(s, 'GBR') || {}).treasury || 0) >= 500)],
    decisions: [
      D('repeal_corn_laws', 'Repeal the Corn Laws', 'Cheap bread, free trade, and the end of landed protection — Peel\'s 1846 revolution.',
        (s, n) => need(alive(s, n), 'Nation is not alive.'),
        (s, n) => { RAD(s, n, -0.05); igShift(s, n, 'landowners', -15, -0.04); igShift(s, n, 'industrialists', 12);
          addModifier(s, n, 'free_trade', 'Free trade', 15 * 365, { production: 0.05 });
          return 'Corn Laws repealed. Britain chooses cheap food and industrial exports; agriculture begins its long decline.'; }),
      D('colonial_investment', 'Colonial Investment', 'Railways, ports, and administration across the empire, off-map but on-ledger.',
        (s, n) => canPay(s, n, 200),
        (s, n) => { pay(s, n, 200); P(s, n, 25); addModifier(s, n, 'colonial_investment', 'Colonial investment', 12 * 365, { production: 0.04 });
          return 'Capital flows to India, Canada, and Australia, and returns as dividends and strategic depth.'; }),
      D('reform_act', 'Pass a Reform Act', 'Extend the franchise before the Chartists take it.',
        (s, n) => need(alive(s, n), 'Nation is not alive.'),
        (s, n) => { RAD(s, n, -0.06); igShift(s, n, 'trade_unions', 10, 0.03); P(s, n, 10);
          return 'Another instalment of democracy is conceded. Revolution misses another appointment.'; }),
    ], modifier: { id: 'naval_supremacy', label: 'Naval supremacy', effects: { production: 0.03 } } },
  FRA: { name: 'France', flavor: 'Revolution, republic, empire, repeat — and the patron of nationalities whose support made Italy and Romania possible.',
    objectives: [obj('fra_glory', 'Restore French primacy (prestige 90+)', s => ((N(s, 'FRA') || {}).prestige || 0)  >= 90),
      obj('fra_avenge', 'Avenge 1870 (prestige above Germany\'s)', s => ((N(s, 'FRA') || {}).prestige || 0) > ((N(s, 'GER') || N(s, 'PRU') || {}).prestige || 0))],
    decisions: [
      D('second_empire_path', 'Proclaim the Second Empire', 'Authoritarian modernization under a Bonaparte: order, railways, glory.',
        (s, n) => need(year(s) >= 1848, 'Requires 1848 or later.'),
        (s, n) => { P(s, n, 25); RAD(s, n, 0.02); addModifier(s, n, 'second_empire', 'Second Empire', 10 * 365, { production: 0.05 });
          return 'The Empire is proclaimed by plebiscite. Paris is rebuilt; the opposition is exiled; the boulevards are wide.'; }),
      D('third_republic_path', 'Consolidate the Third Republic', 'Parliamentary republic, secular schools, and revenge deferred to diplomacy.',
        (s, n) => need(year(s) >= 1870, 'Requires 1870 or later.'),
        (s, n) => { RAD(s, n, -0.04); igShift(s, n, 'intelligentsia', 10); addModifier(s, n, 'third_republic', 'Third Republic', 12 * 365, { radicals: -0.03 });
          return 'The Republic, born of defeat, learns to govern. Monarchists wait for a king who refuses the tricolour.'; }),
      D('laicite', 'Laïcité: Secular Schools', 'Free, compulsory, secular education — the Republic\'s church.',
        (s, n) => canPay(s, n, 80),
        (s, n) => { pay(s, n, 80); bump(N(s, n), 'literacy', 5, 0, 100); igShift(s, n, 'clergy', -12);
          return 'Schoolmasters replace curés as the village\'s second authority. The Republic is taught daily.'; }),
      D('french_colonial_empire', 'Build the Colonial Empire', 'Algeria, Indochina, West Africa: compensation for 1870.',
        (s, n) => canPay(s, n, 150),
        (s, n) => { pay(s, n, 150); P(s, n, 30); INF(s, n, 6); addModifier(s, n, 'french_empire', 'Colonial empire', 12 * 365, { production: 0.03 });
          return 'The tricolour spreads across two continents. Ferry calls it a mission; the budget calls it a commitment.'; }),
    ], modifier: { id: 'patron_of_nationalities', label: 'Patron of nationalities', effects: { } } },
  PRU: { name: 'Prussia', flavor: 'An army with a state, a customs union with a mission: German unification under Berlin, by blood and iron if necessary.',
    objectives: [obj('pru_germany', 'Unify Germany', s => alive(s, 'GER')),
      obj('pru_expell_austria', 'Expel Austria from Germany (prestige 60+)', s => ((N(s, 'PRU') || N(s, 'GER') || {}).prestige || 0)  >= 60)],
    decisions: [
      D('zollverein', 'Expand the Zollverein', 'The customs union as unification by tariff schedule: German states inside Prussia\'s economic orbit.',
        (s, n) => canPay(s, n, 60),
        (s, n) => { pay(s, n, 60); addModifier(s, n, 'zollverein', 'Zollverein', 12 * 365, { production: 0.05, taxEfficiency: 0.03 });
          return 'German goods move duty-free under Prussian leadership. Austria, outside the union, watches its German role shrink to ceremony.'; }),
      D('north_german_confederation', 'Found the North German Confederation', 'Annex the north, federate the rest, and prepare the southern question.',
        (s, n) => need(year(s) >= 1864, 'Requires 1864 or later.'),
        (s, n) => { P(s, n, 30); addModifier(s, n, 'north_german_conf', 'North German Confederation', 10 * 365, { militaryMorale: 0.04, production: 0.03 });
          return 'North of the Main, Prussia rules a federation with universal suffrage and a Prussian chancellor. The south is next.'; }),
      D('proclaim_german_empire', 'Proclaim the German Empire', 'Unite Germany under the Prussian crown — ideally after victory, but the proclamation need not wait for Versailles.',
        (s, n) => need(!alive(s, 'GER') && year(s) >= 1866, 'Requires 1866+ and no existing Germany.'),
        (s, n) => { const ok = formNationSafe(s, ['PRU','BAV','WUR','HAN','SAX'].filter(id => alive(s, id) && id !== s.player), 'GER'); if (alive(s, 'GER')) P(s, 'GER', 60);
          return ok ? 'The German Empire is proclaimed. Europe recalculates.' : 'The proclamation cannot be enforced in this timeline.'; }),
    ], modifier: { id: 'prussian_army', label: 'Prussian army', effects: { militaryMorale: 0.04 } } },
  GER: { name: 'German Empire', flavor: 'Unified in 1871, industrial colossus by 1900, encircled by its own success: Bismarck\'s satiated empire versus Wilhelm\'s world policy.',
    objectives: [obj('ger_hegemony', 'Continental hegemony (prestige 100+)', s => ((N(s, 'GER') || {}).prestige || 0)  >= 100),
      obj('ger_survive', 'Satiated empire intact at 1900', s => alive(s, 'GER') && year(s) >= 1900)],
    decisions: [
      D('kulturkampf', 'Kulturkampf', 'Bismarck\'s struggle against political Catholicism: civil marriage, state schools, expelled Jesuits.',
        (s, n) => need(alive(s, n), 'Nation is not alive.'),
        (s, n) => { igShift(s, n, 'clergy', -15); RAD(s, n, 0.03); addModifier(s, n, 'kulturkampf', 'Kulturkampf', 6 * 365, { radicals: 0.02 });
          return 'The state asserts itself over the Church and creates a Catholic party that outlives the struggle.'; }),
      D('naval_programme', 'Naval Programme', 'Tirpitz\'s battle fleet: a risk fleet against Britain, and a diplomatic catastrophe in steel.',
        (s, n) => canPay(s, n, 250),
        (s, n) => { pay(s, n, 250); P(s, n, 30); addRel(s, n, 'GBR', -35); addModifier(s, n, 'risk_fleet', 'Risk fleet', 10 * 365, { militaryMorale: 0.03 });
          return 'Dreadnoughts slide down the ways at Kiel. London ends splendid isolation and signs with Paris.'; }),
      D('weltpolitik', 'Weltpolitik', 'A place in the sun: colonies, coaling stations, and crises.',
        (s, n) => canPay(s, n, 120),
        (s, n) => { pay(s, n, 120); P(s, n, 20); INF(s, n, 6); addRel(s, n, 'GBR', -15); addRel(s, n, 'FRA', -15);
          return 'Germany demands its share of the world. The other empires, having taken theirs, call the demand destabilizing.'; }),
    ], modifier: { id: 'industrial_colossus', label: 'Industrial colossus', effects: { production: 0.05 } } },
  AUS: { name: 'Austria(-Hungary)', flavor: 'The Habsburg monarchy: eleven nationalities, two privileged after 1867, and a foreign policy of postponement that works until it doesn\'t.',
    objectives: [obj('aus_survive', 'Hold the monarchy together to 1900', s => alive(s, 'AUS') && year(s) >= 1900),
      obj('aus_balkans', 'Dominate the western Balkans (prestige 60+)', s => ((N(s, 'AUS') || {}).prestige || 0) >= 100)],
    decisions: [
      D('ausgleich_decision', 'Sign the Ausgleich', 'Compromise with Hungary: dual monarchy, Transylvania to Budapest, stability for fifty years.',
        (s, n) => need(year(s) >= 1860, 'Requires 1860 or later.'),
        (s, n) => { RAD(s, n, -0.03); P(s, n, 15); addModifier(s, n, 'ausgleich', 'Ausgleich', 15 * 365, { taxEfficiency: 0.03, radicals: -0.02 });
          return 'Austria-Hungary is born. Hungarians are satisfied; Romanians, Czechs, and Croats take notes.'; }),
      D('magyarization', 'Magyarization', 'Back Budapest\'s programme: Hungarian schools, administration, and place-names in Transylvania and Slovakia.',
        (s, n) => need(alive(s, n), 'Nation is not alive.'),
        (s, n) => { RAD(s, n, 0.05); addRel(s, n, 'ROM', -20); addModifier(s, n, 'magyarization', 'Magyarization', 10 * 365, { radicals: 0.03 });
          return 'Hungarian becomes the language of advancement. Romanian and Slovak movements become national parties.'; }),
      D('federalize_monarchy', 'Federalize the Monarchy', 'Autonomy for every nationality: the Kremsier programme, a generation late.',
        (s, n) => need(alive(s, n), 'Nation is not alive.'),
        (s, n) => { RAD(s, n, -0.06); P(s, n, 15); igShift(s, n, 'landowners', -10);
          addModifier(s, n, 'federal_monarchy', 'Federal monarchy', 15 * 365, { radicals: -0.04 });
          return 'The monarchy becomes a federation of nations. Budapest calls it dissolution; the nationalities call it the first honest offer.'; }),
      D('industrialize_bohemia', 'Industrialize Bohemia', 'Czech coal, steel, and textiles: the monarchy\'s industrial heartland.',
        (s, n) => canPay(s, n, 120),
        (s, n) => { pay(s, n, 120); addModifier(s, n, 'bohemian_industry', 'Bohemian industry', 12 * 365, { production: 0.05 });
          return 'Škoda\'s works and Bohemian mills supply the monarchy — and enrich a Czech middle class that wants a state.'; }),
    ], modifier: { id: 'dynastic_loyalty', label: 'Dynastic loyalty', effects: { radicals: -0.02 } } },
  RUS: { name: 'Russian Empire', flavor: 'Gendarme of Europe turned reforming giant: serfs, railways, pan-Slavism, and a revolutionary underground growing in the same soil.',
    objectives: [obj('rus_straits', 'Reach the Straits (prestige 90+)', s => ((N(s, 'RUS') || {}).prestige || 0)  >= 90),
      obj('rus_modernize', 'Modernize without revolution (intact at 1900)', s => alive(s, 'RUS') && year(s) >= 1900)],
    decisions: [
      D('abolish_serfdom', 'Abolish Serfdom', 'Emancipate the serfs with land and redemption payments, before they emancipate themselves.',
        (s, n) => need(alive(s, n), 'Nation is not alive.'),
        (s, n) => { T(s, n, -180); RAD(s, n, -0.04); igShift(s, n, 'landowners', -15); igShift(s, n, 'rural_folk', 15, 0.04);
          addModifier(s, n, 'emancipation_1861', 'Emancipation', 15 * 365, { production: 0.04 });
          return 'Twenty-three million serfs become legal persons, owing redemption for the land they already worked.'; }),
      D('zemstvo_reform', 'Zemstvo Reform', 'Elected local councils for roads, schools, and medicine: self-government in instalments.',
        (s, n) => canPay(s, n, 70),
        (s, n) => { pay(s, n, 70); RAD(s, n, -0.03); bump(N(s, n), 'literacy', 3, 0, 100);
          return 'Zemstvo doctors and teachers reach the villages. So does the habit of electing somebody.'; }),
      D('trans_siberian', 'Build the Trans-Siberian Railway', 'Abstracted here as investment: an iron spine to the Pacific, and a Manchurian temptation.',
        (s, n) => canPay(s, n, 300),
        (s, n) => { pay(s, n, 300); P(s, n, 30); addModifier(s, n, 'trans_siberian', 'Trans-Siberian Railway', 15 * 365, { production: 0.04, militaryMorale: 0.02 });
          return 'Rails reach Vladivostok. Russia is a Pacific power now, with a Pacific rival to match.'; }),
      D('russify_bessarabia', 'Russify Bessarabia', 'Russian schools, administration, and church in the annexed province between Prut and Dniester.',
        (s, n) => need(ownsAny(s, n, ['chisinau', 'balti', 'ismail']), 'Requires Bessarabian provinces.'),
        (s, n) => { RAD(s, n, 0.02); addRel(s, n, 'ROM', -15); addRel(s, n, 'MOL', -15);
          addModifier(s, n, 'russification', 'Russification', 10 * 365, { radicals: 0.02 });
          return 'Chișinău becomes Kishinev in the schoolbooks. Romanian priests and teachers keep the other name alive.'; }),
    ], modifier: { id: 'vast_reserves', label: 'Vast reserves', effects: { militaryMorale: 0.02 } } },
  OTT: { name: 'Ottoman Empire', flavor: 'The sick man who refuses to die on schedule: Tanzimat reform, Balkan secession, and a capital astride the Straits everyone wants.',
    objectives: [obj('ott_survive', 'Hold the empire together to 1900', s => alive(s, 'OTT') && year(s) >= 1900),
      obj('ott_straits', 'Keep the Straits (prestige 60+)', s => ((N(s, 'OTT') || {}).prestige || 0)  >= 60)],
    decisions: [
      D('tanzimat_decision', 'Enact the Tanzimat', 'Legal equality, regular taxation, conscription: reform or partition.',
        (s, n) => canPay(s, n, 80),
        (s, n) => { pay(s, n, 80); P(s, n, 15); addModifier(s, n, 'tanzimat', 'Tanzimat reforms', 12 * 365, { taxEfficiency: 0.06, militaryMorale: 0.03 });
          return 'New codes and tax registers. The empire becomes legible to lenders and harder to partition.'; }),
      D('hatt_i_humayun', 'Hatt-i Hümayun (1856)', 'Full legal equality for non-Muslim subjects, guaranteed to Europe at Paris.',
        (s, n) => need(year(s) >= 1854, 'Requires 1854 or later.'),
        (s, n) => { RAD(s, n, -0.03); addRel(s, n, 'GBR', 15); addRel(s, n, 'FRA', 10); igShift(s, n, 'clergy', -8);
          return 'Equality is proclaimed. Provincial governors apply it at provincial speed.'; }),
      D('renegotiate_capitulations', 'Renegotiate the Capitulations', 'End the extraterritorial privileges that make foreigners a state within the state.',
        (s, n) => need(alive(s, n), 'Nation is not alive.'),
        (s, n) => { P(s, n, 15); addRel(s, n, 'GBR', -10); addRel(s, n, 'FRA', -10);
          addModifier(s, n, 'capitulations_renegotiated', 'Capitulations renegotiated', 10 * 365, { taxEfficiency: 0.04 });
          return 'Customs and courts reclaim jurisdiction over foreigners. Embassies protest; the treasury recovers.'; }),
      D('ottomanism', 'Promote Ottomanism', 'A common Ottoman citizenship above nation and faith.',
        (s, n) => canPay(s, n, 50),
        (s, n) => { pay(s, n, 50); RAD(s, n, -0.04); addModifier(s, n, 'ottomanism', 'Ottomanism', 10 * 365, { radicals: -0.03 });
          return 'Schools teach Ottoman patriotism in several languages. Whether it can outbid nationalism is the empire\'s wager.'; }),
    ], modifier: { id: 'straits', label: 'Control of the Straits', effects: { production: 0.02 } } },
  SAR: { name: 'Piedmont-Sardinia', flavor: 'The Italian core state: liberal constitution, Cavour\'s diplomacy, and the Risorgimento as a programme of government.',
    objectives: [obj('sar_italy', 'Unify Italy', s => alive(s, 'ITA'))],
    decisions: [
      D('risorgimento', 'Proclaim the Kingdom of Italy', 'Piedmont, the centre, and the south under Victor Emmanuel — when the moment ripens.',
        (s, n) => need(!alive(s, 'ITA') && year(s) >= 1858, 'Requires 1858+ and no existing Italy.'),
        (s, n) => { const ok = formNationSafe(s, ['SAR', 'SIC'].filter(id => alive(s, id)), 'ITA');
          if (alive(s, 'ITA')) P(s, 'ITA', 50);
          return ok ? 'Italy is proclaimed. Rome and Venetia remain to be redeemed.' : 'The proclamation cannot yet be enforced.'; }),
      D('cavour_diplomacy', 'Cavour\'s Diplomacy', 'Troops for the Crimea, a seat at Paris, a French alliance: small-state statecraft at its best.',
        (s, n) => canPay(s, n, 60),
        (s, n) => { pay(s, n, 60); addRel(s, n, 'FRA', 25); addRel(s, n, 'GBR', 15); P(s, n, 20);
          return 'Piedmont punches at great-power weight. Austria is isolated; the Italian question is European.'; }),
    ], modifier: { id: 'risorgimento_spirit', label: 'Risorgimento spirit', effects: { militaryMorale: 0.03 } } },
  ITA: { name: 'Italy', flavor: 'Made in 1861, completed at Rome in 1870, dissatisfied thereafter: irredenta in Trento and Trieste, colonies as compensation.',
    objectives: [obj('ita_rome', 'Hold Rome (absorb the Papal States)', s => alive(s, 'ITA') && !alive(s, 'PAP')),
      obj('ita_great_power', 'Recognized great power (prestige 70+)', s => ((N(s, 'ITA') || {}).prestige || 0)  >= 70)],
    decisions: [
      D('claim_rome', 'Take Rome', 'End the Pope\'s temporal power and make Rome the capital.',
        (s, n) => need(alive(s, 'PAP'), 'The Papal States no longer exist.'),
        (s, n) => { formNationSafe(s, ['PAP'], 'ITA'); P(s, n, 35); igShift(s, n, 'clergy', -12);
          return 'Porta Pia is breached and Rome is the capital. The Pope declares himself a prisoner; Italy declares itself complete.'; }),
      D('trasformismo', 'Trasformismo', 'Depretis\'s art of absorbing opposition into government majorities.',
        (s, n) => need(alive(s, n), 'Nation is not alive.'),
        (s, n) => { RAD(s, n, -0.03); addModifier(s, n, 'trasformismo', 'Trasformismo', 8 * 365, { radicals: -0.02, taxEfficiency: -0.01 });
          return 'Left and right dissolve into a governing centre. Stability is purchased with programme.'; }),
      D('italian_colonialism', 'Colonial Ventures', 'Eritrea, Somalia, Libya: a place in the sun, Italian style.',
        (s, n) => canPay(s, n, 120),
        (s, n) => { pay(s, n, 120); P(s, n, 20); INF(s, n, 6); addRel(s, n, 'OTT', -15);
          return 'Flags rise in East Africa and Libya. The colonies cost more than they return, except in prestige.'; }),
    ], modifier: { id: 'young_nation', label: 'Young nation', effects: { radicals: 0.01 } } },
  SPA: { name: 'Spain', flavor: 'An empire in liquidation and a polity of pronunciamientos: liberal constitutions, Carlist wars, and 1898 ahead.',
    objectives: [obj('spa_stability', 'Stability and solvency (treasury 200+)', s => ((N(s, 'SPA') || {}).treasury || 0)  >= 100)],
    decisions: [
      D('liberal_constitution', 'Liberal Constitution', 'Cortes, rights, and a crown that reigns rather than rules.',
        (s, n) => need(alive(s, n), 'Nation is not alive.'),
        (s, n) => { RAD(s, n, -0.04); igShift(s, n, 'intelligentsia', 10); P(s, n, 10);
          return 'A liberal constitution is proclaimed. Generals read it with professional scepticism.'; }),
      D('morocco_venture', 'Moroccan Venture', 'Compensation for lost empire across the strait.',
        (s, n) => canPay(s, n, 90),
        (s, n) => { pay(s, n, 90); P(s, n, 12); addRel(s, n, 'FRA', -10);
          return 'Troops land in northern Morocco. The army regains a mission; the treasury regains a haemorrhage.'; }),
    ], modifier: { id: 'pronunciamiento', label: 'Pronunciamiento tradition', effects: { radicals: 0.02 } } },
};
// ---- World flavor (Pax Industria graded density: USA/Qing/Japan next after
// Romania and the Great Powers; full systems everywhere) ----
const abolishDecision = (id = 'abolish_slavery') => D(id, 'Abolish Slavery',
  'End slavery by law. Compensated abolition costs the treasury; uncompensated abolition enrages planters. Either way the Atlantic movement is watching.',
  (s, n) => need(alive(s, n) && hasSlavery(s, n), 'No slavery to abolish (or already abolished).'),
  (s, n) => { const freed = abolishSlavery(s, n, true); P(s, n, 18);
    return `Slavery is abolished${freed ? `; ${freed}k people are freed` : ''}. Planters are compensated, freedpeople gain liberty without land, and the state joins the century's direction.`; });
const immigrationDecision = (label = 'Promote Immigration') => D('promote_immigration', label,
  'Subsidized passages, land grants, and toleration to attract settlers, craftsmen, and capital.',
  (s, n) => canPay(s, n, 50),
  (s, n) => { pay(s, n, 50); migrationShift(s, n, 45, label); addModifier(s, n, 'immigration_promotion', label, 12 * 365, { growth: 0.03, production: 0.03 });
    return 'Ships arrive full and land offices open. Nativists complain; the tax rolls and harvests grow.'; });
const modernizeDecision = (label = 'Modernize the State') => D('modernize_state', label,
  'Arsenals, schools, railways, and a fiscal system that can pay for them: technique and institutions together.',
  (s, n) => canPay(s, n, 100),
  (s, n) => { pay(s, n, 100); bump(N(s, n), 'literacy', 4, 0, 100);
    addModifier(s, n, 'modernization_drive', label, 15 * 365, { production: 0.05, militaryMorale: 0.03, taxEfficiency: 0.03 });
    return 'Schools, arsenals, and tax registers advance together. Modernization is a system, not a purchase.'; });
const colonialCharterDecision = () => D('colonial_charter', 'Grant a Colonial Charter',
  'Charter a company to claim, administer, and extract from overseas territory under the flag — effective occupation on the cheap.',
  (s, n) => canPay(s, n, 80),
  (s, n) => { pay(s, n, 80); P(s, n, 18); INF(s, n, 5);
    for (const p of ['lagos', 'accra', 'dakar', 'kinshasa', 'nairobi', 'dar_es_salaam', 'maputo', 'luanda', 'windhoek', 'harare'])
      if (s.provinces && s.provinces[p] && !ownerOf(s, p)) { colonizeSafe(s, n, p); break; }
    addModifier(s, n, 'colonial_charter', 'Colonial charter', 12 * 365, { production: 0.03 });
    return 'The charter is sealed and the company\'s flag raised over its claim. The metropole gains an empire with limited liability.'; });
Object.assign(NATION_FLAVOR, {
  USA: { name: 'United States', flavor: 'A continental republic expanding by purchase, war, and settlement, whose slavery question expansion keeps reopening. Industry, immigration, and free land make it a great power by 1900 — if it survives itself.',
    journal: ['Texas and Oregon 1845-46', 'War with Mexico; California gold', 'Sectional crisis and secession', 'Emancipation and restoration', 'Homesteads, railroads, mass immigration', 'Great power by 1900'],
    objectives: [obj('usa_pacific', 'Coast to coast: hold Washington and San Francisco', s => owns(s, 'USA', 'washington') && owns(s, 'USA', 'san_francisco')),
      obj('usa_union', 'Preserve the Union (no independent CSA in 1870)', s => alive(s, 'USA') && year(s) >= 1870 && !alive(s, 'CSA')),
      obj('usa_abolition', 'Abolish slavery', s => alive(s, 'USA') && !hasSlavery(s, 'USA') && year(s) >= 1860),
      obj('usa_great_power', 'Great power by 1900 (prestige 90+)', s => ((N(s, 'USA') || {}).prestige || 0) >= 90)],
    decisions: [
      D('manifest_destiny_decision', 'Proclaim Manifest Destiny', 'Continental expansion as national mission: Texas, Oregon, California, and the territories between.',
        (s, n) => need(year(s) >= 1840, 'Requires 1840 or later.'),
        (s, n) => { P(s, n, 20); INF(s, n, 5); migrationShift(s, n, 35, 'Westward migration'); addModifier(s, n, 'manifest_destiny', 'Manifest Destiny', 15 * 365, { growth: 0.02, militaryMorale: 0.02 }); return 'Expansion is proclaimed as destiny. Settlers, surveyors, and cavalry move west in that order and then together.'; }),
      D('homestead_act_decision', 'Homestead Act', '160 acres of public land for five years\' residence: free land, free labour, immigrant farmers.',
        (s, n) => need(year(s) >= 1850, 'Requires 1850 or later.'),
        (s, n) => { migrationShift(s, n, 55, 'Homestead migration'); RAD(s, n, -0.03); addModifier(s, n, 'homestead_act', 'Homestead Act', 15 * 365, { growth: 0.03, production: 0.03 }); return 'Homesteaders stake the plains. New states will be free-soil by demography.'; }),
      D('emancipation_proclamation_decision', 'Emancipation Proclamation', 'Free the enslaved in rebellious states as a war measure; arm Black regiments; make restoration mean freedom.',
        (s, n) => need(hasSlavery(s, n), 'Slavery already abolished.'),
        (s, n) => { const freed = abolishSlavery(s, n, false); spawnArmySafe(s, n, 'washington', 3, 'infantry', 'United States Colored Troops'); P(s, n, 25); addRel(s, n, 'GBR', 20); return `Emancipation is proclaimed${freed ? ` and ${freed}k people freed in Union territory` : ''}. The war\'s purpose is redefined.`; }),
      D('transcontinental_railroad', 'Transcontinental Railroad', 'Union Pacific and Central Pacific meet at Promontory: the continent bound by rail.',
        (s, n) => canPay(s, n, 180),
        (s, n) => { pay(s, n, 180); migrationShift(s, n, 40, 'Railroad settlement'); addModifier(s, n, 'transcontinental', 'Transcontinental Railroad', 15 * 365, { production: 0.06, growth: 0.02 }); return 'The golden spike is driven. California is a week from New York, and the plains are filling behind the rails.'; }),
      D('monroe_doctrine', 'Enforce the Monroe Doctrine', 'No new European colonies or thrones in the Americas — with a navy and army to underline it.',
        (s, n) => need(alive(s, n), 'Nation is not alive.'),
        (s, n) => { P(s, n, 20); addRel(s, n, 'MEX', 15); addRel(s, n, 'BRA', 10); addRel(s, n, 'FRA', -15); addRel(s, n, 'SPA', -15); return 'Washington declares the hemisphere closed. European cabinets price the declaration by the fleet behind it.'; }),
      immigrationDecision('Open the Golden Door'),
    ], modifier: { id: 'continental_republic', label: 'Continental republic', effects: { growth: 0.02 } } },
  QIN: { name: 'Qing China', flavor: 'The Middle Kingdom under Manchu rule: the world\'s largest economy and population, forced open by gunboats, torn by the Taiping, and racing — arsenals, steamships, translation bureaus — to recover sovereignty before partition.',
    journal: ['Opium War and Nanjing 1842', 'Taiping Heavenly Kingdom', 'Second Opium War; Beijing occupied', 'Self-Strengthening arsenals', 'Beiyang Fleet; war with Japan', 'Hundred Days: reform or coup'],
    objectives: [obj('qin_survive_taiping', 'Survive the Taiping (TPG gone by 1875)', s => alive(s, 'QIN') && year(s) >= 1875 && !alive(s, 'TPG')),
      obj('qin_hold_beijing', 'Hold Beijing and Shanghai', s => owns(s, 'QIN', 'beijing') && owns(s, 'QIN', 'shanghai')),
      obj('qin_recovery', 'Recover sovereignty (prestige 70+ by 1900)', s => ((N(s, 'QIN') || {}).prestige || 0) >= 70),
      obj('qin_modernize', 'Modernize (literacy 40+)', s => ((N(s, 'QIN') || {}).literacy || 0) >= 40)],
    decisions: [
      D('self_strengthening_decision', 'Self-Strengthening Programme', 'Arsenals, steamship lines, translation bureaus, foreign-language schools: Western technique, Chinese essence.',
        (s, n) => canPay(s, n, 150),
        (s, n) => { pay(s, n, 150); setFlag(s, 'self_strengthening'); addModifier(s, n, 'self_strengthening', 'Self-Strengthening', 15 * 365, { production: 0.05, militaryMorale: 0.04 }); return 'Jiangnan arsenal and the Fuzhou yard expand. Technique is imported; institutions are the argument.'; }),
      D('beiyang_fleet_decision', 'Build the Beiyang Fleet', 'German ironclads, trained crews, full magazines: a navy as a system.',
        (s, n) => canPay(s, n, 200),
        (s, n) => { pay(s, n, 200); setFlag(s, 'beiyang_strong'); addModifier(s, n, 'beiyang_fleet', 'Beiyang Fleet', 12 * 365, { militaryMorale: 0.05 }); return 'The ironclads drill with live shells. Asia\'s strongest fleet is real, not painted.'; }),
      D('hundred_days_decision', 'Hundred Days Reforms', 'Modern schools, abolish the eight-legged essay, railways, a budget, constitutional monarchy.',
        (s, n) => need(year(s) >= 1880, 'Requires 1880 or later.'),
        (s, n) => { T(s, n, -120); bump(N(s, n), 'literacy', 6, 0, 100); setLaw(s, n, 'governance', 'constitutional_monarchy'); setFlag(s, 'qin_reforming'); addModifier(s, n, 'hundred_days', 'Hundred Days reforms', 15 * 365, { production: 0.06, radicals: -0.03 }); return 'Reform edicts flood the empire. The conservative faction counts its guards.'; }),
      D('treaty_revision_qin', 'Demand Treaty Revision', 'Abolish extraterritoriality and fixed tariffs as strength permits.',
        (s, n) => need(((N(s, n) || {}).prestige || 0) >= 50, 'Requires prestige 50+.'),
        (s, n) => { P(s, n, 25); addRel(s, n, 'GBR', -10); addModifier(s, n, 'treaty_revision', 'Treaty revision', 12 * 365, { taxEfficiency: 0.04 }); return 'The powers concede tariff autonomy in instalments. The ledger of humiliation begins, slowly, to be settled.'; }),
    ], modifier: { id: 'middle_kingdom', label: 'Middle Kingdom', effects: { production: 0.02 } } },
  JPN: { name: 'Japan', flavor: 'Two centuries of seclusion ended by black ships; a feudal order abolished by its own samurai; the century\'s fastest modernization, aimed at treaty revision and great-power status by 1900.',
    journal: ['Perry\'s black ships 1853', 'Bakufu crisis; imperial restoration', 'Boshin War', 'Meiji reforms: han, conscription, schools', 'Satsuma Rebellion', 'Constitution, treaty revision, Korea'],
    objectives: [obj('jpn_modernize', 'Modernize (literacy 60+)', s => ((N(s, 'JPN') || {}).literacy || 0) >= 60),
      obj('jpn_great_power', 'Great power by 1900 (prestige 80+)', s => ((N(s, 'JPN') || {}).prestige || 0) >= 80),
      obj('jpn_hold_capital', 'Hold Tokyo and Kyoto', s => owns(s, 'JPN', 'tokyo') && owns(s, 'JPN', 'kyoto')),
      obj('jpn_korea_taiwan', 'Influence Korea or hold Taiwan', s => owns(s, 'JPN', 'taipei') || owns(s, 'JPN', 'seoul'))],
    decisions: [
      D('meiji_reforms_decision', 'Meiji Reforms', 'Abolish the han, conscript the nation, land tax in cash, compulsory schools: revolution from above.',
        (s, n) => canPay(s, n, 130),
        (s, n) => { pay(s, n, 130); bump(N(s, n), 'literacy', 8, 0, 100); setLaw(s, n, 'military_service', 'universal_conscription'); setFlag(s, 'meiji_modernizing'); addModifier(s, n, 'meiji_modernization', 'Meiji modernization', 20 * 365, { production: 0.07, militaryMorale: 0.05 }); return 'Prefectures, conscripts, and schoolhouses replace domains, samurai, and temple schools.'; }),
      D('iwakura_mission', 'Iwakura Mission', 'Send the oligarchs around the world to study constitutions, factories, and armies firsthand.',
        (s, n) => canPay(s, n, 60),
        (s, n) => { pay(s, n, 60); P(s, n, 15); addRel(s, n, 'GBR', 10); addRel(s, n, 'USA', 10); bump(N(s, n), 'literacy', 3, 0, 100); return 'The mission returns with notebooks full of institutions to copy and treaties still to revise.'; }),
      D('treaty_revision_jpn', 'Revise the Unequal Treaties', 'End extraterritoriality and recover tariff autonomy by demonstrating a modern legal system.',
        (s, n) => need(getFlag(s, 'meiji_modernizing') || ((N(s, n) || {}).prestige || 0) >= 60, 'Requires modernization under way or prestige 60+.'),
        (s, n) => { P(s, n, 35); addModifier(s, n, 'treaty_revision', 'Treaty revision', 15 * 365, { taxEfficiency: 0.04 }); setFlag(s, 'japan_great_power_track'); return 'Britain signs revision and the others follow. The founding goal of Meiji is achieved.'; }),
      colonialCharterDecision(),
    ], modifier: { id: 'meiji_spirit', label: 'Meiji spirit', effects: { production: 0.03 } } },
  MEX: { name: 'Mexico', flavor: 'Independence, civil war, half the territory lost to the United States, French empire, and Juárez\'s republic: sovereignty defended against neighbours and creditors alike.',
    objectives: [obj('mex_survive', 'Survive intact to 1900', s => alive(s, 'MEX') && year(s) >= 1900), obj('mex_capital', 'Hold Mexico City and Veracruz', s => owns(s, 'MEX', 'mexico_city') && owns(s, 'MEX', 'veracruz'))],
    decisions: [D('la_reforma_decision', 'Enact La Reforma', 'Church lands, civil marriage, toleration, and a liberal constitution.',
        (s, n) => need(alive(s, n), 'Nation is not alive.'),
        (s, n) => { T(s, n, 100); igShift(s, n, 'clergy', -15); addModifier(s, n, 'la_reforma', 'La Reforma', 12 * 365, { taxEfficiency: 0.05 }); return 'Corporate privilege is dismantled by law. Conservatives answer with civil war.'; }),
      abolishDecision(), modernizeDecision('Porfirian Modernization'), immigrationDecision()],
    modifier: { id: 'republican_resistance', label: 'Republican resistance', effects: { militaryMorale: 0.02 } } },
  TEX: { name: 'Texas', flavor: 'A slaveholding republic between Mexico and the United States, seeking annexation or survival.',
    objectives: [obj('tex_survive', 'Survive as a republic to 1850', s => alive(s, 'TEX') && year(s) >= 1850)],
    decisions: [D('seek_annexation', 'Seek Annexation by the United States', 'Statehood as a slave state; Mexico protests.',
        (s, n) => need(alive(s, 'USA'), 'The United States does not exist.'),
        (s, n) => { formNationSafe(s, ['TEX'], 'USA'); return 'Texas enters the Union. The republic becomes a state and a sectional argument.'; }),
      immigrationDecision('Invite Anglo Settlers')],
    modifier: null },
  BRA: { name: 'Brazil', flavor: 'A coffee empire built on enslaved labour, abolishing last in 1888 and losing its monarchy the year after; immigration and coffee make São Paulo its future.',
    objectives: [obj('bra_abolition', 'Abolish slavery by 1890', s => alive(s, 'BRA') && year(s) >= 1890 && !hasSlavery(s, 'BRA')),
      obj('bra_great', 'South American great power (prestige 60+)', s => ((N(s, 'BRA') || {}).prestige || 0) >= 60)],
    decisions: [abolishDecision('golden_law_decision'), immigrationDecision('Subsidize Coffee Immigration'),
      D('proclaim_republic_bra', 'Proclaim the Republic', 'Depose the Emperor; a federal republic of planter states.',
        (s, n) => need(year(s) >= 1870, 'Requires 1870 or later.'),
        (s, n) => { setLaw(s, n, 'governance', 'presidential_republic'); P(s, n, 15); igShift(s, n, 'military', 12); return 'The republic is proclaimed. Order and Progress goes on the flag.'; })],
    modifier: { id: 'coffee_empire', label: 'Coffee empire', effects: { production: 0.03 } } },
  ARG: { name: 'Argentina', flavor: 'To govern is to populate: pampas wheat and beef, Italian immigration, and Buenos Aires rising toward great-power wealth by 1900.',
    objectives: [obj('arg_wealth', 'Richest in South America (treasury 400+)', s => ((N(s, 'ARG') || {}).treasury || 0) >= 400),
      obj('arg_survive', 'Survive to 1900', s => alive(s, 'ARG') && year(s) >= 1900)],
    decisions: [immigrationDecision('To Govern Is to Populate'), modernizeDecision('Pampas Railways and Ports'), abolishDecision()],
    modifier: { id: 'pampas', label: 'Pampas exports', effects: { production: 0.03 } } },
  CHL: { name: 'Chile', flavor: 'A stable republic that wins the nitrate coast from Peru and Bolivia and funds the state on fertilizer and copper.',
    objectives: [obj('chl_nitrates', 'Hold Antofagasta', s => owns(s, 'CHL', 'antofagasta')), obj('chl_survive', 'Survive to 1900', s => alive(s, 'CHL') && year(s) >= 1900)],
    decisions: [claimDecision('chl_claim_atacama', 'Claim the Atacama Nitrates', ['antofagasta'], 'BOL', 'Proclaim the Chilean claim to the nitrate coast.'),
      modernizeDecision('Nitrate-Funded Modernization')],
    modifier: null },
  PER: { name: 'Peru', flavor: 'Guano wealth, caudillo politics, and the War of the Pacific: hold the nitrate coast or lose it to Chile.',
    objectives: [obj('per_coast', 'Hold Lima and the nitrate coast', s => owns(s, 'PER', 'lima')), obj('per_survive', 'Survive to 1900', s => alive(s, 'PER') && year(s) >= 1900)],
    decisions: [abolishDecision(), modernizeDecision('Guano-Funded Railways')],
    modifier: null },
  BOL: { name: 'Bolivia', flavor: 'Silver, tin, and a coastline the War of the Pacific will test; landlocked grievance or Pacific survival.',
    objectives: [obj('bol_sea', 'Keep sea access (hold Antofagasta)', s => owns(s, 'BOL', 'antofagasta')), obj('bol_survive', 'Survive to 1900', s => alive(s, 'BOL') && year(s) >= 1900)],
    decisions: [abolishDecision(), modernizeDecision('Mine Railways to the Coast')],
    modifier: null },
  PRY: { name: 'Paraguay', flavor: 'A militarized, landlocked state whose dictator\'s ambitions invite the Triple Alliance catastrophe.',
    objectives: [obj('pry_survive', 'Survive the century intact', s => alive(s, 'PRY') && year(s) >= 1900)],
    decisions: [abolishDecision(), modernizeDecision('Arsenal and River Fleet')],
    modifier: null },
  URY: { name: 'Uruguay', flavor: 'A buffer republic between Argentina and Brazil, cattle-rich and civil-war prone, modernizing early.',
    objectives: [obj('ury_survive', 'Survive to 1900', s => alive(s, 'URY') && year(s) >= 1900)],
    decisions: [abolishDecision(), immigrationDecision(), modernizeDecision('Free Public Education')],
    modifier: null },
  COL: { name: 'Colombia', flavor: 'Coffee, civil wars, and Panama: a federal republic whose isthmus the world wants.',
    objectives: [obj('col_panama', 'Hold Panama', s => owns(s, 'COL', 'panama')), obj('col_survive', 'Survive to 1900', s => alive(s, 'COL') && year(s) >= 1900)],
    decisions: [abolishDecision(), modernizeDecision('Coffee Railways')],
    modifier: null },
  VEN: { name: 'Venezuela', flavor: 'Caudillos, coffee, and boundary disputes with Britain over Guiana gold.',
    objectives: [obj('ven_survive', 'Survive to 1900', s => alive(s, 'VEN') && year(s) >= 1900)],
    decisions: [abolishDecision(), modernizeDecision('Guzmán Blanco Modernization')],
    modifier: null },
  ECU: { name: 'Ecuador', flavor: 'An Andean republic between Colombia and Peru, cocoa-exporting and church-dominated.',
    objectives: [obj('ecu_survive', 'Survive to 1900', s => alive(s, 'ECU') && year(s) >= 1900)],
    decisions: [abolishDecision(), modernizeDecision('Guayaquil-Quito Railway')],
    modifier: null },
  CAN: { name: 'Canada', flavor: 'A northern dominion federating under the Crown, buying the Northwest and building a transcontinental railway against annexation.',
    objectives: [obj('can_confederation', 'Confederation achieved (prestige 40+)', s => ((N(s, 'CAN') || {}).prestige || 0) >= 40),
      obj('can_pacific', 'Hold Vancouver', s => owns(s, 'CAN', 'vancouver'))],
    decisions: [D('confederation_decision', 'Confederate the Provinces', 'A dominion from sea to sea under the Crown.',
        (s, n) => need(year(s) >= 1860, 'Requires 1860 or later.'),
        (s, n) => { P(s, n, 25); addRel(s, n, 'GBR', 25); addModifier(s, n, 'confederation', 'Confederation', 15 * 365, { production: 0.03, growth: 0.02 }); return 'Confederation is proclaimed. The northern half of the continent chooses federation.'; }),
      immigrationDecision('Settle the Prairies'), modernizeDecision('Transcontinental Railway')],
    modifier: null },
  CSA: { name: 'Confederate States', flavor: 'A slaveholding republic born of secession, seeking European recognition through King Cotton and survival through generalship.',
    objectives: [obj('csa_independence', 'Win recognized independence', s => alive(s, 'CSA') && getFlag(s, 'csa_independent')),
      obj('csa_survive', 'Survive to 1870', s => alive(s, 'CSA') && year(s) >= 1870)],
    decisions: [D('king_cotton_diplomacy', 'King Cotton Diplomacy', 'Withhold cotton to force British and French recognition.',
        (s, n) => need(alive(s, n), 'Nation is not alive.'),
        (s, n) => { addRel(s, n, 'GBR', 15); addRel(s, n, 'FRA', 15); T(s, n, -60); P(s, n, 12); return 'Cotton is embargoed and recognition courted. Lancashire mills idle; London calculates.'; }),
      D('csa_conscription', 'Conscription and Impressment', 'Total mobilization of white manpower; enslaved labour impressed for works.',
        (s, n) => need(alive(s, n), 'Nation is not alive.'),
        (s, n) => { mobilizeSafe(s, n); spawnArmySafe(s, n, 'richmond', 3, 'infantry', 'Confederate Reserves'); RAD(s, n, 0.04); return 'Conscription fills the ranks and empties the farms. The Confederacy centralizes against its own ideology.'; }),
      D('csa_desperate_emancipation', 'Arm the Enslaved: Desperate Emancipation', 'Freedom for military service — the cornerstone sacrificed to survival.',
        (s, n) => need(hasSlavery(s, n), 'Slavery already abolished.'),
        (s, n) => { abolishSlavery(s, n, false); spawnArmySafe(s, n, 'richmond', 3, 'infantry', 'Black Confederate Regiments'); RAD(s, n, 0.08); return 'The Confederacy arms the men it seceded to keep enslaved. Whatever survives this will not be the old republic.'; })],
    modifier: { id: 'king_cotton', label: 'King Cotton', effects: { production: 0.02 } } },
  HAI: { name: 'Haiti', flavor: 'The first Black republic, paying France an indemnity for its own emancipation while seeking recognition.',
    objectives: [obj('hai_survive', 'Survive to 1900', s => alive(s, 'HAI') && year(s) >= 1900)],
    decisions: [D('repudiate_debt', 'Repudiate the Independence Debt', 'No payment for freedom already won.',
        (s, n) => need(alive(s, n), 'Nation is not alive.'),
        (s, n) => { LOY(s, n, 0.05); addRel(s, n, 'FRA', -30); P(s, n, 12); return 'The indemnity is repudiated. French banks howl; the budget belongs to Haitians.'; }),
      modernizeDecision('Coffee and Schools')],
    modifier: null },
  IND: { name: 'India', flavor: 'The subcontinent under Company then Crown rule: sepoy armies, princely states, railways, and a nationalist movement in embryo.',
    objectives: [obj('ind_delhi', 'Hold Delhi', s => owns(s, 'IND', 'delhi')), obj('ind_survive', 'Survive to 1900', s => alive(s, 'IND') && year(s) >= 1900)],
    decisions: [modernizeDecision('Railways and Irrigation'),
      D('indian_civil_service', 'Indianize the Civil Service', 'Examinations in India; Indians governing India in instalments.',
        (s, n) => need(alive(s, n), 'Nation is not alive.'),
        (s, n) => { igShift(s, n, 'intelligentsia', 15); RAD(s, n, -0.03); bump(N(s, n), 'literacy', 3, 0, 100); return 'Indian officers enter the services. Congress learns administration from inside.'; })],
    modifier: null },
  PRI: { name: 'Princely India', flavor: 'The princely states under British paramountcy: thrones preserved, sovereignty supervised.',
    objectives: [obj('pri_survive', 'Preserve the thrones to 1900', s => alive(s, 'PRI') && year(s) >= 1900)],
    decisions: [modernizeDecision('Princely Modernization'), abolishDecision()],
    modifier: null },
  SIA: { name: 'Siam', flavor: 'The only Southeast Asian state never colonized: modernization and buffer diplomacy between Britain and France.',
    objectives: [obj('sia_independence', 'Remain independent to 1900', s => alive(s, 'SIA') && year(s) >= 1900),
      obj('sia_bangkok', 'Hold Bangkok', s => owns(s, 'SIA', 'bangkok'))],
    decisions: [abolishDecision(), modernizeDecision('Rama V Reforms')],
    modifier: null },
  IRN: { name: 'Persia', flavor: 'A Qajar empire between Russian and British spheres, selling concessions and learning mass politics from the tobacco boycott.',
    objectives: [obj('irn_survive', 'Avoid partition to 1900', s => alive(s, 'IRN') && year(s) >= 1900),
      obj('irn_tehran', 'Hold Tehran', s => owns(s, 'IRN', 'tehran'))],
    decisions: [modernizeDecision('Amir Kabir Reforms'),
      D('cancel_concessions', 'Cancel Foreign Concessions', 'Tobacco, customs, and railways reclaimed from foreign companies.',
        (s, n) => need(alive(s, n), 'Nation is not alive.'),
        (s, n) => { T(s, n, -60); RAD(s, n, -0.04); addRel(s, n, 'GBR', -12); addRel(s, n, 'RUS', -12); return 'Concessions are cancelled under popular pressure. The treasury suffers; sovereignty recovers.'; })],
    modifier: null },
  AFG: { name: 'Afghanistan', flavor: 'The buffer between British India and Russian Central Asia: invaded twice, digested never.',
    objectives: [obj('afg_survive', 'Remain independent to 1900', s => alive(s, 'AFG') && year(s) >= 1900),
      obj('afg_kabul', 'Hold Kabul', s => owns(s, 'AFG', 'kabul'))],
    decisions: [modernizeDecision('Centralize the Amirate'),
      D('buffer_subsidies', 'Accept Buffer Subsidies', 'British money for a strong Amir and a quiet frontier.',
        (s, n) => need(alive(s, 'GBR'), 'Britain does not exist.'),
        (s, n) => { T(s, n, 80); addRel(s, n, 'GBR', 15); return 'Subsidies flow and the passes stay closed. Buffer status pays.'; })],
    modifier: null },
  KOR: { name: 'Korea', flavor: 'The Hermit Kingdom pried open, courted by China, Japan, and Russia, reforming against the clock.',
    objectives: [obj('kor_independence', 'Remain independent to 1900', s => alive(s, 'KOR') && year(s) >= 1900),
      obj('kor_seoul', 'Hold Seoul', s => owns(s, 'KOR', 'seoul'))],
    decisions: [modernizeDecision('Gabo Reforms'), abolishDecision()],
    modifier: null },
  VIE: { name: 'Vietnam', flavor: 'A Confucian kingdom facing French conquest in instalments: Cochinchina, protectorates, resistance.',
    objectives: [obj('vie_survive', 'Survive to 1900', s => alive(s, 'VIE') && year(s) >= 1900)],
    decisions: [modernizeDecision('Mandarin Reform Programme')],
    modifier: null },
  BUR: { name: 'Burma', flavor: 'A Buddhist kingdom annexed by Britain in instalments for rice, teak, and the road to China.',
    objectives: [obj('bur_survive', 'Survive to 1900', s => alive(s, 'BUR') && year(s) >= 1900)],
    decisions: [modernizeDecision('Mindon Reforms'), abolishDecision()],
    modifier: null },
  ETH: { name: 'Ethiopia', flavor: 'An ancient Christian empire reunifying and arming with coffee revenues; Adwa will prove African sovereignty can win.',
    objectives: [obj('eth_adwa', 'Defeat invasion; remain independent to 1900', s => alive(s, 'ETH') && year(s) >= 1900),
      obj('eth_capital', 'Hold Addis Ababa', s => owns(s, 'ETH', 'addis_ababa'))],
    decisions: [D('arms_imports_eth', 'Import Modern Arms', 'Rifles and artillery for coffee and ivory, from France and Russia.',
        (s, n) => canPay(s, n, 80),
        (s, n) => { pay(s, n, 80); setFlag(s, 'ethiopia_armed'); spawnArmySafe(s, n, 'addis_ababa', 4, 'infantry', 'Imperial Army'); addModifier(s, n, 'ethiopian_modernization', 'Ethiopian modernization', 15 * 365, { militaryMorale: 0.06 }); return 'Caravans bring rifles to the highlands. Ethiopia arms for the colonial test.'; }),
      modernizeDecision('Centralize the Empire'), abolishDecision()],
    modifier: { id: 'highland_empire', label: 'Highland empire', effects: { militaryMorale: 0.03 } } },
  ZUL: { name: 'Zululand', flavor: 'Shaka\'s military kingdom: the impi system, cattle wealth, and a British confederation scheme closing in.',
    objectives: [obj('zul_survive', 'Survive to 1900', s => alive(s, 'ZUL') && year(s) >= 1900)],
    decisions: [D('impi_system', 'Maintain the Impi System', 'Age regiments, national service, and the king\'s army as the state itself.',
        (s, n) => need(alive(s, n), 'Nation is not alive.'),
        (s, n) => { spawnArmySafe(s, n, 'zululand', 5, 'irregular', 'Zulu Impi'); addModifier(s, n, 'impi_system', 'Impi system', 15 * 365, { militaryMorale: 0.06 }); return 'The regiments muster by age-grade. Zululand is an army with a country attached.'; }),
      D('arms_trade_zul', 'Buy Rifles from Traders', 'Modern firearms for cattle and ivory.',
        (s, n) => canPay(s, n, 50),
        (s, n) => { pay(s, n, 50); addModifier(s, n, 'zulu_rifles', 'Imported rifles', 10 * 365, { militaryMorale: 0.04 }); return 'Rifles reach the kraals. The impi adds firepower to shock.'; })],
    modifier: null },
  TRV: { name: 'Transvaal', flavor: 'A Boer republic transformed by gold: uitlanders, Kruger\'s statecraft, and imperial pressure toward war.',
    objectives: [obj('trv_survive', 'Survive to 1900', s => alive(s, 'TRV') && year(s) >= 1900),
      obj('trv_gold', 'Hold the Witwatersrand (Johannesburg)', s => owns(s, 'TRV', 'johannesburg'))],
    decisions: [D('commando_system', 'Commando System', 'Every burgher a mounted rifleman: the republic as militia.',
        (s, n) => need(alive(s, n), 'Nation is not alive.'),
        (s, n) => { spawnArmySafe(s, n, 'pretoria', 4, 'cavalry', 'Boer Commandos'); addModifier(s, n, 'commando_system', 'Commando system', 15 * 365, { militaryMorale: 0.05 }); return 'Commandos muster with Mausers and bandoliers. The veldt itself is a fortress.'; }),
      D('uitlander_franchise', 'Uitlander Franchise Reform', 'Votes for the goldfields\' newcomers; defuse imperial pressure.',
        (s, n) => need(alive(s, n), 'Nation is not alive.'),
        (s, n) => { RAD(s, n, -0.03); addRel(s, n, 'GBR', 15); return 'Uitlanders gain the vote and London loses its grievance. Kruger\'s republic survives by reforming.'; })],
    modifier: null },
  MOR: { name: 'Morocco', flavor: 'An unconquered sultanate balancing France, Spain, Britain, and Germany while loans erode its sovereignty.',
    objectives: [obj('mor_independence', 'Remain independent to 1900', s => alive(s, 'MOR') && year(s) >= 1900)],
    decisions: [modernizeDecision('Reform the Makhzen')],
    modifier: null },
  SOK: { name: 'Sokoto Caliphate', flavor: 'West Africa\'s largest state: a federation of emirates facing British and French columns.',
    objectives: [obj('sok_survive', 'Survive to 1900', s => alive(s, 'SOK') && year(s) >= 1900)],
    decisions: [modernizeDecision('Emirate Administration')],
    modifier: null },
  LBR: { name: 'Liberia', flavor: 'A republic of freed American slaves surviving the Scramble by buffer diplomacy.',
    objectives: [obj('lbr_survive', 'Survive to 1900', s => alive(s, 'LBR') && year(s) >= 1900)],
    decisions: [modernizeDecision('Coffee and Schools'), immigrationDecision('Invite Diaspora Settlers')],
    modifier: null },
  MAD: { name: 'Madagascar', flavor: 'The Merina kingdom modernizing under French claim: schools, abolition, and an expedition coming.',
    objectives: [obj('mad_survive', 'Survive to 1900', s => alive(s, 'MAD') && year(s) >= 1900)],
    decisions: [abolishDecision(), modernizeDecision('Merina Modernization')],
    modifier: null },
  MAH: { name: 'Mahdist Sudan', flavor: 'A theocratic state born of revolt against Egyptian taxation, holding Khartoum against the British Empire.',
    objectives: [obj('mah_survive', 'Survive to 1900', s => alive(s, 'MAH') && year(s) >= 1900),
      obj('mah_khartoum', 'Hold Khartoum', s => owns(s, 'MAH', 'khartoum'))],
    decisions: [D('ansar_mobilization', 'Mobilize the Ansar', 'The Mahdi\'s armies: faith, numbers, and captured rifles.',
        (s, n) => need(alive(s, n), 'Nation is not alive.'),
        (s, n) => { spawnArmySafe(s, n, 'khartoum', 5, 'irregular', 'Ansar Army'); addModifier(s, n, 'ansar', 'Ansar mobilization', 10 * 365, { militaryMorale: 0.05 }); return 'The Ansar muster at Omdurman. Faith and numbers face Maxim guns.'; }),
      modernizeDecision('Treasury and Arsenals')],
    modifier: null },
  TPG: { name: 'Taiping Heavenly Kingdom', flavor: 'Hong Xiuquan\'s theocratic revolution: land equality, unbound women, no opium — and a war that kills tens of millions.',
    objectives: [obj('tpg_nanjing', 'Hold the Heavenly Capital (Nanjing)', s => owns(s, 'TPG', 'nanjing')),
      obj('tpg_survive', 'Survive to 1870', s => alive(s, 'TPG') && year(s) >= 1870)],
    decisions: [D('land_equalization', 'Land Equalization', 'All land to the Heavenly Father, allotted by mouths to feed.',
        (s, n) => need(alive(s, n), 'Nation is not alive.'),
        (s, n) => { RAD(s, n, -0.05); igShift(s, n, 'rural_folk', 18, 0.04); igShift(s, n, 'landowners', -20); return 'Land is allotted by household size. Peasants flock to the Kingdom; landlords flee to the Qing.'; }),
      D('heavenly_reforms', 'Heavenly Reforms', 'Ban opium and footbinding; women in office and in arms.',
        (s, n) => need(alive(s, n), 'Nation is not alive.'),
        (s, n) => { LOY(s, n, 0.04); igShift(s, n, 'intelligentsia', 8); addModifier(s, n, 'heavenly_reforms', 'Heavenly reforms', 10 * 365, { radicals: -0.02 }); return 'The Kingdom reforms family and custom by decree. Missionaries are baffled; recruits are not.'; })],
    modifier: null },
  UNC: { name: 'Unrecognized State', flavor: 'A decentralized or unrecognized polity facing the century of empires: modernize, balance, or be partitioned.',
    objectives: [obj('unc_survive', 'Survive to 1900', s => alive(s, 'UNC') && year(s) >= 1900)],
    decisions: [modernizeDecision(),
      D('seek_recognition', 'Seek Great-Power Recognition', 'Treaties, legations, and a flag other flags salute.',
        (s, n) => need(alive(s, n), 'Nation is not alive.'),
        (s, n) => { P(s, n, 20); addRel(s, n, 'GBR', 10); addRel(s, n, 'FRA', 10); return 'Recognition is extended in instalments. The state exists now in other states\' filing cabinets.'; })],
    modifier: null },
  EGY: { name: 'Egypt', flavor: 'Muhammad Ali\'s modernizing state, Suez Canal hinge of world trade, debtors\' colony in the making: sovereignty against bondholders and fleets.',
    journal: ['Muhammad Ali\'s reforms', 'Suez concession and construction', 'Canal opens 1869', 'Debt and Dual Control', 'Urabi revolt; British occupation', 'Mahdist Sudan lost and reconquered'],
    objectives: [obj('egy_suez', 'Open and hold the Suez Canal', s => !!s.suezOpen && owns(s, 'EGY', 'cairo')),
      obj('egy_independence', 'Remain independent to 1900', s => alive(s, 'EGY') && year(s) >= 1900 && !getFlag(s, 'egypt_occupied')),
      obj('egy_sudan', 'Hold Khartoum', s => owns(s, 'EGY', 'khartoum'))],
    decisions: [D('suez_concession_decision', 'Grant the Suez Concession', 'A canal through the isthmus: French capital, Egyptian labour, world trade rerouted.',
        (s, n) => need(!getFlag(s, 'suez_concession'), 'Concession already granted.'),
        (s, n) => { setFlag(s, 'suez_concession'); P(s, n, 15); addRel(s, n, 'FRA', 20); return 'The concession is signed. Surveyors fan out across the isthmus.'; }),
      D('cotton_modernization', 'Cotton and Arsenals', 'Long-staple cotton exports fund schools, foundries, and a conscript army.',
        (s, n) => canPay(s, n, 90),
        (s, n) => { pay(s, n, 90); addModifier(s, n, 'egypt_modernization', 'Egyptian modernization', 15 * 365, { production: 0.05, militaryMorale: 0.03 }); return 'Alexandria\'s wharves pay for foundries. Egypt modernizes on cotton.'; }),
      abolishDecision(), modernizeDecision('Tanzimat-Style Reforms')],
    modifier: { id: 'nile_state', label: 'Nile state', effects: { production: 0.03 } } },
});
// Colonial charter for the European empires (Scramble share by 1900).
for (const id of ['GBR', 'FRA', 'GER', 'ITA', 'SPA', 'POR', 'BEL'])
  if (NATION_FLAVOR[id] && !NATION_FLAVOR[id].decisions.some(d => d.id === 'colonial_charter'))
    NATION_FLAVOR[id].decisions.push(colonialCharterDecision());
// Generic-but-sensible flavor for every other theatre nation.
for (const id of ['POR', 'NLD', 'BEL', 'SWE', 'DEN', 'SWI', 'SIC', 'PAP', 'GRE', 'SRB', 'MNE', 'EGY', 'BUL']) {
  if (!NATION_FLAVOR[id]) NATION_FLAVOR[id] = {
    name: id, flavor: 'A theatre nation with full systems and generic events; its story is written by play rather than by a bespoke chain.',
    objectives: [obj(id.toLowerCase() + '_survive', 'Survive and prosper (prestige 60+)', s => alive(s, id) && ((N(s, id) || {}).prestige || 0) >= 60)],
    decisions: [], modifier: null };
}
for (const id of ['POR', 'BEL'])
  if (NATION_FLAVOR[id] && !NATION_FLAVOR[id].decisions.some(d => d.id === 'colonial_charter'))
    NATION_FLAVOR[id].decisions.push(colonialCharterDecision());
// Balkan expansion decisions (Ottoman collapse support).
if (NATION_FLAVOR.SRB) NATION_FLAVOR.SRB.decisions.push(
  claimDecision('srb_claim_bosnia', 'Claim Bosnia and the Sanjak', ['sarajevo', 'banja_luka', 'novi_pazar'], 'AUS',
    'Proclaim the Serbian claim to Bosnia-Herzegovina, occupied by Austria-Hungary since 1878.'),
  claimDecision('srb_claim_macedonia', 'Claim Macedonia and Kosovo', ['skopje', 'pristina'], 'OTT',
    'Proclaim the claim to Old Serbia and Macedonia, still Ottoman.'));
if (NATION_FLAVOR.GRE) NATION_FLAVOR.GRE.decisions.push(
  claimDecision('gre_claim_thessaly_macedonia', 'Claim Thessaly and Macedonia', ['salonica', 'ioannina', 'larissa'], 'OTT',
    'The Megali Idea in territorial form: Thessaly, Epirus, and Macedonia.'));
if (NATION_FLAVOR.MNE) NATION_FLAVOR.MNE.decisions.push(
  claimDecision('mne_claim_coast', 'Claim Herzegovina', ['sarajevo'], 'OTT',
    'Montenegro\'s programme: the Herzegovinian hinterland and a road to the sea.'));

// ---- Decision legibility metadata (round 4) ----
// Every decision carries: category, cost in £k (0 = free, negative = gain),
// plain-language effects, and whether it needs a confirmation step.
// Requirements checklists are built in decisionRequirements() below.
const DM = (cat, cost, fx, confirm = false) => ({ cat, cost, fx, confirm });
export const DECISION_META = {
  unify_principalities: DM('Nationhood', 120, ['Wallachia + Moldavia merge into Romania (capital București)', 'Armies, fleets, treasury and pops combine', 'Still an Ottoman tributary until independence', 'Prestige +15, loyalists +5%', 'Relations: France +15, Ottomans −25, Austria −15, Russia −10'], true),
  declare_independence: DM('Nationhood', null, ['Ends Ottoman suzerainty and tribute', 'Prestige +20, loyalists +4%', 'Risk: the Porte may answer with an ultimatum (diplomatic play) or war'], true),
  secularize_monasteries: DM('Reform', -180, ['Treasury +£180k', 'Tax efficiency +7% for 10 years', 'Prestige +12', 'Clergy approval −15'], true),
  build_danube_ports: DM('Economy', 80, ['Production +6%, tax efficiency +4% for 10 years']),
  invite_german_colonists: DM('Society', 40, ['Production +3%, pop growth +2% for 12 years', 'Relations with Germany/Prussia +10, Austria +5']),
  invite_foreign_prince: DM('Nationhood', 0, ['Prestige +25, loyalists +4%', 'Relations: Prussia +25, Germany +15', 'Radicals −2%, army morale +3% for 15 years'], true),
  wal_abolish_boyar_privilege: DM('Reform', 0, ['Tax efficiency +6% for 10 years', 'Radicals −4%', 'Landowner approval −18'], true),
  claim_transylvania: DM('Nationhood', 0, ['Prestige +10, influence +6', 'Army morale +3%, radicals −2% for 10 years', 'Risk: Austria may answer with an ultimatum'], true),
  claim_bessarabia: DM('Nationhood', 0, ['Prestige +10, influence +6', 'Army morale +3%, radicals −2% for 10 years', 'Risk: Russia may answer with an ultimatum'], true),
  claim_bukovina: DM('Nationhood', 0, ['Prestige +10, influence +6', 'Army morale +3%, radicals −2% for 10 years', 'Risk: Austria may answer with an ultimatum'], true),
  oil_concessions: DM('Economy', -220, ['Treasury +£220k', 'Production +7% for 12 years'], true),
  fortify_carpathian_passes: DM('Military', 100, ['+1 fort level in owned pass provinces', 'Army morale +4% for 15 years']),
  generic_national_bank: DM('Economy', 100, ['Tax efficiency +4%, production +2% for 15 years']),
  generic_military_reform: DM('Military', 90, ['Army morale +6% for 10 years']),
  generic_encourage_immigration: DM('Society', 30, ['Pop growth +3%, production +2% for 10 years']),
  generic_railway_programme: DM('Economy', 140, ['Production +5%, army morale +2% for 12 years'], true),
  repeal_corn_laws: DM('Economy', 0, ['Production +5% for 15 years', 'Radicals −5%', 'Landowner approval −15, industrialists +12'], true),
  colonial_investment: DM('Empire', 200, ['Prestige +25', 'Production +4% for 12 years'], true),
  reform_act: DM('Reform', 0, ['Radicals −6%', 'Trade-union approval +10', 'Prestige +10'], true),
  colonial_charter: DM('Empire', 80, ['Prestige +18, influence +5', 'Claims one uncolonized African province if any remain', 'Production +3% for 12 years'], true),
  second_empire_path: DM('Nationhood', 0, ['Prestige +25', 'Production +5% for 10 years', 'Radicals +2%'], true),
  third_republic_path: DM('Nationhood', 0, ['Radicals −4%', 'Intelligentsia approval +10'], true),
  laicite: DM('Society', 80, ['Literacy +5', 'Clergy approval −12']),
  french_colonial_empire: DM('Empire', 150, ['Prestige +30, influence +6', 'Production +3% for 12 years'], true),
  zollverein: DM('Economy', 60, ['Production +5%, tax efficiency +3% for 12 years']),
  north_german_confederation: DM('Nationhood', 0, ['Prestige +30', 'Army morale +4%, production +3% for 10 years'], true),
  proclaim_german_empire: DM('Nationhood', 0, ['German states merge into the German Empire', 'Prestige +60'], true),
  kulturkampf: DM('Society', 0, ['Clergy approval −15', 'Radicals +3%'], true),
  naval_programme: DM('Military', 250, ['Prestige +30', 'Relations with Britain −35', 'Army/navy morale +3% for 10 years'], true),
  weltpolitik: DM('Empire', 120, ['Prestige +20, influence +6', 'Relations with Britain and France −15'], true),
  ausgleich_decision: DM('Nationhood', 0, ['Radicals −3%', 'Prestige +15', 'Tax efficiency +3% for 15 years'], true),
  magyarization: DM('Society', 0, ['Radicals +5%', 'Relations with Romania −20'], true),
  federalize_monarchy: DM('Reform', 0, ['Radicals −6%', 'Prestige +15'], true),
  industrialize_bohemia: DM('Economy', 120, ['Production +5% for 12 years'], true),
  abolish_serfdom: DM('Reform', 180, ['Serfs emancipated', 'Production +4% for 15 years', 'Radicals −4%', 'Landowner approval −15, rural folk +15'], true),
  zemstvo_reform: DM('Reform', 70, ['Radicals −3%', 'Literacy +3']),
  trans_siberian: DM('Economy', 300, ['Prestige +30', 'Production +4%, army morale +2% for 15 years'], true),
  russify_bessarabia: DM('Society', 0, ['Radicals +2%', 'Relations with Romania/Moldavia −15'], true),
  tanzimat_decision: DM('Reform', 80, ['Prestige +15', 'Tax efficiency +6%, army morale +3% for 12 years']),
  hatt_i_humayun: DM('Reform', 0, ['Radicals −3%', 'Relations: Britain +15, France +10'], true),
  renegotiate_capitulations: DM('Diplomacy', 0, ['Prestige +15', 'Tax efficiency +4% for 10 years', 'Relations with Britain/France −10'], true),
  ottomanism: DM('Society', 50, ['Radicals −4%']),
  risorgimento: DM('Nationhood', 0, ['Piedmont + the south merge into Italy', 'Prestige +50'], true),
  cavour_diplomacy: DM('Diplomacy', 60, ['Relations: France +25, Britain +15', 'Prestige +20']),
  claim_rome: DM('Nationhood', 0, ['Absorbs the Papal States; Rome becomes capital', 'Prestige +35', 'Clergy approval −12'], true),
  trasformismo: DM('Reform', 0, ['Radicals −3%'], true),
  italian_colonialism: DM('Empire', 120, ['Prestige +20, influence +6', 'Relations with Ottomans −15'], true),
  liberal_constitution: DM('Reform', 0, ['Radicals −4%', 'Prestige +10'], true),
  morocco_venture: DM('Empire', 90, ['Prestige +12', 'Relations with France −10']),
  abolish_slavery: DM('Society', null, ['Slavery abolished (compensated: treasury pays)', 'Prestige +18', 'Planter anger; freedpeople gain liberty'], true),
  golden_law_decision: DM('Society', null, ['Slavery abolished (compensated: treasury pays)', 'Prestige +18'], true),
  promote_immigration: DM('Society', 50, ['Immigration surge', 'Pop growth +3%, production +3% for 12 years']),
  modernize_state: DM('Reform', 100, ['Literacy +4', 'Production +5%, army morale +3%, tax efficiency +3% for 15 years'], true),
  manifest_destiny_decision: DM('Nationhood', 0, ['Prestige +20, influence +5', 'Westward migration surge'], true),
  homestead_act_decision: DM('Society', 0, ['Immigration surge', 'Radicals −3%', 'Pop growth +3%, production +3% for 15 years'], true),
  emancipation_proclamation_decision: DM('Society', 0, ['Slavery abolished without compensation', 'Raises 3 infantry brigades (USCT)', 'Prestige +25, relations with Britain +20'], true),
  transcontinental_railroad: DM('Economy', 180, ['Production +6%, pop growth +2% for 15 years', 'Settlement surge'], true),
  monroe_doctrine: DM('Diplomacy', 0, ['Prestige +20', 'Relations: Mexico +15, Brazil +10, France/Spain −15'], true),
  self_strengthening_decision: DM('Reform', 150, ['Production +5%, army morale +4% for 15 years'], true),
  beiyang_fleet_decision: DM('Military', 200, ['Army/navy morale +5% for 12 years', 'A stronger Beiyang fleet in a war with Japan'], true),
  hundred_days_decision: DM('Reform', 120, ['Literacy +6', 'Constitutional monarchy', 'Production +6%, radicals −3% for 15 years'], true),
  treaty_revision_qin: DM('Diplomacy', 0, ['Prestige +25', 'Tax efficiency +4% for 12 years', 'Relations with Britain −10'], true),
  meiji_reforms_decision: DM('Reform', 130, ['Literacy +8', 'Universal conscription', 'Production +7%, army morale +5% for 20 years'], true),
  iwakura_mission: DM('Diplomacy', 60, ['Prestige +15', 'Literacy +3', 'Relations with Britain/USA +10']),
  treaty_revision_jpn: DM('Diplomacy', 0, ['Prestige +35', 'Tax efficiency +4% for 15 years'], true),
  la_reforma_decision: DM('Reform', -100, ['Treasury +£100k (church lands)', 'Tax efficiency +5% for 12 years', 'Clergy approval −15'], true),
  seek_annexation: DM('Nationhood', 0, ['Texas joins the United States; you will play on as the USA'], true),
  proclaim_republic_bra: DM('Nationhood', 0, ['Presidential republic', 'Prestige +15'], true),
  confederation_decision: DM('Nationhood', 0, ['Prestige +25', 'Relations with Britain +25', 'Production +3%, pop growth +2% for 15 years'], true),
  king_cotton_diplomacy: DM('Diplomacy', 60, ['Relations with Britain/France +15', 'Prestige +12']),
  csa_conscription: DM('Military', 0, ['Mobilizes reserves', 'Raises 3 infantry brigades', 'Radicals +4%'], true),
  csa_desperate_emancipation: DM('Society', 0, ['Slavery abolished', 'Raises 3 infantry brigades', 'Radicals +8%'], true),
  repudiate_debt: DM('Economy', 0, ['Loyalists +5%', 'Prestige +12', 'Relations with France −30'], true),
  indian_civil_service: DM('Reform', 0, ['Intelligentsia approval +15', 'Radicals −3%', 'Literacy +3']),
  cancel_concessions: DM('Diplomacy', 60, ['Radicals −4%', 'Relations with Britain/Russia −12']),
  buffer_subsidies: DM('Diplomacy', -80, ['Treasury +£80k', 'Relations with Britain +15']),
  arms_imports_eth: DM('Military', 80, ['Raises 4 infantry brigades', 'Army morale +6% for 15 years']),
  impi_system: DM('Military', 0, ['Raises 5 irregular brigades', 'Army morale +6% for 15 years'], true),
  arms_trade_zul: DM('Military', 50, ['Army morale +4% for 10 years']),
  commando_system: DM('Military', 0, ['Raises 4 cavalry brigades', 'Army morale +5% for 15 years'], true),
  uitlander_franchise: DM('Reform', 0, ['Radicals −3%', 'Relations with Britain +15']),
  ansar_mobilization: DM('Military', 0, ['Raises 5 irregular brigades', 'Army morale +5% for 10 years'], true),
  land_equalization: DM('Society', 0, ['Radicals −5%', 'Rural folk approval +18, landowners −20'], true),
  heavenly_reforms: DM('Society', 0, ['Loyalists +4%', 'Radicals −2% for 10 years']),
  seek_recognition: DM('Diplomacy', 0, ['Prestige +20', 'Relations with Britain/France +10'], true),
  suez_concession_decision: DM('Economy', 0, ['Prestige +15', 'Relations with France +20', 'Starts the Suez Canal project'], true),
  cotton_modernization: DM('Economy', 90, ['Production +5%, army morale +3% for 15 years']),
};
const CLAIM_META = DM('Nationhood', 0, ['Prestige +10, influence +6', 'Army morale +3%, radicals −2% for 10 years', 'Risk: the holder may answer with an ultimatum'], true);
export function decisionMeta(d) {
  if (DECISION_META[d.id]) return DECISION_META[d.id];
  if (d.id.startsWith('claim_') || d.id.includes('_claim_')) return CLAIM_META;
  return DM('Reform', null, ['See description']);
}
const reqItem = (label, met, detail = '') => ({ label, met: !!met, detail });
// The Romania flagship journey, as a checklist the player can act on.
export function unifyReadiness(state) {
  const s = state;
  const wal = N(s, 'WAL'); const mol = N(s, 'MOL');
  const prestigeSum = (wal?.prestige || 0) + (mol?.prestige || 0);
  const relWM = rel(s, 'WAL', 'MOL');
  const laws = (alive(s, 'ROM') ? N(s, 'ROM') : (s.player === 'MOL' ? mol : wal))?.laws || {};
  const reforms = [
    ['free_labor', 'workers_protections'].includes(laws.labor),
    ['public_schools', 'compulsory_education'].includes(laws.education),
    laws.governance && laws.governance !== 'absolute_monarchy',
    ['tolerated_minorities', 'separation_church_state'].includes(laws.religion_citizenship),
  ].filter(Boolean).length;
  const treasury = (s.player === 'MOL' ? mol : wal)?.treasury || 0;
  const ott = N(s, 'OTT');
  const ottWeak = !alive(s, 'OTT') || (ott?.warExhaustion || 0) > 0.2
    || (s.wars || []).some(w => [...(w.attackers || []), ...(w.defenders || [])].includes('OTT')
      && [...(w.attackers || []), ...(w.defenders || [])].some(id => GP.includes(id) && id !== 'OTT'));
  const era = year(s) >= 1856;
  const items = [
    reqItem('Both principalities exist', alive(s, 'WAL') && alive(s, 'MOL') && !alive(s, 'ROM'),
      alive(s, 'ROM') ? 'Romania already formed' : 'Wallachia and Moldavia must both survive'),
    reqItem('The Paris Convention window (1856+) or exceptional effort', era || (year(s) >= 1850 && prestigeSum >= 105 && relWM >= 45 && rel(s, s.player || 'WAL', 'FRA') >= 35 && reforms >= 3 && ottWeak),
      era ? `It is ${year(s)} — the Crimean settlement lets the assemblies act`
        : `It is ${year(s)}. Before 1856 union needs prestige 105+, relations 45+, a French patron, 3 reforms and a distracted Porte`),
    reqItem('Relations between the principalities', relWM >= -10 || prestigeSum >= 60,
      `Wallachia–Moldavia relations ${Math.round(relWM)} (need −10 or better, or combined prestige 60+; now ${Math.round(prestigeSum)}). Diplomatic focus on the other principality raises this +2/month`),
    reqItem('A post-1848 reform at home', reforms >= 1 || year(s) >= 1862,
      `${reforms} qualifying reform(s) enacted (free labour, public schools, constitutional government, tolerated minorities); one needed before 1862`),
    reqItem('Treasury to merge two administrations', treasury >= 120,
      `£${Math.round(treasury)}k / £120k needed`),
  ];
  const met = items.filter(i => i.met).length;
  return { items, pct: Math.round(100 * met / items.length), ready: met === items.length,
    next: items.find(i => !i.met) || null, relWM, prestigeSum, reforms };
}
export function decisionRequirements(state, nation, d, verdict) {
  const s = state; const meta = decisionMeta(d);
  if (d.id === 'unify_principalities') return unifyReadiness(s).items;
  const items = [];
  if (d.id === 'declare_independence') {
    const self = N(s, nation);
    items.push(reqItem('Still an Ottoman tributary', !!self?.suzerain, self?.suzerain ? `Suzerain: ${self.suzerain}` : 'Already independent'));
    items.push(reqItem('Year 1860 or later', year(s) >= 1860, `It is ${year(s)}`));
    const ottDistracted = (s.wars || []).some(w => [...(w.attackers || []), ...(w.defenders || [])].includes('OTT'));
    items.push(reqItem('Standing to proclaim it', (self?.prestige || 0) >= 45 || year(s) >= 1876 || ottDistracted,
      `Prestige ${Math.round(self?.prestige || 0)} / 45, or wait for the 1876 Eastern Crisis, or a distracted Porte${ottDistracted ? ' (the Porte is at war now)' : ''}`));
    const cost = independenceCost(s, nation);
    items.push(reqItem('War chest and recognition diplomacy', (self?.treasury || 0) >= cost,
      `£${Math.round(self?.treasury || 0)}k / £${cost}k (scales with Ottoman strength and hostility)`));
    return items;
  }
  if (d.id === 'invite_foreign_prince') {
    items.push(reqItem('Year 1862 or later', year(s) >= 1862, `It is ${year(s)}`));
    items.push(reqItem('A state worth a prince', alive(s, 'ROM') || (N(s, nation)?.prestige || 0) >= 50,
      alive(s, 'ROM') ? 'Romania exists' : `Prestige ${Math.round(N(s, nation)?.prestige || 0)} / 50, or unify first`));
    return items;
  }
  if (typeof meta.cost === 'number' && meta.cost > 0) {
    const t = N(s, nation)?.treasury || 0;
    items.push(reqItem('Treasury', t >= meta.cost, `£${Math.round(t)}k / £${meta.cost}k needed`));
  }
  if (!verdict.ok && verdict.reason) items.push(reqItem(verdict.reason.replace(/\.$/, ''), false, ''));
  if (!items.length) items.push(reqItem('All requirements met', true, ''));
  else if (verdict.ok && items.every(i => i.met)) items.push(reqItem('All other requirements met', true, ''));
  return items;
}

export function availableDecisions(state, nation) {
  if (!state || !alive(state, nation)) return [];
  const flavor = NATION_FLAVOR[nation];
  const list = [...((flavor && flavor.decisions) || []), ...GENERIC_DECISIONS];
  const taken = (N(state, nation).decisionsTaken) || [];
  return list.map(d => {
    let verdict = { ok: true, reason: '' };
    try { const v = d.canTake(state, nation);
      verdict = v === true ? { ok: true, reason: '' } : v === false ? { ok: false, reason: 'Conditions not met.' }
        : typeof v === 'string' ? { ok: false, reason: v } : { ok: !!v.ok, reason: v.reason || '' };
    } catch (err) { verdict = { ok: false, reason: 'Conditions could not be evaluated.' }; }
    // A failed independence proclamation (backed down, suzerainty
    // restored) can be attempted again once the state is ready.
    const isTaken = taken.includes(d.id)
      && !(d.id === 'declare_independence' && N(state, nation)?.suzerain);
    const ok = verdict.ok && !isTaken;
    const meta = decisionMeta(d);
    let requirements = [];
    try { requirements = decisionRequirements(state, nation, d, { ok, reason: isTaken ? 'Already taken.' : verdict.reason }); } catch { requirements = []; }
    return { ...d, ok, reason: isTaken ? 'Already taken.' : verdict.reason, taken: isTaken,
      category: meta.cat, cost: meta.cost, effects: meta.fx, confirm: meta.confirm,
      requirements, readiness: d.id === 'unify_principalities' ? unifyReadiness(state) : null };
  });
}
// Structured result so the UI can never toast success for a refusal
// (round 4: the old string return + generic success toast is exactly
// what Ian hit). takeDecision() keeps the string contract for tests/AI.
export function takeDecisionResult(state, nation, id) {
  if (!ensureState(state) || !alive(state, nation)) return { ok: false, msg: 'Nation is not alive.', id };
  const d = availableDecisions(state, nation).find(x => x.id === id);
  if (!d) return { ok: false, msg: 'Unknown decision.', id };
  if (!d.ok) return { ok: false, msg: d.reason || 'Conditions not met.', id, label: d.label,
    requirements: d.requirements };
  const playerBefore = state.player;
  const treasuryBefore = N(state, nation)?.treasury || 0;
  let result = '';
  try { result = d.take(state, nation) || d.label; }
  catch (err) { return { ok: false, msg: 'Decision could not be applied.', id, label: d.label }; }
  const marks = new Set([nation]);
  if (state.player && state.player !== nation && alive(state, state.player)) marks.add(state.player);
  for (const id2 of marks) {
    const n = N(state, id2);
    if (!n) continue;
    n.decisionsTaken = Array.isArray(n.decisionsTaken) ? n.decisionsTaken : [];
    if (!n.decisionsTaken.includes(id)) n.decisionsTaken.push(id);
  }
  state.eventLog.push({ day: state.day || 0, date: state.date ? { ...state.date } : null,
    title: d.label, text: result, nation, eventId: 'decision:' + id });
  notifySafe(state, `${d.label}: ${result}`, 'decision');
  return { ok: true, msg: result, id, label: d.label,
    formed: state.player && state.player !== playerBefore ? state.player : null,
    treasuryDelta: Math.round((N(state, state.player || nation)?.treasury || 0) - treasuryBefore) };
}
export function takeDecision(state, nation, id) {
  const r = takeDecisionResult(state, nation, id);
  return r.msg;
}
