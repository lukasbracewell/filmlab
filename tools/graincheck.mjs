import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
page.on('pageerror', (e) => console.log('ERR', e.message));
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(16000);

const setSlider = async (label, value) => {
  const input = page.locator('label', { hasText: label }).first().locator('input[type=range]');
  await input.evaluate((el, v) => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); }, value);
};

// small format -> few micrometres per pixel, so grain becomes resolvable
await page.keyboard.press('2');
await setSlider('Film format', 12);
await page.waitForTimeout(3000);
await page.keyboard.press('7');
await page.locator('.bar button', { hasText: '1:1' }).click();
await page.waitForTimeout(600);
await page.screenshot({ path: 'tmp/grain-default.png', clip: { x: 500, y: 250, width: 460, height: 340 } });

await page.keyboard.press('4');
await setSlider('Particle area', 2.0);
await page.waitForTimeout(3500);
await page.keyboard.press('7');
await page.waitForTimeout(600);
await page.screenshot({ path: 'tmp/grain-coarse.png', clip: { x: 500, y: 250, width: 460, height: 340 } });
await page.keyboard.press('4');
await page.waitForTimeout(300);
await page.screenshot({ path: 'tmp/grain-panel.png', clip: { x: 1264, y: 44, width: 336, height: 906 } });
await browser.close();
