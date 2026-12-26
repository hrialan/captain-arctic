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

/** Small sheet, cut to a part of the scene. */
export function patch(className, x, y, width, height, ...children) {
  const e = svgEl('svg', { viewBox: `${x} ${y} ${width} ${height}`, class: `layer patch ${className}` }, ...children);
  for (const [name, value] of Object.entries({ x, y, w: width, h: height })) e.style.setProperty(`--${name}`, value);
  return e;
}

/**
 * Sheet that slides to the left without end: its drawing repeats every `period`. It is cut to what can be seen,
 * because Safari paints very wide layers tile by tile, and a late tile shows up as a square.
 */
export function slidingLayer(className, period, top, bottom, ...children) {
  const e = patch(`sliding ${className}`, -2, top, 480 + period + 4, bottom - top, ...children);
  e.style.setProperty('--shift', period);
  return e;
}
