// Victoria-Ian simulation core: economy/market/pops/politics/laws/tech/
// construction/budget/trade, save/load, rankings. Pure JS, no DOM, deterministic
// (seeded RNG only; no Math.random anywhere in this module).
// World map (325 provinces, graded density); scope 1836-1900, depth in the
// first 50 years. Systems: slavery/abolition, migration, colonization of
// uncolonized (UNC) provinces, Suez/Panama megaprojects, building ownership
// dividends, chartered companies, administrative resources (bureaucracy/
// influence/authority), market access, customs unions/subject markets, debt
// limits/default, political movements, parties/elections, tech diffusion.
//
// NOTE: createGame leaves state.armies = {} and state.fleets = {}. Starting
// armies/fleets are added by military.js via initArmies(state) (called by
// engine/UI after createGame). This keeps ownership boundaries clean while
// createGame still returns a fully playable economic/political state.
// state.player may be null (observer mode: createGame(null) / 'OBSERVER').
// Building `employment` is a fill fraction 0..1; `profit` is money/week/level.

import {
  GOODS, BUILDINGS, TECHS, LAW_GROUPS, INTEREST_GROUPS, UNIT_TYPES,
  NATIONS, PROVINCES, PROVINCE_BY_ID, COMPANIES, neighborsOf as dataNeighbors,
} from './data.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const finite = (v, d = 0) => (Number.isFinite(v) ? v : d);
const SERVICE = new Set(['railway', 'port', 'university', 'barracks', 'construction_sector']);
const RGO_BOOST = { logging_camp: ['timber'], mine: ['coal', 'iron', 'sulphur', 'oil', 'nitrate'], plantation: ['cotton', 'tea_coffee', 'opium', 'rubber'] };
// RGO output (units/week) per resource point, calibrated vs 1836 demand.
const RGO_YIELD = { grain: 0.007, timber: 0.010, coal: 0.010, iron: 0.006, wine: 0.0032, cotton: 0.009, sulphur: 0.010, oil: 0.010, tea_coffee: 0.0045, opium: 0.006, rubber: 0.006, nitrate: 0.008 };
const BUILDING_SCALE = 0.25; // throughput scale so building IO matches RGO/pop scale
// Weekly consumption per thousand pops.
const CONSUMPTION = {
  grain: 0.00022, food: 0.000032, clothes: 0.00002, furniture: 0.0000018,
  wine: 0.00002, tea_coffee: 0.000015, luxury_clothes: 0.000002,
  luxury_furniture: 0.0000018, paper: 0.0000025, glass: 0.0000025,
  timber: 0.00004, coal: 0.00003, tools: 0.000002, fabric: 0.00001,
  opium: 0.000004, rubber: 0.0000025, nitrate: 0.000003,
};
// Residual off-map supply/demand (the world is on-map now; this is smuggling,
// minor ports and unmodelled regions only).
const OFFMAP_SUPPLY = { tea_coffee: 0.4, cotton: 0.9, grain: 0.6, timber: 0.4, sulphur: 0.2, oil: 0.1, opium: 0.15 };
const OFFMAP_DEMAND = { ships: 0.8, arms: 0.5, artillery: 0.2, clothes: 0.4, wine: 0.3, luxury_clothes: 0.12, tools: 0.25, rubber: 0.2, nitrate: 0.2 };
// Vic3 profession set. Existing saves/modules using the old ten still work:
// new professions start small and grow through profession migration.
const PROFESSIONS = ['farmers', 'peasants', 'laborers', 'craftsmen', 'machinists', 'clerks',
  'engineers', 'shopkeepers', 'capitalists', 'aristocrats', 'bureaucrats', 'soldiers',
  'officers', 'clergy', 'slaves'];

export function rng(state) {
  // Deterministic LCG (Numerical Recipes constants), state.rngState uint32.
  state.rngState = (Math.imul(state.rngState >>> 0, 1664525) + 1013904223) >>> 0;
  return state.rngState / 4294967296;
}

export function addNotification(state, text, kind = 'info') {
  state.notifications.push({ day: state.day, text, kind });
  if (state.notifications.length > 200) state.notifications.splice(0, state.notifications.length - 200);
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function dateString(state) {
  const d = state.date || { y: 1836, m: 1, d: 1 };
  return `${d.d} ${MONTHS[clamp(d.m, 1, 12) - 1]} ${d.y}`;
}

export function provincesOf(state, nationId) {
  return Object.values(state.provinces).filter((p) => p.owner === nationId);
}

// Sum of an effect key from laws + techs + active modifiers.
export function effectOf(state, nation, key) {
  let v = 0;
  for (const [group, lawId] of Object.entries(nation.laws || {})) {
    const law = (LAW_GROUPS[group]?.laws || []).find((l) => l.id === lawId);
    if (law?.effects?.[key]) v += law.effects[key];
  }
  for (const t of nation.techs || []) if (TECHS[t]?.effects?.[key]) v += TECHS[t].effects[key];
  for (const m of nation.modifiers || []) {
    if ((m.untilDay == null || m.untilDay >= state.day) && m.effects?.[key]) v += m.effects[key];
  }
  return v;
}

const EFFECT_KEYS = ['industry','agriculture','mining','trade','construction','bureaucracy','taxEfficiency','tariffEfficiency','literacy','research','growth','radicals','sol','prestige','military'];
function allEffects(state, nation) {
  const eff = {};
  const add = (effects) => { if (effects) for (const k in effects) eff[k] = (eff[k] || 0) + effects[k]; };
  for (const [group, lawId] of Object.entries(nation.laws || {})) {
    add((LAW_GROUPS[group]?.laws || []).find((l) => l.id === lawId)?.effects);
  }
  for (const t of nation.techs || []) add(TECHS[t]?.effects);
  for (const m of nation.modifiers || []) if (m.untilDay == null || m.untilDay >= state.day) add(m.effects);
  return eff;
}
function ownerMap(state) {
  const map = {};
  for (const p of Object.values(state.provinces)) (map[p.owner] ||= []).push(p);
  return map;
}

function initialProfessions(provDef, nationDef) {
  const levels = Object.values(provDef.buildings || {}).reduce((a, b) => a + b, 0);
  const urban = clamp(levels / 8, 0, 1);
  const shares = {
    craftsmen: 0.03 + 0.15 * urban,
    machinists: 0.002 + 0.012 * urban,
    laborers: 0.07 + 0.09 * urban,
    clerks: 0.008 + 0.026 * urban,
    engineers: 0.001 + 0.004 * urban,
    shopkeepers: 0.01 + 0.02 * urban,
    capitalists: 0.004 + 0.008 * urban,
    aristocrats: nationDef.startingLaws.labor === 'serfdom' ? 0.02 : 0.014,
    bureaucrats: 0.012,
    soldiers: 0.013,
    officers: 0.002,
    clergy: 0.012,
    peasants: 0,
    slaves: provDef.slaveShare || 0,
  };
  if (!shares.slaves && (provDef.owner1836 === 'EGY' || provDef.owner1836 === 'OTT')) shares.slaves = 0.004;
  const rest = Math.max(0.05, 1 - Object.values(shares).reduce((a, b) => a + b, 0));
  // Subsistence peasants vs market farmers: serfdom/tenant systems keep most
  // cultivators as peasants; free-labour systems make them farmers.
  const laborLaw = nationDef.startingLaws.labor;
  const peasantShare = laborLaw === 'serfdom' ? 0.62 : laborLaw === 'tenant_farming' ? 0.45 : 0.18;
  shares.peasants = rest * peasantShare;
  shares.farmers = rest - shares.peasants;
  const total = Object.values(shares).reduce((a, b) => a + b, 0);
  const profs = {};
  for (const p of PROFESSIONS) profs[p] = (shares[p] || 0) / total * provDef.pop;
  return profs;
}

function makeNation(state, id, def) {
  const igs = {};
  for (const ig of Object.keys(INTEREST_GROUPS)) {
    igs[ig] = { clout: def.igStrength[ig] ?? 5, approval: 0 };
  }
  return {
    id, name: def.name, color: def.color, capital: def.capital,
    treasury: def.treasury, prestige: def.prestige, infamy: 0, warExhaustion: 0,
    taxRate: def.taxRate, tariffRate: def.tariffRate, govSpending: def.govSpending,
    techs: [...def.techs], research: null,
    laws: { ...def.startingLaws }, lawEnactment: null,
    igs, constructionQueue: [], tradeRoutes: [],
    mobilized: false, modifiers: [], objectivesDone: [], decisionsTaken: [],
    alive: true, suzerain: def.suzerain || null,
    playable: def.playable !== false, region: def.region || 'europe',
    companies: [], movements: [], parties: [], customsUnion: def.suzerain || null,
    admin: { bureaucracy: 0, influence: 0, authority: 0 },
    dividends: 0, debtLimit: 900, lastElectionDay: -1460,
    gdp: 0, weeklyBalance: 0, literacy: 20, radicals: 5, loyalists: 10, solAvg: 14,
    productivity: 1, bankrupt: false, _bankruptCooldown: 0,
  };
}

export function createGame(playerId, seed = 1836) {
  const player = (playerId && NATIONS[playerId] && !NATIONS[playerId].formable && NATIONS[playerId].playable !== false) ? playerId : null;
  const state = {
    version: 1, seed, rngState: (seed >>> 0) || 1836, day: 0, week: 0,
    date: { y: 1836, m: 1, d: 1 }, player,
    nations: {}, provinces: {}, market: {},
    armies: {}, fleets: {}, wars: [], battles: {},
    relations: {}, eventLog: [], firedEvents: [], pendingEvent: null,
    notifications: [], nextId: 1, gameOver: false,
    migrationStats: { totalMoved: 0, byDestination: {}, bySource: {} },
    colonization: [], megaprojects: [], suezOpen: false, panamaOpen: false,
  };
  for (const [id, def] of Object.entries(NATIONS)) {
    if (def.formable) continue;
    state.nations[id] = makeNation(state, id, def);
  }
  // Abolished before 1836 (Haiti 1804, Chile 1823, Mexico 1829): preset
  // slavery_allowed in data.js is wrong for these three.
  for (const id of ['MEX', 'HAI', 'CHL'])
    if (state.nations[id]) state.nations[id].laws.slavery = 'abolition';
  for (const def of PROVINCES) {
    const nationDef = NATIONS[def.owner1836];
    const buildings = {};
    for (const [bid, level] of Object.entries(def.buildings || {})) {
      const pmId = def.buildingPms?.[bid];
      const pm = BUILDINGS[bid].pms.some((p) => p.id === pmId) ? pmId : BUILDINGS[bid].pms[0].id;
      buildings[bid] = { level, pm, employment: 0.8, profit: 0 };
    }
    const edu = nationDef.startingLaws.education;
    let literacy = clamp(14 + nationDef.techs.length * 2.4 + (edu === 'public_schools' ? 14 : edu === 'religious_schools' ? 4 : 0), 5, 78);
    if ((nationDef.region === 'asia' || nationDef.region === 'africa') && nationDef.techs.length <= 2) literacy *= 0.55;
    if (def.owner1836 === 'JPN') literacy = clamp(literacy * 2.1, 5, 62); // Edo literacy was high
    if (def.owner1836 === 'USA' || def.owner1836 === 'CAN') literacy = clamp(literacy * 1.25, 5, 80);
    state.provinces[def.id] = {
      id: def.id, name: def.name, state: def.state, region: def.region || 'europe',
      owner: def.owner1836, controller: def.owner1836,
      x: def.x, y: def.y, terrain: def.terrain, coastal: def.coastal,
      port: def.port, fort: def.fort, pop: def.pop,
      professions: initialProfessions(def, nationDef),
      culture: def.cultures, cultures: def.cultures, religion: def.religion,
      sol: 14, radicals: 5, loyalists: 10, literacy,
      resources: { ...def.resources }, buildings, occupation: 0,
      history: def.history || null, romanianRegion: !!def.romanianRegion,
      islandGroup: def.islandGroup || null, modifiers: [], marketAccess: 0.7,
      // Soft carrying capacity: huge Asian provinces must not shrink toward a
      // European-sized cap. Capacity grows slowly with development (settleMonth).
      capacity: Math.max(850 + Object.values(def.resources || {}).reduce((x, y) => x + y, 0) * 11
        + Object.values(def.buildings || {}).reduce((x, y) => x + y, 0) * 320, def.pop * 1.4),
      // Native resistance to colonization (UNC provinces): pop + terrain.
      resistance: def.owner1836 === 'UNC'
        ? clamp(18 + def.pop / 28 + (def.terrain === 'mountains' || def.terrain === 'forest' ? 22 : def.terrain === 'desert' ? 8 : 0), 10, 95)
        : 0,
    };
  }
  for (const [gid, g] of Object.entries(GOODS)) {
    state.market[gid] = { price: g.basePrice, supply: 0, demand: 0, basePrice: g.basePrice };
  }
  // Suzerainty relations + a few starting trade routes.
  for (const n of Object.values(state.nations)) {
    if (n.suzerain && state.nations[n.suzerain]) {
      // Relations are symmetric everywhere (one value per pair).
      state.relations[`${n.id}|${n.suzerain}`] = 20;
      state.relations[`${n.suzerain}|${n.id}`] = 20;
    }
  }
  const seedRoutes = [
    ['GBR', 'tea_coffee', 'OTT', true, 2], ['GBR', 'cotton', 'EGY', true, 2],
    ['FRA', 'wine', 'GBR', false, 1], ['WAL', 'grain', 'OTT', false, 1],
    ['MOL', 'grain', 'OTT', false, 1], ['OTT', 'grain', 'WAL', true, 1],
    ['RUS', 'grain', 'GBR', false, 1], ['SWE', 'timber', 'GBR', false, 1],
    ['EGY', 'cotton', 'GBR', false, 2], ['BEL', 'steel', 'FRA', false, 1],
    // World trade 1836: China tea, American cotton, Indian opium, Brazil coffee.
    ['GBR', 'tea_coffee', 'QIN', true, 3], ['GBR', 'cotton', 'USA', true, 3],
    ['USA', 'cotton', 'GBR', false, 3], ['IND', 'opium', 'QIN', false, 3],
    ['QIN', 'tea_coffee', 'GBR', false, 2], ['BRA', 'tea_coffee', 'USA', false, 2],
    ['USA', 'tea_coffee', 'BRA', true, 1], ['ARG', 'grain', 'GBR', false, 1],
    ['NLD', 'tea_coffee', 'GBR', false, 2], ['JPN', 'tea_coffee', 'USA', false, 1],
    ['CAN', 'timber', 'GBR', false, 2], ['SPA', 'tea_coffee', 'USA', false, 1],
  ];
  for (const [nation, good, partner, importing, level] of seedRoutes) {
    if (state.nations[nation]) state.nations[nation].tradeRoutes.push({ good, partner, level, importing });
  }
  // Prime cached stats so UI/observer runs see sane numbers before first tick.
  for (const n of Object.values(state.nations)) refreshNationCache(state, n);
  addNotification(state, player
    ? `1836: you lead ${state.nations[player].name}.`
    : '1836: observer mode.', 'info');
  return state;
}

function refreshNationCache(state, nation, provs = provincesOf(state, nation.id)) {
  const pop = provs.reduce((a, p) => a + p.pop, 0);
  if (pop > 0) {
    nation.literacy = provs.reduce((a, p) => a + p.literacy * p.pop, 0) / pop;
    nation.solAvg = provs.reduce((a, p) => a + p.sol * p.pop, 0) / pop;
    nation.radicals = provs.reduce((a, p) => a + p.radicals * p.pop, 0) / pop;
    nation.loyalists = provs.reduce((a, p) => a + p.loyalists * p.pop, 0) / pop;
  }
  return { provs, pop };
}

function pmOf(buildingId, pmId) {
  const b = BUILDINGS[buildingId];
  return b.pms.find((p) => p.id === pmId) || b.pms[0];
}

// ---------------- Weekly settlement: market, production, budget ----------------
export function settleWeek(state) {
  state.week = (state.week || 0) + 1;
  const supply = {}, demand = {};
  for (const gid of Object.keys(GOODS)) {
    supply[gid] = OFFMAP_SUPPLY[gid] || 0;
    demand[gid] = OFFMAP_DEMAND[gid] || 0;
  }
  // Per-nation weekly accounts.
  const acct = {};
  for (const n of Object.values(state.nations)) {
    acct[n.id] = { incomeBase: 0, rgoTaxable: 0, wageBill: 0, profit: 0, govService: 0, tradeNet: 0, tariff: 0, va: 0, constructionGoods: 0 };
  }
  const price = (gid) => state.market[gid].price;
  const EFF = {}; for (const n of Object.values(state.nations)) EFF[n.id] = allEffects(state, n);
  const owners = ownerMap(state);
  const upkeepBy = {};
  const brigadesBy = {};
  for (const army of Object.values(state.armies || {})) {
    let u = 0;
    for (const br of army.brigades || []) {
      u += (UNIT_TYPES[br.type]?.upkeep || 0.6) * clamp((br.strength || 0) / 3000, 0, 1);
      brigadesBy[army.nation] = (brigadesBy[army.nation] || 0) + 1;
    }
    upkeepBy[army.nation] = (upkeepBy[army.nation] || 0) + u;
  }
  // Military upkeep scales with era/tech (rifles, artillery, staffs, pensions)
  // and mobilization; very large armies get modest economies of scale so a
  // great-power establishment is expensive but not instantly bankrupting.
  for (const [id, u] of Object.entries(upkeepBy)) {
    const n = state.nations[id];
    const milTechs = (n?.techs || []).filter((t) => TECHS[t]?.category === 'military').length;
    const scale = clamp(16 / Math.max(16, brigadesBy[id] || 0), 0.62, 1);
    upkeepBy[id] = u * (1.15 + milTechs * 0.045) * scale * (n?.mobilized ? 1.7 : 1)
      + (brigadesBy[id] || 0) * 0.12; // officer corps / pensions per brigade
  }
  for (const fleet of Object.values(state.fleets || {})) {
    upkeepBy[fleet.nation] = (upkeepBy[fleet.nation] || 0) + 0.22 * (fleet.ships || 1);
  }

  for (const prov of Object.values(state.provinces)) {
    const nation = state.nations[prov.owner];
    if (!nation || !nation.alive) continue;
    const a = acct[nation.id];
    const prod = clamp(nation.productivity || 1, 0.5, 3.2);
    const industryEff = 1 + (EFF[nation.id].industry || 0);
    const agriEff = 1 + (EFF[nation.id].agriculture || 0);
    const miningEff = 1 + (EFF[nation.id].mining || 0);
    // Infrastructure throughput bonus + market access (spec: infrastructure
    // limits how well a province reaches its market). Landlocked, undeveloped
    // provinces sell at a discount; ports/railways/coast raise access to 1.
    let infra = 1;
    if (prov.buildings.railway) infra += 0.05 * prov.buildings.railway.level * prov.buildings.railway.employment;
    if (prov.buildings.port) infra += 0.04 * prov.buildings.port.level * prov.buildings.port.employment;
    if (prov.port) infra += 0.015 * prov.port;
    prov.marketAccess = clamp(0.38 + (prov.coastal ? 0.14 : 0) + (prov.port || 0) * 0.09
      + (prov.buildings.railway ? 0.16 * prov.buildings.railway.level * prov.buildings.railway.employment : 0)
      + (prov.buildings.port ? 0.1 * prov.buildings.port.level * prov.buildings.port.employment : 0)
      + (prov.buildings.construction_sector ? 0.05 : 0), 0.3, 1);
    infra *= 0.72 + 0.28 * prov.marketAccess;
    const occupied = prov.controller !== prov.owner ? 0.35 : 1;

    // Employment fill ratios per profession.
    const jobDemand = {};
    for (const [bid, b] of Object.entries(prov.buildings)) {
      const pm = pmOf(bid, b.pm);
      for (const [prof, jobs] of Object.entries(pm.jobs)) jobDemand[prof] = (jobDemand[prof] || 0) + jobs * b.level;
    }
    const fill = {};
    for (const prof of PROFESSIONS) {
      fill[prof] = jobDemand[prof] ? clamp((prov.professions[prof] || 0) / jobDemand[prof], 0, 1) : 1;
    }

    // --- RGO production ---
    const rgoLabor = (prov.professions.farmers || 0) + (prov.professions.peasants || 0)
      + (prov.professions.laborers || 0) + (prov.professions.slaves || 0);
    // Enslaved labour is coerced and cheap: plantation/RGO output bonus, paid
    // for in radicalism and abolitionist pressure (settleMonth movements).
    const slaveBonus = rgoLabor > 0 ? 1 + 0.55 * ((prov.professions.slaves || 0) / rgoLabor) : 1;
    const totalRes = Object.values(prov.resources).reduce((x, y) => x + y, 0);
    const laborFactor = totalRes > 0 ? clamp(rgoLabor / (totalRes * 7), 0.15, 1) : 0;
    let rgoValue = 0;
    for (const [gid, amount] of Object.entries(prov.resources)) {
      if (gid === 'oil' && !nation.techs.includes('oil_drilling')) continue; // seeps only, pre-drilling
      let boost = 1;
      for (const [bid, goods] of Object.entries(RGO_BOOST)) {
        if (goods.includes(gid) && prov.buildings[bid]) boost += 0.35 * prov.buildings[bid].level * prov.buildings[bid].employment;
      }
      const eff = ['grain', 'wine', 'cotton', 'tea_coffee', 'opium', 'rubber'].includes(gid) ? agriEff : miningEff;
      const out = amount * (RGO_YIELD[gid] || 0.005) * laborFactor * boost * eff * prod * infra * occupied * slaveBonus;
      supply[gid] += out;
      rgoValue += out * price(gid);
    }
    prov._rgoIncomePerFarmer = rgoLabor > 0 ? rgoValue / rgoLabor : 0;
    a.va += rgoValue;
    const taxableShare = nation.laws.labor === 'serfdom' ? 0.4 : nation.laws.labor === 'tenant_farming' ? 0.55 : 0.8;
    a.rgoTaxable += rgoValue * taxableShare;
    a.incomeBase += rgoValue * 0.35; // non-taxable portion still counts a little via fees/dues

    // --- Buildings ---
    let wageIncome = 0, employedJobs = 0;
    for (const [bid, b] of Object.entries(prov.buildings)) {
      const pm = pmOf(bid, b.pm);
      const jobsTotal = Object.values(pm.jobs).reduce((x, y) => x + y, 0) * b.level;
      const empTarget = jobsTotal > 0
        ? Object.entries(pm.jobs).reduce((s, [prof, j]) => s + fill[prof] * j, 0) / (jobsTotal / b.level)
        : 1;
      // Profitability feedback: loss-makers shed labour, profitable ones hire.
      const profitSignal = b.profit > 0.2 ? 1 : b.profit < -0.5 ? 0.55 : 0.85;
      b.employment = clamp(b.employment + (clamp(empTarget * profitSignal, 0.05, 1) - b.employment) * 0.25, 0.03, 1);
      // Diminishing returns: each added level in a province yields less
      // (congestion, marginal sites, managerial span) - no infinite stacking.
      const scale = BUILDING_SCALE * b.level * b.employment * prod * infra * occupied
        / (1 + Math.max(0, b.level - 1) * 0.09);
      let inputCost = 0, outputValue = 0;
      for (const [gid, qty] of Object.entries(pm.inputs)) {
        demand[gid] += qty * scale;
        inputCost += qty * scale * price(gid);
      }
      if (!SERVICE.has(bid) && !RGO_BOOST[bid]) {
        let companyBonus = 1;
        for (const cid of nation.companies || []) {
          const comp = COMPANIES[cid];
          if (comp && comp.buildings.includes(bid)) companyBonus += comp.bonus;
        }
        for (const [gid, qty] of Object.entries(pm.outputs)) {
          const out = qty * scale * industryEff * companyBonus;
          supply[gid] += out;
          outputValue += out * price(gid);
        }
      }
      let revenue = outputValue;
      if (bid === 'railway' || bid === 'port') revenue = b.level * b.employment * 1.6 * (1 + (EFF[nation.id].trade || 0));
      if (RGO_BOOST[bid]) revenue = rgoValue * 0.12 * b.level * b.employment; // share of boosted RGO
      if (bid === 'plantation') {
        // Plantations also ship their PM output directly (cotton/sugar/opium).
        for (const [gid, qty] of Object.entries(pm.outputs)) {
          const out = qty * scale * agriEff * slaveBonus;
          supply[gid] += out;
          revenue += out * price(gid);
        }
      }
      const va = revenue - inputCost;
      const wages = Math.max(0, va) * 0.64 + (SERVICE.has(bid) ? jobsTotal * b.employment * 0.012 : 0);
      b.profit = b.level > 0 ? (va - wages) / b.level : 0;
      wageIncome += wages;
      employedJobs += jobsTotal * b.employment;
      a.wageBill += wages;
      a.profit += Math.max(0, va - wages);
      a.incomeBase += wages + Math.max(0, va - wages) * 0.8;
      a.va += Math.max(0, va);
      if (bid === 'university' || bid === 'barracks') a.govService += wages + inputCost;
      if (bid === 'construction_sector') a.govService += (wages + inputCost) * 0.5;
    }
    prov._wagePerWorker = employedJobs > 0 ? wageIncome / employedJobs : 0;
    prov._employedJobs = employedJobs;

    // --- Pop consumption demand ---
    const solFactor = clamp(prov.sol / 15, 0.5, 1.8);
    // Manufactured-goods demand scales with development: a Qing peasant
    // province does not buy paper, glass and tools like a Lancashire town.
    const devFactor = clamp(0.3 + prov.literacy / 55, 0.35, 1.25);
    for (const [gid, coeff] of Object.entries(CONSUMPTION)) {
      const staple = gid === 'grain' || gid === 'timber' || gid === 'coal';
      const factor = staple ? solFactor * Math.sqrt(devFactor)
        : gid.startsWith('luxury') || gid === 'tea_coffee' || gid === 'opium'
          ? solFactor * solFactor * devFactor
          : solFactor * devFactor;
      demand[gid] += prov.pop * coeff * factor;
    }
  }

  // --- Trade routes ---
  for (const nation of Object.values(state.nations)) {
    if (!nation.alive) continue;
    const a = acct[nation.id];
    for (const route of nation.tradeRoutes) {
      if (!GOODS[route.good]) continue;
      const qty = 0.35 * clamp(route.level, 0.2, 5);
      const value = qty * price(route.good);
      if (route.importing) {
        supply[route.good] += qty;
        a.tradeNet -= value * 0.18; // freight/insurance share borne by state-backed merchants
        a.tariff += value * nation.tariffRate * (1 + (EFF[nation.id].tariffEfficiency || 0));
      } else {
        demand[route.good] += qty;
        a.tradeNet += value * 0.18;
        a.tariff += value * nation.tariffRate * 0.4;
      }
    }
  }

  // --- Construction progress + goods demand ---
  for (const nation of Object.values(state.nations)) {
    if (!nation.alive || !nation.constructionQueue.length) continue;
    let capacity = 4 + (EFF[nation.id].construction || 0) * 10;
    for (const prov of owners[nation.id] || []) {
      const cs = prov.buildings.construction_sector;
      if (cs) capacity += 6 * cs.level * cs.employment;
    }
    capacity = Math.max(1.5, capacity);
    const queue = nation.constructionQueue;
    const weights = queue.map((_, i) => 1 / (i + 1));
    const wSum = weights.reduce((x, y) => x + y, 0);
    for (let i = queue.length - 1; i >= 0; i--) {
      const item = queue[i];
      const points = capacity * weights[i] / wSum;
      item.progress += points;
      const frac = points / Math.max(1, item.cost);
      demand.timber += frac * 2.2; demand.steel += frac * 1.1; demand.tools += frac * 0.7;
      if (item.progress >= item.cost) {
        const prov = state.provinces[item.province];
        if (prov && prov.owner === nation.id && BUILDINGS[item.building]) {
          const existing = prov.buildings[item.building];
          if (existing) existing.level += 1;
          else prov.buildings[item.building] = { level: 1, pm: BUILDINGS[item.building].pms[0].id, employment: 0.4, profit: 0 };
          if (state.player === nation.id) addNotification(state, `Construction complete: ${BUILDINGS[item.building].name} in ${prov.name}.`, 'construction');
        }
        queue.splice(i, 1);
      }
    }
  }

  // --- Prices: move toward demand/supply equilibrium, bounded 0.25x..4x base ---
  for (const [gid, m] of Object.entries(state.market)) {
    m.supply = supply[gid]; m.demand = demand[gid];
    const ratio = clamp((demand[gid] + 0.05) / (supply[gid] + 0.05), 0.15, 6);
    const target = clamp(m.basePrice * Math.pow(ratio, 0.55), m.basePrice * 0.25, m.basePrice * 4);
    m.price = clamp(m.price + (target - m.price) * 0.18, m.basePrice * 0.25, m.basePrice * 4);
    if (!Number.isFinite(m.price)) m.price = m.basePrice;
  }

  // --- Budgets ---
  // Canal tolls flow to whoever holds the isthmus provinces.
  const canalTolls = {};
  if (state.suezOpen && state.provinces.suez) canalTolls[state.provinces.suez.owner] = (canalTolls[state.provinces.suez.owner] || 0) + 7;
  if (state.panamaOpen && state.provinces.panama) canalTolls[state.provinces.panama.owner] = (canalTolls[state.provinces.panama.owner] || 0) + 6;
  for (const nation of Object.values(state.nations)) {
    if (!nation.alive) { nation.weeklyBalance = 0; continue; }
    const a = acct[nation.id];
    const { pop } = refreshNationCache(state, nation, owners[nation.id] || []);
    // Building ownership: profit split by economy law. State share is a
    // dividend to the treasury; private shares were already counted as
    // taxable income. Cooperative share lifts SoL via income base.
    const own = ownershipShares(state, nation);
    nation.dividends = a.profit * own.state;
    a.incomeBase += a.profit * own.coop * 0.5;
    // Corruption/waste: when the bureaucracy cannot cover the state's
    // provinces and laws (admin.bureaucracy < 0), revenue leaks before it
    // reaches the treasury. Building administration is a real investment.
    const adminBal = nation.admin?.bureaucracy || 0;
    const corruption = adminBal < 0 ? clamp(-adminBal / 130, 0, 0.32) : 0;
    const taxEff = clamp(0.45 + (EFF[nation.id].bureaucracy || 0) + (EFF[nation.id].taxEfficiency || 0) + nation.literacy / 220, 0.25, 1.05)
      * (1 - corruption);
    // Tax evasion rises at punitive rates: doubling the rate never doubles yield.
    const effTaxRate = nation.taxRate * (1 - 0.3 * Math.max(0, nation.taxRate - 0.28));
    const taxIncome = effTaxRate * taxEff * (a.incomeBase + a.rgoTaxable);
    let tribute = 0;
    if (nation.suzerain && state.nations[nation.suzerain]?.alive) {
      // Suzerainty is a real fiscal burden until independence is won.
      tribute = Math.max(0.3, taxIncome * 0.18);
      state.nations[nation.suzerain].treasury += tribute;
    }
    const upkeep = upkeepBy[nation.id] || 0;
    // Per-capita state costs soften at huge population (Qing/India): the
    // bureaucracy does not scale linearly to 400 million subjects. Costs
    // scale with development (literacy): a modern state pays modern salaries
    // everywhere, which is the sink that stops rich minors snowballing.
    const effectivePop = pop <= 12000 ? pop : 12000 + (pop - 12000) * 0.24;
    const devFactor = 0.45 + nation.literacy / 60;
    const provs = owners[nation.id] || [];
    const buildingLevels = provs.reduce((sum, p) => sum + Object.values(p.buildings).reduce((x, b) => x + b.level, 0), 0);
    // Administration: per-province + per-capita, development-scaled.
    const adminCost = (provs.length * 0.085 + effectivePop * 0.00034) * devFactor
      * (0.55 + nation.govSpending * 0.7);
    // Infrastructure/building maintenance: the built stock must be maintained.
    const maintenance = buildingLevels * 0.042 * (0.65 + nation.literacy / 85);
    const waste = adminBal < 0 ? -adminBal * 0.045 : 0;
    const govCost = nation.govSpending * (effectivePop * 0.0015 * (0.5 + nation.literacy / 52) + a.govService * 1.05)
      + upkeep + adminCost + maintenance + waste;
    let interest = 0;
    if (nation.treasury < 0) interest = -nation.treasury * 0.0022; // ~12%/yr on debt
    // Customs union / subject market: a quarter of member tariffs pool to
    // the union leader (suzerain by default).
    let tariffKept = a.tariff;
    const unionLeader = nation.customsUnion && nation.customsUnion !== nation.id ? state.nations[nation.customsUnion] : null;
    if (unionLeader?.alive) {
      const pooled = a.tariff * 0.25;
      tariffKept -= pooled;
      unionLeader.treasury += pooled;
    }
    // Idle-balance fiscal drag: patronage, court, debt service and waste
    // scale with a hoarded treasury above £5M, so colonial/population
    // giants cannot bank hundreds of millions untouched.
    const idleDrag = Math.max(0, nation.treasury - 5000) * 0.0025;
    const balance = taxIncome + tariffKept + a.tradeNet + (nation.dividends || 0) * 0.5
      + (canalTolls[nation.id] || 0) - govCost - tribute - interest - idleDrag;
    nation.treasury += balance;
    nation.weeklyBalance = balance;
    nation.gdp = Math.max(0, a.va * 52);
    nation._taxIncome = taxIncome; nation._tribute = tribute; nation._govCost = govCost;
    nation._adminCost = adminCost; nation._maintenance = maintenance; nation._upkeep = upkeep;
    // Bankruptcy: debt restructuring instead of unbounded negative treasury.
    nation._bankruptCooldown = Math.max(0, (nation._bankruptCooldown || 0) - 1);
    const debtLimit = Math.max(900, nation.gdp * 0.6);
    nation.debtLimit = debtLimit;
    if (nation.treasury < -debtLimit && nation._bankruptCooldown === 0) {
      nation.bankrupt = true;
      nation._bankruptCooldown = 260;
      nation.treasury = -debtLimit * 0.35;
      nation.prestige = Math.max(0, nation.prestige - 10);
      // Default penalties: credit crunch + foreign creditor pressure (5 years).
      nation.modifiers.push({ id: 'default_penalty', label: 'Debt default: creditors impose terms', untilDay: state.day + 1825, effects: { industry: -0.08, trade: -0.1, construction: -0.1 } });
      for (const p of owners[nation.id] || []) p.radicals = clamp(p.radicals + 6, 0, 90);
      addNotification(state, `${nation.name} has defaulted on its debts; creditors impose a restructuring.`, 'bankruptcy');
      state.eventLog.push({ day: state.day, date: dateString(state), title: 'Bankruptcy', text: `${nation.name} defaulted and restructured its debt.`, nation: nation.id });
    }
    if (nation.treasury > 0) nation.bankrupt = false;
    if (!Number.isFinite(nation.treasury)) nation.treasury = 0;
  }
  return state;
}

// ---------------- Monthly settlement: pops, politics, laws, research ----------------
export function settleMonth(state) {
  const EFF = {}; for (const n of Object.values(state.nations)) EFF[n.id] = allEffects(state, n);
  const owners = ownerMap(state);
  const basket = Object.entries(CONSUMPTION).reduce((s, [gid, c]) => s + c * state.market[gid].price, 0);
  for (const prov of Object.values(state.provinces)) {
    const nation = state.nations[prov.owner];
    if (!nation || !nation.alive) continue;
    // Standard of living from wages + farm income vs basket prices and taxes.
    const wage = prov._wagePerWorker || 0;
    const farm = prov._rgoIncomePerFarmer || 0;
    const urbanShare = clamp(((prov.professions.craftsmen || 0) + (prov.professions.laborers || 0)) / Math.max(1, prov.pop), 0, 1);
    const incomePerHead = (wage * urbanShare + farm * (1 - urbanShare)) * (1 - nation.taxRate * 0.7);
    const ratio = clamp(incomePerHead / Math.max(0.001, basket), 0.15, 12);
    const solTarget = clamp(9 + 5.5 * Math.log2(ratio + 0.6), 4, 38);
    prov.sol += (solTarget - prov.sol) * 0.2;
    // Radicals / loyalists.
    const taxPressure = Math.max(0, nation.taxRate - 0.24) * 60;
    const solPressure = Math.max(0, 13 - prov.sol) * 0.55;
    // Rising expectations: literate, urban, later-century pops expect more.
    // A stagnant SoL that delighted 1836 radicalizes 1880.
    const expectedSol = 11.5 + prov.literacy * 0.085 + Math.max(0, (state.date?.y ?? 1836) - 1850) * 0.035
      + urbanShare * 2.2;
    const expectationGap = Math.max(0, expectedSol - prov.sol) * 1.15;
    const radicalTarget = clamp(4 + taxPressure + solPressure + expectationGap + (EFF[nation.id].radicals || 0) * 120 + nation.warExhaustion * 0.4, 0, 85);
    prov.radicals += (radicalTarget - prov.radicals) * 0.12 + (rng(state) - 0.5) * 0.3;
    prov.radicals = clamp(prov.radicals, 0, 90);
    const loyalTarget = clamp(6 + Math.max(0, prov.sol - 14) * 0.9 - prov.radicals * 0.25, 0, 70);
    prov.loyalists += (loyalTarget - prov.loyalists) * 0.1;
    // Literacy.
    const univ = prov.buildings.university ? prov.buildings.university.level * prov.buildings.university.employment : 0;
    const litGain = (0.012 + nation.govSpending * 0.05 + univ * 0.05) * (1 + (EFF[nation.id].literacy || 0)) * (100 - prov.literacy) / 100;
    prov.literacy = clamp(prov.literacy + litGain, 2, 97);
    // Population growth: logistic toward a soft carrying capacity (stored at
    // creation so Qing/Indian mega-provinces do not shrink to European size;
    // capacity itself creeps up with development).
    const growthEff = 1 + (EFF[nation.id].growth || 0);
    const famine = (prov.modifiers || []).some((m) => m.id === 'famine' && (m.untilDay == null || m.untilDay >= state.day));
    prov.modifiers = (prov.modifiers || []).filter((m) => m.untilDay == null || m.untilDay >= state.day);
    // Carrying capacity follows development (building stock, literacy,
    // resources), not a flat per-province allowance: dense small provinces
    // (the Romanian core) no longer have 9x headroom to triple into, while
    // industrial provinces can support real urban growth.
    const devCapacity = (850 + Object.values(prov.resources).reduce((x, y) => x + y, 0) * 11
      + Object.values(prov.buildings).reduce((s2, b) => s2 + b.level, 0) * 320)
      * (0.82 + prov.literacy / 190) * (prov.region === 'americas' ? 1.65 : 1);
    prov.capacity = Math.max(devCapacity, prov.pop * 1.03);
    const frontier = prov.region === 'americas' && prov.pop < (prov.capacity || 0) * 0.6 ? 1.55 : 1;
    const base = 0.00066 * growthEff * clamp(prov.sol / 15, 0.35, 1.5) * (famine ? 0.25 : 1) * frontier;
    const rate = clamp(base * (1 - prov.pop / Math.max(prov.pop + 1, prov.capacity * 1.15)), famine ? -0.004 : -0.002, 0.0035);
    const oldPop = prov.pop;
    prov.pop = clamp(prov.pop * (1 + rate), 15, 150000);
    const scale = prov.pop / Math.max(1, oldPop);
    for (const prof of PROFESSIONS) prov.professions[prof] = (prov.professions[prof] || 0) * scale;
    // Profession migration: farmers -> labourers/craftsmen when industrial jobs beckon;
    // craftsmen -> clerks with literacy; small flows into capitalists/bureaucrats.
    const jobDemand = {};
    for (const [bid, b] of Object.entries(prov.buildings)) {
      const pm = pmOf(bid, b.pm);
      for (const [prof, jobs] of Object.entries(pm.jobs)) jobDemand[prof] = (jobDemand[prof] || 0) + jobs * b.level;
    }
    const move = (from, to, frac) => {
      const amt = Math.min(prov.professions[from] || 0, prov.pop * frac);
      prov.professions[from] -= amt; prov.professions[to] = (prov.professions[to] || 0) + amt;
    };
    const industrialJobs = (jobDemand.craftsmen || 0) + (jobDemand.laborers || 0);
    const industrialPops = (prov.professions.craftsmen || 0) + (prov.professions.laborers || 0);
    if (industrialJobs > industrialPops * 1.05 && prov.professions.farmers > prov.pop * 0.15) {
      move('farmers', 'laborers', 0.004);
      move('farmers', 'craftsmen', 0.003);
    } else if (industrialJobs < industrialPops * 0.6 && prov.professions.craftsmen > prov.pop * 0.04) {
      move('craftsmen', 'laborers', 0.002); // unemployment churn, not collapse
    }
    if (prov.literacy > 35 && (jobDemand.clerks || 0) > (prov.professions.clerks || 0)) move('craftsmen', 'clerks', 0.002);
    if (prov.sol > 16) move('clerks', 'capitalists', 0.0004);
    // New professions: machinists/engineers with industry+literacy,
    // shopkeepers with urban wealth, officers from soldiers, peasants
    // becoming market farmers under free labour (and the reverse under serfdom).
    if (industrialJobs > 0 && prov.literacy > 25) move('craftsmen', 'machinists', 0.0015);
    if (prov.buildings.university && prov.literacy > 40) move('clerks', 'engineers', 0.001);
    if (prov.sol > 15 && urbanShare > 0.12) move('laborers', 'shopkeepers', 0.0012);
    if ((prov.professions.soldiers || 0) > prov.pop * 0.01) move('soldiers', 'officers', 0.0003);
    if (nation.laws.labor === 'free_labor' || nation.laws.labor === 'workers_protections') move('peasants', 'farmers', 0.003);
    else if (nation.laws.labor === 'serfdom') move('farmers', 'peasants', 0.002);
    // Keep professions summing to pop.
    const sum = PROFESSIONS.reduce((s, p) => s + (prov.professions[p] || 0), 0);
    if (sum > 0) for (const prof of PROFESSIONS) prov.professions[prof] *= prov.pop / sum;
  }

  for (const nation of Object.values(state.nations)) {
    if (!nation.alive) continue;
    const { provs, pop } = refreshNationCache(state, nation, owners[nation.id] || []);
    // Slow productivity diffusion (innovation even without new techs), capped.
    nation.productivity = clamp((nation.productivity || 1) * (1 + 0.00035 + nation.literacy * 0.0000022), 0.5, 2.6);
    // IG clout drifts toward profession-based strength; approval toward law fit.
    const profTotals = {};
    for (const p of provs) for (const prof of PROFESSIONS) profTotals[prof] = (profTotals[prof] || 0) + (p.professions[prof] || 0);
    const share = (prof) => pop > 0 ? (profTotals[prof] || 0) / pop : 0;
    const cloutTarget = {
      landowners: 4 + share('aristocrats') * 700 + share('farmers') * 10,
      industrialists: 2 + share('capitalists') * 900 + share('engineers') * 600 + share('craftsmen') * 22,
      intelligentsia: 2 + share('clerks') * 500 + share('engineers') * 400 + nation.literacy * 0.16,
      clergy: 2 + share('clergy') * 650,
      military: 2 + share('soldiers') * 650 + share('officers') * 1600 + nation.warExhaustion * 0.1,
      rural_folk: 3 + share('farmers') * 30 + share('peasants') * 26,
      trade_unions: 0.5 + share('craftsmen') * 48 + share('machinists') * 320 + share('laborers') * 18,
      petite_bourgeoisie: 3 + share('shopkeepers') * 420 + share('clerks') * 200 + share('craftsmen') * 14,
    };
    for (const ig of Object.keys(INTEREST_GROUPS)) {
      const entry = nation.igs[ig] || (nation.igs[ig] = { clout: 5, approval: 0 });
      entry.clout = clamp(entry.clout + (cloutTarget[ig] - entry.clout) * 0.04, 0.2, 70);
      let lawFit = 0;
      for (const [group, lawId] of Object.entries(nation.laws)) {
        const law = (LAW_GROUPS[group]?.laws || []).find((l) => l.id === lawId);
        lawFit += law?.igSupport?.[ig] || 0;
      }
      const approvalTarget = clamp(lawFit * 4 + (nation.solAvg - 14) * 1.6 - Math.max(0, nation.taxRate - 0.3) * 90, -60, 60);
      entry.approval += (approvalTarget - entry.approval) * 0.1;
    }
    // Law enactment.
    if (nation.lawEnactment) {
      const en = nation.lawEnactment;
      const support = lawSupport(state, nation, en.group, en.lawId);
      en.support = support;
      const adminFactor = clamp(0.7 + (nation.admin?.authority || 0) / 220 + (nation.admin?.bureaucracy || 0) / 260, 0.6, 1.5);
      // Debate momentum: a mildly-opposed law (-8..0) can grind through over
      // years of argument instead of failing identically forever.
      en.debate = (en.debate || 0) + 1;
      const momentum = support > -8 && support <= 0 ? clamp(en.debate / 16, 0, 1.7) : 0;
      en.progress += ((support > 0 ? 5 + support * 0.55 : support * 0.4 - 1) + momentum) * adminFactor;
      if (en.progress >= 100) {
        nation.laws[en.group] = en.lawId;
        if (en.group === 'slavery' && en.lawId === 'abolition') convertSlaves(state, nation.id, {});
        const lawName = LAW_GROUPS[en.group].laws.find((l) => l.id === en.lawId)?.name || en.lawId;
        if (state.player === nation.id) addNotification(state, `Law enacted: ${lawName}.`, 'law');
        state.eventLog.push({ day: state.day, date: dateString(state), title: 'Law enacted', text: `${nation.name} enacted ${lawName}.`, nation: nation.id });
        nation.lawEnactment = null;
      } else if (en.progress <= -30) {
        if (state.player === nation.id) addNotification(state, 'Law enactment failed: opposition was too strong.', 'law');
        // Failure cooldown: the same law cannot be re-tabled immediately
        // (kills the protectionism-x12 failure loop).
        nation.lawCooldowns = nation.lawCooldowns || {};
        nation.lawCooldowns[en.lawId] = state.day + 5 * 365;
        nation.lawEnactment = null;
      }
    }
    // Research.
    if (nation.research && TECHS[nation.research.id]) {
      const univLevels = provs.reduce((s, p) => s + (p.buildings.university ? p.buildings.university.level * p.buildings.university.employment : 0), 0);
      // Research capacity scales with educated population (Japan's 28M at
      // Edo literacy can catch up once it chooses to; Qing's mass counts
      // too but its literacy drags). Soft cap keeps minors in the race.
      const popFactor = clamp(0.72 + pop / 45000, 0.72, 1.55);
      const points = (9 + nation.literacy * 0.34 + univLevels * 3.2) * popFactor
        * (1 + (EFF[nation.id].research || 0)) * (1 + diffusionBonus(state, nation.id, nation.research.id));
      nation.research.progress += points;
      if (nation.research.progress >= TECHS[nation.research.id].cost) {
        const done = nation.research.id;
        if (!nation.techs.includes(done)) nation.techs.push(done);
        nation.research = null;
        if (state.player === nation.id) addNotification(state, `Research complete: ${TECHS[done].name}.`, 'tech');
      }
    }
    // Prestige drifts toward economic/military weight.
    let industryScore = 0;
    for (const p of provs) for (const [bid, b] of Object.entries(p.buildings)) industryScore += b.level * (SERVICE.has(bid) ? 0.7 : 1.4);
    let brigades = 0;
    for (const army of Object.values(state.armies || {})) if (army.nation === nation.id) brigades += (army.brigades || []).length;
    // Prestige follows GDP/industry/military weight with soft caps, so a
    // dense minor cannot out-prestige France on province count alone.
    let prestigeTarget = clamp(9 + industryScore * 0.62
      + 38 * (1 - Math.exp(-Math.max(0, nation.gdp || 0) / 10000))
      + Math.min(nation.techs.length, 24) * 0.6 + Math.min(brigades, 30) * 0.38
      + (EFF[nation.id].prestige || 0) * 30, 2, 125);
    // Unrecognized/traditional powers cap out below industrial great powers.
    if (nation.techs.length <= 2 && (nation.region === 'asia' || nation.region === 'africa')) prestigeTarget = Math.min(prestigeTarget, 38);
    if (nation.suzerain) prestigeTarget *= 0.68; // subjects are not independent powers
    nation.prestige = clamp(nation.prestige + (prestigeTarget - nation.prestige) * 0.03, 0, 150);
    nation.infamy = clamp((nation.infamy || 0) * 0.995, 0, 100);
    nation.warExhaustion = clamp((nation.warExhaustion || 0) * 0.99, 0, 100);
    // Trade route levels adapt to prices.
    for (const route of nation.tradeRoutes) {
      const m = state.market[route.good];
      if (!m) continue;
      const favourable = route.importing ? m.price > m.basePrice * 1.15 : m.price < m.basePrice * 0.9;
      route.level = clamp(route.level + (favourable ? 0.06 : -0.03), 0.2, 5);
    }
    // Objectives.
    const def = NATIONS[nation.id];
    if (def?.objectives) {
      for (const o of def.objectives) {
        if (nation.objectivesDone.includes(o.id)) continue;
        let done = false;
        try { done = !!o.check(state, nation.id); } catch { done = false; }
        if (done) {
          nation.objectivesDone.push(o.id);
          nation.prestige = clamp(nation.prestige + 5, 0, 150);
          if (state.player === nation.id) addNotification(state, `Objective complete: ${o.label}`, 'objective');
        }
      }
    }
    // Expire modifiers.
    nation.modifiers = (nation.modifiers || []).filter((m) => m.untilDay == null || m.untilDay >= state.day);
  }
  // ---- World systems (monthly) ----
  settleSlavery(state);
  settleMigration(state);
  settleColonization(state);
  settleMegaprojects(state);
  settlePolitics(state, owners);
  return state;
}

// ---------------- Slavery / abolition ----------------
// Convert enslaved pops to free labour. Events may pass {compensation: £k}
// to soften planter radicalism; without it, slave provinces spike radicals
// and landowners lose approval. Returns thousands freed.
export function convertSlaves(state, nationId, opts = {}) {
  const nation = state.nations[nationId];
  if (!nation) return 0;
  let freed = 0;
  for (const prov of provincesOf(state, nationId)) {
    const slaves = prov.professions.slaves || 0;
    if (slaves <= 0) continue;
    freed += slaves;
    prov.professions.laborers = (prov.professions.laborers || 0) + slaves * 0.62;
    prov.professions.farmers = (prov.professions.farmers || 0) + slaves * 0.38;
    prov.professions.slaves = 0;
    const share = slaves / Math.max(1, prov.pop);
    if (share > 0.04) {
      prov.radicals = clamp(prov.radicals + (opts.compensation ? 3 : 9) * clamp(share * 2.2, 0.3, 1.4), 0, 90);
      prov.loyalists = clamp(prov.loyalists + 2, 0, 70);
    }
  }
  if (freed > 0) {
    if (opts.compensation) nation.treasury -= opts.compensation;
    if (nation.igs.landowners) nation.igs.landowners.approval = clamp(nation.igs.landowners.approval - (opts.compensation ? 6 : 16), -60, 60);
    addNotification(state, `Abolition in ${nation.name}: ${Math.round(freed)}k enslaved people freed.`, 'law');
    state.eventLog.push({ day: state.day, date: dateString(state), title: 'Abolition', text: `${nation.name} abolished slavery, freeing ${Math.round(freed)}k people.`, nation: nationId });
  }
  return freed;
}
function settleSlavery(state) {
  // Sweep: any nation whose law is abolition but still holds enslaved pops
  // (event-set laws, conquered slave provinces) frees them.
  for (const nation of Object.values(state.nations)) {
    if (nation.alive && nation.laws.slavery === 'abolition') convertSlaves(state, nation.id, {});
  }
}

// ---------------- Migration ----------------
// Monthly flows driven by SoL/wage differentials, radicals, famine, open
// land, migration law and distance. Migrants keep their culture; slow
// assimilation applies in the Americas. Tracked in state.migrationStats.
function settleMigration(state) {
  state.migrationStats = state.migrationStats || { totalMoved: 0, byDestination: {}, bySource: {} };
  const owners = ownerMap(state);
  const info = {};
  for (const nation of Object.values(state.nations)) {
    if (!nation.alive || nation.playable === false) continue;
    const provs = owners[nation.id] || [];
    const pop = provs.reduce((a, p) => a + p.pop, 0);
    if (pop <= 0) continue;
    const cap = state.provinces[nation.capital] || provs[0];
    const openLand = provs.reduce((a, p) => a + clamp(1 - p.pop / 900, 0, 1), 0);
    const wage = clamp((nation.gdp || 0) / Math.max(1, pop), 0, 4);
    const lawPull = nation.laws.migration === 'open_borders' ? 1.7
      : nation.laws.migration === 'closed_borders' ? 0.04 : 0.5;
    // Settler destinations pull hardest; intra-European and Asia/Africa
    // flows are smaller in this period.
    const regionPull = nation.region === 'americas' ? 1.45 : nation.region === 'europe' ? 0.5 : 0.32;
    info[nation.id] = {
      nation, provs, pop, x: cap?.x || 900, y: cap?.y || 450,
      srcProvs: [...provs].sort((a, b) =>
        ((b.modifiers || []).some((m) => m.id === 'famine') ? 3 : 0) + b.radicals / 40 + (b.coastal ? 0.4 : 0)
        - (((a.modifiers || []).some((m) => m.id === 'famine') ? 3 : 0) + a.radicals / 40 + (a.coastal ? 0.4 : 0))),
      destProvs: [...provs].sort((a, b) =>
        (clamp(1 - b.pop / 900, 0, 1) + (b.coastal ? 0.5 : 0)) - (clamp(1 - a.pop / 900, 0, 1) + (a.coastal ? 0.5 : 0))),
      pull: lawPull * regionPull * clamp(0.35 + (nation.solAvg - 9) / 9, 0.1, 2.2)
        * clamp(0.5 + wage, 0.5, 2.4) * (1 + Math.min(openLand, 8) * 0.11),
      push: clamp(1.25 - (nation.solAvg - 9) / 10, 0.25, 2.4)
        * (1 + Math.max(0, nation.radicals - 12) / 45)
        * (nation.laws.migration === 'closed_borders' ? 0.25 : 1),
    };
  }
  const dests = Object.values(info).filter((d) => d.pull > 0.12);
  for (const src of Object.values(info)) {
    // Emigration rate: ~0.02%/month baseline for a middling-push nation,
    // scaled by push; famine provinces add a surge below.
    let emigrants = src.pop * 0.000085 * src.push;
    const famineProvs = src.provs.filter((p) => (p.modifiers || []).some((m) => m.id === 'famine'));
    for (const p of famineProvs) emigrants += p.pop * 0.004;
    emigrants = Math.min(emigrants, src.pop * 0.006);
    if (emigrants < 0.4) continue;
    const weights = dests.filter((d) => d.nation.id !== src.nation.id).map((d) => {
      const dist = Math.hypot(d.x - src.x, d.y - src.y);
      return [d, d.pull / (1 + dist / 620)];
    }).filter(([, w]) => w > 0.02).sort((a, b) => b[1] - a[1]).slice(0, 10);
    const wSum = weights.reduce((a, [, w]) => a + w, 0);
    if (!wSum) continue;
    for (const [dest, w] of weights) {
      // Absorption cap: a small destination cannot receive a flood.
      const flow = Math.min(emigrants * (w / wSum), dest.pop * 0.0025 + 0.8);
      if (flow < 0.25) continue;
      moveMigrants(state, src, dest, flow);
    }
  }
  // Assimilation in the Americas: minority shares drift to the majority.
  for (const prov of Object.values(state.provinces)) {
    if (prov.region !== 'americas' || !prov.cultures) continue;
    const entries = Object.entries(prov.cultures).sort((a, b) => b[1] - a[1]);
    if (!entries.length || entries[0][1] >= 0.92) continue;
    const shift = 0.0006;
    prov.cultures[entries[0][0]] += shift;
    for (const [culture] of entries.slice(1)) {
      prov.cultures[culture] = Math.max(0, prov.cultures[culture] - shift / (entries.length - 1));
    }
    prov.culture = prov.cultures;
  }
}
function moveMigrants(state, src, dest, flow) {
  // Source provinces: famine/radical/coastal first. Destination: open land,
  // coastal, existing same-culture presence.
  const srcProvs = src.srcProvs || src.provs;
  const destProvs = dest.destProvs || dest.provs;
  let remaining = flow;
  for (const sp of srcProvs) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, sp.pop * 0.01);
    if (take < 0.1) continue;
    const dp = destProvs[Math.floor(rng(state) * Math.min(4, destProvs.length))];
    if (!dp) break;
    // Culture of the flow = source province majority culture.
    const culture = Object.entries(sp.cultures || {}).sort((a, b) => b[1] - a[1])[0]?.[0];
    sp.pop = Math.max(15, sp.pop - take);
    const profMix = { farmers: 0.42, peasants: 0.16, laborers: 0.24, craftsmen: 0.1, shopkeepers: 0.04, clerks: 0.04 };
    for (const [prof, share] of Object.entries(profMix)) {
      const amt = Math.min(sp.professions[prof] || 0, take * share);
      sp.professions[prof] -= amt;
      dp.professions[prof] = (dp.professions[prof] || 0) + amt;
    }
    if (culture && dp.cultures) {
      const newPop = dp.pop + take;
      for (const c of Object.keys(dp.cultures)) dp.cultures[c] *= dp.pop / newPop;
      dp.cultures[culture] = (dp.cultures[culture] || 0) + take / newPop;
      dp.culture = dp.cultures;
    }
    dp.pop += take;
    dp.capacity = Math.max(dp.capacity || 0, dp.pop * 1.25);
    remaining -= take;
    state.migrationStats.totalMoved += take;
    state.migrationStats.byDestination[dest.nation.id] = (state.migrationStats.byDestination[dest.nation.id] || 0) + take;
    state.migrationStats.bySource[src.nation.id] = (state.migrationStats.bySource[src.nation.id] || 0) + take;
  }
}

// ---------------- Colonization ----------------
export function colonialCapacity(state, nationId) {
  const nation = state.nations[nationId];
  if (!nation?.alive) return 0;
  // Deliberately tight: effective occupation was administratively dear.
  // One expedition at a time, two with Colonial Administration, three for
  // a prestige great power with both. (Was up to ~7, which erased UNC.)
  let cap = 1;
  if (nation.techs.includes('colonial_administration')) cap += 1;
  if (nation.prestige >= 75 && nation.techs.includes('naval_steam')) cap += 1;
  return cap;
}
export function queueColonization(state, nationId, provinceId) {
  const nation = state.nations[nationId];
  const prov = state.provinces[provinceId];
  if (!nation?.alive || nation.playable === false) return { ok: false, msg: 'Nation cannot colonize.' };
  if (!prov) return { ok: false, msg: 'Unknown province.' };
  if (prov.owner !== 'UNC') return { ok: false, msg: `${prov.name} is not uncolonized (owned by ${prov.owner}).` };
  // Frontier gating: an American-interior/Pacific claim in 1836 needs a
  // land frontier to expand from. No British Seattle by sea in 1836; the
  // settler frontier (adjacent owned province) or the post-1850 era opens it.
  {
    const yearNow = state.date?.y ?? 1836;
    const adjacentOwned = dataNeighbors(provinceId).some((id) => state.provinces[id]?.owner === nationId);
    if (prov.region === 'americas' && yearNow < 1850 && !adjacentOwned) {
      return { ok: false, msg: `${prov.name} is beyond any settler frontier in ${yearNow}: colonize from an adjacent province, or wait for the steamship era (1850+).` };
    }
    if (!prov.coastal && !prov.port && yearNow < 1860 && !adjacentOwned && prov.region !== 'africa') {
      return { ok: false, msg: `${prov.name} is an interior claim with no adjacent foothold; effective occupation needs a coastal or border base first.` };
    }
  }
  state.colonization = state.colonization || [];
  if (state.colonization.some((c) => c.province === provinceId)) return { ok: false, msg: 'Colonization already under way there.' };
  const active = state.colonization.filter((c) => c.nation === nationId).length;
  if (active >= colonialCapacity(state, nationId)) return { ok: false, msg: 'Colonial capacity exhausted (research Colonial Administration and gain great-power prestige to run more expeditions).' };
  const costMult = clamp(1 - effectOf(state, nation, 'colonization') * 0.4, 0.45, 1.6);
  // Interior + pre-Berlin-Conference occupation is slow and dear: no
  // quinine/steam/logistics web yet, and organized native resistance
  // (Congo Basin, Buganda, Sokoto hinterland) prices itself in.
  const interior = !(prov.coastal || prov.port);
  const year = state.date?.y ?? 1836;
  const eraMult = interior ? (year < 1885 ? 2.1 : 1.45) : (year < 1870 ? 1.35 : 1);
  const resistance = prov.resistance || 30;
  const cost = Math.round((220 + prov.pop * 0.14 + resistance * 4.2 + resistance * resistance * 0.045)
    * costMult * eraMult);
  if (nation.treasury < cost) return { ok: false, msg: `Colonizing ${prov.name} costs £${cost}k; treasury too low.` };
  nation.treasury -= cost;
  const months = Math.round(clamp(26 + resistance * 0.85 + prov.pop / 65, 22, 125)
    * costMult * (interior ? (year < 1885 ? 1.5 : 1.25) : 1));
  state.colonization.push({ nation: nationId, province: provinceId, progress: 0, months, cost, interior });
  addNotification(state, `${nation.name} begins colonizing ${prov.name} (native resistance ${Math.round(prov.resistance || 30)}).`, 'colonization');
  return { ok: true, msg: `Colonization of ${prov.name} begun (£${cost}k, ~${months} months).`, cost, months };
}
function settleColonization(state) {
  if (!state.colonization?.length) return;
  for (let i = state.colonization.length - 1; i >= 0; i--) {
    const c = state.colonization[i];
    const nation = state.nations[c.nation];
    const prov = state.provinces[c.province];
    if (!nation?.alive || !prov || prov.owner !== 'UNC') { state.colonization.splice(i, 1); continue; }
    // Resistance attrition: upkeep drain + occasional violent resistance.
    const resistance = prov.resistance || 30;
    const drain = 0.9 + resistance / 30;
    nation.treasury -= drain;
    if (rng(state) < resistance / 900) {
      prov.radicals = clamp(prov.radicals + 7, 0, 90);
      nation.treasury -= 18;
      if (state.player === c.nation) addNotification(state, `Native resistance in ${prov.name} costs men and money.`, 'colonization');
    }
    // Organized resistance can break a high-resistance interior expedition
    // outright (Isandlwana/Adwa logic at province scale): the claim lapses,
    // the province stays uncolonized, the money is gone.
    const year = state.date?.y ?? 1836;
    if (c.interior && resistance >= 55 && c.progress < c.months * 0.8 && rng(state) < (resistance - 50) / 6000) {
      state.colonization.splice(i, 1);
      prov.radicals = clamp(prov.radicals + 12, 0, 90);
      addNotification(state, `Native resistance breaks the ${nation.name} expedition in ${prov.name}; the claim lapses.`, 'colonization');
      state.eventLog.push({ day: state.day, date: dateString(state), title: 'Colonial expedition repelled', text: `Resistance in ${prov.name} destroyed the ${nation.name} colonization effort.`, nation: c.nation });
      continue;
    }
    // Effective occupation crawls inland before the Berlin era.
    c.progress += c.interior ? (year < 1885 ? 0.55 : 0.8) : 1;
    if (c.progress >= c.months) {
      prov.owner = c.nation;
      prov.controller = c.nation;
      prov.radicals = clamp(prov.radicals + 10, 0, 90);
      prov.resistance = 0;
      nation.prestige = clamp(nation.prestige + 3, 0, 150);
      state.colonization.splice(i, 1);
      addNotification(state, `${prov.name} is now a colony of ${nation.name}.`, 'colonization');
      state.eventLog.push({ day: state.day, date: dateString(state), title: 'Colony founded', text: `${nation.name} colonized ${prov.name}.`, nation: c.nation });
    }
  }
}

// ---------------- Megaprojects (Suez / Panama) ----------------
const MEGAPROJECTS = {
  suez: { name: 'Suez Canal', province: 'suez', cost: 4200, months: 96, prestige: 16 },
  panama: { name: 'Panama Canal', province: 'panama', cost: 6500, months: 132, prestige: 18 },
};
export function startMegaproject(state, nationId, projectId) {
  const def = MEGAPROJECTS[projectId];
  const nation = state.nations[nationId];
  if (!def) return { ok: false, msg: `Unknown megaproject ${projectId}.` };
  if (!nation?.alive) return { ok: false, msg: 'Nation does not exist.' };
  if (projectId === 'suez' && state.suezOpen) return { ok: false, msg: 'The Suez Canal is already open.' };
  if (projectId === 'panama' && state.panamaOpen) return { ok: false, msg: 'The Panama Canal is already open.' };
  state.megaprojects = state.megaprojects || [];
  if (state.megaprojects.some((m) => m.id === projectId)) return { ok: false, msg: `${def.name} is already under construction.` };
  const prov = state.provinces[def.province];
  const holds = prov && (prov.owner === nationId
    || (projectId === 'suez' && ['cairo', 'alexandria'].some((id) => state.provinces[id]?.owner === nationId)));
  if (!holds) return { ok: false, msg: `You must hold ${prov?.name || def.province} to build the ${def.name}.` };
  if (nation.treasury < def.cost * 0.25) return { ok: false, msg: `The ${def.name} needs £${def.cost}k over ${def.months} months; treasury too low to start.` };
  state.megaprojects.push({ id: projectId, nation: nationId, progress: 0, months: def.months, cost: def.cost });
  addNotification(state, `${nation.name} begins construction of the ${def.name}.`, 'megaproject');
  return { ok: true, msg: `${def.name} construction begun (£${def.cost}k over ${def.months} months).` };
}
function settleMegaprojects(state) {
  if (!state.megaprojects?.length) return;
  for (let i = state.megaprojects.length - 1; i >= 0; i--) {
    const m = state.megaprojects[i];
    const def = MEGAPROJECTS[m.id];
    const nation = state.nations[m.nation];
    if (!nation?.alive || !def) { state.megaprojects.splice(i, 1); continue; }
    nation.treasury -= m.cost / m.months;
    m.progress += 1;
    if (m.progress >= m.months) {
      if (m.id === 'suez') state.suezOpen = true;
      if (m.id === 'panama') state.panamaOpen = true;
      const prov = state.provinces[def.province];
      if (prov) {
        prov.port = Math.max(prov.port || 0, 3);
        const portB = prov.buildings.port || (prov.buildings.port = { level: 0, pm: BUILDINGS.port.pms[0].id, employment: 0.6, profit: 0 });
        portB.level += 2;
      }
      nation.prestige = clamp(nation.prestige + def.prestige, 0, 150);
      nation.modifiers.push({ id: `${m.id}_canal`, label: `${def.name} tolls and trade`, untilDay: null, effects: { trade: 0.14 } });
      state.megaprojects.splice(i, 1);
      addNotification(state, `The ${def.name} is open! World trade reroutes through ${prov?.name || def.province}.`, 'megaproject');
      state.eventLog.push({ day: state.day, date: dateString(state), title: `${def.name} opened`, text: `${nation.name} completed the ${def.name}.`, nation: m.nation });
    }
  }
}

// ---------------- Ownership / companies / admin / customs ----------------
export function ownershipShares(state, nation) {
  switch (nation.laws.economy) {
    case 'traditionalism': return { state: 0.25, capitalist: 0.22, aristocrat: 0.53, coop: 0 };
    case 'interventionism': return { state: 0.22, capitalist: 0.64, aristocrat: 0.14, coop: 0 };
    case 'laissez_faire': return { state: 0.05, capitalist: 0.88, aristocrat: 0.07, coop: 0 };
    case 'cooperative_ownership': return { state: 0.1, capitalist: 0.08, aristocrat: 0.02, coop: 0.8 };
    default: return { state: 0.25, capitalist: 0.55, aristocrat: 0.2, coop: 0 };
  }
}
export function charterCompany(state, nationId, companyId) {
  const nation = state.nations[nationId];
  const comp = COMPANIES[companyId];
  if (!nation?.alive || !comp) return { ok: false, msg: 'Unknown nation or company.' };
  if (!comp.nations.includes(nationId)) return { ok: false, msg: `${comp.name} cannot be chartered by ${nation.name}.` };
  nation.companies = nation.companies || [];
  if (nation.companies.includes(companyId)) return { ok: false, msg: `${comp.name} is already chartered.` };
  if (nation.companies.length >= 3) return { ok: false, msg: 'At most three chartered companies.' };
  if (state.date.y < comp.year) return { ok: false, msg: `${comp.name} cannot be founded before ${comp.year}.` };
  if (nation.treasury < comp.cost) return { ok: false, msg: `Chartering ${comp.name} costs £${comp.cost}k.` };
  nation.treasury -= comp.cost;
  nation.companies.push(companyId);
  nation.prestige = clamp(nation.prestige + 3, 0, 150);
  addNotification(state, `${comp.name} chartered in ${nation.name}.`, 'company');
  return { ok: true, msg: `${comp.name} chartered.` };
}
export function adminResources(state, nationId) {
  const nation = state.nations[nationId];
  return nation ? { ...nation.admin } : { bureaucracy: 0, influence: 0, authority: 0 };
}
export function joinCustomsUnion(state, nationId, leaderId) {
  const nation = state.nations[nationId];
  if (!nation?.alive || !state.nations[leaderId]?.alive || nationId === leaderId) return { ok: false, msg: 'Invalid customs union.' };
  nation.customsUnion = leaderId;
  return { ok: true, msg: `${nation.name} joins ${state.nations[leaderId].name}'s customs union.` };
}
export function leaveCustomsUnion(state, nationId) {
  const nation = state.nations[nationId];
  if (!nation) return { ok: false, msg: 'Unknown nation.' };
  nation.customsUnion = null;
  return { ok: true, msg: `${nation.name} leaves its customs union.` };
}
// Tech diffusion: share of neighbours/partners/suzerain already holding a tech.
export function diffusionBonus(state, nationId, techId) {
  const nation = state.nations[nationId];
  if (!nation || !techId) return 0;
  const partners = new Set();
  for (const prov of provincesOf(state, nationId)) {
    for (const nb of dataNeighbors(prov.id)) {
      const owner = state.provinces[nb]?.owner;
      if (owner && owner !== nationId) partners.add(owner);
    }
  }
  for (const route of nation.tradeRoutes || []) if (route.partner !== 'WORLD') partners.add(route.partner);
  if (nation.suzerain) partners.add(nation.suzerain);
  if (!partners.size) return 0;
  let holders = 0, partnerTechs = 0;
  for (const id of partners) {
    if (state.nations[id]?.techs.includes(techId)) holders++;
    partnerTechs += state.nations[id]?.techs.length || 0;
  }
  let bonus = (holders / partners.size) * 0.85;
  // Catch-up diffusion: a state far behind its neighbours/partners imports
  // mature technology faster (Meiji Japan, Menelik's Ethiopia, Romania).
  // Only for techs at least two partners already hold - no free frontier.
  if (holders >= 2) {
    const gap = partnerTechs / partners.size - (nation.techs.length || 0);
    bonus += clamp(gap / 36, 0, 0.55);
  }
  return clamp(bonus, 0, 1.25);
}

// ---------------- Movements / parties / elections / admin ----------------
export function movementsOf(state, nationId) {
  return state.nations[nationId]?.movements || [];
}
export function partiesOf(state, nationId) {
  return state.nations[nationId]?.parties || [];
}
function settlePolitics(state, owners) {
  for (const nation of Object.values(state.nations)) {
    if (!nation.alive || nation.playable === false) continue;
    const provs = owners[nation.id] || [];
    const pop = provs.reduce((a, p) => a + p.pop, 0);
    if (pop <= 0) continue;
    const share = (prof) => provs.reduce((a, p) => a + (p.professions[prof] || 0), 0) / pop;
    // Administrative resources (simplified Vic3): bureaucracy from officials
    // vs provinces/laws, influence from prestige+trade, authority from
    // regime type + loyalists. Stored for UI/AI/events; bureaucracy and
    // authority already feed law-enactment speed above.
    const bureaucrats = share('bureaucrats') * pop;
    nation.admin = {
      bureaucracy: clamp(Math.round(bureaucrats * 0.15 * (0.5 + nation.govSpending) - provs.length * 1.15 - Object.keys(nation.laws || {}).length * 0.4), -60, 220),
      influence: clamp(Math.round(nation.prestige * 0.9 + nation.tradeRoutes.length * 6 + (nation.companies?.length || 0) * 8), 0, 220),
      authority: clamp(Math.round((nation.laws.governance === 'absolute_monarchy' ? 95
        : nation.laws.governance === 'constitutional_monarchy' ? 55 : 32)
        + nation.loyalists * 0.7 - nation.radicals * 0.5), 0, 220),
    };
    // Political movements escalate from conditions; strength 0..100.
    const slaveShare = share('slaves');
    const minorityMax = provs.reduce((mx, p) => {
      const top = Math.max(0, ...Object.values(p.cultures || { x: 1 }));
      return Math.max(mx, 1 - top);
    }, 0);
    const targets = {
      abolitionism: nation.laws.slavery !== 'abolition' && slaveShare > 0.015
        ? clamp(18 + nation.literacy * 0.7 + slaveShare * 90, 0, 92) : 0,
      chartism: nation.laws.voting === 'no_voting' || nation.laws.voting === 'landed_voting'
        ? clamp((share('craftsmen') + share('machinists')) * 260 + nation.radicals * 0.7, 0, 90) : 0,
      socialism: nation.techs.includes('socialism') || (share('craftsmen') + share('laborers')) > 0.3
        ? clamp(10 + nation.radicals * 0.9 + (share('machinists')) * 300, 0, 92) : 0,
      separatism: clamp(minorityMax * 95 + nation.radicals * 0.35 - 12, 0, 92),
      liberalism: nation.laws.governance === 'absolute_monarchy'
        ? clamp(12 + nation.literacy * 0.55 + (nation.igs.intelligentsia?.clout || 0) * 0.8, 0, 90) : 0,
    };
    nation.movements = nation.movements || [];
    for (const [type, target] of Object.entries(targets)) {
      let mv = nation.movements.find((m) => m.type === type);
      if (!mv) { mv = { type, strength: 0 }; nation.movements.push(mv); }
      const before = mv.strength;
      mv.strength = clamp(mv.strength + (target - mv.strength) * 0.05, 0, 100);
      if (state.player === nation.id && before < 60 && mv.strength >= 60) {
        addNotification(state, `The ${type} movement is surging (strength ${Math.round(mv.strength)}).`, 'politics');
      }
      if (mv.strength > 82) { // escalation: strikes/protests bite
        for (const p of provs) p.radicals = clamp(p.radicals + 0.25, 0, 90);
      }
    }
    nation.movements = nation.movements.filter((m) => m.strength > 1);
    // Parties + elections under census/universal suffrage.
    const democratic = nation.laws.voting === 'census_suffrage' || nation.laws.voting === 'universal_suffrage';
    if (democratic) {
      const blocs = [
        ['Conservative', ['landowners', 'clergy', 'military']],
        ['Liberal', ['industrialists', 'intelligentsia', 'petite_bourgeoisie']],
        ['Labour', ['trade_unions', 'rural_folk']],
      ];
      nation.parties = blocs.map(([name, igs]) => ({
        name,
        support: clamp(igs.reduce((a, ig) => a + (nation.igs[ig]?.clout || 0) * (1 + (nation.igs[ig]?.approval || 0) / 90), 0), 1, 120),
      }));
      const total = nation.parties.reduce((a, p) => a + p.support, 0);
      for (const party of nation.parties) party.support = Math.round(party.support / total * 100);
      if (state.day - (nation.lastElectionDay ?? -1460) >= 1460) {
        nation.lastElectionDay = state.day;
        const winner = [...nation.parties].sort((a, b) => b.support - a.support)[0];
        nation.government = winner?.name || null;
        if (state.player === nation.id) addNotification(state, `Election: the ${winner?.name} party forms a government (${winner?.support}%).`, 'politics');
        state.eventLog.push({ day: state.day, date: dateString(state), title: 'Election', text: `${nation.name}: ${winner?.name} party wins ${winner?.support}%.`, nation: nation.id });
      }
    } else {
      nation.parties = [];
      nation.government = null;
    }
    // Auto-charter eligible companies when rich (observer/AI depth; the
    // player can also charter manually via charterCompany).
    if (state.player !== nation.id) {
      for (const [cid, comp] of Object.entries(COMPANIES)) {
        if (comp.nations.includes(nation.id) && state.date.y >= comp.year
          && !(nation.companies || []).includes(cid) && (nation.companies || []).length < 3
          && nation.treasury > comp.cost * 2.4) {
          charterCompany(state, nation.id, cid);
          break;
        }
      }
    }
  }
}

export function lawSupport(state, nationOrId, group, lawId) {
  // Accepts a nation object or a nationId, like every sibling API.
  const nation = typeof nationOrId === 'string' ? state?.nations?.[nationOrId] : nationOrId;
  const law = (LAW_GROUPS[group]?.laws || []).find((l) => l.id === lawId);
  if (!law || !nation) return -100;
  const current = (LAW_GROUPS[group].laws || []).find((l) => l.id === nation.laws[group]);
  let support = 0, totalClout = 0;
  for (const [ig, entry] of Object.entries(nation.igs)) {
    const delta = (law.igSupport?.[ig] || 0) - (current?.igSupport?.[ig] || 0);
    support += delta * entry.clout;
    totalClout += entry.clout;
  }
  return totalClout > 0 ? support / totalClout * 22 : 0;
}

// ---------------- Player / AI actions ----------------
export function queueConstruction(state, nationId, provinceId, buildingId) {
  const nation = state.nations[nationId];
  const prov = state.provinces[provinceId];
  const def = BUILDINGS[buildingId];
  if (!nation?.alive) return { ok: false, msg: 'Nation does not exist.' };
  if (!prov || prov.owner !== nationId) return { ok: false, msg: 'You do not own that province.' };
  if (!def) return { ok: false, msg: 'Unknown building.' };
  if (def.tech && !nation.techs.includes(def.tech)) return { ok: false, msg: `Requires ${TECHS[def.tech]?.name || def.tech}.` };
  if ((buildingId === 'port' || buildingId === 'shipyard') && !prov.coastal) return { ok: false, msg: 'Requires a coastal province.' };
  // Construction costs inflate with the existing level in the province, the
  // nation's built stock, and the era (wages/materials): late-game building
  // is a real budget decision, not a rounding error.
  const existingLevel = prov.buildings[buildingId]?.level || 0;
  const nationLevels = provincesOf(state, nationId)
    .reduce((sum, p) => sum + Object.values(p.buildings).reduce((x, b) => x + b.level, 0), 0);
  const eraInflation = Math.max(0, (state.date?.y ?? 1836) - 1855) * 0.005;
  const cost = Math.round(def.constructionCost
    * (1 + existingLevel * 0.24 + nationLevels / 340 + eraInflation));
  if (nation.treasury < cost * 0.3) return { ok: false, msg: 'Treasury too low to start construction.' };
  nation.treasury -= cost;
  nation.constructionQueue.push({ province: provinceId, building: buildingId, progress: 0, cost });
  return { ok: true, msg: `Queued ${def.name} in ${prov.name} (£${cost}k).` };
}

export function cancelConstruction(state, nationId, index) {
  const nation = state.nations[nationId];
  if (!nation || !nation.constructionQueue[index]) return { ok: false, msg: 'No such construction.' };
  const [item] = nation.constructionQueue.splice(index, 1);
  const refund = Math.max(0, item.cost - item.progress) * 0.6;
  nation.treasury += refund;
  return { ok: true, msg: `Cancelled; refunded £${refund.toFixed(0)}k.` };
}

export function setProductionMethod(state, provinceId, buildingId, pmId) {
  const prov = state.provinces[provinceId];
  if (!prov?.buildings[buildingId]) return { ok: false, msg: 'Building not present.' };
  const pm = BUILDINGS[buildingId].pms.find((p) => p.id === pmId);
  if (!pm) return { ok: false, msg: 'Unknown production method.' };
  const nation = state.nations[prov.owner];
  if (pm.tech && nation && !nation.techs.includes(pm.tech)) {
    return { ok: false, msg: `Requires ${TECHS[pm.tech]?.name || pm.tech}.` };
  }
  prov.buildings[buildingId].pm = pmId;
  return { ok: true, msg: `Production method set to ${pm.name}.` };
}

export function startLawEnactment(state, nationId, group, lawId) {
  const nation = state.nations[nationId];
  if (!nation?.alive) return { ok: false, msg: 'Nation does not exist.' };
  if (!LAW_GROUPS[group]?.laws.some((l) => l.id === lawId)) return { ok: false, msg: 'Unknown law.' };
  if (nation.laws[group] === lawId) return { ok: false, msg: 'That law is already in force.' };
  const cooldownUntil = nation.lawCooldowns?.[lawId] || 0;
  if (cooldownUntil > state.day) {
    return { ok: false, msg: `That law failed recently and cannot be re-tabled for ${Math.ceil((cooldownUntil - state.day) / 365)} more year(s).` };
  }
  const support = lawSupport(state, nation, group, lawId);
  nation.lawEnactment = { group, lawId, progress: 0, support };
  return { ok: true, msg: support >= 0 ? 'Enactment begun with interest-group support.' : 'Enactment begun against strong opposition; it may fail.' };
}

export function setResearch(state, nationId, techId) {
  const nation = state.nations[nationId];
  const tech = TECHS[techId];
  if (!nation?.alive || !tech) return { ok: false, msg: 'Unknown nation or technology.' };
  if (nation.techs.includes(techId)) return { ok: false, msg: 'Already researched.' };
  const missing = tech.prereq.filter((p) => !nation.techs.includes(p));
  if (missing.length) return { ok: false, msg: `Requires ${missing.map((m) => TECHS[m].name).join(', ')}.` };
  nation.research = { id: techId, progress: nation.research?.id === techId ? nation.research.progress : 0 };
  return { ok: true, msg: `Researching ${tech.name}.` };
}

export function setTax(state, nationId, v) {
  const n = state.nations[nationId]; if (!n) return { ok: false, msg: 'Unknown nation.' };
  n.taxRate = clamp(finite(v, n.taxRate), 0, 0.6); return { ok: true, msg: `Tax rate ${(n.taxRate * 100).toFixed(0)}%.` };
}
export function setTariff(state, nationId, v) {
  const n = state.nations[nationId]; if (!n) return { ok: false, msg: 'Unknown nation.' };
  n.tariffRate = clamp(finite(v, n.tariffRate), 0, 0.6); return { ok: true, msg: `Tariff rate ${(n.tariffRate * 100).toFixed(0)}%.` };
}
export function setGovSpending(state, nationId, v) {
  const n = state.nations[nationId]; if (!n) return { ok: false, msg: 'Unknown nation.' };
  n.govSpending = clamp(finite(v, n.govSpending), 0, 1); return { ok: true, msg: `Government spending ${(n.govSpending * 100).toFixed(0)}%.` };
}

export function createTradeRoute(state, nationId, good, partner, importing) {
  const nation = state.nations[nationId];
  if (!nation?.alive) return { ok: false, msg: 'Unknown nation.' };
  if (!GOODS[good]) return { ok: false, msg: 'Unknown good.' };
  if (partner !== 'WORLD' && !state.nations[partner]?.alive) return { ok: false, msg: 'Unknown trade partner.' };
  if (partner === nationId) return { ok: false, msg: 'Cannot trade with yourself.' };
  const existing = nation.tradeRoutes.find((r) => r.good === good && r.partner === partner && r.importing === !!importing);
  if (existing) { existing.level = clamp(existing.level + 0.5, 0.2, 5); return { ok: true, msg: 'Trade route expanded.' }; }
  nation.tradeRoutes.push({ good, partner, level: 1, importing: !!importing });
  return { ok: true, msg: `${importing ? 'Importing' : 'Exporting'} ${GOODS[good].name}.` };
}

export function deleteTradeRoute(state, nationId, index) {
  const nation = state.nations[nationId];
  if (!nation || !nation.tradeRoutes[index]) return { ok: false, msg: 'No such trade route.' };
  nation.tradeRoutes.splice(index, 1);
  return { ok: true, msg: 'Trade route closed.' };
}

// ---------------- Stats / rankings ----------------
// One pass over provinces/armies/fleets scoring every nation. The score
// weights GDP, industry and military strength over raw prestige/population:
// province pops are compressed unevenly on this map (France 9.55M vs
// Wallachia 3.12M at start), so pop/prestige-led ranking inflated minors
// and demoted France. Subjects and unrecognized traditional powers are
// discounted: they are not independent great powers however rich.
function scoreAll(state) {
  const owners = ownerMap(state);
  const milBy = {}, fleetBy = {};
  for (const army of Object.values(state.armies || {})) {
    let v = 0;
    for (const br of army.brigades || []) v += clamp((br.strength || 0) / 3000, 0, 1) * 1.9;
    milBy[army.nation] = (milBy[army.nation] || 0) + v;
  }
  for (const fleet of Object.values(state.fleets || {})) {
    fleetBy[fleet.nation] = (fleetBy[fleet.nation] || 0) + (fleet.ships || 1) * 0.7;
  }
  const gdpScore = (g) => 50 * (1 - Math.exp(-Math.max(0, g || 0) / 14000));
  const scores = {};
  for (const nation of Object.values(state.nations)) {
    const provs = owners[nation.id] || [];
    const pop = provs.reduce((a, p) => a + p.pop, 0);
    let industryScore = 0;
    for (const p of provs) {
      for (const [bid, b] of Object.entries(p.buildings)) {
        industryScore += b.level * (SERVICE.has(bid) ? 0.7 : 1.4) * (0.4 + 0.6 * b.employment);
      }
    }
    let militaryScore = (milBy[nation.id] || 0) + (fleetBy[nation.id] || 0);
    // Barracks/forts count a little even before military module runs.
    militaryScore += provs.reduce((sum, p) => sum + (p.buildings.barracks?.level || 0) * 0.25 + (p.fort || 0) * 0.15, 0);
    // Diminishing industry/military terms: province-count empires and
    // mega-population states do not swamp industrial great powers.
    let totalScore = nation.prestige * 0.85 + Math.pow(industryScore, 0.8) * 1.6
      + Math.sqrt(Math.max(0, militaryScore)) * 6.5 + gdpScore(nation.gdp);
    if (nation.suzerain) totalScore *= 0.8;
    // Unrecognized powers: judged on modernization (literacy), not raw
    // population/military mass. Japan modernizes out of the discount;
    // a low-literacy mega-empire does not become a GP on headcount alone.
    if ((nation.region === 'asia' || nation.region === 'africa')
      && (nation.techs.length <= 2 || (nation.literacy || 0) < 58)) totalScore *= 0.78;
    scores[nation.id] = { pop, provs, industryScore, militaryScore, totalScore };
  }
  return scores;
}

export function nationStats(state, nationId) {
  const nation = state.nations[nationId];
  if (!nation) return null;
  const scores = scoreAll(state);
  const mine = scores[nationId];
  const rank = 1 + Object.values(state.nations)
    .filter((n) => n.alive && n.playable !== false && n.id !== nationId)
    .filter((n) => scores[n.id].totalScore > mine.totalScore).length;
  return {
    id: nationId, name: nation.name, pop: mine.pop, gdp: nation.gdp || 0,
    treasury: nation.treasury, weeklyBalance: nation.weeklyBalance || 0,
    prestige: nation.prestige, militaryScore: mine.militaryScore,
    industryScore: mine.industryScore, totalScore: mine.totalScore, rank,
    sol: nation.solAvg, radicals: nation.radicals, literacy: nation.literacy,
    provinces: mine.provs.length, alive: nation.alive, playable: nation.playable !== false,
    debtLimit: nation.debtLimit || Math.max(900, (nation.gdp || 0) * 0.6),
    admin: { ...(nation.admin || {}) }, companies: [...(nation.companies || [])],
    movements: (nation.movements || []).map((m) => ({ ...m })),
  };
}

export function rankings(state) {
  // UNC (uncolonized aggregate) is never ranked / a great power.
  const scores = scoreAll(state);
  return Object.values(state.nations).filter((n) => n.alive && n.playable !== false)
    .map((n) => {
      const sc = scores[n.id];
      return {
        id: n.id, name: n.name, pop: sc.pop, gdp: n.gdp || 0, treasury: n.treasury,
        weeklyBalance: n.weeklyBalance || 0, prestige: n.prestige,
        militaryScore: sc.militaryScore, industryScore: sc.industryScore,
        totalScore: sc.totalScore, sol: n.solAvg, radicals: n.radicals,
        literacy: n.literacy, provinces: sc.provs.length, alive: n.alive,
        playable: n.playable !== false,
        debtLimit: n.debtLimit || Math.max(900, (n.gdp || 0) * 0.6),
        admin: { ...(n.admin || {}) }, companies: [...(n.companies || [])],
        movements: (n.movements || []).map((m) => ({ ...m })),
      };
    })
    .sort((a, b) => b.totalScore - a.totalScore)
    .map((entry, i) => ({ ...entry, rank: i + 1 }));
}

export function isGreatPower(state, nationId) {
  // Great Powers are independent, recognized powers: subjects (IND, CAN,
  // PRI, WAL...) and unrecognized traditional states (Qing, princely India)
  // can top the raw ledger without holding GP status in the concert system.
  const eligible = rankings(state).filter((entry) => {
    const n = state.nations[entry.id];
    if (!n || n.suzerain) return false;
    if (n.techs.length <= 2 && (n.region === 'asia' || n.region === 'africa')) return false;
    return true;
  });
  return eligible.slice(0, 8).some((entry) => entry.id === nationId);
}

// ---------------- Formable nations ----------------
// formNation(state, fromIds, toId[, provinceIds])
// - Without provinceIds: unification - predecessor nations are absorbed whole
//   (WAL+MOL -> ROM, PRU+... -> GER).
// - With provinceIds: secession/rebellion/successor - only the listed
//   provinces transfer; predecessors survive (USA -> CSA from southern
//   provinces, QIN -> TPG, EGY -> MAH, OTT -> BUL). fromIds may be empty, in
//   which case the primary predecessor is the owner of the first province.
export function formNation(state, fromIds, toId, provinceIds) {
  const def = NATIONS[toId];
  if (!def) return { ok: false, msg: `Unknown nation ${toId}.` };
  if (state.nations[toId]?.alive) return { ok: false, msg: `${def.name} already exists.` };
  const secession = Array.isArray(provinceIds) && provinceIds.length > 0;
  let from = (Array.isArray(fromIds) ? fromIds : [fromIds]).filter((id) => id && state.nations[id]?.alive);
  if (secession && !from.length) {
    const firstOwner = state.provinces[provinceIds[0]]?.owner;
    if (firstOwner && state.nations[firstOwner]?.alive) from = [firstOwner];
  }
  if (!from.length) return { ok: false, msg: 'No living predecessor nation.' };
  if (secession) return formSecession(state, from, toId, def, provinceIds);
  const primary = state.nations[from[0]];
  const nation = makeNation(state, toId, def);
  // Continuity from predecessors: laws/IGs from primary, union of techs,
  // summed treasury, best prestige + unification bonus, queues/routes merged.
  nation.laws = { ...primary.laws };
  nation.igs = JSON.parse(JSON.stringify(primary.igs));
  nation.techs = [...new Set(from.flatMap((id) => state.nations[id].techs))];
  nation.treasury = from.reduce((s, id) => s + state.nations[id].treasury, 0);
  nation.prestige = clamp(Math.max(...from.map((id) => state.nations[id].prestige)) + 6, 0, 150);
  nation.taxRate = primary.taxRate; nation.tariffRate = primary.tariffRate; nation.govSpending = primary.govSpending;
  nation.productivity = Math.max(...from.map((id) => state.nations[id].productivity || 1));
  nation.literacy = primary.literacy; nation.solAvg = primary.solAvg;
  nation.constructionQueue = from.flatMap((id) => state.nations[id].constructionQueue);
  nation.tradeRoutes = from.flatMap((id) => state.nations[id].tradeRoutes)
    .filter((r) => !from.includes(r.partner));
  // Suzerainty is inherited, not abolished by unification: Romania formed
  // from two Ottoman tributaries remains an Ottoman tributary (tribute,
  // customs union and all) until independence is won by war, congress or
  // proclamation. Only a merger whose predecessors share no suzerain - or
  // whose suzerain is itself absorbed - starts independent.
  const suzerains = [...new Set(from.map((id) => state.nations[id].suzerain).filter(Boolean))];
  nation.suzerain = suzerains.length === 1 && !from.includes(suzerains[0])
    && state.nations[suzerains[0]]?.alive ? suzerains[0] : null;
  nation.customsUnion = nation.suzerain;
  state.nations[toId] = nation;
  const remap = (id) => (from.includes(id) ? toId : id);
  for (const prov of Object.values(state.provinces)) {
    if (from.includes(prov.owner)) prov.owner = toId;
    if (from.includes(prov.controller)) prov.controller = toId;
  }
  if (!state.provinces[nation.capital] || state.provinces[nation.capital].owner !== toId) {
    const owned = provincesOf(state, toId);
    if (owned.length) nation.capital = owned[0].id;
  }
  for (const army of Object.values(state.armies || {})) army.nation = remap(army.nation);
  for (const fleet of Object.values(state.fleets || {})) fleet.nation = remap(fleet.nation);
  for (const war of state.wars || []) {
    war.attackers = [...new Set(war.attackers.map(remap))];
    war.defenders = [...new Set(war.defenders.map(remap))];
    for (const g of war.goals || []) g.nation = remap(g.nation);
    if (war.score) {
      const score = {};
      for (const [k, v] of Object.entries(war.score)) score[remap(k)] = (score[remap(k)] || 0) + v;
      war.score = score;
    }
  }
  const relAcc = {};
  for (const [key, v] of Object.entries(state.relations || {})) {
    const [a, b] = key.split('|');
    const na = remap(a), nb = remap(b);
    if (na === nb) continue;
    const pair = [na, nb].sort().join('|');
    (relAcc[pair] ||= []).push(v);
  }
  const relations = {};
  for (const [pair, values] of Object.entries(relAcc)) {
    const [a, b] = pair.split('|');
    const v = values.reduce((x, y) => x + y, 0) / values.length;
    relations[`${a}|${b}`] = v;
    relations[`${b}|${a}`] = v; // symmetric
  }
  state.relations = relations;
  for (const id of from) {
    state.nations[id].alive = false;
    state.nations[id].weeklyBalance = 0;
  }
  if (state.player && from.includes(state.player)) state.player = toId;
  refreshNationCache(state, nation);
  addNotification(state, `${def.name} has been proclaimed!`, 'formation');
  state.eventLog.push({ day: state.day, date: dateString(state), title: `${def.name} formed`, text: `${from.map((id) => NATIONS[id]?.name || id).join(' and ')} united as ${def.name}.`, nation: toId });
  return { ok: true, msg: `${def.name} formed.`, nationId: toId };
}

function formSecession(state, from, toId, def, provinceIds) {
  const primary = state.nations[from[0]];
  const provs = provinceIds.map((id) => state.provinces[id]).filter(Boolean);
  if (!provs.length) return { ok: false, msg: 'No valid provinces to transfer.' };
  const nation = makeNation(state, toId, def);
  nation.laws = { ...primary.laws };
  // Formable's own slavery/migration stance wins where the def sets it
  // (CSA keeps slavery, TPG abolishes, MAH keeps it).
  if (def.startingLaws.slavery) nation.laws.slavery = def.startingLaws.slavery;
  if (def.startingLaws.migration) nation.laws.migration = def.startingLaws.migration;
  nation.igs = JSON.parse(JSON.stringify(primary.igs));
  nation.techs = [...primary.techs];
  const transferredPop = provs.reduce((a, p) => a + p.pop, 0);
  const primaryPop = provincesOf(state, primary.id).reduce((a, p) => a + p.pop, 0);
  const share = clamp(transferredPop / Math.max(1, primaryPop), 0.02, 0.85);
  nation.treasury = Math.max(120, primary.treasury * share);
  primary.treasury -= nation.treasury * 0.6;
  nation.prestige = clamp(Math.max(def.prestige || 20, primary.prestige * 0.55), 0, 150);
  nation.taxRate = primary.taxRate; nation.tariffRate = primary.tariffRate; nation.govSpending = primary.govSpending;
  nation.productivity = primary.productivity || 1;
  nation.literacy = primary.literacy; nation.solAvg = primary.solAvg;
  // A successor carved out by congress keeps nominal suzerainty (Bulgaria
  // 1878: an Ottoman tributary principality in law). Revolutions and
  // secessions (CSA, Taiping, Mahdists) start independent by definition.
  nation.suzerain = toId === 'BUL' && state.nations.OTT?.alive && from.includes('OTT') ? 'OTT' : null;
  nation.customsUnion = nation.suzerain;
  state.nations[toId] = nation;
  const idSet = new Set(provs.map((p) => p.id));
  for (const prov of provs) { prov.owner = toId; prov.controller = toId; prov.occupation = 0; }
  if (!state.provinces[nation.capital] || state.provinces[nation.capital].owner !== toId) {
    nation.capital = provs[0].id;
  }
  // Armies/fleets stationed in seceding provinces defect to the new state.
  for (const army of Object.values(state.armies || {})) {
    if (from.includes(army.nation) && idSet.has(army.province)) army.nation = toId;
  }
  for (const fleet of Object.values(state.fleets || {})) {
    if (from.includes(fleet.nation) && idSet.has(fleet.province)) fleet.nation = toId;
  }
  for (const id of from) {
    state.relations[`${toId}|${id}`] = -80;
    state.relations[`${id}|${toId}`] = -80;
  }
  refreshNationCache(state, nation);
  refreshNationCache(state, primary);
  addNotification(state, `${def.name} has been proclaimed!`, 'formation');
  state.eventLog.push({ day: state.day, date: dateString(state), title: `${def.name} formed`, text: `${def.name} broke away from ${from.map((id) => NATIONS[id]?.name || id).join(', ')}.`, nation: toId });
  return { ok: true, msg: `${def.name} formed.`, nationId: toId };
}

// ---------------- Save / load ----------------
export function serialize(state) {
  return JSON.stringify(state);
}

export function deserialize(json) {
  const state = typeof json === 'string' ? JSON.parse(json) : json;
  if (!state || state.version !== 1 || !state.nations || !state.provinces) {
    throw new Error('Invalid Victoria-Ian save.');
  }
  state.armies = state.armies || {};
  state.fleets = state.fleets || {};
  state.wars = state.wars || [];
  state.battles = state.battles || {};
  state.relations = state.relations || {};
  state.eventLog = state.eventLog || [];
  state.firedEvents = state.firedEvents || [];
  state.notifications = state.notifications || [];
  state.pendingEvent = state.pendingEvent || null;
  state.nextId = state.nextId || 1;
  state.migrationStats = state.migrationStats || { totalMoved: 0, byDestination: {}, bySource: {} };
  state.colonization = state.colonization || [];
  state.megaprojects = state.megaprojects || [];
  state.suezOpen = !!state.suezOpen;
  state.panamaOpen = !!state.panamaOpen;
  for (const nation of Object.values(state.nations)) {
    nation.companies = nation.companies || [];
    nation.movements = nation.movements || [];
    nation.parties = nation.parties || [];
    nation.admin = nation.admin || { bureaucracy: 0, influence: 0, authority: 0 };
    if (nation.customsUnion === undefined) nation.customsUnion = nation.suzerain || null;
    if (nation.playable === undefined) nation.playable = NATIONS[nation.id]?.playable !== false;
    for (const [group, gdef] of Object.entries(LAW_GROUPS)) {
      if (!nation.laws[group]) nation.laws[group] = gdef.laws[0].id;
    }
  }
  for (const prov of Object.values(state.provinces)) {
    prov.modifiers = prov.modifiers || [];
    prov.capacity = prov.capacity || Math.max(2600, prov.pop * 1.55);
    prov.resistance = prov.resistance || 0;
    prov.marketAccess = prov.marketAccess ?? 0.7;
    for (const prof of PROFESSIONS) prov.professions[prof] = prov.professions[prof] || 0;
  }
  state.week = state.week || Math.floor((state.day || 0) / 7);
  for (const [gid, g] of Object.entries(GOODS)) {
    if (!state.market[gid]) state.market[gid] = { price: g.basePrice, supply: 0, demand: 0, basePrice: g.basePrice };
  }
  return state;
}
