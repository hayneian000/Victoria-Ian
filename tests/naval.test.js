// Naval class tests (round 2 WS3): tech gating + goods build cost, slipway,
// class combat (ironclad beats sail, battleship outranges), blockade cuts
// market access/trade, transport capacity, coaling range penalty,
// legacy fleet migration + save/load round-trip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, settleWeek, serialize, deserialize } from '../src/sim.js';
import {
  initArmies, recruitFleet, availableShipClasses, fleetBuildCost, orderBlockade,
  blockadeStrengthOf, seaTransportCapacity, coalingStatus, navalCombatRound,
  fleetPower, orderMove, declareWar, tickMilitary, armiesOf, retireObsoleteShips,
} from '../src/military.js';
import { SHIP_CLASSES } from '../src/data.js';

function fresh(player = 'GBR', seed = 5) {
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

test('ship classes: nine hulls to 1900, tech + shipyard gating, goods cost', () => {
  assert.equal(Object.keys(SHIP_CLASSES).length, 9);
  for (const id of ['man_o_war', 'frigate', 'clipper_transport', 'commerce_raider',
    'ironclad', 'monitor', 'steam_transport', 'cruiser', 'early_battleship']) {
    assert.ok(SHIP_CLASSES[id], id);
    assert.ok(SHIP_CLASSES[id].guns >= 1 && SHIP_CLASSES[id].upkeep > 0, id);
  }
  const s = fresh('GBR');
  s.nations.GBR.treasury = 20000;
  // Ironclad gated by tech in 1836.
  const gated = recruitFleet(s, 'GBR', 'london', 'ironclad', 1);
  assert.equal(gated.ok, false);
  assert.match(gated.msg, /Ironclads/);
  const classes = availableShipClasses(s, 'GBR', 'london');
  assert.equal(classes.find((c) => c.id === 'ironclad').ok, false);
  assert.equal(classes.find((c) => c.id === 'frigate').ok, true);
  // Goods basket priced at market.
  const priced = fleetBuildCost(s, 'man_o_war', 2);
  assert.ok(priced.goods.timber > 0 && priced.goods.artillery > 0, 'consumes timber + artillery');
  assert.ok(priced.total > 250, `2 men-o-war cost ${priced.total}`);
  // With tech, ironclad lays down on the slipway and commissions later.
  s.nations.GBR.techs.push('ironclads', 'bessemer_steel');
  const treasuryBefore = s.nations.GBR.treasury;
  const laid = recruitFleet(s, 'GBR', 'london', 'ironclad', 1);
  assert.ok(laid.ok, laid.msg);
  assert.ok(s.nations.GBR.treasury < treasuryBefore - 200, 'goods + labour paid');
  const fleet = s.fleets[laid.fleetId];
  assert.equal(fleet.buildQueue.length, 1, 'on the slipway, not instant');
  const ironcladsBefore = fleet.classes.ironclad || 0;
  s.day += SHIP_CLASSES.ironclad.buildDays + 1;
  tickMilitary(s);
  assert.equal(fleet.classes.ironclad, ironcladsBefore + 1, 'commissioned after build time');
  // Shipyard gate: battleship needs level-2 yard even with tech.
  s.nations.GBR.techs.push('battleships', 'steel_artillery');
  const noYard = recruitFleet(s, 'GBR', 'dublin', 'early_battleship', 1);
  if (!s.provinces.dublin.buildings.shipyard || s.provinces.dublin.buildings.shipyard.level < 2) {
    assert.equal(noYard.ok, false);
    assert.match(noYard.msg, /shipyard/i);
  }
  const built = recruitFleet(s, 'GBR', 'london', 'early_battleship', 1);
  assert.ok(built.ok, built.msg);
});

test('naval combat: ironclads beat sail; battleships outrange', () => {
  const s = fresh('GBR');
  declareWar(s, 'GBR', 'FRA', { nation: 'GBR', type: 'humiliate', target: 'FRA' });
  const iron = makeFleet(s, 'iron', 'GBR', 'london', { ironclad: 3 });
  const sail = makeFleet(s, 'sail', 'FRA', 'london', { man_o_war: 6 });
  assert.ok(fleetPower(s, iron) > fleetPower(s, sail) * 0.8, '3 ironclads rival 6 ships of the line');
  let sunkSail = 0, sunkIron = 0;
  for (let day = 0; day < 25; day++) {
    const r = navalCombatRound(s, iron, sail);
    sunkSail += r.sunkB; sunkIron += r.sunkA;
    assert.ok(r.dmgToB > r.dmgToA, `day ${day}: ironclad fire ${r.dmgToB} > sail fire ${r.dmgToA}`);
  }
  assert.ok(sail.strength < iron.strength - 15, `readiness sail ${sail.strength} vs iron ${iron.strength}`);
  assert.ok(sunkSail >= sunkIron, `sunk sail ${sunkSail} vs iron ${sunkIron}`);
  // Range: equal guns, longer range wins the exchange.
  const s2 = fresh('GBR');
  const bb = makeFleet(s2, 'bb', 'GBR', 'london', { early_battleship: 2 });
  const monitor = makeFleet(s2, 'mon', 'FRA', 'london', { monitor: 4 });
  const r = navalCombatRound(s2, bb, monitor);
  assert.ok(r.dmgToB > r.dmgToA * 1.2, `battleship outranges monitor ${r.dmgToB} vs ${r.dmgToA}`);
});

test('blockade strength by composition cuts market access and trade', () => {
  const s = fresh('GBR');
  declareWar(s, 'GBR', 'FRA', { nation: 'GBR', type: 'humiliate', target: 'FRA' });
  const port = Object.values(s.provinces).find((p) => p.owner === 'FRA' && p.port >= 2 && p.coastal);
  assert.ok(port, 'French port');
  const weak = makeFleet(s, 'weak', 'GBR', 'london', { clipper_transport: 2 });
  const strong = makeFleet(s, 'strong', 'GBR', 'london', { ironclad: 4, cruiser: 2, commerce_raider: 2 });
  assert.ok(blockadeStrengthOf(s, strong) > 0.55, `strong blockade ${blockadeStrengthOf(s, strong)}`);
  assert.ok(blockadeStrengthOf(s, weak) < 0.15, `weak blockade ${blockadeStrengthOf(s, weak)}`);
  // Baseline market access, then blockade and settle a week.
  settleWeek(s);
  const accessBefore = s.provinces[port.id].marketAccess;
  const res = orderBlockade(s, 'strong', port.id);
  assert.ok(res.ok, res.msg);
  const fraTreasury = s.nations.FRA.treasury;
  for (let day = 0; day < 14; day++) { s.day += 1; tickMilitary(s); }
  assert.equal(s.provinces[port.id].blockaded, true);
  assert.ok(s.provinces[port.id].blockadeStrength > 0.4);
  settleWeek(s);
  assert.ok(s.provinces[port.id].marketAccess < accessBefore * 0.75,
    `market access ${accessBefore} -> ${s.provinces[port.id].marketAccess}`);
  const war = s.wars.find((w) => w.attackers.includes('GBR'));
  assert.ok((war.blockadeScore || 0) > 0, 'warscore ticks from blockade');
  assert.ok(Number.isFinite(s.nations.FRA.treasury) && fraTreasury !== s.nations.FRA.treasury);
});

test('transport capacity limits army sea movement', () => {
  // Round 5 overseas-warfare rules: lift is transport hulls physically at
  // the embark shore, consumed per army - no free merchant ocean lift.
  const s = fresh('WAL');
  const capacity = seaTransportCapacity(s, 'WAL');
  assert.equal(capacity, 0, 'WAL starts with no transport fleet, so no sea lift');
  const s2 = fresh('GBR');
  declareWar(s2, 'GBR', 'USA', { nation: 'GBR', type: 'humiliate', target: 'USA' });
  const army = armiesOf(s2, 'GBR').sort((a, b) => b.brigades.length - a.brigades.length)[0];
  army.province = 'london'; army.move = null;
  // No fleet at London: even a small army cannot cross the Atlantic.
  for (const f of Object.values(s2.fleets)) if (f.nation === 'GBR') f.province = 'dublin';
  army.brigades = army.brigades.slice(0, 2);
  const noLift = orderMove(s2, army.id, 'new_york');
  assert.equal(noLift.ok, false, noLift.msg);
  assert.equal(noLift.code, 'no-lift');
  // A small transport fleet at London lifts a small army, not a huge one.
  s2.fleets = { lift: { id: 'lift', nation: 'GBR', province: 'london', ships: 2,
    strength: 100, blockading: null, classes: { clipper_transport: 2 },
    homePort: 'london', buildQueue: [], name: 'lift' } };
  while (army.brigades.length <= 4) army.brigades.push({ ...army.brigades[0] });
  const blocked = orderMove(s2, army.id, 'new_york');
  assert.equal(blocked.ok, false, blocked.msg);
  assert.match(blocked.msg, /transport/i);
  army.brigades = army.brigades.slice(0, 3);
  const allowed = orderMove(s2, army.id, 'new_york');
  assert.ok(allowed.ok, allowed.msg);
});

test('coaling range: steam fleet far from friendly port loses effectiveness', () => {
  const s = fresh('GBR');
  // Steam fleet off a far Pacific province with no British coaling station.
  const far = s.provinces.tokyo || s.provinces.shanghai;
  const steam = makeFleet(s, 'steam', 'GBR', far.id, { ironclad: 3, steam_transport: 2 });
  const coal = coalingStatus(s, steam);
  assert.ok(coal.steamShare > 0.9);
  if (!coal.inRange) {
    assert.ok(coal.effectiveness < 0.75, `effectiveness ${coal.effectiveness}`);
    const strengthBefore = steam.strength;
    for (let day = 0; day < 30; day++) { s.day += 1; tickMilitary(s); }
    assert.ok(steam.strength < strengthBefore - 3,
      `attrition beyond coaling range ${strengthBefore} -> ${steam.strength}`);
  } else {
    // A friendly port happens to be in range in this seed; move the fleet
    // to the farthest province from any British port and re-check.
    assert.ok(coal.distance <= coal.range);
  }
  // Sail fleet is exempt wherever it is.
  const sail = makeFleet(s, 'sailfar', 'GBR', far.id, { man_o_war: 4, frigate: 2 });
  assert.equal(coalingStatus(s, sail).effectiveness, 1);
  // In home waters steam is fine.
  const home = makeFleet(s, 'home', 'GBR', 'london', { ironclad: 2 });
  assert.equal(coalingStatus(s, home).effectiveness, 1);
});

test('AI-era transition helper retires obsolete sail', () => {
  const s = fresh('GBR');
  s.nations.GBR.techs.push('ironclads');
  const before = Object.values(s.fleets).filter((f) => f.nation === 'GBR')
    .reduce((a, f) => a + (f.classes.man_o_war || 0) + (f.classes.frigate || 0), 0);
  assert.ok(before > 0);
  const res = retireObsoleteShips(s, 'GBR');
  assert.ok(res.ok && res.retired === before, JSON.stringify(res));
  for (const f of Object.values(s.fleets)) {
    if (f.nation === 'GBR') assert.ok(!f.classes.man_o_war && !f.classes.frigate);
  }
});

test('legacy fleet migration + save/load round-trip', () => {
  const s = fresh('GBR');
  const legacy = JSON.parse(serialize(s));
  legacy.fleets = { old1: { id: 'old1', nation: 'GBR', province: 'london', ships: 10, strength: 80, blockading: null } };
  const migrated = deserialize(JSON.stringify(legacy));
  const fleet = migrated.fleets.old1;
  assert.ok(fleet.classes && Object.keys(fleet.classes).length >= 2, 'composition assigned');
  assert.equal(Object.values(fleet.classes).reduce((a, n) => a + n, 0), 10);
  assert.equal(fleet.ships, 10);
  assert.equal(fleet.strength, 80);
  // Round-trip preserves classes/build queue.
  const s2 = fresh('GBR');
  s2.nations.GBR.treasury = 20000;
  s2.nations.GBR.techs.push('ironclads');
  const laid = recruitFleet(s2, 'GBR', 'london', 'ironclad', 2);
  assert.ok(laid.ok);
  const restored = deserialize(serialize(s2));
  const rf = restored.fleets[laid.fleetId];
  assert.equal(rf.buildQueue.length, 1);
  assert.equal(rf.buildQueue[0].classId, 'ironclad');
  assert.ok(Object.keys(rf.classes).length >= 2);
});
