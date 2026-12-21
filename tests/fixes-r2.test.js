// Regression tests for the round-2 QA major defects (docs/QA_REPORT_R2.md):
// 1 decisions/event quotas double-dipping across nation formation
// 2 customs-union join silently no-opping for subjects
// 3 starting Wallachia/Moldavia structurally insolvent idle
// 4 no antagonist: cheap independence, free claims, no imperial pressure
// 5 movements never biting the player
// plus minors (stateStats GDP day one, Carol I era gate).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame, formNation, joinCustomsUnion, marketLeaderOf, stateStats,
  settleWeek, settleMonth,
} from '../src/sim.js';
import { initArmies, availableGenerals, assignGeneral } from '../src/military.js';
import { initDiplomacy, activePlays } from '../src/diplomacy.js';
import {
  availableDecisions, takeDecision, formNationSafe, checkEvents,
  applyEventChoice, independenceCost, independenceReactionChance,
} from '../src/events.js';
import { movementStage, movementFatigue, settlePoliticsMonthly } from '../src/politics.js';
import { imperialPressureChance, imperialPressureTick } from '../src/ai.js';
import { tickDays } from '../src/engine.js';

// events.js lazy-loads sim/military/diplomacy/politics; let those resolve.
await new Promise((r) => setTimeout(r, 100));

function fresh(player = 'WAL', seed = 1836) {
  const s = createGame(player, seed);
  initArmies(s); initDiplomacy(s);
  return s;
}
function setBrigades(s, nation, count) {
  for (const [id, a] of Object.entries(s.armies)) if (a.nation === nation) delete s.armies[id];
  const capital = s.nations[nation]?.capital || 'bucharest';
  s.armies[`test_${nation}`] = {
    id: `test_${nation}`, nation, province: capital, name: `${nation} Army`,
    general: null, move: null, inBattle: null, stance: 'normal',
    brigades: Array.from({ length: count }, () => ({ type: 'infantry', strength: 3000, org: 50 })),
  };
}

test('1: decisions, modifiers and event quotas carry across WAL+MOL->ROM', () => {
  const s = fresh('WAL');
  s.nations.WAL.treasury = 2000;
  takeDecision(s, 'WAL', 'secularize_monasteries');
  takeDecision(s, 'WAL', 'generic_national_bank');
  takeDecision(s, 'MOL', 'invite_german_colonists');
  s.eventCounts = { 'cholera_outbreak:WAL': 3, 'danube_flood:MOL': 2 };
  s.eventCooldowns = { 'cholera_outbreak:WAL': 9999 };
  s.firedEvents = ['some_once_event:WAL'];
  const res = formNation(s, ['WAL', 'MOL'], 'ROM');
  assert.ok(res.ok, res.msg);
  const rom = s.nations.ROM;
  for (const d of ['secularize_monasteries', 'generic_national_bank', 'invite_german_colonists'])
    assert.ok(rom.decisionsTaken.includes(d), `ROM remembers ${d}`);
  const avail = availableDecisions(s, 'ROM');
  for (const d of ['secularize_monasteries', 'generic_national_bank']) {
    const entry = avail.find((x) => x.id === d);
    assert.equal(entry.ok, false, `${d} cannot be re-taken`);
    assert.match(entry.reason, /Already taken/);
  }
  assert.equal(s.eventCounts['cholera_outbreak:ROM'], 3, 'maxFires quota stays spent');
  assert.equal(s.eventCounts['danube_flood:ROM'], 2);
  assert.equal(s.eventCooldowns['cholera_outbreak:ROM'], 9999);
  assert.ok(s.firedEvents.includes('some_once_event:ROM'));
  assert.equal(rom.modifiers.filter((m) => m.id === 'secularized').length, 1, 'modifier not stacked');
  assert.equal(rom.suzerain, 'OTT', 'unification still inherits suzerainty');
});

test('1b: formNationSafe path also carries continuity', () => {
  const s = fresh('WAL');
  s.nations.WAL.decisionsTaken = ['secularize_monasteries', 'build_danube_ports'];
  s.nations.MOL.decisionsTaken = ['generic_military_reform'];
  s.eventCounts = { 'cholera_outbreak:MOL': 3 };
  assert.ok(formNationSafe(s, ['WAL', 'MOL'], 'ROM'));
  for (const d of ['secularize_monasteries', 'build_danube_ports', 'generic_military_reform'])
    assert.ok(s.nations.ROM.decisionsTaken.includes(d), d);
  assert.equal(s.eventCounts['cholera_outbreak:ROM'], 3);
});

test('2: customs-union join fails honestly for subjects, works for independents', () => {
  const s = fresh('WAL');
  const r = joinCustomsUnion(s, 'WAL', 'FRA');
  assert.equal(r.ok, false);
  assert.match(r.msg, /subject of Ottoman/);
  assert.match(r.msg, /independence/);
  assert.equal(marketLeaderOf(s, 'WAL'), 'OTT');
  assert.equal(s.nations.WAL.customsUnion, 'OTT', 'no silent state change');
  assert.equal(joinCustomsUnion(s, 'SRB', 'GBR').ok, false, 'Serbia is a subject too');
  const ok = joinCustomsUnion(s, 'BEL', 'GBR');
  assert.ok(ok.ok, ok.msg);
  assert.equal(marketLeaderOf(s, 'BEL'), 'GBR');
});

test('3: idle Wallachia is roughly break-even, not structurally insolvent', () => {
  const s = fresh('WAL');
  const start = s.nations.WAL.treasury;
  tickDays(s, 365 * 3); // player does nothing at all
  const n = s.nations.WAL;
  assert.ok(n.alive);
  assert.ok(n.treasury > start - 180,
    `treasury ${Math.round(start)} -> ${Math.round(n.treasury)} after 3 idle years (was -159k by 1839)`);
  assert.ok(n.weeklyBalance > -1.1, `weekly ${n.weeklyBalance.toFixed(2)} (was about -2.2)`);
});

test('3b: idle Moldavia likewise (weekly settlement)', () => {
  const s = fresh('MOL');
  const start = s.nations.MOL.treasury;
  for (let w = 0; w < 156; w++) { settleWeek(s); if (w % 4 === 3) settleMonth(s); }
  const n = s.nations.MOL;
  assert.ok(n.treasury > start - 180, `MOL treasury ${Math.round(start)} -> ${Math.round(n.treasury)}`);
  assert.ok(n.weeklyBalance > -1.1, `MOL weekly ${n.weeklyBalance.toFixed(2)}`);
});

test('4: independence cost scales with Ottoman strength/hostility/era', () => {
  const mk = (ottBrig, rel, year) => {
    const s = fresh('WAL');
    formNation(s, ['WAL', 'MOL'], 'ROM');
    s.player = 'ROM'; s.date.y = year;
    setBrigades(s, 'OTT', ottBrig); setBrigades(s, 'ROM', 7);
    s.relations['ROM|OTT'] = rel; s.relations['OTT|ROM'] = rel;
    return s;
  };
  const weak = independenceCost(mk(16, 20, 1866), 'ROM');
  const strong = independenceCost(mk(40, 20, 1866), 'ROM');
  const hostile = independenceCost(mk(40, -70, 1866), 'ROM');
  const crisis = independenceCost(mk(40, -70, 1878), 'ROM');
  assert.ok(strong > weak + 150, `strong Porte costs more (${weak} -> ${strong})`);
  assert.ok(hostile > strong, `hostility costs more (${strong} -> ${hostile})`);
  assert.ok(crisis < hostile, `Eastern Crisis is cheaper (${hostile} -> ${crisis})`);
  assert.ok(weak >= 170 && hostile <= 680, 'clamped to a sane band');
});

test('4b: independence reaction is likely early vs a strong free Porte, unlikely when distracted', () => {
  const mk = (year, ottAtWar) => {
    const s = fresh('WAL');
    formNation(s, ['WAL', 'MOL'], 'ROM');
    s.player = 'ROM'; s.date.y = year;
    setBrigades(s, 'OTT', 34); setBrigades(s, 'ROM', 7);
    s.relations['ROM|OTT'] = -40; s.relations['OTT|ROM'] = -40;
    if (ottAtWar) s.wars.push({ id: 'w1', attackers: ['RUS'], defenders: ['OTT'], goals: [], score: {}, startDay: 0, battles: [] });
    return independenceReactionChance(s, 'ROM');
  };
  assert.ok(mk(1866, false) > 0.6, `1866 free Porte: ${mk(1866, false).toFixed(2)}`);
  assert.ok(mk(1866, true) < mk(1866, false) * 0.6, 'distracted Porte reacts less');
  assert.ok(mk(1878, false) < mk(1866, false), '1878 is safer than 1866');
});

test('4c: declaring independence can trigger a protectorate play (back down = suzerainty restored)', () => {
  let sawPlay = false;
  for (let seed = 1; seed <= 12 && !sawPlay; seed++) {
    const s = fresh('WAL', seed);
    formNation(s, ['WAL', 'MOL'], 'ROM');
    s.player = 'ROM'; s.date.y = 1866;
    s.nations.ROM.treasury = 3000; s.nations.ROM.prestige = 60;
    setBrigades(s, 'OTT', 34); setBrigades(s, 'ROM', 7);
    const msg = takeDecision(s, 'ROM', 'declare_independence');
    assert.equal(s.nations.ROM.suzerain, null, msg);
    const play = activePlays(s).find((p) => p.initiator === 'OTT' && p.target === 'ROM');
    if (play) {
      sawPlay = true;
      assert.equal(play.primaryGoal.type, 'protectorate');
    }
  }
  assert.ok(sawPlay, 'at least one seed produces the Ottoman ultimatum play');
});

test('4d: irredentist claim against a stronger empire draws a real reaction', () => {
  let sawPlay = false;
  for (let seed = 1; seed <= 16; seed++) {
    const s = fresh('WAL', seed);
    formNation(s, ['WAL', 'MOL'], 'ROM');
    s.player = 'ROM'; s.date.y = 1877;
    s.nations.ROM.suzerain = null; s.nations.ROM.customsUnion = null;
    setBrigades(s, 'AUS', 42); setBrigades(s, 'ROM', 8);
    const before = s.relations['ROM|AUS'] || 0;
    takeDecision(s, 'ROM', 'claim_transylvania');
    assert.ok((s.relations['ROM|AUS'] || 0) <= before - 40, 'relations take a real hit');
    if (activePlays(s).some((p) => p.initiator === 'AUS' && p.target === 'ROM')) sawPlay = true;
  }
  assert.ok(sawPlay, 'Austria sometimes answers the claim with an ultimatum play');
});

test('4e: empires pressure a weak/claiming Romanian player, never observer mode', () => {
  const s = fresh('WAL');
  formNation(s, ['WAL', 'MOL'], 'ROM');
  s.player = 'ROM'; s.date.y = 1878; s.day = (1878 - 1836) * 365;
  s.nations.ROM.suzerain = null; s.nations.ROM.customsUnion = null;
  s.nations.ROM.decisionsTaken = ['claim_transylvania'];
  s.relations['ROM|AUS'] = -70; s.relations['AUS|ROM'] = -70;
  setBrigades(s, 'AUS', 42); setBrigades(s, 'ROM', 8);
  setBrigades(s, 'OTT', 10); setBrigades(s, 'RUS', 10); // isolate Austria
  assert.ok(imperialPressureChance(s, 'AUS') > 0, 'Austria has a grievance and the strength');
  const fired = imperialPressureTick(s, 0); // forced roll
  assert.ok(fired && fired.empireId === 'AUS', JSON.stringify(fired));
  assert.ok(activePlays(s).some((p) => p.initiator === 'AUS' && p.target === 'ROM'));
  assert.equal(imperialPressureTick(s, 0), null, 'cooldown stops ultimatum spam');
  // Observer: same world, no player -> no pressure, ever.
  const o = fresh(null);
  o.date.y = 1878;
  assert.equal(imperialPressureChance(o, 'AUS'), 0);
  assert.equal(imperialPressureTick(o, 0), null);
  // A Romania with a real army is not bullied.
  const strong = fresh('WAL');
  formNation(strong, ['WAL', 'MOL'], 'ROM');
  strong.player = 'ROM'; strong.date.y = 1878;
  strong.nations.ROM.decisionsTaken = ['claim_transylvania'];
  setBrigades(strong, 'AUS', 20); setBrigades(strong, 'ROM', 16);
  assert.equal(imperialPressureChance(strong, 'AUS'), 0);
});

test('5: movement stages bite at QA-observed strengths; pinned movements fatigue', () => {
  assert.equal(movementStage(63), 'crisis', 'suffrage at 63 is a crisis now');
  assert.equal(movementStage(51), 'strike');
  assert.equal(movementStage(41), 'protest');
  assert.ok(movementFatigue(60, 41) >= 14, 'reactionary pinned for years decays');
  assert.equal(movementFatigue(60, 63), 0, 'crisis movements do not fatigue away');
  assert.equal(movementFatigue(6, 41), 0, 'no fatigue for a new movement');
});

test('5b: sustained crisis movement forces a concede/repress event for the player', () => {
  const s = fresh('WAL');
  s.nations.WAL.movements = [{
    type: 'suffrage', strength: 63, stage: 'crisis', demand: 'universal suffrage',
    monthsAtStage: 8, monthsHigh: 7, repression: 0, lastResponseDay: -9999,
    ignoredUntil: 0, revolutionCooldownUntil: 0,
  }];
  s.nations.WAL.treasury = 2000;
  s.date.y = 1885; s.day = (1885 - 1836) * 365;
  // Other player events may queue first; resolve until the crisis surfaces.
  let pending = null;
  for (let i = 0; i < 12; i++) {
    pending = checkEvents(s).pending;
    if (!pending || pending.eventId === 'movement_crisis') break;
    applyEventChoice(s, 0);
    s.day += 30;
  }
  assert.ok(pending && pending.eventId === 'movement_crisis', JSON.stringify(pending));
  const before = s.nations.WAL.treasury;
  const result = applyEventChoice(s, 0); // concede
  assert.ok(s.nations.WAL.treasury < before, `concession costs money: ${result}`);
  assert.ok(s.nations.WAL.movements[0].strength < 63, 'concession defuses the movement');
});

test('5c: a pinned middling movement resolves downward over time', () => {
  const s = fresh('WAL');
  s.nations.WAL.movements = [{
    type: 'reactionary', strength: 41, stage: 'protest', demand: 'restore the old order',
    monthsAtStage: 48, monthsHigh: 0, repression: 0, lastResponseDay: -9999,
    ignoredUntil: 0, revolutionCooldownUntil: 0,
  }];
  for (let m = 0; m < 24; m++) settlePoliticsMonthly(s, null, {});
  const mv = s.nations.WAL.movements.find((x) => x.type === 'reactionary');
  assert.ok(!mv || mv.strength < 36,
    `reactionary resolves instead of pinning (now ${mv ? mv.strength.toFixed(1) : 'gone'})`);
});

test('minors: stateStats GDP primed day one; Carol I era-gated', () => {
  const s = fresh('WAL');
  const st = stateStats(s, 'Wallachia', 'WAL');
  assert.ok(st.gdp > 500, `state GDP day one ${Math.round(st.gdp)} (was 0)`);
  const gens1836 = availableGenerals(s, 'WAL').map((g) => g.id);
  assert.ok(!gens1836.includes('carol_i'), 'no Carol I in 1836');
  assert.ok(!gens1836.includes('magheru'), 'no 1848 revolutionary in 1836');
  const army = Object.values(s.armies).find((a) => a.nation === 'WAL');
  assert.equal(assignGeneral(s, army.id, 'carol_i').ok, false);
  s.date.y = 1866;
  assert.ok(availableGenerals(s, 'ROM').some((g) => g.id === 'carol_i'), 'Carol available from 1866');
});
