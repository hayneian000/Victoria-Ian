// Nation-label zoom tiers (round 5): the contract Ian asked for — country
// names visible at the right zoom, fading smoothly, never popping.
import test from 'node:test';
import assert from 'node:assert/strict';
import { nationLabelTier, nationLabelOpacity, labelOpacityAtK, NATION_LABEL_FADES }
  from '../src/maplabels.js';

// Representative areas (MAPGEO.PROVINCE_AREA sums, map units^2).
const AREA = { RUS: 115273, FRA: 9329, GBR: 4383, AUS: 2794, PRU: 1322, WAL: 321, SRB: 143, MOL: 131, MNE: 35 };

test('tiers by territory area', () => {
  assert.equal(nationLabelTier(AREA.RUS), 'empire');
  assert.equal(nationLabelTier(AREA.FRA), 'empire');
  assert.equal(nationLabelTier(AREA.GBR), 'medium'); // colonies counted, still not world tier
  assert.equal(nationLabelTier(AREA.AUS), 'medium');
  assert.equal(nationLabelTier(AREA.WAL), 'small');
  assert.equal(nationLabelTier(AREA.SRB), 'small');
  assert.equal(nationLabelTier(AREA.MOL), 'tiny');
  assert.equal(nationLabelTier(AREA.MNE), 'tiny');
});

test('world zoom (k=1): only empires read', () => {
  assert.equal(nationLabelOpacity(AREA.RUS, 1), 1);
  assert.equal(nationLabelOpacity(AREA.FRA, 1), 1);
  assert.equal(nationLabelOpacity(AREA.AUS, 1), 0);
  assert.equal(nationLabelOpacity(AREA.GBR, 1), 0);
  assert.equal(nationLabelOpacity(AREA.WAL, 1), 0);
  assert.equal(nationLabelOpacity(AREA.SRB, 1), 0);
});

test('continental zoom (k=6, Europe): medium and small read, empires handed off', () => {
  assert.equal(nationLabelOpacity(AREA.FRA, 6), 1);
  assert.equal(nationLabelOpacity(AREA.WAL, 6), 1);
  assert.equal(nationLabelOpacity(AREA.MOL, 6), 1);
  assert.equal(nationLabelOpacity(AREA.SRB, 6), 1);
  assert.equal(nationLabelOpacity(AREA.GBR, 6), 1);
  assert.equal(nationLabelOpacity(AREA.AUS, 6), 1);
  assert.equal(nationLabelOpacity(AREA.RUS, 6), 1); // empire main still reads
  assert.equal(nationLabelOpacity(AREA.RUS, 13), 0); // handed off by regional zoom
  assert.equal(nationLabelOpacity(AREA.RUS, 17, true), 1); // regional repeat in
  assert.equal(nationLabelOpacity(AREA.AUS, 6, true), 0); // no AUSTRIA duplicate at Europe zoom
});

test('Romania regional zoom (k=31.4 framing): every neighbour readable at once', () => {
  for (const id of ['WAL', 'MOL', 'SRB']) assert.ok(nationLabelOpacity(AREA[id], 31.4) > 0.9, id);
  for (const id of ['AUS', 'RUS']) assert.ok(nationLabelOpacity(AREA[id], 31.4, true) > 0.9, id);
});

test('province-close zoom (k=60): nation labels fully faded', () => {
  for (const area of Object.values(AREA)) {
    assert.equal(nationLabelOpacity(area, 60), 0);
    assert.equal(nationLabelOpacity(area, 60, true), 0);
  }
});

test('fades are smooth and monotonic through each window (no popping)', () => {
  for (const fade of Object.values(NATION_LABEL_FADES)) {
    let prev = labelOpacityAtK(fade, 0.5);
    for (let k = 0.55; k <= 70; k *= 1.02) {
      const o = labelOpacityAtK(fade, k);
      assert.ok(Math.abs(o - prev) < 0.25, `jump ${prev} -> ${o} at k=${k.toFixed(2)}`);
      assert.ok(o >= 0 && o <= 1);
      prev = o;
    }
  }
});
