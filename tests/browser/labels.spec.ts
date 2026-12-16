import { expect, openWithKey, requestEdit, samplePlan, simulateGemini, test } from './app';

test('the PNG calls an edited design "AI-edited", not "AI-generated" (B17)', async ({ page }) => {
  await page.addInitScript(() => {
    const drawn: string[] = (window as any).drawn = [];
    const original = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text: string, ...rest: any) { drawn.push(text); (original as any).call(this, text, ...rest); };
  });
  const plan = samplePlan();
  plan.rooms[2].name = 'Family Room';
  await simulateGemini(page, plan);
  await openWithKey(page);
  await requestEdit(page, 'Rename the lounge');
  await page.locator('#reviewApplyBtn').click();
  await page.locator('#downloadMenu summary').click();
  await Promise.all([page.waitForEvent('download'), page.locator('#downloadPngBtn').click()]);
  const source = await page.evaluate(() => (window as any).drawn.filter((t: string) => t.includes('Plot 25')).pop());
  expect(source).toContain('AI-edited (gemini-flash-latest)');
});

test('VR is labelled as not properly supported, even with a headset (B11)', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => true, addEventListener() {} } }); });
  await page.goto('/');
  await page.locator('#tab3d').click();
  await page.locator('#viewOptions summary').click();
  await expect(page.locator('#vrNote')).toContainText('Not properly supported yet');
});
