import { date, el, nf, svgEl } from './dom.js';
import { sunEvents } from './geo.js';
import { tr } from './i18n.js';

const W = 400, L = 26, R = 46;

/**
 * Line chart over time with a crosshair. lines: [{ label, values, className }], one shared unit.
 * night: function(t) -> true when it is dark, drawn as a wash behind the lines.
 */
export function timeChart({ title, unit, digits = 0, times, lines, night, height = 150, arrows, floor }) {
  const top = 12, bottom = height - (arrows ? 42 : 22);
  const all = lines.flatMap((l) => l.values).filter((v) => typeof v === 'number');
  const rawMax = Math.max(floor, ...all);
  const step = [0.5, 1, 2, 5, 10, 20, 50].find((s) => rawMax / s <= 3) ?? 100;
  const max = Math.ceil(rawMax / step) * step;
  const x = (i) => L + (i / (times.length - 1)) * (W - L - R);
  const y = (v) => bottom - (v / max) * (bottom - top);
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${height}`, class: 'plot', role: 'img', tabindex: 0, 'aria-label': `${title}. ${tr('Flèches du clavier pour lire les valeurs.', 'Use the arrow keys to read the values.')}` });

  let from = null;
  times.forEach((t, i) => {
    const dark = night(t);
    if (dark && from === null) from = i;
    if (from !== null && (!dark || i === times.length - 1)) {
      svg.append(svgEl('rect', { x: x(from), y: top, width: Math.max(0, x(i) - x(from)), height: bottom - top, class: 'dark-hours' }));
      from = null;
    }
  });
  for (let v = 0; v <= max + 1e-9; v += step) {
    svg.append(svgEl('path', { d: `M${L} ${y(v)}H${W - R}`, class: 'grid' }), svgEl('text', { x: L - 6, y: y(v) + 3.5, 'text-anchor': 'end' }, nf(v, 1)));
  }
  times.forEach((t, i) => {
    const h = new Date(t * 1000).getHours();
    if (h !== 0 && h !== 12) return;
    if (x(i) > W - R - 8) return;
    svg.append(svgEl('text', { x: x(i), y: height - 5, 'text-anchor': 'middle' }, h === 0 ? date(t, { weekday: 'short' }) : tr('12 h', '12:00')));
  });
  if (arrows) {
    for (let i = 1; i < times.length; i += 4) {
      svg.append(svgEl('path', { d: 'M0 6L-3.4 -1H-0.7V-6H0.7V-1H3.4z', class: 'arrow', transform: `translate(${x(i)} ${bottom + 14}) rotate(${arrows[i]})` }));
    }
  }
  const ends = lines.map((l) => y(l.values.at(-1) ?? 0));
  if (ends.length === 2 && Math.abs(ends[0] - ends[1]) < 13) {
    const mid = (ends[0] + ends[1]) / 2, sign = ends[0] <= ends[1] ? -1 : 1;
    ends[0] = mid + sign * 6.5;
    ends[1] = mid - sign * 6.5;
  }
  lines.forEach((l, k) => {
    let d = '';
    l.values.forEach((v, i) => { if (typeof v === 'number') d += `${d ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; });
    if (k === 0 && l.values.every((v) => typeof v === 'number')) svg.append(svgEl('path', { d: `${d}V${bottom}H${L}z`, class: 'area' }));
    svg.append(svgEl('path', { d, class: `line ${l.className}` }));
    if (lines.length > 1) svg.append(svgEl('text', { x: W - R + 6, y: ends[k] + 3.5 }, l.label));
  });

  const hair = svgEl('g', { class: 'hair', visibility: 'hidden' }, svgEl('path', { d: `M0 ${top}V${bottom}` }));
  const dots = lines.map((l) => svgEl('circle', { r: 4, class: `dot ${l.className}` }));
  hair.append(...dots);
  svg.append(hair, svgEl('rect', { x: L, y: 0, width: W - L - R, height, fill: 'transparent' }));

  const figure = el('figure', null, 'chart-figure');
  const caption = el('figcaption');
  const name = el('strong', title), readout = el('span', unit);
  caption.append(name, readout);
  figure.append(caption, svg);

  let at = null;
  const show = (i) => {
    at = i;
    hair.setAttribute('visibility', i === null ? 'hidden' : 'visible');
    if (i === null) { readout.textContent = unit; return; }
    hair.setAttribute('transform', `translate(${x(i)} 0)`);
    lines.forEach((l, k) => {
      const v = l.values[i], ok = typeof v === 'number';
      dots[k].setAttribute('cy', y(ok ? v : 0));
      dots[k].setAttribute('visibility', ok ? 'inherit' : 'hidden');
    });
    readout.textContent = `${date(times[i], { weekday: 'short', hour: '2-digit' })}${tr(' ', '')}: ${lines.map((l) => (typeof l.values[i] === 'number' ? `${lines.length > 1 ? `${l.label.toLowerCase()} ` : ''}${nf(l.values[i], digits)}` : '–')).join(', ')} ${unit}`;
  };
  svg.addEventListener('pointermove', (e) => {
    const box = svg.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    show(Math.max(0, Math.min(times.length - 1, Math.round(((px - L) / (W - L - R)) * (times.length - 1)))));
  });
  svg.addEventListener('pointerleave', () => show(null));
  svg.addEventListener('blur', () => show(null));
  svg.addEventListener('keydown', (e) => {
    const move = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!move) return;
    e.preventDefault();
    show(at === null ? 0 : Math.max(0, Math.min(times.length - 1, at + move)));
  });
  return figure;
}

/** Sun over 24 hours around now. The sine of its height gives the smooth curve the eye expects. */
export function sunChart(svg, curve, start) {
  const Y = 62, y = (a) => Y - 52 * Math.sin((a * Math.PI) / 180), step = 400 / (curve.length - 1), x = (i) => i * step;
  const path = curve.map((a, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(a).toFixed(1)}`).join('');
  const area = `${path}L400 ${Y}L0 ${Y}z`;
  const clip = (id, top, height) => svgEl('clipPath', { id }, svgEl('rect', { x: -10, y: top, width: 420, height }));
  const parts = [
    svgEl('defs', {}, clip('above', 0, Y), clip('below', Y, 60)),
    svgEl('path', { d: area, class: 'sun-day', 'clip-path': 'url(#above)' }), svgEl('path', { d: area, class: 'sun-night', 'clip-path': 'url(#below)' }),
    svgEl('path', { d: path, class: 'sun-path' }), svgEl('path', { d: `M0 ${Y}H400`, class: 'horizon' }),
  ];
  for (const { at, t, up } of sunEvents(curve, start)) {
    const X = +x(at).toFixed(1);
    parts.push(svgEl('path', { d: `M${X} ${Y - 4}V${Y + 4}`, class: 'horizon' }));
    if (X > 24 && Math.abs(X - 200) > 26) { // away from the edge and from the sun itself
      const right = X > 356; // no room after the mark
      parts.push(svgEl('text', { x: X, y: up ? Y + 17 : Y - 9, 'text-anchor': right ? 'end' : 'start', dx: right ? -4 : up ? 4 : 6, class: 'sun-time' }, date(t, { hour: '2-digit', minute: '2-digit' })));
    }
  }
  const now = curve[(curve.length - 1) / 2];
  parts.push(
    svgEl('path', { d: 'M200 6V118', class: 'sun-line' }),
    svgEl('circle', { cx: 200, cy: y(now), r: 8, class: now > -0.8 ? 'sun-now' : 'sun-now down' }),
    svgEl('text', { x: 0, y: 132 }, tr('il y a 12 h', '12 h ago')), svgEl('text', { x: 200, y: 132, 'text-anchor': 'middle' }, tr('maintenant', 'now')),
    svgEl('text', { x: 400, y: 132, 'text-anchor': 'end' }, tr('dans 12 h', 'in 12 h')),
  );
  svg.replaceChildren(...parts);
}

/** Wind direction against the ship, north up. */
export function windRose(windDir, course) {
  const svg = svgEl('svg', { viewBox: '-62 -62 124 124', class: 'rose', role: 'img', 'aria-label': tr('Direction du vent par rapport au navire, nord en haut', 'Wind direction against the ship, north up') });
  svg.append(svgEl('circle', { r: 45, class: 'rose-ring' }));
  for (let a = 0; a < 360; a += 10) svg.append(svgEl('path', { d: `M0 -45V${a % 90 ? -42 : -38}`, class: 'tick', transform: `rotate(${a})` }));
  [['N', 0, -50], ['E', 54, 4], ['S', 0, 58], [tr('O', 'W'), -54, 4]].forEach(([l, x, y]) => svg.append(svgEl('text', { x, y, 'text-anchor': 'middle' }, l)));
  if (course !== null) {
    // Seen from above: the hull and its five wings.
    svg.append(svgEl('g', { transform: `rotate(${course})` },
      svgEl('path', { d: 'M0 -28C5 -20 6.5 -11 6.5 -2V25Q0 27.5 -6.5 25V-2C-6.5 -11 -5 -20 0 -28z', class: 'rose-hull' }),
      svgEl('path', { d: [-12, -4, 4, 12, 20].map((y) => `M-4 ${y}H4`).join(''), class: 'rose-wings' })));
  }
  svg.append(svgEl('path', { d: 'M0 -31L-6 -44H-1.5V-57H1.5V-44H6z', class: 'rose-wind', transform: `rotate(${windDir})` }));
  return svg;
}
