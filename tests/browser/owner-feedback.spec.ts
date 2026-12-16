// Replays the product owner's manual test of 17 December 2026 with SIMULATED Gemini replies.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { DUMMY_KEY, expect, open3D, openWithKey, requestEdit, samplePlan, simulateGemini, test } from './app';
import type { Plan } from './app';

async function exportedLayout(page: Page): Promise<unknown> {
  await page.locator('#downloadMenu summary').click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#downloadJsonBtn').click()]);
  return JSON.parse(readFileSync(await file.path(), 'utf8')).layout;
}

test('a porch too shallow for a car stays empty, says why, and can be walked through', async ({ page }) => {
  await page.addInitScript(() => { // automated browsers cannot lock the pointer; see walk.spec.ts
    let locked: Element | null = null;
    Object.defineProperty(Document.prototype, 'pointerLockElement', { get: () => locked });
    Element.prototype.requestPointerLock = async function () { locked = this; document.dispatchEvent(new Event('pointerlockchange')); };
  });
  const plan: Plan = { plot: { width_ft: 25, length_ft: 45 }, notes: '', rooms: [
    { name: 'Car Porch', type: 'carporch', x_ft: 0, y_ft: 0, width_ft: 15, length_ft: 10, door: { wall: 'N', offset_ft: 3 } },
    { name: 'Store', type: 'store', x_ft: 15, y_ft: 0, width_ft: 10, length_ft: 10, door: { wall: 'S', offset_ft: 3 } },
    { name: 'TV Lounge', type: 'lounge', x_ft: 0, y_ft: 10, width_ft: 25, length_ft: 35, door: { wall: 'N', offset_ft: 6 } }
  ] };
  await simulateGemini(page, plan);
  await openWithKey(page);
  await expect(page.locator('#furnitureNotice')).toBeHidden(); // the sample has its car
  await page.locator('#requirements').fill('A lounge, a store and a car porch');
  await page.locator('#generateBtn').click();
  const notice = page.locator('#furnitureNotice');
  await expect(notice).toContainText('No car is shown in “Car Porch”');
  await page.locator('#furnitureBtn').click();
  await expect(notice).toBeHidden();
  await page.locator('#furnitureBtn').click();
  await expect(notice).toBeVisible();

  await open3D(page);
  await page.locator('#tabWalk').click();
  await page.locator('#walkStartBtn').click();
  await page.keyboard.down('w');
  await expect(page.locator('#walkRoom')).toContainText('TV Lounge');
  await page.keyboard.up('w');
});

test('unrequested changes are listed, and revert restores the exact layout', async ({ page }) => {
  const plan = samplePlan();
  const find = (type: string) => plan.rooms.find((r) => r.type === type);
  const lounge = find('lounge'), kitchen = find('kitchen'), bedroom = find('bedroom');
  lounge.length_ft -= 1;                    // requested
  kitchen.name = 'Open Kitchen';            // not requested
  bedroom.door = { wall: 'N', offset_ft: 1 }; // not requested
  await simulateGemini(page, plan);
  await openWithKey(page);
  const before = await exportedLayout(page);
  await requestEdit(page, 'Make the TV lounge slightly smaller');
  const changes = page.locator('.review-changed');
  await expect(changes).toContainText('Size:');
  await expect(changes).toContainText('Renamed from “Kitchen”');
  await expect(changes).toContainText('Door:');
  await page.locator('#reviewApplyBtn').click();
  expect(await exportedLayout(page)).not.toEqual(before);
  await page.locator('#undoBtn').click();
  expect(await exportedLayout(page)).toEqual(before);
  await expect(page.locator('#undoBtn')).toBeDisabled();
});

const busy = (count: number) => Array.from({ length: count }, () => ({ status: 503, message: 'The model is overloaded.' }));

test('a busy Gemini is tried again, then the backup model answers', async ({ page }) => {
  await page.clock.install();
  const calls = await simulateGemini(page, ...busy(4), samplePlan());
  await openWithKey(page);
  await page.locator('#requirements').fill('3 bedrooms');
  await page.locator('#generateBtn').click();
  await expect(page.locator('#genTimer')).toContainText('Gemini had a temporary problem (HTTP 503). Trying again, 2 of 4');
  for (const wait of [3000, 5000, 9000]) { const seen = calls.length; await page.clock.runFor(wait); await expect.poll(() => calls.length).toBeGreaterThan(seen); }
  await expect(page.locator('#sourceBadge')).toContainText('AI-generated layout · gemini-3.5-flash-lite');
  expect(calls).toHaveLength(5);
});

test('a busy Gemini keeps the edited design and its revert, and shows usable details', async ({ page }) => {
  const plan = samplePlan();
  plan.rooms[2].name = 'Family Room';
  await page.clock.install();
  const calls = await simulateGemini(page, plan, ...busy(8));
  await openWithKey(page);
  const original = await exportedLayout(page);
  await requestEdit(page, 'Rename the lounge');
  await page.locator('#reviewApplyBtn').click();
  const edited = await exportedLayout(page);

  await requestEdit(page, 'Replace the car with a motorcycle');
  const message = page.locator('#editMessage');
  await expect(async () => {
    await page.clock.runFor(9000);
    await expect(message).toContainText('(HTTP 503). Please try again in a few minutes. Naqsha tried 8 times.', { timeout: 200 });
  }).toPass({ timeout: 20_000 });
  await expect(message).toContainText('See “Technical details” in the Generate card');
  expect(calls).toHaveLength(9); // the edit, then four tries with each of two models
  await page.locator('#diagBox summary').click();
  const details = page.locator('#diagText');
  await expect(details).toContainText('Action: edit');
  await expect(details).toContainText('gemini-flash-latest · HTTP 503');
  await expect(details).toContainText(/Time: 20\d\d-/);
  await expect(details).not.toContainText(DUMMY_KEY);
  expect(await exportedLayout(page)).toEqual(edited);
  await page.locator('#undoBtn').click();
  expect(await exportedLayout(page)).toEqual(original);
});
