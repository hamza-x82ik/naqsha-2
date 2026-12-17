#!/usr/bin/env node
/*
 * Template for an exploratory QA session. COPY this file to the system temp folder and edit
 * the steps there; never save session scripts in the project.
 *
 * Run:  node <temp copy> "<project root>" [url]
 * Needs a running build, e.g. `npm run build` then
 *       `node node_modules/vite/bin/vite.js preview --port 4174 --strictPort` (4173 is kept for the browser tests).
 *
 * Gemini is simulated: a dummy key is entered and each request gets the next reply from
 * `replies` (a layout object, or { status, message } for an HTTP error).
 */
import { createRequire } from 'node:module';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = process.argv[2];
const url = process.argv[3] ?? 'http://localhost:4174/';
const { chromium, devices } = createRequire(join(root, 'package.json'))('@playwright/test');
const shots = mkdtempSync(join(tmpdir(), 'naqsha-qa-'));
const sample = () => structuredClone(JSON.parse(readFileSync(join(root, 'tests/reference/original-output.json'), 'utf8')).cases.sample.input);

// ---- Edit for this session -------------------------------------------------
const device = { viewport: { width: 1280, height: 800 } }; // or devices['Pixel 7']
const replies = [sample(), { status: 503, message: 'The model is overloaded.' }];
// ----------------------------------------------------------------------------

const browser = await chromium.launch({ channel: 'chrome' });
const page = await (await browser.newContext(device)).newPage();
const log = [];
page.on('pageerror', (e) => log.push(`page error: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') log.push(`console: ${m.text()}`); });
await page.route('https://generativelanguage.googleapis.com/**', async (route) => {
  const reply = replies.shift();
  if (!reply) return route.abort();
  if ('status' in reply) return route.fulfill({ status: reply.status, json: { error: { message: reply.message } } });
  return route.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }] } });
});
const shot = async (name) => { const path = join(shots, `${name}.png`); await page.screenshot({ path }); console.log('screenshot', path); };

try {
  await page.goto(url);
  await page.locator('#settingsBtn').click();
  await page.locator('#apiKeyInput').fill('TEST-KEY-not-real-0000000000');
  await page.locator('#saveKeyBtn').click();
  await page.locator('#closeSettingsBtn').click();

  // ---- Steps: replace with the session's charter ----
  await page.locator('#requirements').fill('2 bedrooms, kitchen, lounge, car porch');
  await page.locator('#generateBtn').click();
  await page.locator('#sourceBadge').filter({ hasText: 'AI-generated' }).waitFor({ timeout: 30_000 });
  await shot('after-generate');
  console.log('message:', await page.locator('#formMessage').textContent());
  // ---------------------------------------------------
} finally {
  console.log(log.length ? log.join('\n') : 'no page or console errors');
  await browser.close();
}
