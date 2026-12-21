// Victoria-Ian AI nations. aiTick(state) weekly (engine calls it with settleWeek).
// Goals: keep every nation solvent and developing, make the theatre live
// (unification pressure, Balkan/GP wars), but no death spirals, no suicidal
// constant war, and no instant annexation of WAL/MOL in 1836.
import * as DATA from './data.js';
import * as SIM from './sim.js';
import {
  armiesOf, brigadeCount, armyStrength, armyOrg, militaryScore, atWar, warBetween,
  orderMove, recruitBrigade, assignGeneral, availableGenerals, mobilize, demobilize,
  declareWar, peaceOffer, makePeace, mergeArmies, targetBrigades, suzerainOf,
  provincesOwned, provincesList, neighborsOf, isAlly, truceBetween, sideScore, addWarGoal, initArmies,
} from './military.js';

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
  state.relations[`${a}|${b}`] = clamp(v, -200, 200);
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
function priceRatio(state, good) {
  const m = state.market?.[good];
  const base = m?.basePrice ?? GOODS[good]?.basePrice;
  if (!m || !isNum(m.price) || !base) return 1;
  return m.price / base;
}
function shortages(state) {
  if (_shortageCache) return _shortageCache;
  _shortageCache = Object.keys(GOODS).filter(g => priceRatio(state, g) > 1.3)
    .sort((a, b) => priceRatio(state, b) - priceRatio(state, a));
  return _shortageCache;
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

// ---------- economy stewardship ----------
function aiBudget(state, n) {
  const treasury = n.treasury || 0;
  const radicals = n.radicals ?? 0;
  const atWarNow = state.wars.some(w => w.attackers.includes(n.id) || w.defenders.includes(n.id));
  let tax = n.taxRate ?? 0.3, tariff = n.tariffRate ?? 0.1, gov = n.govSpending ?? 0.5;
  if (treasury < -300) { tax = Math.min(0.6, tax + 0.06); tariff = Math.min(0.3, tariff + 0.04); gov = Math.max(0.25, gov - 0.1); }
  else if (treasury < 0) { tax = Math.min(0.55, tax + 0.03); }
  else if (treasury > 4000 && radicals > 15) { tax = Math.max(0.2, tax - 0.04); gov = Math.min(0.8, gov + 0.05); }
  else if (treasury > 8000) { tax = Math.max(0.22, tax - 0.03); }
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
  if (n.id === 'JPN') weights = { society: 2.6, production: 2.4, military: 1.6 }; // Meiji modernization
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
  if (n.constructionQueue.length >= 2) return;
  const treasury = n.treasury || 0;
  if (treasury < 250) return; // never build into bankruptcy
  const provs = owned(state, n.id).filter(p => p.controller === n.id || !p.controller);
  if (!provs.length) return;
  const short = shortages(state);
  const known = new Set(n.techs || []);
  const candidates = [];
  for (const [bid, def] of Object.entries(BUILDINGS)) {
    if (def.tech && !known.has(def.tech)) continue;
    const cost = def.constructionCost ?? def.cost ?? 200;
    if (cost > treasury * 0.55) continue;
    const outs = outputsOf(def);
    let score = rng(state) * 0.4;
    for (const g of outs) if (short.includes(g)) score += 3 * priceRatio(state, g);
    for (const g of inputsOf(def)) if (priceRatio(state, g) > 1.5) score -= 1.2;
    if (/rail/.test(bid)) score += 1.1; // railways pay everywhere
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
        if (inputsOf(pm).some(g => priceRatio(state, g) > 1.7)) continue;
        if (callSim('setProductionMethod', state, p.id, bid, pm.id) === null && b && typeof b === 'object') b.pm = pm.id;
        return; // one upgrade per week per nation
      }
    }
  }
}
function aiLaws(state, n, mem) {
  if (n.lawEnactment) return;
  if (state.day - (mem.lastLawDay || -9999) < 240) return;
  if (rng(state) > 0.3) return;
  n.laws ||= {};
  let best = null;
  for (const [group, gdef] of Object.entries(LAW_GROUPS)) {
    const laws = gdef.laws || [];
    const curIdx = laws.findIndex(l => l.id === n.laws[group]);
    laws.forEach((law, idx) => {
      if (law.id === n.laws[group]) return;
      // IG-weighted support; slight preference for moving "forward" (reform).
      let support = 0;
      for (const [ig, v] of Object.entries(law.igSupport || {})) {
        const clout = n.igs?.[ig]?.clout ?? 5;
        support += v * (0.3 + (clout > 2 ? clout / 25 : clout));
      }
      if (idx > curIdx) support += 0.25;
      // Don't gut military service mid-war.
      if (/military|service|conscription/.test(group) &&
          state.wars.some(w => w.attackers.includes(n.id) || w.defenders.includes(n.id))) return;
      if (!best || support > best.support) best = { group, lawId: law.id, support };
    });
  }
  if (!best || best.support < 0.6) return;
  mem.lastLawDay = state.day;
  if (callSim('startLawEnactment', state, n.id, best.group, best.lawId) === null)
    n.lawEnactment = { group: best.group, lawId: best.lawId, progress: 0, support: best.support };
}
function aiTrade(state, n) {
  n.tradeRoutes ||= [];
  if (n.tradeRoutes.length >= 6 || rng(state) > 0.4) return;
  for (const good of shortages(state)) {
    if (n.tradeRoutes.some(r => r.good === good && r.importing)) continue;
    const producers = producersOf(state, good);
    const partner = Object.entries(producers)
      .filter(([id]) => id !== n.id && !atWar(state, n.id, id))
      .sort((a, b) => b[1] - a[1])[0]?.[0];
    if (!partner) continue;
    const res = callSim('createTradeRoute', state, n.id, good, partner, true);
    if (res === null) n.tradeRoutes.push({ good, partner, level: 1, importing: true });
    return;
  }
}

// ---------- military stewardship ----------
function aiRecruitAndGenerals(state, n) {
  const armies = armiesOf(state, n.id);
  // Assign generals to leaderless stacks, biggest first.
  const gens = availableGenerals(state, n.id);
  armies.filter(a => !a.general).sort((a, b) => b.brigades.length - a.brigades.length)
    .forEach((a, i) => { if (gens[i]) assignGeneral(state, a.id, gens[i].id); });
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
    (n.id === 'JPN' && year >= 1868) || (n.id === 'QIN' && atWarNow);
  const target = Math.min(16, targetBrigades(state, n.id) + (atWarNow ? 3 : 0) + (ambitious ? 2 : 0));
  const standing = armiesOf(state, n.id).reduce((s, a) => s + a.brigades.filter(b => !b.reserve).length, 0);
  if (standing >= target) return;
  if ((n.treasury || 0) < (atWarNow ? 40 : 200)) return; // no bankruptcy recruiting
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
  const foeBorder = provincesList(state)
    .filter(p => foeNations.includes(p.owner) && neighborsOf(state, p.id)
      .some(id => { const q = state.provinces[id]; return q && (q.owner === n.id || isAlly(state, n.id, q.owner)); }))
    .map(p => p.id);
  const capital = n.capital && state.provinces[n.capital]?.owner === n.id ? n.capital : owned(state, n.id)[0]?.id;

  for (const army of armiesOf(state, n.id)) {
    if (army.inBattle || army.move) continue;
    const org = armyOrg(army);
    if (army.shattered || org < 22 || armyStrength(army) < 900) {
      if (capital && army.province !== capital) orderMove(state, army.id, capital);
      continue;
    }
    // Tiny fragments consolidate toward the biggest friendly stack.
    if (army.brigades.length <= 1) {
      const big = armiesOf(state, n.id).filter(a => a.id !== army.id && a.brigades.length >= 3)
        .sort((a, b) => b.brigades.length - a.brigades.length)[0];
      if (big && big.province !== army.province) { orderMove(state, army.id, big.province); continue; }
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
    if (!targets.length) continue;
    const dest = nearestProvince(state, army.province, targets);
    if (dest && dest !== army.province) {
      const res = orderMove(state, army.id, dest);
      if (!res.ok && capital && army.province !== capital && rng(state) < 0.3)
        orderMove(state, army.id, capital); // regroup rather than sit stranded
    }
  }
  // Balkan liberation: winning a war vs the Porte after 1876, demand a
  // Bulgarian (later Albanian) successor state instead of just annexing.
  for (const war of myWars) {
    const foes = war.attackers.includes(n.id) ? war.defenders : war.attackers;
    if (!foes.includes('OTT') || war.attackers.includes('OTT')) continue;
    const year = yearOf(state);
    const successor = year >= 1908 && !state.nations.ALB?.alive ? { id: 'ALB', state: 'Macedonia' }
      : year >= 1876 && !state.nations.BUL?.alive ? { id: 'BUL', state: 'Bulgaria' } : null;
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
      (years > 3 && offer.score < 12) || (offer.terms.length && offer.score > offer.required + 12);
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
function objectiveInfo(state, n, targetId) {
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
    return { bonus: 2, minRatio: 0.25, probMult: 1.2 };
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
        ? { bonus: 1.6, minRatio: ausBusy ? 0.45 : 0.7, probMult: ausBusy ? 2.2 : 0.8 }
        : { bonus: -1, minRatio: 1.6, probMult: 0.2 };
    }
    if (targetId === 'FRA') return { bonus: -1.5, minRatio: 1.8, probMult: 0.15 };
  }
  // Romania: independence + Dobruja from the Porte, irredenta later if strong.
  if (me === 'ROM') {
    if (targetId === 'OTT') {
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
    if (year >= 1875 && ottDistracted(state)) return { bonus: 2.2, minRatio: 0.22, probMult: 2.4 };
    if (year >= 1908) return { bonus: 1.8, minRatio: 0.35, probMult: 1.8 };
    return { bonus: 0.3, minRatio: 0.8, probMult: 0.2 };
  }
  if (BALKAN_STATES.includes(me) && BALKAN_STATES.includes(targetId) && year >= 1912)
    return { bonus: 1, minRatio: 1.05, probMult: 1.4 }; // Second Balkan War pattern
  // Russia: periodic pressure on the Porte (Crimean era onward), Balkan patron.
  if (me === 'RUS' && targetId === 'OTT')
    return year >= 1853 ? { bonus: 1.8, minRatio: 0.78, probMult: 1.1 } : { bonus: 0.2, minRatio: 1.3, probMult: 0.3 };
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
      ? { bonus: 1.8, minRatio: 0.35, probMult: 1.8 } : { bonus: -0.5, minRatio: 1.2, probMult: 0.2 }; // Opium Wars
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
    return year < 1850 ? { bonus: 1.2, minRatio: 0.7, probMult: 0.8 } : { bonus: -1, minRatio: 1.8, probMult: 0.1 };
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
  if ((n.infamy || 0) >= 13) return;
  if ((n.treasury || 0) < 120) return;
  if (state.wars.some(w => w.attackers.includes(n.id) || w.defenders.includes(n.id))) return;
  if (state.day - (mem.lastWarDay || -99999) < 420) return; // cooldown ~14 months
  const myScore = milScore(state, n.id);
  const myPop = popOf(state, n.id);
  const myProvs = owned(state, n.id);
  const borderNations = new Set();
  for (const p of myProvs)
    for (const nb of neighborsOf(state, p.id)) {
      const owner = state.provinces[nb]?.owner;
      if (owner && owner !== n.id) borderNations.add(owner);
    }
  // Era pressure: quiet 1836-47, rising through unification/Crimean/Balkan decades.
  const era = year < 1848 ? 0.35 : year < 1860 ? 0.85 : year < 1885 ? 1.3 : year < 1914 ? 1.05 : 0.7;
  const candidates = [];
  for (const targetId of borderNations) {
    const t = state.nations[targetId];
    if (!t || t.alive === false) continue;
    if (truceBetween(state, n.id, targetId)) continue;
    if (isAlly(state, n.id, targetId)) continue;
    const obj = objectiveInfo(state, n, targetId);
    if (obj?.forbidden) continue;
    if ((targetId === 'WAL' || targetId === 'MOL') && year < 1860 &&
        GREAT_POWERS.includes(n.id) && (t.infamy || 0) < 15) continue;
    const tScore = milScore(state, targetId), tPop = popOf(state, targetId);
    const ratio = myScore / Math.max(0.5, tScore);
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
    candidates.push({ targetId, score, probMult: obj?.probMult ?? 1, goalState: obj?.goalState });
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
  if (rng(state) > 0.014 * era * pick.probMult * blobBrake * clamp(pick.score, 0.5, 2.5)) return;
  const myIds = new Set(myProvs.map(p => p.id));
  const myCulture = dominantCulture(state.provinces[n.capital]);
  const borderProvs = owned(state, pick.targetId)
    .filter(p => neighborsOf(state, p.id).some(id => myIds.has(id)));
  const goalProv = (pick.goalState && owned(state, pick.targetId).find(p => p.state === pick.goalState)) ||
    borderProvs.find(p => myCulture && dominantCulture(p) === myCulture) || borderProvs[0];
  const goal = goalProv
    ? { nation: n.id, type: 'annex_state', target: pick.targetId, state: goalProv.state }
    : { nation: n.id, type: 'humiliate', target: pick.targetId };
  const res = declareWar(state, n.id, pick.targetId, goal);
  if (res.ok) mem.lastWarDay = state.day;
}

// ---------- nation formation (AI takes the unification decisions) ----------
function formNation(state, fromIds, toId) {
  if (typeof SIM.formNation === 'function') {
    try {
      SIM.formNation(state, fromIds, toId);
      if (state.nations[toId]?.alive && owned(state, toId).length) return true;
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
    treasury: founders.reduce((s, f) => s + (f.treasury || 0), 0),
    prestige: Math.max(...founders.map(f => f.prestige || 0), def.prestige || 0) + 20,
    infamy: Math.max(...founders.map(f => f.infamy || 0), 0),
    warExhaustion: Math.max(...founders.map(f => f.warExhaustion || 0), 0),
    taxRate: lead.taxRate ?? 0.24, tariffRate: lead.tariffRate ?? 0.1,
    govSpending: lead.govSpending ?? 0.5,
    techs: [...new Set(founders.flatMap(f => f.techs || []))],
    research: lead.research || null, laws: { ...(lead.laws || {}) },
    lawEnactment: null, igs: lead.igs || {}, constructionQueue: [],
    tradeRoutes: lead.tradeRoutes || [], mobilized: founders.some(f => f.mobilized),
    modifiers: lead.modifiers || [], objectivesDone: [], decisionsTaken: [],
    alive: true, radicals: lead.radicals ?? 5,
  });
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
  if (!aliveWithLand('ROM') && aliveWithLand('WAL') && aliveWithLand('MOL') &&
      aiControls(state, 'WAL') && aiControls(state, 'MOL') && year >= 1856 &&
      !atWar(state, 'WAL', 'MOL') && relationOf(state, 'WAL', 'MOL') > -30) {
    let prob = year < 1859 ? 0.004 : year < 1866 ? 0.013 : 0.03;
    if (state.wars.some(w => [...w.attackers, ...w.defenders].some(id => id === 'WAL' || id === 'MOL'))) prob *= 0.5;
    if (rng(state) < prob) formNation(state, ['WAL', 'MOL'], 'ROM');
  }
  // Germany: Prussia controlling most German lands absorbs the remaining minors.
  if (!aliveWithLand('GER') && aliveWithLand('PRU') && aiControls(state, 'PRU') && year >= 1866) {
    const share = cultureControlShare(state, 'PRU', 'german');
    if ((share >= 0.55 || (year >= 1871 && share >= 0.45)) && rng(state) < 0.03) {
      const absorb = GERMAN_MINORS.filter(id => aliveWithLand(id) && aiControls(state, id) &&
        milScore(state, id) < milScore(state, 'PRU'));
      formNation(state, ['PRU', ...absorb], 'GER');
    }
  }
  // Italy: Sardinia controlling half the peninsula absorbs the remaining states.
  if (!aliveWithLand('ITA') && aliveWithLand('SAR') && aiControls(state, 'SAR') && year >= 1861) {
    const share = cultureControlShare(state, 'SAR', 'italian');
    if ((share >= 0.5 || (year >= 1870 && share >= 0.42)) && rng(state) < 0.03) {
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
}

const COLONIAL_POWERS = ['GBR','FRA','GER','ITA','SPA','POR','NLD','BEL','RUS','USA','JPN'];
function aiColonization(state, n, mem) {
  if (typeof SIM.queueColonization !== 'function') return;
  if (!COLONIAL_POWERS.includes(n.id)) return;
  const year = yearOf(state);
  if (year < 1850) return;
  if ((n.treasury || 0) < 300) return;
  if (state.day - (mem.lastColonyDay || -99999) < 200) return;
  // Scramble for Africa after 1880; steadier expansion before.
  const prob = year >= 1880 ? 0.16 : year >= 1870 ? 0.07 : 0.03;
  if (rng(state) > prob) return;
  const unc = owned(state, 'UNC');
  if (!unc.length) return;
  const mine = new Set(owned(state, n.id).map(p => p.id));
  // Prefer coastal UNC provinces adjacent to our territory/colonies, then any coastal.
  const adjacent = unc.filter(p => neighborsOf(state, p.id).some(id => mine.has(id)));
  const pool = (adjacent.length ? adjacent : unc).filter(p => p.coastal || p.port);
  const target = (pool.length ? pool : adjacent)[Math.floor(rng(state) * (pool.length ? pool.length : adjacent.length))];
  if (!target) return;
  mem.lastColonyDay = state.day;
  try { SIM.queueColonization(state, n.id, target.id); } catch { /* API shape guard */ }
}

// ---------- main entry ----------
export function aiTick(state) {
  if (!state?.nations) return;
  state.wars ||= []; state.armies ||= {}; state.fleets ||= {}; state.truces ||= [];
  if (!state._armiesInitialized && !Object.keys(state.armies).length) initArmies(state);
  _ownedCache = null; _scoreCache = null; _shortageCache = null; _producerCache = null;
  try { aiDiplomacyDrift(state); aiFormation(state); }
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
      aiWarConduct(state, n);
      aiDeclareWar(state, n, mem);
      aiColonization(state, n, mem);
    } catch (err) {
      // One nation's bad data must not kill the whole tick; count for debugging.
      state.aiErrorCount = (state.aiErrorCount || 0) + 1;
      state.lastAiError = `${n.id}: ${err?.message || err}`;
    }
  }
}
