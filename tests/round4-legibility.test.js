// Round 4 legibility: decisions metadata/gating/feedback, diplomatic
// focus mechanic, pact acceptance, army-order language, exclave pin.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, serialize, deserialize } from '../src/sim.js';
import {
  availableDecisions, takeDecision, takeDecisionResult, unifyReadiness,
} from '../src/events.js';
import {
  setDiplomaticFocus, clearDiplomaticFocus, tickDiplomaticFocus,
  diplomaticFocus, pactAcceptance, proposePact, getRelation, setRelation,
  setFrontOrder, FOCUS_GAIN_PER_MONTH, FOCUS_CAP,
} from '../src/diplomacy.js';
import { PROVINCE_POLYGONS } from '../src/mapgeo.js';

test('every decision carries category, cost, effects, requirements', () => {
  const state = createGame('WAL', 1836);
  let seen = 0;
  for (const nation of Object.values(state.nations)) {
    if (!nation.alive) continue;
    for (const d of availableDecisions(state, nation.id)) {
      seen++;
      assert.ok(d.category, `${d.id} missing category`);
      assert.ok(Array.isArray(d.effects) && d.effects.length,
        `${d.id} missing effects list`);
      assert.ok(Array.isArray(d.requirements) && d.requirements.length,
        `${d.id} missing requirements checklist`);
      assert.equal(typeof d.ok, 'boolean', `${d.id} ok must be boolean`);
      if (!d.ok) assert.ok(d.reason, `${d.id} locked without reason`);
    }
  }
  assert.ok(seen > 300, `expected 300+ decision instances, got ${seen}`);
});

test('locked Unite refuses with structured reason and changes nothing', () => {
  const state = createGame('WAL', 1836);
  const before = state.nations.WAL.treasury;
  const res = takeDecisionResult(state, 'WAL', 'unify_principalities');
  assert.equal(res.ok, false);
  assert.match(res.msg, /1856|Paris|relations|reform/i);
  assert.equal(state.nations.WAL.treasury, before);
  assert.equal(state.player, 'WAL');
  assert.ok(!state.nations.ROM?.alive);
});

test('Unite readiness checklist tracks relations and era', () => {
  const state = createGame('WAL', 1836);
  const r0 = unifyReadiness(state);
  assert.equal(r0.ready, false);
  assert.ok(r0.items.some((i) => !i.met && /1856|Paris/.test(i.label + i.detail)));
  setRelation(state, 'WAL', 'MOL', 80);
  const r1 = unifyReadiness(state);
  assert.ok(r1.pct >= r0.pct);
  assert.ok(r1.items.find((i) => /Relations/.test(i.label)).met);
});

test('Unite end-to-end: Romania forms, still Ottoman tributary', () => {
  const state = createGame('WAL', 1836);
  state.date = { y: 1859, m: 1, d: 24 };
  state.nations.WAL.treasury = 900;
  state.nations.WAL.laws.education = 'public_schools';
  setRelation(state, 'WAL', 'MOL', 70);
  const walProvs = Object.values(state.provinces).filter((p) => p.owner === 'WAL').length;
  const molProvs = Object.values(state.provinces).filter((p) => p.owner === 'MOL').length;
  const res = takeDecisionResult(state, 'WAL', 'unify_principalities');
  assert.equal(res.ok, true, res.msg);
  assert.equal(res.formed, 'ROM');
  assert.equal(state.player, 'ROM');
  assert.equal(state.nations.WAL.alive, false);
  assert.equal(state.nations.MOL.alive, false);
  const romProvs = Object.values(state.provinces).filter((p) => p.owner === 'ROM').length;
  assert.equal(romProvs, walProvs + molProvs);
  assert.equal(state.nations.ROM.suzerain || state.nations.ROM.overlord, 'OTT');
  assert.ok(state.eventLog.some((e) => /Romania|Principalities/i.test(e.title + e.text)));
  // Save/load round-trip after the decision.
  const restored = deserialize(serialize(state));
  assert.equal(restored.player, 'ROM');
  assert.ok(restored.nations.ROM.decisionsTaken.includes('unify_principalities'));
});

test('cheap decision deducts cost and marks taken', () => {
  const state = createGame('WAL', 1836);
  const d = availableDecisions(state, 'WAL')
    .find((x) => x.id === 'invite_german_colonists');
  assert.ok(d?.ok, 'colonists decision should be available in 1836');
  const before = state.nations.WAL.treasury;
  const res = takeDecisionResult(state, 'WAL', 'invite_german_colonists');
  assert.equal(res.ok, true, res.msg);
  assert.equal(state.nations.WAL.treasury, before - d.cost);
  const after = availableDecisions(state, 'WAL')
    .find((x) => x.id === 'invite_german_colonists');
  assert.equal(after.taken, true);
  assert.equal(after.ok, false);
});

test('diplomatic focus: gain, cap, switch setup, stop, upkeep', () => {
  const state = createGame('WAL', 1836);
  setRelation(state, 'WAL', 'MOL', 10);
  const msg = setDiplomaticFocus(state, 'WAL', 'MOL');
  assert.match(msg.msg, /\+2\/month/);
  const treasury0 = state.nations.WAL.treasury;
  tickDiplomaticFocus(state);
  assert.equal(getRelation(state, 'WAL', 'MOL'), 10 + FOCUS_GAIN_PER_MONTH);
  assert.equal(state.nations.WAL.treasury, treasury0 - 2);
  // Cap.
  setRelation(state, 'WAL', 'MOL', FOCUS_CAP - 1);
  tickDiplomaticFocus(state);
  assert.equal(getRelation(state, 'WAL', 'MOL'), FOCUS_CAP);
  tickDiplomaticFocus(state);
  assert.equal(getRelation(state, 'WAL', 'MOL'), FOCUS_CAP);
  assert.ok(state.notifications.some((n) => /maxed|cap/i.test(n.text)));
  // Switch: 30-day setup, no gain during setup.
  setRelation(state, 'WAL', 'RUS', 0);
  setDiplomaticFocus(state, 'WAL', 'RUS');
  tickDiplomaticFocus(state);
  assert.equal(getRelation(state, 'WAL', 'RUS'), 0);
  state.day += 31;
  tickDiplomaticFocus(state);
  assert.equal(getRelation(state, 'WAL', 'RUS'), FOCUS_GAIN_PER_MONTH);
  // Stop.
  const stop = clearDiplomaticFocus(state, 'WAL');
  assert.match(stop.msg, /stopped|called home|no longer/i);
  assert.equal(diplomaticFocus(state, 'WAL'), null);
  // Save/load keeps focus.
  setDiplomaticFocus(state, 'WAL', 'MOL');
  const restored = deserialize(serialize(state));
  assert.equal(diplomaticFocus(restored, 'WAL').target, 'MOL');
});

test('pact acceptance explains itself; refusal costs relations', () => {
  const state = createGame('WAL', 1836);
  setRelation(state, 'WAL', 'MOL', 60);
  const acc = pactAcceptance(state, 'WAL', 'MOL', 'trade');
  assert.ok(acc.chance >= 2 && acc.chance <= 97);
  assert.ok(acc.reasons.length >= 2);
  setRelation(state, 'WAL', 'RUS', -80);
  const hostile = pactAcceptance(state, 'WAL', 'RUS', 'alliance');
  assert.ok(hostile.chance < acc.chance);
  const before = getRelation(state, 'WAL', 'RUS');
  const res = proposePact(state, 'WAL', 'RUS', 'alliance');
  assert.match(res.msg, /refuses|accepted/i);
  if (!res.accepted) assert.equal(getRelation(state, 'WAL', 'RUS'), before - 5);
});

test('army order language: no "front" in player-facing message', async () => {
  const state = createGame('WAL', 1836);
  const { initArmies } = await import('../src/military.js');
  initArmies(state);
  const army = Object.values(state.armies).find((a) => a.nation === 'WAL');
  assert.ok(army, 'Wallachia should start with an army');
  const msg = setFrontOrder(state, army.id, 'defend');
  assert.match(msg.msg, /army order/i);
  assert.doesNotMatch(msg.msg, /front/i);
});

// --- exclave pin -------------------------------------------------------
// Ian's rule: a province is one contiguous landmass unless the extra
// pieces are real islands. Whitelist = provinces whose separated pieces
// are islands/archipelagos/straits or large separated national territory
// (docs/QA_EXCLAVES.md), with the maximum allowed stray-component count
// (components of area > 0.8 map units not touching the main component).
// Round 5: the counter itself was wrong -- it counted hole rings
// (city-county enclaves, Lake Balaton) as stray components, which is
// why budapest:5/vienna:1/prague:1/oradea:1/satu_mare:1 were pinned.
// Winding is now normalized (outer positive, holes negative), touch is
// vertex-to-segment, and rings union by touch OR containment (an
// enclave piece sits inside the surrounding county's outer ring).
// Habsburg entries are gone; zagreb:2 is the Dalmatian islands.
// Whitelist shrank 88 -> 70 provinces. See docs/STATES_AUDIT.md.
const EXCLAVE_WHITELIST = {"edinburgh":6,"marseille":1,"barcelona":2,"valencia":1,"seville":5,"lisbon":8,"copenhagen":4,"stockholm":1,"christiania":1,"bergen":6,"zagreb":2,"genoa":1,"st_petersburg":4,"riga":1,"helsinki":3,"istanbul":1,"salonica":3,"skopje":1,"izmir":5,"adana":1,"nis":1,"athens":3,"patras":2,"husi":1,"boston":1,"merida":1,"hermosillo":2,"los_angeles":1,"seattle":1,"toronto":1,"halifax":6,"prince_george":5,"anchorage":7,"havana":2,"san_juan":1,"port_au_prince":1,"panama":1,"caracas":2,"santiago":15,"buenos_aires":5,"belem":6,"shanghai":1,"guangzhou":1,"vladivostok":3,"tokyo":1,"osaka":2,"sapporo":3,"seoul":3,"madras":1,"rangoon":1,"bangkok":3,"saigon":1,"surabaya":2,"manila":23,"singapore":1,"kuala_lumpur":1,"isfahan":1,"herat":1,"mecca":4,"omsk":1,"krasnoyarsk":5,"irkutsk":7,"gondar":1,"harar":1,"dar_es_salaam":1,"zanzibar":1,"brazzaville":1,"lagos":1,"dakar":1,"sokoto_city":1,"antananarivo":2};

function strayComponents(d) {
  const parts = [];
  const re = /M(-?[\d.]+)[ ,](-?[\d.]+)((?:L-?[\d.]+[ ,]-?[\d.]+)*)Z?/g;
  let m;
  while ((m = re.exec(d))) {
    const pts = [[+m[1], +m[2]]];
    const lr = /L(-?[\d.]+)[ ,](-?[\d.]+)/g;
    let q;
    while ((q = lr.exec(m[3]))) pts.push([+q[1], +q[2]]);
    let a = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i]; const [x2, y2] = pts[(i + 1) % pts.length];
      a += x1 * y2 - x2 * y1;
    }
    const xs = pts.map((p) => p[0]); const ys = pts.map((p) => p[1]);
    parts.push({
      pts, area: a / 2,
      bbox: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
      cent: [xs.reduce((s, v) => s + v, 0) / xs.length,
        ys.reduce((s, v) => s + v, 0) / ys.length],
    });
  }
  const usable = parts.filter((p) => Math.abs(p.area) > 0.02);
  const n = usable.length;
  const parent = [...Array(n).keys()];
  const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  const inRing = (x, y, ring) => {
    let ins = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]; const [xj, yj] = ring[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins;
    }
    return ins;
  };
  const segD2 = (pt, a, b) => {
    const vx = b[0] - a[0]; const vy = b[1] - a[1];
    const L = vx * vx + vy * vy;
    let t = L ? ((pt[0] - a[0]) * vx + (pt[1] - a[1]) * vy) / L : 0;
    t = Math.max(0, Math.min(1, t));
    return (pt[0] - (a[0] + t * vx)) ** 2 + (pt[1] - (a[1] + t * vy)) ** 2;
  };
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const A = usable[i]; const B = usable[j];
      if (A.bbox[2] < B.bbox[0] - 0.35 || B.bbox[2] < A.bbox[0] - 0.35 ||
          A.bbox[3] < B.bbox[1] - 0.35 || B.bbox[3] < A.bbox[1] - 0.35) {
        // Disjoint bboxes can still be containment only if one bbox
        // contains the other, which disjointness rules out.
        continue;
      }
      let touch = inRing(A.cent[0], A.cent[1], B.pts) ||
        inRing(B.cent[0], B.cent[1], A.pts);
      if (!touch) {
        outer: for (const pt of A.pts) {
          for (let e = 0; e < B.pts.length; e++) {
            if (segD2(pt, B.pts[e], B.pts[(e + 1) % B.pts.length]) < 0.35 ** 2) {
              touch = true; break outer;
            }
          }
        }
      }
      if (touch) {
        const a = find(i); const b = find(j);
        if (a !== b) parent[a] = b;
      }
    }
  }
  const groups = new Map();
  usable.forEach((p, i) => {
    const r = find(i);
    groups.set(r, (groups.get(r) || 0) + Math.max(0, p.area));
  });
  const comps = [...groups.values()].sort((a, b) => b - a);
  return comps.slice(1).filter((a) => a > 0.8).length;
}

test('province contiguity: no new exclaves beyond island whitelist', () => {
  const offenders = [];
  for (const [id, d] of Object.entries(PROVINCE_POLYGONS)) {
    const strays = strayComponents(d);
    const allowed = EXCLAVE_WHITELIST[id] || 0;
    if (strays > allowed) offenders.push(`${id}: ${strays} strays > ${allowed} allowed`);
  }
  assert.deepEqual(offenders, []);
});

import { privateConstructionRules, tickPrivateConstruction, investorScore,
  projectBudget, settleWeek } from '../src/sim.js';
import { checkEvents } from '../src/events.js';

test('investment pool: law shares, private queue pays from pool not treasury', () => {
  const state = createGame('WAL', 1836);
  const w = state.nations.WAL;
  assert.equal(privateConstructionRules(w).capacityShare, 0.25); // traditionalism
  w.laws.economy = 'laissez_faire';
  assert.equal(privateConstructionRules(w).capacityShare, 0.75);
  w.laws.economy = 'traditionalism';
  w.investmentPool = 5000;
  const treasury0 = w.treasury;
  tickPrivateConstruction(state);
  const priv = w.constructionQueue.filter((q) => q.private);
  assert.ok(priv.length >= 1, 'investors queue a project when funded');
  assert.equal(w.treasury, treasury0, 'treasury untouched by private construction');
  assert.ok(w.investmentPool < 5000, 'pool paid');
  assert.ok(priv[0].investor && priv[0].reason, 'attribution + reasoning present');
  const restored = deserialize(serialize(state));
  assert.ok(restored.nations.WAL.constructionQueue.some((q) => q.private));
});

test('investor choice prefers shortage output over glut', () => {
  const state = createGame('GBR', 1836);
  const n = state.nations.GBR;
  settleWeek(state);
  const prov = Object.values(state.provinces).find((p) => p.owner === 'GBR' && p.coastal);
  const market = state.markets[n.marketId];
  // Make fabric scarce and furniture glutted in the local market.
  if (market?.goods?.fabric) market.goods.fabric.price = market.goods.fabric.basePrice * 2.2;
  if (market?.goods?.furniture) market.goods.furniture.price = market.goods.furniture.basePrice * 0.4;
  const textile = investorScore(state, n, prov, 'textile_mill');
  const furniture = investorScore(state, n, prov, 'furniture_factory');
  assert.ok(textile.score > furniture.score,
    `textile ${textile.score} should beat furniture ${furniture.score}`);
  assert.match(textile.reason, /shortage|above base/i);
});

test('budget projection matches direction and scale', () => {
  const state = createGame('WAL', 1836);
  settleWeek(state);
  const w = state.nations.WAL;
  assert.ok(w._budget, 'budget breakdown recorded');
  const proj = projectBudget(state, 'WAL', { taxRate: w.taxRate * 2 });
  assert.ok(proj.deltaTax > 0 && proj.deltaBalance > 0);
  assert.ok(Math.abs(proj.deltaTax - w._budget.taxIncome) < 0.01,
    'doubling tax rate doubles projected tax income');
});

test('event pacing: minor gap and flavour journal-only on normal', () => {
  const state = createGame('WAL', 1836);
  state.eventPacing = 'normal';
  state.lastPlayerEventDay = state.day; // just had an event
  checkEvents(state);
  if (state.pendingEvent) {
    const e = state.pendingEvent;
    assert.equal(e.tier, 'major', 'only major events interrupt inside the gap');
  }
});
