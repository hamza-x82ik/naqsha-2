import { readFileSync } from 'node:fs';
import { expect, open3D, samplePlan, test } from './app';

test('2D plan: click and keyboard selection, furniture toggle', async ({ page }) => {
  await page.goto('/');
  const rooms = samplePlan().rooms;
  await page.locator('#planCanvas').focus(); // B16: reachable without a mouse
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#roomInfoName')).toHaveText(`1. ${rooms[0].name}`);
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#roomInfoName')).toHaveText(`2. ${rooms[1].name}`);
  await page.keyboard.press('Escape');
  await expect(page.locator('#roomInfo')).toBeHidden();
  await page.locator('#planCanvas').click();
  await expect(page.locator('#roomInfo')).toBeVisible();
  await page.locator('#furnitureBtn').click();
  await expect(page.locator('#furnitureBtn')).toHaveAttribute('aria-pressed', 'false');
});

test('3D: wall modes, themes and quality work without errors', async ({ page }) => {
  await page.goto('/');
  await open3D(page);
  for (const mode of ['full', 'floor', 'low']) {
    await page.locator(`[data-wall=${mode}]`).click();
    await expect(page.locator(`[data-wall=${mode}]`)).toHaveAttribute('aria-pressed', 'true');
  }
  await page.locator('#viewOptions summary').click();
  for (const theme of ['premium', 'minimal', 'modern']) await page.locator('#themeSelect').selectOption(theme);
  for (const quality of ['high', 'performance', 'standard']) await page.locator('#qualitySelect').selectOption(quality);
});

test('restarting the tour keeps the wall mode and one timer (B5)', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  await page.clock.runFor(1500);
  await open3D(page);
  await page.locator('[data-wall=full]').click();
  await page.locator('#tourBtn').click();
  await page.locator('#tourPlayBtn').click();
  await page.locator('#tourBtn').click(); // again, during auto-play
  await expect(page.locator('#tourPlayBtn')).toHaveText('Auto-play');
  await page.clock.runFor(10_000);
  await expect(page.locator('#tourStep')).toHaveText(/^1 \//); // the old timer is gone
  await page.locator('#tourNextBtn').click();
  await expect(page.locator('#tourStep')).toHaveText(/^2 \//);
  await page.locator('#tourEndBtn').click();
  await expect(page.locator('[data-wall=full]')).toHaveAttribute('aria-pressed', 'true');
});

test('explains a lost graphics context and recovers (B14)', async ({ page }) => {
  await page.goto('/');
  await open3D(page);
  await page.evaluate(() => {
    const gl = document.querySelector<HTMLCanvasElement>('#threeContainer canvas')!.getContext('webgl2')!;
    (window as any).lost = gl.getExtension('WEBGL_lose_context');
    (window as any).lost.loseContext();
  });
  await expect(page.locator('#threeMessage')).toContainText('The graphics card stopped the 3D view');
  await page.evaluate(() => (window as any).lost.restoreContext());
  await expect(page.locator('#threeMessage')).toBeHidden();
});

test('settings window keeps keyboard focus inside and closes with Escape (B16)', async ({ page }) => {
  await page.goto('/');
  await page.locator('#settingsBtn').click();
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement === document.body || Boolean(document.activeElement!.closest('#settingsModal')))).toBe(true);
  }
  await page.locator('#apiKeyInput').fill('half-typed');
  await page.keyboard.press('Escape');
  await expect(page.locator('#settingsModal')).toBeHidden();
  await expect(page.locator('#apiKeyInput')).toHaveValue('');
  await expect(page.locator('#settingsBtn')).toBeFocused();
});

test('exports the plan as PNG and JSON', async ({ page }) => {
  await page.goto('/');
  await page.locator('#downloadMenu summary').click();
  const [png] = await Promise.all([page.waitForEvent('download'), page.locator('#downloadPngBtn').click()]);
  expect(readFileSync(await png.path()).subarray(1, 4).toString()).toBe('PNG');
  await page.locator('#downloadMenu summary').click();
  const [json] = await Promise.all([page.waitForEvent('download'), page.locator('#downloadJsonBtn').click()]);
  const data = JSON.parse(readFileSync(await json.path(), 'utf8'));
  expect(data.layout.rooms).toHaveLength(samplePlan().rooms.length);
  expect(data.metadata.source).toBe('sample (not AI-generated)');
});
