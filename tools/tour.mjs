import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(16000);
const shots = [[1,'input'],[2,'camera'],[3,'filmExposure'],[4,'filmDevelop'],[5,'printExposure'],[6,'printDevelop'],[7,'scan']];
for (const [n, name] of shots) {
  await page.keyboard.press(String(n));
  await page.waitForTimeout(700);
  await page.screenshot({ path: `tmp/s${n}-${name}.png` });
}
console.log(await page.locator('.stats').innerText().catch(() => ''));
console.log(errors.join('\n') || '(no page errors)');
await browser.close();
