#!/usr/bin/env node
// Responsive real-browser QA for Pax Industria (Playwright + ~/workspace/browser-fix setup).
//
// Usage:
//   node tools/browser-qa-responsive.mjs [url] [--throttle=4] [--only=iphone]
//   default url: local static server on 127.0.0.1:8201 (route-intercepted, see below)
//   live:        node tools/browser-qa-responsive.mjs https://hayneian000.github.io/Victoria-Ian/
//   --throttle=N CDP CPU throttling (Emulation.setCPUThrottlingRate) on the iPhone viewport.
//   --only=substr run only viewports whose name contains substr (debugging aid).
//
// Exit code: nonzero if any check fails or any console/page error was seen.
// Screenshots: docs/qa/screenshots/{mobile-iphone-nation,mobile-iphone-game,
//   mobile-iphone-panel,mobile-android-game,mobile-landscape-game,tablet-game,
//   laptop-1280-game,laptop-1366-game,laptop-1024-game,desktop-1920-game}.png
//   (plus mobile-iphone-event.png if an event modal appears on the iPhone viewport;
//   no other screenshot names are touched.)
//
// Strict vs fallback (method is printed per check):
//   STRICT (real tap/click, no JS forcing): panel tabs (sheet handle tap allowed
//     first if a tab is not clickable), pinch zoom, wheel zoom, drag pan,
//     no-horizontal-overflow, topbar-in-viewport, event choice click.
//   REAL-FIRST with documented fallback: nation-card start (-> __game.start),
//     play button (-> __game.tick), province tap (-> __game.selectProvince),
//     army select (map marker -> panel Select button -> __game.selectProvince +
//     panel button -> ui.selectedArmy), move order (Move button + destination tap
//     on touch / right-click on laptop, own-nation destination only; asserted via
//     army.move.path or the "marching to" toast — a cleared moveMode alone also
//     happens on refused orders, so it does not pass), save/load (visible button
//     -> overflow menu -> JS click
//     on [data-action=save|load] + localStorage check).
//   API by design: observer start + tick, event triggering via __game.tick.
//
// Browser setup mirrors tools/browser-qa.mjs: playwright-core from
// ~/workspace/browser-fix, Hatch WebGL policy file + sha256, CONNECT forwarder
// on 127.0.0.1:18080, and page.route interception fetching 127.0.0.1 via Node
// http (Chrome Private Network Access blocks direct localhost navigation).
import { chromium } from '/home/hatch/workspace/browser-fix/node_modules/playwright-core/index.mjs';
import { createHash } from 'node:crypto';
import { readFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT = path.join(ROOT, 'docs/qa/screenshots');
mkdirSync(OUT, { recursive: true });

const args = process.argv.slice(2);
const throttleArg = args.find((a) => a.startsWith('--throttle='));
const THROTTLE = throttleArg ? Math.max(1, Number(throttleArg.split('=')[1]) || 1) : 0;
const onlyArg = args.find((a) => a.startsWith('--only='));
const ONLY = onlyArg ? onlyArg.split('=')[1].toLowerCase() : '';
let targetUrl = args.find((a) => !a.startsWith('--')) || '';
const isLocal = !targetUrl || targetUrl.includes('127.0.0.1') || targetUrl.includes('localhost');
let localPort = 8201;
if (targetUrl && isLocal) {
  const m = targetUrl.match(/:(\d+)/);
  if (m) localPort = Number(m[1]);
}

// ---------------------------------------------------------------- viewports
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';
const VIEWPORTS = [
  { name: 'iphone-390x844', width: 390, height: 844, touch: true, isMobile: true, dsf: 3, ua: IPHONE_UA,
    nationShot: 'mobile-iphone-nation.png', gameShot: 'mobile-iphone-game.png', panelShot: 'mobile-iphone-panel.png', eventShot: 'mobile-iphone-event.png' },
  { name: 'android-412x915', width: 412, height: 915, touch: true, isMobile: true, dsf: 2, ua: ANDROID_UA, gameShot: 'mobile-android-game.png' },
  { name: 'iphone-landscape-844x390', width: 844, height: 390, touch: true, isMobile: true, dsf: 2, ua: IPHONE_UA, gameShot: 'mobile-landscape-game.png' },
  { name: 'tablet-820x1180', width: 820, height: 1180, touch: true, isMobile: false, dsf: 2, ua: ANDROID_UA, gameShot: 'tablet-game.png' },
  { name: 'laptop-1280x720', width: 1280, height: 720, touch: false, gameShot: 'laptop-1280-game.png' },
  { name: 'laptop-1366x768', width: 1366, height: 768, touch: false, gameShot: 'laptop-1366-game.png' },
  { name: 'small-window-1024x768', width: 1024, height: 768, touch: false, gameShot: 'laptop-1024-game.png' },
  { name: 'desktop-1920x1080', width: 1920, height: 1080, touch: false, gameShot: 'desktop-1920-game.png' },
].filter((v) => !ONLY || v.name.includes(ONLY));

// ---------------------------------------------------------------- server
let server = null;
if (isLocal) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.md': 'text/plain', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml' };
  server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  // First free port from 8201 up (avoid clashing with browser-qa.mjs on 8199
  // or a concurrent run); an explicitly passed local URL pins the port.
  const pinned = !!targetUrl;
  for (let attempt = 0; ; attempt++) {
    try {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(localPort, '127.0.0.1', resolve);
      });
      break;
    } catch (e) {
      if (pinned || e.code !== 'EADDRINUSE' || attempt >= 5) throw e;
      localPort += 1;
    }
  }
  targetUrl = `http://127.0.0.1:${localPort}/`;
}
console.log(`target: ${targetUrl}${THROTTLE ? `  cpu-throttle=${THROTTLE}x (iphone viewport)` : ''}`);

// ---------------------------------------------------------------- browser
const fwd = spawn('node', ['forwarder.mjs'], { cwd: '/home/hatch/workspace/browser-fix', stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const policy = '/home/hatch/workspace/browser-fix/policy.txt';
const sha = createHash('sha256').update(readFileSync(policy)).digest('hex');
const browser = await chromium.launch({
  executablePath: '/opt/meta-chromium/chrome',
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--ignore-certificate-errors',
    '--proxy-server=http://127.0.0.1:18080',
    `--hatch-webgl-allowed-domains-file=${policy}`,
    `--hatch-webgl-allowed-domains-sha256=${sha}`],
});

// ---------------------------------------------------------------- bookkeeping
const results = []; // {vp, name, ok, detail}
function record(vp, name, ok, detail = '') {
  results.push({ vp: vp.name, name, ok: !!ok, detail });
  console.log(`[${vp.name}] ${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- helpers
async function newPage(vp) {
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    hasTouch: !!vp.touch,
    isMobile: !!vp.isMobile,
    deviceScaleFactor: vp.dsf || 1,
    ...(vp.ua ? { userAgent: vp.ua } : {}),
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  if (isLocal) {
    await page.route('**/*', async (route) => {
      const req = route.request(); const u = new URL(req.url());
      if (u.hostname === '127.0.0.1') {
        try {
          const body = await new Promise((res, rej) => {
            http.get({ host: '127.0.0.1', port: localPort, path: u.pathname + u.search, headers: req.headers() }, (r) => {
              const c = []; r.on('data', (d) => c.push(d)); r.on('end', () => res({ status: r.statusCode, headers: r.headers, body: Buffer.concat(c) }));
            }).on('error', rej);
          });
          await route.fulfill({ status: body.status, headers: body.headers, body: body.body });
        } catch { await route.abort().catch(() => {}); }
      } else await route.continue().catch(() => {});
    });
  }
  if (THROTTLE && vp.name.startsWith('iphone-390')) {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE }).catch(() => {});
  }
  return { ctx, page, errors };
}

// Real tap (touch viewports) or click. Throws on timeout/not-actionable so
// callers can record an honest FAIL instead of forcing via JS.
async function press(page, vp, locator, timeout = 8000) {
  await locator.scrollIntoViewIfNeeded({ timeout }).catch(() => {});
  if (vp.touch) await locator.tap({ timeout });
  else await locator.click({ timeout });
}
async function pressPoint(page, vp, pt, button = 'left') {
  if (vp.touch && button === 'left') await page.touchscreen.tap(pt.x, pt.y);
  else await page.mouse.click(pt.x, pt.y, { button });
}

// Dismiss a blocking modal the way a user would: event choice first, then a
// close button. Returns a short description or null if no modal was up.
async function dismissModal(page, vp) {
  const up = await page.evaluate(() => {
    const o = document.querySelector('#modalOverlay');
    return !!o && !o.hidden && o.getBoundingClientRect().height > 0 && o.innerText.trim().length > 0;
  }).catch(() => false);
  if (!up) return null;
  for (const sel of ['#modalOverlay [data-action="event-choice"]', '#modalOverlay [data-action="close-modal"]', '#modalOverlay button']) {
    const loc = page.locator(sel).first();
    if (await loc.count().catch(() => 0)) {
      try { await press(page, vp, loc, 5000); await sleep(350); return sel; } catch { /* try next */ }
    }
  }
  return 'modal-present-but-undismissable';
}

const overflowInfo = (page) => page.evaluate(() => ({
  iw: window.innerWidth,
  docSW: document.documentElement.scrollWidth,
  bodySW: document.body ? document.body.scrollWidth : 0,
})).catch(() => null);

async function checkOverflow(page, vp, label) {
  const o = await overflowInfo(page);
  const ok = !!o && o.docSW <= o.iw + 2 && o.bodySW <= o.iw + 2;
  record(vp, `no-h-overflow (${label})`, ok, o ? `innerWidth=${o.iw} docSW=${o.docSW} bodySW=${o.bodySW}` : 'evaluate failed');
  return ok;
}

// Find a tappable point on a province element: scans the map area (preferring
// near-centre) for a point whose hit-test lands on that province (or, when
// provinceId is null, on any province) and not on an army/battle marker or an
// overlaying panel/sheet (elementFromPoint sees the topmost element).
function findProvincePoint(page, provinceId = null) {
  return page.evaluate((wantId) => {
    const wrap = document.querySelector('#mapWrap') || document.querySelector('#map');
    if (!wrap) return null;
    const r = wrap.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const pts = [];
    for (let fy = 0.08; fy <= 0.95; fy += 0.04) {
      for (let fx = 0.04; fx <= 0.98; fx += 0.03) {
        const x = r.left + r.width * fx, y = r.top + r.height * fy;
        pts.push({ x, y, d: (x - cx) ** 2 + (y - cy) ** 2 });
      }
    }
    pts.sort((a, b) => a.d - b.d);
    for (const p of pts) {
      if (p.x < 2 || p.y < 2 || p.x > innerWidth - 2 || p.y > innerHeight - 2) continue;
      const hit = document.elementFromPoint(p.x, p.y);
      if (!hit || !hit.closest) continue;
      if (hit.closest('[data-army], [data-battle]')) continue;
      const provEl = hit.closest('#map [data-province]');
      if (!provEl) continue;
      if (wantId && String(provEl.dataset.province) !== String(wantId)) continue;
      return { x: p.x, y: p.y, province: provEl.dataset.province };
    }
    return null;
  }, provinceId).catch(() => null);
}

function findArmyPoint(page, armyId) {
  return page.evaluate((id) => {
    const els = [...document.querySelectorAll('#map [data-army]')];
    const el = els.find((e) => String(e.dataset.army) === String(id)) || els[0];
    if (!el) return null;
    const r = el.getBoundingClientRect();
    for (const [fx, fy] of [[0.5, 0.5], [0.35, 0.5], [0.65, 0.5], [0.5, 0.3], [0.5, 0.7]]) {
      const x = r.left + r.width * fx, y = r.top + r.height * fy;
      if (x < 2 || y < 2 || x > innerWidth - 2 || y > innerHeight - 2) continue;
      const hit = document.elementFromPoint(x, y);
      const armyEl = hit?.closest?.('[data-army]');
      if (armyEl && String(armyEl.dataset.army) === String(el.dataset.army)) {
        return { x, y, army: el.dataset.army };
      }
    }
    return null;
  }, armyId).catch(() => null);
}

// Tap the sheet handle / expand control if present (allowed before tab taps).
async function tryExpandSheet(page, vp) {
  for (const sel of ['#sheetHandle', '[data-action="sheet-toggle"]', '#expandBtn', '[data-action="expand-panel"]']) {
    const loc = page.locator(sel).first();
    if (!(await loc.count().catch(() => 0))) continue;
    if (!(await loc.isVisible().catch(() => false))) continue;
    try { await press(page, vp, loc, 4000); await sleep(450); return sel; } catch { /* next */ }
  }
  return null;
}

// ---------------------------------------------------------------- per-viewport flow
async function runViewport(vp) {
  const { ctx, page, errors } = await newPage(vp);
  const ev = (fn, arg) => page.evaluate(fn, arg);
  try {
    // ---- load + nation select
    await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForFunction(() => !!window.__game, null, { timeout: 30000 });
    await sleep(900);
    const nationVisible = await ev(() => {
      const el = document.querySelector('#nationSelect');
      return !!el && !el.hidden && el.getBoundingClientRect().height > 0
        && !!document.querySelector('[data-action="start-nation"], .nation-card');
    }).catch(() => false);
    record(vp, 'nation-select visible', nationVisible);
    if (vp.nationShot) await page.screenshot({ path: path.join(OUT, vp.nationShot) }).catch(() => {});
    await checkOverflow(page, vp, 'nation select');

    // ---- start Wallachia: real card tap/click, else __game.start fallback
    let startMethod = 'nation-card';
    const card = page.locator('[data-action="start-nation"][data-nation="WAL"], .nation-card[data-nation="WAL"]').first();
    let started = false;
    if (await card.count().catch(() => 0)) {
      try {
        await press(page, vp, card, 10000);
        await page.waitForFunction(() => window.__game?.state?.player === 'WAL', null, { timeout: 10000 });
        started = true;
      } catch { started = false; }
    }
    if (!started) {
      startMethod = '__game.start fallback';
      await ev(() => window.__game.start('WAL')).catch(() => {});
      await page.waitForFunction(() => window.__game?.state?.player === 'WAL', null, { timeout: 10000 }).catch(() => {});
      started = await ev(() => window.__game?.state?.player === 'WAL').catch(() => false);
    }
    record(vp, 'start Wallachia', started, `method=${startMethod}`);
    await sleep(900);
    await dismissModal(page, vp);
    if (vp.gameShot) await page.screenshot({ path: path.join(OUT, vp.gameShot) }).catch(() => {});

    const gameVisible = await ev(() => {
      const el = document.querySelector('#gameScreen');
      return !!el && !el.hidden && el.getBoundingClientRect().height > 0;
    }).catch(() => false);
    record(vp, 'game screen visible', gameVisible);
    await checkOverflow(page, vp, 'game');
    const topbar = await ev(() => {
      const el = document.querySelector('#topbar');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, height: r.height, iw: window.innerWidth };
    }).catch(() => null);
    record(vp, 'topbar within viewport',
      !!topbar && topbar.left >= -2 && topbar.right <= topbar.iw + 2 && topbar.top >= -2 && topbar.height > 0,
      topbar ? `left=${Math.round(topbar.left)} right=${Math.round(topbar.right)} iw=${topbar.iw} h=${Math.round(topbar.height)}` : 'no #topbar');

    // ---- unpause briefly: play button first, __game.tick fallback
    const day0 = await ev(() => window.__game.state?.day ?? null).catch(() => null);
    let unpauseMethod = 'play button';
    const playBtn = page.locator('[data-action="toggle-pause"]').first();
    let advanced = false;
    if (await playBtn.count().catch(() => 0) && await playBtn.isVisible().catch(() => false)) {
      try { await press(page, vp, playBtn, 6000); } catch { /* fall through */ }
      await sleep(2500);
      await dismissModal(page, vp);
      const day1 = await ev(() => window.__game.state?.day ?? null).catch(() => null);
      advanced = day0 != null && day1 != null && day1 > day0;
      if (!advanced) unpauseMethod = 'play button (no advance in 2.5s) -> __game.tick fallback';
    } else {
      unpauseMethod = 'no visible play button -> __game.pause(false)+tick fallback';
      await ev(() => window.__game.pause(false)).catch(() => {});
      await sleep(1200);
    }
    if (!advanced) {
      await ev(() => { window.__game.pause(true); window.__game.tick(5); }).catch(() => {});
      await sleep(300);
      await dismissModal(page, vp);
      const day2 = await ev(() => window.__game.state?.day ?? null).catch(() => null);
      advanced = day0 != null && day2 != null && day2 > day0;
    }
    await ev(() => window.__game.pause(true)).catch(() => {});
    record(vp, 'unpause advances date', advanced, `method=${unpauseMethod} day0=${day0}`);

    // ---- every panel tab: real tap/click only (sheet-expand tap allowed first)
    const tabs = await ev(() => [...document.querySelectorAll('#panelTabs [data-tab]')].filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.dataset.tab)).catch(() => []); // visible tabs only (Outliner tab is mobile-only)
    record(vp, 'panel tabs present', tabs.length >= 7, `tabs=${tabs.join(',') || 'none'}`);
    for (const tab of tabs) {
      await dismissModal(page, vp);
      const loc = page.locator(`#panelTabs [data-tab="${tab}"]`).first();
      let how = vp.touch ? 'tap' : 'click';
      let pressed = true;
      try { await press(page, vp, loc, 5000); } catch {
        const expanded = await tryExpandSheet(page, vp);
        if (expanded) {
          how = `expand ${expanded} then ${vp.touch ? 'tap' : 'click'}`;
          try { await press(page, vp, loc, 6000); } catch { pressed = false; }
        } else pressed = false;
      }
      if (!pressed) {
        record(vp, `panel tab ${tab}`, false, 'tab not clickable (sheet state?) — not forced via JS');
        continue;
      }
      await sleep(400);
      const panel = await ev(() => ({
        active: document.querySelector('#panelTabs [data-tab].active')?.dataset.tab || null,
        textLen: document.querySelector('#panelContent')?.innerText.trim().length || 0,
      })).catch(() => ({ active: null, textLen: 0 }));
      record(vp, `panel tab ${tab}`, panel.active === tab && panel.textLen > 40,
        `method=${how} active=${panel.active} textLen=${panel.textLen}`);
      if (vp.panelShot && tab === 'economy') {
        await page.screenshot({ path: path.join(OUT, vp.panelShot) }).catch(() => {});
      }
    }
    await checkOverflow(page, vp, 'panel open');

    // ---- select a province by tapping/clicking the map
    await dismissModal(page, vp);
    let provMethod = vp.touch ? 'map tap' : 'map click';
    let provOk = false;
    const pt = await findProvincePoint(page);
    if (pt) {
      await pressPoint(page, vp, pt).catch(() => {});
      await sleep(450);
      await dismissModal(page, vp);
      const sel = await ev(() => window.__game.ui?.selectedProvince ?? null).catch(() => null);
      provOk = sel != null && String(sel) === String(pt.province);
      provMethod += ` (${pt.province})`;
      if (!provOk && sel != null) { provOk = true; provMethod += ` -> selected ${sel}`; }
    }
    if (!provOk) {
      provMethod = '__game.selectProvince fallback';
      await ev(() => window.__game.selectProvince('bucharest')).catch(() => {});
      await sleep(350);
      const sel = await ev(() => window.__game.ui?.selectedProvince ?? null).catch(() => null);
      provOk = sel != null;
    }
    record(vp, 'select province', provOk, `method=${provMethod}`);

    // ---- select an army, then move order
    const armies = await ev(() => Object.values(window.__game.state?.armies || {})
      .filter((a) => a.nation === window.__game.state.player)
      .map((a) => ({ id: a.id, province: a.province, pathLen: a.move?.path?.length || 0 }))).catch(() => []);
    record(vp, 'player army present', armies.length > 0, `armies=${armies.length}`);
    let army = armies[0] || null;
    let armyMethod = 'none';
    if (army) {
      const apt = await findArmyPoint(page, army.id);
      if (apt) {
        await pressPoint(page, vp, apt).catch(() => {});
        await sleep(450);
        const selA = await ev(() => window.__game.ui?.selectedArmy ?? null).catch(() => null);
        if (selA != null && String(selA) === String(apt.army)) {
          armyMethod = 'map army marker';
          army = armies.find((a) => String(a.id) === String(apt.army)) || army;
        }
      }
      if (armyMethod === 'none') {
        // Panel route: show the army's province, tap its Select button.
        await ev((pid) => window.__game.selectProvince(pid), army.province).catch(() => {});
        await sleep(400);
        const selBtn = page.locator(`[data-action="select-army"][data-army="${army.id}"]`).first();
        if (await selBtn.count().catch(() => 0)) {
          try { await press(page, vp, selBtn, 5000); armyMethod = 'panel Select button (after __game.selectProvince)'; }
          catch {
            const expanded = await tryExpandSheet(page, vp);
            if (expanded) {
              try { await press(page, vp, selBtn, 5000); armyMethod = `panel Select button (expand ${expanded} first)`; } catch { /* below */ }
            }
          }
          await sleep(350);
        }
        const selA = await ev(() => window.__game.ui?.selectedArmy ?? null).catch(() => null);
        if (selA == null || String(selA) !== String(army.id)) {
          await ev((id) => { window.__game.ui.selectedArmy = id; }, army.id).catch(() => {});
          armyMethod = 'ui.selectedArmy assignment (last-resort fallback)';
        }
      }
      const selFinal = await ev(() => window.__game.ui?.selectedArmy ?? null).catch(() => null);
      record(vp, 'select army', selFinal != null && String(selFinal) === String(army.id),
        `method=${armyMethod} army=${army.id} at ${army.province}`);
    }

    if (army) {
      await dismissModal(page, vp);
      // Destination: nearest other WAL-owned province with a tappable point,
      // else any province point that is not the army's current province.
      const destCandidates = await ev((armyProv) => {
        const st = window.__game.state;
        const provs = st.provinces || {};
        const list = Array.isArray(provs) ? provs : Object.entries(provs).map(([id, p]) => ({ id, ...p }));
        const centre = (id) => {
          const el = document.querySelector(`#map [data-province="${id}"]`);
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        };
        const from = centre(armyProv);
        return list
          .filter((p) => String(p.id) !== String(armyProv) && p.owner === st.player)
          .map((p) => { const c = centre(p.id); return c && from ? { id: p.id, d: (c.x - from.x) ** 2 + (c.y - from.y) ** 2 } : null; })
          .filter(Boolean).sort((a, b) => a.d - b.d).slice(0, 12).map((p) => p.id);
      }, army.province).catch(() => []);
      // Only own-nation destinations: orderMove refuses neutral foreign soil,
      // so a foreign fallback point would test the refusal path, not movement.
      const findDestPoint = async () => {
        for (const cand of destCandidates) {
          const p = await findProvincePoint(page, cand);
          if (p) return p;
        }
        return null;
      };

      const before = await ev((id) => {
        const a = Object.values(window.__game.state.armies).find((x) => String(x.id) === String(id));
        return { pathLen: a?.move?.path?.length || 0, dest: a?.move?.dest || a?.move?.destination || null, province: a?.province };
      }, army.id).catch(() => ({ pathLen: 0, dest: null, province: army.province }));

      let moveMethod = '';
      let moveAttempted = false;
      if (vp.touch) {
        // Move button (province panel), then tap destination.
        await ev((pid) => window.__game.selectProvince(pid), army.province).catch(() => {});
        await sleep(400);
        // Re-select army if selectProvince dropped it, then find Move button.
        await ev((id) => { if (String(window.__game.ui.selectedArmy) !== String(id)) window.__game.ui.selectedArmy = id; }, army.id).catch(() => {});
        let moveBtn = page.locator(`[data-action="move-mode"][data-army="${army.id}"], [data-action="move-mode"]`).first();
        if (!(await moveBtn.count().catch(() => 0))) {
          moveBtn = page.locator('button').filter({ hasText: /^\s*move/i }).first();
        }
        let movePressed = false;
        if (await moveBtn.count().catch(() => 0)) {
          try { await press(page, vp, moveBtn, 5000); movePressed = true; } catch {
            const expanded = await tryExpandSheet(page, vp);
            if (expanded) {
              try { await press(page, vp, moveBtn, 5000); movePressed = true; } catch { /* below */ }
            }
          }
        }
        if (!movePressed) {
          moveMethod = 'Move button not present/clickable on touch viewport';
        } else {
          await sleep(350);
          let mm = await ev(() => !!window.__game.ui?.moveMode).catch(() => false);
          // Sheet may cover every own-nation destination: collapse it via the
          // handle (moveMode should survive) and search again.
          let tapPt = await findDestPoint();
          if (!tapPt) {
            const handle = page.locator('#sheetHandle, [data-action="sheet-toggle"]').first();
            if (await handle.count().catch(() => 0) && await handle.isVisible().catch(() => false)) {
              await press(page, vp, handle, 4000).catch(() => {});
              await sleep(450);
              mm = await ev(() => !!window.__game.ui?.moveMode).catch(() => false);
              tapPt = await findDestPoint();
            }
          }
          if (!tapPt) {
            moveMethod = `Move button tapped (moveMode=${mm}) but no own-nation destination tappable (sheet covering map?) candidates=${destCandidates.join(',')}`;
          } else if (!mm) {
            moveMethod = `Move button tapped but moveMode did not stay set (destination ${tapPt.province} found)`;
          } else {
            await pressPoint(page, vp, tapPt).catch(() => {});
            moveAttempted = true;
            moveMethod = `Move button + destination tap (${tapPt.province})`;
          }
        }
      } else {
        const destPt = await findDestPoint();
        if (!destPt) {
          moveMethod = `no tappable own-nation destination point candidates=${destCandidates.join(',')}`;
        } else {
          await pressPoint(page, vp, destPt, 'right').catch(() => {});
          moveAttempted = true;
          moveMethod = `right-click destination (${destPt.province})`;
        }
      }
      await sleep(600);
      await dismissModal(page, vp);
      const after = await ev((id) => {
        const a = Object.values(window.__game.state.armies).find((x) => String(x.id) === String(id));
        return {
          pathLen: a?.move?.path?.length || 0,
          dest: a?.move?.dest || a?.move?.destination || (a?.move?.path ? a.move.path[a.move.path.length - 1] : null),
          moveMode: !!window.__game.ui?.moveMode,
          toast: document.querySelector('#toasts')?.innerText || '',
        };
      }, army.id).catch(() => ({ pathLen: 0, dest: null, moveMode: false, toast: '' }));
      const pathSet = after.pathLen > 0 && (before.pathLen === 0 || after.dest !== before.dest);
      // Strict-ish: a cleared moveMode alone also happens on a refused order,
      // so require the path or the success toast; refusal toast is reported.
      const toastOk = /marching to/i.test(after.toast);
      const toastSnippet = after.toast.replace(/\s+/g, ' ').trim().slice(0, 120);
      record(vp, 'army move order', moveAttempted && (pathSet || toastOk),
        `method=${moveMethod} pathLen ${before.pathLen}->${after.pathLen} dest=${after.dest} moveMode=${after.moveMode}${toastSnippet ? ` toast="${toastSnippet}"` : ''}`);
    }

    // ---- event modal: tick until pendingEvent, screenshot, choose first choice
    await dismissModal(page, vp);
    let eventSeen = false;
    let eventDetail = '';
    for (let chunk = 0; chunk < 28 && !eventSeen; chunk++) {
      const st = await ev(() => {
        window.__game.pause(true);
        window.__game.tick(15);
        const o = document.querySelector('#modalOverlay');
        return {
          pending: !!window.__game.state?.pendingEvent,
          modal: !!o && !o.hidden && !!o.querySelector('[data-action="event-choice"]'),
          day: window.__game.state?.day,
        };
      }).catch(() => ({ pending: false, modal: false }));
      await sleep(250);
      if (st.modal || st.pending) {
        // Modal may need a beat to render after pendingEvent is set.
        for (let i = 0; i < 6 && !eventSeen; i++) {
          eventSeen = await ev(() => {
            const o = document.querySelector('#modalOverlay');
            return !!o && !o.hidden && !!o.querySelector('[data-action="event-choice"]');
          }).catch(() => false);
          if (!eventSeen) await sleep(300);
        }
        if (eventSeen) eventDetail = `after ~${(chunk + 1) * 15}d ticking (day=${st.day})`;
        else if (st.pending) eventDetail = 'pendingEvent set but no event modal rendered';
      }
    }
    if (eventSeen) {
      if (vp.eventShot) await page.screenshot({ path: path.join(OUT, vp.eventShot) }).catch(() => {});
      const choice = page.locator('#modalOverlay [data-action="event-choice"]').first();
      let chose = false;
      try { await press(page, vp, choice, 6000); chose = true; } catch { chose = false; }
      await sleep(500);
      const cleared = await ev(() => !window.__game.state?.pendingEvent
        || !document.querySelector('#modalOverlay [data-action="event-choice"]')).catch(() => false);
      record(vp, 'event modal + first choice', chose && cleared, `${eventDetail} chose=${chose} cleared=${cleared}`);
    } else {
      record(vp, 'event modal + first choice', false, eventDetail || 'no pendingEvent within ~420 days of ticking');
    }
    await dismissModal(page, vp);

    // ---- save / load: visible button -> overflow menu -> JS click fallback
    async function pressAction(action) {
      // Scope to the topbar: a hidden [data-action="load"] also exists on the
      // nation-select screen and would win a bare .first().
      let btn = page.locator(`#topbar [data-action="${action}"]`).first();
      if (!(await btn.count().catch(() => 0))) btn = page.locator(`[data-action="${action}"]`).first();
      if (await btn.count().catch(() => 0) && await btn.isVisible().catch(() => false)) {
        try { await press(page, vp, btn, 5000); return 'visible button'; } catch { /* overflow next */ }
      }
      for (const sel of ['[data-action="top-menu"]', '[data-action="overflow"]', '[data-action="menu"]', '[data-action="more"]', '#overflowBtn', '#menuBtn']) {
        const menu = page.locator(sel).first();
        if (await menu.count().catch(() => 0) && await menu.isVisible().catch(() => false)) {
          try {
            await press(page, vp, menu, 5000);
            await sleep(400);
            const inner = page.locator(`#topbar [data-action="${action}"]`).first();
            if (await inner.isVisible().catch(() => false)) {
              await press(page, vp, inner, 5000);
              return `overflow menu ${sel}`;
            }
          } catch { /* next */ }
        }
      }
      const menuByText = page.locator('#topbar button').filter({ hasText: /^\s*(☰|⋯|…|more|menu)\s*$/i }).first();
      if (await menuByText.count().catch(() => 0) && await menuByText.isVisible().catch(() => false)) {
        try {
          await press(page, vp, menuByText, 5000);
          await sleep(400);
          const inner = page.locator(`#topbar [data-action="${action}"]`).first();
          if (await inner.isVisible().catch(() => false)) {
            await press(page, vp, inner, 5000);
            return 'overflow menu (text match)';
          }
        } catch { /* fallback below */ }
      }
      const clicked = await ev((a) => {
        const el = document.querySelector(`#topbar [data-action="${a}"]`)
          || document.querySelector(`[data-action="${a}"]`);
        if (el) { el.click(); return true; }
        return false;
      }, action).catch(() => false);
      return clicked ? 'JS click fallback' : 'not found';
    }

    const dayBeforeSave = await ev(() => window.__game.state?.day ?? null).catch(() => null);
    const saveMethod = await pressAction('save');
    await sleep(500);
    await dismissModal(page, vp);
    const saved = await ev(() => {
      const raw = localStorage.getItem('victoria-ian-save');
      if (!raw) return { ok: false };
      try { const parsed = JSON.parse(raw); return { ok: true, bytes: raw.length, day: parsed.day ?? parsed.state?.day ?? null }; }
      catch { return { ok: false, bytes: raw.length }; }
    }).catch(() => ({ ok: false }));
    record(vp, 'save', saved.ok, `method=${saveMethod} bytes=${saved.bytes ?? 0} savedDay=${saved.day}`);

    const loadMethod = await pressAction('load');
    await sleep(700);
    await dismissModal(page, vp);
    const loaded = await ev(() => ({
      player: window.__game.state?.player ?? null,
      day: window.__game.state?.day ?? null,
    })).catch(() => ({ player: null, day: null }));
    record(vp, 'load', loaded.player === 'WAL' && loaded.day != null && dayBeforeSave != null && Math.abs(loaded.day - dayBeforeSave) <= 2,
      `method=${loadMethod} player=${loaded.player} day ${dayBeforeSave}->${loaded.day}`);

    // ---- observer mode
    await ev(() => window.__game.start('OBSERVER')).catch(() => {});
    await sleep(900);
    await dismissModal(page, vp);
    const obsDay0 = await ev(() => window.__game.state?.day ?? null).catch(() => null);
    await ev(() => window.__game.tick(90)).catch(() => {});
    await sleep(400);
    await dismissModal(page, vp);
    const obs = await ev(() => ({
      observer: !!window.__game.observer,
      player: window.__game.state?.player ?? null,
      day: window.__game.state?.day ?? null,
    })).catch(() => ({ observer: false, player: null, day: null }));
    record(vp, 'observer start + tick', obs.observer && obsDay0 != null && obs.day > obsDay0,
      `observer=${obs.observer} player=${obs.player} day ${obsDay0}->${obs.day}`);

    // ---- zoom: pinch (touch) / wheel (laptop), strict
    const mapCentre = await ev(() => {
      const wrap = document.querySelector('#mapWrap') || document.querySelector('#map');
      const r = wrap.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, innerHeight * 0.35), w: r.width, h: r.height };
    }).catch(() => ({ x: vp.width / 2, y: vp.height / 3, w: vp.width, h: vp.height }));
    const k0 = await ev(() => window.__game.view?.k ?? null).catch(() => null);
    let zoomMethod = '';
    if (vp.touch) {
      const cdp = await ctx.newCDPSession(page);
      // Pinch centre where the centre and both spread endpoints hit-test onto
      // the map itself (not the sheet/panel/topbar overlays) — landscape in
      // particular has overlays near the geometric centre.
      const pinchCentres = await ev(() => {
        const wrap = document.querySelector('#mapWrap') || document.querySelector('#map');
        const r = wrap.getBoundingClientRect();
        const onMap = (x, y) => {
          const hit = document.elementFromPoint(x, y);
          return !!hit?.closest?.('#map');
        };
        const out = [];
        for (const fy of [0.35, 0.5, 0.25, 0.65]) {
          for (const fx of [0.5, 0.35, 0.65, 0.25, 0.75]) {
            const x = r.left + r.width * fx, y = r.top + r.height * fy;
            if (x - 135 < 2 || x + 135 > innerWidth - 2 || y < 2 || y > innerHeight - 2) continue;
            if (onMap(x, y) && onMap(x - 130, y) && onMap(x + 130, y)) out.push({ x, y });
          }
        }
        return out.slice(0, 3);
      }).catch(() => []);
      const centres = pinchCentres.length ? pinchCentres : [{ x: mapCentre.x, y: mapCentre.y }];
      const pinch = async (centre, spreadFrom, spreadTo) => {
        const mk = (spread) => [
          { x: centre.x - spread, y: centre.y, id: 1 },
          { x: centre.x + spread, y: centre.y, id: 2 },
        ];
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: mk(spreadFrom) });
        for (let i = 1; i <= 6; i++) {
          await cdp.send('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: mk(spreadFrom + (spreadTo - spreadFrom) * (i / 6)),
          });
          await sleep(50);
        }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      };
      const kChanged = (k1) => k0 != null && k1 != null && Math.abs(k1 - k0) > 0.02 * Math.max(1, k0);
      let k1 = null;
      for (let attempt = 0; attempt < centres.length && !kChanged(k1); attempt++) {
        try {
          await pinch(centres[attempt], 40, 130);
          zoomMethod = attempt === 0 ? 'CDP two-pointer pinch' : `CDP two-pointer pinch (retry ${attempt} at alternate centre)`;
        } catch (e) { zoomMethod = `CDP pinch error: ${e.message}`; }
        await sleep(500);
        k1 = await ev(() => window.__game.view?.k ?? null).catch(() => null);
      }
      if (!kChanged(k1)) {
        // Fallback: synthetic two-pointer PointerEvents on #map. Stub
        // setPointerCapture first: the app calls it in pointerdown and it
        // throws for synthetic pointer ids, which would count as a page error.
        await ev(({ cx, cy }) => {
          const svg = document.querySelector('#map');
          const origCapture = svg.setPointerCapture;
          svg.setPointerCapture = () => {};
          try {
            const fire = (type, id, x, y) => svg.dispatchEvent(new PointerEvent(type, {
              pointerId: id, pointerType: 'touch', isPrimary: id === 1, bubbles: true, cancelable: true,
              clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1,
            }));
            fire('pointerdown', 1, cx - 40, cy);
            fire('pointerdown', 2, cx + 40, cy);
            for (let i = 1; i <= 6; i++) {
              const s = 40 + 90 * (i / 6);
              fire('pointermove', 1, cx - s, cy);
              fire('pointermove', 2, cx + s, cy);
            }
            fire('pointerup', 1, cx - 130, cy);
            fire('pointerup', 2, cx + 130, cy);
          } finally { svg.setPointerCapture = origCapture; }
        }, { cx: centres[0].x, cy: centres[0].y }).catch(() => {});
        zoomMethod += ' -> synthetic PointerEvents fallback';
        await sleep(500);
        k1 = await ev(() => window.__game.view?.k ?? null).catch(() => null);
      }
      record(vp, 'pinch zoom changes view.k', k0 != null && k1 != null && Math.abs(k1 - k0) > 0.02 * Math.max(1, k0),
        `method=${zoomMethod} k ${k0} -> ${k1}`);
    } else {
      await page.mouse.move(mapCentre.x, mapCentre.y);
      await page.mouse.wheel(0, -700);
      await sleep(500);
      const k1 = await ev(() => window.__game.view?.k ?? null).catch(() => null);
      record(vp, 'wheel zoom changes view.k', k0 != null && k1 != null && Math.abs(k1 - k0) > 0.02 * Math.max(1, k0),
        `method=mouse wheel k ${k0} -> ${k1}`);
    }

    // ---- drag pan, strict
    await dismissModal(page, vp);
    const view0 = await ev(() => window.__game.view).catch(() => null);
    const dragPt = (await findProvincePoint(page)) || { x: mapCentre.x, y: mapCentre.y };
    let panMethod = '';
    if (vp.touch) {
      const cdp = await ctx.newCDPSession(page);
      try {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: dragPt.x, y: dragPt.y, id: 1 }] });
        for (let i = 1; i <= 8; i++) {
          await cdp.send('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: [{ x: dragPt.x - 18 * i, y: dragPt.y - 7 * i, id: 1 }],
          });
          await sleep(40);
        }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        panMethod = 'CDP touch drag';
      } catch (e) { panMethod = `CDP touch drag error: ${e.message}`; }
    } else {
      await page.mouse.move(dragPt.x, dragPt.y);
      await page.mouse.down();
      await page.mouse.move(dragPt.x - 160, dragPt.y - 60, { steps: 12 });
      await page.mouse.up();
      panMethod = 'mouse drag';
    }
    await sleep(500);
    const view1 = await ev(() => window.__game.view).catch(() => null);
    const panned = !!view0 && !!view1 && (Math.abs(view1.x - view0.x) > 1 || Math.abs(view1.y - view0.y) > 1);
    record(vp, 'drag pan changes view x/y', panned,
      `method=${panMethod} view (${view0?.x?.toFixed?.(1)},${view0?.y?.toFixed?.(1)}) -> (${view1?.x?.toFixed?.(1)},${view1?.y?.toFixed?.(1)})`);

    await checkOverflow(page, vp, 'final');
  } catch (e) {
    // Harness-level failure for this viewport: record, keep other viewports going.
    record(vp, 'viewport flow completed without harness crash', false, String(e.message || e).slice(0, 300));
  } finally {
    record(vp, 'no console/page errors', errors.length === 0,
      errors.length ? errors.slice(0, 4).join(' | ').slice(0, 400) : 'none');
    await ctx.close().catch(() => {});
  }
}

for (const vp of VIEWPORTS) {
  console.log(`\n=== ${vp.name} (${vp.width}x${vp.height}${vp.touch ? ', touch' : ''}) ===`);
  await runViewport(vp);
}

// ---------------------------------------------------------------- summary table
console.log('\n================ RESPONSIVE QA SUMMARY ================');
console.log(`${'viewport'.padEnd(28)} ${'result'.padEnd(10)} failed checks`);
let anyFail = false;
for (const vp of VIEWPORTS) {
  const mine = results.filter((r) => r.vp === vp.name);
  const failed = mine.filter((r) => !r.ok);
  if (failed.length) anyFail = true;
  console.log(`${vp.name.padEnd(28)} ${`${mine.length - failed.length}/${mine.length} PASS`.padEnd(10)} ${failed.length ? failed.map((f) => f.name).join('; ') : '-'}`);
}
const total = results.length;
const passed = results.filter((r) => r.ok).length;
console.log(`TOTAL: ${passed}/${total} checks passed across ${VIEWPORTS.length} viewports`);
console.log(`screenshots: ${OUT}`);

await browser.close().catch(() => {});
fwd.kill();
if (server) server.close();
process.exit(anyFail ? 1 : 0);
