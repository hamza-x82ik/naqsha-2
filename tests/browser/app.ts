// Shared helpers. Gemini is ALWAYS simulated here: requests are answered inside the browser
// and a dummy key is used. A real AI generation must be checked by hand.
import { readFileSync } from 'node:fs';
import { expect, test as base } from '@playwright/test';
import type { Page } from '@playwright/test';

export const DUMMY_KEY = 'TEST-KEY-not-real-0000000000';
const GEMINI = 'https://generativelanguage.googleapis.com/**';

// Fails any test in which the page reports an error or contacts an unexpected address.
export const test = base.extend<{ watch: void }>({
  watch: [async ({ page, baseURL }, use) => {
    const problems: string[] = [];
    page.on('pageerror', (err) => problems.push(`page error: ${err.message}`));
    page.on('console', (msg) => { if (msg.type() === 'error' && !/Failed to load resource/.test(msg.text())) problems.push(`console: ${msg.text()}`); });
    page.on('request', (req) => {
      if (!/^(blob|data):/.test(req.url()) && !req.url().startsWith(baseURL!) && !req.url().startsWith('https://generativelanguage.googleapis.com/')) problems.push(`unexpected request: ${req.url()}`);
    });
    await page.route(GEMINI, (route) => route.abort()); // nothing reaches Google unless a test simulates it
    await use();
    expect(problems).toEqual([]);
  }, { auto: true }]
});
export { expect };

const reference = JSON.parse(readFileSync('tests/reference/original-output.json', 'utf8'));
export type Plan = { plot: { width_ft: number; length_ft: number }; rooms: any[]; notes: string };
export const samplePlan = (): Plan => structuredClone(reference.cases.sample.input);

export interface GeminiCall { url: string; headers: Record<string, string>; body: string }

/** Answers each generateContent request with the next reply: a layout, or an HTTP error. */
export async function simulateGemini(page: Page, ...replies: (Plan | { status: number; message: string })[]): Promise<GeminiCall[]> {
  const calls: GeminiCall[] = [];
  await page.unroute(GEMINI);
  await page.route(GEMINI, async (route) => {
    const req = route.request();
    calls.push({ url: req.url(), headers: req.headers(), body: req.postData() ?? '' });
    const reply = replies.shift();
    if (!reply) { await route.abort(); return; }
    if ('status' in reply) await route.fulfill({ status: reply.status, json: { error: { message: reply.message } } });
    else await route.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }] } });
  });
  return calls;
}

export async function openWithKey(page: Page): Promise<void> {
  await page.goto('/');
  await page.locator('#settingsBtn').click();
  await page.locator('#apiKeyInput').fill(DUMMY_KEY);
  await page.locator('#saveKeyBtn').click();
  await page.locator('#closeSettingsBtn').click();
}

export async function requestEdit(page: Page, text: string): Promise<void> {
  const input = page.locator('#editInput');
  if (!await input.isVisible()) await page.locator('details:has(#editInput) > summary').click();
  await input.fill(text);
  await page.locator('#editBtn').click();
}

export async function open3D(page: Page): Promise<void> {
  await page.locator('#tab3d').click();
  await expect(page.locator('#threeContainer canvas')).toBeVisible();
}

export const roomRows = (page: Page) => page.locator('#roomTableBody tr');
