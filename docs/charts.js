import { date, el, nf, svgEl } from './dom.js';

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
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${height}`, class: 'plot', role: 'img', tabindex: 0, 'aria-label': `${title}. Flèches du clavier pour lire les valeurs.` });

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
    svg.append(svgEl('text', { x: x(i), y: height - 5, 'text-anchor': 'middle' }, h === 0 ? date(t, { weekday: 'short' }) : '12 h'));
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
    readout.textContent = `${date(times[i], { weekday: 'short', hour: '2-digit' })} : ${lines.map((l) => (typeof l.values[i] === 'number' ? `${lines.length > 1 ? `${l.label.toLowerCase()} ` : ''}${nf(l.values[i], digits)}` : '–')).join(', ')} ${unit}`;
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

/** Sun height over 24 hours around now. */
export function sunChart(svg, curve, altitude) {
  const y = (a) => 62 - a * (a > 0 ? 0.6 : 0.42);
  const x = (i) => (i / (curve.length - 1)) * 400;
  const path = curve.map((a, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(a).toFixed(1)}`).join('');
  svg.replaceChildren(
    svgEl('path', { d: 'M0 62H400', class: 'horizon' }),
    svgEl('path', { d: path, class: 'sun-path' }),
    svgEl('circle', { cx: 200, cy: y(altitude), r: 8, class: altitude > -0.8 ? 'sun-now' : 'sun-now down' }),
    svgEl('text', { x: 0, y: 118 }, 'il y a 12 h'), svgEl('text', { x: 200, y: 118, 'text-anchor': 'middle' }, 'maintenant'),
    svgEl('text', { x: 400, y: 118, 'text-anchor': 'end' }, 'dans 12 h'),
  );
}

/** Wind direction against the ship, north up. */
export function windRose(windDir, course) {
  const svg = svgEl('svg', { viewBox: '-58 -58 116 116', class: 'rose', role: 'img', 'aria-label': 'Direction du vent par rapport au navire, nord en haut' });
  for (let a = 0; a < 360; a += 15) svg.append(svgEl('path', { d: `M0 -44V${a % 90 ? -40 : -36}`, class: 'tick', transform: `rotate(${a})` }));
  svg.append(svgEl('text', { y: -48, 'text-anchor': 'middle' }, 'N'));
  if (course !== null) svg.append(svgEl('path', { d: 'M0 -27C6 -18 7 -8 7 2V24H-7V2C-7 -8 -6 -18 0 -27z', class: 'rose-hull', transform: `rotate(${course})` }));
  svg.append(svgEl('path', { d: 'M0 -31L-6 -44H-1.5V-57H1.5V-44H6z', class: 'rose-wind', transform: `rotate(${windDir})` }));
  return svg;
}
