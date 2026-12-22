// Flags: every nation in src/data.js must have a real flag (no color-chip
// fallback player-facing), era variants must resolve, and the flagship era
// boundaries must actually change the design. Nation ids are enumerated from
// data.js, never hardcoded, so a future nation cannot ship flagless.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NATIONS } from '../src/data.js';
import { FLAGS, FLAG_IDS, flagHtml } from '../src/ui.js';

const YEARS = [1836, 1848, 1860, 1870, 1880, 1890, 1900];
// UNC = Uncolonized Lands, not a state; the only id allowed to have no flag.
const nationIds = Object.keys(NATIONS).filter((id) => id !== 'UNC');

function assertWellFormedSvg(html, label) {
  assert.ok(html.startsWith('<svg'), `${label}: starts with <svg`);
  assert.ok(html.endsWith('</svg>'), `${label}: ends with </svg>`);
  assert.ok(!html.includes('flag-chip'), `${label}: no color-chip fallback`);
  assert.ok(!html.includes('NaN') && !html.includes('undefined'), `${label}: no NaN/undefined in SVG`);
  // Balanced tags: every non-self-closing open tag has a close.
  const opens = [...html.matchAll(/<([a-zA-Z]+)(?:\s[^>]*)?>/g)]
    .filter((m) => !m[0].endsWith('/>')).map((m) => m[1]);
  const closes = [...html.matchAll(/<\/([a-zA-Z]+)>/g)].map((m) => m[1]);
  assert.deepEqual([...opens].sort(), [...closes].sort(), `${label}: balanced tags`);
}

test('every nation id in data.js has a flag (100% coverage, UNC excluded)', () => {
  assert.ok(nationIds.length >= 60, `sanity: ${nationIds.length} nations enumerated`);
  for (const id of nationIds) {
    assert.ok(FLAGS[id], `${id} (${NATIONS[id].name}) has a FLAGS entry`);
    assertWellFormedSvg(flagHtml(id, 22, 1836), `${id} 1836`);
  }
});

test('no dead flag ids (every FLAGS key is a real data.js nation)', () => {
  for (const id of FLAG_IDS) {
    assert.ok(NATIONS[id], `FLAGS.${id} exists in data.js`);
    assert.notEqual(id, 'UNC', 'UNC has no flag');
  }
  assert.equal(FLAG_IDS.length, nationIds.length, 'flag count == nation count');
});

test('era variants resolve to real flags at every sampled year', () => {
  for (const id of nationIds) {
    for (const year of YEARS) {
      assertWellFormedSvg(flagHtml(id, 22, year), `${id} ${year}`);
    }
  }
});

test('Romania: horizontal 1859-1866, vertical from 1867', () => {
  const h1860 = flagHtml('ROM', 34, 1860);
  const h1864 = flagHtml('ROM', 34, 1864);
  const v1870 = flagHtml('ROM', 34, 1870);
  assert.notEqual(h1860, v1870, '1860 horizontal differs from 1870 vertical');
  assert.notEqual(h1860, h1864, '1862 stripe-order change (blue-top -> red-top)');
  // Horizontal: full-width stripes (width="60"); vertical: full-height (height="40").
  assert.ok(h1860.includes('width="60"'), '1860 has full-width horizontal stripes');
  assert.ok(v1870.includes('height="40"'), '1870 has full-height vertical stripes');
});

test('Wallachia 1836 is the 1834 state flag, not the 1848 tricolor', () => {
  const w1836 = flagHtml('WAL', 34, 1836);
  const w1848 = flagHtml('WAL', 34, 1848);
  assert.notEqual(w1836, w1848);
  const stars = (w1836.match(/flag-star/g) || []).length;
  assert.equal(stars, 15, '1834 flag carries 8 + 7 district stars');
  assert.ok(w1848.includes('height="40"'), '1848 flag is vertical stripes');
});

test('Germany: black-red-gold before 1867, black-white-red after', () => {
  assert.notEqual(flagHtml('GER', 34, 1848), flagHtml('GER', 34, 1871));
  assert.notEqual(flagHtml('GER', 34, 1866), flagHtml('GER', 34, 1867));
});

test('Russia 1836 is not the plain white-blue-red civil ensign', () => {
  const r1836 = flagHtml('RUS', 34, 1836);
  const r1860 = flagHtml('RUS', 34, 1860);
  const r1897 = flagHtml('RUS', 34, 1897);
  assert.notEqual(r1836, r1897);
  assert.notEqual(r1836, r1860, '1858 black-gold-white state flag adopted');
  assert.notEqual(r1860, r1897, '1896 white-blue-red sole national flag');
});

test('USA star count grows with the union', () => {
  const stars = (y) => (flagHtml('USA', 34, y).match(/flag-star/g) || []).length;
  assert.equal(stars(1836), 24);
  assert.ok(stars(1861) > stars(1836), '1861 has more stars than 1836');
  assert.ok(stars(1890) > stars(1861), '1890 has more stars than 1861');
  assert.equal(stars(1890), 44);
});

test('other era boundaries change the design', () => {
  const pairs = [
    ['OTT', 1836, 1850, '1844 crescent star 8 -> 5 points'],
    ['EGY', 1860, 1870, '1867 three crescents'],
    ['JPN', 1860, 1870, '1870 hinomaru'],
    ['BRA', 1880, 1890, '1889 republic'],
    ['CSA', 1861, 1863, 'Stars and Bars -> Stainless Banner'],
    ['SAR', 1836, 1850, '1848 Savoy tricolor'],
    ['ITA', 1860, 1870, '1861 crowned shield'],
    ['TEX', 1837, 1840, '1839 Lone Star'],
    ['COL', 1836, 1870, '1861 horizontal yellow-blue-red'],
    ['ECU', 1850, 1870, '1860 restored tricolor'],
    ['LBR', 1836, 1850, '1847 Lone Star'],
    ['BUL', 1878, 1880, '1879 white-green-red'],
    ['ETH', 1880, 1898, '1897 red-gold-green'],
    ['KOR', 1870, 1890, '1883 taegeukgi'],
    ['SWE', 1836, 1850, '1844 union mark'],
    ['HAN', 1836, 1840, '1837 yellow-white'],
    ['IND', 1836, 1870, '1858 Crown ensign'],
    ['TRV', 1840, 1870, '1857 Vierkleur'],
  ];
  for (const [id, a, b, why] of pairs) {
    assert.notEqual(flagHtml(id, 34, a), flagHtml(id, 34, b), `${id}: ${why}`);
  }
});

test('flagHtml defaults and unknown ids', () => {
  assertWellFormedSvg(flagHtml('WAL'), 'default width/year');
  assert.ok(flagHtml('UNC', 22, 1836).includes('flag-chip'), 'UNC keeps the chip (not a state)');
  assert.ok(flagHtml('XXX', 22, 1836).includes('flag-chip'), 'unknown id keeps the chip');
});
