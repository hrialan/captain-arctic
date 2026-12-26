// Draws the app icons: docs/icon.svg and its PNG versions. Needs Playwright: node scripts/icons.mjs
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const docs = new URL('../docs/', import.meta.url);
const WINGS = [9.2, 19.9, 30.6, 41.3, 52];
const wing = (x) => `M${x} -11V-49H${x + 3.6}Q${x + 7} -44 ${x + 7.2} -37V-11z`;
const tip = (x) => `M${x + 3.2} -49H${x + 3.6}Q${x + 7} -44 ${x + 7.2} -37H${x + 4.6}Q${x + 4.4} -44 ${x + 1.8} -49z`;

/** scale: size of the ship. Android crops "maskable" icons, so theirs is smaller. */
const draw = (scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="sky" x2="0" y2="1"><stop stop-color="#2f7fae"/><stop offset=".55" stop-color="#a9d6dc"/><stop offset=".76" stop-color="#ffe3b0"/></linearGradient>
    <linearGradient id="sea" x2="0" y2="1"><stop stop-color="#2d7f99"/><stop offset="1" stop-color="#0f3a52"/></linearGradient>
    <linearGradient id="hull" x2="0" y2="1"><stop offset=".45" stop-color="#18213f"/><stop offset="1" stop-color="#2f5fe0"/></linearGradient>
  </defs>
  <path d="M0 0H512V512H0z" fill="url(#sky)"/>
  <circle cx="256" cy="${392 - 26 * scale}" r="${23 * scale}" fill="#fff4cf"/>
  <g transform="translate(${256 - 35 * scale} 384) scale(${scale})">
    <path d="${WINGS.map(wing).join('')}" fill="#232c40"/>
    <path d="${WINGS.map(tip).join('')}" fill="#3f74ff"/>
    <path d="M0 -8.5L4 4H65L70.5 -11L62.5 -9.4L60 -13H8.4L7.4 -8.5z" fill="url(#hull)"/>
    <path d="M31.6 -11.6h8.4q1.4 0 1.4 1.6v.6q0 2.2 -2.2 2.2h-6.8q-2.2 0 -2.2 -2.2v-.6q0 -1.6 1.4 -1.6z" fill="#ff6233"/>
  </g>
  <path d="M0 392q32 -16 64 0t64 0t64 0t64 0t64 0t64 0t64 0t64 0V512H0z" fill="url(#sea)"/>
  <path d="M0 436q42 -15 85 0t85 0t85 0t86 0t86 0t85 0" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="7"/>
</svg>
`;

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();
async function png(svg, size, name) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:100vw}</style>${svg}`);
  writeFileSync(new URL(name, docs), await page.screenshot());
  await page.close();
}
const full = draw(5.9), maskable = draw(4.7);
writeFileSync(new URL('icon.svg', docs), full);
await Promise.all([
  png(full, 192, 'icon-192.png'), png(full, 512, 'icon-512.png'), png(maskable, 512, 'icon-maskable-512.png'),
  png(full, 180, 'apple-touch-icon.png'),
]);
await browser.close();
