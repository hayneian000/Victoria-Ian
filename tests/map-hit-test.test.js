// Map hit-test coverage (round 5): every province polygon must contain
// clickable interior. Province paths render fill-rule:nonzero
// (styles.css .province); land-base/lakes are evenodd. Iceland/Crimea
// were unclickable (Iceland excluded from the admin fabric, Crimea
// cancelled by mixed ring winding) and are pinned as covered below.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PROVINCE_POLYGONS, PROVINCE_CENTROID, LAND_PATH } from '../src/mapgeo.js';

function parsePath(d) {
  const rings = [];
  let ring = null;
  for (const m of String(d).matchAll(/([MLZ])\s*(-?[\d.]+)?[ ,]?(-?[\d.]+)?/g)) {
    if (m[1] === 'M') { ring = [[+m[2], +m[3]]]; rings.push(ring); }
    else if (m[1] === 'L' && ring) ring.push([+m[2], +m[3]]);
  }
  return rings.filter((r) => r.length > 2);
}
function pointInRings(rings, x, y) { // even-odd, matching CSS fill-rule
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]; const [xj, yj] = ring[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
        inside = !inside;
      }
    }
  }
  return inside;
}

test('all 325 provinces have a polygon with clickable interior', () => {
  const ids = Object.keys(PROVINCE_POLYGONS);
  assert.equal(ids.length, 325);
  const failures = [];
  for (const id of ids) {
    const rings = parsePath(PROVINCE_POLYGONS[id]);
    if (!rings.length) { failures.push(`${id}: no rings`); continue; }
    const c = PROVINCE_CENTROID[id];
    if (c && pointInRings(rings, c[0], c[1])) continue;
    // Concave/island provinces: centroid may sit in water; require some
    // interior point on a bbox grid instead.
    let minX = 1e9; let minY = 1e9; let maxX = -1e9; let maxY = -1e9;
    for (const ring of rings) for (const [x, y] of ring) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
    let found = false;
    for (let i = 1; i < 24 && !found; i++) {
      for (let j = 1; j < 24 && !found; j++) {
        found = pointInRings(rings,
          minX + ((maxX - minX) * i) / 24, minY + ((maxY - minY) * j) / 24);
      }
    }
    if (!found) failures.push(`${id}: no interior point`);
  }
  assert.deepEqual(failures, []);
});

test('Iceland and Crimea are covered by provinces (Ian bug, fixed)', () => {
  const land = parsePath(LAND_PATH);
  const iceland = [(-18 + 168) * 5, (72 - 65) * 20 / 3];
  const crimea = [(34 + 168) * 5, (72 - 45) * 20 / 3];
  assert.ok(pointInRings(land, ...iceland), 'Iceland is drawn land');
  assert.ok(pointInRings(land, ...crimea), 'Crimea is drawn land');
  // Nonzero winding, matching .province fill-rule in the browser.
  const windingHit = (rings, x, y) => {
    let wn = 0;
    for (const ring of rings) {
      for (let i = 0; i < ring.length; i++) {
        const [xi, yi] = ring[i]; const [xj, yj] = ring[(i + 1) % ring.length];
        const cross = (xj - xi) * (y - yi) - (x - xi) * (yj - yi);
        if (yi <= y) { if (yj > y && cross > 0) wn++; }
        else if (yj <= y && cross < 0) wn--;
      }
    }
    return wn !== 0;
  };
  const ownerAt = (pt) => Object.keys(PROVINCE_POLYGONS).filter((id) =>
    windingHit(parsePath(PROVINCE_POLYGONS[id]), ...pt));
  assert.deepEqual(ownerAt(iceland), ['copenhagen']); // Danish Iceland, 1836
  assert.deepEqual(ownerAt(crimea), ['odessa']);
});
