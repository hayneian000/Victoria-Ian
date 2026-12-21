// Regression tests: GER/ITA unification-then-collapse tuning (round 2).
// Concrete bugs: formNation dropped truces/pacts (successor could be
// re-attacked through a predecessor's truce), left self-wars between
// absorbed predecessors, and reset infamy/mobilization; ai.js formation
// re-merged already-formed nations through a stale owned() cache.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, formNation } from '../src/sim.js';
import { objectiveInfo } from '../src/ai.js';

test('formNation: truces and pacts of predecessors bind the successor', () => {
  const s = createGame(null, 14);
  s.truces = [{ a: 'FRA', b: 'PRU', untilDay: s.day + 5 * 365 }];
  s.pacts = [
    { id: 'p1', type: 'defensive', a: 'PRU', b: 'AUS', sinceDay: 0 },
    { id: 'p2', type: 'defensive', a: 'BAV', b: 'SAX', sinceDay: 0 }, // both absorbed
    { id: 'p3', type: 'guarantee', a: 'GBR', b: 'HAN', sinceDay: 0 },
  ];
  s.nations.PRU.infamy = 9;
  s.nations.PRU.mobilized = true;
  const res = formNation(s, ['PRU', 'BAV', 'SAX', 'HAN', 'WUR'], 'GER');
  assert.ok(res.ok, res.msg);
  // France's truce with Prussia now protects Germany.
  assert.ok(s.truces.some(t =>
    ((t.a === 'FRA' && t.b === 'GER') || (t.a === 'GER' && t.b === 'FRA')) &&
    t.untilDay > s.day), JSON.stringify(s.truces));
  // Defensive pact re-points to GER; intra-German pact dissolves.
  assert.ok(s.pacts.some(p => p.type === 'defensive' &&
    ((p.a === 'GER' && p.b === 'AUS') || (p.a === 'AUS' && p.b === 'GER'))));
  assert.ok(s.pacts.some(p => p.type === 'guarantee' && p.a === 'GBR' && p.b === 'GER'));
  assert.ok(!s.pacts.some(p => p.a === p.b), 'no self-pacts');
  // Continuity, not a clean slate.
  assert.equal(s.nations.GER.infamy, 9);
  assert.equal(s.nations.GER.mobilized, true);
  assert.ok(s.nations.GER.prestige <= 150);
});

test('formNation: war between absorbed predecessors does not become a self-war', () => {
  const s = createGame(null, 14);
  s.wars = [{
    id: 'warX', attackers: ['SAR'], defenders: ['PAP'],
    goals: [{ nation: 'SAR', type: 'annex_state', target: 'PAP', state: 'Latium' }],
    score: { SAR: 5, PAP: -5 }, startDay: 0, battles: [],
  }];
  const res = formNation(s, ['SAR', 'PAP', 'TUS', 'SIC'], 'ITA');
  assert.ok(res.ok, res.msg);
  assert.ok(!s.wars.some(w => w.attackers.includes('ITA') && w.defenders.includes('ITA')),
    'ITA must not be at war with itself');
});

test('objectiveInfo: concert reluctance covers GER/ITA cores, with exceptions', () => {
  const s = createGame(null, 14);
  // Materialize GER/ITA as living nations with their core provinces.
  formNation(s, ['PRU', 'BAV', 'SAX', 'HAN', 'WUR'], 'GER');
  formNation(s, ['SAR', 'PAP', 'TUS', 'SIC'], 'ITA');
  s.date = { y: 1885, m: 1, d: 1 };
  const rus = objectiveInfo(s, s.nations.RUS, 'GER');
  assert.ok(rus && rus.minRatio >= 2 && rus.probMult <= 0.1,
    `Russia vs Germany should be reluctant, got ${JSON.stringify(rus)}`);
  const spa = objectiveInfo(s, s.nations.SPA, 'ITA');
  assert.ok(spa && spa.minRatio >= 2 && spa.probMult <= 0.1,
    `Spain vs Italy should be reluctant, got ${JSON.stringify(spa)}`);
  // Runaway Germany forfeits protection: GP balancing is allowed.
  s.nations.GER.infamy = 30;
  const balance = objectiveInfo(s, s.nations.RUS, 'GER');
  assert.ok(balance && balance.minRatio < 1 && balance.probMult >= 0.9,
    `runaway GER should invite balancing, got ${JSON.stringify(balance)}`);
  s.nations.GER.infamy = 0;
  // Historical window: France vs Germany in 1870 is a plausible war.
  s.date = { y: 1870, m: 1, d: 1 };
  const fra1870 = objectiveInfo(s, s.nations.FRA, 'GER');
  assert.ok(fra1870 && fra1870.minRatio < 1,
    `1870 Franco-German war should stay plausible, got ${JSON.stringify(fra1870)}`);
});

test('formNation: unification restructures predecessor debt instead of instant default', () => {
  const s = createGame(null, 12);
  s.nations.SAR.treasury = -2400;
  s.nations.SIC.treasury = -600;
  const res = formNation(s, ['SAR', 'SIC', 'TUS'], 'ITA');
  assert.ok(res.ok, res.msg);
  assert.ok(s.nations.ITA.treasury >= -350, `treasury=${s.nations.ITA.treasury}`);
});
