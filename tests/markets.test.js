// Round-2 market areas + expanded goods (45). See docs/FEATURE_PARITY.md
// and the market-area design notes at the top of the markets section in
// src/sim.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GOODS, BUILDINGS } from '../src/data.js';
import {
  createGame, settleWeek, settleMonth, marketLeaderOf, marketOf, marketPrice,
  marketMembers, joinCustomsUnion, leaveCustomsUnion, createTradeRoute,
  serialize, deserialize, provincesOf,
} from '../src/sim.js';

function runWeeks(state, weeks, monthly = false) {
  for (let w = 0; w < weeks; w++) {
    settleWeek(state);
    if (monthly && w % 4 === 3) settleMonth(state);
  }
}

test('market areas: subjects join overlord market, customs union pools', () => {
  const s = createGame('WAL', 5);
  // Ottoman tributaries trade in the Ottoman market, not their own.
  assert.equal(marketLeaderOf(s, 'WAL'), 'OTT');
  assert.equal(marketLeaderOf(s, 'MOL'), 'OTT');
  assert.equal(marketLeaderOf(s, 'EGY'), 'OTT');
  // Imperial subjects likewise (PRI -> IND -> GBR chain).
  assert.equal(marketLeaderOf(s, 'CAN'), 'GBR');
  assert.equal(marketLeaderOf(s, 'PRI'), 'GBR');
  assert.ok(marketMembers(s, 'OTT').includes('WAL'));
  assert.ok(marketOf(s, 'WAL') === marketOf(s, 'OTT'));
  // Independent nations lead their own markets; there are many, not one.
  assert.equal(marketLeaderOf(s, 'FRA'), 'FRA');
  assert.ok(Object.keys(s.markets).length >= 40,
    `markets=${Object.keys(s.markets).length}`);
  // Every market prices every good.
  for (const market of Object.values(s.markets)) {
    assert.equal(Object.keys(market.goods).length, Object.keys(GOODS).length);
  }
  // Customs union: Belgium pools into the Prussian market, then leaves.
  assert.equal(marketLeaderOf(s, 'BEL'), 'BEL');
  assert.ok(joinCustomsUnion(s, 'BEL', 'PRU').ok);
  assert.equal(marketLeaderOf(s, 'BEL'), 'PRU');
  assert.ok(marketMembers(s, 'PRU').includes('BEL'));
  assert.ok(leaveCustomsUnion(s, 'BEL').ok);
  assert.equal(marketLeaderOf(s, 'BEL'), 'BEL');
  // A subject pact (protectorate) also pulls a nation into the overlord
  // market even without a suzerain field.
  s.pacts = [{ id: 'p1', type: 'protectorate', a: 'FRA', b: 'BEL', sinceDay: 0 }];
  settleWeek(s);
  assert.equal(marketLeaderOf(s, 'BEL'), 'FRA');
  assert.equal(s.nations.BEL.marketId, 'FRA');
});

test('isolated markets diverge under local shortage; open markets converge', () => {
  const scenario = (closed) => {
    const s = createGame(null, 7);
    // France loses its entire grain harvest; Russia keeps its surplus.
    for (const p of Object.values(s.provinces)) {
      if (p.owner === 'FRA') delete p.resources.grain;
    }
    for (const id of ['FRA', 'RUS']) {
      const n = s.nations[id];
      n.tradeRoutes = [];
      if (closed) { n.tariffRate = 0.6; n.laws.trade = 'mercantilism'; }
      else { n.tariffRate = 0; n.laws.trade = 'free_trade'; }
    }
    runWeeks(s, 30);
    return [marketPrice(s, 'FRA', 'grain'), marketPrice(s, 'RUS', 'grain')];
  };
  const [closedFra, closedRus] = scenario(true);
  const [openFra, openRus] = scenario(false);
  assert.ok(closedFra > closedRus * 1.25,
    `closed markets diverge: FRA ${closedFra} vs RUS ${closedRus}`);
  assert.ok(Math.abs(openFra - openRus) < Math.abs(closedFra - closedRus) * 0.4,
    `open markets converge: FRA ${openFra} vs RUS ${openRus}`);
});

test('trade route moves goods and pulls prices together', () => {
  const scenario = (withRoute) => {
    const s = createGame(null, 7);
    for (const p of Object.values(s.provinces)) {
      if (p.owner === 'FRA') delete p.resources.grain;
    }
    for (const id of ['FRA', 'RUS']) {
      const n = s.nations[id];
      n.tradeRoutes = []; n.tariffRate = 0.25; n.laws.trade = 'mercantilism';
    }
    if (withRoute) {
      assert.ok(createTradeRoute(s, 'FRA', 'grain', 'RUS', true).ok);
      s.nations.FRA.tradeRoutes[0].level = 5;
    }
    runWeeks(s, 40);
    return s;
  };
  const noRoute = scenario(false);
  const routed = scenario(true);
  const gap = (s) => Math.abs(marketPrice(s, 'FRA', 'grain') - marketPrice(s, 'RUS', 'grain'));
  assert.ok(routed.nations.FRA.tradeRoutes[0]._qty > 0.1,
    `route flow ${routed.nations.FRA.tradeRoutes[0]._qty}`);
  assert.ok(marketOf(routed, 'FRA').goods.grain.imports > 0, 'imports recorded');
  assert.ok(marketOf(routed, 'RUS').goods.grain.exports > 0, 'exports recorded');
  assert.ok(gap(routed) < gap(noRoute),
    `route narrows gap: ${gap(routed)} vs ${gap(noRoute)}`);
});

test('blockade cuts market access and trade flow', () => {
  const scenario = (blockaded) => {
    const s = createGame('GBR', 5);
    runWeeks(s, 4);
    const london = s.provinces.london;
    const accessBefore = london.marketAccess;
    if (blockaded) {
      for (const p of provincesOf(s, 'GBR')) if (p.coastal || p.port) p.blockaded = true;
    }
    runWeeks(s, 4);
    return { s, accessBefore, accessAfter: london.marketAccess };
  };
  const open = scenario(false);
  const shut = scenario(true);
  assert.ok(shut.accessAfter < shut.accessBefore * 0.6,
    `blockaded access ${shut.accessAfter} vs ${shut.accessBefore}`);
  assert.ok(shut.s.nations.GBR._blockadeFactor < 0.4,
    `blockade factor ${shut.s.nations.GBR._blockadeFactor}`);
  assert.equal(open.s.nations.GBR._blockadeFactor, 1);
  // Import route flow collapses under blockade.
  const routeQty = (s) => Math.max(...s.nations.GBR.tradeRoutes
    .filter((r) => r.importing).map((r) => r._qty || 0));
  assert.ok(routeQty(shut.s) < routeQty(open.s) * 0.6,
    `route qty blockaded ${routeQty(shut.s)} vs open ${routeQty(open.s)}`);
});

test('goods catalogue: 45 goods, each with a producer and a consumer', () => {
  const ids = Object.keys(GOODS);
  assert.equal(ids.length, 45);
  const produced = new Set(), consumed = new Set();
  for (const b of Object.values(BUILDINGS)) {
    for (const pm of b.pms) {
      for (const g of Object.keys(pm.outputs)) produced.add(g);
      for (const g of Object.keys(pm.inputs)) consumed.add(g);
    }
  }
  // Derived-RGO goods (joint output of farmland/plantation belt/mines/
  // coast, see settleWeek) and pop-need goods are the other two channels.
  const derivedRgo = ['meat', 'wool', 'leather', 'liquor', 'sugar', 'tobacco',
    'silk', 'spices', 'dyes', 'copper', 'precious_metals', 'explosives',
    'chemicals', 'fish'];
  const rgo = ['grain', 'timber', 'coal', 'iron', 'wine', 'cotton', 'sulphur',
    'oil', 'tea_coffee', 'opium', 'rubber', 'nitrate'];
  const popNeeds = ['grain', 'food', 'clothes', 'furniture', 'wine',
    'tea_coffee', 'luxury_clothes', 'luxury_furniture', 'paper', 'glass',
    'timber', 'coal', 'tools', 'fabric', 'opium', 'rubber', 'nitrate',
    'meat', 'fish', 'sugar', 'liquor', 'tobacco', 'wool', 'silk', 'leather',
    'copper', 'precious_metals', 'spices', 'chemicals', 'cement', 'dyes',
    'canned_food', 'bicycles', 'electrical_goods', 'automobiles', 'oil',
    // Military/off-map consumers: fleets consume ships, armies arms.
    'ships', 'arms', 'artillery', 'ammunition', 'explosives'];
  for (const gid of ids) {
    assert.ok(produced.has(gid) || derivedRgo.includes(gid) || rgo.includes(gid),
      `${gid} has a producer`);
    assert.ok(consumed.has(gid) || popNeeds.includes(gid),
      `${gid} has a consumer`);
    assert.ok(GOODS[gid].basePrice > 0 && GOODS[gid].name, gid);
  }
  // Late goods are era-gated in the catalogue.
  for (const gid of ['canned_food', 'bicycles', 'electrical_goods', 'automobiles']) {
    assert.ok(GOODS[gid].fromYear >= 1855, gid);
  }
});

test('save/load round-trips markets; v1 saves migrate', () => {
  const s = createGame('WAL', 11);
  runWeeks(s, 12, true);
  assert.equal(s.version, 2);
  const json = serialize(s);
  const loaded = deserialize(json);
  assert.equal(loaded.version, 2);
  assert.equal(marketLeaderOf(loaded, 'WAL'), 'OTT');
  assert.equal(marketPrice(loaded, 'WAL', 'grain'), marketPrice(s, 'WAL', 'grain'));
  assert.deepEqual(marketMembers(loaded, 'OTT'), marketMembers(s, 'OTT'));
  assert.equal(loaded.nations.WAL.treasury, s.nations.WAL.treasury);
  // Re-serializing a loaded save preserves market state exactly (other
  // modules may add their own migration defaults elsewhere in the state).
  const reloaded = deserialize(serialize(loaded));
  assert.deepEqual(reloaded.markets, loaded.markets);
  // v1 save: only the global market, none of the round-2 goods.
  const v1 = JSON.parse(json);
  v1.version = 1;
  delete v1.markets;
  for (const gid of ['meat', 'automobiles', 'cement']) delete v1.market[gid];
  for (const n of Object.values(v1.nations)) delete n.marketId;
  const migrated = deserialize(JSON.stringify(v1));
  assert.equal(migrated.version, 2);
  assert.ok(Object.keys(migrated.markets).length >= 40);
  assert.ok(migrated.market.meat && migrated.market.automobiles);
  runWeeks(migrated, 4);
  assert.ok(Number.isFinite(marketPrice(migrated, 'WAL', 'meat')));
});

test('late goods: artisanal trickle in 1836, real market by 1895', () => {
  const early = createGame(null, 3);
  runWeeks(early, 8);
  const earlyAutoDemand = early.market.automobiles.demand;
  assert.ok(earlyAutoDemand > 0 && earlyAutoDemand < 0.1,
    `1836 automobile demand is a trickle: ${earlyAutoDemand}`);

  const s = createGame('GBR', 3);
  s.date = { y: 1895, m: 1, d: 1 };
  for (const tech of ['electricity', 'automobiles', 'refrigeration', 'machine_tools']) {
    if (!s.nations.GBR.techs.includes(tech)) s.nations.GBR.techs.push(tech);
  }
  // Switch a few British buildings to late PMs / add late buildings.
  const london = s.provinces.london;
  london.buildings.vehicle_works = { level: 2, pm: 'motor_cars', employment: 0.8, profit: 0 };
  london.buildings.electrical_works = { level: 2, pm: 'dynamos_motors', employment: 0.8, profit: 0 };
  for (const p of provincesOf(s, 'GBR')) {
    if (p.buildings.food_industry) p.buildings.food_industry.pm = 'canning';
    if (p.buildings.tool_workshop) p.buildings.tool_workshop.pm = 'assembly';
  }
  runWeeks(s, 10, true);
  for (const gid of ['automobiles', 'electrical_goods', 'bicycles', 'canned_food']) {
    assert.ok(s.market[gid].supply > 0.02, `${gid} supply ${s.market[gid].supply}`);
    assert.ok(s.market[gid].demand > 0.02, `${gid} demand ${s.market[gid].demand}`);
    assert.ok(s.market[gid].price >= GOODS[gid].basePrice * 0.25
      && s.market[gid].price <= GOODS[gid].basePrice * 4, gid);
  }
  assert.ok(s.market.automobiles.demand > earlyAutoDemand * 5,
    'automobile demand grows with the era');
});

// The long one: 20 AI-less years. Every good must still be supplied and
// demanded somewhere in the world, prices bounded in every market, and
// Wallachia must not be in a treasury death spiral at year 5 or 20.
test('20-year soak: no dead goods, bounded prices, Wallachia sane', () => {
  const s = createGame('WAL', 1836);
  const walPopStart = provincesOf(s, 'WAL').reduce((a, p) => a + p.pop, 0);
  let walYear5 = null;
  for (let w = 0; w < 52 * 20; w++) {
    settleWeek(s);
    if (w % 4 === 3) settleMonth(s);
    if (w === 52 * 5 - 1) {
      walYear5 = {
        treasury: s.nations.WAL.treasury,
        balance: s.nations.WAL.weeklyBalance,
        pop: provincesOf(s, 'WAL').reduce((a, p) => a + p.pop, 0),
      };
    }
  }
  assert.ok(walYear5.treasury > -400, `WAL year-5 treasury ${walYear5.treasury}`);
  assert.ok(walYear5.balance > -3, `WAL year-5 balance ${walYear5.balance}`);
  assert.ok(walYear5.pop > walPopStart, 'WAL population grows');
  for (const [gid, m] of Object.entries(s.market)) {
    assert.ok(m.supply > 0.001, `${gid} world supply ${m.supply}`);
    assert.ok(m.demand > 0.001, `${gid} world demand ${m.demand}`);
    assert.ok(Number.isFinite(m.price), gid);
    assert.ok(m.price >= GOODS[gid].basePrice * 0.25 - 1e-9, gid);
    assert.ok(m.price <= GOODS[gid].basePrice * 4 + 1e-9, gid);
  }
  for (const [leader, market] of Object.entries(s.markets)) {
    for (const [gid, m] of Object.entries(market.goods)) {
      assert.ok(Number.isFinite(m.price) && Number.isFinite(m.supply)
        && Number.isFinite(m.demand), `${leader}/${gid}`);
      assert.ok(m.price >= GOODS[gid].basePrice * 0.25 - 1e-9, `${leader}/${gid}`);
      assert.ok(m.price <= GOODS[gid].basePrice * 4 + 1e-9, `${leader}/${gid}`);
    }
  }
  for (const n of Object.values(s.nations)) {
    if (!n.alive) continue;
    assert.ok(Number.isFinite(n.treasury), n.id);
    assert.ok(Number.isFinite(n.gdp) && n.gdp >= 0, n.id);
  }
  assert.ok(s.nations.WAL.treasury > -900,
    `WAL year-20 treasury ${s.nations.WAL.treasury}`);
});
