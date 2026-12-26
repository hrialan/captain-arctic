import { locale } from './i18n.js';

export const $ = (id) => document.getElementById(id);
export const svgEl = (name, attrs = {}, ...children) => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...children);
  return e;
};
export const el = (name, text, className) => {
  const e = document.createElement(name);
  if (text !== undefined && text !== null) e.textContent = text;
  if (className) e.className = className;
  return e;
};
export const nf = (v, digits = 0) => v.toLocaleString(locale(), { maximumFractionDigits: digits }).replace('-', '−');
export const date = (t, options) => new Date(t * 1000).toLocaleString(locale(), options);
export const DAY_TIME = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };

/**
 * One transparent sheet of the scene. Whatever moves gets its own sheet: the browser then slides a finished
 * picture instead of drawing the whole scene again 60 times a second, which small phones cannot afford.
 */
export const layer = (className, ...children) => svgEl('svg', { viewBox: '0 0 480 320', class: `layer ${className}` }, ...children);

/**
 * Sheet that slides to the left without end: its drawing repeats every `period`. It is cut to what can be seen,
 * because Safari paints very wide layers tile by tile, and a late tile shows up as a square.
 */
export function slidingLayer(className, period, top, bottom, ...children) {
  const x = -2, width = 480 + period + 4, height = bottom - top;
  const e = svgEl('svg', { viewBox: `${x} ${top} ${width} ${height}`, class: `layer sliding ${className}` }, ...children);
  for (const [name, value] of Object.entries({ x, y: top, w: width, h: height, shift: period })) e.style.setProperty(`--${name}`, value);
  return e;
}
