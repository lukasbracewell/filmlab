import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(16000);

// compare mode on the final stage
await page.keyboard.press('7');
await page.keyboard.press('c');
await page.waitForTimeout(400);
await page.screenshot({ path: 'tmp/i-compare.png', clip: { x: 232, y: 44, width: 1032, height: 830 } });
await page.keyboard.press('c');

// turn DIR couplers off and compare the print
await page.keyboard.press('4');
await page.getByRole('switch', { name: 'Active' }).first().click();
await page.waitForTimeout(2500);
await page.keyboard.press('7');
await page.waitForTimeout(400);
await page.screenshot({ path: 'tmp/i-nocouplers.png', clip: { x: 232, y: 44, width: 1032, height: 830 } });

// drag a slider (magenta filter shift) to check live update
await page.keyboard.press('5');
await page.waitForTimeout(300);
const slider = page.locator('label', { hasText: 'Magenta shift' }).locator('input[type=range]');
await slider.evaluate((el) => { el.value = '25'; el.dispatchEvent(new Event('input', { bubbles: true })); });
await page.waitForTimeout(2500);
await page.keyboard.press('7');
await page.waitForTimeout(400);
await page.screenshot({ path: 'tmp/i-magenta.png', clip: { x: 232, y: 44, width: 1032, height: 830 } });

console.log(errors.join('\n') || '(no page errors)');
await browser.close();
