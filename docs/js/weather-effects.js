// Bad weather in the scene: storm clouds, rough sea, rain, snow, fog, lightning and spray.
import { el, layer, slidingLayer, svgEl } from './dom.js';

const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(max, v));
const f = (v) => v.toFixed(1);

// Strength of the rain or snow for each WMO weather code.
const FALLING = {
  51: 0.15, 53: 0.25, 55: 0.4, 56: 0.2, 57: 0.4, 61: 0.35, 63: 0.6, 65: 1, 66: 0.4, 67: 0.8, 71: 0.35, 73: 0.6, 75: 1, 77: 0.3,
  80: 0.4, 81: 0.65, 82: 1, 85: 0.5, 86: 1, 95: 0.8, 96: 0.9, 99: 1,
};

/** What to draw, each from 0 to 1. weather: { clouds: 0-100, code, wave: m, wind and gust: knots }. */
export function mood({ clouds = 0, code = 0, wind = 0, gust = 0 }) {
  const falling = FALLING[code] ?? 0;
  const snow = (code >= 71 && code <= 77) || code === 85 || code === 86;
  const storm = clamp((Math.max(wind, gust * 0.75) - 20) / 25);
  const thunder = code >= 95;
  const overcast = clamp(Math.max((clouds - 60) / 80, falling ? 0.45 + falling * 0.45 : 0, thunder ? 1 : 0, clouds > 60 ? storm * 0.85 : 0));
  return {
    falling, snow, storm, thunder, overcast,
    fog: code === 45 || code === 48 ? 1 : falling * (snow ? 0.55 : 0.3),
    slant: clamp(Math.max(wind, gust * 0.8) / 55) * 1.5, // sideways move of the drops for each unit of fall
    whitecaps: clamp((wind - 12) / 28),
  };
}

/** Ready-made conditions, to preview the scene with ?demo=storm */
export const DEMOS = {
  storm: { clouds: 100, code: 65, wave: 7.5, wind: 48, gust: 66 },
  thunder: { clouds: 100, code: 95, wave: 4, wind: 30, gust: 45 },
  blizzard: { clouds: 100, code: 75, wave: 5, wind: 42, gust: 55 },
  fog: { clouds: 100, code: 45, wave: 0.6, wind: 4, gust: 6 },
};

/** Clouds hanging from the top of the picture; repeats every `period`, to drift without end. */
function bank(rnd, width, y, size, period, className) {
  const bumps = [];
  for (let left = period; left > 0;) {
    const w = Math.min(left, size * (0.7 + rnd() * 0.8));
    bumps.push(w < size * 0.4 && bumps.length ? (bumps.pop() + w) : w);
    left -= w;
  }
  let d = `M0 -40V${y}`;
  for (let x = 0; x < width + period; x += period) for (const w of bumps) d += `a${f(w * 0.56)} ${f(w * 0.3)} 0 0 0 ${f(w)} 0`;
  return slidingLayer(`bank ${className}`, period, 0, Math.ceil(y + size * 0.5), svgEl('path', { d: `${d}V-40z`, fill: 'url(#bank)' }));
}

export function stormSky(rnd, m, width, height) {
  const g = el('div', null, 'layer');
  g.style.opacity = f(Math.min(1, m.overcast * 1.15));
  g.append(layer('', svgEl('rect', { width, height, fill: 'url(#storm)' })));
  const low = 26 + m.overcast * 40;
  g.append(bank(rnd, width, low + 62, 190, 355, 'back'), bank(rnd, width, low + 34, 120, 340, 'back'), bank(rnd, width, low + 10, 84, 325, 'middle'), bank(rnd, width, low - 18, 58, 350, 'front'));
  return g;
}

/** One lightning bolt from the clouds to the horizon, with branches. */
function bolt(rnd, x, bottom) {
  let d = `M${f(x)} 40`, y = 40, branches = '';
  while (y < bottom) {
    y = Math.min(bottom, y + 10 + rnd() * 17);
    x += (rnd() - 0.5) * 30;
    d += `L${f(x)} ${f(y)}`;
    if (rnd() < 0.3 && y < bottom - 50) {
      const side = rnd() < 0.5 ? -1 : 1;
      branches += `M${f(x)} ${f(y)}l${f(side * (9 + rnd() * 12))} ${f(12 + rnd() * 9)}l${f(side * (2 + rnd() * 14))} ${f(12 + rnd() * 12)}`;
    }
  }
  return [svgEl('path', { d, class: 'bolt-glow' }), svgEl('path', { d: branches, class: 'bolt-branch' }), svgEl('path', { d, class: 'bolt' })];
}

export function lightning(rnd, width, sea) {
  return [[width * 0.86, 'first'], [width * 0.09, 'second']].map(([x, className]) => layer(`lightning ${className}`,
    svgEl('rect', { width, height: sea + 12, class: 'flash' }), svgEl('circle', { cx: x, cy: 70, r: 190, fill: 'url(#flash-glow)' }), ...bolt(rnd, x, sea)));
}

/** Rain or snow in three depths. Each layer is drawn twice, one height apart, so that its loop has no seam. */
export function precipitation(rnd, m, width, height) {
  const dx = -m.slant * (m.snow ? 1.3 : 0.75) * height; // the ship moves right, the weather blows left
  return [[0.6, 0.35, 1.5], [1, 0.6, 1], [1.7, 0.85, 0.68]].map(([size, opacity, pace], depth) => {
    const count = Math.round((m.snow ? 130 : 95) * (0.2 + m.falling) * [1.3, 0.8, 0.3][depth] * (1 - dx / width)); // as dense whatever the slant
    let d = '';
    for (let i = 0; i < count; i++) {
      const x = rnd() * (width - dx + 40) - 20, y = rnd() * height;
      for (const [cx, cy] of [[x, y], [x - dx, y - height]]) {
        const length = 13 * size * (0.8 + m.falling * 0.5);
        d += m.snow ? `M${f(cx)} ${f(cy)}l${f((dx / height) * m.slant * 2.5)} ${f(m.slant * 2.5)}` : `M${f(cx)} ${f(cy)}l${f((dx / height) * length)} ${f(length)}`;
      }
    }
    const p = layer(m.snow ? 'snow' : 'rain', svgEl('path', { d, 'stroke-width': f(size * (m.snow ? 2.3 : 0.8)), 'stroke-opacity': opacity }));
    p.style.setProperty('--dx', f(dx));
    p.style.animationDuration = `${(m.snow ? 7 - m.slant * 3 : 0.95 - m.falling * 0.2) * pace}s`;
    return p;
  });
}

export function fog(rnd, m, width, height, sea) {
  const sheets = [0, 1, 2].map(() => layer('mist'));
  for (let i = 0; i < 7; i++) {
    sheets[i % 3].append(svgEl('ellipse', { cx: f(rnd() * width), cy: f(sea - 95 + i * 23), rx: f(170 + rnd() * 120), ry: f(20 + rnd() * 20), fill: 'url(#mist)', opacity: f(m.fog * 0.85) }));
  }
  return [layer('', svgEl('rect', { width, height, class: 'veil', opacity: f(m.fog * 0.45) })), ...sheets];
}

/** Water thrown up when the bow falls into a wave. */
export function spray(rnd, x, y, power) {
  const g = svgEl('g', { transform: `translate(${x} ${y})` });
  for (let i = 0; i < Math.round(40 + power * 110); i++) {
    const angle = (0.06 + rnd() * 0.8) * Math.PI, speed = (18 + rnd() * 62) * (0.45 + power * 0.75);
    const drop = svgEl('circle', { r: f(0.4 + rnd() * rnd() * rnd() * 4.6) });
    drop.style.setProperty('--x', `${f(Math.cos(angle) * speed)}px`);
    drop.style.setProperty('--y', `${f(-Math.sin(angle) * speed)}px`);
    drop.style.setProperty('--back', `${f(Math.cos(angle) * speed - 30 - power * 55)}px`); // blown back by the wind
    drop.style.setProperty('--late', `${f(rnd() * 0.35)}s`);
    g.append(drop);
  }
  return layer('spray', g);
}

/** Foam torn from the crests by a gale, at three speeds. */
export function spindrift(rnd, m, width, sea) {
  const period = 340;
  return ['slow', 'medium', 'fast'].map((speed) => {
    let d = '';
    for (let i = 0; i < Math.round(m.storm * 3); i++) {
      const x = rnd() * period, y = f(sea - 22 + rnd() * 70), bend = `q${f(20 + rnd() * 20)} ${f(-3 + rnd() * 6)} ${f(45 + rnd() * 70)} 0`;
      d += `M${f(x)} ${y}${bend}M${f(x + period)} ${y}${bend}M${f(x - period)} ${y}${bend}M${f(x + 2 * period)} ${y}${bend}`; // repeated, for a loop without a seam
    }
    return slidingLayer(`spindrift ${speed}`, period, sea - 30, sea + 56, svgEl('path', { d }));
  });
}
