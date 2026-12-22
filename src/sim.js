// Victoria-Ian simulation core: economy/market/pops/politics/laws/tech/
// construction/budget/trade, save/load, rankings. Pure JS, no DOM, deterministic
// (seeded RNG only; no Math.random anywhere in this module).
// World map (325 provinces, graded density); scope 1836-1900, depth in the
// first 50 years. Systems: slavery/abolition, migration, colonization of
// uncolonized (UNC) provinces, Suez/Panama megaprojects, building ownership
// dividends, chartered companies, administrative resources (bureaucracy/
// influence/authority), market access, customs unions/subject markets, debt
// limits/default, political movements, parties/elections, tech diffusion.
// Round 2: separate market areas (state.markets per leader; subjects and
// customs-union members pool into the leader's market; trade routes move
// goods between markets against transport+tariff wedges; blockade cuts
// market access and trade) and 45 goods. state.market is the world
// aggregate. Save version 2 (v1 saves migrate in deserialize).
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
  SHIP_CLASSES, defaultFleetComposition,
} from './data.js';
// Workstream 3 hooks: movements/parties/companies live in politics.js.
import {
  settlePoliticsMonthly, partyLawSupport, companyThroughputBonus,
  initCompanyState, ensurePoliticsState, updateProvinceRadicals, igLawPressure,
} from './politics.js';
export {
  respondToMovement, expandCompany, companiesOf, holdElection,
  movementStage, STAGE_LABELS,
  // Round 5: IG-first politics for the UI (cards, anger, revolution risk).
  igReport, igMood, mostAngryIg, revolutionRisk, igApprovalBreakdown,
} from './politics.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const finite = (v, d = 0) => (Number.isFinite(v) ? v : d);
const SERVICE = new Set(['railway', 'port', 'university', 'barracks', 'construction_sector']);
const RGO_BOOST = { logging_camp: ['timber'], mine: ['coal', 'iron', 'sulphur', 'oil', 'nitrate'], plantation: ['cotton', 'tea_coffee', 'opium', 'rubber'] };
// RGO output (units/week) per resource point, calibrated vs 1836 demand.
// Grain/cotton/tea yields were trimmed in round 2 because derived RGO goods
// (meat/wool/sugar/... below) now count output that used to hide inside them.
const RGO_YIELD = { grain: 0.0066, timber: 0.010, coal: 0.010, iron: 0.006, wine: 0.0032, cotton: 0.0082, sulphur: 0.010, oil: 0.010, tea_coffee: 0.0040, opium: 0.006, rubber: 0.006, nitrate: 0.008 };
const GOOD_IDS = Object.keys(GOODS);
const BUILDING_SCALE = 0.25; // throughput scale so building IO matches RGO/pop scale
// Weekly consumption per thousand pops.
const CONSUMPTION = {
  grain: 0.00020, food: 0.000030, clothes: 0.000019, furniture: 0.0000018,
  wine: 0.000018, tea_coffee: 0.000014, luxury_clothes: 0.000002,
  luxury_furniture: 0.0000018, paper: 0.0000025, glass: 0.0000025,
  timber: 0.00004, coal: 0.00003, tools: 0.000002, fabric: 0.00001,
  opium: 0.000004, rubber: 0.0000025, nitrate: 0.000003,
  // Round-2 goods: pop-need tiers (staples meat/fish, middling sugar/
  // liquor/tobacco, luxuries silk/spices/precious metals, late goods).
  meat: 0.000026, fish: 0.000013, sugar: 0.000011, liquor: 0.000009,
  tobacco: 0.0000055, wool: 0.000004, silk: 0.0000012, leather: 0.000003,
  copper: 0.0000012, precious_metals: 0.0000007, spices: 0.0000022,
  chemicals: 0.000001, cement: 0.0000016, dyes: 0.0000008,
  canned_food: 0.000004, bicycles: 0.0000014, electrical_goods: 0.0000016,
  automobiles: 0.00000035, oil: 0.0000015,
};
const CONSUMPTION_ENTRIES = Object.entries(CONSUMPTION);
// Era ramp for late goods: [firstYear, fullYear, preEraFloor]. Before the
// ramp only an artisanal trickle is demanded, so 1836 is not distorted but
// the good is never literally dead.
const ERA_RAMP = {
  canned_food: [1845, 1875, 0.05], bicycles: [1865, 1892, 0.03],
  electrical_goods: [1855, 1890, 0.02], automobiles: [1882, 1900, 0.002],
  rubber: [1845, 1890, 0.18], oil: [1855, 1890, 0.03],
};
function eraFactor(gid, year) {
  const r = ERA_RAMP[gid];
  if (!r) return 1;
  return r[2] + (1 - r[2]) * clamp((year - r[0]) / (r[1] - r[0]), 0, 1);
}
// Residual off-map supply/demand (the world is on-map now; this is smuggling,
// minor ports and unmodelled regions only).
const OFFMAP_SUPPLY = { tea_coffee: 0.4, cotton: 0.9, grain: 0.6, timber: 0.4, sulphur: 0.2, oil: 0.1, opium: 0.15, spices: 0.12, silk: 0.08, sugar: 0.25, tobacco: 0.1, precious_metals: 0.03 };
const OFFMAP_DEMAND = { ships: 0.8, arms: 0.5, artillery: 0.2, clothes: 0.4, wine: 0.3, luxury_clothes: 0.12, tools: 0.25, rubber: 0.2, nitrate: 0.2, ammunition: 0.08, explosives: 0.05, canned_food: 0.06, electrical_goods: 0.04, automobiles: 0.02, bicycles: 0.04 };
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

// ---------------- State layer (round 2, wave B) ----------------
// The map is a single province layer (325 provinces) grouped into 242 named
// states (193 of them single-province outside the dense Romania/Europe
// core) - far from the spec north star of ~700 states / ~3,500 provinces,
// and honestly documented as such in docs/FEATURE_PARITY.md. States are
// mechanically real in four ways: (1) stateStats aggregates, (2) qualified
// professions fill from a state-level pool (commuting/qualifications) in
// settleWeek, (3) annex_state war goals take whole states (diplomacy.js),
// (4) incorporation: distant, overseas or recently annexed provinces are
// only partly incorporated, which cuts market access and fiscal reach and
// adds administration cost until administration catches up (auto drift in
// settleMonth, or the incorporateState decision API).
const QUALIFIED_PROFS = new Set(['clerks', 'engineers', 'machinists', 'officers', 'bureaucrats', 'capitalists']);
const MACRO_REGION = { europe: 'europe', germany: 'europe', italy: 'europe', balkans: 'europe', romania: 'europe' };
const macroRegion = (r) => MACRO_REGION[r] || r || 'europe';

export function incorporationOf(prov) {
  return clamp(finite(prov?.incorporation, 1), 0, 1);
}
// Passive incorporation ceiling: distance from the capital and overseas
// rule cap how fully a province can be administered; railways, telegraph
// and a modern bureaucracy raise the ceiling. Colonial India never fully
// incorporates passively - that is the point.
export function incorporationCap(state, prov) {
  const nation = state.nations[prov.owner];
  if (!nation) return 0.3;
  const capital = state.provinces[nation.capital];
  if (capital && capital.id === prov.id) return 1;
  const dist = capital ? Math.hypot(prov.x - capital.x, prov.y - capital.y) : 600;
  let cap = 1.12 - dist / 1500;
  if (macroRegion(prov.region) !== macroRegion(nation.region)) cap -= 0.25;
  if (prov.buildings?.railway) cap += 0.12;
  if ((nation.techs || []).includes('telegraph')) cap += 0.08;
  if ((nation.techs || []).includes('bureaucracy')) cap += 0.06;
  return clamp(cap, 0.45, 1);
}
function initialIncorporation(provDef, nationDef) {
  if (provDef.owner1836 === 'UNC') return 0.2;
  const capital = PROVINCE_BY_ID[nationDef.capital];
  if (!capital || capital.id === provDef.id) return 1;
  const dist = Math.hypot(provDef.x - capital.x, provDef.y - capital.y);
  let v = 1.12 - dist / 1500;
  if (macroRegion(provDef.region) !== macroRegion(nationDef.region)) v -= 0.25;
  return clamp(v, 0.35, 1);
}

export function stateProvinces(state, stateName, ownerId = null) {
  return Object.values(state.provinces)
    .filter((p) => p.state === stateName && (!ownerId || p.owner === ownerId));
}
// Aggregates for one named state. Without ownerId the whole state is
// aggregated even when split between owners (Serbia/Armenia in 1836);
// `owners` breaks the split down. gdp is annualized value added from the
// last settleWeek (0 before the first week settles).
export function stateStats(state, stateName, ownerId = null) {
  const provs = stateProvinces(state, stateName, ownerId);
  if (!provs.length) return null;
  const pop = provs.reduce((a, p) => a + p.pop, 0);
  const wavg = (f) => (pop > 0 ? provs.reduce((a, p) => a + f(p) * p.pop, 0) / pop : 0);
  let industry = 0, buildingLevels = 0, empWeighted = 0;
  const professions = {};
  for (const p of provs) {
    for (const [bid, b] of Object.entries(p.buildings || {})) {
      industry += b.level * (SERVICE.has(bid) ? 0.7 : 1.4) * (0.4 + 0.6 * b.employment);
      buildingLevels += b.level;
      empWeighted += b.level * b.employment;
    }
    for (const prof of PROFESSIONS) professions[prof] = (professions[prof] || 0) + (p.professions[prof] || 0);
  }
  const owners = {};
  for (const p of provs) owners[p.owner] = (owners[p.owner] || 0) + 1;
  return {
    name: stateName, owner: ownerId, owners,
    provinces: provs.map((p) => p.id), provinceCount: provs.length,
    pop, gdp: provs.reduce((a, p) => a + finite(p._valueAdded) * 52, 0),
    industry, buildingLevels,
    employment: buildingLevels > 0 ? empWeighted / buildingLevels : 0,
    sol: wavg((p) => p.sol), radicals: wavg((p) => p.radicals),
    loyalists: wavg((p) => p.loyalists), literacy: wavg((p) => p.literacy),
    marketAccess: wavg((p) => finite(p.marketAccess, 0.7)),
    incorporation: wavg((p) => incorporationOf(p)),
    incorporationMin: Math.min(...provs.map((p) => incorporationOf(p))),
    professions,
  };
}
// Every state a nation holds (its slice of split states), largest first.
export function statesOf(state, nationId) {
  const names = [...new Set(provincesOf(state, nationId).map((p) => p.state))];
  return names.map((name) => stateStats(state, name, nationId))
    .filter(Boolean).sort((a, b) => b.pop - a.pop);
}
// Decision: fund an incorporation drive in one state (surveyors, courts,
// tax rolls, a governor who actually governs). Raises incorporation
// toward/above the passive cap at a treasury cost; centralization
// friction nudges radicals up. AI nations rely on passive drift.
export function incorporateState(state, nationId, stateName) {
  const nation = state.nations[nationId];
  const provs = stateProvinces(state, stateName, nationId);
  if (!nation?.alive || !provs.length) return { ok: false, msg: 'No such state under your rule.' };
  const stats = stateStats(state, stateName, nationId);
  if (stats.incorporation >= 0.98) return { ok: false, msg: `${stateName} is already fully incorporated.` };
  const cost = Math.round(40 + stats.pop / 25);
  if (nation.treasury < cost) return { ok: false, msg: `Incorporating ${stateName} needs £${cost}k; treasury holds £${Math.round(nation.treasury)}k.` };
  nation.treasury -= cost;
  for (const p of provs) {
    const ceiling = clamp(incorporationCap(state, p) + 0.15, 0, 1);
    p.incorporation = clamp(Math.max(incorporationOf(p), Math.min(ceiling, incorporationOf(p) + 0.3)), 0, 1);
    p.radicals = clamp(p.radicals + 1.5, 0, 90);
  }
  const after = stateStats(state, stateName, nationId);
  if (state.player === nationId) addNotification(state, `${stateName} incorporation drive funded (£${cost}k): now ${Math.round(after.incorporation * 100)}% incorporated.`, 'admin');
  return { ok: true, msg: `${stateName} incorporation raised to ${Math.round(after.incorporation * 100)}%.`, cost, incorporation: after.incorporation };
}
// Monthly: annexation/colonization resets incorporation (detected via
// owner change, so every transfer path - war goals, events, colonization -
// is covered without hooks in those modules), then administration drifts
// toward the passive cap. Bureaucracy effect speeds the drift.
function settleIncorporation(state) {
  const bureauByNation = {};
  for (const prov of Object.values(state.provinces)) {
    if (prov._ownerSeen == null) prov._ownerSeen = prov.owner;
    else if (prov._ownerSeen !== prov.owner) {
      prov._ownerSeen = prov.owner;
      prov.incorporation = Math.min(incorporationOf(prov), 0.35);
    }
    const nation = state.nations[prov.owner];
    if (!nation?.alive || prov.owner === 'UNC') continue;
    const cap = incorporationCap(state, prov);
    const cur = incorporationOf(prov);
    if (cur >= cap) continue;
    if (bureauByNation[nation.id] === undefined) {
      bureauByNation[nation.id] = clamp(0.7 + effectOf(state, nation, 'bureaucracy'), 0.4, 1.8);
    }
    prov.incorporation = clamp(cur + 0.006 * bureauByNation[nation.id] * (0.5 + (nation.govSpending || 0.5)), 0, cap);
  }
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
    companies: [], companyState: {}, movements: [], parties: [], government: null, governmentParty: null, legitimacy: 60, customsUnion: def.suzerain || null,
    admin: { bureaucracy: 0, influence: 0, authority: 0 },
    dividends: 0, debtLimit: 900, lastElectionDay: -1460,
    investmentPool: Math.round(Math.max(120, def.treasury * 0.55)), poolInflow: 0, poolOutflow: 0,
    privateProjects: [], privateInvestedYear: 0, privateInvestedTotal: 0,
    gdp: 0, weeklyBalance: 0, literacy: 20, radicals: 5, loyalists: 10, solAvg: 14,
    marketId: null, // leader id of this nation's market area (ensureMarkets)
    productivity: 1, bankrupt: false, _bankruptCooldown: 0,
  };
}

export function createGame(playerId, seed = 1836) {
  const player = (playerId && NATIONS[playerId] && !NATIONS[playerId].formable && NATIONS[playerId].playable !== false) ? playerId : null;
  const state = {
    version: 2, seed, rngState: (seed >>> 0) || 1836, day: 0, week: 0,
    date: { y: 1836, m: 1, d: 1 }, player,
    nations: {}, provinces: {}, market: {}, markets: {},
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
      // State layer: how fully the owner's administration actually runs
      // here (see incorporationCap/settleIncorporation). _ownerSeen lets
      // settleMonth detect annexation/colonization transfers.
      incorporation: initialIncorporation(def, nationDef), _ownerSeen: def.owner1836,
      _valueAdded: 0,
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
  ensureMarkets(state);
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
    ['GBR', 'sugar', 'BRA', true, 1], ['FRA', 'silk', 'QIN', true, 1],
    ['GBR', 'wool', 'ARG', true, 1], ['USA', 'tobacco', 'GBR', false, 1],
    ['GBR', 'spices', 'IND', true, 1], ['FRA', 'copper', 'SPA', true, 1],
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
  if (pop > 0 && !(nation.gdp > 0)) {
    // Prime GDP so day one does not read £0k (createGame / formNation):
    // calibrated against first settleWeek value-added (pop, built stock
    // per head, tech depth); settleWeek overwrites it within a week.
    const levels = provs.reduce((a, p) =>
      a + Object.values(p.buildings || {}).reduce((x, b) => x + (b.level || 0), 0), 0);
    // R6: province pops are unevenly compressed (Qing 359M vs France
    // 9.6M), so primed GDP scales sub-linearly past 20M headcount -
    // subsistence output of a mega-population is not market GDP at
    // European per-capita rates. Qing still primes largest, ~3x Britain
    // not 15x; settleWeek's marketed-share VA (below) takes over weekly.
    const effPop = pop <= 20000 ? pop : 20000 + Math.sqrt(pop - 20000) * 90;
    nation.gdp = Math.round(effPop * 0.42 * (0.34 + Math.min(0.55, levels / pop * 85)
      + Math.min(0.3, (nation.techs?.length || 0) * 0.014)));
    nation.debtLimit = Math.max(900, nation.gdp * 0.6);
  }
  if (pop > 0 && nation.gdp > 0) {
    // Prime per-province value added the same way, so stateStats GDP is
    // not £0k on day one (it annualizes prov._valueAdded, otherwise only
    // set by the first settleWeek). Only zeros are primed; real weekly
    // values are never overwritten.
    for (const p of provs) {
      if (!p._valueAdded) p._valueAdded = (nation.gdp / 52) * (p.pop / pop);
    }
  }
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
// Static PM entry lists, cached once (settleWeek iterates them per building).
const PM_CACHE = new Map();
function pmEntries(pm) {
  let e = PM_CACHE.get(pm);
  if (!e) {
    e = {
      inputs: Object.entries(pm.inputs), outputs: Object.entries(pm.outputs),
      jobs: Object.entries(pm.jobs),
      jobsTotal: Object.values(pm.jobs).reduce((x, y) => x + y, 0),
    };
    PM_CACHE.set(pm, e);
  }
  return e;
}
const RGO_BOOST_BY_GOOD = {};
for (const [bid, goods] of Object.entries(RGO_BOOST)) {
  for (const gid of goods) (RGO_BOOST_BY_GOOD[gid] ||= []).push(bid);
}


// ---------------- Market areas ----------------
// Round 2: the single global market is replaced by per-market prices.
// state.markets[leaderId] = { leader, members:[nationId], goods:{gid:
// {price,supply,demand,basePrice,imports,exports}} }. A nation's market
// leader is found by following, in order: suzerain/overlord (subjects join
// the overlord's market), a subject pact (protectorate/dominion/puppet/
// colony in state.pacts), customsUnion (customs-union members pool into
// the leader's market), then a customs_union pact (initiator leads).
// state.market[gid] is kept as the world aggregate (supply/demand sums and
// a trade-weighted average price) so military/diplomacy/AI/UI code that
// reads the world price keeps working unchanged.
const SUBJECT_PACT_TYPES = new Set(['protectorate', 'dominion', 'puppet', 'colony']);
function marketLinkOf(state, nation) {
  const aliveId = (id) => id && id !== nation.id && state.nations[id]?.alive ? id : null;
  let link = aliveId(nation.suzerain) || aliveId(nation.overlord);
  if (link) return link;
  for (const pact of state.pacts || []) {
    if (SUBJECT_PACT_TYPES.has(pact.type) && pact.b === nation.id) {
      link = aliveId(pact.a); if (link) return link;
    }
  }
  link = aliveId(nation.customsUnion);
  if (link) return link;
  for (const pact of state.pacts || []) {
    if (pact.type === 'customs_union' && pact.b === nation.id) {
      link = aliveId(pact.a); if (link) return link;
    }
  }
  return null;
}
export function marketLeaderOf(state, nationId) {
  let cur = nationId;
  const seen = new Set();
  while (cur && state.nations[cur]?.alive && !seen.has(cur)) {
    seen.add(cur);
    const next = marketLinkOf(state, state.nations[cur]);
    if (!next) return cur;
    cur = next;
  }
  return state.nations[nationId]?.alive ? nationId : null;
}
export function marketOf(state, nationId) {
  const leader = marketLeaderOf(state, nationId);
  return leader ? (state.markets?.[leader] || null) : null;
}
export function marketMembers(state, leaderId) {
  return state.markets?.[leaderId]?.members ? [...state.markets[leaderId].members] : [];
}
export function marketPrice(state, nationId, gid) {
  const m = marketOf(state, nationId)?.goods?.[gid];
  if (m && Number.isFinite(m.price)) return m.price;
  return state.market?.[gid]?.price ?? GOODS[gid]?.basePrice ?? 0;
}

// ---------------- Building economics (round 5 IO cards) ----------------
// Single source of truth for a building's weekly inputs/outputs/costs.
// settleWeek calls computeBuildingEcon with the exact context it settles
// with and stores the result on b._econ (last settlement actuals, stripped
// from saves); buildingEconomics() rebuilds the same context from current
// state for previews (PM switch, hypothetical level 1). Money is £k/week,
// goods are units/week, prices are £k/unit in the owner's LOCAL market.
// profit here is the TOTAL for the building; b.profit stays per-level.
function computeBuildingEcon(ctx) {
  const { bid, pm, level, employment, prod, infra, occupied, industryEff,
    agriEff, slaveBonus, tradeEff, rgoValue, companyBonus, price } = ctx;
  const pme = pmEntries(pm);
  const jobsTotal = pme.jobsTotal * level;
  const scale = BUILDING_SCALE * level * employment * prod * infra * occupied
    / (1 + Math.max(0, level - 1) * 0.09);
  const line = (gid, qty) => {
    const p = price(gid);
    const basePrice = GOODS[gid]?.basePrice ?? p;
    return { good: gid, qty, price: p, basePrice, total: qty * p,
      priceRatio: basePrice > 0 ? p / basePrice : 1,
      shortage: basePrice > 0 && p / basePrice >= 1.3 };
  };
  const inputs = pme.inputs.map(([gid, qty]) => line(gid, qty * scale));
  const inputCost = inputs.reduce((s, l) => s + l.total, 0);
  let outputs = [];
  if (!SERVICE.has(bid) && !RGO_BOOST[bid]) {
    outputs = pme.outputs.map(([gid, qty]) =>
      line(gid, qty * scale * industryEff * companyBonus));
  }
  if (bid === 'plantation') {
    outputs = pme.outputs.map(([gid, qty]) =>
      line(gid, qty * scale * agriEff * slaveBonus));
  }
  const outputValue = outputs.reduce((s, l) => s + l.total, 0);
  // Revenue that is not a sold good: rail/port service fees, or the
  // logging/mine/plantation share of the boosted RGO it enables.
  let serviceRevenue = 0; let serviceLabel = '';
  if (bid === 'railway' || bid === 'port') {
    serviceRevenue = level * employment * 1.6 * (1 + tradeEff);
    serviceLabel = bid === 'railway' ? 'Freight & fares' : 'Harbour dues';
  } else if (RGO_BOOST[bid]) {
    serviceRevenue = rgoValue * 0.12 * level * employment;
    serviceLabel = 'Share of boosted RGO output';
  }
  const revenue = bid === 'plantation' ? serviceRevenue + outputValue
    : (SERVICE.has(bid) || RGO_BOOST[bid]) ? serviceRevenue : outputValue;
  const va = revenue - inputCost;
  const wages = Math.max(0, va) * 0.64
    + (SERVICE.has(bid) ? jobsTotal * employment * 0.012 : 0);
  const profit = va - wages;
  return {
    building: bid, pm: pm.id, level, employment, scale,
    inputs, outputs, inputCost, outputValue, serviceRevenue, serviceLabel,
    revenue, wages, profit,
    profitPerLevel: level > 0 ? profit / level : 0,
    margin: revenue > 0 ? profit / revenue : null,
    jobs: jobsTotal, employedJobs: jobsTotal * employment,
    jobsByProfession: pme.jobs.map(([prof, j]) => ({ profession: prof, jobs: j * level })),
    service: SERVICE.has(bid), rgoBoost: !!RGO_BOOST[bid],
  };
}
// Estimate at current prices/employment. opts: {pmId, level, employment}.
// Does not mutate state. `estimated:true` marks preview numbers (the next
// settlement may move employment/prices first); b._econ is the actual.
export function buildingEconomics(state, provinceId, buildingId, opts = {}) {
  const prov = state.provinces[provinceId];
  const def = BUILDINGS[buildingId];
  if (!prov || !def) return null;
  const nation = state.nations[prov.owner];
  if (!nation) return null;
  const existing = prov.buildings?.[buildingId];
  const level = opts.level ?? existing?.level ?? 1;
  const employment = opts.employment ?? existing?.employment ?? 0.6;
  const pm = pmOf(buildingId, opts.pmId ?? existing?.pm ?? def.pms[0].id);
  const eff = allEffects(state, nation);
  // Same infrastructure/market-access derivation as settleWeek, read-only.
  let infra = 1;
  if (prov.buildings.railway) infra += 0.05 * prov.buildings.railway.level * prov.buildings.railway.employment;
  if (prov.buildings.port) infra += 0.04 * prov.buildings.port.level * prov.buildings.port.employment;
  if (prov.port) infra += 0.015 * prov.port;
  let access = clamp(0.38 + (prov.coastal ? 0.14 : 0) + (prov.port || 0) * 0.09
    + (prov.buildings.railway ? 0.16 * prov.buildings.railway.level * prov.buildings.railway.employment : 0)
    + (prov.buildings.port ? 0.1 * prov.buildings.port.level * prov.buildings.port.employment : 0)
    + (prov.buildings.construction_sector ? 0.05 : 0), 0.3, 1);
  if (prov.blockaded) access *= 1 - 0.64 * clamp(prov.blockadeStrength ?? 1, 0, 1);
  access *= 0.55 + 0.45 * incorporationOf(prov);
  infra *= 0.72 + 0.28 * access;
  const rgoLabor = (prov.professions.farmers || 0) + (prov.professions.peasants || 0)
    + (prov.professions.laborers || 0) + (prov.professions.slaves || 0);
  const econ = computeBuildingEcon({
    bid: buildingId, pm, level, employment,
    prod: clamp(nation.productivity || 1, 0.5, 3.2), infra,
    occupied: prov.controller !== prov.owner ? 0.35 : 1,
    industryEff: 1 + (eff.industry || 0), agriEff: 1 + (eff.agriculture || 0),
    slaveBonus: rgoLabor > 0 ? 1 + 0.55 * ((prov.professions.slaves || 0) / rgoLabor) : 1,
    tradeEff: eff.trade || 0,
    rgoValue: prov._rgoValue || 0,
    companyBonus: 1 + companyThroughputBonus(state, nation, buildingId),
    price: (gid) => marketPrice(state, prov.owner, gid),
  });
  const own = ownershipShares(state, nation);
  const distributable = Math.max(0, econ.profit);
  return { ...econ, estimated: true, marketAccess: access,
    modifiers: {
      productivity: clamp(nation.productivity || 1, 0.5, 3.2), infra,
      industryEff: 1 + (eff.industry || 0),
      occupied: prov.controller !== prov.owner ? 0.35 : 1,
      diminishing: 1 / (1 + Math.max(0, level - 1) * 0.09),
      subsidized: !!(nation.subsidies && nation.subsidies[buildingId]),
    },
    ownership: own,
    ownershipSplit: {
      state: distributable * own.state, capitalist: distributable * own.capitalist,
      aristocrat: distributable * own.aristocrat, coop: distributable * (own.coop || 0),
    } };
}
// Rebuild market membership from current suzerainty/customs state, keeping
// existing prices per leader. A newly-formed market (independence, leaving
// a union) inherits the prices of the market its members just left, so
// prices do not snap back to base. Cheap: ~69 nations, called weekly and
// after formNation/customs changes.
export function ensureMarkets(state) {
  state.markets = state.markets || {};
  state.market = state.market || {};
  // Fast path: membership unchanged since last rebuild (the common weekly
  // case) - avoid reallocating 54 markets x 45 goods every tick.
  if (Object.keys(state.markets).length && state.market[GOOD_IDS[0]]) {
    let unchanged = true;
    for (const nation of Object.values(state.nations)) {
      if (!nation.alive) continue;
      if (nation.marketId !== marketLeaderOf(state, nation.id)
        || !state.markets[nation.marketId]?.goods?.[GOOD_IDS[GOOD_IDS.length - 1]]
        // A newly formed nation can carry a preset marketId without being
        // in the market's member list; settleWeek then crashes on it.
        || !state.markets[nation.marketId].members?.includes(nation.id)) {
        unchanged = false; break;
      }
    }
    if (unchanged) return state.markets;
  }
  for (const gid of GOOD_IDS) {
    if (!state.market[gid]) state.market[gid] = { price: GOODS[gid].basePrice, supply: 0, demand: 0, basePrice: GOODS[gid].basePrice };
  }
  const membersByLeader = {};
  for (const nation of Object.values(state.nations)) {
    if (!nation.alive) { nation.marketId = null; continue; }
    const leader = marketLeaderOf(state, nation.id) || nation.id;
    (membersByLeader[leader] ||= []).push(nation.id);
  }
  const next = {};
  for (const [leader, members] of Object.entries(membersByLeader)) {
    let market = state.markets[leader];
    if (!market) {
      // Seed from a member's previous market if there was one.
      const donorId = members.map((id) => state.nations[id].marketId)
        .find((id) => id && state.markets[id]);
      const donor = donorId ? state.markets[donorId] : null;
      market = { leader, members: [], goods: {} };
      for (const gid of GOOD_IDS) {
        const seedPrice = donor?.goods?.[gid]?.price ?? state.market[gid].price ?? GOODS[gid].basePrice;
        market.goods[gid] = { price: clamp(finite(seedPrice, GOODS[gid].basePrice), GOODS[gid].basePrice * 0.25, GOODS[gid].basePrice * 4),
          supply: 0, demand: 0, basePrice: GOODS[gid].basePrice, imports: 0, exports: 0 };
      }
    }
    market.leader = leader;
    market.members = members;
    for (const gid of GOOD_IDS) {
      if (!market.goods[gid]) market.goods[gid] = { price: state.market[gid].price ?? GOODS[gid].basePrice,
        supply: 0, demand: 0, basePrice: GOODS[gid].basePrice, imports: 0, exports: 0 };
    }
    next[leader] = market;
    for (const id of members) state.nations[id].marketId = leader;
  }
  state.markets = next;
  return state.markets;
}
// Freight/insurance wedge between two markets, as a fraction of price:
// capital distance, discounted once a canal reroutes world trade.
export function transportRate(state, aId, bId) {
  if (!aId || !bId || aId === bId || bId === 'WORLD') return 0.04;
  const ca = state.provinces[state.nations[aId]?.capital];
  const cb = state.provinces[state.nations[bId]?.capital];
  if (!ca || !cb) return 0.12;
  let rate = clamp(Math.hypot(ca.x - cb.x, ca.y - cb.y) / 6500, 0.02, 0.32);
  const ra = state.nations[aId]?.region, rb = state.nations[bId]?.region;
  if (ra !== rb && (state.suezOpen || state.panamaOpen)) rate *= 0.78;
  return rate;
}
function atWarPair(state, a, b) {
  return (state.wars || []).some((w) =>
    (w.attackers.includes(a) && w.defenders.includes(b))
    || (w.attackers.includes(b) && w.defenders.includes(a)));
}

// ---------------- Weekly settlement: market, production, budget ----------------
export function settleWeek(state) {
  state.week = (state.week || 0) + 1;
  ensureMarkets(state);
  const year = state.date?.y ?? 1836;
  const consumptionWeekly = CONSUMPTION_ENTRIES.map(([gid, coeff]) => {
    const staple = gid === 'grain' || gid === 'timber' || gid === 'coal'
      || gid === 'meat' || gid === 'fish' || gid === 'food';
    const luxury = gid.startsWith('luxury') || gid === 'tea_coffee' || gid === 'opium'
      || gid === 'silk' || gid === 'spices' || gid === 'precious_metals'
      || gid === 'tobacco' || gid === 'automobiles';
    return [gid, coeff * eraFactor(gid, year), staple ? 0 : luxury ? 2 : 1];
  });
  // Per-market weekly supply/demand. Prices used for valuation during the
  // week are last week's settled local prices (priceOf below).
  const mSupply = {}, mDemand = {}, marketByNation = {};
  const marketEntries = Object.entries(state.markets);
  for (const [leader, market] of marketEntries) {
    mSupply[leader] = {}; mDemand[leader] = {};
    for (const gid of GOOD_IDS) {
      mSupply[leader][gid] = 0; mDemand[leader][gid] = 0;
      market.goods[gid].imports = 0; market.goods[gid].exports = 0;
    }
    for (const id of market.members) marketByNation[id] = market;
  }
  // Per-nation weekly accounts.
  const acct = {};
  for (const n of Object.values(state.nations)) {
    acct[n.id] = { incomeBase: 0, rgoTaxable: 0, wageBill: 0, profit: 0, govService: 0, tradeNet: 0, tariff: 0, va: 0, indVa: 0, colVa: 0, constructionGoods: 0 };
  }
  const priceOf = (nationId, gid) => marketByNation[nationId]?.goods[gid]?.price
    ?? state.market[gid]?.price ?? GOODS[gid].basePrice;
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
    upkeepBy[fleet.nation] = (upkeepBy[fleet.nation] || 0) + (fleet.classes ? Object.entries(fleet.classes).reduce((sum, [cid, n]) => sum + n * (SHIP_CLASSES[cid]?.upkeep ?? 0.22), 0) : 0.22 * (fleet.ships || 1)); // class upkeep (WS3)
  }

  // State-level qualification pools: qualified professions (clerks,
  // engineers, machinists, officers, bureaucrats, capitalists) are hired
  // from the whole state, not just the province - a mill town next to a
  // literate capital fills its clerk posts; an isolated one does not.
  const jobDemandByProv = new Map();
  const statePools = new Map();
  for (const prov of Object.values(state.provinces)) {
    const jobDemand = {};
    for (const [bid, b] of Object.entries(prov.buildings)) {
      const pm = pmOf(bid, b.pm);
      for (const [prof, jobs] of pmEntries(pm).jobs) jobDemand[prof] = (jobDemand[prof] || 0) + jobs * b.level;
    }
    jobDemandByProv.set(prov.id, jobDemand);
    const key = `${prov.owner}|${prov.state}`;
    let pool = statePools.get(key);
    if (!pool) { pool = { profs: {}, demand: {}, pop: 0, litWeighted: 0 }; statePools.set(key, pool); }
    pool.pop += prov.pop;
    pool.litWeighted += prov.literacy * prov.pop;
    for (const prof of QUALIFIED_PROFS) {
      pool.profs[prof] = (pool.profs[prof] || 0) + (prov.professions[prof] || 0);
      pool.demand[prof] = (pool.demand[prof] || 0) + (jobDemand[prof] || 0);
    }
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
    // Blockade (military.js sets prov.blockaded daily): the port is closed,
    // so the province reaches its market only overland at a steep discount.
    if (prov.blockaded) prov.marketAccess *= 1 - 0.64 * clamp(prov.blockadeStrength ?? 1, 0, 1); // WS3: by fleet composition
    // Incorporation: a province the administration barely reaches trades
    // at a discount however good its harbour is.
    const incorp = incorporationOf(prov);
    prov.marketAccess *= 0.55 + 0.45 * incorp;
    infra *= 0.72 + 0.28 * prov.marketAccess;
    // Market access scales how much of a province's output/demand actually
    // reaches its market area (the rest is subsistence/local barter).
    const leader = nation.marketId;
    const supplyW = 0.45 + 0.55 * prov.marketAccess;
    const demandW = 0.82 + 0.18 * prov.marketAccess;
    const localGoods = marketByNation[nation.id].goods;
    const price = (gid) => localGoods[gid].price;
    const occupied = prov.controller !== prov.owner ? 0.35 : 1;

    // Employment fill ratios per profession. Qualified professions draw
    // on the state pool (see statePools above): fill blends local supply
    // with the state-wide ratio, scaled by state literacy as the
    // qualification check.
    const jobDemand = jobDemandByProv.get(prov.id) || {};
    const pool = statePools.get(`${prov.owner}|${prov.state}`);
    const stateLiteracy = pool && pool.pop > 0 ? pool.litWeighted / pool.pop : prov.literacy;
    const qualFactor = clamp(0.82 + stateLiteracy / 220, 0.82, 1.12);
    const fill = {};
    for (const prof of PROFESSIONS) {
      const local = jobDemand[prof] ? clamp((prov.professions[prof] || 0) / jobDemand[prof], 0, 1) : 1;
      if (QUALIFIED_PROFS.has(prof) && pool && pool.demand[prof] > 0) {
        const stateFill = clamp(pool.profs[prof] / pool.demand[prof], 0, 1);
        fill[prof] = clamp((0.45 * local + 0.55 * stateFill) * qualFactor, 0, 1);
      } else {
        fill[prof] = local;
      }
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
    const rgoOut = {};
    for (const [gid, amount] of Object.entries(prov.resources)) {
      if (gid === 'oil' && !nation.techs.includes('oil_drilling')) continue; // seeps only, pre-drilling
      let boost = 1;
      for (const bid of RGO_BOOST_BY_GOOD[gid] || []) {
        if (prov.buildings[bid]) boost += 0.35 * prov.buildings[bid].level * prov.buildings[bid].employment;
      }
      const eff = ['grain', 'wine', 'cotton', 'tea_coffee', 'opium', 'rubber'].includes(gid) ? agriEff : miningEff;
      const out = amount * (RGO_YIELD[gid] || 0.005) * laborFactor * boost * eff * prod * infra * occupied * slaveBonus;
      rgoOut[gid] = out;
      mSupply[leader][gid] += out * supplyW;
      rgoValue += out * price(gid);
    }
    // Derived RGO goods: province resource data only carries the original
    // 12 resource types, so the round-2 raw goods are produced as joint
    // output of the same land/mines/coast (livestock & wool off farmland,
    // sugar/tobacco/silk/spices off the plantation belt, copper & precious
    // metals off mining districts, fish off the coast). This keeps every
    // good supplied without rewriting 325 province definitions.
    {
      const g = rgoOut.grain || 0, c = rgoOut.cotton || 0, t = rgoOut.tea_coffee || 0;
      const iron = rgoOut.iron || 0, sulphur = rgoOut.sulphur || 0;
      const asiaAfrica = prov.region === 'asia' || prov.region === 'africa';
      const derived = {
        meat: g * 0.09,
        wool: g * (prov.terrain === 'hills' || prov.terrain === 'steppe' ? 0.05 : 0.032),
        leather: g * 0.012,
        liquor: g * 0.008 + (rgoOut.wine || 0) * 0.05,
        sugar: t * 0.22 + c * 0.05,
        tobacco: c * 0.045 + t * 0.03,
        silk: asiaAfrica ? t * 0.05 + c * 0.02 : t * 0.008,
        spices: asiaAfrica ? t * 0.07 : t * 0.01,
        dyes: c * 0.012 + t * 0.01,
        copper: iron * 0.2,
        precious_metals: iron * 0.035 + (rgoOut.nitrate || 0) * 0.08 + sulphur * 0.02,
        explosives: sulphur * 0.12,
        chemicals: sulphur * 0.18,
        fish: prov.coastal
          ? clamp(prov.pop / 9000, 0.008, 0.085) * (0.55 + 0.45 * prov.marketAccess)
            * prod * occupied * clamp(rgoLabor / Math.max(1, prov.pop * 0.4), 0.2, 1)
          : 0,
      };
      for (const [gid, out] of Object.entries(derived)) {
        if (out <= 0) continue;
        mSupply[leader][gid] += out * supplyW;
        rgoValue += out * price(gid);
      }
    }
    prov._rgoIncomePerFarmer = rgoLabor > 0 ? rgoValue / rgoLabor : 0;
    // R6 marketed share: RGO output is mostly subsistence/local barter
    // where market access and incorporation are low (Qing interior,
    // colonial Java); only the marketed fraction is GDP at market
    // prices. Supply/tax paths above are unchanged - this is GDP
    // accounting, and it is what stops headcount empires reading as
    // 3-15x the industrial powers' economies.
    const marketed = clamp(0.04 + 0.96 * Math.pow(prov.marketAccess, 2.5), 0.04, 1) * (0.15 + 0.85 * incorp);
    a.va += rgoValue * marketed; if (incorp < 0.6) a.colVa += rgoValue * marketed;
    const taxableShare = nation.laws.labor === 'serfdom' ? 0.4 : nation.laws.labor === 'tenant_farming' ? 0.55 : 0.8;
    // Fiscal reach follows incorporation: unincorporated provinces pay
    // tribute and fees, not assessed taxes.
    a.rgoTaxable += rgoValue * taxableShare * (0.55 + 0.45 * incorp);
    a.incomeBase += rgoValue * 0.35; // non-taxable portion still counts a little via fees/dues

    // --- Buildings ---
    let wageIncome = 0, employedJobs = 0, buildingVa = 0;
    for (const [bid, b] of Object.entries(prov.buildings)) {
      const pm = pmOf(bid, b.pm);
      const pme = pmEntries(pm);
      const jobsTotal = pme.jobsTotal * b.level;
      const empTarget = jobsTotal > 0
        ? pme.jobs.reduce((s, [prof, j]) => s + fill[prof] * j, 0) / (jobsTotal / b.level)
        : 1;
      // Profitability feedback: loss-makers shed labour, profitable ones hire.
      const subsidized = !!(nation.subsidies && nation.subsidies[bid]);
      // Subsidy (round 5): treasury covers losses, so a subsidized building
      // does not shed labour for unprofitability.
      const profitSignal = subsidized ? 1 : b.profit > 0.2 ? 1 : b.profit < -0.5 ? 0.55 : 0.85;
      b.employment = clamp(b.employment + (clamp(empTarget * profitSignal, 0.05, 1) - b.employment) * 0.25, 0.03, 1);
      // Diminishing returns live in computeBuildingEcon's scale (congestion,
      // marginal sites, managerial span) - no infinite stacking. Round 5:
      // the same compute feeds the IO cards; b._econ is last settlement's
      // actual inputs/outputs/prices (additive snapshot, no behaviour change).
      const econ = computeBuildingEcon({
        bid, pm, level: b.level, employment: b.employment, prod, infra, occupied,
        industryEff, agriEff, slaveBonus, tradeEff: EFF[nation.id].trade || 0,
        rgoValue, companyBonus: 1 + companyThroughputBonus(state, nation, bid),
        price,
      });
      for (const l of econ.inputs) mDemand[leader][l.good] += l.qty * demandW;
      for (const l of econ.outputs) mSupply[leader][l.good] += l.qty * supplyW;
      const { revenue, inputCost, wages } = econ;
      const va = revenue - inputCost;
      b._econ = econ;
      b.profit = econ.profitPerLevel;
      (b._profitHistory ||= []).push(econ.profit);
      if (b._profitHistory.length > 52) b._profitHistory.shift();
      if (subsidized && econ.profit < 0) a.subsidyCost = (a.subsidyCost || 0) - econ.profit;
      wageIncome += wages;
      employedJobs += jobsTotal * b.employment;
      a.wageBill += wages;
      a.profit += Math.max(0, va - wages);
      a.incomeBase += wages + Math.max(0, va - wages) * 0.8;
      // Colonial/unincorporated building VA likewise only partly
      // registers in the metropole's GDP ledger.
      const vaCounted = Math.max(0, va) * (0.2 + 0.8 * incorp);
      a.va += vaCounted; a.indVa += vaCounted; if (incorp < 0.6) a.colVa += vaCounted;
      buildingVa += vaCounted;
      if (bid === 'university' || bid === 'barracks') a.govService += wages + inputCost;
      if (bid === 'construction_sector') a.govService += (wages + inputCost) * 0.5;
    }
    prov._wagePerWorker = employedJobs > 0 ? wageIncome / employedJobs : 0;
    prov._employedJobs = employedJobs;
    prov._rgoValue = rgoValue; // for buildingEconomics RGO-boost previews
    prov._valueAdded = rgoValue * marketed + buildingVa; // weekly, marketed share; stateStats annualizes

    // --- Pop consumption demand ---
    const solFactor = clamp(prov.sol / 15, 0.5, 1.8);
    // Manufactured-goods demand scales with development: a Qing peasant
    // province does not buy paper, glass and tools like a Lancashire town.
    const devFactor = clamp(0.3 + prov.literacy / 55, 0.35, 1.25);
    const stapleF = solFactor * Math.sqrt(devFactor);
    const midF = solFactor * devFactor;
    const luxuryF = solFactor * solFactor * devFactor;
    for (const [gid, coeff, tier] of consumptionWeekly) {
      mDemand[leader][gid] += prov.pop * coeff
        * (tier === 0 ? stapleF : tier === 2 ? luxuryF : midF) * demandW;
    }
  }

  // --- Trade routes: goods physically move between market areas ---
  // Importing adds supply at home and demand in the partner's market (and
  // vice versa for exports), so routes pull prices together. The flow is
  // scaled by the arbitrage margin after transport + tariff, throttled by
  // blockade of either side's ports, and nearly stopped by war (smuggling
  // only). Routes inside one market area are internal trade: no price
  // effect, no tariff. WORLD routes trade with the off-map residual.
  const blockadeFactor = {};
  for (const nation of Object.values(state.nations)) {
    const provs = owners[nation.id] || [];
    const coastal = provs.filter((q) => q.coastal || q.port);
    const blocked = coastal.filter((q) => q.blockaded).length;
    blockadeFactor[nation.id] = coastal.length
      ? 1 - 0.78 * (blocked / coastal.length) : 1;
    nation._blockadeFactor = blockadeFactor[nation.id];
  }
  const routeFlows = []; // for the convergence pull after prices settle
  for (const nation of Object.values(state.nations)) {
    if (!nation.alive) continue;
    const a = acct[nation.id];
    const ownLeader = nation.marketId;
    for (const route of nation.tradeRoutes) {
      if (!GOODS[route.good]) continue;
      const partner = route.partner !== 'WORLD' ? state.nations[route.partner] : null;
      if (route.partner !== 'WORLD' && !partner?.alive) continue;
      const partnerLeader = partner ? partner.marketId : null;
      const localPrice = priceOf(nation.id, route.good);
      const partnerPrice = partner ? priceOf(partner.id, route.good) : state.market[route.good].price;
      const transport = transportRate(state, nation.id, route.partner);
      const tariff = route.importing ? nation.tariffRate
        : (partner ? partner.tariffRate : nation.tariffRate * 0.4);
      // Landed cost of the good in the destination market vs its price there.
      const margin = route.importing
        ? (localPrice - partnerPrice * (1 + transport + tariff)) / Math.max(1, localPrice)
        : (partnerPrice - localPrice * (1 + transport + tariff)) / Math.max(1, partnerPrice);
      let flowScale = clamp(0.55 + margin * 1.7, 0.12, 1.7);
      flowScale *= blockadeFactor[nation.id];
      if (partner) flowScale *= 0.35 + 0.65 * blockadeFactor[partner.id];
      if (partner && atWarPair(state, nation.id, partner.id)) flowScale *= 0.05;
      const qty = 0.5 * clamp(route.level, 0.2, 5) * flowScale;
      route._qty = qty; route._margin = margin; route._transport = transport;
      if (partnerLeader && partnerLeader === ownLeader) {
        a.tradeNet += qty * localPrice * 0.02; // internal merchants' margin
        continue;
      }
      const value = qty * (route.importing ? partnerPrice : localPrice);
      const marginBonus = qty * Math.max(0, margin) * (route.importing ? localPrice : partnerPrice) * 0.35;
      if (route.importing) {
        mSupply[ownLeader][route.good] += qty;
        if (partnerLeader) mDemand[partnerLeader][route.good] += qty;
        state.markets[ownLeader].goods[route.good].imports += qty;
        if (partnerLeader) state.markets[partnerLeader].goods[route.good].exports += qty;
        a.tradeNet += marginBonus - value * (0.08 + transport * 0.45);
        a.tariff += value * nation.tariffRate * (1 + (EFF[nation.id].tariffEfficiency || 0));
      } else {
        mDemand[ownLeader][route.good] += qty;
        if (partnerLeader) mSupply[partnerLeader][route.good] += qty;
        state.markets[ownLeader].goods[route.good].exports += qty;
        if (partnerLeader) state.markets[partnerLeader].goods[route.good].imports += qty;
        a.tradeNet += marginBonus + value * 0.1;
        a.tariff += value * nation.tariffRate * 0.4;
      }
      if (partnerLeader) routeFlows.push({ route, ownLeader, partnerLeader, transport, tariff, qty });
    }
  }

  // --- Off-map residual, spread over markets by population share ---
  const marketPop = {};
  let totalMarketPop = 0;
  {
    let totalPop = 0;
    for (const [leader, market] of marketEntries) {
      let pop = 0;
      for (const id of market.members) for (const prov of owners[id] || []) pop += prov.pop;
      marketPop[leader] = pop; totalPop += pop;
    }
    totalMarketPop = totalPop;
    if (totalPop > 0) {
      for (const [leader] of marketEntries) {
        const share = marketPop[leader] / totalPop;
        if (!share) continue;
        for (const gid of GOOD_IDS) {
          if (OFFMAP_SUPPLY[gid]) mSupply[leader][gid] += OFFMAP_SUPPLY[gid] * share;
          if (OFFMAP_DEMAND[gid]) mDemand[leader][gid] += OFFMAP_DEMAND[gid] * share;
        }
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
    nation._constructionCapacity = capacity;
    nation._constructionUsed = capacity; // queue fully allocates capacity
    const queue = nation.constructionQueue;
    // Vic3-style split: private investors get a law-determined share of
    // construction capacity; an empty side lends its share to the other.
    const privShare = privateConstructionRules(nation).capacityShare;
    const hasPriv = queue.some((q) => q.private);
    const hasGov = queue.some((q) => !q.private);
    const capFor = (item) => !hasPriv || !hasGov ? capacity
      : capacity * (item.private ? privShare : 1 - privShare);
    const weights = queue.map((_, i) => 1 / (i + 1));
    const wSumPriv = queue.reduce((x, q, i) => x + (q.private ? weights[i] : 0), 0);
    const wSumGov = queue.reduce((x, q, i) => x + (!q.private ? weights[i] : 0), 0);
    for (let i = queue.length - 1; i >= 0; i--) {
      const item = queue[i];
      const points = capFor(item) * weights[i] / Math.max(1e-9, item.private ? wSumPriv : wSumGov);
      item._pointsPerWeek = points;
      item.progress += points;
      const frac = points / Math.max(1, item.cost);
      const md = mDemand[nation.marketId];
      if (md) { md.timber += frac * 2.2; md.steel += frac * 1.1; md.tools += frac * 0.7; md.cement += frac * 1.3; }
      if (item.progress >= item.cost) {
        const prov = state.provinces[item.province];
        if (prov && prov.owner === nation.id && BUILDINGS[item.building]) {
          const existing = prov.buildings[item.building];
          if (existing) existing.level += 1;
          else prov.buildings[item.building] = { level: 1, pm: BUILDINGS[item.building].pms[0].id, employment: 0.4, profit: 0 };
          if (item.private) {
            nation.privateProjects = [...(nation.privateProjects || []),
              { province: prov.id, building: item.building, investor: item.investor,
                cost: item.cost, day: state.day, reason: item.reason }].slice(-12);
            if (state.player === nation.id) {
              addNotification(state, `${item.investor} open a ${BUILDINGS[item.building].name} in ${prov.name} (private investment, £${item.cost}k from the pool).`, 'construction');
              state.eventLog.push({ day: state.day, date: dateString(state),
                title: 'Private construction complete',
                text: `${item.investor} finished a ${BUILDINGS[item.building].name} in ${prov.name}, paid from the investment pool. ${item.reason || ''}`,
                nation: nation.id, eventId: 'private-construction' });
            }
          } else if (state.player === nation.id) addNotification(state, `Construction complete: ${BUILDINGS[item.building].name} in ${prov.name}.`, 'construction');
        }
        queue.splice(i, 1);
      }
    }
  }

  // --- Implicit merchant trade between market areas ---
  // Explicit trade routes are state-backed flows on top of ordinary
  // merchant arbitrage: surplus goods in a cheap market are bought up for
  // dear deficit markets, scaled by each market's openness (coastal
  // population, trade law, tariffs, blockade). Without this, a medium
  // autarkic market gluts its own wine/food/clothes to the price floor
  // while starving for inputs - the opposite of 19th-century merchant
  // behaviour. A closed, high-tariff, blockaded market stays isolated,
  // which is what makes local shortages (and blockades) bite.
  {
    const openness = {};
    const memberPopsByLeader = {};
    for (const [leader, market] of marketEntries) {
      let pop = 0, coastalPop = 0, tariffW = 0, tradeW = 0, blockadeW = 0;
      const memberPops = [];
      for (const id of market.members) {
        const n = state.nations[id];
        let memberPop = 0;
        for (const prov of owners[id] || []) {
          memberPop += prov.pop;
          if (prov.coastal || prov.port) coastalPop += prov.pop;
        }
        memberPops.push(memberPop);
        pop += memberPop;
        tariffW += (n.tariffRate || 0) * memberPop;
        tradeW += (EFF[id].trade || 0) * memberPop;
        blockadeW += (blockadeFactor[id] ?? 1) * memberPop;
      }
      memberPopsByLeader[leader] = memberPops;
      // Leader's trade stance counts double: London's free trade opens the
      // whole imperial market even though India's coast/population dilutes
      // the population-weighted average.
      const lead = state.nations[leader];
      const tariffAvg = pop > 0 ? 0.5 * (tariffW / pop) + 0.5 * (lead?.tariffRate || 0) : 0.2;
      const tradeAvg = pop > 0 ? 0.5 * (tradeW / pop) + 0.5 * (EFF[leader]?.trade || 0) : 0;
      const blockadeAvg = pop > 0 ? blockadeW / pop : 1;
      openness[leader] = pop > 0
        ? clamp((0.3 + 0.42 * (coastalPop / pop) + 0.85 * tradeAvg
            - 0.8 * tariffAvg) * (0.2 + 0.8 * blockadeAvg), 0.02, 0.92)
        : 0.02;
      market.openness = openness[leader];
      // Arbitrage band half-width vs the world price (used in price
      // formation below): transport + tariff + blockade. An open market
      // cannot price cotton at six times Liverpool; a closed or blockaded
      // one can price bread at famine levels.
      market.wedge = clamp(0.24 + tariffAvg * 1.05 - openness[leader] * 0.32
        + (1 - blockadeAvg) * 0.85, 0.14, 1.7);
    }
    for (const gid of GOOD_IDS) {
      const worldPrice = state.market[gid].price;
      const offers = [], needs = [];
      let totalOffer = 0, totalNeed = 0;
      for (const [leader, market] of marketEntries) {
        const local = market.goods[gid].price;
        const surplus = mSupply[leader][gid] - mDemand[leader][gid];
        if (surplus > 0.01 && local < worldPrice * 0.99) {
          const qty = surplus * openness[leader] * 0.75;
          offers.push([leader, qty]); totalOffer += qty;
        } else if (surplus < -0.01 && local > worldPrice * 1.01) {
          const qty = -surplus * openness[leader] * 0.75;
          needs.push([leader, qty]); totalNeed += qty;
        }
      }
      const moved = Math.min(totalOffer, totalNeed);
      if (moved <= 0.001) continue;
      for (const [leader, qty] of offers) {
        const q = qty * (moved / totalOffer);
        mDemand[leader][gid] += q;
        state.markets[leader].goods[gid].exports += q;
      }
      for (const [leader, qty] of needs) {
        const q = qty * (moved / totalNeed);
        mSupply[leader][gid] += q;
        state.markets[leader].goods[gid].imports += q;
        // Customs revenue on merchant imports, shared by market members
        // in proportion to population (the leader's customs house collects,
        // members keep their share; union pooling applies later as usual).
        const market = state.markets[leader];
        const memberPops = memberPopsByLeader[leader];
        const popSum = memberPops.reduce((x, y) => x + y, 0) || 1;
        market.members.forEach((id, i) => {
          acct[id].tariff += q * worldPrice * (state.nations[id].tariffRate || 0)
            * 0.55 * (memberPops[i] / popSum)
            * (1 + (EFF[id].tariffEfficiency || 0));
        });
      }
    }
  }

  // --- Prices per market: move toward local demand/supply equilibrium,
  // bounded 0.25x..4x base. A pseudo-count scaled to the good's world
  // volume and the market's population share keeps tiny markets (a
  // one-province minor with no silk demand) near base instead of
  // whipsawing, without flattening real shortages in large markets or
  // low-volume luxury goods.
  for (const [leader, market] of marketEntries) {
    const popShare = totalMarketPop > 0 ? (marketPop[leader] || 0) / totalMarketPop : 0;
    for (const gid of GOOD_IDS) {
      const m = market.goods[gid];
      m.supply = mSupply[leader][gid]; m.demand = mDemand[leader][gid];
      const pseudo = clamp(state.market[gid].demand * popShare * 0.18, 0.002, 0.35);
      const ratio = clamp((m.demand + pseudo) / (m.supply + pseudo), 0.15, 6);
      let target = m.basePrice * Math.pow(ratio, 0.55);
      // Arbitrage band around last week's world price: merchant trade
      // (above) enforces it unless tariffs/blockade widen the wedge.
      const worldPrice = state.market[gid].price;
      const wedge = market.wedge ?? 0.5;
      target = clamp(target, worldPrice * Math.max(0.1, 1 - wedge * 0.85),
        worldPrice * (1 + wedge));
      target = clamp(target, m.basePrice * 0.25, m.basePrice * 4);
      m.price = clamp(m.price + (target - m.price) * 0.18, m.basePrice * 0.25, m.basePrice * 4);
      if (!Number.isFinite(m.price)) m.price = m.basePrice;
    }
  }
  // Arbitrage convergence: where a route's price gap exceeds the transport
  // + tariff wedge, merchants bid the two markets toward each other.
  for (const f of routeFlows) {
    const gid = f.route.good;
    const own = state.markets[f.ownLeader].goods[gid];
    const partner = state.markets[f.partnerLeader].goods[gid];
    const pull = clamp(0.028 * clamp(f.route.level, 0.2, 5) * clamp(f.qty / 0.35, 0, 2), 0, 0.14);
    if (f.route.importing) {
      const landed = partner.price * (1 + f.transport + f.tariff);
      if (own.price > landed) own.price = clamp(own.price + (landed - own.price) * pull,
        own.basePrice * 0.25, own.basePrice * 4);
    } else {
      const netback = partner.price / (1 + f.transport + f.tariff);
      if (own.price < netback) own.price = clamp(own.price + (netback - own.price) * pull,
        own.basePrice * 0.25, own.basePrice * 4);
    }
  }
  // World aggregate for state.market (compat: military/diplomacy/AI/UI).
  for (const gid of GOOD_IDS) {
    const w = state.market[gid];
    let supply = 0, demand = 0, weighted = 0, weights = 0;
    for (const [, market] of marketEntries) {
      const m = market.goods[gid];
      supply += m.supply; demand += m.demand;
      const weight = m.supply + m.demand + 0.01;
      weighted += m.price * weight; weights += weight;
    }
    w.supply = supply; w.demand = demand;
    w.price = weights > 0 ? clamp(weighted / weights, w.basePrice * 0.25, w.basePrice * 4) : w.basePrice;
    if (!Number.isFinite(w.price)) w.price = w.basePrice;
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
    // Investment pool: capitalists/aristocrats/co-ops reinvest a share of
    // their dividends. This money never touches the treasury.
    const rules = privateConstructionRules(nation);
    const privateProfit = a.profit * (own.capitalist + own.aristocrat + own.coop);
    nation.poolInflow = Math.max(0, privateProfit * rules.contributionRate);
    nation.investmentPool = (nation.investmentPool || 0) + nation.poolInflow;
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
      // Suzerainty is a real fiscal burden until independence is won, but
      // the historical Romanian tribute was a modest fixed sum, not a
      // fifth of revenue: at 18% the starting principalities were
      // structurally insolvent idle (QA R2 Major 2). 11% still bites.
      tribute = Math.max(0.25, taxIncome * 0.11);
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
    // Unincorporated population costs extra to administer (district
    // officers, garrisons, tax farmers) per head not yet on the rolls.
    const unincorporatedPop = provs.reduce((sum, p) => sum + (1 - incorporationOf(p)) * p.pop, 0);
    const incorporationCost = unincorporatedPop * 0.00045 * devFactor;
    nation._incorporationCost = incorporationCost;
    const adminCost = (provs.length * 0.085 + effectivePop * 0.00034) * devFactor
      * (0.55 + nation.govSpending * 0.7) + incorporationCost;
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
    const subsidyCost = a.subsidyCost || 0;
    nation._subsidyCost = subsidyCost;
    const balance = taxIncome + tariffKept + a.tradeNet + (nation.dividends || 0) * 0.5
      + (canalTolls[nation.id] || 0) - govCost - tribute - interest - idleDrag - subsidyCost;
    nation.treasury += balance;
    nation.weeklyBalance = balance;
    nation.gdp = Math.max(0, a.va * 52);
    // Share of counted VA from buildings vs RGOs: agrarian/colonial
    // GDP (Qing, Brazil, Dutch East Indies) is not usable state power
    // the way industrial GDP is; rank/prestige weight it accordingly.
    nation.industrialShare = a.va > 0 ? clamp(a.indVa / a.va, 0, 1) : 0;
    nation.colonialShare = a.va > 0 ? clamp(a.colVa / a.va, 0, 1) : 0;
    nation._taxIncome = taxIncome; nation._tribute = tribute; nation._govCost = govCost;
    nation._budget = { taxIncome, tariffs: tariffKept, dividends: (nation.dividends || 0) * 0.5,
      tradeNet: a.tradeNet, canalTolls: canalTolls[nation.id] || 0,
      govCost, upkeep, adminCost, maintenance, tribute, interest, subsidies: subsidyCost,
      taxBase: a.incomeBase + a.rgoTaxable, tariffBase: a.tariff,
      balance, poolInflow: nation.poolInflow || 0 };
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
  ensureMarkets(state);
  const EFF = {}; for (const n of Object.values(state.nations)) EFF[n.id] = allEffects(state, n);
  const owners = ownerMap(state);
  // Cost-of-living basket at each market's own prices: pops in a dear
  // market feel it in SoL even if the world average is calm.
  const year = state.date?.y ?? 1836;
  // BASKET_SCALE: the round-2 basket lists more of a household budget
  // (meat, fish, sugar, liquor...) than the original 17-good basket, while
  // the income measure it is compared against is unchanged. Scaling keeps
  // the cost-of-living level comparable to the pre-expansion calibration;
  // relative price movements between markets still bite in full.
  const BASKET_SCALE = 0.68;
  const basketByLeader = {};
  for (const [leader, market] of Object.entries(state.markets)) {
    basketByLeader[leader] = BASKET_SCALE * CONSUMPTION_ENTRIES.reduce(
      (sum, [gid, c]) => sum + c * eraFactor(gid, year) * market.goods[gid].price, 0);
  }
  const worldBasket = BASKET_SCALE * CONSUMPTION_ENTRIES.reduce(
    (sum, [gid, c]) => sum + c * eraFactor(gid, year) * state.market[gid].price, 0);
  for (const prov of Object.values(state.provinces)) {
    const nation = state.nations[prov.owner];
    if (!nation || !nation.alive) continue;
    // Standard of living from wages + farm income vs basket prices and taxes.
    const wage = prov._wagePerWorker || 0;
    const farm = prov._rgoIncomePerFarmer || 0;
    const urbanShare = clamp(((prov.professions.craftsmen || 0) + (prov.professions.laborers || 0)) / Math.max(1, prov.pop), 0, 1);
    const incomePerHead = (wage * urbanShare + farm * (1 - urbanShare)) * (1 - nation.taxRate * 0.7);
    const basket = basketByLeader[nation.marketId] ?? worldBasket;
    const ratio = clamp(incomePerHead / Math.max(0.001, basket), 0.15, 12);
    const solTarget = clamp(9 + 5.5 * Math.log2(ratio + 0.6), 4, 38);
    prov.sol += (solTarget - prov.sol) * 0.2;
    // Radicals / loyalists (round 5, Vic3-style flow): pops radicalize
    // when SoL FALLS (plus unmet needs/discrimination/slavery/tax/war),
    // loyalize when it rises, and both stocks decay. Model + formula in
    // politics.updateProvinceRadicals.
    updateProvinceRadicals(state, prov, nation,
      { urbanShare, effectsRadicals: EFF[nation.id].radicals || 0 });
    // Literacy.
    const univ = prov.buildings.university ? prov.buildings.university.level * prov.buildings.university.employment : 0;
    // R6: mass literacy needs a school system, not just spending.
    // Religious-schools states (Qing, Austria, Russia at start) gain
    // slowly until they reform education law; public/compulsory
    // systems gain at the old rate or faster. Qing literacy was
    // reaching 47% by 1880 with no school reform - the root of its
    // research/prestige over-modernization.
    const eduLaw = nation.laws.education;
    const eduFactor = eduLaw === 'compulsory_education' ? 1.25
      : eduLaw === 'public_schools' ? 1.0 : 0.3;
    // A university in a 28M-person Qing province is not a mass school
    // system: its literacy reach scales down with province population.
    const univReach = univ * 0.05 / Math.sqrt(Math.max(1, prov.pop / 1500));
    const litGain = (0.012 + nation.govSpending * 0.05 + univReach) * eduFactor
      * (1 + (EFF[nation.id].literacy || 0)) * (100 - prov.literacy) / 100;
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
      for (const [prof, jobs] of pmEntries(pm).jobs) jobDemand[prof] = (jobDemand[prof] || 0) + jobs * b.level;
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
      // Approval (round 5) is computed in politics.settleIgApproval as a
      // sum of named reasons - laws, member SoL/radicals, taxes, war,
      // grievances - not drifted toward a law-fit target here.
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
        // Failure feedback + backoff: cooldown scales with how hopeless
        // the vote was and with repeat failures of the same law, and the
        // failure is recorded so AI law choice can learn from it instead
        // of re-tabling the same doomed reform forever.
        nation.lawCooldowns = nation.lawCooldowns || {};
        nation.lawFailures = nation.lawFailures || {};
        const fails = (nation.lawFailures[en.lawId] = (nation.lawFailures[en.lawId] || 0) + 1);
        const years = clamp(3 + Math.max(0, -support) * 0.35 + (fails - 1) * 2, 3, 12);
        nation.lawCooldowns[en.lawId] = state.day + Math.round(years * 365);
        const lawName = LAW_GROUPS[en.group].laws.find((l) => l.id === en.lawId)?.name || en.lawId;
        if (state.player === nation.id) {
          addNotification(state,
            `Law enactment failed: ${lawName} (support ${support.toFixed(1)}). It cannot be re-tabled for ${Math.round(years)} years; shift interest-group clout or wait for a friendlier government.`,
            'law');
        }
        state.eventLog.push({ day: state.day, date: dateString(state), title: 'Law failed', text: `${nation.name} failed to enact ${lawName} (support ${support.toFixed(1)}).`, nation: nation.id });
        nation.lawEnactment = null;
      }
    }
    // Research.
    if (nation.research && TECHS[nation.research.id]) {
      const univLevels = provs.reduce((s, p) => s + (p.buildings.university ? p.buildings.university.level * p.buildings.university.employment : 0), 0);
      // Research capacity scales with educated population (Japan's 28M at
      // Edo literacy can catch up once it chooses to; Qing's mass counts
      // too but its literacy drags). Soft cap keeps minors in the race.
      // R6: raw headcount is not research capacity - the pop term is
      // gated by literacy, so Qing's 359M at 11% literacy no longer
      // out-researches France; a literate Japan still can.
      const popFactor = clamp(0.72 + (pop / 45000) * clamp(nation.literacy / 45, 0.15, 1), 0.72, 1.55);
      // Frontier drag: each tech beyond the first twelve is harder
      // original research, not imitation - leaders slow down instead of
      // exhausting the tree by 1870, while diffusion (below) lets
      // laggards close part of the gap.
      const frontierFactor = clamp(1 - Math.max(0, nation.techs.length - 12) * 0.03, 0.45, 1);
      const points = (9 + nation.literacy * 0.34 + univLevels * 3.2) * popFactor * frontierFactor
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
    // Industry and GDP terms saturate (diminishing), and the whole target
    // scales with literacy: prestige in this century is recognition by
    // the concert of modern states, which a low-literacy mega-empire
    // (Qing) does not get for headcount and a modernizing Japan earns.
    let prestigeTarget = clamp(9 + 30 * (1 - Math.exp(-industryScore / 48))
      + 36 * (1 - Math.exp(-Math.max(0, nation.gdp || 0) * (0.3 + 0.7 * (nation.industrialShare ?? 0.4)) / 16000))
      + Math.min(nation.techs.length, 28) * 0.55 + Math.min(brigades, 30) * 0.38
      + (EFF[nation.id].prestige || 0) * 30, 2, 125);
    prestigeTarget *= clamp(0.72 + (nation.literacy || 0) / 200, 0.72, 1.18);
    // Unrecognized/traditional powers cap out below industrial great powers.
    if (nation.techs.length <= 2 && (nation.region === 'asia' || nation.region === 'africa')) prestigeTarget = Math.min(prestigeTarget, 38);
    if (nation.suzerain) prestigeTarget *= 0.68; // subjects are not independent powers
    // Asymmetric drift: inflated prestige (event spikes, a minor's lucky
    // decade) decays faster than earned prestige accumulates.
    const excess = nation.prestige - prestigeTarget;
    const drift = excess > 0 ? clamp(0.045 + excess / 600, 0.045, 0.12) : 0.025;
    nation.prestige = clamp(nation.prestige + (prestigeTarget - nation.prestige) * drift, 0, 125);
    nation.infamy = clamp((nation.infamy || 0) * 0.995, 0, 100);
    nation.warExhaustion = clamp((nation.warExhaustion || 0) * 0.99, 0, 100);
    // Trade route levels adapt to the arbitrage margin between markets
    // (local price vs partner price after transport + tariff), falling
    // back to the world price for WORLD routes.
    for (const route of nation.tradeRoutes) {
      if (!GOODS[route.good]) continue;
      const local = marketPrice(state, nation.id, route.good);
      const partner = route.partner !== 'WORLD' && state.nations[route.partner]?.alive
        ? marketPrice(state, route.partner, route.good) : state.market[route.good].price;
      const wedge = 1 + transportRate(state, nation.id, route.partner)
        + (route.importing ? nation.tariffRate : 0);
      const favourable = route.importing ? local > partner * wedge * 1.02
        : partner > local * wedge * 1.02;
      const hopeless = route.importing ? local < partner * wedge * 0.92
        : partner < local * wedge * 0.92;
      route.level = clamp(route.level + (favourable ? 0.06 : hopeless ? -0.05 : -0.01), 0.2, 5);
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
  settleIncorporation(state);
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
    // R6 range parity: player/event colonization obeys the same
    // expedition-range rule as AI colonization and R5 army sea
    // movement (range table mirrored from military.expeditionRange;
    // sim.js cannot import military.js without a cycle - keep in sync).
    if (!adjacentOwned) {
      const techs = nation.techs || [];
      const range = (techs.includes('battleships') ? 680
        : techs.includes('ironclads') ? 560
        : techs.includes('naval_steam') ? 460 : 300)
        + (techs.includes('colonial_administration') ? 40 : 0);
      let nearest = Infinity;
      for (const p of Object.values(state.provinces)) {
        if (p.owner === nationId && (p.coastal || p.port)) {
          nearest = Math.min(nearest, Math.hypot(p.x - prov.x, p.y - prov.y));
        }
      }
      if (nearest > range + 120) {
        return { ok: false, msg: `${prov.name} is beyond expedition range of your nearest port (${Math.round(nearest)} > ${range + 120}): take or ally a nearer base, or research better steamships first.` };
      }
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

// ---------------- Investment pool & private construction (round 4) -------
// Vic3-style: owners reinvest dividends into a pool; private investors
// autonomously queue profitable buildings, using a law-determined share of
// construction capacity, paid from the pool (never the treasury).
export function privateConstructionRules(nation) {
  switch (nation?.laws?.economy) {
    case 'laissez_faire': return { capacityShare: 0.75, contributionRate: 0.35,
      label: 'Laissez-faire: private investors get 75% of construction capacity' };
    case 'interventionism': return { capacityShare: 0.5, contributionRate: 0.25,
      label: 'Interventionism: private investors get 50% of construction capacity' };
    case 'cooperative_ownership': return { capacityShare: 0.5, contributionRate: 0.3,
      label: 'Cooperative ownership: co-ops get 50% of construction capacity' };
    case 'traditionalism': return { capacityShare: 0.25, contributionRate: 0.18,
      label: 'Traditionalism: aristocrats get 25% of construction capacity' };
    default: return { capacityShare: 0.4, contributionRate: 0.22,
      label: 'Private investors get 40% of construction capacity' };
  }
}
const PRIVATE_BUILDINGS = ['logging_camp', 'mine', 'textile_mill', 'steel_mill',
  'tool_workshop', 'furniture_factory', 'paper_mill', 'glassworks', 'winery',
  'oil_refinery', 'food_industry', 'luxury_workshop', 'railway', 'port',
  'plantation', 'chemical_works', 'cement_works', 'tannery', 'distillery',
  'electrical_works', 'vehicle_works', 'construction_sector', 'shipyard'];
const AGRI_BUILDINGS = new Set(['plantation', 'logging_camp', 'winery']);
// Score a candidate project the way an investor would: output goods in
// shortage (local price above base) pay; input gluts are cheap; existing
// profitable buildings signal a working cluster; resources and population
// (labour) matter. Returns {score, reason} — reason is shown to the player.
export function investorScore(state, nation, prov, buildingId) {
  const def = BUILDINGS[buildingId];
  if (!def) return { score: -Infinity, reason: '' };
  const market = state.markets?.[nation.marketId];
  const priceRatio = (gid) => {
    const g = market?.goods?.[gid] || state.market?.[gid];
    return g ? g.price / Math.max(1, g.basePrice) : 1;
  };
  let score = 0; const why = [];
  for (const [gid, qty] of Object.entries(def.outputs || {})) {
    const r = priceRatio(gid);
    score += qty * (r - 0.85) * 3;
    if (r > 1.25) why.push(`${gid.replaceAll('_', ' ')} sells ${Math.round((r - 1) * 100)}% above base price (shortage)`);
  }
  for (const [gid, qty] of Object.entries(def.inputs || {})) {
    score -= qty * Math.max(0, priceRatio(gid) - 1) * 1.6;
  }
  const existing = prov.buildings[buildingId];
  if (existing) {
    score += clamp(existing.profit || 0, -1, 2) * 0.8;
    if ((existing.profit || 0) > 0.3) why.push(`the existing ${def.name.toLowerCase()} is profitable`);
    score -= existing.level * 0.35; // avoid duplicating gluts
  }
  // Resource fit: mines/logging/plantations want matching province resources.
  const res = prov.resources || {};
  if (buildingId === 'mine') score += Math.min(1.2, ((res.iron || 0) + (res.coal || 0) + (res.copper || 0)) / 60);
  if (buildingId === 'logging_camp') score += Math.min(1, (res.timber || 0) / 50);
  if (buildingId === 'plantation') score += Math.min(1, ((res.cotton || 0) + (res.tobacco || 0) + (res.sugar || 0)) / 50);
  if (buildingId === 'oil_refinery') score += Math.min(1.2, (res.oil || 0) / 30);
  score += Math.min(0.8, prov.pop / 900); // labour pool
  if (prov.coastal || prov.port) score += 0.25; // market access
  if (!why.length) why.push('steady local demand and available labour');
  return { score, reason: `Why here: ${why.slice(0, 2).join('; ')}.` };
}
export function investorName(state, nation, prov, buildingId) {
  const capital = state.provinces[nation.capital]?.name || nation.name;
  if (nation.laws.economy === 'cooperative_ownership') return `Co-operatives of ${prov.name}`;
  if (AGRI_BUILDINGS.has(buildingId) || nation.laws.economy === 'traditionalism') {
    return `Aristocrats of ${prov.name}`;
  }
  return `Capitalists of ${capital}`;
}
// Monthly: each nation with a funded pool queues its best project.
export function tickPrivateConstruction(state) {
  for (const nation of Object.values(state.nations)) {
    if (!nation.alive) continue;
    nation.investmentPool ??= 0;
    const rules = privateConstructionRules(nation);
    if (rules.capacityShare <= 0) continue;
    const privQueued = nation.constructionQueue.filter((q) => q.private).length;
    if (privQueued >= 3) continue;
    let best = null;
    const myProvs = provincesOf(state, nation.id);
    const nationLevels = myProvs.reduce((sum, p) =>
      sum + Object.values(p.buildings).reduce((x, b) => x + b.level, 0), 0);
    const eraInflation = Math.max(0, (state.date?.y ?? 1836) - 1855) * 0.005;
    for (const prov of [...myProvs].sort((a, b) => b.pop - a.pop).slice(0, 14)) {
      for (const bid of PRIVATE_BUILDINGS) {
        const def = BUILDINGS[bid];
        if (def.tech && !nation.techs.includes(def.tech)) continue;
        if ((bid === 'port' || bid === 'shipyard') && !prov.coastal) continue;
        if (nation.constructionQueue.some((q) => q.province === prov.id && q.building === bid)) continue;
        const cost = Math.round(def.constructionCost * (1
          + (prov.buildings[bid]?.level || 0) * 0.24 + nationLevels / 340 + eraInflation));
        if (cost > nation.investmentPool) continue;
        const { score, reason } = investorScore(state, nation, prov, bid);
        const value = score - cost / 4000;
        if (!best || value > best.value) best = { prov, bid, cost, score, reason, value };
      }
    }
    if (!best || best.score < 0.15) continue;
    const investor = investorName(state, nation, best.prov, best.bid);
    const res = queueConstruction(state, nation.id, best.prov.id, best.bid,
      { private: true, investor, reason: best.reason });
    if (res.ok && state.player === nation.id) {
      addNotification(state, `${investor} are building a ${BUILDINGS[best.bid].name} in ${best.prov.name} (£${best.cost}k from the investment pool). ${best.reason}`, 'construction');
    }
  }
}
// Budget projection for rate sliders: what next week looks like if the
// player changes tax/tariff/spending, from last week's settled bases.
export function projectBudget(state, nationId, changes = {}) {
  const nation = state.nations[nationId];
  const b = nation?._budget;
  if (!nation || !b) return null;
  const taxRate = changes.taxRate ?? nation.taxRate;
  const tariffRate = changes.tariffRate ?? nation.tariffRate;
  const govSpending = changes.govSpending ?? nation.govSpending;
  const taxIncome = nation.taxRate > 0 ? b.taxIncome * taxRate / nation.taxRate : b.taxIncome;
  const tariffs = nation.tariffRate > 0 ? b.tariffs * tariffRate / nation.tariffRate : b.tariffs;
  const govCost = nation.govSpending > 0
    ? b.govCost * (0.55 + govSpending * 0.45) / (0.55 + nation.govSpending * 0.45)
    : b.govCost;
  const balance = b.balance + (taxIncome - b.taxIncome) + (tariffs - b.tariffs)
    - (govCost - b.govCost);
  return { taxIncome, tariffs, govCost, balance,
    deltaTax: taxIncome - b.taxIncome, deltaTariff: tariffs - b.tariffs,
    deltaGov: govCost - b.govCost, deltaBalance: balance - b.balance };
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
  initCompanyState(state, nation, companyId); // WS3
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
  // A subject's market follows its suzerain (marketLinkOf ranks suzerainty
  // above customsUnion), so a subject "joining" a third party's union
  // used to return ok:true while changing nothing (QA R2 Major 4).
  // Fail honestly: leaving the overlord's market requires independence.
  const overlord = [nation.suzerain, nation.overlord,
    ...(state.pacts || []).filter((p) => SUBJECT_PACT_TYPES.has(p.type) && p.b === nationId).map((p) => p.a)]
    .find((id) => id && id !== nationId && state.nations[id]?.alive);
  if (overlord && leaderId !== overlord) {
    return { ok: false, msg: `${nation.name} is a subject of ${state.nations[overlord].name} and trades in its market. It cannot join ${state.nations[leaderId].name}'s customs union until it wins independence.` };
  }
  nation.customsUnion = leaderId;
  ensureMarkets(state);
  const leader = marketLeaderOf(state, nationId);
  return { ok: true, msg: leader === leaderId
    ? `${nation.name} joins ${state.nations[leaderId].name}'s customs union market.`
    : `${nation.name} joins ${state.nations[leaderId].name}'s customs union, inside the ${state.nations[leader].name} market area.` };
}
export function leaveCustomsUnion(state, nationId) {
  const nation = state.nations[nationId];
  if (!nation) return { ok: false, msg: 'Unknown nation.' };
  nation.customsUnion = null;
  ensureMarkets(state);
  const leader = marketLeaderOf(state, nationId);
  return { ok: true, msg: leader === nationId
    ? `${nation.name} leaves its customs union and trades in its own market.`
    : `${nation.name} leaves its customs union but, as a subject, still trades in the ${state.nations[leader].name} market area.` };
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
  let bonus = (holders / partners.size) * 1.0;
  // Catch-up diffusion: a state far behind its neighbours/partners imports
  // mature technology faster (Meiji Japan, Menelik's Ethiopia, Romania).
  // Any partner holding the tech opens the channel - advisers, arms
  // purchases, students abroad - but the gap bonus only partly closes
  // the distance; the frontier still has to be researched.
  if (holders >= 1) {
    const gap = partnerTechs / partners.size - (nation.techs.length || 0);
    bonus += clamp(gap / 30, 0, 0.65);
  }
  return clamp(bonus, 0, 1.5);
}

// ---------------- Movements / parties / elections / admin ----------------
export function movementsOf(state, nationId) {
  return state.nations[nationId]?.movements || [];
}
export function partiesOf(state, nationId) {
  return state.nations[nationId]?.parties || [];
}
function settlePolitics(state, owners) {
  // WS3: movements/parties/companies/admin live in src/politics.js.
  settlePoliticsMonthly(state, owners, { charterCompany });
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
  const igSupport = totalClout > 0 ? support / totalClout * 22 : 0;
  // WS3 government platform + round 5: furious IGs fight/push harder than
  // their static law preference (politics.igLawPressure).
  return igSupport + partyLawSupport(state, nation, group, lawId)
    + igLawPressure(state, nation, group, lawId);
}

// ---------------- Player / AI actions ----------------
export function constructionCostFor(state, nationId, provinceId, buildingId) {
  const def = BUILDINGS[buildingId];
  const prov = state.provinces[provinceId];
  if (!def || !prov) return Infinity;
  const existingLevel = prov.buildings[buildingId]?.level || 0;
  const nationLevels = provincesOf(state, nationId)
    .reduce((sum, p) => sum + Object.values(p.buildings).reduce((x, b) => x + b.level, 0), 0);
  const eraInflation = Math.max(0, (state.date?.y ?? 1836) - 1855) * 0.005;
  return Math.round(def.constructionCost
    * (1 + existingLevel * 0.24 + nationLevels / 340 + eraInflation));
}
export function queueConstruction(state, nationId, provinceId, buildingId, opts = {}) {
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
  const cost = constructionCostFor(state, nationId, provinceId, buildingId);
  if (opts.private) {
    if ((nation.investmentPool || 0) < cost) {
      return { ok: false, msg: 'Investment pool too small for that project.' };
    }
    nation.investmentPool -= cost;
    nation.poolOutflow = cost;
    nation.privateInvestedYear = (nation.privateInvestedYear || 0) + cost;
    nation.privateInvestedTotal = (nation.privateInvestedTotal || 0) + cost;
    nation.constructionQueue.push({ province: provinceId, building: buildingId,
      progress: 0, cost, private: true, investor: opts.investor || 'Private investors',
      reason: opts.reason || '' });
    return { ok: true, msg: `${opts.investor || 'Private investors'} queue ${def.name} in ${prov.name} (£${cost}k from the investment pool).` };
  }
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
  if (item.private) nation.investmentPool = (nation.investmentPool || 0) + refund;
  else nation.treasury += refund;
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

// Round 5: subsidy toggle (nationwide per building type). Treasury pays
// the weekly shortfall of loss-making subsidized buildings in settleWeek
// (budget line `subsidies`); employment no longer sheds for losses.
// AI never sets subsidies, so observer balance is untouched.
export function setSubsidy(state, nationId, buildingId, on) {
  const nation = state.nations[nationId];
  if (!nation?.alive || !BUILDINGS[buildingId]) return { ok: false, msg: 'Unknown nation or building.' };
  nation.subsidies = nation.subsidies || {};
  if (on) nation.subsidies[buildingId] = true; else delete nation.subsidies[buildingId];
  return { ok: true, msg: on
    ? `Subsidizing ${BUILDINGS[buildingId].name}: the treasury covers weekly losses so jobs stay filled.`
    : `Subsidy ended for ${BUILDINGS[buildingId].name}.` };
}
export function demolishBuilding(state, provinceId, buildingId) {
  const prov = state.provinces[provinceId];
  const b = prov?.buildings?.[buildingId];
  if (!b || !b.level) return { ok: false, msg: 'Building not present.' };
  b.level -= 1;
  const name = BUILDINGS[buildingId]?.name || buildingId;
  if (b.level <= 0) { delete prov.buildings[buildingId]; return { ok: true, msg: `${name} in ${prov.name} demolished.` }; }
  return { ok: true, msg: `${name} in ${prov.name} reduced to level ${b.level}.` };
}
// Construction capacity (points/week) exactly as settleWeek allocates it,
// plus queue info for UI/map pins: province, weeks remaining estimate,
// government vs private, paused (no per-item pause mechanic: always false).
export function constructionCapacity(state, nationId) {
  const nation = state.nations[nationId];
  if (!nation) return 0;
  const eff = allEffects(state, nation);
  let capacity = 4 + (eff.construction || 0) * 10;
  for (const prov of provincesOf(state, nationId)) {
    const cs = prov.buildings.construction_sector;
    if (cs) capacity += 6 * cs.level * cs.employment;
  }
  return Math.max(1.5, capacity);
}
export function constructionQueueInfo(state, nationId) {
  const nation = state.nations[nationId];
  if (!nation) return [];
  const capacity = constructionCapacity(state, nationId);
  const queue = nation.constructionQueue || [];
  const privShare = privateConstructionRules(nation).capacityShare;
  const hasPriv = queue.some((q) => q.private);
  const hasGov = queue.some((q) => !q.private);
  const weights = queue.map((_, i) => 1 / (i + 1));
  const wPriv = queue.reduce((x, q, i) => x + (q.private ? weights[i] : 0), 0);
  const wGov = queue.reduce((x, q, i) => x + (!q.private ? weights[i] : 0), 0);
  return queue.map((q, i) => {
    const cap = !hasPriv || !hasGov ? capacity
      : capacity * (q.private ? privShare : 1 - privShare);
    const points = q._pointsPerWeek
      || cap * weights[i] / Math.max(1e-9, q.private ? wPriv : wGov);
    return {
      index: i, province: q.province, building: q.building,
      private: !!q.private, investor: q.investor || null, reason: q.reason || '',
      progress: q.progress, cost: q.cost,
      progressPct: q.cost > 0 ? clamp(q.progress / q.cost * 100, 0, 100) : 0,
      pointsPerWeek: points,
      weeksRemaining: points > 0 ? Math.max(0, (q.cost - q.progress) / points) : Infinity,
      paused: false,
    };
  });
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
    fleetBy[fleet.nation] = (fleetBy[fleet.nation] || 0) + (fleet.classes ? Object.entries(fleet.classes).reduce((sum, [cid, n]) => sum + n * (0.35 + (SHIP_CLASSES[cid]?.guns || 6) / 14), 0) : (fleet.ships || 1) * 0.7); // WS3
  }
  // GDP term saturates hard: raw GDP on this map overstates mega-population
  // economies (Qing/India/USA) relative to usable state power.
  const gdpScore = (g) => 38 * (1 - Math.exp(-Math.max(0, g || 0) / 20000));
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
    // Naval power counts, but a colonial/merchant fleet is not a
    // great-power army: fleet score is discounted and capped so the
    // Netherlands cannot rank top-4 on hulls alone (R5: NLD GP 10/10,
    // ranks 1-4; Britain's genuinely dominant navy still registers).
    let militaryScore = (milBy[nation.id] || 0)
      + Math.min(38, (fleetBy[nation.id] || 0) * 0.55);
    // Barracks/forts count a little even before military module runs.
    militaryScore += provs.reduce((sum, p) => sum + (p.buildings.barracks?.level || 0) * 0.25 + (p.fort || 0) * 0.15, 0);
    // Diminishing industry/military terms: province-count empires and
    // mega-population states do not swamp industrial great powers.
    // Saturating industry term: the 200th building level does not add
    // great-power weight like the 20th (province-count empires and the
    // USA's building mass otherwise swamp the ledger by mid-century).
    // R6 rebalance: prestige was ~40% of a GP score and drifts to a
    // formula target everyone reaches (Netherlands prestige 98 by
    // 1860), while sqrt(military) let fleet tonnage (Dutch colonial
    // navy) rival land armies. Prestige weight down, industry/GDP
    // (earned, marketed) up; military raw is split land/naval below.
    let totalScore = nation.prestige * 0.55 + 62 * (1 - Math.exp(-industryScore / 85))
      + Math.sqrt(Math.max(0, militaryScore)) * 6.0 + gdpScore((nation.gdp || 0) * (0.3 + 0.7 * (nation.industrialShare ?? 0.4)) * (1 - 0.55 * (nation.colonialShare || 0))) * 1.15;
    if (nation.suzerain) totalScore *= 0.45; // subjects are not concert powers (IND ranked #5 raw)
    // Modernization factor for every nation: rankings judge usable
    // power, and literacy is the century's proxy for a state that can
    // tax, conscript, engineer and borrow. This lifts literate France/
    // Britain/USA against populous but low-literacy empires (the QA
    // defect-4 distortion) and lets Japan climb as it modernizes.
    totalScore *= clamp(0.88 + (nation.literacy || 0) / 420, 0.88, 1.08);
    // Unrecognized traditional powers take a further discount until they
    // adopt modern statecraft (techs), however large they are.
    if ((nation.region === 'asia' || nation.region === 'africa')
      && nation.techs.length <= 2) totalScore *= 0.9;
    // Recognition: a traditional empire the concert does not treat as a
    // peer (Qing at ~50% literacy, however many techs it bought) does
    // not hold great-power rank on mass alone. Japan escapes by
    // genuinely reaching high literacy, as it did.
    if ((nation.region === 'asia' || nation.region === 'africa')
      && (nation.literacy || 0) < 55) totalScore *= 0.82;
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

// Formation continuity (QA R2 Major 3 / Minor 5): a successor state is
// the same polity under a new name, so one-shot decisions already taken,
// objectives already met, active modifiers, and per-nation event quotas
// (maxFires counts, cooldowns, once-events) carry across formation.
// Without this, WAL->ROM re-took secularize/ports/colonists/bank in
// June 1856 with stacking modifiers, and generic-event quotas reset.
// Modifiers merge by id (latest expiry wins) so nothing stacks twice.
export function carryFormationContinuity(state, fromIds, toId, nation) {
  const from = (fromIds || []).filter((id) => id && id !== toId && state.nations[id]);
  if (!nation || !from.length) return nation;
  const union = (key) => [...new Set([...(nation[key] || []),
    ...from.flatMap((id) => state.nations[id][key] || [])])];
  nation.decisionsTaken = union('decisionsTaken');
  nation.objectivesDone = union('objectivesDone');
  const mods = new Map();
  for (const m of [...from.flatMap((id) => state.nations[id].modifiers || []),
    ...(nation.modifiers || [])]) {
    if (!m || !m.id) continue;
    const prev = mods.get(m.id);
    if (!prev || (m.untilDay ?? Infinity) > (prev.untilDay ?? Infinity)) mods.set(m.id, m);
  }
  nation.modifiers = [...mods.values()];
  // Per-nation event bookkeeping is keyed `eventId:NATION`: fold every
  // predecessor's count/cooldown/once-record into the successor's key
  // (max, so a quota already spent stays spent).
  for (const [store, combine] of [['eventCounts', Math.max], ['eventCooldowns', Math.max]]) {
    if (!state[store]) continue;
    for (const [key, v] of Object.entries(state[store])) {
      const i = key.lastIndexOf(':');
      if (i < 0 || !from.includes(key.slice(i + 1))) continue;
      const nk = `${key.slice(0, i)}:${toId}`;
      state[store][nk] = combine(state[store][nk] || 0, v || 0);
    }
  }
  if (Array.isArray(state.firedEvents)) {
    for (const key of [...state.firedEvents]) {
      const i = String(key).lastIndexOf(':');
      if (i < 0 || !from.includes(String(key).slice(i + 1))) continue;
      const nk = `${String(key).slice(0, i)}:${toId}`;
      if (!state.firedEvents.includes(nk)) state.firedEvents.push(nk);
    }
  }
  return nation;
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
  // Debt consolidation at unification: predecessor war debts are
  // restructured onto the new state's credit rather than inherited as an
  // instant default spiral (observer QA: Italy proclaimed at -2832,
  // defaulted repeatedly, and lost its core to revolutions, not armies).
  nation.treasury = Math.max(-350,
    from.reduce((s, id) => s + state.nations[id].treasury, 0));
  nation.prestige = clamp(Math.max(...from.map((id) => state.nations[id].prestige)) + 6, 0, 150);
  nation.taxRate = primary.taxRate; nation.tariffRate = primary.tariffRate; nation.govSpending = primary.govSpending;
  nation.productivity = Math.max(...from.map((id) => state.nations[id].productivity || 1));
  nation.literacy = primary.literacy; nation.solAvg = primary.solAvg;
  nation.constructionQueue = from.flatMap((id) => state.nations[id].constructionQueue);
  nation.tradeRoutes = from.flatMap((id) => state.nations[id].tradeRoutes)
    .filter((r) => !from.includes(r.partner));
  // State continuity, not a clean slate: unification does not launder
  // infamy, war exhaustion or mobilization, and in-flight research,
  // law enactment and chartered companies carry over from the primary
  // predecessor (a Germany proclaimed mid-war is still at war).
  nation.infamy = Math.max(...from.map((id) => state.nations[id].infamy || 0));
  nation.warExhaustion = Math.max(...from.map((id) => state.nations[id].warExhaustion || 0));
  nation.mobilized = from.some((id) => state.nations[id].mobilized);
  nation.research = primary.research ? { ...primary.research } : null;
  nation.lawEnactment = primary.lawEnactment ? { ...primary.lawEnactment } : null;
  nation.companies = [...(primary.companies || [])];
  nation.companyState = { ...(primary.companyState || {}) };
  // Suzerainty is inherited, not abolished by unification: Romania formed
  // from two Ottoman tributaries remains an Ottoman tributary (tribute,
  // customs union and all) until independence is won by war, congress or
  // proclamation. Only a merger whose predecessors share no suzerain - or
  // whose suzerain is itself absorbed - starts independent.
  const suzerains = [...new Set(from.map((id) => state.nations[id].suzerain).filter(Boolean))];
  nation.suzerain = suzerains.length === 1 && !from.includes(suzerains[0])
    && state.nations[suzerains[0]]?.alive ? suzerains[0] : null;
  nation.customsUnion = nation.suzerain;
  carryFormationContinuity(state, from, toId, nation);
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
    for (const g of war.goals || []) {
      g.nation = remap(g.nation);
      if (g.target) g.target = remap(g.target);
      if (g.recipient) g.recipient = remap(g.recipient);
    }
    if (war.score) {
      const score = {};
      for (const [k, v] of Object.entries(war.score)) score[remap(k)] = (score[remap(k)] || 0) + v;
      war.score = score;
    }
  }
  // A war between two absorbed predecessors is now a civil matter inside
  // the successor, not a war of the successor against itself.
  if (Array.isArray(state.wars)) {
    state.wars = state.wars.filter((w) => !w.attackers.some((id) => w.defenders.includes(id)));
  }
  // Diplomatic continuity: truces, pacts and escalating plays signed by a
  // predecessor bind (and protect) the successor. Without this, a truce
  // France signed with Prussia did not stop France re-declaring on the
  // Germany proclaimed the next week, and alliance/guarantee pacts kept
  // pointing at dead predecessor tags.
  if (Array.isArray(state.truces)) {
    const byPair = new Map();
    for (const t of state.truces) {
      const a = remap(t.a), b = remap(t.b);
      if (a === b) continue;
      const key = [a, b].sort().join('|');
      const prev = byPair.get(key);
      if (!prev || (t.untilDay || 0) > (prev.untilDay || 0)) {
        byPair.set(key, { a, b, untilDay: t.untilDay });
      }
    }
    state.truces = [...byPair.values()];
  }
  if (Array.isArray(state.pacts)) {
    const seen = new Set();
    state.pacts = state.pacts.filter((p) => {
      p.a = remap(p.a); p.b = remap(p.b);
      if (p.a === p.b) return false;
      const key = `${p.type}|${[p.a, p.b].sort().join('|')}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  if (Array.isArray(state.plays)) {
    for (const play of state.plays) {
      play.initiator = remap(play.initiator);
      play.target = remap(play.target);
      if (play.primaryGoal) {
        play.primaryGoal.nation = remap(play.primaryGoal.nation);
        if (play.primaryGoal.target) play.primaryGoal.target = remap(play.primaryGoal.target);
      }
      if (play.backers) {
        const backers = {};
        for (const [id, b] of Object.entries(play.backers)) {
          if (b?.goal) {
            b.goal.nation = remap(b.goal.nation);
            if (b.goal.target) b.goal.target = remap(b.goal.target);
          }
          backers[remap(id)] = b;
        }
        play.backers = backers;
      }
      if (play.initiator === play.target && play.phase === 'escalation') {
        play.phase = 'cancelled';
        play.resolution = 'Principals united.';
      }
    }
  }
  for (const c of state.colonization || []) c.nation = remap(c.nation);
  for (const m of state.megaprojects || []) m.nation = remap(m.nation);
  // Subjects and customs-union members of a predecessor follow it into
  // the successor; other nations' trade routes re-point the same way.
  for (const other of Object.values(state.nations)) {
    if (other.id === toId) continue;
    if (other.suzerain && from.includes(other.suzerain)) other.suzerain = toId;
    if (other.customsUnion && from.includes(other.customsUnion)) other.customsUnion = toId;
    for (const r of other.tradeRoutes || []) if (from.includes(r.partner)) r.partner = toId;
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
  ensureMarkets(state);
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
  // Secession successor inherits the parent's spent decisions/quotas too
  // (the parent keeps its own copies; neither can double-dip).
  carryFormationContinuity(state, from, toId, nation);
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
  ensureMarkets(state);
  refreshNationCache(state, nation);
  refreshNationCache(state, primary);
  addNotification(state, `${def.name} has been proclaimed!`, 'formation');
  state.eventLog.push({ day: state.day, date: dateString(state), title: `${def.name} formed`, text: `${def.name} broke away from ${from.map((id) => NATIONS[id]?.name || id).join(', ')}.`, nation: toId });
  return { ok: true, msg: `${def.name} formed.`, nationId: toId };
}

// ---------------- Save / load ----------------
export function serialize(state) {
  // _econ is a derived last-settlement snapshot (rebuilt next settleWeek);
  // keep it out of saves so IO cards do not bloat localStorage.
  return JSON.stringify(state, (k, v) => {
    if (k === '_econ' || k === '_profitHistory') return undefined;
    // Defaults deserialize re-injects; strip so save/load round-trips byte-equal.
    if (k === 'grievance' && v === 0) return undefined;
    if (k === 'pendingRevolutions' && Array.isArray(v) && !v.length) return undefined;
    return v;
  });
}

export function deserialize(json) {
  const state = typeof json === 'string' ? JSON.parse(json) : json;
  if (!state || ![1, 2].includes(state.version) || !state.nations || !state.provinces) {
    throw new Error('Invalid Victoria-Ian save.');
  }
  // v1 -> v2 migration: v1 saves have only the global state.market;
  // ensureMarkets below seeds per-market prices from it. New goods added
  // since the save get base-price entries the same way.
  state.version = 2;
  state.markets = state.markets || {};
  state.armies = state.armies || {};
  state.fleets = state.fleets || {};
  // WS3: legacy fleets {ships, strength} gain a ship-class composition.
  for (const fleet of Object.values(state.fleets)) {
    if (!fleet.classes || !Object.keys(fleet.classes).length) {
      fleet.classes = defaultFleetComposition(fleet.ships || 1, state.nations[fleet.nation]?.techs || []);
    }
    fleet.ships = Object.values(fleet.classes).reduce((a, n) => a + n, 0) || fleet.ships || 0;
    fleet.strength = fleet.strength ?? 100;
    fleet.blockading = fleet.blockading ?? null;
    fleet.buildQueue = fleet.buildQueue || [];
  }
  state.pendingRevolutions = state.pendingRevolutions || [];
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
    ensurePoliticsState(state, nation); // WS3 legacy movements/parties/companies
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
    // State layer fields (pre-wave-B saves): assume established rule.
    prov.incorporation = prov.incorporation ?? 0.85;
    prov._ownerSeen = prov._ownerSeen ?? prov.owner;
    prov._valueAdded = prov._valueAdded || 0;
    for (const prof of PROFESSIONS) prov.professions[prof] = prov.professions[prof] || 0;
  }
  state.week = state.week || Math.floor((state.day || 0) / 7);
  state.market = state.market || {};
  for (const [gid, g] of Object.entries(GOODS)) {
    if (!state.market[gid]) state.market[gid] = { price: g.basePrice, supply: 0, demand: 0, basePrice: g.basePrice };
  }
  ensureMarkets(state);
  return state;
}
