// Round 5 start flow: pure logic behind main menu + map country selection.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RECOMMENDED_STARTS, formalNationName, powerTier, startDifficulty,
  formatPopulationK, searchNations, pickRandomNation,
} from '../src/ui.js';
import { NATIONS } from '../src/data.js';

test('recommended starts: Wallachia flagship, an easy Great Power, minors', () => {
  const ids = RECOMMENDED_STARTS.map((r) => r.id);
  assert.equal(ids[0], 'WAL');
  assert.ok(ids.includes('FRA') || ids.includes('GBR'));
  assert.ok(ids.length >= 5);
  for (const id of ids) assert.ok(NATIONS[id], `${id} exists in data`);
});

test('formal names cover the flagship and majors, fall back to data name', () => {
  assert.equal(formalNationName('WAL', 'Wallachia'), 'Principality of Wallachia');
  assert.equal(formalNationName('FRA', 'France'), 'Kingdom of France');
  assert.equal(formalNationName('QIN', 'Qing China'), 'Great Qing Empire');
  assert.equal(formalNationName('XXX', 'Nowhere'), 'Nowhere');
});

test('power tier by rank then population', () => {
  assert.equal(powerTier(1, 30000), 'Great Power');
  assert.equal(powerTier(8, 9000), 'Great Power');
  assert.equal(powerTier(9, 9000), 'Major Power');
  assert.equal(powerTier(30, 9000), 'Regional Power');
  assert.equal(powerTier(40, 1500), 'Minor Power');
  assert.equal(powerTier(55, 200), 'Small State');
  assert.equal(powerTier(null, 200), 'Small State');
});

test('difficulty pips: guided flagship, easy GP, hard subject/minor', () => {
  const wal = startDifficulty('WAL', { rank: 48, pop: 3120, suzerain: 'OTT' });
  assert.equal(wal.label, 'Guided flagship');
  assert.ok(wal.pips >= 2 && wal.pips <= 4 && wal.why.length > 10);
  assert.equal(startDifficulty('FRA', { rank: 2, pop: 9550 }).pips, 1);
  assert.ok(startDifficulty('QIN', { rank: 6, pop: 358820 }).pips >
    startDifficulty('FRA', { rank: 2, pop: 9550 }).pips);
  assert.equal(startDifficulty('SRB', { rank: 50, pop: 900, suzerain: 'OTT' }).label,
    'Subject state');
  assert.equal(startDifficulty('MNE', { rank: 58, pop: 120 }).pips, 5);
  for (const id of Object.keys(NATIONS)) {
    const d = startDifficulty(id, { rank: 30, pop: 1000 });
    assert.ok(d.pips >= 1 && d.pips <= 5 && d.label && d.why, id);
  }
});

test('population formatting (thousands in, human out)', () => {
  assert.equal(formatPopulationK(358820), '359M');
  assert.equal(formatPopulationK(9550), '9.55M');
  assert.equal(formatPopulationK(3120), '3.12M');
  assert.equal(formatPopulationK(420), '420k');
  assert.equal(formatPopulationK(undefined), '—');
});

test('nation search: aliases, prefix ranking, leader match', () => {
  const nations = Object.entries(NATIONS).map(([id, n]) => ({ id, ...n }));
  assert.deepEqual(searchNations('romania', nations).slice(0, 2), ['WAL', 'MOL']);
  assert.equal(searchNations('china', nations)[0], 'QIN');
  assert.equal(searchNations('britain', nations)[0], 'GBR');
  assert.equal(searchNations('fran', nations)[0], 'FRA');
  assert.equal(searchNations('japan', nations)[0], 'JPN');
  assert.ok(searchNations('ghica', nations).includes('WAL')); // leader name
  assert.deepEqual(searchNations('', nations), []);
  assert.deepEqual(searchNations('zzzz', nations), []);
  assert.ok(searchNations('a', nations).length <= 8);
});

test('random nation never repeats current, stays in pool', () => {
  const ids = ['WAL', 'FRA', 'GBR', 'JPN'];
  assert.equal(pickRandomNation(ids, 'WAL', () => 0), 'FRA');
  assert.equal(pickRandomNation(ids, 'WAL', () => 0.999), 'JPN');
  assert.equal(pickRandomNation(['WAL'], 'WAL', () => 0), 'WAL');
  assert.equal(pickRandomNation([], null, () => 0), null);
});
