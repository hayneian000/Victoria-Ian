// Adjacency audit: neighborsOf must be exactly the drawn shared borders
// (src/mapgeo.js BORDER_SEGMENTS, >= GEOMETRY_THRESHOLD, minus
// GEOMETRY_BLOCKED) plus the explicit FLAGGED_LINKS (passes, Danube/Prut
// crossings, straits). No distance-based adjacency: if two provinces do
// not share drawn border and are not flagged, they are not neighbours,
// however close their centres are. Also pins the Romania theatre, the
// Bessarabia enclave fix, and neighbouring-nation map colours.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PROVINCES, PROVINCE_BY_ID, NATIONS, neighborsOf, seaLinksOf, linkInfo,
  FLAGGED_LINKS, MANUAL_LINKS, SEA_LINKS, GEOMETRY_THRESHOLD, GEOMETRY_BLOCKED,
  continentGroupOf,
} from '../src/data.js';
import * as G from '../src/mapgeo.js';

const pairKey = (a, b) => [a, b].sort().join('|');
const pathLength = (d) => {
  let len = 0;
  for (const ring of d.split('M').filter(Boolean)) {
    const n = ring.match(/-?\d+\.?\d*/g).map(Number);
    for (let i = 2; i + 1 < n.length; i += 2) len += Math.hypot(n[i] - n[i - 2], n[i + 1] - n[i - 1]);
  }
  return len;
};
// Re-derive shared-border pairs from the drawn geometry, exactly as
// tools/build-adjacency.mjs does for the GEOMETRY_LINKS table in data.js.
const borderLength = new Map();
for (const [a, b, d] of G.BORDER_SEGMENTS) {
  if (!b) continue;
  const k = pairKey(a, b);
  borderLength.set(k, (borderLength.get(k) || 0) + pathLength(d));
}
const blocked = new Set(GEOMETRY_BLOCKED.map(([a, b]) => pairKey(a, b)));
const geometryPairs = new Set([...borderLength]
  .filter(([k, len]) => len >= GEOMETRY_THRESHOLD && !blocked.has(k))
  .map(([k]) => k));
const flaggedPairs = new Set(FLAGGED_LINKS.map(([a, b]) => pairKey(a, b)));
const neighbourPairs = new Set();
for (const p of PROVINCES) for (const q of neighborsOf(p.id)) neighbourPairs.add(pairKey(p.id, q));

test('adjacency is exactly drawn shared borders plus flagged links', () => {
  assert.ok(geometryPairs.size > 650, `geometry pairs ${geometryPairs.size}`);
  for (const k of neighbourPairs) {
    assert.ok(geometryPairs.has(k) || flaggedPairs.has(k),
      `${k} is a neighbour but shares no drawn border and is not flagged`);
  }
  for (const k of geometryPairs) {
    assert.ok(neighbourPairs.has(k), `${k} shares a drawn border but is not adjacent`);
  }
  for (const k of flaggedPairs) {
    assert.ok(neighbourPairs.has(k), `flagged link ${k} is not adjacent`);
  }
  // Corner/point touches below the threshold are not adjacency.
  // Round 5 border derivation now draws the real Brasov-Dambovita
  // crest border (0.73 units, flagged pass) and Cluj-Deva Apuseni
  // border (1.81 units); they are neighbours, not corner touches.
  for (const [a, b] of [['pitesti', 'ploiesti'],
    ['venice', 'zagreb'], ['iasi', 'piatra_neamt']]) {
    assert.ok((borderLength.get(pairKey(a, b)) || 0) < GEOMETRY_THRESHOLD, `${a}-${b} touch`);
    assert.ok(!neighborsOf(a).includes(b), `${a}-${b} must not be neighbours`);
  }
});

test('adjacency is symmetric, sane degrees, no isolated province', () => {
  let edges = 0;
  for (const p of PROVINCES) {
    const n = neighborsOf(p.id);
    edges += n.length;
    assert.ok(!n.includes(p.id), `${p.id} neighbours itself`);
    assert.equal(new Set(n).size, n.length, `${p.id} duplicate neighbours`);
    assert.ok(n.length >= 1, `${p.id} isolated (islands get a flagged sea link)`);
    assert.ok(n.length <= 12, `${p.id} hub with ${n.length} neighbours`);
    for (const q of n) {
      assert.ok(PROVINCE_BY_ID[q], `${p.id} neighbour ${q} unknown`);
      assert.ok(neighborsOf(q).includes(p.id), `${p.id}-${q} asymmetric`);
    }
    for (const q of seaLinksOf(p.id)) assert.ok(seaLinksOf(q).includes(p.id), `sea ${p.id}-${q}`);
  }
  const avg = edges / PROVINCES.length;
  assert.ok(avg > 3.5 && avg < 6, `average degree ${avg.toFixed(2)}`);
});

test('no land adjacency across seas except flagged straits', () => {
  // Spot checks: Black Sea, Channel, Mediterranean, Atlantic, Baltic,
  // North/Irish seas, and the old distance-adjacency inventions.
  const notNeighbours = [
    ['constanta', 'odessa'], ['varna', 'istanbul'], ['istanbul', 'constanta'],
    ['london', 'paris'], ['london', 'rouen'], ['london', 'rotterdam'],
    ['london', 'amsterdam'], ['london', 'antwerp'], ['dublin', 'london'],
    ['cardiff', 'dublin'], ['athens', 'naples'], ['patras', 'palermo'],
    ['palermo', 'tunis'], ['algiers', 'marseille'], ['stockholm', 'danzig'],
    ['stockholm', 'riga'], ['helsinki', 'riga'], ['helsinki', 'koenigsberg'],
    ['bergen', 'kiel'], ['bergen', 'hamburg'], ['bergen', 'gothenburg'],
    ['rio', 'lagos'], ['tokyo', 'seattle'], ['london', 'bombay'],
    ['new_york', 'london'], ['beijing', 'seoul'], ['madras', 'rangoon'],
    ['moscow', 'kiev'], ['moscow', 'kharkov'], ['belgrade', 'nis'],
    ['cairo', 'jerusalem'], ['alexandria', 'jerusalem'], ['hong_kong', 'fuzhou'],
    ['chicago', 'toronto'], ['bucharest', 'ruse'], // iasi-balti: real Prut border, flagged river (round 5)
  ];
  for (const [a, b] of notNeighbours) {
    assert.ok(!neighborsOf(a).includes(b), `${a}-${b} must not be neighbours`);
    assert.ok(!neighborsOf(b).includes(a), `${b}-${a} must not be neighbours`);
  }
  // Cross-continent-group neighbours are exactly Sinai (drawn land) and
  // the flagged Gibraltar strait.
  const cross = [];
  for (const p of PROVINCES) {
    for (const q of neighborsOf(p.id)) {
      if (continentGroupOf(p) !== continentGroupOf(PROVINCE_BY_ID[q])) cross.push(pairKey(p.id, q));
    }
  }
  assert.deepEqual([...new Set(cross)].sort(), ['fez|seville', 'jerusalem|suez']);
});

test('flagged links: passes, rivers, straits carry type/penalty metadata', () => {
  assert.deepEqual(MANUAL_LINKS, FLAGGED_LINKS.map(([a, b]) => [a, b]));
  const seaPairs = new Set(SEA_LINKS.map(([a, b]) => pairKey(a, b)));
  for (const [a, b, type, penalty, label] of FLAGGED_LINKS) {
    assert.ok(PROVINCE_BY_ID[a] && PROVINCE_BY_ID[b], `flagged ${a}-${b}`);
    assert.ok(['pass', 'river', 'strait', 'sea'].includes(type), `${a}-${b} type ${type}`);
    assert.ok(penalty > 0 && label, `${a}-${b} penalty/label`);
    const info = linkInfo(a, b);
    assert.equal(info.type, type, `${a}-${b} linkInfo type`);
    assert.deepEqual(linkInfo(b, a), info, `${a}-${b} linkInfo symmetric`);
    if (type === 'strait' || type === 'sea') {
      assert.ok(seaPairs.has(pairKey(a, b)), `${a}-${b} strait/sea must be a SEA_LINK`);
      assert.equal(info.sea, true, `${a}-${b} sea movement`);
    } else {
      assert.equal(info.sea, false, `${a}-${b} land crossing`);
    }
  }
  const named = [
    ['ploiesti', 'brasov', 'pass', 'Predeal'], ['brasov', 'pitesti', 'pass', 'Bran'],
    ['bacau', 'brasov', 'pass', 'Oituz'], ['ramnicu_valcea', 'sibiu', 'pass', 'Turnu Rosu'],
    ['drobeta', 'resita', 'pass', 'Iron Gates'], ['drobeta', 'belgrade', 'river', 'Iron Gates'],
    ['giurgiu', 'ruse', 'river', 'Danube'], ['iasi', 'chisinau', 'river', 'Prut'],
    ['husi', 'chisinau', 'river', 'Prut'], ['london', 'lille', 'strait', 'Dover-Calais'],
    ['seville', 'fez', 'strait', 'Gibraltar'], ['copenhagen', 'malmo', 'strait', 'Danish'],
    ['copenhagen', 'kiel', 'strait', 'Danish'], ['edirne', 'izmir', 'strait', 'Dardanelles'],
  ];
  for (const [a, b, type, labelPart] of named) {
    const info = linkInfo(a, b);
    assert.ok(info && info.type === type && info.label.includes(labelPart),
      `${a}-${b} expected ${type} ${labelPart}, got ${JSON.stringify(info)}`);
  }
  // Bosphorus is internal to the istanbul province (both shores); its
  // neighbours are drawn land borders, not a strait link.
  assert.equal(linkInfo('istanbul', 'edirne').type, 'land');
  assert.equal(linkInfo('istanbul', 'ankara').type, 'land');
  assert.equal(linkInfo('bucharest', 'ploiesti').type, 'land');
  assert.equal(linkInfo('odessa', 'constanta').type, 'sea'); // sea route, not neighbours
  assert.equal(linkInfo('london', 'paris'), null);
});

test('every province reachable from its 1836 capital via land+sea links', () => {
  const bfs = (start) => {
    const seen = new Set([start]);
    const stack = [start];
    while (stack.length) {
      const cur = stack.pop();
      for (const n of [...neighborsOf(cur), ...seaLinksOf(cur)]) {
        if (!seen.has(n)) { seen.add(n); stack.push(n); }
      }
    }
    return seen;
  };
  assert.equal(bfs('bucharest').size, PROVINCES.length, 'whole map reachable');
  for (const [id, nation] of Object.entries(NATIONS)) {
    const owned = PROVINCES.filter((p) => p.owner1836 === id);
    if (!owned.length) continue;
    const seen = bfs(nation.capital);
    for (const p of owned) {
      assert.ok(seen.has(p.id), `${id} province ${p.id} unreachable from capital ${nation.capital}`);
    }
  }
});

test('Romania theatre: borders, passes, Dobruja and Bessarabia owners', () => {
  const owner = (id) => PROVINCE_BY_ID[id].owner1836;
  const bordersBetween = (oa, ob) => {
    const out = [];
    for (const p of PROVINCES.filter((x) => x.owner1836 === oa)) {
      for (const q of neighborsOf(p.id)) if (owner(q) === ob) out.push([p.id, q]);
    }
    return out;
  };
  // Wallachia-Moldavia share a land border (Siret/Danube line).
  assert.ok(bordersBetween('WAL', 'MOL').length >= 3, 'WAL-MOL border');
  // Every Wallachia-Austria neighbour pair is a flagged Carpathian pass;
  // the Transylvania core reaches Wallachia/Moldavia only via passes.
  for (const [a, b] of bordersBetween('WAL', 'AUS')) {
    assert.equal(linkInfo(a, b).type, 'pass', `${a}-${b} WAL-AUS must be a pass`);
  }
  for (const id of ['brasov', 'sibiu', 'cluj', 'alba_iulia', 'targu_mures', 'bistrita', 'deva']) {
    for (const q of neighborsOf(id)) {
      if (['WAL', 'MOL'].includes(owner(q))) {
        assert.equal(linkInfo(id, q).type, 'pass', `${id}-${q} Transylvania exit must be a pass`);
      }
    }
  }
  // Danube frontier: every Wallachia-Ottoman pair is a river crossing.
  const walOtt = bordersBetween('WAL', 'OTT');
  assert.ok(walOtt.length >= 8, 'WAL-OTT Danube border');
  for (const [a, b] of walOtt) assert.equal(linkInfo(a, b).type, 'river', `${a}-${b} Danube`);
  // Prut frontier: every Moldavia-Russia pair is a river crossing.
  const molRus = bordersBetween('MOL', 'RUS');
  assert.ok(molRus.length >= 5, 'MOL-RUS Prut border');
  for (const [a, b] of molRus) assert.equal(linkInfo(a, b).type, 'river', `${a}-${b} Prut`);
  // 1836 owners: Dobruja Ottoman, Bessarabia Russian, principalities suzerain.
  for (const id of ['constanta', 'tulcea']) assert.equal(owner(id), 'OTT', `${id} Dobruja`);
  for (const id of ['chisinau', 'balti', 'ismail', 'bender']) assert.equal(owner(id), 'RUS', `${id} Bessarabia`);
  assert.equal(owner('bucharest'), 'WAL');
  assert.equal(owner('iasi'), 'MOL');
  assert.equal(owner('brasov'), 'AUS');
});

test('no Moldavian enclaves east of the Prut (Bessarabia geometry)', () => {
  const parseRings = (path) => (path || '').split('M').filter(Boolean).map((r) => {
    const n = r.match(/-?\d+\.?\d*/g).map(Number);
    const ring = [];
    for (let i = 0; i < n.length; i += 2) ring.push([n[i], n[i + 1]]);
    return ring;
  });
  const rings = new Map(PROVINCES.map((p) => [p.id, parseRings(G.PROVINCE_POLYGONS[p.id])]));
  const inRing = (x, y, ring) => {
    let ins = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]; const [xj, yj] = ring[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins;
    }
    return ins;
  };
  const winding = (x, y, ring) => {
    let wn = 0;
    for (let i = 0; i < ring.length; i++) {
      const [xi, yi] = ring[i]; const [xj, yj] = ring[(i + 1) % ring.length];
      const cross = (xj - xi) * (y - yi) - (x - xi) * (yj - yi);
      if (yi <= y) { if (yj > y && cross > 0) wn++; }
      else if (yj <= y && cross < 0) wn--;
    }
    return wn;
  };
  const at = (lon, lat) => {
    const x = (lon + 168) * 5; const y = (72 - lat) * 20 / 3;
    const hits = [];
    for (const p of PROVINCES) {
      const wn = rings.get(p.id).reduce((sum, r) => sum + winding(x, y, r), 0);
      if (wn !== 0) hits.push(`${p.id}/${p.owner1836}`);
    }
    return hits;
  };
  // Cahul/Bolgrad were Russian in 1836 (returned to Moldavia only in 1856);
  // Hincesti/Cantemir were the ghost-seed enclaves fixed in build-mapgeo.
  assert.deepEqual(at(28.19, 45.91), ['ismail/RUS']); // Cahul
  assert.deepEqual(at(28.62, 45.68), ['ismail/RUS']); // Bolgrad
  assert.deepEqual(at(28.59, 46.83), ['chisinau/RUS']); // Hincesti
  assert.deepEqual(at(28.20, 46.28), ['ismail/RUS']); // Cantemir
  assert.deepEqual(at(28.25, 46.48), ['ismail/RUS']); // Leova (round-4 exclave repair moved Bender's cut-off southern piece to Ismail; still Russian Bessarabia, no Moldavian enclave)
  assert.deepEqual(at(28.83, 47.01), ['chisinau/RUS']);
  assert.deepEqual(at(27.93, 47.76), ['balti/RUS']);
  assert.deepEqual(at(28.06, 46.68), ['husi/MOL']); // Husi town, west bank
  assert.deepEqual(at(27.60, 47.16), ['iasi/MOL']);
});

test('neighbouring nation colours are clearly distinct (CIE76 delta-E)', () => {
  const lab = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    let x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
    let y = r * 0.2126 + g * 0.7152 + b * 0.0722;
    let z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
    const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    x = f(x); y = f(y); z = f(z);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  };
  const dE = (a, b) => {
    const u = lab(NATIONS[a].color); const v = lab(NATIONS[b].color);
    return Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]);
  };
  const nationPairs = new Set();
  for (const k of neighbourPairs) {
    const [a, b] = k.split('|');
    const oa = PROVINCE_BY_ID[a].owner1836; const ob = PROVINCE_BY_ID[b].owner1836;
    if (oa !== ob) nationPairs.add(pairKey(oa, ob));
  }
  // Formable/later nations against the neighbours they will border.
  for (const [a, b] of [['ROM', 'AUS'], ['ROM', 'RUS'], ['ROM', 'OTT'], ['ROM', 'SRB'],
    ['GER', 'FRA'], ['GER', 'BEL'], ['GER', 'AUS'], ['GER', 'RUS'], ['ITA', 'FRA'],
    ['ITA', 'AUS'], ['BUL', 'OTT'], ['BUL', 'SRB'], ['BUL', 'GRE'], ['BUL', 'ROM'],
    ['ALB', 'OTT'], ['ALB', 'SRB'], ['ALB', 'MNE'], ['ALB', 'GRE'],
    ['CSA', 'USA'], ['TPG', 'QIN'], ['MAH', 'EGY'], ['MAH', 'UNC']]) {
    nationPairs.add(pairKey(a, b));
  }
  assert.ok(dE('RUS', 'OTT') >= 30, `RUS-OTT delta-E ${dE('RUS', 'OTT').toFixed(1)}`);
  for (const k of nationPairs) {
    const [a, b] = k.split('|');
    assert.ok(dE(a, b) >= 20,
      `${a} ${NATIONS[a].color} vs ${b} ${NATIONS[b].color} delta-E ${dE(a, b).toFixed(1)} too similar`);
  }
});
