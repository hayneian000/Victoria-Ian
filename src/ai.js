// Victoria-Ian AI nations. aiTick(state) weekly (engine calls it with settleWeek).
// Goals: keep every nation solvent and developing, make the theatre live
// (unification pressure, Balkan/GP wars), but no death spirals, no suicidal
// constant war, and no instant annexation of WAL/MOL in 1836.
import * as DATA from './data.js';
import * as SIM from './sim.js';
import { startPlay, activePlays, signPact } from './diplomacy.js'; // imperial pressure plays (player-facing), concert pacts
import {
  armiesOf, brigadeCount, armyStrength, armyOrg, militaryScore, atWar, warBetween,
  orderMove, recruitBrigade, assignGeneral, availableGenerals, mobilize, demobilize,
  promoteGeneral, promotionStatus, availableAdmirals, assignAdmiral, // generals worker (round 5)
  declareWar, peaceOffer, makePeace, mergeArmies, targetBrigades, suzerainOf,
  provincesOwned, provincesList, neighborsOf, isAlly, truceBetween, sideScore, addWarGoal, initArmies,
  fleetsOf, fleetPower, recruitFleet, orderBlockade, returnFleetToPort, isSeaEdge,
  retireObsoleteShips, coalingStatus, seaTransportCapacity, moveFleet,
  expeditionAssessment, expeditionRange, friendlyPortDistance, warGoalReachable,
  fleetTransportCapacity, seaChainsOf, findPath, fleetReservedAsConvoy, provDist,
} from './military.js'; // WS3 naval hooks

const BUILDINGS = DATA.BUILDINGS || {};
const TECHS = DATA.TECHS || {};
const LAW_GROUPS = DATA.LAW_GROUPS || {};
const GOODS = DATA.GOODS || {};
const NATIONS_DEF = DATA.NATIONS || {};
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const isNum = v => typeof v === 'number' && Number.isFinite(v);

function rng(state) {
  if (typeof SIM.rng === 'function') { const r = SIM.rng(state); if (isNum(r)) return clamp(r, 0, 0.999999); }
  state.rngState = ((state.rngState || state.seed || 1836) * 1103515245 + 12345) % 2147483648;
  return state.rngState / 2147483648;
}
const yearOf = state => state.date?.y ?? (1836 + Math.floor((state.day || 0) / 365));
let _ownedCache = null, _scoreCache = null, _shortageCache = null, _producerCache = null;
function owned(state, id) {
  if (!_ownedCache) {
    _ownedCache = {};
    for (const p of provincesList(state)) (_ownedCache[p.owner] ||= []).push(p);
  }
  return _ownedCache[id] || [];
}
function milScore(state, id) {
  if (!_scoreCache) _scoreCache = {};
  if (_scoreCache[id] === undefined) _scoreCache[id] = militaryScore(state, id);
  return _scoreCache[id];
}
const popOf = (state, id) => owned(state, id).reduce((s, p) => s + (p.pop || 0), 0);
export function dominantCulture(p) {
  if (!p) return null;
  if (typeof p.culture === 'string') return p.culture;
  const entries = Object.entries(p.cultures || {});
  return entries.length ? entries.sort((a, b) => b[1] - a[1])[0][0] : null;
}
const buildingLevel = b => (isNum(b) ? b : (b?.level ?? 1));
const relationOf = (state, a, b) => state.relations?.[`${a}|${b}`] ?? state.relations?.[`${b}|${a}`] ?? 0;
function setRelation(state, a, b, v) {
  state.relations ||= {};
  const value = clamp(v, -200, 200);
  state.relations[`${a}|${b}`] = value;
  state.relations[`${b}|${a}`] = value; // symmetric
}
const isObserver = state => !state.player || state.player === 'OBSERVER' || !state.nations?.[state.player];
const aiControls = (state, id) => isObserver(state) || state.player !== id;
function outputsOf(def) {
  const o = def?.outputs;
  if (!o) return [];
  if (Array.isArray(o)) return o.map(x => (typeof x === 'string' ? x : x.good || x.id)).filter(Boolean);
  return Object.keys(o);
}
function inputsOf(def) {
  const o = def?.inputs;
  if (!o) return [];
  if (Array.isArray(o)) return o.map(x => (typeof x === 'string' ? x : x.good || x.id)).filter(Boolean);
  return Object.keys(o);
}
function priceRatio(state, good, nationId) {
  // Round-2 market areas: judge shortages by the nation's own market price,
  // not the world average (a cotton glut in America does not help Austria).
  const base = GOODS[good]?.basePrice;
  if (!base) return 1;
  const local = nationId && typeof SIM.marketPrice === 'function'
    ? SIM.marketPrice(state, nationId, good) : null;
  const price = isNum(local) ? local : state.market?.[good]?.price;
  return isNum(price) ? price / base : 1;
}
function shortages(state, nationId) {
  _shortageCache ||= {};
  const key = nationId || '_world';
  if (_shortageCache[key]) return _shortageCache[key];
  _shortageCache[key] = Object.keys(GOODS)
    .filter(g => priceRatio(state, g, nationId) > 1.3)
    .sort((a, b) => priceRatio(state, b, nationId) - priceRatio(state, a, nationId));
  return _shortageCache[key];
}
function producersOf(state, good) {
  _producerCache ||= {};
  if (_producerCache[good]) return _producerCache[good];
  const producers = {};
  for (const p of provincesList(state)) {
    if (!state.nations[p.owner] || state.nations[p.owner].alive === false) continue;
    let amt = p.resources?.[good] || 0;
    for (const bid of Object.keys(p.buildings || {}))
      if (outputsOf(BUILDINGS[bid]).includes(good)) amt += 2;
    if (amt > 0) producers[p.owner] = (producers[p.owner] || 0) + amt;
  }
  return (_producerCache[good] = producers);
}
function callSim(fn, ...args) {
  if (typeof SIM[fn] !== 'function') return null;
  try { return SIM[fn](...args); } catch { return null; }
}

// ---------- nation personality (seeded variance) ----------
// Each nation gets a stable temperament per run, derived from
// hash(seed, nationId) -- not the rng stream, so it is save-safe and does
// not perturb other randomness. This is the principled variance source:
// bold nations declare objective wars sooner and oftener, reformists
// table laws faster, unification drivers push formation earlier, and
// cautious ones drag. Headline outcomes stay majority because windows
// and strength gates are unchanged; only timing/pace move.
function hash01(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967296;
}
export function personalityOf(state, nationId) {
  const seed = state?.seed ?? 1836;
  const boldness = hash01(`${seed}|${nationId}|bold`);
  const reformism = hash01(`${seed}|${nationId}|reform`);
  const drive = hash01(`${seed}|${nationId}|drive`);
  const archetype = boldness > 0.72 ? 'bold' : boldness < 0.28 ? 'cautious'
    : reformism > 0.72 ? 'reformist' : reformism < 0.28 ? 'traditionalist' : 'pragmatic';
  return {
    boldness, reformism, drive, archetype,
    // Formation gate jitter in years: drivers start up to 2y early,
    // laggards up to 3y late (formation still needs its share/window).
    formationJitter: Math.round((0.45 - drive) * 6),
  };
}

// ---------- economy stewardship ----------
function aiBudget(state, n) {
  const treasury = n.treasury || 0;
  const radicals = n.radicals ?? 0;
  const atWarNow = state.wars.some(w => w.attackers.includes(n.id) || w.defenders.includes(n.id));
  let tax = n.taxRate ?? 0.3, tariff = n.tariffRate ?? 0.1, gov = n.govSpending ?? 0.5;
  if (treasury < -300) { tax = Math.min(0.6, tax + 0.06); tariff = Math.min(0.3, tariff + 0.04); gov = Math.max(0.25, gov - 0.1); }
  else if (treasury < 0) { tax = Math.min(0.55, tax + 0.03); }
  else if (treasury > 4000 && radicals > 15) { tax = Math.max(0.16, tax - 0.04); gov = Math.min(0.85, gov + 0.05); }
  else if (treasury > 8000) { tax = Math.max(0.12, tax - 0.04); gov = Math.min(0.9, gov + 0.06); }
  else if (treasury > 3500) { tax = Math.max(0.16, tax - 0.02); gov = Math.min(0.8, gov + 0.03); }
  if (atWarNow && treasury < 500) tax = Math.min(0.6, tax + 0.02);
  if (radicals > 35 && treasury > 0) { tax = Math.max(0.18, tax - 0.05); gov = Math.min(0.85, gov + 0.08); }
  if (callSim('setTax', state, n.id, tax) === null) n.taxRate = tax;
  if (callSim('setTariff', state, n.id, tariff) === null) n.tariffRate = tariff;
  if (callSim('setGovSpending', state, n.id, gov) === null) n.govSpending = gov;
}
function aiResearch(state, n) {
  if (n.research?.id) return;
  const known = new Set(n.techs || []);
  const available = Object.entries(TECHS).filter(([id, t]) => {
    if (known.has(id)) return false;
    const pre = t.prereq ? (Array.isArray(t.prereq) ? t.prereq : [t.prereq]) : [];
    return pre.every(p => known.has(p));
  });
  if (!available.length) return;
  const atWarNow = state.wars.some(w => w.attackers.includes(n.id) || w.defenders.includes(n.id));
  let weights = atWarNow
    ? { military: 3, production: 1.2, society: 0.8 }
    : { production: 2.2, society: 1.4, military: 1.2 };
  if (n.id === 'JPN') weights = { society: 2.8, production: 2.7, military: 1.9 }; // Meiji modernization
  if (n.id === 'ETH') weights = { military: 2.6, society: 1.7, production: 1.3 }; // defensive modernization
  if (n.id === 'SAR' || n.id === 'ITA') weights = { society: 2.0, production: 2.2, military: 1.5 };
  if (n.id === 'PRU' || n.id === 'GER') weights = { production: 2.4, society: 1.3, military: 1.9 }; // general staff + Ruhr
  if (n.id === 'AUS') weights = { production: 2.2, society: 1.7, military: 1.5 }; // dual-monarchy catch-up
  if (n.id === 'ROM' || n.id === 'WAL' || n.id === 'MOL') weights = { society: 2.2, production: 2.0, military: 1.6 };
  if (n.id === 'QIN') weights = { society: 2.2, production: 1.6, military: 1.4 }; // self-strengthening
  if (n.id === 'GBR') weights = { production: 2.6, society: 1.2, military: 1.4 };
  // Prefer cheap, useful-category techs; literacy-poor nations still progress.
  const scored = available.map(([id, t]) => ({
    id, score: (weights[t.category] || 1) * (0.7 + rng(state) * 0.6) / Math.max(1, (t.cost || 1000) / 1000),
  })).sort((a, b) => b.score - a.score);
  const pick = scored[0].id;
  if (callSim('setResearch', state, n.id, pick) === null) n.research = { id: pick, progress: 0 };
}
function aiConstruction(state, n) {
  n.constructionQueue ||= [];
  // Large/GP economies run parallel projects; minors stay at two. This is
  // what lets FRA/AUS/JPN industry keep pace with blobbing neighbours.
  const bigState = popOf(state, n.id) >= 8000 || owned(state, n.id).length >= 12;
  const treasury = n.treasury || 0;
  // State-led industrializers (Meiji Japan, the new unifiers, Austria's
  // catch-up) run a fourth parallel project when the treasury allows.
  const stateLed = ['JPN', 'GER', 'ITA', 'AUS'].includes(n.id) && treasury > 1200;
  const queueLimit = bigState ? (treasury > 6000 ? 5 : stateLed ? 4 : 3) : (treasury > 4000 ? 3 : 2);
  if (n.constructionQueue.length >= queueLimit) return;
  if (treasury < (bigState ? 180 : 250)) return; // never build into bankruptcy
  const provs = owned(state, n.id).filter(p => p.controller === n.id || !p.controller);
  if (!provs.length) return;
  const short = shortages(state, n.id);
  const known = new Set(n.techs || []);
  const candidates = [];
  for (const [bid, def] of Object.entries(BUILDINGS)) {
    if (def.tech && !known.has(def.tech)) continue;
    const cost = def.constructionCost ?? def.cost ?? 200;
    if (cost > treasury * 0.55) continue;
    const outs = outputsOf(def);
    let score = rng(state) * 0.4;
    for (const g of outs) if (short.includes(g)) score += 3 * priceRatio(state, g, n.id);
    for (const g of inputsOf(def)) if (priceRatio(state, g, n.id) > 1.5) score -= 1.2;
    if (/rail/.test(bid)) score += 1.1; // railways pay everywhere
    if (['JPN','ETH','ROM','WAL','MOL','SAR','ITA','GBR','FRA','AUS','GER'].includes(n.id) && /university|arms_factory|construction_sector/.test(bid)) score += 1.3;
    if (['ETH','ROM','AUS','GER','ITA','JPN'].includes(n.id) && /barracks|arms_factory/.test(bid)) score += 0.9; // defensive depth
    if (/port|dock|harbor/.test(bid)) score += 0.5;
    if (!outs.length && !/rail|port|fort|university|school/.test(bid)) score -= 0.5;
    candidates.push({ bid, def, cost, score });
  }
  candidates.sort((a, b) => b.score - a.score);
  const top = candidates[0];
  if (!top || top.score < 0.6) return;
  // Province: resource match for inputs/outputs, then pop; ports need coast.
  const needsCoast = /port|dock|harbor|naval|shipyard/.test(top.bid);
  const pool = provs.filter(p => !needsCoast || p.coastal);
  if (!pool.length) return;
  const scoredProv = pool.map(p => {
    let s = (p.pop || 0) / 100 + rng(state);
    for (const g of [...inputsOf(top.def), ...outputsOf(top.def)])
      if (p.resources?.[g]) s += 2.5;
    const existing = p.buildings?.[top.bid] ? buildingLevel(p.buildings[top.bid]) : 0;
    if (existing >= 5) s -= 10;
    if (n.constructionQueue.some(q => q.province === p.id && q.building === top.bid)) s -= 10;
    return { p, s };
  }).sort((a, b) => b.s - a.s);
  const province = scoredProv[0]?.p;
  if (!province || scoredProv[0].s < -5) return;
  const res = callSim('queueConstruction', state, n.id, province.id, top.bid);
  if (res === null) n.constructionQueue.push({ province: province.id, building: top.bid, progress: 0, cost: top.cost });
}
function aiProductionMethods(state, n) {
  if (rng(state) > 0.35) return;
  const known = new Set(n.techs || []);
  for (const p of owned(state, n.id)) {
    for (const [bid, b] of Object.entries(p.buildings || {})) {
      const pms = BUILDINGS[bid]?.pms;
      if (!Array.isArray(pms) || pms.length < 2) continue;
      const curIdx = isNum(b.pm) ? b.pm : Math.max(0, pms.findIndex(pm => pm.id === b.pm));
      // Best unlocked PM above current whose inputs aren't in shortage.
      for (let i = pms.length - 1; i > curIdx; i--) {
        const pm = pms[i];
        if (pm.tech && !known.has(pm.tech)) continue;
        if (inputsOf(pm).some(g => priceRatio(state, g, n.id) > 1.7)) continue;
        if (callSim('setProductionMethod', state, p.id, bid, pm.id) === null && b && typeof b === 'object') b.pm = pm.id;
        return; // one upgrade per week per nation
      }
    }
  }
}
function aiLaws(state, n, mem) {
  if (n.lawEnactment) return;
  const pers = personalityOf(state, n.id);
  if (state.day - (mem.lastLawDay || -9999) < 240 * (1.35 - pers.reformism * 0.7)) return;
  if (rng(state) > 0.3 * (0.55 + pers.reformism * 0.9)) return;
  n.laws ||= {};
  let best = null;
  for (const [group, gdef] of Object.entries(LAW_GROUPS)) {
    const laws = gdef.laws || [];
    const curIdx = laws.findIndex(l => l.id === n.laws[group]);
    laws.forEach((law, idx) => {
      if (law.id === n.laws[group]) return;
      // Slavery is entrenched where enslaved pops are a real share: AI
      // governments do not peacefully abolish it decades early (that erased
      // the US sectional crisis and Brazil's 1888 arc). Player is unaffected.
      // Abolition becomes AI-plausible only in its historical crisis window;
      // reintroducing the slave trade is never an AI reform.
      if (group === 'slavery') {
        if (law.id === 'slave_trade_allowed') return;
        if (law.id === 'abolition') {
          const provs = owned(state, n.id);
          const pop = Math.max(1, provs.reduce((a, q) => a + (q.pop || 0), 0));
          const slaveShare = provs.reduce((a, q) => a + (q.professions?.slaves || 0), 0) / pop;
          const gate = { USA: 1860, CSA: 1905, BRA: 1882, SPA: 1868, FRA: 1848, POR: 1858, NLD: 1860 }[n.id]
            ?? (slaveShare > 0.03 ? 1855 : 1836);
          if (yearOf(state) < gate) return;
        }
      }
      // Modernizing states reach for schools/conscription first.
      let lawBonus = 0;
      if (n.id === 'JPN' && /public_schools|compulsory_education|universal_conscription/.test(law.id)) lawBonus = 1.2;
      if (n.id === 'ETH' && /universal_conscription|limited_conscription|public_schools/.test(law.id)) lawBonus = 0.9;
      if (['ROM','WAL','MOL'].includes(n.id) && /public_schools|compulsory_education/.test(law.id)) lawBonus = 0.7;
      // Recently-failed laws are off the table (sim failure cooldown),
      // and repeat failures demand ever-stronger support before retry.
      if ((n.lawCooldowns?.[law.id] || 0) > state.day) return;
      const failPenalty = Math.min(3, (n.lawFailures?.[law.id] || 0) * 1.1);
      // Use the sim's own enactment support so the AI does not repeatedly
      // table laws the enactment system will certainly reject.
      let support = typeof SIM.lawSupport === 'function'
        ? SIM.lawSupport(state, n.id, group, law.id) : 0;
      if (idx > curIdx) support += 0.25;
      support += lawBonus - failPenalty;
      // Mass-school reform in a low-literacy absolutist empire is a
      // post-shock programme (Self-Strengthening, Tanzimat, 1860s
      // Russia), not an 1840s AI default: Qing was reaching 59%
      // literacy by 1900 on early school reform + university reach.
      if (group === 'education' && (n.literacy || 0) < 25 && yearOf(state) < 1860
        && ['QIN', 'OTT', 'RUS'].includes(n.id)) return;
      // Don't gut military service mid-war.
      if (/military|service|conscription/.test(group) &&
          state.wars.some(w => w.attackers.includes(n.id) || w.defenders.includes(n.id))) return;
      if (!best || support > best.support) best = { group, lawId: law.id, support };
    });
  }
  if (!best || best.support < 1.2 - pers.reformism * 0.55) return;
  mem.lastLawDay = state.day;
  if (callSim('startLawEnactment', state, n.id, best.group, best.lawId) === null)
    n.lawEnactment = { group: best.group, lawId: best.lawId, progress: 0, support: best.support };
}
function aiTrade(state, n) {
  n.tradeRoutes ||= [];
  if (n.tradeRoutes.length >= 8 || rng(state) > 0.4) return;
  for (const good of shortages(state, n.id)) {
    if (n.tradeRoutes.some(r => r.good === good && r.importing)) continue;
    const producers = producersOf(state, good);
    const partner = Object.entries(producers)
      .filter(([id]) => id !== n.id && !atWar(state, n.id, id)
        && state.nations[id]?.marketId !== n.marketId)
      .sort((a, b) => b[1] - a[1])[0]?.[0];
    if (!partner) continue;
    const res = callSim('createTradeRoute', state, n.id, good, partner, true);
    if (res === null) n.tradeRoutes.push({ good, partner, level: 1, importing: true });
    return;
  }
  // Export surplus: a good cheap in our market but dear abroad earns an
  // export route to the dearest reachable market (venting local gluts is
  // what keeps e.g. Wallachian grain/food prices - and tax receipts - up).
  if (typeof SIM.marketPrice !== 'function') return;
  const surpluses = Object.keys(GOODS)
    .filter(g => priceRatio(state, g, n.id) < 0.72
      && !n.tradeRoutes.some(r => r.good === g && !r.importing))
    .sort((a, b) => priceRatio(state, a, n.id) - priceRatio(state, b, n.id));
  for (const good of surpluses.slice(0, 4)) {
    const local = SIM.marketPrice(state, n.id, good);
    let partner = null, best = local * 1.45;
    for (const other of Object.values(state.nations)) {
      if (!other.alive || other.id === n.id || other.marketId === n.marketId) continue;
      if (other.playable === false || atWar(state, n.id, other.id)) continue;
      const price = SIM.marketPrice(state, other.id, good);
      if (price > best) { best = price; partner = other.id; }
    }
    if (!partner) continue;
    const res = callSim('createTradeRoute', state, n.id, good, partner, false);
    if (res === null) n.tradeRoutes.push({ good, partner, level: 1, importing: false });
    return;
  }
}

// ---------- military stewardship ----------
function aiRecruitAndGenerals(state, n) {
  const armies = armiesOf(state, n.id);
  // Assign generals to leaderless stacks, biggest first. (Generals
  // worker, round 5: when the named pool runs dry the AI promotes from
  // its officer pops like the player - cap/cooldown/cost all apply, so
  // observer balance stays symmetric. Peace: only with a healthy
  // treasury; war: a leaderless stack at -1 a roll is worth the fee.)
  const gens = availableGenerals(state, n.id);
  armies.filter(a => !a.general).sort((a, b) => b.brigades.length - a.brigades.length)
    .forEach((a, i) => { if (gens[i]) assignGeneral(state, a.id, gens[i].id); });
  const aiAtWar = state.wars.some(w => w.attackers.includes(n.id) || w.defenders.includes(n.id));
  const leaderless = armiesOf(state, n.id).filter(a => !a.general && a.brigades.length)
    .sort((a, b) => b.brigades.length - a.brigades.length)[0];
  if (leaderless) {
    const st = promotionStatus(state, n.id, 'general');
    if (st.ok && (aiAtWar || (n.treasury || 0) > st.cost * 2.5))
      promoteGeneral(state, n.id, { assignArmyId: leaderless.id });
  }
  // Admirals: assign the named pool, else promote for the biggest fleet.
  const fleets = fleetsOf(state, n.id).filter(f => !f.admiral)
    .sort((a, b) => (b.ships || 0) - (a.ships || 0));
  if (fleets.length) {
    const adms = availableAdmirals(state, n.id);
    fleets.forEach((f, i) => { if (adms[i]) assignAdmiral(state, f.id, adms[i].id); });
    const stillLeaderless = fleetsOf(state, n.id).filter(f => !f.admiral)
      .sort((a, b) => (b.ships || 0) - (a.ships || 0))[0];
    if (stillLeaderless) {
      const st = promotionStatus(state, n.id, 'admiral');
      if (st.ok && (aiAtWar || (n.treasury || 0) > st.cost * 3))
        promoteGeneral(state, n.id, { kind: 'admiral', assignFleetId: stillLeaderless.id });
    }
  }
  // Merge same-province fragments (keeps supply sane).
  const byProv = {};
  for (const a of armies) if (!a.inBattle && !a.move) (byProv[a.province] ||= []).push(a);
  for (const stacks of Object.values(byProv)) {
    if (stacks.length > 1 && stacks.reduce((s, a) => s + a.brigades.length, 0) <= 12) {
      stacks.sort((a, b) => b.brigades.length - a.brigades.length);
      for (let i = 1; i < stacks.length; i++) mergeArmies(state, stacks[0].id, stacks[i].id);
    }
  }
  const atWarNow = state.wars.some(w => w.attackers.includes(n.id) || w.defenders.includes(n.id));
  const year = yearOf(state);
  const ambitious = (['PRU','SAR'].includes(n.id) && year >= 1848) ||
    (['ROM','SRB','GRE','BUL'].includes(n.id) && year >= 1870) ||
    (n.id === 'GER' || n.id === 'ITA') ||
    (n.id === 'USA' && year >= 1844) || n.id === 'CSA' ||
    (n.id === 'JPN' && year >= 1853) || (n.id === 'QIN' && atWarNow) ||
    (n.id === 'ETH' && year >= 1850) || n.id === 'AUS' || n.id === 'FRA' ||
    (n.id === 'ROM' && year >= 1860);
  // Newly unified / encircled powers keep a real peacetime establishment:
  // Germany and Italy are the concert's latecomers with revanchist or
  // irredentist neighbours on every border, Japan is arming against the
  // treaty powers. (Observer QA: ITA fielded ~half its neighbours' score.)
  const defensive = ['ETH','ROM','AUS','OTT','RUS'].includes(n.id) ? 2
    : ['GER','ITA'].includes(n.id) ? 4
    : (n.id === 'JPN' && year >= 1868) ? 3 : 0;
  // Threat scaling: a strong/hostile neighbour raises the establishment.
  const myScore = milScore(state, n.id);
  let threatMult = 1;
  {
    const neighbours = new Set();
    for (const p of owned(state, n.id)) {
      for (const nb of neighborsOf(state, p.id)) {
        const owner = state.provinces[nb]?.owner;
        if (owner && owner !== n.id && state.nations[owner]?.alive !== false) neighbours.add(owner);
      }
    }
    for (const id of neighbours) {
      const ratio = milScore(state, id) / Math.max(1, myScore);
      if (ratio > 1.15 && relationOf(state, n.id, id) < 40) {
        threatMult = Math.max(threatMult, 1 + clamp((ratio - 1.15) * 0.22, 0, 0.32));
      }
    }
  }
  const target = Math.min(46, Math.round(targetBrigades(state, n.id) * threatMult)
    + (atWarNow ? 4 : 0) + (ambitious ? 2 : 0) + defensive);
  // R6: establishment is effective strength, not brigade shells.
  // Austria fielded 41 brigades at ~1/3 strength in 1860 (mil raw 27
  // vs peers ~90) and the AI, counting shells, never recruited or
  // refilled its way back; by 1880 it had zero brigades. Recruit
  // while effective strength is short, capping shell count so supply
  // limits are not blown by hollow stacks.
  const standingBrigades = armiesOf(state, n.id)
    .reduce((s, a) => s + a.brigades.filter(b => !b.reserve).length, 0);
  const standing = armiesOf(state, n.id)
    .reduce((s, a) => s + a.brigades.filter(b => !b.reserve)
      .reduce((x, b) => x + Math.min(1, (b.strength || 0) / 3000), 0), 0);
  if (standing >= target || standingBrigades >= target * 1.35 + 6) return;
  // Majors below establishment recruit on credit rather than leaving the
  // frontier empty; minors still avoid bankruptcy recruiting.
  const major = popOf(state, n.id) >= 8000 || ['OTT','RUS','AUS','FRA','GBR','PRU','GER','ITA','JPN'].includes(n.id);
  const treasuryFloor = atWarNow ? -600 : major && standing < target * 0.75 ? -900 : 200;
  if ((n.treasury || 0) < treasuryFloor) return;
  const provs = owned(state, n.id)
    .filter(p => p.controller === n.id || !p.controller)
    .sort((a, b) => ((b.professions?.soldiers || 0) + (b.pop || 0) / 50) - ((a.professions?.soldiers || 0) + (a.pop || 0) / 50));
  if (!provs.length) return;
  // Keep combined arms: ~20% artillery, ~20% cavalry.
  const all = armiesOf(state, n.id).flatMap(a => a.brigades);
  const kindShare = re => all.length ? all.filter(b => re.test(b.type)).length / all.length : 0;
  let type = 'infantry';
  if (all.length >= 4 && kindShare(/artiller|cannon/) < 0.18) type = 'artillery';
  else if (all.length >= 4 && kindShare(/cavalry|hussar|dragoon/) < 0.18) type = 'cavalry';
  recruitBrigade(state, n.id, provs[0].id, type);
}
function nearestProvince(state, fromId, candidates) {
  // BFS distance over the adjacency graph (ignoring borders for target choice).
  const dist = { [fromId]: 0 };
  const queue = [fromId];
  while (queue.length) {
    const cur = queue.shift();
    for (const nb of neighborsOf(state, cur)) {
      if (nb in dist) continue;
      dist[nb] = dist[cur] + 1;
      queue.push(nb);
    }
  }
  return candidates.slice().sort((a, b) => (dist[a] ?? 999) - (dist[b] ?? 999))[0] || null;
}
// Peacetime positioning: idle stacks garrison threatened frontiers (Ottoman
// Balkan army, Russian western border, Austrian Carpathian/Italian fronts)
// instead of sitting wherever they were recruited. One stack stays home.
function aiGarrison(state, n, mem) {
  if (state.wars.some(w => w.attackers.includes(n.id) || w.defenders.includes(n.id))) return;
  if (state.day - (mem.lastGarrisonDay || -99999) < 56) return;
  mem.lastGarrisonDay = state.day;
  const armies = armiesOf(state, n.id).filter(a => !a.inBattle && !a.move && a.brigades.length);
  if (armies.length < 2) return;
  const mine = owned(state, n.id);
  // Memoized per call (sort comparator was recomputing it O(n log n)
  // times); sea links and subjects count for less, as in initArmies.
  const threatCache = new Map();
  const threatOf = (p) => {
    if (threatCache.has(p.id)) return threatCache.get(p.id);
    let threat = 0;
    const seen = new Set();
    for (const nb of neighborsOf(state, p.id)) {
      if (isSeaEdge(p.id, nb)) continue;
      const owner = state.provinces[nb]?.owner;
      if (!owner || owner === n.id || owner === 'UNC' || seen.has(owner)
        || state.nations[owner]?.alive === false) continue;
      seen.add(owner);
      let t = 1 + milScore(state, owner) / 14
        + Math.max(0, -relationOf(state, n.id, owner)) / 30;
      if (suzerainOf(state, owner) === n.id) t *= 0.55;
      else if (suzerainOf(state, n.id) === owner) t *= 0.7;
      threat += t;
    }
    threatCache.set(p.id, threat);
    return threat;
  };
  const frontier = mine.filter(p => threatOf(p) > 0)
    .sort((a, b) => threatOf(b) - threatOf(a));
  if (!frontier.length) return;
  const capital = n.capital;
  // Desired posts: capital + top frontier provinces, spread out.
  const posts = [];
  if (capital && state.provinces[capital]?.owner === n.id) posts.push(capital);
  for (const p of frontier) {
    if (posts.length >= armies.length) break;
    if (!posts.includes(p.id)) posts.push(p.id);
  }
  const occupiedPosts = new Set(armies.map(a => a.province));
  const freePosts = posts.filter(id => !occupiedPosts.has(id));
  if (!freePosts.length) return;
  // Move stacks sitting in the interior (or doubling a post) to free posts.
  const postCounts = {};
  for (const a of armies) postCounts[a.province] = (postCounts[a.province] || 0) + 1;
  for (const army of armies) {
    if (!freePosts.length) break;
    const here = state.provinces[army.province];
    const interior = !here || threatOf(here) === 0;
    const doubling = postCounts[army.province] > 1 && army.province !== capital;
    if (!interior && !doubling) continue;
    if (army.province === capital && postCounts[capital] <= 1) continue;
    const dest = nearestProvince(state, army.province, freePosts);
    if (dest && dest !== army.province) {
      const res = orderMove(state, army.id, dest);
      if (res?.ok) {
        freePosts.splice(freePosts.indexOf(dest), 1);
        postCounts[army.province]--;
      }
    }
  }
}
// Overseas expedition discipline (round 5): the AI must not order hopeless
// transoceanic invasions (Qing -> London in the Opium Wars). An army may be
// sent across the sea against an enemy only if the landing is in expedition
// range, lift is present or stageable, naval supremacy/steam parity holds
// (expeditionAssessment), and a home garrison remains behind.
function aiExpeditionOk(state, n, army, destId) {
  const dest = state.provinces[destId];
  if (!dest) return false;
  const path = findPath(state, n.id, army.province, destId);
  if (!path) return false;
  const chains = seaChainsOf(state, army.province, path);
  if (!chains.length) return true; // land march
  const ocean = Math.max(...chains.map(c => c.dist)) > 80;
  const hostileLanding = dest.owner !== n.id && !isAlly(state, n.id, dest.owner);
  if (ocean && hostileLanding) {
    const assess = expeditionAssessment(state, army, destId);
    // no-lift is stageable (fleet sails to the embark port); the rest are not.
    if (!assess.ok && assess.code !== 'no-lift') return false;
    // Do not land into a massed defender: blockade and wait for the coast
    // to thin out (or pick a weaker landing) instead of feeding brigades
    // into a prepared beachhead defence piecemeal.
    const defenders = armiesOf(state, dest.owner)
      .filter(a => a.province === destId)
      .reduce((sum, a) => sum + armyStrength(a), 0);
    if (defenders > armyStrength(army) * 1.35) return false;
    // Home reserve: do not strip the capital region for an ocean expedition
    // unless mobilized (reserves garrison the capital) or already overseas.
    const cap = state.provinces[n.capital];
    const armyHome = cap && state.provinces[army.province]?.region === cap.region;
    if (armyHome && !n.mobilized) {
      const remaining = armiesOf(state, n.id)
        .filter(a => a.id !== army.id && state.provinces[a.province]?.region === cap.region)
        .reduce((sum, a) => sum + a.brigades.length, 0);
      if (remaining < 2) return false;
    }
  }
  return true;
}
// Order a move; if it fails only for want of a transport fleet at the embark
// shore, stage one: sail the best idle transport fleet there and march the
// army to the port meanwhile. Returns the orderMove result (or staging note).
function aiTryMove(state, n, army, destId) {
  const res = orderMove(state, army.id, destId);
  if (res.ok || res.code !== 'no-lift') return res;
  const chain = (res.seaChains || [])[0];
  if (!chain) return res;
  // Stage the nearest unreserved transport fleet - never the home fleet at
  // the capital in wartime, and never a fleet already reserved as another
  // army's convoy (that theft cancelled the London expedition every week).
  const atWarNow = state.wars.some(w => w.attackers.includes(n.id) || w.defenders.includes(n.id));
  const fleet = fleetsOf(state, n.id)
    .filter(f => !f.blockading && !f.sail && !f.embarkedArmyId
      && !fleetReservedAsConvoy(state, f.id) && fleetTransportCapacity(f) >= 1
      && !(atWarNow && f.province === n.capital))
    .sort((a, b) => provDist(state, a.province, chain.embark) - provDist(state, b.province, chain.embark))[0];
  if (!fleet) return res;
  if (fleet.province !== chain.embark) {
    const sail = moveFleet(state, fleet.id, chain.embark);
    if (!sail.ok) return res;
  }
  // March to the embark port while the transports sail (land leg only).
  if (army.province !== chain.embark) {
    const toPort = orderMove(state, army.id, chain.embark);
    if (toPort.ok) return { ok: true, staging: true, msg: `staging at ${chain.embark}` };
  }
  return { ok: true, staging: true, msg: `waiting for transports at ${chain.embark}` };
}
function aiWarConduct(state, n) {
  const myWars = state.wars.filter(w => w.attackers.includes(n.id) || w.defenders.includes(n.id));
  if (!myWars.length) {
    if (n.mobilized) demobilize(state, n.id);
    return;
  }
  // Mobilize for big or losing wars.
  if (!n.mobilized && (n.treasury || 0) > -400) {
    const enemyStrength = myWars.reduce((s, w) => {
      const foes = w.attackers.includes(n.id) ? w.defenders : w.attackers;
      return s + foes.reduce((t, id) => t + milScore(state, id), 0);
    }, 0);
    const losing = myWars.some(w => sideScore(state, w, n.id) < -8);
    if (losing || enemyStrength > milScore(state, n.id) * 0.85) mobilize(state, n.id);
  }
  const foeNations = [...new Set(myWars.flatMap(w => w.attackers.includes(n.id) ? w.defenders : w.attackers))];
  const goalProvinces = [];
  for (const w of myWars) for (const g of w.goals) {
    if (g.nation !== n.id || (g.type !== 'annex_state' && g.type !== 'liberate')) continue;
    for (const p of provincesList(state))
      if (p.state === g.state && foeNations.includes(p.owner) && p.controller !== n.id) goalProvinces.push(p.id);
  }
  const occupiedOwn = owned(state, n.id).filter(p => p.controller !== n.id).map(p => p.id);
  const foeArmies = foeNations.flatMap(id => armiesOf(state, id));
  // Prefer the foe's provinces bordering OUR territory (incl. sea links to
  // our bases, e.g. Hong Kong facing Singapore) over a subject ally's land
  // border (Britain marching over the Himalayas from India instead of
  // sailing to the China coast).
  const foeBorderOwn = provincesList(state)
    .filter(p => foeNations.includes(p.owner) && neighborsOf(state, p.id)
      .some(id => state.provinces[id]?.owner === n.id))
    .map(p => p.id);
  const foeBorder = foeBorderOwn.length ? foeBorderOwn : provincesList(state)
    .filter(p => foeNations.includes(p.owner) && neighborsOf(state, p.id)
      .some(id => { const q = state.provinces[id]; return q && (q.owner === n.id || isAlly(state, n.id, q.owner)); }))
    .map(p => p.id);
  const capital = n.capital && state.provinces[n.capital]?.owner === n.id ? n.capital : owned(state, n.id)[0]?.id;

  for (const army of armiesOf(state, n.id)) {
    if (army.inBattle || army.move) continue;
    const org = armyOrg(army);
    if (army.shattered || org < 22 || armyStrength(army) < 900) {
      if (capital && army.province !== capital) aiTryMove(state, n, army, capital);
      continue;
    }
    // Tiny fragments consolidate toward the biggest friendly stack.
    if (army.brigades.length <= 1) {
      const big = armiesOf(state, n.id).filter(a => a.id !== army.id && a.brigades.length >= 3)
        .sort((a, b) => b.brigades.length - a.brigades.length)[0];
      if (big && big.province !== army.province && aiExpeditionOk(state, n, army, big.province)) {
        aiTryMove(state, n, army, big.province); continue;
      }
    }
    let targets = occupiedOwn.length ? occupiedOwn
      : goalProvinces.length ? goalProvinces
      : foeBorder;
    // Engage a foe stack we can beat; avoid stronger ones.
    const beatable = foeArmies
      .filter(a => armyStrength(a) < armyStrength(army) * 1.05 && a.province !== army.province)
      .map(a => a.province);
    if (!occupiedOwn.length && !goalProvinces.length && beatable.length && rng(state) < 0.6)
      targets = beatable;
    // Expedition discipline: drop targets that need a hopeless ocean
    // crossing (out of range / steam gap / naval inferiority / no home
    // reserve). If that empties the list, defend the coast instead: garrison
    // own coastal provinces facing the foe, or the capital.
    targets = targets.filter(id => id === army.province || aiExpeditionOk(state, n, army, id));
    if (!targets.length) {
      // Whole coast, not only the province facing the foe: otherwise every
      // stack piles into Hong Kong and the rest of the coast is bare.
      const facing = owned(state, n.id)
        .filter(p => (p.coastal || p.port) && neighborsOf(state, p.id)
          .some(id => foeNations.includes(state.provinces[id]?.owner)))
        .map(p => p.id);
      const allCoast = owned(state, n.id)
        .filter(p => p.coastal || p.port).map(p => p.id);
      const coast = [...new Set([...facing, ...allCoast])];
      targets = coast.length ? coast : (capital ? [capital] : []);
    }
    if (!targets.length) continue;
    // Do not pile the whole army into one coastal province (Qing massing 30
    // brigades at Hong Kong starves itself and leaves the rest of the coast
    // bare): if a target already holds a big friendly stack, prefer another.
    const friendlyAt = id => armiesOf(state, n.id)
      .filter(a => a.id !== army.id && a.province === id)
      .reduce((sum, a) => sum + a.brigades.length, 0);
    const uncrowded = targets.filter(id => friendlyAt(id) < 11);
    if (uncrowded.length) targets = uncrowded;
    const dest = nearestProvince(state, army.province, targets);
    if (dest && dest !== army.province) {
      const res = aiTryMove(state, n, army, dest);
      if (!res.ok && capital && army.province !== capital && rng(state) < 0.3)
        aiTryMove(state, n, army, capital); // regroup rather than sit stranded
    }
  }
  // Balkan liberation: winning a war vs the Porte after 1876, demand a
  // Bulgarian (later Albanian) successor state instead of just annexing.
  for (const war of myWars) {
    const foes = war.attackers.includes(n.id) ? war.defenders : war.attackers;
    if (!foes.includes('OTT') || war.attackers.includes('OTT')) continue;
    const year = yearOf(state);
    // No ALB liberation goal: Albania's capital is Cetinje (representing
    // Shkoder) in the Montenegro state held by MNE, and no Ottoman province
    // is Albanian on this map - a 'Macedonia' goal would misassign Skopje.
    const successor = year >= 1876 && !state.nations.BUL?.alive ? { id: 'BUL', state: 'Bulgaria' } : null;
    if (successor && sideScore(state, war, n.id) > 8 &&
        !war.goals.some(g => g.type === 'liberate' && g.target === successor.id) &&
        provincesList(state).some(p => p.state === successor.state && p.owner === 'OTT')) {
      addWarGoal(state, war.id, { nation: n.id, type: 'liberate', target: successor.id, state: successor.state });
    }
  }
  // Peace: accept when losing/exhausted; enforce goals when clearly winning.
  for (const war of myWars) {
    const offer = peaceOffer(state, war.id, n.id);
    const years = (state.day - war.startDay) / 365;
    const exhausted = (n.warExhaustion || 0) > (n.id === 'OTT' ? 0.35 : 0.55); // overextended Porte folds sooner
    const wantPeace = (offer.score < -18) || (exhausted && offer.score < 10) ||
      (years > 3 && offer.score < 12) || (offer.terms.length && offer.score > offer.required + 12) ||
      // Long colonial wars settled by blockade pressure: after ~2.5 years a
      // clear score lead enforces terms instead of stalemating forever
      // (Opium War shape: indemnity/treaty terms, not annexation).
      (years > 2.5 && offer.acceptable && Math.abs(offer.score) > 4);
    if (wantPeace && (offer.acceptable || offer.score < -35 || exhausted)) {
      makePeace(state, war.id, { terms: offer.terms });
    }
  }
}

// ---------- long-term objectives & opportunistic war ----------
// Explicit national goals so observer runs tend toward plausible history:
// German/Italian unification, Romanian union + independence, Ottoman Balkan
// collapse, Austria surviving under pressure, GP balancing vs runaways.
// All probabilistic and strength-gated: a player (or luck) can derail them.
const GERMAN_MINORS = ['BAV', 'SAX', 'HAN', 'WUR'];
const ITALIAN_MINORS = ['TUS', 'PAP', 'SIC'];
const BALKAN_STATES = ['SRB', 'GRE', 'MNE', 'BUL', 'ALB', 'ROM'];
const GREAT_POWERS = ['GBR', 'FRA', 'PRU', 'GER', 'AUS', 'RUS'];

function ottDistracted(state) {
  // Porte already fighting a GP, or several foes at once: Balkan window opens.
  const wars = state.wars.filter(w => w.attackers.includes('OTT') || w.defenders.includes('OTT'));
  const foes = new Set(wars.flatMap(w => w.attackers.includes('OTT') ? w.defenders : w.attackers));
  return [...foes].some(id => GREAT_POWERS.includes(id)) || foes.size >= 2 ||
    (state.nations.OTT?.warExhaustion || 0) > 0.3;
}
// Returns {bonus, minRatio, probMult, goalState?} or {forbidden:true} or null.
// Exported for regression tests (concert reluctance toward GP cores).
export function objectiveInfo(state, n, targetId) {
  const year = yearOf(state);
  const me = n.id;
  // The Porte does not annex its own suzerain principalities; it defends/reforms.
  if (me === 'OTT') {
    if (['WAL', 'MOL', 'SRB'].includes(targetId)) return { forbidden: true };
    return { bonus: -2, minRatio: 2.5, probMult: 0.05 }; // defensive/reformist Porte
  }
  // Wallachia/Moldavia: union first, no fratricide; independence when backed.
  if ((me === 'WAL' && targetId === 'MOL') || (me === 'MOL' && targetId === 'WAL'))
    return { forbidden: true };
  if ((me === 'WAL' || me === 'MOL') && targetId === 'OTT') {
    if (year < 1870 || !ottDistracted(state)) return { forbidden: true };
    return { bonus: 2, minRatio: 0.25, probMult: 1.2, goalType: 'independence' };
  }
  // Reconquest of revolutionary secessions: a state does not accept a
  // REV_* breakaway of its own core as a permanent neighbour (observer
  // QA: bankrupt Italy watched REV_ITA states keep Milan/Rome/Naples for
  // decades because the treasury gate blocked every reconquest war).
  if (targetId.startsWith('REV_')) {
    const parent = targetId.split('_')[1];
    if (parent === me) return { bonus: 2.6, minRatio: 0.45, probMult: 3.2 };
    return { bonus: -2, minRatio: 2.4, probMult: 0.04 }; // neighbours do not partition a revolution
  }
  if (me.startsWith('REV_')) return { bonus: -1.2, minRatio: 1.9, probMult: 0.08 };
  // ---- Protected targets: resistance, guarantees, satiation ----
  // Native/resistance states are not cheap annexation fodder. Only their
  // historical invader, in its window, gets a plausible (not cheap) war;
  // everyone else faces mountain/forest resistance and GP reluctance.
  const reluctant = { bonus: -2, minRatio: 2.4, probMult: 0.04 };
  if (targetId === 'ETH') {
    if (me === 'ITA' && year >= 1893) return { bonus: 1.1, minRatio: 1.15, probMult: 0.75 }; // Adwa can fail it
    return reluctant;
  }
  if (targetId === 'ZUL') {
    if (me === 'GBR' && year >= 1878) return { bonus: 1.5, minRatio: 0.85, probMult: 1.3 };
    return reluctant;
  }
  if (targetId === 'SOK') return me === 'GBR' && year >= 1898 ? { bonus: 1.2, minRatio: 1, probMult: 1 } : reluctant;
  if (targetId === 'MAD') return me === 'FRA' && year >= 1883 ? { bonus: 1.3, minRatio: 0.9, probMult: 1.1 } : reluctant;
  if (targetId === 'MOR') return year >= 1900 && ['FRA','SPA'].includes(me) ? { bonus: 1.2, minRatio: 1, probMult: 1 } : reluctant;
  if (targetId === 'LBR') return reluctant;
  if (targetId === 'TRV') return me === 'GBR' && year >= 1898 ? { bonus: 1.4, minRatio: 0.9, probMult: 1.2 } : reluctant;
  // Romania + principalities: GP guarantees / buffer status. Nobody eats
  // them in peacetime unless they have become a runaway (infamy) themselves.
  if (['ROM','WAL','MOL'].includes(targetId) && year < 1900 &&
      (state.nations[targetId]?.infamy || 0) < 25) return reluctant;
  // Egypt: the Suez isthmus is a European question, not free real estate,
  // until the 1882 occupation window (Mahdist revolt excepted).
  if (targetId === 'EGY' && me !== 'MAH') {
    if (me === 'GBR' && year >= 1880) return { bonus: 1.6, minRatio: 0.7, probMult: 1.4 };
    if (year < 1880) return { bonus: -1.8, minRatio: 2.2, probMult: 0.05 };
  }
  // Austria: defensive empire, not a carcass. Plausible wars only: Prussia
  // 1864-70, Piedmont/Italy while Vienna holds Italian land, France 1859-66.
  if (targetId === 'AUS' && year < 1900) {
    if ((me === 'PRU' || me === 'GER') && year >= 1864 && year <= 1871)
      return { bonus: 1.4, minRatio: 0.72, probMult: 1.1, goalType: 'humiliate' }; // 1866: expel, don't amputate
    if (['SAR','ITA'].includes(me) && year >= 1858 &&
        owned(state, 'AUS').some(q => ['milan','venice','trieste'].includes(q.id)))
      return { bonus: 1.5, minRatio: 0.8, probMult: 1.2 }; // not at 2:3 odds: a lost Venetia war bankrupts Italy
    if (me === 'FRA' && year >= 1858 && year <= 1866) return { bonus: 0.9, minRatio: 0.9, probMult: 0.7, goalType: 'humiliate' };
    return reluctant;
  }
  // France: only the 1870 German war is a plausible annexation war; after
  // that Bismarckian satiation + balance-of-power reluctance protect it.
  if (targetId === 'FRA' && year < 1900 && (state.nations.FRA?.infamy || 0) < 25) {
    if (['PRU','GER'].includes(me) && year >= 1868 && year <= 1872)
      return { bonus: 1.2, minRatio: 0.8, probMult: 0.9 };
    return reluctant;
  }
  // Unification fodder is reserved for the unifier: third parties do not
  // eat the German/Italian minors (or Sardinia) out from under unification.
  if (GERMAN_MINORS.includes(targetId) && !['PRU','GER'].includes(me) && year < 1900) return reluctant;
  if (ITALIAN_MINORS.includes(targetId) && !['SAR','ITA'].includes(me) && year < 1900) return reluctant;
  if (targetId === 'SAR' && year < 1870) return reluctant;
  // Satiated unifiers: post-1871 Germany / post-Rome Italy do not keep
  // launching annexation wars at GP neighbours (that ate France/Austria).
  if (me === 'GER' && year >= 1872 && ['FRA','AUS','RUS','ROM','BEL','NLD','DEN','SWI','SPA','POR'].includes(targetId))
    return { bonus: -1.8, minRatio: 2.2, probMult: 0.05 };
  if (me === 'ITA' && year >= 1871 && ['FRA','AUS'].includes(targetId) &&
      !owned(state, targetId).some(q => ['venice','trieste','milan'].includes(q.id)))
    return { bonus: -1.6, minRatio: 2, probMult: 0.07 };
  // French revanchism waits for an alliance: no solo suicide wars on Germany.
  if (me === 'FRA' && ['PRU','GER'].includes(targetId) && year > 1872)
    return { bonus: -1.2, minRatio: 1.7, probMult: 0.12 };
  // Germany / Italy as targets: the same concert reluctance that already
  // protects France, Austria and Romania. A unified Germany or Italy is a
  // great power whose core provinces are not annexation fodder for every
  // neighbour in rotation (observer QA r2: GER/ITA formed in 10/10 seeds
  // then were eaten state-by-state to 0-7 provinces by 1900, because no
  // target rule covered them and Russia/Spain/Denmark/Balkan states fell
  // through to generic opportunistic war). Plausible exceptions keep their
  // windows: the 1870 Franco-German war, the 1866 Austro-Prussian war,
  // Austria holding Lombardy against Italy. A runaway unifier (high
  // infamy or a blob well past its national core) forfeits the protection
  // and invites GP balancing, so a player-style conqueror GER/ITA can
  // still be cut down; the player themselves is never bound by this.
  if ((targetId === 'GER' || targetId === 'ITA') && year < 1900) {
    const t = state.nations[targetId];
    const coreLimit = targetId === 'GER' ? 30 : 22;
    const runaway = (t?.infamy || 0) >= 25 || owned(state, targetId).length >= coreLimit;
    if (runaway && GREAT_POWERS.includes(me))
      return { bonus: 1.2, minRatio: 0.75, probMult: 1.0, goalType: 'humiliate' };
    if (targetId === 'GER') {
      if (me === 'FRA' && year >= 1868 && year <= 1872)
        return { bonus: 1.0, minRatio: 0.85, probMult: 0.8 };
      if (me === 'AUS' && year >= 1864 && year <= 1871)
        return { bonus: -0.3, minRatio: 1.25, probMult: 0.4, goalType: 'humiliate' };
      if (me === 'DEN' && year <= 1880)
        return { bonus: -0.8, minRatio: 1.9, probMult: 0.1 }; // Schleswig revenge stays a dream
    } else {
      if (me === 'AUS')
        return { bonus: -1.2, minRatio: 1.7, probMult: 0.15, goalType: 'humiliate' }; // hold Lombardy, don't eat Italy
      if (me === 'FRA')
        return { bonus: -1.6, minRatio: 2.1, probMult: 0.06 };
    }
    if ((t?.infamy || 0) < 25) return reluctant;
  }
  // Prussian-led German unification.
  if (me === 'PRU' || me === 'GER') {
    if (GERMAN_MINORS.includes(targetId))
      return year >= 1848 ? { bonus: 2.2, minRatio: 1.1, probMult: 3.2 } : { bonus: 0.4, minRatio: 1.4, probMult: 0.5 };
    if (targetId === 'DEN') return { bonus: 1.2, minRatio: 1.1, probMult: 1.6 }; // Holstein/Kiel
    if (targetId === 'AUS')
      return year >= 1864 ? { bonus: 1.4, minRatio: 0.72, probMult: 1.1 } : { bonus: -1, minRatio: 1.6, probMult: 0.2 };
    if (targetId === 'FRA')
      return year >= 1868 ? { bonus: 1.2, minRatio: 0.8, probMult: 0.9 } : { bonus: -0.5, minRatio: 1.5, probMult: 0.3 };
  }
  // Sardinia-led Italian unification.
  if (me === 'SAR' || me === 'ITA') {
    if (ITALIAN_MINORS.includes(targetId))
      return year >= 1848 ? { bonus: 2.2, minRatio: 1.05, probMult: 3.2 } : { bonus: 0.4, minRatio: 1.4, probMult: 0.5 };
    if (targetId === 'AUS') {
      const ausBusy = state.wars.some(w => (w.attackers.includes('AUS') || w.defenders.includes('AUS')) &&
        !w.attackers.includes(me) && !w.defenders.includes(me));
      return year >= 1858
        ? { bonus: 1.6, minRatio: ausBusy ? 0.55 : 0.8, probMult: ausBusy ? 2.2 : 0.8 }
        : { bonus: -1, minRatio: 1.6, probMult: 0.2 };
    }
    if (targetId === 'FRA') return { bonus: -1.5, minRatio: 1.8, probMult: 0.15 };
  }
  // Romania: independence first while a tributary, then Dobruja.
  if (me === 'ROM') {
    if (targetId === 'OTT') {
      if (suzerainOf(state, 'ROM') === 'OTT') {
        return year >= 1870 && (ottDistracted(state) || year >= 1877)
          ? { bonus: 2.6, minRatio: 0.28, probMult: 3.0, goalType: 'independence' }
          : { bonus: 0.4, minRatio: 1.0, probMult: 0.2, goalType: 'independence' };
      }
      const hasDobruja = owned(state, 'ROM').some(p => p.state === 'Dobruja');
      if (hasDobruja) return { bonus: 0.2, minRatio: 1.1, probMult: 0.25 }; // satiated
      return year >= 1870 && (ottDistracted(state) || year >= 1878)
        ? { bonus: 2.4, minRatio: 0.3, probMult: 2.6, goalState: 'Dobruja' }
        : { bonus: 0.5, minRatio: 0.9, probMult: 0.25 };
    }
    if (targetId === 'AUS' || targetId === 'RUS')
      return year >= 1900 ? { bonus: 0.8, minRatio: 0.85, probMult: 0.5 } : { bonus: -1.5, minRatio: 1.9, probMult: 0.04 };
    if (BALKAN_STATES.includes(targetId) && year < 1912)
      return { bonus: -1.2, minRatio: 1.9, probMult: 0.08 };
  }
  // Balkan successor states vs the Porte (coalition windows), then each other.
  if (BALKAN_STATES.includes(me) && targetId === 'OTT') {
    const goalType = suzerainOf(state, me) === 'OTT' ? 'independence' : undefined;
    if (year >= 1875 && ottDistracted(state)) return { bonus: 2.2, minRatio: 0.22, probMult: 2.7, goalType };
    if (year >= 1908) return { bonus: 1.8, minRatio: 0.35, probMult: 1.8, goalType };
    return { bonus: 0.3, minRatio: 0.8, probMult: 0.2, goalType };
  }
  if (BALKAN_STATES.includes(me) && BALKAN_STATES.includes(targetId) && year >= 1912)
    return { bonus: 1, minRatio: 1.05, probMult: 1.4 }; // Second Balkan War pattern
  // Russia: periodic pressure on the Porte (Crimean era onward), Balkan patron.
  if (me === 'RUS' && targetId === 'OTT')
    return year >= 1853 ? { bonus: 1.8, minRatio: 0.78, probMult: 1.3 } : { bonus: 0.2, minRatio: 1.3, probMult: 0.3 };
  if (me === 'RUS' && (targetId === 'WAL' || targetId === 'MOL'))
    return year < 1900 ? { forbidden: true } : { bonus: -1, minRatio: 2, probMult: 0.1 };
  if (me === 'RUS' && targetId === 'ROM')
    return { bonus: -1.5, minRatio: 2, probMult: 0.08 }; // protectorate, not annexation
  // Austria: defensive empire. Contain Serbia/Italy, never eat the principalities.
  if (me === 'AUS') {
    if (targetId === 'WAL' || targetId === 'MOL')
      return year < 1900 ? { forbidden: true } : { bonus: -2, minRatio: 2.5, probMult: 0.02 };
    if (targetId === 'ROM')
      return { bonus: -2, minRatio: 2.2, probMult: 0.03 };
    if (targetId === 'SRB') return year >= 1900 ? { bonus: 0.8, minRatio: 1.2, probMult: 0.8 } : { bonus: -0.5, minRatio: 1.8, probMult: 0.2 };
    if (targetId === 'ITA' || targetId === 'SAR')
      return { bonus: -1.2, minRatio: 1.7, probMult: 0.15 }; // hold Lombardy, don't eat Italy
    if (targetId === 'PRU' || targetId === 'GER')
      return { bonus: -0.3, minRatio: 1.25, probMult: 0.4 };
    return { bonus: -1, minRatio: 2.2, probMult: 0.04 };
  }
  // France: contain Prussia/Germany, back Italy vs Austria, Rhine ambitions.
  if (me === 'FRA') {
    if (targetId === 'PRU' || targetId === 'GER')
      return year >= 1866 ? { bonus: 1, minRatio: 0.85, probMult: 0.8 } : { bonus: 0.2, minRatio: 1.3, probMult: 0.35 };
    if (targetId === 'AUS') return { bonus: 0.7, minRatio: 0.9, probMult: 0.6 };
    if (targetId === 'SAR' || targetId === 'ITA') return { bonus: -1.6, minRatio: 2.1, probMult: 0.06 };
    if (['SPA','POR','BEL','NLD','SWI'].includes(targetId))
      return { bonus: -1.2, minRatio: 1.9, probMult: 0.1 }; // buffer states, not annexation fodder
  }
  // ---- World theatre objectives (Americas / Asia / Africa) ----
  // USA: Texas/Mexico westward, reconquer the CSA, 1898 vs Spain.
  if (me === 'USA') {
    if (targetId === 'CSA') return { bonus: 3, minRatio: 0.65, probMult: 4 };
    if (targetId === 'TEX') return { bonus: 2, minRatio: 0.9, probMult: 2.4 };
    if (targetId === 'MEX') return year >= 1844 && year <= 1865
      ? { bonus: 2, minRatio: 0.85, probMult: 2.2 } : { bonus: -0.5, minRatio: 1.6, probMult: 0.25 };
    if (targetId === 'SPA') return year >= 1895 ? { bonus: 1.6, minRatio: 0.9, probMult: 1.6 } : { bonus: -1, minRatio: 1.8, probMult: 0.1 };
    if (targetId === 'GBR' || targetId === 'CAN') return { bonus: -1.4, minRatio: 1.9, probMult: 0.08 };
    if (['COL','VEN','ECU','PER','CHL','ARG','BRA'].includes(targetId))
      return year >= 1898 ? { bonus: 0.4, minRatio: 1.2, probMult: 0.4 } : { bonus: -1, minRatio: 1.8, probMult: 0.1 };
  }
  if (me === 'CSA') {
    if (targetId === 'USA') return { bonus: -1.5, minRatio: 1.5, probMult: 0.2 }; // defensive
    if (targetId === 'MEX') return { bonus: 0.6, minRatio: 1.1, probMult: 0.5 };
  }
  if (me === 'MEX') {
    if (targetId === 'TEX') return year <= 1850 ? { bonus: 1.6, minRatio: 0.9, probMult: 1.6 } : { bonus: 0.2, minRatio: 1.3, probMult: 0.4 };
    if (targetId === 'USA' || targetId === 'CSA') return { bonus: -1.6, minRatio: 2, probMult: 0.06 };
  }
  if (me === 'TEX') return { bonus: -1.5, minRatio: 2, probMult: 0.08 }; // survive / join USA
  // Latin American regional wars.
  if (me === 'BRA') {
    if (targetId === 'PRY') return year >= 1860 ? { bonus: 1.6, minRatio: 0.9, probMult: 1.6 } : { bonus: 0.2, minRatio: 1.4, probMult: 0.3 };
    if (['URY','BOL','PER','COL','VEN'].includes(targetId)) return { bonus: 0.5, minRatio: 1.15, probMult: 0.6 };
    if (targetId === 'ARG') return { bonus: -0.3, minRatio: 1.4, probMult: 0.3 };
  }
  if (me === 'ARG') {
    if (targetId === 'PRY') return year >= 1860 ? { bonus: 1.4, minRatio: 0.95, probMult: 1.4 } : { bonus: 0.2, minRatio: 1.4, probMult: 0.3 };
    if (['URY','BOL'].includes(targetId)) return { bonus: 0.7, minRatio: 1.1, probMult: 0.7 };
    if (targetId === 'CHL' || targetId === 'BRA') return { bonus: -0.3, minRatio: 1.4, probMult: 0.3 };
  }
  if (me === 'CHL') {
    if (targetId === 'PER' || targetId === 'BOL')
      return year >= 1875 ? { bonus: 1.6, minRatio: 0.95, probMult: 1.5 } : { bonus: 0.2, minRatio: 1.4, probMult: 0.3 };
    if (targetId === 'ARG') return { bonus: -0.3, minRatio: 1.4, probMult: 0.3 };
  }
  if (['PER','BOL','PRY','URY','COL','VEN','ECU'].includes(me)) {
    if (['BRA','ARG','CHL','USA'].includes(targetId)) return { bonus: -1.2, minRatio: 1.9, probMult: 0.1 };
    return { bonus: 0.5, minRatio: 1.1, probMult: 0.7 }; // regional rivals
  }
  // Britain: colonial empire + India + naval policing; quiet in Europe.
  if (me === 'GBR') {
    if (targetId === 'QIN') return (year >= 1839 && year <= 1865)
      ? { bonus: 1.8, minRatio: 0.35, probMult: 1.8, goalType: 'humiliate' } : { bonus: -0.5, minRatio: 1.2, probMult: 0.2 }; // Opium Wars: treaty ports/indemnity, not annexing Guangdong
    if (targetId === 'EGY') return year >= 1880 ? { bonus: 1.6, minRatio: 0.7, probMult: 1.4 } : { bonus: -0.5, minRatio: 1.5, probMult: 0.2 };
    if (targetId === 'ZUL') return year >= 1875 ? { bonus: 1.6, minRatio: 0.8, probMult: 1.4 } : { bonus: -0.5, minRatio: 1.6, probMult: 0.15 };
    if (targetId === 'BUR') return year >= 1895 ? { bonus: 1.6, minRatio: 0.9, probMult: 1.4 } : { bonus: -0.8, minRatio: 1.7, probMult: 0.12 };
    if (['IND','PRI','AFG','SIA','BUR'].includes(targetId)) return { bonus: 1.2, minRatio: 0.8, probMult: 1 };
    if (targetId === 'ETH') return { bonus: -1, minRatio: 1.8, probMult: 0.1 };
    if (targetId === 'USA' || targetId === 'CSA') return { bonus: -1.6, minRatio: 2, probMult: 0.05 };
    return { bonus: -1.6, minRatio: 2, probMult: 0.06 };
  }
  // France: colonial empire, Mexico intervention, Indochina.
  if (me === 'FRA' && ['MEX','MOR','VIE','QIN','SIA'].includes(targetId)) {
    if (targetId === 'MEX') return year >= 1860 && year <= 1870
      ? { bonus: 1.6, minRatio: 0.6, probMult: 1.5 } : { bonus: -1, minRatio: 1.8, probMult: 0.1 };
    return year >= 1855 ? { bonus: 1.4, minRatio: 0.7, probMult: 1.2 } : { bonus: 0, minRatio: 1.4, probMult: 0.3 };
  }
  // Qing: defensive, reformist; crush the Taiping, avoid GP wars.
  if (me === 'QIN') {
    if (targetId === 'TPG') return { bonus: 3, minRatio: 0.6, probMult: 4 };
    if (['GBR','FRA','RUS','JPN','GER','USA'].includes(targetId))
      return { bonus: -2, minRatio: 2.5, probMult: 0.03 };
    return { bonus: -1, minRatio: 1.9, probMult: 0.1 };
  }
  if (me === 'TPG') {
    if (targetId === 'QIN') return { bonus: 2.6, minRatio: 0.55, probMult: 3 };
    return { bonus: -1.5, minRatio: 2, probMult: 0.08 };
  }
  // Japan: modernize, then Korea/China/Russia in that order.
  if (me === 'JPN') {
    if (targetId === 'KOR') return year >= 1890 ? { bonus: 2, minRatio: 0.8, probMult: 2 } : { bonus: -1, minRatio: 1.8, probMult: 0.08 };
    if (targetId === 'QIN') return year >= 1893 ? { bonus: 1.8, minRatio: 0.65, probMult: 1.7 } : { bonus: -1.5, minRatio: 2, probMult: 0.05 };
    if (targetId === 'RUS') return year >= 1902 ? { bonus: 1.6, minRatio: 0.7, probMult: 1.4 } : { bonus: -1.5, minRatio: 2, probMult: 0.05 };
    return { bonus: -1, minRatio: 1.8, probMult: 0.1 };
  }
  if (me === 'KOR') return { bonus: -1.8, minRatio: 2.2, probMult: 0.04 };
  // Russia: Central Asia + Far East on top of Ottoman pressure.
  if (me === 'RUS' && ['IRN','AFG','QIN','JPN'].includes(targetId)) {
    if (targetId === 'JPN') return year >= 1900 ? { bonus: 1, minRatio: 0.9, probMult: 0.8 } : { bonus: -1, minRatio: 1.8, probMult: 0.1 };
    return year >= 1860 ? { bonus: 1.3, minRatio: 0.8, probMult: 1 } : { bonus: 0.2, minRatio: 1.4, probMult: 0.3 };
  }
  // Germany/Italy/Spain/Portugal/Netherlands colonial appetites.
  if ((me === 'GER' || me === 'ITA') && targetId === 'ETH')
    return me === 'ITA' && year >= 1893 ? { bonus: 1.6, minRatio: 0.8, probMult: 1.5 } : { bonus: -1, minRatio: 1.8, probMult: 0.1 };
  if (me === 'ITA' && targetId === 'OTT' && year >= 1908)
    return { bonus: 1.6, minRatio: 0.7, probMult: 1.5, goalState: 'Libya' };
  if (me === 'SPA' && targetId === 'MOR')
    return year >= 1855 ? { bonus: 1.3, minRatio: 0.9, probMult: 1 } : { bonus: 0, minRatio: 1.5, probMult: 0.25 };
  if (me === 'NLD' && ['SIA','VIE'].includes(targetId))
    return { bonus: 0.8, minRatio: 1, probMult: 0.6 };
  // Native / rebel states: mostly defensive, home resistance does the work.
  if (me === 'ETH' || me === 'ZUL' || me === 'BUR' || me === 'MOR' || me === 'SOK' || me === 'LBR')
    return { bonus: -1.6, minRatio: 2, probMult: 0.06 };
  if (me === 'MAH') {
    if (targetId === 'EGY' || targetId === 'GBR') return { bonus: 1.8, minRatio: 0.6, probMult: 1.8 };
    return { bonus: -1, minRatio: 1.8, probMult: 0.1 };
  }
  if (['IND','PRI','SIA','VIE','BUR','IRN','AFG'].includes(me)) {
    if (['GBR','FRA','RUS'].includes(targetId)) return { bonus: -1.8, minRatio: 2.2, probMult: 0.04 };
    return { bonus: 0.3, minRatio: 1.2, probMult: 0.45 };
  }
  if (me === 'CAN') return { bonus: -1.8, minRatio: 2.2, probMult: 0.04 };
  // Uncolonized land: colonization mechanic, not annexation wars (unless the
  // sim has no colonization API, then colonial powers may conquer late).
  if (targetId === 'UNC') {
    const colonial = ['GBR','FRA','GER','ITA','SPA','POR','NLD','BEL','RUS','USA','JPN'].includes(me);
    if (!colonial) return { forbidden: true };
    if (typeof SIM.queueColonization === 'function') return { forbidden: true };
    return year >= 1880 ? { bonus: 1.2, minRatio: 0.5, probMult: 1 } : { bonus: -0.5, minRatio: 1.2, probMult: 0.15 };
  }
  if (me === 'UNC') return { forbidden: true };
  // Britain: offshore balancer, almost never continental annexation wars.
  if (me === 'GBR') return { bonus: -1.6, minRatio: 2, probMult: 0.06 };
  // Egypt vs Porte early (Muhammad Ali), then quiet.
  if (me === 'EGY' && targetId === 'OTT')
    return year < 1850 ? { bonus: 0.2, minRatio: 1.35, probMult: 0.22 } : { bonus: -1, minRatio: 1.8, probMult: 0.1 };
  if (targetId === 'GBR') return { bonus: -2, minRatio: 2.2, probMult: 0.05 }; // island + Royal Navy
  // GP balancing: contain a runaway conqueror (infamy / dominance).
  if (GREAT_POWERS.includes(me)) {
    const t = state.nations[targetId];
    const runaway = (t?.infamy || 0) > 20 ||
      milScore(state, targetId) > milScore(state, me) * 1.7;
    if (runaway && year >= 1850) return { bonus: 1.6, minRatio: 0.7, probMult: 1.2 };
  }
  return null;
}

function aiDeclareWar(state, n, mem) {
  const year = yearOf(state);
  if (state.wars.some(w => w.attackers.includes(n.id) || w.defenders.includes(n.id))) return;
  const pers = personalityOf(state, n.id);
  const myScore = milScore(state, n.id);
  const myPop = popOf(state, n.id);
  const myProvs = owned(state, n.id);
  const borderNations = new Set();
  for (const p of myProvs)
    for (const nb of neighborsOf(state, p.id)) {
      const owner = state.provinces[nb]?.owner;
      if (owner && owner !== n.id) borderNations.add(owner);
    }
  // Reconquering a revolutionary breakaway of your own core is not
  // optional foreign adventure: infamy/treasury/cooldown gates that stop
  // opportunistic wars do not stop it (a bankrupt state still marches).
  const ownRevBorder = [...borderNations].some(id => id.startsWith(`REV_${n.id}_`));
  if (!ownRevBorder && (n.infamy || 0) >= 13) return;
  if (!ownRevBorder && (n.treasury || 0) < 120) return;
  if (!ownRevBorder &&
      state.day - (mem.lastWarDay || -99999) < 420 * (1.3 - pers.boldness * 0.6)) return; // cooldown ~14 months, bold sooner
  // Era pressure: quiet 1836-47, rising through unification/Crimean/Balkan decades.
  const era = year < 1848 ? 0.35 : year < 1860 ? 0.85 : year < 1885 ? 1.3 : year < 1914 ? 1.05 : 0.7;
  // Expedition objectives beyond the land/sea border (France -> Mexico,
  // USA -> Cuba): a nation with a strong objective whose coast lies within
  // expedition range of a friendly port is a candidate even without a
  // shared border. Without this those wars could never be declared at all;
  // with only this (no range check) unreachable wars were declared instead.
  for (const t of Object.values(state.nations)) {
    if (!t || t.alive === false || t.id === n.id || borderNations.has(t.id)) continue;
    const obj = objectiveInfo(state, n, t.id);
    if (!obj || obj.forbidden || (obj.bonus || 0) < 1.2) continue;
    const range = expeditionRange(state, n.id);
    const reachable = owned(state, t.id).some(p => (p.coastal || p.port)
      && friendlyPortDistance(state, n.id, p.id) <= range);
    if (reachable) borderNations.add(t.id);
  }
  const candidates = [];
  for (const targetId of borderNations) {
    const t = state.nations[targetId];
    if (!t || t.alive === false) continue;
    if (truceBetween(state, n.id, targetId)) continue;
    if (isAlly(state, n.id, targetId)) continue;
    const obj = objectiveInfo(state, n, targetId);
    if (obj?.forbidden) continue;
    // Gate exemption above is for reconquest only, not a bankrupt free-for-all.
    if (ownRevBorder && ((n.treasury || 0) < 120 || (n.infamy || 0) >= 13) &&
        !targetId.startsWith(`REV_${n.id}_`)) continue;
    if ((targetId === 'WAL' || targetId === 'MOL') && year < 1860 &&
        GREAT_POWERS.includes(n.id) && (t.infamy || 0) < 15) continue;
    // Pact partners do not attack each other, and an attacker prices in
    // the target's defensive allies/guarantors, not just the target alone:
    // balance-of-power deterrence is what kept the concert's core states
    // from being partitioned piecemeal after unification.
    const pactPartners = [];
    for (const pact of state.pacts || []) {
      if (!['alliance', 'defensive', 'guarantee'].includes(pact.type)) continue;
      let partner = null;
      if (pact.type === 'guarantee') { if (pact.b === targetId) partner = pact.a; }
      else if (pact.a === targetId) partner = pact.b;
      else if (pact.b === targetId) partner = pact.a;
      if (!partner || partner === targetId) continue;
      if (partner === n.id) { pactPartners.length = 0; pactPartners.push('__self__'); break; }
      if (state.nations[partner]?.alive !== false && !atWar(state, partner, targetId))
        pactPartners.push(partner);
    }
    if (pactPartners.includes('__self__')) continue;
    const tScore = milScore(state, targetId), tPop = popOf(state, targetId);
    const deterrence = pactPartners.reduce((s, id) => s + milScore(state, id), 0) * 0.65;
    const ratio = myScore / Math.max(0.5, tScore + deterrence);
    const targetIsMajor = tPop > 6000 || targetBrigades(state, targetId) >= 9;
    const minRatio = obj?.minRatio ?? (targetIsMajor ? 1.6 : 1.35);
    if (ratio < minRatio) continue;
    if (!obj && myPop < tPop * 0.55) continue;
    // Suzerain protection: WAL/MOL/SRB are not free real estate in 1836.
    const suz = suzerainOf(state, targetId);
    if (suz && suz !== n.id) {
      if (year < 1853) continue;                       // Porte + GP deterrence
      if (myScore < (tScore + milScore(state, suz)) * 0.7) continue;
      if (year < 1877 && rng(state) > 0.2) continue;   // rare before independence era
    }
    // Don't crush the player's Romanian start early; later it's fair game.
    if (targetId === state.player && (targetId === 'WAL' || targetId === 'MOL') && year < 1860 && (t.infamy || 0) < 15) continue;
    if (targetId === state.player && rng(state) > 0.35) continue;
    let score = ratio + rng(state) * 0.7 + (obj?.bonus || 0);
    const myCulture = dominantCulture(state.provinces[n.capital]);
    if (myCulture && owned(state, targetId).some(p => dominantCulture(p) === myCulture))
      score += 0.9; // unification pressure
    if (targetIsMajor && !obj) score -= 0.8;
    let probMult = obj?.probMult ?? 1;
    // No dogpiling a great power already fighting for its life: the other
    // concert powers would intervene, and the attacker knows it. Objective
    // windows (unification, liberation) keep their opportunism.
    const targetAtWar = state.wars.some(w => w.attackers.includes(targetId) || w.defenders.includes(targetId));
    if (targetAtWar && ['GER','ITA','FRA','AUS','RUS','GBR'].includes(targetId) && (obj?.bonus || 0) < 1.5)
      probMult *= 0.35;
    candidates.push({ targetId, score, probMult, goalState: obj?.goalState, goalType: obj?.goalType });
  }
  if (!candidates.length) return;
  candidates.sort((a, b) => b.score - a.score);
  const pick = candidates[0];
  // Anti-blob brake: already-huge empires expand slowly (GP balancing aside).
  let blobBrake = 1;
  if (myProvs.length >= 32) blobBrake = 0.08;
  else if (myProvs.length >= 26) blobBrake = 0.2;
  else if (myProvs.length >= 20) blobBrake = 0.45;
  // Weekly probability kept low so wars are events, not weather; objective
  // wars (unification, Balkan liberation) are several times likelier.
  if (rng(state) > 0.014 * era * pick.probMult * blobBrake * clamp(pick.score, 0.5, 2.5) * (0.5 + pers.boldness)) return;
  const myIds = new Set(myProvs.map(p => p.id));
  const myCulture = dominantCulture(state.provinces[n.capital]);
  const borderProvs = owned(state, pick.targetId)
    .filter(p => neighborsOf(state, p.id).some(id => myIds.has(id)));
  const goalProv = (pick.goalState && owned(state, pick.targetId).find(p => p.state === pick.goalState)) ||
    borderProvs.find(p => myCulture && dominantCulture(p) === myCulture) || borderProvs[0];
  // Limited war between great powers: annexation goals against a GP core
  // need an irredentist claim (same-culture border state, e.g. Lombardy
  // for Italy) or the 1870 Franco-German exception; otherwise the goal is
  // humiliation/reparations, as in 1866. This stops a won GP war from
  // automatically amputating a core state (incl. the capital state).
  const gpCore = ['GER','ITA','FRA','AUS','RUS','GBR'].includes(pick.targetId);
  const irredenta = goalProv && myCulture && dominantCulture(goalProv) === myCulture;
  const francoGerman1870 = year >= 1868 && year <= 1872 &&
    ((n.id === 'FRA' && pick.targetId === 'GER') || (['PRU','GER'].includes(n.id) && pick.targetId === 'FRA'));
  const limitedGoal = pick.goalType === 'humiliate' ||
    (gpCore && !irredenta && !francoGerman1870 && !pick.goalState);
  let goal = pick.goalType === 'independence'
    ? { nation: n.id, type: 'independence', target: pick.targetId }
    : limitedGoal || !goalProv
      ? { nation: n.id, type: 'humiliate', target: pick.targetId }
      : { nation: n.id, type: 'annex_state', target: pick.targetId, state: goalProv.state };
  // Never declare for a territorial goal we cannot reach: downgrade to a
  // humiliation/reparations war (blockade can enforce that) instead.
  if (goal.type === 'annex_state' && !warGoalReachable(state, n.id, pick.targetId, goal).ok)
    goal = { nation: n.id, type: 'humiliate', target: pick.targetId };
  const res = declareWar(state, n.id, pick.targetId, goal);
  if (res.ok) mem.lastWarDay = state.day;
}

// ---------- nation formation (AI takes the unification decisions) ----------
function formNation(state, fromIds, toId) {
  if (typeof SIM.formNation === 'function') {
    try {
      SIM.formNation(state, fromIds, toId);
      // Do NOT check owned() here: its cache was built before the merger,
      // so the successor reads as landless and the local fallback below
      // re-merged an already-formed nation (prestige past the 150 cap,
      // construction queues/modifiers wiped). Check provinces directly
      // and invalidate the tick caches either way.
      _ownedCache = null; _scoreCache = null;
      if (state.nations[toId]?.alive &&
          provincesList(state).some(p => p.owner === toId)) return true;
    } catch { /* fall through to local merge */ }
  }
  const def = NATIONS_DEF[toId] || {};
  const founders = fromIds.map(id => state.nations[id]).filter(Boolean);
  if (!founders.length) return false;
  const lead = founders[0];
  const entry = state.nations[toId] ||= {};
  Object.assign(entry, {
    id: toId, name: def.name || toId, color: def.color || lead.color,
    capital: def.capital || lead.capital,
    treasury: Math.max(-350, founders.reduce((s, f) => s + (f.treasury || 0), 0)), // debt consolidation
    prestige: Math.max(...founders.map(f => f.prestige || 0), def.prestige || 0) + 20,
    infamy: Math.max(...founders.map(f => f.infamy || 0), 0),
    warExhaustion: Math.max(...founders.map(f => f.warExhaustion || 0), 0),
    taxRate: lead.taxRate ?? 0.24, tariffRate: lead.tariffRate ?? 0.1,
    govSpending: lead.govSpending ?? 0.5,
    techs: [...new Set(founders.flatMap(f => f.techs || []))],
    research: lead.research || null, laws: { ...(lead.laws || {}) },
    lawEnactment: null, igs: lead.igs || {}, constructionQueue: [],
    tradeRoutes: lead.tradeRoutes || [], mobilized: founders.some(f => f.mobilized),
    modifiers: lead.modifiers || [],
    objectivesDone: [...new Set(founders.flatMap(f => f.objectivesDone || []))],
    decisionsTaken: [...new Set(founders.flatMap(f => f.decisionsTaken || []))],
    alive: true, radicals: lead.radicals ?? 5,
    // Unification inherits a shared suzerain (Romania stays Ottoman).
    suzerain: (() => {
      const suzs = [...new Set(founders.map(f => f.suzerain).filter(Boolean))];
      return suzs.length === 1 && !fromIds.includes(suzs[0]) ? suzs[0] : null;
    })(),
  });
  entry.customsUnion = entry.suzerain;
  if (typeof SIM.carryFormationContinuity === 'function') {
    try { SIM.carryFormationContinuity(state, fromIds, toId, entry); } catch { /* union above stands */ }
  }
  for (const p of provincesList(state))
    if (fromIds.includes(p.owner)) { p.owner = toId; if (fromIds.includes(p.controller)) p.controller = toId; }
  for (const a of Object.values(state.armies || {})) if (fromIds.includes(a.nation)) a.nation = toId;
  for (const f of Object.values(state.fleets || {})) if (fromIds.includes(f.nation)) f.nation = toId;
  // Wars carry over to the successor state.
  for (const war of state.wars || []) {
    war.attackers = [...new Set(war.attackers.map(id => fromIds.includes(id) ? toId : id))];
    war.defenders = [...new Set(war.defenders.map(id => fromIds.includes(id) ? toId : id))];
    for (const g of war.goals || []) if (fromIds.includes(g.nation)) g.nation = toId;
  }
  state.wars = (state.wars || []).filter(w => !w.attackers.some(id => w.defenders.includes(id)));
  for (const f of founders) if (f.id !== toId) { f.alive = false; f.mobilized = false; }
  if (!state.provinces[entry.capital] || state.provinces[entry.capital].owner !== toId)
    entry.capital = lead.capital;
  if (typeof SIM.addNotification === 'function') {
    try { SIM.addNotification(state, `${entry.name} has been formed!`, 'major'); } catch { /* ignore */ }
  } else (state.notifications ||= []).push({ day: state.day, text: `${entry.name} has been formed!`, kind: 'major' });
  _ownedCache = null; _scoreCache = null;
  return true;
}
function cultureControlShare(state, nationId, culture) {
  const all = provincesList(state).filter(p => (p.cultures?.[culture] || 0) > 0.4 || dominantCulture(p) === culture);
  if (!all.length) return 0;
  return all.filter(p => p.owner === nationId).length / all.length;
}
function aiFormation(state) {
  const year = yearOf(state);
  const aliveWithLand = id => state.nations[id]?.alive !== false && owned(state, id).length > 0;
  // Romania: Cuza-style double union once the era arrives (AI/observer only;
  // a player WAL/MOL drives this through events/decisions instead).
  const romJitter = personalityOf(state, 'WAL').formationJitter;
  if (!aliveWithLand('ROM') && aliveWithLand('WAL') && aliveWithLand('MOL') &&
      aiControls(state, 'WAL') && aiControls(state, 'MOL') && year >= 1856 + romJitter &&
      !atWar(state, 'WAL', 'MOL') && relationOf(state, 'WAL', 'MOL') > -30) {
    const drive = (personalityOf(state, 'WAL').drive + personalityOf(state, 'MOL').drive) / 2;
    let prob = (year < 1859 ? 0.0035 : year < 1866 ? 0.011 : 0.026) * (0.45 + drive * 1.3);
    if (state.wars.some(w => [...w.attackers, ...w.defenders].some(id => id === 'WAL' || id === 'MOL'))) prob *= 0.5;
    if (rng(state) < prob) formNation(state, ['WAL', 'MOL'], 'ROM');
  }
  // Germany: Prussia controlling most German lands absorbs the remaining minors.
  if (!aliveWithLand('GER') && aliveWithLand('PRU') && aiControls(state, 'PRU') &&
      year >= 1866 + personalityOf(state, 'PRU').formationJitter) {
    const share = cultureControlShare(state, 'PRU', 'german');
    // Southern accession (event flag) or controlling the German core both
    // suffice; by 1871 the south joins reliably instead of variance 8-46.
    const accession = state.flags?.south_joined && year >= 1870;
    if ((share >= 0.5 || (year >= 1871 && share >= 0.4) || accession) && rng(state) < 0.016 + personalityOf(state, 'PRU').drive * 0.045) {
      const absorb = GERMAN_MINORS.filter(id => aliveWithLand(id) && aiControls(state, id) &&
        (accession || year >= 1871 || milScore(state, id) < milScore(state, 'PRU')));
      formNation(state, ['PRU', ...absorb], 'GER');
    }
  }
  // Italy: Sardinia controlling half the peninsula absorbs the remaining states.
  if (!aliveWithLand('ITA') && aliveWithLand('SAR') && aiControls(state, 'SAR') &&
      year >= 1860 + personalityOf(state, 'SAR').formationJitter) {
    const share = cultureControlShare(state, 'SAR', 'italian');
    if ((share >= 0.42 || (year >= 1870 && share >= 0.34)) && rng(state) < 0.016 + personalityOf(state, 'SAR').drive * 0.045) {
      const absorb = ITALIAN_MINORS.filter(id => aliveWithLand(id) && aiControls(state, id) &&
        milScore(state, id) < milScore(state, 'SAR') * 1.2);
      formNation(state, ['SAR', ...absorb], 'ITA');
    }
  }
}
// Slow diplomatic drift toward the historical alignments (union drive, patrons).
function aiDiplomacyDrift(state) {
  const drift = (a, b, delta, cap) => {
    if (!state.nations[a] || !state.nations[b]) return;
    const cur = relationOf(state, a, b);
    if ((delta > 0 && cur < cap) || (delta < 0 && cur > cap)) setRelation(state, a, b, cur + delta);
  };
  if (aiControls(state, 'WAL') && aiControls(state, 'MOL')) drift('WAL', 'MOL', 1.2, 85);
  for (const id of ['WAL', 'MOL', 'ROM', 'SRB', 'GRE', 'BUL']) {
    drift('RUS', id, 0.5, 70);      // Russian Balkan patronage
    drift(id, 'OTT', -0.4, -70);    // subject resentment
  }
  drift('FRA', 'SAR', 0.5, 70); drift('FRA', 'ITA', 0.4, 60);
  drift('GBR', 'OTT', 0.3, 50);   // Britain props up the Porte, a while
  drift('FRA', 'ROM', 0.5, 70); drift('GBR', 'ROM', 0.4, 60); // Berlin guarantees
  drift('FRA', 'ETH', 0.5, 65); drift('RUS', 'ETH', 0.5, 65); // arms patrons
  drift('GBR', 'EGY', 0.3, 45); drift('FRA', 'EGY', 0.3, 45); // canal interest
  // Concert alignments after unification: Bismarck's system, then the
  // Franco-Russian counterweight. Relations only; pacts form below.
  const year = yearOf(state);
  if (year >= 1871) { drift('GER', 'AUS', 0.45, 65); drift('GER', 'ITA', 0.4, 60); drift('GER', 'ROM', 0.4, 60); }
  if (year >= 1882) drift('AUS', 'ITA', 0.35, 50); // Triple Alliance, irredenta notwithstanding
  if (year >= 1890) drift('FRA', 'RUS', 0.45, 60);
}

// The concert system, AI side: historical defensive pacts form when both
// parties are alive, not at war, and relations are not poisonous. The
// player is never signed up by the AI. Pacts deter via aiDeclareWar's
// effective-strength pricing and, if deterrence fails, aiAllianceCalls.
const CONCERT_PACTS = [
  ['GER', 'AUS', 1878], // Dual Alliance 1879
  ['GER', 'ITA', 1881], // Triple Alliance 1882
  ['AUS', 'ITA', 1881],
  ['GER', 'ROM', 1883], // secret treaty of 1883
  ['AUS', 'ROM', 1883],
  ['FRA', 'RUS', 1891], // Franco-Russian alliance 1892-94
];
function aiConcertAlliances(state) {
  const year = yearOf(state);
  state.pacts ||= [];
  for (const [a, b, fromYear] of CONCERT_PACTS) {
    if (year < fromYear) continue;
    if (!state.nations[a]?.alive || !state.nations[b]?.alive) continue;
    if (!aiControls(state, a) || !aiControls(state, b)) continue;
    if (!owned(state, a).length || !owned(state, b).length) continue;
    if (atWar(state, a, b)) continue;
    if (relationOf(state, a, b) < -35) continue;
    if (state.pacts.some(p => p.type === 'defensive' &&
        ((p.a === a && p.b === b) || (p.a === b && p.b === a)))) continue;
    try { signPact(state, a, b, 'defensive'); } catch { /* diplomacy guard */ }
  }
}
// Defensive pact partners honour the call: a guarantor/ally of a defender
// joins the defending side (never the attacking side - these are
// defensive pacts, and an ally that wants land must declare its own war).
// This is the backstop that makes deterrence credible, including against
// a player attacker; it is not invulnerability, the bloc can still lose.
function aiAllianceCalls(state) {
  for (const war of state.wars || []) {
    for (const defender of [...war.defenders]) {
      for (const pact of state.pacts || []) {
        if (!['alliance', 'defensive', 'guarantee'].includes(pact.type)) continue;
        let partner = null;
        if (pact.type === 'guarantee') { if (pact.b === defender) partner = pact.a; }
        else if (pact.a === defender) partner = pact.b;
        else if (pact.b === defender) partner = pact.a;
        if (!partner || partner === defender) continue;
        if (war.attackers.includes(partner) || war.defenders.includes(partner)) continue;
        if (!state.nations[partner]?.alive || !owned(state, partner).length) continue;
        if (!aiControls(state, partner)) continue; // player decides for themselves
        if (war.attackers.some(id => atWar(state, partner, id))) continue;
        if (relationOf(state, partner, defender) < -20) continue;
        // A partner already fighting a major war of its own may stay out.
        const busy = state.wars.some(w => w !== war &&
          (w.attackers.includes(partner) || w.defenders.includes(partner)));
        if (busy && rng(state) > 0.35) continue;
        war.defenders.push(partner);
        if (typeof SIM.addNotification === 'function') {
          try {
            SIM.addNotification(state,
              `${state.nations[partner].name} honours its defensive pact and joins ${state.nations[defender]?.name || defender}.`,
              'war');
          } catch { /* ignore */ }
        }
      }
    }
  }
}

const COLONIAL_POWERS = ['GBR','FRA','GER','ITA','SPA','POR','NLD','BEL','RUS','USA','JPN'];
function aiColonization(state, n, mem) {
  if (typeof SIM.queueColonization !== 'function') return;
  if (!COLONIAL_POWERS.includes(n.id)) return;
  const year = yearOf(state);
  // Berlin-Conference gating: before the 1880s only slow coastal enclaves;
  // the interior scramble is a post-1885, capacity-limited race that is
  // still unfinished in 1900 (target ~60-90% of Africa, UNC survives).
  if (year < 1860) return;
  if (['GER','ITA','BEL'].includes(n.id) && year < 1884) return; // latecomers
  if ((n.treasury || 0) < 900) return;
  if (state.wars.some(w => w.attackers.includes(n.id) || w.defenders.includes(n.id))) return;
  if (state.day - (mem.lastColonyDay || -99999) < 900) return;
  const prob = year >= 1885 ? 0.022 : year >= 1870 ? 0.010 : 0.005;
  if (rng(state) > prob) return;
  const unc = owned(state, 'UNC');
  if (!unc.length) return;
  // Sphere discipline keeps multiple colonizers in play and stops the USA/
  // Russia/Japan vacuuming Africa (their UNC frontiers are elsewhere).
  const sphere = n.id === 'USA' ? ['americas'] : n.id === 'JPN' ? ['asia']
    : n.id === 'RUS' ? ['asia','europe'] : ['africa','asia','americas'];
  let pool = unc.filter(q => sphere.includes(q.region));
  if (year < 1885) pool = pool.filter(q => q.coastal || q.port); // coastal only-ish
  if (!pool.length) return;
  // Anti-blob: a power already holding a large African empire consolidates.
  if (owned(state, n.id).filter(q => q.region === 'africa').length >= 7) return;
  const mine = new Set(owned(state, n.id).map(q => q.id));
  const adjacent = pool.filter(q => neighborsOf(state, q.id).some(id => mine.has(id)));
  // Interior provinces need a coastal/adjacent foothold first (effective
  // occupation); coastal claims can be planted from the sea.
  const reachable = pool.filter(q => q.coastal || q.port || adjacent.includes(q));
  if (!reachable.length) return;
  const coastal = reachable.filter(q => q.coastal || q.port);
  const choices = (year < 1885 || (coastal.length && rng(state) < 0.65)) && coastal.length
    ? coastal : reachable;
  // Prefer adjacent, lower-resistance targets; some randomness for variety.
  const scored = choices.map(q => ({
    q, score: (adjacent.includes(q) ? 2 : 0) - (q.resistance || 30) / 45 + rng(state) * 1.4,
  })).sort((a, b) => b.score - a.score);
  // A claim must be reachable: adjacent foothold, or a coast within
  // expedition range (+ margin for a one-way settler fleet) of a friendly
  // port. No teleporting expeditions to the far side of the world.
  const inRange = scored.filter(({ q }) => adjacent.includes(q)
    || friendlyPortDistance(state, n.id, q.id) <= expeditionRange(state, n.id) + 120);
  const target = inRange[0]?.q;
  if (!target) return;
  mem.lastColonyDay = state.day;
  try { SIM.queueColonization(state, n.id, target.id); } catch { /* API shape guard */ }
}
// Suez: the holder (Egypt, or a European occupier) funds the canal once a
// concession exists - or, failing the event chain, from 1872 as a debt-
// financed state work. Player refusal before 1872 is respected for EGY.
function aiMegaproject(state, n) {
  if (typeof SIM.startMegaproject !== 'function') return;
  if (state.suezOpen || (state.megaprojects || []).some(m => m.id === 'suez')) return;
  const year = yearOf(state);
  if (year < 1859) return;
  const holds = ['suez','cairo','alexandria'].some(id => state.provinces[id]?.owner === n.id);
  if (!holds) return;
  if (!state.flags?.suez_concession && year < 1872) return;
  if ((n.treasury || 0) < 1100) return; // needs 25% of 4200 to start
  try { SIM.startMegaproject(state, n.id, 'suez'); } catch { /* API shape guard */ }
}


// ---------- naval stewardship (WS3) ----------
// Era-aware fleet building (sail -> steam -> ironclad -> cruiser/battleship),
// obsolete-hull retirement, wartime blockade of enemy ports within coaling
// range, and bringing starved fleets home. Throttled; budget-guarded.
function aiNaval(state, n, mem) {
  const provs = owned(state, n.id);
  const ports = provs.filter(p => p.coastal || p.port || p.buildings?.port || p.buildings?.shipyard);
  if (!ports.length) return;
  const fleets = fleetsOf(state, n.id);
  const myWars = state.wars.filter(w => w.attackers.includes(n.id) || w.defenders.includes(n.id));
  const idleFleets = fleets.filter(f => !f.blockading && !f.sail && !f.embarkedArmyId
    && !fleetReservedAsConvoy(state, f.id) && f.ships >= 3);
  if (myWars.length && idleFleets.length) {
    // Interception: an enemy convoy embarked for our coast gets met by the
    // strongest idle fleet sailing to the threatened landing province.
    const threatened = Object.values(state.armies || {}).find(a =>
      a.move?.embarked && atWar(state, n.id, a.nation)
      && (a.move.currentChain?.landing || a.move.landingProvince)
      && state.provinces[a.move.currentChain?.landing || a.move.landingProvince]?.owner === n.id);
    if (threatened) {
      const landing = threatened.move.currentChain?.landing || threatened.move.landingProvince;
      const fleet = idleFleets.slice().sort((a, b) => fleetPower(state, b) - fleetPower(state, a))[0];
      if (fleet && fleet.province !== landing) moveFleet(state, fleet.id, landing);
    } else if (fleets.length >= 2) {
      // Home defence: keep a fleet in home waters (capital province) while
      // at war - the Royal Navy does not leave London uncovered to blockade.
      const cap = state.provinces[n.capital];
      if (cap && (cap.coastal || cap.port)
          && !fleets.some(f => f.province === cap.id && !f.sail)) {
        const fleet = idleFleets.slice()
          .sort((a, b) => fleetPower(state, a) - fleetPower(state, b))[0];
        if (fleet) moveFleet(state, fleet.id, cap.id);
      }
    }
  }
  // Wartime blockade: strongest idle fleet to the richest enemy port it can
  // reach without starving for coal; raiders prefer trade ports.
  if (myWars.length) {
    const foes = [...new Set(myWars.flatMap(w => w.attackers.includes(n.id) ? w.defenders : w.attackers))];
    const enemyPorts = provincesList(state)
      .filter(p => foes.includes(p.owner) && (p.coastal || p.port))
      .sort((a, b) => ((b.port || 0) * 400 + (b.pop || 0)) - ((a.port || 0) * 400 + (a.pop || 0)));
    for (const fleet of fleets) {
      if (fleet.embarkedArmyId || fleet.sail || fleetReservedAsConvoy(state, fleet.id)) continue; // convoy / under way
      if (fleet.blockading) {
        const coal = coalingStatus(state, fleet);
        if (!coal.inRange && fleet.strength < 45) returnFleetToPort(state, fleet.id);
        continue;
      }
      if (!enemyPorts.length || fleet.ships < 3) continue;
      // Prefer a target inside coaling range of a friendly port.
      let target = null;
      for (const cand of enemyPorts.slice(0, 6)) {
        const probe = { ...fleet, province: cand.id };
        if (coalingStatus(state, probe).effectiveness > 0.62) { target = cand; break; }
      }
      target = target || enemyPorts[0];
      if (target && rng(state) < 0.75) orderBlockade(state, fleet.id, target.id);
    }
  }
  // Building: monthly, only with a real treasury and a shipyard/port.
  if (state.day - (mem.lastNavalDay || -99999) < 30) return;
  mem.lastNavalDay = state.day;
  const techs = n.techs || [];
  // Transition: retire sail once ironclads exist and modern hulls are coming.
  if (techs.includes('ironclads') && rng(state) < 0.5) retireObsoleteShips(state, n.id);
  const power = fleets.reduce((a, f) => a + fleetPower(state, f), 0);
  const coastalWeight = ports.length;
  const navalAmbition = n.id === 'JPN' ? 2.1 // post-1895 expansion programme
    : ['GBR', 'FRA', 'USA', 'ITA', 'GER', 'RUS', 'OTT', 'SPA', 'NLD'].includes(n.id) ? 1.7 : 1;
  const targetPower = clamp((60 + coastalWeight * 26 + (n.prestige || 0) * 1.5) * navalAmbition, 50, 620);
  const building = fleets.reduce((a, f) => a + (f.buildQueue?.length || 0), 0);
  if (power >= targetPower || building >= 3) return;
  const treasuryFloor = myWars.length ? 250 : 750;
  if ((n.treasury || 0) < treasuryFloor) return;
  // Yard: best shipyard province, else biggest port.
  const yard = ports.slice().sort((a, b) =>
    ((b.buildings?.shipyard?.level || 0) * 1000 + (b.pop || 0)) - ((a.buildings?.shipyard?.level || 0) * 1000 + (a.pop || 0)))[0];
  const yardLevel = yard.buildings?.shipyard?.level || 0;
  // Class by era + role gaps: capital ships first, then raiders/transports.
  const counts = {};
  for (const f of fleets) for (const [cid, c] of Object.entries(f.classes || {})) counts[cid] = (counts[cid] || 0) + c;
  const totalShips = Math.max(1, Object.values(counts).reduce((a, c) => a + c, 0));
  let classId;
  if (techs.includes('battleships') && yardLevel >= 2) {
    classId = (counts.early_battleship || 0) / totalShips < 0.16 ? 'early_battleship'
      : (counts.cruiser || 0) / totalShips < 0.3 ? 'cruiser'
      : (counts.commerce_raider || 0) / totalShips < 0.14 ? 'commerce_raider' : 'cruiser';
  } else if (techs.includes('ironclads') && yardLevel >= 1) {
    classId = (counts.ironclad || 0) / totalShips < 0.3 ? 'ironclad'
      : (counts.commerce_raider || 0) / totalShips < 0.14 ? 'commerce_raider'
      : (counts.steam_transport || 0) / totalShips < 0.22 ? 'steam_transport' : 'ironclad';
  } else if (techs.includes('naval_steam')) {
    classId = (counts.commerce_raider || 0) / totalShips < 0.12 && yardLevel >= 1 ? 'commerce_raider'
      : (counts.steam_transport || 0) / totalShips < 0.2 ? 'steam_transport' : 'frigate';
  } else {
    classId = seaTransportCapacity(state, n.id) < 8 ? 'clipper_transport'
      : (counts.man_o_war || 0) / totalShips < 0.4 ? 'man_o_war' : 'frigate';
  }
  recruitFleet(state, n.id, yard.id, classId, 1);
}

// ---------- main entry ----------
// ---------- imperial pressure on a Romanian player (QA R2 Major 1) ----------
// The three empires around the principalities occasionally lean on a
// weak or claim-proclaiming player WAL/MOL/ROM with a diplomatic play
// (indemnity/tribute-enforcement ultimatum): back down and pay, find
// backers, or let it escalate. Player-facing only - in observer mode
// this never fires, so AI-vs-AI history and the unification/independence
// headlines are untouched. A player who builds a real army (brigades
// within 2x of the empire) or keeps relations decent is left alone.
const PRESSURE_EMPIRES = ['OTT', 'RUS', 'AUS'];
export function imperialPressureChance(state, empireId) {
  const player = state?.player;
  if (!player || !['WAL', 'MOL', 'ROM'].includes(player)) return 0;
  const me = state.nations[player], empire = state.nations[empireId];
  if (!me?.alive || !empire?.alive || empireId === player) return 0;
  const year = yearOf(state);
  if (year < 1850) return 0; // let the start breathe
  if (atWar(state, empireId, player)) return 0;
  if (activePlays(state).some(p => p.target === player || p.initiator === player)) return 0;
  const ratio = brigadeCount(state, empireId) / Math.max(1, brigadeCount(state, player));
  if (ratio < 2) return 0; // too strong to bully cheaply
  const rel = relationOf(state, empireId, player);
  const claims = (me.decisionsTaken || []).filter(d => d.startsWith('claim_')).length;
  const isSuzerain = me.suzerain === empireId;
  // Pressure must be earned, not random bullying of a quiet tributary
  // (a first cut ultimatum'd an inoffensive WAL in 1851 and the play's
  // backers demanded annexations): a proclaimed claim, real hostility,
  // or tribute arrears to the suzerain. Pre-union, only arrears/hostility
  // count, and the bar is higher.
  const arrears = isSuzerain && (me.treasury || 0) < 0;
  if (!claims && rel > -15 && !arrears) return 0;
  if (player !== 'ROM' && !arrears && rel > -35) return 0;
  if (empireId === 'AUS' && !claims && rel > -35) return 0;
  const empireAtWar = state.wars.some(w => w.attackers.includes(empireId) || w.defenders.includes(empireId));
  if (empireAtWar) return 0; // distracted empires do not send ultimatums
  let p = 0.0009; // weekly base ~4.6%/yr when conditions hold
  if (claims) p += 0.0012 * claims;
  if (rel < -40) p += 0.0008;
  if (arrears) p += 0.0012; // tribute arrears
  if (ratio >= 3.5) p *= 1.4;
  if (relationOf(state, player, 'FRA') >= 50 || relationOf(state, player, 'GBR') >= 50) p *= 0.45;
  return clamp(p, 0, 0.008);
}
export function imperialPressureTick(state, rollOverride = null) {
  if (!state?.player || isObserver(state)) return null;
  const player = state.player;
  if (!['WAL', 'MOL', 'ROM'].includes(player)) return null;
  state._pressureCooldownUntil = state._pressureCooldownUntil || {};
  if ((state._pressureGlobalUntil || 0) > state.day) return null;
  for (const empireId of PRESSURE_EMPIRES) {
    if ((state._pressureCooldownUntil[empireId] || 0) > state.day) continue;
    const chance = imperialPressureChance(state, empireId);
    if (chance <= 0) continue;
    const roll = rollOverride !== null ? rollOverride : rng(state);
    if (roll >= chance) continue;
    const amount = empireId === 'OTT' && state.nations[player].suzerain === 'OTT' ? 120 : 170;
    const res = startPlay(state, empireId, player,
      { nation: empireId, type: 'reparations', target: player, amount });
    if (res?.ok) {
      state._pressureCooldownUntil[empireId] = state.day + 6 * 365;
      state._pressureGlobalUntil = state.day + 4 * 365;
      if (typeof SIM.addNotification === 'function') {
        try { SIM.addNotification(state,
          `${empireId} sends an ultimatum: pay £${amount}k indemnity or face escalation. Mobilize, find backers, or back down.`, 'war'); } catch { /* ignore */ }
      }
      return { empireId, playId: res.playId };
    }
    return null;
  }
  return null;
}

export function aiTick(state) {
  if (!state?.nations) return;
  state.wars ||= []; state.armies ||= {}; state.fleets ||= {}; state.truces ||= [];
  if (!state._armiesInitialized && !Object.keys(state.armies).length) initArmies(state);
  _ownedCache = null; _scoreCache = null; _shortageCache = null; _producerCache = null;
  try {
    aiDiplomacyDrift(state); aiFormation(state);
    _ownedCache = null; _scoreCache = null; // formation may have moved provinces
    aiConcertAlliances(state); aiAllianceCalls(state);
    imperialPressureTick(state);
  }
  catch (err) {
    state.aiErrorCount = (state.aiErrorCount || 0) + 1;
    state.lastAiError = `formation: ${err?.message || err}`;
  }
  const observer = isObserver(state); // player null/'OBSERVER': AI runs everyone
  for (const n of Object.values(state.nations)) {
    if (!n || n.alive === false || (!observer && n.id === state.player)) continue;
    if (!owned(state, n.id).length) continue;
    const mem = (n.ai ||= {});
    try {
      aiBudget(state, n);
      aiResearch(state, n);
      aiConstruction(state, n);
      aiProductionMethods(state, n);
      aiLaws(state, n, mem);
      aiTrade(state, n);
      aiRecruitAndGenerals(state, n);
      aiGarrison(state, n, mem);
      aiWarConduct(state, n);
      aiNaval(state, n, mem); // WS3
      aiDeclareWar(state, n, mem);
      aiColonization(state, n, mem);
      aiMegaproject(state, n);
    } catch (err) {
      // One nation's bad data must not kill the whole tick; count for debugging.
      state.aiErrorCount = (state.aiErrorCount || 0) + 1;
      state.lastAiError = `${n.id}: ${err?.message || err}`;
    }
  }
}
