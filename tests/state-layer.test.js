// Round 2 wave B: state layer (aggregates, contiguity, incorporation,
// state qualification pools), late-game techs/PMs/events, prestige/tech
// compression sanity.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PROVINCES, TECHS, BUILDINGS, neighborsOf } from '../src/data.js';
import {
  createGame, settleWeek, settleMonth, rankings, stateStats, statesOf,
  stateProvinces, incorporateState, incorporationCap, incorporationOf,
  diffusionBonus, setProductionMethod, serialize, deserialize,
} from '../src/sim.js';
import { EVENTS, eventById } from '../src/events.js';

test('state groupings: counts, contiguity, no name collisions across oceans', () => {
  const states = new Map();
  for (const p of PROVINCES) {
    assert.ok(p.state, `${p.id} has no state grouping`);
    if (!states.has(p.state)) states.set(p.state, []);
    states.get(p.state).push(p);
  }
  // Honest scale: 325 provinces / 242 states, not the 700/3,500 north star.
  assert.equal(PROVINCES.length, 325);
  assert.equal(states.size, 242);
  // Every state is contiguous over land adjacency (BFS within the state),
  // so annex_state takes one coherent territory.
  for (const [name, provs] of states) {
    const ids = new Set(provs.map((p) => p.id));
    const seen = new Set([provs[0].id]);
    const queue = [provs[0].id];
    while (queue.length) {
      const cur = queue.pop();
      for (const nb of neighborsOf(cur)) {
        if (ids.has(nb) && !seen.has(nb)) { seen.add(nb); queue.push(nb); }
      }
    }
    assert.equal(seen.size, ids.size, `state ${name} is not contiguous`);
  }
  // The Georgia collision (Atlanta vs Tiflis) must not recur: a state name
  // never spans two macro-regions.
  const macro = { europe: 'europe', germany: 'europe', italy: 'europe', balkans: 'europe', romania: 'europe' };
  for (const [name, provs] of states) {
    const regions = new Set(provs.map((p) => macro[p.region] || p.region));
    assert.equal(regions.size, 1, `state ${name} spans regions ${[...regions]}`);
  }
});

test('stateStats aggregates pop/GDP/industry/SoL/radicals; split states break down by owner', () => {
  const s = createGame('GBR', 1836);
  settleWeek(s);
  const england = stateStats(s, 'England', 'GBR');
  assert.equal(england.provinceCount, 3);
  assert.equal(england.pop, stateProvinces(s, 'England').reduce((a, p) => a + p.pop, 0));
  assert.ok(england.gdp > 0, 'GDP from weekly value added');
  assert.ok(england.industry > 0 && england.employment > 0 && england.employment <= 1);
  assert.ok(england.sol > 0 && england.literacy > 40);
  assert.equal(england.incorporation, 1);
  assert.ok(england.professions.craftsmen > 0);
  // Serbia is split OTT/SRB in 1836: whole-state and per-owner views differ.
  const serbiaAll = stateStats(s, 'Serbia');
  assert.ok(Object.keys(serbiaAll.owners).length >= 2);
  const serbiaSrb = stateStats(s, 'Serbia', 'SRB');
  assert.ok(serbiaSrb.provinceCount < serbiaAll.provinceCount);
  assert.equal(stateStats(s, 'No Such State'), null);
  const gbrStates = statesOf(s, 'GBR');
  assert.ok(gbrStates.length >= 5 && gbrStates[0].pop >= gbrStates[1].pop);
  // State GDP sums to (most of) national GDP.
  const stateGdp = gbrStates.reduce((a, x) => a + x.gdp, 0);
  assert.ok(Math.abs(stateGdp - s.nations.GBR.gdp) / s.nations.GBR.gdp < 0.05,
    `state GDP ${stateGdp} vs nation ${s.nations.GBR.gdp}`);
});

test('incorporation: colonies/distant provinces start low, cap by distance, annexation resets, decision raises', () => {
  const s = createGame('GBR', 1836);
  assert.equal(incorporationOf(s.provinces.london), 1);
  const cape = Object.values(s.provinces).find((p) => p.state === 'Cape Colony');
  assert.ok(incorporationOf(cape) < 0.65, `Cape incorporation ${cape.incorporation}`);
  assert.ok(incorporationCap(s, cape) < 0.75, 'overseas cap stays colonial');
  // Market access and fiscal reach suffer while unincorporated.
  settleWeek(s);
  const accessLow = cape.marketAccess;
  cape.incorporation = 1;
  settleWeek(s);
  assert.ok(cape.marketAccess > accessLow, 'incorporation raises market access');
  assert.ok(s.nations.GBR._incorporationCost >= 0);
  // Annexation (owner change by any path) resets incorporation next month.
  const target = s.provinces.paris;
  target.incorporation = 1;
  target.owner = 'GBR'; target.controller = 'GBR';
  settleMonth(s);
  assert.ok(incorporationOf(target) <= 0.36, `annexed incorporation ${target.incorporation}`);
  // Passive drift raises it again over time.
  const before = incorporationOf(target);
  for (let i = 0; i < 24; i++) settleMonth(s);
  assert.ok(incorporationOf(target) > before, 'passive incorporation drift');
  // Decision API: costs treasury, raises incorporation, rejects when done/broke.
  s.nations.GBR.treasury = 100000;
  const res = incorporateState(s, 'GBR', target.state);
  assert.ok(res.ok && res.cost > 0 && res.incorporation > before);
  s.nations.GBR.treasury = 0;
  assert.equal(incorporateState(s, 'GBR', 'Cape Colony').ok, false);
  assert.equal(incorporateState(s, 'GBR', 'England').ok, false, 'already incorporated');
  assert.equal(incorporateState(s, 'GBR', 'Atlantis').ok, false);
});

test('state qualification pool: clerks fill from the state, not just the province', () => {
  const s = createGame('GBR', 1836);
  // Strip Manchester of clerks; London/Liverpool keep theirs. With a
  // province-only fill Manchester buildings would starve for clerks.
  const manchester = s.provinces.manchester;
  manchester.professions.clerks = 0;
  for (let i = 0; i < 8; i++) settleWeek(s);
  const employments = Object.values(manchester.buildings).map((b) => b.employment);
  assert.ok(Math.max(...employments) > 0.35,
    `Manchester employment collapsed without local clerks: ${employments}`);
});

test('late techs exist, chain correctly, and gate late PMs; nothing post-1900', () => {
  for (const id of ['internal_combustion', 'chemical_industry', 'germ_theory',
    'smokeless_powder', 'compulsory_education', 'electricity', 'telephone',
    'battleships', 'quick_firing_artillery', 'machine_guns', 'bolt_action_rifles',
    'socialism', 'suffrage_movement', 'oil_refining']) {
    assert.ok(TECHS[id], `missing late tech ${id}`);
  }
  assert.ok(TECHS.automobiles.prereq.includes('internal_combustion'));
  assert.ok(TECHS.medicine.prereq.includes('germ_theory'));
  assert.ok(!TECHS.dreadnoughts && !TECHS.tanks && !TECHS.military_aviation);
  const pmTech = (bid, pmId) => BUILDINGS[bid].pms.find((p) => p.id === pmId)?.tech;
  assert.equal(pmTech('oil_refinery', 'petrol_cracking'), 'internal_combustion');
  assert.equal(pmTech('chemical_works', 'fertilizer_works'), 'chemical_industry');
  assert.equal(pmTech('arms_factory', 'smokeless_shells'), 'smokeless_powder');
  assert.equal(pmTech('vehicle_works', 'motor_cars'), 'automobiles');
  assert.equal(pmTech('electrical_works', 'dynamos_motors'), 'electricity');
  assert.equal(pmTech('food_industry', 'canning'), 'refrigeration');
  // PM availability is actually gated by the tech in sim.
  const s = createGame('GBR', 1836);
  const prov = Object.values(s.provinces).find((p) => p.owner === 'GBR' && p.buildings.arms_factory)
    || s.provinces.london;
  prov.buildings.arms_factory = { level: 1, pm: 'muskets', employment: 0.8, profit: 0 };
  s.nations.GBR.techs = s.nations.GBR.techs.filter((t) => t !== 'smokeless_powder');
  const denied = setProductionMethod(s, prov.id, 'arms_factory', 'smokeless_shells');
  assert.equal(denied.ok, false, 'smokeless PM without tech must be refused');
  s.nations.GBR.techs.push('smokeless_powder');
  assert.equal(setProductionMethod(s, prov.id, 'arms_factory', 'smokeless_shells').ok, true);
});

test('late events: present, guarded by date/nation, choices apply cleanly', () => {
  const s = createGame(null, 1836);
  const late = {
    fashoda_1898: ['FRA', 1898], usa_splendid_little_war_1898: ['USA', 1898],
    fra_dreyfus_affair: ['FRA', 1895], rus_witte_industrialization: ['RUS', 1895],
    ger_naval_laws_1898: ['GER', 1898], jpn_triple_intervention: ['JPN', 1896],
    aus_badeni_crisis_1897: ['AUS', 1897], rom_constitutional_era: ['WAL', 1895],
  };
  for (const [id, [nation, year]] of Object.entries(late)) {
    const e = eventById(id);
    assert.ok(e, `missing event ${id}`);
    s.date = { y: 1836, m: 6, d: 1 };
    assert.equal(!!e.trigger(s, nation), false, `${id} must not fire in 1836`);
    s.date = { y: year, m: 6, d: 1 };
    if (id === 'ger_naval_laws_1898' && !s.nations.GER?.alive) continue; // formable
    if (id === 'rom_constitutional_era') {
      // ROM is formable (absent at start); an independent Wallachia holding
      // Bucharest is the same constitutional-era state for the trigger.
      s.nations.WAL.suzerain = null;
    }
    assert.equal(!!e.trigger(s, nation), true, `${id} should fire in ${year}`);
    for (const choice of e.choices) {
      const text = choice.effects(s, nation);
      assert.equal(typeof text, 'string', `${id} choice returns text`);
    }
  }
  // Fashoda is FRA/GBR only.
  s.date = { y: 1898, m: 6, d: 1 };
  assert.equal(!!eventById('fashoda_1898').trigger(s, 'RUS'), false);
  assert.ok(EVENTS.length >= 200, `events=${EVENTS.length}`);
});

test('prestige/tech compression: 1836 rankings plausible, diffusion helps laggards', () => {
  const s = createGame(null, 1836);
  settleWeek(s);
  const top = rankings(s).slice(0, 8).map((r) => r.id);
  assert.equal(top[0], 'GBR');
  assert.ok(top.includes('FRA') && top.indexOf('FRA') <= 3, `France top-3, got ${top}`);
  for (const minor of ['BEL', 'NLD', 'SWE', 'WAL', 'MOL', 'GRE', 'SRB']) {
    assert.ok(!top.includes(minor), `${minor} must not be top-8 in 1836: ${top}`);
  }
  // A laggard neighbour gets a real diffusion bonus for a held tech;
  // a leader researching the frontier does not.
  const walBonus = diffusionBonus(s, 'WAL', 'steam_engine');
  assert.ok(walBonus > 0.1, `WAL diffusion bonus ${walBonus}`);
  assert.ok(diffusionBonus(s, 'GBR', 'automobiles') < walBonus);
  // Prestige decay: an inflated minor drifts down toward its target.
  s.nations.BEL.prestige = 140;
  for (let i = 0; i < 12; i++) settleMonth(s);
  assert.ok(s.nations.BEL.prestige < 110, `BEL prestige decayed to ${s.nations.BEL.prestige}`);
  assert.ok(s.nations.FRA.prestige > 60, 'France keeps great-power prestige');
});

test('save/load round-trip preserves incorporation; legacy saves default it', () => {
  const s = createGame('GBR', 1836);
  settleWeek(s);
  const cape = Object.values(s.provinces).find((p) => p.state === 'Cape Colony');
  const before = cape.incorporation;
  const loaded = deserialize(serialize(s));
  assert.equal(loaded.provinces[cape.id].incorporation, before);
  const legacy = JSON.parse(serialize(s));
  delete legacy.provinces[cape.id].incorporation;
  delete legacy.provinces[cape.id]._ownerSeen;
  const migrated = deserialize(JSON.stringify(legacy));
  assert.ok(migrated.provinces[cape.id].incorporation > 0);
  settleMonth(migrated); // must not crash or reset on missing _ownerSeen
  assert.ok(migrated.provinces[cape.id].incorporation > 0);
});
