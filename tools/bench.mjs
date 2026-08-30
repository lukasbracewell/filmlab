import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
page.on('pageerror', (e) => console.log('ERR', e.message));
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(11000);
// Switch to the high-resolution lab chart via the input stage panel.
await page.keyboard.press('1');
await page.getByRole('button', { name: 'Lab chart' }).click();
await page.waitForTimeout(9000);
const stats = await page.locator('.stats').innerText();
console.log(stats.replace(/\n/g, ' | '));
await page.keyboard.press('7');
await page.waitForTimeout(1200);
await page.screenshot({ path: 'tmp/labchart-print.png', clip: { x: 232, y: 44, width: 1032, height: 830 } });
// zoom in to inspect grain
await page.mouse.move(700, 400);
for (let i = 0; i < 14; i++) await page.mouse.wheel(0, -120);
await page.waitForTimeout(600);
await page.screenshot({ path: 'tmp/labchart-zoom.png', clip: { x: 232, y: 44, width: 1032, height: 830 } });
console.log(await page.locator('.pct').innerText());
await browser.close();
