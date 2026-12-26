// The ship in the light, sea and sky it is probably living right now.
import { svgEl } from './dom.js';
import { drawShip } from './ship.js';

const W = 480, H = 320, SEA = 252, SCALE = 4.55, SHIP_X = 80;

function wave(y, amplitude, length, className) {
  let crest = `M${-length * 2} ${y}`;
  for (let x = -length * 2; x < W + length * 2; x += length) crest += `q${length / 4} ${-amplitude} ${length / 2} 0t${length / 2} 0`;
  const g = svgEl('g', { class: `wave ${className}` },
    svgEl('path', { d: `${crest}V${H}H${-length * 2}z`, class: 'water' }), svgEl('path', { d: crest, class: 'crest' }));
  g.style.setProperty('--shift', `${length}px`);
  return g;
}

// Same drawing on every visit: a tiny seeded generator instead of Math.random.
const seeded = (n) => () => (n = (n * 16807) % 2147483647) / 2147483647;

/** weather: { clouds: 0-100, code, wave: m } or null while it loads. */
export function drawScene(svg, { altitude, rising, weather, aurora }) {
  const rnd = seeded(42);
  const defs = svgEl('defs', {},
    svgEl('linearGradient', { id: 'sky', x1: 0, y1: 0, x2: 0, y2: 1 },
      svgEl('stop', { offset: 0, class: 'sky-top' }), svgEl('stop', { offset: 1, class: 'sky-low' })),
    svgEl('radialGradient', { id: 'glow' }, svgEl('stop', { offset: 0, class: 'glow-in' }), svgEl('stop', { offset: 1, class: 'glow-out' })),
    svgEl('linearGradient', { id: 'aurora', x1: 0, y1: 0, x2: 0, y2: 1 },
      svgEl('stop', { offset: 0, 'stop-color': '#7a6bd6', 'stop-opacity': 0 }),
      svgEl('stop', { offset: 0.6, 'stop-color': '#4fd6a0', 'stop-opacity': 0.6 }),
      svgEl('stop', { offset: 1, 'stop-color': '#4fd6a0', 'stop-opacity': 0 })),
    svgEl('filter', { id: 'soft', x: '-20%', y: '-60%', width: '140%', height: '220%' }, svgEl('feGaussianBlur', { stdDeviation: '7 2.6' })),
    svgEl('filter', { id: 'ripple', x: '-5%', y: '-5%', width: '110%', height: '110%' },
      svgEl('feTurbulence', { type: 'fractalNoise', baseFrequency: '0.012 0.16', numOctaves: 2, seed: 3, result: 'n' }),
      svgEl('feDisplacementMap', { in: 'SourceGraphic', in2: 'n', scale: 13, xChannelSelector: 'R', yChannelSelector: 'G' })),
    svgEl('linearGradient', { id: 'fade', gradientUnits: 'userSpaceOnUse', x1: 0, y1: SEA, x2: 0, y2: H },
      svgEl('stop', { offset: 0, 'stop-color': '#fff', 'stop-opacity': 0.5 }), svgEl('stop', { offset: 1, 'stop-color': '#fff', 'stop-opacity': 0.08 })),
    svgEl('mask', { id: 'mirror-mask', maskUnits: 'userSpaceOnUse', x: 0, y: SEA, width: W, height: H - SEA }, svgEl('rect', { y: SEA, width: W, height: H - SEA, fill: 'url(#fade)' })));
  const out = [defs, svgEl('rect', { width: W, height: SEA + 10, fill: 'url(#sky)' })];

  if (altitude < -6) {
    const stars = svgEl('g', { class: 'stars' });
    for (let i = 0; i < 70; i++) stars.append(svgEl('circle', { cx: (rnd() * W).toFixed(1), cy: (rnd() * SEA * 0.85).toFixed(1), r: (0.4 + rnd() * 0.9).toFixed(2), opacity: (0.35 + rnd() * 0.65).toFixed(2) }));
    out.push(stars);
  }
  if (aurora) {
    out.push(svgEl('path', { class: 'aurora', fill: 'url(#aurora)', d: 'M-20 60C80 20 150 90 250 50S420 20 500 60V150C420 110 340 160 250 135S90 170 -20 130z' }));
  }
  // The sun climbs on the left when rising and sinks on the right when setting.
  const sunUp = altitude > -8;
  const sunX = rising ? 46 : 436;
  if (sunUp) {
    const y = SEA - Math.max(-12, Math.min(altitude, 62)) * 3.3;
    out.push(svgEl('circle', { cx: sunX, cy: y, r: 130, fill: 'url(#glow)' }));
    if (altitude > -2) out.push(svgEl('circle', { cx: sunX, cy: y, r: 13, class: 'sun' }));
  }
  if (weather) {
    const clouds = svgEl('g', { class: 'clouds', filter: 'url(#soft)' });
    for (let i = 0; i < Math.round(weather.clouds / 7); i++) {
      const x = rnd() * W, y = 14 + rnd() * 130, w = 40 + rnd() * 75;
      for (let k = 0; k < 3; k++) clouds.append(svgEl('ellipse', { cx: (x + (k - 1) * w * 0.55).toFixed(0), cy: (y + (rnd() - 0.5) * 9).toFixed(0), rx: (w * (0.5 + rnd() * 0.4)).toFixed(0), ry: (3 + rnd() * 7).toFixed(1) }));
    }
    out.push(clouds);
  }

  const height = weather?.wave ?? 1;
  const swell = Math.max(2, Math.min(15, 2 + height * 2.8));
  const place = `translate(${SHIP_X} ${SEA + 6}) scale(${SCALE})`;
  const ship = svgEl('g', { transform: place }, drawShip('scene'));
  const bob = svgEl('g', { class: 'bob' }, ship);
  bob.style.setProperty('--roll', `${Math.min(2, 0.25 + height * 0.3).toFixed(2)}deg`);
  bob.style.setProperty('--heave', `${(swell / 4).toFixed(1)}px`);

  const mirror = svgEl('g', { mask: 'url(#mirror-mask)' },
    svgEl('g', { filter: 'url(#ripple)' }, svgEl('g', { transform: `translate(${SHIP_X} ${SEA + 8}) scale(${SCALE} ${-SCALE * 0.36})` }, drawShip('mirror'))));
  const glitter = svgEl('g', { class: 'glitter' });
  if (sunUp) {
    for (let i = 0; i < 26; i++) {
      const y = SEA + 2 + rnd() * (H - SEA), spread = 8 + (y - SEA) * 0.7;
      const e = svgEl('path', { d: `M${(sunX + (rnd() - 0.5) * 2 * spread).toFixed(0)} ${y.toFixed(0)}h${(5 + rnd() * 14).toFixed(0)}` });
      e.style.animationDelay = `${(-rnd() * 4).toFixed(1)}s`;
      glitter.append(e);
    }
  }
  const foam = svgEl('g', { class: 'foam' },
    svgEl('path', { d: `M${SHIP_X + 288} ${SEA + 9}q14 -9 22 -1q9 -3 14 3q-18 5 -36 -2z` }),
    svgEl('path', { d: `M${SHIP_X - 74} ${SEA + 11}q30 -5 88 -2q-20 6 -88 2z` }));

  out.push(wave(SEA - 3, swell * 0.5, 150, 'far'), bob, wave(SEA + 9, swell * 0.8, 210, 'mid'), foam, mirror, glitter, wave(SEA + 46, swell, 280, 'near'));

  const snow = weather && ((weather.code >= 71 && weather.code <= 77) || weather.code === 85 || weather.code === 86);
  const rain = weather && !snow && weather.code >= 51;
  if (snow || rain) {
    const fall = svgEl('g', { class: snow ? 'snow' : 'rain' });
    for (let i = 0; i < 90; i++) {
      const x = rnd() * (W + 80) - 20, y = rnd() * H * 2 - H;
      fall.append(snow ? svgEl('circle', { cx: x.toFixed(0), cy: y.toFixed(0), r: 1.5 }) : svgEl('path', { d: `M${x.toFixed(0)} ${y.toFixed(0)}l-3 11` }));
    }
    out.push(fall);
  }
  svg.replaceChildren(...out);
}

/** Technical drawing with its two main dimensions. */
export function drawBlueprint(svg) {
  const dim = (d) => svgEl('path', { d, class: 'dim' });
  const label = (x, y, text, anchor = 'middle') => svgEl('text', { x, y, 'text-anchor': anchor }, text);
  svg.replaceChildren(
    dim('M-13 0H80'), drawShip('blueprint'),
    dim('M0 6H70M0 4.4V7.6M70 4.4V7.6'), label(35, 11.4, '70 m'),
    dim('M9.4 -13.6H12.6M9.4 -48.6H12.6M11 -13.6V-48.6'), label(8.6, -30, '35 m', 'end'),
  );
}
