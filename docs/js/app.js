import * as maplibregl from '../vendor/maplibre-gl.mjs';
import { drawBlueprint, drawScene } from './scene.js';
import { drawMiniShip } from './ship.js';
import { sunChart, timeChart, windRose } from './charts.js';
import { getLang, locale, placeName, setLang, tr } from './i18n.js';
import { $, DAY_TIME, date, el, nf, svgEl } from './dom.js';
import {
  ago, compassShort, distanceNm, findPort, formatPosition, isStill, lightAt, nightShade,
  pointOfSail, sunAltitude, voyageStart, windFrom, sunEvents,
} from './geo.js';
import { beaufort, chainBetween, depthBand, estimate, journey, leftPort, logbook, parseEta, partOf, sailedNm, SILENCE_S, wayBetween } from './voyage.js';
import { atHour, fetchForecast, fetchWindGrid, TROMSO } from './forecast.js';
import { endIntro, globeZoom, introFound, introWanted, playIntro } from './intro.js';
import { collectionStatus } from './status.js';
import { DEMOS } from './weather-effects.js';
import { WindLayer } from './wind.js';

const TRACK_URL = 'https://raw.githubusercontent.com/hrialan/captain-arctic/data/track.json';
const WEATHER_URL = TRACK_URL.replace('track', 'weather');
const FIRST_TRIP = ['2027-03-02', 'Tromsø']; // first departure of the published calendar
const now = () => Date.now() / 1000;
const isNum = (v) => typeof v === 'number';
const small = matchMedia('(max-width: 860px)');
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const MAP_COLORS = {
  day: { sea: ['#c3dfe1', '#a3cad3', '#8fbdc9', '#7eb0bf', '#6fa3b5', '#6096aa', '#528a9f', '#457d93'], land: '#f3efe4', ice: '#ffffff', shore: '#5f93a3', night: '#12384f', shade: 0.35, route: '#c23c12', ink: '#0d2935', space: '#d5e5e6', wind: '#ffffff' },
  twilight: { sea: ['#7a7bb0', '#666aa3', '#5b5f99', '#51558e', '#474b83', '#3e4278', '#36396d', '#2f3263'], land: '#a596b8', ice: '#e9d9de', shore: '#c4b2cb', night: '#101230', shade: 0.35, route: '#ffb08c', ink: '#fff6ef', space: '#1f2145', wind: '#ffe3d3' },
  night: { sea: ['#2f6a80', '#255a70', '#204f65', '#1b455a', '#173b50', '#133246', '#0f293c', '#0c2233'], land: '#4a7380', ice: '#b7ccd2', shore: '#7ba3ae', night: '#030c15', shade: 0.35, route: '#ff8a5c', ink: '#f2f9f8', space: '#071420', wind: '#bfe6ea' },
};
const REGIONS = [
  ['Océan Indien', -33.5, 52, 'sea'], ['Atlantique Sud', -22, -14, 'sea'], ['Atlantique Nord', 36, -36, 'sea'], ['Mer de Norvège', 67, 1, 'sea'], ['Mer de Barents', 74.5, 38, 'sea'], ['Mer du Groenland', 77, -4, 'sea'],
  ['Madagascar', -19.2, 46.7, 'land'], ['Afrique du Sud', -30.3, 23, 'land'], ['Mozambique', -14.5, 37.5, 'land'], ['Groenland', 73, -40, 'land'], ['Islande', 64.9, -18.6, 'land'], ['Norvège', 61.3, 9, 'land'], ['Sénégal', 14.6, -14.2, 'land'],
];
const DEPTHS = [200, 1000, 2000, 3000, 4000, 5000, 6000];
const PLACES = [
  ['Port-Louis', -20.15, 57.49], ['Durban', -29.87, 31.05], ['Le Cap', -33.9, 18.43], ['Dakar', 14.68, -17.42], ['Brest', 48.38, -4.49],
  ['Tromsø', 69.65, 18.96], ['Longyearbyen', 78.23, 15.6], ['Constable Point', 70.75, -22.65],
];

const state = { points: [], last: null, voyage: null, guess: null, weather: null, kp: null, depth: null };
let map, vessel, logo, ghost, ghostLabel, heardLabel, wind, light = 'day';

async function getJson(url, options) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const knots = (v, digits) => `${nf(v, digits)} ${tr('nœuds', 'knots')}`;
const miles = (nm) => `${nf(nm)} ${tr('milles', 'nm')}`;
const around = (t) => tr(`vers ${date(t, { hour: '2-digit', minute: '2-digit' })} (votre heure)`, `around ${date(t, { hour: '2-digit', minute: '2-digit' })} (your time)`);

/** Best idea of where the ship is now. */
const here = () => state.guess ?? state.last;

/* ---------- Position ---------- */

function renderNow(checked) {
  const { last, voyage, points, guess } = state;
  const age = now() - last.t;
  const still = isStill(last);
  const port = findPort(voyage?.destination);
  const left = leftPort(points, port, voyage?.eta);
  const arrived = port && !left && distanceNm(last, port) < 15;
  const goal = port && placeName(port.name);
  let headline = tr('En mer', 'At sea');
  if (still) headline = voyage?.navStatus === 1 ? tr('Au mouillage', 'At anchor') : tr('À l’arrêt', 'Stopped');
  if (still && arrived) headline = tr(`Arrivé à ${goal}`.replace('à Le ', 'au '), `Arrived in ${goal}`);
  if (!still && port && !arrived && !left) headline = tr(`En route vers ${goal}`, `Bound for ${goal}`);
  if (!still && left) headline = tr(`Parti de ${goal}`.replace('de Le ', 'du '), `Departed ${goal}`);
  $('headline').textContent = headline;
  document.title = `${headline} · Captain Arctic`;

  $('seen').textContent = tr(`Dernier signal ${ago(age)}, le ${date(last.t, DAY_TIME)}.`, `Last signal ${ago(age)}, on ${date(last.t, DAY_TIME)}.`);
  // Positions are collected a few times a day: the ship is silent only if the last check found nothing recent.
  $('silence').hidden = checked - last.t < SILENCE_S;
  $('silence').textContent = still
    ? tr('Le navire n’émet plus ou n’est plus capté depuis.', 'The ship has stopped transmitting, or has not been heard since.')
    : tr('Il est sans doute hors de portée des antennes à terre, ce qui est normal au large.', 'It is probably out of range of shore antennas, which is normal offshore.') +
      (guess ? tr(' Sur la carte, il est placé là où il devrait être s’il a gardé sa vitesse.', ' On the map, it is placed where it should be if it kept its speed.') : '');

  const start = voyageStart(points);
  const stale = age >= SILENCE_S;
  const figures = [];
  const add = (label, value, sub, className) => figures.push([label, value, sub, className]);
  if (!still && last.sog !== null) add(stale ? tr('Dernière vitesse', 'Last speed') : tr('Vitesse', 'Speed'), knots(last.sog, 1), `${nf(last.sog * 1.852)} km/h`);
  if (!still && last.cog !== null) add(stale ? tr('Dernier cap', 'Last course') : tr('Cap', 'Course'), `${last.cog}° ${compassShort(last.cog)}`);
  if (!still) {
    const nm = sailedNm([...points.slice(start), last]);
    add(`${tr('Depuis le', 'Since')} ${date(points[start].t, { day: 'numeric', month: 'short' })}`, miles(nm), `${nf(nm * 1.852)} km${stale ? tr(', avant le silence', ', before going silent') : ''}`);
  }
  if (port && !arrived && !left) {
    const nm = distanceNm(here(), port);
    add(tr(`${goal} à vol d’oiseau`, `Distance to ${goal}`), `${guess ? '≈ ' : ''}${miles(nm)}`, `${nf(nm * 1.852)} km`);
    const eta = parseEta(voyage.eta, last.t);
    if (eta) add(tr('Arrivée annoncée', 'Announced arrival'), date(eta, { day: 'numeric', month: 'short' }), around(eta));
  }
  if (state.depth) {
    const [min, max] = depthBand(here(), state.depth);
    add(tr('Fond sous la coque', 'Depth below'), !min ? tr('moins de 200 m', 'under 200 m') : max ? tr(`${nf(min)} à ${nf(max)}\u00a0m`, `${nf(min)}–${nf(max)}\u00a0m`) : tr(`plus de ${nf(min)} m`, `over ${nf(min)} m`));
  }
  add(tr('Dernière position', 'Last position'), formatPosition(last), null, 'wide');
  document.body.classList.toggle('fresh', !stale);
  $('figures').replaceChildren(...figures.map(([k, v, sub, c]) => {
    const div = el('div', null, c), dd = el('dd', v);
    if (sub) dd.append(el('small', sub));
    div.append(el('dt', k), dd);
    return div;
  }));
}

/* ---------- Journey north ---------- */

const plural = (n, word) => `${nf(n)} ${word}${n > 1 ? 's' : ''}`;

function renderJourney() {
  const { last, guess } = state;
  const j = journey(last);
  $('journey').hidden = !j;
  if (!j) return;
  const at = j.along + (guess?.sailed ?? 0);
  const left = Math.round((j.total - at) / 50) * 50;
  const days = Math.ceil((Date.parse(`${FIRST_TRIP[0]}T00:00:00Z`) / 1000 - now()) / 86400);
  const speed = last.sog >= 3 ? last.sog : 9;
  const sailing = Math.round(left / speed / 24);
  $('journey-text').textContent = tr(
    `Environ ${nf(left)} milles séparent encore le navire de ${FIRST_TRIP[1]}, soit ${plural(sailing, 'jour')} de mer à ${knots(speed, 1)}.`,
    `About ${nf(left)} nautical miles still separate the ship from ${FIRST_TRIP[1]}: ${plural(sailing, 'day')} at sea at ${knots(speed, 1)}.`) +
    (days > 0 ? tr(` Sa première expédition y commence dans ${plural(days, 'jour')}.`, ` Its first expedition starts there in ${plural(days, 'day')}.`) : '');

  const pct = (nm) => `${((nm / j.total) * 100).toFixed(2)}%`;
  const bar = (className, left, width) => {
    const e = el('div', null, className);
    Object.assign(e.style, { left, width });
    return e;
  };
  const parts = [el('div', null, 'rail'), bar('done', '0', pct(j.along))];
  if (guess) parts.push(bar('guess', pct(j.along), pct(guess.sailed)));
  const port = findPort(state.voyage?.destination), next = leftPort(state.points, port, state.voyage?.eta) ? null : port?.name;
  j.stops.forEach((s, i) => {
    if (s.name === 'Las Palmas' || (small.matches && s.name === 'Le Cap')) return; // labels would collide
    const e = el('div', null, `stop${s.at <= at ? ' passed' : ''}${i === 0 ? ' first' : ''}${s.name === 'Durban' ? ' above' : ''}${i === j.stops.length - 1 ? ' last' : ''}${s.name === next ? ' next' : ''}`);
    e.style.left = pct(s.at);
    e.append(el('span', placeName(s.name)));
    parts.push(e);
  });
  $('progress').replaceChildren(...parts);
}

/* ---------- Light and scene ---------- */

function paintBrowserBar() {
  if (introWanted()) return; // the sky of the arrival is black
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue('--paper').trim();
}

function renderLight() {
  const p = here(), t = now();
  const altitude = sunAltitude(t, p);
  light = lightAt(altitude);
  document.documentElement.dataset.light = light;
  paintBrowserBar();

  const start = t - 12 * 3600;
  const curve = Array.from({ length: 145 }, (_, i) => sunAltitude(start + i * 600, p));
  const max = Math.max(...curve), min = Math.min(...curve);
  const clock = (up) => {
    const next = sunEvents(curve, start).find((e) => e.up === up && e.t > t);
    return next ? around(next.t) : tr('dans moins de 12 heures', 'within 12 hours');
  };
  let text;
  if (min > -0.8) text = tr('Le soleil de minuit : il ne se couche pas.', 'Midnight sun: it never sets.');
  else if (max < -0.8) text = tr('La nuit polaire : le soleil ne se lève pas.', 'Polar night: the sun does not rise.');
  else if (light === 'day') text = tr(`Il fait jour. Le soleil se couche ${clock(false)}.`, `It is daytime. The sun sets ${clock(false)}.`);
  else text = `${light === 'night' ? tr('Il fait nuit', 'It is night') : tr('C’est le crépuscule', 'It is twilight')}. ${tr('Le soleil se lève', 'The sun rises')} ${clock(true)}.`;
  $('light-text').textContent = text;
  sunChart($('sun'), curve, start);

  const w = state.weather, demo = DEMOS[new URLSearchParams(location.search).get('demo')];
  $('demo').hidden = !demo;
  drawScene($('scene'), {
    altitude, rising: curve[73] > curve[71],
    weather: demo ?? (w && { clouds: w.current.cloud_cover, code: w.current.weather_code, wave: w.wave, wind: w.current.wind_speed_10m, gust: w.current.wind_gusts_10m }),
    aurora: !demo && w && p.lat > 60 && altitude < -8 && w.current.cloud_cover < 70 && state.kp >= 2,
  });
}

/* ---------- Weather ---------- */

const SKY = [ // up to this WMO weather code
  [0, 'ciel clair', 'clear sky'], [2, 'quelques nuages', 'partly cloudy'], [3, 'ciel couvert', 'overcast'], [48, 'brouillard', 'fog'],
  [57, 'bruine', 'drizzle'], [67, 'pluie', 'rain'], [77, 'neige', 'snow'], [82, 'averses', 'showers'], [86, 'averses de neige', 'snow showers'], [99, 'orage', 'thunderstorm'],
];
const sky = (code) => {
  const s = SKY.find(([max]) => code <= max);
  return s ? tr(s[1], s[2]) : '';
};

let weatherRequest = null;

/** Weather collected once for everyone, or asked directly when that copy is missing, old or too far. */
function loadWeather() {
  const key = `${state.last.t}/${Math.floor(now() / 1800)}`; // at most every 30 minutes per position
  if (weatherRequest?.key === key) return weatherRequest.promise;
  const p = here();
  const promise = getJson(WEATHER_URL)
    .then((w) => {
      state.weatherAt = w.at;
      if (now() - w.at > 12 * 3600 || distanceNm(w, p) > 150) throw new Error('weather copy out of date');
      return w;
    })
    .catch(() => {
      state.weatherAt ??= null;
      return fetchForecast(p, getJson);
    });
  weatherRequest = { key, promise };
  promise.catch(() => { weatherRequest = null; }); // ask again next time
  return promise;
}

const SEA_STATES = [ // up to this wave height in metres
  [0.1, 'mer calme', 'calm sea'], [0.5, 'mer belle', 'smooth sea'], [1.25, 'mer peu agitée', 'slight sea'], [2.5, 'mer agitée', 'moderate sea'],
  [4, 'mer forte', 'rough sea'], [6, 'mer très forte', 'very rough sea'], [9, 'mer grosse', 'high sea'], [14, 'mer très grosse', 'very high sea'],
];
const seaState = (h) => {
  const s = SEA_STATES.find(([max]) => h <= max);
  return s ? tr(s[1], s[2]) : tr('mer énorme', 'phenomenal sea');
};

async function renderWeather() {
  const { last, guess } = state, p = here();
  $('weather-where').textContent = guess ? tr('En ce moment, là où le navire devrait être.', 'Right now, where the ship should be.')
    : now() - last.t > SILENCE_S && !isStill(last) ? tr('En ce moment, au dernier point connu. Le navire a avancé depuis.', 'Right now, at the last known position. The ship has moved since.')
      : tr('En ce moment, à la position du navire.', 'Right now, at the ship’s position.');
  let w;
  try {
    w = await loadWeather();
  } catch (e) {
    console.error(e);
    $('weather').replaceChildren(el('p', tr('La météo est momentanément indisponible.', 'The weather is not available at the moment.')));
    return;
  }
  const c = atHour(w.ship, now()), h = w.ship;
  const sea = w.sea && atHour(w.sea, now()), wave = sea?.wave_height;
  state.kp = w.kp;
  state.weather = { current: c, wave: isNum(wave) ? wave : undefined };

  const course = isStill(last) ? null : guess?.cog ?? last.cog;
  const force = beaufort(c.wind_speed_10m);
  const row = el('div', null, 'wind'), text = el('div');
  text.append(el('strong', knots(c.wind_speed_10m)));
  text.append(el('span', `${force.name[0].toUpperCase()}${force.name.slice(1)}, force ${force.force}. ${tr('Vent', 'Wind')} ${windFrom(c.wind_direction_10m)}${course !== null ? `, ${pointOfSail(c.wind_direction_10m, course)}` : ''}.`));
  row.append(windRose(c.wind_direction_10m, course), text);
  const facts = el('dl', null, 'conditions');
  const condition = (label, value, sub) => {
    const div = el('div'), dd = el('dd', value);
    if (sub) dd.append(el('small', sub));
    div.append(el('dt', label), dd);
    facts.append(div);
  };
  condition('Air', `${nf(c.temperature_2m)} °C`, sky(c.weather_code));
  if (isNum(wave)) condition(tr('Vagues', 'Waves'), `${nf(wave, 1)} m`, seaState(wave));
  if (isNum(sea?.sea_surface_temperature)) condition(tr('Eau', 'Water'), `${nf(sea.sea_surface_temperature)} °C`, tr('en surface', 'at the surface'));

  const first = Math.max(0, h.time.findIndex((t) => t > now() - 3600));
  const cut = (list) => list.slice(first, first + 49);
  const times = cut(h.time);
  const waves = times.map((t) => w.sea?.wave_height[w.sea.time.indexOf(t)] ?? null);
  const dark = (t) => sunAltitude(t, p) < -0.8;
  const parts = [row, facts, timeChart({
    title: tr('Vent, prochaines 48 h', 'Wind, next 48 h'), unit: tr('nœuds', 'knots'), times, night: dark, floor: 15, height: 168, arrows: cut(h.wind_direction_10m),
    lines: [{ label: tr('Vent', 'Wind'), values: cut(h.wind_speed_10m), className: 'main' }, { label: tr('Rafales', 'Gusts'), values: cut(h.wind_gusts_10m), className: 'second' }],
  })];
  if (waves.some(isNum)) {
    parts.push(timeChart({ title: tr('Vagues, prochaines 48 h', 'Waves, next 48 h'), unit: 'm', digits: 1, times, night: dark, floor: 2, height: 112, lines: [{ label: tr('Vagues', 'Waves'), values: waves, className: 'main' }] }));
  }
  const details = el('details');
  details.append(el('summary', tr('Voir les chiffres', 'Show the numbers')));
  const table = el('table'), head = table.createTHead().insertRow(), body = table.createTBody();
  for (const label of tr(['', 'Vent', 'Rafales', 'Vagues', 'Air'], ['', 'Wind', 'Gusts', 'Waves', 'Air'])) {
    const th = el('th', label);
    th.scope = 'col';
    head.append(th);
  }
  const temps = cut(h.temperature_2m), speeds = cut(h.wind_speed_10m), gusts = cut(h.wind_gusts_10m);
  const kn = tr('nd', 'kn');
  for (let i = 0; i < times.length; i += 6) {
    const tr = body.insertRow();
    [date(times[i], { weekday: 'short', hour: '2-digit' }), `${nf(speeds[i])} ${kn}`, `${nf(gusts[i])} ${kn}`, isNum(waves[i]) ? `${nf(waves[i], 1)} m` : '–', `${nf(temps[i])} °C`]
      .forEach((v) => tr.insertCell().append(v));
  }
  details.append(table);
  parts.push(details);
  $('weather').replaceChildren(...parts);

  const cold = atHour(w.tromso, now());
  const alt = sunAltitude(now(), TROMSO), noon = Math.max(...Array.from({ length: 48 }, (_, i) => sunAltitude(now() + i * 1800, TROMSO)));
  const ambiance = noon < -0.8 ? tr('nuit polaire', 'polar night') : alt > -0.8 ? tr('il fait jour', 'daylight') : tr('il fait nuit', 'night');
  $('arctic-weather').hidden = false;
  $('arctic-weather').replaceChildren(...[
    [tr('À bord', 'On board'), c], [tr('À Tromsø', 'In Tromsø'), cold, ambiance],
  ].map(([label, v, mood]) => {
    const div = el('div'), dd = el('dd', `${nf(v.temperature_2m)} °C`);
    dd.append(el('small', [sky(v.weather_code), mood].filter(Boolean).join(', ')));
    div.append(el('dt', label), dd);
    return div;
  }));

  // Northern lights only make sense near the auroral oval.
  $('aurora').hidden = !(p.lat > 60 && isNum(state.kp));
  if (!$('aurora').hidden) {
    const verdict = sunAltitude(now(), p) >= -8 ? tr('il fait trop clair pour en voir', 'it is too bright to see any') : c.cloud_cover > 70 ? tr('le ciel est trop couvert', 'the sky is too cloudy')
      : state.kp >= 2 ? tr('elles sont possibles en ce moment', 'possible right now') : tr('l’activité est faible en ce moment', 'activity is low right now');
    $('aurora').textContent = tr(`Aurores boréales : ${verdict} (indice Kp ${nf(state.kp, 1)} sur 9).`, `Northern lights: ${verdict} (Kp index ${nf(state.kp, 1)} out of 9).`);
  }
  renderLight();
}

/* ---------- Logbook ---------- */

/** Small drawing of the path sailed. */
function trace(points) {
  const k = Math.cos((points[0].lat * Math.PI) / 180);
  const xy = points.map((p) => [p.lon * k, -p.lat]);
  const [xs, ys] = [0, 1].map((i) => xy.map((q) => q[i]));
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, scale = 34 / Math.max(w, h, 1e-6);
  const at = ([x, y]) => `${(22 + (x - x0 - w / 2) * scale).toFixed(1)} ${(22 + (y - y0 - h / 2) * scale).toFixed(1)}`;
  const [cx, cy] = at(xy[0]).split(' ');
  return svgEl('svg', { viewBox: '0 0 44 44', class: 'trace', 'aria-hidden': 'true' },
    svgEl('path', { d: `M${xy.map(at).join('L')}` }), svgEl('circle', { cx, cy, r: 2.6 }));
}

function renderLog() {
  const events = logbook(state.points).slice(0, 12);
  $('log-section').hidden = !events.length;
  $('log').replaceChildren(...events.map((e) => {
    const li = el('li'), button = el('button'), what = el('span');
    button.type = 'button';
    const time = el('time', date(e.t, { day: 'numeric', month: 'short' }));
    time.dateTime = new Date(e.t * 1000).toISOString();
    what.append(el('strong', e.title));
    if (e.detail) what.append(el('small', e.detail));
    button.append(time, what);
    if (e.leg) button.append(trace(state.points.slice(e.leg[0], e.leg[1] + 1)));
    button.addEventListener('click', () => goTo(e.index));
    li.append(button);
    return li;
  }));
}

/* ---------- Map ---------- */

const line = (coords, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates: coords } });
const collection = (features) => ({ type: 'FeatureCollection', features });
const lngLat = (p) => [p.lon, p.lat];

// Consecutive points joined by a solid line when the ship was followed, a dashed one across silences.
// `tip` is the part already sailed of the way to the next point.
function routeGeoJson(list, tip) {
  const features = [];
  const add = (path, gap) => {
    const prev = features.at(-1);
    if (prev?.properties.gap === gap) prev.geometry.coordinates.push(...path.slice(1).map(lngLat));
    else features.push(line(path.map(lngLat), { gap }));
  };
  for (let i = 1; i < list.length; i++) add(wayBetween(list[i - 1], list[i]), list[i].t - list[i - 1].t > SILENCE_S);
  if (tip) add(tip.path, tip.gap);
  return collection(features);
}

const parallels = [[66.56, 'Cercle polaire'], [23.44, 'Tropique du Cancer'], [0, 'Équateur'], [-23.44, 'Tropique du Capricorne']];
const parallelLines = collection(parallels.map(([lat]) => line(Array.from({ length: 181 }, (_, i) => [i * 2 - 180, lat]))));

const graticule = collection([
  ...Array.from({ length: 17 }, (_, i) => line(Array.from({ length: 181 }, (_, k) => [k * 2 - 180, i * 10 - 80]))),
  ...Array.from({ length: 36 }, (_, i) => line(Array.from({ length: 81 }, (_, k) => [i * 10 - 180, k * 2 - 80]))),
]);

const depthColor = (c) => ['match', ['get', 'd'], ...DEPTHS.flatMap((d, i) => [d, c.sea[i + 1]]), c.sea[0]];

const shade = (c) => ['*', c.shade, ['get', 'k']];

function paint() {
  const c = MAP_COLORS[light];
  document.documentElement.style.setProperty('--map-ink', c.ink);
  document.documentElement.style.setProperty('--map-halo', light === 'day' ? '#ffffff' : c.space);
  document.documentElement.style.setProperty('--map-route', c.route);
  if (wind) wind.color = c.wind;
  if (!map?.getLayer('sea')) return;
  const set = (layer, property, value) => map.setPaintProperty(layer, property, value);
  set('sea', 'background-color', c.sea[0]);
  set('depth', 'fill-color', depthColor(c));
  set('land', 'fill-color', c.land);
  set('ice', 'fill-color', c.ice);
  set('shore', 'line-color', c.shore);
  set('parallels', 'line-color', c.ink);
  set('graticule', 'line-color', c.ink);
  set('night', 'fill-color', c.night);
  set('night', 'fill-opacity', shade(c));
  for (const id of ['route', 'gaps', 'guess', 'ahead']) set(id, 'line-color', c.route);
}

/** Exact position: a dot with a pointer showing the course. */
function dot(className) {
  const e = el('div', null, className);
  e.append(svgEl('svg', { viewBox: '-12 -12 24 24', width: 24, height: 24 },
    svgEl('path', { d: 'M0 -11L3.6 -5.4H-3.6z', class: 'pointer' }), svgEl('circle', { r: 4.2, class: 'spot' })));
  return e;
}

/** Small ship floating above its position. Drawn bow to the right. */
function miniShip() {
  const e = el('div', null, 'mini-ship');
  e.append(drawMiniShip());
  return e;
}
function face(cog) {
  logo.getElement().classList.toggle('west', cog !== null && cog > 180);
  logo.setOffset([0, Math.cos(((cog ?? 0) * Math.PI) / 180) > 0.6 ? -16 : -10]); // leave room for a pointer aimed north
}

const marker = (element, options) => new maplibregl.Marker({ element, opacityWhenCovered: 0, ...options });

const mapTexts = () => ({
  'CooperativeGesturesHandler.MobileHelpText': tr('Deux doigts pour déplacer la carte', 'Use two fingers to move the map'),
  'CooperativeGesturesHandler.WindowsHelpText': tr('Ctrl + molette pour zoomer', 'Use Ctrl + scroll to zoom'),
  'CooperativeGesturesHandler.MacHelpText': tr('⌘ + molette pour zoomer', 'Use ⌘ + scroll to zoom'),
  'NavigationControl.ZoomIn': tr('Zoomer', 'Zoom in'), 'NavigationControl.ZoomOut': tr('Dézoomer', 'Zoom out'), 'ScaleControl.NauticalMiles': tr('milles', 'nm'),
});

// Names written on the map, kept to be rewritten when the language changes.
const labels = [];
function label(text, className) {
  const e = el('div', text(), className);
  labels.push(() => { e.textContent = text(); });
  return e;
}

function translateMap() {
  for (const update of labels) update();
  if (!map) return;
  const texts = mapTexts();
  Object.assign(map._locale, texts); // MapLibre has no public way to change it after creation
  for (const [selector, key] of [['.maplibregl-ctrl-zoom-in', 'ZoomIn'], ['.maplibregl-ctrl-zoom-out', 'ZoomOut']]) {
    const b = $('map').querySelector(selector);
    b.title = texts[`NavigationControl.${key}`];
    b.setAttribute('aria-label', b.title);
  }
  const mac = /Mac/.test(navigator.platform);
  for (const [selector, key] of [['.maplibregl-mobile-message', 'Mobile'], ['.maplibregl-desktop-message', mac ? 'Mac' : 'Windows']]) {
    const help = $('map').querySelector(selector);
    if (help) help.textContent = texts[`CooperativeGesturesHandler.${key}HelpText`];
  }
  map.fire('move'); // redraws the scale
}

function createMap() {
  const { last, voyage } = state, goal = findPort(voyage?.destination);
  const c = MAP_COLORS[light];
  const source = (data) => ({ type: 'geojson', data });
  const dashed = (id, src, dash, width, opacity, filter) => ({ id, type: 'line', source: src, ...(filter && { filter }), paint: { 'line-color': c.route, 'line-width': width, 'line-opacity': opacity, 'line-dasharray': dash } });
  map = new maplibregl.Map({
    container: 'map', attributionControl: false,
    pixelRatio: Math.min(devicePixelRatio || 1, 2), // a phone at 3 would draw twice as many pixels for no visible gain
    minZoom: 0.4, maxZoom: 12, center: lngLat(last), zoom: 3,
    cooperativeGestures: small.matches,
    locale: mapTexts(),
    style: {
      version: 8,
      projection: { type: 'globe' },
      sky: { 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 1.5, 0.75, 4, 0] },
      sources: {
        depth: source(collection([])), land: source('data/land-50m.json'), ice: source('data/ice.json'), parallels: source(parallelLines), graticule: source(graticule),
        night: { ...source(nightShade(now())), maxzoom: 4, tolerance: 0 }, route: source(collection([])), guess: source(collection([])), ahead: source(collection([])),
      },
      layers: [
        { id: 'sea', type: 'background', paint: { 'background-color': c.sea[0] } },
        { id: 'depth', type: 'fill', source: 'depth', layout: { 'fill-sort-key': ['get', 'd'] }, paint: { 'fill-color': depthColor(c) } },
        { id: 'graticule', type: 'line', source: 'graticule', paint: { 'line-color': c.ink, 'line-width': 0.6, 'line-opacity': 0.13 } },
        { id: 'land', type: 'fill', source: 'land', paint: { 'fill-color': c.land } },
        { id: 'ice', type: 'fill', source: 'ice', paint: { 'fill-color': c.ice } },
        { id: 'shore', type: 'line', source: 'land', paint: { 'line-color': c.shore, 'line-width': 0.8 } },
        { id: 'parallels', type: 'line', source: 'parallels', paint: { 'line-color': c.ink, 'line-width': 0.8, 'line-opacity': 0.35, 'line-dasharray': [6, 5] } },
        { id: 'night', type: 'fill', source: 'night', paint: { 'fill-color': c.night, 'fill-opacity': shade(c), 'fill-antialias': false } },
        { id: 'arrival-halo', type: 'line', source: 'ahead', layout: { visibility: 'none', 'line-cap': 'round' }, paint: { 'line-color': '#ff7a45', 'line-width': 11, 'line-blur': 9 } },
        { id: 'arrival', type: 'line', source: 'ahead', layout: { visibility: 'none', 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffb08c', 'line-width': 2.6 } },
        dashed('ahead', 'ahead', [0.8, 3], 2.2, 0.9),
        dashed('guess', 'guess', [1, 2], 2.5, 0.95),
        dashed('gaps', 'route', [3, 2], 2, 0.85, ['==', ['get', 'gap'], true]),
        { id: 'route', type: 'line', source: 'route', filter: ['==', ['get', 'gap'], false], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': c.route, 'line-width': 3 } },
      ],
    },
  });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  map.addControl(new maplibregl.ScaleControl({ unit: 'nautical', maxWidth: 110 }), 'bottom-left');

  for (const [name, lat, lon, kind] of REGIONS) marker(label(() => placeName(name), `region ${kind}`)).setLngLat([lon, lat]).addTo(map);
  for (const [name, lat, lon] of PLACES) {
    if (goal?.name !== name) marker(label(() => placeName(name), name === 'Tromsø' ? 'place finish' : 'place'), { anchor: 'left', offset: [-3, 0] }).setLngLat([lon, lat]).addTo(map);
  }
  if (goal) marker(label(() => placeName(goal.name), 'place goal'), { anchor: 'left', offset: [-5, 0] }).setLngLat(lngLat(goal)).addTo(map);
  for (const [lat, name] of parallels) {
    for (const lon of lat > 60 ? [-5] : [-30, 72]) marker(label(() => placeName(name), 'place line-name'), { anchor: 'bottom', offset: [0, -4] }).setLngLat([lon, lat]).addTo(map);
  }
  ghost = marker(dot('vessel ghost'), { rotationAlignment: 'map' }).setLngLat(lngLat(last));
  ghostLabel = marker(label(() => tr('Position estimée', 'Estimated position'), 'ghost-label'), { anchor: 'top', offset: [0, 11] }).setLngLat(lngLat(last));
  heardLabel = marker(label(() => tr('Dernier signal', 'Last signal'), 'ghost-label heard'), { anchor: 'top', offset: [0, 11] }).setLngLat(lngLat(last));
  vessel = marker(dot('vessel'), { rotationAlignment: 'map' }).setLngLat(lngLat(last)).addTo(map);
  logo = marker(miniShip(), { anchor: 'bottom', offset: [0, -10] }).setLngLat(lngLat(last)).addTo(map);

  // Fjords need the detailed coastline, which is heavy: load it only when zooming in.
  const detail = () => {
    if (map.getZoom() < 5.5) return;
    map.off('zoomend', detail);
    map.getSource('land').setData('data/land-10m.json');
  };
  map.on('moveend', hideCutLabels);
  // On the whole globe, only the ports have room for their names.
  const far = () => $('map').classList.toggle('far', map.getZoom() < 2.4);
  map.on('zoom', far);
  map.once('load', async () => {
    map.on('zoomend', detail);
    detail(); // a short trip starts zoomed in
    paint();
    updateMap();
    const depth = getJson('data/depth.json').then((d) => {
      state.depth = d;
      map.getSource('depth').setData(d);
      renderNow(state.checked);
    }).catch(console.error);
    if (introWanted()) {
      await Promise.race([depth, new Promise((r) => { setTimeout(r, 1500); })]);
      await arrive();
    }
    startWind();
  });
  view('trip', false);
}

/** Plays the arrival from space, then leaves the map on the usual view. */
async function arrive() {
  const { last, guess } = state, j = journey(last);
  view('trip', false);
  const c = map.getCenter(), target = { center: [c.lng, c.lat], zoom: map.getZoom() };
  const begin = j && j.along + (guess?.sailed ?? 0);
  $('intro').classList.toggle('no-route', !j);
  await playIntro(map, {
    from: here(), miles: j ? j.total - begin : 0, target,
    fade: (f) => {
      for (const [id, opacity] of [['arrival-halo', 0.75], ['arrival', 1]]) {
        map.setLayoutProperty(id, 'visibility', f ? 'visible' : 'none');
        map.setPaintProperty(id, 'line-opacity', f * opacity, { validate: false });
      }
    },
    draw: (f) => { if (j) map.getSource('ahead').setData(collection([line(chainBetween(begin, begin + (j.total - begin) * Math.max(f, 0.001)).map(lngLat))])); },
  });
  paintBrowserBar();
}

/** A name cut by the edge of the map looks like a mistake: hide it until there is room. */
function hideCutLabels() {
  const box = $('map').getBoundingClientRect(), names = [...$('map').querySelectorAll('.place, .region, .ghost-label')];
  const cut = names.map((e) => { const r = e.getBoundingClientRect(); return r.left < box.left + 4 || r.right > box.right - 4; });
  // Soon after a signal, the ship is drawn over the place where it was heard.
  const heard = names.findIndex((e) => e.classList.contains('heard'));
  if (heard >= 0) {
    const r = names[heard].getBoundingClientRect();
    cut[heard] ||= [logo.getElement(), ghostLabel.getElement()].some((e) => { const o = e.getBoundingClientRect(); return o.left < r.right && o.right > r.left && o.top < r.bottom && o.bottom > r.top; });
  }
  names.forEach((e, i) => e.classList.toggle('cut', cut[i]));
}

/** Redraws everything that depends on the position. Needs a loaded style. */
function updateMap() {
  if (!map?.getSource('ahead')) return;
  const { last, guess } = state;
  const j = journey(last);
  map.getSource('night').setData(nightShade(now()));
  map.getSource('ahead').setData(collection(j ? [line(chainBetween(j.along + (guess?.sailed ?? 0), j.total).map(lngLat))] : []));
  showAt(+$('time').value);
  map.once('idle', hideCutLabels);
}

function view(name, animate = true) {
  const { points, last, voyage, guess } = state;
  for (const b of $('views').querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', b.dataset.view === name);
  const smooth = animate && !calm.matches;
  if (name === 'globe') {
    const p = here(), lat = Math.max(-35, Math.min(55, p.lat + 20));
    map[smooth ? 'flyTo' : 'jumpTo']({ center: [p.lon - 12, lat], zoom: globeZoom(map, lat) });
    return;
  }
  const goal = findPort(voyage?.destination);
  const list = name === 'ship' ? [here()] : [...points.slice(voyageStart(points)), last, ...(guess ? [guess] : []), ...(goal ? [goal] : [])];
  const bounds = new maplibregl.LngLatBounds();
  for (const p of list) bounds.extend(lngLat(p));
  map.fitBounds(bounds, { padding: small.matches ? { top: 80, bottom: 90, left: 40, right: 80 } : { top: 110, bottom: 120, left: 70, right: 100 }, maxZoom: name === 'ship' ? 7 : 6, animate: smooth });
}

async function startWind() {
  if (calm.matches) return; // a still picture of moving particles says nothing
  try {
    const w = await loadWeather();
    wind = new WindLayer(map, w.wind ?? await fetchWindGrid(here(), getJson));
  } catch (e) {
    console.warn(e.message);
    return;
  }
  wind.color = MAP_COLORS[light].wind;
  const button = $('wind');
  button.hidden = false;
  const set = (on) => { wind.set(on); button.setAttribute('aria-pressed', on); };
  button.addEventListener('click', () => set(!wind.on));
  set(true);
}

/* ---------- Replay ---------- */

let frame = null;

/** Last step of the slider: the last signal, then one more for the way to the estimated position. */
const lastStep = () => state.points.length - 1 + (state.guess ? 1 : 0);

function showAt(index) {
  const { points, guess } = state, final = points.length - 1;
  const i = Math.max(0, Math.min(Math.floor(index), final));
  const a = points[i], b = points[Math.min(i + 1, final)], f = index >= final ? 0 : index - i;
  const sailed = partOf(wayBetween(a, b), f), silent = f > 0 && b.t - a.t > SILENCE_S;
  const { lat, lon } = f > 0 ? sailed.path.at(-1) : a;
  let p = { t: a.t + (b.t - a.t) * f, lat, lon }, cog = silent ? sailed.cog : a.cog;
  map.getSource('route')?.setData(routeGeoJson(points.slice(0, i + 1), f > 0 && { path: sailed.path, gap: silent }));
  vessel.setLngLat(lngLat(p)).setRotation(cog ?? 0);

  // Past the last signal, the ship follows the dotted line; a dot stays where it was last heard.
  const beyond = guess ? Math.max(0, Math.min(1, index - final)) : 0;
  const guessed = beyond > 0 ? partOf(guess.path, beyond) : null;
  map.getSource('guess')?.setData(collection(guessed ? [line(guessed.path.map(lngLat))] : []));
  if (guessed) {
    p = { t: p.t + (now() - p.t) * beyond, ...guessed.path.at(-1) };
    cog = guessed.cog;
  }
  const there = beyond === 1;
  $('map').classList.toggle('guessed', beyond > 0);
  for (const m of [ghost, ghostLabel]) {
    if (guessed) m.setLngLat(lngLat(p)).addTo(map);
    else m.remove();
  }
  if (there) heardLabel.setLngLat(lngLat(a)).addTo(map);
  else heardLabel.remove();
  ghost.setRotation(cog ?? 0);
  logo.setLngLat(lngLat(p));
  face(cog);
  const speed = a.sog === null ? '' : a.sog < 0.5 ? tr('à l’arrêt', 'stopped') : knots(a.sog, 1);
  $('when').replaceChildren(date(p.t, DAY_TIME), el('small', guessed || silent ? tr('estimation', 'estimate') : speed));
  return p;
}

function stop() {
  cancelAnimationFrame(frame);
  frame = null;
  $('play').textContent = tr('Rejouer', 'Replay');
}

function goTo(index) {
  if (!map) return;
  stop();
  $('time').value = index;
  const p = showAt(index);
  for (const b of $('views').querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', false);
  if (small.matches) document.querySelector('.chart').scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth' });
  map[calm.matches ? 'jumpTo' : 'flyTo']({ center: lngLat(p), zoom: 7.5 });
}

function setupControls() {
  const slider = $('time');
  slider.addEventListener('input', () => { stop(); showAt(+slider.value); });
  $('play').addEventListener('click', () => {
    if (frame) return stop();
    if (+slider.value >= lastStep()) slider.value = voyageStart(state.points) || 0;
    $('play').textContent = 'Pause';
    const speed = Math.max(4, (state.points.length - +slider.value) / 14); // points per second
    let at = +slider.value, before = performance.now();
    const step = (t) => {
      const heard = state.points.length - 1, seconds = Math.max(0, t - before) / 1000;
      // The way to the estimated position is a single step: take time to show it.
      at = Math.min(lastStep(), at >= heard ? at + seconds / 1.8 : Math.min(heard, at + seconds * speed));
      before = t;
      slider.value = at;
      showAt(at);
      if (at >= lastStep()) stop();
      else frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  });
  for (const b of $('views').querySelectorAll('[data-view]')) b.addEventListener('click', () => view(b.dataset.view));
  $('views').hidden = false;
  $('replay').hidden = state.points.length < 2;
}

const shareLabel = () => tr('Partager la position', 'Share the position');

$('share').addEventListener('click', async () => {
  const headline = $('headline').textContent;
  const data = {
    title: tr('Où est Captain Arctic ?', 'Where is Captain Arctic?'),
    text: `Captain Arctic${tr(' ', '')}: ${headline[0].toLowerCase()}${headline.slice(1)}.`,
    url: location.origin + location.pathname,
  };
  try {
    if (navigator.share) return await navigator.share(data);
    await navigator.clipboard.writeText(`${data.text} ${data.url}`);
    $('share').textContent = tr('Lien copié', 'Link copied');
  } catch (e) {
    if (e.name === 'AbortError') return; // the person closed the share sheet
    $('share').textContent = tr('Copie impossible', 'Could not copy');
  }
  setTimeout(() => { $('share').textContent = shareLabel(); }, 2500);
});

/* ---------- Installation as an app ---------- */

function setupInstall() {
  const button = $('install'), help = $('install-help');
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return; // already the app
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
  let prompt = null;
  button.hidden = !apple; // iOS has no install prompt: the button explains what to do
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    prompt = e;
    button.hidden = false;
  });
  addEventListener('appinstalled', () => { button.hidden = true; });
  button.addEventListener('click', async () => {
    if (!prompt) {
      help.hidden = !help.hidden;
      button.setAttribute('aria-expanded', !help.hidden);
      return;
    }
    prompt.prompt();
    await prompt.userChoice;
    prompt = null; // a prompt can be used only once
    button.hidden = true;
  });
}

$('relive').addEventListener('click', () => {
  scrollTo(0, 0);
  location.search = '?intro';
});

/* ---------- Language ---------- */

function showLanguage() {
  document.documentElement.lang = getLang();
  document.title = tr('Où est Captain Arctic ?', 'Where is Captain Arctic?');
  for (const b of $('language').children) b.setAttribute('aria-pressed', b.lang === getLang());
  for (const e of document.querySelectorAll('[data-en]')) e.setAttribute('aria-label', tr(e.dataset.fr, e.dataset.en));
  $('share').textContent = shareLabel();
  $('play').textContent = frame ? 'Pause' : tr('Rejouer', 'Replay');
}

function initLanguage() {
  let saved = new URLSearchParams(location.search).get('lang');
  try { saved ??= localStorage.getItem('lang'); } catch { /* storage unavailable */ }
  setLang(saved ?? (navigator.language.startsWith('fr') ? 'fr' : 'en'));
  showLanguage();
  for (const b of $('language').children) {
    b.addEventListener('click', () => {
      setLang(b.lang);
      try { localStorage.setItem('lang', b.lang); } catch { /* storage unavailable */ }
      showLanguage();
      translateMap();
      showExpeditions();
      update();
    });
  }
}

/* ---------- Expeditions ---------- */

let expeditions = null;

async function renderExpeditions() {
  expeditions ??= await getJson('data/expeditions.json', { cache: 'no-cache' });
  const data = expeditions;
  const today = new Date().toISOString().slice(0, 10);
  const day = (iso, options) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(locale(), { timeZone: 'UTC', ...options });
  const items = data.items.filter(({ end }) => end >= today).map(({ start, end, place, fr, en }) => {
    const li = el('li'), what = el('span');
    const sameMonth = start.slice(0, 7) === end.slice(0, 7);
    const time = el('time', `${day(start, sameMonth ? { day: 'numeric' } : { day: 'numeric', month: 'short' })} – ${day(end, { day: 'numeric', month: 'short' })}`);
    time.dateTime = start;
    time.append(el('small', start.slice(0, 4)));
    what.append(el('strong', tr(fr, en)), el('small', start <= today ? `${place}, ${tr('en ce moment', 'happening now')}` : place));
    li.append(time, what);
    return li;
  });
  $('expeditions').replaceChildren(...items.slice(0, 4));
  $('expeditions-later').replaceChildren(...items.slice(4));
  $('later').hidden = items.length <= 4;
  $('exp-date').textContent = day(data.checked, { day: 'numeric', month: 'long', year: 'numeric' });
}

/* ---------- Status of the collection ---------- */

const SOURCE_NAMES = { openwaters: 'Open Waters', barentswatch: 'BarentsWatch' };

function renderStatus() {
  const { level, reason, sources, weather } = collectionStatus(state, now());
  const titles = {
    fine: tr('tout fonctionne', 'all systems working'), late: tr('en retard', 'running late'), stopped: tr('à l’arrêt', 'stopped'),
    source: tr('une source ne répond pas', 'one source is not responding'), sources: tr('aucune source ne répond', 'no source is responding'),
    weather: tr('météo en retard', 'weather running late'), unreachable: tr('données injoignables', 'data unreachable'),
  };
  const words = { ok: tr('répond', 'responding'), bad: tr('ne répond pas', 'not responding'), off: tr('non utilisé', 'not used') };
  const rows = [];
  const add = (label, value, dot) => rows.push(el('dt', label), el('dd', value, dot && `lamp ${dot}`));
  const when = (t) => `${date(t, DAY_TIME)}, ${ago(now() - t)}`;
  if (state.checked) {
    add(tr('Dernière collecte', 'Last collection'), when(state.checked));
    for (const [name, health] of sources) add(SOURCE_NAMES[name] ?? name, words[health], health);
    if (state.weatherAt !== undefined) add(tr('Météo', 'Weather'), state.weatherAt ? when(state.weatherAt) : words.bad, weather);
    add(tr('Dernier signal du navire', 'Last signal from the ship'), when(state.last.t));
    add(tr('Positions enregistrées', 'Recorded positions'), nf(state.points.length));
  }
  const table = el('dl');
  table.append(...rows);
  $('status').replaceChildren(el('p', `${tr('Collecte des données :', 'Data collection:')} ${titles[reason]}`, `lamp ${level}`), table);
  $('status').hidden = false;
}

/* ---------- Start ---------- */

async function refresh() {
  const data = await getJson(TRACK_URL);
  if (!data.last) throw new Error('no position yet');
  const unpack = ([t, lat, lon, sog, cog]) => ({ t, lat, lon, sog, cog });
  const last = unpack(data.last), points = data.points.map(unpack);
  if (!points.length || last.t > points.at(-1).t) points.push(last);
  const slider = $('time');
  const atEnd = !state.points.length || +slider.value >= +slider.max;
  Object.assign(state, { last, points, voyage: data.voyage, sources: data.sources, checked: Date.parse(data.checked) / 1000, guess: leftPort(points, findPort(data.voyage?.destination), data.voyage?.eta) ? null : estimate(last, data.voyage?.destination, now()) });
  document.body.classList.remove('no-position');
  slider.max = lastStep();
  if (atEnd && !frame) slider.value = lastStep();

  renderNow(state.checked);
  renderStatus();
  introFound($('headline').textContent);
  renderJourney();
  renderLight();
  renderLog();
  paint();
  if (!map) {
    try {
      createMap();
      setupControls();
    } catch (e) {
      console.error(e);
      map = null;
      endIntro();
      $('map').textContent = tr('La carte ne peut pas s’afficher sur ce navigateur.', 'The map cannot be displayed in this browser.');
    }
  } else if (!frame) {
    updateMap();
  }

  await renderWeather();
  renderStatus();
}

const update = () => refresh().catch((e) => {
  console.error(e);
  if (!map) endIntro();
  renderStatus();
  if (state.points.length) return; // keep showing the last good data
  $('headline').textContent = tr('Position indisponible', 'Position unavailable');
  $('seen').textContent = tr('Les données ne répondent pas. Merci de réessayer dans quelques minutes.', 'The data is not responding. Please try again in a few minutes.');
  document.body.classList.add('no-position');
});

drawBlueprint($('blueprint'));
new IntersectionObserver(([e]) => { $('scene').classList.toggle('paused', !e.isIntersecting); }).observe($('scene'));
initLanguage();
setupInstall();
update();
setInterval(update, 5 * 60 * 1000);
// An installed app stays open in the background and has no reload button.
document.addEventListener('visibilitychange', () => { if (!document.hidden) update(); });
const showExpeditions = () => renderExpeditions().catch(() => $('expeditions').replaceChildren(el('li', tr('Le calendrier ne se charge pas.', 'The calendar cannot be loaded.'))));
showExpeditions();
