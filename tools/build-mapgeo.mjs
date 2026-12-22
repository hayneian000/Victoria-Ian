#!/usr/bin/env node
// build-mapgeo.mjs — generates src/mapgeo.js + src/relief.webp (real-geography map).
//
// Technique (Ian: "I do not want polygons, I want a real map"; approved
// building-block approach, Dec 20 2026)
//   * Physical base: Natural Earth 50m land/lakes/rivers + HYP_50M_SR
//     shaded relief (public domain). Coastlines, the Black/Caspian/
//     Mediterranean seas, the Danube delta and mountain relief are real.
//   * Province shapes: real administrative boundaries merged/split to the
//     325 game provinces. Romanian theatre building blocks are
//     geoBoundaries gbOpen (pinned snapshot below): Romania 42 counties
//     (ADM1), Moldova 37 districts incl. Transnistria as its own unit
//     (ADM1), Ukraine pre-2020 raions (ADM2; Chernivtsi/Budjak split along
//     raion lines by seed assignment), Bulgaria municipalities (ADM2;
//     Dobrich+Silistra = the Cadrilater), Serbia municipalities (ADM2;
//     Serbian Banat). Elsewhere Natural Earth 10m admin-1 units are the
//     equivalent real-boundary fabric. Licences/credits: docs/SOURCES.md.
//     Highcharts is deliberately not used (its Moldova districts are wrong).
//   * A unit containing several game provinces is split by seed cells
//     (province centres + "ghost seeds": real towns, river-bank and crest
//     points, so split borders track the Danube/Prut/Carpathians etc.);
//     split edges are subdivided and deterministically wiggled. Seed cells
//     are an internal splitting tool only — nothing geometric is rendered.
//   * Shared admin border chains are simplified once (topology graph), so
//     both sides of a border keep identical, naturally wiggly geometry.
//     Simplification is finest in the Romanian core, coarser far away.
//   * Projection: the game's existing 1800x900 equirectangular frame,
//     x=(lon+168)*5, y=(72-lat)*20/3, so data.js centres stay put.
//   * Rivers: Natural Earth centre-lines + hand-authored lon/lat courses
//     for rivers NE 50m omits/truncates (Prut, Siret, Olt, Mures, ...).
//   * Build-time only; runtime is dependency-free static SVG paths +
//     relief.webp. Sources fetched once, cached in $TMPDIR/pax-mapgeo-cache
//     (override MAPGEO_CACHE). Usage: node tools/build-mapgeo.mjs [--offline] [--no-relief]
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROVINCES, PROVINCE_BY_ID } from '../src/data.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const CACHE = process.env.MAPGEO_CACHE || path.join(tmpdir(), 'pax-mapgeo-cache');
const OFFLINE = process.argv.includes('--offline');
const NE_BASE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/';
const NE_FILES = {
  land: 'ne_50m_land.geojson',
  lakes: 'ne_50m_lakes.geojson',
  rivers: 'ne_50m_rivers_lake_centerlines.geojson',
  admin1: 'ne_10m_admin_1_states_provinces.geojson',
};

async function loadNE(key) {
  mkdirSync(CACHE, { recursive: true });
  const file = path.join(CACHE, NE_FILES[key]);
  if (!existsSync(file)) {
    if (OFFLINE) throw new Error(`offline and no cache for ${NE_FILES[key]} in ${CACHE}`);
    const url = NE_BASE + NE_FILES[key];
    console.log('fetching', url);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`fetch ${url} -> HTTP ${res.status}`);
    writeFileSync(file, await res.text());
  }
  return JSON.parse(readFileSync(file, 'utf8'));
}

const GB_SNAPSHOT = '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc';
const GB_FILES = { ROU: 'ADM1', MDA: 'ADM1', UKR: 'ADM2', BGR: 'ADM2', SRB: 'ADM2' };
async function loadGB(iso, level) {
  mkdirSync(CACHE, { recursive: true });
  const name = `geoBoundaries-${iso}-${level}.geojson`;
  const file = path.join(CACHE, name);
  if (!existsSync(file)) {
    if (OFFLINE) throw new Error(`offline and no cache for ${name} in ${CACHE}`);
    const url = `https://www.geoboundaries.org/data/snapshots/${GB_SNAPSHOT}/gbOpen/${iso}/${level}/${name}`;
    console.log('fetching', url);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`fetch ${url} -> HTTP ${res.status}`);
    writeFileSync(file, await res.text());
  }
  return JSON.parse(readFileSync(file, 'utf8'));
}

/* ---------------- projection (must match src/data.js / src/ui.js) -------- */
const MAP_W = 1800; const MAP_H = 900;
const proj = (lon, lat) => [(lon + 168) * 5, (72 - lat) * 20 / 3];
const unproj = (x, y) => [x / 5 - 168, 72 - y * 0.15];

/* ---------------- small geometry helpers --------------------------------- */
const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
function signedArea(ring) {
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i]; const [x2, y2] = ring[(i + 1) % ring.length];
    s += x1 * y2 - x2 * y1;
  }
  return s / 2;
}
function bboxOf(ring) {
  let x0 = 1e9; let y0 = 1e9; let x1 = -1e9; let y1 = -1e9;
  for (const [x, y] of ring) {
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}
function centroidOf(ring) {
  let cx = 0; let cy = 0; let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i]; const [x2, y2] = ring[(i + 1) % ring.length];
    const f = x1 * y2 - x2 * y1; a += f; cx += (x1 + x2) * f; cy += (y1 + y2) * f;
  }
  if (!a) return ring[0] || [0, 0];
  return [cx / (3 * a), cy / (3 * a)];
}
function pointInRing(pt, ring) {
  let inside = false;
  const [px, py] = pt;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]; const [xj, yj] = ring[j];
    if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function pointSegDist2(p, a, b) {
  const vx = b[0] - a[0]; const vy = b[1] - a[1];
  const L2 = vx * vx + vy * vy;
  let t = L2 ? ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / L2 : 0;
  t = Math.max(0, Math.min(1, t));
  return dist2(p, [a[0] + t * vx, a[1] + t * vy]);
}
// Douglas-Peucker with a location-dependent tolerance (finer in Europe,
// where the flagship Romania zoom lives; coarser in the far world).
function tolAt(x, y) {
  const [lon, lat] = unproj(x, y);
  if (lon > 18.5 && lon < 31.5 && lat > 42 && lat < 50.5) return 0.034; // Romania core
  if (lon > -16 && lon < 48 && lat > 33 && lat < 72) return 0.075; // Europe
  if (lon > -130 && lon < -30 && lat > -45 && lat < 72) return 0.17; // Americas
  return 0.21;
}
function simplifyLine(pts, tolScale = 1) {
  if (pts.length <= 2) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let worst = -1; let worstD = 0;
    for (let i = a + 1; i < b; i++) {
      const d = Math.sqrt(pointSegDist2(pts[i], pts[a], pts[b]));
      const tol = tolAt(pts[i][0], pts[i][1]) * tolScale;
      if (d > tol && d / tol > worstD) { worstD = d / tol; worst = i; }
    }
    if (worst >= 0) { keep[worst] = 1; stack.push([a, worst], [worst, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
function simplifyRing(ring, tolScale = 1) {
  // Closed ring: split at the two most separated points, simplify both arcs.
  let pts = ring;
  if (pts.length > 1 && dist2(pts[0], pts[pts.length - 1]) < 1e-9) pts = pts.slice(0, -1);
  if (pts.length <= 4) return pts;
  let far = 0; let farD = -1;
  for (let i = 1; i < pts.length; i++) {
    const d = dist2(pts[i], pts[0]);
    if (d > farD) { farD = d; far = i; }
  }
  const arc1 = simplifyLine(pts.slice(0, far + 1), tolScale);
  const arc2 = simplifyLine([...pts.slice(far), pts[0]], tolScale);
  const out = [...arc1.slice(0, -1), ...arc2.slice(0, -1)];
  return out.length >= 3 ? out : pts;
}
// Sutherland-Hodgman: keep the part of `poly` on a's side of the a-b bisector.
function clipBisector(poly, a, b) {
  const mx = (a[0] + b[0]) / 2; const my = (a[1] + b[1]) / 2;
  const dx = b[0] - a[0]; const dy = b[1] - a[1];
  const val = (p) => (p[0] - mx) * dx + (p[1] - my) * dy; // <=0 : closer to a
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i]; const prev = poly[(i + poly.length - 1) % poly.length];
    const vc = val(cur); const vp = val(prev);
    if (vc <= 0) {
      if (vp > 0) { const t = vp / (vp - vc); out.push([prev[0] + t * (cur[0] - prev[0]), prev[1] + t * (cur[1] - prev[1])]); }
      out.push(cur);
    } else if (vp <= 0) {
      const t = vp / (vp - vc); out.push([prev[0] + t * (cur[0] - prev[0]), prev[1] + t * (cur[1] - prev[1])]);
    }
  }
  return out;
}
// Clip a (possibly non-convex) subject ring by a convex cell polygon.
function clipByConvex(subject, cell) {
  if (cell.length < 3 || subject.length < 3) return [];
  const orient = Math.sign(signedArea(cell)) || 1;
  let poly = subject;
  for (let i = 0; i < cell.length && poly.length; i++) {
    const a = cell[i]; const b = cell[(i + 1) % cell.length];
    const ex = b[0] - a[0]; const ey = b[1] - a[1];
    const val = (p) => orient * (ex * (p[1] - a[1]) - ey * (p[0] - a[0])); // >=0 inside
    const out = [];
    for (let j = 0; j < poly.length; j++) {
      const cur = poly[j]; const prev = poly[(j + poly.length - 1) % poly.length];
      const vc = val(cur); const vp = val(prev);
      if (vc >= 0) {
        if (vp < 0) { const t = vp / (vp - vc); out.push([prev[0] + t * (cur[0] - prev[0]), prev[1] + t * (cur[1] - prev[1])]); }
        out.push(cur);
      } else if (vp >= 0) {
        const t = vp / (vp - vc); out.push([prev[0] + t * (cur[0] - prev[0]), prev[1] + t * (cur[1] - prev[1])]);
      }
    }
    poly = out;
  }
  return poly;
}
const MAP_RECT = [[-30, -30], [MAP_W + 30, -30], [MAP_W + 30, MAP_H + 30], [-30, MAP_H + 30]];
const r1 = (v) => Math.round(v * 10) / 10;
function pathOfRing(ring, close = true) {
  if (ring.length < 2) return '';
  let d = `M${r1(ring[0][0])} ${r1(ring[0][1])}`;
  let lx = r1(ring[0][0]); let ly = r1(ring[0][1]);
  for (let i = 1; i < ring.length; i++) {
    const x = r1(ring[i][0]); const y = r1(ring[i][1]);
    if (x === lx && y === ly) continue;
    d += `L${x} ${y}`; lx = x; ly = y;
  }
  return close ? d + 'Z' : d;
}

/* ---------------- ghost seeds ---------------------------------------------
   Extra Voronoi seeds assigned to a province: real towns and border
   features (river banks, crests, passes). Format: "lon,lat,provinceId;..."
   They shape province polygons so borders track real geography. Gameplay
   adjacency is derived from the drawn borders (tools/build-adjacency.mjs
   regenerates the table in src/data.js), so after changing seeds or
   rebuilding the map, re-run that tool and tests/adjacency.test.js.     */
const GHOST_SEEDS = [
  // --- Romania / Danube / Prut / Carpathians (flagship detail) ---
  // Wallachia towns + north-bank Danube ports
  '22.94,43.99,craiova;23.34,44.03,craiova;23.52,44.55,craiova;23.27,45.04,craiova;23.96,43.79,craiova;23.39,44.79,craiova',
  '22.83,44.42,drobeta;23.18,44.63,drobeta;22.6,44.85,drobeta',
  '24.35,44.11,slatina;24.5,43.77,slatina;24.99,44.11,slatina;24.87,43.75,slatina',
  '25.33,43.97,giurgiu;25.37,43.65,giurgiu;25.85,43.85,giurgiu',
  '26.64,44.09,calarasi;27.37,44.56,calarasi;27.3,44.34,calarasi;27.65,44.65,calarasi',
  '26.64,44.72,bucharest;25.9,44.55,bucharest',
  '27.32,45.08,braila;27.62,45.02,braila',
  '27.06,45.39,buzau;26.3,45.43,buzau;26.9,45.05,buzau',
  '25.55,45.35,ploiesti;25.94,45.46,ploiesti;25.75,45.1,ploiesti',
  '24.68,45.15,pitesti;25.05,45.27,pitesti;24.85,44.65,pitesti',
  '25.35,45.05,targoviste;25.15,44.7,targoviste',
  '24.1,45.35,ramnicu_valcea;23.97,45.42,ramnicu_valcea;24.55,44.95,ramnicu_valcea',
  '27.09,45.91,focsani;27.18,46.1,focsani;27.22,45.87,focsani;26.85,45.7,focsani',
  // Moldavia towns + west-bank Prut
  '26.73,47.25,roman;26.9,46.85,roman',
  '26.37,47.2,piatra_neamt;26.1,46.91,piatra_neamt;26.5,46.85,piatra_neamt',
  '26.62,46.08,bacau;26.2,46.55,bacau;26.85,46.45,bacau;27.05,46.35,bacau',
  '27.45,46.83,vaslui;27.6,46.45,vaslui',
  // West-bank Prut only: seeds at 28.07,46.28 / 27.95,46.9 sat EAST of the
  // Prut and carved Moldavian enclaves out of Russian Bessarabia (Hincesti /
  // Cantemir districts). Husi town + Murgeni anchor the west bank instead.
  '27.98,46.68,husi;27.92,46.2,husi;27.85,46.5,husi',
  '27.3,46.05,tecuci;27.55,45.75,tecuci',
  '27.9,45.8,galati;27.75,45.65,galati',
  '26.3,47.46,iasi;27.78,47.2,iasi;27.35,47.35,iasi;27.1,47.05,iasi',
  '26.4,47.96,botosani;26.59,48.2,botosani;26.85,47.97,botosani;26.75,47.55,botosani;26.25,48.15,botosani',
  '27.45,46.05,barlad;27.85,46.35,barlad',
  // Transylvania / Banat / Crisana / Maramures / Bukovina (Austria)
  '25.58,45.5,brasov;25.37,45.52,brasov;25.99,45.68,brasov;26.35,46.07,brasov;25.75,45.85,brasov;25.2,45.85,brasov',
  '24.32,45.62,sibiu;24.9,45.6,sibiu;23.9,45.55,sibiu;24.55,45.95,sibiu;24.05,45.85,sibiu',
  '23.07,46.28,alba_iulia;23.45,46.35,alba_iulia;23.85,45.95,alba_iulia',
  '23.78,46.57,cluj;23.87,47.15,cluj;23.06,47.18,cluj;23.05,46.36,cluj;23.3,46.95,cluj',
  '24.35,46.55,targu_mures;25.35,46.92,targu_mures;25.95,46.91,targu_mures;25.9,46.55,targu_mures;24.75,46.35,targu_mures',
  '24.67,47.65,bistrita;25.57,46.97,bistrita;24.15,47.35,bistrita',
  '22.47,47.68,satu_mare;23.58,47.66,satu_mare;24.42,47.71,satu_mare;22.95,47.45,satu_mare;23.3,48.18,satu_mare;22.88,47.79,satu_mare',
  '22.35,46.67,oradea;22.34,47.35,oradea;22.15,46.95,oradea;21.93,47.05,oradea',
  '21.69,46.09,arad;21.85,46.43,arad;21.45,45.95,arad',
  '21.9,45.69,timisoara;20.95,45.85,timisoara;21.55,45.45,timisoara;20.39,45.38,timisoara;20.64,44.87,timisoara;21.3,45.12,timisoara;20.47,45.83,timisoara',
  '22.22,45.42,resita;21.72,45.03,resita;21.67,44.73,resita;22.28,44.68,resita;22.45,45.05,resita;22.85,45.35,resita',
  '23.37,45.41,deva;23.28,45.32,deva;22.95,46.05,deva;23.55,46.05,deva',
  '25.36,47.35,suceava;25.56,47.53,suceava;25.89,47.55,suceava;25.92,47.84,suceava;26.05,47.35,suceava',
  '25.72,48.16,cernauti;25.19,48.25,cernauti;25.85,48.45,cernauti;26.05,48.35,cernauti',
  // Bessarabia (Russia) + east-bank Prut / west-bank Dniester
  '27.95,47.2,chisinau;28.82,47.38,chisinau;28.3,47.25,chisinau;28.96,47.75,chisinau;28.59,46.83,chisinau',
  '27.3,48.17,balti;27.71,47.57,balti;28.3,48.16,balti;27.55,48.05,balti;26.49,48.51,balti;26.75,48.45,balti',
  '28.25,46.48,bender;29.41,46.64,bender;29.67,46.51,bender;29.17,47.27,bender',
  '28.19,45.9,ismail;28.61,45.68,ismail;28.28,45.45,ismail;29.27,45.43,ismail;29.58,45.4,ismail;28.67,45.9,ismail;28.66,46.3,ismail;30.35,46.19,ismail;29.9,46.0,ismail;30.1,46.35,ismail;28.2,46.28,ismail',
  // Dobruja (Ottoman) + south Dobruja
  '28.27,44.25,constanta;28.03,44.34,constanta;28.55,43.85,constanta',
  '28.72,44.89,tulcea;28.46,45.27,tulcea;29.08,45.09,tulcea;29.66,45.16,tulcea;29.6,44.9,tulcea;28.13,45.24,tulcea;27.95,44.69,tulcea;28.32,44.87,tulcea',
  // Bulgaria south-bank Danube + interior (Ottoman)
  '22.87,43.99,nis;22.53,44.23,kragujevac',
  '23.23,43.82,sofia;23.55,43.21,sofia;23.22,43.41,sofia;22.69,42.28,sofia;23.03,42.6,sofia;23.09,42.02,sofia',
  '24.9,43.7,ruse;25.35,43.62,ruse;24.62,43.42,ruse;25.62,43.08,ruse;24.72,43.14,ruse;25.32,42.87,ruse;27.26,44.12,ruse;26.8,43.95,ruse',
  '27.27,43.62,varna;27.83,43.57,varna;28.16,43.41,varna;26.93,43.27,varna;27.47,42.5,varna;26.51,42.48,varna',
  '25.63,42.43,plovdiv;24.33,42.19,plovdiv;24.87,42.01,plovdiv;25.56,41.93,plovdiv;25.37,41.65,plovdiv;24.71,41.58,plovdiv;25.39,42.62,plovdiv;26.32,42.68,plovdiv',
  // Serbia / Bosnia / Montenegro / Albania / Macedonia
  '20.93,44.66,belgrade;21.19,44.62,belgrade;19.88,44.27,belgrade;20.35,44.75,belgrade',
  '20.35,43.89,kragujevac;20.69,43.72,kragujevac;21.33,43.58,kragujevac;21.26,43.98,kragujevac;22.26,43.9,kragujevac;19.84,43.86,kragujevac;22.1,44.07,kragujevac',
  '21.95,42.99,nis;21.9,42.55,nis;20.52,43.14,nis;22.59,43.15,sofia',
  '17.81,43.34,sarajevo;17.19,44.77,sarajevo;18.68,44.54,sarajevo;15.87,44.82,sarajevo;18.2,43.05,sarajevo',
  '18.68,45.55,zagreb;18.01,45.16,zagreb;19.0,45.35,zagreb;15.65,45.55,zagreb;16.35,46.3,zagreb',
  '18.92,42.39,cetinje;19.25,42.45,cetinje;18.95,42.77,cetinje;19.26,42.44,cetinje',
  '21.17,42.66,skopje;20.74,42.21,skopje;20.29,42.66,skopje;21.43,41.03,skopje;20.8,41.12,skopje;20.97,42.01,skopje;21.72,42.13,skopje;22.19,41.74,skopje;21.78,41.72,skopje;21.55,41.35,skopje;20.78,40.62,skopje;20.08,41.11,skopje;19.82,41.33,skopje;19.46,41.32,skopje;19.51,42.07,skopje;19.49,40.47,skopje;20.14,40.08,skopje;20.0,39.87,skopje;22.64,41.44,skopje',
  // Greece + Ottoman Thessaly/Epirus/Crete/Cyprus/Aegean
  '20.85,39.67,salonica;20.99,39.16,salonica;20.75,38.96,salonica;22.42,39.64,salonica;22.94,39.36,salonica;21.77,39.56,salonica;21.27,40.52,salonica;21.41,40.78,salonica;21.79,40.3,salonica;22.2,40.52,salonica;23.55,41.09,salonica;24.14,41.15,salonica;24.41,40.94,salonica;24.89,41.14,salonica;22.85,40.85,salonica',
  '25.4,41.12,edirne;25.87,40.85,edirne;27.22,41.73,edirne;27.51,40.98,edirne;26.15,41.35,edirne',
  '22.43,38.9,athens;23.59,38.46,athens;22.93,37.91,athens;22.38,37.51,athens;22.43,37.07,athens;22.38,38.53,athens;22.87,38.44,athens;23.32,38.32,athens;23.95,37.95,athens',
  '22.11,37.04,patras;21.44,37.67,patras;21.41,38.62,patras;21.43,38.37,patras;21.83,38.39,patras;19.92,39.62,patras;20.9,37.79,patras;20.59,38.25,patras;20.71,38.83,patras',
  '25.18,35.34,izmir;24.02,35.51,izmir;24.47,35.37,izmir;28.22,36.43,izmir;26.2,39.1,izmir;26.14,38.37,izmir;26.97,37.75,izmir;27.29,36.89,izmir',
  '33.38,35.19,adana;32.85,35.65,adana',
  // Anatolia / Levant / Mesopotamia / Caucasus
  '29.06,40.19,istanbul;29.92,40.77,istanbul;30.4,40.77,istanbul;26.41,40.15,istanbul',
  '27.88,39.65,izmir;29.1,37.78,izmir;27.84,37.84,izmir;28.36,37.22,izmir;30.55,37.76,izmir',
  '30.52,39.78,ankara;29.98,39.42,ankara;30.54,38.76,ankara;32.48,37.87,ankara;35.48,38.72,ankara;37.02,39.75,ankara;33.78,41.39,ankara;31.79,41.45,ankara;31.61,40.74,ankara;35.83,40.65,ankara;36.55,40.31,ankara;35.15,42.03,ankara',
  '36.33,41.29,trabzon;38.39,40.91,trabzon;37.88,40.98,trabzon;40.52,41.02,trabzon;41.82,41.18,trabzon;41.64,41.65,trabzon',
  '30.71,36.88,adana;34.64,36.81,adana;34.9,36.92,adana;36.93,37.58,adana',
  '37.38,37.07,aleppo;38.79,37.16,aleppo;38.28,37.76,aleppo;36.65,35.95,aleppo',
  '35.93,33.89,damascus;36.72,34.73,damascus;35.5,33.27,damascus',
  '34.99,32.79,jerusalem;35.55,31.53,jerusalem;34.3,31.5,jerusalem;35.21,32.22,jerusalem',
  '43.13,36.34,baghdad;44.39,35.47,baghdad;45.43,35.56,baghdad;44.01,36.19,baghdad;40.74,37.31,baghdad;47.78,30.51,baghdad;44.42,32.03,baghdad',
  '40.21,37.91,erzurum;43.38,38.49,erzurum;42.11,38.4,erzurum;41.49,38.74,erzurum;39.22,38.67,erzurum;38.31,38.31,erzurum;43.1,40.6,erzurum;42.7,41.11,erzurum;43.05,39.72,erzurum;44.08,39.55,erzurum;44.04,39.92,erzurum',
  '41.67,42.15,tbilisi;42.7,42.27,tbilisi;44.11,41.98,tbilisi;42.98,41.64,tbilisi;49.87,40.41,tbilisi;46.36,40.68,tbilisi;47.5,42.98,tbilisi;45.69,43.32,tbilisi;44.68,43.02,tbilisi;43.61,43.49,tbilisi;41.97,45.04,tbilisi',
  '45.41,39.21,yerevan;43.85,40.79,yerevan;44.49,40.81,yerevan;46.75,39.76,yerevan',
  // Round 5 global audit seed corrections (Vic2 state logic as reference):
  // Quebec City was montreal, Recife was salvador, Jinan/Shandong was
  // beijing, Kinshasa was brazzaville, Dubrovnik/Kotor (Austrian
  // Dalmatia) were cetinje, Merv/Turkmenistan was herat (now tehran:
  // Persian-claimed Khorasan fringe rather than Afghan).
  '-71.21,46.81,quebec;-68.53,48.45,quebec;-71.07,48.43,quebec;-72.54,46.34,quebec;-71.89,45.4,quebec;-73.57,45.5,montreal;-74.0,46.1,montreal',
  '-34.9,-8.05,recife;-34.86,-7.12,recife;-35.21,-5.79,recife;-35.97,-8.28,recife;-36.49,-8.88,recife;-35.74,-9.67,recife;-38.5,-12.97,salvador;-37.07,-10.95,salvador',
  '117.12,36.65,tianjin;120.38,36.07,tianjin;121.45,37.46,tianjin;114.51,38.04,beijing;112.55,37.87,beijing',
  '15.31,-4.32,kinshasa;13.46,-5.82,kinshasa;15.2,-4.45,kinshasa;15.6,-4.4,kinshasa;11.85,-4.78,brazzaville;15.0,-3.9,brazzaville',
  '18.11,42.64,zagreb;17.7,42.84,zagreb;17.65,43.05,zagreb;18.54,42.45,zagreb;18.77,42.42,zagreb',
  '61.83,37.66,tehran;58.38,37.95,tehran;59.57,36.3,tehran;62.2,34.35,herat',
  '9.7,45.05,bologna;10.33,44.8,bologna;10.93,44.65,bologna;11.34,44.49,bologna',
].join(';');
const GHOST_SEEDS_EUROPE = [
  // Britain & Ireland
  '-1.08,53.96,manchester;-1.61,54.98,manchester;-1.55,53.8,manchester;-1.47,53.38,manchester;-2.24,53.48,manchester',
  '-1.15,52.95,london;-1.9,52.48,london;-2.59,51.45,london;-3.53,50.72,london;-4.14,50.37,london;-1.4,50.9,london;1.3,52.63,london;0.12,52.2,london;-1.26,51.75,london;-0.14,50.82,london;1.08,51.28,london',
  '-3.94,51.62,cardiff;-4.13,53.23,cardiff;-4.55,52.41,cardiff;-3.7,52.42,cardiff',
  '-4.25,55.86,edinburgh;-2.09,57.15,edinburgh;-4.22,57.48,edinburgh;-2.97,56.46,edinburgh;-3.44,56.4,edinburgh;-5.11,58.48,edinburgh',
  '-8.47,51.9,dublin;-9.05,53.27,dublin;-8.63,52.66,dublin;-7.11,52.26,dublin;-7.31,55.0,belfast;-6.65,54.35,belfast;-6.26,53.35,dublin',
  // France
  '5.04,47.32,lyon;3.08,45.78,lyon;6.63,44.9,lyon;5.72,45.19,lyon',
  '4.03,49.25,paris;2.3,49.89,paris;0.68,47.39,paris;1.91,47.9,paris;2.4,46.81,paris;5.38,49.16,paris;3.44,48.95,paris',
  '-0.37,49.18,rouen;0.11,49.49,rouen;1.59,49.92,lille;2.78,50.29,lille',
  '-1.68,48.11,nantes;-4.49,48.39,nantes;-0.56,47.47,nantes;-1.83,47.66,nantes',
  '1.26,45.83,bordeaux;0.34,46.58,bordeaux;-1.15,46.16,bordeaux;-1.47,43.49,bordeaux;-0.37,43.3,bordeaux',
  '2.9,42.7,toulouse;1.44,43.6,toulouse;0.35,43.65,toulouse',
  '3.88,43.61,marseille;4.36,43.84,marseille;4.81,43.95,marseille;7.27,43.7,genoa;6.13,43.12,marseille',
  '6.18,49.12,strasbourg;6.18,48.69,strasbourg;7.75,48.58,strasbourg;6.02,47.24,lyon',
  // Iberia
  '-0.88,41.65,madrid;-1.64,42.82,bilbao;-0.41,42.14,madrid;2.82,41.98,barcelona;2.65,39.57,barcelona;1.43,41.12,barcelona',
  '-5.57,42.6,madrid;-4.72,41.65,madrid;-5.66,40.97,madrid;-3.7,42.34,madrid;-4.02,39.86,madrid;-2.13,40.07,madrid;-3.17,40.63,madrid;-4.11,40.95,madrid;-4.7,40.66,madrid;-6.37,39.48,madrid;-3.93,38.98,madrid;-1.86,38.99,madrid;-6.97,38.88,madrid',
  '-2.45,42.47,bilbao;-3.79,43.46,bilbao;-5.85,43.36,bilbao;-8.4,43.37,bilbao;-8.72,42.24,bilbao;-7.77,43.01,bilbao',
  '-8.43,41.55,porto;-8.43,40.21,porto;-7.91,38.57,lisbon;-7.93,37.02,lisbon;-8.89,38.52,lisbon;-17.15,32.67,lisbon;-25.67,37.74,lisbon;-23.51,14.92,lisbon;-16.25,28.47,seville;-15.42,28.12,seville',
  '-6.95,37.26,seville;-6.29,36.53,seville;-4.42,36.72,seville;-3.6,37.18,seville;-4.77,37.88,seville;-3.79,37.77,seville',
  '-1.13,37.99,valencia;-0.48,38.35,valencia;-0.7,39.99,valencia',
  // Italy
  '12.39,43.11,rome;12.11,42.42,rome;13.18,41.72,rome',
  '13.51,43.62,bologna;10.93,44.65,bologna;10.33,44.8,milan;12.57,44.42,bologna',
  '11.33,43.32,florence;10.4,43.72,florence;10.31,43.55,florence;11.11,42.76,florence',
  '10.99,45.44,venice;11.88,45.41,venice;13.23,46.06,venice;12.2,45.66,venice;12.34,45.44,venice;11.12,46.07,innsbruck;11.35,46.5,innsbruck;10.79,45.16,milan;10.02,45.13,milan;9.16,45.19,milan;9.67,45.7,milan;9.08,45.81,milan',
  '10.22,45.54,milan;9.67,45.7,milan;8.62,45.45,turin;9.16,45.19,milan',
  '7.32,45.74,turin;7.55,44.39,turin;8.62,44.91,turin;8.03,44.38,turin',
  '8.48,44.31,genoa;9.82,44.11,genoa;8.93,44.41,genoa',
  '13.4,42.35,naples;14.21,42.46,naples;16.87,41.12,naples;17.24,40.47,naples;18.17,40.35,naples;15.65,38.11,naples;16.59,38.91,naples;14.77,40.68,naples;14.78,41.13,naples;15.55,41.46,naples',
  '15.09,37.5,palermo;15.55,38.19,palermo;15.29,37.08,palermo;13.58,37.31,palermo;12.51,38.02,palermo',
  '8.56,40.73,cagliari;9.33,40.32,cagliari;8.93,39.9,cagliari',
  // Low Countries / Switzerland / Austria / Hungary / Bohemia
  '6.57,53.22,amsterdam;5.79,53.2,amsterdam;5.12,52.09,amsterdam;6.96,52.22,amsterdam',
  '4.3,52.07,rotterdam;5.48,51.44,rotterdam;3.61,51.49,rotterdam',
  '3.72,51.05,antwerp;3.22,51.21,antwerp;4.4,51.22,antwerp',
  '3.95,50.45,brussels;4.87,50.47,brussels;4.35,50.85,brussels',
  '5.69,50.85,liege;6.13,49.61,liege;5.57,50.63,liege',
  '7.45,46.95,zurich;9.37,47.42,zurich;8.31,47.05,zurich',
  '7.59,46.8,geneva;6.63,46.52,geneva;7.15,46.2,geneva',
  // Round 5 Habsburg rebuild (1836 Austrian Empire, Vic2 state logic as
  // reference for grouping only): Vienna = Lower/Upper Austria; Graz =
  // Styria+Carinthia+Carniola (Ljubljana was zagreb); Trieste = Littoral
  // (Istria/Gorizia/Fiume); Zagreb = Croatia-Slavonia+Dalmatia incl.
  // Kotor (Dalmatian coast was sarajevo/NONE); Budapest = Hungary proper
  // + Backa, incl. Burgenland towns (Sopron/Eisenstadt were vienna) and
  // Medimurje, excl. Srem (zagreb) and the Bekes plain west of Oradea;
  // Pressburg = Slovakia+Ruthenia (Uzhhorod was a gap); Prague =
  // Bohemia+Moravia+Austrian Silesia (Opava/Tesin), Prussian Silesia
  // (Opole/Katowice) to breslau, Congress Poland (Czestochowa) to
  // warsaw; Krakow/Lemberg split on the San (Przemysl/Sanok lemberg,
  // Rzeszow krakow), Kolomyia Galicia not Bukovina.
  '14.29,48.31,vienna;13.05,47.81,innsbruck;15.44,48.2,vienna;16.24,47.81,vienna;15.62,48.2,vienna;14.87,48.23,vienna',
  '14.31,46.62,graz;13.85,46.61,graz;15.65,46.55,graz;14.51,46.05,graz;15.27,46.24,graz;15.44,47.07,graz;14.85,46.55,graz',
  '13.62,45.55,trieste;14.44,45.33,trieste;13.85,44.87,trieste;13.62,45.94,trieste;13.64,45.65,trieste',
  '15.98,45.81,zagreb;16.34,46.3,zagreb;15.55,45.49,zagreb;18.68,45.55,zagreb;19.0,45.35,zagreb;18.01,45.16,zagreb;17.68,45.34,zagreb;16.84,45.9,zagreb;15.23,44.12,zagreb;15.89,43.73,zagreb;16.44,43.51,zagreb;18.09,42.65,zagreb;18.77,42.42,zagreb;19.61,44.98,zagreb',
  '20.15,46.25,budapest;21.63,47.53,budapest;20.78,48.1,budapest;19.83,45.27,budapest;19.67,46.1,budapest;18.23,46.07,budapest;17.64,47.68,budapest;16.59,47.68,budapest;16.52,47.85,budapest;16.62,47.23,budapest;16.85,46.84,budapest;16.99,46.45,budapest;16.43,46.38,budapest;17.91,47.09,budapest;18.41,47.19,budapest;17.78,46.36,budapest;18.71,46.35,budapest;19.69,46.91,budapest;20.18,47.18,budapest;20.37,47.9,budapest;21.09,46.68,budapest;21.72,47.95,budapest;18.74,47.79,budapest;19.13,47.78,budapest;19.04,47.5,budapest;18.13,47.76,budapest',
  '16.61,49.2,prague;17.25,49.59,prague;18.28,49.83,prague;13.38,49.75,prague;14.47,48.97,prague;15.83,50.21,prague;15.06,50.77,prague;14.04,50.66,prague;12.87,50.23,prague;17.9,49.94,prague;18.63,49.75,prague;14.42,50.09,prague',
  '18.09,48.31,pressburg;19.15,48.74,pressburg;18.74,49.22,pressburg;21.26,48.72,pressburg;21.24,48.99,pressburg;22.3,48.62,pressburg;22.72,48.44,pressburg;17.59,48.38,pressburg;18.16,47.99,pressburg;19.67,48.33,pressburg;20.57,48.66,pressburg;21.92,48.76,pressburg;22.5,48.2,pressburg',
  '20.99,50.01,krakow;22.0,50.04,krakow;19.94,50.06,krakow;20.69,49.62,krakow;21.42,49.95,krakow',
  '22.77,49.78,lemberg;24.71,48.92,lemberg;25.59,49.55,lemberg;23.55,49.35,lemberg;22.21,49.56,lemberg;25.04,48.53,lemberg;24.03,49.84,lemberg;23.85,49.26,lemberg',
  '17.92,50.67,breslau;19.02,50.26,breslau;18.67,50.29,breslau;16.16,51.21,breslau;15.73,50.9,breslau;19.12,50.81,warsaw',
  // Germany
  '8.8,53.08,hanover;9.92,51.54,hanover;10.53,52.27,hanover;8.05,52.28,hanover;9.73,52.37,hanover',
  '10.69,53.87,hamburg;11.42,53.63,hamburg;9.98,53.55,hamburg',
  '12.1,54.09,berlin;14.55,53.43,berlin;14.55,52.35,berlin;14.33,51.76,berlin;11.63,52.13,berlin;13.06,52.4,berlin',
  '14.99,51.15,dresden;12.92,50.83,dresden;13.74,51.05,dresden',
  '11.97,51.48,leipzig;11.03,50.98,leipzig;12.37,51.34,leipzig',
  '7.63,51.96,essen;7.47,51.51,essen;6.96,51.45,essen',
  '6.77,51.23,cologne;7.1,50.74,cologne;7.59,50.36,cologne;6.64,49.76,cologne;6.99,49.24,cologne;8.27,50.0,cologne;7.0,51.26,cologne',
  '8.68,50.11,stuttgart;7.77,49.44,stuttgart;8.47,49.49,stuttgart;8.69,49.41,stuttgart;8.4,49.01,stuttgart;7.85,47.99,stuttgart;9.99,48.4,stuttgart',
  '10.9,48.37,munich;12.1,49.02,munich;13.43,48.57,munich;11.58,48.14,munich',
  '9.93,49.79,nuremberg;10.9,49.9,nuremberg;11.58,49.94,nuremberg',
  '18.6,53.01,posen;18.01,53.12,posen;18.09,51.76,posen;16.93,52.41,posen',
  '19.4,54.15,danzig;18.65,54.35,danzig',
  '20.49,53.78,koenigsberg;21.14,55.71,koenigsberg;20.51,54.71,koenigsberg',
  '9.5,51.31,hanover;10.1,53.7,kiel;9.43,54.79,kiel;9.56,54.51,kiel;10.21,56.16,kiel;9.92,57.05,kiel;8.45,55.47,kiel;10.39,55.4,copenhagen;12.57,55.68,copenhagen;-21.94,64.15,copenhagen;-18.09,65.68,copenhagen;-14.4,65.27,copenhagen;-22.44,63.99,copenhagen',
  // Scandinavia & Finland
  '17.64,59.86,stockholm;16.19,58.59,stockholm;15.62,58.41,stockholm;15.21,59.27,stockholm;16.54,59.61,stockholm;17.14,60.67,stockholm;17.31,62.39,stockholm;20.26,63.83,stockholm;22.16,65.58,stockholm;20.22,67.86,stockholm;16.36,56.66,malmo;15.59,56.16,malmo;14.16,57.78,gothenburg;12.86,56.67,gothenburg;12.29,58.28,gothenburg;13.5,59.38,stockholm',
  '18.96,69.65,bergen;14.4,67.28,bergen;6.15,62.47,bergen;5.73,58.97,bergen;10.4,63.43,christiania;7.99,58.15,christiania;10.2,59.74,christiania;11.07,60.79,christiania;10.47,61.12,christiania',
  '22.27,60.45,helsinki;23.76,61.5,helsinki;21.62,63.1,helsinki;25.47,65.01,helsinki;25.73,66.5,helsinki;27.68,62.89,helsinki;25.75,62.24,helsinki;25.66,60.98,helsinki;28.75,60.71,helsinki;30.69,61.7,st_petersburg;34.35,61.78,st_petersburg;33.08,68.97,st_petersburg;40.54,64.54,st_petersburg',
  // Poland / Ukraine / Belarus / Baltic / Russia (European part)
  '23.15,53.13,vilnius;22.57,51.25,warsaw;21.15,51.4,warsaw;19.46,51.76,warsaw;19.12,50.81,warsaw;20.63,50.87,warsaw',
  '23.83,53.68,vilnius;23.96,54.9,vilnius;26.52,55.87,vilnius;25.28,54.69,vilnius',
  '21.01,56.51,riga;23.71,56.65,riga;24.1,56.95,riga',
  '25.32,50.75,kiev;26.25,50.62,kiev;28.68,50.25,kiev;28.47,49.23,kiev;26.99,49.42,kiev;26.58,48.68,kiev;27.8,48.45,kiev;30.22,48.75,kiev;32.06,49.44,kiev;31.29,51.5,kiev;33.42,49.07,kiev',
  '34.55,49.59,kharkov;34.8,50.91,kharkov;36.19,51.73,kharkov;39.72,47.24,dnipro;38.93,47.24,dnipro',
  '32.62,46.64,odessa;31.99,46.97,odessa;34.1,44.95,odessa;33.52,44.62,odessa;36.47,45.36,odessa;34.17,44.5,odessa;29.62,47.94,odessa;28.6,48.3,kiev;29.9,47.3,odessa;30.2,46.6,odessa',
  '35.18,47.84,dnipro;33.39,47.91,dnipro;37.55,47.1,dnipro;38.98,45.04,dnipro',
  '31.01,52.43,minsk;30.2,55.19,minsk;30.34,53.9,minsk;27.56,53.9,minsk',
  '28.33,57.82,st_petersburg;31.27,58.52,st_petersburg;30.31,59.94,st_petersburg',
  '35.91,56.86,moscow;39.87,57.63,moscow;40.93,57.77,moscow;40.41,56.13,moscow;39.89,59.22,moscow;44.0,56.33,kazan',
  '36.07,52.97,tula;39.2,51.67,tula;41.45,52.72,tula;39.74,54.63,moscow',
  '46.03,51.53,kazan;50.15,53.19,kazan;55.97,54.74,kazan;55.1,51.77,kazan;45.0,53.2,kazan;50.84,61.67,kazan',
  '56.32,58.01,yekaterinburg;61.43,55.16,yekaterinburg;65.53,57.15,yekaterinburg',
].join(';').replace('14.51,46.05,ljubljana_placeholder;', '');
const GHOST_SEEDS_WORLD = [
  // North America
  '-79.99,40.44,philadelphia;-81.69,41.5,detroit;-84.51,39.1,detroit;-83,39.96,detroit;-86.16,39.77,chicago;-85.76,38.25,nashville;-90.05,35.15,jackson;-86.8,33.52,montgomery;-81.09,32.08,charleston;-81.66,30.33,florida;-82.46,27.95,florida;-80.19,25.76,florida;-81.38,28.54,florida;-88.04,30.69,montgomery;-91.15,30.45,new_orleans;-93.75,32.53,little_rock;-94.4,35.39,little_rock;-95.99,36.15,kansas_city;-97.52,35.47,kansas_city;-97.34,37.69,kansas_city;-95.68,39.05,kansas_city;-96.68,40.81,omaha;-93.61,41.59,omaha;-90.58,41.52,chicago;-89.65,39.78,st_louis;-89.59,40.69,chicago;-87.91,43.04,chicago;-89.4,43.07,chicago;-88.02,44.52,chicago;-92.1,46.79,minneapolis;-96.79,46.88,minneapolis;-96.73,43.55,omaha;-100.78,46.81,minneapolis;-103.23,44.08,denver;-104.82,41.14,denver;-106.32,42.85,denver;-108.5,45.78,denver;-111.28,47.5,denver;-112.04,46.59,denver;-113.99,46.87,seattle;-116.2,43.62,denver;-112.03,43.49,salt_lake;-119.81,39.53,san_francisco;-115.14,36.17,los_angeles;-119.79,36.74,san_francisco;-121.49,38.58,san_francisco;-121.89,37.34,san_francisco;-117.16,32.72,los_angeles;-119.7,34.42,los_angeles;-119.02,35.37,los_angeles;-110.97,32.22,phoenix;-111.65,35.2,phoenix;-106.65,35.08,santa_fe;-106.49,31.76,santa_fe;-102.08,32,austin;-101.88,33.58,dallas;-101.83,35.2,dallas;-97.15,31.55,austin;-98.49,29.42,austin;-97.4,27.8,houston;-97.5,25.93,houston;-99.51,27.51,austin;-95.3,32.35,dallas;-94.04,33.43,dallas;-97.33,32.76,dallas;-94.8,29.3,houston;-94.13,30.08,houston;-92.45,31.31,new_orleans;-92.02,30.22,new_orleans;-93.22,30.23,new_orleans;-89.29,31.33,jackson;-88.7,34.26,jackson;-86.59,34.73,nashville;-83.92,35.96,nashville;-85.31,35.05,atlanta;-82.55,35.6,atlanta;-80.84,35.23,charleston;-78.64,35.78,richmond;-79.79,36.07,richmond;-76.29,36.85,richmond;-79.94,37.27,richmond;-81.63,38.35,richmond;-82.45,38.42,richmond;-84.5,38.04,nashville;-87.57,37.97,nashville;-85.14,41.08,detroit;-85.67,42.96,detroit;-84.56,42.73,detroit;-83.54,41.65,detroit;-81.52,41.08,detroit;-84.19,39.76,detroit;-80.09,42.13,philadelphia;-78.88,42.89,new_york;-77.61,43.16,new_york;-76.15,43.05,new_york;-73.76,42.65,new_york;-75.91,42.1,new_york;-75.66,41.41,philadelphia;-76.88,40.27,philadelphia;-75.49,40.6,philadelphia;-74.76,40.22,philadelphia;-74.17,40.74,new_york;-72.93,41.31,new_york;-72.67,41.76,boston;-71.41,41.82,boston;-71.8,42.26,boston;-72.59,42.1,boston;-70.26,43.66,boston;-68.77,44.8,boston;-73.21,44.48,boston;-71.54,43.21,boston;-69.78,44.31,boston;-72.58,44.26,boston;-75.55,39.74,philadelphia;-76.61,39.29,washington',
  '-75.7,45.42,toronto;-76.49,44.23,toronto;-79.87,43.26,toronto;-81.25,43,toronto;-83.04,42.31,toronto;-81.01,46.49,toronto;-89.25,48.4,toronto;-84.35,46.52,toronto;-79.46,46.31,toronto;-71.89,45.4,montreal;-72.54,46.34,montreal;-71.07,48.43,quebec;-68.53,48.45,quebec;-66.64,45.96,halifax;-66.06,45.27,halifax;-64.78,46.09,halifax;-63.13,46.24,halifax;-60.18,46.14,halifax;-52.71,47.56,halifax;-57.95,48.95,halifax;-99.95,49.85,winnipeg;-97.86,55.74,winnipeg;-94.17,58.77,winnipeg;-106.67,52.13,regina;-105.75,53.2,regina;-105.53,50.39,regina;-107.8,50.29,regina;-114.07,51.05,edmonton;-113.81,52.27,edmonton;-112.84,49.69,edmonton;-110.68,50.04,regina;-118.79,55.17,edmonton;-111.38,56.73,edmonton;-119.5,49.89,vancouver;-120.33,50.67,vancouver;-123.37,48.43,vancouver;-123.94,49.17,vancouver;-130.32,54.32,prince_george;-135.05,60.72,prince_george;-139.43,64.06,prince_george',
  '-147.72,64.84,anchorage;-134.42,58.3,anchorage;-152.4,57.79,anchorage;-156.79,71.29,anchorage;-166.54,53.89,anchorage;-162.72,55.2,anchorage;-156.66,58.69,anchorage;-161.76,60.79,anchorage;-165.41,64.5,anchorage;-162.6,66.9,anchorage;-123.09,44.05,portland;-121.31,44.06,portland;-122.87,42.33,portland;-117.43,47.66,seattle;-122.44,47.25,seattle;-122.66,45.63,portland;-122.48,48.75,seattle;-120.51,46.6,seattle;-117.33,46.06,portland',
  // Mexico / Central America / Caribbean
  '-98.21,19.04,mexico_city;-99.66,19.29,mexico_city;-99.23,18.92,mexico_city;-98.74,20.12,mexico_city;-100.39,20.59,mexico_city;-101.68,21.12,guadalajara;-102.29,21.88,guadalajara;-102.58,22.77,guadalajara;-100.98,22.16,monterrey;-101.19,19.71,guadalajara;-103.72,19.24,guadalajara;-104.89,21.51,guadalajara;-106.42,23.25,guadalajara;-107.39,24.81,hermosillo;-109,25.79,hermosillo;-109.93,27.48,hermosillo;-110.95,31.31,hermosillo;-115.24,32.63,hermosillo;-117.04,32.51,hermosillo;-110.31,24.14,hermosillo;-106.07,28.63,monterrey;-106.46,31.74,monterrey;-103.44,25.54,monterrey;-104.67,24.03,monterrey;-101,25.43,monterrey;-97.85,22.22,veracruz;-99.14,23.74,monterrey;-98.28,26.08,monterrey;-97.5,25.87,monterrey;-99.51,27.48,monterrey;-96.91,19.54,veracruz;-96.93,18.88,veracruz;-96.72,17.07,mexico_city;-99.9,16.86,mexico_city;-99.5,17.55,mexico_city;-93.12,16.75,veracruz;-92.92,17.99,veracruz;-90.53,19.85,merida;-88.3,18.5,merida;-86.85,21.16,merida;-88.2,20.69,merida',
  '-89.22,13.69,guatemala;-87.21,14.08,guatemala;-86.24,12.11,guatemala;-84.09,9.93,guatemala;-88.3,17.5,guatemala;-91.52,14.83,guatemala;-90.37,15.47,guatemala;-89.89,16.93,guatemala;-88.6,15.73,guatemala;-86.88,12.44,guatemala;-85.96,11.93,guatemala;-82.43,8.43,panama;-79.9,9.35,panama;-75.83,20.02,havana;-77.92,21.38,havana;-79.97,22.41,havana;-76.26,20.89,havana;-80.45,22.15,havana;-83.7,22.42,havana;-81.58,23.05,havana;-69.93,18.49,port_au_prince;-70.7,19.45,port_au_prince;-70.69,19.79,port_au_prince;-66.61,18.01,san_juan;-67.15,18.2,san_juan;-66.72,18.47,san_juan',
  // South America
  '-75.57,6.25,bogota;-76.52,3.42,bogota;-74.85,10.96,bogota;-75.51,10.39,bogota;-73.12,7.12,bogota;-72.5,7.89,bogota;-75.69,4.81,bogota;-75.52,5.07,bogota;-75.23,4.44,bogota;-75.28,2.93,bogota;-73.63,4.14,bogota;-77.28,1.21,bogota;-76.61,2.44,bogota;-74.21,11.24,bogota;-73.25,10.46,bogota;-75.88,8.75,bogota;-72.91,11.54,bogota;-76.66,5.69,bogota;-72.64,2.57,bogota;-70.76,7.09,bogota;-72.4,5.34,bogota;-73.37,5.54,bogota',
  '-71.65,10.65,caracas;-68.01,10.16,caracas;-69.35,10.07,caracas;-67.6,10.25,caracas;-62.72,8.3,caracas;-64.69,10.14,caracas;-63.18,9.75,caracas;-64.18,10.45,caracas;-72.23,7.77,caracas;-71.14,8.59,caracas;-70.21,8.62,caracas;-69.67,11.4,caracas;-70.2,11.7,caracas;-63.55,8.12,caracas;-67.57,5.66,caracas;-62.05,9.06,caracas',
  '-79.9,-2.19,quito;-79,-2.9,quito;-78.62,-1.25,quito;-78.65,-1.67,quito;-79.2,-3.99,quito;-79.96,-3.26,quito;-80.45,-1.05,quito;-79.65,0.98,quito;-78.12,0.35,quito;-77.72,0.81,quito;-76.88,0.09,quito;-76.99,-0.46,quito;-77.99,-1.49,quito;-78.12,-2.31,quito;-78.96,-4.07,quito',
  '-71.97,-13.53,lima;-79.03,-8.11,lima;-79.84,-6.77,lima;-80.63,-5.19,lima;-73.25,-3.75,lima;-74.55,-8.38,lima;-75.21,-12.07,lima;-74.22,-13.16,lima;-78.51,-7.16,lima;-77.53,-9.53,lima;-78.59,-9.08,lima;-75.73,-14.07,lima;-70.25,-18.01,arequipa;-70.02,-15.84,arequipa;-70.13,-15.49,arequipa;-70.93,-17.19,arequipa;-69.19,-12.59,lima;-80.45,-3.57,lima;-76.97,-6.03,lima;-76.37,-6.49,lima;-76.24,-9.93,lima;-76.26,-10.68,lima;-72.88,-13.64,arequipa',
  '-63.18,-17.78,la_paz;-66.16,-17.39,la_paz;-65.26,-19.02,potosi;-67.11,-17.97,la_paz;-64.73,-21.53,potosi;-64.9,-14.83,la_paz;-68.77,-11.03,la_paz;-66.06,-11,la_paz;-66.83,-20.46,potosi;-65.6,-22.09,potosi',
  '-54.62,-25.51,asuncion;-55.87,-27.33,asuncion;-57.43,-23.4,asuncion;-56.44,-25.75,asuncion;-55.73,-22.55,asuncion;-60.03,-22.35,asuncion;-60.61,-22.03,asuncion',
  '-57.97,-31.38,montevideo;-58.08,-32.32,montevideo;-55.55,-30.9,montevideo;-54.96,-34.91,montevideo;-54.17,-32.37,montevideo;-55.98,-31.71,montevideo;-57.84,-34.47,montevideo;-58.03,-33.25,montevideo;-55.24,-34.37,montevideo;-54.33,-34.48,montevideo;-54.38,-33.23,montevideo;-56.47,-30.4,montevideo;-56.52,-33.38,montevideo',
  '-60.64,-32.95,buenos_aires;-68.85,-32.89,cordoba;-57.95,-34.92,buenos_aires;-57.54,-38,buenos_aires;-62.27,-38.72,buenos_aires;-60.7,-31.63,buenos_aires;-60.53,-31.73,buenos_aires;-58.83,-27.47,buenos_aires;-58.99,-27.45,buenos_aires;-55.9,-27.37,buenos_aires;-58.18,-26.18,buenos_aires;-65.41,-24.78,cordoba;-65.3,-24.19,cordoba;-65.22,-26.83,cordoba;-64.26,-27.78,cordoba;-65.78,-28.47,cordoba;-66.86,-29.41,cordoba;-68.54,-31.54,cordoba;-66.34,-33.3,cordoba;-64.29,-36.62,buenos_aires;-68.06,-38.95,buenos_aires;-71.31,-41.13,buenos_aires;-71.32,-42.91,buenos_aires;-67.5,-45.86,buenos_aires;-65.03,-42.77,buenos_aires;-65.31,-43.25,buenos_aires;-69.22,-51.62,buenos_aires;-68.3,-54.8,buenos_aires;-72.26,-50.34,buenos_aires;-62.99,-40.81,buenos_aires;-65.1,-43.3,buenos_aires;-68.33,-34.62,cordoba',
  '-70.15,-20.21,antofagasta;-70.31,-18.48,arequipa;-68.93,-22.46,antofagasta;-70.33,-27.37,santiago;-71.25,-29.9,valparaiso;-71.34,-29.95,valparaiso;-70.74,-34.17,santiago;-71.67,-35.43,santiago;-72.1,-36.61,santiago;-73.05,-36.83,santiago;-72.35,-37.47,santiago;-72.59,-38.74,santiago;-73.25,-39.81,santiago;-73.13,-40.57,santiago;-72.94,-41.47,santiago;-73.77,-42.48,santiago;-72.07,-45.57,santiago;-70.92,-53.16,santiago;-72.51,-51.73,santiago',
  '-43.94,-19.92,rio;-47.93,-15.79,sao_paulo;-49.25,-16.69,sao_paulo;-49.27,-25.43,sao_paulo;-51.23,-30.03,sao_paulo;-48.55,-27.6,sao_paulo;-40.31,-20.32,rio;-47.06,-22.91,sao_paulo;-46.33,-23.96,sao_paulo;-47.81,-21.17,sao_paulo;-48.28,-18.91,sao_paulo;-43.35,-21.76,rio;-41.32,-21.75,rio;-43.1,-22.88,rio;-38.54,-3.73,recife;-35.21,-5.79,recife;-34.86,-7.12,recife;-35.74,-9.67,recife;-37.07,-10.95,salvador;-42.8,-5.09,salvador;-44.3,-2.55,belem;-51.07,0.03,belem;-60.67,2.82,manaus;-63.9,-8.76,manaus;-67.81,-9.97,manaus;-56.1,-15.6,sao_paulo;-54.65,-20.47,sao_paulo;-48.33,-10.18,salvador;-54.71,-2.44,belem;-49.12,-5.37,belem;-47.49,-5.53,belem;-48.2,-7.19,belem;-44.99,-12.15,salvador;-40.5,-9.39,salvador;-38.97,-12.27,salvador;-39.05,-14.79,salvador;-40.84,-14.86,salvador;-43.86,-16.73,rio;-41.95,-18.85,rio;-44.88,-20.14,rio;-51.16,-23.31,sao_paulo;-51.94,-23.42,sao_paulo;-50.16,-25.09,sao_paulo;-48.85,-26.3,sao_paulo;-49.07,-26.92,sao_paulo;-51.18,-29.17,sao_paulo;-52.34,-31.77,sao_paulo;-53.81,-29.68,sao_paulo;-52.41,-28.26,sao_paulo;-57.09,-29.76,sao_paulo;-54.59,-25.55,sao_paulo;-54.81,-22.22,sao_paulo;-54.64,-16.47,sao_paulo;-55.5,-11.86,manaus;-56.09,-9.87,manaus;-60.15,-12.74,manaus;-61.95,-10.88,manaus;-72.67,-7.63,manaus;-69.94,-4.23,manaus;-64.71,-3.35,manaus;-56.74,-2.63,manaus;-58.44,-3.14,manaus;-67.09,-0.13,manaus',
].join(';');
const GHOST_SEEDS_ASIA_AFRICA = [
  // Siberia / Central Asia / Mongolia
  '129.73,62.03,irkutsk;150.8,59.56,irkutsk;177.51,64.73,irkutsk;158.65,53.02,irkutsk;143.25,59.37,irkutsk;113.5,52.03,irkutsk;107.61,51.83,irkutsk;106.45,50.35,irkutsk;127.54,50.25,vladivostok;135.07,48.48,vladivostok;140.73,53.15,vladivostok;124.72,55.15,irkutsk;124.72,56.66,irkutsk;113,62.54,irkutsk;114.92,60.72,irkutsk;101.63,56.13,irkutsk;102.72,58,irkutsk;98.02,55.94,krasnoyarsk;95.71,56.2,krasnoyarsk;90.5,56.27,krasnoyarsk;91.72,53.7,krasnoyarsk;91.43,53.72,krasnoyarsk;94.45,51.72,krasnoyarsk;88.2,69.35,krasnoyarsk;86.18,69.4,krasnoyarsk;86.58,67.47,krasnoyarsk;87.97,65.79,krasnoyarsk;92.17,58.45,krasnoyarsk;92.48,58.23,krasnoyarsk;102.28,60.34,krasnoyarsk;100.22,64.28,krasnoyarsk;102.47,71.98,krasnoyarsk;128.87,71.63,irkutsk;123.4,66.77,irkutsk;133.39,67.55,irkutsk;142.79,63.46,irkutsk;143.25,64.57,irkutsk;153.72,67.45,irkutsk;150.9,65.73,irkutsk;161.3,68.75,irkutsk;170.31,69.78,irkutsk;166.44,68.05,irkutsk;186.77,64.42,irkutsk;180.88,66.32,irkutsk;52.32,71.54,st_petersburg;53,67.6,st_petersburg',
  '73.42,61.25,omsk;76.55,60.94,omsk;69.02,61,omsk;66.61,66.53,yekaterinburg;72.53,65.53,omsk;76.68,66.08,omsk;68.25,58.2,omsk;69.49,56.11,omsk;74.37,56.9,omsk;78.35,55.35,novosibirsk;84.97,56.5,novosibirsk;86.09,55.35,novosibirsk;87.11,53.76,novosibirsk;83.78,53.35,novosibirsk;85.18,52.52,novosibirsk;81.2,51.5,novosibirsk;85.96,51.96,novosibirsk;56.82,59.42,yekaterinburg;59.97,57.91,yekaterinburg;60.58,59.6,yekaterinburg;65.53,57.15,yekaterinburg;65.34,55.45,omsk;58.98,53.41,yekaterinburg;55.95,53.63,kazan;58.56,51.23,kazan;49.35,53.51,kazan;44.51,48.71,kazan;48.04,46.35,kazan;44.27,46.31,tbilisi;39.72,43.58,tbilisi;37.77,44.72,dnipro;40.1,44.61,tbilisi;42.06,44.22,tbilisi;48.28,42.06,tbilisi',
  '76.95,43.24,urumqi;69.59,42.34,kabul;69.24,41.31,kabul;58.38,37.96,tehran;61.83,37.66,herat;64.43,39.77,kabul;66.97,39.65,kabul;68.79,38.56,kabul;74.59,42.87,urumqi;72.8,40.53,kabul;69.62,40.28,kabul;59.61,42.46,herat;60.63,41.55,herat;57.17,50.28,kazan;51.92,47.12,kazan;51.37,51.23,kazan;51.15,43.65,tehran;65.51,44.85,kabul;73.09,49.8,omsk;76.95,52.29,omsk;80.25,50.41,novosibirsk;82.61,49.95,novosibirsk;63.63,53.21,omsk;69.15,54.87,omsk;69.38,53.28,omsk;71.43,51.17,omsk;67.71,47.8,omsk;106.92,47.92,beijing;91.64,48,urumqi;92.07,49.98,urumqi;100.16,49.63,beijing;114.53,48.07,shenyang;104.43,43.57,beijing;96.25,46.37,urumqi;100.72,46.19,beijing;96.84,47.74,urumqi',
  // China / Korea / Japan
  '126.53,45.8,shenyang;125.32,43.89,shenyang;121.61,38.91,shenyang;117.12,36.65,beijing;120.38,36.07,tianjin;114.51,38.04,beijing;112.55,37.87,beijing;111.75,40.84,beijing;109.84,40.66,beijing;106.23,38.49,lanzhou;101.78,36.62,lanzhou;75.99,39.47,urumqi;80.26,41.17,urumqi;86.15,41.73,urumqi;89.19,42.95,urumqi;93.51,42.82,dunhuang;98.29,39.77,dunhuang;94.9,36.41,lhasa;92.05,31.48,lhasa;88.88,29.27,lhasa;94.36,29.65,lhasa;97.17,31.14,lhasa;106.55,29.56,chengdu;106.63,26.65,kunming;108.37,22.82,guangzhou;110.32,20.03,guangzhou;109.51,18.25,guangzhou;100.27,25.61,kunming;100.23,26.88,kunming;100.8,22,kunming;112.94,28.23,wuhan;115.86,28.68,wuhan;117.28,31.86,nanjing;113.63,34.75,xian;112.45,34.62,xian;114.31,34.8,xian;120.58,31.3,shanghai;120.21,30.25,shanghai;121.55,29.87,shanghai;120.7,28,fuzhou;118.09,24.48,fuzhou;118.68,24.87,fuzhou;116.71,23.35,guangzhou;114.06,22.55,guangzhou;113.12,23.02,guangzhou;113.58,22.27,guangzhou;110.36,21.27,guangzhou;109.12,21.48,guangzhou;110.29,25.27,guangzhou;109.43,24.33,guangzhou;114.93,25.83,guangzhou;117.2,34.2,nanjing;121.45,37.46,tianjin;122.12,37.51,tianjin;118.18,39.63,tianjin;119.6,39.94,tianjin;117.96,40.95,beijing;114.89,40.82,beijing;113.3,40.08,beijing;121.13,41.13,shenyang;122.99,41.11,shenyang;123.96,41.88,shenyang;126.55,43.84,shenyang;129.51,42.89,shenyang;129.63,44.55,shenyang;130.32,46.8,shenyang;123.92,47.35,shenyang;125.1,46.59,shenyang;127.53,50.25,shenyang;119.77,49.21,shenyang;116.09,43.94,beijing;122.07,46.08,shenyang;122.24,43.65,shenyang;118.89,42.26,beijing;113.55,22.2,guangzhou',
  '125.75,39.03,seoul;127.54,39.92,seoul;129.78,41.8,seoul;124.4,40.1,seoul;127.44,39.15,seoul;129.08,35.18,seoul;128.6,35.87,seoul;126.85,35.16,seoul;127.38,36.35,seoul;128.73,37.88,seoul;126.71,37.46,seoul',
  '140.87,38.27,tokyo;139.06,37.92,tokyo;136.65,36.56,kyoto;132.46,34.39,osaka;130.42,33.59,osaka;130.56,31.59,osaka;132.77,33.84,osaka;133.55,33.56,osaka;129.87,32.75,osaka;130.71,32.79,osaka;131.61,33.24,osaka;131.42,31.91,osaka;141.35,43.06,sapporo;140.74,41.82,sapporo;142.36,44.02,sapporo;143.2,42.92,sapporo;144.38,43.98,sapporo;140.87,40.82,tokyo;141.15,39.7,tokyo;140.1,39.72,tokyo;139.64,35.44,tokyo;140.39,35.61,tokyo;139.38,36.39,tokyo;140.87,36.34,tokyo;138.25,36.65,tokyo;137.21,36.7,kyoto;136.22,36.06,kyoto;135.77,35.01,kyoto;135.5,34.69,osaka;135.2,34.68,osaka;134.69,34.69,osaka;133.92,34.66,osaka;132.45,34.24,osaka;131.47,34.19,osaka;130.74,32.8,osaka;130.3,33.25,osaka',
  // South / Southeast Asia
  '75.79,26.91,delhi;72.57,23.03,bombay;73.86,18.52,bombay;79.09,21.15,bombay;75.86,22.72,bombay;77.41,23.26,delhi;72.83,21.17,bombay;76.27,9.93,madras;76.94,8.52,madras;76.96,11.02,madras;78.12,9.93,madras;83.22,17.69,madras;80.65,16.51,hyderabad;85.82,20.27,calcutta;91.74,26.14,calcutta;91.88,25.58,dhaka;93.94,24.82,dhaka;91.29,23.83,dhaka;92.72,23.73,dhaka;94.11,25.67,dhaka;93.62,27.1,calcutta;88.61,27.33,calcutta;79.86,6.93,madras;74.8,34.08,lahore;77.58,34.15,delhi;73.14,33.72,lahore;71.58,34.01,lahore;66.99,30.18,karachi;71.52,30.2,lahore;73.14,31.45,lahore;74.31,35.92,lahore;73.47,34.37,lahore;72.83,33.6,lahore;67.01,24.86,karachi;68.37,25.38,karachi;69.34,27.71,karachi;70.9,27.56,karachi;71.68,28.42,lahore;72.68,32.08,lahore;73.75,30.16,lahore;74.34,31.55,lahore',
  '96.17,21.98,rangoon;97.63,16.49,rangoon;94.73,16.78,rangoon;97.04,20.78,rangoon;97.4,25.38,rangoon;92.9,20.15,rangoon;97.75,22.97,rangoon;95.96,16.89,rangoon;94.22,17.61,rangoon;98.2,16.89,rangoon;96.15,19.76,rangoon;94.92,21.14,rangoon;95.22,22.11,rangoon;98.98,18.79,bangkok;102.83,16.43,bangkok;102.1,14.98,bangkok;102.79,17.41,bangkok;99.33,9.14,bangkok;100.47,7.01,bangkok;98.39,7.88,bangkok;101.26,12.68,bangkok;100.88,13.36,bangkok;99.53,13.53,bangkok;100.62,14.35,bangkok;102.63,17.97,bangkok;102.14,19.89,bangkok;104.75,16.55,bangkok;105.8,15.12,bangkok;104.92,11.54,saigon;103.86,13.36,bangkok;103.2,13.1,bangkok;108.22,16.05,saigon;107.59,16.46,saigon;105.68,18.68,hanoi;106.68,20.86,hanoi;105.78,10.03,saigon;109.2,12.24,saigon;109.25,13.77,saigon;108.44,11.94,saigon;106.65,10.96,saigon;105.85,21.59,hanoi;107.08,21.54,hanoi;103.97,22.49,hanoi;104.75,21.31,hanoi;106.32,20.45,hanoi',
  '100.33,5.41,kuala_lumpur;101.09,4.6,kuala_lumpur;102.25,2.19,kuala_lumpur;103.74,1.49,singapore;103.33,3.81,kuala_lumpur;103.14,5.33,kuala_lumpur;102.24,6.12,kuala_lumpur;100.37,6.12,kuala_lumpur;106.85,-6.21,batavia;107.61,-6.91,batavia;110.42,-6.97,batavia;110.37,-7.8,surabaya;112.75,-7.25,surabaya;112.63,-7.98,surabaya;111.52,-7.63,surabaya;109.24,-7.42,batavia;108.55,-6.71,batavia;106.8,-6.6,batavia;114.43,-8.22,surabaya;115.22,-8.65,surabaya',
  '123.9,10.32,manila;125.61,7.07,manila;122.56,10.72,manila;124.64,8.48,manila;122.08,6.92,manila;120.6,16.4,manila;123.73,13.14,manila;125,11.24,manila;118.74,9.74,manila;121.05,14.68,manila;120.98,14.6,manila;121.77,17.61,manila;120.59,15.03,manila;122.95,10.68,manila;124.24,9.85,manila;125.54,8.95,manila;126.2,7.3,manila',
  // Persia / Afghanistan / Arabia
  '59.57,36.3,tehran;46.29,38.08,tehran;52.53,29.59,isfahan;48.67,31.32,isfahan;50.88,34.64,tehran;57.07,30.29,isfahan;54.36,31.9,isfahan;49.58,37.28,tehran;48.3,38.25,tehran;45.07,37.55,tehran;46.99,35.31,tehran;47.07,34.31,tehran;56.27,27.18,isfahan;60.86,29.5,isfahan;59.22,32.87,isfahan;54.44,36.84,tehran;53.06,36.56,tehran;50,36.27,tehran;48.51,36.68,tehran;48.52,34.8,tehran;49.7,34.09,tehran;46.42,33.64,tehran;48.35,33.49,isfahan;50.84,28.92,isfahan',
  '67.11,36.71,kabul;68.87,36.73,kabul;70.45,34.43,kabul;68.42,33.55,kabul;67.83,34.82,kabul;70.58,37.12,kabul;68.71,35.95,kabul;62.12,32.37,herat;64.37,31.58,kandahar;65.87,32.63,kandahar;66.91,32.11,kandahar;69.23,33.6,kabul;69.92,33.34,kabul',
  '47.78,30.51,baghdad;44.31,31.99,baghdad;44.02,32.62,baghdad;46.26,31.05,baghdad;47.15,31.84,baghdad;45.82,32.51,baghdad;44.43,32.48,baghdad;43.3,33.42,baghdad;43.68,34.61,baghdad;42.99,36.86,baghdad;36.72,34.73,damascus;35.78,35.53,aleppo;35.89,34.89,damascus;36.76,35.13,aleppo;36.63,35.93,aleppo;39.02,35.95,aleppo;40.14,35.34,aleppo;40.75,36.5,aleppo;36.1,32.62,damascus;36.57,32.71,damascus;35.5,33.89,damascus;35.85,34.44,damascus;35.37,33.56,damascus;35.2,33.27,jerusalem;36.22,34.01,damascus;34.78,32.08,jerusalem;34.99,32.79,jerusalem;34.45,31.5,jerusalem;35.1,31.53,jerusalem;34.79,31.25,jerusalem;35.93,31.95,jerusalem;35.85,32.56,jerusalem;35.01,29.53,jerusalem;36.21,32.34,damascus;35.7,31.18,jerusalem;35.73,30.19,jerusalem',
  '39.17,21.49,mecca;39.61,24.47,mecca;50.1,26.43,mecca;36.57,28.38,mecca;42.5,18.22,mecca;42.55,16.89,mecca;44.13,17.49,mecca;40.42,21.27,mecca;44.21,15.35,mecca;45.03,12.79,mecca;44.02,13.58,mecca;42.95,14.8,mecca;49.13,14.54,mecca;48.79,15.93,mecca;58.41,23.59,mecca;54.09,17.02,mecca;57.53,22.93,mecca;56.71,24.35,mecca;59.53,22.57,mecca;56.25,26.18,mecca;55.27,25.2,mecca;54.37,24.45,mecca;51.53,25.29,mecca;50.59,26.23,mecca;47.98,29.38,baghdad',
  // Africa
  '32.64,25.69,aswan;30.75,28.11,cairo;31.18,27.18,cairo;31.69,26.56,aswan;32.72,26.16,aswan;31.1,29.07,cairo;30.84,29.31,cairo;31.5,30.59,tanta;31.38,31.04,tanta;31.81,31.42,tanta;32.3,31.27,suez;32.27,30.6,suez;33.8,31.13,suez;33.81,27.26,aswan;27.24,31.35,alexandria;30.55,25.44,aswan;29,25.5,aswan;25.52,29.2,alexandria;37.22,19.62,khartoum;36.4,15.45,khartoum;33.52,14.4,khartoum;30.22,13.18,khartoum;24.88,12.05,khartoum;25.35,13.62,khartoum;22.45,13.45,khartoum;33.98,17.7,khartoum;30.48,19.17,khartoum;31.3,21.8,aswan;29.72,11.01,khartoum;34.35,11.78,khartoum;32.67,13.16,khartoum;27.99,7.7,juba;31.66,9.53,juba;29.8,9.23,juba;31.56,6.2,juba;28.4,4.57,juba;32.58,4.41,juba;29.68,6.8,juba;27.4,8.77,juba',
  '39.48,13.49,gondar;37.39,11.59,gondar;39.63,11.13,gondar;36.83,7.67,addis_ababa;38.48,7.05,addis_ababa;41.87,9.6,harar;42.8,9.35,harar;34.54,10.07,gondar;34.59,8.25,addis_ababa;41.01,11.79,gondar;37.55,6.03,addis_ababa;36.55,9.09,addis_ababa;39.27,8.54,addis_ababa;38.93,15.32,gondar;39.45,15.61,gondar;42.74,13.01,harar;38.45,15.78,gondar;37.59,15.11,gondar;43.15,11.59,harar;42.88,11.79,harar;44.07,9.56,mogadishu;45.01,10.44,mogadishu;48.48,8.4,mogadishu;47.43,6.77,mogadishu;45.2,4.74,mogadishu;43.65,3.11,mogadishu;42.55,-0.36,mogadishu;46.39,5.54,mogadishu;45.5,2.78,mogadishu',
  '39.67,-4.05,nairobi;34.77,-0.09,nairobi;36.07,-0.3,nairobi;35.27,0.51,nairobi;39.65,-0.45,nairobi;40.06,1.75,nairobi;37.99,2.33,nairobi;35.6,3.12,nairobi;37.65,0.05,nairobi;36.95,-0.42,nairobi;34.75,0.28,nairobi;32.3,2.77,kampala;34.18,1.08,kampala;30.65,-0.61,kampala;33.2,0.42,kampala;30.91,3.02,kampala;32.9,2.25,kampala;33.61,1.71,kampala;30.27,0.67,kampala;31.74,-0.33,kampala;36.68,-3.39,dar_es_salaam;32.9,-2.52,dar_es_salaam;35.74,-6.16,dar_es_salaam;33.46,-8.91,dar_es_salaam;37.66,-6.82,dar_es_salaam;39.1,-5.07,dar_es_salaam;37.34,-3.35,dar_es_salaam;31.81,-1.33,kampala;29.63,-4.88,dar_es_salaam;32.8,-5.02,dar_es_salaam;35.69,-7.77,dar_es_salaam;35.65,-10.68,dar_es_salaam;40.18,-10.27,dar_es_salaam;33.42,-3.66,dar_es_salaam;31.62,-7.96,dar_es_salaam;33.8,-1.5,dar_es_salaam;39.19,-6.16,zanzibar;39.77,-5.25,zanzibar;30.06,-1.94,kampala;29.36,-3.38,dar_es_salaam;29.93,-3.43,dar_es_salaam',
  '34.85,-19.84,maputo;39.27,-15.12,maputo;36.89,-17.88,maputo;33.59,-16.16,maputo;33.48,-19.12,maputo;33.64,-25.05,maputo;35.38,-23.86,maputo;40.52,-12.97,maputo;35.24,-13.31,maputo;49.4,-18.15,antananarivo;47.03,-19.87,antananarivo;47.09,-21.45,antananarivo;46.32,-15.72,antananarivo;43.67,-23.35,antananarivo;49.29,-12.28,antananarivo',
  '25.6,-33.96,cape_town;27.87,-32.98,cape_town;29.45,-23.9,pretoria;30.97,-25.47,pretoria;25.64,-25.86,kimberley;21.25,-28.45,kimberley;17.89,-29.67,cape_town;22.46,-33.96,cape_town;30.38,-29.6,durban;32.04,-28.78,zululand;29.93,-27.76,zululand;29.78,-28.56,durban;14.51,-22.68,windhoek;14.51,-22.96,windhoek;18.13,-26.58,windhoek;15.16,-26.65,windhoek;16.65,-20.46,windhoek;18.1,-19.57,windhoek;19.77,-17.92,windhoek;24.28,-17.5,lusaka;15.7,-17.78,windhoek;18.97,-22.45,windhoek;25.92,-24.63,pretoria;27.51,-21.17,pretoria;23.42,-19.98,windhoek;21.65,-21.7,windhoek;25.15,-17.8,lusaka;27.12,-22.55,pretoria;25.33,-24.98,kimberley;22.4,-26.02,kimberley;28.58,-20.15,harare;32.67,-18.97,harare;29.82,-19.45,harare;29.81,-18.93,harare;30.83,-20.07,harare;25.86,-17.93,harare;26.49,-18.37,harare;31.33,-17.3,harare;31.55,-18.19,harare;30.2,-17.37,harare;30,-22.22,harare;28.64,-12.97,lusaka;28.21,-12.8,lusaka;25.86,-17.84,lusaka;28.45,-14.45,lusaka;32.65,-13.63,lusaka;23.13,-15.25,lusaka;31.18,-10.21,lusaka;28.89,-11.2,lusaka;26.4,-12.17,lusaka;27,-16.81,lusaka',
  '15.74,-12.78,benguela;13.49,-14.92,benguela;12.19,-5.55,luanda;16.34,-9.54,luanda;12.15,-15.2,benguela;15.73,-17.07,benguela;17.69,-14.66,benguela;20.39,-9.66,luanda;20.83,-7.38,kinshasa;14.25,-6.27,luanda;13.84,-11.21,luanda;14.91,-9.3,luanda;15.06,-7.61,luanda;27.48,-11.66,kinshasa;23.59,-6.15,kinshasa;22.42,-5.9,kinshasa;25.19,0.52,kinshasa;28.86,-2.51,kinshasa;29.22,-1.68,kinshasa;25.47,-10.72,kinshasa;26.73,-10.98,kinshasa;13.46,-5.82,kinshasa;17.39,-3.31,kinshasa;18.26,0.05,kinshasa;19.77,3.25,kinshasa;30.25,1.56,kinshasa;29.29,0.14,kinshasa;25.92,-2.95,kinshasa;29.19,-5.93,kinshasa;27.62,2.77,kinshasa;18.82,-5.04,kinshasa;20.8,-6.42,kinshasa;11.86,-4.77,brazzaville;12.67,-4.2,brazzaville;13.29,-4.18,brazzaville;15.9,-0.48,brazzaville;16.05,1.61,brazzaville;18.05,1.63,brazzaville;8.78,-0.72,libreville;13.58,-1.63,libreville;11.58,1.6,libreville;10.24,-0.7,libreville;11.06,-1.87,libreville;12.86,0.57,libreville;11.52,3.87,libreville;9.7,4.05,lagos;13.4,9.3,kano;14.32,10.59,kano;13.58,7.32,libreville;10.16,5.96,lagos;10.42,5.48,lagos;13.68,4.58,libreville;11.15,2.9,libreville;9.24,4.16,lagos;9.77,1.86,libreville',
  '18.56,4.39,kinshasa;20.67,5.76,kinshasa;15.79,4.26,kinshasa;17.45,6.49,kinshasa;15.6,5.93,kinshasa;21.98,6.54,juba;22.82,4.74,kinshasa;19.18,7,kinshasa;20.65,8.41,khartoum;22.79,10.29,khartoum;15.04,12.13,kano;16.08,8.57,kano;18.39,9.15,kano;20.83,13.83,khartoum;18.68,12.18,kano;15.37,10.28,kano;16.85,8.66,kano;14.92,9.36,kano;20.28,11.04,khartoum;15.31,14.12,kano;14.71,13.46,kano',
  '7.49,9.06,sokoto_city;3.9,7.38,lagos;5.6,6.34,lagos;7.01,4.82,lagos;7.51,6.44,lagos;6.78,6.15,lagos;7.37,5.12,lagos;8.89,9.93,kano;7.44,10.52,sokoto_city;7.72,11.08,sokoto_city;13.16,11.83,kano;9.84,10.31,kano;11.17,10.29,kano;12.5,9.2,kano;4.54,8.5,lagos;5.21,7.25,lagos;3.35,7.15,lagos;4.56,7.77,lagos;5.22,7.62,lagos;8.32,4.98,lagos;7.93,5.03,lagos;6.26,4.93,lagos;6.73,6.2,lagos;7.07,6.21,lagos;7.03,5.48,lagos;7.49,5.53,lagos;8.11,6.32,lagos;8.54,7.73,lagos;6.74,7.8,lagos;6.55,9.62,sokoto_city;4.2,12.45,sokoto_city;6.66,12.17,sokoto_city;7.6,12.99,sokoto_city;9.34,11.76,kano;11.96,11.75,kano;11.37,8.89,kano;8.52,8.49,kano;2.11,13.51,sokoto_city;7.1,13.5,sokoto_city;8.99,13.8,kano;7.99,16.97,timbuktu;5.27,14.89,sokoto_city;3.19,13.05,sokoto_city;1.45,14.21,sokoto_city;12.61,13.32,kano',
  '-8,12.64,timbuktu;-5.67,11.32,timbuktu;-6.27,13.43,timbuktu;-4.2,14.48,timbuktu;-0.04,16.27,timbuktu;-11.44,14.45,timbuktu;-7.56,12.86,timbuktu;1.41,18.44,timbuktu;-1.52,12.37,timbuktu;-4.3,11.18,abidjan;-2.36,12.25,timbuktu;-4.75,10.63,abidjan;-2.42,13.58,timbuktu;-1.08,13.09,timbuktu;-0.37,11.78,accra;0.36,12.06,timbuktu;-0.03,14.03,timbuktu;-1.62,6.69,accra;-0.84,9.4,accra;-1.76,4.9,accra;-1.25,5.11,accra;0.47,6.6,accra;-2.33,7.34,accra;-0.85,10.79,accra;-2.5,10.06,accra;-0.26,6.09,accra;-5.03,7.69,abidjan;-6.45,6.88,abidjan;-5.63,9.46,abidjan;-6.64,4.75,abidjan;-5.29,6.83,abidjan;-7.55,7.41,abidjan;-3.5,6.73,abidjan;-2.8,8.04,abidjan;-9.47,7,monrovia;-10.05,5.88,monrovia;-9.75,8.42,monrovia;-7.72,4.38,monrovia;-8.13,6.07,monrovia;-10.82,6.87,monrovia;-11.74,7.96,freetown;-11.19,7.88,freetown;-12.05,8.89,freetown;-10.97,8.64,freetown;-13.71,9.51,freetown;-9.31,10.38,freetown;-12.28,11.32,dakar;-12.86,10.06,freetown;-8.82,7.76,monrovia;-12.09,10.37,freetown;-14.3,10.93,dakar;-10.74,10.04,freetown;-15.58,11.86,dakar;-14.66,12.17,dakar;-14.22,12.28,dakar;-16.5,16.03,dakar;-16.93,14.79,dakar;-16.07,14.15,dakar;-16.27,12.57,dakar;-13.67,13.77,dakar;-16.23,14.66,dakar;-16.22,15.62,dakar;-16.41,14.34,dakar;-14.94,12.89,dakar;-13.26,15.66,dakar;-15.55,14.11,dakar;-12.18,12.56,dakar;-15.56,12.71,dakar;-15.95,18.09,dakar;-17.03,20.93,dakar;-15.81,16.51,dakar;-13.5,16.15,dakar;-11.4,16.62,timbuktu;-9.61,16.66,timbuktu;-7.26,16.62,timbuktu;-13.05,20.52,dakar;-11.42,18.55,timbuktu;-13.91,17.05,dakar;-12.18,15.16,dakar;-14.39,19.75,dakar;-12.47,22.74,dakar',
  '-7.59,33.59,marrakech;-6.84,34.02,fez;-5.81,35.78,fez;-9.6,30.43,marrakech;-5.55,33.89,fez;-1.91,34.68,fez;-6.58,34.26,fez;-5.37,35.57,fez;-9.24,32.3,marrakech;-8.51,33.23,marrakech;-6.35,32.34,marrakech;-4.42,31.93,marrakech;-6.94,30.93,marrakech;-13.16,27.13,marrakech;-15.93,23.68,marrakech;-10.06,28.99,marrakech;-0.64,35.7,algiers;6.61,36.36,algiers;7.77,36.9,algiers;2.83,36.47,algiers;-1.31,34.88,algiers;5.08,36.75,algiers;5.41,36.19,algiers;-0.63,35.19,algiers;5.73,34.85,algiers;5.32,31.95,algiers;3.67,32.49,algiers;2.87,33.8,algiers;-8.15,27.67,marrakech;-2.22,31.62,algiers;6.86,33.37,algiers;8.12,35.4,algiers;0.09,35.93,algiers;1.33,36.16,algiers;4.05,36.72,algiers;6.17,35.56,algiers;3.25,34.67,algiers;4.54,35.71,algiers;2.75,36.26,algiers;0.56,35.74,algiers;0.14,35.4,algiers;0.15,34.83,algiers;1.32,35.37,algiers;10.76,34.74,tunis;10.64,35.83,tunis;10.1,33.88,tunis;9.87,37.27,tunis;10.1,35.68,tunis;8.78,34.43,tunis;10.83,35.78,tunis;11.22,33.14,tunis;8.13,33.92,tunis;8.84,35.17,tunis;9.49,35.04,tunis;10.74,36.45,tunis;9.18,36.73,tunis;8.78,36.5,tunis;8.71,36.18,tunis;20.07,32.12,tripoli;15.09,32.38,tripoli;14.43,27.04,tripoli;23.98,32.08,tripoli;22.64,32.76,tripoli;21.76,32.76,tripoli;20.23,30.75,tripoli;16.59,31.21,tripoli;12.73,32.75,tripoli;12.08,32.93,tripoli;13.02,32.17,tripoli;10.98,31.87,tripoli;9.5,30.13,tripoli;13.92,25.92,tripoli;12.78,26.59,tripoli;15.95,29.13,tripoli;14.27,27.53,tripoli',
  // Islands / Europe extras
  '8.74,41.92,marseille;9.45,42.7,marseille;1.43,38.91,valencia;4.27,39.95,barcelona;25.38,37.1,athens;23.49,39.16,athens;25.27,39.87,salonica;24.7,40.78,salonica;25.52,40.47,salonica;14.7,55.1,copenhagen;18.29,57.64,stockholm;16.65,56.88,malmo;19.93,60.1,helsinki;24.75,59.44,riga;26.73,58.38,riga;28.19,59.38,st_petersburg;24.5,58.39,riga;22.49,58.25,riga;22.75,59,riga;4.8,53.05,amsterdam;8.34,54.91,kiel;7.89,54.18,kiel;13.43,54.42,berlin;14.16,53.96,berlin;11.2,54.44,kiel;6.13,49.61,liege;28.23,-29.31,bloemfontein;31.14,-26.31,zululand',
].join(';');

/* ---------------- hand-authored rivers (lon/lat waypoints) ----------------
   Rivers Natural Earth 50m omits or truncates, above all the Romanian
   system. Waypoints follow the real courses (source -> mouth).            */
const MANUAL_RIVERS = [
  // Romania & neighbours (tier 1 = major, 2 = tributary)
  ['Prut', 1, '24.55,48.16 25.35,48.05 25.95,48.28 26.55,48.32 27.05,48.05 27.35,47.85 27.6,47.6 27.85,47.25 27.95,46.95 28.05,46.55 28.12,46.2 28.1,45.85 28.2,45.55 28.35,45.45'],
  ['Siret', 1, '25.2,48.05 25.9,47.95 26.25,47.6 26.55,47.25 26.85,46.95 27.05,46.55 27.25,46.1 27.35,45.85 27.65,45.55 27.95,45.42'],
  ['Olt', 2, '25.55,46.6 25.3,46.2 24.95,45.95 24.55,45.75 24.35,45.4 24.3,45.05 24.35,44.65 24.45,44.25 24.55,43.85 24.75,43.72'],
  ['Mures', 2, '25.9,46.75 25.35,46.85 24.85,46.75 24.45,46.55 24.05,46.35 23.65,46.15 23.3,46.05 22.95,46.05 22.55,46.12 22.1,46.2 21.7,46.25 21.25,46.22 20.85,46.28 20.35,46.25'],
  ['Somes', 2, '24.85,47.35 24.35,47.15 23.9,47.12 23.55,47.05 23.15,47.05 22.85,47.25 22.6,47.55 22.35,47.85 22.15,48.05 21.95,48.25'],
  ['Jiu', 2, '23.35,45.45 23.3,45.1 23.45,44.8 23.65,44.55 23.75,44.25 23.85,43.95 23.95,43.78'],
  ['Arges', 2, '24.75,45.35 24.7,45.05 24.85,44.75 25.15,44.55 25.55,44.35 25.95,44.25 26.35,44.15 26.65,44.1'],
  ['Ialomita', 2, '25.55,45.35 25.85,45.15 26.2,44.95 26.6,44.75 27.05,44.65 27.45,44.55 27.85,44.45 28.05,44.55'],
  ['Trotus', 2, '25.95,46.55 26.25,46.35 26.6,46.25 26.95,46.2 27.15,46.05'],
  ['Bistrita', 2, '25.15,47.35 25.65,47.15 26.05,46.95 26.45,46.75 26.85,46.55 27.05,46.45'],
  ['Suceava', 2, '25.35,47.85 25.85,47.75 26.15,47.55 26.35,47.35'],
  ['Timis', 2, '22.25,45.35 21.9,45.65 21.55,45.75 21.2,45.65 20.95,45.35 20.75,45.05'],
  ['Cris', 2, '22.85,46.65 22.45,46.7 22.05,46.75 21.65,46.8 21.3,46.85 20.95,46.9 20.6,46.85 20.35,46.55'],
  ['Buzau', 2, '25.95,45.65 26.3,45.45 26.75,45.25 27.05,45.15 27.35,45.1 27.65,45.15'],
  ['Barlad', 2, '27.35,46.85 27.6,46.45 27.65,46.05 27.55,45.7 27.7,45.5'],
  ['Sava', 1, '13.9,46.05 14.5,46.05 15.15,45.95 15.85,45.8 16.4,45.65 17.05,45.55 17.7,45.35 18.35,45.15 18.95,44.95 19.45,44.85 20.05,44.8 20.45,44.82'],
  ['Morava', 2, '20.35,43.15 20.95,43.45 21.25,43.75 21.35,44.05 21.2,44.4 21.05,44.65'],
  ['Iskar', 2, '23.35,42.15 23.55,42.65 23.85,43.05 24.15,43.35 24.45,43.65'],
  ['Maritsa', 1, '23.95,42.15 24.75,42.05 25.55,41.95 26.25,41.75 26.55,41.55 26.35,41.15 26.05,40.85'],
  ['Struma', 2, '23.15,42.65 23.15,42.05 23.25,41.65 23.35,41.25 23.75,40.85'],
  ['Vardar', 2, '20.85,41.85 21.35,41.75 21.75,41.45 22.05,41.15 22.45,40.85 22.75,40.6'],
  ['Drina', 2, '19.05,43.15 19.35,43.65 19.25,44.05 19.35,44.55 19.45,44.85'],
  ['Neretva', 2, '18.05,43.55 17.85,43.25 17.75,42.95 17.65,42.65'],
  ['Vltava', 2, '14.35,48.65 14.45,49.05 14.4,49.5 14.42,50.05 14.48,50.35'],
  ['Inn', 2, '10.15,46.75 10.85,47.15 11.4,47.27 12.05,47.55 12.75,48.05 13.25,48.45 13.43,48.57'],
  ['Main', 2, '11.55,50.05 10.9,49.9 10.05,49.85 9.65,49.95 9.15,50.05 8.68,50.11 8.45,50.0'],
  ['Weser', 2, '9.65,51.35 9.45,51.85 9.25,52.25 9.05,52.65 8.85,53.05 8.6,53.45 8.45,53.75'],
  ['Meuse', 2, '5.15,47.95 5.35,48.65 5.15,49.15 4.95,49.75 5.05,50.35 5.55,50.85 5.85,51.25 5.35,51.65 4.85,51.85'],
  ['Moselle', 2, '6.85,47.95 6.15,48.65 6.18,49.12 6.55,49.65 6.95,49.85 7.15,50.25 7.59,50.36'],
  ['Scheldt', 2, '3.35,49.95 3.65,50.45 3.72,51.05 4.05,51.25 4.35,51.45'],
  ['Saone', 2, '6.05,47.95 5.85,47.35 5.05,46.95 4.85,46.55 4.82,45.85'],
  ['Guadalquivir', 2, '-3.15,37.85 -4.05,37.85 -4.77,37.88 -5.45,37.65 -6.05,37.35 -6.35,36.85'],
  ['Guadiana', 2, '-3.05,38.95 -4.35,38.85 -5.45,38.95 -6.35,38.85 -6.97,38.88 -7.35,38.35 -7.42,37.85 -7.4,37.25'],
  ['Minho', 2, '-7.35,43.05 -7.75,42.75 -8.15,42.35 -8.65,41.95'],
  ['Arno', 2, '11.85,43.85 11.25,43.77 10.95,43.72 10.55,43.7 10.3,43.68'],
  ['Tiber', 2, '12.15,43.65 12.35,43.1 12.45,42.55 12.5,42.05 12.48,41.9 12.25,41.75'],
  ['Adige', 2, '10.55,46.65 11.05,46.45 11.15,45.95 10.99,45.44 11.35,45.25 11.85,45.1 12.25,45.05'],
  ['Neman', 2, '27.55,53.75 26.75,53.95 25.85,54.15 24.95,54.55 23.95,54.9 22.95,55.15 21.95,55.25 21.15,55.7'],
  ['Western Bug', 2, '24.25,49.85 23.85,50.35 23.65,50.85 23.55,51.35 23.15,51.85 22.85,52.35 22.15,52.45 21.65,52.55'],
  ['Southern Bug', 2, '28.05,49.55 28.65,49.15 29.25,48.65 30.05,48.05 30.65,47.65 31.35,47.25 31.99,46.97'],
  ['Oka', 2, '36.05,52.95 36.85,53.45 37.65,54.2 38.75,54.75 39.75,55.05 40.85,55.75 41.95,56.05 43.15,56.25 44.0,56.33'],
  ['Kuban', 2, '41.95,43.75 41.25,44.15 40.45,44.65 39.65,45.05 38.95,45.25 38.05,45.35 37.35,45.35'],
  ['Kura', 2, '42.75,41.85 43.85,41.75 44.8,41.72 45.65,41.55 46.45,41.15 47.25,40.85 48.05,40.45 48.75,40.15 49.35,39.85'],
  ['Sakarya', 2, '30.45,39.35 30.65,39.85 30.55,40.35 30.65,40.85 30.62,41.15'],
  ['Kizilirmak', 2, '37.85,39.75 36.85,39.55 35.85,39.65 34.85,39.85 34.05,40.45 33.85,41.05 35.15,41.65 35.95,41.72'],
  ['Orontes', 2, '36.25,34.05 36.35,34.75 36.55,35.35 36.45,35.95 36.15,36.25'],
  // World gaps in Natural Earth 50m
  ['Orinoco', 1, '-67.55,5.65 -67.05,6.15 -66.35,6.75 -65.55,7.35 -64.75,7.85 -63.85,8.15 -62.85,8.35 -61.85,8.55 -61.05,8.75'],
  ['Paraguay', 1, '-57.55,-16.35 -57.75,-17.55 -57.95,-18.75 -58.15,-19.95 -58.05,-21.05 -57.85,-22.15 -57.65,-23.25 -57.55,-24.35 -57.6,-25.3 -57.75,-26.25 -58.05,-27.15'],
  ['Red River', 2, '-101.85,34.85 -100.85,34.55 -99.85,34.25 -98.85,34.05 -97.85,33.95 -96.85,33.85 -95.85,33.85 -94.85,33.65 -94.05,33.55'],
  ['Tapajos', 2, '-56.85,-12.85 -56.55,-11.65 -56.25,-10.45 -55.95,-9.25 -55.75,-8.05 -55.55,-6.85 -55.25,-5.65 -54.95,-4.45 -54.85,-3.25 -54.71,-2.44'],
  ['Chao Phraya', 2, '100.55,15.85 100.45,15.15 100.55,14.55 100.52,13.95 100.6,13.55'],
  ['Mahanadi', 2, '81.85,21.25 82.85,21.15 83.85,21.05 84.85,20.95 85.85,20.55 86.35,20.25'],
  ['Narmada', 2, '81.75,22.85 80.85,22.75 79.85,22.65 78.85,22.55 77.85,22.45 76.85,22.35 75.85,22.25 74.85,22.15 73.85,21.95 72.85,21.75'],
  ['Kabul', 2, '68.85,34.55 69.25,34.45 69.85,34.35 70.45,34.43 71.05,34.25 71.58,34.01'],
  ['Ili', 2, '82.85,43.85 81.85,43.95 80.85,44.05 79.85,44.15 78.85,44.35 77.85,44.55 76.85,44.75 75.85,45.05'],
  ['Shabelle', 2, '42.85,6.85 43.65,5.95 44.45,5.05 45.05,4.05 45.35,3.05 45.15,2.05 44.85,1.15 44.35,0.25'],
  ['Sobat', 2, '34.85,8.05 33.85,8.75 32.85,9.15 31.85,9.35'],
  ['Thames', 2, '-1.85,51.65 -1.25,51.75 -0.75,51.55 -0.12,51.51 0.45,51.48 0.95,51.45'],
  ['Shannon', 2, '-8.15,54.05 -8.05,53.55 -8.25,53.05 -8.65,52.65 -8.95,52.25'],
];

/* ---------------- map labels (sea / range / region) -----------------------
   [name, lon, lat, sizePxAtWorldZoom, angleDeg, minZoomK, kind]            */
const SEA_LABELS = [
  ['ATLANTIC OCEAN', -32, 22, 26, -38, 0, 'sea'], ['ATLANTIC OCEAN', -22, -18, 24, -30, 0, 'sea'],
  ['PACIFIC OCEAN', -152, 8, 28, -18, 0, 'sea'], ['PACIFIC OCEAN', 172, -18, 24, -14, 0, 'sea'],
  ['INDIAN OCEAN', 78, -22, 26, -12, 0, 'sea'], ['ARCTIC OCEAN', -95, 69.5, 15, 0, 0, 'sea'],
  ['Mediterranean Sea', 17.5, 35.2, 15, -4, 0.9, 'sea'], ['Black Sea', 34.8, 43.6, 14, -3, 1.6, 'sea'],
  ['Caspian Sea', 50.8, 42.3, 12, 78, 1.6, 'sea'], ['Baltic Sea', 20.3, 57.6, 12, 38, 2.2, 'sea'],
  ['North Sea', 3.2, 56.8, 12, 0, 2.2, 'sea'], ['Norwegian Sea', 2, 64.5, 12, 32, 1.6, 'sea'],
  ['Bay of Biscay', -4.5, 45.6, 11, 0, 3, 'sea'], ['Adriatic Sea', 16.2, 42.9, 11, -48, 3, 'sea'],
  ['Aegean Sea', 25.2, 38.6, 10, 0, 4, 'sea'], ['Red Sea', 39.5, 20.5, 13, -52, 1.6, 'sea'],
  ['Persian Gulf', 51.5, 27.2, 11, -28, 2.6, 'sea'], ['Arabian Sea', 64, 14, 15, -18, 1.2, 'sea'],
  ['Bay of Bengal', 88.5, 15, 14, -24, 1.2, 'sea'], ['South China Sea', 114, 14.5, 14, -32, 1.6, 'sea'],
  ['East China Sea', 126.5, 28.5, 11, -32, 2.6, 'sea'], ['Sea of Japan', 134.5, 39.5, 11, -38, 2.6, 'sea'],
  ['Philippine Sea', 131, 18, 13, -24, 1.6, 'sea'], ['Coral Sea', 154, -16, 13, -18, 1.6, 'sea'],
  ['Tasman Sea', 160, -40, 12, -24, 1.6, 'sea'], ['Caribbean Sea', -76, 15.5, 14, -6, 1.2, 'sea'],
  ['Gulf of Mexico', -90, 24.5, 13, 0, 1.6, 'sea'], ['Hudson Bay', -86, 60, 13, 0, 1.2, 'sea'],
  ['Bering Sea', 178, 58, 13, -18, 1.2, 'sea'], ['Sea of Okhotsk', 152, 54, 12, -28, 1.6, 'sea'],
  ['Gulf of Alaska', -144, 56.5, 12, -12, 1.6, 'sea'], ['Mozambique Channel', 41.5, -19, 11, 62, 2.2, 'sea'],
  ['English Channel', -1.5, 50.1, 9, -8, 5, 'sea'], ['Irish Sea', -5.2, 53.6, 9, 62, 5, 'sea'],
  ['Danube Delta', 29.55, 45.32, 9, 0, 9, 'sea'], ['Iron Gates', 22.15, 44.55, 9, 0, 9, 'sea'],
  ['Strait of Gibraltar', -5.6, 35.75, 9, 0, 5, 'sea'], ['Bosporus', 29.15, 41.25, 9, 0, 7, 'sea'],
  ['Dardanelles', 26.3, 39.95, 9, 0, 7, 'sea'], ['Suez', 32.45, 29.75, 9, 0, 5, 'sea'],
];
const RANGE_LABELS = [
  ['CARPATHIANS', 24.6, 47.55, 12, -32, 3.2, 'range'], ['Southern Carpathians', 24.35, 45.32, 10, 4, 7, 'range'],
  ['ALPS', 10.2, 46.75, 12, 14, 3.2, 'range'], ['PYRENEES', 0.6, 42.62, 10, 4, 4, 'range'],
  ['BALKAN MTS', 24.9, 42.72, 10, -6, 4.5, 'range'], ['APENNINES', 14.6, 41.6, 10, -52, 4.5, 'range'],
  ['CAUCASUS', 43.5, 43.15, 11, -18, 3.2, 'range'], ['URALS', 58.5, 58.5, 12, 72, 1.6, 'range'],
  ['ATLAS MTS', -5.5, 32.2, 11, 18, 2.6, 'range'], ['ETHIOPIAN HIGHLANDS', 38.2, 10.8, 11, -24, 2.6, 'range'],
  ['HIMALAYAS', 82, 29.8, 14, -8, 1.2, 'range'], ['KARAKORAM', 76.5, 35.8, 10, -18, 2.6, 'range'],
  ['TIEN SHAN', 79, 42.3, 11, -6, 2.6, 'range'], ['ALTAI', 89, 48.8, 11, -14, 2.6, 'range'],
  ['ANDES', -69.5, -22, 15, 76, 0.9, 'range'], ['ROCKY MTS', -110, 44, 13, 58, 1.2, 'range'],
  ['APPALACHIANS', -79.5, 37.5, 11, 48, 2.2, 'range'], ['SIERRA MADRE', -104.5, 24.5, 11, 62, 2.2, 'range'],
  ['GREAT DIVIDING RANGE', 148.5, -28, 10, 58, 2.2, 'range'], ['DRAKENSBERG', 29.3, -29.2, 10, 42, 3.2, 'range'],
  ['ZAGROS MTS', 48.5, 33.5, 10, -48, 3.2, 'range'], ['HINDU KUSH', 70.5, 36.3, 10, -24, 3.2, 'range'],
  ['TAURUS MTS', 33.5, 37.2, 10, 6, 4.5, 'range'], ['PONTIC MTS', 36.5, 40.85, 10, 4, 4.5, 'range'],
  ['SCANDINAVIAN MTS', 13.5, 63.5, 11, 52, 2.2, 'range'], ['TRANSYLVANIAN PLATEAU', 24.2, 46.45, 9, 0, 9, 'range'],
  ['WALLACHIAN PLAIN', 25.6, 44.12, 9, 0, 9, 'range'], ['MOLDAVIAN PLATEAU', 27.55, 47.45, 9, 0, 9, 'range'],
  ['DOBRUJA', 28.45, 44.65, 9, 62, 9, 'range'], ['BESSARABIA', 28.75, 46.95, 9, 58, 9, 'range'],
  ['BUKOVINA', 25.75, 48.05, 9, 0, 9, 'range'], ['BANAT', 21.65, 45.55, 9, 0, 9, 'range'],
];
const REGION_LABELS = [
  ['AUSTRALIA', 134, -25.5, 20, -6, 0, 'region'], ['GREENLAND', -40, 68.5, 14, -24, 0, 'region'],
  ['ICELAND', -18.5, 65.1, 11, 0, 1.6, 'region'], ['NEW ZEALAND', 172.5, -42.5, 12, 52, 1.2, 'region'],
  ['BORNEO', 114, 0.8, 13, -18, 1.2, 'region'], ['SUMATRA', 101.8, -0.5, 12, 52, 1.6, 'region'],
  ['NEW GUINEA', 142, -4.5, 13, -14, 1.2, 'region'], ['SULAWESI', 120.3, -2.2, 10, 0, 2.2, 'region'],
  ['SAHARA', 8, 24.5, 18, -4, 0.9, 'region'], ['SIBERIA', 105, 64.5, 18, -4, 0.9, 'region'],
  ['ARABIA', 44.5, 23.5, 14, -18, 1.2, 'region'], ['TIBET', 85, 32.8, 13, -4, 1.6, 'region'],
  ['GOBI', 103, 42.8, 11, -4, 2.2, 'region'], ['AMAZON BASIN', -63, -5.5, 13, -8, 1.2, 'region'],
  ['PATAGONIA', -69, -45.5, 12, 62, 1.6, 'region'], ['NEPAL', 84.2, 28.3, 9, 0, 4, 'region'],
  ['BHUTAN', 90.4, 27.5, 9, 0, 4.5, 'region'], ['GUIANAS', -56.5, 4.8, 10, -18, 2.6, 'region'],
  ['MANCHURIA', 126.5, 46.5, 11, -18, 2.2, 'region'], ['MONGOLIA', 104, 46.8, 12, -4, 1.6, 'region'],
  ['KAZAKH STEPPE', 66, 48.5, 11, -4, 2.2, 'region'], ['ANATOLIA', 32.5, 39.2, 11, 0, 3.2, 'region'],
  ['MESOPOTAMIA', 44.5, 33.8, 10, -32, 4, 'region'], ['PUNJAB', 72.5, 31.2, 10, 0, 4, 'region'],
  ['BENGAL', 89.5, 23.8, 10, 0, 4, 'region'], ['SUDAN', 29.5, 13.5, 12, 0, 2.2, 'region'],
  ['CONGO BASIN', 22.5, -1.5, 12, -6, 1.6, 'region'], ['GREAT PLAINS', -101, 42.5, 11, 58, 2.2, 'region'],
  ['YUCATAN', -89.3, 19.8, 9, 0, 4, 'region'], ['KAMCHATKA', 159.5, 55.5, 10, 58, 2.2, 'region'],
  ['ALASKA', -152, 64.5, 13, -8, 1.2, 'region'], ['QUEBEC', -72, 52.5, 11, -24, 2.2, 'region'],
  ['ONTARIO', -86, 50.5, 11, -12, 2.2, 'region'], ['BRITISH COLUMBIA', -125.5, 54.5, 10, -32, 2.6, 'region'],
];
/* Label offsets in map units (dx, dy) for dense cores; default is the
   province centre. Tuned for the Romania close-up first. */
const LABEL_OFFSETS = {
  bucharest: [0.4, 0.55], ploiesti: [0.75, -0.35], targoviste: [-0.85, -0.3], pitesti: [-0.4, -0.55],
  giurgiu: [0.15, 0.6], buzau: [0.8, 0.25], calarasi: [0.3, 0.6], braila: [0.85, -0.2], focsani: [0.85, 0.3],
  galati: [0.9, 0.45], tecuci: [-0.75, 0.2], barlad: [-0.8, -0.25], vaslui: [0.85, -0.3], husi: [0.8, 0.35],
  iasi: [0.55, -0.55], roman: [-0.8, 0.35], bacau: [-0.85, 0.3], piatra_neamt: [-1.15, -0.45],
  botosani: [-0.35, -0.65], brasov: [0.35, 0.6], sibiu: [-0.35, 0.6], cluj: [-0.3, -0.6],
  targu_mures: [0.55, -0.55], bistrita: [0.35, -0.6], alba_iulia: [-0.95, 0.3], deva: [-0.55, 0.55],
  arad: [-0.65, -0.5], timisoara: [-0.55, 0.6], resita: [0.75, 0.4], oradea: [-0.45, -0.6],
  satu_mare: [0.3, -0.65], suceava: [-0.85, 0.25], cernauti: [0.45, -0.6], chisinau: [0.7, -0.5],
  balti: [-0.65, -0.55], bender: [0.75, 0.3], ismail: [0.55, 0.6], constanta: [0.95, 0.35],
  tulcea: [0.85, -0.45], craiova: [-0.3, 0.6], slatina: [-0.75, 0.35], ramnicu_valcea: [-1.05, -0.4],
  drobeta: [-1.25, 0.45],
  london: [1.6, 0.4], manchester: [-1.7, -0.5], liverpool: [-1.9, 0.55], cardiff: [-1.5, 0.7],
  edinburgh: [0.4, -1.1], dublin: [-1.6, 0.3], belfast: [-1.4, -0.6], paris: [-1.2, -0.8],
  lille: [1.3, -0.7], rouen: [-1.5, -0.6], amsterdam: [1.5, -0.7], rotterdam: [-2.1, 0.7],
  brussels: [-1.9, 0.75], antwerp: [1.7, -0.75], liege: [1.5, 0.65], cologne: [-1.8, 0.5],
  essen: [1.6, -0.7], berlin: [0.3, -1.2], hamburg: [0.2, -1.15], hanover: [-0.4, 1.1],
  copenhagen: [1.9, -0.6], kiel: [-1.4, 0.8], milan: [-1.5, -0.7], venice: [1.7, -0.6],
  turin: [-1.5, 0.5], genoa: [0.4, 1.15], florence: [-1.8, 0.4], bologna: [1.8, -0.5],
  rome: [-1.4, 0.6], naples: [1.7, 0.5], vienna: [0.4, -1.15], prague: [-0.5, -1.15],
  // Round 5: Pressburg label sits over Slovakia (was west, colliding
  // with Vienna); Budapest label south-east on the plain; Zagreb/Graz
  // labels inside their (now larger) provinces.
  budapest: [0.9, 1.3], pressburg: [2.6, -0.9], graz: [-0.6, 0.9], zagreb: [-0.4, 0.9],
  krakow: [0.3, -1.0], lemberg: [0.3, -1.0], innsbruck: [0.2, -1.0],
  trieste: [1.6, 0.7], istanbul: [1.9, -0.7], edirne: [-1.6, -0.7], salonica: [-1.9, 0.5],
  sofia: [-1.4, -0.7], varna: [1.6, -0.5], ruse: [1.5, 0.65], plovdiv: [0.4, 1.05],
  belgrade: [-1.8, -0.5], nis: [1.3, 0.6], athens: [1.5, 0.5], patras: [-1.7, 0.4],
  new_york: [2.2, 0.6], philadelphia: [-2.6, 0.9], washington: [-2.2, 1.2], boston: [2.0, -0.8],
  toronto: [-2.2, -0.8], detroit: [2.0, -0.9], chicago: [-2.0, -0.9], beijing: [-2.2, -0.9],
  tianjin: [2.4, 0.8], shanghai: [2.6, 0.5], nanjing: [-2.4, -0.7], tokyo: [2.6, 0.4],
  kyoto: [-2.2, -0.8], osaka: [-2.2, 0.9], nagoya: [2.4, -0.8], cairo: [-2.0, 0.7],
  alexandria: [-2.6, -0.8], tanta: [2.0, -0.6],
};

/* ---------------- assignment rules ---------------------------------------- */
const EXCLUDE_ADM0 = new Set(['AUS', 'ATA', 'GRL', 'NZL', 'PNG', 'SLB', 'VUT', 'FJI', 'NCL',
  'PYF', 'GUM', 'ASM', 'MNP', 'VIR', 'JAM', 'BHS', 'BRB', 'TTO', 'ATG', 'DMA', 'GRD', 'KNA', 'LCA',
  'VCT', 'ABW', 'CUW', 'SXM', 'BES', 'CYM', 'TCA', 'BMU', 'FRO', 'IMN', 'JEY', 'GGY', 'MLT', 'AND',
  'MCO', 'LIE', 'SMR', 'VAT', 'NPL', 'BTN', 'MDV', 'MUS', 'SYC', 'COM', 'STP', 'SHN', 'FLK', 'SGS',
  'IOT', 'ATF', 'HMD', 'LSO', 'GUF', 'GUY', 'SUR', 'BRN', 'TLS', 'GLP', 'MTQ', 'REU', 'MYT', 'SJM',
  'ALA', 'WLF', 'SPM', 'BLM', 'MAF', 'CCK', 'CXR', 'NFK', 'PCN', 'TKL', 'WSM', 'TON', 'KIR', 'NRU',
  'PLW', 'MHL', 'FSM', 'TUV', 'COK', 'NIU', 'UMI', 'ESH_X']);
const NAME_OVERRIDES = [
  [/ceuta|melilla|gibraltar/i, 'seville'], [/transnistria/i, 'bender'],
  [/abkhazia|south ossetia/i, 'tbilisi'], [/nagorno/i, 'yerevan'],
  [/northern cyprus/i, 'adana'], [/somaliland/i, 'mogadishu'],
];
const MAX_ASSIGN_DIST = 42; // map units from admin centroid to nearest seed
function geoExcluded(adm0, centroidLonLat) {
  const [lon, lat] = centroidLonLat;
  if (EXCLUDE_ADM0.has(adm0)) return true;
  if (adm0 === 'IDN' && !(lon > 104.5 && lon < 116.5 && lat > -9.5 && lat < -5)) return true; // Java/Bali only
  if (adm0 === 'MYS' && lon > 105) return true; // Borneo states unmodelled
  if (adm0 === 'JPN' && lat < 29) return true; // Ryukyu unmodelled
  if (adm0 === 'USA' && lon < -155) return true; // Hawaii unmodelled
  if (adm0 === 'ECU' && lon < -85) return true; // Galapagos
  if (adm0 === 'CHL' && lon < -85) return true; // Easter Island
  return false;
}

/* ---------------- wiggle (naturalise straight split borders) -------------- */
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967295;
}
// Subdivide a long edge with a deterministic perpendicular wave. Canonical
// endpoint order makes the result identical for the province on each side.
function wiggleEdge(a, b) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (len <= 2.6) return [a];
  const flip = (a[0] > b[0]) || (a[0] === b[0] && a[1] > b[1]);
  const c0 = flip ? b : a; const c1 = flip ? a : b;
  const key = `${c0[0].toFixed(2)},${c0[1].toFixed(2)}|${c1[0].toFixed(2)},${c1[1].toFixed(2)}`;
  const phase = hashStr(key) * Math.PI * 2;
  const phase2 = hashStr(key + 'x') * Math.PI * 2;
  const amp = Math.min(0.55, len * 0.05);
  const nx = -(c1[1] - c0[1]) / len; const ny = (c1[0] - c0[0]) / len;
  const n = Math.ceil(len / 2.6);
  const pts = [];
  for (let i = 0; i < n; i++) {
    const t = flip ? 1 - i / n : i / n;
    const disp = amp * Math.sin(Math.PI * t) *
      (0.68 * Math.sin(phase + t * 9.4) + 0.32 * Math.sin(phase2 + t * 23.1));
    pts.push([a[0] + (b[0] - a[0]) * (i / n) + nx * disp,
      a[1] + (b[1] - a[1]) * (i / n) + ny * disp]);
  }
  return pts;
}
function wiggleRing(ring) {
  const out = [];
  for (let i = 0; i < ring.length; i++) out.push(...wiggleEdge(ring[i], ring[(i + 1) % ring.length]));
  return out;
}
function wiggleLine(pts) {
  const out = [];
  for (let i = 0; i + 1 < pts.length; i++) out.push(...wiggleEdge(pts[i], pts[i + 1]));
  out.push(pts[pts.length - 1]);
  return out;
}

/* ---------------- main build ---------------------------------------------- */
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);

// Seeds: province centres + ghost towns.
const seeds = [];
for (const p of PROVINCES) seeds.push({ x: p.x, y: p.y, prov: p.id, centre: true });
let ghostCount = 0;
for (const chunk of [GHOST_SEEDS, GHOST_SEEDS_EUROPE, GHOST_SEEDS_WORLD, GHOST_SEEDS_ASIA_AFRICA]) {
  for (const item of chunk.split(';')) {
    if (!item.trim()) continue;
    const [lon, lat, prov] = item.split(',');
    if (!PROVINCE_BY_ID[prov]) { console.warn('ghost seed unknown province', item); continue; }
    const [x, y] = proj(parseFloat(lon), parseFloat(lat));
    seeds.push({ x, y, prov, centre: false }); ghostCount++;
  }
}
log('seeds', seeds.length, 'ghosts', ghostCount);
// Round 5: global per-seed Voronoi cells are no longer precomputed
// (that was ~100s and the memory peak of the build). Multi-province
// admin units are split with cells recomputed among their inside
// seeds only (see assignment below), so no global cell is needed.
// Seed spatial grid for point-in-part queries.
const seedGrid = new Map();
for (const s of seeds) {
  const k = `${Math.floor(s.x / 12)},${Math.floor(s.y / 12)}`;
  if (!seedGrid.has(k)) seedGrid.set(k, []);
  seedGrid.get(k).push(s);
}
function seedsInBBox(bb) {
  const out = [];
  for (let gx = Math.floor(bb[0] / 12); gx <= Math.floor(bb[2] / 12); gx++) {
    for (let gy = Math.floor(bb[1] / 12); gy <= Math.floor(bb[3] / 12); gy++) {
      const cell = seedGrid.get(`${gx},${gy}`);
      if (cell) out.push(...cell);
    }
  }
  return out;
}

let admin = await loadNE('admin1');
let gbFeatures = [];
for (const [iso, level] of Object.entries(GB_FILES)) {
  const gj = await loadGB(iso, level);
  for (const f of gj.features) {
    gbFeatures.push({ adm0: iso, name: f.properties.shapeName || '', geometry: f.geometry });
  }
  log('geoBoundaries', iso, level, gj.features.length, 'units');
}
let adminFeatures = [
  ...admin.features
    .filter((f) => !GB_FILES[f.properties.adm0_a3])
    .map((f) => ({ adm0: f.properties.adm0_a3 || '', name: f.properties.name || '', geometry: f.geometry })),
  ...gbFeatures,
];
const landGJ = await loadNE('land');
const lakesGJ = await loadNE('lakes');
const riversGJ = await loadNE('rivers');
log('boundary data loaded', adminFeatures.length, 'admin features (NE 10m + geoBoundaries theatre)');

/* --- admin-1 topology: shared border chains simplified once --- */
let nodeIdByKey = new Map(); let nodeXY = [];
function nodeId(lon, lat) {
  const key = `${lon.toFixed(5)},${lat.toFixed(5)}`;
  let id = nodeIdByKey.get(key);
  if (id === undefined) {
    id = nodeXY.length;
    nodeIdByKey.set(key, id);
    nodeXY.push(proj(lon, lat));
  }
  return id;
}
let parts = []; // {adm0,name,rings:[nodeIds...]} rings[0]=outer, rest holes
for (const f of adminFeatures) {
  const g = f.geometry; if (!g) continue;
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  for (const poly of polys) {
    // Antimeridian: shift negative longitudes if the part straddles 180.
    let hasEast = false; let hasWest = false;
    for (const ring of poly) for (const [lon] of ring) {
      if (lon > 160) hasEast = true; if (lon < -160) hasWest = true;
    }
    const shift = hasEast && hasWest;
    const rings = poly.map((ring) => {
      const ids = [];
      for (let [lon, lat] of ring) {
        if (shift && lon < 0) lon += 360;
        const id = nodeId(lon, lat);
        if (!ids.length || ids[ids.length - 1] !== id) ids.push(id);
      }
      if (ids.length > 1 && ids[0] === ids[ids.length - 1]) ids.pop();
      return ids;
    }).filter((r) => r.length >= 3);
    if (rings.length) {
      parts.push({ adm0: f.adm0, name: f.name, rings });
    }
  }
}
log('admin parts', parts.length, 'nodes', nodeXY.length);
admin = null; gbFeatures = null; adminFeatures = null; globalThis.gc?.();
const EDGE_BASE = 4194304;
const edgeKey = (a, b) => (a < b ? a * EDGE_BASE + b : b * EDGE_BASE + a);
// Round 5 memory: CSR typed-array adjacency instead of Map<node,Set>
// (1.27M nodes/edges; the Set graph OOM-killed the build under
// parallel-worker memory pressure). Edge keys sort/dedupe in a
// Float64Array; neighbours live in one Int32Array with offsets.
let rawKeys = [];
for (const part of parts) {
  for (const ring of part.rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]; const b = ring[(i + 1) % ring.length];
      if (a !== b) rawKeys.push(edgeKey(a, b));
    }
  }
}
let sortedKeys = Float64Array.from(rawKeys).sort();
rawKeys = null;
let edgeCount = 0;
for (let i = 0; i < sortedKeys.length; i++) {
  if (i === 0 || sortedKeys[i] !== sortedKeys[i - 1]) sortedKeys[edgeCount++] = sortedKeys[i];
}
sortedKeys = sortedKeys.subarray(0, edgeCount);
log('unique edges', edgeCount);
const nodeCount = nodeXY.length;
const degree = new Int32Array(nodeCount);
for (let i = 0; i < edgeCount; i++) {
  degree[Math.floor(sortedKeys[i] / EDGE_BASE)]++;
  degree[sortedKeys[i] % EDGE_BASE]++;
}
const nbrOffset = new Int32Array(nodeCount + 1);
for (let i = 0; i < nodeCount; i++) nbrOffset[i + 1] = nbrOffset[i] + degree[i];
let nbrs = new Int32Array(nbrOffset[nodeCount]);
const fillAt = Int32Array.from(nbrOffset.subarray(0, nodeCount));
for (let i = 0; i < edgeCount; i++) {
  const a = Math.floor(sortedKeys[i] / EDGE_BASE); const b = sortedKeys[i] % EDGE_BASE;
  nbrs[fillAt[a]++] = b; nbrs[fillAt[b]++] = a;
}
const nbrList = (node) => nbrs.subarray(nbrOffset[node], nbrOffset[node + 1]);
// Chains between junction nodes (degree != 2); leftover edges form loops.
let chains = []; let chainOfEdge = new Map(); let visitedEdge = new Set();
function walkChain(start, first) {
  const nodes = [start, first];
  visitedEdge.add(edgeKey(start, first));
  let prev = start; let cur = first;
  while (degree[cur] === 2) {
    const list = nbrList(cur);
    const next = list[0] === prev ? list[1] : list[0];
    if (next === undefined || visitedEdge.has(edgeKey(cur, next))) break;
    visitedEdge.add(edgeKey(cur, next));
    nodes.push(next); prev = cur; cur = next;
    if (cur === start) break;
  }
  return nodes;
}
for (let node = 0; node < nodeCount; node++) {
  if (degree[node] === 2 || degree[node] === 0) continue;
  for (const nb of nbrList(node)) {
    if (visitedEdge.has(edgeKey(node, nb))) continue;
    const nodes = walkChain(node, nb);
    const cid = chains.length; chains.push(nodes);
    for (let i = 0; i + 1 < nodes.length; i++) chainOfEdge.set(edgeKey(nodes[i], nodes[i + 1]), cid);
  }
}
for (let i = 0; i < edgeCount; i++) {
  const ek = sortedKeys[i];
  if (visitedEdge.has(ek)) continue;
  const a = Math.floor(ek / EDGE_BASE); const b = ek % EDGE_BASE;
  const nodes = walkChain(a, b);
  const cid = chains.length; chains.push(nodes);
  for (let j = 0; j + 1 < nodes.length; j++) chainOfEdge.set(edgeKey(nodes[j], nodes[j + 1]), cid);
}
log('chains', chains.length);
nbrs = null; sortedKeys = null; visitedEdge = null; globalThis.gc?.();
// Simplify each chain once (shared borders stay identical on both sides).
let chainPts = chains.map((nodes) => {
  const pts = nodes.map((id) => nodeXY[id]);
  const closed = nodes.length > 3 && nodes[0] === nodes[nodes.length - 1];
  if (closed) {
    const ring = simplifyRing(pts.slice(0, -1), 1.6);
    return [...ring, ring[0]];
  }
  return simplifyLine(pts, 1.6);
});
let fallbackGroups = 0;
function reassembleRing(ring) {
  // Rotate to a junction node so chain groups are whole chains.
  let start = ring.findIndex((id) => degree[id] !== 2);
  if (start < 0) start = 0;
  const rot = [...ring.slice(start), ...ring.slice(0, start)];
  const out = [];
  let i = 0;
  while (i < rot.length) {
    const cid = chainOfEdge.get(edgeKey(rot[i], rot[(i + 1) % rot.length]));
    let j = i;
    const groupNodes = [rot[i]];
    while (j < rot.length &&
      chainOfEdge.get(edgeKey(rot[j], rot[(j + 1) % rot.length])) === cid) {
      groupNodes.push(rot[(j + 1) % rot.length]); j++;
      if (j - i > rot.length) break;
    }
    const chain = chains[cid];
    let pts = null;
    if (chain && groupNodes.length === chain.length &&
      groupNodes.every((id, k) => id === chain[k])) pts = chainPts[cid];
    else if (chain && groupNodes.length === chain.length &&
      groupNodes.every((id, k) => id === chain[chain.length - 1 - k])) {
      pts = [...chainPts[cid]].reverse();
    } else {
      fallbackGroups++;
      pts = simplifyLine(groupNodes.map((id) => nodeXY[id]), 1.6);
    }
    for (let k = out.length ? 1 : 0; k < pts.length; k++) out.push(pts[k]);
    i = j;
  }
  if (out.length > 1 && dist2(out[0], out[out.length - 1]) < 1e-9) out.pop();
  return out;
}
for (const part of parts) {
  part.outer = reassembleRing(part.rings[0]);
  part.holes = part.rings.slice(1).map(reassembleRing)
    .filter((h) => Math.abs(signedArea(h)) >= 0.3);
  part.area = Math.abs(signedArea(part.outer));
  part.centroid = centroidOf(part.outer);
  part.bbox = bboxOf(part.outer);
}
log('rings reassembled, fallback groups', fallbackGroups);
chains = null; chainOfEdge = null; chainPts = null; nodeIdByKey = null; nodeXY = null; globalThis.gc?.();

/* --- assign admin parts to game provinces --- */
const piecesByProv = new Map(PROVINCES.map((p) => [p.id, []])); // {outer, holes}
const unassigned = [];
let splitParts = 0; let wholeParts = 0; let nearestParts = 0;
for (const part of parts) {
  const [clon, clat] = unproj(part.centroid[0], part.centroid[1]);
  if (part.area < 0.015) continue;
  if (geoExcluded(part.adm0, [clon, clat])) { unassigned.push(part); continue; }
  let override = null;
  for (const [re, prov] of NAME_OVERRIDES) if (re.test(part.name)) override = prov;
  if (override) {
    piecesByProv.get(override).push({ outer: part.outer, holes: part.holes });
    wholeParts++; continue;
  }
  const inside = seedsInBBox(part.bbox).filter((s) =>
    s.x >= part.bbox[0] && s.x <= part.bbox[2] && s.y >= part.bbox[1] && s.y <= part.bbox[3] &&
    pointInRing([s.x, s.y], part.outer) &&
    !part.holes.some((h) => pointInRing([s.x, s.y], h)));
  const provsInside = [...new Set(inside.map((s) => s.prov))];
  if (provsInside.length === 1) {
    piecesByProv.get(provsInside[0]).push({ outer: part.outer, holes: part.holes });
    wholeParts++;
  } else if (provsInside.length > 1) {
    splitParts++;
    // Round 5 (Ian: "budapests boarders are ugly and weird" + Vic2-states
    // audit): split a multi-province admin unit ONLY among the provinces
    // with seeds inside it, using Voronoi cells recomputed within that
    // inside set. The old rule also clipped by every neighbouring seed
    // whose global cell reached into the unit, which carved foreign
    // wedges/slivers of outside provinces into the unit (Budapest
    // fragments around Lake Balaton, Dalmatia given to Sarajevo, etc.)
    // and left the unit's own provinces with exclave pieces. Cells of
    // the inside set tile the plane, so the split still covers the
    // whole unit with no unassigned holes, and borders between units
    // follow the real admin lines.
    for (const s of inside) {
      let cell = [[part.bbox[0] - 40, part.bbox[1] - 40], [part.bbox[2] + 40, part.bbox[1] - 40],
        [part.bbox[2] + 40, part.bbox[3] + 40], [part.bbox[0] - 40, part.bbox[3] + 40]];
      for (const o of inside) {
        if (o === s) continue;
        cell = clipBisector(cell, [s.x, s.y], [o.x, o.y]);
        if (!cell.length) break;
      }
      if (!cell.length) continue;
      const piece = clipByConvex(part.outer, cell);
      if (piece.length >= 3 && Math.abs(signedArea(piece)) > 0.01) {
        piecesByProv.get(s.prov).push({ outer: piece, holes: [] });
      }
    }
  } else {
    let best = null; let bestD = Infinity;
    for (const s of seeds) {
      const d = Math.hypot(s.x - part.centroid[0], s.y - part.centroid[1]);
      if (d < bestD) { bestD = d; best = s; }
    }
    if (best && bestD <= MAX_ASSIGN_DIST) {
      piecesByProv.get(best.prov).push({ outer: part.outer, holes: part.holes });
      nearestParts++;
    } else unassigned.push(part);
  }
}
const adminPartCount = parts.length;
parts = null; globalThis.gc?.();
log('assigned whole', wholeParts, 'split', splitParts, 'nearest', nearestParts,
  'unassigned parts', unassigned.length);
const unByAdm0 = {};
for (const p of unassigned) unByAdm0[p.adm0] = (unByAdm0[p.adm0] || 0) + 1;
log('unassigned by adm0 (top):', Object.entries(unByAdm0).sort((a, b) => b[1] - a[1]).slice(0, 18));


/* --- exclave repair (round 4, Ian: "a province should be continual
   unless an island") ---------------------------------------------------
   A province's pieces must form ONE contiguous landmass. Stray components
   that touch another province (merged-admin fragments, ghost-seed cells
   cut off by a neighbour, river-bank slivers) are reassigned to the
   province they touch most / are enclosed by, so borders regenerate with
   no gaps. Components separated by water (real islands, straits,
   archipelagos) or large separated national territory (e.g. north Norway
   in bergen, Chilean Patagonia in santiago) are kept and reported as the
   documented whitelist in docs/QA_EXCLAVES.md. */
const EXCLAVE_TOUCH = 0.4;
// Strait/archipelago provinces whose separated pieces are real geography,
// not exclaves: Istanbul spans the Bosphorus, Copenhagen is Jutland plus
// the Danish islands.
const EXCLAVE_KEEP = new Set(['istanbul', 'copenhagen']); // map units; shared-border pieces share points
function repairExclaves() {
  const report = { reassigned: [], kept: [] };
  for (let round = 0; round < 4; round++) {
    // Flatten pieces with province tags.
    const flat = [];
    for (const prov of PROVINCES) {
      for (const piece of piecesByProv.get(prov.id) || []) {
        piece._prov = prov.id;
        piece._area = Math.abs(signedArea(piece.outer));
        flat.push(piece);
      }
    }
    // Touch detection (round 5): vertex-to-SEGMENT distance, not just
    // vertex-to-vertex. Pieces sharing a long straight split edge (or a
    // cross-source border with different vertex spacing) touch along the
    // edge while their vertices sit >0.4 units apart; vertex-only touch
    // read those as separated exclaves (Budapest's Balaton fragments)
    // and could not reassign them. Segment grid + per-vertex query.
    const CELL = 1.2; const segGrid = new Map();
    flat.forEach((piece, i) => {
      const ring = piece.outer;
      for (let e = 0; e < ring.length; e++) {
        const a = ring[e]; const b = ring[(e + 1) % ring.length];
        const seg = [a, b, i];
        const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (CELL / 2)));
        const seenCells = new Set();
        for (let t = 0; t <= steps; t++) {
          const px = a[0] + (b[0] - a[0]) * t / steps;
          const py = a[1] + (b[1] - a[1]) * t / steps;
          for (let gx = Math.floor((px - EXCLAVE_TOUCH) / CELL);
               gx <= Math.floor((px + EXCLAVE_TOUCH) / CELL); gx++) {
            for (let gy = Math.floor((py - EXCLAVE_TOUCH) / CELL);
                 gy <= Math.floor((py + EXCLAVE_TOUCH) / CELL); gy++) {
              const k = `${gx},${gy}`;
              if (seenCells.has(k)) continue;
              seenCells.add(k);
              if (!segGrid.has(k)) segGrid.set(k, []);
              segGrid.get(k).push(seg);
            }
          }
        }
      }
    });
    const touch = new Map(); // "i|j" -> contact count
    flat.forEach((piece, i) => {
      for (const pt of piece.outer) {
        const k = `${Math.floor(pt[0] / CELL)},${Math.floor(pt[1] / CELL)}`;
        const seen = new Set();
        for (const [a, b, j] of segGrid.get(k) || []) {
          if (j === i || seen.has(j)) continue;
          if (pointSegDist2(pt, a, b) < EXCLAVE_TOUCH ** 2) {
            seen.add(j);
            const key = i < j ? `${i}|${j}` : `${j}|${i}`;
            touch.set(key, (touch.get(key) || 0) + 1);
          }
        }
      }
    });
    const touchAdj = flat.map(() => []);
    for (const [key, count] of touch) {
      const [a, b] = key.split('|').map(Number);
      touchAdj[a].push([b, count]); touchAdj[b].push([a, count]);
    }
    // Components per province (touching pieces of the same province).
    const parent = flat.map((_, i) => i);
    const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
    for (const key of touch.keys()) {
      const [i, j] = key.split('|').map(Number);
      if (flat[i]._prov === flat[j]._prov) {
        const a = find(i); const b = find(j);
        if (a !== b) parent[a] = b;
      }
    }
    const compsByProv = new Map();
    flat.forEach((piece, i) => {
      const r = find(i);
      if (!compsByProv.has(piece._prov)) compsByProv.set(piece._prov, new Map());
      const m = compsByProv.get(piece._prov);
      if (!m.has(r)) m.set(r, []);
      m.get(r).push(i);
    });
    let moved = 0;
    for (const prov of PROVINCES) {
      const comps = [...(compsByProv.get(prov.id)?.values() || [])]
        .map((idxs) => ({ idxs, area: idxs.reduce((s, i) => s + flat[i]._area, 0) }))
        .sort((a, b) => b.area - a.area);
      if (comps.length <= 1 || EXCLAVE_KEEP.has(prov.id)) continue;
      const total = comps.reduce((s, c) => s + c.area, 0);
      // Main component: the one containing the province centre, else largest.
      let main = comps.find((c) => c.idxs.some((i) =>
        pointInRing([prov.x, prov.y], flat[i].outer)));
      if (!main) {
        // Coastal centres can sit just offshore: the component nearest the
        // centre is the province's home piece, never reassigned away.
        let bestD = Infinity;
        for (const c of comps) {
          for (const i of c.idxs) for (const [x, y] of flat[i].outer) {
            const d = (x - prov.x) ** 2 + (y - prov.y) ** 2;
            if (d < bestD) { bestD = d; main = c; }
          }
        }
        if (bestD > 9) main = comps[0];
      }
      for (const comp of comps) {
        if (comp === main || comp.area < 0.05) continue;
        // Contact with other provinces.
        const contact = new Map();
        for (const i of comp.idxs) {
          for (const [other, count] of touchAdj[i]) {
            if (flat[other]._prov === prov.id) continue;
            contact.set(flat[other]._prov, (contact.get(flat[other]._prov) || 0) + count);
          }
        }
        const centroid = comp.idxs.reduce((acc, i) => {
          const c = centroidOf(flat[i].outer);
          return [acc[0] + c[0] * flat[i]._area, acc[1] + c[1] * flat[i]._area];
        }, [0, 0]).map((v) => v / Math.max(1e-9, comp.area));
        const [bestProv, bestContact] = [...contact.entries()]
          .sort((a, b) => b[1] - a[1])[0] || [null, 0];
        // Enclosed by the recipient? (centroid inside one of its pieces)
        const enclosed = bestProv && (piecesByProv.get(bestProv) || [])
          .some((piece) => pointInRing(centroid, piece.outer));
        const sameOwner = bestProv &&
          PROVINCES.find((p) => p.id === bestProv)?.owner1836 === prov.owner1836;
        const small = comp.area <= (sameOwner
          ? Math.max(8, total * 0.35) : Math.max(6, total * 0.12));
        if (bestProv && bestContact >= 1 && (enclosed || small) &&
            !comp.idxs.some((i) => flat[i]._exclaveMoved)) {
          for (const i of comp.idxs) {
            const piece = flat[i];
            piece._exclaveMoved = true;
            const from = piecesByProv.get(prov.id);
            from.splice(from.indexOf(piece), 1);
            piecesByProv.get(bestProv).push(piece);
          }
          moved++;
          if (round === 0 || true) report.reassigned.push({
            from: prov.id, to: bestProv, area: Math.round(comp.area * 10) / 10,
            share: Math.round(1000 * comp.area / total) / 10,
            at: centroid.map((v) => Math.round(v)), enclosed: !!enclosed,
          });
        } else if (round === 3) {
          report.kept.push({
            province: prov.id, area: Math.round(comp.area * 10) / 10,
            share: Math.round(1000 * comp.area / total) / 10,
            at: centroid.map((v) => Math.round(v)),
            touches: bestProv, contact: bestContact,
          });
        }
      }
    }
    log('exclave repair round', round, 'components moved', moved);
    if (!moved) {
      // Final kept-list pass happens on round 3; force it if we stop early.
      if (round < 3) { round = 2; continue; }
      break;
    }
  }
  return report;
}
const exclaveReport = repairExclaves();
log('exclaves reassigned', exclaveReport.reassigned.length,
  'kept (island/strait/territory)', exclaveReport.kept.length);
for (const r of exclaveReport.reassigned) {
  log('  exclave', r.from, '->', r.to, 'area', r.area, `(${r.share}%)`, 'at', r.at.join(','), r.enclosed ? 'enclosed' : '');
}
writeFileSync(path.join(ROOT, 'docs', 'exclave-report.json'),
  JSON.stringify(exclaveReport, null, 1));

/* --- land base (50m), lakes, rivers --- */
function geoPolys(gj) {
  const out = [];
  for (const f of gj.features) {
    const g = f.geometry; if (!g) continue;
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    for (const poly of polys) out.push({ props: f.properties, rings: poly });
  }
  return out;
}
function projectRing(ringLonLat) {
  let hasEast = false; let hasWest = false;
  for (const [lon] of ringLonLat) { if (lon > 160) hasEast = true; if (lon < -160) hasWest = true; }
  const shift = hasEast && hasWest;
  return ringLonLat.map(([lon, lat]) => proj(shift && lon < 0 ? lon + 360 : lon, lat));
}
const landRings = [];
for (const { rings } of geoPolys(landGJ)) {
  for (const ring of rings) {
    let pts = simplifyRing(projectRing(ring), 1.7);
    if (Math.abs(signedArea(pts)) < 0.09) continue;
    // Antarctica: frame ends at lat -63; a clipped sliver reads as an error.
    if (pts.reduce((sum, p) => sum + p[1], 0) / pts.length > (72 + 60) * 20 / 3) continue;
    pts = clipByConvex(pts, MAP_RECT);
    if (pts.length >= 3) landRings.push(pts);
  }
}
const LAND_PATH = landRings.map((r) => pathOfRing(r)).join('');
log('land rings', landRings.length, 'path chars', LAND_PATH.length);
// Land raster (0.25-unit cells) for frontier-vs-coast tests in border
// derivation (round 5: 0.5 cells read fjords/island coasts as land on
// both sides, drawing heavy "frontier" lines around every coast).
const RASTER_RES = 0.25; const RW = Math.ceil(MAP_W / RASTER_RES); const RH = Math.ceil(MAP_H / RASTER_RES);
const landRaster = new Uint8Array(RW * RH);
{
  const rowEdges = Array.from({ length: RH }, () => []);
  for (const ring of landRings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]; const b = ring[(i + 1) % ring.length];
      const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1]) / RASTER_RES));
      const y1 = Math.min(RH - 1, Math.floor(Math.max(a[1], b[1]) / RASTER_RES));
      for (let r = y0; r <= y1; r++) rowEdges[r].push([a, b]);
    }
  }
  for (let r = 0; r < RH; r++) {
    const y = (r + 0.5) * RASTER_RES;
    const xs = [];
    for (const [a, b] of rowEdges[r]) {
      if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
    }
    xs.sort((u, v) => u - v);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const c0 = Math.max(0, Math.ceil(xs[i] / RASTER_RES));
      const c1 = Math.min(RW - 1, Math.floor(xs[i + 1] / RASTER_RES));
      for (let c = c0; c <= c1; c++) landRaster[r * RW + c] = 1;
    }
  }
}
const onLand = (x, y) => {
  const c = Math.floor(x / RASTER_RES); const r = Math.floor(y / RASTER_RES);
  return c >= 0 && r >= 0 && c < RW && r < RH && landRaster[r * RW + c] === 1;
};
const lakeRings = [];
for (const { rings } of geoPolys(lakesGJ)) {
  for (const ring of rings) {
    const pts = simplifyRing(projectRing(ring), 1.4);
    if (Math.abs(signedArea(pts)) >= 7) lakeRings.push(pts);
  }
}
const LAKES_PATH = lakeRings.map((r) => pathOfRing(r)).join('');
log('lake rings', lakeRings.length);

const RIVER_TIER1 = new Set(['Danube', 'Donau', 'Rhine', 'Rhein', 'Rhin', 'Elbe', 'Vistula', 'Oder',
  'Volga', 'Dnipro', 'Dnepre', 'Don', 'Dniester', 'Po', 'Rhône', 'Seine', 'Thames', 'Ebro', 'Tisza',
  'Tisa', 'Drava', 'Mississippi', 'Missouri', 'Amazonas', 'Paraná', 'Nile', 'Congo', 'Niger',
  'Zambezi', 'Yangtze', 'Chang Jiang', 'Huang', 'Ganges', 'Indus', 'Mekong', 'Ayeyarwady',
  'Tigris', 'Euphrates', 'Al Furat', 'Amu  Darya', 'Syr Darya', 'Lena', 'Ob', 'Yenisey', 'Amur',
  'Heilong Jiang', 'Brahmaputra', 'Irrawaddy Delta', 'Mackenzie', 'Yukon', 'Columbia', 'Colorado',
  'Rio Grande', 'St. Lawrence', 'Paranaíba', 'Madeira', 'Negro', 'São  Francisco', 'Tocantins',
  'Lualaba', 'Kasai', 'Ubangi', 'Benue', 'Sénégal', 'Orange', 'Limpopo', 'Jubba', 'El Bahr el Abyad',
  'El Bahr el Azraq', 'Albert Nile', 'Victoria Nile', 'Irtysh', 'Ertis', 'Angara', 'Kolyma',
  'Indigirka', 'Pechora', 'Severnaya Dvina', 'Daugava', 'Ural', 'Kama', 'Salween', 'Hong', 'Xi',
  'Songhua', 'Liao', 'Han', 'Jinsha', 'Lancang', 'Yarlung', 'Sutlej', 'Chenab', 'Yamuna', 'Godävari',
  'Krishna', 'Helmand', 'Tarim', 'Magdalena', 'Uruguay', 'Fraser', 'Saskatchewan', 'Nelson',
  'Churchill', 'Ohio', 'Arkansas', 'Brazos', 'Snake', 'Willamette', 'Sacramento', 'San Joaquin',
  'Loire', 'Garonne', 'Duero', 'Tajo', 'Tejo', 'Bratul Chillia', 'Bratul Sulina',
  'Bratul Sfintu Gheorghe', 'Borcea']);
const riverPaths = { 1: [], 2: [] };
const riverNamesUsed = new Set();
for (const f of riversGJ.features) {
  const name = f.properties.name || '';
  if (!name || /canal/i.test(name)) continue;
  const tier = RIVER_TIER1.has(name) ? 1 : 2;
  const g = f.geometry; if (!g) continue;
  const lines = g.type === 'LineString' ? [g.coordinates] : g.coordinates;
  for (const line of lines) {
    let pts = line.map(([lon, lat]) => proj(lon < -168 ? lon + 360 : lon, lat));
    pts = simplifyLine(pts, 1.05);
    if (pts.length >= 2) { riverPaths[tier].push(pathOfRing(pts, false)); riverNamesUsed.add(name); }
  }
}
for (const [name, tier, wp] of MANUAL_RIVERS) {
  const pts = wp.split(' ').map((pair) => {
    const [lon, lat] = pair.split(',').map(Number);
    return proj(lon, lat);
  });
  riverPaths[tier].push(pathOfRing(pts, false));
  riverNamesUsed.add(name);
}
log('rivers', riverNamesUsed.size, 'tier1 segs', riverPaths[1].length, 'tier2', riverPaths[2].length);

/* --- province paths + border segments --- */
const PROVINCE_POLYGONS = {};
const PROVINCE_AREA = {};
const PROVINCE_CENTROID = {};
let totalProvPoints = 0;
const coordKey = (p) => `${p[0].toFixed(3)},${p[1].toFixed(3)}`;
// Raw piece edges (outer rings + hole rings) for border derivation.
const rawEdges = []; // {a, b, prov, hole}
const flatPieces = []; // {outer, holes, prov, bbox, centroid}
for (const prov of PROVINCES) {
  const pieces = piecesByProv.get(prov.id) || [];
  let d = ''; let area = 0; let cx = 0; let cy = 0;
  for (const piece of pieces) {
    let outer = piece.outer;
    const bb = bboxOf(outer);
    if (bb[0] < -30 || bb[1] < -30 || bb[2] > MAP_W + 30 || bb[3] > MAP_H + 30) {
      outer = clipByConvex(outer, MAP_RECT);
      if (outer.length < 3) continue;
    }
    const a = Math.abs(signedArea(outer));
    if (a < 0.008) continue;
    area += a;
    const c = centroidOf(outer); cx += c[0] * a; cy += c[1] * a;
    // Winding normalization (Ian: "ice land and crimea for somereason
    // are unclickable"): province paths render fill-rule:nonzero, so
    // overlapping pieces of one province must wind the SAME way or
    // they cancel and the overlap is unfilled/unclickable. Crimea was
    // covered by one big positive ring plus negative-winding raion
    // pieces (geoBoundaries overlapping units) -> winding sum 0 over
    // most of the peninsula. 45 provinces had mixed winding. Emit all
    // outer rings positive, holes negative: overlaps fill, true holes
    // (enclaves/lakes not covered by an own piece) still cut out.
    const orient = (ring, positive) =>
      (signedArea(ring) > 0) === positive ? ring : [...ring].reverse();
    const wiggled = wiggleRing(orient(outer, true));
    totalProvPoints += wiggled.length;
    d += pathOfRing(wiggled);
    for (const hole of piece.holes || []) d += pathOfRing(wiggleRing(orient(hole, false)));
    flatPieces.push({ outer, holes: piece.holes || [], prov: prov.id,
      bbox: bboxOf(outer), centroid: c });
    for (let i = 0; i < outer.length; i++) {
      rawEdges.push({ a: outer[i], b: outer[(i + 1) % outer.length], prov: prov.id, hole: false });
    }
    for (const hole of piece.holes || []) {
      for (let i = 0; i < hole.length; i++) {
        rawEdges.push({ a: hole[i], b: hole[(i + 1) % hole.length], prov: prov.id, hole: true });
      }
    }
  }
  PROVINCE_POLYGONS[prov.id] = d;
  PROVINCE_AREA[prov.id] = Math.round(area * 10) / 10;
  PROVINCE_CENTROID[prov.id] = area > 0
    ? [Math.round(cx / area * 10) / 10, Math.round(cy / area * 10) / 10]
    : [prov.x, prov.y];
  if (!d) console.warn('province with NO polygon:', prov.id, prov.name);
}

/* Border derivation v2 (round 5, Ian: "budapests boarders are ugly and
   weird" / "your map has weird territories").
   V1 matched piece edges by exact endpoints only. That fails wherever
   the two sides of a border come from different source fabrics
   (geoBoundaries Romania/Serbia/Ukraine vs Natural Earth Hungary/
   Croatia/Poland...), wherever a split unit's clip point subdivides a
   neighbour's long edge, and around city-county enclaves (Budapest,
   Debrecen, Vienna, Prague...) whose hole ring was never matched.
   Result: the same border drawn twice (once as a province pair, once
   as a heavy '' "frontier with unmodelled land"), dangling heavy lines
   inside empires, closed enclave loops, lake shores (Balaton) and
   fjord/island coasts drawn as national frontiers, and missing
   internal borders. Budapest alone carried 69.9 map units of spurious
   frontier; the world total was ~15,700.
   V2: exact-matched edges keep their pair (or are internal if both
   sides are the same province). Every other edge is classified by
   sampling both sides: other province -> pair border; same province
   -> internal, dropped; water/lake -> coast, dropped; land with no
   province -> '' frontier (genuinely unmodelled land). Duplicate
   lines for the same pair (the two source fabrics' versions of one
   border) are deduped, keeping the exact/longer line. */
const exactEdge = new Map(); // key -> {provs:Set, count}
for (const e of rawEdges) {
  const kp = coordKey(e.a); const kq = coordKey(e.b);
  if (kp === kq) continue;
  const key = kp < kq ? `${kp}|${kq}` : `${kq}|${kp}`;
  let rec = exactEdge.get(key);
  if (!rec) { rec = { provs: new Set(), count: 0 }; exactEdge.set(key, rec); }
  rec.count++; rec.provs.add(e.prov);
}
// Spatial index of pieces for point-in-province sampling.
const PIECE_CELL = 4; const pieceGrid = new Map(); const bigPieces = [];
for (const piece of flatPieces) {
  const [x0, y0, x1, y1] = piece.bbox;
  if ((x1 - x0) * (y1 - y0) > 6000) { bigPieces.push(piece); continue; }
  for (let gx = Math.floor(x0 / PIECE_CELL); gx <= Math.floor(x1 / PIECE_CELL); gx++) {
    for (let gy = Math.floor(y0 / PIECE_CELL); gy <= Math.floor(y1 / PIECE_CELL); gy++) {
      const k = `${gx},${gy}`;
      if (!pieceGrid.has(k)) pieceGrid.set(k, []);
      pieceGrid.get(k).push(piece);
    }
  }
}
const provincesAtCache = new Map();
function provincesAt(x, y) {
  const ck = `${Math.round(x * 20)},${Math.round(y * 20)}`;
  const cached = provincesAtCache.get(ck);
  if (cached) return cached;
  const out = new Map(); // prov -> nearest piece centroid dist2
  const cand = pieceGrid.get(`${Math.floor(x / PIECE_CELL)},${Math.floor(y / PIECE_CELL)}`) || [];
  for (const piece of [...cand, ...bigPieces]) {
    const bb = piece.bbox;
    if (x < bb[0] || x > bb[2] || y < bb[1] || y > bb[3]) continue;
    if (!pointInRing([x, y], piece.outer)) continue;
    if (piece.holes.some((h) => pointInRing([x, y], h))) continue;
    const d2 = (piece.centroid[0] - x) ** 2 + (piece.centroid[1] - y) ** 2;
    if (!out.has(piece.prov) || d2 < out.get(piece.prov)) out.set(piece.prov, d2);
  }
  provincesAtCache.set(ck, out);
  return out;
}
const lakeBBoxes = lakeRings.map((r) => ({ ring: r, bbox: bboxOf(r) }));
const inLake = (x, y) => lakeBBoxes.some(({ ring, bbox }) =>
  x >= bbox[0] && x <= bbox[2] && y >= bbox[1] && y <= bbox[3] && pointInRing([x, y], ring));
// Probe one side of an edge chunk: returns {kind:'other',prov} |
// {kind:'own'} | {kind:'water'} | {kind:'frontier'}.
function probeSide(mx, my, nx, ny, own) {
  for (const off of [0.16, 0.34, 0.55]) {
    const x = mx + nx * off; const y = my + ny * off;
    const here = provincesAt(x, y);
    let other = null; let otherD = Infinity;
    for (const [prov, d2] of here) {
      if (prov !== own && d2 < otherD) { other = prov; otherD = d2; }
    }
    if (other) return { kind: 'other', prov: other, off };
    if (here.has(own)) {
      // Inside own province at this offset: if a gap/other province lay
      // further out we would be crossing own territory to reach it, so
      // only keep probing when very close to the edge (overlap sliver).
      if (off > 0.2) return { kind: 'own' };
      continue;
    }
    if (!onLand(x, y) || inLake(x, y)) return { kind: 'water' };
    // Land, no province: keep probing in case the neighbour's fabric
    // starts a little further out (cross-source gap).
  }
  return { kind: 'frontier' };
}
const subEdges = []; // {a, b, pair, len, exact}
let sampledEdges = 0; let internalEdges = 0;
for (const e of rawEdges) {
  const kp = coordKey(e.a); const kq = coordKey(e.b);
  if (kp === kq) continue;
  const key = kp < kq ? `${kp}|${kq}` : `${kq}|${kp}`;
  const rec = exactEdge.get(key);
  const len = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]);
  if (rec && rec.count >= 2) {
    // Shared exactly: pair border if another province shares it (emit
    // once, from the alphabetically first province), else internal.
    const provs = [...rec.provs].sort();
    if (provs.length >= 2) {
      if (e.prov === provs[0]) {
        subEdges.push({ a: e.a, b: e.b, pair: provs.slice(0, 2).join('|'), len, exact: true });
      }
    } else internalEdges++;
    continue;
  }
  sampledEdges++;
  const n = Math.max(1, Math.ceil(len / 0.7));
  const dx = (e.b[0] - e.a[0]) / (len || 1); const dy = (e.b[1] - e.a[1]) / (len || 1);
  const nx = -dy; const ny = dx;
  let runPair = null; let runStart = 0;
  const flush = (endIdx) => {
    if (!runPair) return;
    const t0 = runStart / n; const t1 = endIdx / n;
    const a = [e.a[0] + (e.b[0] - e.a[0]) * t0, e.a[1] + (e.b[1] - e.a[1]) * t0];
    const b = [e.a[0] + (e.b[0] - e.a[0]) * t1, e.a[1] + (e.b[1] - e.a[1]) * t1];
    subEdges.push({ a, b, pair: runPair, len: len * (t1 - t0), exact: false });
    runPair = null;
  };
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const mx = e.a[0] + (e.b[0] - e.a[0]) * t;
    const my = e.a[1] + (e.b[1] - e.a[1]) * t;
    const s1 = probeSide(mx, my, nx, ny, e.prov);
    const s2 = probeSide(mx, my, -nx, -ny, e.prov);
    let pair = null;
    const others = [s1, s2].filter((s) => s.kind === 'other')
      .sort((u, v) => u.off - v.off);
    if (others.length) pair = [e.prov, others[0].prov].sort().join('|');
    else if (s1.kind === 'frontier' || s2.kind === 'frontier') {
      // Genuine frontier only if the other side is not own territory
      // (enclave hole in own province) and not water.
      if (s1.kind !== 'own' && s2.kind !== 'own') pair = `${e.prov}|`;
      else if ((s1.kind === 'frontier' && s2.kind === 'water') ||
               (s2.kind === 'frontier' && s1.kind === 'water')) pair = `${e.prov}|`;
    }
    if (pair !== runPair) { flush(i); runPair = pair; runStart = i; }
  }
  flush(n);
}
log('border edges raw', rawEdges.length, 'sampled', sampledEdges,
  'internal dropped', internalEdges, 'subedges', subEdges.length);
// Dedupe duplicate lines for the same pair (two fabrics, one border).
const pairEdges = new Map(); // pair -> [{a,b}]
{
  const byPair = new Map();
  for (const se of subEdges) {
    if (!byPair.has(se.pair)) byPair.set(se.pair, []);
    byPair.get(se.pair).push(se);
  }
  let deduped = 0;
  for (const [pair, list] of byPair) {
    list.sort((u, v) => (v.exact - u.exact) || (v.len - u.len));
    const kept = [];
    const grid = new Map(); const CELL = 1;
    for (const se of list) {
      const mx = (se.a[0] + se.b[0]) / 2; const my = (se.a[1] + se.b[1]) / 2;
      const ang = Math.atan2(se.b[1] - se.a[1], se.b[0] - se.a[0]);
      let dup = false;
      for (let gx = Math.floor(mx / CELL) - 1; gx <= Math.floor(mx / CELL) + 1 && !dup; gx++) {
        for (let gy = Math.floor(my / CELL) - 1; gy <= Math.floor(my / CELL) + 1 && !dup; gy++) {
          for (const k of grid.get(`${gx},${gy}`) || []) {
            let da = Math.abs(ang - k.ang) % Math.PI;
            if (da > Math.PI / 2) da = Math.PI - da;
            if (da < 0.6 && pointSegDist2([mx, my], k.a, k.b) < 0.45 ** 2) { dup = true; break; }
          }
        }
      }
      if (dup) { deduped++; continue; }
      const rec = { a: se.a, b: se.b, ang };
      kept.push(se);
      const x0 = Math.floor((Math.min(se.a[0], se.b[0]) - 0.5) / CELL);
      const x1 = Math.floor((Math.max(se.a[0], se.b[0]) + 0.5) / CELL);
      const y0 = Math.floor((Math.min(se.a[1], se.b[1]) - 0.5) / CELL);
      const y1 = Math.floor((Math.max(se.a[1], se.b[1]) + 0.5) / CELL);
      for (let gx = x0; gx <= x1; gx++) for (let gy = y0; gy <= y1; gy++) {
        const k = `${gx},${gy}`;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(rec);
      }
    }
    pairEdges.set(pair, kept);
  }
  log('border subedges deduped (duplicate fabric lines)', deduped);
}
// Chain border edges into polylines per province pair ('' = frontier
// with unmodelled land; coast/internal edges were dropped above).
const BORDER_SEGMENTS = [];
let borderPoints = 0;
for (const [pair, edges] of pairEdges) {
  const [pa, pb] = pair.split('|');
  const adj = new Map();
  const addAdj = (p, q) => {
    const k = coordKey(p);
    if (!adj.has(k)) adj.set(k, { pt: p, nbrs: [] });
    adj.get(k).nbrs.push(q);
  };
  for (const e of edges) { addAdj(e.a, e.b); addAdj(e.b, e.a); }
  const used = new Set();
  const eKey = (p, q) => {
    const kp = coordKey(p); const kq = coordKey(q);
    return kp < kq ? `${kp}|${kq}` : `${kq}|${kp}`;
  };
  const walk = (startPt, nextPt) => {
    const line = [startPt, nextPt];
    used.add(eKey(startPt, nextPt));
    let prev = startPt; let cur = nextPt;
    for (;;) {
      const node = adj.get(coordKey(cur));
      const nxt = node?.nbrs.find((n) => coordKey(n) !== coordKey(prev) && !used.has(eKey(cur, n)));
      if (!nxt) break;
      used.add(eKey(cur, nxt));
      line.push(nxt); prev = cur; cur = nxt;
      if (coordKey(cur) === coordKey(startPt)) break;
    }
    return line;
  };
  const lines = [];
  for (const node of adj.values()) {
    if (node.nbrs.length === 2) continue;
    for (const nb of node.nbrs) {
      if (!used.has(eKey(node.pt, nb))) lines.push(walk(node.pt, nb));
    }
  }
  for (const e of edges) {
    if (!used.has(eKey(e.a, e.b))) lines.push(walk(e.a, e.b));
  }
  const d = lines.filter((l) => l.length >= 2)
    .map((l) => { const w = wiggleLine(l); borderPoints += w.length; return pathOfRing(w, false); })
    .join('');
  if (d) BORDER_SEGMENTS.push([pa, pb, d]);
}
log('border pairs', BORDER_SEGMENTS.length, 'border points', borderPoints,
  'province points', totalProvPoints);

const labelXY = (rows) => rows.map(([name, lon, lat, size, angle, minK, kind]) => {
  const [x, y] = proj(lon, lat);
  return [name, Math.round(x * 10) / 10, Math.round(y * 10) / 10, size, angle, minK, kind];
});
const RIVER_LABELS = labelXY([
  ['Danube', 20.5, 44.62, 11, -6, 3.2, 'river'], ['Danube', 27.6, 44.35, 10, -14, 6, 'river'],
  ['Prut', 27.72, 47.55, 9, 62, 7, 'river'], ['Siret', 26.95, 46.6, 9, 58, 7, 'river'],
  ['Rhine', 6.85, 50.85, 10, 52, 4, 'river'], ['Elbe', 11.2, 52.35, 9, -32, 4.5, 'river'],
  ['Vistula', 19.6, 52.6, 9, 48, 4.5, 'river'], ['Oder', 15.2, 52.6, 9, 42, 4.5, 'river'],
  ['Volga', 46.5, 53.2, 11, 58, 2.6, 'river'], ['Dnieper', 32.2, 49.2, 10, 52, 3.2, 'river'],
  ['Don', 40.5, 49.6, 9, 38, 4, 'river'], ['Po', 10.6, 44.98, 9, 4, 5, 'river'],
  ['Rhone', 4.85, 44.6, 9, 62, 5, 'river'], ['Seine', 2.1, 49.35, 9, -28, 5, 'river'],
  ['Mississippi', -90.6, 36.4, 11, 68, 2.6, 'river'], ['Missouri', -99.5, 44.2, 10, -32, 3.2, 'river'],
  ['Amazon', -58.5, -3.4, 12, -6, 2.2, 'river'], ['Parana', -58.2, -30.5, 10, 62, 3.2, 'river'],
  ['Nile', 31.6, 27.2, 11, 74, 2.6, 'river'], ['Congo', 20.5, -1.2, 11, -18, 2.6, 'river'],
  ['Niger', 3.2, 12.4, 10, -42, 3.2, 'river'], ['Zambezi', 27.5, -16.2, 10, -12, 3.2, 'river'],
  ['Yangtze', 112.5, 30.6, 11, -8, 2.6, 'river'], ['Yellow River', 110.8, 37.6, 10, -24, 3.2, 'river'],
  ['Ganges', 85.5, 25.9, 10, -14, 3.2, 'river'], ['Indus', 69.5, 29.2, 10, 58, 3.2, 'river'],
  ['Mekong', 104.8, 16.2, 10, 62, 3.2, 'river'], ['Irrawaddy', 95.6, 20.5, 10, 68, 3.2, 'river'],
  ['Euphrates', 41.5, 35.6, 9, -38, 4, 'river'], ['Tigris', 44.8, 34.6, 9, -42, 4, 'river'],
  ['Amu Darya', 62.5, 38.6, 9, -28, 4, 'river'], ['Lena', 124.5, 64.5, 10, 52, 2.6, 'river'],
  ['Ob', 71.5, 62.5, 10, 58, 2.6, 'river'], ['Yenisei', 89.5, 63.5, 10, 68, 2.6, 'river'],
  ['Amur', 132.5, 49.2, 10, -18, 3.2, 'river'], ['Mackenzie', -126.5, 64.5, 10, 52, 2.6, 'river'],
  ['Murray', 142.5, -35.2, 9, -8, 3.2, 'river'],
]);

const areas = Object.values(PROVINCE_AREA).sort((a, b) => a - b);
const meta = {
  generated: new Date().toISOString().slice(0, 10),
  source: 'Natural Earth 10m admin-1 + 50m land/lakes/rivers/relief (public domain); geoBoundaries gbOpen ROU/MDA ADM1 + UKR/BGR/SRB ADM2 (see docs/SOURCES.md)',
  provinces: PROVINCES.length,
  ghostSeeds: ghostCount,
  adminParts: adminPartCount,
  assignedWhole: wholeParts, assignedSplit: splitParts, assignedNearest: nearestParts,
  unassignedParts: unassigned.length,
  provincePoints: totalProvPoints, borderPairs: BORDER_SEGMENTS.length,
  medianProvinceArea: areas[Math.floor(areas.length / 2)],
  smallestProvinces: Object.entries(PROVINCE_AREA).sort((a, b) => a[1] - b[1]).slice(0, 8),
  largestProvinces: Object.entries(PROVINCE_AREA).sort((a, b) => b[1] - a[1]).slice(0, 8),
};
log('meta', JSON.stringify(meta, null, 1));

const out = `// GENERATED by tools/build-mapgeo.mjs — do not edit by hand.
// Real-geography map geometry for Pax Industria. Province shapes are real
// administrative units merged/split to game provinces: geoBoundaries
// counties/districts/raions/municipalities in the Romanian theatre,
// Natural Earth 10m admin-1 elsewhere (borders follow real administrative
// lines, coastlines, rivers and crests; see the generator header).
// Coordinates are the game's 1800x900 frame: x=(lon+168)*5,
// y=(72-lat)*20/3. Sources/licences cited in docs/SOURCES.md.
// Relief base image: src/relief.webp (Natural Earth HYP_50M_SR).
export const MAPGEO_META = ${JSON.stringify(meta)};
export const LAND_PATH = ${JSON.stringify(LAND_PATH)};
export const LAKES_PATH = ${JSON.stringify(LAKES_PATH)};
export const RIVERS_TIER1 = ${JSON.stringify(riverPaths[1].join(''))};
export const RIVERS_TIER2 = ${JSON.stringify(riverPaths[2].join(''))};
export const PROVINCE_POLYGONS = ${JSON.stringify(PROVINCE_POLYGONS)};
export const PROVINCE_AREA = ${JSON.stringify(PROVINCE_AREA)};
export const PROVINCE_CENTROID = ${JSON.stringify(PROVINCE_CENTROID)};
export const BORDER_SEGMENTS = ${JSON.stringify(BORDER_SEGMENTS)};
export const SEA_LABELS = ${JSON.stringify(labelXY(SEA_LABELS))};
export const RANGE_LABELS = ${JSON.stringify(labelXY(RANGE_LABELS))};
export const REGION_LABELS = ${JSON.stringify(labelXY(REGION_LABELS))};
export const RIVER_LABELS = ${JSON.stringify(RIVER_LABELS)};
export const LABEL_OFFSETS = ${JSON.stringify(LABEL_OFFSETS)};
`;
writeFileSync(path.join(ROOT, 'src/mapgeo.js'), out);
log('wrote src/mapgeo.js', (out.length / 1024).toFixed(0), 'KB');

/* --- relief base image (Natural Earth HYP_50M_SR -> src/relief.webp) --- */
if (!process.argv.includes('--no-relief')) {
  try {
    const { spawnSync } = await import('node:child_process');
    mkdirSync(CACHE, { recursive: true });
    const zipPath = path.join(CACHE, 'HYP_50M_SR.zip');
    if (!existsSync(zipPath)) {
      if (OFFLINE) throw new Error('offline, no relief cache');
      const url = 'https://naciscdn.org/naturalearth/50m/raster/HYP_50M_SR.zip';
      log('fetching relief', url);
      const res = await fetch(url);
      if (!res.ok) throw new Error(`relief fetch HTTP ${res.status}`);
      writeFileSync(zipPath, Buffer.from(await res.arrayBuffer()));
    }
    const py = `
import zipfile, io, sys
from PIL import Image, ImageEnhance
Image.MAX_IMAGE_PIXELS = None
z = zipfile.ZipFile(sys.argv[1])
im = Image.open(io.BytesIO(z.read('HYP_50M_SR.tif'))).convert('RGB')
W, H = im.size
shift = int(W * 12 / 360)  # frame starts at lon -168
rolled = Image.new('RGB', (W, H))
rolled.paste(im.crop((shift, 0, W, H)), (0, 0))
rolled.paste(im.crop((0, 0, shift, H)), (W - shift, 0))
top = int(H * (90 - 72) / 180); bot = int(H * (90 + 63) / 180)
crop = rolled.crop((0, top, W, bot)).resize((3600, 1800), Image.LANCZOS)
import numpy as np
alpha = np.clip((252 - np.asarray(crop).astype(np.int16).min(axis=2)) * 24, 0, 255).astype(np.uint8)
alpha[int(1800 * 132 / 135):, :] = 0  # below lat -60: no Antarctic sliver
crop = ImageEnhance.Color(crop).enhance(0.88)
crop = ImageEnhance.Brightness(crop).enhance(1.03)
crop = ImageEnhance.Contrast(crop).enhance(1.13)
r, g, b = crop.split()
r = r.point(lambda v: min(255, int(v * 1.04)))
b = b.point(lambda v: int(v * 0.90))
crop = Image.merge('RGB', (r, g, b))
# Ocean in HYP_50M_SR is white: alpha (computed pre-grade above) makes it
# transparent so the game's ocean colour shows through; land stays opaque.
out = Image.fromarray(np.dstack([np.asarray(crop), alpha]).astype(np.uint8), 'RGBA')
out.save(sys.argv[2], quality=78, method=4)
print('relief written', out.size)
`;
    const r = spawnSync('python3', ['-c', py, zipPath, path.join(ROOT, 'src/relief.webp')],
      { encoding: 'utf8', timeout: 240000 });
    log('relief:', (r.stdout || '').trim(), (r.stderr || '').trim().slice(0, 400));
    if (r.status !== 0) console.warn('relief generation failed; keeping existing src/relief.webp if any');
  } catch (e) {
    console.warn('relief step skipped:', e.message);
  }
}
log('done in', ((Date.now() - t0) / 1000).toFixed(1), 's');
