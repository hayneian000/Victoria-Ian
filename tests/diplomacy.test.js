// Diplomacy tests: plays, pacts/subjects, war support, peace builder,
// front orders, shortage/legitimacy hooks. Fake minimal states for unit
// behavior + real createGame for integration. Skips gracefully if the
// parallel modules are not present yet.
import { test } from 'node:test';
import assert from 'node:assert/strict';

let dip, sim, mil, loadError = null;
try {
  dip = await import('../src/diplomacy.js');
  sim = await import('../src/sim.js');
  mil = await import('../src/military.js');
} catch (err) {
  loadError = err;
}
const skip = loadError ? `modules not ready: ${loadError.message}` : false;

function fakeNation(id, over = {}) {
  return {
    id, name: id, capital: `${id.toLowerCase()}_cap`, treasury: 1000, prestige: 30,
    infamy: 0, warExhaustion: 0, warSupport: 100, mobilized: false, alive: true,
    suzerain: null, laws: { trade: 'protectionism' }, modifiers: [], tradeRoutes: [],
    radicals: 5, loyalists: 10, weeklyBalance: 5, gdp: 0,
    igs: {
      military: { clout: 15, approval: 0 }, landowners: { clout: 25, approval: 0 },
      trade_unions: { clout: 15, approval: 0 }, rural_folk: { clout: 25, approval: 0 },
      industrialists: { clout: 20, approval: 0 },
    },
    ...over,
  };
}
function fakeProv(id, owner, over = {}) {
  return {
    id, name: id, state: `${owner}_state`, owner, controller: owner,
    x: 0, y: 0, terrain: 'plains', coastal: false, port: false, fort: 0,
    pop: 500, buildings: {}, occupation: 0, ...over,
  };
}
// AAA (player) west, BBB east with a border state, CCC/ DDD bystanders.
function fakeState(over = {}) {
  const state = {
    version: 1, seed: 42, rngState: 42, day: 0, date: { y: 1836, m: 1, d: 1 },
    player: 'AAA', nextId: 1, notifications: [], relations: {}, truces: [],
    nations: {
      AAA: fakeNation('AAA', { prestige: 60 }),
      BBB: fakeNation('BBB', { prestige: 40 }),
      CCC: fakeNation('CCC', { prestige: 50 }),
      DDD: fakeNation('DDD', { prestige: 12 }),
    },
    provinces: {
      aaa_cap: fakeProv('aaa_cap', 'AAA', { x: 0, y: 0, state: 'aaa_home', coastal: true, port: true }),
      aaa_east: fakeProv('aaa_east', 'AAA', { x: 40, y: 0, state: 'aaa_home' }),
      bbb_border: fakeProv('bbb_border', 'BBB', { x: 80, y: 0, state: 'borderland' }),
      bbb_cap: fakeProv('bbb_cap', 'BBB', { x: 120, y: 0, state: 'bbb_home', coastal: true, port: true }),
      ccc_cap: fakeProv('ccc_cap', 'CCC', { x: 40, y: 80, state: 'ccc_home' }),
      ddd_cap: fakeProv('ddd_cap', 'DDD', { x: 200, y: 200, state: 'ddd_home' }),
    },
    market: {
      arms: { price: 70, basePrice: 70, supply: 10, demand: 10 },
      artillery: { price: 90, basePrice: 90, supply: 5, demand: 5 },
    },
    armies: {}, fleets: {}, wars: [], battles: {},
    ...over,
  };
  dip.initDiplomacy(state);
  return state;
}

test('play lifecycle: start, back, target backs down and concedes state', { skip }, () => {
  const s = fakeState();
  const res = dip.startPlay(s, 'AAA', 'BBB', { type: 'annex_state', state: 'borderland' });
  assert.equal(res.ok, true);
  const play = s.plays.find((p) => p.id === res.playId);
  assert.equal(play.phase, 'escalation');
  assert.equal(play.primaryGoal.type, 'annex_state');
  // Duplicate play rejected.
  assert.equal(dip.startPlay(s, 'AAA', 'BBB', { type: 'humiliate' }).ok, false);
  // Backer joins with its own goal.
  const back = dip.backPlay(s, res.playId, 'CCC', 'initiator', { type: 'reparations' });
  assert.equal(back.ok, true);
  assert.equal(play.backers.CCC.side, 'initiator');
  assert.equal(play.backers.CCC.goal.target, 'BBB');
  // Target backs down: borderland transfers without war.
  const prestigeBefore = s.nations.BBB.prestige;
  const down = dip.backDown(s, res.playId, 'BBB');
  assert.equal(down.ok, true);
  assert.equal(s.provinces.bbb_border.owner, 'AAA');
  assert.equal(s.provinces.bbb_border.controller, 'AAA');
  assert.equal(play.phase, 'backed_down');
  assert.ok(s.nations.BBB.prestige < prestigeBefore);
  assert.equal(s.wars.length, 0);
});

test('initiator backing down cancels with no concessions', { skip }, () => {
  const s = fakeState();
  const { playId } = dip.startPlay(s, 'AAA', 'BBB', { type: 'reparations' });
  const treasury = s.nations.BBB.treasury;
  assert.equal(dip.backDown(s, playId, 'AAA').ok, true);
  assert.equal(s.nations.BBB.treasury, treasury);
  assert.equal(dip.activePlays(s).length, 0);
});

test('back-down concedes reparations, law change and puppet goals', { skip }, () => {
  let s = fakeState();
  let { playId } = dip.startPlay(s, 'AAA', 'BBB', { type: 'reparations' });
  dip.backDown(s, playId, 'BBB');
  assert.ok(s.nations.AAA.treasury > 1000 && s.nations.BBB.treasury < 1000);

  s = fakeState();
  ({ playId } = dip.startPlay(s, 'AAA', 'BBB', { type: 'law_change', lawGroup: 'trade', lawId: 'free_trade' }));
  dip.backDown(s, playId, 'BBB');
  assert.equal(s.nations.BBB.laws.trade, 'free_trade');

  s = fakeState();
  ({ playId } = dip.startPlay(s, 'AAA', 'BBB', { type: 'puppet' }));
  dip.backDown(s, playId, 'BBB');
  assert.equal(dip.overlordOf(s, 'BBB'), 'AAA');
  assert.equal(s.nations.BBB.suzerain, 'AAA');
});

test('escalation to war uses declareWar, commits backers and goals', { skip }, () => {
  const s = fakeState();
  const calls = { declareWar: [], mobilize: [] };
  s.diplomacyHooks = {
    declareWar: (state, attacker, defender, goal) => {
      calls.declareWar.push([attacker, defender, goal.type]);
      const war = {
        id: 'warX', attackers: [attacker], defenders: [defender],
        goals: [goal], score: {}, startDay: state.day, battles: [],
      };
      state.wars.push(war);
      state.nations[attacker].infamy += 10; // full direct-CB infamy
      return { ok: true, warId: 'warX' };
    },
    mobilize: (state, nationId) => {
      calls.mobilize.push(nationId);
      state.nations[nationId].mobilized = true;
      return { ok: true };
    },
  };
  const { playId } = dip.startPlay(s, 'AAA', 'BBB', { type: 'annex_state', state: 'borderland' });
  dip.backPlay(s, playId, 'CCC', 'target', { type: 'humiliate' });
  const play = s.plays.find((p) => p.id === playId);
  play.escalation = 99;
  const infamyBefore = s.nations.AAA.infamy;
  dip.tickPlays(s);
  assert.equal(play.phase, 'war');
  assert.deepEqual(calls.declareWar, [['AAA', 'BBB', 'annex_state']]);
  const war = s.wars[0];
  assert.ok(war.defenders.includes('CCC'), 'backer committed to the war');
  assert.ok(war.goals.some((g) => g.nation === 'CCC'), 'backer goal added');
  // Play discount: only 60% of the charged infamy sticks.
  assert.ok(Math.abs((s.nations.AAA.infamy - infamyBefore) - 6) < 0.01);
});

test('AI mobilizes visibly and hopeless AI target backs down', { skip }, () => {
  const s = fakeState();
  s.player = 'CCC'; // AAA/BBB both AI
  s.nations.AAA.prestige = 120;
  s.armies.big = {
    id: 'big', nation: 'AAA', province: 'aaa_cap', name: 'Big', general: null,
    brigades: Array.from({ length: 20 }, () => ({ type: 'infantry', strength: 3000, org: 50 })),
    move: null, inBattle: null,
  };
  const mobilized = [];
  s.diplomacyHooks = { mobilize: (state, id) => { mobilized.push(id); state.nations[id].mobilized = true; return { ok: true }; } };
  const { playId } = dip.startPlay(s, 'AAA', 'BBB', { type: 'humiliate' });
  const play = s.plays.find((p) => p.id === playId);
  play.escalation = 40;
  dip.tickPlays(s);
  assert.ok(mobilized.includes('BBB'), 'defender mobilizes first');
  assert.equal(play.mobilized.BBB, true);
  play.escalation = 80;
  dip.tickPlays(s);
  assert.equal(play.phase, 'backed_down', 'hopeless target concedes instead of dying');
  assert.equal(s.wars.length, 0);
});

test('pacts, subjects, attitudes, ranks', { skip }, () => {
  const s = fakeState();
  assert.equal(dip.signPact(s, 'AAA', 'CCC', 'alliance').ok, true);
  assert.equal(dip.signPact(s, 'CCC', 'AAA', 'alliance').ok, false, 'duplicate symmetric pact');
  assert.equal(dip.attitudeOf(s, 'AAA', 'CCC'), 'friendly');
  assert.equal(dip.signPact(s, 'AAA', 'DDD', 'protectorate').ok, true);
  assert.equal(dip.overlordOf(s, 'DDD'), 'AAA');
  assert.equal(dip.subjectOf(s, 'DDD'), 'AAA');
  assert.deepEqual(dip.subjectsOf(s, 'AAA'), ['DDD']);
  assert.equal(dip.attitudeOf(s, 'AAA', 'DDD'), 'protective');
  assert.ok(dip.pactsOf(s, 'AAA').length >= 2);
  assert.equal(dip.breakPact(s, 'AAA', 'DDD', 'protectorate').ok, true);
  assert.equal(dip.overlordOf(s, 'DDD'), null);
  assert.equal(s.nations.DDD.suzerain, null);
  // Hostile relations + comparable strength.
  s.relations['BBB|AAA'] = -80;
  assert.equal(dip.attitudeOf(s, 'BBB', 'AAA'), 'hostile');
  // Ranks: only 4 fake nations, top is a Great Power; dead nation unrecognized.
  assert.equal(dip.powerRank(s, 'AAA'), 'Great Power');
  s.nations.DDD.alive = false;
  assert.equal(dip.powerRank(s, 'DDD'), 'Unrecognized');
  // Suzerainty in data seeds a protectorate pact.
  const s2 = fakeState();
  s2.nations.DDD.suzerain = 'CCC';
  dip.initDiplomacy(s2);
  assert.equal(dip.overlordOf(s2, 'DDD'), 'CCC');
  assert.ok(s2.pacts.some((p) => p.type === 'protectorate' && p.a === 'CCC' && p.b === 'DDD'));
});

test('war support falls with occupation and casualties; IG tolerance order', { skip }, () => {
  const s = fakeState();
  const war = {
    id: 'war1', attackers: ['AAA'], defenders: ['BBB'], goals: [],
    score: { AAA: 0, BBB: 0 }, startDay: 0, battles: [], casualties: { BBB: 0 },
  };
  s.wars.push(war);
  const fresh = dip.warSupport(s, 'BBB', war);
  assert.ok(fresh > 60, `fresh defensive support ${fresh}`);
  // Occupy half of BBB (incl. capital), heavy casualties, blockade, debt.
  s.provinces.bbb_border.controller = 'AAA';
  s.provinces.bbb_cap.controller = 'AAA';
  s.provinces.bbb_cap.blockaded = true;
  war.casualties.BBB = 60000;
  s.nations.BBB.treasury = -400;
  s.nations.BBB.warExhaustion = 0.6;
  s.day = 730;
  const broken = dip.warSupport(s, 'BBB', war);
  assert.ok(broken < fresh - 30, `support fell ${fresh} -> ${broken}`);
  assert.equal(dip.shouldCapitulate(s, 'BBB', war), true);
  const ig = dip.igWarSupport(s, 'BBB', war);
  assert.ok(ig.military > ig.trade_unions, 'Armed Forces tolerate war longer');
  assert.ok(ig.military > ig.rural_folk);
  // Weekly tick stores support and hurts dove IG approval.
  const tuBefore = s.nations.BBB.igs.trade_unions.approval;
  dip.tickWarSupport(s);
  assert.ok(s.nations.BBB.warSupport < 50);
  assert.ok(s.nations.BBB.igs.trade_unions.approval < tuBefore);
});

test('peace terms list costs/enforceability; enforcePeace applies selection', { skip }, () => {
  const s = fakeState();
  s.wars.push({
    id: 'war1', attackers: ['AAA'], defenders: ['BBB'],
    goals: [
      { nation: 'AAA', type: 'annex_state', target: 'BBB', state: 'borderland' },
      { nation: 'AAA', type: 'reparations', target: 'BBB' },
      { nation: 'AAA', type: 'puppet', target: 'BBB' },
    ],
    score: { AAA: 80, BBB: -80 }, startDay: 0, battles: [],
  });
  const terms = dip.peaceTerms(s, 'war1');
  assert.equal(terms.ok, true);
  assert.equal(terms.terms.length, 3);
  assert.ok(terms.terms.every((t) => t.cost > 0 && t.label));
  assert.ok(terms.terms[1].enforceable, 'reparations affordable at score 80');
  assert.equal(terms.whitePeace.enforceable, true);
  // Enforce only reparations + puppet (classic + extra goal mix).
  const res = dip.enforcePeace(s, 'war1', [1, 2]);
  assert.equal(res.ok, true);
  assert.equal(s.wars.length, 0, 'war ended');
  assert.ok(s.nations.AAA.treasury > 1000, 'reparations paid');
  assert.equal(dip.overlordOf(s, 'BBB'), 'AAA', 'puppet enforced');
  assert.equal(s.provinces.bbb_border.owner, 'BBB', 'unselected annexation not applied');
  assert.ok(s.truces.some((t) => t.a === 'AAA' && t.b === 'BBB'), 'truce recorded');
  // White peace.
  s.wars.push({
    id: 'war2', attackers: ['AAA'], defenders: ['CCC'],
    goals: [{ nation: 'AAA', type: 'humiliate', target: 'CCC' }],
    score: { AAA: 0, CCC: 0 }, startDay: 0, battles: [],
  });
  assert.equal(dip.enforcePeace(s, 'war2', []).ok, true);
  assert.equal(s.wars.length, 0);
});

test('front orders: advance/defend move, hold/manual/AI/observer untouched', { skip }, () => {
  const s = fakeState();
  s.wars.push({
    id: 'war1', attackers: ['AAA'], defenders: ['BBB'],
    goals: [{ nation: 'AAA', type: 'annex_state', target: 'BBB', state: 'borderland' }],
    score: {}, startDay: 0, battles: [],
  });
  const moves = [];
  s.diplomacyHooks = {
    orderMove: (state, armyId, dest) => {
      moves.push([armyId, dest]);
      state.armies[armyId].move = { path: [dest], progress: 0 };
      return { ok: true, path: [dest] };
    },
  };
  const mkArmy = (id, nation, province, order) => {
    s.armies[id] = {
      id, nation, province, name: id, general: null, order,
      brigades: [{ type: 'infantry', strength: 3000, org: 50 }], move: null, inBattle: null,
    };
  };
  mkArmy('adv', 'AAA', 'aaa_east', 'advance');
  mkArmy('man', 'AAA', 'aaa_cap', 'manual');
  mkArmy('ai', 'BBB', 'bbb_cap', 'advance');
  let result = dip.tickFrontOrders(s);
  assert.deepEqual(moves, [['adv', 'bbb_border']], 'advance heads for the war goal, manual/AI untouched');
  assert.equal(result.ordered.length, 1);
  // Defend: occupied home province is retaken first.
  s.provinces.aaa_east.controller = 'BBB';
  mkArmy('def', 'AAA', 'aaa_cap', 'defend');
  moves.length = 0;
  dip.tickFrontOrders(s);
  assert.deepEqual(moves, [['def', 'aaa_east']]);
  // Hold: no move, entrenchment grows. Already-marching armies left alone.
  mkArmy('hold', 'AAA', 'aaa_cap', 'manual');
  assert.equal(dip.setFrontOrder(s, 'hold', 'hold').ok, true);
  moves.length = 0;
  result = dip.tickFrontOrders(s);
  assert.equal(moves.length, 0);
  assert.ok(s.armies.hold.entrenchment > 0);
  // Observer mode: automation off entirely.
  s.player = null;
  mkArmy('obs', 'AAA', 'aaa_cap', 'advance');
  dip.tickFrontOrders(s);
  assert.equal(moves.length, 0);
});

test('equipment shortage factor bounds', { skip }, () => {
  const s = fakeState();
  assert.equal(dip.equipmentShortage(s, 'AAA'), 1, 'balanced market = fully equipped');
  s.market.arms = { price: 280, basePrice: 70, supply: 1, demand: 20 };
  s.market.artillery = { price: 360, basePrice: 90, supply: 0, demand: 10 };
  const factor = dip.equipmentShortage(s, 'AAA');
  assert.ok(factor >= 0.5 && factor < 0.85, `severe shortage factor ${factor}`);
  // Domestic arms industry cushions it.
  s.provinces.aaa_cap.buildings = { arms_factory: { level: 5 } };
  assert.ok(dip.equipmentShortage(s, 'AAA') > factor);
  assert.equal(dip.equipmentShortage(s, 'NOPE'), 1, 'missing nation guarded');
});

test('battle outcome legitimacy and popular-general coup flag', { skip }, () => {
  const s = fakeState();
  s.nations.BBB.legitimacy = 35;
  const res = dip.onBattleOutcome(s, 'AAA', 'BBB', { scale: 2, winnerGeneral: 'gen1' });
  assert.equal(res.ok, true);
  assert.ok(s.nations.AAA.prestige > 60 && s.nations.BBB.prestige < 40);
  assert.ok(s.nations.BBB.legitimacy < 35);
  assert.ok(s.nations.BBB.radicals > 5);
  assert.ok(s.generalPopularity.gen1.popularity > 0);
  // Push the general to hero status over a shaky regime.
  s.nations.AAA.legitimacy = 30;
  for (let i = 0; i < 10; i++) dip.recordGeneralVictory(s, 'gen1', 'AAA', 1);
  const events = dip.tickGeneralPopularity(s);
  assert.equal(events.length, 1);
  assert.equal(s.pendingCoup.nation, 'AAA');
  assert.equal(s.pendingCoup.general, 'gen1');
  assert.ok(s.nations.AAA.modifiers.some((m) => m.id === 'popular_general'));
});

test('real game: suzerainty seeds protectorates, ranks and play vs Ottomans', { skip }, () => {
  const s = sim.createGame('WAL', 1836);
  if (!Object.keys(s.armies || {}).length && mil.initArmies) mil.initArmies(s);
  dip.initDiplomacy(s);
  assert.equal(dip.overlordOf(s, 'WAL'), 'OTT');
  assert.equal(dip.overlordOf(s, 'MOL'), 'OTT');
  assert.ok(dip.subjectsOf(s, 'OTT').includes('WAL'));
  assert.equal(dip.attitudeOf(s, 'OTT', 'WAL'), 'protective');
  assert.equal(dip.powerRank(s, 'GBR'), 'Great Power');
  assert.ok(['Minor', 'Major'].includes(dip.powerRank(s, 'WAL')));
  assert.equal(dip.equipmentShortage(s, 'WAL'), 1);
  assert.equal(dip.warSupport(s, 'WAL'), 100);
  // A play can start and tick without exploding the real state.
  const res = dip.startPlay(s, 'RUS', 'OTT', { type: 'humiliate' });
  assert.equal(res.ok, true, res.msg);
  for (let i = 0; i < 30; i++) { s.day += 1; dip.tickPlays(s); }
  const play = s.plays.find((p) => p.id === res.playId);
  assert.ok(play.escalation > 30 || play.phase !== 'escalation');
  // Determinism: same seed, same escalation path.
  const run = () => {
    const g = sim.createGame('WAL', 777);
    if (!Object.keys(g.armies || {}).length && mil.initArmies) mil.initArmies(g);
    dip.initDiplomacy(g);
    const r = dip.startPlay(g, 'FRA', 'SPA', { type: 'reparations' });
    for (let i = 0; i < 20; i++) { g.day += 1; dip.tickPlays(g); }
    const p = g.plays.find((x) => x.id === r.playId);
    return [p.phase, Math.round(p.escalation * 1000), Object.keys(p.backers).sort().join(',')];
  };
  assert.deepEqual(run(), run());
});

test('QA fixes: relations symmetric; initiator back-down refunds infamy', { skip }, () => {
  const s = fakeState();
  dip.addRelation(s, 'AAA', 'BBB', 10);
  assert.equal(dip.getRelation(s, 'AAA', 'BBB'), 10);
  assert.equal(dip.getRelation(s, 'BBB', 'AAA'), 10);
  assert.equal(s.relations['AAA|BBB'], s.relations['BBB|AAA']);
  const { playId } = dip.startPlay(s, 'AAA', 'BBB', { type: 'humiliate' });
  assert.equal(s.nations.AAA.infamy, 2);
  dip.backDown(s, playId, 'AAA');
  assert.equal(s.nations.AAA.infamy, 0, 'initiator abandonment refunds play infamy');
});
