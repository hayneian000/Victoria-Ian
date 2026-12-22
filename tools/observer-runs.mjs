#!/usr/bin/env node
// Observer dry runs: AI-only seeded simulations 1836-1900, historical-outcome tracking.
// Usage: node tools/observer-runs.mjs [seed ...]   (default seeds 1..10)
// Prints one JSON object per run + aggregate summary. Deterministic per seed.
import { createGame, rankings } from '../src/sim.js';
import { initArmies } from '../src/military.js';
import { initDiplomacy } from '../src/diplomacy.js';
import { tickDay } from '../src/engine.js';

const seeds = process.argv.slice(2).map(Number).filter((n) => Number.isFinite(n));
const SEEDS = seeds.length ? seeds : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

function provsOf(state, nation) {
  return Object.values(state.provinces).filter((p) => p.owner === nation);
}
function alive(state, id) {
  const n = state.nations[id];
  return !!(n && n.alive !== false && provsOf(state, id).length > 0);
}

function run(seed) {
  const t0 = Date.now();
  const state = createGame(null, seed);
  initArmies(state);
  initDiplomacy(state);
  const ottBalkans1836 = Object.values(state.provinces)
    .filter((p) => p.owner === 'OTT' && (p.region === 'balkans' || p.region === 'europe')).length;
  const africaTotal = Object.values(state.provinces).filter((p) => p.region === 'africa').length;
  const formed = {}; // nationId -> year first alive with provinces
  const everAlive = new Set();
  let warsSeen = new Set();
  let civilWarYear = null, taipingYear = null, suezYear = null;
  let romaniaIndependentYear = null;
  // R5: daily war tracking (startDay is days since 1836-01-01). The legacy
  // `wars` count below stays Jan-1-sampled for R1/R2 comparability;
  // warsTracked/maxWarYears are the true daily-tracked figures.
  const warTrack = new Map(); // id -> {startDay,lastDay,attackers,defenders}
  const startPop = Object.values(state.provinces).reduce((a, p) => a + p.pop, 0);
  let qingLondonEver = false, qingLondonYear = null;

  while (state.date.y < 1901) {
    tickDay(state);
    if (!qingLondonEver && state.provinces.london &&
        (state.provinces.london.controller === 'QIN' || state.provinces.london.owner === 'QIN')) {
      qingLondonEver = true; qingLondonYear = state.date.y;
    }
    for (const w of state.wars) {
      const t = warTrack.get(w.id);
      if (t) { t.lastDay = state.day; t.attackers = [...w.attackers]; t.defenders = [...w.defenders]; }
      else warTrack.set(w.id, {
        startDay: Number.isFinite(w.startDay) ? w.startDay : state.day,
        lastDay: state.day, attackers: [...w.attackers], defenders: [...w.defenders],
      });
    }
    if (state.date.m === 1 && state.date.d === 1) {
      for (const id of ['GER', 'ITA', 'ROM', 'BUL', 'CSA', 'TPG', 'MAH']) {
        if (!formed[id] && alive(state, id)) formed[id] = state.date.y;
        if (alive(state, id)) everAlive.add(id);
      }
      if (!civilWarYear && (formed.CSA || state.wars.some((w) =>
        [...w.attackers, ...w.defenders].includes('CSA')))) civilWarYear = state.date.y;
      if (!taipingYear && formed.TPG) taipingYear = formed.TPG;
      if (!suezYear && state.suezOpen) suezYear = state.date.y;
      if (!romaniaIndependentYear && alive(state, 'ROM') && !state.nations.ROM.suzerain)
        romaniaIndependentYear = state.date.y;
      for (const w of state.wars) warsSeen.add(w.id);
    }
  }
  const ranks = rankings(state);
  const rankOf = (id) => { const i = ranks.findIndex((r) => r.id === id || r.nation === id); return i < 0 ? null : i + 1; };
  const ottBalkans1900 = Object.values(state.provinces)
    .filter((p) => p.owner === 'OTT' && (p.region === 'balkans' || p.region === 'europe')).length;
  const africaUNC = Object.values(state.provinces)
    .filter((p) => p.region === 'africa' && p.owner === 'UNC').length;
  const bra = state.nations.BRA;
  const braProvs = provsOf(state, 'BRA');
  const braSlaveShare = braProvs.length
    ? braProvs.reduce((a, p) => a + (p.professions.slaves || 0), 0) /
      Math.max(1, braProvs.reduce((a, p) => a + p.pop, 0)) : 0;
  const provCounts = Object.keys(state.nations).map((id) => [id, provsOf(state, id).length]);
  const maxNation = Math.max(...provCounts.map(([, n]) => n));
  const maxNationId = provCounts.find(([, n]) => n === maxNation)?.[0] || null;
  const gdpOf = (id) => Math.round(state.nations[id]?.gdp || 0);
  const worldGDP = Math.round(Object.values(state.nations)
    .filter((n) => n.alive !== false).reduce((a, n) => a + (Number.isFinite(n.gdp) ? n.gdp : 0), 0));
  const yearOfDay = (d) => 1836 + Math.floor(d / 365.2425);
  const warList = [...warTrack.values()].map((t) => ({
    attackers: t.attackers, defenders: t.defenders,
    startYear: yearOfDay(t.startDay),
    durationYears: Math.round(((t.lastDay - t.startDay) / 365.2425) * 10) / 10,
    active1900: t.lastDay >= state.day - 1,
  })).sort((a, b) => b.durationYears - a.durationYears);
  let nanNationFields = 0;
  for (const n of Object.values(state.nations))
    if (!Number.isFinite(n.gdp) || !Number.isFinite(n.treasury)) nanNationFields++;
  const endPop = Object.values(state.provinces).reduce((a, p) => a + p.pop, 0);
  let nan = 0;
  for (const p of Object.values(state.provinces)) if (!Number.isFinite(p.pop) || p.pop < 0) nan++;
  for (const g of Object.values(state.market)) if (!Number.isFinite(g.price)) nan++;

  return {
    seed, seconds: Math.round((Date.now() - t0) / 100) / 10,
    germany: formed.GER || null, italy: formed.ITA || null, romania: formed.ROM || null,
    romaniaIndependent: alive(state, 'ROM') && !state.nations.ROM.suzerain,
    bulgaria: formed.BUL || null,
    ottomanEurope1836: ottBalkans1836, ottomanEurope1900: ottBalkans1900,
    ottomanAlive: alive(state, 'OTT'),
    civilWar: civilWarYear, csaAlive1900: alive(state, 'CSA'),
    usaPacific: state.provinces.san_francisco?.owner === 'USA',
    texasAnnexed: state.provinces.austin?.owner === 'USA',
    taiping: taipingYear, qingAlive: alive(state, 'QIN'),
    japanRank: rankOf('JPN'), japanGP: (rankOf('JPN') || 99) <= 8,
    suez: suezYear,
    africaColonizedPct: africaTotal ? Math.round(100 * (1 - africaUNC / africaTotal)) : null,
    ethiopiaAlive: alive(state, 'ETH'),
    brazilAbolition: braSlaveShare < 0.02,
    immigrationTotalK: Math.round(state.migrationStats?.totalMoved || 0),
    immigrationUSA_K: Math.round(state.migrationStats?.byDestination?.USA || 0),
    austriaGP: (rankOf('AUS') || 99) <= 8, russiaGP: (rankOf('RUS') || 99) <= 8,
    franceGP: (rankOf('FRA') || 99) <= 8, britainGP: (rankOf('GBR') || 99) <= 8,
    usaRank: rankOf('USA'), romaniaProvs: provsOf(state, 'ROM').length,
    germanyProvs: provsOf(state, 'GER').length, italyProvs: provsOf(state, 'ITA').length,
    wars: warsSeen.size, warsActive1900: state.wars.length,
    maxNationProvs: maxNation, totalProvs: Object.keys(state.provinces).length,
    worldPopStartM: Math.round(startPop / 1000), worldPopEndM: Math.round(endPop / 1000),
    aiErrors: state.aiErrorCount || 0, nanViolations: nan,
    pendingEvent: !!state.pendingEvent,
    // --- R5 additions (additive; legacy fields above unchanged) ---
    romaniaIndependentYear,
    civilWarWinner: !civilWarYear ? null : (alive(state, 'CSA') ? 'csa_survives' : 'union'),
    csaProvs1900: provsOf(state, 'CSA').length,
    germanyRank: rankOf('GER'), germanyGP: (rankOf('GER') || 99) <= 8,
    italyRank: rankOf('ITA'), italyGP: (rankOf('ITA') || 99) <= 8,
    austriaRank: rankOf('AUS'), russiaRank: rankOf('RUS'),
    franceRank: rankOf('FRA'), britainRank: rankOf('GBR'),
    romaniaRank: rankOf('ROM'), ottomanRank: rankOf('OTT'),
    qingRank: rankOf('QIN'), qingGP: (rankOf('QIN') || 99) <= 8,
    qingGDP: gdpOf('QIN'), qingProvs: provsOf(state, 'QIN').length,
    qingLiteracy: Math.round(state.nations.QIN?.literacy || 0),
    qingTechs: state.nations.QIN?.techs?.length ?? null,
    netherlandsRank: rankOf('NLD'), netherlandsGP: (rankOf('NLD') || 99) <= 8,
    netherlandsGDP: gdpOf('NLD'), netherlandsProvs: provsOf(state, 'NLD').length,
    netherlandsLiteracy: Math.round(state.nations.NLD?.literacy || 0),
    germanyGDP: gdpOf('GER'), italyGDP: gdpOf('ITA'), britainGDP: gdpOf('GBR'),
    franceGDP: gdpOf('FRA'), russiaGDP: gdpOf('RUS'), usaGDP: gdpOf('USA'),
    japanGDP: gdpOf('JPN'), austriaGDP: gdpOf('AUS'), romaniaGDP: gdpOf('ROM'),
    gpTop8: ranks.slice(0, 8).map((r) => r.id),
    topRanks: ranks.slice(0, 12).map((r) => `${r.rank}:${r.id}`),
    bulgariaProvs1900: provsOf(state, 'BUL').length,
    ethiopiaProvs1900: provsOf(state, 'ETH').length,
    usaProvs1900: provsOf(state, 'USA').length,
    maxNationId,
    worldGDP1900: worldGDP,
    daysSimulated: state.day,
    msPerDay: Math.round(((Date.now() - t0) / Math.max(1, state.day)) * 100) / 100,
    warsTracked: warList.length,
    maxWarDurationYears: warList[0]?.durationYears ?? 0,
    longestWar: warList[0] || null,
    warsActive1900Detail: warList.filter((w) => w.active1900),
    eternalWars: warList.filter((w) => w.active1900 && w.durationYears >= 10),
    nanNationFields,
    qingLondonEver, qingLondonYear,
    londonOwner1900: state.provinces.london?.owner ?? null,
    londonController1900: state.provinces.london?.controller ?? null,
    qingEuropeProvs1900: Object.values(state.provinces)
      .filter((p) => p.owner === 'QIN' && (p.region === 'europe' || p.region === 'balkans')).length,
  };
}

const results = [];
for (const s of SEEDS) {
  const r = run(s);
  results.push(r);
  console.log(JSON.stringify(r));
}
const pct = (fn) => Math.round(100 * results.filter(fn).length / results.length);
console.log(JSON.stringify({
  aggregate: {
    runs: results.length,
    germanyPct: pct((r) => r.germany), italyPct: pct((r) => r.italy),
    romaniaPct: pct((r) => r.romania), romaniaIndependentPct: pct((r) => r.romaniaIndependent),
    ottomanEuropeMajorityLostPct: pct((r) => r.ottomanEurope1900 < r.ottomanEurope1836 / 2),
    civilWarPct: pct((r) => r.civilWar), unionWinsPct: pct((r) => r.civilWar && !r.csaAlive1900),
    usaPacificPct: pct((r) => r.usaPacific), texasPct: pct((r) => r.texasAnnexed),
    taipingPct: pct((r) => r.taiping), qingSurvivesPct: pct((r) => r.qingAlive),
    japanGPPct: pct((r) => r.japanGP), suezPct: pct((r) => r.suez),
    ethiopiaPct: pct((r) => r.ethiopiaAlive), brazilAbolitionPct: pct((r) => r.brazilAbolition),
    austriaGPPct: pct((r) => r.austriaGP), russiaGPPct: pct((r) => r.russiaGP),
    franceGPPct: pct((r) => r.franceGP), britainGPPct: pct((r) => r.britainGP),
    avgAfricaColonizedPct: Math.round(results.reduce((a, r) => a + (r.africaColonizedPct || 0), 0) / results.length),
    avgImmigrationUSAK: Math.round(results.reduce((a, r) => a + r.immigrationUSA_K, 0) / results.length),
    germanyGPPct: pct((r) => r.germanyGP), italyGPPct: pct((r) => r.italyGP),
    qingGPPct: pct((r) => r.qingGP), netherlandsGPPct: pct((r) => r.netherlandsGP),
    bulgariaPct: pct((r) => r.bulgaria),
    germanySurvives10Pct: pct((r) => r.germanyProvs >= 10),
    italySurvives8Pct: pct((r) => r.italyProvs >= 8),
  },
}));
