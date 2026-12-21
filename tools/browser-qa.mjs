#!/usr/bin/env node
// Real-browser QA via Playwright + ~/workspace/browser-fix setup.
// Usage: node tools/browser-qa.mjs [url]  (default local server 127.0.0.1:8199; pass Pages URL for live check)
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
const targetUrl = process.argv[2] || 'http://127.0.0.1:8199/';
const isLocal = targetUrl.includes('127.0.0.1');

let server = null;
if (isLocal) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.md': 'text/plain' };
  server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  await new Promise((r) => server.listen(8199, '127.0.0.1', r));
}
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
const check = (name, ok, extra = '') => { checks.push({ name, ok, extra }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${extra}`); };

async function newPage(width = 1600, height = 1000) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  if (isLocal) {
    await page.route('**/*', async (route) => {
      const req = route.request(); const u = new URL(req.url());
      if (u.hostname === '127.0.0.1') {
        const body = await new Promise((res, rej) => {
          http.get({ host: '127.0.0.1', port: 8199, path: u.pathname + u.search, headers: req.headers() }, (r) => {
            const c = []; r.on('data', (d) => c.push(d)); r.on('end', () => res({ status: r.statusCode, headers: r.headers, body: Buffer.concat(c) }));
          }).on('error', rej);
        });
        await route.fulfill({ status: body.status, headers: body.headers, body: body.body });
      } else await route.continue();
    });
  }
  return { ctx, page };
}

const { ctx, page } = await newPage();
await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(1500);
await page.screenshot({ path: `${OUT}/01-nation-select.png` });
check('nation select loads', await page.evaluate(() => !!window.__game));
check('observer card present', await page.evaluate(() => document.body.innerText.toLowerCase().includes('observer')));

// Start Wallachia
await page.evaluate(() => window.__game.start('WAL'));
await page.waitForTimeout(1200);
await page.screenshot({ path: `${OUT}/02-wallachia-start.png` });
check('wallachia start', await page.evaluate(() => window.__game.state.player === 'WAL'));
await page.evaluate(() => { const g=window.__game; let guard=0;
  while (g.state.date.y < 1839 && guard++ < 200) { g.tick(30);
    if (g.state.pendingEvent) { const b=document.querySelector('.event-choice, [data-action="event-choice"], .modal button'); if (b) b.click(); else g.api.events.applyEventChoice(g.state, 0); } } });
await page.waitForTimeout(800);
const after3y = await page.evaluate(() => ({ y: window.__game.state.date.y, treasury: Math.round(window.__game.state.nations.WAL.treasury) }));
check('3 years tick', after3y.y >= 1839, JSON.stringify(after3y));
await page.screenshot({ path: `${OUT}/03-wallachia-1839.png` });

// Tabs click-through: each tab must exist, become active, and render a
// panel whose title matches the tab (not a tautological click).
const tabs = await page.evaluate(() => [...document.querySelectorAll('#panelTabs [data-tab]')]
  .map((e) => ({ tab: e.dataset.tab, label: e.textContent.trim() })));
console.log('tabs found:', tabs);
check('panel tabs present', tabs.length >= 7, JSON.stringify(tabs.map((t) => t.tab)));
for (const { tab, label } of tabs) {
  const loc = page.locator(`#panelTabs [data-tab="${tab}"]`).first();
  await loc.click();
  await page.waitForTimeout(350);
  const panel = await page.evaluate(() => ({
    active: document.querySelector('#panelTabs [data-tab].active')?.dataset.tab,
    title: document.querySelector('#panelContent .panel-title')?.textContent.trim(),
    textLen: document.querySelector('#panelContent')?.innerText.trim().length || 0,
  }));
  const expectedTitle = { province: null, build: 'Construction', construction: 'Construction',
    tech: 'Technology', technology: 'Technology' }[tab] ?? label;
  check(`panel ${tab} renders`, panel.active === tab && panel.textLen > 40
    && !!panel.title && (expectedTitle === null || panel.title === expectedTitle),
    JSON.stringify(panel));
}
await page.screenshot({ path: `${OUT}/04-panels.png` });

// Actions via API surface used by UI: each must report ok AND mutate state.
const acts = await page.evaluate(() => {
  const g = window.__game; const out = {};
  const wal = () => g.state.nations.WAL;
  const brigades = () => Object.values(g.state.armies).filter((a) => a.nation === 'WAL')
    .reduce((sum, a) => sum + a.brigades.length, 0);
  out.before = { queue: wal().constructionQueue.length, brigades: brigades(), treasury: wal().treasury };
  try { out.build = g.api.sim.queueConstruction(g.state, 'WAL', 'bucharest', 'textile_mill'); } catch (e) { out.buildErr = e.message; }
  try { out.research = g.api.sim.setResearch(g.state, 'WAL', 'steam_engine'); } catch (e) { out.researchErr = e.message; }
  try { out.recruit = g.api.military.recruitBrigade(g.state, 'WAL', 'bucharest', 'infantry'); } catch (e) { out.recruitErr = e.message; }
  out.afterBuild = { queue: wal().constructionQueue.length, research: wal().research?.id, brigades: brigades() };
  try { out.mobilize = g.api.military.mobilize(g.state, 'WAL'); } catch (e) { out.mobErr = e.message; }
  out.afterMobilize = { mobilized: !!wal().mobilized, brigades: brigades() };
  try { out.demobilize = g.api.military.demobilize(g.state, 'WAL'); } catch (e) { out.demobErr = e.message; }
  out.afterDemobilize = { mobilized: !!wal().mobilized, brigades: brigades() };
  return JSON.parse(JSON.stringify(out));
});
console.log('actions:', JSON.stringify(acts));
check('build ok + queued', acts.build?.ok === true && acts.afterBuild.queue === acts.before.queue + 1);
check('research ok + set', acts.research?.ok === true && acts.afterBuild.research === 'steam_engine');
check('recruit ok + brigade added', acts.recruit?.ok === true && acts.afterBuild.brigades === acts.before.brigades + 1);
check('mobilize ok + reserves raised', acts.mobilize?.ok === true && acts.afterMobilize.mobilized
  && acts.afterMobilize.brigades > acts.afterBuild.brigades);
check('demobilize ok + reserves released', acts.demobilize?.ok === true && !acts.afterDemobilize.mobilized
  && acts.afterDemobilize.brigades < acts.afterMobilize.brigades);

// Save/load
await page.evaluate(() => { document.querySelector('[data-action="save"]')?.click(); });
await page.waitForTimeout(400);
const saved = await page.evaluate(() => !!localStorage.getItem('victoria-ian-save'));
check('save to localStorage', saved);

// Observer mode
await page.evaluate(() => window.__game.start('OBSERVER'));
await page.waitForTimeout(1000);
await page.evaluate(() => window.__game.tick(365 * 5));
await page.waitForTimeout(800);
const obs = await page.evaluate(() => window.__game.observerOutcomes ? window.__game.observerOutcomes() : null);
console.log('observer outcomes 1841:', JSON.stringify(obs)?.slice(0, 500));
check('observer mode + outcomes', !!obs && obs.observer !== false);
await page.screenshot({ path: `${OUT}/05-observer.png` });
await ctx.close();

// Narrow width
const n = await newPage(800, 1000);
await n.page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 60000 });
await n.page.waitForTimeout(1200);
await n.page.evaluate(() => window.__game.start('FRA'));
await n.page.waitForTimeout(1000);
const overflow = await n.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
check('800px no h-overflow', !overflow);
await n.page.screenshot({ path: `${OUT}/06-france-800px.png` });
await n.ctx.close();

console.log('CHECKS:', checks.filter((c) => c.ok).length, '/', checks.length);
console.log('CONSOLE/PAGE ERRORS:', errors.length ? errors.slice(0, 10) : 'none');
await browser.close(); fwd.kill(); if (server) server.close();
process.exit(errors.length || checks.some((c) => !c.ok) ? 1 : 0);
