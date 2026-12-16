// The app must look like the ORIGINAL hackathon version. The saved pictures were taken from
// the original app (Git commit 7f080dd), not from the new code. Windows only; see tests/README.md.
import { test as base, expect } from '@playwright/test';

base.skip(process.platform !== 'win32', 'The saved pictures were taken on Windows.');

base('looks like the original app', async ({ page }) => {
  const picture = async (name: string) => { await page.mouse.move(1, 1); await page.waitForTimeout(1500); await expect.soft(page).toHaveScreenshot(`${name}.png`); };
  await page.goto('/');
  await picture('plan');
  await page.locator('#roomTableBody tr').nth(4).click();
  await picture('plan-room-selected');
  await page.locator('#closeRoomInfoBtn').click();
  await page.locator('#tab3d').click();
  await page.waitForTimeout(2000);
  await picture('3d-dollhouse');
  await page.locator('[data-wall=full]').click();
  await picture('3d-full-walls');
  await page.locator('[data-wall=low]').click();
  await page.locator('#viewOptions summary').click();
  await page.locator('#themeSelect').selectOption('premium');
  await picture('3d-premium-theme');
});
