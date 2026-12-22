// Round 5 generals supply: promotion from officer pops (the answer to
// "not clear how I get generals"), cap/cooldown/cost, trait bounds,
// era gate still holds, assignment changes battle modifiers, AI
// promotion, admirals, named arrivals, save/load persistence.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GENERALS, ADMIRALS } from '../src/data.js';
import {
  availableGenerals, availableAdmirals, assignGeneral, assignAdmiral,
  promoteGeneral, promoteAdmiral, promotionStatus, officerPool,
  commanderRoster, commanderDetail, battleGeneralMods, tickCommanderArrivals,
  initArmies, tickMilitary, fleetPower, NO_GENERAL_PENALTY,
} from '../src/military.js';
import { createGame, serialize, deserialize } from '../src/sim.js';
import { aiTick } from '../src/ai.js';

function walGame() {
  const s = createGame('WAL', 1836);
  initArmies(s);
  return s;
}
const walArmies = (s) => Object.values(s.armies).filter((a) => a.nation === 'WAL');

test('Wallachia 1836: no named general, but promotion works day one', () => {
  const s = walGame();
  assert.deepEqual(availableGenerals(s, 'WAL'), [], 'Magheru 1848 / Carol 1866 not yet');
  const status = promotionStatus(s, 'WAL', 'general');
  assert.equal(status.ok, true, status.reasons.join('; '));
  assert.equal(status.cap, 2, 'cap from 3 brigades');
  assert.ok(status.cost > 0 && status.cost < s.nations.WAL.treasury);
  assert.equal(status.pool.culture, 'romanian');
  assert.equal(status.pool.qualityLabel, 'mediocre');

  const treasuryBefore = s.nations.WAL.treasury;
  const officersBefore = officerPool(s, 'WAL').officers;
  const r = promoteGeneral(s, 'WAL', { assignArmyId: walArmies(s)[0].id });
  assert.equal(r.ok, true, r.msg);
  assert.equal(s.nations.WAL.treasury, treasuryBefore - status.cost, 'cost deducted');
  assert.ok(officerPool(s, 'WAL').officers < officersBefore, 'officer pops drawn');
  assert.equal(walArmies(s)[0].general, r.general.id, 'promoted + assigned');
  // Romanian name, mediocre traits, all four numbers present.
  assert.match(r.general.name, /^[A-Z][a-z]+ [A-Z][a-z]+$/);
  for (const k of ['attack', 'defense', 'maneuver', 'logistics']) {
    assert.ok(Number.isInteger(r.general.traits[k]), k);
    assert.ok(r.general.traits[k] >= -1 && r.general.traits[k] <= 3,
      `mediocre pool trait ${k}=${r.general.traits[k]} within -1..3`);
  }
  assert.ok(r.general.age >= 36 && r.general.age <= 52);
  assert.ok(r.general.effects.attackRoll >= -1 && r.general.effects.attackRoll <= 3);
});

test('cooldown and cap are enforced with plain reasons', () => {
  const s = walGame();
  assert.ok(promoteGeneral(s, 'WAL').ok);
  const again = promoteGeneral(s, 'WAL');
  assert.equal(again.ok, false);
  assert.match(again.msg, /cooldown/i);
  assert.equal(promotionStatus(s, 'WAL').cooldownDaysLeft, 180);
  // After the cooldown the second (cap-filling) promotion works...
  s.day += 181;
  assert.ok(promoteGeneral(s, 'WAL').ok);
  // ...and the cap (2) now blocks a third, even after another cooldown.
  s.day += 181;
  const capped = promoteGeneral(s, 'WAL');
  assert.equal(capped.ok, false);
  assert.match(capped.msg, /cap reached \(2\/2/);
});

test('promotion blocked reasons: treasury and officer pool', () => {
  const s = walGame();
  s.nations.WAL.treasury = 1;
  const broke = promoteGeneral(s, 'WAL');
  assert.equal(broke.ok, false);
  assert.match(broke.msg, /treasury/i);

  const s2 = walGame();
  for (const p of Object.values(s2.provinces)) if (p.owner === 'WAL') p.professions.officers = 0;
  const noOfficers = promoteGeneral(s2, 'WAL');
  assert.equal(noOfficers.ok, false);
  assert.match(noOfficers.msg, /[Oo]fficer pool too small/);
});

test('era gate still holds alongside promotion (no Carol I in 1836)', () => {
  const s = walGame();
  const army = walArmies(s)[0];
  const carol = assignGeneral(s, army.id, 'carol_i');
  assert.equal(carol.ok, false);
  assert.match(carol.msg, /born in 1839/);
  assert.match(carol.msg, /available from 1866/);
  // Locked roster explains the whole named queue.
  const locked = commanderRoster(s, 'WAL').lockedGenerals;
  assert.deepEqual(locked.map((g) => [g.name, g.availableYear]),
    [['Gheorghe Magheru', 1848], ['Ioan Emanoil Florescu', 1859], ['Carol I', 1866]]);
  assert.match(locked[0].unavailableReason, /not yet commissioned/);
  assert.match(locked[2].unavailableReason, /not yet born/);
  // Dead named generals are listed as dead, not available.
  s.date.y = 1890; s.day = (1890 - 1836) * 365;
  const gbrLocked = commanderRoster(s, 'GBR').lockedGenerals;
  const wellington = gbrLocked.find((g) => g.id === 'wellington');
  assert.ok(wellington, 'Wellington in locked list in 1890');
  assert.match(wellington.unavailableReason, /died in 1852/);
  assert.ok(!availableGenerals(s, 'GBR').some((g) => g.id === 'wellington'));
});

test('assignment changes battle modifiers; no general is -1', () => {
  const s = walGame();
  const [a1, a2] = walArmies(s);
  const before = battleGeneralMods(s, [a1], [a2]);
  assert.equal(before.attacker.mod, NO_GENERAL_PENALTY);
  assert.equal(before.attacker.name, null);
  const r = promoteGeneral(s, 'WAL', { assignArmyId: a1.id });
  assert.ok(r.ok);
  const after = battleGeneralMods(s, [a1], [a2]);
  assert.equal(after.attacker.name, r.general.name);
  assert.equal(after.attacker.mod, r.general.effects.attackRoll);
  assert.ok(after.attacker.mod > NO_GENERAL_PENALTY || r.general.traits.attack < 0);
  // Relieving restores the penalty.
  assert.ok(assignGeneral(s, a1.id, null).ok);
  assert.equal(battleGeneralMods(s, [a1], [a2]).attacker.mod, NO_GENERAL_PENALTY);
  // A promoted general cannot be assigned to another nation.
  const ott = Object.values(s.armies).find((a) => a.nation === 'OTT');
  assert.equal(assignGeneral(s, ott.id, r.general.id).ok, false);
});

test('trait generation bounds across pools (mediocre vs excellent)', () => {
  const s = walGame();
  // Britain: literate, barracks, professional army -> excellent pool.
  const gbrPool = officerPool(s, 'GBR');
  assert.equal(gbrPool.qualityLabel, 'excellent');
  assert.ok(gbrPool.quality > officerPool(s, 'WAL').quality);
  let walSum = 0, gbrSum = 0, n = 0;
  for (let seed = 1; seed <= 24; seed++) {
    const g = walGame();
    g.rngState = seed * 7919;
    g.nations.WAL.treasury = 100000; g.nations.GBR.treasury = 100000;
    const w = promoteGeneral(g, 'WAL');
    const b = promoteGeneral(g, 'GBR');
    assert.ok(w.ok && b.ok, `${w.msg} / ${b.msg}`);
    for (const t of Object.values(w.general.traits)) assert.ok(t >= -1 && t <= 3);
    for (const t of Object.values(b.general.traits)) assert.ok(t >= -1 && t <= 4);
    walSum += w.general.traits.attack + w.general.traits.defense;
    gbrSum += b.general.traits.attack + b.general.traits.defense;
    n++;
  }
  assert.ok(gbrSum / n > walSum / n, `GBR avg ${gbrSum / n} > WAL avg ${walSum / n}`);
  // Named greats usually beat promoted generals.
  assert.ok(GENERALS.wellington.attack + GENERALS.wellington.defense >= 10);
});

test('admirals: named pool, promotion, assignment, fleet power', () => {
  const s = walGame();
  // Wallachia has no fleet: promotion explains exactly that.
  const noFleet = promoteAdmiral(s, 'WAL');
  assert.equal(noFleet.ok, false);
  assert.match(noFleet.msg, /No fleets/);
  // Britain has named admirals in era and fleets to command.
  const gbrFleets = Object.values(s.fleets).filter((f) => f.nation === 'GBR');
  assert.ok(gbrFleets.length >= 1);
  assert.ok(availableAdmirals(s, 'GBR').some((a) => a.id === 'codrington'));
  assert.ok(ADMIRALS.tegetthoff.from === 1864);
  const powerBefore = fleetPower(s, gbrFleets[0]);
  assert.ok(assignAdmiral(s, gbrFleets[0].id, 'codrington').ok);
  assert.ok(fleetPower(s, gbrFleets[0]) > powerBefore, 'admiral raises fleet power');
  // Promoted admiral for a fleet without a named one (Ottomans, 1836).
  const ottFleet = Object.values(s.fleets).find((f) => f.nation === 'OTT');
  assert.ok(ottFleet);
  assert.deepEqual(availableAdmirals(s, 'OTT'), [], 'Hobart Pasha is 1867');
  const r = promoteAdmiral(s, 'OTT', { assignFleetId: ottFleet.id });
  assert.equal(r.ok, true, r.msg);
  assert.equal(ottFleet.admiral, r.general.id);
  assert.equal(r.general.kind, 'admiral');
  // A general cannot command a fleet and vice versa.
  assert.equal(assignAdmiral(s, ottFleet.id, 'wellington').ok, false);
  assert.equal(assignGeneral(s, walArmies(s)[0].id, 'codrington').ok, false);
});

test('named arrival toast + journal when a general takes his commission', () => {
  const s = walGame();
  tickMilitary(s); // seeds the starting pool silently
  assert.ok(!s.notifications.some((x) => /taken up his commission/.test(x.text)));
  s.date.y = 1848; s.day = (1848 - 1836) * 365;
  const arrived = tickCommanderArrivals(s);
  assert.deepEqual(arrived, ['magheru']);
  assert.ok(s.notifications.some((x) => /Magheru has taken up his commission/.test(x.text)));
  assert.ok(s.eventLog.some((e) => e.eventId === 'commander_magheru'));
  // Idempotent within the year.
  assert.deepEqual(tickCommanderArrivals(s), []);
});

test('AI promotes and assigns generals + admirals in a fixture', () => {
  const s = createGame('GBR', 1836); // WAL/MOL/OTT are AI
  initArmies(s);
  assert.ok(walArmies(s).every((a) => !a.general), 'WAL starts leaderless');
  aiTick(s);
  const led = walArmies(s).filter((a) => a.general);
  assert.ok(led.length >= 1, 'AI Wallachia promoted/assigned a general');
  const detail = commanderDetail(s, led[0].general);
  assert.equal(detail.generic, true, 'promoted, since no named WAL general exists in 1836');
  // Ottoman fleets get an admiral (promoted; Hobart is 1867).
  const ottFleets = Object.values(s.fleets).filter((f) => f.nation === 'OTT');
  assert.ok(ottFleets.some((f) => f.admiral), 'AI Ottoman fleet has an admiral');
});

test('save/load: promoted commanders persist and stay assigned', () => {
  const s = walGame();
  const army = walArmies(s)[0];
  const r = promoteGeneral(s, 'WAL', { assignArmyId: army.id });
  assert.ok(r.ok);
  const loaded = deserialize(serialize(s));
  assert.ok(loaded.generals[r.general.id], 'promoted general in save');
  assert.equal(loaded.generals[r.general.id].name, r.general.name);
  const loadedArmy = Object.values(loaded.armies).find((a) => a.id === army.id);
  assert.equal(loadedArmy.general, r.general.id);
  initArmies(loaded); // load path prunes only invalid commanders
  assert.equal(loadedArmy.general, r.general.id, 'still in command after load prune');
  assert.equal(commanderDetail(loaded, r.general.id).assignedArmyId, army.id);
  // Cooldown state persists too.
  assert.ok(promotionStatus(loaded, 'WAL').cooldownDaysLeft > 0);
});
