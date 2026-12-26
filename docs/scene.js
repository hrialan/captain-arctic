// The ship in the light, sea and sky it is probably living right now.
import { svgEl } from './dom.js';
import { drawShip } from './ship.js';

const W = 480, H = 290, SEA = 214;

function wave(y, amplitude, length, className) {
  let d = `M${-length * 2} ${y}`;
  for (let x = -length * 2; x < W + length * 2; x += length) d += `q${length / 4} ${-amplitude} ${length / 2} 0t${length / 2} 0`;
  const path = svgEl('path', { d: `${d}V${H}H${-length * 2}z`, class: `wave ${className}` });
  path.style.setProperty('--shift', `${length}px`);
  return path;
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
      svgEl('stop', { offset: 1, 'stop-color': '#4fd6a0', 'stop-opacity': 0 })));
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
  if (altitude > -8) {
    const x = rising ? 70 : 420, y = SEA - Math.max(-12, Math.min(altitude, 62)) * 2.9;
    out.push(svgEl('circle', { cx: x, cy: y, r: 95, fill: 'url(#glow)' }));
    if (altitude > -2) out.push(svgEl('circle', { cx: x, cy: y, r: 13, class: 'sun' }));
  }
  if (weather) {
    const clouds = svgEl('g', { class: 'clouds' });
    for (let i = 0; i < Math.round(weather.clouds / 14); i++) {
      const x = rnd() * W, y = 18 + rnd() * 78, s = 0.7 + rnd() * 0.8;
      clouds.append(svgEl('path', { transform: `translate(${x.toFixed(0)} ${y.toFixed(0)}) scale(${s.toFixed(2)})`, d: 'M-48 10Q-50 -2 -32 -2Q-26 -17 -8 -13Q4 -24 18 -12Q38 -14 38 -1Q54 0 50 10z' }));
    }
    out.push(clouds);
  }

  const height = weather?.wave ?? 1;
  const swell = Math.max(2, Math.min(16, 2 + height * 3.2));
  out.push(wave(SEA - 4, swell * 0.6, 150, 'far'));
  const ship = drawShip();
  ship.setAttribute('transform', `translate(118 ${SEA + 8}) scale(3.5)`);
  const bob = svgEl('g', { class: 'bob' }, ship);
  bob.style.setProperty('--roll', `${Math.min(2.6, 0.3 + height * 0.45).toFixed(2)}deg`);
  bob.style.setProperty('--heave', `${(swell / 3).toFixed(1)}px`);
  out.push(bob, wave(SEA + 12, swell, 210, 'mid'), wave(SEA + 40, swell * 1.2, 280, 'near'));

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
  const ship = drawShip();
  const dim = (d) => svgEl('path', { d, class: 'dim' });
  const label = (x, y, text, anchor = 'middle') => svgEl('text', { x, y, 'text-anchor': anchor }, text);
  svg.replaceChildren(ship, dim('M0 7H70M0 5V9M70 5V9'), label(35, 13, '70 m'), dim('M-5 -11H-1M-5 -46H-1M-3 -11V-46'), label(-6, -27, '35 m', 'end'), dim('M-14 1.6H84'));
}
