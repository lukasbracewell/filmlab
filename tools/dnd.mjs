import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
page.on('pageerror', (e) => console.log('ERR', e.message));
await page.goto('http://localhost:5173/', { waitUntil: 'networkidle' });
await page.waitForTimeout(16000);

// synthesize a real file drop
const bytes = Array.from(readFileSync('public/samples/coffee.jpg'));
await page.evaluate(async (data) => {
  const file = new File([new Uint8Array(data)], 'coffee.jpg', { type: 'image/jpeg' });
  const dt = new DataTransfer();
  dt.items.add(file);
  const app = document.querySelector('.app');
  app.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true }));
}, bytes);
await page.waitForTimeout(300);
await page.screenshot({ path: 'tmp/dnd-overlay.png' });
await page.evaluate(async (data) => {
  const file = new File([new Uint8Array(data)], 'coffee.jpg', { type: 'image/jpeg' });
  const dt = new DataTransfer();
  dt.items.add(file);
  document.querySelector('.app').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
}, bytes);
await page.waitForTimeout(4000);
await page.screenshot({ path: 'tmp/dnd-loaded.png' });
console.log(await page.locator('.stats').innerText());
await browser.close();
