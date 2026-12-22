#!/usr/bin/env node
// build-adjacency.mjs — derive gameplay adjacency from the drawn map.
//
// Province adjacency (src/data.js neighborsOf) is NOT distance-based: two
// provinces are land neighbours iff their drawn shapes share a border in
// src/mapgeo.js BORDER_SEGMENTS of at least GEOMETRY_THRESHOLD map units
// (0.35 units ≈ 5 km at map scale; corner/point touches below that do not
// count), plus the explicit FLAGGED_LINKS in src/data.js (Carpathian
// passes, Danube/Prut crossings, straits). This tool regenerates the
// GEOMETRY_LINKS table between the <generated:geometry-links> markers in
// src/data.js from the current src/mapgeo.js. Re-run it after rebuilding
// the map (tools/build-mapgeo.mjs); tests/adjacency.test.js verifies the
// table still matches the geometry.
//
// Usage: node tools/build-adjacency.mjs [--check]
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROVINCES } from '../src/data.js';
import { BORDER_SEGMENTS } from '../src/mapgeo.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DATA_JS = path.join(ROOT, 'src/data.js');
const CHECK = process.argv.includes('--check');

// Keep in sync with GEOMETRY_THRESHOLD / GEOMETRY_BLOCKED in src/data.js
// (tests/adjacency.test.js asserts they agree).
export const GEOMETRY_THRESHOLD = 0.35;
// Drawn shapes touch, but it is not a land border: Ceuta/Melilla are
// assigned to the seville province (enclaves inside fez), and the taipei
// shape reaches the Fujian coast. Both crossings are FLAGGED_LINKS straits.
export const GEOMETRY_BLOCKED = [['fez', 'seville'], ['fuzhou', 'taipei'], ['helsinki', 'riga']];

const pathLength = (d) => {
  let len = 0;
  for (const ring of d.split('M').filter(Boolean)) {
    const n = ring.match(/-?\d+\.?\d*/g).map(Number);
    for (let i = 2; i + 1 < n.length; i += 2) len += Math.hypot(n[i] - n[i - 2], n[i + 1] - n[i - 1]);
  }
  return len;
};

export function geometryPairs() {
  const blocked = new Set(GEOMETRY_BLOCKED.map(([a, b]) => [a, b].sort().join('|')));
  const border = new Map(); // "a|b" (sorted) -> shared border length, aggregated
  for (const [a, b, d] of BORDER_SEGMENTS) {
    if (!b) continue; // frontier with unmodelled land, not a province pair
    const key = [a, b].sort().join('|');
    border.set(key, (border.get(key) || 0) + pathLength(d));
  }
  const pairs = [];
  for (const [key, len] of border) {
    if (len >= GEOMETRY_THRESHOLD && !blocked.has(key)) pairs.push(key.split('|'));
  }
  return pairs.sort((x, y) => x.join('|').localeCompare(y.join('|')));
}

function renderTable(pairs) {
  const adj = new Map(PROVINCES.map((p) => [p.id, []]));
  for (const [a, b] of pairs) { adj.get(a).push(b); adj.get(b).push(a); }
  const entries = PROVINCES.map((p) => `${p.id}:${adj.get(p.id).sort().join(',')}`);
  const lines = [];
  let line = '';
  for (const e of entries) {
    if (line && line.length + e.length + 1 > 96) { lines.push(line); line = e; }
    else line = line ? `${line};${e}` : e;
  }
  if (line) lines.push(line);
  return [
    '// <generated:geometry-links> (tools/build-adjacency.mjs; do not hand-edit)',
    'const GEOMETRY_LINKS = [',
    ...lines.map((l, i) => `  '${l}${i < lines.length - 1 ? ';' : ''}',`),
    "].join('');",
    '// </generated:geometry-links>',
  ].join('\n');
}

const pairs = geometryPairs();
const table = renderTable(pairs);
const src = readFileSync(DATA_JS, 'utf8');
const start = src.indexOf('// <generated:geometry-links>');
const endMarker = '// </generated:geometry-links>';
const end = src.indexOf(endMarker);
if (start < 0 || end < 0) {
  console.error('geometry-links markers not found in src/data.js');
  process.exit(1);
}
const current = src.slice(start, end + endMarker.length);
if (CHECK) {
  if (current !== table) {
    console.error('GEOMETRY_LINKS table is stale: run node tools/build-adjacency.mjs');
    process.exit(1);
  }
  console.log(`geometry adjacency up to date: ${pairs.length} shared-border pairs`);
} else if (current === table) {
  console.log(`geometry adjacency unchanged: ${pairs.length} shared-border pairs`);
} else {
  writeFileSync(DATA_JS, src.slice(0, start) + table + src.slice(end + endMarker.length));
  const deg = new Map(PROVINCES.map((p) => [p.id, 0]));
  for (const [a, b] of pairs) { deg.set(a, deg.get(a) + 1); deg.set(b, deg.get(b) + 1); }
  const isolated = [...deg].filter(([, d]) => d === 0).map(([id]) => id);
  console.log(`wrote GEOMETRY_LINKS: ${pairs.length} shared-border pairs, ` +
    `max degree ${Math.max(...deg.values())}, geometry-isolated (islands): ${isolated.join(', ')}`);
}
