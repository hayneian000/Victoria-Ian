// Round 5: building IO cards must reconcile with sim settlement.
// b._econ is the snapshot settleWeek computed with; buildingEconomics()
// is the preview helper (PM switch / hypothetical level 1). Prices are
// the owner's LOCAL market prices actually used in settlement.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, settleWeek, buildingEconomics, marketPrice, serialize, deserialize }
  from '../src/sim.js';
import { BUILDINGS, GOODS } from '../src/data.js';

const EPS = 1e-6;
function assertReconciles(econ, label) {
  const inSum = econ.inputs.reduce((s, l) => s + l.total, 0);
  const outSum = econ.outputs.reduce((s, l) => s + l.total, 0);
  assert.ok(Math.abs(inSum - econ.inputCost) < EPS, `${label} inputs sum`);
  assert.ok(Math.abs(outSum - econ.outputValue) < EPS, `${label} outputs sum`);
  for (const l of [...econ.inputs, ...econ.outputs]) {
    assert.ok(Math.abs(l.qty * l.price - l.total) < EPS, `${label} line ${l.good}`);
    assert.ok(l.qty >= 0 && l.price > 0, `${label} line ${l.good} sane`);
  }
  // Displayed identity: revenue - inputs - wages = profit.
  assert.ok(Math.abs(econ.revenue - econ.inputCost - econ.wages - econ.profit) < EPS,
    `${label} revenue-inputs-wages=profit (${econ.revenue}-${econ.inputCost}-${econ.wages} vs ${econ.profit})`);
  if (econ.level > 0) {
    assert.ok(Math.abs(econ.profitPerLevel * econ.level - econ.profit) < EPS,
      `${label} per-level x level = total`);
  }
}

test('settlement snapshot reconciles across provinces/nations, prices are local', () => {
  const state = createGame('WAL', 1836);
  settleWeek(state); settleWeek(state);
  // Capture the local prices the NEXT settlement will use (prices settle
  // after production, so production values at pre-settlement prices).
  const priceBefore = {};
  for (const prov of Object.values(state.provinces)) {
    priceBefore[prov.id] = {};
    for (const gid of Object.keys(GOODS)) {
      priceBefore[prov.id][gid] = marketPrice(state, prov.owner, gid);
    }
  }
  settleWeek(state);
  let sampled = 0; const nations = new Set(); const kinds = new Set();
  for (const prov of Object.values(state.provinces)) {
    for (const [bid, b] of Object.entries(prov.buildings)) {
      if (!b.level || !b._econ) continue;
      sampled++; nations.add(prov.owner); kinds.add(bid);
      assertReconciles(b._econ, `${prov.id}/${bid}`);
      assert.ok(Math.abs(b._econ.profitPerLevel - b.profit) < EPS,
        `${prov.id}/${bid} snapshot matches settled b.profit`);
      for (const l of [...b._econ.inputs, ...b._econ.outputs]) {
        assert.ok(Math.abs(l.price - priceBefore[prov.id][l.good]) < EPS,
          `${prov.id}/${bid} ${l.good} price ${l.price} != local market ${priceBefore[prov.id][l.good]}`);
      }
    }
  }
  assert.ok(sampled > 200, `sampled ${sampled} buildings`);
  assert.ok(nations.size > 20, `sampled ${nations.size} nations`);
  assert.ok(kinds.size > 10, `sampled ${kinds.size} building kinds`);
});

test('preview helper: current PM, alternate PM, hypothetical level 1', () => {
  const state = createGame('WAL', 1836);
  settleWeek(state); settleWeek(state);
  const bucharest = state.provinces.bucharest;
  assert.ok(bucharest, 'bucharest exists');
  const [bid, b] = Object.entries(bucharest.buildings).find(([, x]) => x.level > 0);
  const cur = buildingEconomics(state, 'bucharest', bid);
  assertReconciles(cur, `preview ${bid}`);
  assert.equal(cur.estimated, true);
  for (const l of [...cur.inputs, ...cur.outputs]) {
    assert.ok(Math.abs(l.price - marketPrice(state, 'WAL', l.good)) < EPS,
      `preview ${l.good} at local price`);
  }
  const own = cur.ownership;
  assert.ok(Math.abs(own.state + own.capitalist + own.aristocrat + (own.coop || 0) - 1) < EPS,
    'ownership shares sum to 1');
  const splitSum = Object.values(cur.ownershipSplit).reduce((s, v) => s + v, 0);
  assert.ok(Math.abs(splitSum - Math.max(0, cur.profit)) < EPS, 'ownership split of profit');

  // Alternate production method preview changes IO (textile mill has 3 PMs).
  const altPm = BUILDINGS.textile_mill.pms[1];
  const base = buildingEconomics(state, 'bucharest', 'textile_mill', { level: 1, employment: 0.8 });
  const alt = buildingEconomics(state, 'bucharest', 'textile_mill',
    { level: 1, employment: 0.8, pmId: altPm.id });
  assertReconciles(base, 'textile base'); assertReconciles(alt, 'textile alt PM');
  assert.notEqual(alt.inputCost.toFixed(4), base.inputCost.toFixed(4),
    'PM preview changes input cost');
  assert.ok(alt.inputs.some((l) => l.good === 'coal'), 'power looms preview burns coal');

  // Hypothetical level 1 where nothing stands (build-panel card).
  const empty = Object.values(state.provinces)
    .find((p) => p.owner === 'WAL' && !p.buildings.steel_mill);
  const hypo = buildingEconomics(state, empty.id, 'steel_mill', { level: 1, employment: 0.6 });
  assertReconciles(hypo, 'hypothetical steel mill');
  assert.ok(hypo.inputs.some((l) => l.good === 'iron')
    && hypo.outputs.some((l) => l.good === 'steel'), 'steel IO present');
  assert.equal(buildingEconomics(state, 'nowhere', 'steel_mill'), null);
  assert.equal(buildingEconomics(state, 'bucharest', 'nope'), null);
});

test('service and RGO-boost buildings explain non-good revenue', () => {
  const state = createGame('GBR', 1836);
  settleWeek(state); settleWeek(state);
  let service = 0; let boost = 0;
  for (const prov of Object.values(state.provinces)) {
    for (const [bid, b] of Object.entries(prov.buildings)) {
      if (!b._econ) continue;
      if (b._econ.service) { service++; assertReconciles(b._econ, `service ${bid}`); }
      if (b._econ.rgoBoost && bid !== 'plantation') {
        boost++;
        assert.equal(b._econ.outputs.length, 0, `${bid} sells no good directly`);
        assert.ok(b._econ.serviceLabel, `${bid} labels RGO share`);
        assertReconciles(b._econ, `boost ${bid}`);
      }
    }
  }
  assert.ok(service > 0 && boost > 0, `service=${service} boost=${boost}`);
});

test('_econ snapshot is stripped from saves, load still works', () => {
  const state = createGame('WAL', 1836);
  settleWeek(state);
  const json = serialize(state);
  assert.ok(!json.includes('"_econ"'), 'snapshot not in save');
  const loaded = deserialize(json);
  assert.equal(loaded.player, 'WAL');
  settleWeek(loaded); // rebuilds snapshots without error
  const anyEcon = Object.values(loaded.provinces)
    .some((p) => Object.values(p.buildings).some((b) => b._econ));
  assert.ok(anyEcon, 'snapshot rebuilt after load + settle');
});

test('subsidy: treasury pays shortfall, budget line, toggle off stops it', async () => {
  const { setSubsidy, demolishBuilding, constructionCapacity, constructionQueueInfo, queueConstruction } =
    await import('../src/sim.js');
  const state = createGame('WAL', 1836);
  settleWeek(state); settleWeek(state);
  // Find a loss-making building type in WAL, or force one via a bad PM price:
  // subsidize every WAL building type present; cost must equal sum of losses.
  const types = new Set();
  for (const p of Object.values(state.provinces)) {
    if (p.owner !== 'WAL') continue;
    for (const bid of Object.keys(p.buildings)) types.add(bid);
  }
  for (const bid of types) assert.equal(setSubsidy(state, 'WAL', bid, true).ok, true);
  settleWeek(state);
  let expected = 0;
  for (const p of Object.values(state.provinces)) {
    if (p.owner !== 'WAL') continue;
    for (const b of Object.values(p.buildings)) {
      if (b._econ && b._econ.profit < 0) expected -= b._econ.profit;
    }
  }
  const wal = state.nations.WAL;
  assert.ok(Math.abs((wal._subsidyCost || 0) - expected) < 1e-6,
    `subsidy cost ${wal._subsidyCost} vs losses ${expected}`);
  assert.ok(Math.abs((wal._budget.subsidies || 0) - expected) < 1e-6, 'budget line');
  for (const bid of types) setSubsidy(state, 'WAL', bid, false);
  settleWeek(state);
  assert.equal(state.nations.WAL._subsidyCost || 0, 0, 'no cost after toggle off');

  // Demolish + construction capacity/queue info (map pins data).
  const prov = state.provinces.bucharest;
  const [bid, b] = Object.entries(prov.buildings).find(([, x]) => x.level > 0);
  const lvl = b.level;
  assert.equal(demolishBuilding(state, 'bucharest', bid).ok, true);
  assert.equal(prov.buildings[bid]?.level || 0, lvl - 1);
  assert.ok(constructionCapacity(state, 'WAL') >= 1.5);
  wal.treasury = 5000;
  assert.equal(queueConstruction(state, 'WAL', 'bucharest', 'paper_mill').ok, true);
  const info = constructionQueueInfo(state, 'WAL');
  assert.equal(info.length, wal.constructionQueue.length);
  assert.ok(info[0].province && info[0].weeksRemaining > 0 && info[0].paused === false
    && typeof info[0].private === 'boolean', 'queue info for pins');
});
