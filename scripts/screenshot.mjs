// Captures the page on a computer and a phone, and reports its errors. Needs Playwright.
// Usage: node scripts/screenshot.mjs <folder> [url]
import { createRequire } from 'node:module';
import { join } from 'node:path';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const [folder = '.', url = 'http://localhost:8000/'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const views = { computer: { viewport: { width: 1440, height: 900 }, locale: 'fr-FR' }, phone: { ...devices['iPhone 13'], locale: 'en-GB' } };
await Promise.all(Object.entries(views).map(async ([name, options]) => {
  const page = await (await browser.newContext(options)).newPage();
  page.on('pageerror', (e) => { console.log(`${name}: ${e.message}`); process.exitCode = 1; });
  page.on('response', (r) => { if (r.status() >= 400) { console.log(`${name}: HTTP ${r.status()} ${r.url()}`); process.exitCode = 1; } });
  await page.goto(url);
  await page.waitForTimeout(9000); // map tiles, wind and weather
  await page.screenshot({ path: join(folder, `${name}.png`) });
  await page.screenshot({ path: join(folder, `${name}-full.png`), fullPage: true });
  console.log(`${name}: "${await page.title()}", overflow ${await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)} px`);
}));
await browser.close();
