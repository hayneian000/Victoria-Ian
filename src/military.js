// Victoria-Ian military: Vic2-style brigades/stacks/battles + wars/peace/fleets.
// Codes against docs/SPEC.md. Defensive about data shapes (unit/terrain/law ids
// are classified by pattern, stats normalized) so balance survives data tuning.
import * as DATA from './data.js';
import * as SIM from './sim.js';

const GOODS = DATA.GOODS || {};
const UNIT_TYPES = DATA.UNIT_TYPES || {};
const GENERALS = DATA.GENERALS || {};
const NATIONS = DATA.NATIONS || {};
const TECHS = DATA.TECHS || {};
const SHIP_CLASSES = DATA.SHIP_CLASSES || {}; // WS3 naval classes
const PROVINCES_DEF = DATA.PROVINCES || [];
const PROVINCE_BY_ID = DATA.PROVINCE_BY_ID || Object.fromEntries(PROVINCES_DEF.map(p => [p.id, p]));

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const isNum = v => typeof v === 'number' && Number.isFinite(v);

function rng(state) {
  if (typeof SIM.rng === 'function') { const r = SIM.rng(state); if (isNum(r)) return clamp(r, 0, 0.999999); }
  // Deterministic fallback (LCG on rngState) if sim rng is unavailable.
  state.rngState = ((state.rngState || state.seed || 1836) * 1103515245 + 12345) % 2147483648;
  return state.rngState / 2147483648;
}
function notify(state, text, kind = 'military') {
  if (typeof SIM.addNotification === 'function') { try { SIM.addNotification(state, text, kind); return; } catch { /* fall through */ } }
  (state.notifications ||= []).push({ day: state.day || 0, text, kind });
}
function ensure(state) {
  // Hot path: ensure() is called by nearly every query (armiesOf, atWar,
  // isAlly...), thousands of times a day. CPU profile to 1870 showed the
  // fleet scan here at 69% of total runtime. Fast-path when tables exist;
  // legacy fleet migration happens in tickFleets (daily) and recruitFleet.
  if (state.armies && state.fleets && state.wars && state.battles
      && state.truces && state.relations && state.notifications
      && isNum(state.nextId) && isNum(state.day)) return state;
  state.armies ||= {}; state.fleets ||= {}; state.wars ||= []; state.battles ||= {};
  for (const fleet of Object.values(state.fleets)) if (!fleet._migrated) migrateFleet(state, fleet); // WS3 legacy fleets
  state.truces ||= []; state.relations ||= {}; state.notifications ||= [];
  if (!isNum(state.nextId)) state.nextId = 1;
  if (!isNum(state.day)) state.day = 0;
  return state;
}
function newId(state, prefix, table) {
  let id;
  do { id = `${prefix}${state.nextId++}`; } while (table && table[id]);
  return id;
}
export function provincesList(state) { return Object.values(state.provinces || {}); }
export function provincesOwned(state, nationId) { return provincesList(state).filter(p => p.owner === nationId); }
function nation(state, id) { return state.nations?.[id] || null; }
function nationName(state, id) { return nation(state, id)?.name || NATIONS[id]?.name || id; }
function yearOf(state) { return state.date?.y ?? (1836 + Math.floor((state.day || 0) / 365)); }

const _adjCache = {};
const _seaEdges = new Set();
const _seaAdj = new Map(); // provinceId -> [sea neighbours] (perf: no full scan)
let _seaParsed = false;
function parseSeaLinks() {
  if (_seaParsed) return;
  _seaParsed = true;
  const raw = DATA.SEA_LINKS || DATA.SEA_ROUTES || [];
  const add = (a, b) => {
    if (!a || !b) return;
    _seaEdges.add(`${a}|${b}`); _seaEdges.add(`${b}|${a}`);
    if (!_seaAdj.has(a)) _seaAdj.set(a, []);
    if (!_seaAdj.has(b)) _seaAdj.set(b, []);
    if (!_seaAdj.get(a).includes(b)) _seaAdj.get(a).push(b);
    if (!_seaAdj.get(b).includes(a)) _seaAdj.get(b).push(a);
  };
  if (Array.isArray(raw)) {
    for (const link of raw) {
      if (Array.isArray(link)) add(link[0], link[1]);
      else if (link && typeof link === 'object') add(link.from || link.a || link[0], link.to || link.b || link[1]);
    }
  } else if (raw && typeof raw === 'object') {
    for (const [a, bs] of Object.entries(raw)) for (const b of [].concat(bs)) add(a, b);
  }
}
export function isSeaEdge(a, b) { parseSeaLinks(); return _seaEdges.has(`${a}|${b}`); }
export function neighborsOf(state, provinceId) {
  if (_adjCache[provinceId]) return _adjCache[provinceId];
  parseSeaLinks();
  const sea = _seaAdj.get(provinceId) || [];
  if (typeof DATA.neighborsOf === 'function') {
    try {
      const n = DATA.neighborsOf(provinceId);
      if (Array.isArray(n)) {
        const all = [...new Set([...n, ...sea])].filter(id => state.provinces?.[id]);
        return (_adjCache[provinceId] = all);
      }
    } catch { /* fallback */ }
  }
  const p = state.provinces?.[provinceId] || PROVINCE_BY_ID[provinceId];
  if (!p || !isNum(p.x)) return [];
  return provincesList(state)
    .filter(q => q.id !== provinceId && isNum(q.x))
    .map(q => ({ id: q.id, d: Math.hypot(q.x - p.x, q.y - p.y) }))
    .filter(o => o.d < 75).sort((a, b) => a.d - b.d).slice(0, 8).map(o => o.id);
}

// ---------- classification helpers ----------
export function unitKind(type) {
  const def = UNIT_TYPES[type] || {};
  const s = `${type} ${def.name || ''}`.toLowerCase();
  if (/artiller|cannon|gun|howitzer/.test(s)) return 'artillery';
  if (/cavalry|hussar|dragoon|cuirassier|lancer|horse/.test(s)) return 'cavalry';
  if (/guard/.test(s)) return 'guard';
  if (/engineer|pioneer|sapper/.test(s)) return 'engineer';
  if (/tank|armor|armour/.test(s)) return 'armor';
  if (/plane|air/.test(s)) return 'air';
  return 'infantry';
}
const _avg = key => {
  const vals = Object.values(UNIT_TYPES).map(u => u?.[key]).filter(isNum);
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 1;
};
const AVG_ATTACK = Math.max(0.1, _avg('attack')), AVG_DEFENSE = Math.max(0.1, _avg('defense'));
// Normalized so a typical unit is ~1.0 regardless of the data's stat scale.
function unitStat(type, key) {
  const def = UNIT_TYPES[type] || {};
  const fallback = { infantry: 1, guard: 1.25, cavalry: 1.1, artillery: 1.3, engineer: 0.6, armor: 1.8, air: 1.2 }[unitKind(type)] || 1;
  if (!isNum(def[key])) return fallback;
  return def[key] / (key === 'attack' ? AVG_ATTACK : AVG_DEFENSE);
}
export function maxOrgOf(type) {
  const o = UNIT_TYPES[type]?.org;
  if (!isNum(o)) return 60;
  return clamp(o > 10 ? o : 40 + o * 4, 30, 100);
}
function defaultUnitType(kind = 'infantry') {
  const ids = Object.keys(UNIT_TYPES);
  if (!ids.length) return kind;
  const ofKind = ids.filter(id => unitKind(id) === kind);
  const pool = ofKind.length ? ofKind : ids;
  // Cheapest available (no tech gate preferred) of that kind.
  return pool.slice().sort((a, b) =>
    ((UNIT_TYPES[a].tech ? 1 : 0) - (UNIT_TYPES[b].tech ? 1 : 0)) ||
    ((UNIT_TYPES[a].cost || 0) - (UNIT_TYPES[b].cost || 0)))[0];
}
function armsGoodId() {
  return Object.keys(GOODS).find(id => /small.?arms|^arms$|weapon|rifle/.test(id.toLowerCase())) || null;
}
function armsPrice(state) {
  const id = armsGoodId();
  if (!id) return 20;
  return state.market?.[id]?.price ?? GOODS[id]?.basePrice ?? 20;
}

const PASS_RE = /predeal|bran\b|oituz|turnu.?rosu|iron.?gates|pasul|pass\b|defile/i;
export function isPass(p) { return !!(p && (p.pass || p.isPass || PASS_RE.test(`${p.id} ${p.name || ''}`))); }
export function terrainKind(p) {
  const t = `${p?.terrain || ''}`.toLowerCase();
  if (isPass(p)) return 'pass';
  if (/mountain|alpine|peak/.test(t)) return 'mountains';
  if (/hill|highland/.test(t)) return 'hills';
  if (/forest|wood|jungle/.test(t)) return 'forest';
  if (/jungle|tropical|rainforest/.test(t)) return 'jungle';
  if (/marsh|swamp|wetland/.test(t)) return 'marsh';
  if (/tundra|arctic|taiga/.test(t)) return 'tundra';
  if (/desert|arid/.test(t)) return 'desert';
  if (/steppe|plain|grass|farmland|coast/.test(t)) return 'plains';
  return 'plains';
}
// Crossing metadata from drawn-border adjacency (data.js linkInfo):
// type land|pass|river|strait|sea, penalty = extra movement days.
const _crossingCache = new Map();
export function crossingInfo(fromId, toId) {
  if (!fromId || !toId) return null;
  const key = `${fromId}|${toId}`;
  let v = _crossingCache.get(key);
  if (v === undefined) {
    v = typeof DATA.linkInfo === 'function' ? DATA.linkInfo(fromId, toId) : null;
    _crossingCache.set(key, v);
    _crossingCache.set(`${toId}|${fromId}`, v);
  }
  return v;
}
export function isRiverCrossing(fromId, toId) {
  return crossingInfo(fromId, toId)?.type === 'river';
}
function fortLevel(p) { return isNum(p?.fort) ? p.fort : (p?.fort ? 1 : 0); }
function hasRailway(p) {
  if (!p) return false;
  if (p.railway || p.railroad) return true;
  return Object.entries(p.buildings || {}).some(([id, b]) => /rail/.test(id.toLowerCase()) && (b?.level ?? 1) > 0);
}
function isPort(p) {
  if (!p) return false;
  if (p.port) return true;
  return !!(p.coastal && Object.keys(p.buildings || {}).some(id => /port|dock|harbor|harbour|naval/.test(id.toLowerCase())));
}
function militaryTechCount(state, nationId) {
  const n = nation(state, nationId);
  if (!n?.techs) return 0;
  return n.techs.filter(t => TECHS[t]?.category === 'military' || /military|army|tactic|weapon|rifle|artillery|cavalry|infantry|fort|naval|conscription/.test(`${t}`.toLowerCase())).length;
}
function relation(state, a, b) {
  const r = state.relations || {};
  return r[`${a}|${b}`] ?? r[`${b}|${a}`] ?? 0;
}
const SUZERAIN = { WAL: 'OTT', MOL: 'OTT', SRB: 'OTT' };
export function suzerainOf(state, nationId) {
  const n = nation(state, nationId);
  // The static fallback only covers nation entries with no suzerain field at
  // all; an explicit null means independence was won and stays won.
  const s = n && 'suzerain' in n ? (n.suzerain || n.overlord || n.subjectOf || null)
    : (n?.overlord || n?.subjectOf || SUZERAIN[nationId] || null);
  if (!s || s === nationId) return null;
  const sn = nation(state, s);
  return sn && sn.alive !== false ? s : null;
}

// ---------- diplomacy predicates ----------
export function warBetween(state, a, b) {
  ensure(state);
  return state.wars.find(w =>
    (w.attackers.includes(a) && w.defenders.includes(b)) ||
    (w.attackers.includes(b) && w.defenders.includes(a))) || null;
}
export function atWar(state, a, b) { return a !== b && !!warBetween(state, a, b); }
export function isAlly(state, a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  if (atWar(state, a, b)) return false; // war overrides suzerainty/alliance
  if (suzerainOf(state, a) === b || suzerainOf(state, b) === a) return true;
  ensure(state);
  if (state.wars.some(w => (w.attackers.includes(a) && w.attackers.includes(b)) ||
                           (w.defenders.includes(a) && w.defenders.includes(b)))) return true;
  return relation(state, a, b) >= 150;
}
function canEnter(state, nationId, p) {
  if (!p) return false;
  if (!p.owner || !nation(state, p.owner) || nation(state, p.owner).alive === false) return true;
  for (const holder of [p.owner, p.controller]) {
    if (!holder) continue;
    if (holder === nationId || isAlly(state, nationId, holder) || atWar(state, nationId, holder)) return true;
  }
  return false;
}
// BFS path (excluding start, including dest). opts.ignoreBorders for retreats/evacuation.
export function findPath(state, nationId, fromId, destId, opts = {}) {
  if (fromId === destId) return [];
  if (!state.provinces?.[destId]) return null;
  const cost = { [fromId]: 0 }, prev = { [fromId]: null };
  const open = [[0, fromId]];
  const edgeCost = (a, b) => {
    if (isSeaEdge(a, b)) {
      const pa = state.provinces[a], pb = state.provinces[b];
      const dist = pa && pb && isNum(pa.x) && isNum(pb.x) ? Math.hypot(pa.x - pb.x, pa.y - pb.y) : 300;
      return 18 + dist / 22; // slow ocean transport
    }
    const base = { plains: 6, hills: 9, forest: 9, marsh: 12, desert: 10, mountains: 15, pass: 13, jungle: 13, tundra: 11 }[terrainKind(state.provinces[b])] || 7;
    const link = crossingInfo(a, b);
    // Flagged pass/river crossings cost their penalty on top of terrain
    // (a Danube crossing or Carpathian pass is slower than open plains
    // even when the destination province itself is flat).
    return base + (link && (link.type === 'pass' || link.type === 'river') ? (link.penalty || 0) : 0);
  };
  while (open.length) {
    open.sort((x, y) => x[0] - y[0]);
    const [c, cur] = open.shift();
    if (c > (cost[cur] ?? Infinity)) continue;
    if (cur === destId) break;
    for (const nb of neighborsOf(state, cur)) {
      const p = state.provinces[nb];
      if (!opts.ignoreBorders && !canEnter(state, nationId, p)) continue;
      const nc = c + edgeCost(cur, nb);
      if (nc < (cost[nb] ?? Infinity)) { cost[nb] = nc; prev[nb] = cur; open.push([nc, nb]); }
    }
  }
  if (!(destId in prev)) return null;
  const path = [];
  let c = destId;
  while (c && c !== fromId) { path.unshift(c); c = prev[c]; }
  return path;
}
// ---------- naval classes (WS3) ----------
// Fleets are stacks of ship-class counts: fleet.classes {classId: count},
// fleet.ships is the synced total, fleet.strength is readiness 0..100.
// Legacy fleets {ships, strength} migrate by era composition.
export function migrateFleet(state, fleet) {
  if (!fleet) return fleet;
  if (!fleet.classes || !Object.keys(fleet.classes).length) {
    const techs = nation(state, fleet.nation)?.techs || [];
    fleet.classes = typeof DATA.defaultFleetComposition === 'function'
      ? DATA.defaultFleetComposition(fleet.ships || 1, techs)
      : { frigate: fleet.ships || 1 };
  }
  for (const [cid, n] of Object.entries(fleet.classes)) {
    if (!SHIP_CLASSES[cid] || !(n > 0)) delete fleet.classes[cid];
    else fleet.classes[cid] = Math.round(n);
  }
  fleet.ships = Object.values(fleet.classes).reduce((a, n) => a + n, 0);
  fleet.strength = clamp(fleet.strength ?? 100, 0, 100);
  fleet.blockading = fleet.blockading ?? null;
  fleet.buildQueue = fleet.buildQueue || [];
  fleet.homePort = fleet.homePort || fleet.province;
  fleet._migrated = true;
  return fleet;
}
export function fleetsOf(state, nationId) {
  ensure(state);
  return Object.values(state.fleets).filter(f => f.nation === nationId);
}
function classEntries(fleet) {
  return Object.entries(fleet?.classes || {}).filter(([cid, n]) => SHIP_CLASSES[cid] && n > 0);
}
export function fleetComposition(fleet) {
  return classEntries(fleet).map(([cid, n]) => ({ id: cid, count: n, ...SHIP_CLASSES[cid] }))
    .sort((a, b) => b.guns - a.guns);
}
function steamShare(fleet) {
  const total = fleet.ships || classEntries(fleet).reduce((a, [, n]) => a + n, 0);
  if (!total) return 0;
  return classEntries(fleet).reduce((a, [cid, n]) => a + (SHIP_CLASSES[cid].steam ? n : 0), 0) / total;
}
const _friendlyPortCache = new WeakMap();
function friendlyPorts(state, nationId) {
  // Per-day cache: coaling checks run daily for every fleet, and scanning
  // all provinces each time would tax observer soaks.
  // WeakMap, not state: the cache must never enter a save file.
  let entry = _friendlyPortCache.get(state);
  if (!entry || entry.day !== state.day) {
    entry = { day: state.day, byNation: {} };
    _friendlyPortCache.set(state, entry);
  }
  const cache = entry.byNation;
  if (!cache[nationId]) {
    cache[nationId] = provincesList(state).filter(p => (p.owner === nationId || isAlly(state, nationId, p.owner))
      && (isPort(p) || p.buildings?.port || p.buildings?.shipyard));
  }
  return cache[nationId];
}
// Coaling: steam hulls need a friendly port/naval base within range or
// effectiveness decays (and tickFleets adds attrition). Sail is exempt.
export function coalingStatus(state, fleet) {
  migrateFleet(state, fleet);
  const here = state.provinces?.[fleet.province];
  const share = steamShare(fleet);
  const range = 310;
  if (!here || share === 0) {
    return { inRange: true, distance: 0, range, effectiveness: 1, steamShare: share, nearestPort: fleet.province };
  }
  if (here.owner === fleet.nation && (isPort(here) || here.buildings?.port)) {
    return { inRange: true, distance: 0, range, effectiveness: 1, steamShare: share, nearestPort: here.id };
  }
  let best = null;
  for (const p of friendlyPorts(state, fleet.nation)) {
    if (!isNum(p.x) || !isNum(here.x)) continue;
    // Naval bases (shipyard) coal farther: effective distance discount.
    const baseBonus = p.buildings?.shipyard ? 70 : p.buildings?.port ? 30 : 0;
    const dist = Math.max(0, Math.hypot(p.x - here.x, p.y - here.y) - baseBonus);
    if (!best || dist < best.distance) best = { distance: dist, nearestPort: p.id };
  }
  const distance = best ? best.distance : 9999;
  const steamEff = distance <= range ? 1 : clamp(1 - (distance - range) / range * 0.95, 0.28, 1);
  return {
    inRange: distance <= range, distance: Math.round(distance), range,
    effectiveness: clamp(1 - share * (1 - steamEff), 0.3, 1),
    steamShare: share, nearestPort: best?.nearestPort || null,
  };
}
export function fleetRawPower(fleet) {
  return classEntries(fleet).reduce((sum, [cid, n]) => {
    const c = SHIP_CLASSES[cid];
    return sum + n * (c.guns + c.armor * 1.7 + c.range * 2.2);
  }, 0);
}
export function fleetPower(state, fleet) {
  migrateFleet(state, fleet);
  return fleetRawPower(fleet) * (0.35 + 0.65 * (fleet.strength ?? 100) / 100)
    * coalingStatus(state, fleet).effectiveness;
}
// Blockade strength 0..1 by composition: capital ships and cruisers close
// a port; a lone transport does not. Feeds market access + warscore.
export function blockadeStrengthOf(state, fleet) {
  migrateFleet(state, fleet);
  const weight = classEntries(fleet).reduce((sum, [cid, n]) => {
    const c = SHIP_CLASSES[cid];
    return sum + n * c.blockade * (0.55 + c.guns / 22);
  }, 0);
  return clamp(weight / (weight + 7), 0, 1)
    * (0.5 + 0.5 * (fleet.strength ?? 100) / 100)
    * coalingStatus(state, fleet).effectiveness;
}
export function fleetTransportCapacity(fleet) {
  return classEntries(fleet).reduce((sum, [cid, n]) => sum + n * SHIP_CLASSES[cid].transport, 0)
    * (0.5 + 0.5 * (fleet.strength ?? 100) / 100);
}
// Army sea lift: chartered merchantmen (port infrastructure) + dedicated
// transport hulls. One capacity point lifts one brigade.
export function seaTransportCapacity(state, nationId) {
  ensure(state);
  const provs = provincesOwned(state, nationId);
  const portLevels = provs.reduce((a, p) => a + (p.buildings?.port?.level || 0), 0);
  const harbourLevels = provs.reduce((a, p) => a + (p.port || 0), 0);
  const merchant = 2 + Math.min(7, portLevels * 0.7 + harbourLevels * 0.22);
  const naval = fleetsOf(state, nationId).reduce((a, f) => a + fleetTransportCapacity(f), 0);
  return Math.round((merchant + naval) * 10) / 10;
}
export const transportCapacity = seaTransportCapacity;
// Naval interdiction: a strong enemy blockade (strength >= 0.35) at either
// endpoint closes a sea leg; a weak one only risks interception en route.
export function seaLegInterdicted(state, nationId, a, b) {
  if (!isSeaEdge(a, b)) return false;
  for (const fleet of Object.values(state.fleets || {})) {
    if (!fleet.blockading) continue;
    if (fleet.blockading !== a && fleet.blockading !== b) continue;
    if (atWar(state, nationId, fleet.nation) && blockadeStrengthOf(state, fleet) >= 0.35) return true;
  }
  return false;
}
export function navalStrength(state, nationId) {
  // Ship-equivalents weighted by class power (man-o'-war ~1.4, battleship ~4).
  return Object.values(state.fleets || {})
    .filter(f => f.nation === nationId)
    .reduce((s, f) => s + fleetPower(state, f) / 11, 0);
}

// ---------- pops (professions in thousands; share-shaped data handled too) ----------
function professionsAreShares(p) {
  const vals = Object.values(p.professions || {}).filter(isNum);
  const sum = vals.reduce((a, b) => a + b, 0);
  return sum > 0 && sum <= 1.5 && (p.pop || 0) > 10;
}
function profThousands(p, prof) {
  const v = p.professions?.[prof];
  if (!isNum(v)) return 0;
  return professionsAreShares(p) ? v * (p.pop || 0) : v;
}
// Draw `amount` thousands from professions in priority order. Returns drawn.
function drawPops(p, amount, priority) {
  if (!p || amount <= 0) return 0;
  p.professions ||= {};
  let remaining = amount, drawn = 0;
  if (professionsAreShares(p)) {
    const oldPop = p.pop || 0;
    const abs = {};
    for (const [k, v] of Object.entries(p.professions)) abs[k] = isNum(v) ? v * oldPop : 0;
    for (const prof of priority) {
      const take = Math.min(remaining, abs[prof] || 0);
      abs[prof] = (abs[prof] || 0) - take; remaining -= take; drawn += take;
      if (remaining <= 0.0001) break;
    }
    p.pop = Math.max(1, oldPop - drawn);
    for (const k of Object.keys(abs)) p.professions[k] = abs[k] / p.pop;
    return drawn;
  }
  for (const prof of priority) {
    const avail = Math.max(0, p.professions[prof] || 0);
    const take = Math.min(remaining, avail);
    p.professions[prof] = avail - take; remaining -= take; drawn += take;
    if (remaining <= 0.0001) break;
  }
  p.pop = Math.max(1, (p.pop || 0) - drawn);
  return drawn;
}
function returnPops(p, amount, prof = 'farmers') {
  if (!p || amount <= 0) return;
  p.professions ||= {};
  if (professionsAreShares(p)) {
    const oldPop = p.pop || 0;
    const abs = {};
    for (const [k, v] of Object.entries(p.professions)) abs[k] = isNum(v) ? v * oldPop : 0;
    abs[prof] = (abs[prof] || 0) + amount;
    p.pop = oldPop + amount;
    for (const k of Object.keys(abs)) p.professions[k] = abs[k] / p.pop;
    return;
  }
  p.professions[prof] = (p.professions[prof] || 0) + amount;
  p.pop = (p.pop || 0) + amount;
}

// ---------- armies ----------
export function armiesOf(state, nationId) {
  ensure(state);
  return Object.values(state.armies).filter(a => a.nation === nationId);
}
export function brigadeCount(state, nationId) {
  return armiesOf(state, nationId).reduce((s, a) => s + a.brigades.length, 0);
}
export function armyStrength(army) {
  return (army?.brigades || []).reduce((s, b) => s + Math.max(0, b.strength || 0), 0);
}
export function armyOrg(army) {
  const bs = (army?.brigades || []).filter(b => b.strength > 0);
  if (!bs.length) return 0;
  return bs.reduce((s, b) => s + (b.org || 0), 0) / bs.length;
}
function makeBrigade(state, type, home, opts = {}) {
  return {
    type, strength: opts.strength ?? 3000,
    org: opts.org ?? maxOrgOf(type),
    home, reserve: !!opts.reserve,
    readyDay: opts.readyDay ?? (state.day || 0),
  };
}
function createArmy(state, nationId, provinceId, brigades, name) {
  const id = newId(state, 'army', state.armies);
  const n = armiesOf(state, nationId).length + 1;
  state.armies[id] = {
    id, nation: nationId, province: provinceId,
    name: name || `${nationName(state, nationId)} Army ${n}`,
    general: null, brigades, move: null, inBattle: null, stance: 'normal',
    enteredDay: state.day || 0, riverCrossing: false, shattered: false,
  };
  return state.armies[id];
}
function removeArmy(state, army) {
  if (army.general) army.general = null;
  delete state.armies[army.id];
}

// Era gate for named generals: assignable only when
//   max(from, born + 18) <= year <= died
// Commanding in the death year is allowed; there is deliberately no
// retirement age (Wellington, 67 in 1836, and Radetzky, 70, both held
// high command then) - death is the hard upper bound, so Wellington
// (1769-1852) cannot lead an army in 1890 and Carol I (b.1839) cannot
// lead one in 1836. Missing born/died (legacy data) imposes no bound.
export function generalEraOk(g, year) {
  if (!g) return false;
  if (year < (g.from || 1836)) return false;
  if (isNum(g.born) && year < g.born + 18) return false;
  if (isNum(g.died) && year > g.died) return false;
  return true;
}
// Human-readable reason a general cannot command in `year`, or null.
export function generalUnavailableReason(g, year) {
  if (!g) return 'General not found.';
  if (isNum(g.died) && year > g.died)
    return `${g.name} died in ${g.died} and cannot command in ${year}.`;
  if (isNum(g.born) && year < g.born + 18)
    return `${g.name} was born in ${g.born} and is only ${Math.max(0, year - g.born)} in ${year} - too young to command (of age from ${g.born + 18}).`;
  if (year < (g.from || 1836))
    return `${g.name} is not yet of an age or rank to command (available from ${g.from}).`;
  return null;
}
// Relieve any assigned general who is out of era (too young, not yet of
// rank, or dead) or unknown - e.g. an old save with Carol I commanding a
// Wallachian army in 1836, or Wellington still in post in 1853+. Called
// from initArmies (save load / first setup) and every tickMilitary, so a
// general who dies in post is relieved the following year at the latest.
// Returns [{ armyId, generalId, reason }]; notifies only for the player.
export function pruneInvalidGenerals(state) {
  ensure(state);
  const year = yearOf(state);
  const pruned = [];
  for (const army of Object.values(state.armies)) {
    if (!army.general) continue;
    const g = GENERALS[army.general];
    const reason = !g ? `unknown general '${army.general}'` : generalUnavailableReason(g, year);
    if (!reason) continue;
    pruned.push({ armyId: army.id, generalId: army.general, reason });
    if (army.nation === state.player && g)
      notify(state, `${g.name} is relieved of command of ${army.name}: ${reason}`, 'military');
    army.general = null;
  }
  return pruned;
}
export function availableGenerals(state, nationId) {
  ensure(state);
  const year = yearOf(state);
  const assigned = new Set(Object.values(state.armies).map(a => a.general).filter(Boolean));
  return Object.entries(GENERALS)
    .filter(([id, g]) => (g.nation === nationId || (g.nations || []).includes(nationId)) && !assigned.has(id)
      && generalEraOk(g, year))
    .map(([id, g]) => ({ id, ...g }))
    .sort((a, b) => ((b.attack || 0) + (b.defense || 0)) - ((a.attack || 0) + (a.defense || 0)));
}
export function assignGeneral(state, armyId, generalId) {
  ensure(state);
  const army = state.armies[armyId];
  if (!army) return { ok: false, msg: 'Army not found.' };
  if (!generalId) { army.general = null; return { ok: true, msg: 'General unassigned.' }; }
  const g = GENERALS[generalId];
  if (!g) return { ok: false, msg: 'General not found.' };
  if (g.nation && g.nation !== army.nation && !(g.nations || []).includes(army.nation)) return { ok: false, msg: `${g.name} does not serve ${nationName(state, army.nation)}.` };
  const reason = generalUnavailableReason(g, yearOf(state));
  if (reason) return { ok: false, msg: reason };
  for (const a of Object.values(state.armies)) if (a.general === generalId && a.id !== armyId) a.general = null;
  army.general = generalId;
  return { ok: true, msg: `${g.name} takes command of ${army.name}.` };
}
function generalMod(state, armies, kind) {
  // Best general on the side counts (Vic2 uses the commanding general).
  let best = 0, found = false;
  for (const a of armies) {
    const g = a.general && GENERALS[a.general];
    if (!g || !generalEraOk(g, yearOf(state))) continue; // dead/unborn generals give no bonus
    let v = isNum(g[kind]) ? g[kind] : 0;
    if (v > 6) v = (v - 5) * 0.6; // tolerate 0..10 stat scales
    const trait = `${g.trait || ''}`.toLowerCase();
    if (kind === 'attack' && /offensive|aggressive|bold|shock/.test(trait)) v += 1;
    if (kind === 'defense' && /defensive|stubborn|engineer|fort/.test(trait)) v += 1;
    if (!found || v > best) { best = v; found = true; }
  }
  return found ? clamp(best, -2, 5) : 0;
}

// Peacetime establishment scaled to population, provinces, era and military
// development. Great powers maintain GP-scale armies all game (the old flat
// cap of 14 left OTT/RUS/AUS at 17-18 brigades for 44 years while a built-up
// Romania fielded 19); WAL/MOL start deliberately small as tributaries.
export function targetBrigades(state, nationId) {
  const provs = provincesOwned(state, nationId);
  const pop = provs.reduce((s, p) => s + (p.pop || 0), 0);
  const year = yearOf(state);
  const era = year < 1850 ? 1 : year < 1870 ? 1.14 : year < 1890 ? 1.32 : 1.5;
  if (nationId === 'WAL' || nationId === 'MOL') return Math.round(3 * era) + (year >= 1870 ? 2 : 0);
  const popTerm = pop <= 20000 ? pop / 720 : 27.8 + Math.sqrt(pop - 20000) * 0.018;
  const techFactor = clamp(0.62 + militaryTechCount(state, nationId) * 0.05, 0.62, 1.12);
  let target = (2 + provs.length * 0.26 + popTerm) * era * techFactor;
  // Small Balkan tributaries/kingdoms stay regional, not GP-scale.
  if (['SRB', 'GRE', 'MNE', 'BUL', 'ALB'].includes(nationId)) target = Math.min(target, 9 * era);
  return clamp(Math.round(target), 1, 44);
}
export function initArmies(state) {
  ensure(state);
  state._armiesInitialized = true;
  if (Object.keys(state.armies).length) {
    pruneInvalidGenerals(state); // old saves: relieve out-of-era generals
    return { armies: Object.keys(state.armies).length, fleets: Object.keys(state.fleets).length };
  }
  const inf = defaultUnitType('infantry'), cav = defaultUnitType('cavalry'),
        art = defaultUnitType('artillery'), grd = defaultUnitType('guard');
  state._seededArmies ||= {};
  for (const n of Object.values(state.nations || {})) {
    if (n.alive === false) continue;
    const provs = provincesOwned(state, n.id);
    if (!provs.length) continue;
    state._seededArmies[n.id] = true;
    if (n.id === 'UNC') {
      // Uncolonized peoples: scattered native brigades resist colonization.
      const irr = UNIT_TYPES.irregular ? 'irregular' : defaultUnitType('infantry');
      for (const p of provs.slice(0, 28))
        createArmy(state, n.id, p.id, [makeBrigade(state, irr, p.id, { org: maxOrgOf(irr) })]);
      continue;
    }
    const total = targetBrigades(state, n.id);
    const nArt = total >= 5 ? Math.max(1, Math.round(total * 0.2)) : 0;
    const nCav = total >= 4 ? Math.max(1, Math.round(total * 0.2)) : 0;
    const nGuard = total >= 9 && grd !== inf && (!UNIT_TYPES[grd]?.tech || (n.techs || []).includes(UNIT_TYPES[grd].tech)) ? 1 : 0;
    const types = [];
    const irr = defaultUnitType('infantry') === inf && UNIT_TYPES.irregular ? 'irregular' : inf;
    const nIrr = ['OTT','EGY','SRB','MNE','GRE','WAL','MOL','QIN','TPG','IND','PRI','IRN','AFG','SIA','VIE','BUR','ETH','ZUL','MOR','SOK','MAH','MEX','UNC'].includes(n.id)
      ? Math.floor((total - nArt - nCav - nGuard) / 3) : 0;
    for (let i = 0; i < total - nArt - nCav - nGuard - nIrr; i++) types.push(inf);
    for (let i = 0; i < nIrr; i++) types.push(irr);
    for (let i = 0; i < nGuard; i++) types.push(grd);
    for (let i = 0; i < nCav; i++) types.push(cav);
    for (let i = 0; i < nArt; i++) types.push(art);
    // Stack locations: capital, then threatened land borders, then biggest.
    // Threat is per neighbouring NATION (not per border province, which
    // quadruple-counted Wallachia along the Danube), sea links do not
    // threaten a garrison (that put an Ottoman stack in Mecca facing
    // Bombay), uncolonized peoples are not a state threat, and subjects
    // count at a discount (buffer/independence risk, not a great power).
    // A distance-from-capital discount keeps far colonies from outbidding
    // the core frontier (Danube/Balkans for the Porte, the west for
    // Russia), and greedy selection penalizes clustering next to an
    // already-chosen stack so theatres get covered, not doubled.
    const popByNation = {};
    for (const q of provincesList(state)) popByNation[q.owner] = (popByNation[q.owner] || 0) + (q.pop || 0);
    const capProv = state.provinces[n.capital];
    const threatOf = (p) => {
      const byNation = new Map();
      for (const id of neighborsOf(state, p.id)) {
        if (isSeaEdge(p.id, id)) continue;
        const link = crossingInfo(p.id, id);
        if (link?.sea) continue;
        const owner = state.provinces[id]?.owner;
        if (!owner || owner === n.id || owner === 'UNC') continue;
        const other = nation(state, owner);
        if (!other || other.alive === false) continue;
        byNation.set(owner, (byNation.get(owner) || 0) + 1);
      }
      let threat = 0;
      for (const [owner, borderProvs] of byNation) {
        const other = nation(state, owner);
        let t = 2 + Math.min(5, (other.prestige || 0) / 18)
          + Math.min(4.5, Math.sqrt(popByNation[owner] || 0) / 28)
          + Math.max(0, -relation(state, n.id, owner)) / 25;
        if (suzerainOf(state, owner) === n.id) t *= 0.55; // subject frontier
        else if (suzerainOf(state, n.id) === owner) t *= 0.7; // suzerain frontier
        threat += t * (1 + 0.18 * Math.min(3, borderProvs - 1));
      }
      if (capProv && isNum(p.x) && isNum(capProv.x)) {
        const dist = Math.hypot(p.x - capProv.x, p.y - capProv.y);
        threat *= 0.68 + 0.32 * Math.exp(-dist / 190);
      }
      return threat;
    };
    const spots = [];
    const cap = capProv;
    if (cap && cap.owner === n.id) spots.push(cap);
    const scored = provs.filter(p => !spots.includes(p))
      .map(p => ({ p, score: threatOf(p) + (p.pop || 0) / 1100 }))
      .filter(x => x.score > 0.4)
      .sort((a, b) => b.score - a.score);
    const nStacksWanted = total >= 20 ? 6 : total >= 13 ? 5 : total >= 9 ? 4 : total >= 6 ? 3 : total >= 3 ? 2 : 1;
    while (spots.length < Math.min(nStacksWanted, provs.length) && scored.length) {
      let bestIdx = 0, bestVal = -Infinity;
      for (let i = 0; i < scored.length; i++) {
        const { p, score } = scored[i];
        let penalty = 0;
        for (const chosen of spots) {
          if (isNum(p.x) && isNum(chosen.x)) {
            const d = Math.hypot(p.x - chosen.x, p.y - chosen.y);
            penalty += 5.5 * Math.exp(-d / 42);
          }
        }
        if (score - penalty > bestVal) { bestVal = score - penalty; bestIdx = i; }
      }
      spots.push(scored.splice(bestIdx, 1)[0].p);
    }
    for (const p of provs.slice().sort((a, b) => (b.pop || 0) - (a.pop || 0))) if (!spots.includes(p)) spots.push(p);
    const nStacks = total >= 20 ? 6 : total >= 13 ? 5 : total >= 9 ? 4 : total >= 6 ? 3 : total >= 3 ? 2 : 1;
    const stacks = [];
    for (let i = 0; i < Math.min(nStacks, spots.length); i++) stacks.push({ province: spots[i].id, brigades: [] });
    // Round-robin by type so each stack is combined-arms; capital gets the extras.
    types.forEach((t, i) => {
      const s = stacks[i % stacks.length];
      // Standing army starts drilled: irregulars' org cap (30) sits under
      // the UI low-org warning (35), so day one must not warn everywhere.
      s.brigades.push(makeBrigade(state, t, s.province, { org: Math.max(maxOrgOf(t), 44) }));
    });
    const made = stacks.filter(s => s.brigades.length)
      .map(s => createArmy(state, n.id, s.province, s.brigades));
    // Generals to the largest stacks.
    const gens = availableGenerals(state, n.id);
    made.sort((a, b) => b.brigades.length - a.brigades.length)
      .forEach((army, i) => { if (gens[i]) army.general = gens[i].id; });
    // Fleets for naval powers (sizeable nations with ports).
    const ports = provs.filter(isPort).sort((a, b) => (b.pop || 0) - (a.pop || 0));
    if (ports.length && total >= 6) {
      const nFleets = total >= 12 ? 2 : 1;
      for (let i = 0; i < Math.min(nFleets, ports.length); i++) {
        const id = newId(state, 'fleet', state.fleets);
        const ships = clamp(Math.round(total * (i === 0 ? 1.4 : 0.8)), 4, 24);
        state.fleets[id] = { id, nation: n.id, province: ports[i].id, ships, strength: 100, blockading: null,
          classes: DATA.defaultFleetComposition ? DATA.defaultFleetComposition(ships, n.techs || []) : { frigate: ships },
          homePort: ports[i].id, buildQueue: [], name: `${nationName(state, n.id)} Fleet ${i + 1}` };
      }
    }
  }
  return { armies: Object.keys(state.armies).length, fleets: Object.keys(state.fleets).length };
}

export function recruitBrigade(state, nationId, provinceId, type) {
  ensure(state);
  const n = nation(state, nationId), p = state.provinces?.[provinceId];
  if (!n || n.alive === false) return { ok: false, msg: 'Nation not found.' };
  if (!p) return { ok: false, msg: 'Province not found.' };
  if (p.owner !== nationId && p.controller !== nationId)
    return { ok: false, msg: `Cannot recruit in ${p.name}: not controlled by ${nationName(state, nationId)}.` };
  type = type && UNIT_TYPES[type] ? type : defaultUnitType(type && ['cavalry','artillery','guard','engineer'].includes(type) ? type : 'infantry');
  const def = UNIT_TYPES[type] || {};
  if (def.tech && !(n.techs || []).includes(def.tech))
    return { ok: false, msg: `${def.name || type} requires ${TECHS[def.tech]?.name || def.tech}.` };
  // Raising a brigade gets dearer with era and military technology
  // (breech-loaders, artillery trains, trained cadres are not 1836 militia).
  const cost = Math.round(((def.cost || 40) + armsPrice(state) * 0.5)
    * (1 + Math.max(0, yearOf(state) - 1850) * 0.006 + militaryTechCount(state, nationId) * 0.03));
  if ((n.treasury || 0) < cost)
    return { ok: false, msg: `Not enough treasury: need £${Math.round(cost)}k, have £${Math.round(n.treasury || 0)}k.` };
  const available = profThousands(p, 'soldiers') + profThousands(p, 'farmers') + profThousands(p, 'laborers');
  if (available < 1.5) return { ok: false, msg: `Not enough manpower in ${p.name} to raise a brigade.` };
  n.treasury -= cost;
  const drawn = drawPops(p, 3, ['soldiers', 'farmers', 'laborers']);
  const brigade = makeBrigade(state, type, provinceId, {
    strength: Math.round(3000 * clamp(drawn / 3, 0.4, 1)),
    org: 20, readyDay: (state.day || 0) + 45, // training: org ramps after readyDay
  });
  // Join the largest idle stack in the province, else form a new one.
  const here = armiesOf(state, nationId).filter(a => a.province === provinceId && !a.inBattle)
    .sort((a, b) => b.brigades.length - a.brigades.length)[0];
  const army = here || createArmy(state, nationId, provinceId, []);
  army.brigades.push(brigade);
  return { ok: true, msg: `${def.name || type} brigade raised in ${p.name} (training ~45 days).`, armyId: army.id, cost };
}

export function splitArmy(state, armyId, brigadeIndexes) {
  ensure(state);
  const army = state.armies[armyId];
  if (!army || !Array.isArray(brigadeIndexes) || !brigadeIndexes.length) return null;
  const idx = [...new Set(brigadeIndexes)].filter(i => army.brigades[i]).sort((a, b) => b - a);
  if (!idx.length || idx.length >= army.brigades.length) return armyId; // nothing / everything: no split
  const moved = idx.map(i => army.brigades.splice(i, 1)[0]).reverse();
  const fresh = createArmy(state, army.nation, army.province, moved);
  fresh.stance = army.stance;
  return fresh.id;
}
export function mergeArmies(state, armyId, otherId) {
  ensure(state);
  const a = state.armies[armyId], b = state.armies[otherId];
  if (!a || !b || a === b) return { ok: false, msg: 'Army not found.' };
  if (a.nation !== b.nation) return { ok: false, msg: 'Cannot merge armies of different nations.' };
  if (a.province !== b.province) return { ok: false, msg: 'Armies must be in the same province to merge.' };
  if (a.inBattle || b.inBattle) return { ok: false, msg: 'Cannot merge during battle.' };
  a.brigades.push(...b.brigades);
  if (!a.general && b.general && generalEraOk(GENERALS[b.general], yearOf(state))) a.general = b.general;
  a.move = null;
  removeArmy(state, b);
  return { ok: true, msg: `Merged into ${a.name} (${a.brigades.length} brigades).`, armyId: a.id };
}

// ---------- movement ----------
export function orderMove(state, armyId, destProvince) {
  ensure(state);
  const army = state.armies[armyId];
  if (!army) return { ok: false, msg: 'Army not found.' };
  const dest = state.provinces?.[destProvince];
  if (!dest) return { ok: false, msg: 'Destination not found.' };
  if (army.inBattle && armyOrg(army) > 20) return { ok: false, msg: `${army.name} is locked in battle.` };
  if (destProvince === army.province) { army.move = null; return { ok: true, msg: 'Already there.', path: [] }; }
  const path = findPath(state, army.nation, army.province, destProvince);
  if (!path) {
    const holder = dest.owner;
    return { ok: false, msg: `No route to ${dest.name}: neutral borders block the way${holder && holder !== army.nation ? ` (${nationName(state, holder)} is neither ally nor enemy)` : ''}.` };
  }
  let prevId = army.province;
  for (const step of path) {
    if (seaLegInterdicted(state, army.nation, prevId, step))
      return { ok: false, msg: `Sea route interdicted: enemy fleet blockades ${state.provinces[step]?.name || step}. Break the blockade first.` };
    prevId = step;
  }
  const seaLegs = path.filter((step, i) => isSeaEdge(i === 0 ? army.province : path[i - 1], step)).length;
  if (seaLegs && !army.evacuating) {
    const capacity = seaTransportCapacity(state, army.nation);
    if (army.brigades.length > capacity) {
      return { ok: false, msg: `Not enough sea lift: ${army.brigades.length} brigades need ${army.brigades.length} transport capacity, ${nationName(state, army.nation)} has ${capacity}. Split the army or build transports/ports.` };
    }
  }
  army.move = { path, progress: 0 };
  army.stance = 'normal'; army.shattered = false; army.evacuating = false;
  if (army.inBattle) { // breaking off a losing battle
    const battle = state.battles[army.inBattle];
    if (battle) { battle.attackerArmies = battle.attackerArmies.filter(id => id !== armyId); battle.defenderArmies = battle.defenderArmies.filter(id => id !== armyId); }
    army.inBattle = null; army.stance = 'retreat';
  }
  return { ok: true, msg: `${army.name} marching to ${dest.name} (${path.length} provinces).`, path };
}
export function moveDays(state, army, fromP, toP) {
  if (fromP && toP && isSeaEdge(fromP.id, toP.id)) {
    const dist = isNum(fromP.x) && isNum(toP.x) ? Math.hypot(fromP.x - toP.x, fromP.y - toP.y) : 300;
    let days = 18 + dist / 22;
    if (navalStrength(state, army.nation) > 10) days *= 0.8; // proper transports/escorts
    return Math.max(10, days);
  }
  const base = { plains: 6, hills: 9, forest: 9, marsh: 12, desert: 10, mountains: 15, pass: 13, jungle: 13, tundra: 11 }[terrainKind(toP)] || 7;
  let days = base;
  const link = fromP && toP ? crossingInfo(fromP.id, toP.id) : null;
  if (link && (link.type === 'pass' || link.type === 'river')) days += link.penalty || 0;
  if (hasRailway(fromP) && hasRailway(toP)) days *= 0.45;
  else if (hasRailway(toP) || hasRailway(fromP)) days *= 0.7;
  days *= 1 - Math.min(0.25, militaryTechCount(state, army.nation) * 0.02);
  const cavShare = army.brigades.length
    ? army.brigades.filter(b => unitKind(b.type) === 'cavalry').length / army.brigades.length : 0;
  days *= 1 - cavShare * 0.25;
  if (army.stance === 'retreat') days *= 0.65;
  return Math.max(2, days);
}
function tickMovement(state) {
  for (const army of Object.values(state.armies)) {
    if (!army.move?.path?.length || army.inBattle) continue;
    const nextId = army.move.path[0];
    const fromP = state.provinces[army.province], toP = state.provinces[nextId];
    if (!toP) { army.move = null; continue; }
    if (!army.evacuating && army.stance !== 'retreat' && !canEnter(state, army.nation, toP)) {
      army.move = null; // borders closed under us (peace): stop; evacuation handles the rest
      continue;
    }
    if (seaLegInterdicted(state, army.nation, army.province, nextId)) {
      // Blockade closed over the route mid-crossing: convoy holds, takes losses.
      for (const b of army.brigades) b.strength = Math.max(0, b.strength * 0.998);
      continue;
    }
    if (isSeaEdge(army.province, nextId)) {
      // Interception: enemy raiders/blockaders at either endpoint hunt the
      // convoy; friendly escort power at the endpoints deters them.
      let raid = 0, escort = 0;
      for (const fleet of Object.values(state.fleets || {})) {
        if (fleet.province !== army.province && fleet.province !== nextId
          && fleet.blockading !== army.province && fleet.blockading !== nextId) continue;
        if (fleet.nation === army.nation || isAlly(state, army.nation, fleet.nation)) escort += fleetPower(state, fleet);
        else if (atWar(state, army.nation, fleet.nation)) {
          raid += classEntries(fleet).reduce((a, [cid, n]) =>
            a + n * (cid === 'commerce_raider' ? 16 : SHIP_CLASSES[cid].guns * 0.55), 0)
            * coalingStatus(state, fleet).effectiveness;
        }
      }
      const risk = clamp((raid - escort * 0.55) / 2600, 0, 0.05);
      if (risk > 0 && rng(state) < risk) {
        for (const b of army.brigades) { b.strength = Math.max(0, b.strength * 0.991); b.org = Math.max(0, b.org - 2); }
        army.move.interceptions = (army.move.interceptions || 0) + 1;
        if (army.nation === state.player) notify(state, `Enemy raiders intercept ${army.name}'s convoy off ${toP.name}: transports sunk, men lost.`, 'military');
      }
    }
    army.move.progress = (army.move.progress || 0) + 1 / moveDays(state, army, fromP, toP);
    // Mountain/pass marching attrition, worse in winter.
    const kind = terrainKind(toP);
    if (kind === 'mountains' || kind === 'pass') {
      const winter = [11, 0, 1].includes((state.date?.m ?? 6) - 1);
      const rate = (kind === 'pass' ? 0.0016 : 0.0011) * (winter ? 1.8 : 1);
      for (const b of army.brigades) b.strength = Math.max(0, b.strength * (1 - rate));
    }
    if (army.move.progress >= 1) {
      const foreign = toP.owner !== army.nation && !isAlly(state, army.nation, toP.owner);
      army.province = nextId;
      army.enteredDay = state.day;
      const crossing = crossingInfo(fromP?.id, nextId);
      army.riverCrossing = crossing?.type === 'river' && foreign; // attacker penalty in the coming battle
      army.crossingLabel = army.riverCrossing ? (crossing.label || 'river') : null;
      army.move.path.shift();
      army.move.progress = 0;
      if (!army.move.path.length) {
        army.move = null;
        if (army.stance === 'retreat') { army.stance = 'normal'; army.shattered = false; }
        army.evacuating = false;
      }
    }
  }
}

// ---------- mobilization ----------
function mobilizationRate(state, nationId) {
  const n = nation(state, nationId);
  const laws = Object.values(n?.laws || {}).join(' ').toLowerCase();
  if (/mass.?conscription|universal|nation.?in.?arms/.test(laws)) return 0.0035;
  if (/conscription|draft/.test(laws)) return 0.0022;
  if (/professional/.test(laws)) return 0.0011;
  if (/volunteer|militia/.test(laws)) return 0.0007;
  return 0.0015;
}
export function mobilize(state, nationId) {
  ensure(state);
  const n = nation(state, nationId);
  if (!n || n.alive === false) return { ok: false, msg: 'Nation not found.', brigades: 0 };
  if (n.mobilized) return { ok: false, msg: `${nationName(state, nationId)} is already mobilized.`, brigades: 0 };
  const provs = provincesOwned(state, nationId).filter(p => p.controller === nationId || !p.controller);
  const pop = provs.reduce((s, p) => s + (p.pop || 0), 0);
  const standing = brigadeCount(state, nationId);
  // Scaled to game brigade counts (not raw Vic2 hundreds), capped vs standing army.
  const target = clamp(Math.round(pop * mobilizationRate(state, nationId) / 3), 2, Math.min(24, standing + 12));
  const inf = defaultUnitType('infantry');
  // Draw farmers/laborers proportionally; group reserves at capital + border stacks.
  const byPop = provs.slice().sort((a, b) => (b.pop || 0) - (a.pop || 0));
  const spots = [];
  const cap = state.provinces[n.capital];
  if (cap && cap.owner === nationId) spots.push(cap);
  for (const p of byPop) { if (spots.length >= 3) break; if (!spots.includes(p)) spots.push(p); }
  if (!spots.length) return { ok: false, msg: 'No provinces to mobilize from.', brigades: 0 };
  let raised = 0;
  for (let i = 0; i < target; i++) {
    const home = byPop[i % byPop.length];
    const drawn = drawPops(home, 3, ['farmers', 'laborers', 'craftsmen']);
    if (drawn < 1) continue;
    const spot = spots[i % spots.length];
    const brigade = makeBrigade(state, inf, home.id, {
      strength: Math.round(3000 * clamp(drawn / 3, 0.4, 1)), org: 15,
      reserve: true, readyDay: (state.day || 0) + 30,
    });
    let stack = armiesOf(state, nationId).find(a => a.province === spot.id && a.reserveStack && !a.inBattle);
    if (!stack) { stack = createArmy(state, nationId, spot.id, [], `${nationName(state, nationId)} Reserves ${armiesOf(state, nationId).filter(a => a.reserveStack).length + 1}`); stack.reserveStack = true; }
    stack.brigades.push(brigade);
    raised++;
  }
  n.mobilized = true;
  n.modifiers ||= [];
  if (!n.modifiers.some(m => m.id === 'mobilization'))
    n.modifiers.push({ id: 'mobilization', label: 'Mobilization: farms and workshops emptied', untilDay: (state.day || 0) + 3650, effects: { agriculture: -0.12, industry: -0.08, taxEfficiency: -0.06, radicals: 0.04 } });
  if (nationId === state.player) notify(state, `Mobilization! ${raised} reserve brigades called up. The economy feels the drain.`, 'war');
  return { ok: true, msg: `${nationName(state, nationId)} mobilizes ${raised} reserve brigades.`, brigades: raised };
}
export function demobilize(state, nationId) {
  ensure(state);
  const n = nation(state, nationId);
  if (!n) return { ok: false, msg: 'Nation not found.', brigades: 0 };
  let returned = 0;
  for (const army of armiesOf(state, nationId)) {
    const reserves = army.brigades.filter(b => b.reserve);
    for (const b of reserves) {
      const home = state.provinces[b.home];
      if (home) returnPops(home, Math.max(0, b.strength) / 1000, 'farmers');
      returned++;
    }
    army.brigades = army.brigades.filter(b => !b.reserve);
    if (!army.brigades.length) removeArmy(state, army);
  }
  n.mobilized = false;
  if (Array.isArray(n.modifiers)) n.modifiers = n.modifiers.filter(m => m.id !== 'mobilization');
  if (nationId === state.player && returned) notify(state, `Demobilized: ${returned} reserve brigades return to their farms.`, 'war');
  return { ok: true, msg: `${nationName(state, nationId)} demobilizes ${returned} reserve brigades.`, brigades: returned };
}

// ---------- wars & peace ----------
function normalizeGoal(state, attacker, defender, goal) {
  if (!goal) return null;
  const g = typeof goal === 'string' ? { type: goal } : { ...goal };
  g.nation = g.nation || attacker;
  g.type = g.type || 'annex_state';
  if (g.type !== 'liberate' && !g.target) g.target = defender;
  if (g.type === 'annex_state' && !g.state) {
    // Default: a defender border state adjacent to the attacker, else capital state.
    const attProvs = new Set(provincesOwned(state, attacker).map(p => p.id));
    const border = provincesOwned(state, defender)
      .find(p => neighborsOf(state, p.id).some(id => attProvs.has(id)));
    g.state = border?.state || state.provinces[nation(state, defender)?.capital]?.state || null;
  }
  if (g.type === 'liberate' && !g.state && g.target) {
    const p = provincesList(state).find(q => q.culture && NATIONS[g.target] && q.owner === defender);
    g.state = p?.state || null;
  }
  return g;
}
export function goalCost(state, goal) {
  if (!goal) return 0;
  switch (goal.type) {
    case 'humiliate': return 10;
    case 'reparations': return 15;
    case 'independence': return 30;
    case 'liberate': return 25;
    case 'annex_state': {
      const provs = provincesList(state).filter(p => p.state === goal.state);
      const pop = provs.reduce((s, p) => s + (p.pop || 0), 0);
      return clamp(12 + provs.length * 3.5 + pop / 100, 16, 60);
    }
    default: return 10;
  }
}
function dominantCulture(p) {
  if (!p) return null;
  if (typeof p.culture === 'string') return p.culture;
  const entries = Object.entries(p.cultures || {});
  return entries.length ? entries.sort((a, b) => b[1] - a[1])[0][0] : null;
}
function infamyCost(state, attacker, defender, goal) {
  if (goal?.type === 'independence' && suzerainOf(state, attacker) === defender) return 4; // recognized cause
  if ((attacker === 'WAL' || attacker === 'MOL' || attacker === 'ROM') && defender === 'OTT') return 15; // revolt vs suzerain
  if (!goal) return 5;
  if (goal.type === 'annex_state' && goal.state) {
    const myCulture = dominantCulture(state.provinces[nation(state, attacker)?.capital]);
    const stateProvs = provincesList(state).filter(p => p.state === goal.state);
    if (myCulture && stateProvs.length &&
        stateProvs.every(p => dominantCulture(p) === myCulture)) return 5; // unification
  }
  return { annex_state: 11, humiliate: 3, reparations: 4, liberate: 2, independence: 6 }[goal.type] ?? 5;
}
export function truceBetween(state, a, b) {
  ensure(state);
  return state.truces.find(t => t.untilDay > state.day &&
    ((t.a === a && t.b === b) || (t.a === b && t.b === a))) || null;
}
export function declareWar(state, attacker, defender, goal) {
  ensure(state);
  const A = nation(state, attacker), D = nation(state, defender);
  if (!A || !D || A.alive === false || D.alive === false) return { ok: false, msg: 'Nation not found or no longer exists.' };
  if (attacker === defender) return { ok: false, msg: 'A nation cannot declare war on itself.' };
  if (atWar(state, attacker, defender)) return { ok: false, msg: `${nationName(state, attacker)} is already at war with ${nationName(state, defender)}.` };
  const truce = truceBetween(state, attacker, defender);
  if (truce) return { ok: false, msg: `Truce with ${nationName(state, defender)} holds until day ${truce.untilDay}.` };
  const g = normalizeGoal(state, attacker, defender, goal);
  const defenders = [defender];
  const notes = [];
  // Suzerain protection: attacking WAL/MOL brings in the Ottomans.
  const suz = suzerainOf(state, defender);
  if (suz && suz !== attacker && !defenders.includes(suz)) {
    defenders.push(suz);
    notes.push(`${nationName(state, suz)} intervenes as suzerain of ${nationName(state, defender)}.`);
  }
  // Principalities revolting against the Porte: Ottomans get defensive allies.
  if ((attacker === 'WAL' || attacker === 'MOL' || attacker === 'ROM') && defender === 'OTT'
      && suzerainOf(state, attacker) === 'OTT') {
    const allies = Object.values(state.nations)
      .filter(n => n.alive !== false && n.id !== attacker && n.id !== defender && relation(state, n.id, defender) >= 80)
      .sort((a, b) => relation(state, b.id, defender) - relation(state, a.id, defender))
      .slice(0, 2).map(n => n.id);
    for (const id of allies) if (!defenders.includes(id)) defenders.push(id);
    if (allies.length) notes.push(`${allies.map(id => nationName(state, id)).join(', ')} rally to the Porte.`);
    notes.push('Revolt against the suzerain: heavy infamy.');
  }
  const inf = infamyCost(state, attacker, defender, g);
  A.infamy = clamp((A.infamy || 0) + inf, 0, 60);
  const relAfter = clamp(relation(state, attacker, defender) - 60, -200, 200);
  state.relations[`${attacker}|${defender}`] = relAfter;
  state.relations[`${defender}|${attacker}`] = relAfter; // symmetric
  const war = {
    id: newId(state, 'war', null), attackers: [attacker], defenders,
    goals: g ? [g] : [], score: {}, startDay: state.day, battles: [],
    battleScore: 0, blockadeScore: 0,
  };
  state.wars.push(war);
  updateWarScore(state, war);
  const goalText = g ? ` Goal: ${goalLabel(state, g)}.` : '';
  notify(state, `${nationName(state, attacker)} declares war on ${nationName(state, defender)}!${goalText} ${notes.join(' ')}`.trim(), 'war');
  return { ok: true, msg: `War declared.${goalText} ${notes.join(' ')}`.trim(), warId: war.id, infamy: inf };
}
export function goalLabel(state, goal) {
  if (!goal) return 'no stated goal';
  switch (goal.type) {
    case 'annex_state': return `annex ${goal.state || 'border state'} from ${nationName(state, goal.target)}`;
    case 'humiliate': return `humiliate ${nationName(state, goal.target)}`;
    case 'reparations': return `extract reparations from ${nationName(state, goal.target)}`;
    case 'liberate': return `liberate ${nationName(state, goal.target)}${goal.state ? ` (${goal.state})` : ''}`;
    case 'independence': return `win independence from ${nationName(state, goal.target)}`;
    default: return goal.type;
  }
}
export function addWarGoal(state, warId, goal) {
  ensure(state);
  const war = state.wars.find(w => w.id === warId);
  if (!war) return { ok: false, msg: 'War not found.' };
  const g = normalizeGoal(state, goal?.nation || war.attackers[0],
    war.defenders.includes(goal?.nation) ? war.attackers[0] : war.defenders[0], goal);
  if (!g) return { ok: false, msg: 'No goal given.' };
  const side = war.attackers.includes(g.nation) ? war.attackers : war.defenders.includes(g.nation) ? war.defenders : null;
  if (!side) return { ok: false, msg: `${nationName(state, g.nation)} is not in this war.` };
  war.goals.push(g);
  const n = nation(state, g.nation);
  if (n) n.infamy = clamp((n.infamy || 0) + infamyCost(state, g.nation, g.target, g) * 0.7, 0, 60);
  updateWarScore(state, war);
  return { ok: true, msg: `War goal added: ${goalLabel(state, g)}.` };
}
function occupationScore(state, holders, owners) {
  let s = 0;
  for (const p of provincesList(state))
    if (holders.includes(p.controller) && owners.includes(p.owner))
      s += clamp(1 + (p.pop || 0) / 200, 1, 4);
  return Math.min(40, s);
}
function goalControlScore(state, war, side) {
  let s = 0;
  for (const g of war.goals.filter(g => side.includes(g.nation))) {
    if (g.type !== 'annex_state' && g.type !== 'liberate') continue;
    const provs = provincesList(state).filter(p => p.state === g.state);
    if (provs.length && provs.every(p => side.includes(p.controller) || side.includes(p.owner))) s += 12;
    else if (provs.some(p => side.includes(p.controller))) s += 4;
  }
  return Math.min(20, s);
}
// Net score from the attackers' perspective, -100..100; mirrored per participant.
export function updateWarScore(state, war) {
  const occ = occupationScore(state, war.attackers, war.defenders)
            - occupationScore(state, war.defenders, war.attackers);
  const goals = goalControlScore(state, war, war.attackers)
              - goalControlScore(state, war, war.defenders);
  const net = clamp((war.battleScore || 0) + occ + goals + clamp(war.blockadeScore || 0, -10, 10), -100, 100);
  war.score = {};
  for (const id of war.attackers) war.score[id] = Math.round(net * 10) / 10;
  for (const id of war.defenders) war.score[id] = Math.round(-net * 10) / 10;
  return net;
}
export function sideScore(state, war, nationId) {
  const net = updateWarScore(state, war);
  return war.attackers.includes(nationId) ? net : -net;
}
export function peaceOffer(state, warId, fromNation) {
  ensure(state);
  const war = state.wars.find(w => w.id === warId);
  if (!war) return { score: 0, terms: [], acceptable: false, msg: 'War not found.' };
  const fromSide = war.attackers.includes(fromNation) ? war.attackers
                 : war.defenders.includes(fromNation) ? war.defenders : null;
  if (!fromSide) return { score: 0, terms: [], acceptable: false, msg: 'Nation is not in this war.' };
  const oppSide = fromSide === war.attackers ? war.defenders : war.attackers;
  const score = sideScore(state, war, fromNation);
  const years = (state.day - war.startDay) / 365;
  const oppExhaustion = Math.max(...oppSide.map(id => nation(state, id)?.warExhaustion || 0), 0);
  // Winning: demand our goals. Losing: offer to concede theirs (or white peace).
  const terms = score >= -5 ? war.goals.filter(g => fromSide.includes(g.nation))
                            : war.goals.filter(g => oppSide.includes(g.nation));
  const required = terms.reduce((s, g) => s + goalCost(state, g), 0);
  let acceptable;
  if (!terms.length) {
    acceptable = oppExhaustion > 0.25 || score > -15 || years > 2.5;
  } else if (score >= -5) {
    // Opponent concedes when beaten on score, exhausted, or the war drags on.
    acceptable = score >= required - oppExhaustion * 45 - Math.max(0, years - 1) * 4;
  } else {
    acceptable = -score >= required * 0.6 || oppExhaustion > 0.5;
  }
  return { score: Math.round(score * 10) / 10, terms, required: Math.round(required), acceptable };
}
function transferProvince(state, p, toNation) {
  p.owner = toNation; p.controller = toNation; p.occupation = 0; p.occupyingNation = null;
}
function ensureNationEntry(state, id) {
  if (state.nations[id]) return state.nations[id];
  const def = NATIONS[id];
  if (!def) return null;
  state.nations[id] = {
    id, name: def.name || id, color: def.color || '#888', capital: def.capital || null,
    treasury: def.treasury ?? 300, prestige: def.prestige ?? 10, infamy: 0, warExhaustion: 0,
    taxRate: def.taxRate ?? 0.3, tariffRate: 0.1, govSpending: 0.5,
    techs: [...(def.techs || [])], research: null, laws: { ...(def.startingLaws || {}) },
    lawEnactment: null, igs: {}, constructionQueue: [], tradeRoutes: [],
    mobilized: false, modifiers: [], objectivesDone: [], decisionsTaken: [], alive: true,
  };
  return state.nations[id];
}
function applyGoal(state, war, goal) {
  const winner = goal.nation;
  const winnerSide = war.attackers.includes(winner) ? war.attackers : war.defenders;
  const loserSide = winnerSide === war.attackers ? war.defenders : war.attackers;
  const W = nation(state, winner);
  switch (goal.type) {
    case 'annex_state': {
      let provs = provincesList(state).filter(p => p.state === goal.state && loserSide.includes(p.owner));
      if (!provs.length && state.provinces[goal.state] && loserSide.includes(state.provinces[goal.state].owner))
        provs = [state.provinces[goal.state]];
      for (const p of provs) transferProvince(state, p, winner);
      if (W) W.prestige = (W.prestige || 0) + provs.length * 2;
      return provs.length ? `${nationName(state, winner)} annexes ${goal.state} (${provs.length} provinces).`
                          : `Annexation of ${goal.state} yields nothing (already held).`;
    }
    case 'liberate': {
      const recipient = NATIONS[goal.target] || nation(state, goal.target) ? goal.target : winner;
      const entry = ensureNationEntry(state, recipient);
      let provs = provincesList(state).filter(p => p.state === goal.state && loserSide.includes(p.owner));
      if (!provs.length && goal.state && state.provinces[goal.state]) provs = [state.provinces[goal.state]];
      for (const p of provs) transferProvince(state, p, recipient);
      if (entry) {
        entry.alive = true;
        if (!entry.capital || state.provinces[entry.capital]?.owner !== recipient) {
          const biggest = provs.slice().sort((a, b) => (b.pop || 0) - (a.pop || 0))[0];
          if (biggest) entry.capital = biggest.id;
        }
        entry.treasury = (entry.treasury || 0) + 200;
        if (provs.length && !armiesOf(state, recipient).length) {
          const cap = entry.capital || provs[0].id;
          createArmy(state, recipient, cap, [
            makeBrigade(state, defaultUnitType('infantry'), cap),
            makeBrigade(state, defaultUnitType('infantry'), cap),
          ]);
        }
      }
      return `${nationName(state, recipient)} is liberated in ${goal.state || 'its homeland'} (${provs.length} provinces).`;
    }
    case 'humiliate': {
      const L = nation(state, goal.target);
      if (L) L.prestige = Math.max(0, (L.prestige || 0) - 20);
      if (W) W.prestige = (W.prestige || 0) + 10;
      return `${nationName(state, goal.target)} is humiliated (-20 prestige).`;
    }
    case 'independence': {
      if (W) {
        W.suzerain = null;
        if (W.customsUnion === goal.target) W.customsUnion = null;
        W.prestige = (W.prestige || 0) + 15;
      }
      if (Array.isArray(state.pacts)) {
        state.pacts = state.pacts.filter((pact) => !(pact.b === winner
          && ['protectorate', 'dominion', 'puppet', 'colony'].includes(pact.type)));
      }
      return `${nationName(state, winner)} wins independence from ${nationName(state, goal.target)}.`;
    }
    case 'reparations': {
      const L = nation(state, goal.target);
      const amount = L ? clamp((L.treasury || 0) * 0.25, 50, 600) : 0;
      if (L) L.treasury -= amount;
      if (W) W.treasury = (W.treasury || 0) + amount;
      return `${nationName(state, goal.target)} pays £${Math.round(amount)}k in reparations.`;
    }
    default: return '';
  }
}
function evacuateArmies(state, war) {
  const participants = [...war.attackers, ...war.defenders];
  for (const army of Object.values(state.armies)) {
    if (!participants.includes(army.nation)) continue;
    const p = state.provinces[army.province];
    if (!p || canEnter(state, army.nation, p)) continue;
    // March home ignoring (now neutral) borders.
    let best = null;
    for (const q of provincesOwned(state, army.nation)) {
      const path = findPath(state, army.nation, army.province, q.id, { ignoreBorders: true });
      if (path && (!best || path.length < best.length)) best = path;
    }
    if (best?.length) { army.move = { path: best, progress: 0 }; army.evacuating = true; army.stance = 'retreat'; }
    else if (best) army.move = null;
  }
}
export function makePeace(state, warId, opts = {}) {
  ensure(state);
  const idx = state.wars.findIndex(w => w.id === warId);
  if (idx < 0) return { ok: false, msg: 'War not found.', termsApplied: [] };
  const war = state.wars[idx];
  let terms;
  if (Array.isArray(opts.terms)) terms = opts.terms;
  else if (Array.isArray(opts.goals)) terms = opts.goals;
  else if (opts.whitePeace) terms = [];
  else {
    // Enforce the leading side's goals up to what the score can buy.
    const net = updateWarScore(state, war);
    const side = net >= 0 ? war.attackers : war.defenders;
    const oppExhaustion = Math.max(...(net >= 0 ? war.defenders : war.attackers)
      .map(id => nation(state, id)?.warExhaustion || 0), 0);
    let budget = Math.abs(net) + oppExhaustion * 45;
    terms = [];
    for (const g of war.goals.filter(g => side.includes(g.nation))) {
      const c = goalCost(state, g);
      if (c <= budget) { terms.push(g); budget -= c; }
    }
  }
  const applied = terms.map(g => applyGoal(state, war, g)).filter(Boolean);
  // De facto independence: a subject that ends a war against its suzerain
  // clearly ahead (score > 25) is recognized as independent at the peace,
  // even if the formal goal was Dobruja/humiliation rather than independence.
  for (const id of [...war.attackers, ...war.defenders]) {
    const suz = suzerainOf(state, id);
    if (!suz) continue;
    const oppSide = war.attackers.includes(id) ? war.defenders : war.attackers;
    if (!oppSide.includes(suz)) continue;
    if (sideScore(state, war, id) > 25) {
      const n = nation(state, id);
      if (n) {
        n.suzerain = null;
        if (n.customsUnion === suz) n.customsUnion = null;
        n.prestige = (n.prestige || 0) + 12;
      }
      if (Array.isArray(state.pacts)) {
        state.pacts = state.pacts.filter((pact) => !(pact.b === id
          && ['protectorate', 'dominion', 'puppet', 'colony'].includes(pact.type)));
      }
      applied.push(`${nationName(state, id)} is recognized as independent of ${nationName(state, suz)}.`);
    }
  }
  // Truces between every opposing pair, 5 years.
  for (const a of war.attackers) for (const d of war.defenders) {
    state.truces = state.truces.filter(t => !((t.a === a && t.b === d) || (t.a === d && t.b === a)));
    state.truces.push({ a, b: d, untilDay: state.day + 5 * 365 });
  }
  // End battles between participants, send stranded armies home.
  for (const battle of Object.values(state.battles)) {
    const ids = [...battle.attackerArmies, ...battle.defenderArmies];
    if (ids.some(id => state.armies[id] && [...war.attackers, ...war.defenders].includes(state.armies[id].nation))) {
      for (const id of ids) if (state.armies[id]) { state.armies[id].inBattle = null; state.armies[id].riverCrossing = false; }
      delete state.battles[battle.id];
    }
  }
  for (const fleet of Object.values(state.fleets))
    if (fleet.blockading && [...war.attackers, ...war.defenders].includes(fleet.nation)) fleet.blockading = null;
  state.wars.splice(idx, 1);
  evacuateArmies(state, war);
  // Nations stripped of all provinces cease to exist; their armies disband.
  for (const id of [...war.attackers, ...war.defenders]) {
    const n = nation(state, id);
    if (n && n.alive !== false && !provincesOwned(state, id).length) {
      n.alive = false; n.mobilized = false;
      for (const army of armiesOf(state, id)) removeArmy(state, army);
      applied.push(`${nationName(state, id)} ceases to exist.`);
    }
  }
  const headline = `Peace between ${war.attackers.map(id => nationName(state, id)).join(', ')} and ${war.defenders.map(id => nationName(state, id)).join(', ')}.`;
  notify(state, applied.length ? `${headline} ${applied.join(' ')}` : `${headline} Status quo ante bellum.`, 'war');
  return { ok: true, msg: headline, termsApplied: applied };
}

// ---------- battles (Vic2 model) ----------
export function frontWidth(state, province, attNations = [], defNations = []) {
  const base = { plains: 10, desert: 9, hills: 8, forest: 7, marsh: 7, mountains: 4, pass: 3, jungle: 5, tundra: 8 }[terrainKind(province)] ?? 8;
  const tech = Math.max(0, ...[...attNations, ...defNations].map(id => militaryTechCount(state, id)));
  return base + Math.min(4, Math.floor(tech / 3));
}
// Split a side's brigades into front line / back row (artillery) / reserve.
// Infantry & guards hold the front, cavalry fills gaps and flanks, artillery fires from behind.
function deploySide(armies, width) {
  const all = [];
  for (const army of armies) for (const b of army.brigades) if (b.strength > 0) all.push(b);
  const byKind = k => all.filter(b => unitKind(b.type) === k)
    .sort((a, b) => (b.strength * (0.4 + b.org / 100)) - (a.strength * (0.4 + a.org / 100)));
  const front = [], back = [];
  let used = 0;
  const frontage = b => Math.max(0.5, UNIT_TYPES[b.type]?.frontage || 1);
  for (const b of [...byKind('guard'), ...byKind('infantry'), ...byKind('armor'), ...byKind('engineer')]) {
    if (used + frontage(b) > width && front.length) break;
    front.push(b); used += frontage(b);
  }
  let flank = false;
  for (const b of byKind('cavalry')) {
    if (used + frontage(b) > width) { if (front.length >= width - 1) flank = true; break; }
    front.push(b); used += frontage(b);
  }
  for (const b of [...byKind('artillery'), ...byKind('air')]) {
    if (back.length >= width) break;
    back.push(b);
  }
  return { front, back, flank, all };
}
function sideFire(deploy, statKey) {
  const eff = b => (b.strength / 3000) * (0.35 + 0.65 * clamp(b.org / maxOrgOf(b.type), 0, 1));
  let fire = deploy.front.reduce((s, b) => s + unitStat(b.type, statKey) * eff(b), 0);
  fire += deploy.back.reduce((s, b) => s + unitStat(b.type, statKey) * eff(b), 0) * 0.85;
  if (deploy.flank) fire *= 1.15;
  return fire;
}
function applyDamage(deploy, casualties, orgLoss) {
  const targets = [
    ...deploy.front.map(b => ({ b, w: 1 })),
    ...deploy.back.map(b => ({ b, w: 0.35 })),
  ];
  const totalW = targets.reduce((s, t) => s + t.w * (t.b.strength / 3000), 0) || 1;
  let actual = 0;
  for (const t of targets) {
    const share = casualties * (t.w * (t.b.strength / 3000)) / totalW;
    const lost = Math.min(t.b.strength, share);
    t.b.strength -= lost; actual += lost;
    t.b.org = Math.max(0, t.b.org - orgLoss * (t.w === 1 ? 1 : 0.5));
  }
  return actual;
}
function sideOrg(armies) {
  const bs = armies.flatMap(a => a.brigades).filter(b => b.strength > 0);
  return bs.length ? bs.reduce((s, b) => s + b.org, 0) / bs.length : 0;
}
function sideStrength(armies) { return armies.reduce((s, a) => s + armyStrength(a), 0); }
function retreatArmies(state, armies, battleProvince) {
  let surrendered = 0;
  for (const army of armies) {
    // Defeated armies retreat toward friendly territory and the capital;
    // they only surrender when genuinely encircled (no friendly province
    // within 6 hops). A beaten stack must not simply vanish.
    let best = null, bestScore = Infinity;
    const capitalId = nation(state, army.nation)?.capital;
    const capProv = capitalId ? state.provinces[capitalId] : null;
    const seen = new Set([army.province]);
    let frontier = [army.province];
    for (let depth = 0; depth < 6; depth++) {
      const next = [];
      for (const cur of frontier) for (const nb of neighborsOf(state, cur)) {
        if (seen.has(nb)) continue;
        seen.add(nb); next.push(nb);
        const p = state.provinces[nb];
        const friendly = p && (p.controller === army.nation || p.owner === army.nation
          || (isAlly(state, army.nation, p.controller) && !atWar(state, army.nation, p.controller)));
        const hostileHere = Object.values(state.armies).some(a => a.province === nb
          && atWar(state, a.nation, army.nation) && armyStrength(a) > 600);
        if (friendly && !hostileHere) {
          const path = findPath(state, army.nation, army.province, nb, { ignoreBorders: true });
          if (!path) continue;
          const capDist = capProv && isNum(p.x) && isNum(capProv.x)
            ? Math.hypot(p.x - capProv.x, p.y - capProv.y) / 160 : 0;
          const hostileOnPath = path.slice(0, -1).some(id =>
            Object.values(state.armies).some(a => a.province === id
              && atWar(state, a.nation, army.nation) && armyStrength(a) > 600));
          const score = path.length + capDist + (p.owner === army.nation ? 0 : 1.5)
            + (hostileOnPath ? 6 : 0);
          if (score < bestScore) { bestScore = score; best = path; }
        }
      }
      frontier = next;
      if (best && depth >= 2) break; // a couple of hops of choice is enough
    }
    army.inBattle = null; army.riverCrossing = false;
    if (best?.length) {
      army.move = { path: best, progress: 0 };
      army.stance = 'retreat'; army.shattered = true;
      for (const b of army.brigades) b.org = Math.min(Math.max(0, b.org - 18), 8); // rout: org shattered
    } else {
      surrendered += armyStrength(army); // encircled: surrender
      removeArmy(state, army);
    }
  }
  return surrendered;
}
function endBattle(state, battle, attArmies, defArmies, winnerSide) {
  const prov = state.provinces[battle.province];
  // Warscore from casualties inflicted, capped per battle.
  const attNations = [...new Set(attArmies.map(a => a.nation))];
  const defNations = [...new Set(defArmies.map(a => a.nation))];
  for (const war of state.wars) {
    const attIn = attNations.some(id => war.attackers.includes(id)) && defNations.some(id => war.defenders.includes(id));
    const defIn = defNations.some(id => war.attackers.includes(id)) && attNations.some(id => war.defenders.includes(id));
    if (!attIn && !defIn) continue;
    const total = Math.max(1, battle.attCasualties + battle.defCasualties);
    let pts = clamp((battle.defCasualties - battle.attCasualties) / total, -1, 1)
      * clamp(total / 4000, 0.5, 4) * 2;
    if (winnerSide === 'attacker') pts = Math.max(pts, 1.5);
    if (winnerSide === 'defender') pts = Math.min(pts, -1.5);
    war.battleScore = clamp((war.battleScore || 0) + (attIn ? pts : -pts), -60, 60);
    war.battles.push({
      province: battle.province, day: state.day, winner: winnerSide,
      attCasualties: Math.round(battle.attCasualties), defCasualties: Math.round(battle.defCasualties),
    });
    updateWarScore(state, war);
  }
  const involved = [...attNations, ...defNations];
  if (involved.includes(state.player) && prov) {
    const won = (winnerSide === 'attacker' && attNations.includes(state.player)) ||
                (winnerSide === 'defender' && defNations.includes(state.player));
    notify(state, `Battle of ${prov.name} ${winnerSide ? (won ? 'won' : 'lost') : 'ends in mutual retreat'}: ` +
      `${Math.round(battle.attCasualties)} attacker / ${Math.round(battle.defCasualties)} defender casualties.`, 'battle');
  }
  delete state.battles[battle.id];
}
function resolveBattleDay(state, battle) {
  const prov = state.provinces[battle.province];
  const attArmies = battle.attackerArmies.map(id => state.armies[id]).filter(a => a && armyStrength(a) > 0);
  const defArmies = battle.defenderArmies.map(id => state.armies[id]).filter(a => a && armyStrength(a) > 0);
  battle.attackerArmies = attArmies.map(a => a.id);
  battle.defenderArmies = defArmies.map(a => a.id);
  if (!attArmies.length || !defArmies.length) {
    for (const a of [...attArmies, ...defArmies]) { a.inBattle = null; a.riverCrossing = false; }
    endBattle(state, battle, attArmies, defArmies, attArmies.length ? 'attacker' : defArmies.length ? 'defender' : null);
    return;
  }
  const attNations = [...new Set(attArmies.map(a => a.nation))];
  const defNations = [...new Set(defArmies.map(a => a.nation))];
  const width = frontWidth(state, prov, attNations, defNations);
  const att = deploySide(attArmies, width), def = deploySide(defArmies, width);
  const kind = terrainKind(prov);
  const terrainDef = { mountains: 3, pass: 3.5, hills: 2, forest: 1.5, marsh: 1.5, desert: 0, plains: 0, jungle: 2.5, tundra: 0.5 }[kind] ?? 0;
  const river = attArmies.some(a => a.riverCrossing);
  const fort = Math.min(2.5, fortLevel(prov) * 0.8);
  const techDiff = clamp((Math.max(...attNations.map(id => militaryTechCount(state, id)), 0) -
                          Math.max(...defNations.map(id => militaryTechCount(state, id)), 0)) * 0.15, -1.5, 1.5);
  const attDice = Math.floor(rng(state) * 10), defDice = Math.floor(rng(state) * 10);
  const attMod = attDice + generalMod(state, attArmies, 'attack') - terrainDef * 0.5 - (river ? 2 : 0) + techDiff;
  const defCap = state.provinces[nation(state, defNations[0])?.capital];
  const attCap = state.provinces[nation(state, attNations[0])?.capital];
  const homeDefense = prov && defCap && attCap && prov.region &&
    defCap.region === prov.region && attCap.region !== prov.region ? 1 : 0;
  const defMod = defDice + generalMod(state, defArmies, 'defense') + terrainDef + fort + homeDefense - techDiff;
  battle.modifiers = [
    `${kind} (front width ${width})`,
    ...(terrainDef ? [`defender terrain +${terrainDef}`] : []),
    ...(river ? [`river crossing -2 (${attArmies.find(a => a.riverCrossing)?.crossingLabel || 'river'})`] : []),
    ...(fort ? [`fort +${fort.toFixed(1)}`] : []),
    ...(homeDefense ? ['home defense +1'] : []),
    `dice ${attDice} vs ${defDice}`,
  ];
  const mult = m => clamp(0.35 + m * 0.085, 0.12, 1.7);
  const casToDef = sideFire(att, 'attack') * mult(attMod) * 85;
  const casToAtt = sideFire(def, 'defense') * mult(defMod) * 85;
  const orgLoss = (cas, strength) => 1.6 + clamp(cas / Math.max(1, strength), 0, 0.25) * 55;
  battle.defCasualties += applyDamage(def, casToDef, orgLoss(casToDef, sideStrength(defArmies)));
  battle.attCasualties += applyDamage(att, casToAtt, orgLoss(casToAtt, sideStrength(attArmies)));
  battle.attOrg = Math.round(sideOrg(attArmies));
  battle.defOrg = Math.round(sideOrg(defArmies));
  battle.day = state.day;
  // Prune destroyed brigades/armies.
  for (const army of [...attArmies, ...defArmies]) {
    army.brigades = army.brigades.filter(b => b.strength >= 30);
    if (!army.brigades.length && state.armies[army.id]) removeArmy(state, army);
  }
  const attAlive = attArmies.filter(a => state.armies[a.id]);
  const defAlive = defArmies.filter(a => state.armies[a.id]);
  const attBroken = !attAlive.length || sideOrg(attAlive) < 12 ||
    sideStrength(attAlive) < 0.16 * Math.max(1, battle.attInitial || sideStrength(attAlive));
  const defBroken = !defAlive.length || sideOrg(defAlive) < 12 ||
    sideStrength(defAlive) < 0.16 * Math.max(1, battle.defInitial || sideStrength(defAlive));
  if (attBroken || defBroken) {
    let surrendered = 0;
    if (defBroken && defAlive.length) surrendered += retreatArmies(state, defAlive, prov);
    if (attBroken && attAlive.length) surrendered += retreatArmies(state, attAlive, prov);
    if (surrendered) { if (defBroken) battle.defCasualties += surrendered; else battle.attCasualties += surrendered; }
    for (const a of [...attAlive, ...defAlive]) if (state.armies[a.id] && a.inBattle === battle.id && !(attBroken && attAlive.includes(a)) && !(defBroken && defAlive.includes(a))) {
      a.inBattle = null; a.riverCrossing = false; // victors hold the field
    }
    endBattle(state, battle, attArmies, defArmies,
      attBroken && defBroken ? null : defBroken ? 'attacker' : 'defender');
  }
}
function tickBattles(state) {
  // Form battles where hostile armies share a province.
  const byProvince = {};
  for (const army of Object.values(state.armies)) {
    if (armyStrength(army) <= 0) continue;
    if (army.shattered && army.stance === 'retreat' && army.move) continue; // routing home
    (byProvince[army.province] ||= []).push(army);
  }
  for (const [provinceId, armies] of Object.entries(byProvince)) {
    if (armies.length < 2) continue;
    const first = armies[0];
    const sideA = armies.filter(a => a.nation === first.nation || isAlly(state, a.nation, first.nation));
    const sideB = armies.filter(a => atWar(state, a.nation, first.nation));
    if (!sideA.length || !sideB.length) continue;
    const prov = state.provinces[provinceId];
    // Defender: side holding the province, else side that arrived first.
    let defenders, attackers;
    if (sideA.some(a => a.nation === prov?.controller || a.nation === prov?.owner)) { defenders = sideA; attackers = sideB; }
    else if (sideB.some(a => a.nation === prov?.controller || a.nation === prov?.owner)) { defenders = sideB; attackers = sideA; }
    else {
      const avg = s => s.reduce((t, a) => t + (a.enteredDay || 0), 0) / s.length;
      if (avg(sideA) <= avg(sideB)) { defenders = sideA; attackers = sideB; } else { defenders = sideB; attackers = sideA; }
    }
    let battle = Object.values(state.battles).find(b => b.province === provinceId);
    if (!battle) {
      battle = {
        id: newId(state, 'battle', state.battles), province: provinceId,
        attackerArmies: [], defenderArmies: [], day: state.day,
        attCasualties: 0, defCasualties: 0, attOrg: 0, defOrg: 0, modifiers: [],
        attInitial: 0, defInitial: 0,
      };
      state.battles[battle.id] = battle;
      const involved = [...attackers, ...defenders].map(a => a.nation);
      if (involved.includes(state.player))
        notify(state, `Battle joined at ${prov?.name || provinceId}!`, 'battle');
    }
    for (const a of attackers) if (!battle.attackerArmies.includes(a.id) && !battle.defenderArmies.includes(a.id)) {
      battle.attackerArmies.push(a.id); battle.attInitial += armyStrength(a);
    }
    for (const a of defenders) if (!battle.defenderArmies.includes(a.id) && !battle.attackerArmies.includes(a.id)) {
      battle.defenderArmies.push(a.id); battle.defInitial += armyStrength(a);
    }
    for (const a of [...attackers, ...defenders]) { a.inBattle = battle.id; a.move = null; }
  }
  for (const battle of Object.values(state.battles)) resolveBattleDay(state, battle);
}

// ---------- occupation / siege ----------
function tickOccupation(state) {
  const battleProvinces = new Set(Object.values(state.battles).map(b => b.province));
  const byProvince = {};
  for (const army of Object.values(state.armies)) {
    if (army.inBattle || army.move || armyStrength(army) <= 0) continue;
    (byProvince[army.province] ||= []).push(army);
  }
  for (const [provinceId, armies] of Object.entries(byProvince)) {
    if (battleProvinces.has(provinceId)) continue;
    const p = state.provinces[provinceId];
    if (!p) continue;
    // Strongest hostile-to-owner stack sieges; owner/allied stack liberates.
    const occupiers = armies.filter(a => atWar(state, a.nation, p.owner) && p.controller !== a.nation && !isAlly(state, a.nation, p.controller));
    const liberators = armies.filter(a => (a.nation === p.owner || isAlly(state, a.nation, p.owner)) && p.controller !== p.owner && atWar(state, a.nation, p.controller));
    const siegeRate = stack => {
      const brigades = stack.reduce((s, a) => s + a.brigades.length, 0);
      return (0.016 + Math.min(10, brigades) * 0.0045) / (1 + fortLevel(p) * 0.65);
    };
    if (occupiers.length) {
      const lead = occupiers.slice().sort((a, b) => armyStrength(b) - armyStrength(a))[0];
      if (p.occupyingNation && p.occupyingNation !== lead.nation && p.controller === p.owner) p.occupation = 0;
      p.occupyingNation = lead.nation;
      p.occupation = clamp((p.occupation || 0) + siegeRate(occupiers), 0, 1);
      if (p.occupation >= 1) {
        p.controller = lead.nation;
        p.occupation = 1;
        if (lead.nation === state.player || p.owner === state.player)
          notify(state, `${p.name} ${lead.nation === state.player ? 'occupied' : 'has fallen to ' + nationName(state, lead.nation)}.`, 'war');
        for (const war of state.wars) updateWarScore(state, war);
      }
    } else if (liberators.length) {
      p.occupation = clamp((p.occupation || 0) - siegeRate(liberators) * 1.4, 0, 1);
      if (p.occupation <= 0) {
        p.controller = p.owner; p.occupyingNation = null;
        if (p.owner === state.player) notify(state, `${p.name} liberated.`, 'war');
        for (const war of state.wars) updateWarScore(state, war);
      }
    }
  }
}

// ---------- supply, attrition, reinforcement, org ----------
export function supplyLimit(state, province, nationId) {
  if (!province) return 4;
  let limit = 5 + (province.pop || 0) / 55;
  if (hasRailway(province)) limit += 5;
  if (isPort(province)) limit += 4;
  limit += fortLevel(province);
  const kind = terrainKind(province);
  if (kind === 'mountains' || kind === 'pass') limit *= 0.6;
  else if (kind === 'jungle') limit *= 0.55;
  else if (kind === 'desert' || kind === 'marsh' || kind === 'tundra') limit *= 0.75;
  if (nationId && province.controller !== nationId && !isAlly(state, nationId, province.controller)) limit *= 0.7;
  return Math.max(2, limit);
}
function isTropical(p) {
  if (!p) return false;
  const kind = terrainKind(p);
  if (kind === 'jungle' || kind === 'marsh') return true;
  const region = `${p.region || ''}`.toLowerCase();
  return /africa|asia|india|indochina|caribbean|amazon|oceania/.test(region) &&
    !/mountains|tundra/.test(kind);
}
function tickSupplyAndRecovery(state) {
  const byProvince = {};
  for (const army of Object.values(state.armies)) (byProvince[army.province] ||= []).push(army);
  for (const [provinceId, armies] of Object.entries(byProvince)) {
    const p = state.provinces[provinceId];
    if (!p) continue;
    // Attrition per side (allied brigades share the province's supply).
    const sides = [];
    for (const army of armies) {
      let side = sides.find(s => s.nations.some(id => id === army.nation || isAlly(state, id, army.nation)));
      if (!side) { side = { nations: [], armies: [] }; sides.push(side); }
      if (!side.nations.includes(army.nation)) side.nations.push(army.nation);
      side.armies.push(army);
    }
    for (const side of sides) {
      const brigades = side.armies.reduce((s, a) => s + a.brigades.length, 0);
      const limit = supplyLimit(state, p, side.nations[0]);
      if (brigades > limit) {
        const excess = (brigades - limit) / limit;
        const rate = Math.min(0.012, 0.0022 * excess + 0.0006);
        for (const army of side.armies) for (const b of army.brigades) {
          b.strength = Math.max(0, b.strength * (1 - rate));
          b.org = Math.max(0, b.org - 0.25);
        }
      }
    }
    for (const army of armies) {
      const friendly = p.controller === army.nation || isAlly(state, army.nation, p.controller);
      // Tropical disease: underprepared colonial expeditions melt away.
      // Natives (capital in-region) and medicine tech mitigate.
      if (isTropical(p) && !army.inBattle) {
        const cap = state.provinces[nation(state, army.nation)?.capital];
        const native = cap && p.region && cap.region === p.region;
        if (!native) {
          let rate = friendly ? 0.00035 : 0.0009;
          if ((nation(state, army.nation)?.techs || []).includes('medicine')) rate *= 0.45;
          for (const b of army.brigades) {
            b.strength = Math.max(0, b.strength * (1 - rate));
            b.org = Math.max(0, b.org - 0.06);
          }
        }
      }
      const n = nation(state, army.nation);
      for (const b of army.brigades) {
        // Org recovery (training ramp until readyDay, shattered armies recover slowly).
        const cap = maxOrgOf(b.type);
        if (!army.inBattle && b.org < cap) {
          let gain = friendly ? 1.6 : 0.7;
          if (state.day < (b.readyDay || 0)) gain *= 0.55;
          if (army.shattered) gain *= 0.5;
          b.org = Math.min(cap, b.org + gain);
        }
        // Reinforcement from soldier pops at home (fallback: current province),
        // paid in arms. Only in friendly territory, not in battle.
        if (!army.inBattle && friendly && b.strength < 3000 && state.day >= (b.readyDay || 0)) {
          const home = state.provinces[b.home]?.owner === army.nation ? state.provinces[b.home] : p;
          const want = Math.min(36, 3000 - b.strength);
          const cost = (want / 1000) * armsPrice(state) * 0.35;
          if (n && (n.treasury || 0) > -100) {
            const drawn = drawPops(home, want / 1000, ['soldiers', 'farmers', 'laborers']);
            const men = Math.min(want, drawn * 1000);
            if (men > 0) {
              b.strength += men;
              n.treasury -= cost * (men / want);
            }
          }
        }
      }
      army.brigades = army.brigades.filter(b => b.strength >= (army.shattered ? 10 : 30) || b.reserve);
      if (!army.brigades.length && state.armies[army.id]) removeArmy(state, army);
    }
  }
}

// ---------- fleets & blockade (ship classes, WS3) ----------
// Build cost is the goods basket priced at the market (timber/steel/coal/
// artillery...), so wartime shortages make hulls dear. Capital ships take
// buildDays on the slipway (fleet.buildQueue); small hulls commission fast.
export function fleetBuildCost(state, classId, count = 1) {
  const def = SHIP_CLASSES[classId];
  if (!def) return null;
  let goodsCost = 0;
  const goods = {};
  for (const [gid, qty] of Object.entries(def.goods || {})) {
    const price = state.market?.[gid]?.price ?? GOODS[gid]?.basePrice ?? 20;
    goods[gid] = qty * count;
    goodsCost += qty * count * price;
  }
  // Labour/overhead on top of materials, scaled by hull size.
  const total = Math.round((goodsCost * 1.55 + def.hull * 6 * count) * 10) / 10;
  return { total, goods, goodsCost: Math.round(goodsCost * 10) / 10, buildDays: def.buildDays };
}
export function availableShipClasses(state, nationId, provinceId) {
  const n = nation(state, nationId);
  const p = provinceId ? state.provinces?.[provinceId] : null;
  const shipyardLevel = p?.buildings?.shipyard?.level || 0;
  return Object.entries(SHIP_CLASSES).map(([id, def]) => {
    const techOk = !def.tech || (n?.techs || []).includes(def.tech);
    const yardOk = shipyardLevel >= def.shipyard;
    return {
      id, ...def, techOk, yardOk, shipyardLevel,
      cost: fleetBuildCost(state, id, 1)?.total,
      ok: techOk && yardOk,
      reason: !techOk ? `Requires ${TECHS[def.tech]?.name || def.tech}`
        : !yardOk ? `Requires shipyard level ${def.shipyard} (naval base)` : '',
    };
  });
}
function eraDefaultClass(state, nationId) {
  const techs = nation(state, nationId)?.techs || [];
  if (techs.includes('battleships')) return 'cruiser';
  if (techs.includes('ironclads')) return 'ironclad';
  if (techs.includes('naval_steam')) return 'frigate';
  return 'man_o_war';
}
// recruitFleet(state, nation, province[, classId|{classId,count}, count])
// Legacy 3-arg call keeps its shape: 5 era-appropriate hulls, commissioned
// at once (merchant yards + existing stocks). Named-class orders go on the
// slipway for buildDays and consume the class goods basket.
export function recruitFleet(state, nationId, provinceId, classOrOpts, countArg) {
  ensure(state);
  const n = nation(state, nationId), p = state.provinces?.[provinceId];
  if (!n || !p) return { ok: false, msg: 'Nation or province not found.' };
  if (p.owner !== nationId) return { ok: false, msg: `Cannot build ships in ${p.name}: not your province.` };
  if (!isPort(p) && !p.coastal) return { ok: false, msg: `${p.name} has no port.` };
  const legacy = classOrOpts == null;
  const classId = legacy ? eraDefaultClass(state, nationId)
    : typeof classOrOpts === 'string' ? classOrOpts : classOrOpts.classId;
  const count = legacy ? 5
    : clamp(Math.round(countArg ?? (typeof classOrOpts === 'object' ? classOrOpts.count : 1) ?? 1), 1, 12);
  const def = SHIP_CLASSES[classId];
  if (!def) return { ok: false, msg: `Unknown ship class ${classId}.` };
  if (def.tech && !(n.techs || []).includes(def.tech)) {
    return { ok: false, msg: `${def.name} requires ${TECHS[def.tech]?.name || def.tech}.` };
  }
  const shipyardLevel = p.buildings?.shipyard?.level || 0;
  if (!legacy && shipyardLevel < def.shipyard) {
    return { ok: false, msg: `${def.name} requires a shipyard level ${def.shipyard} naval base; ${p.name} has level ${shipyardLevel}.` };
  }
  const priced = fleetBuildCost(state, classId, count);
  const cost = legacy ? Math.min(220, Math.max(120, priced.total * 0.55)) : priced.total;
  if ((n.treasury || 0) < cost) {
    return { ok: false, msg: `Not enough treasury: ${count} x ${def.name} costs £${Math.round(cost)}k (goods: ${Object.entries(priced.goods).map(([g, q]) => `${q.toFixed(1)} ${g}`).join(', ')}).` };
  }
  n.treasury -= cost;
  // Goods demand pressure: laying hulls bids up timber/steel/coal/artillery.
  for (const [gid, qty] of Object.entries(priced.goods)) {
    const m = state.market?.[gid];
    if (m) m.price = clamp(m.price * (1 + qty * 0.004), m.basePrice * 0.25, m.basePrice * 4);
  }
  let fleet = Object.values(state.fleets).find(f => f.nation === nationId && f.province === provinceId && !f.blockading);
  if (!fleet) {
    const id = newId(state, 'fleet', state.fleets);
    fleet = state.fleets[id] = {
      id, nation: nationId, province: provinceId, ships: 0, strength: 100,
      blockading: null, classes: {}, homePort: provinceId, buildQueue: [],
      name: `${nationName(state, nationId)} Fleet ${fleetsOf(state, nationId).length + 1}`,
    };
  }
  migrateFleet(state, fleet);
  if (legacy || def.buildDays <= 130) {
    fleet.classes[classId] = (fleet.classes[classId] || 0) + count;
    fleet.ships = Object.values(fleet.classes).reduce((a, x) => a + x, 0);
    return { ok: true, msg: `${count} x ${def.name} commissioned at ${p.name} (${fleet.ships} ships total, £${Math.round(cost)}k).`, fleetId: fleet.id, cost, classId, count };
  }
  fleet.buildQueue.push({ classId, count, readyDay: state.day + def.buildDays, province: provinceId });
  return { ok: true, msg: `${count} x ${def.name} laid down at ${p.name} (£${Math.round(cost)}k in goods and labour, ready in ~${Math.round(def.buildDays / 30)} months).`, fleetId: fleet.id, cost, classId, count, readyDay: state.day + def.buildDays };
}
export const buildShip = recruitFleet;
// Retire obsolete sail warships once steam/ironclad hulls exist (AI
// transition + player housekeeping). Transports are kept.
export function retireObsoleteShips(state, nationId) {
  ensure(state);
  const techs = nation(state, nationId)?.techs || [];
  const obsolete = techs.includes('ironclads') ? ['man_o_war', 'frigate']
    : techs.includes('naval_steam') ? ['man_o_war'] : [];
  if (!obsolete.length) return { ok: true, retired: 0, msg: 'Nothing obsolete yet.' };
  let retired = 0;
  for (const fleet of fleetsOf(state, nationId)) {
    for (const cid of obsolete) {
      const n = fleet.classes[cid] || 0;
      if (n) { retired += n; delete fleet.classes[cid]; }
    }
    fleet.ships = Object.values(fleet.classes).reduce((a, x) => a + x, 0);
    if (!fleet.ships && !fleet.buildQueue.length) delete state.fleets[fleet.id];
  }
  const n = nation(state, nationId);
  if (n && retired) n.treasury += retired * 9; // scrap + sale to merchants
  return { ok: true, retired, msg: retired ? `${retired} obsolete sail warship(s) retired.` : 'No obsolete hulls.' };
}
export function moveFleet(state, fleetId, provinceId) {
  ensure(state);
  const fleet = state.fleets[fleetId], p = state.provinces?.[provinceId];
  if (!fleet || !p) return { ok: false, msg: 'Fleet or province not found.' };
  if (!p.coastal && !isPort(p)) return { ok: false, msg: `${p.name} is not on the coast.` };
  fleet.province = provinceId;
  fleet.blockading = null;
  if (p.owner === fleet.nation && isPort(p)) fleet.homePort = provinceId;
  const coal = coalingStatus(state, fleet);
  return { ok: true, msg: `Fleet sails to ${p.name}.${coal.inRange ? '' : ` Warning: beyond coaling range (${coal.distance} from ${state.provinces[coal.nearestPort]?.name || 'a friendly port'}); effectiveness ${Math.round(coal.effectiveness * 100)}%.`}`, coaling: coal };
}
export function returnFleetToPort(state, fleetId) {
  ensure(state);
  const fleet = state.fleets[fleetId];
  if (!fleet) return { ok: false, msg: 'Fleet not found.' };
  const ports = friendlyPorts(state, fleet.nation)
    .filter(p => p.owner === fleet.nation)
    .sort((a, b) => (b.buildings?.shipyard?.level || 0) - (a.buildings?.shipyard?.level || 0)
      || (b.pop || 0) - (a.pop || 0));
  const dest = ports[0] || state.provinces[fleet.homePort];
  if (!dest) return { ok: false, msg: 'No friendly port to return to.' };
  fleet.province = dest.id; fleet.blockading = null; fleet.homePort = dest.id;
  return { ok: true, msg: `Fleet returns to ${dest.name} to coal and refit.`, province: dest.id };
}
export function orderBlockade(state, fleetId, provinceId) {
  ensure(state);
  const fleet = state.fleets[fleetId], p = state.provinces?.[provinceId];
  if (!fleet || !p) return { ok: false, msg: 'Fleet or province not found.' };
  if (!p.coastal && !isPort(p)) return { ok: false, msg: `${p.name} is not on the coast.` };
  if (p.owner === fleet.nation) return { ok: false, msg: 'Cannot blockade your own port.' };
  if (!atWar(state, fleet.nation, p.owner))
    return { ok: false, msg: `Blockading ${p.name} requires war with ${nationName(state, p.owner)}.` };
  fleet.blockading = provinceId;
  fleet.province = provinceId; // abstracted sea zone off the port
  const strength = blockadeStrengthOf(state, fleet);
  const coal = coalingStatus(state, fleet);
  return {
    ok: true, blockadeStrength: strength, coaling: coal,
    msg: `${nationName(state, fleet.nation)} fleet blockades ${p.name} (blockade strength ${Math.round(strength * 100)}%${coal.inRange ? '' : ', beyond coaling range - effectiveness falling'}).`,
  };
}
// One day of naval combat between two fleets in the same sea zone.
// Range tells first (battleships/cruisers outrange sail), armor blunts
// guns, speed lets raiders evade loss. Mutates both fleets; returns report.
export function navalCombatRound(state, a, b) {
  migrateFleet(state, a); migrateFleet(state, b);
  const fire = (att, def) => {
    const attRange = Math.max(1, ...classEntries(att).map(([cid]) => SHIP_CLASSES[cid].range));
    const defRange = Math.max(1, ...classEntries(def).map(([cid]) => SHIP_CLASSES[cid].range));
    const defArmor = classEntries(def).reduce((s, [cid, n]) => s + n * SHIP_CLASSES[cid].armor, 0)
      / Math.max(1, def.ships);
    const guns = classEntries(att).reduce((s, [cid, n]) => s + n * SHIP_CLASSES[cid].guns, 0);
    const rangeBonus = 1 + Math.max(0, attRange - defRange) * 0.38;
    const armorFactor = clamp(1.12 - defArmor * 0.105, 0.22, 1.12);
    return guns * rangeBonus * armorFactor
      * (0.35 + 0.65 * (att.strength ?? 100) / 100)
      * coalingStatus(state, att).effectiveness
      * (0.75 + rng(state) * 0.5);
  };
  const dmgToB = fire(a, b), dmgToA = fire(b, a);
  const apply = (fleet, dmg) => {
    // Readiness loss + hull losses once cumulative damage eats a hull.
    // Fast raiders evade: loss weight falls with speed.
    fleet.strength = clamp((fleet.strength ?? 100) - dmg * 0.16, 0, 100);
    fleet._hullDamage = (fleet._hullDamage || 0) + dmg * 0.055;
    let sunk = 0;
    while (fleet._hullDamage >= 4 && fleet.ships > 1) {
      const candidates = classEntries(fleet)
        .map(([cid, n]) => ({ cid, n, w: n * clamp(1.25 - SHIP_CLASSES[cid].speed * 0.085, 0.3, 1.1) * (SHIP_CLASSES[cid].hull / 8) }))
        .sort((x, y) => y.w - x.w);
      const victim = candidates[0];
      if (!victim) break;
      fleet.classes[victim.cid] -= 1;
      if (fleet.classes[victim.cid] <= 0) delete fleet.classes[victim.cid];
      fleet.ships -= 1;
      fleet._hullDamage -= SHIP_CLASSES[victim.cid].hull * 0.55;
      sunk += 1;
    }
    return sunk;
  };
  const sunkB = apply(b, dmgToB);
  const sunkA = apply(a, dmgToA);
  return { dmgToA, dmgToB, sunkA, sunkB, powerA: fleetPower(state, a), powerB: fleetPower(state, b) };
}
function tickFleets(state) {
  for (const p of provincesList(state)) { p.blockaded = false; p.blockadeStrength = 0; }
  for (const fleet of Object.values(state.fleets)) {
    if (!fleet._migrated) migrateFleet(state, fleet);
    // Slipway completions.
    for (let i = fleet.buildQueue.length - 1; i >= 0; i--) {
      const item = fleet.buildQueue[i];
      if (state.day >= item.readyDay) {
        fleet.classes[item.classId] = (fleet.classes[item.classId] || 0) + item.count;
        fleet.ships = Object.values(fleet.classes).reduce((a, x) => a + x, 0);
        fleet.buildQueue.splice(i, 1);
        if (fleet.nation === state.player) {
          notify(state, `${item.count} x ${SHIP_CLASSES[item.classId]?.name || item.classId} commissioned (${fleet.ships} ships in fleet).`, 'military');
        }
      }
    }
    if (!fleet.ships && !fleet.buildQueue.length) { delete state.fleets[fleet.id]; continue; }
    const here = state.provinces[fleet.province];
    const coal = coalingStatus(state, fleet);
    fleet.coaling = coal;
    fleet.effectiveness = coal.effectiveness;
    const inFriendlyPort = here && here.owner === fleet.nation && isPort(here) && !fleet.blockading;
    if (inFriendlyPort) {
      fleet.strength = clamp((fleet.strength ?? 100) + 0.9, 0, 100); // refit/coal/repair
      fleet._hullDamage = Math.max(0, (fleet._hullDamage || 0) - 0.2);
    } else if (!coal.inRange && coal.steamShare > 0) {
      // Beyond coaling range: boilers starve, crews sicken, readiness rots.
      fleet.strength = clamp((fleet.strength ?? 100) - 0.32 * coal.steamShare, 4, 100);
    } else if (!fleet.blockading) {
      fleet.strength = clamp((fleet.strength ?? 100) + 0.12, 0, 100);
    }
    if (!fleet.blockading) continue;
    const p = state.provinces[fleet.blockading];
    if (!p || !atWar(state, fleet.nation, p.owner)) { fleet.blockading = null; continue; }
    const strength = blockadeStrengthOf(state, fleet);
    fleet.blockadeStrength = strength;
    p.blockaded = strength >= 0.12;
    p.blockadeStrength = Math.max(p.blockadeStrength || 0, strength);
    const owner = nation(state, p.owner);
    const raiders = fleet.classes.commerce_raider || 0;
    // Trade/port income hit by blockade strength; raiders add prize-taking
    // (owner loses more, raider nation gains a cut).
    const drain = Math.min(1.15, strength * (0.34 + (p.pop || 0) / 2600) + raiders * 0.035);
    if (owner) owner.treasury = (owner.treasury || 0) - drain;
    if (raiders) {
      const me = nation(state, fleet.nation);
      if (me) me.treasury = (me.treasury || 0) + drain * 0.32;
    }
    const war = warBetween(state, fleet.nation, p.owner);
    if (war) {
      const sign = war.attackers.includes(fleet.nation) ? 1 : -1;
      war.blockadeScore = clamp((war.blockadeScore || 0) + sign * 0.028 * strength, -10, 10);
    }
  }
  // Naval combat: hostile fleets in the same sea zone fight by class.
  const byZone = {};
  for (const fleet of Object.values(state.fleets)) (byZone[fleet.province] ||= []).push(fleet);
  for (const fleets of Object.values(byZone)) {
    for (let i = 0; i < fleets.length; i++) for (let j = i + 1; j < fleets.length; j++) {
      const a = fleets[i], b = fleets[j];
      if (!atWar(state, a.nation, b.nation)) continue;
      if (!state.fleets[a.id] || !state.fleets[b.id]) continue;
      const report = navalCombatRound(state, a, b);
      for (const [fleet, sunk] of [[a, report.sunkA], [b, report.sunkB]]) {
        if (sunk && (fleet.nation === state.player || a.nation === state.player || b.nation === state.player)) {
          notify(state, `Naval action off ${state.provinces[fleet.province]?.name || fleet.province}: ${nationName(state, fleet.nation)} loses ${sunk} ship(s).`, 'military');
        }
        // Broken fleets run for home: readiness gone or hopelessly outgunned.
        const foe = fleet === a ? b : a;
        const hopeless = fleetPower(state, fleet) < fleetPower(state, foe) * 0.22 && fleet.strength < 55;
        if (fleet.strength <= 22 || hopeless) {
          fleet.blockading = null;
          fleet.strength = Math.max(fleet.strength, 30);
          const home = friendlyPorts(state, fleet.nation).filter(p => p.owner === fleet.nation)[0];
          if (home) fleet.province = home.id;
          if (fleet.nation === state.player) notify(state, `Your fleet breaks off and runs for ${home?.name || 'home waters'}.`, 'military');
        }
      }
    }
  }
}

// ---------- daily tick & score ----------
function seedFormedNationArmies(state) {
  // A nation that appears mid-game with land but no army (CSA, Taiping,
  // Mahdist, liberated states...) raises militia at its capital, once.
  state._seededArmies ||= {};
  for (const n of Object.values(state.nations || {})) {
    if (n.alive === false || state._seededArmies[n.id]) continue;
    const provs = provincesOwned(state, n.id);
    if (!provs.length) continue;
    state._seededArmies[n.id] = true;
    if (armiesOf(state, n.id).length) continue;
    const cap = state.provinces[n.capital]?.owner === n.id
      ? state.provinces[n.capital] : provs.slice().sort((a, b) => (b.pop || 0) - (a.pop || 0))[0];
    const count = clamp(Math.round(targetBrigades(state, n.id) * 0.8), 2, 8);
    const inf = defaultUnitType('infantry');
    const brigades = [];
    for (let i = 0; i < count; i++)
      brigades.push(makeBrigade(state, i === count - 1 && count >= 4 ? defaultUnitType('cavalry') : inf,
        cap.id, { org: 44, readyDay: state.day + 20 }));
    const army = createArmy(state, n.id, cap.id, brigades, `${nationName(state, n.id)} Army`);
    const gens = availableGenerals(state, n.id);
    if (gens.length) army.general = gens[0].id;
    if (n.id === state.player) notify(state, `${nationName(state, n.id)} raises ${count} militia brigades.`, 'military');
  }
}
export function tickMilitary(state) {
  ensure(state);
  if (!state._armiesInitialized && !Object.keys(state.armies).length) initArmies(state);
  pruneInvalidGenerals(state); // generals who died / are out of era lose command
  if (state.day % 30 === 0) seedFormedNationArmies(state);
  tickMovement(state);
  tickBattles(state);
  tickOccupation(state);
  tickSupplyAndRecovery(state);
  tickFleets(state);
  // War exhaustion accrual/decay, infamy decay, score refresh, truce cleanup.
  const inWar = new Set(state.wars.flatMap(w => [...w.attackers, ...w.defenders]));
  const occupiedByOwner = {};
  for (const p of provincesList(state))
    if (p.controller !== p.owner) occupiedByOwner[p.owner] = (occupiedByOwner[p.owner] || 0) + 1;
  for (const n of Object.values(state.nations || {})) {
    if (n.alive === false) continue;
    if (inWar.has(n.id)) {
      const occupied = occupiedByOwner[n.id] || 0;
      n.warExhaustion = clamp((n.warExhaustion || 0) + 0.00025 + occupied * 0.00008, 0, 1); // 0..1 scale
    } else {
      n.warExhaustion = clamp((n.warExhaustion || 0) - 0.0006, 0, 1);
    }
    if ((n.infamy || 0) > 0) n.infamy = Math.max(0, n.infamy - 0.004);
  }
  for (const war of state.wars) updateWarScore(state, war);
  state.truces = state.truces.filter(t => t.untilDay > state.day);
  // Wars where a whole side has ceased to exist end quietly.
  for (const war of [...state.wars]) {
    const alive = ids => ids.some(id => nation(state, id)?.alive !== false && provincesOwned(state, id).length);
    if (!alive(war.attackers) || !alive(war.defenders)) makePeace(state, war.id, { whitePeace: true });
  }
}
export function militaryScore(state, nationId) {
  ensure(state);
  let score = 0;
  for (const army of armiesOf(state, nationId))
    for (const b of army.brigades)
      score += (b.strength / 3000) * (0.7 + 0.3 * unitStat(b.type, 'attack')) * (b.reserve ? 0.7 : 1);
  for (const fleet of Object.values(state.fleets))
    if (fleet.nation === nationId) score += fleetPower(state, fleet) / 26; // WS3 class power
  score *= 1 + Math.min(0.3, militaryTechCount(state, nationId) * 0.02);
  if (nation(state, nationId)?.mobilized) score *= 1.1;
  return Math.round(score * 10) / 10;
}
