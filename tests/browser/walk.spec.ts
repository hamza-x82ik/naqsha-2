// Automated browsers cannot lock the mouse pointer, so only that browser feature is imitated.
// Movement, collisions and room detection are the app's own code.
import type { Page } from '@playwright/test';
import { expect, open3D, openWithKey, samplePlan, simulateGemini, test } from './app';
import type { Plan } from './app';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    let locked: Element | null = null;
    const set = (el: Element | null) => { locked = el; document.dispatchEvent(new Event('pointerlockchange')); };
    Object.defineProperty(Document.prototype, 'pointerLockElement', { get: () => locked });
    Element.prototype.requestPointerLock = async function () { set(this); };
    Document.prototype.exitPointerLock = () => set(null);
  });
});

async function walkForwardInto(page: Page, roomName: string): Promise<void> {
  await page.locator('#tabWalk').click();
  await page.locator('#walkStartBtn').click();
  await expect(page.locator('#walkHud')).toBeVisible();
  await page.keyboard.down('w');
  await expect(page.locator('#walkRoom')).toContainText(roomName);
  await page.keyboard.up('w');
}

test('walks from the gate into the sample home, then leaves', async ({ page }) => {
  await page.goto('/');
  await open3D(page);
  await walkForwardInto(page, samplePlan().rooms.find((r) => r.type === 'lounge').name);
  await page.evaluate(() => document.exitPointerLock());
  await expect(page.locator('#walkHud')).toBeHidden();
  await expect(page.locator('#tab3d')).toHaveClass(/active/);
});

test('walks in through a door that opens onto the street (B3)', async ({ page }) => {
  const plan: Plan = { plot: { width_ft: 25, length_ft: 45 }, notes: '', rooms: [
    { name: 'Front Lounge', type: 'lounge', x_ft: 0, y_ft: 0, width_ft: 25, length_ft: 20, door: { wall: 'N', offset_ft: 2 } },
    { name: 'Bedroom', type: 'bedroom', x_ft: 0, y_ft: 20, width_ft: 25, length_ft: 25, door: { wall: 'N', offset_ft: 12 } }
  ] };
  await simulateGemini(page, plan);
  await openWithKey(page);
  await page.locator('#requirements').fill('One lounge and one bedroom');
  await page.locator('#generateBtn').click();
  await expect(page.locator('#sourceBadge')).toContainText('AI-generated');
  await open3D(page);
  await walkForwardInto(page, 'Front Lounge');
});
