// Pure helpers: geometry, sun position and wording. No DOM.
import { tr } from './i18n.js';

const RAD = Math.PI / 180;

export function distanceNm(a, b) {
  const h = Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 +
    Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lon - a.lon) * RAD) / 2) ** 2;
  return 2 * 3440.065 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Point where the sun is overhead, at unix time t (about 0.1 degree accurate). */
export function subsolar(t) {
  const d = t / 86400 - 10957.5; // days since J2000
  const g = (357.529 + 0.98560028 * d) * RAD;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = 23.439 * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)) / RAD;
  const gmst = (18.697374558 + 24.06570982441908 * d) * 15;
  const lon = ((((ra - gmst + 180) % 360) + 360) % 360) - 180;
  return { lat: Math.asin(Math.sin(e) * Math.sin(L)) / RAD, lon };
}

export function sunAltitude(t, p) {
  const s = subsolar(t);
  return Math.asin(Math.sin(p.lat * RAD) * Math.sin(s.lat * RAD) +
    Math.cos(p.lat * RAD) * Math.cos(s.lat * RAD) * Math.cos((p.lon - s.lon) * RAD)) / RAD;
}

export const lightAt = (alt) => (alt > -0.8 ? 'day' : alt > -12 ? 'twilight' : 'night');

/** Line where the sun is at this altitude: a circle around the midnight point, without a jump at the date line. */
function sunLine(t, altitude) {
  const s = subsolar(t), radius = (90 + altitude) * RAD;
  const lat0 = -s.lat * RAD, lon0 = s.lon + 180;
  const from = s.lat > 0 ? 180 : 0; // start towards the dark pole: lines around it are then centred on midnight
  const at = (turn, previous) => {
    const b = from + turn;
    const sin = Math.sin(lat0) * Math.cos(radius) + Math.cos(lat0) * Math.sin(radius) * Math.cos(b * RAD);
    let lon = lon0 + Math.atan2(Math.sin(b * RAD) * Math.sin(radius) * Math.cos(lat0), Math.cos(radius) - Math.sin(lat0) * sin) / RAD;
    if (previous) lon -= 360 * Math.round((lon - previous[0]) / 360);
    return [lon, Math.asin(Math.max(-1, Math.min(1, sin))) / RAD];
  };
  const points = [at(0)];
  for (let b = 0; b < 360;) {
    let step = 2, next = at(b + step, points.at(-1));
    // Close to a pole, the longitude turns quickly: take smaller steps.
    while (step > 0.02 && Math.abs(next[0] - points.at(-1)[0]) > 4) next = at(b + (step /= 2), points.at(-1));
    points.push(next);
    b += step;
  }
  // True when the line goes all the way round a pole instead of closing on itself.
  return { points, round: Math.abs(points.at(-1)[0] - points[0][0]) > 180, pole: s.lat > 0 ? -90 : 90 };
}

/** Outline of the area darker than a sun line. */
function outline({ points, round, pole }) {
  if (!round) return [...points.slice(0, -1), points[0]];
  const first = points[0][0], end = points.at(-1)[0];
  return [...points, ...Array.from({ length: 37 }, (_, k) => [end + ((first - end) * k) / 36, pole]), points[0]];
}

const area = (rings, k) => ({ type: 'Feature', properties: { k }, geometry: { type: 'Polygon', coordinates: rings } });

/** Side of the Earth where the sun is lower than `altitude` degrees. */
export const nightPolygon = (t, altitude = 0) => area([outline(sunLine(t, altitude))], 1);

const middle = (ring) => (Math.min(...ring.map(([lon]) => lon)) + Math.max(...ring.map(([lon]) => lon))) / 2;

/** Twilight in thin bands side by side, from sunset (k near 0) to full night (k = 1). */
export function nightShade(t) {
  const STEPS = 36, DARK = -18;
  const lines = Array.from({ length: STEPS + 1 }, (_, i) => sunLine(t, (DARK * i) / STEPS));
  const bands = lines.slice(1).map((inner, i) => {
    const outer = lines[i], k = (i + 0.5) / STEPS;
    if (outer.round && inner.round) return area([[...outer.points, ...inner.points.slice().reverse(), outer.points[0]]], k);
    const ring = outline(outer);
    const hole = outline(inner), shift = 360 * Math.round((middle(ring) - middle(hole)) / 360);
    return area([ring, hole.map(([lon, lat]) => [lon + shift, lat])], k);
  });
  return { type: 'FeatureCollection', features: [...bands, area([outline(lines[STEPS])], 1)] };
}

/** Sunrises and sunsets in a list of sun altitudes, one every 10 minutes: { at: position in the list, t, up }. */
export function sunEvents(curve, start) {
  const events = [];
  for (let i = 1; i < curve.length; i++) {
    const a = curve[i - 1] + 0.8, b = curve[i] + 0.8;
    if (a < 0 === b < 0) continue;
    const at = i - 1 + a / (a - b);
    events.push({ at, t: start + at * 600, up: b >= 0 });
  }
  return events;
}

export function formatPosition({ lat, lon }) {
  const one = (v, pos, neg) => {
    const min = Math.round(Math.abs(v) * 600) / 10;
    const deg = Math.floor(min / 60);
    return `${deg}° ${(min - deg * 60).toFixed(1).replace('.', tr(',', '.'))}′ ${v >= 0 ? pos : neg}`;
  };
  return `${one(lat, 'N', 'S')}, ${one(lon, 'E', tr('O', 'W'))}`;
}

const POINTS_EN = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const POINTS = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'];
const compass = (deg) => tr(POINTS, POINTS_EN)[Math.round(deg / 45) % 8];

/** "sud-ouest" -> "SO" */
export const compassShort = (deg) => compass(deg).split('-').map((w) => w[0].toUpperCase()).join('');

export const windFrom = (deg) => {
  const p = compass(deg);
  if (tr(false, true)) return `from the ${p}`;
  return /^[eo]/.test(p) ? `d’${p}` : `de ${p}`;
};

/** How the true wind meets the ship, from its direction and the ship's course. */
export function pointOfSail(windDir, course) {
  const a = Math.abs(((windDir - course + 540) % 360) - 180);
  if (a < 35) return tr('de face', 'from ahead');
  if (a < 75) return tr('de trois quarts avant', 'on the bow');
  if (a < 110) return tr('par le travers', 'on the beam');
  if (a < 155) return tr('de trois quarts arrière', 'on the quarter');
  return tr('en poupe', 'from astern');
}

export function ago(seconds) {
  const m = Math.max(0, Math.round(seconds / 60));
  if (m < 2) return tr('à l’instant', 'just now');
  if (m < 60) return tr(`il y a ${m} min`, `${m} min ago`);
  const h = Math.round(m / 60);
  if (h < 48) return tr(`il y a ${h} h`, `${h} h ago`);
  return tr(`il y a ${Math.round(h / 24)} jours`, `${Math.round(h / 24)} days ago`);
}

// Ports the crew may type in the AIS "destination" field, which is free text.
const PORTS = [
  [/DURBAN|ZA ?DUR/, 'Durban', -29.87, 31.05],
  [/CAPE ?TOWN|ZA ?CPT/, 'Le Cap', -33.9, 18.43],
  [/RICHARDS/, 'Richards Bay', -28.8, 32.08],
  [/WALVIS/, 'Walvis Bay', -22.95, 14.5],
  [/PORT ?LOUIS|MU ?PLU/, 'Port-Louis', -20.15, 57.49],
  [/MINDELO/, 'Mindelo', 16.89, -25.0],
  [/DAKAR/, 'Dakar', 14.68, -17.42],
  [/LAS ?PALMAS/, 'Las Palmas', 28.14, -15.41],
  [/LISBO/, 'Lisbonne', 38.7, -9.15],
  [/BREST/, 'Brest', 48.38, -4.49],
  [/LORIENT/, 'Lorient', 47.73, -3.36],
  [/MALO/, 'Saint-Malo', 48.64, -2.02],
  [/NAZAIRE/, 'Saint-Nazaire', 47.27, -2.2],
  [/BERGEN/, 'Bergen', 60.4, 5.31],
  [/BOD[OØ]/, 'Bodø', 67.28, 14.38],
  [/SVOLV/, 'Svolvær', 68.23, 14.57],
  [/TROMS|NO ?TOS/, 'Tromsø', 69.65, 18.96],
  [/LONGYEAR|SJ ?LYR|NO ?LYR/, 'Longyearbyen', 78.23, 15.6],
];

export function findPort(text) {
  const p = PORTS.find(([re]) => re.test((text ?? '').toUpperCase()));
  return p ? { name: p[1], lat: p[2], lon: p[3] } : null;
}

export const isStill = (p) => p.sog !== null && p.sog < 0.5;

/** Index where the current voyage starts: the last time the ship was at rest before `last`. */
export function voyageStart(points) {
  for (let i = points.length - 1; i > 0; i--) if (isStill(points[i])) return i;
  return 0;
}

export function sailedNm(points) {
  let d = 0;
  for (let i = 1; i < points.length; i++) d += distanceNm(points[i - 1], points[i]);
  return d;
}
