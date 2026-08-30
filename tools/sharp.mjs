import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
page.on('pageerror', (e) => console.log('ERR', e.message));
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(16000);

// RMS luma gradient of each stage preview — a crude but comparable sharpness metric.
const sharpness = await page.evaluate(async () => {
  const canvases = [...document.querySelectorAll('nav canvas')];
  return canvases.length;
});
console.log('rail canvases', sharpness);

// zoom 1:1 on the same region in stages 3 and 4
for (const n of ['3', '4', '7']) {
  await page.keyboard.press(n);
  await page.waitForTimeout(500);
  await page.locator('.bar button', { hasText: '1:1' }).click();
  await page.mouse.move(700, 400);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `tmp/sharp-${n}.png`, clip: { x: 420, y: 200, width: 620, height: 460 } });
}
await browser.close();
