import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(16000);
console.log(await page.locator('nav ol').innerText());
await page.screenshot({ path: 'tmp/rail.png', clip: { x: 0, y: 44, width: 232, height: 520 } });
await browser.close();
