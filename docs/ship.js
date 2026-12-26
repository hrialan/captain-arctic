import { svgEl } from './dom.js';

/** Side view of the ship, bow to the right. One unit is one metre; the waterline is y = 0. */
export function drawShip() {
  const g = svgEl('g', { class: 'ship' });
  const add = (name, attrs) => g.append(svgEl(name, attrs));
  // Wings: 35 m above the deck, solar panels as a fine grid.
  for (let i = 0; i < 5; i++) {
    const x = 6 + i * 9.2;
    add('path', { d: `M${x} -10.5V-41.5Q${x + 0.4} -45.5 ${x + 5} -46Q${x + 6.4} -43 ${x + 6.4} -39V-10.5z`, class: 'wing' });
    for (let y = -14; y > -41; y -= 3.4) add('path', { d: `M${x} ${y}h6.4`, class: 'panel' });
    add('path', { d: `M${x + 3.2} -10.5V-42`, class: 'panel' });
    add('rect', { x: x + 1.7, y: -10.6, width: 3, height: 3.4, class: 'collar' });
  }
  // Decks and bridge, forward of the wings.
  add('path', { d: 'M3 -7.2V-8.6H50V-13.4H60.5L62.5 -8.6V-6.5H3z', class: 'deck' });
  add('path', { d: 'M51.5 -13.4L52.3 -16.4H59L60 -13.4z', class: 'deck' });
  add('path', { d: 'M55.4 -16.4V-24.4M57.4 -16.4V-20M54.2 -19.2H58.6M54.6 -21.6H56.2', class: 'mast' });
  add('rect', { x: 52, y: -12.4, width: 8.4, height: 1.5, class: 'window' });
  add('ellipse', { cx: 48, cy: -9.1, rx: 2.9, ry: 1.3, class: 'collar' });
  // Hull.
  add('path', { d: 'M0 -7.4H58Q65 -8 70 -10Q67.6 -4.4 64.6 1.6H3.4Q0.8 -2 0 -7.4z', class: 'hull' });
  add('path', { d: 'M1.6 -2H66.5L64.6 1.6H3.4Q2.2 0 1.6 -2z', class: 'keel' });
  for (let i = 0; i < 9; i++) add('circle', { cx: 9 + i * 5.2, cy: -4.7, r: 0.62, class: 'window' });
  return g;
}
