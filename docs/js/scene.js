// The ship in the light, sea and sky it is probably living right now.
import { el, layer, patch, slidingLayer, svgEl } from './dom.js';
import { drawLights, drawShip } from './ship.js';
import { fog, lightning, mood, precipitation, spindrift, spray, stormSky } from './weather-effects.js';

const W = 480, H = 320, SEA = 252, SCALE = 4.55, SHIP_X = 80;
const MIDSHIP = SHIP_X + 35 * SCALE;
const SWELL = 350, PERIOD = 9; // length of the wave that carries the ship, and seconds it takes to pass

/**
 * Motion of the ship on that wave. It rises on the crest and tips on the slopes, a quarter of a period apart,
 * slightly late because of its weight. Phases are in periods, on the clock shared with the waves.
 */
export function motion(amplitude) {
  const slope = Math.atan((2 * Math.PI * amplitude) / SWELL) * (180 / Math.PI);
  const crest = (MIDSHIP / SWELL) % 1 - 0.05;
  return { heave: amplitude * 0.55, pitch: Math.min(7, slope * 0.42), heavePhase: crest, pitchPhase: crest + 0.25 };
}

const BOW = SHIP_X + 290;

/** Water pushed up by the bow: it swells when the bow plunges, then falls back. */
function bowWave(strength, phase) {
  const x = BOW - 6, y = SEA - 9, bottom = SEA + 13;
  const e = patch('bow-wave', x, y, 48, 24,
    svgEl('path', { class: 'foam', opacity: 0.4, d: `M${x + 1} ${bottom}q9 -9 17 -10q9 -6 14 -1q8 1 13 11z` }),
    svgEl('path', { class: 'foam', opacity: 0.6, d: `M${x + 3} ${bottom}q8 -12 16 -13q7 -2 9 5q6 -1 9 8z` }));
  e.style.setProperty('--phase', phase);
  e.style.setProperty('--strength', strength.toFixed(2));
  return e;
}

/**
 * Foam left by the bow, carried along the hull by the wave. It goes at the speed of the wave, so each
 * patch keeps its place on the slope: height and tilt are worked out once.
 */
function wake(strength, { y, amplitude }, pitchPhase) {
  return Array.from({ length: 7 }, (_, i) => {
    const born = i / 7, a = 2 * Math.PI * (BOW / SWELL + born);
    const plunge = 0.5 - 0.5 * Math.cos(2 * Math.PI * (born + pitchPhase)); // 1 when the bow is at its lowest
    const w = 30 + 26 * plunge, h = 2.5 + 2.5 * plunge, top = y - amplitude * Math.cos(a) + 1 + (i % 3) * 1.6;
    const tilt = Math.atan(((2 * Math.PI * amplitude) / SWELL) * Math.sin(a)) * (180 / Math.PI);
    const e = patch('wake', BOW - w, +top.toFixed(1), +w.toFixed(1), +h.toFixed(1),
      svgEl('path', { class: 'foam', d: `M${BOW - w} ${top + h * 0.6}q${w * 0.35} ${-h * 0.8} ${w * 0.6} ${-h * 0.45}t${w * 0.4} ${h * 0.4}q${-w * 0.5} ${h * 0.7} ${-w} ${h * 0.05}z` }));
    for (const [name, value] of Object.entries({ phase: -born, tilt, strength: strength * (0.18 + 0.4 * plunge) })) e.style.setProperty(`--${name}`, value.toFixed(3));
    return e;
  });
}

/** Wraps an element in a sheet that moves on its own. */
function mover(className, content, values) {
  const e = el('div', null, `layer ${className}`);
  for (const [name, value] of Object.entries(values)) e.style.setProperty(`--${name}`, value);
  e.append(content);
  return e;
}

/** Rolling wave. Crests get sharper as they grow, like real ones, and break when the wind is strong. */
function wave(y, amplitude, length, className, { gloom, whitecaps }) {
  const steep = Math.min(0.75, (amplitude / length) * 7), N = 28, points = [];
  for (let i = -N; i <= Math.ceil(W / length + 2) * N; i++) {
    const a = (i / N) * 2 * Math.PI;
    points.push([(i / N) * length - (steep * length * Math.sin(a)) / (2 * Math.PI), y - amplitude * Math.cos(a)]);
  }
  const crest = `M${points.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}`;
  const body = `${crest}V${H + 40}H${-length * 2}z`;
  const g = slidingLayer(`wave ${className}`, length, Math.floor(y - amplitude - 3), H + 2, svgEl('path', { d: body, class: 'water' }));
  if (gloom) g.append(svgEl('path', { d: body, class: 'murk', opacity: (gloom * 0.8).toFixed(2) }));
  g.append(svgEl('path', { d: crest, class: 'crest' }));
  if (whitecaps > 0.05) {
    // Foam spilling from each crest, then thinner and thinner streaks down the face of the wave.
    let d = '';
    const streaks = [[-5, 6, 0, 0.2], [-7, 3, 0.34, 0.07], [-3, 8, 0.55, 0.055], [-8, 5, 0.8, 0.04]].slice(0, 1 + Math.round(whitecaps * 3));
    for (let c = N; c < points.length - N; c += N) {
      for (const [from, to, down, thick] of streaks) {
        const top = points.slice(c + from, c + to + 1).map(([x, v]) => [x, v + down * amplitude]);
        const under = top.map(([x, v], k) => {
          const t = k / (top.length - 1);
          return [x, v + amplitude * thick * Math.sin(t * Math.PI) * (1 + 0.35 * Math.sin(t * 19 + c)) * (0.5 + whitecaps)];
        }).reverse();
        d += `M${[...top, ...under].map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}z`;
      }
    }
    g.append(svgEl('path', { d, class: 'whitecap', opacity: (0.3 + whitecaps * 0.5).toFixed(2) }));
  }
  return g;
}

// Same drawing on every visit: a tiny seeded generator instead of Math.random.
const seeded = (n) => () => (n = (n * 16807) % 2147483647) / 2147483647;

/** weather: { clouds: 0-100, code, wave: m, wind and gust: knots } or null while it loads. */
export function drawScene(box, { altitude, rising, weather, aurora }) {
  const rnd = seeded(42), m = mood(weather ?? {});
  const clear = 1 - Math.min(1, m.overcast * 1.1); // how much of the sky shows through
  box.classList.toggle('gloomy', m.overcast > 0.6 || m.fog > 0.6);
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
  const gradient = (id, a, b, more = {}) => svgEl('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1, ...more }, svgEl('stop', { offset: 0, class: a }), svgEl('stop', { offset: 1, class: b }));
  defs.append(gradient('storm', 'storm-top', 'storm-low'), gradient('bank', 'bank-top', 'bank-low'),
    svgEl('radialGradient', { id: 'mist' }, svgEl('stop', { offset: 0, class: 'mist-in' }), svgEl('stop', { offset: 1, class: 'mist-out' })),
    svgEl('radialGradient', { id: 'flash-glow' }, svgEl('stop', { offset: 0, 'stop-color': '#f3f1ff', 'stop-opacity': 0.9 }), svgEl('stop', { offset: 1, 'stop-color': '#c9d2ff', 'stop-opacity': 0 })));
  const sky = [defs, svgEl('rect', { width: W, height: SEA + 10, fill: 'url(#sky)' })];

  if (altitude < -6) {
    const stars = svgEl('g', { class: 'stars', opacity: clear.toFixed(2) });
    for (let i = 0; i < 70; i++) stars.append(svgEl('circle', { cx: (rnd() * W).toFixed(1), cy: (rnd() * SEA * 0.85).toFixed(1), r: (0.4 + rnd() * 0.9).toFixed(2), opacity: (0.35 + rnd() * 0.65).toFixed(2) }));
    sky.push(stars);
  }
  const out = [];
  if (aurora) {
    out.push(layer('aurora', svgEl('path', { fill: 'url(#aurora)', d: 'M-20 60C80 20 150 90 250 50S420 20 500 60V150C420 110 340 160 250 135S90 170 -20 130z' })));
  }
  // The sun climbs on the left when rising and sinks on the right when setting.
  const sunUp = altitude > -8;
  const sunX = rising ? 46 : 436;
  if (sunUp) {
    const y = SEA - Math.max(-12, Math.min(altitude, 62)) * 3.3;
    sky.push(svgEl('circle', { cx: sunX, cy: y, r: 130, fill: 'url(#glow)', opacity: (0.25 + clear * 0.75).toFixed(2) }));
    if (altitude > -2) sky.push(svgEl('circle', { cx: sunX, cy: y, r: 13, class: 'sun', opacity: clear.toFixed(2) }));
  }
  if (weather) {
    const clouds = svgEl('g', { class: 'clouds', filter: 'url(#soft)' });
    for (let i = 0; i < Math.round(weather.clouds / 7); i++) {
      const x = rnd() * W, y = 14 + rnd() * 130, w = 40 + rnd() * 75;
      for (let k = 0; k < 3; k++) clouds.append(svgEl('ellipse', { cx: (x + (k - 1) * w * 0.55).toFixed(0), cy: (y + (rnd() - 0.5) * 9).toFixed(0), rx: (w * (0.5 + rnd() * 0.4)).toFixed(0), ry: (3 + rnd() * 7).toFixed(1) }));
    }
    sky.push(clouds);
    if (m.overcast > 0.05) out.push(stormSky(rnd, m, W, SEA + 10));
    if (m.thunder) out.push(...lightning(rnd, W, SEA));
  }

  const height = weather?.wave ?? 1;
  const swell = Math.max(1.5, Math.min(32, (height / 2) * SCALE * 1.2)); // about the scale of the ship
  const rough = Math.min(1, height / 6);
  const lit = altitude < 0 || m.overcast > 0.6 || m.fog > 0.3; // from sunset to sunrise, and whenever the view is poor
  const place = `translate(${SHIP_X} ${(SEA + 6 + Math.min(1, height / 6) * 10).toFixed(1)}) scale(${SCALE})`;
  const ship = layer('', svgEl('g', { transform: place }, drawShip('scene'), ...(lit ? [drawLights('lights')] : [])));
  const { heave, pitch, heavePhase, pitchPhase } = motion(swell * 0.75);
  const tip = { angle: pitch.toFixed(2), phase: pitchPhase.toFixed(3) };
  // A second, slower swing keeps the motion from looking like clockwork.
  const afloat = mover('heave', mover('pitch', mover('pitch slow', ship, { angle: (pitch * 0.35).toFixed(2), phase: 0 }), tip), { rise: heave.toFixed(1), phase: heavePhase.toFixed(3) });
  // Everything runs on the clock of the page: drawing the scene again does not make it jump.
  box.style.setProperty('--clock', `${(performance.now() / 1000).toFixed(2)}s`);
  box.style.setProperty('--period', `${PERIOD}s`);

  const mirror = svgEl('g', { mask: 'url(#mirror-mask)', opacity: Math.max(0, 1 - height / 3.5).toFixed(2) },
    svgEl('g', { filter: 'url(#ripple)' }, svgEl('g', { transform: `translate(${SHIP_X} ${SEA + 8}) scale(${SCALE} ${-SCALE * 0.36})` }, drawShip('mirror'), ...(lit ? [drawLights('lights-mirror')] : []))));
  const glitter = [0, 1, 2].map(() => svgEl('g', { opacity: clear.toFixed(2) }));
  if (sunUp) {
    for (let i = 0; i < 26; i++) {
      const y = SEA + 2 + rnd() * (H - SEA), spread = 8 + (y - SEA) * 0.7;
      glitter[i % 3].append(svgEl('path', { d: `M${(sunX + (rnd() - 0.5) * 2 * spread).toFixed(0)} ${y.toFixed(0)}h${(5 + rnd() * 14).toFixed(0)}` }));
    }
  }
  const foam = 1 - rough, carrier = { y: SEA + 9 + swell * 0.3, amplitude: swell * 0.75 };
  if (foam > 0.05) ship.after(bowWave(foam, tip.phase));

  const sea = { gloom: m.overcast, whitecaps: m.whitecaps };
  out.unshift(layer('sky', ...sky));
  out.push(wave(SEA - 3, swell * 0.45, 150, 'far', sea), afloat);
  if (height > 2.8) out.push(mover('', spray(rnd, SHIP_X + 292, SEA + 4, Math.min(1, (height - 2) / 5)), tip));
  out.push(wave(carrier.y, carrier.amplitude, SWELL, 'mid', sea), ...(foam > 0.05 ? wake(foam, carrier, pitchPhase) : []), mover('pitch', layer('', mirror), { ...tip, angle: (-pitch * 0.6).toFixed(2) }), ...(sunUp ? glitter.map((g) => layer('glitter', g)) : []), wave(SEA + 46 + swell * 0.35, swell, 280, 'near', sea));
  if (m.storm > 0.3) out.push(...spindrift(rnd, m, W, SEA));
  if (m.fog > 0.05) out.push(...fog(rnd, m, W, H, SEA));
  if (m.falling) out.push(...precipitation(rnd, m, W, H));
  box.replaceChildren(...out);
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
