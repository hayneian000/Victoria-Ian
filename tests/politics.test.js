// Politics depth tests (round 2 WS3): movements from conditions, escalation
// + concede/repress/ignore, parties/elections/government law support,
// companies HQ/prosperity/expansion, revolution -> secession/civil war,
// save/load + legacy migration.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, settleMonth, serialize, deserialize, charterCompany, lawSupport, formNation } from '../src/sim.js';
import {
  settlePoliticsMonthly, respondToMovement, holdElection, partyLawSupport,
  expandCompany, companyEffect, companyThroughputBonus, companiesOf,
  movementTargets, movementStage, resolveRevolutions, revolutionProvinces,
} from '../src/politics.js';
import { initArmies, declareWar, atWar } from '../src/military.js';

function scriptedAbsolutist() {
  const s = createGame('RUS', 42);
  const n = s.nations.RUS;
  n.laws.governance = 'absolute_monarchy';
  n.laws.voting = 'no_voting';
  n.literacy = 68; n.radicals = 38; n.solAvg = 10.5;
  n.igs.intelligentsia = { clout: 26, approval: -42 };
  n.igs.industrialists = { clout: 18, approval: -25 };
  n.igs.trade_unions = { clout: 12, approval: -35 };
  for (const p of Object.values(s.provinces)) if (p.owner === 'RUS') { p.radicals = 38; p.literacy = 68; p.sol = 10.5; }
  return s;
}

test('movement forms from conditions and grows monthly', () => {
  const s = scriptedAbsolutist();
  const { targets } = movementTargets(s, s.nations.RUS,
    Object.values(s.provinces).filter((p) => p.owner === 'RUS'));
  assert.ok(targets.liberalism > 45, `liberal target ${targets.liberalism}`);
  assert.ok(targets.chartism > 25, `suffrage target ${targets.chartism}`);
  settlePoliticsMonthly(s);
  const mv = s.nations.RUS.movements.find((m) => m.type === 'liberalism');
  assert.ok(mv, 'liberal movement formed from conditions, no event needed');
  assert.ok(mv.demand.length > 3, 'movement has a concrete demand');
  const first = mv.strength;
  for (let i = 0; i < 11; i++) settlePoliticsMonthly(s);
  assert.ok(mv.strength > first + 8, `strength grows ${first} -> ${mv.strength}`);
  assert.ok(['protest', 'strike', 'crisis'].includes(mv.stage), `stage ${mv.stage}`);
});

test('abolitionist movement tracks slavery presence', () => {
  const s = createGame('USA', 7);
  settlePoliticsMonthly(s);
  const mv = s.nations.USA.movements.find((m) => m.type === 'abolitionism');
  assert.ok(mv && mv.strength > 5, 'abolitionism under slavery');
  s.nations.USA.laws.slavery = 'abolition';
  for (const p of Object.values(s.provinces)) if (p.owner === 'USA') p.professions.slaves = 0;
  const { targets } = movementTargets(s, s.nations.USA,
    Object.values(s.provinces).filter((p) => p.owner === 'USA'));
  assert.equal(targets.abolitionism, 0, 'no slavery, no abolitionist target');
});

test('escalation stages and concede enacts the demand law in crisis', () => {
  assert.equal(movementStage(10), 'organizing');
  assert.equal(movementStage(30), 'protest');
  assert.equal(movementStage(55), 'strike');
  assert.equal(movementStage(72), 'crisis');
  assert.equal(movementStage(90), 'revolution_risk');
  const s = scriptedAbsolutist();
  s.nations.RUS.treasury = 5000;
  settlePoliticsMonthly(s);
  const mv = s.nations.RUS.movements.find((m) => m.type === 'liberalism');
  mv.strength = 78; mv.stage = 'crisis';
  const radicalsBefore = s.provinces[s.nations.RUS.capital].radicals;
  const res = respondToMovement(s, 'RUS', 'liberalism', 'concede');
  assert.ok(res.ok, res.msg);
  assert.equal(s.nations.RUS.laws.governance, 'constitutional_monarchy', 'crisis concession enacts at once');
  assert.ok(mv.strength < 55, `strength falls to ${mv.strength}`);
  assert.ok(s.provinces[s.nations.RUS.capital].radicals < radicalsBefore, 'radicals calm');
  assert.ok(s.nations.RUS.treasury < 5000, 'concession costs money');
});

test('repress cuts strength but radicalises; ignore lets it grow', () => {
  const s = scriptedAbsolutist();
  s.nations.RUS.treasury = 5000;
  settlePoliticsMonthly(s);
  const mv = s.nations.RUS.movements.find((m) => m.type === 'liberalism');
  mv.strength = 58; mv.stage = 'strike'; mv.lastResponseDay = -9999;
  const cap = s.provinces[s.nations.RUS.capital];
  const radicalsBefore = cap.radicals;
  const res = respondToMovement(s, 'RUS', 'liberalism', 'repress');
  assert.ok(res.ok && !res.backfire, res.msg);
  assert.ok(mv.strength <= 40, `strength ${mv.strength}`);
  assert.ok(cap.radicals > radicalsBefore, 'radicalism rises under repression');
  assert.ok(mv.repression > 0, 'backlash recorded');
  // Ignore: free now, growth later.
  const s2 = scriptedAbsolutist();
  settlePoliticsMonthly(s2);
  const mv2 = s2.nations.RUS.movements.find((m) => m.type === 'liberalism');
  mv2.strength = 40; mv2.lastResponseDay = -9999;
  const res2 = respondToMovement(s2, 'RUS', 'liberalism', 'ignore');
  assert.ok(res2.ok);
  assert.equal(mv2.strength, 45);
  assert.ok(mv2.ignoredUntil > s2.day);
});

test('AI government answers a crisis movement', () => {
  const s = createGame('GBR', 11); // player GBR; FRA is AI
  const fra = s.nations.FRA;
  fra.treasury = 6000;
  fra.movements = [{ type: 'liberalism', strength: 76, stage: 'crisis', demand: 'a constitution',
    monthsAtStage: 0, repression: 0, lastResponseDay: -9999, ignoredUntil: 0, revolutionCooldownUntil: 0 }];
  settlePoliticsMonthly(s);
  const mv = fra.movements.find((m) => m.type === 'liberalism');
  assert.ok(mv.lastResponseDay === s.day || fra.laws.governance === 'constitutional_monarchy',
    'AI responded (concede/repress/ignore recorded)');
});

test('election seats a government; platform bends law support', () => {
  const s = createGame('GBR', 5);
  const n = s.nations.GBR;
  const baseline = JSON.parse(JSON.stringify(n.igs));
  // Conservative landslide.
  n.igs.landowners = { clout: 55, approval: 30 };
  n.igs.clergy = { clout: 30, approval: 25 };
  n.igs.military = { clout: 28, approval: 20 };
  n.igs.industrialists = { clout: 3, approval: -10 };
  n.igs.intelligentsia = { clout: 3, approval: -10 };
  n.igs.trade_unions = { clout: 2, approval: -10 };
  n.igs.rural_folk = { clout: 4, approval: 0 };
  n.igs.petite_bourgeoisie = { clout: 3, approval: 0 };
  const e1 = holdElection(s, 'GBR');
  assert.ok(e1.ok && e1.winner === 'conservative', JSON.stringify(e1));
  assert.equal(n.government.partyId, 'conservative');
  assert.ok(n.parties.find((p) => p.id === 'conservative').inGovernment);
  assert.ok(n.parties.some((p) => !p.inGovernment), 'opposition exists');
  assert.ok(n.parties.every((p) => p.platform && p.name), 'named parties with platforms');
  n.igs = JSON.parse(JSON.stringify(baseline));
  const supportUnderCons = lawSupport(s, 'GBR', 'trade', 'free_trade');
  const partyTermCons = partyLawSupport(s, n, 'trade', 'free_trade');
  // Liberal landslide.
  n.igs.industrialists = { clout: 55, approval: 30 };
  n.igs.intelligentsia = { clout: 34, approval: 25 };
  n.igs.petite_bourgeoisie = { clout: 26, approval: 20 };
  n.igs.landowners = { clout: 3, approval: -10 };
  n.igs.clergy = { clout: 2, approval: -10 };
  n.igs.military = { clout: 3, approval: 0 };
  n.igs.trade_unions = { clout: 4, approval: 0 };
  n.igs.rural_folk = { clout: 4, approval: 0 };
  const e2 = holdElection(s, 'GBR');
  assert.ok(e2.ok && e2.winner === 'liberal', JSON.stringify(e2));
  assert.equal(n.government.partyId, 'liberal', 'government changed hands');
  n.igs = JSON.parse(JSON.stringify(baseline));
  const supportUnderLib = lawSupport(s, 'GBR', 'trade', 'free_trade');
  assert.ok(partyLawSupport(s, n, 'trade', 'free_trade') > partyTermCons,
    'party term flips with government');
  assert.ok(supportUnderLib > supportUnderCons + 3,
    `law support constrained by government: ${supportUnderCons} -> ${supportUnderLib}`);
  // No franchise, no parties.
  const s2 = createGame('RUS', 5);
  settlePoliticsMonthly(s2);
  assert.equal(s2.nations.RUS.parties.length, 0);
  assert.equal(s2.nations.RUS.government, null);
});

test('company HQ, prosperity growth, expansion and effect', () => {
  const s = createGame('GBR', 5);
  s.nations.GBR.treasury = 20000;
  assert.ok(charterCompany(s, 'GBR', 'east_india_company').ok);
  const cs = s.nations.GBR.companyState.east_india_company;
  assert.ok(cs && cs.hq && s.provinces[cs.hq].owner === 'GBR', 'headquarters province chosen');
  assert.equal(cs.level, 1);
  // Feed the relevant industry and let prosperity climb.
  for (const p of Object.values(s.provinces)) {
    if (p.owner !== 'GBR') continue;
    p.buildings.textile_mill = { level: 4, pm: 'hand_looms', employment: 0.95, profit: 2.5 };
    p.buildings.plantation = { level: 3, pm: 'cotton_plantation', employment: 0.9, profit: 2 };
    p.marketAccess = 0.95;
  }
  const before = cs.prosperity;
  for (let i = 0; i < 18; i++) settlePoliticsMonthly(s);
  assert.ok(cs.prosperity > before + 8, `prosperity ${before} -> ${cs.prosperity}`);
  const effect1 = companyEffect(s, s.nations.GBR, 'east_india_company');
  assert.ok(effect1.throughput > 0.1, `throughput ${effect1.throughput}`);
  assert.ok(companyThroughputBonus(s, s.nations.GBR, 'textile_mill') > 0);
  assert.equal(companyThroughputBonus(s, s.nations.GBR, 'steel_mill'), 0);
  const treasuryBefore = s.nations.GBR.treasury;
  const expanded = expandCompany(s, 'GBR', 'east_india_company');
  assert.ok(expanded.ok && expanded.level === 2, expanded.msg);
  assert.ok(s.nations.GBR.treasury < treasuryBefore, 'expansion costs money');
  const effect2 = companyEffect(s, s.nations.GBR, 'east_india_company');
  assert.ok(effect2.throughput > effect1.throughput, 'expansion multiplies effect');
  assert.ok(companiesOf(s, 'GBR')[0].state.hq, 'companiesOf exposes HQ');
});

test('revolution trigger queues, then secession/civil war machinery fires', () => {
  const s = createGame('GBR', 9);
  initArmies(s);
  const ott = s.nations.OTT;
  ott.radicals = 55; ott.legitimacy = 8;
  ott.laws.religion_citizenship = 'state_religion';
  if (!ott.techs.includes('nationalism')) ott.techs.push('nationalism');
  for (const p of Object.values(s.provinces)) if (p.owner === 'OTT') p.radicals = 55;
  ott.movements = [{ type: 'separatism', strength: 93, stage: 'revolution_risk', demand: 'independence',
    monthsAtStage: 5, repression: 0, lastResponseDay: -9999, ignoredUntil: 0, revolutionCooldownUntil: 0 }];
  const provs = revolutionProvinces(s, ott, 'separatism');
  assert.ok(provs.length >= 1 && !provs.includes(ott.capital), `rebel provinces ${provs}`);
  settlePoliticsMonthly(s);
  assert.ok((s.pendingRevolutions || []).some((r) => r.nation === 'OTT'),
    'sustained revolution risk queues a revolution');
  const results = resolveRevolutions(s, { formNation, declareWar });
  assert.ok(results.length && results[0].ok, JSON.stringify(results));
  const rebel = results[0].rebel;
  assert.ok(s.nations[rebel]?.alive, `rebel state ${rebel} exists`);
  assert.ok(atWar(s, rebel, 'OTT'), 'civil war declared through military machinery');
  assert.ok(Object.values(s.provinces).some((p) => p.owner === rebel), 'rebels hold provinces');
});

test('save/load round-trip + legacy politics migration', () => {
  const s = createGame('GBR', 5);
  s.nations.GBR.treasury = 20000;
  charterCompany(s, 'GBR', 'east_india_company');
  settleMonth(s);
  const restored = deserialize(serialize(s));
  assert.ok(restored.nations.GBR.companyState.east_india_company.hq, 'company HQ survives save');
  assert.ok(restored.nations.GBR.parties.length >= 3, 'parties survive save');
  assert.ok(restored.nations.GBR.government?.partyId, 'government survives save');
  // Legacy shapes: bare movement, string government, bare company list.
  const legacy = JSON.parse(serialize(s));
  legacy.nations.USA.movements = [{ type: 'abolitionism', strength: 44 }];
  legacy.nations.GBR.government = 'Liberal Party';
  delete legacy.nations.GBR.companyState;
  const migrated = deserialize(JSON.stringify(legacy));
  const mv = migrated.nations.USA.movements[0];
  assert.equal(mv.stage, 'strike'); // strength 44; strike threshold lowered to 42 in QA fix round
  assert.ok(mv.demand.length > 3);
  assert.equal(migrated.nations.GBR.governmentParty, 'Liberal Party');
  assert.ok(migrated.nations.GBR.companyState.east_india_company.hq, 'company state rebuilt');
});
