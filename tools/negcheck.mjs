import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
page.on('pageerror', (e) => console.log('ERR', e.message));
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(16000);

await page.keyboard.press('4');
await page.waitForTimeout(400);
await page.getByRole('button', { name: 'Inspect (inverted)' }).click();
await page.waitForTimeout(3000);
await page.locator('.bar button', { hasText: '1:1' }).click();
await page.waitForTimeout(400);
await page.screenshot({ path: 'tmp/neg-inverted.png', clip: { x: 420, y: 200, width: 620, height: 460 } });
await page.screenshot({ path: 'tmp/neg-panel.png' });
await browser.close();
