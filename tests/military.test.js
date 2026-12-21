// Military + AI tests. Construct state via sim.createGame; skip gracefully
// if data/sim modules are not present yet (parallel workstreams).
import { test } from 'node:test';
import assert from 'node:assert/strict';

let sim, mil, ai, data, loadError = null;
try {
  data = await import('../src/data.js');
  sim = await import('../src/sim.js');
  mil = await import('../src/military.js');
  ai = await import('../src/ai.js');
} catch (err) {
  loadError = err;
}
const skip = loadError ? `data/sim not ready: ${loadError.message}` : false;

function freshGame(player = 'WAL', seed = 1836) {
  const state = sim.createGame(player, seed);
  if (!Object.keys(state.armies || {}).length) mil.initArmies(state);
  return state;
}
function findProvince(state, re) {
  return Object.values(state.provinces).find(p => re.test(p.id) || re.test(p.name));
}
function advanceDays(state, days, withAi = false) {
  const DIM = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  for (let i = 0; i < days; i++) {
    state.day += 1;
    let { y, m, d } = state.date; d += 1;
    const dim = DIM[m - 1] + (m === 2 && ((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0) ? 1 : 0);
    if (d > dim) { d = 1; m += 1; }
    if (m > 12) { m = 1; y += 1; }
    state.date = { y, m, d };
    mil.tickMilitary(state);
    if (withAi && state.day % 7 === 0) {
      if (typeof sim.settleWeek === 'function') sim.settleWeek(state);
      ai.aiTick(state);
    }
    if (withAi && state.date.d === 1 && typeof sim.settleMonth === 'function') sim.settleMonth(state);
  }
}

test('initArmies: majors get real stacks, WAL/MOL small, generals + fleets assigned', { skip }, () => {
  const state = freshGame('WAL');
  const brigades = id => mil.armiesOf(state, id).reduce((s, a) => s + a.brigades.length, 0);
  for (const major of ['FRA', 'PRU', 'AUS', 'RUS', 'OTT', 'GBR'])
    if (state.nations[major]) assert.ok(brigades(major) >= 5, `${major} has ${brigades(major)} brigades`);
  assert.ok(brigades('WAL') >= 2 && brigades('WAL') <= 4, `WAL ${brigades('WAL')}`);
  assert.ok(brigades('MOL') >= 2 && brigades('MOL') <= 4, `MOL ${brigades('MOL')}`);
  const withGeneral = Object.values(state.armies).filter(a => a.general).length;
  assert.ok(withGeneral >= 5, `${withGeneral} stacks led by generals`);
  assert.ok(Object.keys(state.fleets).length >= 3, 'naval powers have fleets');
  assert.ok(mil.militaryScore(state, 'AUS') > mil.militaryScore(state, 'WAL'));
});

test('pathfinding bucharest->brasov crosses the Carpathians; neutral borders block', { skip }, () => {
  const state = freshGame('WAL');
  const bucharest = findProvince(state, /bucharest/i);
  const brasov = findProvince(state, /brasov/i);
  assert.ok(bucharest && brasov, 'bucharest and brasov exist');
  const army = mil.armiesOf(state, 'WAL')[0];
  army.province = bucharest.id; army.move = null;
  // Peacetime: Austria is neutral, the border blocks.
  const blocked = mil.orderMove(state, army.id, brasov.id);
  assert.equal(blocked.ok, false, `neutral border blocks: ${blocked.msg}`);
  // At war, the route exists and crosses mountain terrain.
  const war = mil.declareWar(state, 'WAL', brasov.owner, { nation: 'WAL', type: 'annex_state', target: brasov.owner, state: brasov.state });
  assert.ok(war.ok, war.msg);
  const res = mil.orderMove(state, army.id, brasov.id);
  assert.ok(res.ok, res.msg);
  assert.ok(res.path.length >= 1 && res.path[res.path.length - 1] === brasov.id);
  const crossesMountains = res.path.some(id => /mountain/.test(state.provinces[id].terrain) || mil.isPass(state.provinces[id]));
  assert.ok(crossesMountains, `path ${res.path.join('->')} crosses mountains`);
});

test('recruitBrigade draws soldier pops and treasury', { skip }, () => {
  const state = freshGame('WAL');
  const capital = state.provinces[state.nations.WAL.capital];
  state.nations.WAL.treasury = 5000;
  const before = {
    treasury: state.nations.WAL.treasury,
    soldiers: capital.professions.soldiers,
    pop: capital.pop,
    brigades: mil.brigadeCount(state, 'WAL'),
  };
  const res = mil.recruitBrigade(state, 'WAL', capital.id, 'infantry');
  assert.ok(res.ok, res.msg);
  assert.ok(state.nations.WAL.treasury < before.treasury, 'treasury spent');
  assert.ok(capital.professions.soldiers < before.soldiers, 'soldier pops drawn');
  assert.ok(capital.pop < before.pop, 'province pop drawn');
  assert.equal(mil.brigadeCount(state, 'WAL'), before.brigades + 1);
  const brigade = state.armies[res.armyId].brigades.at(-1);
  assert.ok(brigade.readyDay > state.day, 'training time set');
});

test('split/merge/assignGeneral round-trip', { skip }, () => {
  const state = freshGame('AUS');
  const army = mil.armiesOf(state, 'AUS').sort((a, b) => b.brigades.length - a.brigades.length)[0];
  assert.ok(army.brigades.length >= 2);
  const total = army.brigades.length;
  const newId = mil.splitArmy(state, army.id, [0]);
  assert.ok(newId && newId !== army.id && state.armies[newId].brigades.length === 1);
  const gens = mil.availableGenerals(state, 'AUS');
  if (gens.length) {
    const res = mil.assignGeneral(state, newId, gens[0].id);
    assert.ok(res.ok, res.msg);
    assert.equal(state.armies[newId].general, gens[0].id);
  }
  const merged = mil.mergeArmies(state, army.id, newId);
  assert.ok(merged.ok, merged.msg);
  assert.equal(state.armies[army.id].brigades.length, total);
});

test('battle resolution: casualties and a retreat/winner within 90 days', { skip }, () => {
  const state = freshGame('WAL');
  const bucharest = findProvince(state, /bucharest/i);
  mil.declareWar(state, 'AUS', 'WAL', { nation: 'AUS', type: 'humiliate', target: 'WAL' });
  // Concentrate both sides at Bucharest.
  for (const a of mil.armiesOf(state, 'WAL')) { a.province = bucharest.id; a.move = null; }
  const aus = mil.armiesOf(state, 'AUS').slice(0, 2);
  for (const a of aus) { a.province = bucharest.id; a.move = null; a.enteredDay = state.day + 1; }
  const strengthBefore = [...mil.armiesOf(state, 'WAL'), ...aus]
    .reduce((s, a) => s + mil.armyStrength(a), 0);
  let sawBattle = false, battleEnded = false;
  for (let day = 0; day < 90; day++) {
    advanceDays(state, 1);
    if (Object.keys(state.battles).length) sawBattle = true;
    if (sawBattle && !Object.keys(state.battles).length) { battleEnded = true; break; }
  }
  assert.ok(sawBattle, 'battle formed');
  assert.ok(battleEnded, 'battle resolved (retreat or destruction) within 90 days');
  const strengthAfter = Object.values(state.armies)
    .filter(a => a.nation === 'WAL' || aus.some(x => x.id === a.id))
    .reduce((s, a) => s + mil.armyStrength(a), 0);
  assert.ok(strengthAfter < strengthBefore, `casualties taken (${strengthBefore} -> ${strengthAfter})`);
  const war = mil.warBetween(state, 'AUS', 'WAL');
  assert.ok(war && war.battles.length >= 1, 'battle recorded for warscore');
});

test('occupation flips controller when unopposed', { skip }, () => {
  const state = freshGame('WAL');
  const giurgiu = findProvince(state, /giurgiu/i) || Object.values(state.provinces).find(p => p.owner === 'WAL');
  mil.declareWar(state, 'OTT', 'WAL', { nation: 'OTT', type: 'annex_state', target: 'WAL', state: giurgiu.state });
  // Clear WAL armies out, park an Ottoman stack in the province.
  for (const a of mil.armiesOf(state, 'WAL')) { a.province = state.nations.WAL.capital; a.move = null; }
  const ott = mil.armiesOf(state, 'OTT')[0];
  ott.province = giurgiu.id; ott.move = null;
  if (giurgiu.id === state.nations.WAL.capital) ott.province = giurgiu.id;
  advanceDays(state, 150);
  assert.equal(state.provinces[giurgiu.id].controller, 'OTT',
    `controller flipped (occupation=${state.provinces[giurgiu.id].occupation})`);
});

test('mobilize adds reserves, demobilize removes them and returns pops', { skip }, () => {
  const state = freshGame('FRA');
  const before = mil.brigadeCount(state, 'FRA');
  const res = mil.mobilize(state, 'FRA');
  assert.ok(res.ok && res.brigades >= 2, res.msg);
  assert.equal(state.nations.FRA.mobilized, true);
  assert.equal(mil.brigadeCount(state, 'FRA'), before + res.brigades);
  const reserves = mil.armiesOf(state, 'FRA').flatMap(a => a.brigades).filter(b => b.reserve);
  assert.equal(reserves.length, res.brigades);
  const demob = mil.demobilize(state, 'FRA');
  assert.ok(demob.ok);
  assert.equal(state.nations.FRA.mobilized, false);
  assert.equal(mil.brigadeCount(state, 'FRA'), before);
});

test('declareWar suzerain rules + makePeace annex transfers the state', { skip }, () => {
  const state = freshGame('RUS');
  // Attacking WAL brings in the Ottoman suzerain.
  const res = mil.declareWar(state, 'RUS', 'WAL', { nation: 'RUS', type: 'annex_state', target: 'WAL', state: 'Wallachia' });
  assert.ok(res.ok, res.msg);
  const war = state.wars.find(w => w.id === res.warId);
  assert.ok(war.defenders.includes('OTT'), `OTT defends WAL: ${war.defenders}`);
  assert.ok(mil.atWar(state, 'RUS', 'OTT'));
  // Drive warscore up and enforce the annexation.
  war.battleScore = 60;
  const offer = mil.peaceOffer(state, war.id, 'RUS');
  assert.ok(offer.score > 0 && offer.acceptable, JSON.stringify(offer));
  const peace = mil.makePeace(state, war.id, { terms: offer.terms });
  assert.ok(peace.ok, peace.msg);
  const wallachia = Object.values(state.provinces).filter(p => p.state === 'Wallachia');
  assert.ok(wallachia.length && wallachia.every(p => p.owner === 'RUS'),
    'Wallachia state transferred to Russia');
  assert.ok(!mil.atWar(state, 'RUS', 'WAL'), 'war ended');
  assert.ok(mil.truceBetween(state, 'RUS', 'WAL'), 'truce recorded');
  const redeclare = mil.declareWar(state, 'RUS', 'WAL', { nation: 'RUS', type: 'humiliate', target: 'WAL' });
  assert.equal(redeclare.ok, false, 'truce blocks immediate re-declaration');
});

test('WAL declaring on OTT: big infamy, defensive allies if relations allow', { skip }, () => {
  const state = freshGame('WAL');
  state.relations['RUS|OTT'] = 120; // engineered defensive ally
  const res = mil.declareWar(state, 'WAL', 'OTT', { nation: 'WAL', type: 'humiliate', target: 'OTT' });
  assert.ok(res.ok, res.msg);
  assert.ok(state.nations.WAL.infamy >= 12, `infamy ${state.nations.WAL.infamy}`);
  const war = state.wars.find(w => w.id === res.warId);
  assert.ok(war.defenders.includes('RUS'), `RUS rallies to the Porte: ${war.defenders}`);
});

test('blockade: fleet blockades enemy port, warscore ticks', { skip }, () => {
  const state = freshGame('GBR');
  const fleet = Object.values(state.fleets).find(f => f.nation === 'GBR');
  assert.ok(fleet, 'GBR has a fleet');
  const port = Object.values(state.provinces).find(p => p.owner === 'FRA' && (p.port || p.coastal));
  assert.ok(port, 'French port exists');
  mil.declareWar(state, 'GBR', 'FRA', { nation: 'GBR', type: 'humiliate', target: 'FRA' });
  const res = mil.orderBlockade(state, fleet.id, port.id);
  assert.ok(res.ok, res.msg);
  advanceDays(state, 30);
  assert.equal(state.provinces[port.id].blockaded, true);
  const war = mil.warBetween(state, 'GBR', 'FRA');
  assert.ok((war.blockadeScore || 0) > 0, `blockadeScore ${war.blockadeScore}`);
});

test('AI soak: observer mode 5 years, no crash, invariants hold', { skip }, () => {
  const state = sim.createGame(null, 777); // observer: AI controls all nations
  mil.initArmies(state);
  advanceDays(state, 5 * 365, true);
  assert.equal(state.aiErrorCount || 0, 0, `AI errors: ${state.lastAiError || ''}`);
  for (const n of Object.values(state.nations)) {
    assert.ok(Number.isFinite(n.treasury), `${n.id} treasury finite`);
    assert.ok(Number.isFinite(n.prestige), `${n.id} prestige finite`);
    assert.ok((n.infamy || 0) >= 0 && (n.infamy || 0) <= 100, `${n.id} infamy bounded`);
    assert.ok((n.warExhaustion || 0) >= 0 && (n.warExhaustion || 0) <= 1, `${n.id} WE bounded`);
  }
  for (const p of Object.values(state.provinces)) {
    assert.ok(p.pop > 0, `${p.id} pop > 0`);
    assert.ok(Number.isFinite(p.pop), `${p.id} pop finite`);
  }
  for (const [gid, m] of Object.entries(state.market))
    assert.ok(Number.isFinite(m.price) && m.price > 0, `${gid} price sane`);
  // WAL/MOL not instantly annexed in the opening years.
  assert.ok(Object.values(state.provinces).some(p => p.owner === 'WAL'), 'WAL survives opening');
  assert.ok(Object.values(state.provinces).some(p => p.owner === 'MOL'), 'MOL survives opening');
});

test('sea links: intercontinental path exists and blockade interdicts it', { skip }, () => {
  const links = data.SEA_LINKS || [];
  if (!links.length) return; // world map not landed yet
  const state = freshGame('GBR');
  const pair = links.map(l => Array.isArray(l) ? l : [l.from || l.a, l.to || l.b])
    .find(([a, b]) => state.provinces[a] && state.provinces[b] &&
      state.provinces[a].owner !== state.provinces[b].owner);
  assert.ok(pair, 'a cross-border sea link exists');
  const [from, to] = pair;
  assert.ok(mil.isSeaEdge(from, to));
  const ownerA = state.provinces[from].owner, ownerB = state.provinces[to].owner;
  mil.declareWar(state, ownerA, ownerB, { nation: ownerA, type: 'humiliate', target: ownerB });
  const army = mil.armiesOf(state, ownerA)[0];
  army.province = from; army.move = null;
  const res = mil.orderMove(state, army.id, to);
  assert.ok(res.ok, res.msg);
  assert.ok(res.path.includes(to));
  // Enemy fleet blockading the destination closes the sea leg.
  army.move = null;
  const fleetId = 'testfleet';
  state.fleets[fleetId] = { id: fleetId, nation: ownerB, province: to, ships: 10, strength: 100, blockading: to };
  const blocked = mil.orderMove(state, army.id, to);
  assert.equal(blocked.ok, false, blocked.msg);
  assert.match(blocked.msg, /interdict/i);
});

test('formed/rebel nation with land but no army raises militia', { skip }, () => {
  const state = freshGame('WAL');
  // Simulate CSA/TPG-style formation: BUL appears owning Sofia, no armies.
  const sofia = findProvince(state, /sofia/i);
  assert.ok(sofia);
  state.nations.BUL = {
    id: 'BUL', name: 'Bulgaria', color: '#2a8a5a', capital: sofia.id, treasury: 400,
    prestige: 20, infamy: 0, warExhaustion: 0, taxRate: 0.24, tariffRate: 0.1,
    govSpending: 0.5, techs: [], research: null, laws: {}, lawEnactment: null,
    igs: {}, constructionQueue: [], tradeRoutes: [], mobilized: false,
    modifiers: [], objectivesDone: [], decisionsTaken: [], alive: true,
  };
  sofia.owner = 'BUL'; sofia.controller = 'BUL';
  assert.equal(mil.armiesOf(state, 'BUL').length, 0);
  advanceDays(state, 31);
  assert.ok(mil.armiesOf(state, 'BUL').length >= 1, 'militia raised');
  assert.ok(mil.brigadeCount(state, 'BUL') >= 2);
});

test('tropical disease attrition melts unprepared expeditions', { skip }, () => {
  const state = freshGame('GBR');
  const prov = Object.values(state.provinces).find(p => p.owner === 'GBR' && p.id !== state.nations.GBR.capital);
  prov.terrain = 'jungle'; prov.region = 'africa';
  const army = mil.armiesOf(state, 'GBR')[0];
  army.province = prov.id; army.move = null;
  for (const b of army.brigades) { b.strength = 3000; b.org = 60; b.home = prov.id; }
  // Isolate: no reinforcement (home pops empty), no other GBR stacks here.
  prov.professions = { farmers: 0, laborers: 0, soldiers: 0 };
  for (const a of mil.armiesOf(state, 'GBR')) if (a.id !== army.id && a.province === prov.id) a.province = state.nations.GBR.capital;
  const before = mil.armyStrength(army);
  advanceDays(state, 60);
  const after = mil.armyStrength(army);
  assert.ok(after < before * 0.99, `disease attrition ${before} -> ${after}`);
});

test('QA fixes: majors GP-scale targets, Balkan/western garrisons, retreat', { skip }, () => {
  const state = freshGame(null);
  for (const major of ['OTT', 'RUS', 'AUS']) {
    assert.ok(mil.targetBrigades(state, major) >= 16, `${major} target ${mil.targetBrigades(state, major)}`);
    assert.ok(mil.brigadeCount(state, major) >= 14, `${major} brigades ${mil.brigadeCount(state, major)}`);
  }
  // Ottoman army present in the Balkans; Russian army facing west.
  const ottBalkans = mil.armiesOf(state, 'OTT').some(a =>
    ['ruse', 'sofia', 'skopje', 'salonica', 'varna', 'plovdiv', 'constanta', 'tulcea'].includes(a.province));
  assert.ok(ottBalkans, 'Ottoman Balkan garrison');
  const rusWest = mil.armiesOf(state, 'RUS').some(a =>
    ['kiev', 'minsk', 'warsaw', 'odessa', 'chisinau', 'st_petersburg'].includes(a.province));
  assert.ok(rusWest, 'Russian western garrison');
  // A defeated army retreats instead of vanishing.
  const s2 = freshGame('WAL');
  mil.declareWar(s2, 'WAL', 'OTT', { type: 'independence', target: 'OTT' });
  const walArmy = mil.armiesOf(s2, 'WAL')[0];
  walArmy.province = 'ruse';
  for (const b of walArmy.brigades) { b.org = 5; b.strength = 2400; }
  const ottArmy = mil.armiesOf(s2, 'OTT')[0];
  ottArmy.province = 'ruse';
  for (const b of ottArmy.brigades) { b.org = 60; b.strength = 3000; }
  advanceDays(s2, 12);
  const survivors = mil.armiesOf(s2, 'WAL');
  assert.ok(survivors.length >= 1, 'WAL army survives defeat');
  assert.ok(survivors.some(a => a.province !== 'ruse' || a.move), 'WAL army retreated from Ruse');
});
