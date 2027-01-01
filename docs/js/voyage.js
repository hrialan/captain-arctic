// What can be deduced from the track: estimated position, journey north, logbook. Pure functions.
import { distanceNm, findPort, isStill } from './geo.js';
import { locale, placeName, tr } from './i18n.js';

// Likely sea route to the Arctic round the Cape of Good Hope. Only named stops can match a destination.
const CHAIN = [
  ['Port-Louis', -20.15, 57.45], [null, -20.55, 55.6], [null, -26.6, 46], ['Durban', -29.87, 31.1], [null, -31.8, 30.3], [null, -34.6, 26],
  [null, -35.4, 20], [null, -34.6, 17.9], ['Le Cap', -33.9, 18.2], [null, -17, 5], [null, 3, -13], ['Dakar', 14.7, -17.9], [null, 21, -18.6], ['Las Palmas', 28.3, -15.2],
  [null, 36, -11.2], [null, 43.4, -10.2], [null, 48.6, -8.5], [null, 51.2, -11.6], [null, 55.5, -11], [null, 59.6, -6.5], [null, 63, 3],
  [null, 67.2, 9.6], [null, 69.6, 15.4], [null, 70.35, 18.6], ['Tromsø', 69.75, 19.05],
].map(([name, lat, lon]) => ({ name, lat, lon }));

const cumulative = CHAIN.reduce((acc, p, i) => [...acc, i ? acc[i - 1] + distanceNm(CHAIN[i - 1], p) : 0], []);
const TOTAL = cumulative.at(-1);
const nodeAt = (name) => cumulative[CHAIN.findIndex((p) => p.name === name)];

/** Point at a distance (nm) along the chain. */
export function chainPoint(nm) {
  const d = Math.max(0, Math.min(TOTAL, nm));
  let i = 1;
  while (i < CHAIN.length - 1 && cumulative[i] < d) i++;
  const a = CHAIN[i - 1], b = CHAIN[i];
  const f = (d - cumulative[i - 1]) / (cumulative[i] - cumulative[i - 1]);
  return { lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f };
}

/** Points of the chain between two distances, both ends included. */
export function chainBetween(from, to) {
  return [chainPoint(from), ...CHAIN.filter((_, i) => cumulative[i] > from && cumulative[i] < to), chainPoint(to)];
}

/** Closest place on the chain: { along, off } in nm. */
export function locate(p) {
  let best = { along: 0, off: Infinity };
  for (let nm = 0; nm <= TOTAL; nm += 5) {
    const off = distanceNm(p, chainPoint(nm));
    if (off < best.off) best = { along: nm, off };
  }
  return best;
}

export const SILENCE_S = 3 * 3600; // beyond this gap, the route between two signals is a guess
const ways = new WeakMap();

/** Way from a signal to the next: a straight line, or the likely sea route after a long silence, so as not to cross land. */
export function wayBetween(a, b) {
  if (b.t - a.t <= SILENCE_S || distanceNm(a, b) < 30) return [a, b];
  const known = ways.get(b);
  if (known?.[0] === a) return known;
  const from = locate(a), to = locate(b), low = Math.min(from.along, to.along) + 15, high = Math.max(from.along, to.along) - 15;
  const nodes = from.off > 200 || to.off > 200 ? [] : CHAIN.filter((_, i) => cumulative[i] > low && cumulative[i] < high);
  if (to.along < from.along) nodes.reverse();
  const way = [a, ...nodes, b];
  ways.set(b, way);
  return way;
}

const lengthNm = (path) => path.slice(1).reduce((sum, p, i) => sum + distanceNm(path[i], p), 0);

/** Distance sailed through a list of signals. */
export const sailedNm = (points) => points.slice(1).reduce((sum, p, i) => sum + lengthNm(wayBetween(points[i], p)), 0);

/** The journey to Tromsø, or null once the ship is north or away from the expected route. */
export function journey(p) {
  const { along, off } = locate(p);
  if (off > 350 || along > TOTAL - 60) return null;
  return {
    along, total: TOTAL, left: TOTAL - along,
    stops: CHAIN.flatMap((c, i) => (c.name ? [{ name: c.name, at: cumulative[i] }] : [])),
  };
}

const ESTIMATE_AFTER_S = 2 * 3600;
const ESTIMATE_MAX_S = 12 * 86400;

/**
 * Where the ship should be if it kept its last speed towards the port it announced.
 * Null when that would be a wild guess.
 */
export function estimate(last, destination, t) {
  const port = findPort(destination);
  const age = t - last.t;
  const goal = port ? nodeAt(port.name) : undefined;
  if (goal === undefined || age < ESTIMATE_AFTER_S || age > ESTIMATE_MAX_S || !(last.sog >= 3)) return null;
  const { along, off } = locate(last);
  if (off > 200 || goal <= along) return null;
  const reached = along + (last.sog * age) / 3600;
  const arrived = reached >= goal;
  const at = Math.min(reached, goal);
  const p = chainPoint(at), ahead = chainPoint(Math.min(at + 5, TOTAL)), behind = chainPoint(at - 5);
  const [a, b] = arrived ? [behind, p] : [p, ahead];
  const cog = (Math.atan2((b.lon - a.lon) * Math.cos((p.lat * Math.PI) / 180), b.lat - a.lat) * 180) / Math.PI;
  return { ...p, cog: Math.round(cog + 360) % 360, sailed: at - along, arrived, port, path: [last, ...chainBetween(along, at).slice(1)] };
}

/**
 * True once the ship has called at the port it announces and sailed away: crews often change the destination late.
 * An arrival time still to come means that it is on its way back there, as on a round trip.
 */
export function leftPort(points, port, eta) {
  const last = points.at(-1);
  if (!port || distanceNm(last, port) < 5 || parseEta(eta, last.t)) return false;
  return points.some((p) => last.t - p.t < 20 * 86400 && distanceNm(p, port) < 3);
}

/** First part of a path, up to the fraction f of its length: { path, cog }. */
export function partOf(path, f) {
  let left = f * lengthNm(path);
  const done = [path[0]];
  let cog = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], nm = distanceNm(a, b), k = nm ? Math.min(1, left / nm) : 1;
    const p = { lat: a.lat + (b.lat - a.lat) * k, lon: a.lon + (b.lon - a.lon) * k };
    if (nm) cog = ((Math.atan2((b.lon - a.lon) * Math.cos((p.lat * Math.PI) / 180), b.lat - a.lat) * 180) / Math.PI + 360) % 360;
    done.push(p);
    left -= nm;
    if (left <= 0) break;
  }
  return { path: done, cog };
}

/** AIS arrival time, "MM-DD HH:MM" in UTC without a year: the first one after the last signal. */
export function parseEta(text, after) {
  const m = /^(\d\d)-(\d\d) (\d\d):(\d\d)$/.exec(text ?? '');
  if (!m) return null;
  const [month, day, hour, minute] = m.slice(1).map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null;
  const year = new Date(after * 1000).getUTCFullYear();
  for (const y of [year, year + 1]) {
    const t = Date.UTC(y, month - 1, day, hour, minute) / 1000;
    // The field is typed by hand: an old arrival time left in place must not become "next year".
    if (t >= after) return t - after < 90 * 86400 ? t : null;
  }
  return null;
}

/* ---------- Logbook ---------- */

const LINES = [
  [66.56, 'le cercle polaire arctique', 'the Arctic Circle'], [23.44, 'le tropique du Cancer', 'the Tropic of Cancer'], [0, 'l’équateur', 'the Equator'],
  [-23.44, 'le tropique du Capricorne', 'the Tropic of Capricorn'], [80, 'le 80ᵉ parallèle nord', '80° north'],
];
const LANDMARKS = [ // name after "près", name in English, position, radius in nautical miles
  ['de La Réunion', 'Réunion', -21.13, 55.53, 45], ['de Madagascar', 'Madagascar', -25.6, 45.1, 130],
  ['du cap des Aiguilles', 'Cape Agulhas', -34.83, 20, 90], ['du cap de Bonne-Espérance', 'the Cape of Good Hope', -34.36, 18.47, 50],
  ['des îles du Cap-Vert', 'Cape Verde', 16, -24, 150], ['des îles Canaries', 'the Canary Islands', 28.3, -16, 90],
  ['du cap Finisterre', 'Cape Finisterre', 42.9, -9.3, 90], ['d’Ouessant', 'Ushant', 48.46, -5.1, 90], ['des îles Féroé', 'the Faroe Islands', 62, -7, 90],
  ['des îles Lofoten', 'the Lofoten Islands', 68.2, 13.8, 60], ['de l’île aux Ours', 'Bear Island', 74.4, 19, 50],
];
const PLACES = [['Port-Louis', -20.15, 57.49], ['Durban', -29.87, 31.05], ['Le Cap', -33.9, 18.43], ['Dakar', 14.68, -17.42],
  ['Las Palmas', 28.14, -15.41], ['Brest', 48.38, -4.49], ['Bergen', 60.4, 5.31], ['Bodø', 67.28, 14.38], ['Tromsø', 69.65, 18.96],
  ['Longyearbyen', 78.23, 15.6], ['Constable Point', 70.75, -22.65]].map(([name, lat, lon]) => ({ name, lat, lon }));
const placeOf = (p) => PLACES.find((q) => distanceNm(p, q) < 12)?.name ?? null;

const departure = (from) => (from ? tr(`Quitte ${from}`, `Leaves ${placeName(from)}`) : tr('Reprend la mer', 'Sets sail again'));

function passages(points, first) {
  const events = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    for (const [lat, fr, en] of LINES) {
      if ((a.lat - lat) * (b.lat - lat) >= 0) continue;
      // The line was crossed between two signals, sometimes days apart.
      const way = wayBetween(a, b), k = way.findIndex((p, n) => n && (way[n - 1].lat - lat) * (p.lat - lat) <= 0);
      const before = way[k - 1], part = (lat - before.lat) / (way[k].lat - before.lat);
      const f = (lengthNm(way.slice(0, k)) + distanceNm(before, way[k]) * part) / lengthNm(way), guessed = b.t - a.t > 12 * 3600;
      const heading = b.lat > a.lat ? tr('Cap au nord', 'Heading north') : tr('Cap au sud', 'Heading south');
      events.push({ index: first + i - 1 + f, t: a.t + (b.t - a.t) * f, title: tr(`Franchit ${fr}`, `Crosses ${en}`), detail: heading + (guessed ? tr(', date estimée', ', estimated date') : '') });
    }
  }
  for (const [fr, en, lat, lon, radius] of LANDMARKS) {
    let best = null;
    points.forEach((p, i) => {
      const d = distanceNm(p, { lat, lon });
      if (d < radius && (!best || d < best.d)) best = { d, i };
    });
    if (best) events.push({ index: first + best.i, t: points[best.i].t, title: tr(`Passe près ${fr}`, `Passes ${en}`), detail: null });
  }
  return events;
}

/** Events read in the track, newest first: { index, t, title, detail }. */
export function logbook(points) {
  const events = [];
  let rest = null; // index of the last point at rest
  points.forEach((p, i) => {
    if (!isStill(p)) return;
    if (rest !== null && i - rest > 1) {
      const leg = points.slice(rest, i + 1);
      const nm = sailedNm(leg);
      if (nm >= 5) {
        const from = placeOf(points[rest]), to = placeOf(p);
        const top = Math.max(...leg.map((q) => q.sog ?? 0));
        const detail = tr(`${Math.round(nm)} milles, ${top.toLocaleString(locale())} nœuds au plus`, `${Math.round(nm)} nm, top speed ${top.toLocaleString(locale())} knots`);
        if (distanceNm(points[rest], p) < 5) {
          events.push({ index: rest + Math.floor(leg.length / 2), t: points[rest].t, title: from ? tr(`Au large de ${from}`.replace('de Le ', 'du '), `Off ${placeName(from)}`) : tr('Sortie en mer', 'Out at sea'), detail, leg: [rest, i] });
        } else {
          events.push({ index: rest, t: points[rest].t, title: departure(from), detail: null });
          events.push(...passages(leg, rest));
          events.push({ index: i, t: p.t, title: to ? tr(`Arrive à ${to}`.replace('à Le ', 'au '), `Arrives in ${placeName(to)}`) : tr('S’arrête', 'Stops'), detail });
        }
      }
    }
    rest = i;
  });
  if (rest !== null && rest < points.length - 1 && sailedNm(points.slice(rest)) >= 5) {
    const from = placeOf(points[rest]);
    events.push({ index: rest, t: points[rest].t, title: departure(from), detail: null });
    events.push(...passages(points.slice(rest), rest));
  }
  // An arrival and the next departure may come from the same signal: the departure is the newer one.
  return events.reverse().sort((a, b) => b.t - a.t || b.index - a.index);
}

/* ---------- Depth and wind ---------- */

function inRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export const inPolygon = (p, rings) => inRing([p.lon, p.lat], rings[0]) && !rings.slice(1).some((r) => inRing([p.lon, p.lat], r));

/** Depth band under a point, from nested contour polygons: [min, max] in metres. */
export function depthBand(p, contours) {
  const levels = [0, 200, 1000, 2000, 3000, 4000, 5000, 6000];
  let d = 0;
  for (const f of contours.features) if (f.properties.d > d && inPolygon(p, f.geometry.coordinates)) d = f.properties.d;
  return [d, levels[levels.indexOf(d) + 1] ?? null];
}

const BEAUFORT = [[1, 'calme', 'calm'], [3, 'très légère brise', 'light air'], [6, 'légère brise', 'light breeze'], [10, 'petite brise', 'gentle breeze'],
  [16, 'jolie brise', 'moderate breeze'], [21, 'bonne brise', 'fresh breeze'], [27, 'vent frais', 'strong breeze'], [33, 'grand frais', 'near gale'],
  [40, 'coup de vent', 'gale'], [47, 'fort coup de vent', 'strong gale'], [55, 'tempête', 'storm'], [63, 'violente tempête', 'violent storm']];
export function beaufort(knots) {
  const i = BEAUFORT.findIndex(([below]) => Math.round(knots) <= below - (below === 1 ? 1 : 0));
  return i < 0 ? { force: 12, name: tr('ouragan', 'hurricane') } : { force: i, name: tr(BEAUFORT[i][1], BEAUFORT[i][2]) };
}
