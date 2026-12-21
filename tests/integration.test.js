// Round-2 integration regressions: garrison threat scoring, linkInfo
// crossings in movement/battle, party-support balance, local-market
// equipment shortage, GDP priming, law-failure backoff, AI personality
// variance, and event timeline guards.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, settleWeek, settleMonth, startLawEnactment, formNation } from '../src/sim.js';
import {
  initArmies, armiesOf, armyOrg, declareWar, orderMove, tickMilitary,
  moveDays, crossingInfo, isRiverCrossing,
} from '../src/military.js';
import { partyLawSupport } from '../src/politics.js';
import { equipmentShortageDetail } from '../src/diplomacy.js';
import { personalityOf } from '../src/ai.js';
import { eventById } from '../src/events.js';

test('garrisons: Ottomans hold Danube/Balkans, Russians face west, org drilled', () => {
  const s = createGame(null, 11);
  initArmies(s);
  const ott = armiesOf(s, 'OTT').map((a) => a.province);
  assert.ok(ott.some((p) => ['ruse', 'sofia', 'skopje', 'salonica', 'varna', 'plovdiv', 'constanta', 'tulcea', 'sarajevo', 'nis'].includes(p)),
    `OTT stacks ${ott}`);
  assert.ok(ott.includes('tulcea') || ott.includes('ruse') || ott.includes('varna'),
    `OTT Danube frontier stack in ${ott}`);
  assert.ok(!ott.includes('mecca'), 'no sea-link threat stack in Mecca');
  const rus = armiesOf(s, 'RUS').map((a) => a.province);
  assert.ok(rus.some((p) => ['kiev', 'minsk', 'warsaw', 'odessa', 'chisinau', 'st_petersburg'].includes(p)),
    `RUS stacks ${rus}`);
  for (const a of Object.values(s.armies)) {
    if (a.nation === 'UNC') continue;
    assert.ok(armyOrg(a) >= 40, `${a.nation} army in ${a.province} org ${armyOrg(a)}`);
  }
});

test('linkInfo crossings: river/pass penalties in moveDays', () => {
  const s = createGame('WAL', 5);
  initArmies(s);
  assert.equal(crossingInfo('giurgiu', 'ruse')?.type, 'river');
  assert.ok(isRiverCrossing('giurgiu', 'ruse'));
  assert.equal(crossingInfo('ploiesti', 'brasov')?.type, 'pass');
  const army = armiesOf(s, 'WAL')[0];
  const plains = (id) => ({ ...s.provinces[id], terrain: 'plains', buildings: {} });
  const riverDays = moveDays(s, army, plains('giurgiu'), plains('ruse'));
  const landDays = moveDays(s, army, plains('giurgiu'), plains('bucharest'));
  assert.ok(riverDays > landDays, `Danube crossing ${riverDays} > plains ${landDays}`);
  const passDays = moveDays(s, army, plains('ploiesti'), plains('brasov'));
  assert.ok(passDays > landDays + 2, `Carpathian pass ${passDays} >> plains ${landDays}`);
});

test('Danube crossing battle shows river modifier', () => {
  const s = createGame('WAL', 5);
  initArmies(s);
  assert.ok(declareWar(s, 'WAL', 'OTT', { type: 'independence', target: 'OTT' }).ok);
  const wal = armiesOf(s, 'WAL')[0];
  wal.province = 'giurgiu'; wal.move = null;
  const ott = armiesOf(s, 'OTT')[0];
  ott.province = 'ruse'; ott.move = null;
  for (const a of armiesOf(s, 'OTT')) if (a.id !== ott.id) a.province = 'istanbul';
  assert.ok(orderMove(s, wal.id, 'ruse').ok);
  let modifiers = null;
  for (let d = 0; d < 40 && !modifiers; d++) {
    s.day += 1;
    tickMilitary(s);
    const battle = Object.values(s.battles).find((b) => b.province === 'ruse');
    if (battle?.modifiers?.length) modifiers = battle.modifiers;
  }
  assert.ok(modifiers?.some((m) => /river crossing/.test(m)),
    `battle modifiers ${JSON.stringify(modifiers)}`);
});

test('party support is a modifier, not a second vote: public schools enact', () => {
  const s = createGame('WAL', 5);
  settleMonth(s); // seat parties/government
  const party = partyLawSupport(s, s.nations.WAL, 'education', 'public_schools');
  assert.ok(Math.abs(party) <= 5, `party support bounded: ${party}`);
  assert.ok(party < 0, 'conservative government still opposes');
  assert.ok(startLawEnactment(s, 'WAL', 'education', 'public_schools').ok);
  for (let m = 0; m < 60 && s.nations.WAL.lawEnactment; m++) settleMonth(s);
  assert.equal(s.nations.WAL.laws.education, 'public_schools');
});

test('law failure: recorded, backoff cooldown, re-tabling blocked', () => {
  const s = createGame('WAL', 5);
  s.nations.WAL.lawEnactment = { group: 'education', lawId: 'compulsory_education', progress: -29, support: -9, debate: 1 };
  settleMonth(s);
  assert.equal(s.nations.WAL.lawEnactment, null);
  assert.equal(s.nations.WAL.lawFailures?.compulsory_education, 1);
  assert.ok(s.nations.WAL.lawCooldowns.compulsory_education > s.day + 2 * 365);
  assert.equal(startLawEnactment(s, 'WAL', 'education', 'compulsory_education').ok, false);
});

test('GDP primed at createGame, not £0k', () => {
  const s = createGame(null, 11);
  for (const n of Object.values(s.nations)) {
    if (n.alive && n.id !== 'UNC') assert.ok(n.gdp > 0, `${n.id} gdp ${n.gdp}`);
  }
  const primed = s.nations.WAL.gdp;
  settleWeek(s);
  assert.ok(s.nations.WAL.gdp > primed / 2.5 && s.nations.WAL.gdp < primed * 2.5,
    `primed ${primed} vs settled ${s.nations.WAL.gdp}`);
});

test('equipment shortage reads the local market, not the world average', () => {
  const s = createGame(null, 11);
  settleWeek(s);
  const leader = s.nations.WAL.marketId;
  const local = s.markets[leader].goods.arms;
  local.price = local.basePrice * 3;
  local.supply = 0; local.demand = 10;
  s.market.arms.price = s.market.arms.basePrice; // world calm
  const wal = equipmentShortageDetail(s, 'WAL');
  assert.ok(wal.goods.arms.priceRatio > 2.5, `local price ratio ${wal.goods.arms.priceRatio}`);
  assert.ok(wal.factor < 1, `shortage factor ${wal.factor}`);
});

test('AI personality: seeded, deterministic, varied across runs', () => {
  assert.deepEqual(personalityOf({ seed: 11 }, 'PRU'), personalityOf({ seed: 11 }, 'PRU'));
  const jitters = new Set();
  const archetypes = new Set();
  for (let seed = 1; seed <= 24; seed++) {
    jitters.add(personalityOf({ seed }, 'PRU').formationJitter);
    archetypes.add(personalityOf({ seed }, 'PRU').archetype);
    const p = personalityOf({ seed }, 'WAL');
    assert.ok(p.boldness >= 0 && p.boldness < 1 && p.reformism >= 0 && p.drive >= 0);
  }
  assert.ok(jitters.size >= 4, `formation jitter spread ${[...jitters]}`);
  assert.ok(archetypes.size >= 3, `archetypes ${[...archetypes]}`);
});

test('event guards: Cuza chain needs union, oil needs tech/era, generic cooldowns', () => {
  const s = createGame('WAL', 5);
  s.date = { y: 1866, m: 6, d: 1 };
  assert.equal(eventById('cuza_abdication_carol').trigger(s, 'WAL'), false);
  assert.equal(eventById('cuza_secularization').trigger(s, 'WAL'), false);
  formNation(s, ['WAL', 'MOL'], 'ROM');
  assert.equal(eventById('cuza_abdication_carol').trigger(s, 'ROM'), true);

  const s2 = createGame('WAL', 5);
  s2.date = { y: 1860, m: 6, d: 1 };
  assert.equal(eventById('oil_discovery').trigger(s2, 'WAL'), false);
  s2.date = { y: 1886, m: 6, d: 1 };
  assert.equal(eventById('ploiesti_oil_boom').trigger(s2, 'WAL'), false);

  for (const id of ['harvest_failure', 'cholera_outbreak', 'danube_flood']) {
    const e = eventById(id);
    assert.ok(e.cooldownYears >= 8 && e.maxFires <= 3, `${id} cooldown ${e.cooldownYears} maxFires ${e.maxFires}`);
  }
});

test('settleWeek survives a locally-formed nation not yet in a market', () => {
  // ai/events formNation fallbacks copy a template nation (preset
  // marketId, not in the market member list); ensureMarkets' fast path
  // used to skip the rebuild and settleWeek crashed on marketByNation.
  const s = createGame(null, 11);
  settleWeek(s);
  const rom = JSON.parse(JSON.stringify(s.nations.WAL));
  rom.id = 'ROM'; rom.name = 'Romania'; rom.alive = true;
  s.nations.ROM = rom;
  s.nations.WAL.alive = false; s.nations.MOL.alive = false;
  for (const p of Object.values(s.provinces)) {
    if (p.owner === 'WAL' || p.owner === 'MOL') { p.owner = 'ROM'; p.controller = 'ROM'; }
  }
  assert.equal(s.markets[rom.marketId].members.includes('ROM'), false);
  settleWeek(s);
  assert.equal(s.markets[s.nations.ROM.marketId].members.includes('ROM'), true);
  assert.ok(s.nations.ROM.gdp > 0);
});
