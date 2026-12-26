// Arrival from space, on the first visit: the route draws itself from the ship to the Arctic on the turning
// globe, then the camera dives to the ship. index.html decides whether to play it and hides the page meanwhile.
import { $, nf } from './dom.js';

const DRAW_MS = 3200, DIVE_MS = 2600;
const FAR = 0.02, NEAR = 0.32; // extra zoom at the start and once over the Arctic
const root = document.documentElement;
const clamp = (v) => Math.max(0, Math.min(1, v));
const ease = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
const mix = (a, b, f) => a + (b - a) * f;

const READ_MS = 2800, FOUND_MS = 1500; // time to read the waiting screen, and the position once it is found

export const introWanted = () => root.classList.contains('intro');

/** Zoom at which the whole Earth fits. MapLibre enlarges the globe away from the equator: this makes up for it. */
export function globeZoom(map, lat) {
  const { clientWidth, clientHeight } = map.getContainer();
  return Math.log2((Math.min(clientWidth, clientHeight) / 215) * Math.cos((lat * Math.PI) / 180));
}

let found = 0;

/** Tells on the waiting screen that the ship was found, and where it is going. */
export function introFound(text) {
  if (!introWanted() || found) return;
  found = performance.now();
  $('intro-status').textContent = text.replace(/(\d) (?=\p{L})/gu, '$1\u00a0'); // numbers stay with their unit
  $('intro').classList.add('found');
}

// While waiting, a touch opens the page at once.
if (introWanted()) {
  const open = () => { if (!root.classList.contains('arriving')) endIntro(); };
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, open, { once: true });
}

/** Shows the page. */
export function endIntro() {
  root.classList.remove('intro', 'arriving');
  root.classList.add('intro-done');
}

/**
 * from: position of the ship; miles: length of the route left; draw(f): shows this part of the route;
 * fade(f): dims the bright line of the route;
 * target: { center: [lon, lat], zoom } of the usual view. Resolves when the camera is there.
 */
export async function playIntro(map, { from, miles, draw, fade, target }) {
  const south = { lon: from.lon + 14, lat: clampLat(from.lat + 8) }, north = { lon: 4, lat: 48 };
  const size = (lat, k = 0) => globeZoom(map, lat) + k;
  let drawn = 0, start = null, skipped = null, frame, frames = 0;
  map.jumpTo({ center: [south.lon, south.lat], zoom: size(south.lat, FAR) });
  draw(0);
  fade(1);
  // Start only with a complete Earth on screen.
  await Promise.race([map.once('idle'), new Promise((r) => { setTimeout(r, 2500); })]);
  await new Promise((r) => { setTimeout(r, Math.max(READ_MS, found + FOUND_MS) - performance.now()); });
  if (!introWanted()) { // too late: the page is already visible
    draw(1);
    fade(0);
    map.jumpTo(target);
    return;
  }
  $('intro').classList.add('on');
  root.classList.add('arriving');

  return new Promise((resolve) => {
    const finish = () => {
      cancelAnimationFrame(frame);
      for (const type of ['pointerdown', 'keydown', 'wheel']) removeEventListener(type, skip);
      document.removeEventListener('visibilitychange', finish);
      draw(1);
      fade(0);
      map.jumpTo(target);
      endIntro();
      resolve();
    };
    // A touch goes straight to the dive, from wherever the camera is.
    const skip = () => { skipped ??= performance.now(); };
    const step = (t) => {
      start ??= t;
      // On a device that cannot keep up, a jerky arrival is worse than none.
      frames++;
      if (!step.checked && t - start > 900) {
        step.checked = true;
        if (frames < 9 && root.dataset.arrival !== 'asked') return finish();
      }
      const time = skipped === null ? t - start : Math.max(DRAW_MS, t - start) + (t - skipped) * 1.5;
      if (time >= DRAW_MS + DIVE_MS) return finish();
      const f = ease(clamp(time / DRAW_MS)), dive = clamp((time - DRAW_MS) / DIVE_MS);
      if (dive === 0 || !step.top) {
        if (t - drawn > 45) { // the line does not need every frame
          drawn = t;
          draw(f);
        }
        $('intro-miles').textContent = nf(Math.round((miles * f) / 10) * 10);
        step.top = null;
      }
      if (dive === 0) {
        const lat = mix(south.lat, north.lat, f);
        map.jumpTo({ center: [mix(south.lon, north.lon, f), lat], zoom: size(lat, mix(FAR, NEAR, f)) });
      } else {
        if (!step.top) {
          const c = map.getCenter();
          step.top = { lon: c.lng, lat: c.lat, k: map.getZoom() - size(c.lat) };
          draw(1);
          $('intro').classList.remove('on');
        }
        const move = ease(clamp(dive * 1.15)), lat = mix(step.top.lat, target.center[1], move);
        // The apparent height goes down steadily, whatever the latitude.
        const apparent = mix(size(0, step.top.k), target.zoom - Math.log2(Math.cos((target.center[1] * Math.PI) / 180)), ease(dive));
        map.jumpTo({ center: [mix(step.top.lon, target.center[0], move), lat], zoom: apparent + Math.log2(Math.cos((lat * Math.PI) / 180)) });
        fade(clamp(1 - dive * 1.6));
        if (dive > 0.55 && !step.landed) {
          step.landed = true;
          endIntro();
        }
      }
      frame = requestAnimationFrame(step);
    };
    for (const type of ['pointerdown', 'keydown', 'wheel']) addEventListener(type, skip, { passive: true });
    document.addEventListener('visibilitychange', finish, { once: true });
    frame = requestAnimationFrame(step);
  });
}

function clampLat(lat) { return Math.max(-35, Math.min(55, lat)); }
