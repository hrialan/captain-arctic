// Draws the app icons from the ship of docs/js/ship.js: docs/icon.svg and its PNG versions.
// Needs Playwright: node scripts/icons.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const docs = new URL('../docs/', import.meta.url);
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();

// The drawing of the site, with its colours written in the file.
const page = await browser.newPage();
await page.route('http://icons.local/**', (r) => {
  const path = new URL(r.request().url()).pathname.slice(1);
  return path ? r.fulfill({ contentType: 'text/javascript', body: readFileSync(new URL(path, docs)) }) : r.fulfill({ contentType: 'text/html', body: '' });
});
await page.goto('http://icons.local/');
const ship = await page.evaluate(async () => {
  const { drawShip } = await import('/js/ship.js');
  const g = drawShip('ship');
  g.querySelectorAll('text, .rail').forEach((e) => e.remove()); // unreadable at this size
  return new XMLSerializer().serializeToString(g).replace(' xmlns="http://www.w3.org/2000/svg"', '');
});
const STYLE = `.panel-a{stop-color:#252d3b}.panel-b{stop-color:#46536a}.tip-a,.hull-a{stop-color:#18213f}.tip-b,.hull-b{stop-color:#2f63f0}
.wing-grid{stroke:#18213f;stroke-width:.14;fill:none;opacity:.7}.wing-edge{stroke:#6d80b8;stroke-width:.3}.wing-shine{stroke:#cfe0ff;stroke-width:.4;fill:none}
.navy,.house{fill:#18213f}.edge{stroke:#6477b0;stroke-width:.24;fill:none}.recess{fill:#0a0f20}.orange{fill:#ff5a2a}.orange-dim{fill:#b9492b}
.boat-line{stroke:#a93312;stroke-width:.16;fill:none}.davit{stroke:#e9eef0;stroke-width:.5}.zodiac{fill:#b9c3ca}.crane{stroke:#ff5a2a;stroke-width:.34;fill:none}
.window{fill:#e4f2f8}.mullion{stroke:#18213f;stroke-width:.16}.aerial{stroke:#18213f;stroke-width:.32;fill:none}`;

/** scale: size of the ship. Android crops "maskable" icons, so theirs is smaller. */
const draw = (scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<style>${STYLE}</style>
<defs>
<linearGradient id="sky" x2="0" y2="1"><stop stop-color="#5fa9cc"/><stop offset=".45" stop-color="#b9dde6"/><stop offset=".78" stop-color="#fdf0d2"/></linearGradient>
<radialGradient id="sun"><stop stop-color="#fffdf2"/><stop offset=".2" stop-color="#fff3c9" stop-opacity=".95"/><stop offset="1" stop-color="#ffe9b0" stop-opacity="0"/></radialGradient>
<linearGradient id="snow" x2="0" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#a9cddd"/></linearGradient>
<linearGradient id="sea" gradientUnits="userSpaceOnUse" x1="0" y1="392" x2="0" y2="512"><stop stop-color="#2f7f9b"/><stop offset="1" stop-color="#0d3048"/></linearGradient>
</defs>
<path d="M0 0H512V512H0z" fill="url(#sky)"/>
<circle cx="292" cy="236" r="190" fill="url(#sun)"/>
<path d="M0 408V318L34 290L58 306L104 262L142 300L168 288L214 336L250 350L290 344L336 318L372 326L420 276L452 300L476 284L512 312V408z" fill="url(#snow)" opacity=".9"/>
<path d="M34 290L58 306L46 344L70 372L30 352zM104 262L142 300L122 330L140 372L98 330zM420 276L452 300L432 328L448 372L408 332z" fill="#7fb0c6" opacity=".45"/>
<path d="M0 392H512V512H0z" fill="url(#sea)"/>
<path d="M236 412h112M262 428h96M246 446h70M286 462h58" stroke="#fff0c4" stroke-width="5" stroke-linecap="round" opacity=".55"/>
<g transform="translate(${256 - 35 * scale} 398) scale(${scale})">${ship}</g>
<path d="M0 404q32 -9 64 0t64 0t64 0t64 0t64 0t64 0t64 0t64 0v22H0z" fill="url(#sea)"/>
<path d="M0 404q32 -9 64 0t64 0t64 0t64 0t64 0t64 0t64 0t64 0" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="3"/>
</svg>
`;

async function png(svg, size, name) {
  const p = await browser.newPage({ viewport: { width: size, height: size } });
  await p.setContent(`<style>body{margin:0}body>svg{display:block;width:100vw}</style>${svg}`);
  writeFileSync(new URL(name, docs), await p.screenshot());
  await p.close();
}
const full = draw(6.3), maskable = draw(4.9);
writeFileSync(new URL('icon.svg', docs), full);
await Promise.all([
  png(full, 192, 'icon-192.png'), png(full, 512, 'icon-512.png'), png(maskable, 512, 'icon-maskable-512.png'),
  png(full, 180, 'apple-touch-icon.png'),
]);
await browser.close();
