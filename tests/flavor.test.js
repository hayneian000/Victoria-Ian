import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LOADING_TIPS, QUOTES, LEADER_BIOS, PROVINCE_FLAVOR_EXTRA,
  EVENT_HEADLINES, BATTLE_FLAVOR, ROMANIAN_WORDS, NATION_FLAVOR_EXTRA,
} from '../src/flavor.js';
import { PROVINCES, NATIONS } from '../src/data.js';

const nonEmpty = (s) => typeof s === 'string' && s.trim().length > 0;
const balanced = (s) => {
  let depth = 0;
  for (const ch of s) {
    if (ch === '{') depth++;
    if (ch === '}') depth--;
    if (depth < 0) return false;
  }
  return depth === 0;
};

test('flavor exports exist with counts above minimums', () => {
  assert.ok(LOADING_TIPS.length >= 60, `tips=${LOADING_TIPS.length}`);
  assert.ok(QUOTES.length >= 25, `quotes=${QUOTES.length}`);
  assert.ok(Object.keys(LEADER_BIOS).length >= 40, `leaders=${Object.keys(LEADER_BIOS).length}`);
  assert.ok(Object.keys(PROVINCE_FLAVOR_EXTRA).length >= 50, `provinces=${Object.keys(PROVINCE_FLAVOR_EXTRA).length}`);
  assert.ok(Object.values(EVENT_HEADLINES).flat().length >= 40);
  assert.ok(Object.values(BATTLE_FLAVOR).flat().length >= 30);
  assert.ok(ROMANIAN_WORDS.length >= 30, `words=${ROMANIAN_WORDS.length}`);
  for (const id of ['WAL', 'MOL', 'ROM', 'GBR', 'FRA', 'PRU', 'AUS', 'RUS', 'OTT', 'USA', 'QIN', 'JPN']) {
    assert.ok(nonEmpty(NATION_FLAVOR_EXTRA[id]), `nation flavor ${id}`);
  }
});

test('no empty strings anywhere', () => {
  for (const t of LOADING_TIPS) assert.ok(nonEmpty(t));
  for (const q of QUOTES) {
    assert.ok(nonEmpty(q.text) && nonEmpty(q.attribution), JSON.stringify(q));
    assert.ok(q.year === null || (q.year >= 1700 && q.year <= 1900), `year ${q.year}`);
  }
  for (const [k, v] of Object.entries(LEADER_BIOS)) {
    assert.ok(nonEmpty(v.name) && nonEmpty(v.bio) && v.bio.length > 120, k);
  }
  for (const [k, v] of Object.entries(PROVINCE_FLAVOR_EXTRA)) assert.ok(nonEmpty(v) && v.length > 120, k);
  for (const arr of Object.values(EVENT_HEADLINES)) for (const h of arr) assert.ok(nonEmpty(h));
  for (const arr of Object.values(BATTLE_FLAVOR)) for (const b of arr) assert.ok(nonEmpty(b));
  for (const w of ROMANIAN_WORDS) {
    assert.ok(nonEmpty(w.word) && nonEmpty(w.pronunciation) && nonEmpty(w.meaning)
      && nonEmpty(w.comparison) && nonEmpty(w.note), JSON.stringify(w));
  }
  for (const [k, v] of Object.entries(NATION_FLAVOR_EXTRA)) assert.ok(nonEmpty(v) && v.length > 120, k);
});

test('province and nation keys match data.js ids', () => {
  const provIds = new Set(PROVINCES.map((p) => p.id));
  for (const k of Object.keys(PROVINCE_FLAVOR_EXTRA)) assert.ok(provIds.has(k), `unknown province ${k}`);
  for (const k of Object.keys(NATION_FLAVOR_EXTRA)) assert.ok(NATIONS[k], `unknown nation ${k}`);
  for (const [k, v] of Object.entries(LEADER_BIOS)) {
    if (v.nation) assert.ok(NATIONS[v.nation], `${k} nation ${v.nation}`);
  }
  // Romania deepest: at least 25 Romanian-land provinces.
  const romanian = ['bucharest', 'iasi', 'brasov', 'ploiesti', 'craiova', 'galati', 'braila',
    'focsani', 'targoviste', 'drobeta', 'giurgiu', 'constanta', 'tulcea', 'suceava',
    'cernauti', 'sibiu', 'cluj', 'timisoara', 'alba_iulia', 'arad', 'bistrita',
    'chisinau', 'ismail', 'bender', 'buzau'];
  for (const id of romanian) assert.ok(PROVINCE_FLAVOR_EXTRA[id], `romanian province ${id}`);
});

test('Romanian diacritics present, cedilla forms absent', () => {
  const all = JSON.stringify({ LOADING_TIPS, QUOTES, LEADER_BIOS, PROVINCE_FLAVOR_EXTRA, ROMANIAN_WORDS, NATION_FLAVOR_EXTRA });
  for (const s of ['București', 'Iași', 'Brașov', 'Ploiești', 'Ștefan', 'Țepeș', 'țăran', 'țară']) {
    assert.ok(all.includes(s), `missing ${s}`);
  }
  assert.ok(!all.includes('ş') && !all.includes('ţ'), 'cedilla ş/ţ found, use comma-below ș/ț');
  const wordsWithDiacritics = ROMANIAN_WORDS.filter((w) => /[ăâîșțĂÂÎȘȚ]/.test(w.word));
  assert.ok(wordsWithDiacritics.length >= 10, `diacritic words=${wordsWithDiacritics.length}`);
});

test('headline and battle placeholders balanced and known', () => {
  const allowed = new Set(['nation', 'other', 'place', 'leader']);
  const check = (s) => {
    assert.ok(balanced(s), s);
    for (const m of s.matchAll(/\{([^}]*)\}/g)) assert.ok(allowed.has(m[1]), `${m[1]} in ${s}`);
  };
  for (const [cat, arr] of Object.entries(EVENT_HEADLINES)) {
    assert.ok(arr.length >= 3, cat);
    arr.forEach(check);
  }
  for (const cat of ['war_declared', 'peace', 'unification', 'revolution', 'famine', 'reform', 'colonial']) {
    assert.ok(EVENT_HEADLINES[cat], `headline category ${cat}`);
  }
  for (const [cat, arr] of Object.entries(BATTLE_FLAVOR)) {
    assert.ok(arr.length >= 3, cat);
    arr.forEach(check);
  }
  for (const cat of ['mountain_pass', 'river_crossing', 'rout', 'heroic_defense',
    'artillery_duel', 'cavalry_charge', 'naval']) {
    assert.ok(BATTLE_FLAVOR[cat], `battle category ${cat}`);
  }
});
