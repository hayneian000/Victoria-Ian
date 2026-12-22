// Overseas warfare (round 5): Ian's bug - "china is somehow easily taking
// london in the opium wars and just teleporting people overseas".
// Rules under test, for every nation incl. the player: sea crossing only
// embarked on a transport fleet present at the embark shore, capacity >=
// brigades and consumed, embark/disembark takes days, landing within
// era-scaled expedition range of a friendly port, interception can damage /
// turn back a convoy, AI/staff will not order hopeless transoceanic
// invasions, retreat does not walk on water, fleets sail (no teleport),
// and legitimate expeditions (Britain->China, France->Algeria/Mexico,
// USA->Cuba) still work.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/sim.js';
import {
  initArmies, armiesOf, orderMove, declareWar, tickMilitary, seaTransportCapacity,
  expeditionRange, expeditionAssessment, warGoalReachable, moveFleet,
  orderBlockade, validateSeaPath, fleetsOf,
} from '../src/military.js';
import { aiTick } from '../src/ai.js';
import { setFrontOrder, tickFrontOrders, startPlay } from '../src/diplomacy.js';

function fresh(player = null, seed = 11) {
  const s = createGame(player, seed);
  initArmies(s);
  return s;
}
function makeFleet(s, id, nation, province, classes, strength = 100) {
  const ships = Object.values(classes).reduce((a, n) => a + n, 0);
  s.fleets[id] = { id, nation, province, ships, strength, blockading: null,
    classes: { ...classes }, homePort: province, buildQueue: [], name: id };
  return s.fleets[id];
}
function armyAt(s, nation, province, brigades = null) {
  const a = armiesOf(s, nation)[0];
  a.province = province; a.move = null; a.inBattle = null; a.shattered = false;
  if (brigades != null) {
    while (a.brigades.length < brigades) a.brigades.push({ ...a.brigades[0] });
    a.brigades = a.brigades.slice(0, brigades);
    for (const b of a.brigades) { b.strength = 3000; b.org = 60; }
  }
  return a;
}
function tickDays(s, days) {
  for (let d = 0; d < days; d++) { s.day += 1; tickMilitary(s); }
}

test('no sea crossing without a transport fleet at the embark shore', () => {
  const s = fresh('GBR');
  declareWar(s, 'GBR', 'USA', { nation: 'GBR', type: 'humiliate', target: 'USA' });
  const army = armyAt(s, 'GBR', 'london', 3);
  // Fleet exists in the nation but not at London: still cannot embark.
  for (const f of fleetsOf(s, 'GBR')) f.province = 'dublin';
  const noFleetHere = orderMove(s, army.id, 'new_york');
  assert.equal(noFleetHere.ok, false, noFleetHere.msg);
  assert.equal(noFleetHere.code, 'no-lift');
  assert.match(noFleetHere.msg, /transport fleet at London/i);
  // No fleets at all: no free merchant ocean lift (the old bug).
  s.fleets = {};
  assert.equal(seaTransportCapacity(s, 'GBR'), 0);
  const noFleet = orderMove(s, army.id, 'new_york');
  assert.equal(noFleet.ok, false);
  assert.equal(noFleet.code, 'no-lift');
});

test('transport capacity enforced and consumed by the first army', () => {
  const s = fresh('GBR');
  declareWar(s, 'GBR', 'USA', { nation: 'GBR', type: 'humiliate', target: 'USA' });
  s.fleets = {};
  makeFleet(s, 'lift', 'GBR', 'london', { clipper_transport: 2 }); // ~3.2 lift
  const big = armyAt(s, 'GBR', 'london', 5);
  const blocked = orderMove(s, big.id, 'new_york');
  assert.equal(blocked.ok, false, blocked.msg);
  assert.equal(blocked.code, 'no-lift');
  const small = armyAt(s, 'GBR', 'london', 3);
  assert.ok(orderMove(s, small.id, 'new_york').ok);
  // Capacity is consumed: a second army cannot reuse the same hulls.
  const second = armiesOf(s, 'GBR').find(a => a.id !== small.id);
  second.province = 'london'; second.move = null;
  second.brigades = second.brigades.slice(0, 2);
  const reused = orderMove(s, second.id, 'new_york');
  assert.equal(reused.ok, false, reused.msg);
  assert.equal(reused.code, 'no-lift');
});

test('short strait can charter merchantmen at a friendly port, ocean cannot', () => {
  const s = fresh('GBR');
  declareWar(s, 'GBR', 'FRA', { nation: 'GBR', type: 'humiliate', target: 'FRA' });
  s.fleets = {};
  const army = armyAt(s, 'GBR', 'london', 3);
  const dover = orderMove(s, army.id, 'lille');
  assert.ok(dover.ok, dover.msg); // Dover-Calais charter
  army.move = null;
  const huge = armyAt(s, 'GBR', 'london', 12);
  assert.equal(orderMove(s, huge.id, 'lille').ok, false, 'charter capacity still enforced');
});

test('embark and disembark take days; convoy fleet sails with the army', () => {
  const s = fresh('FRA');
  const army = armyAt(s, 'FRA', 'marseille', 3);
  const res = orderMove(s, army.id, 'algiers');
  assert.ok(res.ok, res.msg);
  tickDays(s, 2);
  assert.equal(army.province, 'marseille', 'still embarking after 2 days');
  assert.equal(army.move.phase, 'embark');
  let sawDisembark = false;
  for (let d = 0; d < 80 && army.move; d++) {
    tickDays(s, 1);
    if (army.move?.phase === 'disembark') sawDisembark = true;
  }
  assert.equal(army.province, 'algiers');
  assert.ok(sawDisembark, 'disembark phase observed');
  const convoy = Object.values(s.fleets).find(f => f.nation === 'FRA' && f.province === 'algiers');
  assert.ok(convoy, 'transport fleet arrived with the army');
});

test('expedition range: Qing cannot land in London in the sail era', () => {
  const s = fresh(null);
  declareWar(s, 'GBR', 'QIN', { nation: 'GBR', type: 'humiliate', target: 'QIN' });
  // Even with a big transport fleet assembled at Guangzhou.
  makeFleet(s, 'qinlift', 'QIN', 'hong_kong', { man_o_war: 10, clipper_transport: 10 });
  const army = armyAt(s, 'QIN', 'guangzhou', 4);
  assert.equal(expeditionRange(s, 'QIN'), 300);
  const res = orderMove(s, army.id, 'london');
  assert.equal(res.ok, false, res.msg);
  assert.equal(res.code, 'out-of-range');
  // Every Qing army, from anywhere, is refused.
  for (const a of armiesOf(s, 'QIN')) {
    a.move = null;
    assert.equal(orderMove(s, a.id, 'london').ok, false, `${a.province} -> london`);
  }
  // Era scaling: a battleship-era Qing with a real escort could attempt it
  // (range 680) - the rule is logistics, not a nation ban.
  s.nations.QIN.techs.push('naval_steam', 'ironclads', 'battleships');
  for (const f of fleetsOf(s, 'GBR')) f.province = 'cape_town';
  assert.equal(expeditionRange(s, 'QIN'), 680);
  const late = orderMove(s, army.id, 'london');
  assert.ok(late.ok, late.msg);
});

test('interception damages and can turn back an unescorted convoy', () => {
  const s = fresh(null, 7);
  declareWar(s, 'GBR', 'QIN', { nation: 'GBR', type: 'humiliate', target: 'QIN' });
  makeFleet(s, 'qinlift', 'QIN', 'hong_kong', { clipper_transport: 6 });
  const army = armyAt(s, 'QIN', 'guangzhou', 4);
  const before = army.brigades.reduce((sum, b) => sum + b.strength, 0);
  const res = orderMove(s, army.id, 'singapore');
  assert.ok(res.ok, res.msg);
  // Royal Navy squadron waiting off Singapore (not blockading: interception).
  makeFleet(s, 'rn', 'GBR', 'singapore', { man_o_war: 8, frigate: 8, commerce_raider: 2 });
  tickDays(s, 90);
  const after = army.brigades.reduce((sum, b) => sum + b.strength, 0);
  const turnedBack = army.province === 'hong_kong' && !army.move;
  assert.ok(turnedBack || after < before * 0.94,
    `convoy hurt or turned back: province=${army.province} strength ${before} -> ${after}`);
});

test('blockade closes a sea leg outright', () => {
  const s = fresh(null);
  declareWar(s, 'GBR', 'QIN', { nation: 'GBR', type: 'humiliate', target: 'QIN' });
  makeFleet(s, 'qinlift', 'QIN', 'guangzhou', { clipper_transport: 6 });
  const rn = makeFleet(s, 'rn', 'GBR', 'hong_kong', { man_o_war: 8, frigate: 8 });
  rn.blockading = 'hong_kong';
  const army = armyAt(s, 'QIN', 'guangzhou', 3);
  const v = validateSeaPath(s, army, ['hong_kong', 'singapore']);
  assert.equal(v.ok, false);
  assert.equal(v.code, 'interdicted');
});

test('retreat does not cross water without a fleet', () => {
  const s = fresh(null, 3);
  declareWar(s, 'GBR', 'QIN', { nation: 'GBR', type: 'humiliate', target: 'QIN' });
  // Qing stack trapped on Taiwan, beaten by a much stronger British stack.
  // No Qing fleet at Taipei: it must surrender / stay, not walk to Fujian.
  const qin = armyAt(s, 'QIN', 'taipei', 2);
  for (const b of qin.brigades) { b.strength = 900; b.org = 14; }
  const gbr = armyAt(s, 'GBR', 'taipei', 8);
  for (const b of gbr.brigades) { b.strength = 3000; b.org = 70; }
  for (const f of fleetsOf(s, 'QIN')) f.province = 'wuhan';
  tickDays(s, 60);
  const survivor = s.armies[qin.id];
  assert.ok(!survivor || survivor.province === 'taipei',
    `retreating army must not teleport across the strait (now ${survivor?.province})`);
});

test('legitimate expeditions still work: Britain->China, France->Mexico, USA->Cuba', () => {
  // Britain projects via Singapore to the China coast.
  const s = fresh(null);
  declareWar(s, 'GBR', 'QIN', { nation: 'GBR', type: 'humiliate', target: 'QIN' });
  const gbr = armyAt(s, 'GBR', 'london', 3);
  const toChina = orderMove(s, gbr.id, 'guangzhou');
  assert.ok(toChina.ok, toChina.msg);
  assert.deepEqual(gbr.move.path, ['singapore', 'hong_kong', 'guangzhou']);
  tickDays(s, 160);
  assert.equal(gbr.province, 'guangzhou');

  // France -> Mexico (steam era, via neutral ports of call).
  const s2 = fresh(null);
  declareWar(s2, 'FRA', 'MEX', { nation: 'FRA', type: 'humiliate', target: 'MEX' });
  const fra = armyAt(s2, 'FRA', 'bordeaux', 4);
  const toMexico = orderMove(s2, fra.id, 'veracruz');
  assert.ok(toMexico.ok, toMexico.msg);
  tickDays(s2, 220);
  assert.equal(fra.province, 'veracruz');

  // USA -> Cuba.
  const s3 = fresh(null);
  declareWar(s3, 'USA', 'SPA', { nation: 'USA', type: 'humiliate', target: 'SPA' });
  const usa = armyAt(s3, 'USA', 'new_york', 4);
  const toCuba = orderMove(s3, usa.id, 'havana');
  assert.ok(toCuba.ok, toCuba.msg);
  tickDays(s3, 120);
  assert.equal(usa.province, 'havana');
});

test('fleets sail with travel time and cannot project beyond range', () => {
  const s = fresh(null);
  const fleet = fleetsOf(s, 'GBR').find(f => f.province === 'london');
  const res = moveFleet(s, fleet.id, 'singapore');
  assert.ok(res.ok, res.msg);
  assert.ok(res.etaDays > 20, `ETA ${res.etaDays}`);
  assert.equal(fleet.province, 'london', 'not teleported');
  tickDays(s, res.etaDays + 2);
  assert.equal(fleet.province, 'singapore');
  // Qing fleet cannot sail to London in the sail era.
  const qinFleet = fleetsOf(s, 'QIN')[0];
  qinFleet.province = 'guangzhou';
  const refused = moveFleet(s, qinFleet.id, 'london');
  assert.equal(refused.ok, false, refused.msg);
  assert.equal(refused.code, 'out-of-range');
  // Blockade begins on arrival, not instantly.
  const s2 = fresh(null);
  declareWar(s2, 'GBR', 'FRA', { nation: 'GBR', type: 'humiliate', target: 'FRA' });
  const f2 = fleetsOf(s2, 'GBR').find(f => f.province === 'london');
  const blockade = orderBlockade(s2, f2.id, 'bordeaux');
  assert.ok(blockade.ok, blockade.msg);
  assert.ok(blockade.etaDays > 0);
  assert.notEqual(f2.blockading, 'bordeaux');
});

test('unreachable territorial war goals are refused; reachable ones allowed', () => {
  const s = fresh(null);
  const londonState = s.provinces.london.state;
  const reach = warGoalReachable(s, 'QIN', 'GBR',
    { nation: 'QIN', type: 'annex_state', target: 'GBR', state: londonState });
  assert.equal(reach.ok, false);
  const declared = declareWar(s, 'QIN', 'GBR',
    { nation: 'QIN', type: 'annex_state', target: 'GBR', state: londonState });
  assert.equal(declared.ok, false, declared.msg);
  const play = startPlay(s, 'QIN', 'GBR',
    { nation: 'QIN', type: 'annex_state', target: 'GBR', state: londonState });
  assert.equal(play.ok, false, play.msg);
  // Britain annexing a China-coast state via Singapore is reachable.
  const hkState = s.provinces.hong_kong.state;
  assert.ok(warGoalReachable(s, 'GBR', 'QIN',
    { nation: 'GBR', type: 'annex_state', target: 'QIN', state: hkState }).ok);
  assert.ok(declareWar(s, 'GBR', 'QIN',
    { nation: 'GBR', type: 'annex_state', target: 'QIN', state: hkState }).ok);
});

test('staff Advance will not launch a hopeless transoceanic expedition', () => {
  const s = fresh('QIN');
  declareWar(s, 'GBR', 'QIN', { nation: 'GBR', type: 'humiliate', target: 'QIN' });
  makeFleet(s, 'qinlift', 'QIN', 'hong_kong', { clipper_transport: 8 });
  const army = armyAt(s, 'QIN', 'guangzhou', 4);
  assert.equal(expeditionAssessment(s, army, 'singapore').code, 'steam-gap');
  setFrontOrder(s, army.id, 'advance');
  tickFrontOrders(s);
  assert.ok(!army.move || !army.move.path.includes('london'),
    `staff must not order Qing -> London (path ${army.move?.path})`);
  assert.ok(!army.move || army.move.path[army.move.path.length - 1] !== 'singapore',
    'staff must not order a sail expedition against a steam navy');
});

test('overseas supply attrition wastes an army beyond expedition range', () => {
  const s = fresh(null);
  declareWar(s, 'GBR', 'QIN', { nation: 'GBR', type: 'humiliate', target: 'QIN' });
  const stranded = armyAt(s, 'QIN', 'london', 3); // fixture placement
  const before = stranded.brigades.reduce((sum, b) => sum + b.strength, 0);
  tickDays(s, 60);
  const after = (s.armies[stranded.id]?.brigades || [])
    .reduce((sum, b) => sum + b.strength, 0);
  assert.ok(after < before * 0.9, `supply attrition ${before} -> ${after}`);
});

test('Opium War AI fixture: Qing never takes London, Britain projects to China', () => {
  const s = fresh(null, 11);
  // As the Opium War event declares it: humiliation / treaty terms.
  declareWar(s, 'GBR', 'QIN', { nation: 'GBR', type: 'humiliate', target: 'QIN' });
  let qinInLondon = false, britainProgress = false;
  for (let week = 0; week < 104; week++) {
    aiTick(s);
    for (let d = 0; d < 7; d++) {
      s.day += 1; tickMilitary(s);
      if (armiesOf(s, 'QIN').some(a => a.province === 'london')) qinInLondon = true;
      if (s.provinces.london.controller === 'QIN') qinInLondon = true;
      if (['hong_kong', 'guangzhou', 'shanghai', 'fuzhou', 'tianjin']
        .some(id => s.provinces[id].controller === 'GBR' || s.provinces[id].owner === 'GBR'))
        britainProgress = true;
      const war = s.wars.find(w => w.attackers.includes('GBR') && w.defenders.includes('QIN'));
      if ((war?.blockadeScore || 0) > 0.5) britainProgress = true;
    }
    if (!s.wars.some(w => w.attackers.includes('GBR') && w.defenders.includes('QIN'))) break;
  }
  assert.equal(qinInLondon, false);
  assert.equal(s.provinces.london.controller, 'GBR');
  assert.ok(britainProgress, 'Britain blockades or occupies the China coast');
});
