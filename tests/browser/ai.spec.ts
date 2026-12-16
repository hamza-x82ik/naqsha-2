// SIMULATED Gemini replies only. See app.ts.
import { readFileSync } from 'node:fs';
import { DUMMY_KEY, expect, openWithKey, requestEdit, roomRows, samplePlan, simulateGemini, test } from './app';

const withoutRoom = (index: number) => { const p = samplePlan(); p.rooms.splice(index, 1); return p; };
const overlapping = () => { const p = samplePlan(); p.rooms[1].width_ft += 4; p.rooms[1].x_ft = Math.max(0, p.rooms[1].x_ft - 4); return p; };

test('generates a layout and keeps the key out of everything but the header', async ({ page }) => {
  const calls = await simulateGemini(page, samplePlan());
  await openWithKey(page);
  await page.locator('#requirements').fill('3 bedrooms');
  await page.locator('#generateBtn').click();
  await expect(page.locator('#sourceBadge')).toContainText('AI-generated layout · gemini-flash-latest');
  expect(calls).toHaveLength(1);
  expect(calls[0].headers['x-goog-api-key']).toBe(DUMMY_KEY);
  expect(calls[0].url + calls[0].body).not.toContain(DUMMY_KEY);
  expect(await page.content()).not.toContain(DUMMY_KEY);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(DUMMY_KEY);
  await page.locator('#downloadMenu summary').click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#downloadJsonBtn').click()]);
  expect(readFileSync(await download.path(), 'utf8')).not.toContain(DUMMY_KEY);
});

test('explains a refused key without showing it', async ({ page }) => {
  await simulateGemini(page, { status: 400, message: `API key not valid: ${DUMMY_KEY}` });
  await openWithKey(page);
  await page.locator('#requirements').fill('3 bedrooms');
  await page.locator('#generateBtn').click();
  await expect(page.locator('#formMessage')).toContainText('rejected the API key');
  await expect(page.locator('#diagText')).toContainText('[hidden]');
  expect(await page.content()).not.toContain(DUMMY_KEY);
  await expect(page.locator('#sourceBadge')).toContainText(/sample/i);
});

test('makes one repair request when rooms overlap', async ({ page }) => {
  const calls = await simulateGemini(page, overlapping(), samplePlan());
  await openWithKey(page);
  await page.locator('#requirements').fill('3 bedrooms');
  await page.locator('#generateBtn').click();
  await expect(page.locator('#formMessage')).toContainText('The repair request fixed the overlaps.');
  expect(calls).toHaveLength(2);
});

test('an AI edit changes nothing until the user applies it (B1)', async ({ page }) => {
  const before = samplePlan();
  const removed = before.rooms[4].name;
  await simulateGemini(page, withoutRoom(4), withoutRoom(4));
  await openWithKey(page);
  const badge = await page.locator('#sourceBadge').textContent();

  await requestEdit(page, 'Make the kitchen bigger');
  const dialog = page.locator('#reviewDialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.review-removed')).toContainText(removed);
  await expect(dialog.locator('#reviewUnchanged')).toContainText(`${before.rooms.length - 1} room(s) stay exactly the same`);
  await expect(page.locator('#reviewKeepBtn')).toBeFocused();
  await expect(roomRows(page)).toHaveCount(before.rooms.length);

  await page.keyboard.press('Escape'); // closing the window means "no"
  await expect(page.locator('#editMessage')).toContainText('Changes not applied');
  await expect(roomRows(page)).toHaveCount(before.rooms.length);
  await expect(page.locator('#sourceBadge')).toHaveText(badge!);
  await expect(page.locator('#undoBtn')).toBeDisabled();

  await page.locator('#editBtn').click();
  await page.locator('#reviewApplyBtn').click();
  await expect(roomRows(page)).toHaveCount(before.rooms.length - 1);
  await expect(page.locator('#sourceBadge')).toContainText('AI-edited');
  await page.locator('#undoBtn').click();
  await expect(roomRows(page)).toHaveCount(before.rooms.length);
  await expect(page.locator('#sourceBadge')).toHaveText(badge!);
});

test('says so when an AI edit changes nothing', async ({ page }) => {
  await simulateGemini(page, samplePlan());
  await openWithKey(page);
  await requestEdit(page, 'Make the kitchen bigger');
  await expect(page.locator('#editMessage')).toContainText('did not change any room');
  await expect(page.locator('#reviewDialog')).toBeHidden();
});

test('repairs overlaps in AI edits too, then asks for review (B10)', async ({ page }) => {
  const calls = await simulateGemini(page, overlapping(), withoutRoom(4));
  await openWithKey(page);
  await requestEdit(page, 'Make the drawing room bigger');
  await expect(page.locator('#reviewDialog')).toContainText('The repair request fixed the overlaps.');
  expect(calls).toHaveLength(2);
});

test('room names from the AI are shown as text, never run as code', async ({ page }) => {
  const plan = samplePlan();
  plan.rooms[2].name = '<img src=x onerror=alert(1)>';
  await simulateGemini(page, plan);
  await openWithKey(page);
  await requestEdit(page, 'Rename a room');
  await expect(page.locator('.review-changed')).toContainText('<img src=x onerror=alert(1)>');
  await expect(page.locator('#reviewDialog img')).toHaveCount(0);
  await page.locator('#reviewApplyBtn').click();
  await expect(page.locator('#roomTableBody')).toContainText('<img src=x');
  await expect(page.locator('#roomTableBody img')).toHaveCount(0);
});

test('a cancelled request leaves the design alone', async ({ page }) => {
  await openWithKey(page);
  await page.unroute('https://generativelanguage.googleapis.com/**');
  await page.route('https://generativelanguage.googleapis.com/**', () => { /* never answers */ });
  await page.locator('#requirements').fill('3 bedrooms');
  await page.locator('#generateBtn').click();
  await page.locator('#cancelBtn').click();
  await expect(page.locator('#formMessage')).toContainText('Generation cancelled');
  await expect(roomRows(page)).toHaveCount(samplePlan().rooms.length);
  await expect(page.locator('#generateBtn')).toBeEnabled();
});
