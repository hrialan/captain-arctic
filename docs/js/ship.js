// Side view of the ship, drawn after its real profile. One unit is one metre; bow to the right,
// waterline at y = 0.
import { svgEl } from './dom.js';

const W = 5.5, FOOT = -13.6, TOP = -48.6, JOINT = -30;
// Aft edge, top and joint of each wing. The middle one is shorter: about 5 m, measured on photos.
const WINGS = [[14.8, TOP, JOINT], [25.2, TOP, JOINT], [35.6, TOP + 5.2, JOINT + 2.2], [45.2, TOP, JOINT], [53.4, TOP, JOINT]];
const HULL = 'M0 -6.6L0.5 -4.4L3.4 0.9H64.8L66.9 -1.6L70 -9.1Q64 -8.3 59.5 -7.4L56 -6.6H9.4Z';
const n = (v) => +v.toFixed(2);

// The two slots near the tip are real holes: the sky shows through (fill-rule evenodd).
const wingPath = (x, top) => `M${x} ${FOOT}V${n(top)}L${n(x + 2.9)} ${n(top + 0.35)}Q${n(x + 4.9)} ${n(top + 3.2)} ${n(x + 5.3)} ${n(top + 7.2)}L${n(x + W)} ${n(top + 9)}V${FOOT}Z`;
const slots = (x, top) => `M${n(x + 3.9)} ${n(top + 6.5)}h0.75v0.62h-0.75zM${n(x + 4.85)} ${n(top + 6.5)}h0.4v0.62h-0.4z`;

function drawWing([x, top, joint], id) {
  const g = svgEl('g', { class: 'wing' });
  const add = (name, attrs) => g.append(svgEl(name, attrs));
  add('path', { d: wingPath(x, top) + slots(x, top), 'fill-rule': 'evenodd', fill: `url(#${id}-panel)`, class: 'wing-face' });
  // Solar panels: narrow columns, longer rows.
  let grid = '';
  for (let c = 1; c < 6; c++) {
    const from = c < 4 ? top + 1.3 : top + 8.4;
    grid += `M${n(x + c * 0.92)} ${n(from)}V${FOOT + 0.9}`;
  }
  for (let y = top + 3.6; y < FOOT - 1; y += 2.3) grid += `M${x} ${n(y)}h${y < top + 8 ? 3.6 : W}`;
  add('path', { d: grid, class: 'wing-grid' });
  // Glossy blue trailing tip, cap, joint between the two halves, and foot.
  add('path', { d: `M${n(x + 2.9)} ${n(top + 0.35)}Q${n(x + 4.9)} ${n(top + 3.2)} ${n(x + 5.3)} ${n(top + 6.3)}H${n(x + 4.2)}Q${n(x + 4.1)} ${n(top + 3.4)} ${n(x + 2.5)} ${n(top + 1.2)}Z`, fill: `url(#${id}-tip)` });
  add('path', { d: `M${n(x + 3.35)} ${n(top + 1.7)}Q${n(x + 4.6)} ${n(top + 3.7)} ${n(x + 4.8)} ${n(top + 6)}`, class: 'wing-shine' });
  add('path', { d: `M${x} ${n(top)}L${n(x + 2.9)} ${n(top + 0.35)}L${n(x + 3.4)} ${n(top + 1.2)}H${x}ZM${x} ${joint}h${W}v0.9h${-W}zM${x} ${FOOT - 0.9}h${W}v0.9h${-W}z`, class: 'navy' });
  add('path', { d: `M${n(x + 0.12)} ${n(top + 0.2)}V${FOOT}`, class: 'wing-edge' });
  return g;
}

/**
 * Navigation lights, as seen from starboard on a ship of more than 50 m: one white light forward, a higher
 * one aft, green on this side, white at the stern. They are steady: a ship at sea does not blink.
 */
const LIGHTS = [[60.6, -20.7, 'white', 8], [16.3, TOP - 0.4, 'white', 8], [57.9, -12.4, 'green', 7], [0.5, -8.2, 'white', 6]];

export function drawLights(id) {
  const g = svgEl('g', { class: 'lights' });
  for (const color of ['white', 'green']) {
    const stop = (offset, opacity) => svgEl('stop', { offset, 'stop-opacity': opacity, class: `lamp-${color}` });
    g.append(svgEl('radialGradient', { id: `${id}-${color}` }, stop(0, 0.95), stop(0.18, 0.5), stop(0.5, 0.14), stop(1, 0)));
  }
  for (const [cx, cy, color, r] of LIGHTS) {
    g.append(svgEl('circle', { cx, cy, r, fill: `url(#${id}-${color})` }), svgEl('circle', { cx, cy, r: 0.55, class: `lamp-${color}` }));
  }
  return g;
}

/** id: unique prefix for the gradients of this drawing. */
export function drawShip(id) {
  const g = svgEl('g', { class: 'ship' });
  const add = (name, attrs, ...children) => { const e = svgEl(name, attrs, ...children); g.append(e); return e; };
  const stops = (...list) => list.map(([offset, className]) => svgEl('stop', { offset, class: className }));
  g.append(svgEl('defs', {},
    svgEl('linearGradient', { id: `${id}-panel`, x1: 0, x2: 1 }, ...stops([0, 'panel-a'], [0.55, 'panel-b'], [1, 'panel-a'])),
    svgEl('linearGradient', { id: `${id}-tip`, x1: 0, y1: 0, x2: 0.6, y2: 1 }, ...stops([0, 'tip-a'], [1, 'tip-b'])),
    svgEl('linearGradient', { id: `${id}-hull`, x1: 0, y1: 0, x2: 0, y2: 1 }, ...stops([0, 'hull-a'], [0.55, 'hull-a'], [1, 'hull-b']))));

  // Pedestals, then the wings standing on them.
  for (const [x] of WINGS) {
    add('path', { d: `M${n(x + 0.5)} -9.5V${FOOT}h${W - 1.4}V-9.5z`, class: 'navy' });
    add('path', { d: `M${n(x + W - 1.9)} -11.6h1.5v1.8h-1.5z`, class: 'orange-dim' });
  }
  for (const wing of WINGS) g.append(drawWing(wing, id));

  // Upper decks: aft house, sloping link, forward house, wheelhouse.
  add('path', { d: 'M8.2 -10.9H34.6V-6H9.6L10.6 -10.1L8 -10.3Z', class: 'house' });
  add('path', { d: 'M24.5 -10.8V-12.7H31L43 -11.4H43.8V-10.6z', class: 'house' });
  add('path', { d: 'M42.6 -6V-10.9L44 -12.3H50L51 -13H56.6L57.4 -11.3L62.6 -10.6L63 -10H61.8V-6Z', class: 'house' });
  add('path', { d: 'M7.9 -10.9H34.8M42.4 -11H57.6L63 -10.3', class: 'edge' });

  // Zodiacs stacked on the aft roof with their orange crane.
  for (let i = 0; i < 3; i++) {
    const y = -11.7 - i * 0.95;
    add('path', { d: `M${8.8 + i * 0.1} ${y}q0.2 0.75 1 0.75h3.6l0.7 -0.75zM${13.6 + i * 0.1} ${y}q0.2 0.75 1 0.75h4l0.7 -0.75z`, class: 'zodiac' });
    add('path', { d: `M${16} ${y}h1.8v0.6h-1.8z`, class: 'orange' });
  }
  add('path', { d: 'M12.4 -10.9L15.2 -15.2H20.2M19 -10.9V-15.2M20.2 -10.9V-15.2M19 -12.2h1.2M19 -13.4h1.2M19 -14.6h1.2', class: 'crane' });
  add('path', { d: 'M20.4 -12.1H24.4M20.4 -11.5H24.4M21.6 -12.1V-10.9M23 -12.1V-10.9M24.4 -12.1V-10.9', class: 'rail' });

  // Lifeboat in its recess, between two white davits.
  add('path', { d: 'M34.6 -10.8H42.6V-6H34.6z', class: 'recess' });
  add('path', { d: 'M35.7 -7.9Q35.7 -9.5 36.6 -9.7L37 -10.5H38.1L38.4 -9.9H41.2Q42 -9.6 42 -8.2Q41.9 -6.4 40.6 -6.3H37.2Q35.9 -6.5 35.7 -7.9z', class: 'orange' });
  add('path', { d: 'M35.8 -7.9H42M38.8 -9.3h0.6v0.8h-0.6zM39.8 -9.3h0.6v0.8h-0.6z', class: 'boat-line' });
  add('path', { d: 'M35 -10.7L34.9 -6.2M42.3 -10.7L42.7 -6.2', class: 'davit' });

  // Hull, with the blue glow of its lower strakes.
  add('path', { d: HULL, fill: `url(#${id}-hull)` });
  add('path', { d: 'M0.2 -6.5H9.4M56 -6.55L59.5 -7.35Q64 -8.2 69.8 -9', class: 'edge' });
  add('path', { d: 'M1.2 -5L4 -1.6H2.4', class: 'crane' });
  add('path', { d: 'M0.3 -7.8H9.2M0.3 -7.2H9.2M0.3 -7.8V-6.6M2.5 -7.8V-6.6M4.7 -7.8V-6.6M6.9 -7.8V-6.6', class: 'rail orange-rail' });
  add('path', { d: 'M62 -8.9L69.2 -10.1M62 -8.9V-7.9M64.4 -9.3V-8.3M66.8 -9.7V-8.7M69.2 -10.1V-9', class: 'rail' });

  // Windows.
  add('path', { d: 'M9.9 -9.9h2.6l-0.3 2.6h-2.7zM15.4 -9.8h1.5v2.2h-1.5zM17.1 -9.8h1.5v2.2h-1.5zM18.8 -9.8h1.1v2.2h-1.1zM22.3 -9.9h1.2v2.3h-1.2zM27.4 -9.2h1.3v1.4h-1.3zM44.9 -9.7h1.3v1.9h-1.3zM46.4 -9.7h1.3v1.9h-1.3zM47.9 -9.7h1.3v1.9h-1.3zM51.4 -9.8h1v2h-1zM54.4 -9.8h1v2h-1zM58 -10.2h3.6v1.5h-3.6z', class: 'window' });
  add('path', { d: 'M59.2 -10.2v1.5M60.4 -10.2v1.5', class: 'mullion' });
  // Portholes come in small honeycomb groups, one per cabin.
  for (const x of [11.4, 14.6, 17.8]) for (const [dx, dy] of [[0, 0], [1, 0], [0.5, 1.1], [1.5, 1.1]]) add('circle', { cx: n(x + dx), cy: n(-5 + dy), r: 0.3, class: 'window' });
  for (const x of [35.4, 39.4, 43.4, 47.4, 51.4]) for (const [dx, dy] of [[0, 0], [0.95, 0], [1.45, 0.85], [0.95, 1.7], [0, 1.7], [-0.45, 0.85]]) add('circle', { cx: n(x + dx), cy: n(-5.2 + dy), r: 0.3, class: 'window' });
  add('text', { x: 23.4, y: -3.4, class: 'livery', textLength: 5.4, lengthAdjust: 'spacingAndGlyphs' }, 'SELAR');

  // Masts and aerials.
  add('path', { d: 'M60.6 -10.6V-20.5M59.6 -13.6h2.6M58.9 -11.4V-14.2M43.3 -11.4V-14.6', class: 'aerial' });
  add('path', { d: 'M59.3 -14.1h2.6v0.5h-2.6zM60 -12.6h1.6v0.9h-1.6z', class: 'navy' });
  return g;
}

/** Tiny version for the map: only what still reads at 34 pixels. */
export function drawMiniShip() {
  const X = [[11, -48], [21.6, -48], [32.2, -42.5], [42.8, -48], [53.4, -48]]; // aft edge and top
  const wings = X.map(([x, y]) => `M${x} -11V${y}H${x + 2.4}Q${x + 5} ${y + 4} ${x + 5.2} ${y + 10}V-11z`).join('');
  const tips = X.map(([x, y]) => `M${x + 2.4} ${y}Q${x + 5} ${y + 4} ${x + 5.2} ${y + 10}H${x + 3}Q${x + 2.6} ${y + 5} ${x + 1} ${y}z`).join('');
  const hull = 'M0 -7L3.5 1H65L70 -9.5L62 -8L60 -11.5H9L8 -7z';
  return svgEl('svg', { viewBox: '-2 -50 74 53', width: 34, height: 24.4 },
    svgEl('path', { d: wings + hull, class: 'halo' }),
    svgEl('path', { d: wings, class: 'mini-wing' }),
    svgEl('path', { d: tips, class: 'mini-tip' }),
    svgEl('path', { d: hull, class: 'mini-hull' }),
    svgEl('path', { d: 'M2.2 -2.2H66.6L65 1H3.5z', class: 'mini-tip' }),
    svgEl('path', { d: 'M34 -10h8v4h-8z', class: 'mini-boat' }));
}
