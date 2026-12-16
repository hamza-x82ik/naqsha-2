import { expect, open3D, roomRows, samplePlan, test } from './app';

test('shows the labelled sample in 2D and 3D', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/Naqsha/);
  await expect(page.locator('#sourceBadge')).toContainText(/sample/i);
  await expect(roomRows(page)).toHaveCount(samplePlan().rooms.length);
  await expect(page.locator('.app-footer')).toContainText('AI concept only — not an architect-approved or structural design.');
  await open3D(page);
  await expect(page.locator('#threeMessage')).toBeHidden();
});
