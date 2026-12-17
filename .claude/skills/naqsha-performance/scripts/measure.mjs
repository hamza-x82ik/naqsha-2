#!/usr/bin/env node
/*
 * Repeatable performance measurements of a RUNNING Naqsha build, using the project's own
 * Playwright and the Chrome installed on this computer. Read-only: prints JSON, writes nothing
 * to the project. Gemini is never called (no key is entered; the sample is measured).
 *
 * Usage, from the project root, with a server already running (e.g. `npm run build` then
 *   `node node_modules/vite/bin/vite.js preview --port 4175 --strictPort`; port 4173 is kept for the browser tests):
 *   node .claude/skills/naqsha-performance/scripts/measure.mjs [url] [--runs 3] [--dist dist]
 *
 * Profiles: "desktop" (1280×800, no throttling) and "budget-phone" (Pixel 7 screen, 4× slower
 * CPU, about 9 Mbit/s with 150 ms latency). Headless Chrome draws 3D in software, so frame
 * rates are only comparable with other runs on the same computer, never as real-device numbers.
 */
import { createRequire } from 'node:module';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const require = createRequire(join(process.cwd(), 'package.json'));
const { chromium, devices } = require('@playwright/test');

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const url = args.find((a) => /^https?:/.test(a)) ?? 'http://localhost:4175/';
const runs = Number(option('--runs', 3));
const dist = option('--dist', 'dist');

const median = (values) => { const s = values.filter((v) => v != null).sort((a, b) => a - b); return s.length ? Math.round(s[Math.floor(s.length / 2)] * 10) / 10 : null; };

function bundle() {
  if (!existsSync(dist)) return { note: `no ${dist} folder; run npm run build first` };
  const files = [];
  const walk = (dir) => readdirSync(dir).forEach((f) => { const p = join(dir, f); statSync(p).isDirectory() ? walk(p) : files.push(p); });
  walk(dist);
  const kb = (n) => Math.round(n / 102.4) / 10;
  const list = files.map((p) => { const raw = readFileSync(p); return { file: p.replace(/\\/g, '/').replace(`${dist}/`, ''), kb: kb(raw.length), gzipKb: kb(gzipSync(raw).length) }; });
  const js = list.filter((f) => f.file.endsWith('.js'));
  const three = js.filter((f) => /three/i.test(f.file));
  return {
    files: list.sort((a, b) => b.kb - a.kb),
    totalGzipKb: Math.round(list.reduce((s, f) => s + f.gzipKb, 0) * 10) / 10,
    appJsGzipKb: Math.round(js.filter((f) => !three.includes(f) && !/Controls|VRButton/.test(f.file)).reduce((s, f) => s + f.gzipKb, 0) * 10) / 10,
    threeJsGzipKb: Math.round(three.reduce((s, f) => s + f.gzipKb, 0) * 10) / 10
  };
}

async function once(browser, profile) {
  const context = await browser.newContext(profile.context);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const cdp = await context.newCDPSession(page);
  if (profile.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu });
  if (profile.network) { await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', profile.network); }
  await page.addInitScript(() => {
    window.__long = [];
    try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(e.duration))).observe({ type: 'longtask', buffered: true }); } catch { /* not supported */ }
  });

  const start = Date.now();
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#roomTableBody tr').length > 0, null, { timeout: 60_000 });
  const planVisibleMs = Date.now() - start;
  const nav = await page.evaluate(() => {
    const n = performance.getEntriesByType('navigation')[0];
    const bytes = performance.getEntriesByType('resource').reduce((s, r) => s + (r.transferSize || 0), n?.transferSize || 0);
    return { domContentLoadedMs: Math.round(n?.domContentLoadedEventEnd ?? 0), loadMs: Math.round(n?.loadEventEnd ?? 0), transferKb: Math.round(bytes / 102.4) / 10 };
  });

  const t3 = Date.now();
  await page.locator('#tab3d').click();
  await page.locator('#threeContainer canvas').waitFor({ state: 'visible', timeout: 60_000 });
  await page.waitForFunction(() => document.querySelector('#threeMessage')?.hidden !== false, null, { timeout: 60_000 });
  const firstThreeDMs = Date.now() - t3; // measured before the settling pause below
  await page.waitForTimeout(300);

  const fps = await page.evaluate(() => new Promise((done) => {
    let frames = 0; const t0 = performance.now();
    const tick = () => { frames++; if (performance.now() - t0 < 3000) requestAnimationFrame(tick); else done(frames / ((performance.now() - t0) / 1000)); };
    requestAnimationFrame(tick);
  }));
  const tTheme = Date.now();
  await page.evaluate(() => { const s = document.querySelector('#themeSelect'); s.value = 'premium'; s.dispatchEvent(new Event('change')); });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const rebuildMs = Date.now() - tTheme;

  const tail = await page.evaluate(() => ({ longTasks: window.__long.length, longTaskMs: Math.round(window.__long.reduce((a, b) => a + b, 0)), heapMb: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null }));
  await context.close();
  return { planVisibleMs, ...nav, firstThreeDMs, fps: Math.round(fps * 10) / 10, rebuildMs, ...tail, errors };
}

const profiles = [
  { name: 'desktop', cpu: 1, context: { viewport: { width: 1280, height: 800 } } },
  { name: 'budget-phone', cpu: 4, context: { ...devices['Pixel 7'] }, network: { offline: false, latency: 150, downloadThroughput: 9_000_000 / 8, uploadThroughput: 1_500_000 / 8 } }
];

const browser = await chromium.launch({ channel: 'chrome' });
const result = { url, runs, measuredAt: new Date().toISOString(), bundle: bundle(), profiles: {} };
try {
  for (const profile of profiles) {
    const samples = [];
    for (let i = 0; i < runs; i++) samples.push(await once(browser, profile));
    const keys = ['planVisibleMs', 'domContentLoadedMs', 'loadMs', 'transferKb', 'firstThreeDMs', 'fps', 'rebuildMs', 'longTasks', 'longTaskMs', 'heapMb'];
    result.profiles[profile.name] = { median: Object.fromEntries(keys.map((k) => [k, median(samples.map((s) => s[k]))])), samples: samples.map((s) => ({ planVisibleMs: s.planVisibleMs, firstThreeDMs: s.firstThreeDMs, fps: s.fps })), errors: [...new Set(samples.flatMap((s) => s.errors))] };
  }
} finally {
  await browser.close();
}
console.log(JSON.stringify(result, null, 2));
