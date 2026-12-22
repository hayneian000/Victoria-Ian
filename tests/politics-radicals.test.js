// Round 5 politics tests: Vic3-style radicals/loyalists flow (SoL falls ->
// radicals, SoL rises -> loyalists, decay/assimilation) and interest-group
// approval as a sum of named reasons, with angry powerful IGs driving
// movements, law opposition and revolution risk.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, lawSupport } from '../src/sim.js';
import {
  updateProvinceRadicals, igApprovalBreakdown, igAppeasement,
  settlePoliticsMonthly, movementTargets, revolutionRisk, igReport,
} from '../src/politics.js';

function stubState() {
  return { date: { y: 1845, m: 1, d: 1 }, day: 3000, wars: [],
    provinces: { cap: { id: 'cap', cultures: { romanian: 1 } } } };
}
function stubNation(over = {}) {
  return { id: 'WAL', capital: 'cap', taxRate: 0.22, warExhaustion: 0,
    laws: { religion_citizenship: 'tolerated_minorities' }, ...over };
}
function stubProv(over = {}) {
  return { sol: 15, radicals: 10, loyalists: 10, literacy: 20, pop: 1000,
    cultures: { romanian: 1 }, professions: { peasants: 700, farmers: 300 }, ...over };
}
function runMonths(state, prov, nation, solPath, ctx = {}) {
  for (const sol of solPath) {
    prov.sol = sol;
    updateProvinceRadicals(state, prov, nation, ctx);
  }
  return prov;
}
const flat = (v, n = 12) => Array(n).fill(v);
const ramp = (from, to, n = 12) => Array.from({ length: n }, (_, i) => from + (to - from) * (i + 1) / n);

test('SoL falling radicalizes, SoL rising loyalizes (change-driven, not static gap)', () => {
  const s = stubState();
  const falling = runMonths(s, stubProv(), stubNation(), ramp(16, 12));
  const steady = runMonths(s, stubProv(), stubNation(), flat(14));
  const rising = runMonths(s, stubProv(), stubNation(), ramp(12, 17));
  assert.ok(falling.radicals > steady.radicals + 4,
    `falling SoL radicals ${falling.radicals.toFixed(1)} vs steady ${steady.radicals.toFixed(1)}`);
  assert.ok(falling.loyalists < steady.loyalists,
    `falling SoL loyalists ${falling.loyalists.toFixed(1)} vs steady ${steady.loyalists.toFixed(1)}`);
  assert.ok(rising.loyalists > steady.loyalists + 3,
    `rising SoL loyalists ${rising.loyalists.toFixed(1)} vs steady ${steady.loyalists.toFixed(1)}`);
  assert.ok(rising.radicals < steady.radicals,
    `rising SoL radicals ${rising.radicals.toFixed(1)} vs steady ${steady.radicals.toFixed(1)}`);
  // Same end SoL, different history: a province that fell to 14 is more
  // radical than one that always sat at 14 - the old static-gap model
  // could not distinguish these.
  const fellTo14 = runMonths(s, stubProv(), stubNation(), ramp(18, 14));
  assert.ok(fellTo14.radicals > steady.radicals + 2,
    `fell-to-14 radicals ${fellTo14.radicals.toFixed(1)} vs always-14 ${steady.radicals.toFixed(1)}`);
});

test('radicals decay/assimilate when conditions stop feeding them', () => {
  const s = stubState();
  const prov = runMonths(s, stubProv({ radicals: 50, loyalists: 5 }), stubNation(), flat(18, 24));
  assert.ok(prov.radicals < 32, `radicals assimilate 50 -> ${prov.radicals.toFixed(1)} over 2 calm years`);
  const prov2 = runMonths(s, stubProv({ radicals: 50 }), stubNation(), flat(18, 3));
  assert.ok(prov2.radicals < 50, 'decay starts immediately');
});

test('discrimination and slavery feed radical inflow at equal SoL', () => {
  const s = stubState();
  const homogeneous = runMonths(s, stubProv(), stubNation(), flat(14));
  const minority = runMonths(s, stubProv({ cultures: { hungarian: 0.9, romanian: 0.1 } }),
    stubNation({ laws: { religion_citizenship: 'state_religion' } }), flat(14));
  assert.ok(minority.radicals > homogeneous.radicals + 2,
    `discriminated ${minority.radicals.toFixed(1)} vs homogeneous ${homogeneous.radicals.toFixed(1)}`);
  const slaveProv = stubProv({ professions: { slaves: 400, peasants: 600 } });
  const withSlaves = runMonths(s, slaveProv, stubNation(), flat(14));
  assert.ok(withSlaves.radicals > homogeneous.radicals + 2,
    `slave province ${withSlaves.radicals.toFixed(1)} vs free ${homogeneous.radicals.toFixed(1)}`);
});

test('IG approval reasons sum exactly to approval', () => {
  const s = createGame('WAL', 42);
  settlePoliticsMonthly(s);
  const n = s.nations.WAL;
  for (const [ig, entry] of Object.entries(n.igs)) {
    assert.ok(Array.isArray(entry.reasons) && entry.reasons.length >= 2, `${ig} has reasons`);
    const sum = entry.reasons.reduce((a, r) => a + r.value, 0);
    assert.ok(Math.abs(sum - entry.approval) < 0.01,
      `${ig} reasons sum ${sum.toFixed(2)} vs approval ${entry.approval.toFixed(2)}`);
  }
  // And the pure breakdown agrees, with law grievances naming the law.
  const provs = Object.values(s.provinces).filter((p) => p.owner === 'WAL');
  const bd = igApprovalBreakdown(s, n, provs, 'intelligentsia');
  assert.ok(Math.abs(bd.reasons.reduce((a, r) => a + r.value, 0) - bd.approval) < 0.01);
  assert.ok(bd.reasons.some((r) => r.kind === 'law'), 'law reasons present');
});

// A genuinely furious, powerful landowner bloc: every law they hate is in
// force, their member pops are radical, taxes are high.
function furiousLandowners() {
  const s = createGame('WAL', 42);
  const n = s.nations.WAL;
  Object.assign(n.laws, {
    governance: 'parliamentary_republic', voting: 'universal_suffrage',
    economy: 'cooperative_ownership', trade: 'free_trade',
    labor: 'workers_protections', religion_citizenship: 'multicultural_citizenship',
    military_service: 'national_militia', education: 'compulsory_education',
    slavery: 'abolition', migration: 'open_borders',
  });
  n.taxRate = 0.4;
  n.igs.landowners = { clout: 34, approval: 0, grievance: 0 };
  for (const p of Object.values(s.provinces)) {
    if (p.owner === 'WAL') { p.sol = 9; p.radicals = 35; p.loyalists = 4; }
  }
  n.radicals = 35; n.loyalists = 4;
  return s;
}

test('angry powerful IG generates a movement', () => {
  const s = furiousLandowners();
  settlePoliticsMonthly(s);
  const n = s.nations.WAL;
  assert.ok(n.igs.landowners.approval <= -25,
    `landowners furious: approval ${n.igs.landowners.approval.toFixed(1)} `
    + `(${n.igs.landowners.reasons.slice(0, 3).map((r) => `${r.label} ${r.value.toFixed(1)}`).join(', ')})`);
  const provs = Object.values(s.provinces).filter((p) => p.owner === 'WAL');
  const { targets } = movementTargets(s, n, provs);
  assert.ok(targets.reactionary >= 38, `reactionary target ${targets.reactionary.toFixed(1)}`);
  for (let i = 0; i < 5; i++) settlePoliticsMonthly(s);
  const mv = n.movements.find((m) => m.type === 'reactionary');
  assert.ok(mv && mv.strength > 15, `reactionary movement organized, strength ${mv?.strength?.toFixed(1)}`);
});

test('appeasement law raises approval by the predicted amount', () => {
  const s = furiousLandowners();
  settlePoliticsMonthly(s);
  const n = s.nations.WAL;
  const provs = Object.values(s.provinces).filter((p) => p.owner === 'WAL');
  const options = igAppeasement(s, n, provs, 'landowners');
  assert.ok(options.length >= 1, 'appeasement options exist');
  const best = options.find((o) => o.kind === 'law');
  assert.ok(best && best.delta > 2, `best law appeasement +${best?.delta?.toFixed(1)}`);
  const before = igApprovalBreakdown(s, n, provs, 'landowners').approval;
  n.laws[best.group] = best.lawId;
  const after = igApprovalBreakdown(s, n, provs, 'landowners').approval;
  assert.ok(after > before, `approval rises ${before.toFixed(1)} -> ${after.toFixed(1)}`);
  assert.ok(Math.abs((after - before) - best.delta) < 0.6,
    `actual +${(after - before).toFixed(2)} vs predicted +${best.delta.toFixed(2)}`);
});

test('revolution risk: concentrated angry power beats spread-out radicals', () => {
  // Same national radical share (30%) in both worlds.
  const concentrated = furiousLandowners();
  settlePoliticsMonthly(concentrated);
  const riskA = revolutionRisk(concentrated, concentrated.nations.WAL,
    Object.values(concentrated.provinces).filter((p) => p.owner === 'WAL'));

  const spread = createGame('WAL', 42);
  const n = spread.nations.WAL;
  for (const p of Object.values(spread.provinces)) {
    if (p.owner === 'WAL') { p.radicals = 30; p.loyalists = 10; }
  }
  n.radicals = 30; n.loyalists = 10; n.legitimacy = 60;
  // Every IG mildly unhappy, none powerful-and-furious.
  for (const ig of Object.keys(n.igs)) n.igs[ig] = { clout: 8, approval: -14, grievance: 0 };
  const riskB = revolutionRisk(spread, n,
    Object.values(spread.provinces).filter((p) => p.owner === 'WAL'));
  assert.ok(riskA > riskB + 15,
    `concentrated risk ${riskA.toFixed(1)} vs spread risk ${riskB.toFixed(1)} at equal radicals`);
});

test('furious IGs oppose laws they hate harder than content ones', () => {
  const s = createGame('USA', 7);
  const n = s.nations.USA;
  n.igs.landowners = { clout: 34, approval: 0, grievance: 0 };
  const content = lawSupport(s, n, 'slavery', 'abolition');
  n.igs.landowners.approval = -42;
  const furious = lawSupport(s, n, 'slavery', 'abolition');
  assert.ok(furious < content - 1,
    `abolition support content ${content.toFixed(1)} vs furious landowners ${furious.toFixed(1)}`);
});

test('calm prosperous nation: no furious IG, low revolution risk', () => {
  const s = createGame('GBR', 42);
  const n = s.nations.GBR;
  for (const p of Object.values(s.provinces)) {
    if (p.owner === 'GBR') { p.sol = 20; p.radicals = 3; p.loyalists = 22; }
  }
  n.radicals = 3; n.loyalists = 22;
  settlePoliticsMonthly(s);
  const report = igReport(s, 'GBR');
  assert.ok(report.cards.length === 8, 'eight IG cards');
  assert.ok(!report.mostAngry || report.mostAngry.approval > -20,
    `angriest IG ${report.mostAngry?.name} at ${report.mostAngry?.approval?.toFixed(1)}`);
  assert.ok(report.revolutionRisk < 15, `revolution risk ${report.revolutionRisk.toFixed(1)}`);
  // Cards sorted by anger x clout.
  for (let i = 1; i < report.cards.length; i++) {
    assert.ok(report.cards[i - 1].angerScore >= report.cards[i].angerScore, 'sorted by anger x clout');
  }
});

test('external approval bumps (events) become decaying grievances, books stay exact', () => {
  const s = createGame('WAL', 42);
  settlePoliticsMonthly(s);
  const n = s.nations.WAL;
  const before = n.igs.landowners.approval;
  n.igs.landowners.approval -= 18; // events.js igShift style bump
  settlePoliticsMonthly(s);
  const entry = n.igs.landowners;
  assert.ok(entry.approval < before - 8,
    `grievance bites: ${before.toFixed(1)} -> ${entry.approval.toFixed(1)}`);
  const sum = entry.reasons.reduce((a, r) => a + r.value, 0);
  assert.ok(Math.abs(sum - entry.approval) < 0.01, 'reasons still sum after external bump');
  for (let i = 0; i < 24; i++) settlePoliticsMonthly(s);
  assert.ok(Math.abs(n.igs.landowners.grievance) < 3,
    `grievance decays over 2 years: ${n.igs.landowners.grievance.toFixed(1)}`);
});
