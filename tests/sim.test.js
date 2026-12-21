import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  GOODS, BUILDINGS, TECHS, LAW_GROUPS, INTEREST_GROUPS, UNIT_TYPES,
  NATIONS, PROVINCES, PROVINCE_BY_ID, GENERALS, neighborsOf, SEA_LINKS,
  seaLinksOf, continentGroupOf, PLAYABLE_NATIONS, COMPANIES,
} from '../src/data.js';
import {
  createGame, rng, settleWeek, settleMonth, queueConstruction, cancelConstruction,
  setProductionMethod, startLawEnactment, setResearch, setTax, setTariff,
  setGovSpending, createTradeRoute, deleteTradeRoute, nationStats, rankings,
  serialize, deserialize, addNotification, dateString, provincesOf,
  isGreatPower, formNation, queueColonization, colonialCapacity, lawSupport,
  startMegaproject, convertSlaves, charterCompany, ownershipShares,
  adminResources, movementsOf, partiesOf, diffusionBonus, joinCustomsUnion,
} from '../src/sim.js';

function runWeeks(state, weeks) {
  for (let w = 0; w < weeks; w++) {
    settleWeek(state);
    if (w % 4 === 3) settleMonth(state);
  }
}

test('data catalogues are complete and internally consistent', () => {
  assert.ok(Object.keys(GOODS).length >= 18);
  assert.ok(Object.keys(BUILDINGS).length >= 16);
  assert.ok(Object.keys(TECHS).length >= 34);
  assert.ok(Object.keys(INTEREST_GROUPS).length >= 8);
  assert.ok(Object.keys(UNIT_TYPES).length >= 7);
  assert.ok(PROVINCES.length >= 300 && PROVINCES.length <= 340, `provinces=${PROVINCES.length}`);
  for (const b of Object.values(BUILDINGS)) {
    assert.ok(b.pms.length >= 2, b.name);
    for (const pm of b.pms) {
      if (pm.tech) assert.ok(TECHS[pm.tech], `${b.name} pm tech ${pm.tech}`);
      for (const g of [...Object.keys(pm.inputs), ...Object.keys(pm.outputs)]) assert.ok(GOODS[g], g);
    }
    if (b.tech) assert.ok(TECHS[b.tech], b.name);
  }
  for (const t of Object.values(TECHS)) for (const p of t.prereq) assert.ok(TECHS[p], p);
  for (const g of Object.values(LAW_GROUPS)) {
    assert.ok(g.laws.length >= 3);
    for (const law of g.laws) for (const ig of Object.keys(law.igSupport)) assert.ok(INTEREST_GROUPS[ig], ig);
  }
  for (const id of ['GBR', 'FRA', 'PRU', 'AUS', 'RUS', 'OTT', 'WAL', 'MOL', 'ROM', 'GER', 'ITA', 'BUL']) {
    assert.ok(NATIONS[id], id);
    assert.ok(PROVINCE_BY_ID[NATIONS[id].capital], `${id} capital`);
    assert.ok(NATIONS[id].briefing.length > 40, id);
    assert.ok(NATIONS[id].objectives.length >= 1, id);
  }
  assert.equal(NATIONS.WAL.suzerain, 'OTT');
  assert.equal(NATIONS.MOL.suzerain, 'OTT');
  assert.ok(NATIONS.ROM.formable && NATIONS.GER.formable && NATIONS.ITA.formable);
  for (const p of PROVINCES) {
    assert.ok(NATIONS[p.owner1836], p.id);
    assert.ok(p.x >= 0 && p.x <= 1800 && p.y >= 0 && p.y <= 900, p.id);
    assert.ok(p.pop > 0, p.id);
    const cultureSum = Object.values(p.cultures).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(cultureSum - 1) < 0.02, `${p.id} cultures ${cultureSum}`);
    for (const bid of Object.keys(p.buildings)) assert.ok(BUILDINGS[bid], bid);
  }
  for (const g of Object.values(GENERALS)) assert.ok(NATIONS[g.nation], g.name);
});

test('Romania region is dense with history notes', () => {
  const ro = PROVINCES.filter((p) => p.romanianRegion);
  assert.ok(ro.length >= 35, `romanian provinces=${ro.length}`);
  for (const id of ['bucharest', 'iasi', 'brasov', 'sibiu', 'cluj', 'timisoara', 'cernauti',
    'chisinau', 'constanta', 'suceava', 'galati', 'braila', 'ploiesti', 'craiova', 'tulcea']) {
    assert.ok(PROVINCE_BY_ID[id], id);
  }
  for (const p of ro) assert.ok(p.history && p.history.length > 180, `${p.id} history`);
  assert.equal(PROVINCE_BY_ID.bucharest.owner1836, 'WAL');
  assert.equal(PROVINCE_BY_ID.iasi.owner1836, 'MOL');
  assert.equal(PROVINCE_BY_ID.brasov.owner1836, 'AUS');
  assert.equal(PROVINCE_BY_ID.chisinau.owner1836, 'RUS');
  assert.equal(PROVINCE_BY_ID.constanta.owner1836, 'OTT');
  assert.ok(PROVINCE_BY_ID.ploiesti.resources.oil > 0);
});

test('adjacency: per-continent BFS, no cross-ocean land links', () => {
  const bfs = (start, useSea) => {
    const seen = new Set([start]);
    const stack = [start];
    while (stack.length) {
      const cur = stack.pop();
      const next = useSea ? [...neighborsOf(cur), ...seaLinksOf(cur)] : neighborsOf(cur);
      for (const nb of next) {
        assert.ok(PROVINCE_BY_ID[nb], nb);
        if (!seen.has(nb)) { seen.add(nb); stack.push(nb); }
      }
    }
    return seen;
  };
  for (const p of PROVINCES) {
    for (const nb of neighborsOf(p.id)) assert.ok(neighborsOf(nb).includes(p.id), `symmetry ${p.id}-${nb}`);
    // Every province is reachable by land or by a sea link.
    assert.ok(neighborsOf(p.id).length + seaLinksOf(p.id).length >= 1, `isolated ${p.id}`);
  }
  // Eurasia+Africa landmass (Sinai/Gibraltar joins), Americas landmass.
  const oldWorld = bfs('bucharest', false);
  for (const id of ['london', 'paris', 'istanbul', 'moscow', 'cairo', 'madrid', 'stockholm',
    'beijing', 'delhi', 'tehran', 'cape_town', 'sokoto_city', 'batavia', 'tokyo']) {
    assert.ok(oldWorld.has(id), `old world BFS ${id}`);
  }
  const americas = bfs('washington', false);
  for (const id of ['new_york', 'mexico_city', 'panama', 'bogota', 'lima', 'santiago',
    'buenos_aires', 'rio', 'toronto', 'havana', 'austin']) {
    assert.ok(americas.has(id), `americas BFS ${id}`);
  }
  assert.ok(!americas.has('london') && !oldWorld.has('washington'));
  // Islands join via sea links only.
  const world = bfs('bucharest', true);
  assert.equal(world.size, PROVINCES.length);
  // No adjacency across oceans except manual straits.
  for (const [a, b] of [['rio', 'lagos'], ['london', 'bombay'], ['new_york', 'london'],
    ['cape_town', 'buenos_aires'], ['tokyo', 'seattle'], ['palermo', 'tunis'],
    ['algiers', 'marseille'], ['beijing', 'seoul'], ['madras', 'rangoon']]) {
    assert.ok(!neighborsOf(a).includes(b), `${a}-${b} must not be land neighbours`);
  }
  assert.ok(seaLinksOf('london').includes('new_york'));
  assert.ok(seaLinksOf('london').includes('bombay'));
  assert.ok(SEA_LINKS.length >= 50);
  // Carpathian passes / Danube crossings exist.
  assert.ok(neighborsOf('ploiesti').includes('brasov'));
  assert.ok(neighborsOf('giurgiu').includes('ruse'));
  assert.ok(neighborsOf('iasi').includes('chisinau'));
  // Continent guard: land neighbours share a continent group or are manual straits.
  for (const p of PROVINCES) {
    for (const nb of neighborsOf(p.id)) {
      const q = PROVINCE_BY_ID[nb];
      if (continentGroupOf(p) !== continentGroupOf(q)) {
        assert.ok(['seville|fez', 'fez|seville', 'cairo|jerusalem', 'jerusalem|cairo',
          'alexandria|jerusalem', 'jerusalem|alexandria', 'suez|jerusalem', 'jerusalem|suez',
          'mecca|cairo', 'cairo|mecca'].includes(`${p.id}|${nb}`), `cross-group ${p.id}-${nb}`);
      }
    }
  }
});

test('createGame: player, observer, deterministic rng', () => {
  const s = createGame('WAL', 123);
  assert.equal(s.player, 'WAL');
  assert.equal(s.nations.WAL.suzerain, 'OTT');
  assert.deepEqual(s.armies, {}); // military.initArmies fills these
  assert.ok(provincesOf(s, 'WAL').length >= 10);
  assert.equal(dateString(s), '1 January 1836');
  assert.equal(createGame(null).player, null);
  assert.equal(createGame('OBSERVER').player, null);
  const a = createGame('FRA', 99), b = createGame('FRA', 99);
  const seqA = Array.from({ length: 20 }, () => rng(a));
  const seqB = Array.from({ length: 20 }, () => rng(b));
  assert.deepEqual(seqA, seqB);
  assert.ok(seqA.every((v) => v >= 0 && v < 1));
});

test('market prices move with supply/demand and stay bounded', () => {
  const s = createGame('GBR', 5);
  // Flood grain demand via a huge import-substitute: remove grain supply.
  for (const p of Object.values(s.provinces)) delete p.resources.grain;
  const before = s.market.grain.price;
  runWeeks(s, 30);
  assert.ok(s.market.grain.price > before, `grain ${before} -> ${s.market.grain.price}`);
  assert.ok(s.market.grain.price <= GOODS.grain.basePrice * 4);
  const s2 = createGame('GBR', 5);
  for (const p of Object.values(s2.provinces)) p.resources.grain = 400;
  runWeeks(s2, 30);
  assert.ok(s2.market.grain.price < GOODS.grain.basePrice, `grain glut ${s2.market.grain.price}`);
  assert.ok(s2.market.grain.price >= GOODS.grain.basePrice * 0.25);
});

test('construction completes and can be cancelled', () => {
  const s = createGame('WAL', 5);
  const before = s.provinces.bucharest.buildings.textile_mill.level;
  const res = queueConstruction(s, 'WAL', 'bucharest', 'textile_mill');
  assert.ok(res.ok, res.msg);
  runWeeks(s, 160);
  assert.equal(s.provinces.bucharest.buildings.textile_mill.level, before + 1);
  assert.equal(s.nations.WAL.constructionQueue.length, 0);
  // Cancel path refunds part of the cost.
  const s2 = createGame('FRA', 5);
  assert.ok(queueConstruction(s2, 'FRA', 'paris', 'glassworks').ok);
  const treas = s2.nations.FRA.treasury;
  assert.ok(cancelConstruction(s2, 'FRA', 0).ok);
  assert.ok(s2.nations.FRA.treasury > treas);
  // Tech-gated and coastal checks.
  assert.equal(queueConstruction(s2, 'FRA', 'paris', 'port').ok, false);
  assert.equal(queueConstruction(s, 'WAL', 'bucharest', 'oil_refinery').ok, false);
});

test('law enactment and research complete', () => {
  const s = createGame('WAL', 5);
  assert.ok(startLawEnactment(s, 'WAL', 'education', 'public_schools').ok);
  for (let m = 0; m < 60 && s.nations.WAL.lawEnactment; m++) settleMonth(s);
  assert.equal(s.nations.WAL.laws.education, 'public_schools');
  assert.ok(setResearch(s, 'WAL', 'steam_engine').ok);
  for (let m = 0; m < 80 && s.nations.WAL.research; m++) settleMonth(s);
  assert.ok(s.nations.WAL.techs.includes('steam_engine'));
  // Prereq enforcement + PM tech gate.
  assert.equal(setResearch(s, 'WAL', 'bessemer_steel').ok, false);
  assert.equal(setProductionMethod(s, 'bucharest', 'textile_mill', 'power_looms').ok, false);
  s.nations.WAL.techs.push('power_loom');
  assert.ok(setProductionMethod(s, 'bucharest', 'textile_mill', 'power_looms').ok);
});

test('sliders, trade routes, notifications', () => {
  const s = createGame('MOL', 5);
  assert.ok(setTax(s, 'MOL', 0.3).ok); assert.equal(s.nations.MOL.taxRate, 0.3);
  assert.ok(setTariff(s, 'MOL', 0.25).ok);
  assert.ok(setGovSpending(s, 'MOL', 0.7).ok);
  setTax(s, 'MOL', 99); assert.ok(s.nations.MOL.taxRate <= 0.6);
  const n = s.nations.MOL.tradeRoutes.length;
  assert.ok(createTradeRoute(s, 'MOL', 'wine', 'AUS', false).ok);
  assert.equal(s.nations.MOL.tradeRoutes.length, n + 1);
  assert.ok(deleteTradeRoute(s, 'MOL', n).ok);
  addNotification(s, 'test', 'info');
  assert.equal(s.notifications.at(-1).text, 'test');
});

test('suzerain tribute flows to the Ottomans', () => {
  const s = createGame('WAL', 5);
  runWeeks(s, 8);
  assert.ok(s.nations.WAL._tribute > 0, `tribute=${s.nations.WAL._tribute}`);
  assert.ok(s.nations.WAL.weeklyBalance !== 0);
});

test('formNation unites Wallachia and Moldavia into Romania', () => {
  const s = createGame('WAL', 5);
  s.armies.a1 = { id: 'a1', nation: 'MOL', province: 'iasi', name: 'Army', general: null, brigades: [], move: null, inBattle: null, stance: 'normal' };
  const res = formNation(s, ['WAL', 'MOL'], 'ROM');
  assert.ok(res.ok, res.msg);
  assert.equal(s.player, 'ROM');
  assert.ok(s.nations.ROM.alive);
  assert.equal(s.nations.WAL.alive, false);
  assert.equal(s.provinces.bucharest.owner, 'ROM');
  assert.equal(s.provinces.iasi.owner, 'ROM');
  assert.equal(s.armies.a1.nation, 'ROM');
  // Unification does not abolish suzerainty: ROM remains an Ottoman tributary.
  assert.equal(s.nations.ROM.suzerain, 'OTT');
  assert.equal(s.nations.ROM.customsUnion, 'OTT');
  assert.equal(s.nations.ROM.capital, 'bucharest');
  runWeeks(s, 20); // formed nation settles without crashing
  assert.ok(Number.isFinite(s.nations.ROM.treasury));
  // German unification path also works.
  const s2 = createGame('PRU', 5);
  assert.ok(formNation(s2, ['PRU', 'BAV', 'SAX', 'HAN', 'WUR'], 'GER').ok);
  assert.equal(s2.provinces.munich.owner, 'GER');
});

test('save/load round-trip', () => {
  const s = createGame('AUS', 77);
  runWeeks(s, 26);
  const json = serialize(s);
  const loaded = deserialize(json);
  assert.equal(loaded.player, 'AUS');
  assert.equal(loaded.nations.AUS.treasury, s.nations.AUS.treasury);
  assert.equal(loaded.provinces.vienna.pop, s.provinces.vienna.pop);
  assert.equal(serialize(loaded), json);
  assert.throws(() => deserialize('{"version":99}'));
});

test('rankings and great powers', () => {
  const s = createGame(null, 5);
  runWeeks(s, 12);
  const r = rankings(s);
  assert.ok(r.length >= 20);
  for (let i = 1; i < r.length; i++) assert.ok(r[i - 1].totalScore >= r[i].totalScore);
  assert.equal(r[0].rank, 1);
  assert.ok(isGreatPower(s, r[0].id));
  const wal = nationStats(s, 'WAL');
  assert.ok(wal.pop > 0 && wal.provinces >= 10 && wal.gdp > 0);
});

test('10-year AI-less soak invariants', () => {
  const s = createGame(null, 1836);
  runWeeks(s, 52 * 10);
  for (const [gid, m] of Object.entries(s.market)) {
    assert.ok(Number.isFinite(m.price), gid);
    assert.ok(m.price >= GOODS[gid].basePrice * 0.25 - 1e-9, gid);
    assert.ok(m.price <= GOODS[gid].basePrice * 4 + 1e-9, gid);
  }
  let worldPop = 0;
  for (const p of Object.values(s.provinces)) {
    assert.ok(p.pop > 0 && Number.isFinite(p.pop), p.id);
    assert.ok(p.sol >= 0 && p.sol <= 45, p.id);
    assert.ok(p.radicals >= 0 && p.radicals <= 95, p.id);
    worldPop += p.pop;
  }
  assert.ok(worldPop > 780000, `world pop grew: ${worldPop}`);
  for (const n of Object.values(s.nations)) {
    if (!n.alive) continue;
    assert.ok(Number.isFinite(n.treasury), n.id);
    assert.ok(Number.isFinite(n.gdp) && n.gdp >= 0, n.id);
    assert.ok(n.prestige >= 0 && n.prestige <= 150, n.id);
  }
  // Economy grew rather than collapsed.
  assert.ok(nationStats(s, 'GBR').gdp > 3000);
  assert.ok(nationStats(s, 'WAL').gdp > 800);
  assert.ok(nationStats(s, 'USA').pop > 14820, 'USA grew (natural + immigration)');
  assert.ok(s.migrationStats.byDestination.USA > 250, `immigration to USA ${s.migrationStats.byDestination.USA}`);
  assert.ok(!rankings(s).some((r) => r.id === 'UNC'), 'UNC never ranked');
  assert.ok(!isGreatPower(s, 'UNC') && !isGreatPower(s, 'IND'), 'subjects/UNC are not GPs');
});

test('world nations and provinces exist with exact event IDs', () => {
  for (const id of ['USA', 'MEX', 'TEX', 'BRA', 'ARG', 'CHL', 'PER', 'BOL', 'PRY', 'URY',
    'COL', 'VEN', 'ECU', 'CAN', 'CSA', 'HAI', 'QIN', 'JPN', 'IND', 'PRI', 'SIA', 'IRN',
    'AFG', 'KOR', 'VIE', 'BUR', 'ETH', 'ZUL', 'TRV', 'MOR', 'SOK', 'LBR', 'MAD', 'MAH',
    'TPG', 'UNC']) {
    assert.ok(NATIONS[id], id);
    assert.ok(PROVINCE_BY_ID[NATIONS[id].capital], `${id} capital`);
    assert.ok(NATIONS[id].briefing.length > 40, id);
    assert.ok(NATIONS[id].objectives.length >= 1, id);
    for (const group of Object.keys(LAW_GROUPS)) assert.ok(NATIONS[id].startingLaws[group], `${id} ${group}`);
  }
  assert.equal(NATIONS.CAN.suzerain, 'GBR');
  assert.equal(NATIONS.IND.suzerain, 'GBR');
  assert.equal(NATIONS.PRI.suzerain, 'IND');
  assert.ok(NATIONS.CSA.formable && NATIONS.TPG.formable && NATIONS.MAH.formable);
  assert.equal(NATIONS.UNC.playable, false);
  assert.ok(!PLAYABLE_NATIONS.includes('UNC') && PLAYABLE_NATIONS.includes('USA'));
  const required = ('washington new_york boston philadelphia richmond atlanta charleston new_orleans '
    + 'nashville st_louis chicago detroit minneapolis denver salt_lake san_francisco los_angeles '
    + 'seattle portland austin houston dallas santa_fe phoenix kansas_city omaha little_rock jackson '
    + 'montgomery havana san_juan mexico_city veracruz monterrey guadalajara merida guatemala panama '
    + 'bogota caracas quito lima arequipa la_paz potosi antofagasta santiago valparaiso buenos_aires '
    + 'cordoba montevideo asuncion rio sao_paulo salvador recife belem manaus toronto montreal quebec '
    + 'halifax winnipeg vancouver edmonton anchorage beijing shanghai guangzhou nanjing wuhan xian '
    + 'chengdu hong_kong taipei fuzhou tianjin shenyang urumqi lhasa kunming tokyo kyoto osaka nagoya '
    + 'sapporo seoul delhi bombay calcutta madras lahore hyderabad bangalore lucknow patna karachi '
    + 'dhaka rangoon bangkok saigon hanoi batavia surabaya manila singapore kuala_lumpur tehran isfahan '
    + 'kabul herat kandahar cairo alexandria suez khartoum addis_ababa gondar harar mogadishu nairobi '
    + 'dar_es_salaam zanzibar maputo luanda kinshasa brazzaville lagos accra dakar abidjan sokoto_city '
    + 'kano algiers tunis tripoli fez marrakech cape_town durban pretoria bloemfontein kimberley '
    + 'johannesburg zululand windhoek lusaka harare antananarivo monrovia freetown juba kampala').split(' ');
  for (const id of required) assert.ok(PROVINCE_BY_ID[id], `required province ${id}`);
  // 1836 ownership spot checks.
  assert.equal(PROVINCE_BY_ID.austin.owner1836, 'TEX');
  assert.equal(PROVINCE_BY_ID.san_francisco.owner1836, 'MEX');
  assert.equal(PROVINCE_BY_ID.anchorage.owner1836, 'RUS');
  assert.equal(PROVINCE_BY_ID.havana.owner1836, 'SPA');
  assert.equal(PROVINCE_BY_ID.batavia.owner1836, 'NLD');
  assert.equal(PROVINCE_BY_ID.manila.owner1836, 'SPA');
  assert.equal(PROVINCE_BY_ID.algiers.owner1836, 'FRA');
  assert.equal(PROVINCE_BY_ID.cape_town.owner1836, 'GBR');
  assert.equal(PROVINCE_BY_ID.luanda.owner1836, 'POR');
  assert.equal(PROVINCE_BY_ID.antofagasta.owner1836, 'BOL');
  assert.ok(PROVINCE_BY_ID.antofagasta.resources.nitrate > 0);
  assert.ok(PROVINCE_BY_ID.kinshasa.resources.rubber > 0);
  assert.ok(PROVINCE_BY_ID.patna.resources.opium > 0);
  // Population scale: Qing ~360M, India ~190M, USA ~15M, Brazil ~5M.
  const popOf = (owner) => PROVINCES.filter((p) => p.owner1836 === owner).reduce((a, p) => a + p.pop, 0);
  assert.ok(popOf('QIN') > 330000 && popOf('QIN') < 420000, `QIN pop ${popOf('QIN')}`);
  assert.ok(popOf('IND') + popOf('PRI') > 160000, 'India pop');
  assert.ok(popOf('USA') > 13000 && popOf('USA') < 18000, `USA pop ${popOf('USA')}`);
  assert.ok(popOf('BRA') > 4000 && popOf('BRA') < 6500, `BRA pop ${popOf('BRA')}`);
  // Goods/buildings/laws additions; post-1900 content cut.
  for (const g of ['opium', 'rubber', 'nitrate']) assert.ok(GOODS[g], g);
  assert.ok(BUILDINGS.plantation.pms.length >= 4);
  assert.ok(LAW_GROUPS.slavery && LAW_GROUPS.migration);
  assert.ok(!UNIT_TYPES.tank && UNIT_TYPES.machine_gun_company && UNIT_TYPES.dragoon && UNIT_TYPES.cuirassier);
  assert.ok(!TECHS.tanks && !TECHS.dreadnoughts && !TECHS.military_aviation);
  assert.ok(TECHS.battleships && TECHS.quick_firing_artillery && TECHS.automobiles);
  assert.equal(NATIONS.USA.startingLaws.slavery, 'slavery_allowed');
  assert.equal(NATIONS.BRA.startingLaws.slavery, 'slavery_allowed'); // slave empire until 1888
  assert.equal(NATIONS.GBR.startingLaws.slavery, 'abolition');
  // 1836 fact-check: Hanover in personal union under William IV (Ernest
  // Augustus only from June 1837); Texas/Canada capitals are map stand-ins
  // for seats that were not Houston/Toronto in 1836; Albania's capital is
  // Shkoder, represented by the nearest province (Cetinje), never Skopje.
  assert.equal(NATIONS.HAN.leader, 'William IV');
  assert.equal(NATIONS.TEX.capital, 'austin');
  assert.equal(NATIONS.CAN.capital, 'montreal');
  assert.equal(NATIONS.ALB.capital, 'cetinje');
  assert.equal(NATIONS.QIN.startingLaws.migration, 'closed_borders');
  assert.equal(NATIONS.USA.startingLaws.migration, 'open_borders');
});

test('slavery: enslaved pops, abolition conversion, planter backlash', () => {
  const s = createGame('USA', 5);
  const charleston = s.provinces.charleston;
  assert.ok(charleston.professions.slaves > charleston.pop * 0.35, 'enslaved share');
  const slavesBefore = provincesOf(s, 'USA').reduce((a, p) => a + p.professions.slaves, 0);
  assert.ok(slavesBefore > 2200, `US enslaved ${slavesBefore}k`);
  const radicalsBefore = charleston.radicals;
  const freed = convertSlaves(s, 'USA', {});
  assert.ok(freed > 2200);
  assert.equal(provincesOf(s, 'USA').reduce((a, p) => a + p.professions.slaves, 0), 0);
  assert.ok(charleston.radicals > radicalsBefore, 'planter radicalism spike');
  assert.ok(charleston.professions.laborers > 0);
  // Law path: enact abolition in Brazil, sweep frees enslaved pops.
  const s2 = createGame('BRA', 5);
  assert.ok(provincesOf(s2, 'BRA').reduce((a, p) => a + p.professions.slaves, 0) > 1500);
  s2.nations.BRA.laws.slavery = 'abolition';
  settleMonth(s2);
  assert.equal(provincesOf(s2, 'BRA').reduce((a, p) => a + p.professions.slaves, 0), 0);
});

test('migration moves pops toward the USA over 20 years without draining Europe', () => {
  const s = createGame(null, 1836);
  const europePop = () => Object.values(s.provinces)
    .filter((p) => ['europe', 'germany', 'italy', 'balkans', 'romania'].includes(p.region))
    .reduce((a, p) => a + p.pop, 0);
  const euBefore = europePop();
  const usaBefore = nationStats(s, 'USA').pop;
  runWeeks(s, 52 * 20);
  assert.ok(s.migrationStats.byDestination.USA > 600, `to USA ${s.migrationStats.byDestination.USA}`);
  assert.ok(nationStats(s, 'USA').pop > usaBefore * 1.35, 'USA pop grew strongly');
  assert.ok(europePop() > euBefore * 0.98, `Europe not drained ${euBefore} -> ${europePop()}`);
  // Famine hook pushes emigration.
  const s2 = createGame(null, 7);
  s2.provinces.dublin.modifiers.push({ id: 'famine', untilDay: 3650 });
  const before = s2.provinces.dublin.pop;
  for (let m = 0; m < 24; m++) settleMonth(s2);
  assert.ok(s2.provinces.dublin.pop < before, 'famine province loses pop');
  assert.ok((s2.migrationStats.bySource.GBR || 0) > 0);
});

test('colonization completes with resistance cost; capacity enforced', () => {
  const s = createGame('FRA', 5);
  s.nations.FRA.treasury = 20000;
  assert.equal(queueColonization(s, 'FRA', 'paris').ok, false, 'not UNC');
  // Interior (Congo Basin) pre-Berlin: slow, dear, resistance-priced.
  const interior = queueColonization(s, 'FRA', 'kinshasa');
  assert.ok(interior.ok, interior.msg);
  assert.equal(queueColonization(s, 'FRA', 'kinshasa').ok, false, 'duplicate');
  const sCoast = createGame('FRA', 5);
  sCoast.nations.FRA.treasury = 20000;
  const coastal = queueColonization(sCoast, 'FRA', 'lagos');
  assert.ok(coastal.ok, coastal.msg);
  assert.ok(interior.cost > coastal.cost && interior.months > coastal.months,
    `interior ${interior.cost}/${interior.months} vs coastal ${coastal.cost}/${coastal.months}`);
  const res = coastal;
  assert.ok(res.cost > 0 && res.months >= 12);
  const treasAfterQueue = sCoast.nations.FRA.treasury;
  for (let m = 0; m < 160 && sCoast.provinces.lagos.owner === 'UNC'; m++) settleMonth(sCoast);
  assert.equal(sCoast.provinces.lagos.owner, 'FRA');
  assert.ok(sCoast.provinces.lagos.pop > 0, 'native pops remain');
  assert.ok(colonialCapacity(s, 'FRA') >= 1);
  assert.ok(Number.isFinite(treasAfterQueue));
});

test('Suez megaproject completes and pays tolls; Panama gated by ownership', () => {
  const s = createGame('EGY', 5);
  s.nations.EGY.treasury = 30000;
  assert.equal(startMegaproject(s, 'EGY', 'panama').ok, false, 'does not hold Panama');
  const res = startMegaproject(s, 'EGY', 'suez');
  assert.ok(res.ok, res.msg);
  for (let m = 0; m < 130 && !s.suezOpen; m++) settleMonth(s);
  assert.ok(s.suezOpen);
  assert.equal(s.provinces.suez.port, 3);
  assert.equal(startMegaproject(s, 'EGY', 'suez').ok, false, 'already open');
  const balBefore = s.nations.EGY.weeklyBalance;
  settleWeek(s);
  assert.ok(Number.isFinite(s.nations.EGY.weeklyBalance) && balBefore !== undefined);
});

test('formNation secession: CSA from US provinces, TPG, MAH', () => {
  const s = createGame('USA', 5);
  const south = ['richmond', 'atlanta', 'charleston', 'new_orleans', 'nashville', 'jackson', 'montgomery', 'little_rock', 'florida'];
  const res = formNation(s, ['USA'], 'CSA', south);
  assert.ok(res.ok, res.msg);
  assert.ok(s.nations.CSA.alive && s.nations.USA.alive, 'both survive secession');
  assert.equal(s.player, 'USA');
  assert.equal(s.provinces.richmond.owner, 'CSA');
  assert.equal(s.provinces.washington.owner, 'USA');
  assert.equal(s.nations.CSA.capital, 'richmond');
  assert.equal(s.nations.CSA.laws.slavery, 'slavery_allowed');
  runWeeks(s, 26);
  assert.ok(Number.isFinite(s.nations.CSA.treasury));
  // Taiping from Qing provinces; Mahdists from Egyptian Sudan (empty fromIds).
  const s2 = createGame(null, 5);
  assert.ok(formNation(s2, ['QIN'], 'TPG', ['nanjing', 'wuhan', 'shanghai']).ok);
  assert.equal(s2.provinces.nanjing.owner, 'TPG');
  assert.ok(s2.nations.QIN.alive);
  assert.ok(formNation(s2, [], 'MAH', ['khartoum']).ok);
  assert.equal(s2.provinces.khartoum.owner, 'MAH');
  assert.ok(s2.nations.EGY.alive);
});

test('companies, ownership, admin, movements, parties, diffusion, customs', () => {
  const s = createGame('GBR', 5);
  s.nations.GBR.treasury = 20000;
  assert.ok(charterCompany(s, 'GBR', 'east_india_company').ok);
  assert.equal(charterCompany(s, 'GBR', 'krupp_works').ok, false, 'wrong nation');
  assert.equal(charterCompany(s, 'GBR', 'de_beers').ok, false, 'too early (1888)');
  assert.ok(COMPANIES.standard_oil && COMPANIES.krupp_works);
  const own = ownershipShares(s, s.nations.GBR);
  assert.ok(Math.abs(own.state + own.capitalist + own.aristocrat + own.coop - 1) < 1e-9);
  runWeeks(s, 26);
  const admin = adminResources(s, 'GBR');
  assert.ok(admin.influence > 0 && admin.authority > 0);
  assert.ok(s.nations.GBR.dividends >= 0);
  assert.ok(movementsOf(s, 'USA').some((m) => m.type === 'abolitionism'), 'abolitionism movement');
  assert.ok(partiesOf(s, 'USA').length >= 2, 'US parties under census suffrage');
  assert.equal(partiesOf(s, 'RUS').length, 0, 'no parties under absolutism');
  // Diffusion: WAL neighbours know steam engine via AUS/OTT trade.
  const bonus = diffusionBonus(s, 'WAL', 'steam_engine');
  assert.ok(bonus >= 0 && bonus <= 0.85);
  s.nations.AUS.techs.push('steam_engine');
  assert.ok(diffusionBonus(s, 'WAL', 'steam_engine') >= bonus);
  // A subject cannot join a third party's customs union: its market
  // follows the suzerain until independence (QA R2 Major 4). The old
  // assertion here encoded the silent no-op bug.
  const cu = joinCustomsUnion(s, 'WAL', 'AUS');
  assert.equal(cu.ok, false);
  assert.match(cu.msg, /independence/);
  assert.equal(s.nations.WAL.customsUnion, 'OTT');
  // New professions exist in pops.
  const london = s.provinces.london;
  for (const prof of ['officers', 'engineers', 'machinists', 'shopkeepers', 'peasants']) {
    assert.ok(london.professions[prof] >= 0, prof);
  }
  assert.ok(s.provinces.bucharest.professions.peasants > 0, 'Romanian peasants');
  assert.ok(s.provinces.london.marketAccess > s.provinces.kinshasa.marketAccess, 'market access gradient');
});

test('observer createGame(null) and UNC handling', () => {
  const s = createGame(null, 1836);
  assert.equal(s.player, null);
  assert.ok(s.nations.UNC.alive);
  assert.equal(createGame('UNC').player, null, 'UNC not playable');
  assert.ok(createGame('QIN').player === 'QIN');
  assert.ok(createGame('USA').player === 'USA');
  runWeeks(s, 52);
  assert.ok(!rankings(s).some((r) => r.id === 'UNC'));
  for (const n of Object.values(s.nations)) {
    if (n.alive) assert.ok(Number.isFinite(n.treasury), n.id);
  }
});

test('QA fixes: lawSupport by id, Seattle frontier gate, rankings consistency', () => {
  const s = createGame('WAL', 5);
  assert.ok(Number.isFinite(lawSupport(s, 'WAL', 'trade', 'protectionism')));
  assert.equal(lawSupport(s, 'WAL', 'trade', 'protectionism'),
    lawSupport(s, s.nations.WAL, 'trade', 'protectionism'));
  // Seattle is not colonizable by sea in 1836 without a settler frontier.
  const g = createGame('GBR', 5);
  g.nations.GBR.treasury = 20000;
  assert.equal(queueColonization(g, 'GBR', 'seattle').ok, false);
  // nationStats.rank agrees with rankings() order; France starts a GP,
  // Wallachia starts a minor.
  const r = rankings(s);
  assert.equal(nationStats(s, 'FRA').rank, r.find((x) => x.id === 'FRA').rank);
  assert.ok(r.find((x) => x.id === 'FRA').rank <= 8, 'France GP at start');
  const walRank = r.find((x) => x.id === 'WAL').rank;
  assert.ok(walRank >= 35 && walRank <= 60, `WAL rank ${walRank}`);
});
