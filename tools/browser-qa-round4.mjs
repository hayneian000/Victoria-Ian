#!/usr/bin/env node
// Round 4 real-browser QA: decisions legibility, diplomatic focus, map graphics.
// Usage: node tools/browser-qa-round4.mjs [url] [--prefix=before|after] [--only=laptop|iphone]
// --prefix=before: record-only (diagnosis + before screenshots), exit 0.
// default/after: strict checks, exit nonzero on failure or console errors.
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
const prefix = (args.find((a) => a.startsWith('--prefix=')) || '--prefix=after').split('=')[1];
const only = (args.find((a) => a.startsWith('--only=')) || '').split('=')[1] || '';
const strict = prefix !== 'before';
let targetUrl = args.find((a) => !a.startsWith('--')) || '';
const isLocal = !targetUrl || targetUrl.includes('127.0.0.1');
let port = 8211;
if (isLocal) {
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
    catch (e) { if (e.code !== 'EADDRINUSE' || i > 5) throw e; port++; }
  }
  targetUrl = `http://127.0.0.1:${port}/`;
  process.on('exit', () => server.close());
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
const check = (name, ok, extra = '') => { checks.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${extra}`); };
const note = (msg) => console.log('NOTE', msg);

async function newPage(vp) {
  const ctx = await browser.newContext(vp.touch
    ? { viewport: { width: vp.w, height: vp.h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2,
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' }
    : { viewport: { width: vp.w, height: vp.h } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  if (isLocal) {
    await page.route('**/*', async (route) => {
      const req = route.request(); const u = new URL(req.url());
      if (u.hostname === '127.0.0.1') {
        const body = await new Promise((res, rej) => {
          http.get({ host: '127.0.0.1', port, path: u.pathname + u.search, headers: req.headers() }, (r) => {
            const c = []; r.on('data', (d) => c.push(d)); r.on('end', () => res({ status: r.statusCode, headers: r.headers, body: Buffer.concat(c) }));
          }).on('error', rej);
        });
        await route.fulfill({ status: body.status, headers: body.headers, body: body.body });
      } else await route.continue();
    });
  }
  await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(1200);
  return { ctx, page };
}
const shot = async (page, name) => { await page.screenshot({ path: `${OUT}/${name}` }); note(`shot ${name}`); };
async function dismissModal(page) {
  for (let i = 0; i < 6; i++) {
    const open = await page.evaluate(() => !document.querySelector('#modalOverlay')?.hidden);
    if (!open) return;
    const choice = page.locator('#modalOverlay [data-action="event-choice"]').first();
    if (await choice.count()) { await choice.click(); await page.waitForTimeout(400); continue; }
    await page.evaluate(() => { document.querySelector('#modalOverlay').hidden = true; });
    return;
  }
}
async function openTab(page, tab) {
  await dismissModal(page);
  const loc = page.locator(`#panelTabs [data-tab="${tab}"]`).first();
  await loc.click(); await page.waitForTimeout(450);
}
async function mapShots(page, tag) {
  await page.evaluate(() => { window.__game.pause(true); window.__game.jumpToRegion('romania'); });
  await page.waitForTimeout(700); await shot(page, `map-${prefix}-romania-${tag}.png`);
  await page.evaluate(() => window.__game.jumpToRegion('europe'));
  await page.waitForTimeout(700); await shot(page, `map-${prefix}-europe-${tag}.png`);
  await page.evaluate(() => window.__game.jumpToRegion('world'));
  await page.waitForTimeout(700); await shot(page, `map-${prefix}-world-${tag}.png`);
  await page.evaluate(() => window.__game.jumpToRegion('romania'));
  await page.waitForTimeout(500);
}

async function flow(vp) {
  const { ctx, page } = await newPage(vp);
  await page.evaluate(() => window.__game.start('WAL'));
  await page.waitForTimeout(1000);
  await mapShots(page, vp.tag);
  // ---- decisions: locked Unite in 1836 ----
  await openTab(page, 'politics');
  const uniteBtn = page.locator('[data-action="take-decision"][data-decision="unify_principalities"]').first();
  await uniteBtn.scrollIntoViewIfNeeded(); await page.waitForTimeout(400);
  await shot(page, `decisions-${prefix}-unite-locked-${vp.tag}.png`);
  const locked = await page.evaluate(() => {
    const btn = document.querySelector('[data-action="take-decision"][data-decision="unify_principalities"]');
    const card = btn?.closest('.card');
    return { disabled: !!btn?.disabled, cardText: (card?.innerText || '').slice(0, 600),
      player: window.__game.state.player, romAlive: !!window.__game.state.nations.ROM?.alive };
  });
  note(`${vp.tag} locked-unite ${JSON.stringify(locked)}`);
  if (strict) {
    check(`${vp.tag} Unite disabled while locked`, locked.disabled);
    check(`${vp.tag} Unite card shows requirements`, /1856|prestige|relations/i.test(locked.cardText), locked.cardText.slice(0, 120));
    check(`${vp.tag} Unite card shows effects`, /Romania|tributary/i.test(locked.cardText));
  } else if (!locked.disabled) {
    await uniteBtn.click(); await page.waitForTimeout(600);
    const after = await page.evaluate(() => ({
      toasts: [...document.querySelectorAll('#toasts .toast')].map((t) => t.textContent),
      player: window.__game.state.player, romAlive: !!window.__game.state.nations.ROM?.alive,
      taken: window.__game.state.nations.WAL.decisionsTaken,
    }));
    note(`${vp.tag} REPRO click locked Unite -> ${JSON.stringify(after)}`);
  }
  // ---- cheap decision fires with feedback ----
  const cheap = page.locator('[data-action="take-decision"][data-decision="invite_german_colonists"]').first();
  if (await cheap.count()) {
    await cheap.scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
    const t0 = await page.evaluate(() => window.__game.state.nations.WAL.treasury);
    await cheap.click(); await page.waitForTimeout(600);
    const r = await page.evaluate(() => ({
      treasury: window.__game.state.nations.WAL.treasury,
      taken: window.__game.state.nations.WAL.decisionsTaken.includes('invite_german_colonists'),
      toasts: [...document.querySelectorAll('#toasts .toast')].map((t) => t.textContent),
      log: window.__game.state.eventLog.slice(-1)[0]?.title,
    }));
    note(`${vp.tag} cheap decision ${JSON.stringify(r)} treasuryBefore=${Math.round(t0)}`);
    if (strict) {
      check(`${vp.tag} cheap decision deducted £40k`, Math.abs((t0 - r.treasury) - 40) < 1, `${t0} -> ${r.treasury}`);
      check(`${vp.tag} cheap decision marked taken + logged`, r.taken && /colonist/i.test(r.log || ''));
      check(`${vp.tag} cheap decision toast names it`, r.toasts.some((t) => /colonist/i.test(t)), r.toasts.join(' | '));
    }
  }
  // ---- diplomacy: focus Moldavia ----
  await openTab(page, 'diplomacy');
  await page.waitForTimeout(400);
  await shot(page, `diplomacy-${prefix}-${vp.tag}.png`);
  const rel0 = await page.evaluate(() => window.__game.state.relations['WAL|MOL'] ?? 0);
  const focusBtn = page.locator('[data-action="set-diplo-focus"][data-nation="MOL"]').first();
  if (await focusBtn.count()) {
    await focusBtn.scrollIntoViewIfNeeded(); await focusBtn.click(); await page.waitForTimeout(500);
    const f = await page.evaluate(() => ({
      focus: window.__game.state.diploFocus?.WAL || null,
      toasts: [...document.querySelectorAll('#toasts .toast')].map((t) => t.textContent),
    }));
    note(`${vp.tag} set focus ${JSON.stringify(f)}`);
    if (strict) check(`${vp.tag} diplomatic focus set on MOL`, f.focus?.target === 'MOL');
    await page.evaluate(() => { const g = window.__game; let guard = 0;
      while (guard++ < 8) { g.tick(30); if (g.state.pendingEvent) g.api.events.applyEventChoice(g.state, 0); } });
    await page.waitForTimeout(600);
    const rel1 = await page.evaluate(() => window.__game.state.relations['WAL|MOL'] ?? 0);
    note(`${vp.tag} relations WAL-MOL ${rel0} -> ${rel1} after ~8 months focus`);
    if (strict) check(`${vp.tag} focus raised relations`, rel1 > rel0 + 4, `${rel0} -> ${rel1}`);
    await openTab(page, 'diplomacy'); await page.waitForTimeout(400);
    await shot(page, `diplomacy-${prefix}-focus-active-${vp.tag}.png`);
  } else {
    note(`${vp.tag} no set-diplo-focus button (pre-fix UI: Focus only picks target)`);
    if (strict) check(`${vp.tag} diplomatic focus button exists`, false);
  }
  // ---- economy budget/pool, build queues, province buildings ----
  await page.evaluate(() => { const g = window.__game; let guard = 0;
    while (guard++ < 12) { g.tick(30); if (g.state.pendingEvent) g.api.events.applyEventChoice(g.state, 0); } });
  await openTab(page, 'economy'); await page.waitForTimeout(500);
  await shot(page, `economy-${prefix}-${vp.tag}.png`);
  const econ = await page.evaluate(() => ({
    text: document.querySelector('#panelContent')?.innerText?.slice(0, 9000) || '',
    pool: window.__game.state.nations.WAL.investmentPool,
    privQueue: window.__game.state.nations.WAL.constructionQueue.filter((q) => q.private).length,
    projects: (window.__game.state.nations.WAL.privateProjects || []).length,
  }));
  note(`${vp.tag} economy pool=${Math.round(econ.pool)} privQueue=${econ.privQueue} projects=${econ.projects}`);
  if (strict) {
    check(`${vp.tag} budget breakdown visible`, /Budget — weekly/.test(econ.text) && /Taxes/.test(econ.text) && /Tariffs/.test(econ.text));
    check(`${vp.tag} investment pool visible`, /Investment pool/.test(econ.text));
    check(`${vp.tag} market benefits visible`, /What this market does for you/.test(econ.text));
  }
  await openTab(page, 'construction'); await page.waitForTimeout(500);
  await shot(page, `build-${prefix}-${vp.tag}.png`);
  const buildText = await page.evaluate(() => document.querySelector('#panelContent')?.innerText?.slice(0, 2500) || '');
  if (strict) check(`${vp.tag} gov/private queues split`, /Government queue/.test(buildText) && /Private queue/.test(buildText));
  await page.evaluate(() => window.__game.selectProvince?.('bucharest'));
  await openTab(page, 'province'); await page.waitForTimeout(500);
  await shot(page, `province-${prefix}-${vp.tag}.png`);
  const provText = await page.evaluate(() => document.querySelector('#panelContent')?.innerText?.slice(0, 2000) || '');
  if (strict) check(`${vp.tag} province buildings near top`, provText.indexOf('Buildings in') > -1
    && provText.indexOf('Buildings in') < Math.max(400, provText.indexOf('History')));
  // ---- meet Unite requirements via test hooks, confirm, execute ----
  await page.evaluate(() => {
    const s = window.__game.state;
    s.date = { y: 1859, m: 1, d: 24 }; s.day = (1859 - 1836) * 365 + 23;
    s.nations.WAL.treasury = 600; s.nations.WAL.laws.education = 'public_schools';
    s.relations['WAL|MOL'] = 60; s.relations['MOL|WAL'] = 60;
    s.pendingEvent = null;
  });
  await openTab(page, 'province'); await openTab(page, 'politics');
  const unite2 = page.locator('[data-action="take-decision"][data-decision="unify_principalities"]').first();
  await unite2.scrollIntoViewIfNeeded(); await page.waitForTimeout(400);
  const ready = await page.evaluate(() => {
    const btn = document.querySelector('[data-action="take-decision"][data-decision="unify_principalities"]');
    return { disabled: !!btn?.disabled, card: (btn?.closest('.card')?.innerText || '').slice(0, 400) };
  });
  note(`${vp.tag} unite ready ${JSON.stringify(ready)}`);
  if (strict) check(`${vp.tag} Unite enabled when requirements met`, !ready.disabled);
  await unite2.click(); await page.waitForTimeout(700);
  const modal = await page.evaluate(() => ({
    open: !document.querySelector('#modalOverlay')?.hidden,
    text: (document.querySelector('#modalOverlay')?.innerText || '').slice(0, 500),
  }));
  note(`${vp.tag} confirm modal ${JSON.stringify(modal)}`);
  await shot(page, `decisions-${prefix}-unite-confirm-${vp.tag}.png`);
  if (strict) check(`${vp.tag} confirmation modal before unification`, modal.open && /unify|romania/i.test(modal.text));
  const confirmBtn = page.locator('[data-action="confirm-decision"]').first();
  if (await confirmBtn.count()) { await confirmBtn.click(); await page.waitForTimeout(900); }
  const post = await page.evaluate(() => {
    const s = window.__game.state;
    return { player: s.player, romAlive: !!s.nations.ROM?.alive, walAlive: !!s.nations.WAL?.alive,
      suzerain: s.nations.ROM?.suzerain, treasury: Math.round(s.nations.ROM?.treasury || 0),
      provs: Object.values(s.provinces).filter((p) => p.owner === 'ROM').length,
      toasts: [...document.querySelectorAll('#toasts .toast')].map((t) => t.textContent),
      logTitles: s.eventLog.slice(-3).map((e) => e.title),
      topbar: document.querySelector('#topbar')?.innerText?.slice(0, 120) };
  });
  note(`${vp.tag} post-unification ${JSON.stringify(post)}`);
  if (strict) {
    check(`${vp.tag} Romania formed, player is ROM`, post.player === 'ROM' && post.romAlive && !post.walAlive);
    check(`${vp.tag} Romania still Ottoman tributary`, post.suzerain === 'OTT', String(post.suzerain));
    check(`${vp.tag} unification logged + toasted`, post.logTitles.some((t) => /unif|romania/i.test(t))
      && post.toasts.some((t) => /romania|unif/i.test(t)), JSON.stringify(post.toasts));
  }
  await page.evaluate(() => window.__game.jumpToRegion('romania'));
  await page.waitForTimeout(700);
  await shot(page, `decisions-${prefix}-post-unification-${vp.tag}.png`);
  await ctx.close();
}

const VPS = [
  { tag: 'laptop', w: 1280, h: 720, touch: false },
  { tag: 'iphone', w: 390, h: 844, touch: true },
].filter((v) => !only || v.tag === only);
for (const vp of VPS) await flow(vp);
await browser.close(); fwd.kill();
console.log(`console errors: ${errors.length}`, errors.slice(0, 5));
if (strict) {
  const failed = checks.filter((c) => !c.ok);
  console.log(`round4 QA: ${checks.length - failed.length}/${checks.length} passed`);
  process.exit(failed.length || errors.length ? 1 : 0);
}
process.exit(errors.length ? 1 : 0);
