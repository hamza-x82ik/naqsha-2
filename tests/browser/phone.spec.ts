// Android Chrome, emulated. Real phones still need a manual check.
import { expect, open3D, roomRows, samplePlan, simulateGemini, openWithKey, requestEdit, test } from './app';

const fitsWidth = () => document.documentElement.scrollWidth <= window.innerWidth;

test('works on a phone: no sideways scrolling, 2D, 3D and tour', async ({ page }) => {
  await page.goto('/');
  await expect(roomRows(page)).toHaveCount(samplePlan().rooms.length);
  expect(await page.evaluate(fitsWidth)).toBe(true);
  await open3D(page);
  expect(await page.evaluate(fitsWidth)).toBe(true);
  await expect(page.locator('#tabWalk')).toBeDisabled(); // needs a mouse
  await page.locator('#tourBtn').tap();
  await expect(page.locator('#tourBar')).toBeVisible();
});

test('the edit review fits a phone and both buttons can be reached', async ({ page }) => {
  const plan = samplePlan();
  plan.rooms.forEach((r, i) => { r.name = `New room ${i}`; r.width_ft -= 1; });
  await simulateGemini(page, plan);
  await openWithKey(page);
  await requestEdit(page, 'Change everything');
  await expect(page.locator('#reviewApplyBtn')).toBeInViewport();
  await expect(page.locator('#reviewKeepBtn')).toBeInViewport();
  expect(await page.evaluate(fitsWidth)).toBe(true);
  await page.locator('#reviewKeepBtn').tap();
  await expect(page.locator('#reviewDialog')).toBeHidden();
});
