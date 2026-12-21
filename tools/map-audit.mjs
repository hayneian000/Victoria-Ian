#!/usr/bin/env node
// Map/UI visual audit screenshots: every region + every map mode, real browser.
// Usage: node tools/map-audit.mjs [url]   (default: local static server 127.0.0.1:8204)
// Saves docs/qa/screenshots/map-audit-*.png. See docs/QA_MAP_UI.md.
import { chromium } from '/home/hatch/workspace/browser-fix/node_modules/playwright-core/index.mjs';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT = path.join(ROOT, 'docs/qa/screenshots');
mkdirSync(OUT, { recursive: true });
const targetUrl = process.argv[2] || '';
const isLocal = !targetUrl || targetUrl.includes('127.0.0.1');
const PORT = 8204;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.webp': 'image/webp' };
let server = null;
if (isLocal) {
  server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !existsSync(f) || !statSync(f).isFile()) {
      res.writeHead(404); res.end(); return;
    }
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
    res.end(readFileSync(f));
  });
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
}
const fwd = spawn('node', ['forwarder.mjs'], { cwd: '/home/hatch/workspace/browser-fix', stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const policy = '/home/hatch/workspace/browser-fix/policy.txt';
const sha = createHash('sha256').update(readFileSync(policy)).digest('hex');
const browser = await chromium.launch({
  executablePath: '/opt/meta-chromium/chrome',
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--ignore-certificate-errors', '--proxy-server=http://127.0.0.1:18080',
    `--hatch-webgl-allowed-domains-file=${policy}`,
    `--hatch-webgl-allowed-domains-sha256=${sha}`],
});

// name, lon0, lon1, lat0, lat1
const REGIONS = [
  ['world', -168, 192, -58, 72],
  ['europe', -12, 45, 34.5, 70.5],
  ['romania', 19.8, 30.8, 42.6, 49.6],
  ['romania-close', 21.5, 29.5, 43.4, 48.6],
  ['balkans', 12, 30, 38, 47],
  ['germany-italy', 3, 20, 37, 55.5],
  ['britain-ireland', -11, 2.5, 49.5, 59.5],
  ['iberia', -10, 4, 35.5, 44.5],
  ['scandinavia', 4, 32, 54, 71],
  ['russia', 28, 95, 42, 70],
  ['ottoman-mideast', 22, 52, 27, 45],
  ['north-america', -130, -58, 13, 55],
  ['south-america', -82, -33, -40, 12],
  ['africa', -19, 52, -35.5, 37.5],
  ['south-asia', 60, 98, 5, 37],
  ['east-asia', 95, 146, 18, 54],
  ['seasia-oceania', 92, 162, -42, 22],
];
const MODES = ['political', 'culture', 'terrain', 'population', 'industry', 'military'];

async function openPage(vp, opts = {}) {
  const ctx = await browser.newContext({ viewport: vp, ...opts });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push(e.message));
  if (isLocal) {
    await page.route('**/*', async (route) => {
      const u = new URL(route.request().url());
      if (u.hostname === '127.0.0.1') {
        const body = await new Promise((res, rej) => {
          http.get({ host: '127.0.0.1', port: PORT, path: u.pathname + u.search,
            headers: route.request().headers() }, (r) => {
            const c = []; r.on('data', (d) => c.push(d));
            r.on('end', () => res({ status: r.statusCode, headers: r.headers, body: Buffer.concat(c) }));
          }).on('error', rej);
        });
        await route.fulfill({ status: body.status, headers: body.headers, body: body.body });
      } else await route.continue();
    });
  }
  await page.goto(isLocal ? `http://127.0.0.1:${PORT}/` : targetUrl,
    { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => window.__game.start('WAL'));
  await page.waitForTimeout(900);
  return { ctx, page, errs };
}

const shots = [];
// Desktop: all regions political + all modes in romania/europe/world.
{
  const { ctx, page, errs } = await openPage({ width: 1600, height: 1000 });
  for (const [name, a, b, c, d] of REGIONS) {
    await page.evaluate(([w, x, y, z]) => window.__game.frameBox(w, x, y, z), [a, b, c, d]);
    await page.waitForTimeout(450);
    const file = `map-audit-${name}.png`;
    await page.screenshot({ path: path.join(OUT, file) });
    shots.push(file);
  }
  for (const region of ['romania', 'europe', 'world']) {
    const [, a, b, c, d] = REGIONS.find((r) => r[0] === region);
    for (const mode of MODES) {
      await page.evaluate(([m, w, x, y, z]) => {
        window.__game.setMapMode(m); window.__game.frameBox(w, x, y, z);
      }, [mode, a, b, c, d]);
      await page.waitForTimeout(400);
      const file = `map-audit-${region}-${mode}.png`;
      await page.screenshot({ path: path.join(OUT, file) });
      shots.push(file);
    }
  }
  // UI states: toasts stacking + help modal + province selected close.
  await page.evaluate(() => {
    window.__game.setMapMode('political');
    window.__game.frameBox(21.5, 29.5, 43.4, 48.6);
    window.__game.selectProvince('bucharest');
  });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, 'map-audit-ui-selected.png') });
  shots.push('map-audit-ui-selected.png');
  console.log('desktop errors:', errs.slice(0, 5));
  await ctx.close();
}
// Laptop europe + mobile romania/europe/world.
{
  const { ctx, page, errs } = await openPage({ width: 1280, height: 720 });
  await page.evaluate(() => window.__game.frameBox(-12, 45, 34.5, 70.5));
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(OUT, 'map-audit-laptop-europe.png') });
  shots.push('map-audit-laptop-europe.png');
  console.log('laptop errors:', errs.slice(0, 5));
  await ctx.close();
}
{
  const { ctx, page, errs } = await openPage({ width: 390, height: 844 },
    { hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  for (const [name, a, b, c, d] of [['romania', 19.8, 30.8, 42.6, 49.6],
    ['europe', -12, 45, 34.5, 70.5], ['world', -168, 192, -58, 72]]) {
    await page.evaluate(([w, x, y, z]) => window.__game.frameBox(w, x, y, z), [a, b, c, d]);
    await page.waitForTimeout(450);
    const file = `map-audit-mobile-${name}.png`;
    await page.screenshot({ path: path.join(OUT, file) });
    shots.push(file);
  }
  console.log('mobile errors:', errs.slice(0, 5));
  await ctx.close();
}
console.log(`shots (${shots.length}):`, shots.join(' '));
await browser.close();
fwd.kill();
if (server) server.close();
