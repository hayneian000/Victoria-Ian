// Victoria-Ian UI: map rendering, panels, game loop, modals.
// Codes against docs/SPEC.md APIs. Every optional API is typeof-guarded so a
// missing/renamed function degrades to a toast instead of a hard crash.
// No DOM access at module top level: importing this file in Node is safe.

import * as MAPGEO from './mapgeo.js';
import { createPauseMachine, modalOpened, modalClosed, userToggled, resetPauseMachine }
  from './pause-state.js';
import { pickerHtml } from './picker.js';
import { NATION_LABEL_FADES, nationLabelTier, labelOpacityAtK } from './maplabels.js';

const SAVE_KEY = 'victoria-ian-save';
const SPEED_DAYS_PER_SEC = [0, 2, 5, 10, 18, 30]; // index = speed 0..5
const FEATURED = ['WAL', 'MOL'];
// 1836 flavour majors: the European powers plus USA/QIN/JPN. Formables
// (GER/ITA/ROM/...) are never listed here; they appear only once alive.
const GREAT_POWERS = ['GBR', 'FRA', 'PRU', 'AUS', 'RUS', 'OTT', 'SPA', 'USA', 'QIN', 'JPN'];
const MAJOR_CAPITAL_NATIONS = new Set([...GREAT_POWERS, 'WAL', 'MOL', 'BRA', 'MEX', 'EGY', 'ETH', 'IRN']);
// Nation-select region buckets. Unknown ids fall back to capital lon/lat.
const REGION_NATIONS = {
  americas: new Set(['USA', 'MEX', 'TEX', 'BRA', 'ARG', 'CHL', 'PER', 'BOL', 'PRY', 'URY', 'COL', 'VEN', 'ECU', 'CAN', 'CSA', 'GTM', 'CRI', 'NIC', 'HND', 'SLV', 'DOM', 'HTI', 'CUB', 'PRG']),
  asia: new Set(['QIN', 'JPN', 'IND', 'PRI', 'SIA', 'IRN', 'AFG', 'KOR', 'VIE', 'BUR', 'NPL', 'BTN', 'TIB', 'MNG', 'KHM', 'LAO', 'MYS', 'IDN', 'PHL', 'LKA', 'BKH', 'KHI']),
  africa: new Set(['ETH', 'ZUL', 'TRV', 'MOR', 'SOK', 'LBR', 'EGY', 'TUN', 'ALG', 'LBY', 'SDN', 'OMA', 'SAU', 'YEM', 'IRQ', 'SYR', 'JOR', 'LEB', 'ISR', 'PAL', 'KUW', 'QAT', 'BHR', 'UAE', 'MAD', 'MOZ', 'AGO', 'ZAN', 'MLI', 'NGR', 'GHA', 'SEN', 'CIV', 'CMR', 'CON', 'KEN', 'UGA', 'TZA', 'RWA', 'BDI', 'SOM', 'ERI', 'DJI', 'BEN', 'BFA', 'NER', 'TCD', 'CAF', 'GAB', 'ZMB', 'ZWE', 'BWA', 'NAM', 'SWZ', 'LSO', 'MWI', 'MRT', 'GIN', 'SLE', 'TGO']),
  europe: new Set(['GBR', 'FRA', 'PRU', 'AUS', 'RUS', 'OTT', 'SPA', 'POR', 'NLD', 'BEL', 'SWE', 'DEN', 'SWI', 'SAR', 'SIC', 'PAP', 'TUS', 'BAV', 'SAX', 'HAN', 'WUR', 'GRE', 'SRB', 'MNE', 'WAL', 'MOL', 'NOR', 'FIN', 'POL', 'LUX', 'AND', 'MON', 'LIE', 'SMR', 'CYP', 'MLT', 'ISL', 'IRE', 'CRO', 'BIH', 'SVK', 'CZE', 'HUN', 'UKR', 'BLR', 'LTU', 'LVA', 'EST', 'GEO', 'ARM', 'AZE']),
};
// Never offered at nation select: uncolonized peoples + formables, unless
// one is actually alive with land in a loaded game.
const UNPLAYABLE_NATIONS = new Set(['UNC', 'CSA', 'TPG', 'MAH', 'ROM', 'GER', 'ITA', 'BUL', 'ALB']);
/* World map space: 1800x900, x=(lon+168)/360*1800, y=(72-lat)/135*900.
   (lon -168..192, lat 72..-63; the Americas sit left, Asia right.) */
const MAP_W = 1800; const MAP_H = 900;
const MIN_ZOOM = 0.55; const MAX_ZOOM = 36;
const lonToX = (lon) => (lon + 168) / 360 * MAP_W;
const latToY = (lat) => (72 - lat) / 135 * MAP_H;
const xToLon = (x) => x / MAP_W * 360 - 168;
const yToLat = (y) => 72 - y / MAP_H * 135;
// Region jump boxes in lon/lat; converted through the projection above.
const REGION_BOXES = {
  world: { lon: [-168, 192], lat: [-63, 72], label: 'World' },
  romania: { lon: [19.8, 30.8], lat: [42.6, 49.6], label: 'Romania' },
  europe: { lon: [-12, 45], lat: [34.5, 70.5], label: 'Europe' },
  americas: { lon: [-168, -34], lat: [-40, 67], label: 'Americas' },
  asia: { lon: [44, 180], lat: [-11, 71], label: 'Asia' },
  africa: { lon: [-19, 55], lat: [-35.5, 37.5], label: 'Africa' },
};
const ROMANIAN_OWNERS = new Set(['WAL', 'MOL', 'ROM']);
const PROFESSION_COLORS = {
  farmers: '#8aa653', laborers: '#b08954', craftsmen: '#c97b3f', clerks: '#5b7fa6',
  capitalists: '#8e5aa8', aristocrats: '#a8432f', bureaucrats: '#4a7a8c',
  soldiers: '#6b4e2e', clergy: '#d9c26a', slaves: '#555555',
};
const CULTURE_COLORS = {
  romanian: '#2e6fb0', hungarian: '#4a8c4a', german_saxon: '#8c8c8c', german: '#7a7a7a',
  szekler: '#6aa84f', jewish: '#c9a227', roma: '#a86a9e', ukrainian: '#d9b83f',
  bulgarian: '#3f8c6a', turkish: '#a8432f', greek: '#3f6fb0', serbian: '#7a3f8c',
  polish: '#c04a6a', russian: '#5a8c5a', french: '#3f4a9e', italian: '#2e8c5a',
  spanish: '#c98a2e', british: '#9e2e3f', dutch: '#e07b2e', swedish: '#2e6a9e',
  austrian: '#b0a08c', czech: '#8c6a4a', croatian: '#6a4a8c', slovak: '#9e8c4a',
  american: '#3f5a9e', mexican: '#2e7a4a', brazilian: '#3a9e5a', argentine: '#6ab0d8',
  chilean: '#a83a3a', peruvian: '#c04a3a', colombian: '#d8b83f', venezuelan: '#7a3a8c',
  canadian: '#b03a3a', texan: '#8c5a2e', chinese: '#c9a227', han: '#c9a227', manchu: '#7a6a3a',
  japanese: '#b03a4a', korean: '#4a7ab0', indian: '#e07b2e', sikh: '#e09a2e', bengali: '#4a9e6a',
  persian: '#2e8c7a', afghan: '#5a7a4a', siamese: '#c95a7a', thai: '#c95a7a', vietnamese: '#8c9e3a',
  burmese: '#a86a3a', arab: '#c9b078', egyptian: '#b08c4a', ethiopian: '#4a8c4a', amhara: '#5a9e5a',
  zulu: '#6a4a2e', sokoto: '#3a6a5a', moroccan: '#a83a2e', native_american: '#9e6a3a',
  indigenous: '#8c7a5a', african: '#7a5a3a', maori: '#3a7a6a', aboriginal: '#a85a2e',
  portuguese: '#3a7a5a', norwegian: '#3a5a8c', danish: '#b04a4a', finnish: '#5a8ab0',
  chinese_han: '#c9a227', indian_hindu: '#e07b2e', indian_muslim: '#3f8c6a',
  irish: '#2e8c4a', albanian: '#a83a3a', armenian: '#7a4a8c', basque: '#3a7a4a',
  belarusian: '#6a9e5a', berber: '#c98a4a', boer: '#8c6a3a', bolivian: '#4a9e6a',
  bosnian: '#4a6a9e', caribbean: '#3a9e8c', catalan: '#c94a3a', congolese: '#5a7a3a',
  ecuadorian: '#d8b83f', filipino: '#b05a7a', georgian: '#8c3a5a', hausa: '#7a9e4a',
  kurdish: '#c97b3f', latvian: '#9e3a4a', lithuanian: '#3a8c5a', malagasy: '#a86a4a',
  malay: '#4a8c7a', mongol: '#9e7a3a', paraguayan: '#5a8c9e', slovenian: '#6a7a9e',
  swahili: '#8c9e4a', tibetan: '#b08c3a', uyghur: '#7a5a9e', yoruba: '#9e5a3a',
  african_enslaved: '#6a5a4a', ainu: '#7a8c8c',
};
const TERRAIN_COLORS = {
  plains: '#cfe0a8', farmland: '#d8e2a0', hills: '#c9b078', mountains: '#9a8a7a',
  forest: '#7fa86a', marsh: '#9ab8a0', desert: '#e6d29a', steppe: '#dcc98f',
  coast: '#bcd8c8', urban: '#c8a888', jungle: '#4a7a44', tundra: '#c8d0c0',
  savanna: '#dcc27a', rainforest: '#3f7a4a', wetlands: '#8ab8a0', highlands: '#b8a078',
};
const SVG_NS = 'http://www.w3.org/2000/svg';

/* ---------------- generic helpers ---------------- */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
export function fmt(v, digits = 0) {
  if (!isNum(v)) return '—';
  return v.toLocaleString('en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
export function fmtSigned(v, digits = 0) {
  if (!isNum(v)) return '—';
  return (v > 0 ? '+' : '') + fmt(v, digits);
}
// Values that may be 0..1 or 0..100 depending on module -> percent 0..100.
export const pct = (v) => (!isNum(v) ? 0 : clamp(Math.abs(v) <= 1.5 ? v * 100 : v, 0, 100));
export const titleCase = (s) => String(s || '').replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
// Normalize object-map or array collections to [id, value] pairs.
export function entriesOf(coll) {
  if (!coll) return [];
  if (Array.isArray(coll)) return coll.map((v, i) => [String(v?.id ?? i), v]);
  if (typeof coll === 'object') return Object.entries(coll);
  return [];
}
export function getOf(coll, id) {
  if (!coll || id == null) return undefined;
  if (Array.isArray(coll)) return coll.find((v) => v && String(v.id) === String(id));
  return coll[id];
}
/* ---------------- custom picker option builders (round 5) ----------------
   Every former native select element now renders pickerHtml() (src/picker.js):
   flag/icon + name + detail on the trigger, 2-4 stats per option row.
   Choosing dispatches the same bubbling 'change' (data-bind + .value)
   the select element used to, so handleBind() below is unchanged. */
function attitudeText(id, player) {
  if (!player || id === player) return '';
  try { return diplo().attitudeOf(G.state, id, player) || ''; } catch { return ''; }
}
// Nation options from rankings() rows: era flag, rank, prestige/GDP/pop,
// plus relations + attitude toward the player when there is one.
function nationPickOptions(rows, player) {
  return rows.map((r) => {
    const rel = player && r.id !== player ? relation(player, r.id) : null;
    const att = attitudeText(r.id, player);
    return {
      value: r.id, label: nationName(r.id), iconHtml: flagHtml(r.id, 30, G.state?.date?.y),
      group: r.rank <= 8 ? 'Great Powers' : 'Other nations',
      detail: `#${r.rank}${r.rank <= 8 ? ' · Great Power' : ''}${att ? ` · ${att}` : ''}`,
      stats: [
        { k: 'prestige', v: fmt(r.prestige) },
        { k: 'GDP', v: `£${fmt(r.gdp)}k` },
        { k: 'pop', v: `${fmt(r.pop)}k` },
        ...(rel !== null ? [{ k: 'relations', v: fmtSigned(rel), tone: rel < 0 ? 'neg' : 'pos' }] : []),
      ],
      note: [nationDef(r.id).govType, nationDef(r.id).leader].filter(Boolean).join(' · '),
      searchText: r.id,
    };
  });
}
function shade(hex, f) { // f<1 darker, >1 lighter
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return hex || '#b8a888';
  const n = parseInt(m[1], 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
    .map((c) => clamp(Math.round(f < 1 ? c * f : c + (255 - c) * (f - 1)), 0, 255));
  return '#' + ch.map((c) => c.toString(16).padStart(2, '0')).join('');
}
function scaleColor(v, lo, hi, cLo, cHi) { // log-ish interpolation between two hex colors
  const t = clamp((Math.log1p(Math.max(0, v)) - Math.log1p(lo)) /
    Math.max(0.001, Math.log1p(hi) - Math.log1p(lo)), 0, 1);
  const parse = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const a = parse(cLo); const b = parse(cHi);
  return '#' + a.map((c, i) => Math.round(c + (b[i] - c) * t).toString(16).padStart(2, '0')).join('');
}

/* ---------------- UI state ---------------- */
const G = {
  api: null, state: null, paused: true, speed: 2,
  selectedProvince: null, selectedArmy: null, selectedBattle: null,
  mapMode: 'political', activeTab: 'province', moveMode: false,
  view: { x: 0, y: 0, k: 1 }, gdpHistory: [], knownWarIds: new Set(),
  modalOpen: false, modalKind: null, pauseMachine: createPauseMachine(), pmPreview: null,
  buildingsTab: 'urban', expandedBuilding: null, buildingDetail: null, detailTab: 'info',
  pmPreviewNation: null, ownershipOpen: null, savedPanelScroll: null, restorePanelScroll: null,
  gameOverShown: false, tickAcc: 0, lastMapRender: 0,
  lastPanelRender: 0, panelDirty: true, diplomacyTarget: null, warGoalType: 'annex_state',
  warGoalState: '', tradeForm: { good: '', partner: '', importing: true },
  provEls: new Map(), // provinceId -> {poly, overlay, label}
  drag: null, loopTimer: null, warnedNoEngine: false,
  inspectedNation: null, historyCollapsed: false, lastHistoryRender: 0,
  lastLogCount: 0, gdpNation: null, nationSearch: '', activeRegion: null,
  viewAnim: null, lastZoomK: 0, armySig: '', battleSig: '', legendMode: null,
  peaceSelection: {}, outlinerCollapsed: false, lastOutlinerRender: 0, outlinerSig: '',
  provCache: null, provCacheKey: '', defCache: null, defCacheSrc: null,
  flavorTipIdx: null, flavorQuoteIdx: null, flavorWordIdx: null, flavorTimer: null,
  eventDefCache: null, eventDefCacheSrc: null, headlineToasted: new Set(),
  sheetState: 'peek', topMenuOpen: false, uiComfortable: false,
  mapAnim: true, mapAnimReduced: false, mapLifeSig: '', seasonSig: '',
  decisionFilter: 'all', decisionSearch: '', diploPickerOpen: false, diploSearch: '',
  statHistory: {}, lastStatSnapDay: -999,
  pointers: new Map(), pinch: null, longPressTimer: null, lastTap: null,
};
/* Round 3 responsive helpers. Mobile layout = narrow viewport, or a short
   coarse-pointer viewport (landscape phone). Matches styles.css queries. */
const isMobileLayout = () => typeof window !== 'undefined' &&
  (window.innerWidth <= 860 ||
    (window.innerHeight <= 520 && window.matchMedia?.('(pointer: coarse)').matches));
const isCoarsePointer = () => typeof window !== 'undefined' &&
  !!window.matchMedia?.('(pointer: coarse)').matches;
function setSheet(state) {
  G.sheetState = ['peek', 'half', 'full'].includes(state) ? state : 'peek';
  document.body.classList.toggle('sheet-half', G.sheetState === 'half');
  document.body.classList.toggle('sheet-full', G.sheetState === 'full');
  const panel = document.querySelector('#sidePanel');
  if (panel) panel.style.removeProperty('--sheet-h');
  const title = document.querySelector('#sheetTitle');
  if (title) title.textContent = G.sheetState === 'peek' ? 'Panels — tap to open' : 'Panels';
}
/* Bottom-sheet drag: pointer drag on the handle resizes the sheet live,
   release snaps to peek/half/full. A plain tap falls through to the
   sheet-toggle click action (cycle). */
function wireSheetDrag() {
  const handle = document.querySelector('#sheetHandle');
  const panel = document.querySelector('#sidePanel');
  if (!handle || !panel || handle.dataset.wired) return;
  handle.dataset.wired = '1';
  let drag = null;
  handle.addEventListener('pointerdown', (e) => {
    if (!isMobileLayout()) return;
    drag = { y: e.clientY, h: panel.getBoundingClientRect().height, moved: false };
    handle.setPointerCapture?.(e.pointerId);
  });
  handle.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dy = drag.y - e.clientY; // drag up = taller sheet
    if (Math.abs(dy) > 8) { drag.moved = true; document.body.classList.add('sheet-dragging'); }
    if (drag.moved) {
      const h = clamp(drag.h + dy, 96, window.innerHeight * 0.94);
      panel.style.setProperty('--sheet-h', `${h}px`);
    }
  });
  const end = () => {
    if (!drag) return;
    const wasDrag = drag.moved;
    const h = panel.getBoundingClientRect().height;
    drag = null;
    document.body.classList.remove('sheet-dragging');
    if (wasDrag) {
      G.sheetDragged = true; // suppress the click that follows
      const vh = window.innerHeight;
      setSheet(h < vh * 0.28 ? 'peek' : h < vh * 0.68 ? 'half' : 'full');
    }
  };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
}
function openPanelSheet(state = 'half') {
  const panel = document.querySelector('#sidePanel');
  if (panel) panel.hidden = false;
  const expand = document.querySelector('#expandBtn');
  if (expand) expand.hidden = true;
  if (isMobileLayout()) setSheet(state);
}
const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => [...(root || document).querySelectorAll(sel)];

/* ---------------- data accessors (defensive) ---------------- */
const data = () => G.api?.data || {};
const sim = () => G.api?.sim || {};
const mil = () => G.api?.military || {};
const ev = () => G.api?.events || {};
const diplo = () => G.api?.diplomacy || {};
const nationDef = (id) => getOf(data().NATIONS, id) || {};
const nationState = (id) => (G.state ? getOf(G.state.nations, id) : undefined) || {};
const nationName = (id) => nationState(id).name || nationDef(id).name || id || '—';
const nationColor = (id) => nationState(id).color || nationDef(id).color || '#b8a888';

/* ---------------- flavor (optional module, like diplomacy) ----------------
   src/flavor.js is pure data; every read goes through these guards so a
   missing/renamed export degrades to no flavor, never a crash. Picks are
   deterministic (seeded hash) so re-renders never flicker. */
const flavor = () => G.api?.flavor || {};
const flavorArr = (key) => (Array.isArray(flavor()[key]) ? flavor()[key].filter(Boolean) : []);
const flavorObj = (key) => {
  const v = flavor()[key];
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
};
const flavorStr = (key, id) => {
  const v = flavorObj(key)[id];
  return typeof v === 'string' && v ? v : '';
};
function flavorHash(str) {
  let h = 2166136261;
  const s = String(str ?? '');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function flavorPick(list, seed) {
  return list.length ? list[flavorHash(seed) % list.length] : null;
}
// Fill {nation}/{other}/{place}/{leader}; callers supply what they know and
// templates needing an unknown {other} are filtered out before picking.
function fillFlavor(template, values = {}) {
  const fallback = { nation: 'the nation', other: 'the other power',
    place: 'the capital', leader: 'the government' };
  return String(template).replace(/\{(\w+)\}/g,
    (m, k) => (values[k] != null && values[k] !== '' ? String(values[k]) : (fallback[k] ?? m)));
}
function capitalName(nationId) {
  const cap = nationState(nationId).capital || nationDef(nationId).capital;
  return cap ? (provinceDef(cap).name || prov(cap).name || 'the capital') : 'the capital';
}
function headlineValues(nationId, otherId, place) {
  const nation = nationId && nationId !== 'any' ? nationId : (G.state?.player || focusNation());
  return {
    nation: nation ? nationName(nation) : 'the nation',
    other: otherId ? nationName(otherId) : null,
    place: place || (nation ? capitalName(nation) : 'the capital'),
    leader: (nation && nationDef(nation).leader) || 'the government',
  };
}
function headlineForCategory(category, { nation = null, other = null, place = null, seed = '' } = {}) {
  const templates = flavorObj('EVENT_HEADLINES')[category];
  if (!Array.isArray(templates) || !templates.length) return null;
  const values = headlineValues(nation, other, place);
  const usable = templates.filter((t) => typeof t === 'string' &&
    (values.other || !t.includes('{other}')));
  const picked = flavorPick(usable, `${category}|${seed}|${nation || ''}|${other || ''}`);
  return picked ? fillFlavor(picked, values) : null;
}
function eventDefById(id) {
  const src = ev().EVENTS;
  if (!Array.isArray(src)) return null;
  if (G.eventDefCacheSrc !== src) {
    G.eventDefCacheSrc = src;
    G.eventDefCache = new Map(src.filter((e) => e && e.id).map((e) => [String(e.id), e]));
  }
  return G.eventDefCache.get(String(id)) || null;
}
// Sim-generated log titles that count as major even without an event def.
const MAJOR_LOG_TITLES = /^(abolition|bankruptcy|colony founded)$| formed$| opened$/i;
function isMajorLogEntry(entry) {
  if (!entry) return false;
  if (entry.major) return true;
  const def = entry.eventId ? eventDefById(entry.eventId) : null;
  if (def) return !!def.major;
  return MAJOR_LOG_TITLES.test(String(entry.title || ''));
}
// Map a major log entry to a newspaper-headline category by id/title.
// Returns null when no category honestly fits (better no headline than a
// wrong one, e.g. a battle report dressed as a declaration of war).
function headlineCategory(entry, def) {
  const hay = `${entry.eventId || ''} ${def?.id || ''} ${entry.title || ''}`.toLowerCase();
  if (/jewish_emancipation|plevna|grivita|sectional_crisis|opium_prohibition|perry|memorandum/.test(hay)) return null;
  if (/famine|blight/.test(hay)) return 'famine';
  if (/treaty|congress|convention|guadalupe|black_sea|armistice|civil_war_outcome|war decided/.test(hay)) return 'peace';
  if (/unification|double_election|empire_proclaimed|ngc_formation|confederation|kingdom_1881|unions_1918|south_german|italy is made|german empire|porta_pia|rome_1870|emergence| formed$/.test(hay)) return 'unification';
  if (/adwa|congo|colon|scramble|protectorate|annexation|occupation_egypt|expedition/.test(hay)) return 'colonial';
  if (/suez|oil|railway|canal|bankrupt|panic|grain boom|gold|diamonds| opened$/.test(hay)) return 'economy';
  if (/revolution|revolt|rebellion|secession|commune|coup|1848|chartist|taiping|mahdi|uprising|abdication|metternich falls|empire falls|republic, again|third republic|defeat_republic|resistance/.test(hay)) return 'revolution';
  if (/\bwars?\b|invasion|intervention|intervene|ultimatum|offensive|hostilities|austro_prussian/.test(hay)) return 'war_declared';
  if (/reform|emancipat|abolish|abolition|constitution|secular|land_reform|tanzimat|ausgleich|meiji|moderniz|self_strengthening|organic_statutes|repeal|golden law|la_reforma|reconstruction|westernization|bakufu/.test(hay)) return 'reform';
  return null;
}
function headlineForEntry(entry) {
  if (!entry || !isMajorLogEntry(entry)) return null;
  const def = entry.eventId ? eventDefById(entry.eventId) : null;
  const category = headlineCategory(entry, def);
  if (!category) return null;
  // Colony/canal entries name the place in their text/title, not the capital.
  let place = null;
  const colonized = /colonized (.+?)\.?$/i.exec(String(entry.text || ''));
  if (colonized) place = colonized[1];
  else if (/suez/i.test(entry.title || '')) place = 'Suez';
  else if (/panama/i.test(entry.title || '')) place = 'Panama';
  return headlineForCategory(category, { nation: entry.nation, place,
    seed: entry.eventId || entry.title || '' });
}
// Toast a headline once per event (observer resolution and the tick loop
// both see the same log entry; the set keeps it to a single toast).
function toastHeadline(entry, prefix = '🗞 ') {
  const headline = headlineForEntry(entry);
  if (!headline) return false;
  const key = `${entry.day ?? ''}|${entry.eventId || entry.title || ''}|${entry.nation || ''}`;
  if (G.headlineToasted.has(key)) return true;
  if (G.headlineToasted.size > 500) G.headlineToasted.clear();
  G.headlineToasted.add(key);
  toast(prefix + headline);
  return true;
}
const normalizeName = (s) => String(s || '').toLowerCase()
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/\([^)]*\)/g, ' ').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
// Leader bio for a nation: exact name match with the shown leader first,
// else the first figure alive and at least ~16 in the current year (file
// order = prominence; the ~16 lets a young Bălcescu appear for 1836
// Wallachia), labelled as a notable figure rather than pretending they rule.
function leaderBioFor(nationId) {
  const bios = entriesOf(flavorObj('LEADER_BIOS'))
    .map(([, b]) => b).filter((b) => b && b.nation === nationId && b.bio);
  if (!bios.length) return null;
  const leader = normalizeName(nationDef(nationId).leader);
  if (leader && leader !== '—') {
    const exact = bios.find((b) => {
      const name = normalizeName(b.name);
      return name && (name === leader || name.startsWith(leader + ' ') ||
        leader.startsWith(name + ' ') || name.includes(' ' + leader));
    });
    if (exact) return { bio: exact, isLeader: true };
  }
  const year = G.state?.date?.y || 1836;
  const aliveAdult = bios.find((b) => {
    const years = String(b.years || '').match(/\d{4}/g);
    if (!years || years.length < 2) return false;
    return Number(years[0]) + 16 <= year && year <= Number(years[years.length - 1]);
  });
  return aliveAdult ? { bio: aliveAdult, isLeader: false } : null;
}
function leaderBioHtml(nationId) {
  const found = leaderBioFor(nationId);
  if (!found) return '';
  const { bio, isLeader } = found;
  return `<div class="history-note flavor-note leader-bio">
    <span class="hist-head">${isLeader ? '👤 Leader biography' : '👤 Notable figure of the era'} — ${esc(bio.name)}${bio.years ? ` (${esc(bio.years)})` : ''}</span>
    ${esc(bio.bio)}</div>`;
}
// One flavor line for a battle, chosen by outcome first (a rout is the
// story), then terrain, then army composition. Deterministic per battle.
function battleFlavorLine(b, p) {
  const pools = flavorObj('BATTLE_FLAVOR');
  if (!b || !Object.keys(pools).length) return '';
  const mods = (b.modifiers || []).join(' ').toLowerCase();
  const terrain = String(p?.terrain || '').toLowerCase();
  const attOrg = isNum(b.attOrg) ? b.attOrg : 100;
  const defOrg = isNum(b.defOrg) ? b.defOrg : 100;
  const brigades = [...(b.attackerArmies || []), ...(b.defenderArmies || [])]
    .map((id) => armiesList().find((a) => String(a.id) === String(id)))
    .filter(Boolean).flatMap((a) => a.brigades || []);
  const countType = (re) => brigades.filter((br) => re.test(String(br.type || ''))).length;
  let category;
  if (b.naval || /sea|ocean/.test(terrain)) category = 'naval';
  else if (Math.min(attOrg, defOrg) < 25 && Math.abs(attOrg - defOrg) > 35) category = 'rout';
  else if (p?.pass || (p?.passes || []).length || terrain === 'mountains' || /pass|mountain/.test(mods)) category = 'mountain_pass';
  else if (/river/.test(mods) || p?.river || (p?.rivers || []).length) category = 'river_crossing';
  else if ((p?.fort || 0) >= 2) category = 'siege';
  else if (attOrg < 45 && defOrg > attOrg + 20) category = 'heroic_defense';
  else if (countType(/cavalry|hussar|dragoon|cuirassier/) >= 2 && /plains|coast|steppe|farmland/.test(terrain)) category = 'cavalry_charge';
  else if (countType(/artillery/) >= 2) category = 'artillery_duel';
  else if ((p?.fort || 0) >= 1) category = 'siege';
  else if (terrain === 'plains' || terrain === 'coast') category = 'cavalry_charge';
  else category = 'heroic_defense';
  const pool = Array.isArray(pools[category]) ? pools[category] : [];
  const line = flavorPick(pool, `battle|${b.id}|${b.province}|${category}`);
  return line ? fillFlavor(line, { place: p?.name || 'the field' }) : '';
}
function battleFlavorHtml(b, p) {
  const line = battleFlavorLine(b, p);
  return line ? `<p class="battle-flavor">🗞 ${esc(line)}</p>` : '';
}
function provinceDefs() {
  const src = data().PROVINCES;
  if (G.defCache && G.defCacheSrc === src) return G.defCache;
  G.defCache = entriesOf(src).map(([id, p]) => ({ id, ...p }));
  G.defCacheSrc = src;
  return G.defCache;
}
const provinceDef = (id) => getOf(data().PROVINCE_BY_ID, id) || getOf(data().PROVINCES, id) || {};
function provinceState(id) { return (G.state ? getOf(G.state.provinces, id) : undefined) || {}; }
// Merged view: static def under live state.
function prov(id) {
  const d = provinceDef(id); const s = provinceState(id);
  return { ...d, ...s, id: String(id), owner: s.owner || d.owner1836 || d.owner,
    controller: s.controller || s.owner || d.owner1836 || d.owner,
    x: isNum(s.x) ? s.x : d.x, y: isNum(s.y) ? s.y : d.y,
    name: s.name || d.name || String(id) };
}
function invalidateProvCache() { G.provCache = null; G.provCacheKey = ''; }
// Merged province list, cached per state/day (owners & pops move weekly;
// refreshAll/tickDays invalidate explicitly so actions show immediately).
function allProvinces() {
  const key = G.state ? `${G.state.day ?? 0}|${G.state.date?.y}-${G.state.date?.m}-${G.state.date?.d}` : 'defs';
  if (G.provCache && G.provCacheKey === key && G.provCacheState === G.state) return G.provCache;
  const ids = new Set(provinceDefs().map((p) => String(p.id)));
  if (G.state) for (const [id] of entriesOf(G.state.provinces)) ids.add(String(id));
  G.provCache = [...ids].map(prov).filter((p) => isNum(p.x) && isNum(p.y));
  G.provCacheKey = key; G.provCacheState = G.state;
  return G.provCache;
}
function provincesOfNation(nationId) {
  if (G.state && typeof sim().provincesOf === 'function') {
    try {
      const r = sim().provincesOf(G.state, nationId);
      if (Array.isArray(r) && r.length) return r.map((p) => (typeof p === 'string' ? prov(p) : prov(p.id)));
    } catch { /* fall through */ }
  }
  return allProvinces().filter((p) => p.owner === nationId);
}
function armiesList() { return G.state ? entriesOf(G.state.armies).map(([id, a]) => ({ id, ...a })) : []; }
function fleetsList() { return G.state ? entriesOf(G.state.fleets).map(([id, f]) => ({ id, ...f })) : []; }
function warsList() { return G.state && Array.isArray(G.state.wars) ? G.state.wars : []; }
function battlesList() { return G.state ? entriesOf(G.state.battles).map(([id, b]) => ({ id, ...b })) : []; }
function cultureShares(p) {
  if (p.cultures && typeof p.cultures === 'object' && Object.keys(p.cultures).length) return p.cultures;
  if (p.culture) return { [p.culture]: 1 };
  return {};
}
function majorityCulture(p) {
  const s = cultureShares(p);
  let best = null; let bestV = -1;
  for (const [k, v] of Object.entries(s)) if (isNum(v) && v > bestV) { best = k; bestV = v; }
  return best;
}
function isRomanianProvince(p) {
  if (ROMANIAN_OWNERS.has(p.owner) || p.romanian || p.region === 'romania') return true;
  const share = cultureShares(p).romanian;
  return isNum(share) && share >= 0.25;
}
function buildingLevels(p) {
  return Object.values(p.buildings || {}).reduce((sum, b) => sum + (isNum(b?.level) ? b.level : 0), 0);
}
function fallbackStats(nationId) {
  const provs = G.state ? provincesOfNation(nationId)
    : provinceDefs().filter((p) => (p.owner1836 || p.owner) === nationId);
  const n = nationState(nationId); const d = nationDef(nationId);
  const pop = provs.reduce((s, p) => s + (isNum(p.pop) ? p.pop : 0), 0);
  const industry = provs.reduce((s, p) => s + buildingLevels(p), 0);
  const brigades = armiesList().filter((a) => a.nation === nationId)
    .reduce((s, a) => s + (a.brigades?.length || 0), 0);
  const prestige = isNum(n.prestige) ? n.prestige : (isNum(d.prestige) ? d.prestige : 0);
  return {
    id: nationId, name: nationName(nationId), pop,
    gdp: isNum(n.gdp) ? n.gdp : Math.round(pop * 0.6 + industry * 40),
    treasury: isNum(n.treasury) ? n.treasury : (d.treasury ?? 0),
    weeklyBalance: isNum(n.weeklyBalance) ? n.weeklyBalance : 0,
    prestige, militaryScore: brigades * 3, industryScore: industry * 2,
    totalScore: prestige + industry * 2 + brigades * 3,
    sol: isNum(n.solAvg) ? n.solAvg : 10, radicals: isNum(n.radicals) ? n.radicals : 0,
    literacy: isNum(n.literacy) ? n.literacy : 0, provinces: provs.length, brigades, industry,
  };
}
function stats(nationId) {
  if (G.state && typeof sim().nationStats === 'function') {
    try {
      const s = sim().nationStats(G.state, nationId);
      if (s && typeof s === 'object') return { ...fallbackStats(nationId), ...s, id: nationId };
    } catch { /* fallback below */ }
  }
  return fallbackStats(nationId);
}
function rankings() {
  if (G.state && typeof sim().rankings === 'function') {
    try {
      const r = sim().rankings(G.state);
      if (Array.isArray(r) && r.length) {
        return r.map((s, i) => ({ ...fallbackStats(s.id || s.nation), ...s, id: s.id || s.nation, rank: s.rank || i + 1 }))
          .filter((row) => row.id !== 'UNC' && row.provinces > 0)
          .map((row, i) => ({ ...row, rank: i + 1 }));
      }
    } catch { /* fallback below */ }
  }
  const ids = entriesOf(data().NATIONS).map(([id]) => id)
    .filter((id) => id !== 'UNC' && (!G.state || nationState(id).alive !== false));
  return ids.map((id) => stats(id)).filter((row) => row.provinces > 0)
    .sort((a, b) => (b.totalScore || 0) - (a.totalScore || 0))
    .map((s, i) => ({ ...s, rank: i + 1 }));
}
function dateText() {
  if (!G.state) return '1 January 1836';
  if (typeof sim().dateString === 'function') {
    try { const s = sim().dateString(G.state); if (s) return String(s); } catch { /* fallback */ }
  }
  const d = G.state.date || { y: 1836, m: 1, d: 1 };
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];
  return `${d.d} ${months[clamp((d.m || 1) - 1, 0, 11)]} ${d.y}`;
}
function relation(a, b) {
  const r = G.state?.relations || {};
  const v = r[`${a}|${b}`] ?? r[`${b}|${a}`];
  return isNum(v) ? v : 0;
}
function atWarWith(a, b) {
  if (typeof mil().atWar === 'function') {
    try { return !!mil().atWar(G.state, a, b); } catch { /* fallback */ }
  }
  return warsList().some((w) =>
    (w.attackers?.includes(a) && w.defenders?.includes(b)) ||
    (w.attackers?.includes(b) && w.defenders?.includes(a)));
}


/* ---------------- world systems: colonization / slavery / migration / Suez
   All shapes are probed defensively: the sim may expose these as state
   fields (state.suezOpen, state.migrationStats, province.colonization...),
   per-nation fields, or API functions. Missing data renders as a muted
   "not yet" note, never a crash. */
function isUncolonized(p) {
  if (!p) return false;
  return p.owner === 'UNC' || p.uncolonized === true || p.colonizable === true ||
    nationDef(p.owner).uncolonized === true;
}
function colonizationEntry(provinceId) {
  // Find an in-progress colonization of this province, wherever it lives.
  const pools = [G.state?.colonizationQueue, G.state?.colonies, G.state?.colonization,
    nationState(focusNation()).colonizationQueue, nationState(focusNation()).colonies];
  for (const pool of pools) {
    for (const [, e] of entriesOf(pool)) {
      if (e && String(e.province ?? e.provinceId ?? e.target ?? '') === String(provinceId)) return e;
    }
  }
  const p = prov(provinceId);
  if (p.colonization && typeof p.colonization === 'object') return p.colonization;
  if (p.colony && typeof p.colony === 'object') return p.colony;
  return null;
}
function colonizationInfo(p) {
  const entry = colonizationEntry(p.id);
  const player = focusNation();
  let cost = entry?.cost ?? p.colonizationCost ?? p.colonyCost;
  let resistance = entry?.resistance ?? p.nativeResistance ?? p.resistance ?? p.colonizationResistance;
  for (const [fn, set] of [[sim().colonizationCost, (v) => { cost = v; }],
    [sim().colonizationResistance, (v) => { resistance = v; }]]) {
    if (typeof fn === 'function') {
      try { const v = fn(G.state, player, p.id); if (isNum(v)) set(v); } catch { /* keep field value */ }
    }
  }
  let progress = entry?.progress;
  if (isNum(progress) && isNum(entry?.months) && entry.months > 0) progress /= entry.months;
  else if (isNum(progress) && isNum(entry?.cost) && entry.cost > 0 && progress > 1.5) progress /= entry.cost;
  if (!isNum(cost) && isUncolonized(p)) {
    cost = Math.round(160 + (p.pop || 0) * 0.09 + (resistance ?? p.resistance ?? 30) * 3.2);
  }
  return { entry, cost: isNum(cost) ? cost : null,
    resistance: isNum(resistance) ? resistance : null,
    progress: isNum(progress) ? clamp(progress <= 1.5 ? progress : progress / 100, 0, 1) : null,
    by: entry?.nation || entry?.owner || entry?.colonizer || null };
}
function slaveryInfo(nationId) {
  const n = nationState(nationId);
  const group = getOf(data().LAW_GROUPS, 'slavery');
  const lawId = n.laws?.slavery || n.slaveryLaw || nationDef(nationId).startingLaws?.slavery || null;
  const laws = Array.isArray(group?.laws) ? group.laws : entriesOf(group?.laws).map(([id, l]) => ({ id, ...l }));
  const law = laws.find((l) => String(l.id) === String(lawId));
  let slaves = 0; let pop = 0;
  for (const prov2 of provincesOfNation(nationId)) {
    pop += isNum(prov2.pop) ? prov2.pop : 0;
    slaves += isNum(prov2.professions?.slaves) ? prov2.professions.slaves : 0;
  }
  const abolished = !!lawId && /abol|free|no[_-]?slav|emancipat/i.test(String(lawId)) &&
    (pop === 0 || slaves / pop < 0.02);
  return { lawId, lawName: law?.name || (lawId ? titleCase(lawId) : null),
    hasLawData: !!group || !!lawId, slaves, pop,
    slaveShare: pop > 0 ? slaves / pop : 0, abolished };
}
function migrationInfo(nationId) {
  const statsObj = (G.state && (G.state.migrationStats || G.state.migration)) || {};
  const per = (statsObj.byNation && statsObj.byNation[nationId]) || statsObj[nationId] ||
    (statsObj.byDestination || statsObj.bySource
      ? { immigrants: statsObj.byDestination?.[nationId] || 0,
          emigrants: statsObj.bySource?.[nationId] || 0 } : null) ||
    nationState(nationId).migration || nationState(nationId).migrationStats || {};
  const imm = isNum(per.immigrants) ? per.immigrants : isNum(per.in) ? per.in : isNum(per.inflow) ? per.inflow : null;
  const emi = isNum(per.emigrants) ? per.emigrants : isNum(per.out) ? per.out : isNum(per.outflow) ? per.outflow : null;
  const net = isNum(per.net) ? per.net : (imm != null && emi != null ? imm - emi : null);
  // Top destinations: explicit list, else derive from byNation nets / flows.
  let tops = [];
  const rawTops = statsObj.topDestinations || statsObj.destinations || statsObj.byDestination;
  if (Array.isArray(rawTops)) {
    tops = rawTops.map((t) => (typeof t === 'string'
      ? { id: t, amount: null }
      : { id: t.nation || t.id || t.destination || t.to,
          amount: isNum(t.amount) ? t.amount : isNum(t.net) ? t.net : isNum(t.immigrants) ? t.immigrants : isNum(t.in) ? t.in : null }))
      .filter((t) => t.id);
  } else if (rawTops && typeof rawTops === 'object') {
    tops = Object.entries(rawTops).map(([id, amount]) => ({ id, amount: isNum(amount) ? amount : null }));
  }
  if (!tops.length && statsObj.byNation) {
    tops = Object.entries(statsObj.byNation).map(([id, v]) => ({
      id, amount: isNum(v?.net) ? v.net : (isNum(v?.in) && isNum(v?.out) ? v.in - v.out : v?.in ?? null),
    })).filter((t) => isNum(t.amount));
  }
  if (!tops.length && Array.isArray(statsObj.flows)) {
    const agg = {};
    for (const f of statsObj.flows) {
      const to = f.to || f.destination || f.nation;
      if (to && isNum(f.amount)) agg[to] = (agg[to] || 0) + f.amount;
    }
    tops = Object.entries(agg).map(([id, amount]) => ({ id, amount }));
  }
  tops = tops.filter((t) => t.id !== 'UNC').sort((a, b) => (b.amount ?? -1) - (a.amount ?? -1)).slice(0, 5);
  let total = isNum(statsObj.totalImmigrants) ? statsObj.totalImmigrants
    : isNum(statsObj.total) ? statsObj.total
    : isNum(statsObj.totalMoved) ? statsObj.totalMoved
    : isNum(statsObj.volume) ? statsObj.volume : null;
  if (total == null && statsObj.byNation) {
    const pos = Object.values(statsObj.byNation)
      .reduce((sum, v) => sum + Math.max(0, isNum(v?.net) ? v.net : 0), 0);
    if (pos > 0) total = pos;
  }
  return { hasData: !!(G.state && (G.state.migrationStats || G.state.migration ||
      nationState(nationId).migration || nationState(nationId).migrationStats)),
    immigrants: imm, emigrants: emi, net, topDestinations: tops, total };
}
function suezInfo() {
  const st = G.state || {};
  const proj = (Array.isArray(st.megaprojects)
      ? st.megaprojects.find((m) => m.id === 'suez') : null) ||
    (st.megaprojects && (st.megaprojects.suez || st.megaprojects.SUEZ)) ||
    (st.suez && typeof st.suez === 'object' ? st.suez : null) || st.suezProject || {};
  const open = st.suezOpen === true || proj.open === true || proj.complete === true ||
    proj.status === 'open' || proj.status === 'complete';
  const owner = st.suezOwner || proj.owner || proj.builder || proj.nation ||
    (open ? provinceState('suez').owner : null) || null;
  let progress = isNum(proj.progress) ? proj.progress : null;
  if (isNum(progress) && isNum(proj.months) && proj.months > 0) progress /= proj.months;
  else if (isNum(progress) && isNum(proj.cost) && proj.cost > 0 && progress > 1.5) progress /= proj.cost;
  if (isNum(progress)) progress = clamp(progress <= 1.5 ? progress : progress / 100, 0, 1);
  return { open, owner, progress,
    building: !open && (progress != null && progress > 0 || proj.status === 'building' || !!owner),
    hasData: 'suezOpen' in st || !!st.suez || !!st.megaprojects || !!st.suezProject };
}
function eventFiredMatching(re) {
  const fired = Array.isArray(G.state?.firedEvents) ? G.state.firedEvents : [];
  if (fired.some((id) => re.test(String(id)))) return true;
  const log = Array.isArray(G.state?.eventLog) ? G.state.eventLog : [];
  return log.some((e) => re.test(String(e.id || '')) || re.test(String(e.title || '')));
}
function africaColonization() {
  const inAfrica = (p) => { const lon = xToLon(p.x); const lat = yToLat(p.y);
    return lon >= -20 && lon <= 56 && lat >= -36 && lat <= 38; };
  const baseline = provinceDefs().filter((p) => isNum(p.x) && inAfrica(p) &&
    ((p.owner1836 || p.owner) === 'UNC' || p.uncolonized));
  const now = allProvinces().filter(inAfrica);
  const uncNow = now.filter((p) => isUncolonized(p)).length;
  const pctColonized = baseline.length
    ? clamp(Math.round(100 * (1 - baseline.filter((p) => isUncolonized(prov(p.id))).length / baseline.length)), 0, 100)
    : (now.length ? Math.round(100 * (now.length - uncNow) / now.length) : null);
  return { baselineUncolonized: baseline.length, uncolonizedNow: uncNow,
    africanProvinces: now.length, pctColonized };
}


/* ---------------- Pax Industria systems (spec §6/§9/§12)
   Diplomatic plays, war support, army orders, movements/elections are
   built in parallel modules; every shape below is probed defensively and
   every control is absent unless its API actually exists. Assumed
   diplomacy.js signatures (coordinator to confirm):
     startPlay(state, initiator, target, goal) -> {ok,msg,playId}
     backPlay(state, playId, nation, side)     side: 'initiator'|'target'
     backDown(state, playId, nation) -> {ok,msg}
     setFrontOrder(state, armyId, order)       order: defend|advance|hold|manual
   tickPlays is NOT called from the UI (engine owns the daily tick). */
const GAME_END_YEAR = 1900;
function playsList() {
  const raw = G.state?.plays || G.state?.diplomaticPlays || G.state?.diplomacy?.plays;
  return entriesOf(raw).map(([id, play]) => ({ id: play?.id ?? id, ...play }))
    .filter((play) => play && !play.resolved &&
      (!play.phase || play.phase === 'escalation') && play.status !== 'resolved');
}
function playSides(play) {
  const initiator = play.initiator || play.attacker || play.from || play.nation;
  const target = play.target || play.defender || play.to;
  const backersOf = (side) => {
    const pools = [play.backers, play.supporters, play[side + 'Backers'], play[side + 'Supporters']];
    const out = [];
    for (const pool of pools) {
      if (Array.isArray(pool)) {
        for (const b of pool) {
          if (typeof b === 'string') { if (pool === play[side + 'Backers'] || pool === play[side + 'Supporters']) out.push(b); }
          else if (b && (b.side === side || b.supports === side)) out.push(b.nation || b.id);
        }
      } else if (pool && typeof pool === 'object') {
        for (const [nation, s2] of Object.entries(pool)) {
          if (s2 === side || s2?.side === side) out.push(nation);
        }
      }
    }
    return [...new Set(out.filter(Boolean))];
  };
  const explicit = (key) => (Array.isArray(play[key]) ? play[key] : []);
  return {
    initiator, target,
    initiatorSide: [...new Set([initiator, ...explicit('initiatorSide'), ...explicit('attackers'), ...backersOf('initiator')].filter(Boolean))],
    targetSide: [...new Set([target, ...explicit('targetSide'), ...explicit('defenders'), ...backersOf('target')].filter(Boolean))],
  };
}
function playGoals(play) {
  const goals = [];
  if (play.goal) goals.push(play.goal);
  if (play.primaryGoal) goals.push(play.primaryGoal);
  if (Array.isArray(play.goals)) goals.push(...play.goals);
  if (Array.isArray(play.warGoals)) goals.push(...play.warGoals);
  if (play.backers && typeof play.backers === 'object') {
    for (const b of Object.values(play.backers)) if (b?.goal) goals.push(b.goal);
  }
  return goals.filter(Boolean).map((g) => (typeof g === 'string' ? { type: g } : g));
}
function goalText(g) {
  for (const mod of [diplo(), mil()]) {
    if (typeof mod.goalLabel === 'function') {
      try { const t = mod.goalLabel(G.state, g); if (t) return String(t); } catch { /* fall through */ }
    }
  }
  return `${nationName(g.nation)}: ${titleCase(g.type || 'goal')}${g.state ? ' — ' + g.state : ''}${g.target ? ' vs ' + nationName(g.target) : ''}`;
}
function playEscalation(play) {
  let v = isNum(play.escalation) ? play.escalation
    : isNum(play.escalationProgress) ? play.escalationProgress
    : isNum(play.progress) ? play.progress : null;
  if (v == null && isNum(play.deadlineDay) && isNum(play.startDay) && play.deadlineDay > play.startDay) {
    v = clamp((G.state.day - play.startDay) / (play.deadlineDay - play.startDay), 0, 1) * 100;
  }
  if (v == null) return null;
  return clamp(v <= 1.5 ? v * 100 : v, 0, 100);
}
function mobilizationOf(nationId) {
  const armies = armiesList().filter((a) => a.nation === nationId);
  return { mobilized: !!nationState(nationId).mobilized,
    brigades: armies.reduce((sum, a) => sum + (a.brigades?.length || 0), 0),
    reserves: armies.reduce((sum, a) => sum + (a.brigades || []).filter((b) => b.reserve).length, 0) };
}
// War support: real field if the sim provides one, else derived from war
// exhaustion (100 = fresh). IG split likewise probed, else estimated from
// IG approval and labelled as an estimate in the UI.
function warSupportOf(nationId, war = null) {
  if (typeof diplo().warSupport === 'function') {
    try {
      const v = diplo().warSupport(G.state, nationId, war);
      if (isNum(v)) return { value: clamp(v, 0, 100), estimated: false };
    } catch { /* fall through */ }
  }
  const n = nationState(nationId);
  const direct = war?.support?.[nationId] ?? war?.warSupport?.[nationId] ??
    n.warSupport ?? n.support;
  if (isNum(direct)) return { value: clamp(direct <= 1.5 ? direct * 100 : direct, 0, 100), estimated: false };
  if (isNum(n.warExhaustion)) {
    const exh = n.warExhaustion <= 1.5 ? n.warExhaustion * 100 : n.warExhaustion;
    return { value: clamp(100 - exh, 0, 100), estimated: true };
  }
  return { value: null, estimated: true };
}
function igWarSupport(nationId, war = null) {
  if (typeof diplo().igWarSupport === 'function') {
    try {
      const ig = diplo().igWarSupport(G.state, nationId, war);
      if (ig && typeof ig === 'object' && Object.keys(ig).length) {
        return { estimated: false, rows: Object.entries(ig)
          .filter(([, v]) => isNum(v)).map(([k, v]) => ({ ig: k, value: clamp(v, 0, 100) })) };
      }
    } catch { /* fall through */ }
  }
  const n = nationState(nationId);
  const direct = war?.igSupport?.[nationId] || war?.igWarSupport?.[nationId] ||
    n.igWarSupport || n.warSupportByIg;
  if (direct && typeof direct === 'object') {
    return { estimated: false, rows: Object.entries(direct)
      .filter(([, v]) => isNum(v))
      .map(([ig, v]) => ({ ig, value: clamp(v <= 1.5 ? v * 100 : v, 0, 100) })) };
  }
  const overall = warSupportOf(nationId, war).value ?? 100;
  return { estimated: true, rows: entriesOf(n.igs).map(([ig, v]) => {
    const approval = isNum(v.approval) ? (Math.abs(v.approval) <= 1.5 ? v.approval * 100 : v.approval) : 0;
    const armed = /armed|military/.test(ig) ? 12 : /trade_union|labor/.test(ig) ? -12 : 0;
    return { ig, value: clamp(overall + approval * 0.35 + armed, 0, 100) };
  }) };
}
function frontOrderSetter() {
  for (const mod of [diplo(), mil(), sim()]) {
    for (const name of ['setFrontOrder', 'setArmyOrder', 'frontOrder', 'assignFrontOrder']) {
      if (typeof mod[name] === 'function') return mod[name];
    }
  }
  return null;
}
const FRONT_ORDERS = [['manual', 'Manual'], ['defend', 'Defend'], ['advance', 'Advance'], ['hold', 'Hold position']];
const ARMY_ORDER_TIPS = {
  manual: 'Manual — you command: this army only marches when you order it.',
  defend: 'Defend — staff guards home soil: marches to retake occupied home provinces, then to threatened border provinces, then the capital. Never overrides a march you ordered.',
  advance: 'Advance — staff attacks: marches toward your war-goal provinces, then the nearest enemy province. Never overrides a march you ordered.',
  hold: 'Hold position — stop here and entrench. Entrenched defenders are harder to shift.',
};
function armyFrontOrder(a) {
  const raw = a.frontOrder || a.order || a.front_order || a.stance;
  const v = String(raw || 'manual').toLowerCase().replace(/[\s-]+/g, '_');
  if (v.startsWith('defend')) return 'defend';
  if (v.startsWith('advance') || v === 'attack') return 'advance';
  if (v.startsWith('hold')) return 'hold';
  return 'manual';
}
function supplyWarnings(nationId) {
  const warnings = [];
  const byProv = new Map();
  for (const a of armiesList().filter((x) => x.nation === nationId)) {
    const key = String(a.province);
    if (!byProv.has(key)) byProv.set(key, []);
    byProv.get(key).push(a);
  }
  for (const [provId, list] of byProv) {
    const p = prov(provId);
    const brigades = list.reduce((sum, a) => sum + (a.brigades?.length || 0), 0);
    let limit = null;
    if (typeof mil().supplyLimit === 'function') {
      try { limit = mil().supplyLimit(G.state, provinceState(provId), nationId); } catch { limit = null; }
    }
    if (isNum(limit) && brigades > limit) {
      warnings.push({ kind: 'supply', province: provId,
        text: `⚠ Supply: ${brigades} brigades in ${p.name} exceed its supply limit (${fmt(limit, 1)}) — attrition` });
    }
    for (const a of list) {
      const org = (a.brigades || []).length
        ? a.brigades.reduce((sum, b) => sum + (isNum(b.org) ? b.org : 100), 0) / a.brigades.length : 100;
      if (a.shattered) warnings.push({ kind: 'shattered', province: provId, army: a.id,
        text: `⚠ ${a.name || 'Army'} is shattered in ${p.name}` });
      else if (org < 35 && !a.inBattle) warnings.push({ kind: 'org', province: provId, army: a.id,
        text: `⚠ ${a.name || 'Army'} organisation low (${fmt(org)}) in ${p.name}` });
    }
  }
  for (const f of fleetsList()) {
    if (f.blockading && prov(f.blockading).owner === nationId) {
      warnings.push({ kind: 'blockade', province: f.blockading,
        text: `⚠ ${nationName(f.nation)} blockades ${prov(f.blockading).name}` });
    }
  }
  return warnings;
}

/* ---------------- observer mode ----------------
   Observer mode is simply state.player === null: every nation is AI-run and
   the UI inspects a "focus" nation instead of commanding one. Panels render
   for focusNation(); action controls are disabled with OBSERVER_MSG until
   the player takes control of the inspected nation. */
const OBSERVER_MSG = 'Observer mode — take control to act';
function isObserver() { return !!G.state && !G.state.player; }
function nationExists(id) {
  return !!id && !!getOf(G.state?.nations, id) && nationState(id).alive !== false;
}
function focusNation() {
  if (!G.state) return null;
  if (G.state.player) return G.state.player;
  if (G.inspectedNation !== 'UNC' && nationExists(G.inspectedNation)) return G.inspectedNation;
  const rows = rankings();
  return (rows.find((r) => r.provinces > 0) || rows[0])?.id || null;
}
const obsAttr = () => (isObserver() ? ` disabled title="${OBSERVER_MSG}"` : '');
function setInspected(id) {
  if (id === 'UNC' || !nationExists(id)) return;
  G.inspectedNation = id;
  G.gdpHistory = []; G.gdpNation = id;
  renderTop(); renderHistoryWatch(true);
  G.panelDirty = true; renderPanel(true);
}
function inspectBar() {
  if (!isObserver()) return '';
  const focus = focusNation();
  const rows = rankings().filter((r) => r.provinces > 0);
  const options = nationPickOptions(rows.length ? rows : rankings(), null);
  return `<div class="inspect-bar">
    <label for="inspect-nation">👁 Inspecting</label>
    ${pickerHtml({ key: 'inspect-nation', id: 'inspect-nation', bind: 'inspect-nation',
      label: 'Nation to inspect', value: focus, options })}
    <button type="button" class="btn btn-small btn-gold" data-action="take-control" data-nation="${esc(focus || '')}">
      Take control of ${esc(nationName(focus))}</button>
    <span class="muted">All nations are AI-run. Click any province or army to inspect its owner.</span>
  </div>`;
}
function nationAliveWithLand(id) {
  return nationExists(id) && provincesOfNation(id).length > 0;
}
function suzerainOfNation(id) {
  if (typeof mil().suzerainOf === 'function') {
    try { return mil().suzerainOf(G.state, id) || null; } catch { /* fall through */ }
  }
  return nationState(id).suzerain || nationState(id).overlord || null;
}
// Headline-outcomes scoreboard: doubles as the in-browser dry-run checklist
// and is exposed to QA as window.__game.observerOutcomes().

// World-history outcomes for the History watch / observer dry runs. Every
// field degrades to null/false when the underlying nation or system is not
// in the data yet, so QA can distinguish "didn't happen" from "not modelled".
function worldOutcomes(rows, rankOf, formed) {
  const has = (id) => !!getOf(data().NATIONS, id) || !!getOf(G.state?.nations, id);
  const year = G.state.date?.y ?? null;
  // American Civil War: CSA on the map, a flag, an event, or a USA-CSA war.
  const csa = has('CSA') ? formed('CSA') : { formed: false, alive: false, provinces: 0, rank: null };
  const cwFlag = G.state.civilWar;
  const cwOccurred = csa.formed || cwFlag === true || cwFlag?.occurred === true ||
    eventFiredMatching(/civil[_ ]?war|secession/i) ||
    warsList().some((w) => [...(w.attackers || []), ...(w.defenders || [])].includes('CSA'));
  const cwOngoing = warsList().some((w) => {
    const sides = [...(w.attackers || []), ...(w.defenders || [])];
    return sides.includes('CSA') && sides.includes('USA');
  });
  let cwWinner = G.state.civilWarWinner || cwFlag?.winner || null;
  if (!cwWinner && cwOccurred && !cwOngoing) {
    if (csa.formed && isNum(year) && year >= 1870) cwWinner = 'CSA';
    else if (!csa.formed && nationAliveWithLand('USA')) cwWinner = 'USA';
  }
  // USA Pacific coast: owns a province on the Pacific seaboard.
  const pacific = has('USA') ? provincesOfNation('USA').filter((p) => {
    const lon = xToLon(p.x); const lat = yToLat(p.y);
    return (lon <= -117 && lat >= 30 && lat <= 50) ||
      /california|oregon|washington|san francisco|los angeles|seattle|portland|san diego/i.test(p.name || '');
  }) : [];
  // Texas annexed: TEX gone and its land (or a Texas province) is American.
  const texCapital = nationDef('TEX').capital || nationState('TEX').capital;
  const texasAnnexed = has('TEX') && has('USA')
    ? (!nationAliveWithLand('TEX') &&
       ((texCapital && prov(texCapital).owner === 'USA') ||
        provincesOfNation('USA').some((p) => /texas|houston|austin|san antonio|dallas/i.test(p.name || ''))))
    : null;
  const braSlavery = has('BRA') ? slaveryInfo('BRA') : null;
  const japanTechs = (nationState('JPN').techs || []).length;
  const japanRank = rankOf('JPN');
  const qing = has('QIN') ? formed('QIN') : { formed: false, alive: false, provinces: 0, rank: null };
  const taiping = eventFiredMatching(/taiping/i) || nationAliveWithLand('TPG');
  const mig = migrationInfo(focusNation());
  const suez = suezInfo();
  return {
    civilWar: { occurred: has('CSA') || has('USA') ? cwOccurred : null,
      ongoing: cwOngoing, winner: cwWinner, csa },
    usaPacificCoast: { reached: has('USA') ? pacific.length > 0 : null,
      provinces: pacific.map((p) => p.name) },
    texasAnnexed,
    texas: has('TEX') ? formed('TEX') : null,
    brazilAbolition: braSlavery
      ? { abolished: braSlavery.abolished || eventFiredMatching(/brazil.*abol|abol.*brazil/i),
          law: braSlavery.lawId, slaves: Math.round(braSlavery.slaves) }
      : null,
    japan: has('JPN') ? { ...formed('JPN'),
      greatPower: nationAliveWithLand('JPN') && isNum(japanRank) && japanRank <= 8,
      techs: japanTechs,
      modernized: eventFiredMatching(/meiji|japan.*modern|modern.*japan/i) || japanTechs >= 12 } : null,
    qing: has('QIN') ? { ...qing, survives: qing.formed, taiping } : null,
    taiping: { occurred: taiping, formed: nationAliveWithLand('TPG') },
    suez,
    africaColonization: africaColonization(),
    ethiopia: has('ETH') ? { ...formed('ETH'), alive: nationAliveWithLand('ETH') } : null,
    immigration: { total: mig.total, topDestinations: mig.topDestinations,
      hasData: mig.hasData },
  };
}
function observerOutcomes() {
  if (!G.state) return null;
  const rows = rankings();
  const rankOf = (id) => rows.find((r) => r.id === id)?.rank ?? null;
  const formed = (id) => ({
    formed: nationAliveWithLand(id),
    alive: nationExists(id),
    provinces: provincesOfNation(id).length,
    rank: rankOf(id),
  });
  const balkanBaseline = provinceDefs()
    .filter((p) => p.region === 'balkans' && (p.owner1836 || p.owner) === 'OTT');
  const balkanNow = balkanBaseline.filter((p) => prov(p.id).owner === 'OTT').length;
  const rom = formed('ROM');
  const romSuzerain = rom.formed ? suzerainOfNation('ROM') : null;
  const gpStatus = {};
  for (const id of ['GBR', 'FRA', 'AUS', 'RUS', 'OTT', 'USA', 'QIN', 'JPN']) {
    const rank = rankOf(id);
    gpStatus[id] = { alive: nationExists(id), provinces: provincesOfNation(id).length,
      rank, greatPower: nationAliveWithLand(id) && isNum(rank) && rank <= 8 };
  }
  return {
    date: dateText(), year: G.state.date?.y ?? null, day: G.state.day ?? null,
    observer: isObserver(), player: G.state.player || null, inspected: focusNation(),
    germany: formed('GER'),
    italy: formed('ITA'),
    romania: { ...rom, independent: rom.formed && !romSuzerain, suzerain: romSuzerain },
    ottomanBalkans: {
      baseline1836: balkanBaseline.length, current: balkanNow,
      pctRemaining: balkanBaseline.length
        ? Math.round(100 * balkanNow / balkanBaseline.length) : null,
    },
    ottoman: formed('OTT'),
    greatPowers: rows.filter((r) => r.provinces > 0).slice(0, 8).map((r) => r.id),
    gpStatus,
    ...worldOutcomes(rows, rankOf, formed),
    wars: warsList().map((w) => ({ id: w.id, attackers: [...(w.attackers || [])],
      defenders: [...(w.defenders || [])], startDay: w.startDay ?? null })),
    warsCount: warsList().length,
    world: {
      pop: allProvinces().reduce((sum, p) => sum + (isNum(p.pop) ? p.pop : 0), 0),
      gdp: rows.filter((r) => r.provinces > 0)
        .reduce((sum, r) => sum + (isNum(r.gdp) ? r.gdp : 0), 0),
    },
  };
}
function renderHistoryWatch(force = false) {
  const el = $('#historyWatch'); if (!el) return;
  if (!isObserver()) { el.hidden = true; return; }
  const now = performance.now();
  if (!force && now - G.lastHistoryRender < 800) return;
  G.lastHistoryRender = now;
  const o = observerOutcomes(); if (!o) { el.hidden = true; return; }
  el.hidden = false;
  const mark = (done) => (done ? '<span class="hw-done">✓</span>' : '<span class="hw-open">○</span>');
  const formedLine = (label, f, coreId) => `<li>${mark(f.formed)} <b>${label}</b> — ${f.formed
    ? `formed · ${fmt(f.provinces)} provinces · rank #${f.rank ?? '—'}`
    : `not yet (${esc(nationName(coreId))} leads the way)`}</li>`;
  const gpLine = (id) => {
    const g = o.gpStatus[id];
    return `<li>${mark(g.greatPower)} ${esc(nationName(id))} — ${!g.alive || g.provinces === 0
      ? 'gone from the map' : `rank #${g.rank ?? '—'}${g.greatPower ? ' · Great Power' : ' · no longer a Great Power'}`}</li>`;
  };
  const collapsed = G.historyCollapsed;
  el.innerHTML = `
    <div class="hw-head"><b>👁 History watch</b><span class="muted">${esc(o.date)} · to 1900</span>
      <button type="button" class="btn btn-small" data-action="history-toggle"
        aria-expanded="${!collapsed}" title="${collapsed ? 'Expand' : 'Collapse'}">${collapsed ? '▸' : '▾'}</button></div>
    ${collapsed ? '' : `<ul class="hw-list">
      ${formedLine('German unification', o.germany, 'PRU')}
      ${formedLine('Italian unification', o.italy, 'SAR')}
      ${formedLine('Romanian unification', o.romania, 'WAL')}
      <li>${mark(o.romania.independent)} <b>Romanian independence</b> — ${o.romania.independent
        ? 'free of Ottoman suzerainty'
        : o.romania.formed ? `still under ${esc(nationName(o.romania.suzerain || 'OTT'))} suzerainty`
        : 'the principalities still pay tribute'}</li>
      <li>${mark(isNum(o.ottomanBalkans.pctRemaining) && o.ottomanBalkans.pctRemaining <= 50)}
        <b>Ottoman Balkans</b> — ${fmt(o.ottomanBalkans.current)}/${fmt(o.ottomanBalkans.baseline1836)}
        provinces left (${fmt(o.ottomanBalkans.pctRemaining)}% of 1836)</li>
      ${['AUS', 'RUS', 'FRA', 'GBR'].map(gpLine).join('')}
    </ul>
    <div class="hw-section"><b>World</b><ul class="hw-list">
      <li>${mark(o.civilWar.occurred)} <b>American Civil War</b> — ${o.civilWar.occurred == null
        ? 'not modelled yet' : !o.civilWar.occurred ? 'the Union still holds, untested'
        : o.civilWar.ongoing ? 'raging now' : `fought · winner: ${o.civilWar.winner ? esc(nationName(o.civilWar.winner)) : 'undecided'}`}</li>
      <li>${mark(o.usaPacificCoast.reached)} <b>USA to the Pacific</b> — ${o.usaPacificCoast.reached == null
        ? 'not modelled yet' : o.usaPacificCoast.reached ? esc(o.usaPacificCoast.provinces.slice(0, 3).join(', ')) : 'still an Atlantic republic'}</li>
      <li>${mark(o.texasAnnexed)} <b>Texas annexed</b> — ${o.texasAnnexed == null
        ? 'not modelled yet' : o.texasAnnexed ? 'the Lone Star joins the Union'
        : o.texas?.formed ? 'still an independent republic' : 'not (yet) American'}</li>
      <li>${mark(o.brazilAbolition?.abolished)} <b>Brazil abolishes slavery</b> — ${!o.brazilAbolition
        ? 'not modelled yet' : o.brazilAbolition.abolished ? 'abolished'
        : `${fmt(o.brazilAbolition.slaves)}k enslaved${o.brazilAbolition.law ? ' · ' + esc(titleCase(o.brazilAbolition.law)) : ''}`}</li>
      <li>${mark(o.japan?.greatPower || o.japan?.modernized)} <b>Japan</b> — ${!o.japan
        ? 'not modelled yet' : !o.japan.alive ? 'gone from the map'
        : `rank #${o.japan.rank ?? '—'}${o.japan.greatPower ? ' · Great Power' : ''} · ${o.japan.modernized ? 'modernized' : 'not yet modernized'} (${fmt(o.japan.techs)} techs)`}</li>
      <li>${mark(o.qing?.survives)} <b>Qing China</b> — ${!o.qing ? 'not modelled yet'
        : o.qing.survives ? `survives · rank #${o.qing.rank ?? '—'}${o.qing.taiping ? ' · Taiping rising happened' : ''}`
        : 'fallen'}</li>
      <li>${mark(o.suez.open)} <b>Suez Canal</b> — ${o.suez.open
        ? `open${o.suez.owner ? ' · held by ' + esc(nationName(o.suez.owner)) : ''}`
        : o.suez.building ? `under construction${isNum(o.suez.progress) ? ' · ' + fmt(o.suez.progress * 100) + '%' : ''}${o.suez.owner ? ' by ' + esc(nationName(o.suez.owner)) : ''}`
        : 'not yet dug'}</li>
      <li>${mark(isNum(o.africaColonization.pctColonized) && o.africaColonization.pctColonized >= 50)}
        <b>Africa colonized</b> — ${isNum(o.africaColonization.pctColonized)
          ? `${fmt(o.africaColonization.pctColonized)}% of 1836 uncolonized land taken (${fmt(o.africaColonization.uncolonizedNow)} provinces still uncolonized)`
          : 'no uncolonized baseline yet'}</li>
      <li>${mark(o.ethiopia?.alive)} <b>Ethiopia</b> — ${!o.ethiopia ? 'not modelled yet'
        : o.ethiopia.alive ? `independent · ${fmt(o.ethiopia.provinces)} provinces` : 'conquered'}</li>
      <li>${mark(isNum(o.immigration.total) && o.immigration.total > 0)} <b>Immigration</b> — ${isNum(o.immigration.total)
        ? `${fmt(o.immigration.total)}k moved${o.immigration.topDestinations.length ? ' · top: ' + o.immigration.topDestinations.slice(0, 3).map((t) => esc(nationName(t.id))).join(', ') : ''}`
        : 'no migration recorded yet'}</li>
    </ul></div>
    <div class="hw-section"><b>Great Powers</b><br>${o.greatPowers.map((id, i) =>
      `${i + 1}. ${esc(nationName(id))}`).join(' · ') || '—'}</div>
    <div class="hw-section"><b>Wars (${fmt(o.warsCount)})</b><br>${o.wars.length
      ? o.wars.map((w) => `⚔ ${w.attackers.map(nationName).map(esc).join(', ')} vs ${w.defenders.map(nationName).map(esc).join(', ')}`).join('<br>')
      : 'The world is at peace.'}</div>
    <div class="btn-row"><button type="button" class="btn btn-small btn-gold" data-action="take-control"
      data-nation="${esc(o.inspected || '')}">Take control of ${esc(nationName(o.inspected))}</button></div>`}`;
}
function takeControl(id) {
  const target = id || focusNation();
  if (!G.state || target === 'UNC' || !nationExists(target)) { toast('That nation cannot be taken over.', true); return; }
  G.state.player = target;
  G.inspectedNation = target;
  G.moveMode = false; updateMoveHint();
  G.gdpHistory = []; G.gdpNation = target;
  toast(`You now rule ${nationName(target)}. The AI hands over the seals of office.`);
  refreshAll();
  fitNationView(target, true);
  checkPendingEvent();
}
function releaseControl() {
  if (!G.state || isObserver()) return;
  G.inspectedNation = G.state.player;
  G.state.player = null;
  G.moveMode = false; updateMoveHint();
  toast('Observer mode — every nation is AI-run again. Watch history unfold.');
  refreshAll();
  resolveObserverEvent();
}

/* ---------------- toasts, modal, action plumbing ---------------- */
function toast(msg, isError = false) {
  if (!msg) return;
  const box = $('#toasts'); if (!box) return;
  const text = String(msg);
  // Dedupe: identical headline already showing just refreshes its timer.
  for (const child of box.children) {
    if (child.textContent === text) {
      clearTimeout(child._toastTimer);
      child._toastTimer = setTimeout(() => child.remove(), 4200);
      return;
    }
  }
  const el = document.createElement('div');
  el.className = 'toast' + (isError ? ' error' : '');
  el.textContent = text;
  el.title = 'Tap to dismiss';
  el.addEventListener('click', () => { clearTimeout(el._toastTimer); el.remove(); });
  box.appendChild(el);
  el._toastTimer = setTimeout(() => el.remove(), 4200);
  while (box.children.length > 3) box.firstChild.remove();
}
// Call a sim/military/events function; normalize {ok,msg} | string | bool | id.
function callApi(fn, args, successMsg) {
  if (typeof fn !== 'function') { toast('That system is not available yet.', true); return { ok: false }; }
  let r;
  try { r = fn(...args); } catch (e) { toast(`Error: ${e.message || e}`, true); return { ok: false }; }
  if (r && typeof r === 'object' && 'ok' in r) {
    toast(r.msg || (r.ok ? successMsg : 'That cannot be done.'), !r.ok);
    return r;
  }
  if (typeof r === 'string') { toast(successMsg || r); return { ok: true, msg: r, value: r }; }
  if (r === false) { toast('That cannot be done.', true); return { ok: false }; }
  if (successMsg) toast(successMsg);
  return { ok: true, value: r };
}
/* Interruptive modals (round 5 pause state machine, src/pause-state.js):
   event, decision-confirm and help modals auto-pause and restore the prior
   running/paused state (+speed) on close, unless the user manually toggled
   pause/speed while the modal was open - that choice stands. Queued events
   restore only after the queue empties. Game-over is terminal: it pauses
   and never auto-resumes (opts.restore=false). War/diplomatic-play/peace
   have no modals - they toast/banner; a new player war auto-pauses once
   with no restore (see tickDays). */
function openModal(html, opts = {}) {
  const overlay = $('#modalOverlay');
  overlay.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`;
  overlay.hidden = false;
  G.modalOpen = true;
  G.modalKind = opts.kind || 'info';
  const forced = modalOpened(G.pauseMachine, { paused: G.paused, speed: G.speed });
  if (opts.restore === false) G.pauseMachine.userOverrode = true;
  if (forced !== null) G.paused = forced;
  if (G.state) renderTop(); // top bar shows the held clock truthfully
}
function closeModal() {
  const overlay = $('#modalOverlay');
  overlay.hidden = true; overlay.innerHTML = '';
  G.modalOpen = false;
  G.modalKind = null;
  const restore = modalClosed(G.pauseMachine);
  if (restore) { G.paused = restore.paused; G.speed = restore.speed; }
  if (G.state) renderTop();
}
// User explicitly changed pause/speed: during a modal this overrides the
// pending restore (their choice stands after the decision).
function noteUserClockChange() { userToggled(G.pauseMachine); }
function refreshAll() {
  invalidateProvCache();
  renderTop(); renderMapDynamic(); renderWarBanner(); renderHistoryWatch(true); renderOutliner(true);
  G.panelDirty = true; renderPanel(true);
}

/* ---------------- nation select ---------------- */
function difficultyTag(id, s) {
  if (FEATURED.includes(id)) return '<span class="tag">Featured · guided</span>';
  if (GREAT_POWERS.includes(id)) return '<span class="tag gp">Great Power</span><span class="tag easy">Easier</span>';
  if ((s.pop || 0) > 12000) return '<span class="tag easy">Large</span>';
  if ((s.pop || 0) > 2500) return '<span class="tag">Medium</span>';
  return '<span class="tag hard">Hard</span>';
}
function nationRegion(id) {
  for (const [region, set] of Object.entries(REGION_NATIONS)) if (set.has(id)) return region;
  const cap = provinceDef(nationDef(id).capital);
  if (isNum(cap.x) && isNum(cap.y)) {
    const lon = xToLon(cap.x); const lat = yToLat(cap.y);
    if (lon < -30) return 'americas';
    if (lon > 60 || (lon > 42 && lat < 42)) return 'asia';
    if (lat < 32 && lon > -20 && lon < 60) return 'africa';
    return 'europe';
  }
  return 'europe'; // never drop a playable nation off the select screen
}
function playableNationIds() {
  return entriesOf(data().NATIONS).map(([id]) => id).filter((id) => {
    const aliveInGame = !!G.state && nationAliveWithLand(id);
    if (UNPLAYABLE_NATIONS.has(id)) return aliveInGame;
    if (nationDef(id).playable === false || nationDef(id).uncolonized) return aliveInGame;
    // Formables have no 1836 provinces; a loaded game where one exists is
    // the only time it should be offered.
    if (!aliveInGame && fallbackStats(id).provinces === 0) return false;
    return true;
  });
}
/* Nation-select flavor: rotating tip + quote footer and the Romanian word
   of the moment. Advances every ~8s while the select screen is visible,
   or on click (data-action="flavor-next"). Hidden entirely without flavor. */
function flavorIndex(key, list) {
  if (!list.length) return 0;
  if (!isNum(G[key])) G[key] = Math.floor(Math.random() * list.length);
  return ((G[key] % list.length) + list.length) % list.length;
}
function renderFlavorFooter() {
  const el = $('#flavorFooter'); if (!el) return;
  const tips = flavorArr('LOADING_TIPS').filter((t) => typeof t === 'string');
  const quotes = flavorArr('QUOTES').filter((q) => q && q.text);
  if (!tips.length && !quotes.length) { el.hidden = true; el.innerHTML = ''; return; }
  const tip = tips.length ? tips[flavorIndex('flavorTipIdx', tips)] : '';
  const quote = quotes.length ? quotes[flavorIndex('flavorQuoteIdx', quotes)] : null;
  el.hidden = false;
  el.innerHTML = `
    ${tip ? `<span class="flavor-tip"><span class="flavor-label">🗞 From the dispatch bag</span>${esc(tip)}</span>` : ''}
    ${quote ? `<span class="flavor-quote">“${esc(quote.text)}”
      <span class="flavor-attrib">— ${esc(quote.attribution || 'Anonymous')}${quote.year ? `, ${esc(quote.year)}` : ''}${quote.note ? ` · ${esc(quote.note)}` : ''}</span></span>` : ''}
    <span class="flavor-next-hint">↻ click for another</span>`;
}
function renderRomanianWord() {
  const el = $('#romanianWord'); if (!el) return;
  const words = flavorArr('ROMANIAN_WORDS').filter((w) => w && w.word);
  if (!words.length) { el.hidden = true; el.innerHTML = ''; return; }
  const w = words[flavorIndex('flavorWordIdx', words)];
  el.hidden = false;
  el.innerHTML = `<span class="flavor-label">🇷🇴 Romanian word of the moment</span>
    <b>${esc(w.word)}</b>${w.pronunciation ? ` <span class="word-pron">(${esc(w.pronunciation)})</span>` : ''}
    — ${esc(w.meaning || '')}
    ${w.comparison ? `<span class="word-note">${esc(w.comparison)}.</span>` : ''}
    ${w.note ? `<span class="word-note">${esc(w.note)}</span>` : ''}`;
}
function renderSelectFlavor() { renderFlavorFooter(); renderRomanianWord(); }
function advanceFlavor() {
  const bump = (key, list) => { if (list.length) G[key] = flavorIndex(key, list) + 1; };
  bump('flavorTipIdx', flavorArr('LOADING_TIPS'));
  bump('flavorQuoteIdx', flavorArr('QUOTES'));
  bump('flavorWordIdx', flavorArr('ROMANIAN_WORDS'));
  renderSelectFlavor();
}
function initFlavorRotation() {
  renderSelectFlavor();
  if (G.flavorTimer) return;
  if (!flavorArr('LOADING_TIPS').length && !flavorArr('QUOTES').length &&
      !flavorArr('ROMANIAN_WORDS').length) return;
  G.flavorTimer = setInterval(() => {
    const menu = $('#mainMenu');
    if (!menu || menu.hidden || document.hidden) return;
    advanceFlavor();
  }, 8000);
}
function nationCard(id, featured = false) {
  const d = nationDef(id); const s = selStats(id);
  // Extra archival paragraph on featured + Great Power cards only.
  const cardFlavor = (featured || GREAT_POWERS.includes(id))
    ? flavorStr('NATION_FLAVOR_EXTRA', id) : '';
  const objectives = (Array.isArray(d.objectives) ? d.objectives : []).slice(0, featured ? 4 : 3)
    .map((o) => `<li>${esc(typeof o === 'string' ? o : (o.label || o.id || ''))}</li>`).join('');
  const leader = d.leader ? `${esc(d.leader)}${d.govType ? ' · ' + esc(d.govType) : ''}` : esc(d.govType || '');
  return `<button type="button" class="nation-card${featured ? ' featured' : ''}${SEL.selected === id ? ' sel-card-selected' : ''}" data-action="sel-pick" data-nation="${esc(id)}"
    data-search="${esc(`${d.name || id} ${id} ${d.leader || ''} ${d.govType || ''}`.toLowerCase())}">
    <div class="card-band" style="background:${esc(d.color || '#b8a888')}"></div>
    <div class="card-flag" style="padding:.5rem 1rem 0">${flagHtml(id, 46, 1836)}</div>
    <div class="card-body">
      <h3>${esc(d.name || id)}${difficultyTag(id, s)}</h3>
      ${leader ? `<div class="card-sub">${leader}</div>` : ''}
      ${d.briefing ? `<p class="card-briefing">${esc(d.briefing)}</p>` : ''}
      <div class="card-stats">
        <span>${icon('pop')} Pop <b>${fmt(s.pop)}k</b></span><span>${icon('gdp')} GDP <b>£${fmt(s.gdp)}k</b></span>
        <span>Provinces <b>${fmt(s.provinces)}</b></span><span>${icon('prestige')} Prestige <b>${fmt(s.prestige)}</b></span>
        <span>Treasury <b>£${fmt(s.treasury)}k</b></span>
      </div>
      ${objectives ? `<ul class="card-objectives">${objectives}</ul>` : ''}
      ${cardFlavor ? `<p class="card-flavor"><span class="flavor-label">🗞 From the archives</span>${esc(cardFlavor)}</p>` : ''}
    </div></button>`;
}
function renderNationSelect() {
  const q = (G.nationSearch || '').trim().toLowerCase();
  const matches = (id) => !q ||
    `${nationDef(id).name || id} ${id} ${nationDef(id).leader || ''} ${nationDef(id).govType || ''}`
      .toLowerCase().includes(q);
  const ids = playableNationIds().filter(matches);
  const byPop = (a, b) => (fallbackStats(b).pop || 0) - (fallbackStats(a).pop || 0);
  const featured = FEATURED.filter((id) => ids.includes(id));
  const gps = GREAT_POWERS.filter((id) => ids.includes(id) && !featured.includes(id));
  const placed = new Set([...featured, ...gps]);
  const sections = {
    featured: featured,
    greatPowers: gps,
    europe: ids.filter((id) => !placed.has(id) && nationRegion(id) === 'europe').sort(byPop),
    americas: ids.filter((id) => !placed.has(id) && nationRegion(id) === 'americas').sort(byPop),
    asia: ids.filter((id) => !placed.has(id) && nationRegion(id) === 'asia').sort(byPop),
    africa: ids.filter((id) => !placed.has(id) && nationRegion(id) === 'africa').sort(byPop),
  };
  const grids = { featured: '#featuredNations', greatPowers: '#greatPowerGrid',
    europe: '#europeGrid', americas: '#americasGrid', asia: '#asiaGrid', africa: '#africaGrid' };
  let shown = 0;
  for (const [section, list] of Object.entries(sections)) {
    shown += list.length;
    const grid = $(grids[section]);
    if (grid) grid.innerHTML = list.map((id) => nationCard(id, section === 'featured')).join('');
    const wrap = document.querySelector(`[data-nation-section="${section}"]`);
    if (wrap) wrap.hidden = list.length === 0;
  }
  if (!ids.length && !q) {
    const grid = $('#featuredNations');
    if (grid) grid.innerHTML = '<p class="empty-note">Nation data is still loading…</p>';
    const wrap = document.querySelector('[data-nation-section="featured"]');
    if (wrap) wrap.hidden = false;
  }
  const empty = $('#nationSearchEmpty');
  if (empty) empty.hidden = !(q && shown === 0);
  const search = $('#nationSearch');
  if (search && search.value !== G.nationSearch) search.value = G.nationSearch;
}


/* ---------------- round 5 start flow: main menu + map country selection ----
   Ian: "click play on main menu then I can pick which country by clicking on
   the map and the side panel tell me about country I clicked" (Vic 3 style).
   The selection map is a SEPARATE lightweight SVG built read-only from
   MAPGEO province paths + 1836 owners/colours; the in-game map renderer
   (buildMap/renderMapDynamic, map-life's section) is not touched or reused
   because it is bound to #map, G.state and the game camera.
   Panel stats come from ONE preview state created exactly like a real start
   (sim.createGame(null) + military.initArmies, mirroring startGame) and read
   through sim.nationStats, so the numbers match 1 Jan 1836 in game. */
export const RECOMMENDED_STARTS = [
  { id: 'WAL', label: 'Flagship · guided', note: 'Unite Romania' },
  { id: 'FRA', label: 'Easy Great Power', note: 'Rich and restless' },
  { id: 'GBR', label: 'Easy Great Power', note: 'Workshop of the world' },
  { id: 'JPN', label: 'Interesting', note: 'Modernize or be opened' },
  { id: 'BRA', label: 'Interesting', note: 'Coffee, slavery, empire' },
  { id: 'ETH', label: 'Interesting minor', note: 'Old empire, hard century' },
];
const FORMAL_NAMES = {
  WAL: 'Principality of Wallachia', MOL: 'Principality of Moldavia',
  FRA: 'Kingdom of France', GBR: 'United Kingdom of Great Britain and Ireland',
  PRU: 'Kingdom of Prussia', AUS: 'Austrian Empire', RUS: 'Russian Empire',
  OTT: 'Ottoman Empire', SPA: 'Kingdom of Spain', POR: 'Kingdom of Portugal',
  NLD: 'Kingdom of the Netherlands', BEL: 'Kingdom of Belgium',
  SWE: 'Kingdom of Sweden', DEN: 'Kingdom of Denmark', SWI: 'Swiss Confederation',
  SAR: 'Kingdom of Sardinia', SIC: 'Kingdom of the Two Sicilies', PAP: 'Papal States',
  TUS: 'Grand Duchy of Tuscany', BAV: 'Kingdom of Bavaria', SAX: 'Kingdom of Saxony',
  HAN: 'Kingdom of Hanover', WUR: 'Kingdom of Württemberg', GRE: 'Kingdom of Greece',
  SRB: 'Principality of Serbia', MNE: 'Prince-Bishopric of Montenegro',
  EGY: 'Egypt', USA: 'United States of America', MEX: 'Mexican Republic',
  TEX: 'Republic of Texas', BRA: 'Empire of Brazil', ARG: 'Argentine Confederation',
  CHL: 'Republic of Chile', PER: 'Republic of Peru', BOL: 'Republic of Bolivia',
  PRY: 'Republic of Paraguay', URY: 'Oriental Republic of Uruguay',
  COL: 'Republic of New Granada', VEN: 'Republic of Venezuela',
  ECU: 'Republic of Ecuador', CAM: 'Federal Republic of Central America',
  CAN: 'British North America', HAI: 'Republic of Haiti',
  QIN: 'Great Qing Empire', JPN: 'Tokugawa Shogunate (Japan)',
  IND: 'British India (East India Company)', PRI: 'Indian Princely States',
  SIA: 'Kingdom of Siam', IRN: 'Qajar Persia', AFG: 'Emirate of Afghanistan',
  KOR: 'Joseon Korea', VIE: 'Empire of Dai Nam (Vietnam)', BUR: 'Konbaung Burma',
  ETH: 'Ethiopian Empire', ZUL: 'Zulu Kingdom', TRV: 'Boer Republics',
  MOR: 'Sultanate of Morocco', SOK: 'Sokoto Caliphate', LBR: 'Liberia',
  MAD: 'Kingdom of Madagascar',
};
export function formalNationName(id, fallback = '') {
  return FORMAL_NAMES[id] || fallback || id || '—';
}
export function powerTier(rank, popK = 0) {
  if (isNum(rank) && rank <= 8) return 'Great Power';
  if (isNum(rank) && rank <= 20) return 'Major Power';
  if (popK >= 4000) return 'Regional Power';
  if (popK >= 800) return 'Minor Power';
  return 'Small State';
}
// Difficulty pips 1 (easiest) .. 5 (hardest), with the reason shown in panel.
export function startDifficulty(id, s = {}) {
  const rank = isNum(s.rank) ? s.rank : 99;
  const pop = s.pop || 0;
  if (id === 'WAL' || id === 'MOL') return { pips: 3, label: 'Guided flagship',
    why: 'Small and under Ottoman suzerainty, but the campaign is guided: union, independence, kingdom.' };
  if (rank <= 8) return { pips: id === 'QIN' || id === 'OTT' ? 3 : 1,
    label: id === 'QIN' || id === 'OTT' ? 'Great Power, hard century' : 'Easy Great Power',
    why: id === 'QIN' ? 'Vast population and economy, low literacy and gunboats coming.'
      : id === 'OTT' ? 'A Great Power holding together subjects who want out.'
      : 'Top-eight power: money, industry and armies from day one.' };
  if (rank <= 20) return { pips: 2, label: 'Major Power',
    why: 'Strong enough to matter, with room to climb into the top eight.' };
  if (s.suzerain) return { pips: pop >= 4000 ? 3 : 4, label: 'Subject state',
    why: 'You start under an overlord: grow inside the relationship, then slip it.' };
  if (pop >= 4000) return { pips: 3, label: 'Regional Power',
    why: 'A real population and economy, but the Great Powers set the weather.' };
  if (pop >= 800) return { pips: 4, label: 'Hard minor',
    why: 'Small treasury, small army: diplomacy and timing are your weapons.' };
  return { pips: 5, label: 'Very hard',
    why: 'A small state in a century of empires. Survival is an achievement.' };
}
export function formatPopulationK(popK) {
  if (!isNum(popK)) return '—';
  if (popK >= 100000) return `${fmt(popK / 1000, 0)}M`;
  if (popK >= 1000) return `${fmt(popK / 1000, 2)}M`;
  return `${fmt(popK)}k`;
}
const NATION_ALIASES = {
  romania: ['WAL', 'MOL'], romanian: ['WAL', 'MOL'], britain: ['GBR'], england: ['GBR'],
  uk: ['GBR'], china: ['QIN'], turkey: ['OTT'], turkish: ['OTT'], america: ['USA'],
  germany: ['PRU', 'BAV', 'SAX', 'HAN', 'WUR'], prussia: ['PRU'], italy: ['SAR', 'SIC', 'PAP', 'TUS'],
  persia: ['IRN'], iran: ['IRN'], thailand: ['SIA'], vietnam: ['VIE'], korea: ['KOR'],
  holland: ['NLD'], netherlands: ['NLD'], austria: ['AUS'], russia: ['RUS'],
  india: ['IND', 'PRI'], canada: ['CAN'], colombia: ['COL'], uruguay: ['URY'],
  ethiopia: ['ETH'], abyssinia: ['ETH'], morocco: ['MOR'], burma: ['BUR'],
  myanmar: ['BUR'], japan: ['JPN'], egypt: ['EGY'], greece: ['GRE'], serbia: ['SRB'],
  montenegro: ['MNE'], switzerland: ['SWI'], swiss: ['SWI'], spain: ['SPA'],
  portugal: ['POR'], sweden: ['SWE'], denmark: ['DEN'], belgium: ['BEL'],
  france: ['FRA'], brazil: ['BRA'], mexico: ['MEX'], texas: ['TEX'],
  argentina: ['ARG'], chile: ['CHL'], peru: ['PER'], bolivia: ['BOL'],
  paraguay: ['PRY'], venezuela: ['VEN'], ecuador: ['ECU'], haiti: ['HAI'],
  afghanistan: ['AFG'], madagascar: ['MAD'], liberia: ['LBR'], zulu: ['ZUL'],
  sokoto: ['SOK'], wallachia: ['WAL'], moldavia: ['MOL'], moldova: ['MOL'],
};
// Ranked nation search over [{id,name,leader,govType}]; aliases first.
export function searchNations(query, nations, limit = 8) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const byId = new Map((nations || []).map((n) => [n.id, n]));
  const out = []; const seen = new Set();
  const push = (id) => { if (byId.has(id) && !seen.has(id)) { seen.add(id); out.push(id); } };
  for (const [alias, ids] of Object.entries(NATION_ALIASES)) {
    if (alias.startsWith(q) || q.startsWith(alias)) ids.forEach(push);
  }
  const scored = [];
  for (const n of nations || []) {
    const name = String(n.name || '').toLowerCase();
    const hay = `${name} ${String(n.id).toLowerCase()} ${String(n.leader || '').toLowerCase()} ${String(n.govType || '').toLowerCase()}`;
    let score = -1;
    if (name.startsWith(q)) score = 0;
    else if (name.includes(q)) score = 1;
    else if (hay.includes(q)) score = 2;
    if (score >= 0) scored.push([score, name, n.id]);
  }
  scored.sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]));
  for (const [, , id] of scored) push(id);
  return out.slice(0, limit);
}
export function pickRandomNation(ids, current, rng = Math.random) {
  const pool = (ids || []).filter((id) => id && id !== current);
  if (!pool.length) return current || null;
  return pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
}
const SEL_RELIEF_URL = new URL('./relief.webp', import.meta.url).href;
const SEL = {
  selected: null, hover: null, list: false, built: false, wired: false,
  backdropBuilt: false, preview: null, ranks: new Map(), statsCache: new Map(),
  view: { cx: 900, cy: 450, k: 1 }, anim: null, pointers: new Map(),
  pinch: null, dragMoved: 0, downAt: 0, downPos: null, labelRecords: [],
  pathsByOwner: new Map(), markers: [], searchResults: [],
};
function selPreview() {
  if (SEL.preview) return SEL.preview;
  if (typeof sim().createGame !== 'function') return null;
  try {
    SEL.preview = sim().createGame(null);
    if (typeof mil().initArmies === 'function' &&
        !Object.keys(SEL.preview.armies || {}).length) mil().initArmies(SEL.preview);
  } catch { SEL.preview = null; }
  if (SEL.preview && typeof sim().rankings === 'function') {
    try {
      for (const r of sim().rankings(SEL.preview)) {
        if (r.id && r.id !== 'UNC') SEL.ranks.set(r.id, r.rank);
      }
    } catch { /* ranks fall back to tier by population */ }
  }
  return SEL.preview;
}
const selNationState = (id) => (SEL.preview ? getOf(SEL.preview.nations, id) : undefined) || {};
function selStats(id) {
  if (SEL.statsCache.has(id)) return SEL.statsCache.get(id);
  const preview = selPreview();
  let s = { ...fallbackStats(id) };
  if (preview && typeof sim().nationStats === 'function') {
    try { s = { ...s, ...sim().nationStats(preview, id), id }; } catch { /* defs fallback */ }
  }
  if (preview) {
    const armies = entriesOf(preview.armies).map(([, a]) => a).filter((a) => a.nation === id);
    const fleets = entriesOf(preview.fleets).map(([, f]) => f).filter((f) => f.nation === id);
    s.brigades = armies.reduce((sum, a) => sum + (a.brigades?.length || 0), 0);
    s.ships = fleets.reduce((sum, f) => sum + (isNum(f.ships) ? f.ships : 0), 0);
    s.suzerain = selNationState(id).suzerain || null;
  }
  s.rank = SEL.ranks.get(id) || s.rank || null;
  SEL.statsCache.set(id, s);
  return s;
}
function selSubjects(id) {
  if (!selPreview()) return [];
  return entriesOf(SEL.preview.nations)
    .filter(([, n]) => n && n.suzerain === id && n.alive !== false)
    .map(([nid]) => nid).filter((nid) => selStats(nid).provinces > 0);
}
function selCultureReligion(id) {
  const preview = selPreview();
  const cultures = new Map(); const religions = new Map(); let total = 0;
  const provs = preview ? entriesOf(preview.provinces).map(([, p]) => p)
    .filter((p) => p && p.owner === id)
    : provinceDefs().filter((p) => (p.owner1836 || p.owner) === id);
  for (const p of provs) {
    const pop = isNum(p.pop) ? p.pop : 0; total += pop;
    for (const [c, share] of Object.entries(cultureShares(p))) {
      if (isNum(share)) cultures.set(c, (cultures.get(c) || 0) + share * pop);
    }
    if (p.religion) religions.set(p.religion, (religions.get(p.religion) || 0) + pop);
  }
  const top = (m) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)
    .map(([k, v]) => [titleCase(k), total ? Math.round(v / total * 100) : 0])
    .filter(([, v]) => v > 0);
  return { cultures: top(cultures), religions: top(religions) };
}
function selLawName(group, lawId) {
  const g = getOf(data().LAW_GROUPS, group);
  const law = (g?.laws || []).find((l) => l.id === lawId);
  return law?.name || titleCase(lawId || '');
}
const selPips = (pips) => `<span class="sel-pips" title="Difficulty ${pips} of 5" aria-label="Difficulty ${pips} of 5">${'●'.repeat(pips)}${'○'.repeat(5 - pips)}</span>`;

/* ---- main menu ---- */
function buildMenuBackdrop() {
  const el = $('#menuBackdrop');
  if (!el || SEL.backdropBuilt) return;
  SEL.backdropBuilt = true;
  let grat = '';
  for (let lon = -165; lon <= 180; lon += 15) grat += `M${lonToX(lon)} 0L${lonToX(lon)} ${MAP_H}`;
  for (let lat = -60; lat <= 60; lat += 15) grat += `M0 ${latToY(lat)}L${MAP_W} ${latToY(lat)}`;
  el.innerHTML = `<svg class="menu-backdrop-svg" viewBox="0 0 ${MAP_W} ${MAP_H}"
    preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="menuOcean" x1="0" y1="0" x2="0.7" y2="1">
        <stop offset="0" stop-color="#aec9d4"></stop>
        <stop offset="0.5" stop-color="#93b8c7"></stop>
        <stop offset="1" stop-color="#729db2"></stop>
      </linearGradient>
      <clipPath id="menuLandClip"><path d="${MAPGEO.LAND_PATH}"></path></clipPath>
    </defs>
    <rect x="-200" y="-100" width="2200" height="1100" fill="url(#menuOcean)"></rect>
    <path class="menu-graticule" d="${grat}"></path>
    <path class="menu-land" d="${MAPGEO.LAND_PATH}"></path>
    <image href="${SEL_RELIEF_URL}" x="0" y="0" width="${MAP_W}" height="${MAP_H}"
      preserveAspectRatio="none" clip-path="url(#menuLandClip)" opacity="0.82"></image>
    <path class="menu-coast" d="${MAPGEO.LAND_PATH}"></path>
    <path class="menu-rivers" d="${MAPGEO.RIVERS_TIER1}"></path>
  </svg>`;
  el.classList.toggle('menu-anim-off', !G.mapAnim);
}
function menuContinueInfo() {
  let json = null;
  try { json = localStorage.getItem(SAVE_KEY); } catch { /* storage unavailable */ }
  if (!json) return null;
  let label = 'Load your saved game';
  try {
    const s = JSON.parse(json);
    const who = s.player ? (nationDef(s.player).name || s.player) : 'Observer';
    const d = s.date || {};
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    if (d.y) label = `${who} · ${d.d || 1} ${months[clamp((d.m || 1) - 1, 0, 11)]} ${d.y}`;
  } catch { /* keep generic label */ }
  return label;
}
function showMainMenu() {
  const menu = $('#mainMenu'); const select = $('#nationSelect'); const game = $('#gameScreen');
  if (game) game.hidden = true;
  if (select) select.hidden = true;
  if (menu) menu.hidden = false;
  buildMenuBackdrop();
  const info = menuContinueInfo();
  const cont = $('#menuContinue');
  if (cont) cont.hidden = !info;
  const sub = $('#menuContinueSub');
  if (sub && info) sub.textContent = info;
  renderSelectFlavor();
  window.scrollTo(0, 0);
}
function showSettings() {
  const pacing = (() => {
    try { return localStorage.getItem('victoria-ian-event-pacing') || 'normal'; }
    catch { return 'normal'; }
  })();
  const seg = (key, options, current) => `<div class="menu-seg" role="group">${options.map(([v, label]) =>
    `<button type="button" class="menu-seg-btn${v === current ? ' active' : ''}"
      aria-pressed="${v === current}" data-action="menu-setting" data-key="${key}" data-value="${v}">${label}</button>`).join('')}</div>`;
  openModal(`
    <h2>Settings</h2>
    <div class="menu-setting"><h3>Event frequency</h3>
      <p>Major historical events always interrupt; on calm/normal, flavour goes to the journal.</p>
      ${seg('event-pacing', [['calm', 'Calm'], ['normal', 'Normal'], ['lively', 'Lively']], pacing)}</div>
    <div class="menu-setting"><h3>Map animation</h3>
      <p>River flow, battle pulses and other map motion.</p>
      ${seg('map-anim', [['on', 'On'], ['off', 'Off']], G.mapAnim ? 'on' : 'off')}</div>
    <div class="menu-setting"><h3>Text size</h3>
      <p>Comfortable enlarges panel text for phone reading.</p>
      ${seg('ui-scale', [['compact', 'Compact'], ['comfortable', 'Comfortable']],
        G.uiComfortable ? 'comfortable' : 'compact')}</div>
    <div class="btn-row"><button type="button" class="btn btn-gold" data-action="close-modal">Done</button></div>`);
}
function applyMenuSetting(key, value) {
  try {
    if (key === 'event-pacing') localStorage.setItem('victoria-ian-event-pacing', value);
    if (key === 'map-anim') {
      G.mapAnim = value === 'on';
      localStorage.setItem('victoria-ian-map-anim', value);
      $('#menuBackdrop')?.classList.toggle('menu-anim-off', !G.mapAnim);
      if (typeof applyMapAnim === 'function') applyMapAnim();
    }
    if (key === 'ui-scale') {
      G.uiComfortable = value === 'comfortable';
      document.body.classList.toggle('ui-comfortable', G.uiComfortable);
      localStorage.setItem('victoria-ian-ui-scale', value);
    }
  } catch { /* private mode: setting applies for the session only */ }
  showSettings();
}

/* ---- selection map (separate lightweight SVG; see header note) ---- */
function selOwnerOf(p) { return p.owner1836 || p.owner || 'UNC'; }
// Metropole cluster: provinces near the capital. Colonial empires (GBR/FRA/
// SPA/POR/NLD) would otherwise get labels in the ocean and cameras framing
// half the planet; contiguous empires keep their full extent for fitting.
function selCluster(id) {
  const provs = provinceDefs().filter((p) => selOwnerOf(p) === id);
  const cap = provinceDef(nationDef(id).capital);
  const areaOf = (p) => MAPGEO.PROVINCE_AREA[p.id] || 40;
  const totalArea = provs.reduce((s, p) => s + areaOf(p), 0);
  if (!isNum(cap.x)) return { provs, cluster: provs, totalArea, clusterArea: totalArea };
  const cluster = provs.filter((p) => Math.hypot(p.x - cap.x, p.y - cap.y) <= 75);
  const clusterArea = cluster.reduce((s, p) => s + areaOf(p), 0);
  return { provs, cluster: cluster.length ? cluster : provs, totalArea, clusterArea };
}
function selPlayableSet() {
  if (!SEL.playableSet || !SEL.playableSet.size) {
    SEL.playableSet = new Set(playableNationIds());
  }
  return SEL.playableSet;
}
function buildSelMap() {
  const svg = $('#selMap');
  if (!svg || SEL.built) return;
  SEL.built = true;
  const provs = provinceDefs();
  const ownerByProv = new Map(provs.map((p) => [String(p.id), selOwnerOf(p)]));
  let provHtml = '';
  for (const p of provs) {
    const d = MAPGEO.PROVINCE_POLYGONS[p.id] || '';
    if (!d) continue;
    const owner = selOwnerOf(p);
    const unc = owner === 'UNC';
    const fill = unc ? '#d8cdb0' : (nationDef(owner).color || '#b8a888');
    provHtml += `<path class="sel-prov${unc ? ' sel-unc' : ''}" data-owner="${esc(owner)}"
      data-province="${esc(p.id)}" d="${d}" fill="${esc(fill)}"
      fill-opacity="${unc ? 0.3 : 0.46}"><title>${esc(p.name)}${unc ? ' — uncolonized' : ` — ${esc(nationDef(owner).name || owner)}`}</title></path>`;
  }
  const thin = MAPGEO.BORDER_SEGMENTS.map((s) => s[2]).join('');
  const nationBorders = MAPGEO.BORDER_SEGMENTS
    .filter(([a, b]) => b && ownerByProv.get(String(a)) !== ownerByProv.get(String(b)))
    .map((s) => s[2]).join('');
  let grat = '';
  for (let lon = -165; lon <= 180; lon += 15) grat += `M${lonToX(lon)} 0L${lonToX(lon)} ${MAP_H}`;
  for (let lat = -60; lat <= 60; lat += 15) grat += `M0 ${latToY(lat)}L${MAP_W} ${latToY(lat)}`;
  // Nation labels: area-weighted centroid, size from territory area.
  const agg = new Map();
  for (const owner of new Set(provs.map(selOwnerOf))) {
    if (owner === 'UNC') continue;
    const { cluster, totalArea } = selCluster(owner);
    let x = 0; let y = 0; let w = 0;
    for (const p of cluster) {
      const area = MAPGEO.PROVINCE_AREA[p.id] || 40;
      const c = MAPGEO.PROVINCE_CENTROID[p.id] || [p.x, p.y];
      x += c[0] * area; y += c[1] * area; w += area;
    }
    if (w) agg.set(owner, { area: totalArea, x, y, w });
  }
  const SHORT = { AUS: 'AUSTRIA', RUS: 'RUSSIAN EMPIRE', PRU: 'PRUSSIA',
    FRA: 'FRANCE', SPA: 'SPAIN', GBR: 'UNITED KINGDOM', QIN: 'QING CHINA',
    OTT: 'OTTOMAN EMPIRE', CAN: 'BRITISH N. AMERICA', PRI: 'PRINCELY STATES',
    IND: 'BRITISH INDIA', SAR: 'SARDINIA', SIC: 'TWO SICILIES', PAP: 'PAPAL STATES',
    CAM: 'CENTRAL AMERICA', USA: 'UNITED STATES', BRA: 'BRAZIL' };
  SEL.labelRecords = [...agg.entries()].map(([id, a]) => {
    const text = SHORT[id] || String(nationDef(id).name || id).toUpperCase();
    const size = clamp(9.5 + Math.sqrt(a.area) * 0.30, 10, 27) * clamp(15 / text.length, 0.55, 1);
    return { id, x: a.x / a.w, y: a.y / a.w, area: a.area, text, size, el: null };
  }).sort((a, b) => b.area - a.area);
  const labelHtml = SEL.labelRecords.map((r) =>
    `<text class="sel-nation-label" data-sel-label="${esc(r.id)}" x="${r.x.toFixed(1)}" y="${r.y.toFixed(1)}"
      style="font-size:calc(${r.size.toFixed(1)}px * var(--sel-invk,1) * var(--sel-label-scale,1))">${esc(r.text)}</text>`).join('');
  const markerHtml = RECOMMENDED_STARTS.map(({ id }) => {
    const cap = provinceDef(nationDef(id).capital);
    const c = MAPGEO.PROVINCE_CENTROID[nationDef(id).capital] || [cap.x, cap.y];
    if (!isNum(c[0])) return '';
    return `<g class="sel-marker" data-nation="${esc(id)}" transform="translate(${c[0]} ${c[1]})">
      <circle class="sel-marker-ring" r="11"></circle><text class="sel-marker-star" y="4">★</text>
      <title>Recommended start: ${esc(nationDef(id).name || id)}</title></g>`;
  }).join('');
  svg.innerHTML = `<defs>
      <linearGradient id="selOcean" x1="0" y1="0" x2="0.7" y2="1">
        <stop offset="0" stop-color="#aec9d4"></stop>
        <stop offset="0.5" stop-color="#93b8c7"></stop>
        <stop offset="1" stop-color="#729db2"></stop>
      </linearGradient>
      <clipPath id="selLandClip"><path d="${MAPGEO.LAND_PATH}"></path></clipPath>
    </defs><g id="selWorld">
      <rect class="sel-ocean" x="-600" y="-400" width="3000" height="1700" fill="url(#selOcean)"></rect>
      <path class="sel-graticule" d="${grat}"></path>
      <path class="sel-land" d="${MAPGEO.LAND_PATH}"></path>
      <image class="sel-relief" href="${SEL_RELIEF_URL}" x="0" y="0" width="${MAP_W}" height="${MAP_H}"
        preserveAspectRatio="none" clip-path="url(#selLandClip)"></image>
      <g clip-path="url(#selLandClip)">${provHtml}</g>
      <path class="sel-prov-borders" d="${thin}"></path>
      <path class="sel-nation-borders" d="${nationBorders}"></path>
      <path class="sel-lakes" d="${MAPGEO.LAKES_PATH}"></path>
      <path class="sel-rivers" d="${MAPGEO.RIVERS_TIER1}"></path>
      <path class="sel-coast" d="${MAPGEO.LAND_PATH}"></path>
      <g id="selLabels">${labelHtml}</g>
      <g id="selMarkers">${markerHtml}</g>
    </g>`;
  SEL.pathsByOwner = new Map();
  for (const el of $$('.sel-prov', svg)) {
    const owner = el.dataset.owner;
    if (!SEL.pathsByOwner.has(owner)) SEL.pathsByOwner.set(owner, []);
    SEL.pathsByOwner.get(owner).push(el);
  }
  for (const r of SEL.labelRecords) r.el = svg.querySelector(`[data-sel-label="${r.id}"]`);
  SEL.markers = $$('.sel-marker', svg).map((el) => ({
    el, id: el.dataset.nation,
    x: parseFloat(el.getAttribute('transform').match(/translate\(([-\d.]+)/)[1]),
    y: parseFloat(el.getAttribute('transform').match(/translate\([-\d.]+ ([-\d.]+)\)/)[1]),
  }));
  wireSelMap(svg);
}
function selMapSize() {
  const svg = $('#selMap');
  const r = svg?.getBoundingClientRect();
  return { w: r?.width || 900, h: r?.height || 560 };
}
function selScale() {
  const { w, h } = selMapSize();
  return Math.min(w / MAP_W, h / MAP_H) * SEL.view.k;
}
function applySelView() {
  const svg = $('#selMap'); const world = $('#selWorld');
  if (!svg || !world) return;
  const { w, h } = selMapSize();
  const scale = selScale();
  const { cx, cy } = SEL.view;
  world.setAttribute('transform',
    `translate(${(w / 2).toFixed(1)} ${(h / 2).toFixed(1)}) scale(${scale.toFixed(4)}) translate(${(-cx).toFixed(1)} ${(-cy).toFixed(1)})`);
  svg.style.setProperty('--sel-invk', String(1 / scale));
  svg.style.setProperty('--sel-label-scale', String(clamp(w / 900, 0.45, 1)));
  svg.dataset.view = `${cx.toFixed(0)},${cy.toFixed(0)},${SEL.view.k.toFixed(2)}`;
  for (const m of SEL.markers) {
    m.el.setAttribute('transform', `translate(${m.x} ${m.y}) scale(${(1 / scale).toFixed(4)})`);
  }
  layoutSelLabels(w, h, scale);
}
function layoutSelLabels(w, h, scale) {
  const { cx, cy, k } = SEL.view;
  const minArea = 3400 / Math.pow(Math.max(k, 0.85), 1.7);
  const placed = [];
  const ordered = SEL.labelOrder || (SEL.labelOrder = [...SEL.labelRecords].sort((a, b) => {
    const pri = (r) => (FEATURED.includes(r.id) || GREAT_POWERS.includes(r.id) ? 0 : 1);
    return pri(a) - pri(b) || b.area - a.area;
  }));
  for (const r of ordered) {
    if (!r.el) continue;
    const sx = w / 2 + (r.x - cx) * scale; const sy = h / 2 + (r.y - cy) * scale;
    let show = (r.area >= minArea || r.id === SEL.selected || r.id === SEL.hover) &&
      sx > -80 && sx < w + 80 && sy > -30 && sy < h + 30;
    if (show) {
      const ls = clamp(w / 900, 0.45, 1);
      const bw = r.size * ls * 0.78 * r.text.length; const bh = r.size * ls * 1.25;
      const box = [sx - bw / 2, sy - bh / 2, sx + bw / 2, sy + bh / 2];
      if (r.id !== SEL.selected &&
          placed.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) {
        show = false;
      } else placed.push(box);
    }
    const display = show ? '' : 'none';
    if (r.el.style.display !== display) r.el.style.display = display;
    r.el.classList.toggle('sel-label-selected', r.id === SEL.selected);
  }
}
function selAnimateTo(target, ms = 650) {
  if (SEL.anim) cancelAnimationFrame(SEL.anim);
  const from = { ...SEL.view };
  const to = { cx: target.cx, cy: target.cy, k: clamp(target.k, 0.85, 28) };
  if (!G.mapAnim || ms <= 0) { SEL.view = to; applySelView(); return; }
  const t0 = performance.now();
  const step = (now) => {
    const t = clamp((now - t0) / ms, 0, 1);
    const e = 1 - Math.pow(1 - t, 3);
    SEL.view = {
      cx: from.cx + (to.cx - from.cx) * e,
      cy: from.cy + (to.cy - from.cy) * e,
      k: Math.exp(Math.log(from.k) + (Math.log(to.k) - Math.log(from.k)) * e),
    };
    applySelView();
    SEL.anim = t < 1 ? requestAnimationFrame(step) : null;
  };
  SEL.anim = requestAnimationFrame(step);
}
function selFitBox(box, animate = true) {
  const { w, h } = selMapSize();
  const base = Math.min(w / MAP_W, h / MAP_H);
  const x0 = lonToX(box.lon[0]); const x1 = lonToX(box.lon[1]);
  const y0 = latToY(box.lat[1]); const y1 = latToY(box.lat[0]);
  const k = clamp(Math.min(w / Math.max(1, x1 - x0), h / Math.max(1, y1 - y0)) / base, 0.85, 28);
  const target = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, k };
  if (animate) selAnimateTo(target); else { SEL.view = target; applySelView(); }
}
function selFitNation(id, animate = true) {
  const { provs: all, cluster, totalArea, clusterArea } = selCluster(id);
  const provs = clusterArea >= totalArea * 0.55 ? cluster : all;
  if (!provs.length) return;
  let x0 = 1e9; let x1 = -1e9; let y0 = 1e9; let y1 = -1e9;
  for (const p of provs) {
    const c = MAPGEO.PROVINCE_CENTROID[p.id] || [p.x, p.y];
    const r = Math.sqrt((MAPGEO.PROVINCE_AREA[p.id] || 40) / Math.PI) * 0.95;
    x0 = Math.min(x0, c[0] - r); x1 = Math.max(x1, c[0] + r);
    y0 = Math.min(y0, c[1] - r); y1 = Math.max(y1, c[1] + r);
  }
  const { w, h } = selMapSize();
  const base = Math.min(w / MAP_W, h / MAP_H);
  const pad = 1.35;
  const k = clamp(Math.min(w / Math.max(24, (x1 - x0) * pad),
    h / Math.max(24, (y1 - y0) * pad)) / base, 0.9, 13);
  const target = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, k };
  if (animate) selAnimateTo(target); else { SEL.view = target; applySelView(); }
}
function selHighlight() {
  for (const [owner, paths] of SEL.pathsByOwner) {
    const related = SEL.selected &&
      (selNationState(owner).suzerain === SEL.selected ||
       selNationState(SEL.selected).suzerain === owner);
    const cls = owner === SEL.selected ? 'sel-selected'
      : related ? 'sel-related' : owner === SEL.hover ? 'sel-hovered' : '';
    for (const el of paths) {
      el.classList.toggle('sel-selected', cls === 'sel-selected');
      el.classList.toggle('sel-related', cls === 'sel-related');
      el.classList.toggle('sel-hovered', cls === 'sel-hovered');
    }
  }
  applySelView();
}
function wireSelMap(svg) {
  if (SEL.wired) return;
  SEL.wired = true;
  const toLocal = (e) => {
    const r = svg.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (SEL.anim) cancelAnimationFrame(SEL.anim);
    const [px, py] = toLocal(e);
    const { w, h } = selMapSize();
    const scale0 = selScale();
    const mx = SEL.view.cx + (px - w / 2) / scale0;
    const my = SEL.view.cy + (py - h / 2) / scale0;
    SEL.view.k = clamp(SEL.view.k * Math.exp(-e.deltaY * 0.0016), 0.85, 28);
    const scale1 = selScale();
    SEL.view.cx = mx - (px - w / 2) / scale1;
    SEL.view.cy = my - (py - h / 2) / scale1;
    applySelView();
  }, { passive: false });
  svg.addEventListener('pointerdown', (e) => {
    svg.setPointerCapture?.(e.pointerId);
    if (SEL.anim) cancelAnimationFrame(SEL.anim);
    SEL.pointers.set(e.pointerId, toLocal(e));
    SEL.dragMoved = 0; SEL.downAt = performance.now(); SEL.downPos = toLocal(e);
    if (SEL.pointers.size === 2) {
      const [a, b] = [...SEL.pointers.values()];
      SEL.pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), k: SEL.view.k,
        cx: SEL.view.cx, cy: SEL.view.cy, mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
    }
    svg.classList.add('sel-dragging');
  });
  svg.addEventListener('pointermove', (e) => {
    const [px, py] = toLocal(e);
    if (!SEL.pointers.has(e.pointerId)) { // hover (mouse, no button)
      if (e.pointerType === 'mouse') {
        const owner = e.target?.dataset?.owner || e.target?.closest?.('.sel-marker')?.dataset?.nation;
        const playable = owner && owner !== 'UNC' && selPlayableSet().has(owner);
        const next = playable ? owner : null;
        if (next !== SEL.hover) { SEL.hover = next; selHighlight(); }
        const chip = $('#selHover');
        if (chip) {
          if (next) {
            const s = selStats(next);
            const diff = startDifficulty(next, s);
            chip.innerHTML = `${flagHtml(next, 20, 1836)} <b>${esc(nationDef(next).name || next)}</b>
              <span>${esc(powerTier(s.rank, s.pop))} · ${esc(diff.label)} ${selPips(diff.pips)}</span>`;
            chip.hidden = false;
            chip.style.left = `${px + 14}px`; chip.style.top = `${py + 14}px`;
          } else chip.hidden = true;
        }
      }
      return;
    }
    const prev = SEL.pointers.get(e.pointerId);
    SEL.pointers.set(e.pointerId, [px, py]);
    SEL.dragMoved += Math.abs(px - prev[0]) + Math.abs(py - prev[1]);
    const { w, h } = selMapSize();
    if (SEL.pointers.size === 2 && SEL.pinch) {
      const [a, b] = [...SEL.pointers.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const scale0 = Math.min(w / MAP_W, h / MAP_H) * SEL.pinch.k;
      const mx = SEL.pinch.cx + (SEL.pinch.mid[0] - w / 2) / scale0;
      const my = SEL.pinch.cy + (SEL.pinch.mid[1] - h / 2) / scale0;
      SEL.view.k = clamp(SEL.pinch.k * (d / Math.max(1, SEL.pinch.d)), 0.85, 28);
      const scale1 = selScale();
      SEL.view.cx = mx - (mid[0] - w / 2) / scale1;
      SEL.view.cy = my - (mid[1] - h / 2) / scale1;
    } else if (SEL.pointers.size === 1) {
      const scale = selScale();
      SEL.view.cx -= (px - prev[0]) / scale;
      SEL.view.cy -= (py - prev[1]) / scale;
      SEL.view.cx = clamp(SEL.view.cx, -100, MAP_W + 100);
      SEL.view.cy = clamp(SEL.view.cy, -60, MAP_H + 60);
    }
    applySelView();
  });
  const endPointer = (e) => {
    const wasTap = SEL.pointers.size === 1 && SEL.dragMoved < 7 &&
      performance.now() - SEL.downAt < 600;
    SEL.pointers.delete(e.pointerId);
    if (SEL.pointers.size < 2) SEL.pinch = null;
    if (!SEL.pointers.size) svg.classList.remove('sel-dragging');
    if (wasTap && e.type === 'pointerup') {
      const hit = document.elementFromPoint(e.clientX, e.clientY);
      const owner = hit?.dataset?.owner ||
        hit?.closest?.('.sel-marker')?.dataset?.nation;
      if (owner && owner !== 'UNC' && selPlayableSet().has(owner)) {
        selectNation(owner, { ease: true });
      }
    }
  };
  svg.addEventListener('pointerup', endPointer);
  svg.addEventListener('pointercancel', endPointer);
  svg.addEventListener('pointerleave', () => {
    if (SEL.hover) { SEL.hover = null; selHighlight(); }
    const chip = $('#selHover'); if (chip) chip.hidden = true;
  });
  svg.addEventListener('dblclick', (e) => {
    const [px, py] = toLocal(e);
    const { w, h } = selMapSize();
    const scale0 = selScale();
    const mx = SEL.view.cx + (px - w / 2) / scale0;
    const my = SEL.view.cy + (py - h / 2) / scale0;
    selAnimateTo({ cx: mx, cy: my, k: SEL.view.k * 1.9 }, 380);
  });
}

/* ---- selection panel + flow ---- */
function renderSelRecommended() {
  const el = $('#selRecommended');
  if (!el) return;
  el.innerHTML = `<span class="sel-rec-title">Recommended starts</span>` +
    RECOMMENDED_STARTS.filter(({ id }) => nationDef(id).name).map(({ id, label, note }) => {
      const s = selStats(id); const diff = startDifficulty(id, s);
      return `<button type="button" class="sel-rec${SEL.selected === id ? ' active' : ''}"
        data-action="sel-pick" data-nation="${esc(id)}" title="${esc(note)}">
        ${flagHtml(id, 24, 1836)}<span class="sel-rec-name">${esc(nationDef(id).name)}</span>
        <span class="sel-rec-label">${esc(label)}</span>${selPips(diff.pips)}</button>`;
    }).join('');
}
function renderSelPanel() {
  const panel = $('#selPanel');
  if (!panel) return;
  const id = SEL.selected;
  if (!id) {
    panel.innerHTML = `<div class="sel-panel-inner"><h3>Choose your nation</h3>
      <p>Click any country on the 1836 map, search by name, or start with a
      recommended campaign. The panel will tell you what you are taking on
      before you commit.</p>
      ${RECOMMENDED_STARTS.map(({ id: rid, label, note }) =>
        `<button type="button" class="sel-rec-row" data-action="sel-pick" data-nation="${esc(rid)}">
          ${flagHtml(rid, 30, 1836)}<span><b>${esc(nationDef(rid).name || rid)}</b>
          <small>${esc(label)} — ${esc(note)}</small></span></button>`).join('')}
      </div>`;
    return;
  }
  const d = nationDef(id); const s = selStats(id); const n = selNationState(id);
  const diff = startDifficulty(id, s);
  const capital = provinceDef(n.capital || d.capital);
  const { cultures, religions } = selCultureReligion(id);
  const subjects = selSubjects(id);
  const laws = n.laws || d.startingLaws || {};
  const lawLine = ['governance', 'economy', 'trade', 'voting', 'slavery']
    .filter((g) => laws[g]).map((g) => selLawName(g, laws[g])).join(' · ');
  const objectives = (Array.isArray(d.objectives) ? d.objectives : []).slice(0, 4)
    .map((o) => `<li>${esc(typeof o === 'string' ? o : (o.label || o.id || ''))}</li>`).join('');
  const flavorExtra = flavorStr('NATION_FLAVOR_EXTRA', id);
  const stat = (label, value) => `<div class="sel-stat"><span>${label}</span><b>${value}</b></div>`;
  panel.innerHTML = `<div class="sel-panel-inner" data-nation="${esc(id)}">
    <button type="button" class="sel-sheet-handle" data-action="sel-sheet-toggle"
      aria-label="Expand or collapse nation panel"><span></span></button>
    <div class="sel-panel-head" style="border-top:6px solid ${esc(d.color || '#b8a888')}">
      <div class="sel-panel-flag">${flagHtml(id, 64, 1836)}</div>
      <div>
        <h3>${esc(d.name || id)}</h3>
        <div class="sel-formal">${esc(formalNationName(id, d.name))}</div>
        <div class="sel-tier">${esc(powerTier(s.rank, s.pop))}${s.rank ? ` · rank #${s.rank}` : ''}
          · prestige ${fmt(s.prestige)}</div>
      </div>
    </div>
    <div class="sel-diff">${selPips(diff.pips)} <b>${esc(diff.label)}</b><span>${esc(diff.why)}</span></div>
    <div class="sel-stats">
      ${stat('Capital', esc(capital.name || titleCase(n.capital || d.capital || '—')))}
      ${stat('Population', formatPopulationK(s.pop))}
      ${stat('GDP', `£${fmt(s.gdp)}k`)}
      ${stat('Literacy', `${fmt(s.literacy, 0)}%`)}
      ${stat('Std. of living', fmt(s.sol, 0))}
      ${stat('Treasury', `£${fmt(s.treasury)}k`)}
      ${stat('Army', `${fmt(s.brigades)} brigades`)}
      ${stat('Navy', s.ships ? `${fmt(s.ships)} ships` : '—')}
      ${stat('Provinces', fmt(s.provinces))}
      ${stat('Leader', esc(d.leader || '—'))}
    </div>
    <div class="sel-block"><h4>Government &amp; laws</h4>
      <p>${esc(d.govType || '')}${lawLine ? `<br><span class="sel-muted">${esc(lawLine)}</span>` : ''}</p></div>
    ${s.suzerain || subjects.length ? `<div class="sel-block"><h4>${s.suzerain ? 'Overlord' : 'Subjects'}</h4>
      ${s.suzerain ? `<p>Subject of <button type="button" class="sel-link" data-action="sel-pick"
        data-nation="${esc(s.suzerain)}">${esc(nationDef(s.suzerain).name || s.suzerain)}</button></p>` : ''}
      ${subjects.length ? `<p>${subjects.map((sub) =>
        `<button type="button" class="sel-link" data-action="sel-pick" data-nation="${esc(sub)}">${esc(nationDef(sub).name || sub)}</button>`).join(' · ')}</p>` : ''}
      </div>` : ''}
    <div class="sel-block"><h4>Peoples</h4>
      <p>${cultures.map(([c, v]) => `${esc(c)} ${v}%`).join(' · ') || '—'}
      ${religions.length ? `<br><span class="sel-muted">${religions.map(([r, v]) => `${esc(r)} ${v}%`).join(' · ')}</span>` : ''}</p></div>
    ${d.briefing ? `<div class="sel-block"><h4>Situation, 1836</h4><p>${esc(d.briefing)}</p>
      ${flavorExtra ? `<p class="sel-flavor">${esc(flavorExtra)}</p>` : ''}</div>` : ''}
    ${objectives ? `<div class="sel-block"><h4>First goals</h4><ul class="sel-goals">${objectives}</ul></div>` : ''}
    <div class="sel-panel-actions">
      <button type="button" class="btn btn-gold sel-play" data-action="sel-play" data-nation="${esc(id)}">
        Play as ${esc(d.name || id)}</button>
      <button type="button" class="btn" data-action="start-observer">Observer instead</button>
    </div>
    <p class="sel-muted sel-start-note">Starts paused, 1 January 1836. Advisor and journal included.</p>
  </div>`;
  panel.scrollTop = 0;
  const startBtn = $('#selStartBtn');
  if (startBtn) {
    startBtn.textContent = `Start as ${d.name || id}`;
    startBtn.dataset.nation = id;
  }
}
function selectNation(id, { ease = true } = {}) {
  if (!id || !selPlayableSet().has(id)) return;
  selPreview();
  SEL.selected = id;
  selHighlight();
  renderSelPanel();
  renderSelRecommended();
  for (const card of $$('#selList .nation-card')) {
    card.classList.toggle('sel-card-selected', card.dataset.nation === id);
  }
  if (ease && !SEL.list) selFitNation(id, true);
}
function showSelection() {
  const menu = $('#mainMenu'); const select = $('#nationSelect'); const game = $('#gameScreen');
  if (menu) menu.hidden = true;
  if (game) game.hidden = true;
  if (select) select.hidden = false;
  selPreview();
  buildSelMap();
  renderSelRecommended();
  if (!SEL.selected) {
    SEL.selected = 'WAL';
    selHighlight();
    renderSelPanel();
    renderSelRecommended();
    requestAnimationFrame(() => selFitBox(
      REGION_BOXES[window.innerWidth <= 860 ? 'romania' : 'europe'], false));
  } else {
    selHighlight();
    renderSelPanel();
    requestAnimationFrame(() => applySelView());
  }
  window.scrollTo(0, 0);
}
function selSearchInput(value) {
  // Blur fires 'change' after typing: re-rendering the dropdown then would
  // detach the result row between mousedown and mouseup, eating the click.
  if (value === G.nationSearch && SEL.searchResults.length &&
      !$('#selSearchResults')?.hidden) return;
  G.nationSearch = value;
  const box = $('#selSearchResults');
  const q = String(value || '').trim();
  if (!q) {
    SEL.searchResults = [];
    if (box) { box.hidden = true; box.innerHTML = ''; }
  } else {
    const nations = [...selPlayableSet()].map((id) => ({ id, ...nationDef(id) }));
    SEL.searchResults = searchNations(q, nations);
    if (box) {
      box.innerHTML = SEL.searchResults.length
        ? SEL.searchResults.map((id) => {
            const s = selStats(id); const diff = startDifficulty(id, s);
            return `<button type="button" class="sel-search-row" data-action="sel-search-pick" data-nation="${esc(id)}">
              ${flagHtml(id, 24, 1836)}<span><b>${esc(nationDef(id).name || id)}</b>
              <small>${esc(powerTier(s.rank, s.pop))} · ${esc(diff.label)}</small></span>${selPips(diff.pips)}</button>`;
          }).join('')
        : '<p class="sel-search-empty">No nation matches that search.</p>';
      box.hidden = false;
    }
  }
  if (SEL.list) renderNationSelect();
}
function selPickFromSearch(id) {
  const box = $('#selSearchResults');
  if (box) { box.hidden = true; box.innerHTML = ''; }
  if (SEL.list) { // search picks land on the map, panel open
    SEL.list = false;
    $('#selList').hidden = true;
    $('#selMapWrap').hidden = false;
    const toggle = $('#selListToggle');
    if (toggle) { toggle.textContent = 'List view'; toggle.setAttribute('aria-pressed', 'false'); }
  }
  selectNation(id, { ease: true });
}
function handleSelAction(action, el) {
  switch (action) {
    case 'menu-play': showSelection(); return true;
    case 'menu-settings': showSettings(); return true;
    case 'menu-setting': applyMenuSetting(el.dataset.key, el.dataset.value); return true;
    case 'sel-back': showMainMenu(); return true;
    case 'sel-pick': selectNation(el.dataset.nation, { ease: true }); return true;
    case 'sel-search-pick': selPickFromSearch(el.dataset.nation); return true;
    case 'sel-play': startGame(el.dataset.nation || SEL.selected); return true;
    case 'sel-random': {
      const id = pickRandomNation([...selPlayableSet()], SEL.selected);
      if (id) selectNation(id, { ease: true });
      return true;
    }
    case 'sel-region': {
      if (SEL.list) handleSelAction('sel-toggle-list', el);
      const box = REGION_BOXES[el.dataset.region];
      if (box) selFitBox(box, true);
      return true;
    }
    case 'sel-zoom': {
      const dir = parseInt(el.dataset.dir, 10) || 1;
      selAnimateTo({ ...SEL.view, k: SEL.view.k * (dir > 0 ? 1.45 : 1 / 1.45) }, 320);
      return true;
    }
    case 'sel-toggle-list': {
      SEL.list = !SEL.list;
      $('#selList').hidden = !SEL.list;
      $('#selMapWrap').hidden = SEL.list;
      const toggle = $('#selListToggle');
      if (toggle) {
        toggle.textContent = SEL.list ? 'Map view' : 'List view';
        toggle.setAttribute('aria-pressed', String(SEL.list));
      }
      if (SEL.list) renderNationSelect();
      else requestAnimationFrame(() => applySelView());
      return true;
    }
    case 'sel-sheet-toggle':
      $('#selPanel')?.classList.toggle('sel-sheet-expanded');
      requestAnimationFrame(() => applySelView());
      return true;
    default: return false;
  }
}
function initStartFlow() {
  showMainMenu();
  const search = $('#nationSearch');
  search?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && SEL.searchResults.length) {
      e.preventDefault();
      selPickFromSearch(SEL.searchResults[0]);
      search.blur();
    } else if (e.key === 'Escape') {
      search.value = ''; selSearchInput('');
    }
  });
  document.addEventListener('click', (e) => {
    const box = $('#selSearchResults');
    if (box && !box.hidden && !e.target.closest?.('.sel-search')) box.hidden = true;
  });
  let selResizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(selResizeTimer);
    selResizeTimer = setTimeout(() => {
      if (!$('#nationSelect')?.hidden && !SEL.list) applySelView();
    }, 120);
  });
}

/* ---------------- game start / save / load ---------------- */
function enterGame() {
  $('#mainMenu').hidden = true;
  $('#nationSelect').hidden = true;
  $('#gameScreen').hidden = false;
  G.paused = true; G.gameOverShown = false; G.gdpHistory = []; G.gdpNation = null;
  resetPauseMachine(G.pauseMachine); G.modalKind = null;
  G.knownWarIds = new Set(warsList().map((w) => w.id));
  G.lastLogCount = Array.isArray(G.state.eventLog) ? G.state.eventLog.length : 0;
  // Observer saves restore the inspected nation; fresh observer games open
  // inspecting the top-ranked power. Player games focus the player.
  G.inspectedNation = nationExists(G.state.uiInspected) ? G.state.uiInspected : null;
  const focus = focusNation();
  G.inspectedNation = focus;
  G.selectedProvince = nationState(focus).capital || nationDef(focus).capital ||
    provincesOfNation(focus)[0]?.id || null;
  G.selectedArmy = null; G.selectedBattle = null; G.moveMode = false;
  G.topMenuOpen = false; document.body.classList.remove('top-menu-open');
  setSheet('peek'); // mobile: map first, panels peek until tapped
  // Phone: overlays start collapsed so the map is actually visible.
  G.outlinerCollapsed = isObserver() || isMobileLayout();
  if (isMobileLayout()) G.historyCollapsed = true;
  buildMap();
  initialView(false); // observer: world fit; WAL/MOL: Romania; else own lands
  refreshAll();
  startLoop();
}
function startGame(nationId) {
  const observer = nationId === 'OBSERVER' || nationId === null || nationId === undefined;
  if (typeof sim().createGame !== 'function') { toast('Simulation module not loaded yet.', true); return false; }
  try {
    G.state = sim().createGame(observer ? null : nationId);
  } catch (e) {
    if (!observer) { toast(`Could not start: ${e.message}`, true); return false; }
    // Older sim builds reject a null player: start as Wallachia, then hand
    // every nation to the AI by clearing the player before entering.
    try { G.state = sim().createGame('WAL'); }
    catch (e2) { toast(`Could not start: ${e2.message}`, true); return false; }
  }
  if (!G.state) { toast('Could not create the game.', true); return false; }
  G.state.player = observer ? null : (G.state.player || nationId);
  try {
    const pacing = localStorage.getItem('victoria-ian-event-pacing');
    if (['calm', 'normal', 'lively'].includes(pacing)) G.state.eventPacing = pacing;
  } catch { /* storage unavailable: sim default pacing */ }
  delete G.state.uiInspected;
  if (typeof mil().initArmies === 'function' && armiesList().length === 0) {
    try { mil().initArmies(G.state); } catch { /* armies may be created by createGame */ }
  }
  closeModal();
  enterGame();
  const unpause = isCoarsePointer() ? 'Tap Play to unpause' : 'Space to unpause';
  toast(observer
    ? `Observer mode, 1836. ${unpause} — will Germany, Italy and Romania unify? Will the Civil War come, Japan modernize, Suez open?`
    : `${nationName(nationId)}, 1836. ${unpause} — the century is yours.`);
  return true;
}
function saveGame() {
  if (!G.state) { toast('No game in progress to save.', true); return; }
  try {
    G.state.uiInspected = G.inspectedNation; // so observer saves reopen on the same nation
    let json;
    if (typeof sim().serialize === 'function') {
      const r = sim().serialize(G.state);
      json = typeof r === 'string' ? r : JSON.stringify(r);
    } else json = JSON.stringify(G.state);
    localStorage.setItem(SAVE_KEY, json);
    toast(`Saved — ${isObserver() ? 'Observer' : nationName(G.state.player)}, ${dateText()}.`);
  } catch (e) { toast(`Save failed: ${e.message}`, true); }
}
function loadGame() {
  let json = null;
  try { json = localStorage.getItem(SAVE_KEY); } catch { /* storage unavailable */ }
  if (!json) { toast('No saved game found in this browser.', true); return; }
  try {
    let state;
    if (typeof sim().deserialize === 'function') state = sim().deserialize(json);
    else state = JSON.parse(json);
    if (typeof state === 'string') state = JSON.parse(state);
    if (!state || !state.nations) throw new Error('save data is not a game state');
    state.player = state.player || null; // observer saves carry player: null
    G.state = state;
    closeModal();
    enterGame();
    toast(`Loaded — ${isObserver() ? 'Observer' : nationName(G.state.player)}, ${dateText()}.`);
  } catch (e) { toast(`Load failed: ${e.message}`, true); }
}
function restartToSelect() {
  G.state = null; G.paused = true; G.selectedArmy = null; G.selectedProvince = null;
  G.inspectedNation = null; renderHistoryWatch(true); renderOutliner(true);
  closeModal();
  showMainMenu(); // back to menu; SEL.selected survives for the next Play
}


/* ---- round 4 icons & flags: quiet engraved line icons, muted palette.
   Ian: "dont make the icons corny - they should blend in with the rest of
   the UI." Single-colour strokes at text weight; flags flat/desaturated. */
const ICON_PATHS = {
  treasury: 'M3 7h18M5 7v10M19 7v10M3 17h18M12 3l9 4H3z',
  gdp: 'M4 20V10M10 20V4M16 20v-8M22 20H2',
  prestige: 'M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z',
  pop: 'M8 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2 21c0-3.5 2.7-5.5 6-5.5s6 2 6 5.5M16 4.5a3.5 3.5 0 0 1 0 6.5M17.5 15.7c2.4.6 4 2.4 4 5.3',
  radicals: 'M12 3v10M12 13l-5 8M12 13l5 8M7 7l5 3 5-3',
  literacy: 'M4 5a2 2 0 0 1 2-2h14v16H6a2 2 0 0 0-2 2zM4 19a2 2 0 0 1 2-2h14',
  balance: 'M12 3v18M5 7l7-4 7 4M3 13l2-6 2 6a3.5 3.5 0 0 1-4 0zM17 13l2-6 2 6a3.5 3.5 0 0 1-4 0z',
  military: 'M4 20L20 4M20 20L4 4M14 4h6v6M4 14v6h6',
  diplomacy: 'M4 21V4M4 5h13l-2.5 3.5L17 12H4',
  build: 'M3 21h18M6 21V9l6-5 6 5v12M10 21v-6h4v6',
  politics: 'M3 21h18M5 21V10M10 21V10M15 21V10M20 21V10M12 3l9 5H3z',
  tech: 'M9 3h6M10 3v6l-5 9a2.4 2.4 0 0 0 2 3.6h10A2.4 2.4 0 0 0 19 18l-5-9V3M7.5 15h9',
  ledger: 'M5 3h14v18H5zM8 8h8M8 12h8M8 16h5',
  province: 'M12 21s-7-5.6-7-11a7 7 0 0 1 14 0c0 5.4-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  log: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h4',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5zM12 15v3',
  check: 'M4 12.5l5 5L20 6.5',
  warn: 'M12 4L2.5 20h19zM12 10v5M12 17.8v.2',
  envoy: 'M3 6h18v12H3zM3 7l9 6 9-6',
  pool: 'M12 3v18M7 7.5c0-1.7 2.2-3 5-3s5 1.3 5 3-2.2 3-5 3-5 1.3-5 3 2.2 3 5 3 5-1.3 5-3',
  market: 'M4 10l1.5-5h13L20 10M4 10h16v2a2.7 2.7 0 0 1-5.3 0 2.7 2.7 0 0 1-5.4 0A2.7 2.7 0 0 1 4 12zM6 15v6h12v-6',
};
function icon(name, size = 14) {
  const d = ICON_PATHS[name]; if (!d) return '';
  return `<svg class="ui-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
}
// Historical flags, 1836-1900 (docs/FLAGS.md has the audit + sources).
// Original inline SVG drawn in a fixed 60x40 box, muted period-atlas palette,
// thin border, legible at 22px. Every nation id in src/data.js except UNC
// (Uncolonized Lands, not a state) has an entry; tests/flags.test.js
// enumerates data.js and asserts 100% coverage so a future nation cannot
// ship flagless. Era variants key off the year argument to flagHtml, which
// defaults to the current game year (1836 on the nation-select screen).
// Charges (eagles, aurochs, lion, dragon...) are simplified silhouettes;
// inscriptions/monograms are omitted rather than faked as pseudo-text.
const FC = {
  ink: '#33302c', paper: '#e8e2d2', white: '#efe9da', red: '#a6493f',
  deepRed: '#8a3a32', blue: '#3f5f8a', navy: '#31496e', sky: '#7fa3c0',
  gold: '#d9b84a', ochre: '#c9a227', green: '#4a7a52', deepGreen: '#35603f',
  orange: '#c97b3f', brown: '#6b4e2e', grey: '#8a8578', pink: '#c08a8a',
};
const fr = (x, y, w, h, c) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`;
const fh = (cols, weights) => { // horizontal stripes, optional weights
  const ws = weights || cols.map(() => 1); const tot = ws.reduce((a, b) => a + b, 0);
  let y = 0; return cols.map((c, i) => { const h = 40 * ws[i] / tot; const s = fr(0, y.toFixed(1), 60, (h + 0.4).toFixed(1), c); y += h; return s; }).join('');
};
const fv = (cols, weights) => { // vertical stripes, optional weights
  const ws = weights || cols.map(() => 1); const tot = ws.reduce((a, b) => a + b, 0);
  let x = 0; return cols.map((c, i) => { const w = 60 * ws[i] / tot; const s = fr(x.toFixed(1), 0, (w + 0.4).toFixed(1), 40, c); x += w; return s; }).join('');
};
const fdisc = (cx, cy, r, c) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${c}"/>`;
const fring = (cx, cy, r, c, sw = 1.6) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${c}" stroke-width="${sw}"/>`;
function fstar(cx, cy, r, c, pts = 5) {
  cx = Number(cx); cy = Number(cy);
  const p = [];
  for (let i = 0; i < pts * 2; i++) {
    const a = -Math.PI / 2 + i * Math.PI / pts; const rad = i % 2 ? r * 0.45 : r;
    p.push(`${(cx + rad * Math.cos(a)).toFixed(1)},${(cy + rad * Math.sin(a)).toFixed(1)}`);
  }
  return `<polygon class="flag-star" points="${p.join(' ')}" fill="${c}"/>`;
}
const fstarsRow = (y, n, c, r = 1.7, x0 = 6, x1 = 54) =>
  Array.from({ length: n }, (_, i) => fstar(n === 1 ? 30 : x0 + (x1 - x0) * i / (n - 1), y, r, c)).join('');
// Crescent: disc with a field-coloured disc bitten out of it.
const fcrescent = (cx, cy, r, c, field, bite = 0.42) =>
  fdisc(cx, cy, r, c) + fdisc(cx + r * bite, cy, r * 0.82, field);
const fnordic = (field, cross, edge) => fr(0, 0, 60, 40, field)
  + (edge ? fr(15, 0, 10, 40, edge) + fr(0, 15, 60, 10, edge) : '')
  + fr(edge ? 17.5 : 16, 0, edge ? 5 : 8, 40, cross) + fr(0, edge ? 17.5 : 16, 60, edge ? 5 : 8, cross);
const fgreekCross = (cx, cy, arm, thick, c) =>
  fr(cx - thick / 2, cy - arm, thick, arm * 2, c) + fr(cx - arm, cy - thick / 2, arm * 2, thick, c);
const fcrown = (cx, cy, w, c) => `<polygon points="${cx - w / 2},${cy + w * 0.28} ${cx - w / 2},${cy - w * 0.22} ${cx - w / 4},${cy + w * 0.02} ${cx},${cy - w * 0.34} ${cx + w / 4},${cy + w * 0.02} ${cx + w / 2},${cy - w * 0.22} ${cx + w / 2},${cy + w * 0.28}" fill="${c}"/>`;
function fshield(cx, cy, w, h, fill, inner = '', stroke = FC.ochre) {
  const x = cx - w / 2; const y = cy - h / 2;
  return `<path d="M${x},${y} H${x + w} V${y + h * 0.55} Q${x + w},${y + h * 0.88} ${cx},${y + h} Q${x},${y + h * 0.88} ${x},${y + h * 0.55} Z" fill="${fill}" stroke="${stroke}" stroke-width="1.1"/>${inner}`;
}
function feagle(cx, cy, s, c, dbl = false, stroke = '') {
  const wing = (dir) => `<path d="M${2 * dir},-5 C${6 * dir},-11 ${10 * dir},-12.5 ${12.5 * dir},-12 C${11.5 * dir},-7 ${10 * dir},-2.5 ${6.5 * dir},1.5 C${4.5 * dir},-0.5 ${3 * dir},-2.5 ${2 * dir},-5 Z"/>`;
  const heads = dbl
    ? fdisc(-3.2, -8.6, 2.3, c) + fdisc(3.2, -8.6, 2.3, c)
      + '<polygon points="-5,-9.4 -8.4,-8 -5,-6.8"/><polygon points="5,-9.4 8.4,-8 5,-6.8"/>'
      + fdisc(-3.2, -11.6, 1.1, c) + fdisc(3.2, -11.6, 1.1, c)
    : fdisc(0, -8.8, 2.5, c) + '<polygon points="1.8,-9.8 5.4,-8.2 1.8,-6.8"/>';
  return `<g transform="translate(${cx},${cy}) scale(${s})" fill="${c}"${stroke ? ` stroke="${stroke}" stroke-width="0.6"` : ''}>`
    + wing(1) + wing(-1)
    + '<polygon points="-2.6,-7 2.6,-7 3.6,3.5 0,7 -3.6,3.5"/>'
    + '<polygon points="-3.6,6 3.6,6 4.8,11.5 1.6,10 0,11.5 -1.6,10 -4.8,11.5"/>'
    + '<path d="M-3,4 L-6.5,8 M3,4 L6.5,8" fill="none" stroke="' + c + '" stroke-width="1.7" stroke-linecap="round"/>'
    + heads + '</g>';
}
function faurochs(cx, cy, s, c, eye = FC.blue) {
  return `<g transform="translate(${cx},${cy}) scale(${s})">`
    + `<path d="M-5,-4 C-11,-5 -12.5,-10 -8.5,-13 M5,-4 C11,-5 12.5,-10 8.5,-13" fill="none" stroke="${c}" stroke-width="2.4" stroke-linecap="round"/>`
    + `<polygon points="-8,-3 -4.5,-4.5 -4.5,0" fill="${c}"/><polygon points="8,-3 4.5,-4.5 4.5,0" fill="${c}"/>`
    + `<polygon points="-5,-7 5,-7 4,1 2.2,8 -2.2,8 -4,1" fill="${c}"/>`
    + fdisc(-2.4, -2, 0.9, eye) + fdisc(2.4, -2, 0.9, eye)
    + fdisc(-1.1, 5.6, 0.8, eye) + fdisc(1.1, 5.6, 0.8, eye) + '</g>';
}
function flion(cx, cy, s, c) { // passant, facing hoist, maned head
  return `<g transform="translate(${cx},${cy}) scale(${s})" fill="${c}">`
    + `<path d="M8.5,-2.5 Q13,-6 11,-11" fill="none" stroke="${c}" stroke-width="1.7" stroke-linecap="round"/>`
    + fdisc(11, -11.5, 1.9, c)
    + '<polygon points="-5,-3.5 6,-4.5 9,-2 8,2 5,3 -4,3 -7,0.5"/>'
    + fdisc(-8, -4.2, 4.6, c) + '<polygon points="-13.2,-2.6 -9,-5.6 -8.2,-0.8"/>'
    + fr(-6, 2.5, 2.2, 6, c) + fr(-1.5, 2.5, 2.2, 6, c) + fr(3, 2.5, 2.2, 6, c) + fr(6.2, 2.5, 2.2, 6, c)
    + '</g>';
}
function fhorse(cx, cy, s, c) { // galloping Saxon steed, head to hoist
  return `<g transform="translate(${cx},${cy}) scale(${s})" fill="${c}" stroke="${c}" stroke-width="1.9" stroke-linecap="round">`
    + '<polygon points="-3,-2.5 6,-3.5 8.5,-0.5 5,2.5 -2,2.5 -5,0" stroke="none"/>'
    + '<polygon points="-3,-2.5 -7,-7.5 -9,-6.5 -5.5,-0.5" stroke="none"/>'
    + '<polygon points="-7,-7.5 -11.5,-5.5 -10.5,-3.2 -6,-4.8" stroke="none"/>'
    + '<path d="M-2,2 L-7.5,6.5 M0,2.5 L-2,8.5 M5,2.5 L9.5,6.5 M7,1 L11.5,3.5 M8.5,-2.5 Q12.5,-0.5 11.5,5" fill="none"/></g>';
}
function fsun(cx, cy, r, c) {
  let rays = '';
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    rays += `<line x1="${(cx + r * 1.15 * Math.cos(a)).toFixed(1)}" y1="${(cy + r * 1.15 * Math.sin(a)).toFixed(1)}" x2="${(cx + r * 1.75 * Math.cos(a)).toFixed(1)}" y2="${(cy + r * 1.75 * Math.sin(a)).toFixed(1)}" stroke="${c}" stroke-width="1.5" stroke-linecap="round"/>`;
  }
  return rays + fdisc(cx, cy, r, c);
}
function funion(x, y, w, h) { // Union Jack in a sub-rectangle (saltire counterchange omitted)
  const sx = w / 60; const sy = h / 40;
  return `<g transform="translate(${x},${y}) scale(${sx.toFixed(3)},${sy.toFixed(3)})">`
    + fr(0, 0, 60, 40, FC.navy)
    + '<polygon points="0,0 9,0 60,33 60,40 51,40 0,7" fill="' + FC.white + '"/>'
    + '<polygon points="60,0 51,0 0,33 0,40 9,40 60,7" fill="' + FC.white + '"/>'
    + '<polygon points="0,0 4.5,0 60,36.5 60,40 55.5,40 0,3.5" fill="' + FC.red + '"/>'
    + '<polygon points="60,0 55.5,0 0,36.5 0,40 4.5,40 60,3.5" fill="' + FC.red + '"/>'
    + fr(24, 0, 12, 40, FC.white) + fr(0, 14, 60, 12, FC.white)
    + fr(26.5, 0, 7, 40, FC.red) + fr(0, 16.5, 60, 7, FC.red) + '</g>';
}
const fensign = (field, badge = '') => fr(0, 0, 60, 40, field) + funion(0, 0, 30, 20) + badge;
function fstripesCanton(nStripes, canton, charge = '') {
  let s = '';
  for (let i = 0; i < nStripes; i++) s += fr(0, (40 * i / nStripes).toFixed(1), 60, (40 / nStripes + 0.4).toFixed(1), i % 2 ? FC.white : FC.red);
  return s + fr(0, 0, 26, 40 * Math.ceil(nStripes / 2) / nStripes, canton) + charge;
}
function usaStars(year) {
  const table = [[1836, 24], [1837, 26], [1845, 27], [1846, 28], [1847, 29], [1848, 30],
    [1851, 31], [1858, 32], [1859, 33], [1861, 34], [1863, 35], [1865, 36], [1867, 37],
    [1876, 38], [1889, 42], [1890, 44], [1896, 45]];
  let n = 24; for (const [y, c] of table) if (year >= y) n = c; return n;
}
function fstarField(n, x, y, w, h, c) { // n small stars in a canton grid
  const cols = Math.ceil(Math.sqrt(n * w / h)); const rows = Math.ceil(n / cols);
  let s = '';
  for (let i = 0; i < n; i++) {
    const cx = x + w * ((i % cols) + 0.5) / cols; const cy = y + h * (Math.floor(i / cols) + 0.5) / rows;
    s += fstar(cx.toFixed(1), cy.toFixed(1), Math.min(w / cols, h / rows) * 0.34, c);
  }
  return s;
}
const savoyShield = (cx, cy, w, h, crowned = false) =>
  (crowned ? fcrown(cx, cy - h / 2 - 2.4, w * 0.9, FC.gold) : '')
  + fshield(cx, cy, w, h, FC.red, fgreekCross(cx, cy - 0.4, Math.min(w, h) * 0.34, Math.min(w, h) * 0.22, FC.white), FC.blue);
const italyTricolor = (crowned) => fv([FC.green, FC.white, FC.red]) + savoyShield(30, 21, 13, 16, crowned);
const ottomanCrescent = (field, starPts) => fr(0, 0, 60, 40, field)
  + fcrescent(26, 20, 11, FC.white, field) + fstar(38, 20, 5.5, FC.white, starPts);
const plainBanner = (field, border) => fr(0, 0, 60, 40, field)
  + `<rect x="3" y="3" width="54" height="34" fill="none" stroke="${border}" stroke-width="1.4"/>`;

export const FLAGS = {
  // --- Europe: great powers ---
  GBR: () => funion(0, 0, 60, 40),
  FRA: () => fv([FC.blue, FC.white, FC.red]),
  PRU: () => fh([FC.ink, FC.white, FC.ink], [1, 4, 1]) + feagle(24, 20, 0.95, FC.ink),
  AUS: () => fh([FC.ink, FC.gold])
    + '<clipPath id="ausT"><rect width="60" height="20"/></clipPath><clipPath id="ausB"><rect y="20" width="60" height="20"/></clipPath>'
    + '<g clip-path="url(#ausT)">' + feagle(30, 20, 1.05, FC.gold, true) + '</g>'
    + '<g clip-path="url(#ausB)">' + feagle(30, 20, 1.05, FC.ink, true) + '</g>',
  RUS: (y) => y < 1858
    ? fr(0, 0, 60, 40, FC.gold) + feagle(30, 20, 1.15, FC.ink, true)
    : y < 1896 ? fh([FC.ink, FC.gold, FC.white]) : fh([FC.white, FC.blue, FC.red]),
  OTT: (y) => ottomanCrescent(FC.deepRed, y < 1844 ? 8 : 5),
  SPA: () => fh([FC.red, FC.gold, FC.red], [1, 2, 1])
    + fshield(21, 20, 13, 16, FC.red, fr(14.5, 12, 6.5, 8, FC.gold) + fr(21, 20, 6.5, 8, FC.gold)),
  POR: () => fv([FC.blue, FC.white], [1, 2]) + fcrown(20, 9.5, 11, FC.gold)
    + fshield(20, 21, 12, 15, FC.white, fring(20, 21, 4.6, FC.blue, 1.4) + fdisc(20, 21, 1.6, FC.blue), FC.red),
  NLD: () => fh([FC.red, FC.white, FC.blue]),
  BEL: () => fv([FC.ink, FC.gold, FC.red]),
  SWE: (y) => fnordic(FC.blue, FC.gold)
    + (y >= 1844 ? fr(0, 0, 16, 16, FC.red) + '<polygon points="0,0 16,16 16,11 5,0" fill="' + FC.blue + '"/><polygon points="16,0 0,16 0,11 11,0" fill="' + FC.gold + '"/>' : ''),
  DEN: () => fnordic(FC.red, FC.white),
  SWI: () => fr(0, 0, 60, 40, FC.red) + fgreekCross(30, 20, 11, 7.5, FC.white),
  // --- Italian states ---
  SAR: (y) => y < 1848
    ? fr(0, 0, 60, 40, FC.blue) + fr(0, 0, 30, 20, FC.white) + fgreekCross(15, 10, 10, 4.6, FC.red) + fdisc(15, 10, 2.2, FC.blue)
    : italyTricolor(false),
  SIC: () => fr(0, 0, 60, 40, FC.white) + fcrown(30, 8, 13, FC.gold)
    + fshield(30, 22, 17, 20, FC.gold, fr(21.5, 12, 8.5, 10, FC.red) + fr(30, 22, 8.5, 10, FC.red)
      + fdisc(30, 22, 3.4, FC.blue) + fstar(30, 22, 2.2, FC.gold)),
  PAP: () => fv([FC.gold, FC.white])
    + '<path d="M24,13 Q30,4 36,13 L36,16 L24,16 Z" fill="' + FC.paper + '" stroke="' + FC.ochre + '" stroke-width="1.2"/>'
    + fr(24, 16, 12, 2, FC.ochre) + fdisc(30, 5.5, 1.8, FC.ochre)
    + '<g stroke-linecap="round"><line x1="25.5" y1="33" x2="35" y2="19" stroke="' + FC.ochre + '" stroke-width="2.8"/>'
    + '<line x1="34.5" y1="33" x2="25" y2="19" stroke="' + FC.grey + '" stroke-width="2.8"/></g>'
    + fring(25, 34.5, 3, FC.ochre, 2.2) + fring(35, 34.5, 3, FC.grey, 2.2)
    + fr(34.5, 17, 5.5, 2.4, FC.ochre) + fr(20, 17, 5.5, 2.4, FC.grey),
  TUS: () => fh([FC.red, FC.white, FC.red])
    + fshield(30, 20, 12, 15, FC.gold, '<polygon points="24,26 36,14 36,18 24,30" fill="' + FC.red + '"/>'),
  // --- German states ---
  BAV: () => { // Wittelsbach lozenges
    let s = fr(0, 0, 60, 40, FC.white);
    for (let r = -1; r < 5; r++) for (let c = -1; c < 7; c++) {
      if ((r + c) % 2) continue;
      const cx = c * 10 + (r % 2 ? 5 : 0); const cy = r * 10;
      s += `<polygon points="${cx},${cy - 5} ${cx + 5},${cy} ${cx},${cy + 5} ${cx - 5},${cy}" fill="${FC.sky}"/>`;
    }
    return s;
  },
  SAX: () => fh([FC.white, FC.green]),
  HAN: (y) => y < 1837
    ? fr(0, 0, 60, 40, FC.red) + fhorse(30, 20, 1.5, FC.white)
    : fh([FC.gold, FC.white]) + fshield(30, 20, 16, 18, FC.red, fhorse(30, 20, 0.62, FC.white), FC.ochre),
  WUR: () => fh([FC.ink, FC.red]),
  // --- Balkans & the Romanian principalities (flagship) ---
  GRE: (y) => {
    let s = '';
    for (let i = 0; i < 9; i++) s += fr(0, (40 * i / 9).toFixed(1), 60, 5, i % 2 ? FC.white : FC.blue);
    s += fr(0, 0, 22.2, 22.2, FC.blue) + fgreekCross(11.1, 11.1, 11.1, 4.4, FC.white);
    if (y >= 1863) s += fcrown(11.1, 11.1, 8, FC.gold);
    return s;
  },
  SRB: (y) => fh([FC.red, FC.blue, FC.white])
    + (y < 1878 ? fstarsRow(6.6, 4, FC.white, 1.8, 5, 17) : '')
    + (y >= 1882 ? fcrown(30, 8.5, 10, FC.gold) : '')
    + fshield(30, 20, 13, 16, FC.red, feagle(30, 20, 0.5, FC.white, true)),
  MNE: () => fr(0, 0, 60, 40, FC.deepRed)
    + '<rect x="2.5" y="2.5" width="55" height="35" fill="none" stroke="' + FC.white + '" stroke-width="2"/>'
    + fgreekCross(30, 20, 10, 6, FC.white),
  WAL: (y) => y === 1848
    ? fv([FC.blue, FC.gold, FC.red]) + feagle(30, 20, 0.8, FC.ink)
    : y < 1840
      ? fh([FC.red, FC.blue, FC.gold], [2, 1, 1]) + fstarsRow(10, 8, FC.white, 2, 7, 53)
        + feagle(30, 25, 0.5, FC.gold) + fstarsRow(35, 7, FC.white, 1.8, 9, 51)
      : fh([FC.red, FC.gold, FC.blue]) + fshield(30, 20, 15, 18, FC.white, feagle(30, 20, 0.55, FC.ink)),
  MOL: (y) => {
    const starC = y >= 1849 ? FC.gold : FC.white;
    let s = fr(0, 0, 60, 40, FC.blue);
    for (const [x, yy] of [[0, 0], [48, 0], [0, 28], [48, 28]]) s += fr(x, yy, 12, 12, FC.red) + fstar(x + 6, yy + 6, 3.4, starC, 8);
    if (y >= 1849) s += fshield(30, 20, 17, 21, FC.blue, '', FC.gold);
    return s + faurochs(30, 21, 0.95, y >= 1849 ? FC.paper : FC.gold, FC.blue) + fstar(30, 6.5, 3, FC.white);
  },
  EGY: (y) => y >= 1867 && y < 1882
    ? fr(0, 0, 60, 40, FC.deepRed) + [14, 30, 46].map((cx) => fcrescent(cx, 20, 7.5, FC.white, FC.deepRed) + fstar(cx + 4.5, 20, 3.2, FC.white)).join('')
    : ottomanCrescent(FC.deepRed, y < 1844 ? 7 : 5),
  // --- Americas ---
  USA: (y) => fstripesCanton(13, FC.navy, fstarField(usaStars(y), 1, 1, 24, 19.5, FC.white)),
  MEX: () => fv([FC.green, FC.white, FC.red])
    + '<polygon points="26,32 34,32 32,22 28,22" fill="' + FC.deepGreen + '"/>'
    + feagle(30, 15.5, 0.58, FC.brown),
  TEX: (y) => y < 1839
    ? fr(0, 0, 60, 40, FC.blue) + fstar(30, 20, 11, FC.gold)
    : fr(0, 0, 20, 40, FC.blue) + fr(20, 0, 40, 20, FC.white) + fr(20, 20, 40, 20, FC.red) + fstar(10, 20, 6.5, FC.white),
  BRA: (y) => fr(0, 0, 60, 40, FC.green)
    + '<polygon points="30,3 57,20 30,37 3,20" fill="' + FC.gold + '"/>'
    + (y < 1889
      ? fdisc(30, 20, 8.5, FC.blue) + fring(30, 20, 8.5, FC.gold, 1.6) + fcrown(30, 9, 10, FC.gold)
        + '<path d="M23,26 A8.5,8.5 0 0,0 37,26" fill="none" stroke="' + FC.white + '" stroke-width="2.2"/>'
        + fstar(30, 20, 3, FC.white)
      : fdisc(30, 20, 9, FC.navy) + fstarField(9, 23, 13, 14, 13, FC.white)
        + '<path d="M21.5,24 Q30,19 38.5,23" fill="none" stroke="' + FC.white + '" stroke-width="3"/>'),
  ARG: () => fh([FC.sky, FC.white, FC.sky]) + fsun(30, 20, 4.6, FC.ochre),
  CHL: () => fr(0, 0, 60, 20, FC.white) + fr(0, 20, 60, 20, FC.red)
    + fr(0, 0, 20, 20, FC.blue) + fstar(10, 10, 5.5, FC.white),
  PER: () => fv([FC.red, FC.white, FC.red])
    + fshield(30, 20, 12, 15, FC.white, fr(24, 12.5, 6, 7.5, FC.sky) + fr(30, 12.5, 6, 7.5, FC.red) + fr(24, 20, 12, 7.5, FC.green)),
  BOL: (y) => (y < 1851 ? fh([FC.gold, FC.red, FC.green]) : fh([FC.red, FC.gold, FC.green]))
    + fshield(30, 20, 11, 13, FC.sky, fsun(30, 18, 2.6, FC.gold) + '<polygon points="24,26 27,21 30,24 33,21 36,26" fill="' + FC.paper + '"/>'),
  PRY: () => fh([FC.red, FC.white, FC.blue]) + fring(30, 20, 6.4, FC.deepGreen, 1.8) + fstar(30, 20, 3.6, FC.gold),
  URY: () => {
    let s = '';
    for (let i = 0; i < 9; i++) s += fr(0, (40 * i / 9).toFixed(1), 60, 5, i % 2 ? FC.blue : FC.white);
    return s + fr(0, 0, 24, 22.2, FC.white) + fsun(12, 11, 4.2, FC.ochre);
  },
  COL: (y) => y < 1861 ? fv([FC.red, FC.blue, FC.gold]) : fh([FC.gold, FC.blue, FC.red], [2, 1, 1]),
  VEN: (y) => fh([FC.gold, FC.blue, FC.red])
    + fshield(11, 11, 12, 14, FC.red, fhorse(11, 11, 0.46, FC.white), FC.ochre)
    + (y >= 1859 ? [20, 25, 30, 35, 40].map((cx, i) => fstar(cx, 23 - Math.sin(i / 4 * Math.PI) * 3.4, 2, FC.white)).join('')
      + fstar(15, 24.5, 2, FC.white) + fstar(45, 24.5, 2, FC.white) : ''),
  ECU: (y) => y >= 1845 && y < 1860
    ? fv([FC.white, FC.blue, FC.white]) + [8, 14, 20, 26, 32].map((yy) => fstar(30, yy, 2.4, FC.white)).join('')
      + fstar(24.5, 17, 2.4, FC.white) + fstar(35.5, 17, 2.4, FC.white)
    : fh([FC.gold, FC.blue, FC.red], [2, 1, 1])
      + (y >= 1860 ? fshield(30, 20, 12, 14, FC.sky, '<polygon points="24,26 30,16 36,26" fill="' + FC.paper + '"/>' + fsun(30, 13.5, 2.2, FC.gold)) : ''),
  CAM: () => fh([FC.blue, FC.white, FC.blue])
    + '<polygon points="22,27 27,18 30,23 33,18 38,27" fill="' + FC.deepGreen + '"/>' + fsun(30, 15.5, 2.6, FC.ochre),
  CAN: (y) => fensign(FC.deepRed, y >= 1868
    ? fshield(45, 20, 13, 16, FC.white, fr(38.5, 12, 6.5, 8, FC.red) + fr(45, 12, 6.5, 8, FC.blue) + fstar(45, 24, 3, FC.red))
    : ''),
  HAI: () => fh([FC.blue, FC.red]) + fr(21, 11, 18, 18, FC.white)
    + '<path d="M30,27 V17 M30,17 Q25,13 22,15 M30,17 Q35,13 38,15 M30,17 Q28,12 25,11 M30,17 Q32,12 35,11" fill="none" stroke="' + FC.deepGreen + '" stroke-width="1.8" stroke-linecap="round"/>'
    + fdisc(24.5, 27, 1.8, FC.ink) + fdisc(35.5, 27, 1.8, FC.ink),
  CSA: (y) => y < 1863
    ? fh([FC.red, FC.white, FC.red]) + fr(0, 0, 26, 26.7, FC.navy)
      + Array.from({ length: 11 }, (_, i) => { const a = i / 11 * Math.PI * 2; return fstar(13 + 7.5 * Math.cos(a), 13.3 + 7.5 * Math.sin(a), 1.9, FC.white); }).join('')
    : fr(0, 0, 60, 40, FC.white) + (y >= 1865 ? fr(48, 0, 12, 40, FC.red) : '')
      + fr(0, 0, 30, 22, FC.red)
      + '<polygon points="0,0 6,0 30,18 30,22 24,22 0,4" fill="' + FC.navy + '"/>'
      + '<polygon points="30,0 24,0 0,18 0,22 6,22 30,4" fill="' + FC.navy + '"/>'
      + fstarField(9, 4, 3, 22, 16, FC.white),
  // --- Asia ---
  QIN: () => fr(0, 0, 60, 40, FC.gold)
    + '<path d="M13,31 C24,35 35,31 33,22 C31,13 18,16 20,8 C21,4 27,3 32,5" fill="none" stroke="' + FC.navy + '" stroke-width="5" stroke-linecap="round"/>'
    + '<polygon points="17,33 20,28 22,34" fill="' + FC.deepGreen + '"/><polygon points="27,32 29,27 32,32" fill="' + FC.deepGreen + '"/>'
    + '<polygon points="31,18 35,14 35,20" fill="' + FC.deepGreen + '"/><polygon points="19,13 15,10 20,8" fill="' + FC.deepGreen + '"/>'
    + '<polygon points="30,0 40,4 34,11 27,6" fill="' + FC.navy + '"/>'
    + '<path d="M32,1 L30,-3 M36,3 L37,-2 M39,7 Q45,8 46,12" fill="none" stroke="' + FC.navy + '" stroke-width="1.7" stroke-linecap="round"/>'
    + '<path d="M23,32 L19,37 M34,26 L39,31 M20,13 L13,16" stroke="' + FC.navy + '" stroke-width="2.2" stroke-linecap="round"/>'
    + '<path d="M20,30 L23,35 M29,29 L31,34 M32,20 L36,22 M24,14 L20,17" stroke="' + FC.gold + '" stroke-width="1.4" stroke-linecap="round"/>'
    + fdisc(47, 15, 3.8, FC.red) + fdisc(33, 5.5, 1.2, FC.white),
  JPN: (y) => y < 1870 ? fv([FC.white, FC.ink, FC.white]) : fr(0, 0, 60, 40, FC.white) + fdisc(30, 20, 10, FC.red),
  IND: (y) => y < 1858
    ? fstripesCanton(9, FC.navy) + funion(0, 0, 26, 22.2)
    : fensign(FC.deepRed, fsun(45, 20, 5, FC.gold) + fdisc(45, 20, 2.2, FC.navy)),
  PRI: () => fr(0, 0, 60, 40, '#7a3a2e') + fsun(30, 20, 7, FC.gold) + fdisc(30, 20, 3, '#7a3a2e'),
  SIA: (y) => fr(0, 0, 60, 40, FC.deepRed)
    + (y < 1855 ? fring(30, 20, 14.5, FC.white, 2) : '')
    + '<g fill="' + FC.white + '"><ellipse cx="34" cy="18" rx="12" ry="8"/>'
    + fdisc(21, 16, 6, FC.white)
    + '<path d="M16,19 Q12,26 15,32" fill="none" stroke="' + FC.white + '" stroke-width="3.4" stroke-linecap="round"/>'
    + fr(26, 24, 3.6, 8, FC.white) + fr(38, 24, 3.6, 8, FC.white)
    + '<path d="M46,14 Q49,20 47,26" fill="none" stroke="' + FC.white + '" stroke-width="1.8" stroke-linecap="round"/></g>'
    + fdisc(19, 14.5, 1, FC.deepRed)
    + '<path d="M16,21 Q13,24 11,23" fill="none" stroke="' + FC.paper + '" stroke-width="1.6" stroke-linecap="round"/>',
  IRN: (y) => (y < 1886 ? fr(0, 0, 60, 40, FC.white) : fh([FC.green, FC.white, FC.red]))
    + fsun(38, 11, 4.2, FC.ochre) + flion(28, 24, 1.0, FC.ochre),
  AFG: (y) => fr(0, 0, 60, 40, y < 1880 ? FC.deepGreen : FC.ink)
    + '<path d="M22,32 V18 Q22,10 30,7 Q38,10 38,18 V32" fill="none" stroke="' + FC.white + '" stroke-width="2.2"/>'
    + fdisc(30, 20, 2.6, FC.white) + fr(25, 32, 10, 2, FC.white),
  KOR: (y) => {
    const taeguk = (cx, cy, r) => `<g transform="translate(${cx},${cy})">`
      + `<path d="M${-r},0 A${r},${r} 0 0 1 ${r},0 A${r / 2},${r / 2} 0 0 1 0,0 A${r / 2},${r / 2} 0 0 0 ${-r},0 Z" fill="${FC.red}"/>`
      + `<path d="M${-r},0 A${r},${r} 0 0 0 ${r},0 A${r / 2},${r / 2} 0 0 0 0,0 A${r / 2},${r / 2} 0 0 1 ${-r},0 Z" fill="${FC.blue}"/></g>`;
    const trigram = (x, y2, broken) => [0, 1, 2].map((i) => broken.includes(i)
      ? fr(x, y2 + i * 3.4, 3.4, 1.9, FC.ink) + fr(x + 4.6, y2 + i * 3.4, 3.4, 1.9, FC.ink)
      : fr(x, y2 + i * 3.4, 8, 1.9, FC.ink)).join('');
    return y < 1883
      ? fr(0, 0, 60, 40, FC.red) + fring(30, 20, 11.6, FC.paper, 1.6) + taeguk(30, 20, 11)
        + trigram(5, 5, []) + trigram(47, 5, [1]) + trigram(5, 27, [0, 2]) + trigram(47, 27, [0, 1, 2])
      : fr(0, 0, 60, 40, FC.white) + taeguk(30, 20, 10)
        + trigram(5, 5, []) + trigram(47, 5, [1]) + trigram(5, 27, [0, 2]) + trigram(47, 27, [0, 1, 2]);
  },
  VIE: () => plainBanner(FC.gold, FC.red),
  BUR: () => fr(0, 0, 60, 40, FC.white)
    + '<path d="M13,32 A17,19 0 0,1 47,32 Z" fill="' + FC.green + '"/>'
    + [[19, 20], [30, 15], [41, 20], [23, 27], [37, 27]].map(([cx, cy]) => fdisc(cx, cy, 2.6, FC.gold) + fdisc(cx, cy, 1.2, FC.blue)).join('')
    + '<polygon points="26,36 34,36 32,23 28,23" fill="' + FC.blue + '"/>'
    + '<path d="M30,24 Q30,18 33,15" fill="none" stroke="' + FC.blue + '" stroke-width="3" stroke-linecap="round"/>'
    + fdisc(34, 14, 3, FC.blue) + '<polygon points="36.5,13 40.5,14.5 36.5,16" fill="' + FC.ochre + '"/>'
    + '<path d="M33,11 L32,7 M35,11 L36,7" stroke="' + FC.blue + '" stroke-width="1.4" stroke-linecap="round"/>',
  TPG: () => fr(0, 0, 60, 40, FC.gold)
    + '<rect x="2.5" y="2.5" width="55" height="35" fill="none" stroke="' + FC.red + '" stroke-width="2.4" stroke-dasharray="4 2.4"/>'
    + '<polygon points="30,10 40,20 30,30 20,20" fill="' + FC.red + '"/>' + fdisc(30, 20, 3, FC.gold),
  // --- Africa ---
  ETH: (y) => y < 1897
    ? fh([FC.red, FC.gold, FC.red]) + flion(30, 20, 0.8, FC.deepGreen)
    : fh([FC.red, FC.gold, FC.green]) + flion(30, 20, 0.8, FC.deepGreen),
  ZUL: () => fr(0, 0, 60, 40, '#8a6a42')
    + '<line x1="30" y1="3" x2="30" y2="37" stroke="' + FC.brown + '" stroke-width="2"/>'
    + '<ellipse cx="30" cy="20" rx="10.5" ry="15" fill="' + FC.ink + '"/>'
    + '<ellipse cx="25" cy="11" rx="2.8" ry="5.5" fill="' + FC.white + '"/><ellipse cx="35.5" cy="16" rx="2.6" ry="6" fill="' + FC.white + '"/>'
    + '<ellipse cx="25.5" cy="24" rx="3" ry="4.4" fill="' + FC.white + '"/><ellipse cx="34" cy="29" rx="2.8" ry="4" fill="' + FC.white + '"/>',
  TRV: (y) => y < 1857
    ? fr(0, 0, 60, 20, FC.red) + fr(0, 20, 60, 20, FC.blue)
      + '<polygon points="0,6 34,20 0,34" fill="' + FC.white + '"/>'
    : fr(12, 0, 48, 13.3, FC.red) + fr(12, 13.3, 48, 13.3, FC.white) + fr(12, 26.6, 48, 13.4, FC.blue) + fr(0, 0, 12, 40, FC.green),
  MOR: () => plainBanner(FC.deepRed, '#6e2a24'),
  SOK: () => fr(0, 0, 60, 40, FC.deepGreen) + fcrescent(27, 20, 10, FC.white, FC.deepGreen) + fstar(39, 20, 4.6, FC.white),
  LBR: (y) => y < 1847
    ? fstripesCanton(13, FC.navy, fgreekCross(13, 10.8, 7, 3.6, FC.white))
    : fstripesCanton(11, FC.navy, fstar(13, 10.9, 6, FC.white)),
  MAD: () => fh([FC.white, FC.red]) + fr(0, 19, 60, 2, FC.gold) + fcrown(30, 10, 11, FC.ochre),
  MAH: () => plainBanner(FC.ink, FC.grey),
  // --- Formables ---
  ROM: (y) => y < 1862 ? fh([FC.blue, FC.gold, FC.red])
    : y < 1867 ? fh([FC.red, FC.gold, FC.blue]) : fv([FC.blue, FC.gold, FC.red]),
  GER: (y) => y < 1867 ? fh([FC.ink, FC.red, FC.gold]) : fh([FC.ink, FC.white, FC.red]),
  ITA: (y) => italyTricolor(y >= 1861),
  BUL: (y) => y < 1879
    ? fr(0, 0, 60, 40, FC.deepGreen) + flion(30, 20, 1.05, FC.gold)
    : fh([FC.white, FC.green, FC.red]),
  ALB: () => fr(0, 0, 60, 40, FC.deepRed) + feagle(30, 20, 1.2, FC.ink, true),
};
export const FLAG_IDS = Object.keys(FLAGS);
export function flagHtml(id, w = 22, year) {
  const h = Math.round(w * 2 / 3);
  const draw = FLAGS[id];
  if (!draw) { // unknown id / UNC only: every data.js nation has a flag above
    return `<span class="flag-chip" style="background:${esc(nationColor(id))};width:${w}px;height:${h}px" aria-hidden="true"></span>`;
  }
  const y = isNum(year) ? year : (G.state?.date?.y ?? 1836);
  return `<svg class="flag-svg" width="${w}" height="${h}" viewBox="0 0 60 40" role="img" aria-label="${esc(id)} flag">${draw(y)}<rect width="60" height="40" fill="none" stroke="rgba(59,42,20,.55)" stroke-width="1.6"/></svg>`;
}
/* ---------------- top bar & war banner ---------------- */
let lastTopHtml = '';
function renderTop() {
  const bar = $('#topbar'); if (!bar || !G.state) return;
  const speedBtns = `<span class="speed-compact" role="group" aria-label="Game speed"
      data-tip="Game speed ${G.speed} of 5${G.paused ? ' (paused)' : ''}. Tap the number to cycle, −/+ to step. Keys 1-5 and ,/. work too.">
    <button type="button" class="btn speed-step" data-action="speed-step" data-dir="-1" aria-label="Slower">−</button>
    <button type="button" class="btn speed-now${G.paused ? ' paused' : ' active'}" data-action="speed-cycle"
      aria-label="Speed ${G.speed} of 5${G.paused ? ', paused' : ''}. Tap to cycle speed.">${G.paused ? '⏸' : '▶'} ${G.speed}</button>
    <button type="button" class="btn speed-step" data-action="speed-step" data-dir="1" aria-label="Faster">+</button></span>`;
  const controls = (extra) => `
    <div class="top-controls">
      <button type="button" class="btn" data-action="toggle-pause" title="Pause / play (space)"
        aria-label="${G.paused ? 'Play' : 'Pause'}">${G.paused ? '▶' : '⏸'}<span class="play-label"> ${G.paused ? 'Play' : 'Pause'}</span></button>
      ${speedBtns}
      <button type="button" class="btn top-menu-btn" data-action="top-menu"
        aria-expanded="${G.topMenuOpen}" aria-label="More controls" title="More controls">☰</button>
      <span class="top-overflow-items">
      ${extra}
      <button type="button" class="btn" data-action="save">Save</button>
      <button type="button" class="btn" data-action="load">Load</button>
      <button type="button" class="btn" data-action="restart">Restart</button>
      <button type="button" class="btn" data-action="ui-scale"
        title="Toggle panel text size">Text: ${G.uiComfortable ? 'Comfortable' : 'Compact'}</button>
      <button type="button" class="btn" data-action="map-anim"
        title="Gentle map motion: river flow, marching arrows, battle rings, construction pips">Map motion: ${G.mapAnim ? 'On' : 'Off'}</button>
      <button type="button" class="btn" data-action="event-pacing"
        title="How often event popups interrupt: calm / normal / lively">Events: ${esc(G.state.eventPacing || 'normal')}</button>
      <button type="button" class="btn" data-action="help">Help</button>
      </span>
    </div>`;
  let html;
  if (isObserver()) {
    const rows = rankings().filter((r) => r.provinces > 0);
    const worldPop = allProvinces().reduce((sum, p) => sum + (isNum(p.pop) ? p.pop : 0), 0);
    const worldGdp = rows.reduce((sum, r) => sum + (isNum(r.gdp) ? r.gdp : 0), 0);
    const focus = focusNation();
    html = `
    <span class="flag-chip observer-chip" aria-hidden="true">👁</span>
    <span class="top-nation">Observer</span>
    <span class="top-date">${esc(dateText())}${G.paused ? ' · ⏸ paused' : ''}</span>
    <div class="top-stats">
      <span class="top-stat" title="World population">World pop <b>${fmt(worldPop)}k</b></span>
      <span class="top-stat" title="World GDP">World GDP <b>£${fmt(worldGdp)}k</b></span>
      <span class="top-stat" title="Wars in progress">Wars <b>${fmt(warsList().length)}</b></span>
      <span class="top-stat hide-narrow" title="Top Great Power">Top GP <b>${esc(rows[0] ? nationName(rows[0].id) : '—')}</b></span>
      <span class="top-stat hide-narrow" title="Nation shown in the panels">Inspecting <b>${esc(nationName(focus))}</b></span>
    </div>
    ${controls(`<button type="button" class="btn btn-gold" data-action="take-control" data-nation="${esc(focus || '')}"
      title="Stop observing and rule this nation">Take control of ${esc(nationName(focus))}</button>`)}`;
  } else {
    const player = G.state.player;
    const st = stats(player);
    const rank = isNum(st.rank) ? st.rank : (rankings().find((r) => r.id === player)?.rank ?? '—');
    const bal = st.weeklyBalance;
    // Round 5 topbar headline: angriest powerful interest group, with the
    // radical share secondary in the tooltip.
    const angryTop = Object.entries(nationState(player).igs || {}).filter(([ig]) => getOf(data().INTEREST_GROUPS, ig))
      .map(([ig, e]) => ({ ig, approval: e.approval || 0, clout: e.clout || 0,
        score: Math.max(0, -(e.approval || 0)) * (e.clout || 0) }))
      .sort((a, b) => b.score - a.score)[0];
    const angryTopName = angryTop
      ? (getOf(data().INTEREST_GROUPS, angryTop.ig)?.name || titleCase(angryTop.ig)).split(' & ')[0]
      : null;
    // Round 5 laptop top strip (Vic2-structure): clickable mini-boxes,
    // 1-2 numbers + trend each, reusing stats/history already computed.
    // Responsive: 8 boxes >=1500px, 5 at laptop, 3 at 1024-1180, none on
    // phone (slim mobile top bar + stats row stand). See styles.css.
    const pn = nationState(player);
    const hist = G.statHistory[player] || [];
    const yearAgo = [...hist].reverse().find((h) => G.state.day - h.day >= 300);
    const trend = (key, cur) => {
      if (!yearAgo || !isNum(yearAgo[key])) return '';
      const d = cur - yearAgo[key];
      return Math.abs(d) < 0.5 ? ' →' : d > 0 ? ' ▲' : ' ▼';
    };
    const brigades = armiesList().filter((a) => a.nation === player)
      .reduce((sum, a) => sum + (a.brigades?.length || 0), 0);
    const myWars = warsList().filter((w) => w.attackers?.includes(player) || w.defenders?.includes(player)).length;
    const researchName = pn.research?.id
      ? (getOf(data().TECHS, pn.research.id)?.name || titleCase(pn.research.id)) : 'No research set';
    const focus = G.state.diploFocus?.[player]?.target;
    const box = (tier, tab, label, main, sub, tip) => `<button type="button"
      class="top-box box-tier${tier}" data-action="top-box" data-tab="${tab}" data-tip="${esc(tip)}">
      <span class="top-box-label">${label}</span><span class="top-box-main">${main}</span>
      <span class="top-box-sub">${sub}</span></button>`;
    const topBoxes = `<div class="top-boxes">
      ${box(1, 'economy', 'Production', `GDP £${fmt(st.gdp)}k${trend('gdp', st.gdp)}`, `industry ${fmt(st.industryScore)}`, 'Production: GDP and industry score. Click for Economy (market, budget, investment pool).')}
      ${box(1, 'economy', 'Budget', `${fmt(st.treasury)}k <span class="${bal < 0 ? 'neg' : 'pos'}">(${fmtSigned(bal, 1)}/wk)</span>`, `tax ${fmt(pct(pn.taxRate))}% · tariff ${fmt(pct(pn.tariffRate))}%`, 'Budget: treasury and weekly balance. Click for the full budget breakdown and sliders.')}
      ${box(2, 'technology', 'Tech', esc(researchName), `literacy ${fmt(pct(st.literacy))}%`, 'Technology: current research and literacy (research speed). Click for the tech trees.')}
      ${box(1, 'politics', 'Politics', angryTop && angryTop.approval < -4 ? `${esc(angryTopName)} ${fmtSigned(angryTop.approval)}` : `radicals ${fmt(pct(st.radicals))}%`, `legitimacy ${fmt(pn.legitimacy ?? 0)} · prestige #${rank}`, 'Politics: angriest powerful interest group, radicals, legitimacy, rank. Click for Politics.')}
      ${box(3, 'ledger', 'Population', `${fmt(st.pop)}k${trend('pop', st.pop)}`, `SoL ${fmt(st.sol, 1)}`, 'Population in thousands and standard of living. Click for the ledger.')}
      ${box(3, 'economy', 'Trade', `${fmtMoneySigned(pn._budget?.tradeNet || 0)}/wk`, `tariffs ${fmtMoney(pn._budget?.tariffs || 0)}/wk`, 'Trade: net merchant earnings and tariff income. Click for Economy and trade routes.')}
      ${box(3, 'diplomacy', 'Diplomacy', focus ? `courting ${esc(nationName(focus))}` : `prestige ${fmt(st.prestige)} (#${rank})`, myWars ? `at war (${myWars})` : 'at peace', 'Diplomacy: diplomatic focus target, prestige and rank. Click for Diplomacy.')}
      ${box(2, 'military', 'Military', `${fmt(brigades)} brigades`, myWars ? `${myWars} war(s) burning` : `score ${fmt(st.militaryScore)}`, 'Military: brigades under arms and wars. Click for armies, fleets and war overview.')}
    </div>`;
    html = `
    ${flagHtml(player, 26, G.state.date?.y)}
    <span class="top-nation">${esc(nationName(player))}</span>
    <span class="top-date">${esc(dateText())}${G.paused ? ' · ⏸ paused' : ''}</span>
    <div class="top-stats">
      <span class="top-stat" tabindex="0" data-tip="Treasury — cash in £k, with weekly balance. Taxes and tariffs fill it; wages, construction and upkeep drain it.">${icon('treasury')} <b>${fmt(st.treasury)}k</b>
        <span class="${bal < 0 ? 'neg' : 'pos'}">(${fmtSigned(bal, 1)}/wk)</span></span>
      <span class="top-stat" tabindex="0" data-tip="GDP — total value your economy produces; the base your taxes draw on. Grows with population, factories and market access.">GDP <b>£${fmt(st.gdp)}k</b></span>
      <span class="top-stat" tabindex="0" data-tip="Prestige and world rank. Top eight are Great Powers. Prestige comes from industry, military might, colonies and won wars.">Prestige <b>${fmt(st.prestige)}</b> (#${rank})</span>
      <span class="top-stat hide-narrow" tabindex="0" data-tip="Population in thousands. More people = more workers, soldiers and taxpayers.">Pop <b>${fmt(st.pop)}k</b></span>
      <span class="top-stat hide-narrow" tabindex="0" data-tip="Politics: the interest group most upset with your rule (approval, weighted by clout). Falling standard of living radicalizes pops — currently ${fmt(pct(st.radicals))}% radical — and radicals behind a furious powerful group become movements and revolution risk. Open Politics for its reasons and what would appease it.">${icon('radicals')} ${angryTop && angryTop.approval < -4 ? `${esc(angryTopName)} <b>${fmtSigned(angryTop.approval)}</b>` : `Groups calm · radicals <b>${fmt(pct(st.radicals))}%</b>`}</span>
      <span class="top-stat hide-narrow" tabindex="0" data-tip="Literacy — drives research speed and skilled jobs. Schools raise it slowly.">${icon('literacy')} Literacy <b>${fmt(pct(st.literacy))}%</b></span>
    </div>
    ${topBoxes}
    ${controls('<button type="button" class="btn" data-action="release-control" title="Release control and watch as observer (all nations AI)">👁 Observer</button>')}`;
  }
  if (html !== lastTopHtml) { bar.innerHTML = html; lastTopHtml = html; }
  // Modal overlay starts below the top bar so Play/speed stay reachable
  // during an event (unpause-during-event must work by tap, not just Space).
  const topH = bar.offsetHeight;
  if (topH && topH !== renderTop._h && !G.modalOpen) {
    renderTop._h = topH;
    document.documentElement.style.setProperty('--topbar-h', `${topH}px`);
  }
}
function playerWars() {
  if (!G.state || isObserver()) return [];
  const p = G.state.player;
  return warsList().filter((w) => w.attackers?.includes(p) || w.defenders?.includes(p));
}
function renderWarBanner() {
  const banner = $('#warBanner'); if (!banner) return;
  const myPlays = G.state?.player
    ? playsList().filter((play) => { const sd = playSides(play);
        return sd.initiatorSide.includes(G.state.player) || sd.targetSide.includes(G.state.player); })
    : [];
  if (myPlays.length && !playerWars().length) {
    banner.hidden = false;
    banner.innerHTML = myPlays.map((play) => {
      const { initiator, target } = playSides(play);
      const escPct = playEscalation(play);
      return `<span>🎭 Diplomatic play: ${esc(nationName(initiator))} vs ${esc(nationName(target))}${escPct != null ? ` · escalation ${fmt(escPct)}%` : ''}</span>`;
    }).join('') + '<button type="button" class="btn" data-action="open-diplomacy">Open play</button>';
    return;
  }
  if (isObserver()) {
    const wars = warsList();
    if (!wars.length) { banner.hidden = true; banner.innerHTML = ''; return; }
    banner.hidden = false;
    const shown = wars.slice(0, 3).map((w) =>
      `<span>${(w.attackers || []).map(nationName).map(esc).join(', ')} ⚔ ${(w.defenders || []).map(nationName).map(esc).join(', ')}</span>`).join('');
    banner.innerHTML = `<b>⚔ Wars in the world:</b>${shown}${wars.length > 3 ? `<span>…and ${wars.length - 3} more</span>` : ''}
      <button type="button" class="btn" data-action="open-war">All wars</button>`;
    return;
  }
  const wars = playerWars();
  if (!wars.length) { banner.hidden = true; banner.innerHTML = ''; return; }
  const p = G.state.player;
  banner.hidden = false;
  banner.innerHTML = `<b>⚔ At war:</b>` + wars.map((w) => {
    const enemies = [...(w.attackers || []), ...(w.defenders || [])].filter((id) => id !== p);
    const score = isNum(w.score?.[p]) ? w.score[p] : 0;
    return `<span>${enemies.map(nationName).map(esc).join(', ')} (warscore ${fmtSigned(score)})</span>
      <button type="button" class="btn" data-action="open-war" data-war="${esc(w.id)}">War overview &amp; peace</button>`;
  }).join('');
}

/* ---------------- map ----------------
   Real-geography atlas map (Ian: "I do not want polygons, I want a real
   map"). Base: Natural Earth shaded relief (src/relief.webp) over an ocean
   tint, with vector coastlines, lakes and rivers. Province shapes are
   real administrative boundaries (Natural Earth 10m admin-1 merged/split
   to game provinces; geoBoundaries districts for the Romanian theatre)
   precomputed in src/mapgeo.js by tools/build-mapgeo.mjs. Owner colour is
   a translucent tint over the relief; nation borders are the shared
   boundary chains between provinces of different owners. No tiles. */
const RELIEF_URL = new URL('./relief.webp', import.meta.url).href;
const NATION_LABEL_ANCHORS = {
  RUS: [98, 56.5, -4], QIN: [107, 33.8, -4], USA: [-98.5, 39.8, 0], BRA: [-53.5, -11.5, -8],
  OTT: [31.5, 39.4, 0], AUS: [18.2, 47.7, -6], FRA: [2.6, 47.1, 78], GBR: [-2.6, 54.4, -54],
  SPA: [-3.4, 39.8, -6], PRU: [14.5, 53.1, -10], GER: [10.6, 51.3, 0], ITA: [12.9, 42.7, -54],
  ROM: [25.1, 45.95, 0], WAL: [24.85, 44.5, 0], MOL: [27.45, 47.3, 0], JPN: [138.3, 37.9, 54],
  MEX: [-102.2, 23.6, -16], ARG: [-64.8, -35.5, 64], CHL: [-70.9, -33.5, 79], PER: [-74.8, -9.8, 58],
  COL: [-73.6, 4.6, 0], VEN: [-66.6, 8.1, 0], CAN: [-103, 56.5, -4], EGY: [30.6, 27.6, 0],
  ETH: [39.6, 9.6, 0], IRN: [53.6, 32.6, 0], IND: [78.6, 21.6, 0], PRI: [76.5, 27.5, 0],
  SWE: [15.5, 62.5, 54], NOR: [9.5, 62.5, 54], POL: [19.5, 52.2, 0], UKR: [32, 49.2, 0],
  BUL: [25.4, 42.75, 0], GRE: [22.6, 39.2, 0], SRB: [20.9, 43.9, 0], POR: [-9.6, 40.6, 72],
  NLD: [5.4, 52.4, 0], BEL: [4.6, 50.6, 0], SWI: [8.1, 46.85, 0], DEN: [9.6, 56.2, 0],
  SAR: [8.6, 44.9, 0], SIC: [15.6, 40.2, -48], PAP: [12.7, 42.2, 0], TUS: [10.9, 43.4, 0],
  BAV: [11.4, 48.9, 0], SAX: [13.4, 51.05, 0], HAN: [9.6, 52.7, 0], WUR: [9.3, 48.65, 0],
  MNE: [19.3, 42.75, 0], TEX: [-99.2, 31.4, 0], BOL: [-65.2, -17.2, 0], PRY: [-58.2, -23.4, 0],
  URY: [-55.9, -32.9, 0], ECU: [-78.6, -1.6, 0], CAM: [-88.5, 13.9, -32], HAI: [-72.4, 19.05, 0],
  CSA: [-84.5, 33.8, 0], KOR: [127.9, 36.6, 0], SIA: [101.2, 15.9, 0], VIE: [106.4, 16.2, 62],
  BUR: [95.9, 21.9, 0], AFG: [67.7, 33.9, 0], ZUL: [31.6, -28.2, 0], TRV: [26.5, -26.8, 0],
  MOR: [-6.2, 31.8, 0], SOK: [6.6, 11.6, 0], LBR: [-9.3, 6.6, 0], MAD: [47.2, -19.2, 58],
  MAH: [30.2, 15.2, 0], TPG: [116.5, 30.5, 0], ALB: [20.1, 41.2, 0],
};
/* Regional repeats for big neighbours whose main label sits off-frame at
   Romania zoom (atlas convention). Shown only while the anchor province is
   still theirs; minK keeps them out of the world view. */
const MAPLIFE_EXTRA_NATION_LABELS = {
  AUS: [{ lon: 23.8, lat: 46.6, text: 'AUSTRIA', size: 13.5 }],
  RUS: [{ lon: 29.3, lat: 47.9, text: 'RUSSIA', size: 13.5 }],
  OTT: [{ lon: 24.6, lat: 43.05, text: 'OTTOMANS', size: 12.5 }],
};
/* Culture-area names for culture mode: one people across borders is the
   point (ROMANIANS spans Wallachia/Moldavia/Transylvania/Bessarabia). */
const CULTURE_LABELS = [
  ['ROMANIANS', 25.6, 45.6, 15, -8, 2.2], ['ROMANIANS', 28.2, 47.55, 11.5, 38, 5],
  ['HUNGARIANS', 19.6, 47.2, 12, 0, 3], ['GERMANS', 10.2, 51.2, 14, 0, 1.6],
  ['FRENCH', 2.6, 47.0, 14, 78, 1.6], ['RUSSIANS', 38, 56, 16, -4, 1.2],
  ['UKRAINIANS', 31.5, 49.3, 12.5, 0, 2.6], ['POLES', 19.4, 52.1, 12, 0, 2.6],
  ['TURKS', 31.5, 39.3, 13, 0, 1.8], ['GREEKS', 22.6, 39.1, 11.5, 0, 3],
  ['BULGARIANS', 25.4, 42.75, 11, 0, 3.4], ['SERBS', 20.9, 43.9, 11, 0, 3.4],
  ['ITALIANS', 12.9, 42.7, 12.5, -54, 2.2], ['SPANISH', -3.7, 40.3, 13, 0, 1.8],
  ['BRITISH', -2.4, 53.6, 12.5, -54, 2.2], ['IRISH', -8.2, 53.4, 11, 0, 3],
  ['CZECHS', 15.4, 49.9, 11, 0, 3.4], ['CROATS', 16.2, 45.3, 10.5, 0, 4],
  ['SWEDES', 15.2, 62.2, 12, 54, 2.2], ['DUTCH', 5.4, 52.4, 10.5, 0, 3.4],
  ['HAN CHINESE', 108, 33.8, 16, -4, 1.2], ['INDIANS', 78.6, 21.6, 14, 0, 1.4],
  ['ARABS', 44, 29, 13, 0, 1.8], ['PERSIANS', 53.6, 32.6, 12.5, 0, 2],
  ['JAPANESE', 138.3, 37.9, 12, 54, 2.2], ['AMERICANS', -98.5, 39.8, 15, 0, 1.2],
  ['MEXICANS', -102.2, 23.6, 12.5, -16, 2],
];
function graticulePath() {
  let d = '';
  for (let lon = -165; lon <= 180; lon += 15) {
    const x = lonToX(lon); d += `M${x} 0L${x} ${MAP_H}`;
  }
  for (let lat = -60; lat <= 60; lat += 15) {
    const y = latToY(lat); d += `M0 ${y}L${MAP_W} ${y}`;
  }
  return d;
}
function buildMap() {
  const svg = $('#map'); if (!svg) return;
  const provs = allProvinces();
  const capitals = new Set(entriesOf(data().NATIONS)
    .map(([id]) => nationState(id).capital || nationDef(id).capital).filter(Boolean).map(String));
  G.provEls.clear();
  G.labelRecords = [];
  G.iconRecords = [];
  G.ownerSig = '';
  svg.setAttribute('viewBox', `0 0 ${MAP_W} ${MAP_H}`);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  const thinBorders = MAPGEO.BORDER_SEGMENTS.map((s) => s[2]).join('');
  let provHtml = ''; let occHtml = ''; let reliefHtml = ''; let hatchHtml = '';
  let labelHtml = ''; let iconHtml = '';
  for (const p of provs) {
    const d = MAPGEO.PROVINCE_POLYGONS[p.id] || '';
    const unc = isUncolonized(p);
    if (d) {
      provHtml += `<path class="province${unc ? ' uncolonized' : ''}" data-province="${esc(p.id)}" d="${d}"><title>${esc(p.name)}${unc ? ' — uncolonized' : ''}</title></path>`;
      occHtml += `<path class="occupied-overlay" data-occupied="${esc(p.id)}" d="${d}" fill="url(#occupationStripes)" style="display:none"></path>`;
      hatchHtml += `<path class="culture-hatch" data-culture-hatch="${esc(p.id)}" d="${d}" style="display:none"></path>`;
      const terr = String(p.terrain || '').toLowerCase();
      if (terr === 'mountains' || terr === 'hills') {
        reliefHtml += `<path class="terrain-relief ${terr}" d="${d}"></path>`;
      }
    }
    const romanian = isRomanianProvince(p);
    const capital = capitals.has(String(p.id));
    const major = capital && MAJOR_CAPITAL_NATIONS.has(p.owner);
    const tier = major ? 'label-major' : capital ? 'label-capital'
      : romanian ? 'label-romanian' : (p.pop || 0) >= 400 ? 'label-large' : 'label-minor';
    const off = MAPGEO.LABEL_OFFSETS[p.id] || [0, 0];
    labelHtml += `<text class="prov-label ${tier}${romanian ? ' romanian' : ''}${capital ? ' capital' : ''}"
      data-label="${esc(p.id)}" x="${p.x + off[0]}" y="${p.y + off[1]}">${esc(p.name)}</text>`;
    if (capital) iconHtml += `<text class="capital-star" data-icon="star" data-prov="${esc(p.id)}" x="${p.x}" y="${p.y}">★</text>`;
    if (p.fort) iconHtml += `<text class="map-icon" data-icon="fort" data-prov="${esc(p.id)}" x="${p.x}" y="${p.y}">♜</text>`;
    if (p.port || p.coastal) iconHtml += `<text class="map-icon" data-icon="port" data-prov="${esc(p.id)}" x="${p.x}" y="${p.y}">⚓</text>`;
  }
  const geoLabelHtml = (rows, cls) => rows.map(([name, x, y, size, angle, minK]) => {
    const fs = cls === 'river-label' ? (size + 1.5) * 1.4 : size;
    return `<text class="geo-label ${cls}" data-geo-label="${esc(name)}" data-min-k="${minK}" data-size="${fs}"
      x="${x}" y="${y}" transform="rotate(${angle} ${x} ${y})"
      style="font-size:calc(${fs}px * var(--invk))">${esc(name)}</text>`;
  }).join('');
  svg.innerHTML = `<defs>
    <linearGradient id="oceanGrad" x1="0" y1="0" x2="0.7" y2="1">
      <stop offset="0" stop-color="#aec9d4"></stop>
      <stop offset="0.45" stop-color="#93b8c7"></stop>
      <stop offset="0.8" stop-color="#7ea6ba"></stop>
      <stop offset="1" stop-color="#729db2"></stop>
    </linearGradient>
    <radialGradient id="oceanGlow" cx="0.5" cy="0.42" r="0.85">
      <stop offset="0" stop-color="rgba(255,252,238,.20)"></stop>
      <stop offset="0.7" stop-color="rgba(255,252,238,0)"></stop>
      <stop offset="1" stop-color="rgba(38,66,84,.18)"></stop>
    </radialGradient>
    <pattern id="occupationStripes" width="0.62" height="0.62" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="0.62" height="0.62" fill="rgba(255,246,221,0)"></rect>
      <rect width="0.3" height="0.62" fill="rgba(43,33,24,.45)"></rect>
    </pattern>
    ${Object.entries(CULTURE_COLORS).map(([c, col]) =>
      `<pattern id="cultHatch-${c}" width="0.55" height="0.55" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="0.55" height="0.55" fill="rgba(0,0,0,0)"></rect><rect width="0.24" height="0.55" fill="${col}" fill-opacity="0.55"></rect></pattern>`).join('')}
    <pattern id="reliefHatch" width="0.85" height="0.85" patternUnits="userSpaceOnUse" patternTransform="rotate(38)">
      <rect width="0.85" height="0.85" fill="rgba(90,64,38,0)"></rect>
      <rect width="0.34" height="0.85" fill="rgba(90,64,38,.16)"></rect>
    </pattern>
    <marker id="arrowHead" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M0,0 L10,5 L0,10 z" fill="#7a2e22"></path>
    </marker>
    <linearGradient id="maplifeSeasonN" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="rgba(246,248,250,.95)"></stop>
      <stop offset="0.32" stop-color="rgba(246,248,250,.55)"></stop>
      <stop offset="0.55" stop-color="rgba(246,248,250,0)"></stop>
    </linearGradient>
    <linearGradient id="maplifeSeasonS" x1="0" y1="1" x2="0" y2="0">
      <stop offset="0" stop-color="rgba(246,248,250,.9)"></stop>
      <stop offset="0.3" stop-color="rgba(246,248,250,.45)"></stop>
      <stop offset="0.52" stop-color="rgba(246,248,250,0)"></stop>
    </linearGradient>
    <clipPath id="landClip"><path d="${MAPGEO.LAND_PATH}" clip-rule="evenodd"></path></clipPath>
  </defs><g id="mapWorld">
    <rect class="ocean" x="-500" y="-350" width="2800" height="1600" fill="url(#oceanGrad)"></rect>
    <path class="graticule" d="${graticulePath()}"></path>
    <path class="land-base" d="${MAPGEO.LAND_PATH}"></path>
    <image class="relief" href="${RELIEF_URL}" x="0" y="0" width="${MAP_W}" height="${MAP_H}" preserveAspectRatio="none" clip-path="url(#landClip)"></image>
    <g clip-path="url(#landClip)">
      <g id="provinceLayer">${provHtml}</g>
      <g id="terrainRelief">${reliefHtml}</g>
      <g id="occupiedLayer">${occHtml}</g>
      <g id="cultureHatchLayer">${hatchHtml}</g>
    </g>
    <g clip-path="url(#landClip)" pointer-events="none">
      <rect class="maplife-season" id="seasonNorth" x="0" y="0" width="${MAP_W}" height="${MAP_H}" fill="url(#maplifeSeasonN)" opacity="0"></rect>
      <rect class="maplife-season" id="seasonSouth" x="0" y="0" width="${MAP_W}" height="${MAP_H}" fill="url(#maplifeSeasonS)" opacity="0"></rect>
    </g>
    <path class="prov-borders" d="${thinBorders}"></path>
    <path class="nation-borders-halo" id="nationBordersHalo" d=""></path>
    <path class="nation-borders" id="nationBorders" d=""></path>
    <path class="lakes" d="${MAPGEO.LAKES_PATH}"></path>
    <path class="rivers rivers-1-halo" d="${MAPGEO.RIVERS_TIER1}"></path>
    <path class="rivers rivers-2" d="${MAPGEO.RIVERS_TIER2}"></path>
    <path class="rivers rivers-1" d="${MAPGEO.RIVERS_TIER1}"></path>
    <path class="rivers maplife-river-flow" d="${MAPGEO.RIVERS_TIER1}"></path>
    <path class="selected-border" id="selectedBorder" d=""></path>
    <path class="coast-shelf" d="${MAPGEO.LAND_PATH}"></path>
    <path class="coastline" d="${MAPGEO.LAND_PATH}"></path>
    <rect class="ocean-glow" x="-500" y="-350" width="2800" height="1600" fill="url(#oceanGlow)" pointer-events="none"></rect>
    <g id="nationLabels"></g>
    <g id="cultureLabels">${CULTURE_LABELS.map(([name, lon, lat, size, angle, minK]) => {
      const x = lonToX(lon); const y = latToY(lat);
      return `<text class="culture-label" data-culture-label="${esc(name)}" data-min-k="${minK}" data-size="${size}"
        x="${x}" y="${y}" transform="rotate(${angle} ${x} ${y})"
        style="font-size:calc(${size}px * var(--invk) * var(--nation-scale, 1))">${esc(name)}</text>`;
    }).join('')}</g>
    <g id="geoLabels">${geoLabelHtml(MAPGEO.SEA_LABELS, 'sea-label')}${geoLabelHtml(MAPGEO.REGION_LABELS, 'region-label')}${geoLabelHtml(MAPGEO.RANGE_LABELS, 'range-label')}${geoLabelHtml(MAPGEO.RIVER_LABELS, 'river-label')}</g>
    <g id="provLabels">${labelHtml}</g>
    <g id="iconLayer">${iconHtml}</g>
    <g id="maplifeLayer"></g>
    <g id="moveArrows"></g><g id="armyLayer"></g><g id="battleLayer"></g>
  </g>`;
  const overlays = new Map($$('[data-occupied]', svg).map((el) => [el.dataset.occupied, el]));
  const hatches = new Map($$('[data-culture-hatch]', svg).map((el) => [el.dataset.cultureHatch, el]));
  for (const el of $$('[data-province]', svg)) {
    G.provEls.set(el.dataset.province,
      { poly: el, overlay: overlays.get(el.dataset.province),
        hatch: hatches.get(el.dataset.province), hatchSig: '',
        title: el.querySelector('title'), fill: null, selected: false });
  }
  for (const el of $$('[data-culture-label]', svg)) {
    const size = parseFloat(el.dataset.size) || 12;
    G.labelRecords.push({
      el, x: parseFloat(el.getAttribute('x')), y: parseFloat(el.getAttribute('y')),
      dyPx: 0, text: el.dataset.cultureLabel, kind: 'culture', fontPx: size,
      minK: (parseFloat(el.dataset.minK) || 0) * 0.5, maxK: 36,
      fade: [(parseFloat(el.dataset.minK) || 0) * 0.5,
        (parseFloat(el.dataset.minK) || 0) * 0.5 + 0.8, 30.8, 36],
      priority: 845, widthFactor: 0.95,
      angle: parseFloat((el.getAttribute('transform') || '').match(/rotate\((-?[\d.]+)/)?.[1] || 0),
    });
  }
  buildMinimap();
  // Label records for collision-aware layout.
  const provById = new Map(provs.map((p) => [String(p.id), p]));
  for (const el of $$('[data-label]', svg)) {
    const p = provById.get(el.dataset.label); if (!p) continue;
    const capital = capitals.has(String(p.id));
    const major = capital && MAJOR_CAPITAL_NATIONS.has(p.owner);
    const romanian = isRomanianProvince(p);
    const off = MAPGEO.LABEL_OFFSETS[p.id] || [0, 0];
    G.labelRecords.push({
      el, x: p.x + off[0], y: p.y + off[1], dyPx: capital ? -12 : -10,
      text: p.name, kind: 'province',
      fontPx: major ? 13 : capital ? 11.5 : romanian ? 11 : 10.5,
      // Romanian core labels appear earlier and outrank nation/geo labels
      // (760-840) so the dense core does not lose collisions to them.
      minK: major ? 0 : capital ? 1.5 : romanian ? 2.6
        : (p.pop || 0) >= 700 ? 2.2 : (p.pop || 0) >= 400 ? 3.0 : 6.2,
      priority: major ? 1000 : capital ? 900 + Math.min(60, (p.pop || 0) / 40)
        : romanian ? 875 + Math.min(40, (p.pop || 0) / 12)
        : 420 + Math.min(120, (p.pop || 0) / 14),
    });
  }
  for (const el of $$('[data-geo-label]', svg)) {
    const size = parseFloat(el.dataset.size) || 11;
    const cls = el.classList.contains('sea-label') ? 'sea'
      : el.classList.contains('region-label') ? 'region'
      : el.classList.contains('range-label') ? 'range' : 'river';
    G.labelRecords.push({
      el, x: parseFloat(el.getAttribute('x')), y: parseFloat(el.getAttribute('y')),
      dyPx: 0, text: el.dataset.geoLabel, kind: cls, fontPx: size,
      minK: (parseFloat(el.dataset.minK) || 0) * (cls === 'river' ? 0.72 : 1),
      // Rivers outrank even major-capital labels: Prut sits 42px from
      // Iasi's label at Romania zoom and was losing to it.
      priority: (cls === 'sea' ? 700 : cls === 'region' ? 640 : cls === 'range' ? 590 : 1005) + size,
      widthFactor: cls === 'sea' || cls === 'region' ? 0.92 : 0.66,
      angle: parseFloat((el.getAttribute('transform') || '').match(/rotate\((-?[\d.]+)/)?.[1] || 0),
    });
  }
  for (const el of $$('[data-icon]', svg)) {
    const p = provById.get(el.dataset.prov); if (!p) continue;
    const kind = el.dataset.icon;
    G.iconRecords.push({
      el, x: p.x, y: p.y, kind,
      dxPx: kind === 'fort' ? 13 : kind === 'port' ? -13 : 0,
      dyPx: kind === 'port' ? 5 : kind === 'fort' ? -3 : 1,
      minK: kind === 'star' ? 1.2 : 5,
    });
  }
  G.armySig = ''; G.battleSig = ''; G.legendMode = null; G.lastZoomK = 0;
  G.mapLifeSig = ''; G.seasonSig = '';
  applyMapAnim(); startMapAnimFpsGuard();
  applyView();
  renderMapDynamic();
  scheduleLabelLayout(true);
}
// Formal state names for map labels where they fit the territory (data
// has no formalName field). Regional repeats stay short (AUSTRIA/RUSSIA/
// OTTOMANS at Romania zoom, MAPLIFE_EXTRA_NATION_LABELS above).
const FORMAL_NATION_NAMES = {
  AUS: 'AUSTRIAN EMPIRE', RUS: 'RUSSIAN EMPIRE', OTT: 'OTTOMAN EMPIRE',
  PRU: 'KINGDOM OF PRUSSIA', FRA: 'KINGDOM OF FRANCE', SPA: 'SPAIN',
  GBR: 'UNITED KINGDOM', QIN: 'QING CHINA', POR: 'PORTUGAL',
  NLD: 'NETHERLANDS', BEL: 'KINGDOM OF BELGIUM',
  DEN: 'KINGDOM OF DENMARK', GRE: 'KINGDOM OF GREECE',
  SAR: 'KINGDOM OF SARDINIA', SIC: 'KINGDOM OF THE TWO SICILIES',
  BAV: 'KINGDOM OF BAVARIA', SAX: 'KINGDOM OF SAXONY', HAN: 'KINGDOM OF HANOVER',
  WUR: 'KINGDOM OF WURTTEMBERG', SWI: 'SWISS CONFEDERATION',
  WAL: 'PRINCIPALITY OF WALLACHIA', MOL: 'PRINCIPALITY OF MOLDAVIA',
  SRB: 'PRINCIPALITY OF SERBIA', MNE: 'PRINCIPALITY OF MONTENEGRO',
  ROM: 'KINGDOM OF ROMANIA', GER: 'GERMAN EMPIRE', ITA: 'KINGDOM OF ITALY',
  BUL: 'PRINCIPALITY OF BULGARIA', BRA: 'EMPIRE OF BRAZIL',
  TEX: 'REPUBLIC OF TEXAS', CAN: 'BRITISH N. AMERICA', IND: 'BRITISH INDIA',
  PRI: 'PRINCELY STATES', ETH: 'ETHIOPIAN EMPIRE', MOR: 'SULTANATE OF MOROCCO',
  MAD: 'KINGDOM OF MADAGASCAR', SOK: 'SOKOTO CALIPHATE',
};
function rebuildNationLayer(provs) {
  // Nation borders + nation name labels, rebuilt only when ownership changes.
  const owner = new Map(provs.map((p) => [String(p.id), p.owner]));
  let nationD = '';
  for (const [a, b, d] of MAPGEO.BORDER_SEGMENTS) {
    // b == null is a coastline segment. Drawing it as a national frontier
    // outlined every island as its own country (Ireland read as independent
    // of the UK); the coastline layer already draws the shore.
    if (b && owner.get(a) !== owner.get(b)) nationD += d;
  }
  const nb = $('#nationBorders'); const halo = $('#nationBordersHalo');
  if (nb) nb.setAttribute('d', nationD);
  if (halo) halo.setAttribute('d', nationD);
  const byOwner = new Map();
  for (const p of provs) {
    if (!p.owner || p.owner === 'UNC') continue;
    if (!byOwner.has(p.owner)) byOwner.set(p.owner, []);
    byOwner.get(p.owner).push(p);
  }
  let html = '';
  const records = [];
  for (const [id, list] of byOwner) {
    const area = list.reduce((s, p) => s + (MAPGEO.PROVINCE_AREA[p.id] || 0), 0);
    if (area < 30) continue; // Montenegro (35) still gets its name
    const anchor = NATION_LABEL_ANCHORS[id];
    let x; let y; let angle = 0;
    if (anchor) { x = lonToX(anchor[0]); y = latToY(anchor[1]); angle = anchor[2] || 0; }
    else {
      let cx = 0; let cy = 0;
      for (const p of list) {
        const a = MAPGEO.PROVINCE_AREA[p.id] || 1;
        const c = MAPGEO.PROVINCE_CENTROID[p.id] || [p.x, p.y];
        cx += c[0] * a; cy += c[1] * a;
      }
      x = cx / area; y = cy / area;
    }
    // Formal names where they fit the territory (data has no formalName
    // field; name is already formal for AUS/RUS/OTT/SIC/IND). Regional
    // repeats above stay short (AUSTRIA/RUSSIA/OTTOMANS at Romania zoom).
    const name = FORMAL_NATION_NAMES[id] || nationName(id).toUpperCase();
    // Real area sums run to 115k (RUS); sqrt scale keeps world labels
    // atlas-sized instead of billboard-sized, long formal names shrink.
    const size = clamp(10.5 + Math.sqrt(area) * 0.05, 11, 24) * clamp(14 / name.length, 0.58, 1);
    // Small/medium nations keep their name at close zoom (Romania framing is
    // k~30: the old 6.5 cap hid WALLACHIA/MOLDAVIA entirely). Only empires
    // fade out once you are deep inside them; regional repeats below cover
    // the neighbours at that framing.
    // Anchor audit: a hand anchor that no longer sits in the nation's own
    // territory (conquest, or a bad anchor) falls back to the area-weighted
    // centroid of its provinces, so the name never floats over a neighbour.
    {
      let nearest = null; let nd = Infinity;
      for (const p of provs) {
        const d = (p.x - x) ** 2 + (p.y - y) ** 2;
        if (d < nd) { nd = d; nearest = p; }
      }
      if (!nearest || nearest.owner !== id) {
        let cx = 0; let cy = 0;
        for (const p of list) {
          const a = MAPGEO.PROVINCE_AREA[p.id] || 1;
          const c = MAPGEO.PROVINCE_CENTROID[p.id] || [p.x, p.y];
          cx += c[0] * a; cy += c[1] * a;
        }
        x = cx / area; y = cy / area; angle = 0;
      }
    }
    const pushLabel = (lx, ly, text, fs, fade, lang = 0, regional = false) => {
      html += `<text class="nation-label" data-nation-label="${esc(id)}" x="${lx}" y="${ly}"
        transform="rotate(${lang} ${lx} ${ly})"
        style="font-size:calc(${fs.toFixed(1)}px * var(--invk) * var(--nation-scale, 1))">${esc(text)}</text>`;
      records.push({
        x: lx, y: ly, dyPx: 0, text, kind: 'nation', fontPx: fs, fade,
        minK: fade[0], maxK: fade[3],
        // Main label outranks its own regional repeat, so Europe reads
        // AUSTRIAN EMPIRE once, not AUSTRIA twice; the repeat only wins
        // when the main anchor is off-frame (Romania framing).
        priority: (regional ? 838 : 862) + Math.min(28, Math.log10(Math.max(area, 10)) * 6),
        widthFactor: 0.8, angle: lang,
      });
    };
    pushLabel(x, y, name, size, NATION_LABEL_FADES[nationLabelTier(area)], angle);
    for (const extra of MAPLIFE_EXTRA_NATION_LABELS[id] || []) {
      const ex = lonToX(extra.lon); const ey = latToY(extra.lat);
      // Only while the anchor still sits in their territory.
      let nearest = null; let nd = Infinity;
      for (const p of provs) {
        const d = (p.x - ex) ** 2 + (p.y - ey) ** 2;
        if (d < nd) { nd = d; nearest = p; }
      }
      if (nearest && nearest.owner === id && nd < 64) {
        pushLabel(ex, ey, extra.text, extra.size, NATION_LABEL_FADES.regional, 0, true);
      }
    }
  }
  const layer = $('#nationLabels');
  if (layer) layer.innerHTML = html;
  const els = layer ? $$('[data-nation-label]', layer) : [];
  records.forEach((r, i) => { r.el = els[i]; });
  G.nationLabelRecords = records.filter((r) => r.el);
  scheduleLabelLayout(true);
}
function scheduleLabelLayout(force = false) {
  if (!G.labelRecords) return;
  if (G.labelLayoutQueued && !force) return;
  G.labelLayoutQueued = true;
  // rAF can starve for seconds on a saturated machine, leaving labels
  // laid out for a stale zoom; a timeout race bounds the staleness.
  let done = false;
  const run = () => { if (done) return; done = true; G.labelLayoutQueued = false; layoutLabels(); };
  requestAnimationFrame(run);
  setTimeout(run, 140);
}
function layoutLabels() {
  const svg = $('#map'); if (!svg || !G.labelRecords) return;
  const rect = svg.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const s = Math.min(rect.width / MAP_W, rect.height / MAP_H) || 1;
  const { x: vx, y: vy, k } = G.view;
  const records = [...(G.nationLabelRecords || []), ...G.labelRecords]
    .sort((a, b) => b.priority - a.priority);
  const grid = new Map(); const nationGrid = new Map();
  const CELL = 72;
  // Oriented boxes: a rotated label's axis-aligned box is mostly empty
  // (UNITED KINGDOM at -54deg claimed a 257x222px block and collided with
  // half of Europe, so it never showed). Grid-index by AABB, test by
  // separating axes on the real rotated rectangle.
  const obbHit = (a, b) => {
    const dx = b.cx - a.cx; const dy = b.cy - a.cy;
    for (const [ux, uy] of [[a.cos, a.sin], [-a.sin, a.cos], [b.cos, b.sin], [-b.sin, b.cos]]) {
      const dist = Math.abs(dx * ux + dy * uy);
      const ra = a.hw * Math.abs(ux * a.cos + uy * a.sin) + a.hh * Math.abs(-ux * a.sin + uy * a.cos);
      const rb = b.hw * Math.abs(ux * b.cos + uy * b.sin) + b.hh * Math.abs(-ux * b.sin + uy * b.cos);
      if (dist > ra + rb) return false;
    }
    return true;
  };
  const collides = (box, g = grid) => {
    const gx0 = Math.floor(box.aabb[0] / CELL); const gx1 = Math.floor(box.aabb[2] / CELL);
    const gy0 = Math.floor(box.aabb[1] / CELL); const gy1 = Math.floor(box.aabb[3] / CELL);
    const seen = new Set();
    for (let gx = gx0; gx <= gx1; gx++) for (let gy = gy0; gy <= gy1; gy++) {
      for (const b of g.get(`${gx},${gy}`) || []) {
        if (seen.has(b)) continue; seen.add(b);
        if (obbHit(box, b)) return true;
      }
    }
    return false;
  };
  const place = (box, g = grid) => {
    const gx0 = Math.floor(box.aabb[0] / CELL); const gx1 = Math.floor(box.aabb[2] / CELL);
    const gy0 = Math.floor(box.aabb[1] / CELL); const gy1 = Math.floor(box.aabb[3] / CELL);
    for (let gx = gx0; gx <= gx1; gx++) for (let gy = gy0; gy <= gy1; gy++) {
      const key = `${gx},${gy}`;
      if (!g.has(key)) g.set(key, []);
      g.get(key).push(box);
    }
  };
  const smallScreen = rect.width < 860;
  const nationScale = clamp(0.88 + 0.17 * Math.log2(Math.max(k, 1)), 0.88, 1.8) *
    (smallScreen ? 0.72 : 1);
  for (const r of records) {
    if (r.kind === 'culture' && G.mapMode !== 'culture') { r.el.style.display = 'none'; continue; }
    if (r.kind === 'nation' && (G.mapMode === 'culture' || G.mapMode === 'religion')) { r.el.style.display = 'none'; continue; }
    const fadeOpacity = r.fade ? labelOpacityAtK(r.fade, k) : 1;
    if (fadeOpacity <= 0.01 || k < r.minK || (r.maxK && k > r.maxK)) {
      r.el.style.display = 'none'; continue;
    }
    // Phone: fewer labels at region zoom (capitals/majors only), full
    // density returns as you pinch in. Also cheaper layout passes.
    if (smallScreen && r.kind === 'province' && k < 5 && r.priority < 905) {
      r.el.style.display = 'none'; continue;
    }
    const sx = (r.x * k + vx) * s;
    const sy = (r.y * k + vy) * s + (r.dyPx || 0);
    if (sx < -160 || sy < -60 || sx > rect.width + 160 || sy > rect.height + 60) {
      r.el.style.display = 'none'; continue;
    }
    const effPx = r.fontPx * (r.kind === 'nation' || r.kind === 'culture' ? nationScale : 1);
    const w = r.text.length * effPx * (r.widthFactor || 0.58) + 6;
    const h = effPx * 1.22;
    const rad = (r.angle || 0) * Math.PI / 180;
    const cos = Math.cos(rad); const sin = Math.sin(rad);
    const bw = w * Math.abs(cos) + h * Math.abs(sin);
    const bh = w * Math.abs(sin) + h * Math.abs(cos);
    const box = { cx: sx, cy: sy, hw: w / 2, hh: h / 2, cos, sin,
      aabb: [sx - bw / 2, sy - bh / 2, sx + bw / 2, sy + bh / 2] };
    const g = r.kind === 'nation' || r.kind === 'culture' ? nationGrid : grid;
    if (fadeOpacity > 0.35 && collides(box, g)) { r.el.style.display = 'none'; continue; }
    if (fadeOpacity > 0.35) place(box, g);
    r.el.style.display = '';
    if (r.fade) r.el.style.opacity = fadeOpacity.toFixed(3);
    if (r.kind === 'province') {
      r.el.setAttribute('x', r.x);
      r.el.setAttribute('y', r.y + (r.dyPx || 0) / (k * s));
    }
  }
  for (const icon of G.iconRecords || []) {
    if (k < icon.minK) { icon.el.style.display = 'none'; continue; }
    icon.el.style.display = '';
    icon.el.setAttribute('x', icon.x + icon.dxPx / (k * s));
    icon.el.setAttribute('y', icon.y + icon.dyPx / (k * s));
  }
}
function applyView() {
  const world = $('#mapWorld'); const svg = $('#map');
  if (!world || !svg) return;
  const { x, y, k } = G.view;
  world.setAttribute('transform', `translate(${x} ${y}) scale(${k})`);
  // Zoom tiers + --invk keep labels/icons/army counters a constant screen
  // size however deep the zoom (Romania close-up is ~30x world).
  svg.classList.toggle('zoom-world', k < 1.35);
  svg.classList.toggle('zoom-region', k >= 1.35 && k < 7);
  svg.classList.toggle('zoom-close', k >= 7 && k < 16);
  svg.classList.toggle('zoom-detail', k >= 16);
  svg.classList.toggle('zoom-low', k < 1.35); // legacy class names
  svg.classList.toggle('zoom-mid', k >= 1.35 && k < 16);
  svg.classList.toggle('zoom-high', k >= 16);
  if (!G.lastZoomK || Math.abs(k - G.lastZoomK) / G.lastZoomK > 0.01) {
    G.lastZoomK = k;
    svg.style.setProperty('--invk', String(1 / k));
    svg.style.setProperty('--nation-scale', String(
      clamp(0.88 + 0.17 * Math.log2(Math.max(k, 1)), 0.88, 1.8) *
      (typeof window !== 'undefined' && window.innerWidth <= 860 ? 0.72 : 1)));
    svg.style.setProperty('--army-scale', String(clamp(0.95 / k, 0.04, 1.05)));
    // Hatch/stripe patterns are userSpaceOnUse: without rescaling, the
    // culture minority stripes are invisible at world zoom and billboard
    // stripes at Romania zoom. Keep them ~constant on screen.
    const patScale = clamp(6 / k, 0.16, 2.2).toFixed(3);
    for (const pat of svg.querySelectorAll('pattern[id^="cultHatch-"], #occupationStripes')) {
      pat.setAttribute('patternTransform', `rotate(45) scale(${patScale})`);
    }
  }
  scheduleLabelLayout();
  updateMinimap();
  if (G.mapMode === 'culture' && G.state) updateCultureLegend(allProvinces());
}
function visibleSize() {
  // Size of the letterboxed viewport in viewBox units (meet: one axis is
  // exactly MAP_W/MAP_H, the other may overflow into the letterbox).
  const svg = $('#map'); const rect = svg?.getBoundingClientRect();
  if (!rect || !rect.width || !rect.height) return { w: MAP_W, h: MAP_H };
  const scale = Math.min(rect.width / MAP_W, rect.height / MAP_H) || 1;
  return { w: rect.width / scale, h: rect.height / scale };
}
function viewForBox(box, padFrac = 0.04) {
  const x0 = lonToX(box.lon[0]); const x1 = lonToX(box.lon[1]);
  const y0 = latToY(box.lat[1]); const y1 = latToY(box.lat[0]);
  const bw = Math.max(1, x1 - x0); const bh = Math.max(1, y1 - y0);
  const vis = visibleSize();
  const k = clamp(Math.min(vis.w / bw, vis.h / bh) * (1 - padFrac), MIN_ZOOM, MAX_ZOOM);
  return { k, x: MAP_W / 2 - (x0 + x1) / 2 * k, y: MAP_H / 2 - (y0 + y1) / 2 * k };
}
function animateViewTo(target, region = null) {
  if (G.viewAnim) cancelAnimationFrame(G.viewAnim);
  G.activeRegion = region;
  $$('#regionJumps [data-region]').forEach((b) =>
    b.classList.toggle('active', b.dataset.region === region));
  const from = { ...G.view }; const start = performance.now(); const dur = 560;
  const step = (now) => {
    const t = clamp((now - start) / dur, 0, 1);
    const e = 1 - Math.pow(1 - t, 3);
    G.view = { x: from.x + (target.x - from.x) * e,
      y: from.y + (target.y - from.y) * e,
      k: Math.exp(Math.log(from.k) + (Math.log(target.k) - Math.log(from.k)) * e) };
    applyView();
    G.viewAnim = t < 1 ? requestAnimationFrame(step) : null;
  };
  G.viewAnim = requestAnimationFrame(step);
}
function jumpToRegion(region, animate = true) {
  const box = REGION_BOXES[region] || REGION_BOXES.world;
  const target = region === 'world' ? { x: 0, y: 0, k: 1 } : viewForBox(box);
  if (animate) animateViewTo(target, region);
  else {
    G.activeRegion = region; G.view = target; applyView();
    $$('#regionJumps [data-region]').forEach((b) =>
      b.classList.toggle('active', b.dataset.region === region));
  }
}
function fitNationView(nationId, animate = true) {
  if (FEATURED.includes(nationId) || nationId === 'ROM') { jumpToRegion('romania', animate); return; }
  const provs = provincesOfNation(nationId);
  if (!provs.length) { jumpToRegion('world', animate); return; }
  const xs = provs.map((p) => p.x); const ys = provs.map((p) => p.y);
  const padX = Math.max(30, (Math.max(...xs) - Math.min(...xs)) * 0.35);
  const padY = Math.max(24, (Math.max(...ys) - Math.min(...ys)) * 0.35);
  const box = { lon: [xToLon(Math.min(...xs) - padX), xToLon(Math.max(...xs) + padX)],
    lat: [yToLat(Math.max(...ys) + padY), yToLat(Math.min(...ys) - padY)] };
  const target = viewForBox(box);
  target.k = clamp(target.k, 0.9, 12); // small minors: close, not microscopic
  // Re-centre after clamping k.
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  target.x = MAP_W / 2 - cx * target.k; target.y = MAP_H / 2 - cy * target.k;
  if (animate) animateViewTo(target, null);
  else { G.view = target; G.activeRegion = null; applyView(); }
}
function initialView(animate = false) {
  // Observer: whole world. WAL/MOL: Romania close-up. Anyone else: their
  // own territory framed (USA wide, a Balkan minor close).
  if (isObserver() || !G.state?.player) jumpToRegion('world', animate);
  else fitNationView(G.state.player, animate);
}
function zoomBy(factor, cx = MAP_W / 2, cy = MAP_H / 2) {
  if (G.viewAnim) { cancelAnimationFrame(G.viewAnim); G.viewAnim = null; }
  const oldK = G.view.k;
  const k = clamp(oldK * factor, MIN_ZOOM, MAX_ZOOM);
  G.view.x = cx - (cx - G.view.x) * (k / oldK);
  G.view.y = cy - (cy - G.view.y) * (k / oldK);
  G.view.k = k;
  applyView();
}
function centerOnProvince(id, k = null) {
  if (!id) { jumpToRegion('world'); return; }
  const p = prov(id);
  if (!isNum(p.x)) return;
  const kk = clamp(k ?? Math.max(G.view.k, 4), MIN_ZOOM, MAX_ZOOM);
  animateViewTo({ k: kk, x: MAP_W / 2 - p.x * kk, y: MAP_H / 2 - p.y * kk }, null);
}
function provinceFill(p, ctx = null) {
  switch (G.mapMode) {
    case 'terrain': return TERRAIN_COLORS[String(p.terrain || '').toLowerCase()] || '#cbbd96';
    case 'population': return scaleColor(p.pop || 0, 20, 2500, '#f0e6c8', '#7a2e22');
    case 'industry': return scaleColor(buildingLevels(p), 0, 30, '#e8e2cc', '#26354d');
    case 'military': {
      const n = ctx?.brigadesByProv?.get(String(p.id)) ||
        armiesList().filter((a) => String(a.province) === String(p.id))
          .reduce((sum, a) => sum + (a.brigades?.length || 0), 0);
      return n ? scaleColor(n, 1, 24, '#e8c9a0', '#7a2e22') : '#ddd2b2';
    }
    case 'religion': {
      return RELIGION_COLORS[String(p.religion || '').toLowerCase()] || '#cbbd96';
    }
    case 'culture': {
      // Majority hue, saturation = share: a 90% Romanian province reads
      // solid blue, a 45% plurality washes toward parchment.
      const shares = cultureShares(p);
      const c = majorityCulture(p);
      const col = CULTURE_COLORS[c] || '#b8a888';
      return mixHex(col, '#e8dfc8', clamp(1 - (shares[c] || 0), 0, 1) * 0.72);
    }
    default: { // political: controller tint over owner colour
      if (isUncolonized(p)) return '#cfc3a4'; // pale, unclaimed-looking
      let base = nationColor(p.owner);
      // Subjects/colonies wear a related shade of the overlord's hue.
      const overlord = ctx?.suzerain?.get(p.owner);
      if (overlord && overlord !== p.owner) {
        base = shade(mixHex(base, nationColor(overlord), 0.32), 1.12);
      }
      return p.controller && p.controller !== p.owner ? shade(nationColor(p.controller), 1.25) : base;
    }
  }
}
function mixHex(a, b, t) {
  const parse = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h || ''));
    if (!m) return [184, 168, 136]; const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const A = parse(a); const B = parse(b);
  return '#' + A.map((c, i) => Math.round(c + (B[i] - c) * clamp(t, 0, 1))
    .toString(16).padStart(2, '0')).join('');
}
function provinceFillOpacity(p) {
  if (G.mapMode === 'culture' || G.mapMode === 'religion') return 0.78;
  // Translucent tint over the shaded-relief base, per map mode.
  if (G.mapMode === 'terrain') return 0.34;
  if (G.mapMode === 'political') return isUncolonized(p) ? 0.28 : 0.46;
  return 0.62;
}
const RELIGION_COLORS = {
  catholic: '#b08a3a', protestant: '#5a7a9e', orthodox: '#7a4a6e',
  muslim: '#3f8c6a', sunni: '#3f8c6a', shia: '#2e6a5a', hindu: '#c97b3f',
  buddhist: '#c9a227', confucian: '#a86a4a', shinto: '#b04a4a',
  jewish: '#4a6a9e', animist: '#8a7a5a', sikh: '#d97b2e', coptic: '#6e5a8c',
};
const MAP_LEGENDS = {
  political: 'Political · heavy line = frontier · blue = rivers · lighter shade = subject/colony of the overlord · stripes = occupied · pale = uncolonized. ★ capital · ⚒ building',
  culture: 'Culture · saturation = majority share · hatching = minority over 20%.',
  terrain: () => 'Terrain — relief shading with terrain tint: ' + Object.entries(TERRAIN_COLORS)
    .map(([k, v]) => `<span class="sw" style="background:${v}"></span>${esc(titleCase(k))}`).join(' '),
  population: 'Population — pale = sparse, dark red = dense (thousands of pops).',
  industry: 'Industry — total building levels; dark navy = industrial heartland.',
  military: 'Military — brigades present; dark red = large concentration.',
  religion: () => 'Religion — province faith: ' + Object.entries(RELIGION_COLORS)
    .map(([k, v]) => `<span class="sw" style="background:${v}"></span>${esc(titleCase(k))}`).join(' '),
};
function renderMapDynamic() {
  if (!G.state) return;
  G.lastMapRender = performance.now();
  const svg = $('#map');
  if (svg && svg.dataset.mode !== G.mapMode) svg.dataset.mode = G.mapMode;
  let ctx = null;
  if (G.mapMode === 'political') {
    const suzerain = new Map();
    for (const p of allProvinces()) {
      if (p.owner && !suzerain.has(p.owner)) suzerain.set(p.owner, suzerainOfNation(p.owner));
    }
    ctx = { suzerain };
  }
  if (G.mapMode === 'military') {
    const brigadesByProv = new Map();
    for (const a of armiesList()) {
      const key = String(a.province);
      brigadesByProv.set(key, (brigadesByProv.get(key) || 0) + (a.brigades?.length || 0));
    }
    ctx = { brigadesByProv };
  }
  const provs = allProvinces();
  // ~325 provinces: only touch the DOM where fill/selection actually changed.
  for (const p of provs) {
    const els = G.provEls.get(String(p.id));
    if (!els?.poly) continue;
    const fill = provinceFill(p, ctx);
    const opacity = provinceFillOpacity(p);
    const fillKey = `${fill}|${opacity}`;
    if (els.fill !== fillKey) {
      els.fill = fillKey;
      els.poly.setAttribute('fill', fill);
      els.poly.setAttribute('fill-opacity', String(opacity));
    }
    const selected = String(G.selectedProvince) === String(p.id);
    if (els.selected !== selected) { els.selected = selected; els.poly.classList.toggle('selected', selected); }
    const occupied = !!(p.controller && p.controller !== p.owner);
    if (els.overlay && els.occupied !== occupied) {
      els.occupied = occupied;
      els.overlay.style.display = occupied ? '' : 'none';
    }
    if (els.hatch) {
      let hatchSig = '';
      if (G.mapMode === 'culture') {
        const shares = Object.entries(cultureShares(p)).sort((a, b) => b[1] - a[1]);
        const minority = shares[1];
        if (minority && minority[1] > 0.2) hatchSig = minority[0];
      }
      if (els.hatchSig !== hatchSig) {
        els.hatchSig = hatchSig;
        els.hatch.style.display = hatchSig ? '' : 'none';
        if (hatchSig) els.hatch.setAttribute('fill', `url(#cultHatch-${hatchSig})`);
      }
    }
  }
  const ownerSig = provs.map((p) => p.owner).join(',');
  if (ownerSig !== G.ownerSig) {
    G.ownerSig = ownerSig;
    rebuildNationLayer(provs);
  }
  const selId = G.selectedProvince ? String(G.selectedProvince) : '';
  if (selId !== G.selectedBorderFor) {
    G.selectedBorderFor = selId;
    const el = $('#selectedBorder');
    if (el) {
      el.setAttribute('d', selId
        ? MAPGEO.BORDER_SEGMENTS.filter(([a, b]) => a === selId || b === selId).map((s) => s[2]).join('')
        : '');
    }
  }
  if (G.legendMode !== G.mapMode) {
    G.legendMode = G.mapMode;
    $$('#mapModes .mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === G.mapMode));
    const legend = $('#mapLegend');
    if (legend) {
      if (typeof window !== 'undefined' && window.innerWidth <= 860 &&
          !legend.dataset.touched) legend.classList.add('legend-collapsed');
      const l = MAP_LEGENDS[G.mapMode];
      legend.innerHTML = legendHtml(typeof l === 'function' ? l() : esc(l || ''));
    }
    G.cultureLegendSig = '';
    scheduleLabelLayout(true);
    updateProvinceTitles(provs);
  }
  if (G.mapMode === 'culture') updateCultureLegend(provs);
  renderArmiesAndBattles();
  renderMapLife(provs);
}
function renderArmiesAndBattles() {
  const armyLayer = $('#armyLayer'); const battleLayer = $('#battleLayer'); const arrowLayer = $('#moveArrows');
  if (!armyLayer) return;
  const byProvince = new Map();
  for (const a of armiesList()) {
    const key = String(a.province);
    if (!byProvince.has(key)) byProvince.set(key, []);
    byProvince.get(key).push(a);
  }
  let armyHtml = ''; let arrowHtml = '';
  for (const [provId, list] of byProvince) {
    const p = prov(provId);
    if (!isNum(p.x)) continue;
    list.forEach((a, i) => {
      const brigades = a.brigades || [];
      const strength = brigades.reduce((s, b) => s + (isNum(b.strength) ? b.strength : 3000), 0);
      const maxStr = Math.max(1, brigades.length * 3000);
      const org = brigades.length
        ? brigades.reduce((s, b) => s + (isNum(b.org) ? b.org : 100), 0) / brigades.length : 100;
      const spread = 34 / Math.max(1, G.view.k); // counters are screen-sized
      const cx = p.x + (i - (list.length - 1) / 2) * spread;
      const cy = p.y + spread * 0.75;
      const sel = String(G.selectedArmy) === String(a.id);
      armyHtml += `<g class="army-counter${sel ? ' selected' : ''}${a.nation !== focusNation() && !a.inBattle ? ' foreign' : ''}" data-army="${esc(a.id)}">
        <title>${esc(a.name || 'Army')} — ${esc(nationName(a.nation))}, ${brigades.length} brigades, org ${fmt(org)}</title>
        <rect class="army-hit" x="${cx - 28}" y="${cy - 24}" width="56" height="48" fill="transparent" stroke="none"></rect>
        <rect x="${cx - 11}" y="${cy - 8}" width="22" height="15" fill="${esc(nationColor(a.nation))}"></rect>
        <text x="${cx}" y="${cy + 3}" font-size="10">${brigades.length}</text>
        <rect class="str-bg" x="${cx - 11}" y="${cy + 8}" width="22" height="3"></rect>
        <rect class="str-fill" x="${cx - 11}" y="${cy + 8}" width="${(22 * clamp(strength / maxStr, 0, 1)).toFixed(1)}" height="3"></rect>
      </g>`;
      const path = a.move?.path;
      if (Array.isArray(path) && path.length) {
        const pts = [`${cx},${cy}`];
        for (const pid of path) {
          const pp = prov(pid);
          if (isNum(pp.x)) pts.push(`${pp.x},${pp.y}`);
        }
        if (pts.length > 1) {
          arrowHtml += `<polyline class="move-arrow" points="${pts.join(' ')}" marker-end="url(#arrowHead)"></polyline>`;
        }
      }
    });
  }
  // Skip DOM writes when nothing visible changed (throttled loop calls this
  // several times a second; armies only move daily).
  const armySig = armyHtml.length + '|' + arrowHtml.length + '|' + focusNation() + '|' +
    armiesList().map((a) => `${a.id}:${a.province}:${a.brigades?.length || 0}:${a.move?.path?.length || 0}`).join(',');
  if (armySig !== G.armySig) {
    G.armySig = armySig;
    armyLayer.innerHTML = armyHtml;
    if (arrowLayer) arrowLayer.innerHTML = arrowHtml;
  }
  if (battleLayer) {
    const battles = battlesList();
    const battleSig = battles.map((b) => `${b.id}:${b.province}`).join(',');
    if (battleSig !== G.battleSig) {
      G.battleSig = battleSig;
      battleLayer.innerHTML = battles.map((b) => {
        const p = prov(b.province);
        if (!isNum(p.x)) return '';
        return `<circle class="maplife-battle-ring" cx="${p.x}" cy="${p.y}" r="0.5"></circle>
          <circle class="maplife-battle-ring maplife-ring-late" cx="${p.x}" cy="${p.y}" r="0.5"></circle>
          <text class="battle-marker" data-battle="${esc(b.id)}" x="${p.x}" y="${p.y}">⚔<title>Battle of ${esc(p.name)}</title></text>`;
      }).join('');
    }
  }
}
/* ---------------- map life: quiet motion, informative first ----------------
   CSS/SVG-overlay animation only; nothing here redraws geography per frame.
   Toggle: ☰ menu "Map motion" (persisted; default off under
   prefers-reduced-motion). Reduced tier (small screens / low fps) drops the
   river-flow overlay and trade dash motion, keeping the cheap, informative
   pulses (battle rings, construction pips, march arrows). */
function applyMapAnim() {
  const svg = $('#map'); if (!svg) return;
  svg.classList.toggle('maplife-off', !G.mapAnim);
  const small = typeof window !== 'undefined' && window.innerWidth <= 860;
  svg.classList.toggle('maplife-reduced', !!G.mapAnimReduced || small);
  try {
    if (!G.mapAnim || G.mapAnimReduced || small) svg.pauseAnimations?.();
    else svg.unpauseAnimations?.();
  } catch { /* SMIL unsupported: ships simply drift */ }
}
function startMapAnimFpsGuard() {
  if (G.mapFpsGuardStarted || typeof requestAnimationFrame !== 'function') return;
  G.mapFpsGuardStarted = true;
  let frames = 0; let windowStart = performance.now(); let badWindows = 0;
  let warmupUntil = windowStart + 6000; // ignore start-up jank
  const step = (now) => {
    if (!G.mapAnim || G.mapAnimReduced) return; // nothing left to protect
    if (now < warmupUntil) { windowStart = now; requestAnimationFrame(step); return; }
    frames++;
    if (now - windowStart >= 4000) {
      const fps = frames / ((now - windowStart) / 1000);
      frames = 0; windowStart = now;
      if (fps < 12 && !document.hidden) {
        if (++badWindows >= 2) {
          G.mapAnimReduced = true; applyMapAnim();
          console.info(`Map motion reduced: sustained ${fps.toFixed(0)} fps.`);
          return;
        }
      } else badWindows = 0;
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function capitalPoint(nationId) {
  const capId = nationState(nationId).capital || nationDef(nationId).capital;
  if (!capId) return null;
  const p = prov(capId);
  return isNum(p.x) ? p : null;
}
function renderMapLife(provs) {
  const layer = $('#maplifeLayer'); if (!layer || !G.state) return;
  // Seasonal tint: pale north in northern winter, pale south in southern.
  const month = clamp(G.state.date?.m || 1, 1, 12);
  if (G.seasonSig !== month) {
    G.seasonSig = month;
    const north = [1, 0.85, 0.45, 0.12, 0, 0, 0, 0, 0.05, 0.3, 0.7, 0.95][month - 1];
    const south = [0, 0, 0.05, 0.3, 0.7, 0.95, 1, 0.85, 0.45, 0.12, 0, 0][month - 1];
    $('#seasonNorth')?.setAttribute('opacity', String((north * 0.34).toFixed(3)));
    $('#seasonSouth')?.setAttribute('opacity', String((south * 0.3).toFixed(3)));
  }
  // Construction pins (every nation's queue) + focus nation's trade arcs.
  // Weeks remaining mirrors the sim's weekly allocation: capacity
  // (nation._constructionCapacity, stored each week) split gov/private by
  // law share, weighted 1/(queue index+1) within each side.
  const pinsByProv = new Map();
  const owners = new Set(provs.map((p) => p.owner).filter((o) => o && o !== 'UNC'));
  for (const id of owners) {
    const n = nationState(id);
    const queue = n.constructionQueue || [];
    if (!queue.length) continue;
    let capacity = isNum(n._constructionCapacity) ? n._constructionCapacity : 0;
    if (!capacity) { // first week of a fresh queue: mirror the sim's base
      capacity = 4;
      for (const p of provs) {
        if (p.owner !== id) continue;
        const cs = p.buildings?.construction_sector;
        if (cs) capacity += 6 * (cs.level || 0) * (cs.employment ?? 0.4);
      }
    }
    let privShare = 0.5;
    try { privShare = sim().privateConstructionRules?.(n)?.capacityShare ?? 0.5; } catch { /* keep */ }
    const hasPriv = queue.some((q) => q.private);
    const hasGov = queue.some((q) => !q.private);
    const wSum = (priv) => queue.reduce((x, q, i) => x + (!!q.private === priv ? 1 / (i + 1) : 0), 0);
    queue.forEach((q, i) => {
      if (!q?.province) return;
      const cap = !hasPriv || !hasGov ? capacity
        : capacity * (q.private ? privShare : 1 - privShare);
      const points = cap * (1 / (i + 1)) / Math.max(1e-9, wSum(!!q.private));
      const remaining = Math.max(0, (q.cost || 0) - (q.progress || 0));
      const paused = !!q.paused || points <= 0.01;
      const weeks = paused ? null : Math.max(1, Math.ceil(remaining / points));
      const key = String(q.province);
      if (!pinsByProv.has(key)) pinsByProv.set(key, []);
      pinsByProv.get(key).push({ building: q.building, private: !!q.private,
        investor: q.investor, weeks, paused, focus: id === focusNation() });
    });
  }
  const focus = focusNation();
  const routes = (nationState(focus).tradeRoutes || []).slice(0, 12);
  const sig = `${G.mapMode}|${focus}|` +
    [...pinsByProv.entries()].map(([k, v]) =>
      `${k}:${v.map((x) => `${x.building}${x.private ? 'p' : 'g'}${x.paused ? '!' : x.weeks}`).join('+')}`).join(',') + '|' +
    routes.map((r) => `${r.partner}:${r.importing ? 1 : 0}:${r.level || 1}`).join(',');
  if (sig === G.mapLifeSig) return;
  G.mapLifeSig = sig;
  let html = '';
  if (G.mapMode === 'political') {
    const from = capitalPoint(focus);
    if (from) {
      for (const r of routes) {
        const to = capitalPoint(r.partner);
        if (!to || to === from) continue;
        const mx = (from.x + to.x) / 2; const my = (from.y + to.y) / 2;
        const dx = to.x - from.x; const dy = to.y - from.y;
        const lift = clamp(Math.hypot(dx, dy) * 0.18, 4, 60);
        const cxp = mx; const cyp = my - lift;
        const arcId = `maplifeArc${html.length}`;
        html += `<path id="${arcId}" class="maplife-trade${r.importing ? ' maplife-trade-in' : ''}"
          d="M${from.x} ${from.y}Q${cxp.toFixed(1)} ${cyp.toFixed(1)} ${to.x} ${to.y}"
          style="stroke-width:calc(${(1.1 + Math.min(3, r.level || 1) * 0.45).toFixed(2)}px * var(--invk))"><title>Trade with ${esc(nationName(r.partner))}</title></path>`;
        // A small ship drifts the arc when both ends are ports/coastal.
        if ((from.port || from.coastal) && (to.port || to.coastal)) {
          const dur = clamp(Math.hypot(dx, dy) / 6, 14, 60).toFixed(0);
          html += `<g class="maplife-ship"><path d="M-4 2.5L4 2.5L2.6 5L-2.6 5Z M0 2.5L0-4.5L3.4 1.5L0 1.5Z"></path>
            <animateMotion dur="${dur}s" repeatCount="indefinite" rotate="auto"${r.importing ? ' keyPoints="1;0" keyTimes="0;1" calcMode="linear"' : ''}>
            <mpath href="#${arcId}"></mpath></animateMotion></g>`;
        }
      }
    }
  }
  // Focus nation's pins first so the cap never hides the player's own work.
  const pinEntries = [...pinsByProv.entries()]
    .sort((a, b) => (b[1].some((x) => x.focus) ? 1 : 0) - (a[1].some((x) => x.focus) ? 1 : 0))
    .slice(0, 48);
  for (const [provId, pins] of pinEntries) {
    const p = prov(provId);
    if (!isNum(p.x)) continue;
    pins.slice(0, 3).forEach((pin, i) => {
      const def = getOf(data().BUILDINGS, pin.building) || {};
      const label = pin.paused ? '⏸' : pin.weeks > 104 ? `${Math.round(pin.weeks / 52)}y` : `${pin.weeks}w`;
      const who = pin.private ? `private (${pin.investor || 'investors'})` : 'government';
      html += `<g class="maplife-build${pin.private ? ' maplife-build-private' : ''}${pin.paused ? ' maplife-build-paused' : ''}"
        style="transform:translate(${p.x}px, ${p.y}px) scale(var(--invk))">
        <g transform="translate(${16 + i * 7} ${-17 - i * 13})">
          <rect x="-17" y="-9" width="34" height="17" rx="4"></rect>
          <text class="maplife-pin-glyph" x="-8" y="0.5">⚒</text>
          <text class="maplife-pin-weeks" x="5.5" y="0.5">${esc(label)}</text>
        </g>
        <title>${esc(def.name || titleCase(pin.building))} in ${esc(p.name)} — ${who}${pin.paused ? ', paused' : `, ~${pin.weeks} weeks left`}</title></g>`;
    });
    if (pins.length > 3) {
      html += `<g class="maplife-build maplife-build-more"
        style="transform:translate(${p.x}px, ${p.y}px) scale(var(--invk))">
        <g transform="translate(23 -56)"><rect x="-13" y="-8" width="26" height="15" rx="4"></rect>
        <text class="maplife-pin-weeks" x="0" y="0.5">+${pins.length - 3}</text></g>
        <title>${pins.length} projects in ${esc(p.name)}</title></g>`;
    }
  }
  layer.innerHTML = html;
}
function updateProvinceTitles(provs) {
  // Culture mode tooltip: breakdown + discrimination status (defensive:
  // politics worker owns the model; read whatever fields exist).
  for (const p of provs) {
    const els = G.provEls.get(String(p.id));
    if (!els?.title) continue;
    if (G.mapMode !== 'culture') {
      els.title.textContent = `${p.name}${isUncolonized(p) ? ' — uncolonized' : ''}`;
      continue;
    }
    const shares = Object.entries(cultureShares(p)).sort((a, b) => b[1] - a[1]);
    const parts = shares.slice(0, 4)
      .map(([c, v]) => `${titleCase(c)} ${Math.round(v * 100)}%`).join(' · ');
    const n = nationState(p.owner);
    const law = n.laws?.religion_citizenship || n.citizenshipLaw;
    // Same formula as politics.updateProvinceRadicals: share that is not
    // the capital's majority culture, weighted by citizenship law.
    let disc = null;
    const capId = n.capital || nationDef(p.owner).capital;
    const capProv = capId ? prov(capId) : null;
    const capCulture = capProv
      ? Object.entries(cultureShares(capProv)).sort((a, b) => b[1] - a[1])[0]?.[0] : null;
    if (capCulture) {
      const factor = law === 'state_religion' ? 1.25
        : law === 'tolerated_minorities' ? 0.9
        : law === 'separation_church_state' ? 0.7 : 0.45;
      disc = clamp((1 - (cultureShares(p)[capCulture] || 0)) * factor, 0, 1);
    }
    els.title.textContent = `${p.name} — ${parts || 'no culture data'}` +
      (disc != null && disc > 0.01 ? ` · discrimination ${Math.round(disc * 100)}%` : '') +
      (law ? ` · ${titleCase(String(law))}` : '');
  }
}
function legendHtml(body) {
  const collapsed = document.querySelector('#mapLegend')?.classList.contains('legend-collapsed');
  return `<button type="button" class="legend-toggle" data-action="legend-toggle"
    aria-label="${collapsed ? 'Show map legend' : 'Hide map legend'}">${collapsed ? 'ⓘ Legend' : '×'}</button>
    <span class="legend-body">${body}</span>`;
}
function updateCultureLegend(provs) {
  const legend = $('#mapLegend'); if (!legend) return;
  const { x: vx, y: vy, k } = G.view;
  const x0 = -vx / k; const x1 = (MAP_W - vx) / k;
  const y0 = -vy / k; const y1 = (MAP_H - vy) / k;
  const sig = [x0, y0, x1, y1].map((v) => Math.round(v / 40)).join(',');
  if (sig === G.cultureLegendSig) return;
  G.cultureLegendSig = sig;
  const totals = new Map(); let pop = 0;
  for (const p of provs) {
    if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) continue;
    const w = p.pop || 0; pop += w;
    for (const [c, v] of Object.entries(cultureShares(p))) {
      totals.set(c, (totals.get(c) || 0) + w * v);
    }
  }
  const top = [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  legend.innerHTML = legendHtml('Culture · saturation = share · hatching = minority over 20%.<br>' +
    top.map(([c, v]) => `<span class="sw" style="background:${CULTURE_COLORS[c] || '#b8a888'}"></span>${esc(titleCase(c))} ${pop ? Math.round(v / pop * 100) : 0}%`).join(' '));
}
/* Minimap (laptop): parchment world + viewport box; click jumps camera.
   Injected from the map section so index.html stays untouched. */
function buildMinimap() {
  const wrap = $('#mapWrap'); if (!wrap || $('#minimap')) return;
  const el = document.createElement('div');
  el.id = 'minimap';
  el.innerHTML = `<svg viewBox="0 0 ${MAP_W} ${MAP_H}" aria-label="Minimap — click to jump">
    <rect x="0" y="0" width="${MAP_W}" height="${MAP_H}" class="minimap-sea"></rect>
    <path class="minimap-land" d="${MAPGEO.LAND_PATH}"></path>
    <rect id="minimapView" class="minimap-view" x="0" y="0" width="${MAP_W}" height="${MAP_H}"></rect>
  </svg>`;
  wrap.appendChild(el);
  el.addEventListener('pointerdown', (e) => {
    const r = el.getBoundingClientRect();
    const mx = (e.clientX - r.left) / r.width * MAP_W;
    const my = (e.clientY - r.top) / r.height * MAP_H;
    const k = Math.max(G.view.k, 1.6);
    animateViewTo({ k, x: MAP_W / 2 - mx * k, y: MAP_H / 2 - my * k }, null);
  });
  updateMinimap();
}
function updateMinimap() {
  const rect = $('#minimapView'); if (!rect) return;
  const { x: vx, y: vy, k } = G.view;
  rect.setAttribute('x', String(clamp(-vx / k, 0, MAP_W)));
  rect.setAttribute('y', String(clamp(-vy / k, 0, MAP_H)));
  rect.setAttribute('width', String(clamp(MAP_W / k, 8, MAP_W)));
  rect.setAttribute('height', String(clamp(MAP_H / k, 8, MAP_H)));
}
function selectProvince(id, { openPanel = true } = {}) {
  G.selectedProvince = id;
  if (isObserver() && prov(id).owner !== 'UNC' && nationExists(prov(id).owner)) {
    G.inspectedNation = prov(id).owner;
    renderTop(); renderHistoryWatch(true);
  }
  const battle = battlesList().find((b) => String(b.province) === String(id));
  G.selectedBattle = battle ? battle.id : null;
  renderMapDynamic(); renderBattleCard();
  if (openPanel) { G.activeTab = 'province'; openPanelSheet('half'); }
  G.panelDirty = true; renderPanel(true);
}
function selectArmy(id) {
  G.selectedArmy = id;
  const army = armiesList().find((a) => String(a.id) === String(id));
  if (army) {
    G.selectedProvince = army.province;
    if (isObserver() && nationExists(army.nation)) {
      G.inspectedNation = army.nation;
      renderTop(); renderHistoryWatch(true);
    }
  }
  renderMapDynamic();
  G.activeTab = 'military'; openPanelSheet('half');
  G.panelDirty = true; renderPanel(true);
}
function orderSelectedArmyTo(destId) {
  if (isObserver()) { toast(OBSERVER_MSG, true); G.moveMode = false; updateMoveHint(); return; }
  if (!G.selectedArmy) { toast('Select one of your armies first.', true); return; }
  const army = armiesList().find((a) => String(a.id) === String(G.selectedArmy));
  if (!army) { toast('That army no longer exists.', true); G.selectedArmy = null; return; }
  if (army.nation !== G.state.player) { toast('You can only move your own armies.', true); return; }
  if (String(army.province) === String(destId)) { toast('The army is already there.'); return; }
  const r = callApi(mil().orderMove, [G.state, army.id, destId],
    `${army.name || 'Army'} marching to ${prov(destId).name}.`);
  G.moveMode = false; updateMoveHint();
  if (isMobileLayout()) setSheet('peek'); // watch it march
  if (r.ok) refreshAll();
}
function updateMoveHint() { const h = $('#moveHint'); if (h) h.hidden = !G.moveMode; }
function svgPoint(evt) {
  const svg = $('#map'); const rect = svg.getBoundingClientRect();
  // viewBox 1800x900 with meet: compute letterboxed scale.
  const scale = Math.min(rect.width / MAP_W, rect.height / MAP_H);
  const ox = (rect.width - MAP_W * scale) / 2; const oy = (rect.height - MAP_H * scale) / 2;
  return { x: (evt.clientX - rect.left - ox) / scale, y: (evt.clientY - rect.top - oy) / scale };
}
function wireMap() {
  const svg = $('#map'); if (!svg || svg.dataset.wired) return;
  svg.dataset.wired = '1';
  const hitAt = (x, y) => document.elementFromPoint(x, y);
  const tapSelect = (clientX, clientY) => {
    const hit = hitAt(clientX, clientY);
    const battleEl = hit?.closest?.('[data-battle]');
    if (battleEl) {
      G.selectedBattle = battleEl.dataset.battle;
      const b = battlesList().find((x) => String(x.id) === String(G.selectedBattle));
      if (b) G.selectedProvince = b.province;
      renderMapDynamic(); renderBattleCard(); G.panelDirty = true; renderPanel(true);
      return;
    }
    const armyEl = hit?.closest?.('[data-army]');
    if (armyEl) { selectArmy(armyEl.dataset.army); return; }
    const provEl = hit?.closest?.('[data-province]');
    // Iceland/Crimea have no province of their own: their geometry is
    // merged into Copenhagen/Odessa, so a click there would open the
    // wrong province panel. Name the place and inspect its 1836 holder
    // instead (until data/geometry gives them provinces; the guard
    // lets a real Iceland/Crimea province take the click when it lands).
    if (!G.moveMode) {
      const pt = svgPoint({ clientX, clientY });
      const lon = xToLon((pt.x - G.view.x) / G.view.k);
      const lat = yToLat((pt.y - G.view.y) / G.view.k);
      const known = lon > -26 && lon < -10 && lat > 62 && lat < 68
        ? ['Iceland', 'DEN', 'a Danish dependency', /iceland|reykjavik/i]
        : lon > 31.5 && lon < 37.5 && lat > 43.8 && lat < 46.8
          ? ['Crimea', 'RUS', 'part of the Russian Empire', /crimea|sevastopol|simferopol/i] : null;
      const hitName = provEl ? (prov(provEl.dataset.province).name || '') : '';
      if (known && !known[3].test(hitName)) {
        toast(`${known[0]} — ${known[2]} in 1836; no province here yet, inspecting ${nationName(known[1])}.`);
        if (nationExists(known[1])) {
          G.inspectedNation = known[1];
          renderTop(); renderHistoryWatch(true);
          G.panelDirty = true; renderPanel(true);
        }
        return;
      }
    }
    if (provEl) {
      if (G.moveMode && G.selectedArmy) orderSelectedArmyTo(provEl.dataset.province);
      else selectProvince(provEl.dataset.province);
      return;
    }
    // Land with no province (Iceland, Crimea: drawn land, no province in
    // the data) must not be a silent dead click: name it, and inspect the
    // state that held it in 1836 (data/geometry gap, pinned by
    // tests/map-hit-test.test.js until provinces exist there).
    const land = svg.querySelector('.land-base');
    if (land?.isPointInFill) {
      const pt = svgPoint({ clientX, clientY });
      const wx = (pt.x - G.view.x) / G.view.k;
      const wy = (pt.y - G.view.y) / G.view.k;
      try {
        if (land.isPointInFill(new DOMPoint(wx, wy))) {
          toast('No province here yet — this land is on the map but outside the province system.');
        }
      } catch { /* isPointInFill unsupported: stay silent */ }
    }
  };
  const clearLongPress = () => {
    if (G.longPressTimer) { clearTimeout(G.longPressTimer); G.longPressTimer = null; }
  };
  svg.addEventListener('pointerdown', (e) => {
    if (G.viewAnim) { cancelAnimationFrame(G.viewAnim); G.viewAnim = null; }
    svg.setPointerCapture?.(e.pointerId);
    G.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (G.pointers.size === 2) {
      // Second finger: switch from pan/tap to pinch. Cancel tap + long-press.
      clearLongPress();
      const [a, b] = [...G.pointers.values()];
      G.pinch = {
        dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        view: { ...G.view },
      };
      if (G.drag) G.drag.moved = true;
      svg.classList.add('dragging');
      return;
    }
    if (G.pointers.size > 2) return;
    G.drag = { x: e.clientX, y: e.clientY, vx: G.view.x, vy: G.view.y,
      moved: false, pointerId: e.pointerId, button: e.button, longPressed: false };
    if (e.pointerType === 'touch') {
      clearLongPress();
      G.longPressTimer = setTimeout(() => {
        G.longPressTimer = null;
        if (!G.drag || G.drag.moved || G.pinch) return;
        G.drag.longPressed = true;
        navigator.vibrate?.(15);
        const hit = hitAt(e.clientX, e.clientY);
        const provEl = hit?.closest?.('[data-province]');
        const armyEl = hit?.closest?.('[data-army]');
        if (armyEl) selectArmy(armyEl.dataset.army);
        else if (provEl) { selectProvince(provEl.dataset.province); openPanelSheet('full'); }
      }, 550);
    }
  });
  svg.addEventListener('pointermove', (e) => {
    if (!G.pointers.has(e.pointerId)) return;
    G.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const rect = svg.getBoundingClientRect();
    const scale = Math.min(rect.width / MAP_W, rect.height / MAP_H) || 1;
    if (G.pinch && G.pointers.size >= 2) {
      const [a, b] = [...G.pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      // Zoom about the pinch midpoint (map point under it stays put),
      // plus pan by midpoint movement. Start from pinch-start view so
      // the gesture is stable, not compounding per move event.
      const startPt = svgPoint({ clientX: G.pinch.mid.x, clientY: G.pinch.mid.y });
      const k = clamp(G.pinch.view.k * (dist / G.pinch.dist), MIN_ZOOM, MAX_ZOOM);
      const ratio = k / G.pinch.view.k;
      G.view.k = k;
      G.view.x = startPt.x - (startPt.x - G.pinch.view.x) * ratio +
        (mid.x - G.pinch.mid.x) / scale;
      G.view.y = startPt.y - (startPt.y - G.pinch.view.y) * ratio +
        (mid.y - G.pinch.mid.y) / scale;
      applyView();
      return;
    }
    if (!G.drag || G.drag.pointerId !== e.pointerId) return;
    const dx = (e.clientX - G.drag.x) / scale; const dy = (e.clientY - G.drag.y) / scale;
    if (Math.abs(e.clientX - G.drag.x) + Math.abs(e.clientY - G.drag.y) > 6) {
      G.drag.moved = true; svg.classList.add('dragging'); clearLongPress();
    }
    if (G.drag.moved) { G.view.x = G.drag.vx + dx; G.view.y = G.drag.vy + dy; applyView(); }
  });
  const endPointer = (e, cancelled = false) => {
    const wasPinch = !!G.pinch;
    G.pointers.delete(e.pointerId);
    if (G.pointers.size < 2) G.pinch = null;
    clearLongPress();
    if (wasPinch) {
      // Lifting one pinch finger must not become a tap or a jump-pan:
      // rebase any remaining pointer as a fresh drag origin.
      const rest = [...G.pointers.entries()][0];
      G.drag = rest ? { x: rest[1].x, y: rest[1].y, vx: G.view.x, vy: G.view.y,
        moved: true, pointerId: rest[0], button: 0, longPressed: false } : null;
      if (!rest) svg.classList.remove('dragging');
      return;
    }
    const drag = G.drag;
    if (!drag || drag.pointerId !== e.pointerId) return;
    G.drag = null; svg.classList.remove('dragging');
    if (cancelled || drag.moved || drag.longPressed || drag.button !== 0) return;
    // Double-tap (touch) zooms in; single tap selects. Delaying every tap
    // 280ms to disambiguate would feel broken, so select immediately and
    // zoom additionally if a second tap lands nearby fast.
    const now = performance.now();
    const last = G.lastTap;
    G.lastTap = { t: now, x: e.clientX, y: e.clientY };
    if (e.pointerType === 'touch' && last && now - last.t < 320 &&
        Math.hypot(e.clientX - last.x, e.clientY - last.y) < 44) {
      const pt = svgPoint(e);
      zoomBy(1.6, pt.x, pt.y);
      G.lastTap = null;
      return;
    }
    tapSelect(e.clientX, e.clientY);
  };
  svg.addEventListener('pointerup', (e) => endPointer(e));
  svg.addEventListener('pointercancel', (e) => endPointer(e, true));
  svg.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const hit = hitAt(e.clientX, e.clientY) || e.target;
    const provEl = hit.closest?.('[data-province]');
    if (provEl && G.selectedArmy) orderSelectedArmyTo(provEl.dataset.province);
    else if (provEl) selectProvince(provEl.dataset.province);
  });
  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    const pt = svgPoint(e);
    // Trackpads send small deltas, mice large: scale smoothly, cursor fixed.
    const factor = Math.exp(clamp(-e.deltaY, -120, 120) * 0.0016);
    zoomBy(factor, pt.x, pt.y);
  }, { passive: false });
  svg.addEventListener('dblclick', (e) => {
    if (e.pointerType === 'touch') return; // handled as double-tap above
    const hit = hitAt(e.clientX, e.clientY) || e.target;
    const provEl = hit.closest?.('[data-province]');
    if (provEl) centerOnProvince(provEl.dataset.province, clamp(G.view.k * 1.7, 1, MAX_ZOOM));
  });
}
function renderBattleCard() {
  const card = $('#battleCard'); if (!card) return;
  const b = battlesList().find((x) => String(x.id) === String(G.selectedBattle));
  if (!b) { card.hidden = true; if (card.innerHTML) card.innerHTML = ''; return; }
  const p = prov(b.province);
  const side = (ids) => (ids || []).map((id) => armiesList().find((a) => String(a.id) === String(id)))
    .filter(Boolean);
  const att = side(b.attackerArmies); const def = side(b.defenderArmies);
  const brig = (list) => list.reduce((s, a) => s + (a.brigades?.length || 0), 0);
  const names = (list) => [...new Set(list.map((a) => nationName(a.nation)))].join(', ') || '—';
  card.hidden = false;
  const html = `<h3>⚔ Battle of ${esc(p.name)}</h3>
    <div><b>Attacker</b> (moved into ${esc(p.name)}): ${esc(names(att))} — ${brig(att)} brigades, org ${fmt(b.attOrg)}, casualties ${fmt(b.attCasualties)}</div>
    <div><b>Defender</b> (holding ${esc(p.name)}): ${esc(names(def))} — ${brig(def)} brigades, org ${fmt(b.defOrg)}, casualties ${fmt(b.defCasualties)}</div>
    <div class="muted">Victoria 2 rules: stacks fight in the province; the side holding it defends (terrain, forts, entrenchment), the side that marched in attacks.</div>
    ${(b.modifiers || []).length ? `<div class="muted">Modifiers: ${b.modifiers.map(esc).join(' · ')}</div>` : ''}
    ${battleFlavorHtml(b, p)}
    <div class="btn-row">
      <button type="button" class="btn btn-small btn-gold" data-action="battle-report" data-battle="${esc(b.id)}">Battle report</button>
      <button type="button" class="btn btn-small" data-action="close-battle">Close</button></div>`;
  if (card.innerHTML !== html) card.innerHTML = html;
}



function explainModifier(m) {
  const t = String(m).toLowerCase();
  if (t.includes('river')) return 'Attackers crossing a river fight at a penalty until they force the far bank.';
  if (t.includes('fort')) return 'Fortifications multiply the defender: siege guns or numbers are needed.';
  if (t.includes('pass') || t.includes('mountain')) return 'Narrow frontage in the passes: only a few brigades can fight at once, so quality beats quantity.';
  if (t.includes('dice')) return 'The daily dice: fortune favours neither side for long.';
  if (t.includes('general')) return 'The commanding general shifts every daily roll by his attack/defence trait; a leaderless side fights at -1. Promote generals from the officer corps in Military > Generals & admirals.';
  if (t.includes('terrain') || t.includes('forest') || t.includes('hill') || t.includes('marsh')) return 'Terrain favours the defender who chose the ground.';
  if (t.includes('tech')) return 'Better weapons and doctrine tell in every exchange.';
  if (t.includes('entrench')) return 'Entrenched defenders are hard to shift without artillery.';
  if (t.includes('home') || t.includes('defen')) return 'Defending home soil stiffens resistance.';
  return '';
}
function battleReportHtml(b) {
  const p = prov(b.province);
  const side = (ids) => (ids || []).map((id) => armiesList().find((a) => String(a.id) === String(id))).filter(Boolean);
  const att = side(b.attackerArmies); const def = side(b.defenderArmies);
  const sideHtml = (label, list, org, casualties) => {
    const byType = {};
    for (const a of list) for (const br of a.brigades || []) byType[br.type] = (byType[br.type] || 0) + 1;
    const generals = list.map((a) => a.general ? commanderDetailOf(a.general) : null).filter(Boolean);
    return `<div class="play-side"><h4>${label}</h4>
      <div>${[...new Set(list.map((a) => nationName(a.nation)))].join(', ') || '—'}</div>
      <div class="muted">${Object.entries(byType).map(([t, c]) =>
        `${c}× ${esc(getOf(data().UNIT_TYPES, t)?.name || titleCase(t))}${/artillery|gun/.test(t) ? ' (back row)' : ''}`).join(' · ') || 'no brigades'}</div>
      <div class="muted">General${generals.length > 1 ? 's' : ''}: ${generals.length ? generals.map((g) => `${esc(g.name)} (${esc(genTraitText(g))})`).join(', ') : 'none — -1 to every battle roll'}</div>
      ${barRow('Organisation', clamp(org || 0, 0, 100), fmt(org), (org || 0) < 35 ? 'bad' : 'good')}
      <div class="muted">Casualties so far: ${fmt(casualties)} men</div></div>`;
  };
  let width = null;
  if (typeof mil().frontWidth === 'function') {
    try { width = mil().frontWidth(G.state, provinceState(b.province),
      [...new Set(att.map((a) => a.nation))], [...new Set(def.map((a) => a.nation))]); } catch { width = null; }
  }
  const geo = [p.terrain ? titleCase(p.terrain) : '', p.fort ? `fort ${p.fort}` : '',
    p.pass ? `pass: ${p.pass}` : '', p.river ? `river: ${p.river}` : ''].filter(Boolean).join(' · ');
  return `<div class="card selected-card"><h4>⚔ Battle report — ${esc(p.name)}</h4>
    ${geo ? `<div class="muted">${esc(geo)}${isNum(width) ? ` · combat width ${fmt(width)} brigades in the front line, the rest wait in reserve` : ''}</div>` : ''}
    ${battleFlavorHtml(b, p)}
    <div class="play-sides">
      ${sideHtml(`Attacker — moved into ${p.name}`, att, b.attOrg, b.attCasualties)}
      ${sideHtml(`Defender — holding ${p.name}`, def, b.defOrg, b.defCasualties)}
    </div>
    ${(b.modifiers || []).length ? `<div class="panel-section"><h3>Why it is going this way</h3>
      <ul class="modifier-list">${b.modifiers.map((m) => `<li><b>${esc(m)}</b>${explainModifier(m) ? ` — ${esc(explainModifier(m))}` : ''}</li>`).join('')}</ul></div>`
      : '<div class="muted">No modifiers recorded yet — the first daily rolls will explain themselves here.</div>'}
  </div>`;
}

/* ---------------- outliner (spec §12) ---------------- */
function renderOutliner(force = false) {
  const el = $('#outliner'); if (!el) return;
  if (!G.state) { el.hidden = true; return; }
  const now = performance.now();
  if (!force && now - G.lastOutlinerRender < 900) return;
  G.lastOutlinerRender = now;
  const focus = focusNation();
  const armies = armiesList().filter((a) => a.nation === focus);
  const fleets = fleetsList().filter((f) => f.nation === focus);
  const battles = battlesList();
  const warnings = supplyWarnings(focus);
  const plays = playsList();
  const sig = [focus, G.outlinerCollapsed, armies.map((a) => `${a.id}:${a.province}:${a.brigades?.length}:${a.inBattle ? 1 : 0}`).join(','),
    fleets.map((f) => `${f.id}:${f.province}:${f.blockading || ''}`).join(','),
    battles.map((b) => b.id).join(','), warnings.map((w) => w.text).join('|'),
    plays.map((pl) => pl.id).join(',')].join('#');
  if (!force && sig === G.outlinerSig) { el.hidden = false; return; }
  G.outlinerSig = sig;
  el.hidden = false;
  const collapsed = G.outlinerCollapsed;
  el.classList.toggle('collapsed', collapsed);
  el.innerHTML = `
    <div class="hw-head"><b>☰ Outliner</b><span class="muted">${esc(nationName(focus))}</span>
      <button type="button" class="btn btn-small" data-action="outliner-toggle"
        aria-expanded="${!collapsed}" title="${collapsed ? 'Expand' : 'Collapse'}">${collapsed ? '▸' : '▾'}</button></div>
    ${collapsed ? '' : outlinerSectionsHtml(focus, armies, fleets, battles, warnings, plays)}`;
}
/* Shared by the desktop floating outliner and the mobile sheet tab
   (on phones the floating card is hidden; this lives in Panels instead). */
function outlinerSectionsHtml(focus, armies, fleets, battles, warnings, plays) {
  const armyRow = (a) => {
    const org = (a.brigades || []).length
      ? a.brigades.reduce((sum, b) => sum + (isNum(b.org) ? b.org : 100), 0) / a.brigades.length : 100;
    return `<button type="button" class="outliner-row" data-action="outliner-army" data-army="${esc(a.id)}">
      <span>${a.inBattle ? '⚔' : '♟'} ${esc(a.name || 'Army')}</span>
      <span class="muted">${esc(prov(a.province).name)} · ${fmt((a.brigades || []).reduce((sum, b) => sum + (b.strength || 0), 0) / 1000)}k men · ${a.brigades?.length || 0} brig · org ${fmt(org)}${a.move ? ' · marching' : ''}</span></button>`;
  };
  return `
    ${warnings.length ? `<div class="outliner-section warnings"><b>Warnings (${warnings.length})</b>
      ${warnings.slice(0, 6).map((w) => `<button type="button" class="outliner-row warn" data-action="outliner-province"
        data-province="${esc(w.province)}"><span>${esc(w.text)}</span></button>`).join('')}</div>` : ''}
    ${plays.length ? `<div class="outliner-section"><b>Diplomatic plays (${plays.length})</b>
      ${plays.map((play) => { const sd = playSides(play); const e = playEscalation(play);
        return `<button type="button" class="outliner-row" data-action="open-diplomacy">
          <span>🎭 ${esc(nationName(sd.initiator))} vs ${esc(nationName(sd.target))}</span>
          <span class="muted">${e != null ? 'escalation ' + fmt(e) + '%' : ''}</span></button>`; }).join('')}</div>` : ''}
    <div class="outliner-section"><b>Armies (${armies.length})</b>
      ${armies.length ? armies.slice(0, 12).map(armyRow).join('') +
        (armies.length > 12 ? `<div class="muted">…and ${armies.length - 12} more in the Military panel</div>` : '')
        : '<div class="muted">No armies.</div>'}</div>
    <div class="outliner-section"><b>Fleets (${fleets.length})</b>
      ${fleets.length ? fleets.map((f) => `<button type="button" class="outliner-row" data-action="outliner-province"
        data-province="${esc(f.province)}"><span>⚓ Fleet at ${esc(prov(f.province).name)}</span>
        <span class="muted">${fmt(f.ships)} ships${f.blockading ? ' · blockading ' + esc(prov(f.blockading).name) : ''}</span></button>`).join('')
        : '<div class="muted">No fleets.</div>'}</div>
    <div class="outliner-section"><b>Battles (${battles.length})</b>
      ${battles.length ? battles.map((b) => `<button type="button" class="outliner-row" data-action="outliner-battle"
        data-battle="${esc(b.id)}"><span>⚔ ${esc(prov(b.province).name)}</span>
        <span class="muted">casualties ${fmt((b.attCasualties || 0) + (b.defCasualties || 0))}</span></button>`).join('')
        : '<div class="muted">No battles.</div>'}</div>`;
}
function outlinerPanel() {
  const focus = focusNation();
  return panelShell('Outliner', esc(nationName(focus)),
    outlinerSectionsHtml(focus,
      armiesList().filter((a) => a.nation === focus),
      fleetsList().filter((f) => f.nation === focus),
      battlesList(), supplyWarnings(focus), playsList()) +
    '<p class="muted">Tap an army, fleet, battle or warning to jump to it on the map.</p>');
}

/* ---------------- panels: shared bits ---------------- */
function barRow(label, valuePct, display, cls = '') {
  return `<div class="bar-row"><span>${esc(label)}</span>
    <span class="bar-track"><span class="bar-fill ${cls}" style="display:block;width:${clamp(valuePct, 0, 100).toFixed(1)}%"></span></span>
    <span>${esc(display)}</span></div>`;
}
function panelShell(title, sub, body) {
  const hint = panelHintHtml(G.activeTab || G.tab);
  return `${inspectBar()}<h2 class="panel-title">${esc(title)}</h2>${sub ? `<div class="panel-sub">${sub}</div>` : ''}${hint}${body}`;
}
function renderPanel(force = false) {
  const content = $('#panelContent'); if (!content || !G.state) return;
  if (!force && !G.panelDirty) return;
  const active = document.activeElement;
  if (!force && active && content.contains(active) &&
      ['INPUT', 'SELECT', 'TEXTAREA'].includes(active.tagName)) return; // don't yank focus
  $$('#panelTabs [data-tab]').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === G.activeTab);
    b.setAttribute('aria-selected', String(b.dataset.tab === G.activeTab));
    if (b.dataset.tab === 'politics' && !isObserver()) {
      let avail = 0;
      try { avail = (ev().availableDecisions(G.state, G.state.player) || []).filter((d) => d.ok).length; } catch {}
      b.innerHTML = `Politics${avail ? ` <span class="tab-badge" data-tip="${avail} decision(s) available now">${avail}</span>` : ''}`;
    }
  });
  const renderers = {
    province: provincePanel, outliner: outlinerPanel, economy: economyPanel, construction: constructionPanel,
    politics: politicsPanel, technology: technologyPanel, military: militaryPanel,
    diplomacy: diplomacyPanel, ledger: ledgerPanel, log: logPanel,
  };
  const scrollTop = content.scrollTop;
  try { content.innerHTML = (renderers[G.activeTab] || provincePanel)(); }
  catch (e) { content.innerHTML = `<p class="empty-note">Panel error: ${esc(e.message)}</p>`; }
  content.scrollTop = G.restorePanelScroll != null ? G.restorePanelScroll : scrollTop;
  G.restorePanelScroll = null;
  G.panelDirty = false;
  G.lastPanelRender = performance.now();
}

/* ---------------- building IO flow cards (round 5) ----------------
   Ian: "show inputs and outputs of buildings in province view easily and
   cost of each input and output". Numbers come from sim.buildingEconomics
   (preview) or b._econ (last settlement actuals) - same compute, so
   revenue - inputs - wages = profit reconciles (tests/building-io). */
const GOOD_GLYPHS = {
  grain: '🌾', food: '🍞', timber: '🪵', coal: '⬛', iron: '⛏', cotton: '☁',
  sulphur: '🟨', oil: '🛢', steel: '🏗', tools: '🔧', fabric: '🧵', paper: '📄',
  glass: '🪟', clothes: '👕', furniture: '🪑', wine: '🍷', tea_coffee: '☕',
  luxury_clothes: '👗', luxury_furniture: '🛋', arms: '🔫', artillery: '💣',
  ships: '🚢', opium: '🌺', rubber: '⚫', nitrate: '🧂', meat: '🥩', fish: '🐟',
  sugar: '🍬', tobacco: '🍂', liquor: '🥃', wool: '🐑', silk: '🧶', dyes: '🎨',
  leather: '👞', copper: '🟠', precious_metals: '🥇', spices: '🌶',
  chemicals: '⚗', cement: '🧱', explosives: '🧨', ammunition: '🎯',
  canned_food: '🥫', bicycles: '🚲', electrical_goods: '💡', automobiles: '🚗',
};
const goodName = (gid) => getOf(data().GOODS, gid)?.name || titleCase(gid);
const fmtQty = (v) => fmt(v, Math.abs(v) < 0.1 ? 3 : Math.abs(v) < 10 ? 2 : 1);
const fmtMoney = (v) => `£${fmt(v, Math.abs(v) < 10 ? 2 : 1)}k`;
const fmtMoneySigned = (v) => `${v < 0 ? '−' : '+'}${fmtMoney(Math.abs(v))}`;
// Economics for display: last settlement actuals when present, else estimate.
function displayEcon(provId, bid, b) {
  if (b?._econ && b._econ.pm === b.pm && b._econ.level === b.level) {
    return { ...b._econ, estimated: false };
  }
  return sim().buildingEconomics?.(G.state, provId, bid) || null;
}
function ioLineHtml(l, kind) {
  const flag = kind === 'in' && l.shortage
    ? ` <span class="io-shortage" data-tip="Shortage: local price is ${fmt((l.priceRatio - 1) * 100)}% above base price. Imports, a trade route or more supply would cheapen this input.">⚠ +${fmt((l.priceRatio - 1) * 100)}%</span>` : '';
  return `<div class="io-line${l.shortage && kind === 'in' ? ' io-line-shortage' : ''}">
    <span class="io-good"><span class="io-glyph" aria-hidden="true">${GOOD_GLYPHS[l.good] || '•'}</span>${esc(goodName(l.good))}${flag}</span>
    <span class="io-nums">${fmtQty(l.qty)}/wk × ${fmtMoney(l.price)} = <b>${fmtMoney(l.total)}</b></span></div>`;
}
function ioFlowHtml(econ, opts = {}) {
  if (!econ) return '<p class="empty-note">Economics unavailable.</p>';
  const margin = econ.margin == null ? '—' : `${fmt(econ.margin * 100)}%`;
  const outLines = econ.outputs.map((l) => ioLineHtml(l, 'out')).join('')
    + (econ.serviceRevenue > 0
      ? `<div class="io-line"><span class="io-good">${esc(econ.serviceLabel || 'Service revenue')}</span>
         <span class="io-nums"><b>${fmtMoney(econ.serviceRevenue)}</b></span></div>` : '')
    || '<div class="io-line muted">No goods sold — state service, funded from the budget.</div>';
  return `<div class="io-flow">
    <div class="io-col io-in"><h5>Inputs <span>−${fmtMoney(econ.inputCost)}/wk</span></h5>
      ${econ.inputs.map((l) => ioLineHtml(l, 'in')).join('') || '<div class="io-line muted">None</div>'}
      <div class="io-line io-wages"><span class="io-good">Wages (${fmt(econ.employedJobs)}k of ${fmt(econ.jobs)}k jobs)</span>
        <span class="io-nums"><b>${fmtMoney(econ.wages)}</b></span></div>
    </div>
    <div class="io-arrow" aria-hidden="true">→</div>
    <div class="io-col io-out"><h5>Outputs <span>+${fmtMoney(econ.revenue)}/wk</span></h5>${outLines}</div>
  </div>
  <div class="io-foot">Revenue ${fmtMoney(econ.revenue)} − inputs ${fmtMoney(econ.inputCost)}
    − wages ${fmtMoney(econ.wages)} = <b class="${econ.profit < 0 ? 'neg' : 'pos'}">profit ${fmtMoneySigned(econ.profit)}/wk</b>
    · margin ${margin}${opts.ownershipHtml || ''}</div>`;
}
function ownershipHtml(prov, econ) {
  const own = sim().ownershipShares?.(G.state, nationState(prov.owner));
  if (!own) return '';
  const dist = Math.max(0, econ.profit);
  const part = (label, share) => `${label} ${fmt(share * 100)}%${dist > 0 ? ` (${fmtMoney(dist * share)})` : ''}`;
  return `<br>Owners: ${part('state', own.state)} · ${part('capitalists', own.capitalist)}`
    + ` · ${part('aristocrats', own.aristocrat)}${own.coop ? ` · ${part('co-ops', own.coop)}` : ''}`;
}

/* ---------------- province panel ---------------- */
function provincePanel() {
  const id = G.selectedProvince;
  if (!id) return panelShell('Province', '', '<p class="empty-note">Click a province on the map.</p>');
  if (G.buildingDetail && G.buildingDetail.province === id) {
    return inspectBar() + buildingDetailHtml(id, G.buildingDetail.building);
  }
  const p = prov(id);
  const player = focusNation();
  const mine = p.owner === player;
  const romanian = isRomanianProvince(p);
  const cultures = Object.entries(cultureShares(p)).sort((a, b) => b[1] - a[1]);
  const profs = Object.entries(p.professions || {}).filter(([, v]) => isNum(v) && v > 0)
    .sort((a, b) => b[1] - a[1]);
  const profTotal = profs.reduce((s, [, v]) => s + v, 0) || 1;
  const resources = Object.entries(p.resources || {}).filter(([, v]) => isNum(v) && v > 0);
  const buildings = Object.entries(p.buildings || {});
  const armiesHere = armiesList().filter((a) => String(a.province) === String(id));
  const battle = battlesList().find((b) => String(b.province) === String(id));
  const neighbors = (() => {
    if (typeof data().neighborsOf === 'function') {
      try { const n = data().neighborsOf(id); if (Array.isArray(n)) return n; } catch { /* ignore */ }
    }
    return [];
  })();
  const geoBits = [
    p.terrain ? `Terrain: <b>${esc(titleCase(p.terrain))}</b>` : '',
    p.fort ? `Fort level <b>${esc(p.fort)}</b>` : '',
    p.port ? 'Port ⚓' : (p.coastal ? 'Coastal' : ''),
    p.pass ? `Carpathian pass: <b>${esc(p.pass)}</b> — narrow front, strong defence` : '',
    (p.passes || []).length ? `Passes: <b>${p.passes.map(esc).join(', ')}</b>` : '',
    p.river ? `River: <b>${esc(p.river)}</b> — crossing attackers suffer` : '',
    (p.rivers || []).length ? `Rivers: <b>${p.rivers.map(esc).join(', ')}</b>` : '',
  ].filter(Boolean).join(' · ');

  const buildingCards = buildings.map(([bid, b]) => {
    const def = getOf(data().BUILDINGS, bid) || {};
    const pms = Array.isArray(def.pms) ? def.pms : [];
    const econ = displayEcon(id, bid, b);
    const under = (nationState(p.owner).constructionQueue || [])
      .filter((q) => q.province === id && q.building === bid);
    const preview = G.pmPreview && G.pmPreview.province === id
      && G.pmPreview.building === bid && G.pmPreview.pmId !== b.pm
      ? sim().buildingEconomics?.(G.state, id, bid, { pmId: G.pmPreview.pmId }) : null;
    const techs = nationState(p.owner).techs || [];
    const pmSelect = mine && !isObserver() && pms.length > 1
      ? `<div class="io-pm"><span>Method</span>${pickerHtml({
          key: `pm-preview:${id}:${bid}`, bind: 'pm-preview',
          attrs: { province: id, building: bid },
          label: `Production method for ${def.name || bid}`,
          value: preview ? G.pmPreview.pmId : b.pm,
          options: pms.map((pm) => {
            const locked = pm.tech && !techs.includes(pm.tech);
            const isCurrent = String(pm.id) === String(b.pm);
            let pe = null;
            try { pe = sim().buildingEconomics?.(G.state, id, bid, { pmId: pm.id }); } catch { pe = null; }
            const dProfit = pe && econ ? pe.profit - econ.profit : null;
            const ioNames = (obj) => Object.keys(obj || {}).map(goodName).join(', ') || 'none';
            return {
              value: pm.id, label: pm.name || pm.id, iconHtml: '⚙',
              detail: isCurrent ? 'current method'
                : dProfit !== null ? `profit ${fmtMoneySigned(dProfit)}/wk vs current` : '',
              stats: pe ? [
                { k: 'inputs', v: `${fmtMoney(pe.inputCost)}/wk` },
                { k: 'revenue', v: `${fmtMoney(pe.revenue)}/wk` },
                { k: 'profit', v: `${fmtMoneySigned(pe.profit)}/wk`, tone: pe.profit < 0 ? 'neg' : 'pos' },
                { k: 'jobs', v: `${fmt(pe.jobs)}k` },
              ] : [],
              note: `In: ${ioNames(pm.inputs)} → Out: ${ioNames(pm.outputs)}`,
              disabled: !!locked,
              disabledReason: locked
                ? `Requires ${getOf(data().TECHS, pm.tech)?.name || titleCase(pm.tech)}` : '',
            };
          }),
        })}</div>`
      : `<span class="muted">${esc(pms.find((pm) => String(pm.id) === String(b.pm))?.name || b.pm || '')}</span>`;
    const delta = (label, a, c) => `${label} ${fmtMoney(a)} → <b>${fmtMoney(c)}</b> (${fmtMoneySigned(c - a)})`;
    const previewHtml = preview ? `<div class="io-preview">
        <b>Preview: ${esc(pms.find((pm) => pm.id === G.pmPreview.pmId)?.name || G.pmPreview.pmId)}</b>
        <span class="muted">(estimate at today's local prices &amp; staffing; not applied yet)</span>
        ${ioFlowHtml(preview)}
        <div class="io-deltas">${delta('Inputs', econ.inputCost, preview.inputCost)} ·
          ${delta('Revenue', econ.revenue, preview.revenue)} ·
          ${delta('Profit', econ.profit, preview.profit)}/wk</div>
        <div class="btn-row">
          <button type="button" class="btn btn-small btn-gold" data-action="pm-apply"
            data-province="${esc(id)}" data-building="${esc(bid)}" data-pm="${esc(G.pmPreview.pmId)}">Apply method</button>
          <button type="button" class="btn btn-small" data-action="pm-cancel">Cancel</button>
        </div></div>` : '';
    return `<div class="card io-card" data-io-card="${esc(bid)}">
      <div class="io-head"><button type="button" class="io-name-btn" data-action="open-building-detail"
          data-province="${esc(id)}" data-building="${esc(bid)}"
          data-tip="Open building detail: workforce, modifiers, production methods">${icon('build', 12)} <b>${esc(def.name || titleCase(bid))}</b> ›</button>
        <span class="level-pips" aria-label="level ${fmt(b.level)}">${'●'.repeat(Math.min(8, b.level || 0))}${'○'.repeat(Math.max(0, Math.min(8, 8 - (b.level || 0))))}</span>
        <span class="muted">Lv ${fmt(b.level)} · ${fmt(econ?.employedJobs)}k/${fmt(econ?.jobs)}k jobs (${fmt(pct(b.employment))}% staffed)${under.length ? ` · +1 building (${under[0].private ? esc(under[0].investor || 'private') : 'government'})` : ''}</span>
        <span class="io-profit ${econ && econ.profit < 0 ? 'neg' : 'pos'}">${econ ? `${fmtMoneySigned(econ.profit)}/wk` : ''}</span>
      </div>
      <div class="io-sub muted">${econ?.estimated ? 'Estimate at local market prices' : 'Last week, local market prices'} · per week</div>
      ${ioFlowHtml(econ, { ownershipHtml: econ ? ownershipHtml(p, econ) : '' })}
      ${pmSelect}${previewHtml}
    </div>`;
  }).join('');

  const buildMenu = mine ? `<div class="panel-section"><h3>Build here</h3>
    <div class="btn-row">${entriesOf(data().BUILDINGS).map(([bid, def]) => {
      const locked = def.tech && !(nationState(player).techs || []).includes(def.tech);
      return `<button type="button" class="btn btn-small" data-action="build" data-province="${esc(id)}"
        data-building="${esc(bid)}" ${locked ? `disabled title="Requires ${esc(getOf(data().TECHS, def.tech)?.name || def.tech)}"` : obsAttr()}>
        ${esc(def.name || titleCase(bid))}${isNum(def.constructionCost) ? ` · £${fmt(def.constructionCost)}k` : ''}${locked ? ' 🔒' : ''}</button>`;
    }).join('')}</div></div>` : '';

  const recruitMenu = mine ? `<div class="panel-section"><h3>Recruit brigade</h3>
    <div class="btn-row">${entriesOf(data().UNIT_TYPES).map(([uid, def]) => {
      const locked = def.tech && !(nationState(player).techs || []).includes(def.tech);
      return `<button type="button" class="btn btn-small" data-action="recruit" data-province="${esc(id)}"
        data-unit="${esc(uid)}" ${locked ? 'disabled title="Technology required"' : obsAttr()}>
        ${esc(def.name || titleCase(uid))}${isNum(def.cost) ? ` · £${fmt(def.cost)}k` : ''}${locked ? ' 🔒' : ''}</button>`;
    }).join('')}</div>
    ${p.port || p.coastal ? `<div class="btn-row"><button type="button" class="btn btn-small" data-action="recruit-fleet" data-province="${esc(id)}"${obsAttr()}>⚓ Recruit fleet here</button></div>` : ''}
    </div>` : '';

  const unc = isUncolonized(p);
  const col = unc ? colonizationInfo(p) : null;
  const megaproject = (id === 'suez' || id === 'panama') && typeof sim().startMegaproject === 'function'
    ? id : null;
  const megaprojectCard = megaproject && !suezInfo().open ? `<div class="card selected-card">
    <h4>⛏ ${megaproject === 'suez' ? 'Suez' : 'Panama'} Canal megaproject</h4>
    <div class="muted">${suezInfo().building && megaproject === 'suez'
      ? `Under construction${isNum(suezInfo().progress) ? ' — ' + fmt(suezInfo().progress * 100) + '%' : ''}.`
      : 'Digging a canal here would tax the trade of empires. You must hold this province (or Cairo/Alexandria for Suez) and fund years of construction.'}</div>
    ${!(suezInfo().building && megaproject === 'suez') ? `<div class="btn-row">
      <button type="button" class="btn btn-gold" data-action="start-megaproject" data-project="${megaproject}"${obsAttr()}>
        Begin the ${megaproject === 'suez' ? 'Suez' : 'Panama'} Canal</button></div>` : ''}
  </div>` : '';
  const canColonizeApi = typeof sim().queueColonization === 'function';
  const colonizationCard = unc ? `<div class="card selected-card"><h4>🏳 Uncolonized land</h4>
    <div class="muted">No state rules here — ${fmt(p.pop)}k native pops${cultures.length
      ? ` (${cultures.slice(0, 3).map(([k, v]) => `${esc(titleCase(k))} ${fmt(pct(v))}%`).join(', ')})` : ''}
    govern themselves. Colonization means settlers, a garrison and a flag;
    expect ${col.resistance != null ? `native resistance around <b>${fmt(col.resistance)}</b>` : 'native resistance'}
    ${col.cost != null ? ` and a cost near <b>£${fmt(col.cost)}k</b>` : ''}.</div>
    ${col.entry ? `<div class="progress"><div style="width:${fmt((col.progress || 0) * 100)}%"></div></div>
      <div class="muted">Colonization by ${esc(col.by ? nationName(col.by) : 'a rival power')} — ${fmt((col.progress || 0) * 100)}% complete.</div>` : ''}
    <div class="btn-row"><button type="button" class="btn btn-gold" data-action="colonize" data-province="${esc(id)}"
      ${!canColonizeApi ? 'disabled title="Colonization system not available yet"' : obsAttr()}>
      Colonize ${esc(p.name)}${col.cost != null ? ` (£${fmt(col.cost)}k)` : ''}</button></div>
    ${isObserver() ? `<div class="muted">${OBSERVER_MSG}.</div>` : ''}
  </div>` : '';

  const buildingsSection = `<div class="panel-section buildings-section"><h3>${icon('build')} Buildings in ${esc(p.name)} (${buildings.length})</h3>
      ${buildings.length ? buildingCards
        : '<p class="empty-note">No buildings yet. Farmers work the land as they always have — build below, or wait for private investors.</p>'}
    </div>`;
  return panelShell(p.name,
    `${unc ? 'Uncolonized' : esc(nationName(p.owner))}${p.controller !== p.owner && !unc ? ` · occupied by ${esc(nationName(p.controller))}` : ''}${p.state ? ` · state of ${esc(p.state)}` : ''}`,
    `
    ${colonizationCard}
    ${megaprojectCard}
    ${battle ? `<div class="card selected-card"><h4>⚔ Battle in progress</h4>
      <div class="muted">Attacker casualties ${fmt(battle.attCasualties)} · defender ${fmt(battle.defCasualties)}
      ${(battle.modifiers || []).length ? `<br>Modifiers: ${battle.modifiers.map(esc).join(' · ')}` : ''}</div>
      ${battleFlavorHtml(battle, p)}</div>` : ''}
    ${buildingsSection}
    ${p.history ? `<div class="history-note"><span class="hist-head">${romanian ? '📜 History & geography' : '📜 Note'}</span>${esc(p.history)}</div>` : ''}
    ${(() => { const extra = flavorStr('PROVINCE_FLAVOR_EXTRA', id);
      return extra && !(p.history && p.history.includes(extra.slice(0, 60)))
        ? `<div class="history-note flavor-note"><span class="hist-head">🗞 From the archives</span>${esc(extra)}</div>` : ''; })()}
    ${geoBits ? `<p class="muted">${geoBits}</p>` : ''}
    <dl class="kv">
      <dt>Population</dt><dd>${fmt(p.pop)}k</dd>
      <dt>Standard of living</dt><dd>${fmt(p.sol, 1)}</dd>
      <dt>Radicals / loyalists</dt><dd>${fmt(pct(p.radicals))}% / ${fmt(pct(p.loyalists))}%</dd>
      <dt>Literacy</dt><dd>${fmt(pct(p.literacy))}%</dd>
      <dt>Religion</dt><dd>${esc(titleCase(p.religion || '—'))}</dd>
      ${isNum(p.occupation) && p.occupation > 0 ? `<dt>Occupation</dt><dd>${fmt(pct(p.occupation))}%</dd>` : ''}
    </dl>
    ${(() => {
      // State layer: aggregates for the named state this province belongs
      // to (owner's slice when the state is split), plus incorporation.
      if (!p.state || typeof sim().stateStats !== 'function' || !G.state) return '';
      let st = null;
      try { st = sim().stateStats(G.state, p.state, p.owner); } catch { st = null; }
      if (!st) return '';
      const incorp = isNum(p.incorporation) ? p.incorporation : 1;
      return `<div class="panel-section"><h3>State of ${esc(p.state)}</h3>
        <dl class="kv">
          <dt>Provinces / population</dt><dd>${fmt(st.provinceCount)} · ${fmt(st.pop)}k</dd>
          <dt>GDP (annualized)</dt><dd>£${fmt(st.gdp)}k</dd>
          <dt>Industry / employment</dt><dd>${fmt(st.industry, 1)} · ${fmt(pct(st.employment))}%</dd>
          <dt>SoL / radicals / literacy</dt><dd>${fmt(st.sol, 1)} · ${fmt(pct(st.radicals))}% · ${fmt(pct(st.literacy))}%</dd>
          <dt>Incorporation (state / here)</dt><dd>${fmt(pct(st.incorporation))}% / ${fmt(pct(incorp))}%${incorp < 0.7 ? ' — thin administration: market access and taxes suffer' : ''}</dd>
          ${isNum(p.marketAccess) ? `<dt>Market access here</dt><dd>${fmt(pct(p.marketAccess))}%</dd>` : ''}
        </dl></div>`;
    })()}
    ${profs.length ? `<div class="panel-section"><h3>Professions</h3>
      <div class="stacked">${profs.map(([k, v]) =>
        `<div style="width:${(100 * v / profTotal).toFixed(1)}%;background:${PROFESSION_COLORS[k] || '#b8a888'}" title="${esc(titleCase(k))} ${fmt(v)}k"></div>`).join('')}</div>
      <div class="legend-list">${profs.map(([k, v]) =>
        `<span><span class="sw" style="display:inline-block;width:.7em;height:.7em;background:${PROFESSION_COLORS[k] || '#b8a888'}"></span> ${esc(titleCase(k))} ${fmt(v)}k</span>`).join('')}</div></div>` : ''}
    ${cultures.length ? `<div class="panel-section"><h3>Cultures</h3>
      ${cultures.map(([k, v]) => barRow(titleCase(k), pct(v), `${fmt(pct(v))}%`, k === 'romanian' ? 'navy' : '')).join('')}</div>` : ''}
    ${resources.length ? `<div class="panel-section"><h3>Resources (RGO potential)</h3>
      <div class="legend-list">${resources.map(([k, v]) =>
        `<span>${esc(getOf(data().GOODS, k)?.name || titleCase(k))}: <b>${fmt(v, 1)}</b></span>`).join('')}</div></div>` : ''}
    ${buildMenu}${recruitMenu}
    ${armiesHere.length ? `<div class="panel-section"><h3>Armies here</h3>
      ${armiesHere.map((a) => `<div class="card${String(G.selectedArmy) === String(a.id) ? ' selected-card' : ''}">
        <h4>${esc(a.name || 'Army')} <span class="muted">(${esc(nationName(a.nation))})</span></h4>
        <div class="muted">${a.brigades?.length || 0} brigades${a.general ? ` · ${esc(commanderName(a.general))}` : ' · no general (-1)'}${a.move ? ' · marching' : ''}</div>
        <div class="btn-row"><button type="button" class="btn btn-small" data-action="select-army" data-army="${esc(a.id)}">Select</button>
        ${a.nation === player ? `<button type="button" class="btn btn-small" data-action="move-mode" data-army="${esc(a.id)}"${obsAttr()}>Move…</button>` : ''}</div>
      </div>`).join('')}</div>` : ''}
    ${neighbors.length ? `<div class="panel-section"><h3>Neighbours</h3>
      <div class="btn-row">${neighbors.map((n) => {
        const nid = typeof n === 'string' ? n : n.id;
        return `<button type="button" class="btn btn-small" data-action="goto-province" data-province="${esc(nid)}">${esc(prov(nid).name)}</button>`;
      }).join('')}</div></div>` : ''}
    `);
}


function worldSystemsSection(player, { detailed = false } = {}) {
  const slavery = slaveryInfo(player);
  const mig = migrationInfo(player);
  const suez = suezInfo();
  const slaveryLine = slavery.hasLawData || slavery.slaves > 0
    ? `<dt>Slavery law</dt><dd>${esc(slavery.lawName || '—')}${slavery.abolished ? ' ✓' : ''}</dd>
       <dt>Enslaved pops</dt><dd>${fmt(slavery.slaves)}k (${fmt(slavery.slaveShare * 100, 1)}% of population)</dd>`
    : '';
  const migLines = mig.hasData || mig.net != null
    ? `${mig.immigrants != null ? `<dt>Immigrants</dt><dd>${fmt(mig.immigrants)}k</dd>` : ''}
       ${mig.emigrants != null ? `<dt>Emigrants</dt><dd>${fmt(mig.emigrants)}k</dd>` : ''}
       <dt>Net migration</dt><dd class="${(mig.net || 0) < 0 ? 'neg' : 'pos'}">${mig.net != null ? fmtSigned(mig.net) + 'k' : '—'}</dd>`
    : '<dt>Net migration</dt><dd>no movement recorded yet</dd>';
  return `<div class="panel-section"><h3>Slavery, migration &amp; Suez</h3>
    <dl class="kv">
      ${slaveryLine}
      ${migLines}
      <dt>Suez Canal</dt><dd>${suez.open ? `open${suez.owner ? ' · held by ' + esc(nationName(suez.owner)) : ''}`
        : suez.building ? `under construction${isNum(suez.progress) ? ' · ' + fmt(suez.progress * 100) + '%' : ''}${suez.owner ? ' by ' + esc(nationName(suez.owner)) : ''}`
        : 'not yet dug'}</dd>
    </dl>
    ${mig.topDestinations.length ? `<div class="muted">Top migration destinations: ${
      mig.topDestinations.map((t) => `${esc(nationName(t.id))}${isNum(t.amount) ? ` (${fmtSigned(t.amount)}k)` : ''}`).join(' · ')}</div>` : ''}
    ${detailed ? `<p class="muted">Abolition, immigration and the canal are century-shaping
      forces: slave economies grow rich and brittle, free-labour republics attract the
      world's surplus people, and whoever holds Suez taxes the road to India.</p>` : ''}
  </div>`;
}

/* ---------------- economy panel ---------------- */
function sparkline(values) {
  if (values.length < 2) return '<p class="empty-note">GDP chart appears as weeks pass.</p>';
  const w = 340; const h = 56;
  const min = Math.min(...values); const max = Math.max(...values);
  const span = Math.max(1, max - min);
  const pts = values.map((v, i) =>
    `${(i / (values.length - 1) * w).toFixed(1)},${(h - 4 - (v - min) / span * (h - 10)).toFixed(1)}`).join(' ');
  return `<svg class="sparkline" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-label="GDP history">
    <polyline points="${pts}" fill="none" stroke="#a87c2a" stroke-width="2"></polyline></svg>
    <div class="muted">GDP £${fmt(values[0])}k → £${fmt(values[values.length - 1])}k</div>`;
}

function budgetHtml(player, n, s) {
  const b = n._budget;
  if (!b) return `<div class="panel-section"><h3>Budget</h3><p class="empty-note">The first weekly settlement fills in the full breakdown.</p></div>`;
  const row = (label, val, tip, bold = false) => `<tr data-tip="${esc(tip)}"><td>${bold ? `<b>${label}</b>` : label}</td>
    <td class="num ${val < 0 ? 'neg' : 'pos'}">${fmtSigned(val, 1)}</td></tr>`;
  const runway = b.balance < 0
    ? `At this balance the debt limit (£${fmt(n.debtLimit || 900)}k) is about ${fmt(Math.max(0, (s.treasury + (n.debtLimit || 900)) / Math.max(0.1, -b.balance) / 4.3))} months away.`
    : 'The treasury is growing at the current balance.';
  return `<div class="panel-section"><h3>${icon('balance')} Budget — weekly £k</h3>
    <table class="data budget-table"><tbody>
    ${row('Taxes', b.taxIncome, `Income/land taxes at ${fmt(pct(n.taxRate))}% on a base of £${fmt(b.taxBase, 1)}k/wk. Raise the rate and this line grows — pops get poorer and angrier.`)}
    ${row('Tariffs', b.tariffs, `Customs duties at ${fmt(pct(n.tariffRate))}% on imports. Higher tariffs protect home industry, raise consumer prices, and can shrink trade.`)}
    ${row('State dividends', b.dividends, 'The state share of building profits, set by your economic law. The private share feeds the investment pool instead.')}
    ${row('Trade balance', b.tradeNet, 'Net merchant/trade-route earnings.')}
    ${b.canalTolls ? row('Canal tolls', b.canalTolls, 'Suez/Panama tolls.') : ''}
    ${row('Government & wages', -(b.govCost - b.upkeep - b.adminCost - b.maintenance), 'Bureaucrats, clergy, teachers and state services, scaled by government spending.')}
    ${row('Military upkeep', -b.upkeep, 'Brigade and fleet wages and goods. Mobilisation multiplies this.')}
    ${row('Administration', -b.adminCost, 'Governing provinces and people; unincorporated land costs extra.')}
    ${row('Maintenance', -b.maintenance, 'Keeping the built stock standing.')}
    ${b.subsidies ? row('Building subsidies', -b.subsidies, 'Treasury covering weekly losses of subsidized buildings so jobs stay filled. Toggle in the Buildings panel.') : ''}
    ${b.tribute ? row('Tribute to suzerain', -b.tribute, 'Paid to your overlord until independence.') : ''}
    ${b.interest ? row('Debt interest', -b.interest, 'Interest on a negative treasury. Default looms at the debt limit.') : ''}
    ${row('Weekly balance', b.balance, 'Treasury change per week.', true)}
    </tbody></table>
    <p class="muted">Treasury £${fmt(s.treasury)}k. ${esc(runway)}</p></div>`;
}
function investmentPoolHtml(player, n) {
  const rules = sim().privateConstructionRules ? sim().privateConstructionRules(n) : null;
  const own = sim().ownershipShares ? sim().ownershipShares(G.state, n) : null;
  const queue = (n.constructionQueue || []).filter((q) => q.private);
  return `<div class="panel-section"><h3>${icon('pool')} Investment pool — capitalists build too</h3>
    ${summaryStrip(player, [
      statChip('Pool', `£${fmt(n.investmentPool || 0)}k`, 'pool'),
      statChip('Inflow', `£${fmt(n.poolInflow || 0, 1)}/wk`, 'Share of capitalist/aristocrat/co-op dividends reinvested. Never touches the treasury.'),
      statChip('Private projects', fmt(queue.length), 'Under construction by private investors right now; see the Build panel private queue.'),
      statChip('Invested (total)', `£${fmt(n.privateInvestedTotal || 0)}k`, 'All private construction paid from the pool this game.'),
    ])}
    <p class="muted">${rules ? esc(rules.label) + '. ' : ''}
    ${own ? `Ownership of building profits: state ${fmt(own.state * 100)}%, capitalists ${fmt(own.capitalist * 100)}%, aristocrats ${fmt(own.aristocrat * 100)}%${own.coop ? `, co-ops ${fmt(own.coop * 100)}%` : ''} (economic law).` : ''}
    Investors queue profitable buildings themselves — shortages, resources and labour decide where.
    You steer them indirectly: laws set their share, tariffs and prices set their incentives.</p>
    ${(n.privateProjects || []).length ? `<div class="muted">Recently opened by private money: ${n.privateProjects.slice(-4).reverse()
      .map((pr) => `${esc(getOf(data().BUILDINGS, pr.building)?.name || pr.building)} in ${esc(prov(pr.province).name)}`).join(' · ')}</div>` : ''}
  </div>`;
}
function marketBenefitsHtml(player, leaderId, market, worldMarket) {
  const rows = market.map(([gid, m]) => {
    const world = worldMarket[gid];
    const def = getOf(data().GOODS, gid) || {};
    return { gid, name: def.name || titleCase(gid), m,
      ratio: isNum(m.price) && isNum(world?.price) && world.price > 0 ? m.price / world.price : null };
  }).filter((r) => r.ratio !== null);
  const cheaper = rows.filter((r) => r.ratio < 0.9).sort((a, b) => a.ratio - b.ratio).slice(0, 3);
  const dearer = rows.filter((r) => r.ratio > 1.15).sort((a, b) => b.ratio - a.ratio).slice(0, 3);
  const imports = rows.filter((r) => (r.m.imports || 0) > 0.05).sort((a, b) => b.m.imports - a.m.imports).slice(0, 3);
  const exports_ = rows.filter((r) => (r.m.exports || 0) > 0.05).sort((a, b) => b.m.exports - a.m.exports).slice(0, 3);
  const list = (arr, f) => arr.map(f).join(', ');
  return `<div class="card market-benefits"><h4>${icon('market')} What this market does for you</h4>
    <div class="muted">
    ${cheaper.length ? `Cheaper here than the world: ${list(cheaper, (r) => `<b>${esc(r.name)}</b> ${fmt((1 - r.ratio) * 100)}% below world`)}. ` : ''}
    ${dearer.length ? `Dear here (shortage — build or import): ${list(dearer, (r) => `<b>${esc(r.name)}</b> ${fmt((r.ratio - 1) * 100)}% above world`)}. ` : ''}
    ${imports.length ? `Top imports: ${list(imports, (r) => `${esc(r.name)} ${fmt(r.m.imports, 1)}/wk`)}. ` : ''}
    ${exports_.length ? `Top exports: ${list(exports_, (r) => `${esc(r.name)} ${fmt(r.m.exports, 1)}/wk`)}. ` : ''}
    ${leaderId !== player ? `Inside ${esc(nationName(leaderId))}'s market your grain and wine reach imperial buyers and tools/iron arrive without a merchant marine of your own; leaving would raise import prices and cut export income until your own market deepens.` : 'As market leader, members buy your goods and your tariffs skim their trade.'}
    </div></div>`;
}

function economyPanel() {
  const player = focusNation();
  const n = nationState(player); const s = stats(player);
  // Round-2 market areas: rows show this nation's market price beside the
  // world average; supply/demand are the local market's. Falls back to the
  // world aggregate on old saves without state.markets.
  const leaderId = n.marketId
    || (typeof sim().marketLeaderOf === 'function' ? sim().marketLeaderOf(G.state, player) : player);
  const localMarket = G.state.markets?.[leaderId] || null;
  const market = localMarket ? entriesOf(localMarket.goods) : entriesOf(G.state.market);
  const worldMarket = G.state.market || {};
  const marketMembers = localMarket?.members?.length
    ? localMarket.members : [player];
  const isMilitaryGood = (gid, def) => def.category === 'military' ||
    /arms|ammunition|artillery|uniform|ship|rifle|gun|shell/.test(gid);
  const shortageOf = (m, base) => {
    const demand = isNum(m.demand) ? m.demand : 0;
    const supply = isNum(m.supply) ? m.supply : 0;
    // Materiality threshold (QA R2 Minor 4): trace peacetime demand
    // (explosives for mine picks, ~0.05) with no local production is not
    // a wartime shortage and must not warn at equipment factor 1.00x.
    if (demand < 0.75) return null;
    if (supply <= 0) return 'none produced';
    if (demand > supply * 1.5 && demand - supply > 0.75) return `demand ${fmt(demand / Math.max(supply, 0.01), 1)}× supply`;
    if (isNum(m.price) && isNum(base) && m.price > base * 1.55) return `price ${fmt(m.price / base, 1)}× base`;
    return null;
  };
  const shortages = market
    .map(([gid, m]) => ({ gid, m, def: getOf(data().GOODS, gid) || {} }))
    .filter(({ gid, def }) => isMilitaryGood(gid, def))
    .map((x) => ({ ...x, why: shortageOf(x.m, isNum(x.m.basePrice) ? x.m.basePrice : x.def.basePrice) }))
    .filter((x) => x.why);
  const rows = market.map(([gid, m]) => {
    const def = getOf(data().GOODS, gid) || {};
    const base = isNum(m.basePrice) ? m.basePrice : def.basePrice;
    const world = worldMarket[gid];
    const trend = isNum(m.price) && isNum(base)
      ? (m.price > base * 1.05 ? '<span class="neg">▲</span>' : m.price < base * 0.95 ? '<span class="pos">▼</span>' : '■') : '';
    const vsWorld = isNum(m.price) && isNum(world?.price) && world.price > 0
      ? m.price / world.price : null;
    const vsWorldLabel = vsWorld === null ? ''
      : vsWorld > 1.08 ? `<span class="neg">${fmt((vsWorld - 1) * 100)}% above world</span>`
        : vsWorld < 0.92 ? `<span class="pos">${fmt((1 - vsWorld) * 100)}% below world</span>`
          : '<span class="muted">near world price</span>';
    const shortage = isMilitaryGood(gid, def) ? shortageOf(m, base) : null;
    const flow = (isNum(m.imports) && m.imports > 0.01) || (isNum(m.exports) && m.exports > 0.01)
      ? `<br><span class="muted">imports ${fmt(m.imports || 0, 1)} · exports ${fmt(m.exports || 0, 1)}</span>` : '';
    return `<tr${shortage ? ' class="shortage-row"' : ''}><td><b>${esc(def.name || titleCase(gid))}</b>${shortage ? ' <span class="tag hard">⚠ shortage</span>' : ''}<br><span class="muted">${esc(def.category || '')}${shortage ? ' · ' + esc(shortage) : ''}</span>${flow}</td>
      <td class="num">${fmt(m.price, 2)} ${trend}<br><span class="muted">world ${fmt(world?.price, 2)} · base ${fmt(base, 2)}</span><br>${vsWorldLabel}</td>
      <td class="num">${fmt(m.supply, 1)}</td><td class="num">${fmt(m.demand, 1)}</td></tr>`;
  }).join('');
  const slider = (label, bind, value) => `<div class="slider-row">
    <div class="slider-head"><label for="sl-${bind}">${label}</label><b id="sl-${bind}-val">${fmt(pct(value))}%</b></div>
    <input type="range" id="sl-${bind}" min="0" max="100" step="1" value="${fmt(pct(value))}" data-bind="${bind}"${obsAttr()}>
  </div>`;
  const routes = Array.isArray(n.tradeRoutes) ? n.tradeRoutes : [];
  const goods = entriesOf(data().GOODS);
  const partners = entriesOf(data().NATIONS).filter(([id]) => id !== player);
  if (!G.tradeForm.good && goods.length) G.tradeForm.good = goods[0][0];
  if (!G.tradeForm.partner && partners.length) G.tradeForm.partner = partners[0][0];
  // Custom pickers (round 5): good price/balance, partner rank/relations/
  // market, direction effect for the currently chosen good + partner.
  const marketByGood = new Map(market);
  const catOrder = { staple: 0, raw: 1, industrial: 2, consumer: 3, luxury: 4, military: 5 };
  const goodPickOptions = [...goods]
    .sort((a, b) => (catOrder[a[1].category] ?? 9) - (catOrder[b[1].category] ?? 9)
      || String(a[1].name || a[0]).localeCompare(String(b[1].name || b[0])))
    .map(([gid, def]) => {
      const m = marketByGood.get(gid) || {};
      const base = isNum(m.basePrice) ? m.basePrice : def.basePrice;
      const bal = (m.supply || 0) - (m.demand || 0);
      const trend = isNum(m.price) && isNum(base)
        ? (m.price > base * 1.05 ? '▲ dear' : m.price < base * 0.95 ? '▼ cheap' : '■ steady') : '';
      const late = def.fromYear && (G.state.date?.y ?? 1836) < def.fromYear;
      return {
        value: gid, label: def.name || titleCase(gid), iconHtml: GOOD_GLYPHS[gid] || '•',
        group: titleCase(def.category || 'goods'),
        detail: isNum(m.price) ? `£${fmt(m.price, 2)} ${trend}` : titleCase(def.category || ''),
        stats: [
          { k: 'local price', v: isNum(m.price) ? fmt(m.price, 2) : '—' },
          { k: 'world', v: fmt(worldMarket[gid]?.price, 2) },
          { k: 'supply', v: fmt(m.supply, 1) },
          { k: 'demand', v: fmt(m.demand, 1) },
          { k: 'balance', v: fmtSigned(bal, 1), tone: bal < 0 ? 'neg' : 'pos' },
        ],
        note: !(m.supply || m.demand) ? 'Market has not settled yet — prices are at base.'
          : bal < -0.05 ? 'Shortage here — importing pays.'
          : bal > 0.05 ? 'Surplus here — exporting pays.' : 'Roughly balanced in this market.',
        disabled: !!late,
        disabledReason: late ? `No mass market until ~${def.fromYear}` : '',
        searchText: gid,
      };
    });
  const rankById = new Map(rankings().map((r) => [r.id, r]));
  const partnerPickOptions = partners
    .map(([id]) => ({ id, row: rankById.get(id) }))
    .sort((a, b) => (a.row?.rank ?? 999) - (b.row?.rank ?? 999))
    .map(({ id, row }) => {
      const alive = !!row;
      const rel = relation(player, id);
      const att = attitudeText(id, player);
      const theirMarket = nationState(id).marketId;
      return {
        value: id, label: nationName(id), iconHtml: flagHtml(id, 30, G.state?.date?.y),
        group: !alive ? 'Not existing states' : row.rank <= 8 ? 'Great Powers' : 'Other nations',
        detail: alive ? `#${row.rank}${att ? ` · ${att}` : ''} · relations ${fmtSigned(rel)}` : 'not on the map',
        stats: alive ? [
          { k: 'prestige', v: fmt(row.prestige) },
          { k: 'GDP', v: `£${fmt(row.gdp)}k` },
          { k: 'relations', v: fmtSigned(rel), tone: rel < 0 ? 'neg' : 'pos' },
          { k: 'market', v: theirMarket === leaderId ? 'same as yours' : nationName(theirMarket || id) },
        ] : [],
        note: atWarWith(player, id) ? '⚔ At war — no trade until peace.' : '',
        disabled: !alive || atWarWith(player, id),
        disabledReason: !alive ? `No such state in ${G.state.date?.y ?? ''}`.trim()
          : atWarWith(player, id) ? 'At war with you' : '',
        searchText: id,
      };
    });
  const selGoodM = marketByGood.get(G.tradeForm.good) || {};
  const selBal = (selGoodM.supply || 0) - (selGoodM.demand || 0);
  const dirPickOptions = [
    { value: 'import', label: 'Import', iconHtml: '↓',
      detail: `buy ${goodName(G.tradeForm.good)} from ${nationName(G.tradeForm.partner)}`,
      stats: [
        { k: 'local price', v: fmt(selGoodM.price, 2) },
        { k: 'balance', v: fmtSigned(selBal, 1), tone: selBal < 0 ? 'neg' : 'pos' },
        { k: 'your tariff', v: `${fmt(pct(n.tariffRate))}%` },
      ],
      note: selBal < -0.05 ? 'Fills a shortage; merchants earn the price gap.'
        : 'Little shortage to fill — margins will be thin.' },
    { value: 'export', label: 'Export', iconHtml: '↑',
      detail: `sell ${goodName(G.tradeForm.good)} to ${nationName(G.tradeForm.partner)}`,
      stats: [
        { k: 'local price', v: fmt(selGoodM.price, 2) },
        { k: 'balance', v: fmtSigned(selBal, 1), tone: selBal < 0 ? 'neg' : 'pos' },
        { k: 'your tariff', v: `${fmt(pct(n.tariffRate))}%` },
      ],
      note: selBal > 0.05 ? 'Moves a surplus abroad; tariffs skim the flow.'
        : 'No surplus to sell — exports may starve home buyers.' },
  ];
  return panelShell('Economy', `${esc(nationName(player))} · treasury £${fmt(s.treasury)}k · balance ${fmtSigned(s.weeklyBalance, 1)}/wk`,
    summaryStrip(player, [
      statChip('GDP', `£${fmt(s.gdp)}k`, 'gdp', trendArrow(player, 'gdp')),
      statChip('Treasury', `£${fmt(s.treasury)}k`, 'treasury', trendArrow(player, 'treasury')),
      statChip('Balance', `${fmtSigned(s.weeklyBalance, 1)}/wk`, 'balance'),
      statChip('SoL', fmt(s.sol, 1), 'sol', trendArrow(player, 'sol')),
      statChip('Pop', `${fmt(s.pop)}k`, 'pop', trendArrow(player, 'pop')),
    ]) +
    `
    <div class="panel-section"><h3>GDP</h3>${sparkline(G.gdpHistory)}</div>
    ${worldSystemsSection(player, { detailed: true })}
    ${budgetHtml(player, n, s)}
    <div class="panel-section"><h3>Budget controls</h3>
      ${slider('Tax rate', 'tax', n.taxRate)}
      ${slider('Tariffs', 'tariff', n.tariffRate)}
      ${slider('Government spending', 'gov-spending', n.govSpending)}
      <div id="budgetPreview" class="budget-preview muted">Drag a slider: the projected weekly revenue and balance appear here before you let go.</div>
      <p class="muted">Taxes fund the state but anger pops (SoL falls, radicals rise);
      tariffs protect industry and raise consumer prices; spending pays bureaucrats,
      clergy and soldiers. Free trade lowers prices and grows trade; protectionism
      shelters home industry at consumers' expense.</p>
    </div>
    ${investmentPoolHtml(player, n)}
    <div class="panel-section"><h3>Trade routes</h3>
      ${routes.length ? routes.map((r, i) => `<div class="card">
        <b>${r.importing ? 'Import' : 'Export'} ${esc(getOf(data().GOODS, r.good)?.name || titleCase(r.good))}</b>
        <span class="muted">${r.importing ? 'from' : 'to'} ${esc(nationName(r.partner))} · level ${fmt(r.level || 1)}</span>
        <div class="btn-row"><button type="button" class="btn btn-small" data-action="delete-trade" data-index="${i}"${obsAttr()}>Close route</button></div>
      </div>`).join('') : '<p class="empty-note">No trade routes. Landlocked principalities live or die by the Danube trade.</p>'}
      <div class="form-grid">
        <label for="trade-good">Good</label>
        ${pickerHtml({ key: 'trade-good', id: 'trade-good', bind: 'trade-good', label: 'Trade good',
          value: G.tradeForm.good, options: goodPickOptions,
          disabled: isObserver(), disabledReason: OBSERVER_MSG })}
        <label for="trade-partner">Partner</label>
        ${pickerHtml({ key: 'trade-partner', id: 'trade-partner', bind: 'trade-partner', label: 'Trade partner',
          value: G.tradeForm.partner, options: partnerPickOptions,
          disabled: isObserver(), disabledReason: OBSERVER_MSG })}
        <label for="trade-dir">Direction</label>
        ${pickerHtml({ key: 'trade-dir', id: 'trade-dir', bind: 'trade-dir', label: 'Trade direction',
          value: G.tradeForm.importing ? 'import' : 'export', options: dirPickOptions,
          disabled: isObserver(), disabledReason: OBSERVER_MSG })}
      </div>
      <div class="btn-row"><button type="button" class="btn" data-action="create-trade"${obsAttr()}>Open trade route</button></div>
    </div>
    ${shortages.length ? `<div class="card shortage-card"><h4>⚠ Military goods shortages</h4>
      <div class="muted">${shortages.map((x) => `<b>${esc(x.def.name || titleCase(x.gid))}</b> (${esc(x.why)})`).join(' · ')}.
      Wartime demand is outrunning your arsenals — brigades reinforce slower and cost more.
      Build arms/artillery industry or open import routes before the next campaign.${(() => {
        if (typeof diplo().equipmentShortageDetail === 'function') {
          try {
            const d = diplo().equipmentShortageDetail(G.state, player);
            if (d && isNum(d.factor)) return ` Equipment factor: <b>${fmt(d.factor, 2)}×</b> combat effectiveness.`;
          } catch { /* ignore */ }
        }
        return '';
      })()}</div></div>` : ''}
    <div class="panel-section"><h3>Market — ${esc(nationName(leaderId))} market area</h3>
      <p class="muted">${leaderId === player
        ? 'Your nation leads its own market area.'
        : `Your nation trades in ${esc(nationName(leaderId))}'s market area (subject / customs union).`}
      Members: ${marketMembers.map((id) => esc(nationName(id))).join(' · ')}.
      ${isNum(localMarket?.openness) ? `Openness ${fmt(localMarket.openness * 100)}% — tariffs, coastline and blockade decide how far local prices can stray from the world average.` : ''}
      Prices below are local, beside the world average; supply/demand are this market's.</p>
      ${marketBenefitsHtml(player, leaderId, market, worldMarket)}
      ${rows ? `<table class="data"><thead><tr><th>Good</th><th class="num">Local price</th><th class="num">Supply</th><th class="num">Demand</th></tr></thead>
      <tbody>${rows}</tbody></table>` : '<p class="empty-note">Market data appears after the first week settles.</p>'}
    </div>`);
}

/* ---------------- construction panel ---------------- */
/* ---------------- Buildings panel (round 5, Vic3-structure adaptation) --
   Original parchment UI; structure only from Ian's reference: capacity
   header, Urban/Rural/Development/Construction tabs, nationwide aggregate
   rows (total level +under construction, profit range, PM tier buttons,
   expand, subsidy, ownership), expand -> per-province rows -> detail.
   Category mapping for our 26 building types:
   Urban: factories/workshops; Rural: extraction + estates;
   Development: infrastructure/state; Construction: gov+private queues. */
const BUILDING_CATEGORIES = {
  urban: ['textile_mill', 'steel_mill', 'tool_workshop', 'furniture_factory',
    'paper_mill', 'glassworks', 'arms_factory', 'shipyard', 'food_industry',
    'luxury_workshop', 'chemical_works', 'cement_works', 'tannery',
    'distillery', 'electrical_works', 'vehicle_works', 'oil_refinery'],
  rural: ['logging_camp', 'mine', 'plantation', 'winery'],
  development: ['railway', 'port', 'university', 'barracks', 'construction_sector'],
};
const BUILDING_GLYPHS = {
  textile_mill: '🧵', steel_mill: '🏭', tool_workshop: '🔧', furniture_factory: '🪑',
  paper_mill: '📄', glassworks: '🪟', arms_factory: '🔫', shipyard: '🚢',
  food_industry: '🍞', luxury_workshop: '👗', chemical_works: '⚗', cement_works: '🧱',
  tannery: '👞', distillery: '🥃', electrical_works: '💡', vehicle_works: '🚲',
  oil_refinery: '🛢', logging_camp: '🪵', mine: '⛏', plantation: '🌾', winery: '🍷',
  railway: '🚂', port: '⚓', university: '🎓', barracks: '🪖', construction_sector: '🏗',
};
function aggregateBuildings(player) {
  const byType = new Map();
  for (const p of allProvinces().filter((x) => x.owner === player)) {
    for (const [bid, b] of Object.entries(p.buildings || {})) {
      if (!b.level) continue;
      if (!byType.has(bid)) byType.set(bid, { bid, rows: [], totalLevel: 0 });
      const agg = byType.get(bid);
      agg.rows.push({ p, b, econ: displayEcon(p.id, bid, b) });
      agg.totalLevel += b.level;
    }
  }
  const queue = nationState(player).constructionQueue || [];
  for (const q of queue) {
    if (!byType.has(q.building)) byType.set(q.building, { bid: q.building, rows: [], totalLevel: 0 });
    byType.get(q.building).under = (byType.get(q.building).under || 0) + 1;
  }
  return byType;
}
function pmTierButtons(bid, currentPmIds, action) {
  const def = getOf(data().BUILDINGS, bid) || {};
  const techs = nationState(focusNation()).techs || [];
  return (def.pms || []).map((pm, i) => {
    const locked = pm.tech && !techs.includes(pm.tech);
    const current = currentPmIds.has(pm.id);
    return `<button type="button" class="pm-tier${current ? ' current' : ''}"
      data-action="${action}" data-building="${esc(bid)}" data-pm="${esc(pm.id)}"
      ${locked ? `disabled data-tip="Requires ${esc(getOf(data().TECHS, pm.tech)?.name || pm.tech)}"` : `data-tip="${esc(pm.name || pm.id)} — tap to preview inputs/outputs/cost before switching"`}
      aria-label="Production method ${esc(pm.name || pm.id)}${locked ? ' (locked)' : ''}">${i + 1}</button>`;
  }).join('');
}
function constructionPanel() {
  const player = focusNation();
  const n = nationState(player);
  const queue = Array.isArray(n.constructionQueue) ? n.constructionQueue : [];
  const targetId = (G.selectedProvince && prov(G.selectedProvince).owner === player)
    ? G.selectedProvince : (n.capital || nationDef(player).capital);
  const target = targetId ? prov(targetId) : null;
  const rules = sim().privateConstructionRules ? sim().privateConstructionRules(n) : null;
  const capacity = sim().constructionCapacity?.(G.state, player) || 0;
  const used = queue.length ? capacity : 0;
  const govQ = queue.filter((q) => !q.private).length;
  const privQ = queue.filter((q) => q.private).length;
  const tab = G.buildingsTab || 'urban';
  const agg = aggregateBuildings(player);
  const subsidized = (bid) => !!(n.subsidies && n.subsidies[bid]);
  const own = sim().ownershipShares?.(G.state, n);

  const queueCard = (info) => {
    const def = getOf(data().BUILDINGS, info.building) || {};
    return `<div class="card${info.private ? ' private-card' : ''}"><h4>${icon('build')} ${esc(def.name || titleCase(info.building))}
      <button type="button" class="nation-row-btn" data-action="goto-province" data-province="${esc(info.province)}">in ${esc(prov(info.province).name)}</button></h4>
      <div class="progress"><div style="width:${info.progressPct.toFixed(1)}%"></div></div>
      <div class="muted">${fmt(info.progressPct)}% · ~${fmt(info.weeksRemaining)} weeks left · £${fmt(info.cost)}k
      ${info.private ? `from the investment pool · ${esc(info.investor || 'private investors')}` : 'from the treasury'}
      ${info.reason ? `<br>${esc(info.reason)}` : ''}</div>
      <div class="btn-row"><button type="button" class="btn btn-small" data-action="cancel-construction" data-index="${info.index}"${obsAttr()}>Cancel</button></div>
    </div>`;
  };

  const aggregateRow = (bid) => {
    const def = getOf(data().BUILDINGS, bid) || {};
    const a = agg.get(bid);
    if (!a || (!a.rows.length && !a.under)) return '';
    const profits = a.rows.map((r) => r.econ?.profit ?? 0);
    const lo = Math.min(...profits); const hi = Math.max(...profits);
    const currentPms = new Set(a.rows.map((r) => r.b.pm));
    const expanded = G.expandedBuilding === bid;
    const preview = G.pmPreviewNation && G.pmPreviewNation.bid === bid
      ? G.pmPreviewNation : null;
    let previewHtml = '';
    if (preview) {
      const sum = (fn) => a.rows.reduce((s, r) => s + fn(r), 0);
      const cur = { input: sum((r) => r.econ?.inputCost || 0),
        revenue: sum((r) => r.econ?.revenue || 0), profit: sum((r) => r.econ?.profit || 0) };
      const altRows = a.rows.map((r) => sim().buildingEconomics?.(G.state, r.p.id, bid, { pmId: preview.pmId }));
      const alt = { input: altRows.reduce((s, e) => s + (e?.inputCost || 0), 0),
        revenue: altRows.reduce((s, e) => s + (e?.revenue || 0), 0),
        profit: altRows.reduce((s, e) => s + (e?.profit || 0), 0) };
      const pmName = (def.pms || []).find((pm) => pm.id === preview.pmId)?.name || preview.pmId;
      previewHtml = `<div class="io-preview"><b>Preview nationwide: ${esc(pmName)}</b>
        <span class="muted">(all ${a.rows.length} province(s), today's local prices)</span>
        <div class="io-deltas">Inputs ${fmtMoney(cur.input)} → <b>${fmtMoney(alt.input)}</b> ·
        Revenue ${fmtMoney(cur.revenue)} → <b>${fmtMoney(alt.revenue)}</b> ·
        Profit ${fmtMoneySigned(cur.profit)} → <b>${fmtMoneySigned(alt.profit)}</b>/wk</div>
        <div class="btn-row">
          <button type="button" class="btn btn-small btn-gold" data-action="pm-apply-nation"
            data-building="${esc(bid)}" data-pm="${esc(preview.pmId)}">Apply to all</button>
          <button type="button" class="btn btn-small" data-action="pm-cancel-nation">Cancel</button>
        </div></div>`;
    }
    const provinceRows = expanded ? `<div class="agg-provinces">${a.rows
      .sort((x, y) => (y.econ?.profit || 0) - (x.econ?.profit || 0))
      .map(({ p, b, econ }) => `<button type="button" class="agg-prov-row"
          data-action="open-building-detail" data-province="${esc(p.id)}" data-building="${esc(bid)}">
          <span><b>${esc(p.name)}</b> · Lv ${fmt(b.level)} · ${fmt(pct(b.employment))}% staffed</span>
          <span class="muted">in ${fmtMoney(econ?.inputCost || 0)} → out ${fmtMoney(econ?.revenue || 0)}</span>
          <span class="io-profit ${econ && econ.profit < 0 ? 'neg' : 'pos'}">${econ ? fmtMoneySigned(econ.profit) + '/wk' : ''}</span>
        </button>`).join('')}</div>` : '';
    const ownHtml = G.ownershipOpen === bid && own ? `<div class="io-foot">Ownership by economy law
      (${esc(titleCase(n.laws?.economy || ''))}): state ${fmt(own.state * 100)}% ·
      capitalists ${fmt(own.capitalist * 100)}% · aristocrats ${fmt(own.aristocrat * 100)}%
      ${own.coop ? `· co-ops ${fmt(own.coop * 100)}%` : ''}. Change the economy law in Politics to change ownership.</div>` : '';
    return `<div class="agg-row" data-agg-building="${esc(bid)}">
      <div class="agg-main">
        <span class="agg-icon" aria-hidden="true">${BUILDING_GLYPHS[bid] || '🏭'}
          <span class="agg-level">${fmt(a.totalLevel)}${a.under ? `+${a.under}` : ''}</span></span>
        <span class="agg-name"><b>${esc(def.name || titleCase(bid))}</b>
          <span class="muted">${a.rows.length} province(s)${a.under ? ` · ${a.under} under construction` : ''}</span></span>
        <span class="agg-profit" data-tip="Weekly profit range across provinces (total per building, local prices)">
          <span class="${lo < 0 ? 'neg' : 'pos'}">${fmtMoneySigned(lo)}</span> – <span class="${hi < 0 ? 'neg' : 'pos'}">${fmtMoneySigned(hi)}</span>/wk</span>
      </div>
      <div class="agg-controls">
        <span class="pm-tiers" role="group" aria-label="Production methods">${pmTierButtons(bid, currentPms, 'pm-preview-nation')}</span>
        <button type="button" class="btn btn-small agg-btn" data-action="expand-building" data-building="${esc(bid)}"
          aria-expanded="${expanded}" data-tip="Show per-province buildings">${expanded ? '−' : '+'}</button>
        <button type="button" class="btn btn-small agg-btn${subsidized(bid) ? ' active' : ''}"
          data-action="toggle-subsidy" data-building="${esc(bid)}" aria-pressed="${subsidized(bid)}"
          data-tip="Subsidy: treasury covers weekly losses so jobs stay filled. Cost appears in the budget."${obsAttr()}>£${subsidized(bid) ? '✓' : '+'}</button>
        <button type="button" class="btn btn-small agg-btn" data-action="toggle-ownership" data-building="${esc(bid)}"
          data-tip="Ownership shares (set by economy law)">⌂</button>
      </div>
      ${previewHtml}${ownHtml}${provinceRows}
    </div>`;
  };

  const buildNewCards = (bids) => target ? `<div class="panel-section"><h3>Build new in ${esc(target.name)}</h3>
    <p class="muted">Tap another province on the map to change target. Economics at level 1
    (or next level total), local prices, 60% staffing for a new building.</p>
    ${bids.map((bid) => {
      const def = getOf(data().BUILDINGS, bid) || {};
      const locked = def.tech && !(n.techs || []).includes(def.tech);
      const existing = target.buildings?.[bid];
      const level = (existing?.level || 0) + 1;
      const econ = sim().buildingEconomics?.(G.state, target.id, bid,
        { level, employment: existing?.employment ?? 0.6 });
      const suit = sim().investorScore ? sim().investorScore(G.state, n, target, bid) : null;
      const realCost = sim().constructionCostFor ? sim().constructionCostFor(G.state, player, target.id, bid) : def.constructionCost;
      return `<div class="card io-card" data-io-build="${esc(bid)}"><h4>${BUILDING_GLYPHS[bid] || ''} ${esc(def.name || titleCase(bid))}${existing ? ` <span class="muted">(level ${existing.level} here → ${level})</span>` : ''}
        <span class="io-profit ${econ && econ.profit < 0 ? 'neg' : 'pos'}">${econ ? `${fmtMoneySigned(econ.profit)}/wk est.` : ''}</span></h4>
        ${econ ? ioFlowHtml(econ) : ''}
        <div class="muted">Construction £${fmt(realCost)}k${locked ? ` · requires ${esc(getOf(data().TECHS, def.tech)?.name || def.tech)}` : ''}
        ${suit ? `<br>${esc(suit.reason)}` : ''}</div>
        <div class="btn-row"><button type="button" class="btn btn-small" data-action="build" data-province="${esc(target.id)}"
          data-building="${esc(bid)}" ${locked ? 'disabled data-tip="Technology required first"' : obsAttr()}>Build in ${esc(target.name)} (£${fmt(realCost)}k)</button></div></div>`;
    }).join('')}</div>` : '';

  let body = '';
  if (tab === 'construction') {
    const infos = sim().constructionQueueInfo?.(G.state, player) || [];
    body = `<div class="panel-section"><h3>Government queue (${govQ})</h3>
      ${infos.filter((q) => !q.private).map(queueCard).join('')
        || '<p class="empty-note">Nothing under construction. Idle cranes build no industry.</p>'}</div>
      <div class="panel-section"><h3>Private queue (${privQ}) — capitalists build on their own</h3>
      ${infos.filter((q) => q.private).map(queueCard).join('')
        || `<p class="empty-note">No private projects yet. Owners reinvest dividends into the pool
           (£${fmt(n.investmentPool || 0)}k, +£${fmt(n.poolInflow || 0, 1)}/wk).</p>`}
      ${(n.privateProjects || []).length ? `<div class="muted">Recently opened: ${n.privateProjects.slice(-4).reverse()
        .map((pr) => `${esc(getOf(data().BUILDINGS, pr.building)?.name || pr.building)} in ${esc(prov(pr.province).name)} (${esc(pr.investor)})`).join(' · ')}</div>` : ''}
      </div>`;
  } else {
    const bids = BUILDING_CATEGORIES[tab] || [];
    const rows = bids.map(aggregateRow).join('');
    body = `<div class="agg-list">${rows || '<p class="empty-note">No buildings of this kind yet.</p>'}</div>`
      + buildNewCards(bids);
  }

  return panelShell('Buildings', target ? `Nationwide · build target ${esc(target.name)}` : 'Nationwide',
    `<div class="capacity-head" data-tip="Construction capacity in points/week, from construction sectors and technology. The queue allocates all of it; private investors get a law-determined share.">
      <span class="capacity-num">🏗 ${fmt(used, 1)}/${fmt(capacity, 1)}</span>
      <span class="muted">construction pts/wk · gov queue ${govQ} · private queue ${privQ}
      · pool £${fmt(n.investmentPool || 0)}k (+£${fmt(n.poolInflow || 0, 1)}/wk)${rules ? ` · ${esc(rules.label)}` : ''}</span>
    </div>
    <div class="buildings-tabs" role="tablist" aria-label="Building categories">
      ${[['urban', 'Urban'], ['rural', 'Rural'], ['development', 'Development'], ['construction', 'Construction']]
        .map(([id, label]) => `<button type="button" role="tab" aria-selected="${tab === id}"
          class="buildings-tab${tab === id ? ' active' : ''}" data-action="buildings-tab" data-tab="${id}">${label}</button>`).join('')}
    </div>` + body);
}

/* ---------------- building detail + good detail (round 5) ---------------- */
function sparklineSvg(values, w = 220, h = 44) {
  if (!values || values.length < 2) return '<span class="muted">trend builds after a few weeks</span>';
  const lo = Math.min(...values, 0); const hi = Math.max(...values, 0);
  const span = Math.max(0.001, hi - lo);
  const pts = values.map((v, i) => `${(i / (values.length - 1) * w).toFixed(1)},${(h - 3 - (v - lo) / span * (h - 6)).toFixed(1)}`).join(' ');
  const zeroY = (h - 3 - (0 - lo) / span * (h - 6)).toFixed(1);
  return `<svg class="sparkline io-spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-label="Weekly profit trend">
    <line x1="0" y1="${zeroY}" x2="${w}" y2="${zeroY}" stroke="rgba(122,94,52,.6)" stroke-dasharray="3 3"/>
    <polyline points="${pts}" fill="none" stroke="var(--oxblood)" stroke-width="1.6"/></svg>`;
}
function buildingDetailHtml(provId, bid) {
  const p = prov(provId);
  const b = p.buildings?.[bid];
  const def = getOf(data().BUILDINGS, bid) || {};
  if (!b) return panelShell(def.name || titleCase(bid), '',
    `<p class="empty-note">This building no longer stands in ${esc(p.name)}.</p>
     <div class="btn-row"><button type="button" class="btn" data-action="close-building-detail">← Back</button></div>`);
  const player = focusNation();
  const mine = p.owner === player && !isObserver();
  const econ = displayEcon(provId, bid, b);
  const previewEcon = sim().buildingEconomics?.(G.state, provId, bid);
  const under = (nationState(p.owner).constructionQueue || [])
    .filter((q) => q.province === provId && q.building === bid);
  const queueInfo = (sim().constructionQueueInfo?.(G.state, p.owner) || [])
    .filter((q) => q.province === provId && q.building === bid);
  // Rank by level, then profit: in nation and world (same building type).
  const peers = [];
  for (const q of allProvinces()) {
    const qb = q.buildings?.[bid];
    if (qb?.level) peers.push({ owner: q.owner, level: qb.level, profit: qb.profit || 0 });
  }
  const rankOf = (list) => 1 + list.filter((x) => x.level > b.level
    || (x.level === b.level && x.profit > (b.profit || 0))).length;
  const rankNation = rankOf(peers.filter((x) => x.owner === p.owner));
  const rankWorld = rankOf(peers);
  const avgWage = econ && econ.employedJobs > 0 ? econ.wages / econ.employedJobs : 0;
  const subsidized = !!(nationState(p.owner).subsidies?.[bid]);
  const tab = G.detailTab || 'info';
  const preview = G.pmPreview && G.pmPreview.province === provId
    && G.pmPreview.building === bid && G.pmPreview.pmId !== b.pm ? G.pmPreview : null;
  const previewAlt = preview
    ? sim().buildingEconomics?.(G.state, provId, bid, { pmId: preview.pmId }) : null;

  const infoTab = `
    <dl class="kv">
      <dt>Weekly balance</dt><dd class="${econ && econ.profit < 0 ? 'neg' : 'pos'}"><b>${econ ? fmtMoneySigned(econ.profit) + '/wk' : '—'}</b>${econ?.estimated ? ' (estimate)' : ' (last week)'}</dd>
      <dt>Rank</dt><dd>#${rankNation} in ${esc(nationName(p.owner))} · #${rankWorld} in the world (${peers.length} standing)</dd>
      <dt>Average wage</dt><dd>${fmtMoney(avgWage)} per 1k workers/wk</dd>
      <dt>Employment</dt><dd>${fmt(econ?.employedJobs)}k / ${fmt(econ?.jobs)}k (${fmt(pct(b.employment))}%)</dd>
      <dt>Subsidy</dt><dd>${subsidized ? 'On — treasury covers losses' : 'Off'}</dd>
    </dl>
    <div class="bar-track" aria-hidden="true"><div class="bar-fill good" style="width:${clamp(pct(b.employment), 0, 100)}%"></div></div>
    <div class="panel-section"><h3>Profit trend (weekly, £k)</h3>${sparklineSvg(b._profitHistory)}</div>
    <div class="panel-section"><h3>Production methods</h3>
      <div class="pm-tiers pm-tiers-lg">${pmTierButtons(bid, new Set([preview ? preview.pmId : b.pm]), 'pm-preview-detail')}</div>
      <div class="muted">${esc((def.pms || []).find((pm) => pm.id === (preview ? preview.pmId : b.pm))?.name || b.pm)}
      ${preview ? '— preview, not applied' : '— current method. Tap another tier to preview its inputs, outputs and cost.'}</div>
      ${previewAlt ? `<div class="io-preview"><b>Preview</b>
        ${ioFlowHtml(previewAlt)}
        <div class="io-deltas">Profit ${fmtMoneySigned(econ.profit)} → <b>${fmtMoneySigned(previewAlt.profit)}</b>/wk</div>
        <div class="btn-row">
          <button type="button" class="btn btn-small btn-gold" data-action="pm-apply" data-province="${esc(provId)}"
            data-building="${esc(bid)}" data-pm="${esc(preview.pmId)}">Apply method</button>
          <button type="button" class="btn btn-small" data-action="pm-cancel">Cancel</button>
        </div></div>` : ''}
    </div>
    <div class="panel-section"><h3>Process — weekly balance</h3>
      ${ioFlowHtml(econ, { ownershipHtml: econ ? ownershipHtml(p, econ) : '' })}
      <p class="muted">Tap any input or output in the lists below for market detail.</p>
      <div class="btn-row">${[...(econ?.inputs || []), ...(econ?.outputs || [])]
        .map((l) => `<button type="button" class="btn btn-small" data-action="good-detail"
          data-good="${esc(l.good)}" data-province="${esc(provId)}">${GOOD_GLYPHS[l.good] || ''} ${esc(goodName(l.good))}</button>`).join('')}</div>
    </div>`;
  const workforceTab = `<div class="panel-section"><h3>Workforce</h3>
    ${(econ?.jobsByProfession || []).map(({ profession, jobs }) => {
      const filled = jobs * b.employment;
      return `<div class="bar-row"><span>${esc(titleCase(profession))}</span>
        <span class="bar-track"><span class="bar-fill ${b.employment < 0.7 ? 'bad' : 'good'}" style="display:block;width:${clamp(pct(b.employment), 0, 100)}%"></span></span>
        <span>${fmt(filled)}k/${fmt(jobs)}k</span></div>`;
    }).join('')}
    <p class="muted">${b.employment < 0.85
      ? 'Vacancies: qualified workers are short here — literacy, schools and a larger town help; loss-making buildings also shed labour unless subsidized.'
      : 'Well staffed. Qualified professions (clerks, engineers, machinists, officers) draw on the whole state pool.'}
    Average wage ${fmtMoney(avgWage)} per 1k workers/week; total wages ${fmtMoney(econ?.wages || 0)}/wk.</p></div>`;
  const m = previewEcon?.modifiers || {};
  const modifiersTab = `<div class="panel-section"><h3>Modifiers</h3>
    <dl class="kv">
      <dt>Market access</dt><dd>${fmt(pct(previewEcon?.marketAccess ?? p.marketAccess ?? 0))}%</dd>
      <dt>Infrastructure</dt><dd>railway Lv ${fmt(p.buildings.railway?.level || 0)} · port Lv ${fmt(p.buildings.port?.level || 0)}${p.coastal ? ' · coastal' : ''}</dd>
      <dt>Throughput</dt><dd>productivity ×${fmt(m.productivity || 1, 2)} · industry ×${fmt(m.industryEff || 1, 2)} · infra ×${fmt(m.infra || 1, 2)}</dd>
      <dt>Level congestion</dt><dd>×${fmt(m.diminishing || 1, 2)} (each extra level yields less)</dd>
      <dt>Occupation</dt><dd>${p.controller !== p.owner ? 'occupied — output cut to 35%' : 'none'}</dd>
      <dt>Subsidy</dt><dd>${subsidized ? 'on' : 'off'}</dd>
    </dl>
    <p class="muted">Infrastructure usage and urbanization are not separate per-building
    resources in this simulation; market access above is how infrastructure reaches this building.</p></div>`;

  return `<div class="detail-head">
      <button type="button" class="btn btn-small" data-action="close-building-detail">← Back</button>
      ${flagHtml(p.owner, 30, G.state.date?.y)}
      <div><h2 class="panel-title">${esc(def.name || titleCase(bid))}</h2>
      <div class="panel-sub">Building in ${esc(p.name)}${p.state ? `, ${esc(p.state)}` : ''} · ${esc(nationName(p.owner))}</div></div>
    </div>
    <div class="detail-level">
      <button type="button" class="btn btn-small" data-action="demolish-building" data-province="${esc(provId)}"
        data-building="${esc(bid)}" ${mine ? '' : 'disabled data-tip="Only the owner can demolish"'}
        aria-label="Demolish one level">−</button>
      <b>Level ${fmt(b.level)}${under.length ? ` +${under.length}` : ''}</b>
      <button type="button" class="btn btn-small" data-action="expand-building-level" data-province="${esc(provId)}"
        data-building="${esc(bid)}" ${mine ? '' : 'disabled data-tip="Only the owner can expand"'}
        aria-label="Expand one level">+</button>
      ${queueInfo.length ? `<span class="muted">under construction: ~${fmt(queueInfo[0].weeksRemaining)} weeks (${queueInfo[0].private ? 'private' : 'government'})</span>` : ''}
      <button type="button" class="btn btn-small${subsidized ? ' active' : ''}" data-action="toggle-subsidy"
        data-building="${esc(bid)}" aria-pressed="${subsidized}"
        data-tip="Subsidy: treasury covers weekly losses so jobs stay filled"${mine ? '' : ' disabled'}>£ Subsidy ${subsidized ? 'on' : 'off'}</button>
    </div>
    <div class="buildings-tabs" role="tablist" aria-label="Building detail">
      ${[['info', 'Information'], ['workforce', 'Workforce'], ['modifiers', 'Modifiers']]
        .map(([id, label]) => `<button type="button" role="tab" aria-selected="${tab === id}"
          class="buildings-tab${tab === id ? ' active' : ''}" data-action="detail-tab" data-tab="${id}">${label}</button>`).join('')}
    </div>
    ${tab === 'workforce' ? workforceTab : tab === 'modifiers' ? modifiersTab : infoTab}`;
}
function showGoodDetail(provId, gid) {
  const p = prov(provId);
  const owner = p.owner;
  const local = sim().marketPrice?.(G.state, owner, gid) ?? 0;
  const base = getOf(data().GOODS, gid)?.basePrice || local;
  const world = G.state.market?.[gid]?.price;
  const market = sim().marketOf?.(G.state, owner);
  const mg = market?.goods?.[gid];
  let provProd = 0; let provCons = 0;
  for (const [bid, b] of Object.entries(p.buildings || {})) {
    const e = displayEcon(provId, bid, b);
    for (const l of e?.outputs || []) if (l.good === gid) provProd += l.qty;
    for (const l of e?.inputs || []) if (l.good === gid) provCons += l.qty;
  }
  const producers = new Map(); const byNation = new Map();
  for (const q of allProvinces()) {
    for (const [bid, b] of Object.entries(q.buildings || {})) {
      const def = getOf(data().BUILDINGS, bid);
      const pm = (def?.pms || []).find((x) => x.id === b.pm) || def?.pms?.[0];
      if (!pm?.outputs?.[gid]) continue;
      producers.set(bid, (producers.get(bid) || 0) + b.level);
      const e = b._econ;
      const out = e?.outputs?.find((l) => l.good === gid)?.qty || 0;
      byNation.set(q.owner, (byNation.get(q.owner) || 0) + out);
    }
  }
  const myOut = byNation.get(owner) || 0;
  const rank = 1 + [...byNation.values()].filter((v) => v > myOut).length;
  const pctVs = (v) => `${v >= base ? '+' : '−'}${fmt(Math.abs(v / base - 1) * 100)}% vs base`;
  openModal(`<div class="event-date">Good · ${esc(nationName(owner))} market</div>
    <h2>${GOOD_GLYPHS[gid] || ''} ${esc(goodName(gid))}</h2>
    <dl class="kv">
      <dt>Local price</dt><dd>${fmtMoney(local)} (${pctVs(local)})</dd>
      <dt>Base price</dt><dd>${fmtMoney(base)}</dd>
      ${isNum(world) ? `<dt>World price</dt><dd>${fmtMoney(world)} (${pctVs(world)})</dd>` : ''}
      <dt>${esc(p.name)} production</dt><dd>${fmtQty(provProd)}/wk</dd>
      <dt>${esc(p.name)} consumption</dt><dd>${fmtQty(provCons)}/wk</dd>
      <dt>${esc(p.name)} balance</dt><dd class="${provProd - provCons < 0 ? 'neg' : 'pos'}">${fmtQty(provProd - provCons)}/wk</dd>
      ${mg ? `<dt>Market sell orders</dt><dd>${fmtQty(mg.supply || 0)}/wk</dd>
      <dt>Market buy orders</dt><dd>${fmtQty(mg.demand || 0)}/wk</dd>
      <dt>Market balance</dt><dd class="${(mg.supply || 0) - (mg.demand || 0) < 0 ? 'neg' : 'pos'}">${fmtQty((mg.supply || 0) - (mg.demand || 0))}/wk</dd>` : ''}
      <dt>Producer rank</dt><dd>#${rank} worldwide (${esc(nationName(owner))}, ${fmtQty(myOut)}/wk)</dd>
    </dl>
    <div class="panel-section"><h3>Produced by</h3>
      <p>${[...producers.entries()].map(([bid, lvl]) =>
        `${esc(getOf(data().BUILDINGS, bid)?.name || titleCase(bid))} (Lv ${fmt(lvl)} total)`).join(' · ') || 'No building produces this directly (RGO/derived good).'}</p></div>
    <p class="muted">Price history is not tracked in this simulation, so no price chart is shown.</p>
    <div class="btn-row"><button type="button" class="btn btn-gold" data-action="close-modal">Close</button></div>`,
    { kind: 'good' });
}

/* ---------------- legibility: summary strips, scorecard, tooltips ----------------
   Round 4 (Ian: "it is hard to know how I am doing... tooltips should be
   plenty"). Every panel opens with its key numbers; every stat chip
   carries a data-tip explanation shown on hover (laptop) or tap (phone). */
function statSnap(player) {
  const st = stats(player); const n = nationState(player);
  return { day: G.state.day, gdp: st.gdp, treasury: st.treasury, pop: st.pop,
    prestige: st.prestige, radicals: pct(st.radicals), literacy: pct(st.literacy),
    sol: st.sol, brigades: st.brigades };
}
function trendArrow(player, key, invert = false) {
  const hist = G.statHistory[player] || [];
  const past = [...hist].reverse().find((h) => G.state.day - h.day >= 300);
  if (!past) return '';
  const now = statSnap(player)[key]; const diff = now - past[key];
  if (!isNum(diff) || Math.abs(diff) < 0.05) return ' <span class="trend flat" title="vs a year ago">→</span>';
  const good = invert ? diff < 0 : diff > 0;
  return ` <span class="trend ${good ? 'pos' : 'neg'}" title="vs a year ago (${diff > 0 ? '+' : ''}${fmt(diff, 1)})">${diff > 0 ? '▲' : '▼'}</span>`;
}
function recordStatHistory() {
  if (!G.state || G.state.day - G.lastStatSnapDay < 30) return;
  G.lastStatSnapDay = G.state.day;
  const player = focusNation(); if (!player) return;
  (G.statHistory[player] ||= []).push(statSnap(player));
  if (G.statHistory[player].length > 40) G.statHistory[player].shift();
}
const TIPS = {
  treasury: 'Treasury — cash in £k. Taxes, tariffs and dividends fill it; wages, construction, upkeep and interest drain it. Negative means debt and default risk.',
  gdp: 'GDP — total value your economy produces. It grows with population, factories, railways and market access; it is the base your taxes draw on.',
  prestige: 'Prestige — international standing from industry, military might, colonies and won wars. Top eight nations are Great Powers.',
  pop: 'Population in thousands, across all your provinces. More people = more workers, soldiers and taxpayers.',
  radicals: 'Radicals — share of pops who want the system changed by force. High radicals mean movements, strikes and revolutions. Lower standard of living, discrimination and repression raise it.',
  literacy: 'Literacy — share who can read. Drives research speed and qualification for clerk/engineer/officer jobs. Schools raise it slowly.',
  sol: 'Standard of living — how well pops meet their needs (food, clothes, furniture, luxuries). Higher SoL = loyalists and growth; falling SoL = radicals.',
  balance: 'Weekly balance — treasury change per week at current taxes and spending. Watch the sign, not just the treasury.',
  legitimacy: 'Legitimacy — how accepted your government is. Low legitimacy stalls law enactment and feeds movements.',
  infamy: 'Infamy — how threatening you look. Unjustified wars and annexations raise it; past 25 the Great Powers may contain you by force.',
  brigades: 'Brigades — 3,000-man regiments drawn from soldier pops. Casualties kill real pops and drain your workforce.',
  org: 'Organisation — how long an army can fight before routing. Recovers when supplied and stationary; collapses in battle.',
  relations: 'Relations run −200 (hostile) to +200 (allied in spirit). Diplomatic focus raises them +2/month; gifts +15 at once; pacts and shared enemies help.',
  focus: 'Diplomatic focus — your envoys court one nation at a time: relations +2/month up to +100, costing £2k/month. Switching is free but the new mission needs a month to set up.',
};
function statChip(label, value, tipKey, extra = '') {
  const tip = TIPS[tipKey] || tipKey || '';
  return `<span class="stat-chip" tabindex="0" data-tip="${esc(tip)}"><span class="stat-label">${esc(label)}</span> <b>${value}</b>${extra}</span>`;
}
function summaryStrip(player, items) {
  return `<div class="summary-strip" role="group" aria-label="Summary">${items.join('')}</div>`;
}
function scorecardHtml(player) {
  const st = stats(player); const n = nationState(player);
  const rank = rankings().find((r) => r.id === player)?.rank ?? '—';
  const tier = rank <= 8 ? 'Great Power' : rank <= 16 ? 'Major power' : 'Minor power';
  const bal = st.weeklyBalance;
  // Round 5: the politics headline is the angriest powerful interest
  // group, not the bare radical share (that is the secondary chip).
  const angry = Object.entries(n.igs || {}).filter(([ig]) => getOf(data().INTEREST_GROUPS, ig))
    .map(([ig, e]) => ({ ig, approval: e.approval || 0, clout: e.clout || 0,
      score: Math.max(0, -(e.approval || 0)) * (e.clout || 0) }))
    .sort((a, b) => b.score - a.score)[0];
  const angryName = angry ? (getOf(data().INTEREST_GROUPS, angry.ig)?.name || titleCase(angry.ig)) : null;
  const politicsVerdict = angry && angry.approval <= -15 && angry.clout >= 12
    ? `${angryName} ${angry.approval <= -25 ? 'furious' : 'angry'} (${fmtSigned(angry.approval)}, clout ${fmt(angry.clout)}%)`
    : angry && angry.approval < -4 ? `${angryName} unhappy (${fmtSigned(angry.approval)})`
    : 'interest groups calm';
  const verdict = [
    bal < -2 ? 'treasury bleeding' : bal > 2 ? 'treasury growing' : 'budget roughly balanced',
    politicsVerdict,
    warsList().some((w) => [...(w.attackers || []), ...(w.defenders || [])].includes(player)) ? 'at war' : 'at peace',
  ].join(' · ');
  const objectives = (() => { try { return objectivesHtml(); } catch { return ''; } })();
  return `<div class="panel-section scorecard"><h3>How ${esc(nationName(player))} is doing</h3>
    <div class="scorecard-verdict">Rank <b>#${rank}</b> (${tier}) — ${esc(verdict)}.</div>
    ${summaryStrip(player, [
      statChip('GDP', `£${fmt(st.gdp)}k`, 'gdp', trendArrow(player, 'gdp')),
      statChip('Treasury', `£${fmt(st.treasury)}k`, 'treasury', trendArrow(player, 'treasury')),
      statChip('Balance', `${fmtSigned(bal, 1)}/wk`, 'balance'),
      statChip('Pop', `${fmt(st.pop)}k`, 'pop', trendArrow(player, 'pop')),
      statChip('Prestige', fmt(st.prestige), 'prestige', trendArrow(player, 'prestige')),
      statChip('SoL', fmt(st.sol, 1), 'sol', trendArrow(player, 'sol')),
      ...(angry && angry.approval < 0
        ? [statChip(`Angriest: ${angryName}`, `${fmtSigned(angry.approval)} · clout ${fmt(angry.clout)}%`,
            'The interest group most upset with your rule, weighted by clout. Falling SoL radicalizes its member pops; a furious powerful group drives movements, legitimacy loss and revolution risk. See Interest groups in Politics for its reasons and what would appease it.')]
        : []),
      statChip('Radicals', `${fmt(pct(st.radicals))}%`, 'radicals', trendArrow(player, 'radicals', true)),
      statChip('Literacy', `${fmt(pct(st.literacy))}%`, 'literacy', trendArrow(player, 'literacy')),
      statChip('Brigades', fmt(st.brigades), 'brigades'),
      statChip('Infamy', fmt(n.infamy || 0), 'infamy'),
    ])}
    <p class="muted">Arrows compare with a year ago. Hover or tap any number for what it means and what moves it. A State of the Nation digest lands every January.</p>
  </div>`;
}
/* One tooltip system: hover/focus on laptop, tap on phone. Content is the
   data-tip attribute (plain text, lazy — built with the panel HTML). */
let tipTimer = null;
function showTip(el, x, y) {
  const tip = document.querySelector('#tooltip'); if (!tip || !el?.dataset?.tip) return;
  tip.textContent = el.dataset.tip;
  tip.hidden = false;
  const r = tip.getBoundingClientRect();
  tip.style.left = `${clamp(x + 14, 8, window.innerWidth - r.width - 8)}px`;
  tip.style.top = `${clamp(y + 16, 8, window.innerHeight - r.height - 8)}px`;
}
function hideTip() { const tip = document.querySelector('#tooltip'); if (tip) tip.hidden = true; }
function wireTooltips() {
  if (document.body.dataset.tipsWired) return;
  document.body.dataset.tipsWired = '1';
  const tip = document.createElement('div');
  tip.id = 'tooltip'; tip.hidden = true; tip.setAttribute('role', 'tooltip');
  document.body.appendChild(tip);
  document.addEventListener('mouseover', (e) => {
    const el = e.target.closest?.('[data-tip]');
    clearTimeout(tipTimer);
    if (!el) { hideTip(); return; }
    tipTimer = setTimeout(() => showTip(el, e.clientX, e.clientY), 220);
  });
  document.addEventListener('mouseout', (e) => {
    if (e.target.closest?.('[data-tip]')) { clearTimeout(tipTimer); hideTip(); }
  });
  document.addEventListener('focusin', (e) => {
    const el = e.target.closest?.('[data-tip]');
    if (el) { const r = el.getBoundingClientRect(); showTip(el, r.left, r.bottom); }
  });
  document.addEventListener('focusout', hideTip);
  document.addEventListener('click', (e) => {
    const el = e.target.closest?.('[data-tip]');
    if (el && isCoarsePointer() && !el.closest('[data-action]')) {
      const r = el.getBoundingClientRect(); showTip(el, r.left, r.bottom);
    } else if (!el) hideTip();
  });
  document.addEventListener('scroll', hideTip, true);
  // Map hover: province + army tooltips (fine pointers only).
  let mapTipAt = 0;
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !G.state || G.modalOpen) return;
    const now = performance.now(); if (now - mapTipAt < 90) return; mapTipAt = now;
    const armyEl = e.target.closest?.('[data-army]');
    const provEl = e.target.closest?.('[data-province]');
    const tipEl = document.querySelector('#tooltip'); if (!tipEl) return;
    if (armyEl) {
      const a = armiesList().find((x) => String(x.id) === String(armyEl.dataset.army));
      if (!a) return;
      const brig = a.brigades || [];
      const org = brig.length ? brig.reduce((s, b) => s + (b.org ?? 100), 0) / brig.length : 0;
      tipEl.textContent = `${a.name || 'Army'} — ${nationName(a.nation)}, ${brig.length} brigades in ${prov(a.province).name}, org ${fmt(org)}${a.inBattle ? ', in battle' : ''}${a.move?.path?.length ? `, marching to ${prov(a.move.path[a.move.path.length - 1]).name}` : ''}. Click to select.`;
      tipEl.hidden = false;
      const r = tipEl.getBoundingClientRect();
      tipEl.style.left = `${clamp(e.clientX + 14, 8, window.innerWidth - r.width - 8)}px`;
      tipEl.style.top = `${clamp(e.clientY + 16, 8, window.innerHeight - r.height - 8)}px`;
    } else if (provEl) {
      const p = prov(provEl.dataset.province);
      const cultures = Object.entries(cultureShares(p)).sort((a, b) => b[1] - a[1]).slice(0, 2)
        .map(([c, v]) => `${titleCase(c)} ${fmt(v * 100)}%`).join(', ');
      tipEl.textContent = `${p.name} — ${nationName(p.owner)}, pop ${fmt(p.pop)}k, ${titleCase(p.terrain || '')}${cultures ? `, ${cultures}` : ''}${p.fort ? `, fort ${p.fort}` : ''}${p.port || p.coastal ? ', port' : ''}. Click for the province panel.`;
      tipEl.hidden = false;
      const r = tipEl.getBoundingClientRect();
      tipEl.style.left = `${clamp(e.clientX + 14, 8, window.innerWidth - r.width - 8)}px`;
      tipEl.style.top = `${clamp(e.clientY + 16, 8, window.innerHeight - r.height - 8)}px`;
    } else if (!e.target.closest?.('[data-tip]')) hideTip();
  });
}


/* ---- onboarding: advisor, panel hints, guided steps (round 4) ---- */
const PANEL_HINTS = {
  province: 'What this screen is for: one province in detail — pops, buildings, ownership. Tap provinces on the map to inspect them.',
  economy: 'What this screen is for: are you making money, from what, and what the market does for you. Budget first, sliders second.',
  construction: 'What this screen is for: government queue (your money) and private queue (capitalists building on their own). Buildings sit in a province.',
  politics: 'What this screen is for: how you are doing, interest groups, laws, and decisions. Start with the scorecard.',
  technology: 'What this screen is for: research. Literacy sets the pace; schools are a long investment.',
  military: 'What this screen is for: army stacks (Victoria 2 style), fleets, wars. Defender holds the province; attacker moved in.',
  diplomacy: 'What this screen is for: court one nation with diplomatic focus, propose pacts, start plays. Relations move visibly.',
  ledger: 'What this screen is for: world ranking. Top eight are Great Powers.',
  log: 'What this screen is for: journal objectives, notifications, and the timeline of your century.',
  outliner: 'What this screen is for: warnings, armies, fleets and battles at a glance. Tap a row to jump there.',
};
function panelHintHtml(tab) {
  try {
    if (localStorage.getItem(`pax-hint-${tab}`)) return '';
  } catch { return ''; }
  const text = PANEL_HINTS[tab]; if (!text) return '';
  return `<div class="card panel-hint"><span>${esc(text)}</span>
    <button type="button" class="btn btn-small" data-action="dismiss-hint" data-tab="${esc(tab)}">Got it</button></div>`;
}
function advisorHtml(player) {
  if (isObserver() || !player) return '';
  const n = nationState(player); const st = stats(player);
  const tips = [];
  if (st.weeklyBalance < -1) tips.push(['Budget bleeding', `Balance ${fmtSigned(st.weeklyBalance, 1)}/wk. Raise taxes or trim spending — preview the effect first.`, 'economy']);
  const decisions = (() => { try { return ev().availableDecisions(G.state, player) || []; } catch { return []; } })();
  const avail = decisions.filter((d) => d.ok);
  if (avail.length) tips.push([`${avail.length} decision(s) available`, `Start with “${avail[0].label}” — cost and effects are on the card.`, 'politics']);
  const focus = diplo().diplomaticFocus ? diplo().diplomaticFocus(G.state, player) : null;
  if (!focus) tips.push(['Envoys idle', player === 'WAL' || player === 'MOL'
    ? 'Court the other principality: relations +2/month advances Unite readiness.'
    : 'Set a diplomatic focus to raise relations +2/month with a neighbour.', 'diplomacy']);
  if (!(n.constructionQueue || []).length) tips.push(['Construction idle', 'Queue a building, or watch the investment pool — capitalists build on their own too.', 'construction']);
  // Round 5: warn about the upset interest group, not bare radicals.
  const angryIg = Object.entries(n.igs || {}).filter(([ig]) => getOf(data().INTEREST_GROUPS, ig))
    .map(([ig, e]) => ({ ig, approval: e.approval || 0, clout: e.clout || 0,
      score: Math.max(0, -(e.approval || 0)) * (e.clout || 0), reasons: e.reasons || [] }))
    .sort((a, b) => b.score - a.score)[0];
  if (angryIg && angryIg.approval <= -15 && angryIg.clout >= 12) {
    const name = getOf(data().INTEREST_GROUPS, angryIg.ig)?.name || titleCase(angryIg.ig);
    const worst = angryIg.reasons.find((r) => r.value < 0);
    const mood = angryIg.approval <= -25 ? 'furious' : 'angry';
    tips.unshift([`${name} ${mood} (${fmtSigned(angryIg.approval)})`,
      `${name} ${mood} (${fmtSigned(angryIg.approval)})${worst ? ` over ${worst.label.toLowerCase()}` : ''}, clout ${fmt(angryIg.clout)}% — revolution risk ${fmt(n.revolutionRisk || 0)} and rising if ignored. Politics shows its reasons and what would appease it.`,
      'politics']);
  } else if (pct(st.radicals) > 20) {
    tips.push(['Radicals high', `${fmt(pct(st.radicals))}% of pops are radical. Falling SoL feeds them; rising SoL loyalizes them. Watch which interest groups they stand behind.`, 'politics']);
  }
  // Generals worker (round 5): a leaderless army at war fights at -1 a
  // roll - say so, with the fix, only when a fix is actually available.
  try {
    const atWarNow = warsList().some((w) => [...(w.attackers || []), ...(w.defenders || [])].includes(player));
    const leaderless = armiesList().filter((a) => a.nation === player && !a.general && (a.brigades || []).length);
    if (atWarNow && leaderless.length) {
      const avail = typeof mil().availableGenerals === 'function' ? mil().availableGenerals(G.state, player) : [];
      const promo = promotionStatusOf(player, 'general');
      if (avail.length || promo?.ok) {
        tips.unshift([`${leaderless.length} army stack(s) leaderless at war`,
          `${leaderless[0].name || 'An army'} has no general and fights at -1 to every battle roll. `
          + (avail.length ? `${avail[0].name} is available to assign` : `Promote one from your officer corps for £${fmt(promo.cost)}k`)
          + ' in Military > Generals & admirals.', 'military']);
      }
    }
  } catch { /* advisor must never break the panel */ }
  if (!tips.length) tips.push(['Steady course', 'Check the scorecard, then let time run and watch the journal.', 'politics']);
  return `<div class="panel-section advisor"><h3>What should I do now?</h3>
    ${tips.slice(0, 3).map(([title, body, tab]) => `<div class="advisor-row">
      <div><b>${esc(title)}</b><div class="muted">${esc(body)}</div></div>
      <button type="button" class="btn btn-small" data-action="tab" data-tab="${tab}">Open</button></div>`).join('')}
  </div>`;
}

/* ---------------- politics panel ---------------- */
function objectivesHtml() {
  const player = focusNation();
  const d = nationDef(player);
  const done = new Set(nationState(player).objectivesDone || []);
  const flavor = getOf(ev().NATION_FLAVOR, player);
  const objectives = (Array.isArray(d.objectives) && d.objectives.length)
    ? d.objectives : (flavor?.objectives || []);
  if (!objectives.length) return '<p class="empty-note">No journal objectives for this nation — write your own history.</p>';
  return objectives.map((o) => {
    const id = typeof o === 'string' ? o : o.id;
    const label = typeof o === 'string' ? o : (o.label || o.id);
    let isDone = done.has(id);
    if (!isDone && o && typeof o.check === 'function') {
      try { isDone = !!o.check(G.state, player); } catch { /* ignore */ }
    }
    return `<div class="${isDone ? 'objective-done' : 'objective-open'}">${isDone ? '✓' : '○'} ${esc(label)}</div>`;
  }).join('');
}
function decisionCardHtml(d, player) {
  const costText = d.cost == null ? 'Cost varies — see requirements'
    : d.cost > 0 ? `Costs £${fmt(d.cost)}k` : d.cost < 0 ? `Gains £${fmt(-d.cost)}k` : 'Free';
  const reqs = (d.requirements || []).map((r) =>
    `<li class="${r.met ? 'req-met' : 'req-unmet'}" data-tip="${esc(r.detail || r.label)}">${r.met ? '✓' : '✗'} ${esc(r.label)}${r.detail ? ` <span class="muted">— ${esc(r.detail)}</span>` : ''}</li>`).join('');
  const readiness = d.readiness
    ? `<div class="readiness"><div class="progress"><div style="width:${d.readiness.pct}%"></div></div>
       <span class="muted">Readiness ${d.readiness.pct}%${d.readiness.next ? ` — next: ${esc(d.readiness.next.label)}` : ' — ready!'}</span></div>` : '';
  const missing = (d.requirements || []).filter((r) => !r.met);
  const btnLabel = d.taken ? '✓ Taken' : d.ok ? (d.confirm ? 'Review & take…' : 'Take decision') : `${icon('lock', 12)} Locked`;
  const stateBadge = d.taken ? `<span class="tag state-taken">${icon('check', 11)} Taken</span>`
    : d.ok ? '<span class="tag state-available">Available</span>'
    : `<span class="tag state-locked">${icon('lock', 11)} Locked</span>`;
  return `<div class="card decision-card${d.ok ? ' decision-available' : ''}${d.taken ? ' decision-taken' : ' decision-locked'}" data-decision-card="${esc(d.id)}">
    <h4>${esc(d.label || titleCase(d.id))} ${stateBadge} <span class="tag">${esc(d.category || '')}</span>
      <span class="muted">${esc(costText)} · once only</span></h4>
    ${!d.ok && !d.taken && missing.length ? `<div class="decision-missing">${icon('lock', 12)} Missing: ${missing.map((r) => esc(r.label)).join(' · ')}</div>` : ''}
    ${d.desc ? `<div class="muted">${esc(d.desc)}</div>` : ''}
    ${readiness}
    <div class="decision-cols">
      <div><h5>Requirements</h5><ul class="req-list">${reqs}</ul></div>
      <div><h5>Effects</h5><ul class="fx-list">${(d.effects || []).map((f) => `<li>${esc(f)}</li>`).join('')}</ul></div>
    </div>
    <div class="btn-row"><button type="button" class="btn btn-small ${d.ok ? 'btn-gold' : ''}" data-action="take-decision"
      data-decision="${esc(d.id)}" ${d.ok && !isObserver() ? '' : 'disabled'}
      data-tip="${esc(d.taken ? 'Already taken — decisions are once only.' : d.ok ? 'Take this decision now.' : 'Locked: ' + (d.reason || 'requirements not met — see the checklist above.'))}">${btnLabel}</button>
    ${!d.ok && !d.taken && d.reason ? `<span class="muted decision-lock-reason">${esc(d.reason)}</span>` : ''}</div></div>`;
}
function decisionsHtml() {
  const player = focusNation();
  let list = [];
  if (typeof ev().availableDecisions === 'function') {
    try { list = ev().availableDecisions(G.state, player) || []; } catch { list = []; }
  }
  if (!list.length) return '<p class="empty-note">No decisions for this nation.</p>';
  const q = (G.decisionSearch || '').toLowerCase();
  const cats = ['all', ...new Set(list.map((d) => d.category).filter(Boolean))];
  const filtered = list.filter((d) =>
    (G.decisionFilter === 'all' || d.category === G.decisionFilter)
    && (!q || `${d.label} ${d.desc || ''}`.toLowerCase().includes(q)));
  const unmetCount = (d) => (d.requirements || []).filter((r) => !r.met).length;
  const lockedAll = filtered.filter((d) => !d.ok && !d.taken);
  const groups = [
    ['Available now', filtered.filter((d) => d.ok)],
    ['Almost there — one requirement missing', lockedAll.filter((d) => unmetCount(d) <= 1)],
    ['Locked — requirements not met', lockedAll.filter((d) => unmetCount(d) > 1)],
    ['Taken', filtered.filter((d) => d.taken)],
  ];
  const availCount = list.filter((d) => d.ok).length;
  const nextGoal = list.find((d) => d.readiness && !d.taken)
    || lockedAll.filter((d) => unmetCount(d) <= 1)[0] || list.find((d) => d.ok);
  return `${nextGoal ? `<div class="next-goal-wrap"><h4 class="decision-group">Next goal</h4>${decisionCardHtml(nextGoal, player)}</div>` : ''}
    <p class="muted"><b>${availCount}</b> decision(s) available now, ${list.filter((d) => !d.ok && !d.taken).length} locked, ${list.filter((d) => d.taken).length} taken. Locked cards are greyed with the missing requirement on the face; available cards show cost and effects before you commit.</p>
    <div class="decision-controls">
      <input type="search" data-bind="decision-search" placeholder="Search decisions…" value="${esc(G.decisionSearch || '')}" aria-label="Search decisions">
      <div class="btn-row">${cats.map((c) => `<button type="button" class="btn btn-small${G.decisionFilter === c ? ' active' : ''}" data-action="decision-filter" data-filter="${esc(c)}">${esc(c === 'all' ? 'All' : c)}</button>`).join('')}</div>
    </div>
    ${groups.filter(([, g]) => g.length).map(([label, g]) => label.startsWith('Locked') && !q
      ? `<details class="locked-decisions"><summary class="decision-group">${esc(label)} (${g.length}) — tap to expand</summary>${g.map((d) => decisionCardHtml(d, player)).join('')}</details>`
      : `<h4 class="decision-group">${esc(label)} (${g.length})</h4>${g.map((d) => decisionCardHtml(d, player)).join('')}`).join('')
      || '<p class="empty-note">No decisions match that filter.</p>'}`;
}
function confirmDecisionModal(d, player) {
  openModal(`<h2>${esc(d.label)}</h2>
    <p>${esc(d.desc || '')}</p>
    <div class="decision-cols">
      <div><h5>Requirements</h5><ul class="req-list">${(d.requirements || []).map((r) =>
        `<li class="${r.met ? 'req-met' : 'req-unmet'}">${r.met ? '✓' : '✗'} ${esc(r.label)}${r.detail ? ` <span class="muted">— ${esc(r.detail)}</span>` : ''}</li>`).join('')}</ul></div>
      <div><h5>Effects</h5><ul class="fx-list">${(d.effects || []).map((f) => `<li>${esc(f)}</li>`).join('')}</ul></div>
    </div>
    <p class="muted">This is once only and cannot be undone.${d.cost > 0 ? ` It costs £${fmt(d.cost)}k from the treasury (£${fmt(nationState(player).treasury)}k now).` : ''}</p>
    <div class="btn-row">
      <button type="button" class="btn btn-gold" data-action="confirm-decision" data-decision="${esc(d.id)}">Confirm — ${esc(d.label)}</button>
      <button type="button" class="btn" data-action="close-modal">Cancel</button>
    </div>`);
}
function executeDecision(id) {
  const player = G.state.player;
  const fn = ev().takeDecisionResult;
  if (typeof fn !== 'function') { toast('Decisions are not available.', true); return; }
  const r = fn(G.state, player, id);
  if (!r.ok) {
    toast(`Cannot take ${r.label || 'that decision'}: ${r.msg}`, true);
    refreshAll(); return;
  }
  closeModal();
  toast(`✓ ${r.label}: ${r.msg}`);
  if (r.formed) {
    toast(`🎉 ${nationName(r.formed)} has been proclaimed! You now rule ${nationName(r.formed)}. Check the journal for the next goal.`);
    G.activeTab = 'politics';
  }
  refreshAll();
}

function movementsElectionsSection(player) {
  const n = nationState(player);
  const defs = data().MOVEMENT_DEFS || {};
  const movements = (Array.isArray(n.movements) ? n.movements : [])
    .filter((m) => m && (m.type || m.id))
    .sort((a, b) => (b.strength || 0) - (a.strength || 0));
  const parties = (Array.isArray(n.parties) ? n.parties : [])
    .slice().sort((a, b) => (b.support || 0) - (a.support || 0));
  const votingLaw = n.laws?.voting;
  const votingName = (getOf(data().LAW_GROUPS, 'voting')?.laws || [])
    .find((l) => String(l.id) === String(votingLaw))?.name || titleCase(votingLaw || '');
  const gov = (n.government && typeof n.government === 'object') ? n.government : null;
  const stageLabel = (m) => (sim().STAGE_LABELS?.[m.stage]) || titleCase(m.stage || 'organizing');
  const platformText = (pt) => Object.entries(pt.platform || {})
    .filter(([group, lawId]) => n.laws?.[group] !== lawId)
    .slice(0, 3)
    .map(([group, lawId]) => `${titleCase(group)}: ${titleCase(lawId)}`).join(' · ');
  return `<div class="panel-section"><h3>Movements &amp; elections</h3>
    <dl class="kv">
      <dt>Franchise</dt><dd>${esc(votingName || '—')}</dd>
      <dt>Legitimacy</dt><dd>${isNum(n.legitimacy) ? fmt(n.legitimacy) : '—'}</dd>
      ${gov ? `<dt>Government</dt><dd>${esc(gov.name)}${gov.coalition?.length > 1 ? ' (coalition)' : ''} · ${fmt(gov.share)}% of seats</dd>
      <dt>Elections</dt><dd>every 4 years · next in ~${fmt(Math.max(0, (n.lastElectionDay ?? 0) + 1460 - G.state.day))} days</dd>`
      : `<dt>Elections</dt><dd>${votingLaw === 'no_voting' ? 'none under the current franchise' : 'awaiting first election'}</dd>`}
    </dl>
    ${movements.length ? movements.map((m) => {
      const type = m.type || m.id;
      const def = defs[type] || {};
      return `<div class="card"><h4>${esc(def.name || titleCase(type))}
        <span class="tag ${m.strength >= 65 ? 'hard' : m.strength >= 45 ? '' : 'easy'}">${esc(stageLabel(m))}</span></h4>
        <div class="muted">Demand: <b>${esc(m.demand || def.demand?.label || 'reform')}</b>
        ${isNum(m.target) ? ` · pressure target ${fmt(m.target)}` : ''}${m.repression > 2 ? ` · repression backlash ${fmt(m.repression)}` : ''}</div>
        ${def.desc ? `<div class="muted">${esc(def.desc)}</div>` : ''}
        ${barRow('Strength', clamp(m.strength || 0, 0, 100), fmt(m.strength || 0), m.strength >= 65 ? 'bad' : '')}
        <div class="btn-row">
          <button type="button" class="btn btn-small btn-gold" data-action="movement-response" data-movement="${esc(type)}" data-response="concede"${obsAttr()}
            title="Enact the demand (at once in a crisis), pay compensation, calm the streets">Concede</button>
          <button type="button" class="btn btn-small btn-danger" data-action="movement-response" data-movement="${esc(type)}" data-response="repress"${obsAttr()}
            title="Police, troops and prisons: strength falls now, radicalism and backlash rise">Repress</button>
          <button type="button" class="btn btn-small" data-action="movement-response" data-movement="${esc(type)}" data-response="ignore"${obsAttr()}
            title="Free today; the movement grows faster tomorrow">Ignore</button>
        </div></div>`;
    }).join('')
    : `<p class="muted">No organised political movement yet. Radical pops: <b>${fmt(pct(n.radicals))}%</b> —
      movements grow from conditions: radicals, low standard of living, literacy, unhappy interest
      groups, discrimination and slavery.</p>`}
    ${parties.length ? `<h4>Parties</h4>${parties.map((pt) => `<div class="card">
      <h4>${esc(pt.name || titleCase(pt.id))} <span class="muted">${fmt(pt.support, 1)}%</span>
      ${pt.inGovernment ? '<span class="tag easy">government</span>' : '<span class="tag">opposition</span>'}</h4>
      ${barRow('Support', clamp(pt.support || 0, 0, 100), fmt(pt.support, 1) + '%', pt.inGovernment ? 'good' : '')}
      ${platformText(pt) ? `<div class="muted">Platform vs current law: ${esc(platformText(pt))}. Government platforms bend law-enactment support.</div>` : ''}
    </div>`).join('')}` : ''}
  </div>`;
}
function companiesSection(player) {
  const n = nationState(player);
  const all = entriesOf(data().COMPANIES);
  if (!all.length) return '';
  let detailed = [];
  if (typeof sim().companiesOf === 'function') {
    try { detailed = sim().companiesOf(G.state, player) || []; } catch { detailed = []; }
  }
  const chartered = new Map(detailed.map((c) => [c.id, c]));
  const eligible = all.filter(([cid, comp]) => (comp.nations || []).includes(player));
  if (!eligible.length && !detailed.length) return '';
  const year = G.state.date?.y ?? 1836;
  return `<div class="panel-section"><h3>Chartered companies (${detailed.length}/3)</h3>
    ${detailed.length ? detailed.map((c) => `<div class="card"><h4>${esc(c.name)}
      <span class="muted">level ${fmt(c.state?.level || 1)} · HQ ${esc(prov(c.state?.hq).name)}</span></h4>
      <div class="muted">${esc(c.desc || '')}</div>
      ${barRow('Prosperity', clamp(c.state?.prosperity || 0, 0, 100), fmt(c.state?.prosperity || 0), (c.state?.prosperity || 0) > 62 ? 'good' : '')}
      <div class="muted">Throughput +${fmt((c.effect?.throughput || 0) * 100, 1)}% on ${(c.buildings || []).map(titleCase).join(', ')}
        · dividends £${fmt(c.effect?.dividendPerMonth || 0, 1)}k/mo${c.detail?.note ? ` · ${esc(c.detail.note)}` : ''}</div>
      <div class="btn-row"><button type="button" class="btn btn-small" data-action="expand-company"
        data-company="${esc(c.id)}" ${(c.state?.level || 1) >= 5 ? 'disabled' : obsAttr()}>Expand company</button></div>
    </div>`).join('') : '<p class="empty-note">No chartered companies. Prosperity follows the industry they serve; expansion multiplies the effect.</p>'}
    ${eligible.filter(([cid]) => !chartered.has(cid)).map(([cid, comp]) => `<div class="card">
      <h4>${esc(comp.name)} <span class="muted">charter £${fmt(comp.cost)}k${year < comp.year ? ` · from ${comp.year}` : ''}</span></h4>
      <div class="muted">${esc(comp.desc || '')}</div>
      <div class="btn-row"><button type="button" class="btn btn-small btn-gold" data-action="charter-company"
        data-company="${esc(cid)}" ${year < comp.year || detailed.length >= 3 ? 'disabled' : obsAttr()}>Charter</button></div>
    </div>`).join('')}
  </div>`;
}

function politicsPanel() {
  const player = focusNation();
  const n = nationState(player);
  const enact = n.lawEnactment;
  const lawGroups = entriesOf(data().LAW_GROUPS).map(([gid, group]) => {
    const current = n.laws?.[gid];
    const laws = Array.isArray(group.laws) ? group.laws : entriesOf(group.laws).map(([id, l]) => ({ id, ...l }));
    return `<div class="card"><h4>${esc(group.name || titleCase(gid))}</h4>
      ${laws.map((law) => {
        const isCurrent = String(current) === String(law.id);
        const support = Object.entries(law.igSupport || {})
          .map(([ig, v]) => `${titleCase(ig)} ${fmtSigned(v)}`).join(' · ');
        const effects = typeof law.effects === 'string' ? law.effects
          : Object.entries(law.effects || {}).map(([k, v]) => `${titleCase(k)} ${fmtSigned(v)}`).join(' · ');
        return `<div style="margin:.45rem 0">
          <b>${esc(law.name || titleCase(law.id))}</b>${isCurrent ? ' <span class="tag easy">current</span>' : ''}
          ${effects ? `<div class="muted">${esc(effects)}</div>` : ''}
          ${support ? `<div class="muted">IG support: ${esc(support)}</div>` : ''}
          ${isCurrent ? '' : `<div class="btn-row"><button type="button" class="btn btn-small" data-action="enact-law"
            data-group="${esc(gid)}" data-law="${esc(law.id)}" ${enact ? 'disabled title="Another law is being enacted"' : obsAttr()}>Enact</button></div>`}
        </div>`;
      }).join('')}
    </div>`;
  }).join('');
  // Round 5: politics leads with the interest groups. Cards sorted by
  // anger x clout; approval is a sum of named reasons (politics.js
  // igApprovalBreakdown); radicals/loyalists are secondary stats.
  const report = (() => {
    try { return typeof sim().igReport === 'function' ? sim().igReport(G.state, player) : null; }
    catch { return null; }
  })();
  const chainTip = 'The chain: falling standard of living radicalizes pops; radical pops behind a powerful, furious interest group become movements, legitimacy loss and revolution risk. Rising SoL loyalizes pops and calms their group. Appease an angry group with the laws it wants, lower taxes, or better lives for its members.';
  const reasonRow = (r) => `<div class="ig-reason ${r.value < 0 ? 'ig-neg' : 'ig-pos'}">
      <span>${esc(r.label)}</span><b>${fmtSigned(r.value, 1)}</b></div>`;
  const igCards = report?.cards?.length ? report.cards.map((c) => {
    const upset = c.reasons.filter((r) => r.value < 0).slice(0, 3);
    const happy = c.reasons.filter((r) => r.value > 0).slice(0, 2);
    const shown = c.approval < 0 ? [...upset, ...happy.slice(0, 1)] : [...happy, ...upset.slice(0, 1)];
    const appease = (c.appeasement || [])[0];
    const barPct = clamp((c.approval + 60) / 120 * 100, 0, 100);
    return `<div class="card ig-card${c.approval <= -15 && c.clout >= 12 ? ' ig-card-danger' : ''}">
      <div class="ig-head"><b>${esc(c.name)}</b>
        <span class="tag ig-mood-${esc(c.mood.toLowerCase())}">${esc(c.mood)} ${fmtSigned(c.approval)}</span></div>
      ${(c.ideologies || []).length ? `<div class="ig-ideologies">${c.ideologies.map((t) => `<span class="ig-ideology">${esc(t)}</span>`).join('')}</div>` : ''}
      <div class="ig-clout-row" tabindex="0" data-tip="${esc(`Clout ${fmt(c.clout)}% — political weight in lawmaking and unrest. It drifts with the group's member professions and wealth.`)}">
        <span class="ig-bar-label">Clout</span>
        <span class="ig-clout-bar"><span class="ig-clout-fill" style="width:${clamp(c.clout, 0, 100).toFixed(1)}%"></span></span>
        <b>${fmt(c.clout)}%</b></div>
      <div class="ig-clout-row" tabindex="0" data-tip="${esc(`Approval ${fmtSigned(c.approval)} = the reasons below added up. Below -15 with real clout, a group starts organizing movements against you.`)}">
        <span class="ig-bar-label">Approval</span>
        <span class="ig-approval-bar"><span class="ig-approval-zero"></span>
          <span class="ig-approval-fill ${c.approval < 0 ? 'ig-fill-neg' : 'ig-fill-pos'}"
            style="${c.approval < 0
              ? `left:${barPct.toFixed(1)}%;width:${(50 - barPct).toFixed(1)}%`
              : `left:50%;width:${(barPct - 50).toFixed(1)}%`}"></span></span>
        <b class="${c.approval < 0 ? 'ig-neg' : 'ig-pos'}">${fmtSigned(c.approval)}</b></div>
      <div class="ig-stats muted">Members <b>${fmt((c.stats?.share || 0) * 100)}%</b> of pops
        · member SoL <b>${fmt(c.stats?.sol || 0, 1)}</b> · radicals among members <b>${fmt(c.stats?.radicals || 0)}%</b></div>
      ${shown.length ? `<div class="ig-reasons">${shown.map(reasonRow).join('')}</div>` : ''}
      ${appease ? `<div class="ig-appease muted">Appease: ${appease.kind === 'law'
          ? `<b>${esc(appease.lawName)}</b> instead of ${esc(appease.fromName || 'current law')}`
          : `<b>${esc(appease.label)}</b>`} <span class="ig-pos"><b>${fmtSigned(appease.delta, 1)} approval</b></span>
        ${appease.kind === 'law' ? `<button type="button" class="btn btn-small" data-action="enact-law"
          data-group="${esc(appease.group)}" data-law="${esc(appease.lawId)}"
          ${enact ? 'disabled title="Another law is being enacted"' : obsAttr()}>Enact</button>` : ''}</div>` : ''}
    </div>`;
  }).join('') : '<p class="empty-note">Interest groups form as your society develops.</p>';
  const risk = report ? report.revolutionRisk : (n.revolutionRisk || 0);
  const igSection = `<div class="panel-section"><h3>Interest groups — who is upset, and why</h3>
    <div class="ig-risk-strip" tabindex="0" data-tip="${esc(chainTip)}">
      <span>Revolution risk <b class="${risk >= 30 ? 'ig-neg' : risk >= 15 ? '' : 'ig-pos'}">${fmt(risk)}</b></span>
      <span class="muted">radical pops ${fmt(pct(n.radicals))}% · loyalists ${fmt(pct(n.loyalists))}% · legitimacy ${fmt(n.legitimacy ?? '—')}</span>
    </div>
    <p class="muted">${esc(chainTip)}</p>
    ${igCards}
  </div>`;
  return panelShell('Politics', `${esc(nationDef(player).leader || '')}${nationDef(player).govType ? ' · ' + esc(nationDef(player).govType) : ''}`,
    `
    ${advisorHtml(player)}
    <div class="ig-layout"><div class="ig-layout-grid">
      <div class="ig-col-main">${igSection}</div>
      <div class="ig-col-side">
        ${scorecardHtml(player)}
        <div class="panel-section"><h3>Journal — objectives</h3>${objectivesHtml()}</div>
        ${movementsElectionsSection(player)}
      </div>
    </div></div>
    ${summaryStrip(player, [
      statChip('Legitimacy', fmt(n.legitimacy ?? '—'), 'legitimacy'),
      statChip('Revolution risk', fmt(risk), chainTip),
      statChip('Radicals', `${fmt(pct(n.radicals))}%`, 'radicals', trendArrow(player, 'radicals', true)),
      statChip('Literacy', `${fmt(pct(n.literacy))}%`, 'literacy', trendArrow(player, 'literacy')),
      statChip('Decisions ready', fmt((() => { try { return ev().availableDecisions(G.state, player).filter((d) => d.ok).length; } catch { return '—'; } })()), 'Decisions whose requirements are all met right now. See the Decisions section below.'),
    ])}
    ${leaderBioHtml(player)}
    ${worldSystemsSection(player)}
    ${companiesSection(player)}
    <div class="panel-section"><h3>Decisions</h3>${decisionsHtml()}</div>
    ${enact ? `<div class="panel-section"><h3>Enacting</h3><div class="card selected-card">
      <h4>${esc(titleCase(enact.lawId || ''))}</h4>
      <div class="progress"><div style="width:${pct(enact.progress).toFixed(1)}%"></div></div>
      <div class="muted">${fmt(pct(enact.progress))}% · support ${fmt(pct(enact.support))}% — powerful opponents can stall or radicalise.</div>
    </div></div>` : ''}
    <div class="panel-section"><h3>Laws</h3>${lawGroups || '<p class="empty-note">No law data.</p>'}</div>`);
}
/* ---------------- technology panel ---------------- */
function technologyPanel() {
  const player = focusNation();
  const n = nationState(player);
  const researched = new Set(n.techs || []);
  const current = n.research;
  const cats = [['production', 'Production'], ['military', 'Military'], ['society', 'Society']];
  // Tier = prerequisite depth; rendered as a tree (tier columns with
  // connectors on laptop, stacked tier list on phone; see .tech-tree CSS).
  const tierOf = (tid, seen = new Set()) => {
    if (seen.has(tid)) return 0; seen.add(tid);
    const t = getOf(data().TECHS, tid);
    const pr = (Array.isArray(t?.prereq) ? t.prereq : t?.prereq ? [t.prereq] : []);
    return pr.length ? 1 + Math.max(...pr.map((x) => tierOf(x, seen))) : 0;
  };
  const sections = cats.map(([cat, label]) => {
    const techs = entriesOf(data().TECHS).filter(([, t]) => (t.category || 'production') === cat);
    if (!techs.length) return '';
    const byTier = new Map();
    for (const [tid, t] of techs) {
      const tier = tierOf(tid);
      if (!byTier.has(tier)) byTier.set(tier, []);
      byTier.get(tier).push([tid, t]);
    }
    const tiers = [...byTier.entries()].sort((a, b) => a[0] - b[0]).map(([tier, list]) => `
      <div class="tech-tier"><div class="tech-tier-label">Tier ${tier + 1}</div>
      ${list.map(([tid, t]) => {
        const done = researched.has(tid);
        const prereqs = (Array.isArray(t.prereq) ? t.prereq : t.prereq ? [t.prereq] : []);
        const available = !done && prereqs.every((x) => researched.has(x));
        const isCurrent = current && String(current.id) === String(tid);
        const progressPct = isCurrent && isNum(t.cost) && t.cost > 0
          ? clamp((current.progress || 0) / t.cost * 100, 0, 100) : 0;
        const effects = typeof t.effects === 'string' ? t.effects
          : Object.entries(t.effects || {}).map(([k, v]) => `${titleCase(k)} ${fmtSigned(v)}`).join(' · ');
        return `<div class="tech-node${done ? ' tech-done' : ''}${isCurrent ? ' selected-card' : ''}${!available && !done ? ' tech-locked' : ''}"
          data-tip="${esc([t.desc || '', effects, prereqs.length ? 'Requires: ' + prereqs.map((x) => getOf(data().TECHS, x)?.name || titleCase(x)).join(', ') : ''].filter(Boolean).join(' — '))}">
          <b>${done ? '✓ ' : available || isCurrent ? '' : '🔒 '}${esc(t.name || titleCase(tid))}</b>
          <span class="muted">cost ${fmt(t.cost)}${effects ? ' · ' + esc(effects) : ''}</span>
          ${isCurrent ? `<div class="progress"><div style="width:${progressPct.toFixed(1)}%"></div></div>
            <span class="muted">Researching — ${fmt(progressPct)}%</span>` : ''}
          ${!done && !isCurrent ? `<button type="button" class="btn btn-small" data-action="research"
            data-tech="${esc(tid)}" ${available ? obsAttr() : 'disabled title="Prerequisites not met"'}>Research</button>` : ''}
        </div>`;
      }).join('')}</div>`).join('');
    return `<div class="panel-section"><h3>${label}</h3><div class="tech-tree">${tiers}</div></div>`;
  }).join('');
  return panelShell('Technology',
    current ? `Researching ${esc(getOf(data().TECHS, current.id)?.name || titleCase(current.id))} · literacy ${fmt(pct(n.literacy))}% (research speed)` : `No active research — pick one below · literacy ${fmt(pct(n.literacy))}%`,
    summaryStrip(player, [statChip('Literacy', `${fmt(pct(n.literacy))}%`, 'literacy', trendArrow(player, 'literacy')), statChip('Researched', fmt(researched.size), 'Technologies completed. Prerequisites unlock later techs; neighbours diffuse ideas to you.'), statChip('Current', current ? esc(getOf(data().TECHS, current.id)?.name || titleCase(current.id)) : 'none', 'Research in progress. Literacy and universities set the pace.')]) +
    sections || '<p class="empty-note">No technology data.</p>');
}

/* ---------------- military panel ---------------- */
function generalOptions(army) {
  let generals = [];
  if (typeof mil().availableGenerals === 'function') {
    try {
      const r = mil().availableGenerals(G.state, army.nation);
      if (Array.isArray(r)) generals = r.map((g) => (typeof g === 'string' ? { id: g, ...getOf(data().GENERALS, g) } : g));
    } catch { generals = []; }
  }
  if (!generals.length && typeof mil().availableGenerals !== 'function') {
    // Fallback only when the military module is absent: an empty pool is a
    // real answer (Wallachia 1836, Britain after Raglan), not a cue to
    // resurrect the dead. Era gate both ends regardless.
    const year = G.state?.date?.y ?? 1836;
    generals = entriesOf(data().GENERALS)
      .filter(([, g]) => (!g.nation || g.nation === army.nation ||
          (g.nations || []).includes(army.nation))
        && year >= Math.max(g.from || 1836, (g.born || 0) + 18)
        && (!g.died || year <= g.died))
      .map(([id, g]) => ({ id, ...g }));
  }
  if (army.general && !generals.some((g) => String(g.id) === String(army.general))) {
    generals.unshift(commanderDetailOf(army.general) || { id: army.general, ...getOf(data().GENERALS, army.general) });
  }
  return generals;
}
/* ---- generals & admirals (round 5): roster, promotion, locked era list.
   Options for the army/fleet pickers carry commanderDetail() stats
   (age, four traits, numeric effects, current assignment) so the
   custom picker rows can show them; no native select element here. ---- */
function commanderDetailOf(id) {
  if (!id) return null;
  try {
    if (typeof mil().commanderDetail === 'function') return mil().commanderDetail(G.state, id);
  } catch { /* fall through */ }
  const g = getOf(data().GENERALS, id) || getOf(data().ADMIRALS, id) || G.state?.generals?.[id];
  return g ? { id, ...g, traits: { attack: g.attack || 0, defense: g.defense || 0, maneuver: g.maneuver || 0, logistics: g.logistics || 0 } } : null;
}
function commanderName(id) {
  return commanderDetailOf(id)?.name || id || 'none';
}
function genTraitText(g) {
  const t = g?.traits || {};
  return `atk ${fmtSigned(t.attack || 0)} · def ${fmtSigned(t.defense || 0)} · manoeuvre ${fmtSigned(t.maneuver || 0)} · logistics ${fmtSigned(t.logistics || 0)}`;
}
function genEffectsText(g) {
  const e = g?.effects;
  if (!e) return '';
  return g.kind === 'admiral'
    ? `fleet power ${fmtSigned(e.fleetPowerPct)}%`
    : `battle roll ${fmtSigned(e.attackRoll)} attacking / ${fmtSigned(e.defenseRoll)} defending · march ${fmtSigned(e.marchPct)}% · org recovery ${fmtSigned(e.orgRecoveryPct)}%`;
}
function genRosterCard(g, player) {
  const kind = g.kind || 'general';
  const assignedName = kind === 'admiral' ? g.assignedFleetName : g.assignedArmyName;
  const assignedId = kind === 'admiral' ? g.assignedFleetId : g.assignedArmyId;
  // One-tap assign target: largest leaderless army/fleet.
  const target = !assignedId && !isObserver() ? (kind === 'admiral'
    ? fleetsList().filter((f) => f.nation === player && !f.admiral)
      .sort((a, b) => (b.ships || 0) - (a.ships || 0))[0]
    : armiesList().filter((a) => a.nation === player && !a.general && (a.brigades || []).length)
      .sort((a, b) => (b.brigades || []).length - (a.brigades || []).length)[0]) : null;
  return `<div class="card gen-card">
    <h4>${kind === 'admiral' ? '⚓' : '★'} ${esc(g.name)}
      <span class="muted">${g.generic ? 'promoted' : 'named'}${isNum(g.age) ? ` · age ${fmt(g.age)}` : ''} · ${esc(g.trait || '')}</span>
      <span class="tag ${assignedName ? 'easy' : ''}">${assignedName ? esc(assignedName) : 'unassigned'}</span></h4>
    <div class="gen-traits">${esc(genTraitText(g))}</div>
    <div class="muted">${esc(genEffectsText(g))}</div>
    <div class="btn-row">
      ${target ? `<button type="button" class="btn btn-small btn-gold" data-action="${kind === 'admiral' ? 'adm-assign' : 'gen-assign'}"
        data-general="${esc(g.id)}" data-unit="${esc(target.id)}"${obsAttr()}>Assign to ${esc(target.name || (kind === 'admiral' ? 'fleet' : 'army'))}</button>` : ''}
      ${assignedId ? `<button type="button" class="btn btn-small" data-action="${kind === 'admiral' ? 'adm-relieve' : 'gen-relieve'}"
        data-unit="${esc(assignedId)}"${obsAttr()}>Relieve</button>` : ''}
    </div>
  </div>`;
}
function genLockedRows(list, kind) {
  if (!list.length) return '';
  const year = G.state?.date?.y ?? 1836;
  return `<h4 class="gen-locked-head">Named ${kind}s not yet available</h4>
    ${list.map((g) => `<div class="gen-locked-row">
      <span><b>${esc(g.name)}</b> <span class="muted">${esc(genTraitText(g))}${g.trait ? ` · ${esc(g.trait)}` : ''}</span></span>
      <span class="muted">${year > (g.died || 9999) ? `died ${g.died}` : `available ${g.availableYear}`} — ${esc(g.unavailableReason || '')}</span>
    </div>`).join('')}`;
}
function generalsSection(player) {
  let roster = null;
  try {
    if (typeof mil().commanderRoster === 'function') roster = mil().commanderRoster(G.state, player);
  } catch { roster = null; }
  if (!roster) return '';
  const gp = roster.promotion.general, ap = roster.promotion.admiral;
  const pool = gp.pool;
  const promoBlock = (status, kind, action) => `
    <div class="gen-promo">
      <button type="button" class="btn btn-small btn-gold" data-action="${action}"
        ${status.ok ? obsAttr() : `disabled title="${esc(status.reasons[0] || '')}"`}>
        Promote ${kind} — £${fmt(status.cost)}k</button>
      <span class="muted">${fmt(status.count.total)}/${fmt(status.cap)} ${kind}s
        (${fmt(status.count.named)} named + ${fmt(status.count.promoted)} promoted)
        ${status.cooldownDaysLeft ? `· cooldown ${fmt(status.cooldownDaysLeft)} days` : `· ${fmt(status.cooldownDays)}-day cooldown between promotions`}</span>
      ${status.ok ? '' : `<div class="gen-blocked">${status.reasons.map(esc).join('<br>')}</div>`}
    </div>`;
  return `<div class="panel-section gen-section"><h3>Generals &amp; admirals</h3>
    <p class="gen-how"><b>How to get more:</b> promote a commander from your officer corps
      (money + a 180-day staff-college cooldown, capped by army size), or wait for named
      commanders below to take up their commissions in their era. Assign them from each
      army/fleet card. <b>No general means -1 to every battle roll</b> — worse than even a
      mediocre promoted general.</p>
    <div class="muted">Officer corps: <b>${fmt(pool.officers * 1000)} officers</b> ·
      quality <b>${esc(pool.qualityLabel)}</b> (promoted traits average about ${fmt(pool.expectedTrait, 1)} of 4) ·
      literacy ${fmt(pool.literacy)}% · barracks ${fmt(pool.barracks)} · universities ${fmt(pool.universities)}.
      Literacy, barracks, universities, Army Professionalism / General Staff and a professional
      army law all raise promoted quality; named greats are usually better still.</div>
    ${promoBlock(gp, 'general', 'promote-general')}
    ${roster.generals.length ? roster.generals.map((g) => genRosterCard(g, player)).join('')
      : '<p class="empty-note">No generals yet. Promote one above — your armies fight at -1 a roll until you do.</p>'}
    ${genLockedRows(roster.lockedGenerals, 'general')}
    <h4 class="gen-locked-head">Admirals</h4>
    ${promoBlock(ap, 'admiral', 'promote-admiral')}
    ${roster.admirals.length ? roster.admirals.map((g) => genRosterCard(g, player)).join('')
      : '<p class="empty-note">No admirals. A promoted admiral adds fleet power; assign from the fleet card.</p>'}
    ${genLockedRows(roster.lockedAdmirals, 'admiral')}
  </div>`;
}
function admiralOptions(fleet) {
  let admirals = [];
  try {
    if (typeof mil().availableAdmirals === 'function') admirals = mil().availableAdmirals(G.state, fleet.nation) || [];
  } catch { admirals = []; }
  if (fleet.admiral && !admirals.some((g) => String(g.id) === String(fleet.admiral))) {
    const cur = commanderDetailOf(fleet.admiral);
    if (cur) admirals.unshift(cur);
  }
  return admirals;
}
function promotionStatusOf(player, kind) {
  try {
    if (typeof mil().promotionStatus === 'function') return mil().promotionStatus(G.state, player, kind);
  } catch { /* ignore */ }
  return null;
}
// The "promote" pseudo-option shared by army/fleet pickers: value
// '__promote__' is handled in the bind handler, never assigned as an id.
function genPromoteOption(player, kind) {
  const st = promotionStatusOf(player, kind);
  if (!st) return null;
  return {
    value: '__promote__', label: `Promote a new ${kind}…`, iconHtml: '＋',
    group: 'Promote from the officer corps',
    detail: `£${fmt(st.cost)}k · ${st.pool.qualityLabel} officer corps, traits ~${fmt(st.pool.expectedTrait, 1)} of 4`,
    stats: [
      { k: 'cost', v: `£${fmt(st.cost)}k` },
      { k: `${kind}s`, v: `${fmt(st.count.total)}/${fmt(st.cap)}` },
      ...(st.cooldownDaysLeft ? [{ k: 'cooldown', v: `${fmt(st.cooldownDaysLeft)}d`, tone: 'neg' }] : []),
    ],
    note: st.ok ? 'Promotes and assigns to this command at once.' : '',
    disabled: !st.ok, disabledReason: st.reasons[0] || '',
    searchText: `promote recruit new ${kind} officer`,
  };
}

function armyCard(a) {
  const player = focusNation();
  const mine = a.nation === player;
  const brigades = a.brigades || [];
  const byType = {};
  for (const b of brigades) byType[b.type] = (byType[b.type] || 0) + 1;
  const strength = brigades.reduce((s, b) => s + (isNum(b.strength) ? b.strength : 3000), 0);
  const org = brigades.length ? brigades.reduce((s, b) => s + (isNum(b.org) ? b.org : 100), 0) / brigades.length : 0;
  const generals = mine ? generalOptions(a) : [];
  const mergeTargets = mine ? armiesList().filter((o) =>
    String(o.id) !== String(a.id) && o.nation === player && String(o.province) === String(a.province)) : [];
  return `<div class="card${String(G.selectedArmy) === String(a.id) ? ' selected-card' : ''}">
    <h4>${esc(a.name || 'Army')} <span class="muted">in ${esc(prov(a.province).name)}${a.inBattle ? ' · ⚔ in battle' : ''}${a.move ? ' · marching' : ''}</span></h4>
    <div class="muted">${Object.entries(byType).map(([t, c]) =>
      `${c}× ${esc(getOf(data().UNIT_TYPES, t)?.name || titleCase(t))}`).join(' · ') || 'no brigades'}
      <br>Strength ${fmt(strength)} men · org ${fmt(org)}${brigades.some((b) => b.reserve) ? ' · includes mobilised reserves' : ''}</div>
    ${barRow('Organisation', org, fmt(org), org < 35 ? 'bad' : 'good')}
    ${mine && frontOrderSetter() ? `<div class="form-grid"><label data-tip="Army orders automate marching only. Battles are Victoria 2 style: hostile stacks fight in a province, defender = side holding it, attacker = side that moved in. Automation never overrides a march you ordered.">Army orders</label>
      <div class="btn-row front-orders">${FRONT_ORDERS.map(([order, label]) =>
        `<button type="button" class="btn btn-small${armyFrontOrder(a) === order ? ' active' : ''}"
          data-action="front-order" data-army="${esc(a.id)}" data-order="${order}"${obsAttr()}
          data-tip="${esc(ARMY_ORDER_TIPS[order])}">${label}</button>`).join('')}
      </div></div>
      <div class="muted">${a.move?.path?.length
        ? `Marching to <b>${esc(prov(a.move.path[a.move.path.length - 1]).name)}</b>${a._orderReason ? ` — staff order: ${esc(a._orderReason)}` : ' — your order'}`
        : armyFrontOrder(a) === 'hold' ? `Holding position in ${esc(prov(a.province).name)}, entrenchment ${fmt(a.entrenchment || 0)}`
        : armyFrontOrder(a) === 'manual' ? 'Awaiting your orders.'
        : `Staff order: ${esc(titleCase(armyFrontOrder(a)))} — will march when a target appears.`}</div>`
      : mine && a.frontOrder ? `<div class="muted">Army order: ${esc(titleCase(a.frontOrder))}</div>` : ''}
    ${mine ? `<div class="form-grid"><label>General</label>
      ${pickerHtml({ key: `general:${a.id}`, bind: 'general', attrs: { army: a.id },
        label: `General for ${a.name || 'army'}`, value: a.general || '',
        disabled: isObserver(), disabledReason: OBSERVER_MSG,
        options: [
          { value: '', label: '— none —', iconHtml: '☆', detail: 'no commander: -1 to every battle roll',
            note: 'Leaderless armies fight at -1 to every daily battle roll. Promote a general from the officer corps (below) or assign a named one.' },
          ...generals.map((g) => {
            const def = { ...getOf(data().GENERALS, g.id), ...g };
            const tr = def.traits || { attack: def.attack || 0, defense: def.defense || 0, maneuver: def.maneuver || 0, logistics: def.logistics || 0 };
            const year = G.state?.date?.y ?? 1836;
            const commanding = armiesList().find((o) =>
              String(o.general) === String(g.id) && String(o.id) !== String(a.id));
            const here = String(a.general) === String(g.id);
            return {
              value: g.id, label: def.name || titleCase(g.id), iconHtml: '★',
              group: commanding ? 'Commanding another army' : 'Available',
              detail: [def.generic ? 'promoted' : 'named', def.trait,
                `atk ${fmtSigned(tr.attack)} · def ${fmtSigned(tr.defense)} · man ${fmtSigned(tr.maneuver)} · log ${fmtSigned(tr.logistics)}`]
                .filter(Boolean).join(' · '),
              stats: [
                { k: 'attack', v: fmtSigned(tr.attack), tone: tr.attack >= 4 ? 'pos' : tr.attack < 0 ? 'neg' : '' },
                { k: 'defence', v: fmtSigned(tr.defense), tone: tr.defense >= 4 ? 'pos' : tr.defense < 0 ? 'neg' : '' },
                { k: 'manoeuvre', v: fmtSigned(tr.maneuver) },
                { k: 'logistics', v: fmtSigned(tr.logistics) },
                ...(isNum(def.born) ? [{ k: 'age', v: fmt(year - def.born) }] : []),
                { k: 'army', v: here ? 'this army' : commanding ? (commanding.name || 'another army') : 'unassigned' },
              ],
              note: [commanding ? `Taking him leaves ${commanding.name || 'that army'} leaderless.` : '',
                def.effects ? `Battle roll ${fmtSigned(def.effects.attackRoll)} atk / ${fmtSigned(def.effects.defenseRoll)} def · march ${fmtSigned(def.effects.marchPct)}% · org recovery ${fmtSigned(def.effects.orgRecoveryPct)}%` : '']
                .filter(Boolean).join(' '),
              searchText: `${def.trait || ''} ${g.id} ${def.generic ? 'promoted' : 'named'}`,
            };
          }),
          genPromoteOption(player, 'general'),
        ].filter(Boolean) })}</div>
    ${a.general ? '' : '<div class="gen-blocked">No general: -1 to every battle roll. Promote one from the picker above or in Generals &amp; admirals below.</div>'}
    <div class="btn-row">
      <button type="button" class="btn btn-small" data-action="select-army" data-army="${esc(a.id)}">Select</button>
      <button type="button" class="btn btn-small" data-action="move-mode" data-army="${esc(a.id)}"${obsAttr()}>Move…</button>
      <button type="button" class="btn btn-small" data-action="split-army" data-army="${esc(a.id)}" ${brigades.length < 2 ? 'disabled' : obsAttr()}>Split half</button>
      ${mergeTargets.map((o) => `<button type="button" class="btn btn-small" data-action="merge-army"
        data-army="${esc(a.id)}" data-other="${esc(o.id)}"${obsAttr()}>Merge ${esc(o.name || 'army')}</button>`).join('')}
    </div>` : `<div class="muted">General: ${esc(a.general ? commanderName(a.general) : 'none (-1 to battle rolls)')}</div>`}
  </div>`;
}
function peaceSelectionFor(war) {
  // Default: all of the focus side's goals selected (the old behaviour).
  if (!G.peaceSelection[war.id]) {
    const player = focusNation();
    const side = war.attackers?.includes(player) ? war.attackers : war.defenders || [];
    G.peaceSelection[war.id] = new Set((war.goals || [])
      .map((g, i) => (side.includes(g.nation) ? i : -1)).filter((i) => i >= 0));
  }
  return G.peaceSelection[war.id];
}
function warCard(w) {
  const player = focusNation();
  const involved = w.attackers?.includes(player) || w.defenders?.includes(player);
  const mySide = w.attackers?.includes(player) ? w.attackers : w.defenders || [];
  const oppSide = mySide === w.attackers ? w.defenders || [] : w.attackers || [];
  const score = isNum(w.score?.[player]) ? w.score[player] : 0;
  const support = warSupportOf(player, w);
  const igSupport = igWarSupport(player, w);
  const occupiedByMe = allProvinces().filter((p) => oppSide.includes(p.owner) && mySide.includes(p.controller));
  const occupiedByThem = allProvinces().filter((p) => mySide.includes(p.owner) && oppSide.includes(p.controller));
  let offer = null;
  if (involved && typeof mil().peaceOffer === 'function') {
    try { offer = mil().peaceOffer(G.state, w.id, player); } catch { offer = null; }
  }
  let peaceTerms = null;
  if (involved && typeof diplo().peaceTerms === 'function') {
    try { peaceTerms = diplo().peaceTerms(G.state, w.id); } catch { peaceTerms = null; }
  }
  const goalCost = (g, i) => {
    const term = peaceTerms?.terms?.find((t) => t.index === i);
    if (term && isNum(term.cost)) return term.cost;
    for (const mod of [diplo(), mil()]) {
      if (typeof mod.goalCost === 'function') {
        try { const c = mod.goalCost(G.state, g); if (isNum(c)) return c; } catch { /* fall through */ }
      }
    }
    return 10;
  };
  const selected = involved ? peaceSelectionFor(w) : new Set();
  const selectedGoals = (w.goals || []).filter((g, i) => selected.has(i));
  const selectedCost = (w.goals || []).reduce((sum, g, i) => sum + (selected.has(i) ? goalCost(g, i) : 0), 0);
  const available = peaceTerms?.terms?.find((t) => mySide.includes(t.nation))?.available;
  const years = isNum(w.startDay) && isNum(G.state.day) ? (G.state.day - w.startDay) / 365 : 0;
  return `<div class="card${involved ? ' selected-card' : ''}">
    <h4>${(w.attackers || []).map(nationName).join(', ')} ⚔ ${(w.defenders || []).map(nationName).join(', ')}</h4>
    <div class="muted">${involved ? `${isObserver() ? esc(nationName(player)) : 'Your'} warscore: <b>${fmtSigned(score)}</b> · ` : ''}war since ${fmt(years, 1)} years ago
      ${isNum(w.battleScore) ? ` · battle score ${fmtSigned(w.battleScore, 1)}` : ''}${isNum(w.blockadeScore) ? ` · blockade ${fmtSigned(w.blockadeScore, 1)}` : ''}</div>
    ${involved ? `<div class="panel-section war-support"><h3>War support — ${esc(nationName(player))}${support.estimated ? ' (estimated)' : ''}</h3>
      ${support.value != null ? barRow('Overall', support.value, fmt(support.value), support.value < 30 ? 'bad' : support.value < 60 ? '' : 'good') : ''}
      ${igSupport.rows.map((r) => barRow(getOf(data().INTEREST_GROUPS, r.ig)?.name || titleCase(r.ig),
        r.value, fmt(r.value), r.value < 30 ? 'bad' : r.value < 60 ? '' : 'good')).join('')}
      <div class="muted">${igSupport.estimated
        ? 'Estimated from war exhaustion and IG approval — the Armed Forces tolerate war longest, Trade Unions least.'
        : 'At zero support the government must capitulate.'}</div>
      <div class="muted">Occupied by ${isObserver() ? esc(nationName(player)) + "'s side" : 'your side'}: ${occupiedByMe.length
        ? occupiedByMe.slice(0, 8).map((p) => esc(p.name)).join(', ') + (occupiedByMe.length > 8 ? ` +${occupiedByMe.length - 8} more` : '') : 'nothing'}
        · occupied by the enemy: ${occupiedByThem.length
        ? occupiedByThem.slice(0, 8).map((p) => esc(p.name)).join(', ') + (occupiedByThem.length > 8 ? ` +${occupiedByThem.length - 8} more` : '') : 'nothing'}</div>
    </div>
    <div class="panel-section"><h3>Peace builder</h3>
      ${(w.goals || []).length ? (w.goals || []).map((g, i) => {
        const mine = mySide.includes(g.nation);
        return `<label class="peace-goal"><input type="checkbox" data-bind="peace-goal" data-war="${esc(w.id)}"
          data-index="${i}" ${selected.has(i) ? 'checked' : ''} ${mine && !isObserver() ? '' : 'disabled'}>
          ${esc(goalText(g))} <span class="muted">· cost ${fmt(goalCost(g, i))} warscore${mine ? '' : ' · enemy goal'}</span></label>`;
      }).join('') : '<p class="empty-note">No war goals — peace would be status quo.</p>'}
      <div class="muted">Selected terms cost <b>${fmt(selectedCost)}</b> warscore; you hold <b>${fmtSigned(score)}</b>${isNum(available) ? ` · enforceable budget <b>${fmt(available)}</b>` : ''}.
        ${offer ? (offer.acceptable
          ? '<span class="pos">The enemy would accept a settlement now.</span>'
          : 'The enemy refuses for now — win battles, occupy the goal, or let exhaustion work.') : ''}</div>
      <div class="btn-row">
        <button type="button" class="btn btn-small btn-gold" data-action="make-peace" data-war="${esc(w.id)}"${obsAttr()}>Offer selected peace</button>
        <button type="button" class="btn btn-small" data-action="white-peace" data-war="${esc(w.id)}"${obsAttr()}>White peace</button>
        <button type="button" class="btn btn-small" data-action="add-goal" data-war="${esc(w.id)}"${obsAttr()}>Add humiliate goal</button>
      </div>
    </div>` : `<div class="muted">${(w.goals || []).map((g) => esc(goalText(g))).join('<br>') || 'No stated war goals'}</div>`}
  </div>`;
}
function fleetsSection(player) {
  const fleets = fleetsList().filter((f) => f.nation === player);
  const classes = data().SHIP_CLASSES || {};
  const composition = (f) => Object.entries(f.classes || {})
    .filter(([, count]) => count > 0)
    .sort((a, b) => (classes[b[0]]?.guns || 0) - (classes[a[0]]?.guns || 0))
    .map(([cid, count]) => `${count}× ${esc(classes[cid]?.name || titleCase(cid))}`).join(' · ')
    || `${fmt(f.ships)} ships`;
  const fleetStats = (f) => {
    let power = null, coal = null, blockade = null;
    try { if (typeof mil().fleetPower === 'function') power = mil().fleetPower(G.state, f); } catch { /* ignore */ }
    try { if (typeof mil().coalingStatus === 'function') coal = mil().coalingStatus(G.state, f); } catch { /* ignore */ }
    try { if (f.blockading && typeof mil().blockadeStrengthOf === 'function') blockade = mil().blockadeStrengthOf(G.state, f); } catch { /* ignore */ }
    return { power, coal, blockade };
  };
  let capacity = null;
  try { if (typeof mil().seaTransportCapacity === 'function') capacity = mil().seaTransportCapacity(G.state, player); } catch { /* ignore */ }
  // Build yard: selected owned coastal province, else the best shipyard/port.
  const owned = allProvinces().filter((p) => p.owner === player && (p.coastal || p.port));
  const selected = G.selectedProvince ? prov(G.selectedProvince) : null;
  const yard = (selected && selected.owner === player && (selected.coastal || selected.port)) ? selected
    : owned.slice().sort((a, b) => ((b.buildings?.shipyard?.level || 0) * 1000 + (b.pop || 0))
      - ((a.buildings?.shipyard?.level || 0) * 1000 + (a.pop || 0)))[0];
  let buildable = [];
  if (yard && typeof mil().availableShipClasses === 'function') {
    try { buildable = mil().availableShipClasses(G.state, player, yard.id) || []; } catch { buildable = []; }
  }
  return `<div class="panel-section"><h3>Fleets &amp; blockade</h3>
    ${capacity != null ? `<p class="muted">Sea lift: <b>${fmt(capacity, 1)} brigades</b> (merchantmen + transport hulls).
      Steam fleets need a friendly port within coaling range or lose effectiveness.</p>` : ''}
    ${fleets.length ? fleets.map((f) => {
      const st = fleetStats(f);
      return `<div class="card"><h4>⚓ ${esc(f.name || 'Fleet')} <span class="muted">at ${esc(prov(f.province).name)}${f.blockading ? ` · blockading ${esc(prov(f.blockading).name)}` : ''}</span></h4>
        <div class="muted">${composition(f)}<br>
        ${fmt(f.ships)} ships · readiness ${fmt(f.strength)}${st.power != null ? ` · power ${fmt(st.power)}` : ''}
        ${st.blockade != null ? ` · blockade strength ${fmt(st.blockade * 100)}%` : ''}
        ${st.coal ? (st.coal.steamShare > 0
          ? (st.coal.inRange ? ' · coaling in range' : ` · <b>beyond coaling range</b> (${fmt(st.coal.distance)} from ${esc(prov(st.coal.nearestPort).name)}, effectiveness ${fmt(st.coal.effectiveness * 100)}%)`)
          : ' · sail (no coaling needed)') : ''}
        ${(f.buildQueue || []).length ? `<br>On the slipway: ${f.buildQueue.map((q) => `${q.count}× ${esc(classes[q.classId]?.name || titleCase(q.classId))} (ready in ~${fmt(Math.max(0, q.readyDay - G.state.day))} days)`).join(', ')}` : ''}</div>
        ${barRow('Readiness', clamp(f.strength || 0, 0, 100), fmt(f.strength || 0), (f.strength || 0) < 45 ? 'bad' : 'good')}
        <div class="form-grid"><label>Admiral</label>
          ${pickerHtml({ key: `admiral:${f.id}`, bind: 'admiral', attrs: { fleet: f.id },
            label: `Admiral for ${f.name || 'fleet'}`, value: f.admiral || '',
            disabled: isObserver(), disabledReason: OBSERVER_MSG,
            options: [
              { value: '', label: '— none —', iconHtml: '☆', detail: 'no admiral',
                note: 'No fleet-power bonus. Promote an admiral from the officer corps (below).' },
              ...admiralOptions(f).map((g) => {
                const tr = g.traits || { attack: g.attack || 0, defense: g.defense || 0, maneuver: g.maneuver || 0, logistics: g.logistics || 0 };
                const commanding = fleetsList().find((o) =>
                  String(o.admiral) === String(g.id) && String(o.id) !== String(f.id));
                return {
                  value: g.id, label: g.name || titleCase(g.id), iconHtml: '⚓',
                  group: commanding ? 'Commanding another fleet' : 'Available',
                  detail: [g.generic ? 'promoted' : 'named', g.trait,
                    `atk ${fmtSigned(tr.attack)} · def ${fmtSigned(tr.defense)} · man ${fmtSigned(tr.maneuver)} · log ${fmtSigned(tr.logistics)}`]
                    .filter(Boolean).join(' · '),
                  stats: [
                    { k: 'attack', v: fmtSigned(tr.attack) }, { k: 'defence', v: fmtSigned(tr.defense) },
                    { k: 'manoeuvre', v: fmtSigned(tr.maneuver) }, { k: 'logistics', v: fmtSigned(tr.logistics) },
                    ...(isNum(g.age) ? [{ k: 'age', v: fmt(g.age) }] : []),
                    { k: 'fleet', v: String(f.admiral) === String(g.id) ? 'this fleet' : commanding ? (commanding.name || 'another fleet') : 'unassigned' },
                  ],
                  note: [commanding ? `Taking him leaves ${commanding.name || 'that fleet'} without an admiral.` : '',
                    g.effects ? `Fleet power ${fmtSigned(g.effects.fleetPowerPct)}%` : ''].filter(Boolean).join(' '),
                  searchText: `${g.trait || ''} ${g.id} admiral`,
                };
              }),
              genPromoteOption(player, 'admiral'),
            ].filter(Boolean) })}
        </div>
        <div class="btn-row">
          <button type="button" class="btn btn-small" data-action="blockade" data-fleet="${esc(f.id)}"
            ${G.selectedProvince ? obsAttr() : 'disabled'}>Blockade selected province${G.selectedProvince ? ` (${esc(prov(G.selectedProvince).name)})` : ''}</button>
          <button type="button" class="btn btn-small" data-action="fleet-return" data-fleet="${esc(f.id)}"${obsAttr()}>Return to port</button>
        </div></div>`;
    }).join('') : '<p class="empty-note">No fleets. Build hulls below or recruit from a port province.</p>'}
    ${yard && buildable.length ? `<h4>Build at ${esc(yard.name)}${yard.buildings?.shipyard ? ` (shipyard level ${yard.buildings.shipyard.level})` : ' (no shipyard)'}</h4>
      <p class="muted">Select another coastal province to change yard. Hulls consume market goods; capital ships take months on the slipway.</p>
      ${buildable.map((c) => `<div class="card"><h4>${esc(c.name)} <span class="muted">£${fmt(c.cost)}k · guns ${c.guns} · armour ${c.armor} · speed ${c.speed} · range ${c.range}${c.transport ? ` · lifts ${c.transport} brigades` : ''}</span></h4>
        <div class="muted">${esc(c.desc || '')}${c.reason ? ` <b>${esc(c.reason)}.</b>` : ''}</div>
        <div class="btn-row"><button type="button" class="btn btn-small" data-action="build-ship"
          data-province="${esc(yard.id)}" data-class="${esc(c.id)}" ${c.ok ? obsAttr() : 'disabled'}>Lay down ${esc(c.name)}</button></div>
      </div>`).join('')}` : ''}
  </div>`;
}
function militaryPanel() {
  const player = focusNation();
  const n = nationState(player);
  const mine = (typeof mil().armiesOf === 'function'
    ? (() => { try { const r = mil().armiesOf(G.state, player); return Array.isArray(r) ? r.map((a) => ({ id: a.id, ...a })) : null; } catch { return null; } })()
    : null) || armiesList().filter((a) => a.nation === player);
  const fleets = fleetsList().filter((f) => f.nation === player);
  const wars = warsList();
  return panelShell('Military', `${fmt(mine.reduce((s, a) => s + (a.brigades?.length || 0), 0))} brigades · ${n.mobilized ? 'MOBILISED' : 'standing army only'}`,
    summaryStrip(player, [
      statChip('Brigades', fmt(mine.reduce((s, a) => s + (a.brigades?.length || 0), 0)), 'brigades'),
      statChip('Armies', fmt(mine.length), 'Army stacks you move province to province (Victoria 2 style). Battles happen when hostile stacks share a province.'),
      statChip('Fleets', fmt(fleets.length), 'Fleet stacks in sea zones. Blockades cut enemy trade and market access.'),
      statChip('Wars', fmt(wars.filter((w) => [...(w.attackers || []), ...(w.defenders || [])].includes(player)).length), 'Wars you are fighting. War support by interest group limits how long you can fight.'),
      statChip('Mobilised', n.mobilized ? 'yes' : 'no', 'Mobilisation calls conscripts from farms and factories: bigger army, smaller economy.'),
    ]) +
    `
    <div class="btn-row">
      ${n.mobilized
        ? `<button type="button" class="btn" data-action="demobilize"${obsAttr()}>Demobilise reserves</button>`
        : `<button type="button" class="btn btn-danger" data-action="mobilize"${obsAttr()}>Mobilise reserves</button>`}
    </div>
    <p class="muted">${isObserver() ? 'Tap/click any army counter to inspect it. Take control to give orders.' : isCoarsePointer() ? 'Select an army, tap Move…, then tap a destination province to march.' : 'Select an army, then right-click a province (or use Move…) to march.'}
    Frontage, generals, rivers, forts and Carpathian passes decide battles — not just numbers.</p>
    <div class="panel-section"><h3>${isObserver() ? esc(nationName(player)) + ' armies' : 'Your armies'}</h3>
      ${mine.length ? mine.map(armyCard).join('') : '<p class="empty-note">No armies. Recruit brigades from a province panel.</p>'}
    </div>
    ${generalsSection(player)}
    ${fleetsSection(player)}
    ${battlesList().length ? `<div class="panel-section"><h3>Battle reports</h3>
      ${battlesList().map(battleReportHtml).join('')}</div>` : ''}
    <div class="panel-section"><h3>Wars</h3>
      ${wars.length ? wars.map(warCard).join('') : '<p class="empty-note">The world is at peace. It will not last.</p>'}
    </div>`);
}


function playCard(play) {
  const { initiator, target, initiatorSide, targetSide } = playSides(play);
  const player = G.state.player;
  const focus = focusNation();
  const escPct = playEscalation(play);
  const goals = playGoals(play);
  const sideHtml = (label, ids) => `<div class="play-side"><h4>${label}</h4>${ids.map((id) => {
    const m = mobilizationOf(id);
    return `<div>${esc(nationName(id))} <span class="muted">${m.mobilized ? '· MOBILISED' : '· not mobilized'}
      · ${fmt(m.brigades)} brigades${m.reserves ? ` (${fmt(m.reserves)} reserve)` : ''}</span></div>`;
  }).join('') || '<div class="muted">—</div>'}</div>`;
  const involved = player && (initiatorSide.includes(player) || targetSide.includes(player));
  const isPrincipal = player && (player === initiator || player === target);
  const canBack = player && !involved && typeof diplo().backPlay === 'function';
  const canBackDown = isPrincipal && typeof diplo().backDown === 'function';
  const daysLeft = isNum(play.deadlineDay) ? Math.max(0, play.deadlineDay - G.state.day) : null;
  return `<div class="card selected-card play-card">
    <h4>🎭 Diplomatic play: ${esc(nationName(initiator))} demands of ${esc(nationName(target))}</h4>
    ${goals.length ? `<div class="muted">War goals: ${goals.map((g) => esc(goalText(g))).join(' · ')}</div>` : ''}
    ${escPct != null ? `<div class="muted">Escalation ${fmt(escPct)}%${daysLeft != null ? ` · war in ~${fmt(daysLeft)} days if neither side yields` : ''}${play.phase ? ` · phase: ${esc(titleCase(play.phase))}` : ''}</div>
    <div class="progress escalation"><div style="width:${escPct.toFixed(1)}%"></div></div>` : ''}
    <div class="play-sides">
      ${sideHtml('Initiator side', initiatorSide)}
      ${sideHtml('Target side', targetSide)}
    </div>
    <div class="muted">Mobilization tracker above is live: mobilizing is visible to everyone and hard to walk back.</div>
    <div class="btn-row">
      ${canBack ? `<button type="button" class="btn btn-small" data-action="back-play" data-play="${esc(play.id)}" data-side="initiator">Back ${esc(nationName(initiator))}</button>
      <button type="button" class="btn btn-small" data-action="back-play" data-play="${esc(play.id)}" data-side="target">Back ${esc(nationName(target))}</button>` : ''}
      ${canBackDown ? `<button type="button" class="btn btn-small btn-gold" data-action="back-down" data-play="${esc(play.id)}">Back down (concede the goal)</button>` : ''}
      ${involved && !nationState(player).mobilized ? `<button type="button" class="btn btn-small btn-danger" data-action="mobilize">Mobilise reserves</button>` : ''}
      ${isObserver() ? `<span class="muted">Observer: watching ${esc(nationName(focus))}; take control to intervene.</span>` : ''}
    </div>
  </div>`;
}
function playsSection() {
  const plays = playsList();
  if (!plays.length) return '';
  return `<div class="panel-section"><h3>Diplomatic plays (${plays.length})</h3>
    ${plays.map(playCard).join('')}</div>`;
}

/* ---------------- diplomacy panel ---------------- */
function diploFocusHtml(player) {
  const focus = diplo().diplomaticFocus?.(G.state, player) || G.state.diploFocus?.[player] || null;
  const gain = diplo().FOCUS_GAIN_PER_MONTH || 2;
  const cap = diplo().FOCUS_CAP || 100;
  const upkeep = diplo().FOCUS_UPKEEP || 2;
  let card;
  if (!focus || !nationExists(focus.target)) {
    const hint = (player === 'WAL' || player === 'MOL')
      ? ` Hint: courting ${player === 'WAL' ? 'Moldavia' : 'Wallachia'} builds toward Unify the Principalities.`
      : '';
    card = `<div class="card focus-card empty">
      <h4>No diplomatic focus — your envoys are idle</h4>
      <p class="muted">Pick a nation to court and relations will rise +${gain}/month, up to +${cap}, for £${upkeep}k/month.${hint}</p>
      <div class="btn-row"><button type="button" class="btn btn-gold" data-action="diplo-picker" ${isObserver() ? 'disabled' : ''}>Choose a nation to court…</button>
      ${(player === 'WAL' || player === 'MOL') ? `<button type="button" class="btn" data-action="set-diplo-focus" data-nation="${player === 'WAL' ? 'MOL' : 'WAL'}" ${isObserver() ? 'disabled' : ''}>${icon('envoy', 12)} Court ${player === 'WAL' ? 'Moldavia' : 'Wallachia'} (+2/month)</button>` : ''}</div>
    </div>`;
  } else {
    const relNow = relation(player, focus.target);
    const months = Math.max(0, Math.floor((G.state.day - (focus.sinceDay || 0)) / 30));
    const pctToCap = clamp(((relNow + 200) / (cap + 200)) * 100, 0, 100);
    const setup = G.state.day < (focus.setupUntilDay || 0);
    let goalLine = '';
    if ((player === 'WAL' && focus.target === 'MOL') || (player === 'MOL' && focus.target === 'WAL')) {
      try {
        const r = ev().unifyReadiness(G.state);
        goalLine = `<div class="muted">${flagHtml('ROM', 22, G.state.date?.y)} Unite the Principalities readiness: <b>${r.pct}%</b>${r.next ? ` — next: ${esc(r.next.label)}` : ' — ready in Politics → Decisions!'}</div>
          <div class="progress"><div style="width:${r.pct}%"></div></div>`;
      } catch { /* readiness optional */ }
    }
    card = `<div class="card focus-card selected-card">
      <h4>${flagHtml(focus.target, 24, G.state.date?.y)}
        Courting ${esc(nationName(focus.target))}</h4>
      <div>Relations <b>${fmtSigned(relNow)}</b> <span class="trend pos">▲ +${gain}/month</span>
        <span class="muted">(started ${fmtSigned(focus.startRel ?? relNow)}, gained +${fmt(focus.gained || 0)} over ${months} month(s), upkeep £${upkeep}k/month${setup ? '; mission setting up — gains start next month' : ''}${focus.capped ? '; at the focus ceiling' : ''})</span></div>
      <div class="progress" data-tip="Progress toward the +${cap} focus ceiling. Gifts and pacts can push relations beyond it."><div style="width:${pctToCap.toFixed(1)}%"></div></div>
      ${goalLine}
      <div class="btn-row">
        <button type="button" class="btn btn-small" data-action="diplo-picker"${obsAttr()}>Change target…</button>
        <button type="button" class="btn btn-small" data-action="clear-diplo-focus"${obsAttr()}>Stop focusing</button>
        <button type="button" class="btn btn-small" data-action="diplo-target" data-nation="${esc(focus.target)}">View ${esc(nationName(focus.target))}</button>
      </div>
    </div>`;
  }
  let picker = '';
  if (G.diploPickerOpen && !isObserver()) {
    const q = (G.diploSearch || '').toLowerCase();
    const rows = rankings().filter((r) => r.id !== player)
      .filter((r) => !q || nationName(r.id).toLowerCase().includes(q))
      .slice(0, 40);
    picker = `<div class="card diplo-picker"><h4>Court which nation?</h4>
      <p class="muted">One tap dispatches your envoys. Relations then rise +${gain}/month to +${cap} (£${upkeep}k/month).${focus ? ' Switching is free, but the new mission needs a month to set up and progress resets.' : ''}</p>
      <input type="search" data-bind="diplo-search" placeholder="Search nations…" value="${esc(G.diploSearch || '')}" aria-label="Search nations">
      <div class="picker-list">${rows.map((r) => {
        const relNow = relation(player, r.id);
        const att = (() => { try { return diplo().attitudeOf(G.state, r.id, player); } catch { return ''; } })();
        return `<button type="button" class="picker-row" data-action="set-diplo-focus" data-nation="${esc(r.id)}"
          data-tip="Court ${esc(nationName(r.id))}: relations ${fmtSigned(relNow)} now, +${gain}/month up to +${cap}. Their attitude toward you: ${esc(att)}.">
          ${flagHtml(r.id, 22, G.state.date?.y)}
          <b>${esc(nationName(r.id))}</b>${r.rank <= 8 ? ' <span class="tag gp">GP</span>' : ''}
          <span class="muted">#${r.rank} · ${esc(att)} · relations ${fmtSigned(relNow)} → +${gain}/mo to +${cap}</span>
        </button>`;
      }).join('')}</div>
      <div class="btn-row"><button type="button" class="btn btn-small" data-action="diplo-picker">Close picker</button></div>
    </div>`;
  }
  return `<div class="panel-section"><h3>Diplomatic focus</h3>
    <p class="muted" data-tip="${esc(TIPS.focus)}">Your envoys court <b>one nation at a time</b>. Relations rise <b>+${gain} per month</b> while focused, up to <b>+${cap}</b>, costing £${upkeep}k/month.</p>
    ${card}${picker}</div>`;
}
function diplomacyPanel() {
  const player = focusNation();
  const rows = rankings().filter((r) => r.id !== player);
  const target = G.diplomacyTarget && G.diplomacyTarget !== player ? G.diplomacyTarget : rows[0]?.id;
  const targetStates = target
    ? [...new Set(provincesOfNation(target).map((p) => p.state).filter(Boolean))] : [];
  if (!targetStates.includes(G.warGoalState)) G.warGoalState = targetStates[0] || '';
  const focus = G.state.diploFocus?.[player] || null;
  const n = nationState(player);
  const rels = rows.map((r) => relation(player, r.id));
  const best = rows[rels.indexOf(Math.max(...rels))];
  const worst = rows[rels.indexOf(Math.min(...rels))];
  const pacts = (() => { try { return diplo().pactsOf(G.state, player) || []; } catch { return []; } })();
  const table = rows.map((r) => {
    const relNow = relation(player, r.id);
    const isFocus = focus?.target === r.id;
    const att = (() => { try { return diplo().attitudeOf(G.state, r.id, player); } catch { return ''; } })();
    return `<tr class="${isFocus ? 'focus-row' : ''}">
    <td><button type="button" class="nation-row-btn" data-action="diplo-target" data-nation="${esc(r.id)}"
      data-tip="${esc(nationName(r.id))} — rank #${r.rank}, attitude toward you: ${att}. Relations ${fmtSigned(relNow)}.${isFocus ? ' Your envoys are courting them (+2/month).' : ''} Tap to see actions: focus, gift, pacts, war.">
      ${flagHtml(r.id, 22, G.state.date?.y)}
      <b>${esc(nationName(r.id))}</b>${r.rank <= 8 ? ' <span class="tag gp">GP</span>' : ''}${atWarWith(player, r.id) ? ' ⚔' : ''}${isFocus ? ' <span class="tag easy">✉ courting</span>' : ''}</button></td>
    <td class="num">#${r.rank}</td><td class="num">${fmt(r.prestige)}</td>
    <td class="num ${relNow < 0 ? 'neg' : 'pos'}">${fmtSigned(relNow)}${isFocus ? ' ▲' : ''}</td>
  </tr>`;
  }).join('');
  const pactBtns = target && !atWarWith(player, target) ? ['alliance', 'defensive', 'guarantee', 'trade'].map((type) => {
    let acc = null;
    try { acc = diplo().pactAcceptance(G.state, player, target, type); } catch { acc = null; }
    const label = { alliance: 'Alliance', defensive: 'Defensive pact', guarantee: 'Guarantee independence', trade: 'Trade agreement' }[type];
    const signed = acc && acc.chance <= 0;
    return `<div class="pact-row"><button type="button" class="btn btn-small" data-action="propose-pact" data-nation="${esc(target)}" data-pact="${type}"
      ${signed ? 'disabled' : obsAttr()} data-tip="${esc(acc ? `${label}: ${acc.label} (~${acc.chance}%). ${acc.reasons.join('; ')}. Refusal costs −5 relations.` : label)}">${label}</button>
      <span class="muted">${signed ? 'already signed' : acc ? `${esc(acc.label)} (~${acc.chance}%)` : ''}</span></div>`;
  }).join('') : '';
  const breakdown = target ? (() => {
    try { return (diplo().relationBreakdown(G.state, player, target) || [])
      .map((r) => `<div class="muted">${esc(r.label)}: <b>${esc(String(r.value))}</b></div>`).join(''); }
    catch { return ''; }
  })() : '';
  // Custom pickers (round 5): war goal warscore/infamy, state pop/output.
  // Infamy mirrors military.infamyCost's table (not exported); shown as ~.
  const goalCostOf = (type, stateName) => {
    for (const mod of [diplo(), mil()]) {
      if (typeof mod.goalCost === 'function') {
        try {
          const c = mod.goalCost(G.state, { type, nation: player, target, state: stateName });
          if (isNum(c) && c > 0) return Math.round(c);
        } catch { /* fallback below */ }
      }
    }
    return { annex_state: 25, humiliate: 10, reparations: 15, liberate: 25 }[type] ?? 10;
  };
  const infamyOf = (type) => {
    if (['WAL', 'MOL', 'ROM'].includes(player) && target === 'OTT') return 15;
    return { annex_state: 11, humiliate: 3, reparations: 4, liberate: 2 }[type] ?? 5;
  };
  const warGoalPickOptions = [
    ['annex_state', 'Annex state', '🗺', `Take ${G.warGoalState || 'a border state'} from ${nationName(target)} outright.`],
    ['humiliate', 'Humiliate', '🎭', `Force ${nationName(target)} to eat crow: prestige swing, no land.`],
    ['reparations', 'War reparations', '£', `${nationName(target)} pays for the war over the following years.`],
    ['liberate', 'Liberate nation', '🕊', `Free a subject people from ${nationName(target)} as an independent state.`],
  ].map(([v, l, glyph, note]) => ({
    value: v, label: l, iconHtml: glyph,
    detail: `${goalCostOf(v, G.warGoalState)} warscore · ~${infamyOf(v)} infamy`,
    stats: [
      { k: 'warscore cost', v: fmt(goalCostOf(v, G.warGoalState)) },
      { k: 'infamy', v: `~${infamyOf(v)}`, tone: infamyOf(v) >= 10 ? 'neg' : '' },
      { k: 'your infamy now', v: fmt(n.infamy || 0) },
    ],
    note,
    disabled: v === 'annex_state' && !targetStates.length,
    disabledReason: v === 'annex_state' && !targetStates.length
      ? `${nationName(target)} has no states to annex` : '',
  }));
  const targetProvs = target ? provincesOfNation(target) : [];
  const warStatePickOptions = targetStates.length ? targetStates.map((stateName) => {
    const provs = targetProvs.filter((pr) => pr.state === stateName);
    const pop = provs.reduce((sum, pr) => sum + (pr.pop || 0), 0);
    const levels = provs.reduce((sum, pr) => sum + buildingLevels(pr), 0);
    const capId = nationState(target).capital || nationDef(target).capital;
    const hasCapital = provs.some((pr) => String(pr.id) === String(capId));
    const cultures = {};
    for (const pr of provs) {
      const c = majorityCulture(pr);
      if (c) cultures[c] = (cultures[c] || 0) + (pr.pop || 0);
    }
    const topCulture = Object.entries(cultures).sort((a, b) => b[1] - a[1])[0]?.[0];
    return {
      value: stateName, label: stateName, iconHtml: hasCapital ? '♛' : '🗺',
      detail: `${fmt(pop)}k pop · ${goalCostOf('annex_state', stateName)} warscore`,
      stats: [
        { k: 'provinces', v: fmt(provs.length) },
        { k: 'pop', v: `${fmt(pop)}k` },
        { k: 'building levels', v: fmt(levels) },
        { k: 'warscore cost', v: fmt(goalCostOf('annex_state', stateName)) },
        { k: 'infamy', v: `~${infamyOf('annex_state')}` },
      ],
      note: [hasCapital ? `Contains the capital (${capitalName(target)})` : '',
        topCulture ? `mostly ${titleCase(topCulture)}` : '',
        provs.slice(0, 4).map((pr) => pr.name).join(', ')].filter(Boolean).join(' · '),
    };
  }) : [{ value: '', label: '—', detail: 'no states', disabled: true,
    disabledReason: `${nationName(target)} holds no state to annex` }];
  return panelShell('Diplomacy', 'Relations run −200 (hostile) to +200 (allied in spirit). Tap a nation for actions.',
    `
    ${summaryStrip(player, [
      statChip('Focus', focus ? esc(nationName(focus.target)) : 'none — envoys idle', 'focus'),
      statChip('Warmest', best ? `${esc(nationName(best.id))} ${fmtSigned(relation(player, best.id))}` : '—', 'relations'),
      statChip('Coldest', worst ? `${esc(nationName(worst.id))} ${fmtSigned(relation(player, worst.id))}` : '—', 'relations'),
      statChip('Infamy', fmt(n.infamy || 0), 'infamy'),
      statChip('Pacts', fmt(pacts.length), 'Alliances, guarantees, trade and subject pacts currently in force.'),
    ])}
    ${diploFocusHtml(player)}
    ${playsSection()}
    ${target ? `<div class="panel-section"><h3>${esc(nationName(target))}</h3>
      <dl class="kv">
        <dt>Leader</dt><dd>${esc(nationDef(target).leader || '—')}</dd>
        <dt>Government</dt><dd>${esc(nationDef(target).govType || '—')}</dd>
        <dt>Relations</dt><dd>${fmtSigned(relation(player, target))}${focus?.target === target ? ' ▲ +2/month (focus)' : ''}</dd>
        <dt>Status</dt><dd>${atWarWith(player, target) ? '⚔ At war' : 'At peace'}</dd>
      </dl>
      ${breakdown}
      ${nationDef(target).briefing ? `<p class="muted">${esc(nationDef(target).briefing)}</p>` : ''}
      ${leaderBioHtml(target)}
      <div class="btn-row">
        <button type="button" class="btn btn-small btn-gold" data-action="set-diplo-focus" data-nation="${esc(target)}"${obsAttr()}
          data-tip="Court ${esc(nationName(target))}: relations +2/month up to +100, £2k/month upkeep.${focus && focus.target !== target ? ' Switching needs a month to set up.' : ''}">${focus?.target === target ? '✉ Courting them' : `Court ${esc(nationName(target))} (focus)`}</button>
        <button type="button" class="btn btn-small" data-action="improve-relations" data-nation="${esc(target)}"${obsAttr()}
          data-tip="Send a gift: £20k for +15 relations at once. Stacks with diplomatic focus.">Send gift (£20k, +15 relations)</button>
        <button type="button" class="btn btn-small" data-action="goto-capital" data-nation="${esc(target)}">View capital</button>
      </div>
      ${pactBtns ? `<h4>Propose a pact</h4><p class="muted">Acceptance depends on relations, attitude, relative strength and your infamy. Refusal costs −5 relations.</p>${pactBtns}` : ''}
      ${atWarWith(player, target)
        ? `<p class="muted">${isObserver() ? esc(nationName(player)) + ' is' : 'You are'} at war — see the Military panel for peace terms.</p>`
        : `<div class="card"><h4>Declare war</h4>
          <div class="form-grid">
            <label for="war-goal">War goal</label>
            ${pickerHtml({ key: 'war-goal', id: 'war-goal', bind: 'war-goal', label: 'War goal',
              value: G.warGoalType, options: warGoalPickOptions,
              disabled: isObserver(), disabledReason: OBSERVER_MSG })}
            <label for="war-state">State</label>
            ${pickerHtml({ key: 'war-state', id: 'war-state', bind: 'war-state', label: 'State to annex',
              value: G.warGoalState, options: warStatePickOptions,
              disabled: isObserver() || G.warGoalType !== 'annex_state',
              disabledReason: isObserver() ? OBSERVER_MSG : 'Only used by the Annex state goal' })}
          </div>
          <p class="muted">A diplomatic play gives ${esc(nationName(target))} the chance to back down and lets
          other powers back either side before escalation becomes war. Declaring war directly skips the play
          at higher infamy, and allies may stay out. Unjustified wars breed infamy; pass 25 and the Great
          Powers may contain you by force.</p>
          <div class="btn-row">
            ${typeof diplo().startPlay === 'function'
              ? `<button type="button" class="btn btn-gold" data-action="start-play" data-nation="${esc(target)}"${obsAttr()}>Start diplomatic play</button>` : ''}
            <button type="button" class="btn btn-danger" data-action="declare-war" data-nation="${esc(target)}"${obsAttr()}>Declare war directly</button>
          </div>
        </div>`}
    </div>` : ''}
    <div class="panel-section"><h3>Nations by rank</h3>
      <table class="data"><thead><tr><th>Nation (tap for actions)</th><th class="num">Rank</th><th class="num">Prestige</th><th class="num">Relations</th></tr></thead>
      <tbody>${table}</tbody></table>
    </div>`);
}

/* ---------------- ledger & log ---------------- */
function ledgerPanel() {
  const focus = focusNation();
  const rankRows = rankings();
  const rows = rankRows.map((r) => `<tr class="${r.id === focus ? 'player-row' : ''}">
    <td class="num">${r.rank}${r.rank <= 8 ? ' ★' : ''}</td>
    <td>${flagHtml(r.id, 22, G.state.date?.y)} ${esc(nationName(r.id))}</td>
    <td class="num">${fmt(r.prestige)}</td><td class="num">${fmt(r.industryScore)}</td>
    <td class="num">${fmt(r.militaryScore)}</td><td class="num">${fmt(r.gdp)}</td>
    <td class="num">${fmt(r.pop)}k</td><td class="num"><b>${fmt(r.totalScore)}</b></td>
    ${isObserver() ? `<td><button type="button" class="btn btn-small" data-action="inspect-nation" data-nation="${esc(r.id)}">Inspect</button></td>` : ''}</tr>`).join('');
  return panelShell('Ledger', '★ = Great Power (top eight). Prestige, industry and military might decide rank.',
    summaryStrip(focus, [
      statChip('Your rank', `#${rankRows.find((r) => r.id === focus)?.rank ?? '—'}`, 'prestige'),
      statChip('GDP', `£${fmt(stats(focus).gdp)}k`, 'gdp', trendArrow(focus, 'gdp')),
      statChip('Treasury', `£${fmt(stats(focus).treasury)}k`, 'treasury', trendArrow(focus, 'treasury')),
      statChip('Balance', `${fmtSigned(stats(focus).weeklyBalance, 1)}/wk`, 'balance'),
    ]) +
    `<table class="data"><thead><tr><th class="num">#</th><th>Nation</th><th class="num">Prestige</th>
      <th class="num">Industry</th><th class="num">Military</th><th class="num">GDP</th><th class="num">Pop</th><th class="num">Total</th>${isObserver() ? '<th></th>' : ''}</tr></thead>
      <tbody>${rows}</tbody></table>`);
}
function logDateText(e) {
  const d = e?.date;
  if (typeof d === 'string' && d) return d;
  if (d && isNum(d.y)) {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${fmt(d.d)} ${months[clamp((d.m || 1) - 1, 0, 11)]} ${fmt(d.y)}`;
  }
  return `Day ${fmt(e?.day)}`;
}
function logPanel() {
  const log = Array.isArray(G.state.eventLog) ? [...G.state.eventLog].reverse() : [];
  const notes = Array.isArray(G.state.notifications) ? [...G.state.notifications].reverse() : [];
  return panelShell('Log', isObserver() ? 'The record of the century, as it happens' : 'The record of the century, as it happens to you',
    `
    <div class="panel-section"><h3>Journal — objectives</h3>${objectivesHtml()}</div>
    ${notes.length ? `<div class="panel-section"><h3>Notifications</h3>
      ${notes.slice(0, 30).map((n) => `<div class="log-entry"><div class="log-date">Day ${fmt(n.day)}</div>${esc(n.text)}</div>`).join('')}</div>` : ''}
    <div class="panel-section"><h3>Timeline</h3>
      ${log.length ? log.slice(0, 80).map((e) => { const headline = headlineForEntry(e); return `<div class="log-entry">
        <div class="log-date">${esc(logDateText(e))}${e.nation ? ' · ' + esc(nationName(e.nation)) : ''}</div>
        ${headline ? `<div class="log-headline">🗞 ${esc(headline)}</div>` : ''}
        <h4>${esc(e.title || 'Event')}</h4><div class="muted">${esc(e.text || '')}</div></div>`; }).join('')
        : '<p class="empty-note">Nothing has happened yet. Unpause, and make history — or diverge from it.</p>'}
    </div>`);
}

/* ---------------- help / events / game over ---------------- */
// Romanian mini-glossary + flavor credit for the help overlay ('' without
// the flavor module, so help never shows an empty section).
function flavorHelpHtml() {
  const words = flavorArr('ROMANIAN_WORDS').filter((w) => w && w.word);
  const hasFlavor = words.length || flavorArr('LOADING_TIPS').length ||
    Object.keys(flavorObj('LEADER_BIOS')).length;
  if (!hasFlavor) return '';
  return `
    ${words.length ? `<h3>Romanian words — a mini-glossary</h3>
    <p>Romanian is a Romance language between empires: Latin bones, Slavic and
    Turkish layers. Spanish and German comparisons included, since the
    definite article sticks to the end of the noun (<i>om</i> = man,
    <i>omul</i> = the man) where Spanish and German keep theirs in front.</p>
    <dl class="glossary">${words.map((w) => `
      <div class="glossary-entry"><dt>${esc(w.word)}${w.pronunciation ? ` <span class="word-pron">(${esc(w.pronunciation)})</span>` : ''}</dt>
      <dd>${esc(w.meaning || '')}${w.comparison ? ` <span class="word-note">${esc(w.comparison)}.</span>` : ''}${w.note ? ` <span class="word-note">${esc(w.note)}</span>` : ''}</dd></div>`).join('')}
    </dl>` : ''}
    <p class="flavor-credit"><b>Flavor &amp; sources:</b> the historical notes,
    loading tips, leader biographies, province and nation sketches, newspaper
    headlines and Romanian vocabulary are original writing for Pax Industria.
    Short public-domain quotations are attributed where they appear; reported
    or disputed wording is flagged in its note, and legend is labelled as
    legend. The full source list is <i>docs/SOURCES.md</i> in the repository.</p>`;
}
function showHelp() {
  openModal(`
    <h2>How to play Pax Industria</h2>
    <p><b>The hybrid:</b> your society works like Victoria 3 — pops with professions and cultures,
    factories with production methods, a market of goods, interest groups, laws, research and trade.
    Your wars work like Victoria 2 — brigade stacks under named generals, frontage, organisation,
    dice and terrain, sieges and occupation, warscore and negotiated peace.</p>
    <h3>Scope: 1836–1900, first fifty years in depth</h3>
    <p><b>Pax Industria</b> (working title; the repository is still Victoria-Ian) focuses on
    1836–1886 especially and <b>ends in 1900</b> with a final ledger — after which you may
    continue into a sandbox. Machine guns, bolt-action rifles, quick-firing artillery,
    cruisers and early battleships, electricity and early oil are the late-game ceiling;
    there are no tanks or dreadnoughts here. The economy is the army: every rifle your
    factories make and every conscript your laws allow ends up as a regiment you move
    across the map, and politics — interest groups, war support, mobilization — limits
    how long you can fight.</p>
    <h3>How to read your nation</h3>
    <p>Every panel opens with a <b>summary strip</b> of its key numbers, and the
    <b>Politics</b> panel starts with a scorecard: rank, GDP, treasury, population,
    prestige, standard of living, radicals, literacy — with arrows versus a year ago.
    <b>Hover</b> (or tap, on a phone) any number, button, map mode or province for a
    tooltip explaining what it is and what moves it. Decisions show requirements,
    cost and effects before you commit; locked ones say exactly what is missing.
    <b>Diplomatic focus</b> (Diplomacy panel) courts one nation at a time:
    relations +2/month up to +100 for £2k/month. A State of the Nation digest
    arrives every January.</p>
    <h3>Diplomatic plays, war support, army orders</h3>
    <p>Wars usually begin as a <b>diplomatic play</b>: a demand, an escalation meter, other
    powers backing either side, and visible mobilization on both sides. Back down and
    concede the goal, or stand firm and fight. The <b>Diplomacy</b> panel holds the play
    screen; the <b>Military</b> panel's war overview shows warscore, occupied provinces,
    <b>war support overall and by interest group</b>, and a <b>peace builder</b> — tick the
    goals you will enforce and see what they cost. Armies can be handed to the staff with
    <b>army orders</b> (Manual / Defend / Advance / Hold position — staff automation
    for marching only; battles remain stack-vs-stack in a province, defender holding
    it, attacker having moved in) or kept on Manual; the
    <b>outliner</b> on the map lists armies, fleets, battles, diplomatic plays and supply
    warnings, and every battle has a <b>report</b> explaining its modifiers. Military-goods
    shortages are highlighted in the Economy panel's market.</p>
    <h3>The world map, graded density</h3>
    <p>The whole world is on the map — roughly three hundred provinces — but not at uniform
    detail. <b>Romania is the densest</b> (every principality, pass and Danube port),
    Europe and the Americas are medium, Asia and Africa coarser. Systems parity holds
    everywhere: the United States, Qing China, Japan, Brazil, Ethiopia and every minor get
    the full economy, politics, technology and brigade warfare. Historical flavour is
    concentrated on Romania first, the Great Powers (including USA, Qing and Japan) second.</p>
    <p>Use the <b>region jump buttons</b> under the map modes — World / Romania / Europe /
    Americas / Asia / Africa — or press <b>R</b> for Romania and <b>0</b> for the world.
    Labels follow zoom: major capitals only at world view, all capitals at region view,
    Romanian provinces as you close in, everything at detail zoom. A game as Wallachia or
    Moldavia opens on the Romania close-up; other nations open framed on their own lands;
    observer mode opens on the whole world.</p>
    <h3>Colonization, slavery, migration, Suez</h3>
    <p>Pale dashed provinces are <b>uncolonized</b>: native pops govern themselves. Click one
    to see its people, the expected native resistance and cost, and queue
    <b>Colonize</b> — progress shows in the province panel while settlers and garrisons do
    their work, and rivals may race you for the same land. The <b>Economy</b> and
    <b>Politics</b> panels track your <b>slavery law</b> and enslaved population,
    <b>net migration</b> and the world's top destinations, and the <b>Suez</b> megaproject —
    closed, under construction, or open and taxing the road to India. Watch abolition in
    Brazil and the United States, immigration into the Americas, and the scramble for
    Africa change the balance of the century.</p>
    <h3>Controls — phone &amp; tablet</h3>
    <p>One finger drags the map, <b>pinch</b> zooms, <b>double-tap</b> zooms in, tap a province
    or army counter to select it, <b>long-press</b> a province for its full panel.
    To march: select an army, tap <b>Move…</b>, then tap the destination — the panel sheet
    tucks itself away so the map is clear. Panels live in the <b>bottom sheet</b>: tap a tab
    or drag/tap the handle to peek, half-open or full-screen it. Save, load, restart, text
    size and help are under the <b>☰</b> menu in the top bar. Add the game to your home
    screen from the browser menu for an app-like launch.</p>
    <h3>Controls — laptop &amp; desktop</h3>
    <p>Drag to pan, wheel zooms on the cursor, click a province to inspect it.
    Click an army counter to select it, then <b>right-click</b> a province (or Move… then click)
    to march. <b>Space</b> pauses, <b>1–5</b> set speed (<b>,</b>/<b>.</b> nudge it). Event popups (and decision confirmations and this help) hold the clock while open, then restore whatever you had before - playing resumes, paused stays paused. Unpause during an event if you like: the game runs behind it and your choice stands. A new war involving you also pauses once, with a headline toast.
    <b>+</b>/<b>−</b> zoom, <b>R</b> jumps to Romania, <b>0</b> to the world,
    <b>M</b> cycles map modes, <b>[</b>/<b>]</b> switch panel tabs, <b>O</b> toggles the
    outliner, <b>Ctrl/Cmd+S</b> saves, <b>?</b> opens this help, and <b>Esc</b> closes
    menus/panels and cancels move mode.
    Map modes (political, culture, terrain, population, industry, military) sit at the top-left of the map.</p>
    <h3>The Romania campaign</h3>
    <p>Wallachia (<i>Țara Românească</i>, roughly TSAH-rah roh-muh-NEH-skuh; Spanish speakers: the
    <i>ț</i> is like <i>ts</i> in “pizza”, German speakers: like <i>z</i> in “Zeit”) and Moldavia begin
    as Ottoman-suzerain principalities. Transylvania, Banat and Bukovina are Austrian; Bessarabia is
    Russian; Dobruja is Ottoman. Your arc: survive 1848, exploit the Crimean War settlement, unite
    the principalities (the 1859 double election of Cuza — <i>Unirea</i>, oo-NEE-reh-ah, “the Union”),
    reform, win independence in 1877–78, crown a king in 1881, strike oil, and face 1914 with
    Greater Romania in reach. The Carpathian passes — Predeal, Bran, Oituz, Turnu Roșu, the Iron Gates —
    are where small armies stop large ones. Watch the Prut, Siret and Danube river lines.</p>
    <p>Bucharest is <i>București</i> (boo-koo-RESH-tee); Iași is YAHSH; Brașov is brah-SHOV;
    Chișinău is kee-shee-NOW. Romanian is a Romance language — <i>apă</i> is water (Spanish <i>agua</i>),
    <i>pâine</i> is bread (Spanish <i>pan</i>) — with Slavic and Turkish layers from centuries between empires.</p>
    <h3>Observer mode</h3>
    <p>Pick <b>Observer Mode</b> on the nation-select screen and every nation is run by the AI,
    1836–1900. Pan, zoom and change speed freely; click any province or army to inspect its owner,
    and use the nation switcher at the top of the panels to look at anyone's economy, politics,
    technology, military or diplomacy. The <b>History watch</b> overlay tracks the headline
    outcomes live — German, Italian and Romanian unification, Romanian independence, the
    Ottoman Balkan collapse, the American Civil War and its winner, the USA reaching the
    Pacific, Texas, Brazilian abolition, Japan's modernization, Qing survival and the
    Taiping, Suez, how much of Africa has been colonized, Ethiopia, immigration volume,
    Great Power standings and ongoing wars. Observer dry runs are the honest QA: seeded
    AI-only centuries, checked against those outcomes. Events resolve themselves
    and appear as toasts and log entries; nothing blocks the clock. When a nation catches your
    eye, <b>Take control</b> of it mid-run, or release control from the top bar to go back to
    watching. It is also the honest test of the simulation: if history never happens without you,
    the AI is not doing its job.</p>
    <h3>Every nation, full game</h3>
    <p>Great Powers and minors alike get the complete systems — economy, politics, technology,
    diplomacy and brigade warfare. Historical flavour is concentrated on Romania first and the
    Great Powers second; everyone else still plays the whole game.</p>
    <h3>First moves, any nation</h3>
    <p>Queue construction in a populous province, set a research goal, check your budget sliders,
    open a trade route for what you lack, and recruit before you need the brigades. Radical pops
    are a warning, not a statistic.</p>
    ${flavorHelpHtml()}
    <div class="btn-row"><button type="button" class="btn btn-gold" data-action="close-modal">Close</button></div>`);
}
function pendingEventDef() {
  const pending = G.state?.pendingEvent;
  if (!pending) return null;
  const id = pending.eventId || pending.id;
  const def = entriesOf(ev().EVENTS).map(([, e]) => e).find((e) => String(e.id) === String(id));
  return { pending, def };
}
// Observer mode never blocks on an event: apply the first (historical-leaning)
// choice, toast it, and let the clock run. Returns true if it resolved any.
function resolveObserverEvent() {
  if (!isObserver() || !G.state?.pendingEvent) return false;
  let guard = 0;
  while (G.state.pendingEvent && guard++ < 10) {
    const { pending, def } = pendingEventDef() || {};
    const title = def?.title || 'An event';
    const nation = pending?.nation;
    let result = '';
    if (typeof ev().applyEventChoice === 'function') {
      try { result = ev().applyEventChoice(G.state, 0) || ''; }
      catch { G.state.pendingEvent = null; }
    } else G.state.pendingEvent = null;
    const snippet = String(result).length > 170 ? String(result).slice(0, 167) + '…' : String(result);
    // Major events get the newspaper headline (deduped against the tick
    // loop's log toast); the outcome snippet still follows.
    const headlined = toastHeadline({ eventId: def?.id, title, nation, day: G.state.day });
    if (!headlined || snippet) {
      toast(`👁 ${title}${nation ? ` (${nationName(nation)})` : ''}${snippet ? ` — ${snippet}` : ''}`);
    }
  }
  G.panelDirty = true;
  return true;
}
function checkPendingEvent() {
  if (isObserver()) { resolveObserverEvent(); return; }
  if (!G.state?.pendingEvent || G.modalOpen) return;
  const { pending, def } = pendingEventDef();
  const nation = pending.nation || G.state.player;
  let text = '';
  try { text = typeof def?.text === 'function' ? def.text(G.state, nation) : (def?.text || ''); }
  catch { text = ''; }
  const choices = Array.isArray(def?.choices) && def.choices.length ? def.choices : [{ label: 'Continue' }];
  const headline = headlineForEntry({ eventId: def?.id, title: def?.title, nation,
    day: G.state.day, major: def?.major });
  openModal(`
    <div class="event-date">${esc(dateText())} · ${esc(nationName(nation))}${def?.historical ? ' · historical event' : ''}</div>
    ${headline ? `<div class="event-headline">🗞 ${esc(headline)}</div>` : ''}
    <h2>${esc(def?.title || 'An event demands attention')}</h2>
    <p>${esc(text)}</p>
    <p class="muted event-clock-hint">⏸ Clock held while you decide — it resumes as it was
    afterwards. Press Space or ▶ Play above to let time run meanwhile; that choice stands.</p>
    ${choices.map((c, i) => `<button type="button" class="choice-btn" data-action="event-choice" data-index="${i}">
      <b>${esc(c.label || `Option ${i + 1}`)}</b>${c.desc || c.description ? `<span>${esc(c.desc || c.description)}</span>` : ''}</button>`).join('')}`, { kind: 'event' });
}
function checkGameOver() {
  if (!G.state || G.gameOverShown || G.modalOpen) return;
  const year = G.state.date?.y;
  if (!(G.state.gameOver || (isNum(year) && year > GAME_END_YEAR))) return;
  G.gameOverShown = true;
  if (isObserver()) {
    const o = observerOutcomes();
    const yn = (b) => (b ? '✓ yes' : '○ no');
    openModal(`
    <div class="event-date">1900 · the century closes</div>
    <h2>Observer — the final ledger, 1900</h2>
    <dl class="kv">
      <dt>German unification</dt><dd>${yn(o.germany.formed)}${o.germany.formed ? ` · rank #${o.germany.rank ?? '—'}` : ''}</dd>
      <dt>Italian unification</dt><dd>${yn(o.italy.formed)}${o.italy.formed ? ` · rank #${o.italy.rank ?? '—'}` : ''}</dd>
      <dt>Romanian unification</dt><dd>${yn(o.romania.formed)}</dd>
      <dt>Romanian independence</dt><dd>${yn(o.romania.independent)}</dd>
      <dt>Ottoman Balkans left</dt><dd>${fmt(o.ottomanBalkans.current)}/${fmt(o.ottomanBalkans.baseline1836)} (${fmt(o.ottomanBalkans.pctRemaining)}% of 1836)</dd>
      <dt>American Civil War</dt><dd>${o.civilWar.occurred == null ? 'not modelled' : o.civilWar.occurred ? `fought · winner ${o.civilWar.winner ? esc(nationName(o.civilWar.winner)) : 'undecided'}` : 'never came'}</dd>
      <dt>USA Pacific coast</dt><dd>${yn(o.usaPacificCoast.reached)}</dd>
      <dt>Texas annexed</dt><dd>${o.texasAnnexed == null ? 'not modelled' : yn(o.texasAnnexed)}</dd>
      <dt>Brazil abolition</dt><dd>${o.brazilAbolition ? yn(o.brazilAbolition.abolished) : 'not modelled'}</dd>
      <dt>Japan</dt><dd>${o.japan ? `rank #${o.japan.rank ?? '—'} · ${o.japan.modernized ? 'modernized' : 'not modernized'}` : 'not modelled'}</dd>
      <dt>Qing survives</dt><dd>${o.qing ? yn(o.qing.survives) + (o.qing.taiping ? ' (Taiping happened)' : '') : 'not modelled'}</dd>
      <dt>Suez Canal</dt><dd>${o.suez.open ? 'open' + (o.suez.owner ? ' · ' + esc(nationName(o.suez.owner)) : '') : 'never opened'}</dd>
      <dt>Africa colonized</dt><dd>${isNum(o.africaColonization.pctColonized) ? fmt(o.africaColonization.pctColonized) + '%' : '—'}</dd>
      <dt>Ethiopia independent</dt><dd>${o.ethiopia ? yn(o.ethiopia.alive) : 'not modelled'}</dd>
      <dt>Immigration volume</dt><dd>${isNum(o.immigration.total) ? fmt(o.immigration.total) + 'k' : '—'}</dd>
      <dt>World population</dt><dd>${fmt(o.world.pop)}k</dd>
      <dt>World GDP</dt><dd>£${fmt(o.world.gdp)}k</dd>
      <dt>Wars still burning</dt><dd>${fmt(o.warsCount)}</dd>
    </dl>
    <div class="panel-section"><h3>Great Powers, 1900</h3>
      <p>${o.greatPowers.map((id, i) => `${i + 1}. ${esc(nationName(id))}`).join(' · ')}</p></div>
    <p class="muted">That is the history the AI wrote on its own, 1836–1900 — the first fifty
    years in depth, as designed. Take control of a nation, continue into the sandbox past
    1900, or start again and watch it diverge differently.</p>
    <div class="btn-row">
      <button type="button" class="btn btn-gold" data-action="continue-sandbox">Continue sandbox past 1900</button>
      <button type="button" class="btn" data-action="restart">New game</button>
    </div>`, { kind: 'game-over', restore: false });
    return;
  }
  const player = G.state.player;
  const s = stats(player);
  const rank = rankings().find((r) => r.id === player)?.rank ?? '—';
  openModal(`
    <div class="event-date">1900 · the century closes</div>
    <h2>${esc(nationName(player))} — the final ledger, 1900</h2>
    <dl class="kv">
      <dt>Final rank</dt><dd>#${rank}${rank <= 8 ? ' (Great Power)' : ''}</dd>
      <dt>Prestige</dt><dd>${fmt(s.prestige)}</dd>
      <dt>GDP</dt><dd>£${fmt(s.gdp)}k</dd>
      <dt>Population</dt><dd>${fmt(s.pop)}k</dd>
      <dt>Provinces</dt><dd>${fmt(s.provinces)}</dd>
      <dt>Treasury</dt><dd>£${fmt(s.treasury)}k</dd>
    </dl>
    <div class="panel-section"><h3>Journal</h3>${objectivesHtml()}</div>
    <p class="muted">History as it happened is one path; yours was another. The game ends at
    1900 by design — or continue into the sandbox and see what the new century makes of it.</p>
    <div class="btn-row">
      <button type="button" class="btn btn-gold" data-action="continue-sandbox">Continue sandbox past 1900</button>
      <button type="button" class="btn" data-action="restart">New game</button>
    </div>`, { kind: 'game-over', restore: false });
}

/* ---------------- game loop ---------------- */
function fallbackTickDay(state) {
  // Only if engine.js is missing: advance the calendar so the UI stays alive.
  state.day = (state.day || 0) + 1;
  const d = state.date || (state.date = { y: 1836, m: 1, d: 1 });
  const daysInMonth = [31, (d.y % 4 === 0 && d.y % 100 !== 0) || d.y % 400 === 0 ? 29 : 28,
    31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  d.d += 1;
  if (d.d > daysInMonth[d.m - 1]) { d.d = 1; d.m += 1; if (d.m > 12) { d.m = 1; d.y += 1; } }
  if (d.y > GAME_END_YEAR) state.gameOver = true;
}
function tickDays(n) {
  if (!G.state) return;
  const tickDay = G.api?.engine?.tickDay;
  for (let i = 0; i < n; i++) {
    if (typeof tickDay === 'function') {
      try { tickDay(G.state); } catch (e) { G.paused = true; toast(`Simulation error: ${e.message}`, true); break; }
    } else {
      if (!G.warnedNoEngine) { G.warnedNoEngine = true; toast('Engine module missing — calendar-only mode.', true); }
      fallbackTickDay(G.state);
    }
    if (G.state.pendingEvent) {
      if (isObserver()) resolveObserverEvent(); // never stall the observer clock
      else if (!(G.modalOpen && G.pauseMachine.userOverrode)) break;
    }
  }
  recordStatHistory();
  // GDP history sample for the focus nation (reset when inspection changes).
  const focus = focusNation();
  if (G.gdpNation !== focus) { G.gdpHistory = []; G.gdpNation = focus; }
  const gdp = focus ? stats(focus).gdp : null;
  if (isNum(gdp) && G.gdpHistory[G.gdpHistory.length - 1] !== gdp) {
    G.gdpHistory.push(gdp);
    if (G.gdpHistory.length > 220) G.gdpHistory.shift();
  }
  // Auto-pause: new war involving the player. Newspaper headline when the
  // flavor module is present, plain sides-list otherwise.
  for (const w of warsList()) {
    if (!G.knownWarIds.has(w.id)) {
      G.knownWarIds.add(w.id);
      const headline = headlineForCategory('war_declared', {
        nation: (w.attackers || [])[0], other: (w.defenders || [])[0],
        place: (w.defenders || [])[0] ? capitalName(w.defenders[0]) : null,
        seed: `war|${w.id}` });
      if (isObserver()) {
        toast(headline ? `🗞 ${headline}`
          : `⚔ War: ${(w.attackers || []).map(nationName).join(', ')} vs ${(w.defenders || []).map(nationName).join(', ')}`);
      } else if (w.attackers?.includes(G.state.player) || w.defenders?.includes(G.state.player)) {
        // Notification pause (no modal, no restore): hold the clock so the
        // declaration is not missed - unless the user deliberately unpaused
        // during an open event modal, in which case their choice stands.
        if (!(G.modalOpen && G.pauseMachine.userOverrode)) G.paused = true;
        toast(headline ? `⚔ 🗞 ${headline}`
          : `⚔ War! ${(w.attackers || []).map(nationName).join(', ')} vs ${(w.defenders || []).map(nationName).join(', ')}`, true);
      }
    }
  }
  // Major log entries surface as newspaper-headline toasts (AI events never
  // reach pendingEvent, so the log is where history announces itself). In
  // player mode only other nations' majors toast; your own arrive by modal.
  const log = Array.isArray(G.state.eventLog) ? G.state.eventLog : [];
  if (log.length > G.lastLogCount) {
    const fresh = log.slice(G.lastLogCount)
      .filter((x) => x && isMajorLogEntry(x) &&
        (isObserver() || x.nation !== G.state.player)).slice(0, 2);
    for (const e of fresh) {
      if (!toastHeadline(e) && isObserver()) {
        toast(`👁 ${e.title || 'Event'}${e.nation ? ` (${nationName(e.nation)})` : ''}`);
      }
    }
  }
  G.lastLogCount = log.length;
  // Diplomacy/digest/staff-order notifications toast (round 4 feedback loop).
  const notes = Array.isArray(G.state.notifications) ? G.state.notifications : [];
  if (G.lastNotifCount == null) G.lastNotifCount = notes.length;
  if (notes.length > G.lastNotifCount) {
    for (const nt of notes.slice(G.lastNotifCount)
      .filter((x) => ['diplomacy', 'digest', 'military'].includes(x.kind)).slice(0, 3)) {
      toast(nt.text);
    }
  }
  G.lastNotifCount = notes.length;
  renderTop(); renderWarBanner(); renderHistoryWatch(n >= 7); renderOutliner(n >= 7); // force on big QA tick jumps
  if (performance.now() - G.lastMapRender > 220) renderMapDynamic();
  if (performance.now() - G.lastPanelRender > 1600) { G.panelDirty = true; renderPanel(); }
  renderBattleCard();
  checkPendingEvent();
  checkGameOver();
}
function startLoop() {
  if (G.loopTimer) return;
  let last = performance.now();
  G.loopTimer = setInterval(() => {
    const now = performance.now();
    const dt = Math.min(0.5, (now - last) / 1000);
    last = now;
    if (!G.state || G.paused || document.hidden) return;
    G.tickAcc += SPEED_DAYS_PER_SEC[G.speed] * dt;
    // Tick budget: never let one interval monopolise a phone CPU. Cap days
    // per interval (accumulator carries the rest, capped so a stall does
    // not fast-forward in a burst) - top speed stays responsive.
    const maxDays = isMobileLayout() ? 2 : 6;
    G.tickAcc = Math.min(G.tickAcc, maxDays * 3);
    const days = Math.min(Math.floor(G.tickAcc), maxDays);
    if (days > 0) { G.tickAcc -= days; tickDays(days); }
  }, 100);
}

/* ---------------- actions ---------------- */
const PLAYER_ACTIONS = new Set(['build', 'cancel-construction', 'recruit', 'recruit-fleet', 'colonize',
  'blockade', 'split-army', 'merge-army', 'mobilize', 'demobilize', 'enact-law', 'research',
  'take-decision', 'confirm-decision', 'pm-apply', 'toggle-subsidy', 'pm-apply-nation', 'expand-building-level', 'confirm-demolish', 'set-diplo-focus', 'clear-diplo-focus', 'propose-pact', 'create-trade', 'delete-trade', 'improve-relations', 'declare-war',
  'make-peace', 'white-peace', 'add-goal', 'move-mode', 'start-play', 'back-play',
  'back-down', 'front-order', 'start-megaproject', 'movement-response',
  'charter-company', 'expand-company', 'build-ship', 'fleet-return',
  'promote-general', 'promote-admiral', 'gen-assign', 'gen-relieve', 'adm-assign', 'adm-relieve']);
function handleAction(action, el) {
  const player = G.state?.player;
  const refresh = () => refreshAll();
  if (action !== 'top-menu' && G.topMenuOpen) {
    G.topMenuOpen = false; document.body.classList.remove('top-menu-open');
  }
  // Defence in depth: controls are disabled in observer mode, but never let a
  // stale/enabled control issue orders for an AI nation.
  if (isObserver() && PLAYER_ACTIONS.has(action)) { toast(OBSERVER_MSG, true); return; }
  switch (action) {
    case 'start-nation': startGame(el.dataset.nation); break;
    case 'menu-play': case 'menu-settings': case 'menu-setting':
    case 'sel-back': case 'sel-pick': case 'sel-search-pick': case 'sel-play':
    case 'sel-region': case 'sel-zoom': case 'sel-random': case 'sel-toggle-list': case 'sel-sheet-toggle':
      handleSelAction(action, el); break;
    case 'start-observer': startGame('OBSERVER'); break;
    case 'take-control': takeControl(el.dataset.nation); break;
    case 'release-control': releaseControl(); break;
    case 'inspect-nation': setInspected(el.dataset.nation); break;
    case 'outliner-toggle':
      G.outlinerCollapsed = !G.outlinerCollapsed; renderOutliner(true); break;
    case 'outliner-army': {
      selectArmy(el.dataset.army);
      const army = armiesList().find((a) => String(a.id) === String(el.dataset.army));
      if (army) centerOnProvince(army.province, Math.max(G.view.k, 3));
      break;
    }
    case 'goto-province': {
      selectProvince(el.dataset.province);
      centerOnProvince(el.dataset.province, Math.max(G.view.k, 3));
      G.tab = 'province'; renderPanel(true); break;
    }
    case 'outliner-province':
      selectProvince(el.dataset.province);
      centerOnProvince(el.dataset.province, Math.max(G.view.k, 3)); break;
    case 'outliner-battle': {
      const b = battlesList().find((x) => String(x.id) === String(el.dataset.battle));
      if (b) { G.selectedBattle = b.id; G.selectedProvince = b.province;
        renderMapDynamic(); renderBattleCard(); centerOnProvince(b.province, Math.max(G.view.k, 3));
        G.activeTab = 'military'; G.panelDirty = true; renderPanel(true); }
      break;
    }
    case 'history-toggle':
      G.historyCollapsed = !G.historyCollapsed; renderHistoryWatch(true); break;
    case 'help': showHelp(); break;
    case 'flavor-next': advanceFlavor(); break;
    case 'close-modal': closeModal(); break;
    case 'continue-sandbox':
      if (G.state) { G.state.sandboxMode = true; G.state.gameOver = false; }
      closeModal(); toast('Sandbox mode — past 1900, history is unwritten.'); break;
    case 'save': saveGame(); break;
    case 'load': loadGame(); break;
    case 'restart': restartToSelect(); break;
    case 'toggle-pause':
      G.paused = !G.paused; noteUserClockChange(); renderTop(); break;
    case 'top-menu':
      G.topMenuOpen = !G.topMenuOpen;
      document.body.classList.toggle('top-menu-open', G.topMenuOpen);
      el.setAttribute('aria-expanded', String(G.topMenuOpen)); break;
    case 'ui-scale':
      G.uiComfortable = !G.uiComfortable;
      document.body.classList.toggle('ui-comfortable', G.uiComfortable);
      try { localStorage.setItem('victoria-ian-ui-scale', G.uiComfortable ? 'comfortable' : 'compact'); } catch { /* private mode */ }
      renderTop(); break;
    case 'sheet-toggle': {
      // Tap cycles peek -> half -> full -> peek (drag handled separately;
      // a drag sets G.sheetDragged so the click that follows is ignored).
      if (G.sheetDragged) { G.sheetDragged = false; break; }
      setSheet(G.sheetState === 'peek' ? 'half' : G.sheetState === 'half' ? 'full' : 'peek');
      break;
    }
    case 'speed':
      G.speed = clamp(parseInt(el.dataset.speed, 10) || 2, 1, 5); G.paused = false; noteUserClockChange(); renderTop(); break;
    case 'speed-cycle':
      G.speed = G.speed >= 5 ? 1 : G.speed + 1; G.paused = false; noteUserClockChange(); renderTop(); break;
    case 'speed-step':
      G.speed = clamp(G.speed + (parseInt(el.dataset.dir, 10) || 0), 1, 5);
      G.paused = false; noteUserClockChange(); renderTop(); break;
    case 'map-mode':
      G.mapMode = el.dataset.mode; renderMapDynamic(); break;
    case 'zoom-in': zoomBy(1.3); break;
    case 'zoom-out': zoomBy(1 / 1.3); break;
    case 'zoom-reset': initialView(true); break;
    case 'region-jump': jumpToRegion(el.dataset.region, true); break;
    case 'start-megaproject': {
      const r = callApi(sim().startMegaproject, [G.state, player, el.dataset.project],
        'Construction begun — an army of navvies descends.');
      if (r.ok) refresh(); break;
    }
    case 'colonize': {
      const r = callApi(sim().queueColonization, [G.state, player, el.dataset.province],
        `Colonization of ${prov(el.dataset.province).name} begun — settlers embark.`);
      if (r.ok) refresh(); break;
    }
    case 'legend-toggle': {
      const legend = $('#mapLegend');
      if (legend) legend.dataset.touched = '1';
      legend?.classList.toggle('legend-collapsed');
      if (legend) {
        const body = legend.querySelector('.legend-body')?.innerHTML || '';
        legend.innerHTML = legendHtml(body);
      }
      break;
    }
    case 'map-anim': {
      G.mapAnim = !G.mapAnim;
      try { localStorage.setItem('victoria-ian-map-anim', G.mapAnim ? 'on' : 'off'); } catch { /* private mode */ }
      applyMapAnim(); renderTop(); break;
    }
    case 'event-pacing': {
      const order = ['calm', 'normal', 'lively'];
      const cur = order.indexOf(G.state.eventPacing || 'normal');
      G.state.eventPacing = order[(cur + 1) % order.length];
      toast(`Event frequency: ${G.state.eventPacing}. Major historical events always interrupt; flavour goes to the journal on calm/normal.`);
      renderTop(); break;
    }
    case 'dismiss-hint':
      try { localStorage.setItem(`pax-hint-${el.dataset.tab}`, '1'); } catch {}
      G.panelDirty = true; renderPanel(true); break;
    case 'tab':
      G.activeTab = el.dataset.tab; G.panelDirty = true; renderPanel(true);
      if (isMobileLayout() && G.sheetState === 'peek') setSheet('half');
      el.scrollIntoView?.({ block: 'nearest', inline: 'center' });
      break;
    case 'collapse-panel':
      if (isMobileLayout()) setSheet('peek');
      else { $('#sidePanel').hidden = true; $('#expandBtn').hidden = false; }
      break;
    case 'expand-panel':
      $('#sidePanel').hidden = false; $('#expandBtn').hidden = true;
      if (isMobileLayout()) setSheet('half');
      break;
    case 'goto-province': selectProvince(el.dataset.province); centerOnProvince(el.dataset.province, Math.max(G.view.k, 3)); break;
    case 'goto-capital': {
      const cap = nationState(el.dataset.nation).capital || nationDef(el.dataset.nation).capital;
      if (cap) { selectProvince(cap); fitNationView(el.dataset.nation, true); }
      break;
    }
    case 'select-army': selectArmy(el.dataset.army); G.activeTab = 'military'; G.panelDirty = true; renderPanel(true); break;
    case 'move-mode':
      G.selectedArmy = el.dataset.army; G.moveMode = true; updateMoveHint(); renderMapDynamic();
      if (isMobileLayout()) setSheet('peek'); // destination must be tappable
      toast(isCoarsePointer()
        ? 'Tap a destination province to march.'
        : 'Click a destination province (right-click works too).'); break;
    case 'close-battle': G.selectedBattle = null; renderBattleCard(); break;
    case 'battle-report': {
      G.selectedBattle = el.dataset.battle;
      G.activeTab = 'military'; G.panelDirty = true; renderPanel(true);
      openPanelSheet('half'); break;
    }
    case 'pm-apply': {
      const r = callApi(sim().setProductionMethod,
        [G.state, el.dataset.province, el.dataset.building, el.dataset.pm],
        'Production method changed.');
      if (r.ok) { G.pmPreview = null; refresh(); }
      break;
    }
    case 'pm-cancel':
      G.pmPreview = null; G.panelDirty = true; renderPanel(true); break;
    case 'top-box':
      G.activeTab = el.dataset.tab; G.buildingDetail = null;
      G.panelDirty = true; renderPanel(true); openPanelSheet('half'); break;
    case 'buildings-tab':
      G.buildingsTab = el.dataset.tab; G.panelDirty = true; renderPanel(true); break;
    case 'detail-tab':
      G.detailTab = el.dataset.tab; G.panelDirty = true; renderPanel(true); break;
    case 'expand-building':
      G.expandedBuilding = G.expandedBuilding === el.dataset.building ? null : el.dataset.building;
      G.panelDirty = true; renderPanel(true); break;
    case 'toggle-ownership':
      G.ownershipOpen = G.ownershipOpen === el.dataset.building ? null : el.dataset.building;
      G.panelDirty = true; renderPanel(true); break;
    case 'toggle-subsidy': {
      const on = !(nationState(player).subsidies?.[el.dataset.building]);
      const r = callApi(sim().setSubsidy, [G.state, player, el.dataset.building, on], '');
      if (r.ok) refresh();
      break;
    }
    case 'pm-preview-nation': {
      const bid2 = el.dataset.building;
      const rows = allProvinces().filter((x) => x.owner === player && x.buildings?.[bid2]?.level);
      const allCurrent = rows.length && rows.every((x) => x.buildings[bid2].pm === el.dataset.pm);
      G.pmPreviewNation = allCurrent ? null : { bid: bid2, pmId: el.dataset.pm };
      G.panelDirty = true; renderPanel(true); break;
    }
    case 'pm-cancel-nation':
      G.pmPreviewNation = null; G.panelDirty = true; renderPanel(true); break;
    case 'pm-apply-nation': {
      let changed = 0;
      for (const x of allProvinces().filter((q) => q.owner === player && q.buildings?.[el.dataset.building]?.level)) {
        const r = sim().setProductionMethod(G.state, x.id, el.dataset.building, el.dataset.pm);
        if (r.ok) changed++;
      }
      G.pmPreviewNation = null;
      toast(changed ? `Production method applied in ${changed} province(s).` : 'No province could switch (technology?).', !changed);
      refresh(); break;
    }
    case 'pm-preview-detail': {
      const d = G.buildingDetail; if (!d) break;
      const cur = prov(d.province).buildings?.[d.building]?.pm;
      G.pmPreview = el.dataset.pm === cur ? null
        : { province: d.province, building: d.building, pmId: el.dataset.pm };
      G.panelDirty = true; renderPanel(true); break;
    }
    case 'open-building-detail': {
      G.savedPanelScroll = $('#panelContent')?.scrollTop ?? 0;
      G.savedPanelTab = G.activeTab;
      selectProvince(el.dataset.province);
      G.buildingDetail = { province: el.dataset.province, building: el.dataset.building };
      G.detailTab = 'info'; G.activeTab = 'province';
      G.panelDirty = true; renderPanel(true);
      const pc = $('#panelContent'); if (pc) pc.scrollTop = 0;
      if (isMobileLayout()) setSheet('full');
      break;
    }
    case 'close-building-detail': {
      G.buildingDetail = null; G.pmPreview = null;
      if (G.savedPanelTab) G.activeTab = G.savedPanelTab;
      G.restorePanelScroll = G.savedPanelScroll;
      G.panelDirty = true; renderPanel(true);
      if (isMobileLayout() && G.sheetState === 'full') setSheet('half');
      break;
    }
    case 'expand-building-level': {
      const r = callApi(sim().queueConstruction,
        [G.state, player, el.dataset.province, el.dataset.building],
        'Expansion queued.');
      if (r.ok) refresh();
      break;
    }
    case 'demolish-building': {
      const def2 = getOf(data().BUILDINGS, el.dataset.building) || {};
      openModal(`<h2>Demolish ${esc(def2.name || titleCase(el.dataset.building))}?</h2>
        <p>One level in ${esc(prov(el.dataset.province).name)} will be torn down. Jobs and output go with it. This cannot be undone.</p>
        <div class="btn-row">
          <button type="button" class="btn btn-danger" data-action="confirm-demolish"
            data-province="${esc(el.dataset.province)}" data-building="${esc(el.dataset.building)}">Demolish one level</button>
          <button type="button" class="btn" data-action="close-modal">Cancel</button>
        </div>`, { kind: 'confirm' });
      break;
    }
    case 'confirm-demolish': {
      const r = callApi(sim().demolishBuilding,
        [G.state, el.dataset.province, el.dataset.building], '');
      closeModal();
      if (r.ok) refresh();
      break;
    }
    case 'good-detail':
      showGoodDetail(el.dataset.province, el.dataset.good); break;
    case 'build': {
      const r = callApi(sim().queueConstruction, [G.state, player, el.dataset.province, el.dataset.building],
        `Queued ${getOf(data().BUILDINGS, el.dataset.building)?.name || titleCase(el.dataset.building)} in ${prov(el.dataset.province).name}.`);
      if (r.ok) refresh(); break;
    }
    case 'cancel-construction': {
      const r = callApi(sim().cancelConstruction, [G.state, player, parseInt(el.dataset.index, 10)], 'Construction cancelled.');
      if (r.ok) refresh(); break;
    }
    case 'recruit': {
      const r = callApi(mil().recruitBrigade, [G.state, player, el.dataset.province, el.dataset.unit],
        `Recruiting ${getOf(data().UNIT_TYPES, el.dataset.unit)?.name || titleCase(el.dataset.unit)} in ${prov(el.dataset.province).name}.`);
      if (r.ok) refresh(); break;
    }
    case 'recruit-fleet': {
      const r = callApi(mil().recruitFleet, [G.state, player, el.dataset.province], 'Fleet recruited.');
      if (r.ok) refresh(); break;
    }
    case 'blockade': {
      const r = callApi(mil().orderBlockade, [G.state, el.dataset.fleet, G.selectedProvince],
        `Blockading ${prov(G.selectedProvince).name}.`);
      if (r.ok) refresh(); break;
    }
    case 'movement-response': {
      const r = callApi(sim().respondToMovement,
        [G.state, player, el.dataset.movement, el.dataset.response], 'The government answers.');
      if (r.ok) refresh(); break;
    }
    case 'charter-company': {
      const r = callApi(sim().charterCompany, [G.state, player, el.dataset.company], 'Company chartered.');
      if (r.ok) refresh(); break;
    }
    case 'expand-company': {
      const r = callApi(sim().expandCompany, [G.state, player, el.dataset.company], 'Company expanded.');
      if (r.ok) refresh(); break;
    }
    case 'build-ship': {
      const r = callApi(mil().recruitFleet,
        [G.state, player, el.dataset.province, el.dataset.class, 1], 'Hull laid down.');
      if (r.ok) refresh(); break;
    }
    case 'fleet-return': {
      const r = callApi(mil().returnFleetToPort, [G.state, el.dataset.fleet], 'Fleet returns to port.');
      if (r.ok) refresh(); break;
    }
    case 'promote-general':
    case 'promote-admiral': {
      const kind = action === 'promote-admiral' ? 'admiral' : 'general';
      const r = callApi(mil().promoteGeneral, [G.state, player, { kind }], '');
      if (r.ok) refresh(); break;
    }
    case 'gen-assign': {
      const r = callApi(mil().assignGeneral, [G.state, el.dataset.unit, el.dataset.general], '');
      if (r.ok) refresh(); break;
    }
    case 'gen-relieve': {
      const r = callApi(mil().assignGeneral, [G.state, el.dataset.unit, null], 'General relieved.');
      if (r.ok) refresh(); break;
    }
    case 'adm-assign': {
      const r = callApi(mil().assignAdmiral, [G.state, el.dataset.unit, el.dataset.general], '');
      if (r.ok) refresh(); break;
    }
    case 'adm-relieve': {
      const r = callApi(mil().assignAdmiral, [G.state, el.dataset.unit, null], 'Admiral relieved.');
      if (r.ok) refresh(); break;
    }
    case 'split-army': {
      const army = armiesList().find((a) => String(a.id) === String(el.dataset.army));
      const half = (army?.brigades || []).map((_, i) => i).filter((i) => i % 2 === 1);
      const r = callApi(mil().splitArmy, [G.state, el.dataset.army, half], 'Army split.');
      if (r.ok) refresh(); break;
    }
    case 'merge-army': {
      const r = callApi(mil().mergeArmies, [G.state, el.dataset.army, el.dataset.other], 'Armies merged.');
      if (r.ok) refresh(); break;
    }
    case 'mobilize': {
      const r = callApi(mil().mobilize, [G.state, player], 'Reserves mobilised. The nation holds its breath.');
      if (r.ok) refresh(); break;
    }
    case 'demobilize': {
      const r = callApi(mil().demobilize, [G.state, player], 'Reserves demobilised.');
      if (r.ok) refresh(); break;
    }
    case 'enact-law': {
      const r = callApi(sim().startLawEnactment, [G.state, player, el.dataset.group, el.dataset.law],
        'Enactment begun — interest groups will have their say.');
      if (r.ok) refresh(); break;
    }
    case 'research': {
      const r = callApi(sim().setResearch, [G.state, player, el.dataset.tech],
        `Researching ${getOf(data().TECHS, el.dataset.tech)?.name || titleCase(el.dataset.tech)}.`);
      if (r.ok) refresh(); break;
    }
    case 'take-decision': {
      let d = null;
      try { d = ev().availableDecisions(G.state, player).find((x) => x.id === el.dataset.decision); } catch { d = null; }
      if (!d) { toast('Unknown decision.', true); break; }
      if (!d.ok) { toast(`Locked — ${d.label}: ${d.reason || 'requirements not met.'}`, true); break; }
      if (d.confirm) confirmDecisionModal(d, player);
      else executeDecision(d.id);
      break;
    }
    case 'confirm-decision': executeDecision(el.dataset.decision); break;
    case 'close-modal': closeModal(); break;
    case 'decision-filter':
      G.decisionFilter = el.dataset.filter; G.panelDirty = true; renderPanel(true); break;
    case 'create-trade': {
      const r = callApi(sim().createTradeRoute,
        [G.state, player, G.tradeForm.good, G.tradeForm.partner, G.tradeForm.importing],
        `Trade route opened with ${nationName(G.tradeForm.partner)}.`);
      if (r.ok) refresh(); break;
    }
    case 'delete-trade': {
      const r = callApi(sim().deleteTradeRoute, [G.state, player, parseInt(el.dataset.index, 10)], 'Trade route closed.');
      if (r.ok) refresh(); break;
    }
    case 'diplo-target':
      G.diplomacyTarget = el.dataset.nation; G.panelDirty = true; renderPanel(true);
      openPanelSheet('half'); break;
    case 'diplo-picker':
      G.diploPickerOpen = !G.diploPickerOpen; G.panelDirty = true; renderPanel(true); break;
    case 'set-diplo-focus': {
      const r = callApi(diplo().setDiplomaticFocus, [G.state, player, el.dataset.nation], '');
      if (r.ok) { G.diploPickerOpen = false; G.diplomacyTarget = el.dataset.nation; refresh(); }
      break;
    }
    case 'clear-diplo-focus': {
      const r = callApi(diplo().clearDiplomaticFocus, [G.state, player], '');
      if (r.ok) refresh(); break;
    }
    case 'propose-pact': {
      const r = diplo().proposePact(G.state, player, el.dataset.nation, el.dataset.pact);
      toast(r.msg, !r.ok);
      refresh(); break;
    }
    case 'improve-relations': {
      // No API for gifts in SPEC; small, explicit state mutation (relations + treasury).
      const target = el.dataset.nation; const cost = 20;
      const n = nationState(player);
      if ((n.treasury ?? 0) < cost) { toast(`Not enough treasury (need £${cost}k).`, true); break; }
      n.treasury -= cost;
      G.state.relations = G.state.relations || {};
      const key = `${player}|${target}`;
      const cur = relation(player, target);
      G.state.relations[key] = clamp(cur + 15, -200, 200);
      toast(`Gift sent to ${nationName(target)} (£20k) — relations ${fmtSigned(cur)} → ${fmtSigned(G.state.relations[key])}.`);
      (G.state.eventLog ||= []).push({ day: G.state.day, date: { ...G.state.date }, title: 'Gift to ' + nationName(target), text: `Relations ${fmtSigned(cur)} → ${fmtSigned(G.state.relations[key])} for £20k.`, nation: player, eventId: 'gift' });
      refresh(); break;
    }
    case 'declare-war': {
      const target = el.dataset.nation;
      const goal = { nation: player, type: G.warGoalType, target,
        state: G.warGoalType === 'annex_state' ? G.warGoalState : undefined };
      const warHeadline = headlineForCategory('war_declared', { nation: player,
        other: target, place: capitalName(target), seed: `declare|${player}|${target}|${G.state.day}` });
      const r = callApi(mil().declareWar, [G.state, player, target, goal],
        warHeadline ? `🗞 ${warHeadline}` : `War declared on ${nationName(target)}!`);
      if (r.ok) { G.paused = true; refresh(); }
      break;
    }
    case 'open-war':
      G.activeTab = 'military'; G.panelDirty = true; renderPanel(true);
      openPanelSheet('half'); break;
    case 'make-peace':
    case 'white-peace': {
      const war = warsList().find((w) => String(w.id) === String(el.dataset.war));
      if (!war) { toast('That war is over.', true); break; }
      const white = action === 'white-peace';
      const peaceOther = [...(war.attackers || []), ...(war.defenders || [])]
        .find((id) => id !== player);
      const peaceMsg = (() => {
        const h = headlineForCategory('peace', { nation: player, other: peaceOther,
          seed: `peace|${war.id}` });
        return h ? `🗞 ${h}` : (white
          ? 'White peace concluded — status quo ante bellum.' : 'Peace concluded.');
      })();
      const selected = white ? new Set() : peaceSelectionFor(war);
      const terms = (war.goals || []).filter((g, i) => selected.has(i));
      if (typeof diplo().enforcePeace === 'function') {
        let budget = null; let cost = 0;
        if (typeof diplo().peaceTerms === 'function') {
          try {
            const pt = diplo().peaceTerms(G.state, war.id);
            const mySide = war.attackers.includes(player) ? war.attackers : war.defenders;
            budget = pt?.terms?.find((t) => mySide.includes(t.nation))?.available;
            cost = (pt?.terms || []).filter((t) => selected.has(t.index))
              .reduce((sum, t) => sum + (t.cost || 0), 0);
          } catch { budget = null; }
        }
        if (!white && isNum(budget) && cost > budget) {
          toast(`The enemy refuses: those terms cost ${fmt(cost)} and your enforceable budget is ${fmt(budget)} (warscore + enemy exhaustion + collapsing war support).`, true);
          break;
        }
        const r = callApi(diplo().enforcePeace, [G.state, war.id, [...selected]],
          peaceMsg);
        if (r.ok) { delete G.peaceSelection[war.id]; refresh(); }
        break;
      }
      // makePeace enforces whatever it is given; the refusal check lives here.
      let acceptable = true; let outlook = null;
      if (typeof mil().peaceOffer === 'function') {
        try { outlook = mil().peaceOffer(G.state, war.id, player); } catch { outlook = null; }
      }
      if (outlook) {
        const cost = terms.reduce((sum, g) => {
          if (typeof mil().goalCost === 'function') {
            try { const c = mil().goalCost(G.state, g); if (isNum(c)) return sum + c; } catch { /* below */ }
          }
          return sum + 10;
        }, 0);
        const oppExhaustion = Math.max(0, ...(war.attackers.includes(player) ? war.defenders : war.attackers)
          .map((id) => { const v = nationState(id).warExhaustion || 0; return v <= 1.5 ? v : v / 100; }));
        const years = isNum(war.startDay) ? (G.state.day - war.startDay) / 365 : 0;
        acceptable = white
          ? (oppExhaustion > 0.25 || (outlook.score ?? 0) > -15 || years > 2.5)
          : ((outlook.score ?? 0) >= cost - oppExhaustion * 45 - Math.max(0, years - 1) * 4);
        if (!acceptable) {
          toast(`The enemy refuses: those terms need about ${fmt(cost)} warscore and you hold ${fmtSigned(outlook.score)}. Win battles, occupy the goal, or wait for exhaustion.`, true);
          break;
        }
      }
      const r = callApi(mil().makePeace, [G.state, war.id,
        white ? { from: player, whitePeace: true } : { from: player, terms }],
        peaceMsg);
      if (r.ok) { delete G.peaceSelection[war.id]; refresh(); }
      break;
    }
    case 'start-play': {
      const target = el.dataset.nation;
      const goal = { nation: player, type: G.warGoalType, target,
        state: G.warGoalType === 'annex_state' ? G.warGoalState : undefined };
      const r = callApi(diplo().startPlay, [G.state, player, target, goal],
        `Diplomatic play opened against ${nationName(target)} — the chancelleries stir.`);
      if (r.ok) refresh(); break;
    }
    case 'back-play': {
      const r = callApi(diplo().backPlay, [G.state, el.dataset.play, player, el.dataset.side],
        'Your backing is announced to every court in Europe.');
      if (r.ok) refresh(); break;
    }
    case 'back-down': {
      const r = callApi(diplo().backDown, [G.state, el.dataset.play, player],
        'You back down and concede the goal. Humiliating, but cheaper than war.');
      if (r.ok) refresh(); break;
    }
    case 'front-order': {
      const setter = frontOrderSetter();
      const r = callApi(setter, [G.state, el.dataset.army, el.dataset.order],
        el.dataset.order === 'manual' ? 'Manual command — the army awaits your orders.'
          : `Army order set: ${titleCase(el.dataset.order)}.`);
      if (r.ok) refresh(); break;
    }
    case 'open-diplomacy':
      G.activeTab = 'diplomacy'; G.panelDirty = true; renderPanel(true);
      openPanelSheet('half'); break;
    case 'add-goal': {
      const war = warsList().find((w) => String(w.id) === String(el.dataset.war));
      const enemy = [...(war?.attackers || []), ...(war?.defenders || [])].find((id) => id !== player);
      const r = callApi(mil().addWarGoal, [G.state, el.dataset.war,
        { nation: player, type: 'humiliate', target: enemy }], 'War goal added: humiliate the enemy.');
      if (r.ok) refresh(); break;
    }
    case 'event-choice': {
      const idx = parseInt(el.dataset.index, 10) || 0;
      let result = '';
      if (typeof ev().applyEventChoice === 'function') {
        try { result = ev().applyEventChoice(G.state, idx) || ''; }
        catch (e) { toast(`Event error: ${e.message}`, true); }
      } else if (G.state) G.state.pendingEvent = null;
      closeModal();
      if (result) toast(String(result));
      refresh();
      checkPendingEvent();
      break;
    }
    default: break;
  }
}
function handleBind(el) {
  const player = G.state?.player;
  const bind = el.dataset.bind;
  if (bind === 'nation-search') { selSearchInput(el.value); return; }
  if (bind === 'decision-search') { G.decisionSearch = el.value; G.panelDirty = true; renderPanel(true);
    const inp = document.querySelector('[data-bind="decision-search"]');
    if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); } return; }
  if (bind === 'diplo-search') { G.diploSearch = el.value; G.panelDirty = true; renderPanel(true);
    const inp = document.querySelector('[data-bind="diplo-search"]');
    if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); } return; }
  if (bind === 'peace-goal') {
    const war = warsList().find((w) => String(w.id) === String(el.dataset.war));
    if (war) {
      const set = peaceSelectionFor(war);
      const idx = parseInt(el.dataset.index, 10);
      if (el.checked) set.add(idx); else set.delete(idx);
      G.panelDirty = true; renderPanel(true);
    }
    return;
  }
  if (bind === 'inspect-nation') { setInspected(el.value); return; }
  if (isObserver() && ['tax', 'tariff', 'gov-spending', 'pm', 'general', 'admiral'].includes(bind)) {
    toast(OBSERVER_MSG, true);
    G.panelDirty = true; renderPanel(true); // restore the control's real value
    return;
  }
  if (bind === 'tax' || bind === 'tariff' || bind === 'gov-spending') {
    const v = clamp(parseFloat(el.value) / 100, 0, 1);
    const label = $(`#sl-${bind}-val`); if (label) label.textContent = `${fmt(v * 100)}%`;
    // Live preview BEFORE committing on release: projected revenue/balance.
    const n0 = nationState(player);
    const changes = bind === 'tax' ? { taxRate: v } : bind === 'tariff' ? { tariffRate: v } : { govSpending: v };
    const proj = sim().projectBudget ? sim().projectBudget(G.state, player, changes) : null;
    const pv = $('#budgetPreview');
    if (pv && proj) {
      pv.innerHTML = `Projected: taxes £${fmt(proj.taxIncome, 1)}k/wk (${fmtSigned(proj.deltaTax, 1)}), ` +
        `tariffs £${fmt(proj.tariffs, 1)}k/wk (${fmtSigned(proj.deltaTariff, 1)}), ` +
        `spending £${fmt(proj.govCost, 1)}k/wk (${fmtSigned(proj.deltaGov, 1)}) → ` +
        `<b>balance ${fmtSigned(proj.balance, 1)}/wk (${fmtSigned(proj.deltaBalance, 1)})</b>.` +
        (bind === 'tax' && v > n0.taxRate ? ' Higher taxes squeeze SoL and feed radicals.' : '') +
        (bind === 'tariff' && v > n0.tariffRate ? ' Higher tariffs raise consumer prices.' : '');
    }
    const fn = bind === 'tax' ? sim().setTax : bind === 'tariff' ? sim().setTariff : sim().setGovSpending;
    if (typeof fn === 'function') {
      try { fn(G.state, player, v); } catch (e) { toast(e.message, true); }
    } else {
      const n = nationState(player);
      if (bind === 'tax') n.taxRate = v; else if (bind === 'tariff') n.tariffRate = v; else n.govSpending = v;
    }
    renderTop();
  } else if (bind === 'pm-preview') {
    // Preview only: show IO/cost/profit deltas, apply/cancel decides.
    const cur = prov(el.dataset.province).buildings?.[el.dataset.building]?.pm;
    G.pmPreview = el.value === cur ? null
      : { province: el.dataset.province, building: el.dataset.building, pmId: el.value };
    G.panelDirty = true; renderPanel(true);
  } else if (bind === 'general') {
    // '__promote__' is the picker pseudo-option: promote + assign at once.
    const r = el.value === '__promote__'
      ? callApi(mil().promoteGeneral, [G.state, G.state.player, { assignArmyId: el.dataset.army }], '')
      : callApi(mil().assignGeneral,
        [G.state, el.dataset.army, el.value || null],
        el.value ? `${commanderName(el.value)} takes command.` : 'General relieved.');
    if (r.ok) refreshAll();
  } else if (bind === 'admiral') {
    const r = el.value === '__promote__'
      ? callApi(mil().promoteGeneral, [G.state, G.state.player, { kind: 'admiral', assignFleetId: el.dataset.fleet }], '')
      : callApi(mil().assignAdmiral,
        [G.state, el.dataset.fleet, el.value || null],
        el.value ? `${commanderName(el.value)} takes command.` : 'Admiral relieved.');
    if (r.ok) refreshAll();
  } else if (bind === 'trade-good') G.tradeForm.good = el.value;
  else if (bind === 'trade-partner') G.tradeForm.partner = el.value;
  else if (bind === 'trade-dir') G.tradeForm.importing = el.value === 'import';
  else if (bind === 'war-goal') { G.warGoalType = el.value; G.panelDirty = true; renderPanel(true); }
  else if (bind === 'war-state') G.warGoalState = el.value;
}

/* ---------------- init ---------------- */
export function initUI(api) {
  G.api = api || {};
  try {
    G.uiComfortable = localStorage.getItem('victoria-ian-ui-scale') === 'comfortable';
    const storedAnim = localStorage.getItem('victoria-ian-map-anim');
    G.mapAnim = storedAnim ? storedAnim === 'on'
      : !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  } catch { G.uiComfortable = false; }
  document.body.classList.toggle('ui-comfortable', G.uiComfortable);
  setSheet('peek');
  initStartFlow();
  initFlavorRotation();
  wireMap();
  wireSheetDrag();
  // Resize/orientation: camera is in map units (centre-anchored), so it is
  // preserved automatically; just relayout labels and re-render chrome.
  let resizeTimer = null;
  const onResize = () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      applyView(); scheduleLabelLayout(true);
      if (G.state) { renderTop(); renderHistoryWatch(true); renderOutliner(true); }
    }, 120);
  };
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onResize);
  window.visualViewport?.addEventListener('resize', onResize);
  wireTooltips();
  document.addEventListener('click', (e) => {
    const el = e.target.closest?.('[data-action]');
    if (el && !el.disabled) handleAction(el.dataset.action, el);
  });
  document.addEventListener('change', (e) => {
    if (e.target.dataset?.bind) handleBind(e.target);
  });
  document.addEventListener('input', (e) => {
    if (['tax', 'tariff', 'gov-spending', 'nation-search', 'decision-search', 'diplo-search'].includes(e.target.dataset?.bind)) handleBind(e.target);
  });
  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(tag)) return;
    if (e.code === 'Space' && G.state) {
      e.preventDefault(); G.paused = !G.paused; noteUserClockChange(); renderTop();
    } else if (e.key === 'Escape') {
      if (G.modalOpen && G.modalKind !== 'event') closeModal();
      else if (G.topMenuOpen) { G.topMenuOpen = false; document.body.classList.remove('top-menu-open'); }
      else if (G.moveMode) { G.moveMode = false; updateMoveHint(); }
      else if (G.selectedBattle) { G.selectedBattle = null; renderBattleCard(); }
      else if (isMobileLayout() && G.sheetState !== 'peek') setSheet('peek');
    } else if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S') && G.state) {
      e.preventDefault(); saveGame();
    } else if (G.state && ['1', '2', '3', '4', '5'].includes(e.key)) {
      G.speed = parseInt(e.key, 10); G.paused = false; noteUserClockChange(); renderTop();
    } else if (G.state && e.key === ',') {
      G.speed = clamp(G.speed - 1, 1, 5); noteUserClockChange(); renderTop();
    } else if (G.state && e.key === '.') {
      G.speed = clamp(G.speed + 1, 1, 5); G.paused = false; noteUserClockChange(); renderTop();
    } else if (G.state && (e.key === '+' || e.key === '=')) {
      zoomBy(1.25);
    } else if (G.state && e.key === '-') {
      zoomBy(1 / 1.25);
    } else if (G.state && (e.key === 'r' || e.key === 'R')) {
      jumpToRegion('romania', true);
    } else if (G.state && e.key === '0') {
      jumpToRegion('world', true);
    } else if (G.state && (e.key === 'm' || e.key === 'M')) {
      const modes = ['political', 'culture', 'terrain', 'population', 'industry', 'military'];
      G.mapMode = modes[(modes.indexOf(G.mapMode) + 1) % modes.length];
      renderMapDynamic(); toast(`Map mode: ${G.mapMode}`);
    } else if (G.state && (e.key === '[' || e.key === ']')) {
      const tabs = ['province', 'economy', 'construction', 'politics', 'technology',
        'military', 'diplomacy', 'ledger', 'log'];
      const i = tabs.indexOf(G.activeTab);
      G.activeTab = tabs[(i + (e.key === ']' ? 1 : tabs.length - 1)) % tabs.length];
      G.panelDirty = true; renderPanel(true); openPanelSheet('half');
    } else if (G.state && (e.key === 'o' || e.key === 'O')) {
      G.outlinerCollapsed = !G.outlinerCollapsed; renderOutliner(true);
    } else if ((e.key === '?' || (e.key === 'h' && G.state)) && G.modalKind !== 'event') {
      showHelp();
    }
  });
  const overlay = $('#modalOverlay');
  overlay?.addEventListener('click', (e) => {
    if (e.target === overlay && G.modalKind !== 'event') closeModal();
  });

  // QA automation handle (SPEC UI contract).
  if (typeof window !== 'undefined') {
    window.__game = {
      get state() { return G.state; },
      api: G.api,
      start: (nationId) => startGame(nationId), // start('OBSERVER') = observer mode
      get observer() { return isObserver(); },
      observerOutcomes: () => observerOutcomes(),
      takeControl: (id) => takeControl(id),
      releaseControl: () => releaseControl(),
      inspect: (id) => setInspected(id),
      tick: (n = 1) => { tickDays(Math.max(0, Math.floor(n))); return G.state; },
      selectProvince: (id) => selectProvince(id),
      jumpToRegion: (region) => jumpToRegion(region, false),
      // QA/audit hook: frame an arbitrary lon/lat box (map visual checks).
      frameBox: (lon0, lon1, lat0, lat1) => {
        G.view = viewForBox({ lon: [lon0, lon1], lat: [lat0, lat1] });
        applyView(); return { ...G.view };
      },
      setMapMode: (mode) => { G.mapMode = mode; renderMapDynamic(); },
      get view() { return { ...G.view }; },
      setSpeed: (n) => { G.speed = clamp(n, 1, 5); },
      pause: (v = true) => { G.paused = !!v; renderTop(); },
      ui: G,
    };
  }
  return window.__game;
}
export default initUI;
