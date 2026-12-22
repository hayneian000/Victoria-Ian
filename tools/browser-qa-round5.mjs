#!/usr/bin/env node
// Round 5 real-browser QA: province building IO cards, nation labels,
// slim mobile top bar, event-pause state machine, general flows.
// Usage: node tools/browser-qa-round5.mjs [--shots=before|after] [--only=laptop|iphone]
// --shots=before: record-only framing shots + measurements, exit 0.
// default: strict assertions, exit nonzero on failure or console errors.
import { chromium } from '/home/hatch/workspace/browser-fix/node_modules/playwright-core/index.mjs';
import { createHash } from 'node:crypto';
import { readFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.stdout._handle?.setBlocking?.(true);
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT = path.join(ROOT, 'docs/qa/screenshots');
mkdirSync(OUT, { recursive: true });
const args = process.argv.slice(2);
const shotsMode = (args.find((a) => a.startsWith('--shots=')) || '--shots=after').split('=')[1];
const only = (args.find((a) => a.startsWith('--only=')) || '').split('=')[1] || '';
const strict = shotsMode !== 'before';

let port = 8221;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.md': 'text/plain', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); res.end('nf'); return; }
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
});
for (let i = 0; ; i++) {
  try { await new Promise((res, rej) => { server.once('error', rej); server.listen(port, '127.0.0.1', res); }); break; }
  catch (e) { if (e.code !== 'EADDRINUSE' || i > 8) throw e; port++; }
}
const targetUrl = `http://127.0.0.1:${port}/`;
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
const errors = []; const checks = [];
const check = (name, ok, extra = '') => { checks.push({ name, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${extra}`); };
const note = (msg) => console.log('NOTE', msg);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// DOM click helper: Playwright synthetic clicks intermittently hang in
// 'performing click' while the clock runs / under CPU saturation.
const domClick = (page, sel) => page.evaluate((q) => {
  const el = document.querySelector(q); if (!el) return false;
  el.scrollIntoView({ block: 'center' }); el.click(); return true;
}, sel);

async function newPage(vp) {
  const ctx = await browser.newContext(vp.touch
    ? { viewport: { width: vp.w, height: vp.h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2,
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' }
    : { viewport: { width: vp.w, height: vp.h } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', async (route) => {
    const req = route.request(); const u = new URL(req.url());
    if (u.hostname === '127.0.0.1') {
      try {
        const body = await new Promise((res, rej) => {
          http.get({ host: '127.0.0.1', port, path: u.pathname + u.search, headers: req.headers() }, (r) => {
            const c = []; r.on('data', (d) => c.push(d)); r.on('end', () => res({ status: r.statusCode, headers: r.headers, body: Buffer.concat(c) }));
          }).on('error', rej);
        });
        await route.fulfill({ status: body.status, headers: body.headers, body: body.body });
      } catch { await route.abort().catch(() => {}); }
    } else await route.continue().catch(() => {});
  });
  await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForFunction(() => !!window.__game, null, { timeout: 30000 });
  await sleep(900);
  return { ctx, page };
}
const shot = async (page, name) => {
  for (let attempt = 0; attempt < 2; attempt++) {
    try { await page.screenshot({ path: `${OUT}/${name}`, timeout: 30000, animations: 'disabled' }); note(`shot ${name}`); return; }
    catch (e) { note(`shot ${name} attempt ${attempt + 1} failed: ${String(e.message).slice(0, 80)}`); await sleep(1000); }
  }
  check(`screenshot ${name}`, false, 'screenshot timed out twice');
};

// Deterministic framing + settled economy so IO numbers exist.
// Method (documented): __game.start + __game.tick(35) with pending events
// auto-resolved via api.events.applyEventChoice (QA hook, not user flow).
async function startSettled(page, nation = 'WAL') {
  await page.evaluate((n) => {
    const g = window.__game;
    g.start(n); g.pause(true);
    let guard = 0;
    while (guard++ < 10) { g.tick(7); if (g.state.pendingEvent) g.api.events.applyEventChoice(g.state, 0); }
    g.pause(true);
  }, nation);
  await sleep(700);
}
async function dismissModal(page) {
  for (let i = 0; i < 6; i++) {
    const open = await page.evaluate(() => !document.querySelector('#modalOverlay')?.hidden);
    if (!open) return;
    const choice = page.locator('#modalOverlay [data-action="event-choice"]').first();
    if (await choice.count()) { await choice.evaluate((e) => e.click()); await sleep(350); continue; }
    const close = page.locator('#modalOverlay [data-action="close-modal"]').first();
    if (await close.count()) { await close.evaluate((e) => e.click()); await sleep(300); continue; }
    return;
  }
}
async function openTab(page, tab) {
  await dismissModal(page);
  // DOM click: Playwright synthetic clicks intermittently hang in
  // 'performing click' under parallel-worker CPU saturation (load >40);
  // el.click() still runs the real handler. Tab visibility is asserted
  // via panel content checks in flows.
  await page.evaluate((t) => document.querySelector(`#panelTabs [data-tab="${t}"]`)?.click(), tab);
  await sleep(450);
}
const measure = (page) => page.evaluate(() => {
  const tb = document.querySelector('#topbar')?.getBoundingClientRect();
  const nationLabels = [...document.querySelectorAll('[data-nation-label]')]
    .filter((e) => e.style.display !== 'none' && e.getBoundingClientRect().width > 0)
    .map((e) => e.textContent);
  const panel = document.querySelector('#panelContent');
  return {
    topbarH: tb ? Math.round(tb.height) : null,
    topbarText: document.querySelector('#topbar')?.innerText.replace(/\s+/g, ' ').slice(0, 160),
    view: window.__game.view,
    nationLabels,
    panelScrollW: panel?.scrollWidth, panelClientW: panel?.clientWidth,
    docSW: document.documentElement.scrollWidth, iw: window.innerWidth,
  };
});

async function framingShots(vp) {
  const { ctx, page } = await newPage(vp);
  await startSettled(page);
  await page.evaluate(() => { window.__game.jumpToRegion('romania'); window.__game.selectProvince('bucharest'); });
  await sleep(900);
  await openTab(page, 'province');
  const m = await measure(page);
  note(`${vp.tag} ${shotsMode} measure ${JSON.stringify(m)}`);
  await shot(page, `r5-${shotsMode}-romania-${vp.tag}.png`);
  await shot(page, `r5-province-io-${shotsMode}-${vp.tag}.png`);
  if (vp.tag === 'laptop') {
    await page.setViewportSize({ width: 1024, height: 768 });
    await sleep(700);
    const m2 = await measure(page);
    note(`laptop1024 ${shotsMode} measure ${JSON.stringify(m2)}`);
    await shot(page, `r5-province-io-${shotsMode}-1024.png`);
    await page.setViewportSize({ width: 1280, height: 720 });
    await sleep(500);
  }
  await ctx.close();
  return m;
}

const VPS = [
  { tag: 'laptop', w: 1280, h: 720, touch: false },
  { tag: 'iphone', w: 390, h: 844, touch: true },
].filter((v) => !only || v.tag === only);

if (args.includes('--video')) {
  const { renameSync } = await import('node:fs');
  mkdirSync(path.join(ROOT, 'docs/qa/videos'), { recursive: true });
  const click = (page, sel) => page.evaluate((q) => document.querySelector(q)?.click(), sel);
  for (const vp of VPS) {
    for (const kind of ['event', 'buildings']) {
      const ctx = await browser.newContext({
        viewport: { width: vp.w, height: vp.h },
        ...(vp.touch ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}),
        recordVideo: { dir: path.join(ROOT, 'docs/qa/videos'), size: { width: vp.w, height: vp.h } },
      });
      const page = await ctx.newPage();
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route('**/*', async (route) => {
        const req = route.request(); const u = new URL(req.url());
        if (u.hostname === '127.0.0.1') {
          try {
            const body = await new Promise((res, rej) => {
              http.get({ host: '127.0.0.1', port, path: u.pathname + u.search, headers: req.headers() }, (r) => {
                const c = []; r.on('data', (d) => c.push(d)); r.on('end', () => res({ status: r.statusCode, headers: r.headers, body: Buffer.concat(c) }));
              }).on('error', rej);
            });
            await route.fulfill({ status: body.status, headers: body.headers, body: body.body });
          } catch { await route.abort().catch(() => {}); }
        } else await route.continue().catch(() => {});
      });
      await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 60000 });
      await page.waitForFunction(() => !!window.__game, null, { timeout: 30000 });
      await sleep(800);
      await startSettled(page);
      await page.evaluate(() => window.__game.jumpToRegion('romania'));
      await sleep(1200);
      if (kind === 'event') {
        await page.evaluate(() => {
          const g = window.__game;
          const list = Object.values(g.api.events.EVENTS);
          const def = list.find((e) => e.choices?.length);
          g.state.pendingEvent = { eventId: def.id, nation: g.state.player };
          g.ui.speed = 3; g.pause(false); g.tick(1);
        });
        await sleep(2500); // clock held, topbar shows paused
        await click(page, '[data-action="toggle-pause"]'); // unpause during event
        await sleep(3000); // time runs behind modal
        await click(page, '#modalOverlay [data-action="event-choice"]');
        await sleep(2500); // manual unpause stands: still playing
      } else {
        await openTab(page, 'construction'); await sleep(1800);
        await click(page, '[data-action="buildings-tab"][data-tab="rural"]'); await sleep(1500);
        await click(page, '[data-action="buildings-tab"][data-tab="urban"]'); await sleep(1500);
        await click(page, '[data-agg-building="textile_mill"] [data-action="expand-building"]'); await sleep(1800);
        await click(page, '.agg-prov-row'); await sleep(2500); // building detail
        await click(page, '[data-action="good-detail"]'); await sleep(2500); // good popup
        await click(page, '#modalOverlay [data-action="close-modal"]'); await sleep(1200);
        await click(page, '[data-action="close-building-detail"]'); await sleep(1500);
      }
      const vid = page.video();
      await ctx.close();
      const src = await vid.path();
      const dest = path.join(ROOT, 'docs/qa/videos', `r5-${kind}-${vp.tag}.webm`);
      renameSync(src, dest);
      note(`video ${dest}`);
    }
  }
  await browser.close(); fwd.kill(); server.close();
  console.log(`videos done; console errors: ${errors.length}`, errors.slice(0, 5));
  process.exit(errors.length ? 1 : 0);
}

if (args.includes('--design')) {
  for (const vp of VPS) {
    const { ctx, page } = await newPage(vp);
    await startSettled(page);
    await page.evaluate(() => { window.__game.jumpToRegion('romania'); window.__game.selectProvince('bucharest'); });
    await sleep(800);
    for (const tab of ['province', 'economy', 'construction', 'politics', 'technology', 'diplomacy', 'military']) {
      await openTab(page, tab);
      await sleep(500);
      await shot(page, `r5-design-${tab}-${vp.tag}.png`);
    }
    await ctx.close();
  }
  await browser.close(); fwd.kill(); server.close();
  console.log(`design shots done; console errors: ${errors.length}`, errors.slice(0, 5));
  process.exit(errors.length ? 1 : 0);
}

if (!strict) {
  for (const vp of VPS) await framingShots(vp);
  await browser.close(); fwd.kill(); server.close();
  console.log(`before shots done; console errors: ${errors.length}`, errors.slice(0, 5));
  process.exit(0);
}

// ---------------- strict flows ----------------
async function tickResolve(page, days) {
  // Documented QA fast-forward: __game.tick + auto-resolve pending events
  // with the first choice via the events API (not a user flow).
  await page.evaluate((n) => {
    const g = window.__game; let left = n; let guard = 0;
    while (left > 0 && guard++ < 200) {
      const step = Math.min(7, left); g.tick(step); left -= step;
      if (g.state.pendingEvent) g.api.events.applyEventChoice(g.state, 0);
    }
    g.pause(true);
  }, days);
  await sleep(400);
}

async function ioAndTopbar(page, vp) {
  const m = await measure(page);
  note(`${vp.tag} after measure ${JSON.stringify(m)}`);
  check(`${vp.tag} topbar slim (<=${vp.touch ? 84 : 56}px, was ${vp.touch ? 105 : 95})`,
    m.topbarH <= (vp.touch ? 84 : 56), `h=${m.topbarH}`);
  check(`${vp.tag} province panel no horizontal clipping`,
    m.panelScrollW <= m.panelClientW + 2, `scrollW=${m.panelScrollW} clientW=${m.panelClientW}`);
  note(`${vp.tag} nation labels visible at Romania zoom (map-life owned): ${JSON.stringify(m.nationLabels)}`);
  const io = await page.evaluate(() => {
    const card = document.querySelector('[data-io-card="textile_mill"]');
    return { exists: !!card, text: card?.innerText || '',
      cards: document.querySelectorAll('[data-io-card]').length };
  });
  check(`${vp.tag} IO cards render (${io.cards})`, io.exists && io.cards >= 3);
  check(`${vp.tag} textile IO shows inputs+outputs+prices+profit`,
    /Inputs/.test(io.text) && /Outputs/.test(io.text) && /Cotton/.test(io.text)
    && /\/wk × £/.test(io.text) && /profit [+−]£/.test(io.text) && /Owners:/.test(io.text),
    io.text.replace(/\s+/g, ' ').slice(0, 220));
  // PM preview -> apply. Documented setup: grant power_loom tech so an
  // alternate PM is unlocked in 1836 Wallachia (else all alternates locked).
  await page.evaluate(() => {
    const n = window.__game.state.nations[window.__game.state.player];
    if (!n.techs.includes('power_loom')) n.techs.push('power_loom');
  });
  await page.evaluate(() => window.__game.selectProvince('bucharest'));
  await sleep(500);
  const pm = await page.evaluate(() => {
    const trig = document.querySelector('[data-io-card="textile_mill"] [data-bind="pm-preview"]');
    return trig ? { from: window.__game.state.provinces.bucharest.buildings.textile_mill.pm, to: 'power_looms' } : null;
  });
  if (pm) {
    await domClick(page, '[data-io-card="textile_mill"] [data-bind="pm-preview"]');
    await sleep(600);
    await page.evaluate(() => [...document.querySelectorAll('.pick-root [role="option"]')]
      .find((e) => e.textContent.includes('Power Looms'))?.click());
    await sleep(600);
    const prev = await page.evaluate(() => ({
      shown: !!document.querySelector('.io-preview'),
      text: document.querySelector('.io-preview')?.innerText || '',
      applied: window.__game.state.provinces.bucharest.buildings.textile_mill.pm,
    }));
    check(`${vp.tag} PM preview shows deltas without applying`,
      prev.shown && /Preview:/.test(prev.text) && /Profit £/.test(prev.text) && prev.applied === pm.from,
      prev.text.replace(/\s+/g, ' ').slice(0, 160));
    await shot(page, `r5-pm-preview-${vp.tag}.png`);
    await domClick(page, '[data-action="pm-apply"]');
    await sleep(500);
    const after = await page.evaluate(() =>
      window.__game.state.provinces.bucharest.buildings.textile_mill.pm);
    check(`${vp.tag} PM apply switches method`, after === pm.to, `pm=${after}`);
  } else {
    check(`${vp.tag} PM preview alternate available`, false, 'no enabled alternate PM');
  }
}

async function eventPauseFlows(page, vp) {
  // Scripted pendingEvent injection (documented): a real event definition,
  // opened through the real checkPendingEvent path via __game.tick(1).
  const inject = (paused, speed) => page.evaluate(({ paused, speed }) => {
    const g = window.__game;
    const evs = g.api.events.EVENTS;
    const list = Array.isArray(evs) ? evs : Object.values(evs);
    const def = list.find((e) => e.choices?.length);
    g.state.pendingEvent = { eventId: def.id, nation: g.state.player };
    g.ui.speed = speed; g.pause(paused);
    g.tick(1); // tickDays -> checkPendingEvent opens the modal
    return { id: def.id };
  }, { paused, speed });
  const clock = () => page.evaluate(() => ({
    paused: window.__game.ui.paused, speed: window.__game.ui.speed,
    modal: !document.querySelector('#modalOverlay').hidden,
    top: document.querySelector('#topbar').innerText.replace(/\s+/g, ' '),
    day: window.__game.state.day,
  }));
  // playing -> event -> decide -> playing
  await inject(false, 3); await sleep(400);
  let c = await clock();
  check(`${vp.tag} event holds clock while open + topbar truthful`,
    c.modal && c.paused && /paused/.test(c.top), JSON.stringify(c).slice(0, 160));
  await domClick(page, '#modalOverlay [data-action="event-choice"]');
  await sleep(400); c = await clock();
  check(`${vp.tag} playing->event->decide->playing (speed kept)`,
    !c.modal && !c.paused && c.speed === 3, JSON.stringify(c).slice(0, 120));
  await page.evaluate(() => window.__game.pause(true));
  // paused -> event -> decide -> paused
  await inject(true, 2); await sleep(400);
  c = await clock();
  check(`${vp.tag} paused event modal opens held`, c.modal && c.paused);
  await domClick(page, '#modalOverlay [data-action="event-choice"]');
  await sleep(400); c = await clock();
  check(`${vp.tag} paused->event->decide->paused`, !c.modal && c.paused && c.speed === 2);
  // unpause during event: game runs behind modal, choice stands
  await inject(true, 5); await sleep(400);
  const day0 = (await clock()).day;
  await domClick(page, '#topbar [data-action="toggle-pause"]');
  await sleep(1600);
  c = await clock();
  check(`${vp.tag} unpause during event runs game, modal stays`,
    c.modal && !c.paused && c.day > day0, `day ${day0} -> ${c.day}`);
  await shot(page, `r5-event-unpaused-${vp.tag}.png`);
  await domClick(page, '#modalOverlay [data-action="event-choice"]');
  await sleep(400); c = await clock();
  check(`${vp.tag} manual unpause stands after decision`, !c.modal && !c.paused);
  await page.evaluate(() => window.__game.pause(true));
}


async function buildingsPanelFlows(page, vp) {
  await openTab(page, 'construction');
  await sleep(400);
  const cap = await page.evaluate(() => document.querySelector('.capacity-head')?.innerText || '');
  check(`${vp.tag} capacity header prominent`, /construction pts\/wk/.test(cap) && /\d+\.\d\/\d+\.\d/.test(cap), cap.replace(/\s+/g, ' ').slice(0, 120));
  for (const tab of ['urban', 'rural', 'development', 'construction']) {
    await domClick(page, `[data-action="buildings-tab"][data-tab="${tab}"]`);
    await sleep(450);
    const st = await page.evaluate(() => ({
      active: document.querySelector('.buildings-tab.active')?.dataset.tab,
      agg: document.querySelectorAll('[data-agg-building]').length,
      text: document.querySelector('#panelContent').innerText.slice(0, 300),
    }));
    check(`${vp.tag} buildings tab ${tab}`, st.active === tab, `aggRows=${st.agg}`);
    await shot(page, `r5-buildings-${tab}-${vp.tag}.png`);
  }
  await domClick(page, '[data-action="buildings-tab"][data-tab="urban"]');
  await sleep(400);
  // expand aggregate -> province rows -> detail
  const expandBtn = page.locator('[data-agg-building="textile_mill"] [data-action="expand-building"]').first();
  if (await expandBtn.count()) {
    await expandBtn.evaluate((e) => { e.scrollIntoView(); e.click(); }); await sleep(450);
    const provRows = await page.locator('.agg-prov-row').count();
    check(`${vp.tag} expand shows province rows`, provRows > 0, `rows=${provRows}`);
    await shot(page, `r5-buildings-expanded-${vp.tag}.png`);
  }
  // subsidy toggle effect (state + budget after settlement)
  const subBtn = page.locator('[data-agg-building="textile_mill"] [data-action="toggle-subsidy"]').first();
  if (await subBtn.count()) {
    await subBtn.evaluate((e) => { e.scrollIntoView(); e.click(); }); await sleep(500);
    const on = await page.evaluate(() => !!window.__game.state.nations[window.__game.state.player].subsidies?.textile_mill);
    check(`${vp.tag} subsidy toggle sets sim state`, on);
    await tickResolve(page, 8);
    const cost = await page.evaluate(() => window.__game.state.nations[window.__game.state.player]._subsidyCost ?? null);
    note(`${vp.tag} subsidy cost after settlement: ${cost}`);
    check(`${vp.tag} subsidy cost tracked in budget`, cost !== null && cost >= 0);
    await openTab(page, 'construction');
    const subBtn2 = page.locator('[data-agg-building="textile_mill"] [data-action="toggle-subsidy"]').first();
    await subBtn2.evaluate((e) => { e.scrollIntoView(); e.click(); }); await sleep(400);
    const off = await page.evaluate(() => !window.__game.state.nations[window.__game.state.player].subsidies?.textile_mill);
    check(`${vp.tag} subsidy toggle off`, off);
  }
  // nationwide PM preview
  const pmBtn = page.locator('[data-agg-building="textile_mill"] .pm-tier:not(.current):not([disabled])').first();
  if (await pmBtn.count()) {
    await pmBtn.evaluate((e) => { e.scrollIntoView(); e.click(); }); await sleep(500);
    const prev = await page.evaluate(() => document.querySelector('.io-preview')?.innerText || '');
    check(`${vp.tag} nationwide PM preview`, /Preview nationwide/.test(prev) && /Profit/.test(prev), prev.replace(/\s+/g, ' ').slice(0, 140));
    await domClick(page, '[data-action="pm-cancel-nation"]'); await sleep(350);
  } else note(`${vp.tag} no alternate PM tier enabled for textile`);
  // province -> building detail -> good popup -> back
  await page.evaluate(() => { window.__game.selectProvince('bucharest'); });
  await openTab(page, 'province');
  const nameBtn = page.locator('[data-io-card="textile_mill"] [data-action="open-building-detail"]').first();
  await nameBtn.evaluate((e) => { e.scrollIntoView(); e.click(); }); await sleep(600);
  const detail = await page.evaluate(() => document.querySelector('#panelContent').innerText);
  check(`${vp.tag} building detail opens`, /Building in/.test(detail) && /Weekly balance/.test(detail)
    && /Production methods/.test(detail) && /Process/.test(detail), detail.replace(/\s+/g, ' ').slice(0, 180));
  await shot(page, `r5-building-detail-${vp.tag}.png`);
  for (const tab of ['workforce', 'modifiers', 'info']) {
    await domClick(page, `[data-action="detail-tab"][data-tab="${tab}"]`);
    await sleep(400);
    const t = await page.evaluate(() => document.querySelector('#panelContent').innerText);
    check(`${vp.tag} detail tab ${tab}`, tab === 'workforce' ? /Workforce/.test(t)
      : tab === 'modifiers' ? /Market access/.test(t) : /Weekly balance/.test(t));
  }
  const goodBtn = page.locator('[data-action="good-detail"]').first();
  await goodBtn.evaluate((e) => { e.scrollIntoView(); e.click(); }); await sleep(600);
  const good = await page.evaluate(() => document.querySelector('#modalOverlay')?.innerText || '');
  check(`${vp.tag} good detail popup`, /Local price/.test(good) && /Producer rank/.test(good)
    && /Produced by/.test(good), good.replace(/\s+/g, ' ').slice(0, 180));
  await shot(page, `r5-building-detail-good-${vp.tag}.png`);
  await domClick(page, '#modalOverlay [data-action="close-modal"]'); await sleep(400);
  await domClick(page, '[data-action="close-building-detail"]'); await sleep(500);
  const back = await page.evaluate(() => document.querySelector('#panelContent').innerText.slice(0, 200));
  check(`${vp.tag} back from detail to province`, /Buildings in/.test(back), back.replace(/\s+/g, ' ').slice(0, 120));
}

async function laptopFlows(page) {
  const vp = { tag: 'laptop' };
  // onboarding/advisor + decisions (politics panel: test, do not fix)
  await openTab(page, 'politics');
  const pol = await page.evaluate(() => document.querySelector('#panelContent').innerText);
  check('advisor/onboarding present in politics', /What should I do now|advisor|Next goal/i.test(pol),
    pol.replace(/\s+/g, ' ').slice(0, 140));
  const unite = page.locator('[data-action="take-decision"][data-decision="unify_principalities"]').first();
  await unite.scrollIntoViewIfNeeded(); await sleep(300);
  const locked = await page.evaluate(() => {
    const btn = document.querySelector('[data-action="take-decision"][data-decision="unify_principalities"]');
    return { disabled: !!btn?.disabled, card: btn?.closest('.card')?.innerText || '' };
  });
  check('locked Unite disabled with requirements', locked.disabled && /1856|relations/i.test(locked.card));
  const cheap = page.locator('[data-action="take-decision"][data-decision="invite_german_colonists"]').first();
  if (await cheap.count()) {
    const t0 = await page.evaluate(() => window.__game.state.nations.WAL.treasury);
    await cheap.evaluate((e) => { e.scrollIntoView(); e.click(); }); await sleep(500);
    const r = await page.evaluate(() => ({
      treasury: window.__game.state.nations.WAL.treasury,
      taken: window.__game.state.nations.WAL.decisionsTaken.includes('invite_german_colonists'),
    }));
    check('available decision executes with cost', r.taken && Math.abs((t0 - r.treasury) - 40) < 1,
      `${Math.round(t0)} -> ${Math.round(r.treasury)}`);
  } else check('available decision present', false);
  // confirm modal via documented state setup (1859 readiness)
  await page.evaluate(() => {
    const s = window.__game.state;
    s.date = { y: 1859, m: 1, d: 24 }; s.day = (1859 - 1836) * 365 + 23;
    s.nations.WAL.treasury = 600; s.nations.WAL.laws.education = 'public_schools';
    s.relations['WAL|MOL'] = 60; s.relations['MOL|WAL'] = 60; s.pendingEvent = null;
  });
  await openTab(page, 'province'); await openTab(page, 'politics');
  const unite2 = page.locator('[data-action="take-decision"][data-decision="unify_principalities"]').first();
  await unite2.scrollIntoViewIfNeeded(); await sleep(300);
  await page.evaluate(() => { window.__game.pause(false); // confirm modal must restore playing
    document.querySelector('[data-action="take-decision"][data-decision="unify_principalities"]')?.click(); });
  await sleep(600);
  let c = await page.evaluate(() => ({ modal: !document.querySelector('#modalOverlay').hidden,
    paused: window.__game.ui.paused }));
  check('confirm modal opens and holds clock', c.modal && c.paused);
  await domClick(page, '#modalOverlay [data-action="close-modal"]'); await sleep(400);
  // A queued event may legitimately open next (clock still held); resolve it,
  // then the pre-confirm playing state must be restored.
  await dismissModal(page); await sleep(400);
  c = await page.evaluate(() => ({ modal: !document.querySelector('#modalOverlay').hidden,
    paused: window.__game.ui.paused }));
  check('confirm cancel restores playing', !c.modal && !c.paused, JSON.stringify(c));
  await page.evaluate(() => window.__game.pause(true));
  // back to a fresh 1836 game for the remaining flows
  await startSettled(page);

  // diplomacy focus + relations move
  await openTab(page, 'diplomacy');
  const rel0 = await page.evaluate(() => window.__game.state.relations['WAL|MOL'] ?? 0);
  const focusBtn = page.locator('[data-action="set-diplo-focus"][data-nation="MOL"]').first();
  check('diplo focus button exists', (await focusBtn.count()) > 0);
  await focusBtn.evaluate((e) => { e.scrollIntoView(); e.click(); }); await sleep(500);
  await tickResolve(page, 240);
  const rel1 = await page.evaluate(() => window.__game.state.relations['WAL|MOL'] ?? 0);
  check('focus raises relations over 8 months', rel1 > rel0 + 4, `${rel0} -> ${rel1}`);

  // budget slider preview vs projectBudget + settlement direction
  await openTab(page, 'economy');
  const budget = await page.evaluate(() => {
    const g = window.__game;
    const slider = document.querySelector('[data-bind="tax"]');
    if (!slider) return null;
    const before = g.state.nations.WAL.taxRate;
    const target = Math.min(90, Math.round(before * 100) + 20);
    const proj = g.api.sim.projectBudget(g.state, 'WAL', { taxRate: target / 100 });
    slider.value = String(target);
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    return { before, target, projBalance: proj.balance,
      preview: document.querySelector('#budgetPreview')?.innerText || '',
      taxRate: g.state.nations.WAL.taxRate, treasury: g.state.nations.WAL.treasury };
  });
  check('budget slider preview matches projectBudget',
    !!budget && /Projected:/.test(budget.preview)
    && budget.preview.includes(budget.projBalance >= 0 ? '+' : '−'),
    budget ? budget.preview.slice(0, 160) : 'no slider');
  check('budget slider commits tax rate', budget && Math.abs(budget.taxRate - budget.target / 100) < 0.001);
  await tickResolve(page, 14);
  const afterBudget = await page.evaluate(() => window.__game.state.nations.WAL.treasury);
  note(`budget treasury ${Math.round(budget.treasury)} -> ${Math.round(afterBudget)} after 2 settlements at higher tax (proj balance ${budget.projBalance.toFixed(1)}/wk)`);

  // private construction appears + progresses/completes.
  // Documented seeding: top up investment pool so the monthly investor
  // tick can fund a project inside QA time; queueing itself is sim-driven.
  await page.evaluate(() => { window.__game.state.nations.WAL.investmentPool = 6000; });
  await tickResolve(page, 70);
  let priv = await page.evaluate(() => {
    const n = window.__game.state.nations.WAL;
    return { queue: n.constructionQueue.filter((q) => q.private).length,
      projects: (n.privateProjects || []).length, pool: Math.round(n.investmentPool) };
  });
  check('private construction queued by investors', priv.queue + priv.projects > 0, JSON.stringify(priv));
  await openTab(page, 'construction');
  const buildText = await page.evaluate(() => document.querySelector('#panelContent').innerText);
  check('build panel IO cards + private queue visible',
    /private queue/i.test(buildText) && /Inputs/.test(buildText) && /est\./.test(buildText));
  const aggRow = page.locator('[data-agg-building]').first();
  check('buildings aggregate rows present', (await aggRow.count()) > 0);
  await shot(page, 'r5-build-io-laptop.png');
  await tickResolve(page, 400);
  priv = await page.evaluate(() => {
    const n = window.__game.state.nations.WAL;
    return { queue: n.constructionQueue.filter((q) => q.private).length,
      projects: (n.privateProjects || []).length };
  });
  note(`private after +400d: ${JSON.stringify(priv)}`);
  check('private construction completes or stays visibly queued', priv.projects > 0 || priv.queue > 0);

  // save / load round-trip (overflow menu at laptop width now)
  const dayBefore = await page.evaluate(() => window.__game.state.day);
  await domClick(page, '#topbar [data-action="top-menu"]'); await sleep(300);
  await domClick(page, '#topbar [data-action="save"]'); await sleep(400);
  await tickResolve(page, 30);
  await domClick(page, '#topbar [data-action="top-menu"]'); await sleep(300);
  await domClick(page, '#topbar [data-action="load"]'); await sleep(700);
  await dismissModal(page);
  const loaded = await page.evaluate(() => ({ day: window.__game.state.day,
    player: window.__game.state.player }));
  check('save/load round-trip restores day+player',
    loaded.player === 'WAL' && Math.abs(loaded.day - dayBefore) <= 2,
    `${dayBefore} -> ${loaded.day}`);

  // war -> battle -> peace. Documented scripted setup: declare via API,
  // orderMove a real army into Moldavia, real ticking produces the battle.
  const warSetup = await page.evaluate(() => {
    const g = window.__game; const s = g.state;
    s.nations.WAL.treasury = Math.max(s.nations.WAL.treasury, 500);
    const army = Object.values(s.armies).find((a) => a.nation === 'WAL');
    const dest = Object.values(s.provinces).find((p) => p.owner === 'MOL');
    const r = g.api.military.declareWar(s, 'WAL', 'MOL',
      { nation: 'WAL', type: 'humiliate', target: 'MOL' });
    const mv = army && dest ? g.api.military.orderMove(s, army.id, dest.id) : null;
    return { declared: r, army: army?.id, from: army?.province, dest: dest?.id, move: mv,
      wars: (s.wars || []).length };
  });
  note(`war setup ${JSON.stringify(warSetup).slice(0, 240)}`);
  check('war declared (scripted API setup)', warSetup.wars > 0);
  let battleSeen = false;
  for (let i = 0; i < 40 && !battleSeen; i++) {
    await tickResolve(page, 7);
    battleSeen = await page.evaluate(() =>
      Object.keys(window.__game.state.battles || {}).length > 0
      || (window.__game.state.eventLog || []).some((e) => /battle/i.test(e.title || '')));
  }
  check('battle occurs after invasion march', battleSeen);
  await openTab(page, 'military');
  await shot(page, 'r5-war-laptop.png');
  const peaceBtn = page.locator('[data-action="white-peace"]').first();
  if (await peaceBtn.count()) {
    await peaceBtn.evaluate((e) => { e.scrollIntoView(); e.click(); }); await sleep(600);
  } else {
    await page.evaluate(() => {
      const g = window.__game; const w = g.state.wars[0];
      if (w) g.api.military.makePeace(g.state, w.id, { white: true });
    });
    await sleep(400);
  }
  const warsAfter = await page.evaluate(() => (window.__game.state.wars || [])
    .filter((w) => w.attackers.includes('WAL') || w.defenders.includes('WAL')).length);
  check('peace ends the war', warsAfter === 0, `wars=${warsAfter}`);

  // observer mode start + tick
  await page.evaluate(() => window.__game.start('OBSERVER'));
  await sleep(800); await dismissModal(page);
  const obs0 = await page.evaluate(() => window.__game.state.day);
  await tickResolve(page, 180);
  const obs = await page.evaluate(() => ({ observer: window.__game.observer,
    day: window.__game.state.day }));
  check('observer starts and ticks', obs.observer && obs.day > obs0 + 100, `${obs0} -> ${obs.day}`);
  await shot(page, 'r5-observer-laptop.png');

  // event pacing at speed 5, real time, 2 game-years (fresh WAL)
  await page.evaluate(() => { window.__game.start('WAL'); });
  await sleep(800); await dismissModal(page);
  const pacing = await page.evaluate(() => {
    window.__game.ui.speed = 5; window.__game.pause(false);
    return window.__game.state.day;
  });
  let modals = 0; const t0 = Date.now();
  while (Date.now() - t0 < 170000) {
    const st = await page.evaluate(() => ({ day: window.__game.state.day,
      modal: !document.querySelector('#modalOverlay').hidden
        && !!document.querySelector('#modalOverlay [data-action="event-choice"]') }));
    if (st.day - pacing >= 730) break;
    if (st.modal) {
      modals++;
      await domClick(page, '#modalOverlay [data-action="event-choice"]').catch(() => {});
      await sleep(250);
    } else await sleep(300);
  }
  const pacingDay = await page.evaluate(() => window.__game.state.day);
  await page.evaluate(() => window.__game.pause(true));
  note(`event pacing speed5 normal: ${modals} event modals in ${pacingDay - pacing} game-days, ${Math.round((Date.now() - t0) / 1000)}s real`);
  check('event pacing: 2 game-years complete, modals bounded',
    pacingDay - pacing >= 700 && modals <= 40, `modals=${modals} days=${pacingDay - pacing}`);
}

for (const vp of VPS) {
  const { ctx, page } = await newPage(vp);
  await startSettled(page);
  await page.evaluate(() => { window.__game.jumpToRegion('romania'); window.__game.selectProvince('bucharest'); });
  await sleep(900);
  await openTab(page, 'province');
  await shot(page, `r5-after-romania-${vp.tag}.png`);
  await shot(page, `r5-province-io-${vp.tag}.png`);
  await ioAndTopbar(page, vp);
  await buildingsPanelFlows(page, vp);
  if (vp.tag === 'laptop') {
    await page.setViewportSize({ width: 1024, height: 768 });
    await sleep(700);
    const m2 = await measure(page);
    note(`laptop1024 after measure ${JSON.stringify(m2)}`);
    check('1024 topbar one row + panel no clipping',
      m2.topbarH <= 56 && m2.panelScrollW <= m2.panelClientW + 2,
      `h=${m2.topbarH} scrollW=${m2.panelScrollW}/${m2.panelClientW}`);
    await shot(page, 'r5-province-io-1024.png');
    await page.setViewportSize({ width: 1280, height: 720 });
    await sleep(500);
    await shot(page, 'r5-topstrip-laptop.png');
    const boxes = await page.evaluate(() => [...document.querySelectorAll('.top-box')]
      .filter((e) => e.getBoundingClientRect().width > 0).map((e) => e.innerText.replace(/\s+/g, ' ')));
    note(`topstrip boxes at 1280: ${JSON.stringify(boxes)}`);
    check('topstrip boxes visible at 1280 (3, rest responsive)', boxes.length === 3, `${boxes.length}`);
    await eventPauseFlows(page, vp);
    await laptopFlows(page);
  } else {
    await eventPauseFlows(page, vp);
    // mobile pan/zoom frame sanity: rAF fps while dragging the map
    await page.evaluate(() => { window.__game.jumpToRegion('romania'); window.__game.pause(true); });
    await sleep(700);
    const fps = await page.evaluate(async () => {
      let frames = 0; const t0 = performance.now();
      await new Promise((res) => {
        const loop = () => { frames++; if (performance.now() - t0 < 2000) requestAnimationFrame(loop); else res(); };
        requestAnimationFrame(loop);
        const svg = document.querySelector('#map');
        svg.setPointerCapture = () => {};
        const fire = (type, x, y) => svg.dispatchEvent(new PointerEvent(type, {
          pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true,
          clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
        fire('pointerdown', 200, 300);
        let i = 0;
        const iv = setInterval(() => { i++; fire('pointermove', 200 - i * 3, 300 - i); if (i > 55) { clearInterval(iv); fire('pointerup', 35, 245); } }, 33);
      });
      return Math.round(frames / ((performance.now() - t0) / 1000));
    });
    note(`iphone pan rAF fps (synthetic drag, headless): ${fps}`);
    check('mobile pan frame sanity >=20fps headless', fps >= 20, `fps=${fps}`);
    await shot(page, 'r5-after-romania-iphone-final.png');
  }
  await ctx.close();
}
await browser.close(); fwd.kill(); server.close();
console.log(`console errors: ${errors.length}`, errors.slice(0, 5));
const failed = checks.filter((c) => !c.ok);
console.log(`round5 QA: ${checks.length - failed.length}/${checks.length} passed`);
process.exit(failed.length || errors.length ? 1 : 0);
