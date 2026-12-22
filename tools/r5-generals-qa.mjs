#!/usr/bin/env node
// Round 5 generals QA: Military > Generals & admirals section + army
// general picker, mobile 390 + laptop 1280. Real browser (Playwright +
// system Chrome via ~/workspace/browser-fix setup), real clicks:
// start Wallachia, open Military, screenshot the section (empty roster
// + locked named list), click Promote, screenshot again, open the army
// general picker, screenshot it. Asserts the section explains supply.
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
let port = 8247;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run(vp) {
  const ctx = await browser.newContext(vp.touch
    ? { viewport: { width: vp.w, height: vp.h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2,
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' }
    : { viewport: { width: vp.w, height: vp.h } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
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
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle', timeout: 90000 });
  await page.waitForFunction(() => !!window.__game, null, { timeout: 60000 });
  await page.evaluate(() => { window.__game.start('WAL'); window.__game.pause(true); });
  await sleep(900);
  // Dismiss any opening modal, open Military.
  for (let i = 0; i < 4; i++) {
    const open = await page.evaluate(() => !document.querySelector('#modalOverlay')?.hidden);
    if (!open) break;
    await page.evaluate(() => document.querySelector('#modalOverlay [data-action="close-modal"]')?.click());
    await sleep(350);
  }
  await page.evaluate(() => document.querySelector('#panelTabs [data-tab="military"]')?.click());
  await sleep(700);
  const sectionText = await page.evaluate(() => {
    const el = document.querySelector('.gen-section');
    el?.scrollIntoView({ block: 'start' });
    return el?.innerText || '';
  });
  await sleep(600);
  check(`${vp.tag} section explains supply`, /How to get more/.test(sectionText) && /promote/i.test(sectionText));
  check(`${vp.tag} locked Carol I 1866`, /Carol I/.test(sectionText) && /available 1866/.test(sectionText));
  check(`${vp.tag} no-general penalty stated`, /-1 to every battle roll/.test(sectionText));
  await page.screenshot({ path: `${OUT}/r5-generals-section-${vp.tag}.png`, animations: 'disabled' });
  console.log(`shot r5-generals-section-${vp.tag}.png`);
  // Promote a general with a real click, then assign via roster button.
  await page.evaluate(() => document.querySelector('[data-action="promote-general"]')?.click());
  await sleep(700);
  const after = await page.evaluate(() => ({
    roster: document.querySelector('.gen-section')?.innerText || '',
    generals: Object.keys(window.__game.state.generals || {}).length,
  }));
  check(`${vp.tag} promote click creates a general`, after.generals === 1, `count=${after.generals}`);
  check(`${vp.tag} roster shows traits`, /atk [+-]?\d/.test(after.roster) && /manoeuvre/.test(after.roster));
  await page.evaluate(() => document.querySelector('.gen-section')?.scrollIntoView({ block: 'start' }));
  await sleep(500);
  await page.screenshot({ path: `${OUT}/r5-generals-promoted-${vp.tag}.png`, animations: 'disabled' });
  console.log(`shot r5-generals-promoted-${vp.tag}.png`);
  // Army general picker: scroll to first army card, open picker.
  await page.evaluate(() => {
    const t = document.querySelector('[data-pick-key^="general:"]');
    t?.scrollIntoView({ block: 'center' });
  });
  await sleep(500);
  await page.evaluate(() => document.querySelector('[data-pick-key^="general:"]')?.click());
  await sleep(800);
  const pickerText = await page.evaluate(() => document.querySelector('.pick-root')?.innerText || '');
  check(`${vp.tag} picker shows penalty + promote option`,
    /-1 to every battle roll/.test(pickerText) && /Promote a new general/.test(pickerText),
    pickerText.replace(/\s+/g, ' ').slice(0, 160));
  await page.screenshot({ path: `${OUT}/r5-generals-picker-${vp.tag}.png`, animations: 'disabled' });
  console.log(`shot r5-generals-picker-${vp.tag}.png`);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(`${vp.tag} no horizontal overflow`, overflow <= 1, `overflow=${overflow}`);
  await ctx.close();
}

await run({ tag: 'mobile390', w: 390, h: 844, touch: true });
await run({ tag: 'laptop1280', w: 1280, h: 800, touch: false });
await browser.close(); fwd.kill(); server.close();
const failed = checks.filter((c) => !c.ok);
console.log(`checks ${checks.length - failed.length}/${checks.length} pass; console errors: ${errors.length}`, errors.slice(0, 5));
process.exit(failed.length || errors.length ? 1 : 0);
