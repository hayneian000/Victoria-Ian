// Era gates for named generals: no commander before max(from, born+18),
// none after died (death year itself allowed). Regression for Carol I
// (b.1839) commanding Wallachia in 1836 and Wellington (d.1852)
// potentially commanding in 1890.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GENERALS } from '../src/data.js';
import {
  availableGenerals, assignGeneral, pruneInvalidGenerals,
  generalEraOk, generalUnavailableReason, initArmies, tickMilitary,
} from '../src/military.js';
import { createGame } from '../src/sim.js';

// Minimal state: availableGenerals/assignGeneral/prune only need the
// military tables, a date, and armies.
function stateAt(year, armies = {}) {
  return {
    date: { y: year, m: 1, d: 1 }, day: (year - 1836) * 365, nextId: 1,
    armies, fleets: {}, wars: [], battles: {}, truces: [], relations: {},
    notifications: [], nations: {}, provinces: {}, player: 'WAL',
  };
}
function army(id, nation, general = null) {
  return {
    id, nation, province: 'bucharest', name: `${nation} Army`, general,
    brigades: [{ type: 'infantry', strength: 3000, org: 50 }],
    move: null, inBattle: null, stance: 'normal',
  };
}
const ids = (state, nation) => availableGenerals(state, nation).map((g) => g.id);

test('every general has sane born/died/from years', () => {
  assert.ok(Object.keys(GENERALS).length >= 30, 'pool present');
  for (const [id, g] of Object.entries(GENERALS)) {
    assert.ok(Number.isInteger(g.born), `${id} born`);
    assert.ok(Number.isInteger(g.died), `${id} died`);
    assert.ok(g.born < g.died, `${id} born ${g.born} < died ${g.died}`);
    // No documented exceptions: `from` is never before adulthood.
    assert.ok(g.from >= g.born + 18, `${id} from ${g.from} >= born+18 ${g.born + 18}`);
    assert.ok(g.from <= g.died, `${id} from ${g.from} <= died ${g.died}`);
  }
});

test('sweep 1836-1900: nobody available before born+18/from or after died', () => {
  for (let year = 1836; year <= 1900; year++) {
    const state = stateAt(year);
    const nations = new Set(Object.values(GENERALS).flatMap((g) => g.nations));
    for (const nation of nations) {
      for (const g of availableGenerals(state, nation)) {
        assert.ok(year >= g.born + 18, `${g.id} available ${year} before born+18 (${g.born})`);
        assert.ok(year >= g.from, `${g.id} available ${year} before from ${g.from}`);
        assert.ok(year <= g.died, `${g.id} available ${year} after died ${g.died}`);
      }
    }
    // And the converse: everyone in-era and unassigned is offered.
    for (const [id, g] of Object.entries(GENERALS)) {
      const inEra = year >= Math.max(g.from, g.born + 18) && year <= g.died;
      assert.equal(generalEraOk(g, year), inEra, `${id} era in ${year}`);
      if (inEra) assert.ok(ids(state, g.nation).includes(id), `${id} offered to ${g.nation} in ${year}`);
    }
  }
});

test('Carol I: not in 1836 Wallachia, available to Romania from 1866', () => {
  assert.ok(!ids(stateAt(1836), 'WAL').includes('carol_i'));
  assert.ok(!ids(stateAt(1836), 'MOL').includes('carol_i'));
  assert.ok(!ids(stateAt(1865), 'ROM').includes('carol_i'));
  assert.ok(ids(stateAt(1866), 'ROM').includes('carol_i'));
  // WAL/MOL have no named general in 1836 (Magheru is 1848) - acceptable.
  assert.deepEqual(ids(stateAt(1836), 'WAL'), []);
  assert.deepEqual(ids(stateAt(1836), 'MOL'), []);
  assert.ok(ids(stateAt(1848), 'WAL').includes('magheru'));
});

test('death gate: Wellington commands in 1852, never 1853+', () => {
  assert.ok(ids(stateAt(1836), 'GBR').includes('wellington'));
  assert.ok(ids(stateAt(1852), 'GBR').includes('wellington'), 'death year allowed');
  for (const year of [1853, 1870, 1890, 1900])
    assert.ok(!ids(stateAt(year), 'GBR').includes('wellington'), `no Wellington in ${year}`);
  // Other spot checks across the pool.
  assert.ok(!ids(stateAt(1844), 'GRE').includes('kolokotronis')); // d.1843
  assert.ok(ids(stateAt(1844), 'SWE').includes('bernadotte')); // d.1844
  assert.ok(!ids(stateAt(1845), 'SWE').includes('bernadotte'));
  assert.ok(ids(stateAt(1900), 'OTT').includes('osman_pasha')); // d.1900
  assert.ok(ids(stateAt(1891), 'GER').includes('moltke')); // d.1891
  assert.ok(!ids(stateAt(1892), 'GER').includes('moltke'));
});

test('1836 pools: majors have plausible commanders', () => {
  const s = stateAt(1836);
  for (const nation of ['GBR', 'FRA', 'PRU', 'AUS', 'RUS', 'SPA', 'BEL', 'SWE', 'GRE', 'EGY'])
    assert.ok(ids(s, nation).length >= 1, `${nation} has an 1836 general`);
  assert.ok(ids(s, 'GBR').includes('wellington'));
  assert.ok(ids(s, 'AUS').includes('radetzky'));
});

test('assignGeneral rejects too-young, not-yet-of-rank, and dead generals', () => {
  const s1836 = stateAt(1836, { a1: army('a1', 'WAL') });
  const young = assignGeneral(s1836, 'a1', 'carol_i');
  assert.equal(young.ok, false);
  assert.match(young.msg, /born in 1839/);
  assert.equal(s1836.armies.a1.general, null);

  // Of age but before `from` rank gate (Magheru b.1804, from 1848).
  const rank = assignGeneral(s1836, 'a1', 'magheru');
  assert.equal(rank.ok, false);
  assert.match(rank.msg, /available from 1848/);

  const s1890 = stateAt(1890, { a2: army('a2', 'GBR') });
  const dead = assignGeneral(s1890, 'a2', 'wellington');
  assert.equal(dead.ok, false);
  assert.match(dead.msg, /died in 1852/);
  assert.equal(s1890.armies.a2.general, null);

  // In-era assignment still works, incl. in the death year.
  const s1852 = stateAt(1852, { a3: army('a3', 'GBR') });
  assert.ok(assignGeneral(s1852, 'a3', 'wellington').ok);
  assert.equal(generalUnavailableReason(GENERALS.wellington, 1852), null);
});

test('pruneInvalidGenerals relieves Carol I from an 1836 army (old save)', () => {
  const s = stateAt(1836, {
    a1: army('a1', 'WAL', 'carol_i'),
    a2: army('a2', 'GBR', 'wellington'), // in era: untouched
    a3: army('a3', 'FRA', 'no_such_general'),
  });
  const pruned = pruneInvalidGenerals(s);
  assert.equal(s.armies.a1.general, null);
  assert.equal(s.armies.a2.general, 'wellington');
  assert.equal(s.armies.a3.general, null);
  assert.deepEqual(pruned.map((p) => p.generalId).sort(), ['carol_i', 'no_such_general']);
  assert.match(pruned.find((p) => p.generalId === 'carol_i').reason, /1839/);
  // Idempotent.
  assert.deepEqual(pruneInvalidGenerals(s), []);
});

test('prune on initArmies (save load) and tickMilitary (death in post)', () => {
  const s = createGame('WAL', 1836);
  initArmies(s);
  const wal = Object.values(s.armies).find((a) => a.nation === 'WAL');
  wal.general = 'carol_i'; // simulate a pre-gate save
  initArmies(s); // existing-armies path prunes
  assert.equal(wal.general, null, 'Carol relieved on load');

  const gbr = Object.values(s.armies).find((a) => a.nation === 'GBR');
  gbr.general = 'wellington';
  s.date.y = 1853; // Wellington died in 1852
  tickMilitary(s);
  assert.equal(gbr.general, null, 'Wellington relieved after his death year');
});

test('fresh 1836 game: no assigned general is out of era', () => {
  const s = createGame('WAL', 1836);
  initArmies(s);
  for (const a of Object.values(s.armies)) {
    if (!a.general) continue;
    assert.ok(generalEraOk(GENERALS[a.general], 1836),
      `${a.general} commanding ${a.nation} in 1836`);
  }
  const walGenerals = Object.values(s.armies)
    .filter((a) => a.nation === 'WAL' || a.nation === 'MOL')
    .map((a) => a.general).filter(Boolean);
  assert.deepEqual(walGenerals, [], 'no Carol I (or anyone) leading WAL/MOL in 1836');
});
