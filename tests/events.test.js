import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EVENTS, NATION_FLAVOR, checkEvents, applyEventChoice,
  availableDecisions, takeDecision, eventById, isObserver,
} from '../src/events.js';

function fakeNation(id, extra = {}) {
  return { id, name: id, capital: 'bucharest', treasury: 500, prestige: 30, infamy: 0,
    warExhaustion: 0, techs: [], laws: {}, igs: {}, modifiers: [], decisionsTaken: [],
    objectivesDone: [], alive: true, radicals: 5, loyalists: 10, literacy: 20, ...extra };
}
function fakeState({ y = 1836, player = 'WAL', nations, provinces } = {}) {
  const ns = {};
  for (const id of nations || ['WAL', 'MOL', 'AUS', 'RUS', 'OTT', 'GBR', 'FRA', 'PRU', 'SAR', 'SIC', 'PAP', 'SRB', 'GRE', 'MNE', 'SPA'])
    ns[id] = fakeNation(id);
  const ps = {};
  const owners = { bucharest: 'WAL', ploiesti: 'WAL', braila: 'WAL', galati: 'MOL', iasi: 'MOL',
    brasov: 'AUS', cluj: 'AUS', sibiu: 'AUS', cernauti: 'AUS', suceava: 'AUS',
    chisinau: 'RUS', balti: 'RUS', ismail: 'RUS', constanta: 'OTT', tulcea: 'OTT',
    sofia: 'OTT', plovdiv: 'OTT', varna: 'OTT', ruse: 'OTT', skopje: 'OTT', salonica: 'OTT' };
  for (const [id, owner] of Object.entries(provinces || owners))
    ps[id] = { id, name: id, owner, controller: owner, fort: 0, pop: 100 };
  return { version: 1, seed: 42, rngState: 42, day: (y - 1836) * 365, date: { y, m: 6, d: 1 },
    player, nations: ns, provinces: ps, wars: [], battles: {}, armies: {}, fleets: {},
    relations: {}, eventLog: [], firedEvents: [], pendingEvent: null, notifications: [], nextId: 1 };
}

test('event catalogue shape and counts', () => {
  assert.ok(EVENTS.length >= 45, `expected 45+ events, got ${EVENTS.length}`);
  const ids = new Set(EVENTS.map(e => e.id));
  assert.equal(ids.size, EVENTS.length, 'duplicate event ids');
  for (const e of EVENTS) {
    assert.equal(typeof e.title, 'string', e.id);
    assert.equal(typeof e.trigger, 'function', e.id);
    assert.equal(typeof e.text, 'function', e.id);
    assert.ok(Array.isArray(e.choices) && e.choices.length >= 2, e.id);
    for (const c of e.choices) {
      assert.equal(typeof c.label, 'string', e.id);
      assert.equal(typeof c.effects, 'function', e.id);
    }
  }
  const romania = EVENTS.filter(e => e.category === 'romania');
  assert.ok(romania.length >= 25, `Romania arc too thin: ${romania.length}`);
});

test('no event crashes on empty-ish state', () => {
  const empty = { day: 0, date: { y: 1900, m: 1, d: 1 }, player: null, nations: {}, provinces: {},
    wars: [], relations: {}, eventLog: [], firedEvents: [], pendingEvent: null, notifications: [] };
  assert.doesNotThrow(() => checkEvents(empty));
  assert.doesNotThrow(() => checkEvents({}));
  assert.doesNotThrow(() => checkEvents(null));
  for (const e of EVENTS) {
    assert.doesNotThrow(() => e.trigger(empty, 'WAL'), e.id);
    assert.doesNotThrow(() => e.text(empty, 'WAL'), e.id);
  }
});

test('trigger guards: missing nations/provinces return false, not throw', () => {
  const s = fakeState({ y: 1859 });
  delete s.nations.MOL;
  assert.equal(eventById('cuza_double_election').trigger(s, 'WAL'), false);
  const s2 = fakeState({ y: 1900 });
  delete s2.provinces.ploiesti;
  assert.equal(eventById('ploiesti_oil_boom').trigger(s2, 'WAL'), false);
});

test('checkEvents sets pending for player; applyEventChoice logs and clears', () => {
  const s = fakeState({ y: 1836, player: 'WAL' });
  const summary = checkEvents(s);
  assert.ok(s.pendingEvent, 'expected a pending player event');
  assert.equal(s.pendingEvent.nation, 'WAL');
  assert.equal(summary.pending.eventId, s.pendingEvent.eventId);
  const logBefore = s.eventLog.length;
  const result = applyEventChoice(s, 0);
  assert.equal(typeof result, 'string');
  assert.ok(result.length > 0);
  assert.equal(s.pendingEvent, null);
  assert.ok(s.eventLog.length > logBefore);
  assert.ok(s.firedEvents.length >= 1);
  // Second apply with nothing pending is a no-op.
  assert.equal(applyEventChoice(s, 0), '');
});

test('player cooldown: non-major events do not spam', () => {
  const s = fakeState({ y: 1836, player: 'WAL' });
  checkEvents(s);
  if (s.pendingEvent) applyEventChoice(s, 0);
  s.day += 5; // within 20-day cooldown
  checkEvents(s);
  if (s.pendingEvent) {
    const e = eventById(s.pendingEvent.eventId);
    assert.ok(e.major, 'only major events may break the cooldown');
  }
});

test('observer mode auto-resolves everything, never blocks on pending', () => {
  for (const player of [null, 'OBSERVER']) {
    const s = fakeState({ y: 1836, player });
    assert.ok(isObserver(s));
    const summary = checkEvents(s);
    assert.equal(s.pendingEvent, null);
    assert.ok(summary.resolved.length >= 1, 'AI events should auto-resolve');
  }
});

test('Cuza double election forms ROM (AI/observer path)', () => {
  // Window start is seed-jittered (1858-1..+2) for run variance; by 1861
  // it is always eligible.
  const s = fakeState({ y: 1861, player: null });
  // Force the historical choice deterministically by applying effects directly.
  const e = eventById('cuza_double_election');
  assert.ok(e.trigger(s, 'WAL'));
  const result = e.choices[0].effects(s, 'WAL');
  assert.ok(s.nations.ROM && s.nations.ROM.alive, result);
  assert.equal(s.nations.WAL.alive, false);
  assert.equal(s.nations.MOL.alive, false);
  assert.equal(s.provinces.bucharest.owner, 'ROM');
  assert.equal(s.provinces.iasi.owner, 'ROM');
});

test('German and Italian unification paths exist', () => {
  const s = fakeState({ y: 1871, player: null });
  const ger = eventById('ger_empire_proclaimed');
  assert.ok(ger.trigger(s, 'PRU'));
  ger.choices[0].effects(s, 'PRU');
  assert.ok(s.nations.GER && s.nations.GER.alive);
  assert.equal(s.nations.PRU.alive, false);

  const s2 = fakeState({ y: 1861, player: null });
  const ita = eventById('sar_italian_unification');
  assert.ok(ita.trigger(s2, 'SAR'));
  ita.choices[0].effects(s2, 'SAR');
  assert.ok(s2.nations.ITA && s2.nations.ITA.alive);
  // Rome absorption merges PAP into existing ITA.
  const rome = eventById('ita_rome_1870');
  s2.date.y = 1870;
  assert.ok(rome.trigger(s2, 'ITA'));
  rome.choices[0].effects(s2, 'ITA');
  assert.equal(s2.nations.PAP.alive, false);
});

test('Bulgarian emergence creates BUL from Ottoman provinces', () => {
  const s = fakeState({ y: 1879, player: null });
  const e = eventById('bulgarian_emergence_1878');
  assert.ok(e.trigger(s, 'OTT'));
  e.choices[0].effects(s, 'OTT');
  assert.ok(s.nations.BUL && s.nations.BUL.alive, 'BUL should emerge');
  assert.equal(s.provinces.sofia.owner, 'BUL');
  assert.equal(s.provinces.varna.owner, 'BUL');
});

test('1918 unions transfer the Romanian lands', () => {
  const s = fakeState({ y: 1919, player: null });
  s.nations.ROM = fakeNation('ROM'); s.nations.WAL.alive = false; s.nations.MOL.alive = false;
  s.provinces.bucharest.owner = 'ROM'; s.provinces.iasi.owner = 'ROM';
  const e = eventById('unions_1918');
  assert.ok(e.trigger(s, 'ROM'));
  e.choices[0].effects(s, 'ROM');
  for (const p of ['brasov', 'cluj', 'chisinau', 'cernauti'])
    assert.equal(s.provinces[p].owner, 'ROM', p);
});

test('decisions: canTake guards, takeDecision applies and marks taken', () => {
  const s = fakeState({ y: 1859, player: 'WAL' });
  s.nations.WAL.laws = { labor: 'free_labor' }; // post-1848 reform
  s.nations.WAL.suzerain = 'OTT'; s.nations.MOL.suzerain = 'OTT';
  const list = availableDecisions(s, 'WAL');
  assert.ok(list.length >= 8);
  const unify = list.find(d => d.id === 'unify_principalities');
  assert.ok(unify && unify.ok, unify && unify.reason);
  const result = takeDecision(s, 'WAL', 'unify_principalities');
  assert.match(result, /Rom/);
  assert.ok(s.nations.ROM.alive);
  assert.equal(s.nations.ROM.suzerain, 'OTT', 'ROM formed under Ottoman suzerainty');
  // Guards: unknown nation / unknown decision / already taken.
  assert.deepEqual(availableDecisions(s, 'XXX'), []);
  assert.match(takeDecision(s, 'ROM', 'no_such_decision'), /Unknown/);
  const s2 = fakeState({ y: 1848, player: 'WAL' });
  const early = availableDecisions(s2, 'WAL').find(d => d.id === 'unify_principalities');
  assert.equal(early.ok, false, 'no one-click 1848 union');
  assert.match(early.reason, /1856/);
  const ports = takeDecision(s2, 'WAL', 'build_danube_ports');
  assert.ok(ports.length > 0);
  assert.match(takeDecision(s2, 'WAL', 'build_danube_ports'), /Already taken/);
});

test('flavor covers Romania and Great Powers with objectives', () => {
  for (const id of ['WAL', 'MOL', 'ROM', 'GBR', 'FRA', 'PRU', 'GER', 'AUS', 'RUS', 'OTT', 'SAR', 'ITA', 'SPA']) {
    assert.ok(NATION_FLAVOR[id], id);
    assert.ok(NATION_FLAVOR[id].objectives.length >= 1, id);
    assert.ok(NATION_FLAVOR[id].decisions.length >= 2, id);
  }
  assert.ok(NATION_FLAVOR.WAL.journal.length >= 4);
});

test('smoke: real createGame + checkEvents (player and observer)', async () => {
  let sim;
  try { sim = await import('../src/sim.js'); } catch { return; } // sim written in parallel
  if (!sim.createGame) return;
  const s = sim.createGame('WAL', 1836);
  assert.doesNotThrow(() => checkEvents(s));
  const obs = sim.createGame(null, 7);
  obs.date = { y: 1859, m: 6, d: 1 }; obs.day = (1859 - 1836) * 365;
  assert.doesNotThrow(() => checkEvents(obs));
  assert.equal(obs.pendingEvent, null);
});

test('observer unification frequency sanity (events only, seeded)', () => {
  // Drive only the event layer across the key years for many seeds: ROM, GER,
  // ITA should each form in a majority of runs (85% historical AI choice).
  let rom = 0, ger = 0, ita = 0; const runs = 40;
  for (let seed = 1; seed <= runs; seed++) {
    const s = fakeState({ y: 1859, player: null });
    s.rngState = seed * 7919; s.seed = seed;
    for (const y of [1859, 1861, 1870, 1871, 1872]) {
      s.date.y = y; s.day = (y - 1836) * 365;
      for (let i = 0; i < 6; i++) checkEvents(s);
    }
    if (s.nations.ROM?.alive) rom++;
    if (s.nations.GER?.alive) ger++;
    if (s.nations.ITA?.alive) ita++;
  }
  assert.ok(rom > runs / 2, `ROM formed ${rom}/${runs}`);
  assert.ok(ger > runs / 2, `GER formed ${ger}/${runs}`);
  assert.ok(ita > runs / 2, `ITA formed ${ita}/${runs}`);
});

// ---------- World expansion (Pax Industria: 1836-1900) ----------
function worldState({ y = 1860, player = null } = {}) {
  const nations = ['WAL','MOL','AUS','RUS','OTT','GBR','FRA','PRU','SAR','SIC','PAP','SRB','GRE','MNE','SPA',
    'POR','NLD','BEL','SWE','DEN','SWI','TUS','BAV','WUR','SAX','HAN','USA','MEX','TEX','BRA','ARG','CHL',
    'PER','BOL','PRY','URY','COL','VEN','ECU','CAN','HAI','QIN','JPN','IND','PRI','SIA','IRN','AFG','KOR',
    'VIE','BUR','ETH','ZUL','TRV','MOR','SOK','LBR','MAD','EGY','UNC'];
  const owners = {
    bucharest: 'WAL', braila: 'WAL', iasi: 'MOL', galati: 'MOL', brasov: 'AUS', cluj: 'AUS', sibiu: 'AUS',
    vienna: 'AUS', budapest: 'AUS', milan: 'AUS', berlin: 'PRU', paris: 'FRA', london: 'GBR', dublin: 'GBR',
    belfast: 'GBR', cork: 'GBR', cape_town: 'GBR', durban: 'GBR', kimberley: 'GBR', singapore: 'GBR',
    rome: 'PAP', naples: 'SIC', turin: 'SAR', florence: 'TUS', madrid: 'SPA', havana: 'SPA', manila: 'SPA',
    sofia: 'OTT', plovdiv: 'OTT', varna: 'OTT', ruse: 'OTT', skopje: 'OTT', salonica: 'OTT',
    constanta: 'OTT', tulcea: 'OTT', belgrade: 'SRB', athens: 'GRE', podgorica: 'MNE',
    washington: 'USA', new_york: 'USA', richmond: 'USA', atlanta: 'USA', charleston: 'USA',
    new_orleans: 'USA', st_louis: 'USA', chicago: 'USA', seattle: 'GBR',
    austin: 'TEX', houston: 'TEX', mexico_city: 'MEX', veracruz: 'MEX', monterrey: 'MEX',
    san_francisco: 'MEX', los_angeles: 'MEX', santa_fe: 'MEX', denver: 'MEX',
    rio: 'BRA', sao_paulo: 'BRA', buenos_aires: 'ARG', santiago: 'CHL', lima: 'PER',
    la_paz: 'BOL', potosi: 'BOL', antofagasta: 'BOL', asuncion: 'PRY', montevideo: 'URY',
    bogota: 'COL', panama: 'COL', caracas: 'VEN', quito: 'ECU',
    toronto: 'CAN', montreal: 'CAN', vancouver: 'CAN',
    beijing: 'QIN', shanghai: 'QIN', guangzhou: 'QIN', nanjing: 'QIN', wuhan: 'QIN',
    xian: 'QIN', chengdu: 'QIN', hong_kong: 'QIN', taipei: 'QIN', tianjin: 'QIN',
    tokyo: 'JPN', kyoto: 'JPN', osaka: 'JPN', seoul: 'KOR',
    delhi: 'IND', bombay: 'IND', calcutta: 'IND', madras: 'IND', lahore: 'IND',
    hyderabad: 'IND', lucknow: 'IND', karachi: 'IND', dhaka: 'IND',
    rangoon: 'BUR', bangkok: 'SIA', saigon: 'VIE', batavia: 'NLD', tehran: 'IRN', kabul: 'AFG',
    cairo: 'EGY', alexandria: 'EGY', suez: 'EGY', khartoum: 'EGY',
    addis_ababa: 'ETH', gondar: 'ETH', zululand: 'ZUL', pretoria: 'TRV', johannesburg: 'TRV',
    bloemfontein: 'UNC', fez: 'MOR', marrakech: 'MOR', sokoto_city: 'SOK',
    monrovia: 'LBR', antananarivo: 'MAD',
    // Unowned Scramble targets.
    lagos: null, accra: null, dakar: null, kinshasa: null, nairobi: null,
    dar_es_salaam: null, maputo: null, luanda: null, windhoek: null, harare: null, mogadishu: null,
  };
  const s = fakeState({ y, player, nations, provinces: owners });
  for (const n of Object.values(s.nations)) { n.treasury = 900; n.solAvg = 10; n.capital = 'bucharest'; }
  s.nations.USA.capital = 'washington'; s.nations.QIN.capital = 'beijing';
  s.nations.JPN.capital = 'tokyo'; s.nations.FRA.capital = 'paris';
  s.nations.EGY.capital = 'cairo'; s.nations.ETH.capital = 'addis_ababa';
  for (const id of ['USA', 'BRA', 'SPA']) s.nations[id].laws = { slavery: 'slavery_allowed' };
  s.nations.RUS.laws = { labor: 'serfdom' };
  for (const p of Object.values(s.provinces)) {
    p.pop = 500; p.radicals = 5; p.sol = 10; p.occupation = 0;
    p.professions = { farmers: 60, laborers: 20, slaves: 0 };
  }
  s.provinces.richmond.professions.slaves = 40;
  s.provinces.new_york.professions.slaves = 10;
  s.provinces.rio.professions.slaves = 50;
  s.provinces.havana.professions.slaves = 30;
  s.migrationStats = { emigration: 0, immigration: 0 };
  return s;
}
const clone = s => JSON.parse(JSON.stringify(s));

test('world catalogue: region counts and 1900 sandbox gating', () => {
  assert.ok(EVENTS.length >= 180, `expected 180+ events, got ${EVENTS.length}`);
  const by = c => EVENTS.filter(e => e.category === c).length;
  assert.ok(by('europe') >= 30 && by('americas') >= 30 && by('asia') >= 24 && by('africa') >= 20,
    `regions europe=${by('europe')} americas=${by('americas')} asia=${by('asia')} africa=${by('africa')}`);
  assert.ok(by('politics') >= 6, 'movements/leaders/coups present');
  const sandbox = EVENTS.filter(e => e.sandboxOnly);
  assert.ok(sandbox.length >= 10, 'post-1900 events gated sandbox-only');
  for (const id of ['entry_1916', 'unions_1918', 'july_crisis_1914', 'russian_revolution_1917'])
    assert.ok(eventById(id).sandboxOnly, id);
  // Game ends 1900: no events resolve after, unless sandboxMode.
  const late = worldState({ y: 1916 });
  assert.deepEqual(checkEvents(late).resolved, []);
  const sb = worldState({ y: 1914 }); sb.sandboxMode = true;
  const summary = checkEvents(sb);
  assert.ok(summary.resolved.length >= 1, 'sandbox mode still resolves post-1900 content');
});

test('sweep: every choice of every event is crash-safe (empty + world state)', () => {
  const empty = { day: 0, date: { y: 1860, m: 6, d: 1 }, player: null, nations: {}, provinces: {},
    wars: [], relations: {}, eventLog: [], firedEvents: [], pendingEvent: null, notifications: [] };
  const world = worldState({ y: 1860 });
  for (const e of EVENTS) {
    for (const c of e.choices) {
      assert.doesNotThrow(() => c.effects(clone(empty), 'WAL'), `${e.id} empty`);
      const s = clone(world);
      let result;
      assert.doesNotThrow(() => { result = c.effects(s, e.nation === 'any' ? 'USA' : e.nation); }, `${e.id} world`);
      assert.equal(typeof result, 'string', `${e.id} returns result text`);
    }
    assert.doesNotThrow(() => e.trigger(clone(world), 'USA'), `${e.id} trigger`);
    assert.doesNotThrow(() => e.text(clone(world), 'USA'), `${e.id} text`);
  }
});

test('Civil War: CSA forms as a real nation, armies defect, emancipation, restoration', () => {
  const s = worldState({ y: 1861 });
  s.armies = {
    a1: { id: 'a1', nation: 'USA', province: 'richmond', brigades: [{ type: 'infantry', strength: 3000, org: 60 }] },
    a2: { id: 'a2', nation: 'USA', province: 'washington', brigades: [{ type: 'infantry', strength: 3000, org: 60 }] },
  };
  const sec = eventById('usa_civil_war_secession');
  assert.ok(sec.trigger(s, 'USA'));
  sec.choices[0].effects(s, 'USA');
  assert.ok(s.nations.CSA && s.nations.CSA.alive, 'CSA formed');
  assert.ok(s.nations.USA.alive, 'USA survives secession');
  assert.equal(s.provinces.richmond.owner, 'CSA');
  assert.equal(s.provinces.atlanta.owner, 'CSA');
  assert.equal(s.armies.a1.nation, 'CSA', 'southern regiment defects');
  assert.ok(Object.values(s.armies).some(a => a.nation === 'CSA'), 'CSA armies exist');
  assert.ok(s.wars.some(w => w.attackers.includes('USA') && w.defenders.includes('CSA')), 'restoration war');
  const em = eventById('usa_emancipation_proclamation');
  assert.ok(em.trigger(s, 'USA'));
  em.choices[0].effects(s, 'USA');
  assert.equal(s.nations.USA.laws.slavery, 'slavery_banned');
  assert.equal(s.provinces.new_york.professions.slaves, 0, 'slave pops freed');
  assert.ok(s.provinces.new_york.professions.farmers > 60);
  s.date.y = 1865;
  const out = eventById('usa_civil_war_outcome');
  assert.ok(out.trigger(s, 'USA'));
  out.choices[0].effects(s, 'USA');
  assert.equal(s.nations.CSA.alive, false, 'CSA dissolved');
  assert.equal(s.provinces.richmond.owner, 'USA', 'South restored');
  assert.equal(s.wars.length, 0);
  // Compromise path averts secession.
  const s2 = worldState({ y: 1861 });
  sec.choices[2].effects(s2, 'USA');
  assert.ok(!s2.nations.CSA, 'compromise averts CSA');
  s2.date.y = 1870;
  assert.ok(eventById('usa_secession_renewed').trigger(s2, 'USA'), 'crisis returns if slavery persists');
});

test('Taiping and Mahdist states form, fight, and can be reconquered', () => {
  const s = worldState({ y: 1851 });
  const tp = eventById('taiping_outbreak');
  assert.ok(tp.trigger(s, 'QIN'));
  tp.choices[0].effects(s, 'QIN');
  assert.ok(s.nations.TPG && s.nations.TPG.alive, 'TPG formed');
  assert.equal(s.provinces.nanjing.owner, 'TPG');
  assert.ok(s.nations.QIN.alive);
  assert.ok(Object.values(s.armies).some(a => a.nation === 'TPG'));
  assert.ok(s.provinces.nanjing.pop < 500, 'contested mortality');
  s.date.y = 1864;
  const out = eventById('taiping_outcome');
  assert.ok(out.trigger(s, 'QIN'));
  out.choices[0].effects(s, 'QIN');
  assert.equal(s.nations.TPG.alive, false);
  assert.equal(s.provinces.nanjing.owner, 'QIN');

  const s2 = worldState({ y: 1882 });
  const mh = eventById('mahdist_revolt');
  assert.ok(mh.trigger(s2, 'EGY'));
  mh.choices[0].effects(s2, 'EGY');
  assert.ok(s2.nations.MAH && s2.nations.MAH.alive, 'MAH formed');
  assert.equal(s2.provinces.khartoum.owner, 'MAH');
  s2.date.y = 1898;
  const rec = eventById('mahdist_reconquest');
  assert.ok(rec.trigger(s2, 'GBR'));
  rec.choices[0].effects(s2, 'GBR');
  assert.equal(s2.nations.MAH.alive, false);
  assert.equal(s2.provinces.khartoum.owner, 'EGY');
});

test('Paris Commune only after French defeat + radical workers', () => {
  const s = worldState({ y: 1871 });
  s.nations.FRA.radicals = 25;
  const commune = eventById('fra_paris_commune');
  assert.equal(commune.trigger(s, 'FRA'), false, 'no defeat, no Commune');
  s.flags = { fra_defeated_1871: true };
  assert.ok(commune.trigger(s, 'FRA'), 'defeat + radicals triggers');
  commune.choices[0].effects(s, 'FRA');
  assert.ok(Object.values(s.armies).some(a => a.province === 'paris'), 'communard brigades hold Paris');
  assert.ok(s.provinces.paris.occupation > 0);
});

test('Irish famine chain + Corn Laws', () => {
  const s = worldState({ y: 1845 });
  const blight = eventById('irish_famine_blight');
  assert.ok(blight.trigger(s, 'GBR'));
  const popBefore = s.provinces.cork.pop;
  blight.choices[1].effects(s, 'GBR'); // laissez-faire
  assert.ok(s.provinces.cork.pop < popBefore, 'famine mortality');
  assert.ok(s.migrationStats.emigration > 0, 'famine emigration recorded');
  s.firedEvents.push('irish_famine_blight'); s.date.y = 1847;
  assert.ok(eventById('irish_famine_peak').trigger(s, 'GBR'));
  s.date.y = 1849;
  assert.ok(eventById('irish_emigration_clearances').trigger(s, 'GBR'));
  const corn = eventById('gbr_corn_laws_repeal');
  const s2 = worldState({ y: 1846 });
  assert.ok(corn.trigger(s2, 'GBR'));
  corn.choices[0].effects(s2, 'GBR');
  assert.equal(s2.nations.GBR.laws.trade, 'free_trade');
});

test('Russian emancipation tied to serfdom law; delay costs mount', () => {
  const s = worldState({ y: 1861 });
  const em = eventById('rus_emancipation_1861');
  assert.ok(em.trigger(s, 'RUS'));
  em.choices[0].effects(s, 'RUS');
  assert.equal(s.nations.RUS.laws.labor, 'free_labor');
  const s2 = worldState({ y: 1865 });
  assert.ok(eventById('rus_serfdom_delay_cost').trigger(s2, 'RUS'));
  assert.equal(eventById('rus_emancipation_1861').trigger(worldState({ y: 1850 }), 'RUS'), false);
});

test('German fork: Kleindeutschland path and Grossdeutschland derail', () => {
  const s = worldState({ y: 1866 });
  s.firedEvents.push('pru_austro_prussian_1866');
  const fork = eventById('pru_gross_vs_klein');
  assert.ok(fork.trigger(s, 'PRU'));
  fork.choices[0].effects(s, 'PRU');
  assert.ok(s.flags.kleindeutschland);
  assert.ok(eventById('ngc_formation').trigger(s, 'PRU'));
  eventById('ngc_formation').choices[0].effects(s, 'PRU');
  s.date.y = 1868;
  assert.ok(eventById('south_german_states_join').trigger(s, 'PRU'));
  const s2 = worldState({ y: 1866 });
  s2.firedEvents.push('pru_austro_prussian_1866');
  fork.choices[1].effects(s2, 'PRU');
  assert.ok(s2.nations.GER && s2.nations.GER.alive, 'Grossdeutschland forms GER');
  assert.equal(s2.nations.AUS.alive, false, 'Austria absorbed');
});

test('Italian chain: Cavour, war, Garibaldi, plebiscites', () => {
  const s = worldState({ y: 1858 });
  const cav = eventById('sar_cavour_plombieres');
  assert.ok(cav.trigger(s, 'SAR'));
  cav.choices[0].effects(s, 'SAR');
  s.date.y = 1859;
  assert.ok(eventById('ita_war_austria_1859').trigger(s, 'SAR'));
  eventById('ita_war_austria_1859').choices[0].effects(s, 'SAR');
  assert.equal(s.provinces.milan.owner, 'SAR');
  assert.ok(s.wars.some(w => w.attackers.includes('FRA') || w.defenders.includes('FRA')), 'France joins');
  s.date.y = 1860;
  const gar = eventById('garibaldi_thousand');
  assert.ok(gar.trigger(s, 'SAR'));
  gar.choices[0].effects(s, 'SAR');
  assert.equal(s.provinces.naples.owner, 'SAR');
  assert.equal(s.nations.SIC.alive, false);
  assert.ok(eventById('ita_plebiscites').trigger(s, 'SAR'));
});

test('Crimean chain: holy places, intervention, Black Sea neutralization', () => {
  const s = worldState({ y: 1853 });
  const hp = eventById('crimean_holy_places');
  assert.ok(hp.trigger(s, 'RUS'));
  hp.choices[0].effects(s, 'RUS');
  assert.ok(s.wars.some(w => w.attackers.includes('RUS') && w.defenders.includes('OTT')));
  s.date.y = 1854;
  assert.ok(eventById('crimean_intervention').trigger(s, 'GBR'));
  eventById('crimean_intervention').choices[0].effects(s, 'GBR');
  assert.ok(s.wars.some(w => w.defenders.includes('GBR') && w.defenders.includes('OTT') && w.attackers.includes('RUS')), 'GBR props up Ottomans');
  s.firedEvents.push('crimean_holy_places'); s.date.y = 1856;
  assert.ok(eventById('crimean_paris_black_sea').trigger(s, 'RUS'));
});

test('Abolition: Brazil Golden Law 1888 and republic; France 1848; Cuba', () => {
  const s = worldState({ y: 1888 });
  const gl = eventById('bra_golden_law');
  assert.ok(gl.trigger(s, 'BRA'));
  gl.choices[0].effects(s, 'BRA');
  assert.equal(s.nations.BRA.laws.slavery, 'slavery_banned');
  assert.equal(s.provinces.rio.professions.slaves, 0);
  s.date.y = 1889;
  assert.ok(eventById('bra_republic_1889').trigger(s, 'BRA'));
  const s2 = worldState({ y: 1848 });
  s2.nations.FRA.laws = { slavery: 'slavery_allowed' };
  assert.ok(eventById('fra_abolition_1848').trigger(s2, 'FRA'));
  const s3 = worldState({ y: 1875 });
  assert.ok(eventById('spa_cuba_puerto_rico_abolition').trigger(s3, 'SPA'));
  eventById('spa_cuba_puerto_rico_abolition').choices[0].effects(s3, 'SPA');
  assert.equal(s3.provinces.havana.professions.slaves, 0);
});

test('Asia chains: Opium, Meiji, Self-Strengthening, Hundred Days', () => {
  const s = worldState({ y: 1839 });
  assert.ok(eventById('qin_opium_prohibition').trigger(s, 'QIN'));
  eventById('qin_opium_prohibition').choices[0].effects(s, 'QIN');
  assert.ok(s.wars.some(w => w.attackers.includes('GBR') && w.defenders.includes('QIN')));
  s.date.y = 1842;
  // R6: Nanjing needs Britain actually winning, not just the calendar.
  const opiumWar = s.wars.find(w => w.attackers.includes('GBR') && w.defenders.includes('QIN'));
  opiumWar.score = { GBR: -40, QIN: 40 };
  assert.ok(!eventById('qin_opium_war_treaty').trigger(s, 'QIN'), 'no treaty while Qing winning');
  opiumWar.score = { GBR: 25, QIN: -25 };
  assert.ok(eventById('qin_opium_war_treaty').trigger(s, 'QIN'));
  eventById('qin_opium_war_treaty').choices[0].effects(s, 'QIN');
  assert.equal(s.provinces.hong_kong.owner, 'GBR', 'Hong Kong ceded');
  assert.ok(s.flags.nanjing_treaty);

  const j = worldState({ y: 1853 });
  assert.ok(eventById('jpn_perry_black_ships').trigger(j, 'JPN'));
  eventById('jpn_perry_black_ships').choices[0].effects(j, 'JPN');
  j.date.y = 1868;
  assert.ok(eventById('jpn_boshin_war').trigger(j, 'JPN'));
  eventById('jpn_boshin_war').choices[0].effects(j, 'JPN');
  j.date.y = 1872;
  assert.ok(eventById('jpn_meiji_reforms').trigger(j, 'JPN'));
  eventById('jpn_meiji_reforms').choices[0].effects(j, 'JPN');
  assert.ok(j.flags.meiji_modernizing);
  j.date.y = 1877;
  assert.ok(eventById('jpn_satsuma_rebellion').trigger(j, 'JPN'));
  j.date.y = 1890;
  assert.ok(eventById('jpn_constitution_industry').trigger(j, 'JPN'));

  const q = worldState({ y: 1865 });
  assert.ok(eventById('qin_self_strengthening').trigger(q, 'QIN'));
  eventById('qin_self_strengthening').choices[0].effects(q, 'QIN');
  q.date.y = 1880;
  assert.ok(eventById('qin_beiyang_fleet').trigger(q, 'QIN'));
  q.date.y = 1898; q.flags.sino_japanese_war = true;
  assert.ok(eventById('qin_hundred_days').trigger(q, 'QIN'));
});

test('Suez chain: concession to opening to shares to occupation', () => {
  const s = worldState({ y: 1854 });
  assert.ok(eventById('egy_suez_concession').trigger(s, 'EGY'));
  eventById('egy_suez_concession').choices[0].effects(s, 'EGY');
  s.date.y = 1865;
  assert.ok(eventById('egy_suez_construction').trigger(s, 'EGY'));
  s.date.y = 1869;
  assert.ok(eventById('suez_opening').trigger(s, 'EGY'));
  eventById('suez_opening').choices[0].effects(s, 'EGY');
  assert.equal(s.suezOpen, true, 'state.suezOpen set');
  s.date.y = 1875;
  assert.ok(eventById('gbr_suez_shares').trigger(s, 'GBR'));
  eventById('gbr_suez_shares').choices[0].effects(s, 'GBR');
  s.date.y = 1881;
  assert.ok(eventById('egy_debt_urabi').trigger(s, 'EGY'));
  eventById('egy_debt_urabi').choices[0].effects(s, 'EGY');
  s.date.y = 1882;
  assert.ok(eventById('gbr_occupation_egypt').trigger(s, 'GBR'));
});

test('Africa resistance: Adwa, Isandlwana, Scramble claim', () => {
  const s = worldState({ y: 1896 });
  const adwa = eventById('eth_adwa');
  assert.ok(adwa.trigger(s, 'ETH'));
  const itaPrestige = s.nations.ITA ? 30 : 0;
  s.nations.ITA = fakeNation('ITA'); s.nations.ITA.prestige = 60;
  adwa.choices[0].effects(s, 'ETH');
  assert.ok(s.nations.ETH.alive && s.flags.adwa_victory);
  assert.ok(s.nations.ITA.prestige < 60, 'Italy humiliated');
  const z = worldState({ y: 1879 });
  const zw = eventById('zulu_war');
  assert.ok(zw.trigger(z, 'GBR'));
  const gbrPrestige = z.nations.GBR.prestige;
  zw.choices[1].effects(z, 'GBR'); // undercommit -> Isandlwana
  assert.ok(z.nations.GBR.prestige < gbrPrestige);
  assert.ok(Object.values(z.armies).some(a => a.nation === 'ZUL'), 'impi spawned');
  const sc = worldState({ y: 1886 });
  eventById('scramble_race').choices[0].effects(sc, 'GBR');
  assert.ok(sc.provinces.lagos.owner === 'GBR' ||
    sc.nations.GBR.modifiers.some(m => m.id === 'scramble_claims'), 'colonization queued or claimed');
});

test('world flavor: USA/QIN/JPN objectives and key decisions work', () => {
  for (const id of ['USA', 'QIN', 'JPN', 'MEX', 'BRA', 'ARG', 'ETH', 'EGY', 'CSA', 'TPG', 'MAH']) {
    assert.ok(NATION_FLAVOR[id], id);
    assert.ok(NATION_FLAVOR[id].objectives.length >= 2, id);
    assert.ok(NATION_FLAVOR[id].decisions.length >= 2, id);
  }
  const s = worldState({ y: 1860, player: 'USA' });
  assert.match(takeDecision(s, 'USA', 'manifest_destiny_decision'), /Expansion|destiny/i);
  assert.match(takeDecision(s, 'USA', 'emancipation_proclamation_decision'), /Emancipation/);
  assert.equal(s.nations.USA.laws.slavery, 'slavery_banned');
  const j = worldState({ y: 1872, player: 'JPN' });
  assert.match(takeDecision(j, 'JPN', 'meiji_reforms_decision'), /Prefectures|conscripts/i);
  assert.ok(j.flags.meiji_modernizing);
  const q = worldState({ y: 1865, player: 'QIN' });
  assert.match(takeDecision(q, 'QIN', 'self_strengthening_decision'), /arsenal/i);
  const b = worldState({ y: 1888, player: 'BRA' });
  assert.match(takeDecision(b, 'BRA', 'golden_law_decision'), /abolished/i);
  const g = worldState({ y: 1886, player: 'GBR' });
  const charter = availableDecisions(g, 'GBR').find(d => d.id === 'colonial_charter');
  assert.ok(charter && charter.ok, 'GBR colonial charter available');
  assert.match(takeDecision(g, 'GBR', 'colonial_charter'), /charter/i);
  let decisionCount = 0;
  for (const f of Object.values(NATION_FLAVOR)) decisionCount += (f.decisions || []).length;
  assert.ok(decisionCount >= 140, `decisions ${decisionCount}`);
});

test('observer world: auto-resolves, never blocks, historical outcomes majority', () => {
  let rom = 0, ger = 0, ita = 0, csa = 0, tpg = 0, braAbolished = 0, ethAlive = 0;
  const runs = 16;
  for (let seed = 1; seed <= runs; seed++) {
    const s = worldState({ y: 1851, player: null });
    s.rngState = seed * 104729; s.seed = seed;
    for (const y of [1851, 1859, 1861, 1863, 1865, 1871, 1888, 1896]) {
      s.date.y = y; s.day = (y - 1836) * 365;
      for (let i = 0; i < 8; i++) {
        const summary = checkEvents(s);
        assert.equal(s.pendingEvent, null, 'observer never blocks');
        assert.ok(summary);
      }
    }
    if (s.nations.ROM?.alive) rom++;
    if (s.nations.GER?.alive) ger++;
    if (s.nations.ITA?.alive) ita++;
    if (s.nations.CSA?.alive || s.flags?.union_restored || s.flags?.csa_independent) csa++;
    if (s.nations.TPG?.alive || s.flags?.taiping_crushed || s.flags?.taiping) tpg++;
    if (s.nations.BRA && !hasSlaveryCheck(s)) braAbolished++;
    if (s.nations.ETH?.alive) ethAlive++;
  }
  function hasSlaveryCheck(s) {
    return s.nations.BRA.laws?.slavery === 'slavery_allowed' && !s.nations.BRA.slaveryAbolished;
  }
  assert.ok(rom > runs / 2, `ROM ${rom}/${runs}`);
  assert.ok(ger > runs / 2, `GER ${ger}/${runs}`);
  assert.ok(ita > runs / 2, `ITA ${ita}/${runs}`);
  assert.ok(csa > runs / 2, `Civil War/CSA ${csa}/${runs}`);
  assert.ok(tpg > runs / 2, `Taiping ${tpg}/${runs}`);
  assert.ok(braAbolished > runs / 2, `Brazil abolition ${braAbolished}/${runs}`);
  assert.ok(ethAlive > runs / 2, `Ethiopia survives ${ethAlive}/${runs}`);
});

test('QA fixes: declare_independence clears suzerainty; timeline gating', () => {
  const s = fakeState({ y: 1878, player: 'ROM' });
  s.nations.ROM = fakeNation('ROM', { suzerain: 'OTT', customsUnion: 'OTT', treasury: 900, prestige: 60 });
  s.nations.WAL.alive = false; s.nations.MOL.alive = false;
  s.provinces.bucharest.owner = 'ROM';
  const dec = availableDecisions(s, 'ROM').find(d => d.id === 'declare_independence');
  assert.ok(dec && dec.ok, dec && dec.reason);
  takeDecision(s, 'ROM', 'declare_independence');
  assert.equal(s.nations.ROM.suzerain, null);
  assert.equal(s.nations.ROM.customsUnion, null);
  // Independence-war event does not fire for an already-independent Romania.
  assert.equal(eventById('independence_war_1877').trigger(s, 'ROM'), false);
  // Kingdom event does not fire for a tributary.
  const s2 = fakeState({ y: 1881, player: 'ROM' });
  s2.nations.ROM = fakeNation('ROM', { suzerain: 'OTT' });
  assert.equal(eventById('kingdom_1881').trigger(s2, 'ROM'), false);
});
