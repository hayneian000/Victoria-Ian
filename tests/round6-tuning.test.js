import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, rankings, queueColonization, settleWeek } from '../src/sim.js';
import { initArmies } from '../src/military.js';
import { initDiplomacy } from '../src/diplomacy.js';

function world(seed = 11) {
  const s = createGame(null, seed); initArmies(s); initDiplomacy(s); return s;
}

test('R6: 1836 GDP priming - Qing largest but not 15x Britain', () => {
  const s = world();
  const qin = s.nations.QIN.gdp, gbr = s.nations.GBR.gdp;
  assert.ok(qin > gbr, `Qing ${qin} should prime above Britain ${gbr}`);
  assert.ok(qin / gbr < 5, `Qing/Britain GDP ratio ${qin / gbr} should be < 5`);
});

test('R6: marketed-share GDP - a settled week keeps Qing GDP sane', () => {
  const s = world();
  for (let i = 0; i < 8; i++) settleWeek(s);
  assert.ok(s.nations.QIN.gdp < 90000, `Qing GDP ${s.nations.QIN.gdp}`);
  assert.ok(s.nations.NLD.gdp < s.nations.GBR.gdp * 1.6,
    `NLD ${s.nations.NLD.gdp} vs GBR ${s.nations.GBR.gdp}`);
});

test('R6: rank formula - Netherlands not top-4 at start, Austria top-8', () => {
  const s = world();
  const ranks = rankings(s);
  const rankOf = (id) => ranks.find((r) => r.id === id)?.rank ?? 99;
  assert.ok(rankOf('AUS') <= 8, `Austria rank ${rankOf('AUS')}`);
  assert.ok(rankOf('NLD') > 4, `Netherlands rank ${rankOf('NLD')}`);
  assert.ok(rankOf('GBR') <= 3 && rankOf('FRA') <= 4);
});

test('R6: colonization range parity - Wallachia cannot colonize the Americas in 1851', () => {
  const s = world();
  s.date.y = 1851; // past the Americas frontier gate, range rule is what binds
  const unc = Object.values(s.provinces).find((p) => p.owner === 'UNC' && p.region === 'americas' && p.coastal);
  assert.ok(unc, 'an uncolonized American coastal province exists');
  const res = queueColonization(s, 'WAL', unc.id);
  assert.equal(res.ok, false, res.msg);
  assert.match(res.msg, /expedition range|frontier|foothold/);
});
