import * as maplibregl from './vendor/maplibre-gl.mjs';
import { drawBlueprint, drawScene } from './scene.js';
import { sunChart, timeChart, windRose } from './charts.js';
import { $, DAY_TIME, date, el, nf, svgEl } from './dom.js';
import {
  ago, compassShort, distanceNm, findPort, formatPosition, isStill, lightAt, nightPolygon,
  pointOfSail, sailedNm, sunAltitude, voyageStart, windFrom,
} from './geo.js';
import { beaufort, chainBetween, depthBand, estimate, journey, logbook, parseEta } from './voyage.js';
import { loadWind, WindLayer } from './wind.js';

const TRACK_URL = 'https://raw.githubusercontent.com/hrialan/captain-arctic/data/track.json';
const FIRST_TRIP = ['2027-03-02', 'Tromsø']; // first departure of the published calendar
const TROMSO = { lat: 69.65, lon: 18.96 };
const SILENCE_S = 3 * 3600; // beyond this gap, the route between two points is a guess
const now = () => Date.now() / 1000;
const isNum = (v) => typeof v === 'number';
const small = matchMedia('(max-width: 860px)');
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const MAP_COLORS = {
  day: { sea: ['#c3dfe1', '#a3cad3', '#8fbdc9', '#7eb0bf', '#6fa3b5', '#6096aa', '#528a9f', '#457d93'], land: '#f3efe4', ice: '#ffffff', shore: '#5f93a3', night: '#12384f', shade: 0.35, route: '#c23c12', ink: '#0d2935', space: '#d5e5e6', wind: '#ffffff' },
  twilight: { sea: ['#7a7bb0', '#666aa3', '#5b5f99', '#51558e', '#474b83', '#3e4278', '#36396d', '#2f3263'], land: '#a596b8', ice: '#e9d9de', shore: '#c4b2cb', night: '#101230', shade: 0.35, route: '#ffb08c', ink: '#fff6ef', space: '#1f2145', wind: '#ffe3d3' },
  night: { sea: ['#2f6a80', '#255a70', '#204f65', '#1b455a', '#173b50', '#133246', '#0f293c', '#0c2233'], land: '#4a7380', ice: '#b7ccd2', shore: '#7ba3ae', night: '#030c15', shade: 0.35, route: '#ff8a5c', ink: '#f2f9f8', space: '#071420', wind: '#bfe6ea' },
};
const DEPTHS = [200, 1000, 2000, 3000, 4000, 5000, 6000];
const PLACES = [
  ['Port-Louis', -20.15, 57.49], ['Durban', -29.87, 31.05], ['Le Cap', -33.9, 18.43], ['Dakar', 14.68, -17.42], ['Brest', 48.38, -4.49],
  ['Tromsø', 69.65, 18.96], ['Longyearbyen', 78.23, 15.6], ['Constable Point', 70.75, -22.65],
];

const state = { points: [], last: null, voyage: null, guess: null, weather: null, kp: null, weatherKey: null, depth: null };
let map, vessel, logo, ghost, ghostLabel, wind, light = 'day';

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** Best idea of where the ship is now. */
const here = () => state.guess ?? state.last;

/* ---------- Position ---------- */

function renderNow(checked) {
  const { last, voyage, points, guess } = state;
  const age = now() - last.t;
  const still = isStill(last);
  const port = findPort(voyage?.destination);
  const arrived = port && distanceNm(last, port) < 15;
  let headline = 'En mer';
  if (still) headline = voyage?.navStatus === 1 ? 'Au mouillage' : 'À l’arrêt';
  if (still && arrived) headline = `Arrivé à ${port.name}`;
  if (!still && port && !arrived) headline = `En route vers ${port.name}`;
  $('headline').textContent = headline;
  document.title = `${headline} · Captain Arctic`;

  $('seen').textContent = `Dernier signal ${ago(age)}, le ${date(last.t, DAY_TIME)}.`;
  // Positions are collected every 3 hours: the ship is silent only if the last check found nothing recent.
  $('silence').hidden = checked - last.t < SILENCE_S;
  $('silence').textContent = still
    ? 'Le navire n’émet plus ou n’est plus capté depuis.'
    : `Il est sans doute hors de portée des antennes à terre, ce qui est normal au large.${guess ? ' La carte montre en pointillé où il devrait être s’il a gardé sa vitesse.' : ''}`;

  const start = voyageStart(points);
  const stale = age >= SILENCE_S;
  const figures = [];
  const add = (label, value, sub, className) => figures.push([label, value, sub, className]);
  if (!still && last.sog !== null) add(stale ? 'Dernière vitesse' : 'Vitesse', `${nf(last.sog, 1)} nœuds`, `${nf(last.sog * 1.852)} km/h`);
  if (!still && last.cog !== null) add(stale ? 'Dernier cap' : 'Cap', `${last.cog}° ${compassShort(last.cog)}`);
  if (!still) {
    const nm = sailedNm([...points.slice(start), last]);
    add(`Parcourus depuis le ${date(points[start].t, { day: 'numeric', month: 'short' })}`, `${nf(nm)} milles`, `${nf(nm * 1.852)} km${stale ? ', avant le silence' : ''}`);
  }
  if (port && !arrived) {
    const nm = distanceNm(here(), port);
    add(`${port.name} à vol d’oiseau`, `${guess ? '≈ ' : ''}${nf(nm)} milles`, `${nf(nm * 1.852)} km`);
    const eta = parseEta(voyage.eta, last.t);
    if (eta) add('Arrivée annoncée', date(eta, { day: 'numeric', month: 'short' }), `vers ${date(eta, { hour: '2-digit', minute: '2-digit' })}, à ton heure`);
  }
  if (state.depth) {
    const [min, max] = depthBand(here(), state.depth);
    add('Fond sous la coque', !min ? 'moins de 200 m' : max ? `${nf(min)} à ${nf(max)} m` : 'plus de 6 000 m');
  }
  add('Dernière position', formatPosition(last), null, 'wide');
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
  $('journey-text').textContent = `Environ ${nf(left)} milles séparent encore le navire de ${FIRST_TRIP[1]}, soit ${plural(Math.round(left / speed / 24), 'jour')} de mer à ${nf(speed, 1)} nœuds.` +
    (days > 0 ? ` Sa première expédition y commence dans ${plural(days, 'jour')}.` : '');

  const pct = (nm) => `${((nm / j.total) * 100).toFixed(2)}%`;
  const bar = (className, left, width) => {
    const e = el('div', null, className);
    Object.assign(e.style, { left, width });
    return e;
  };
  const parts = [el('div', null, 'rail'), bar('done', '0', pct(j.along))];
  if (guess) parts.push(bar('guess', pct(j.along), pct(guess.sailed)));
  const next = findPort(state.voyage?.destination)?.name;
  j.stops.forEach((s, i) => {
    if (s.name === 'Las Palmas' || (small.matches && s.name === 'Le Cap')) return; // labels would collide
    const e = el('div', null, `stop${s.at <= at ? ' passed' : ''}${i === 0 ? ' first' : ''}${s.name === 'Durban' ? ' above' : ''}${i === j.stops.length - 1 ? ' last' : ''}${s.name === next ? ' next' : ''}`);
    e.style.left = pct(s.at);
    e.append(el('span', s.name));
    parts.push(e);
  });
  $('progress').replaceChildren(...parts);
}

/* ---------- Light and scene ---------- */

function renderLight() {
  const p = here(), t = now();
  const altitude = sunAltitude(t, p);
  light = lightAt(altitude);
  document.documentElement.dataset.light = light;
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue('--paper').trim();

  const start = t - 12 * 3600;
  const curve = Array.from({ length: 145 }, (_, i) => sunAltitude(start + i * 600, p));
  const max = Math.max(...curve), min = Math.min(...curve);
  const cross = (up) => {
    for (let i = 72; i < 144; i++) {
      if (up ? curve[i] < -0.8 && curve[i + 1] >= -0.8 : curve[i] >= -0.8 && curve[i + 1] < -0.8) return start + i * 600 + 300;
    }
    return null;
  };
  const clock = (up) => {
    const c = cross(up);
    return c ? `vers ${date(c, { hour: '2-digit', minute: '2-digit' })}, à ton heure` : 'dans moins de 12 heures';
  };
  let text;
  if (min > -0.8) text = 'Le soleil de minuit : il ne se couche pas.';
  else if (max < -0.8) text = 'La nuit polaire : le soleil ne se lève pas.';
  else if (light === 'day') text = `Il fait jour. Le soleil se couche ${clock(false)}.`;
  else text = `${light === 'night' ? 'Il fait nuit' : 'C’est le crépuscule'}. Le soleil se lève ${clock(true)}.`;
  $('light-text').textContent = text;
  sunChart($('sun'), curve, altitude);

  const w = state.weather;
  drawScene($('scene'), {
    altitude, rising: curve[73] > curve[71],
    weather: w && { clouds: w.current.cloud_cover, code: w.current.weather_code, wave: w.wave },
    aurora: w && p.lat > 60 && altitude < -8 && w.current.cloud_cover < 70 && state.kp >= 2,
  });
}

/* ---------- Weather ---------- */

const SKY = [
  [0, 'ciel clair'], [2, 'quelques nuages'], [3, 'ciel couvert'], [48, 'brouillard'], [57, 'bruine'], [67, 'pluie'],
  [77, 'neige'], [82, 'averses'], [86, 'averses de neige'], [99, 'orage'],
];
const sky = (code) => SKY.find(([max]) => code <= max)?.[1] ?? '';

async function renderWeather() {
  const { last, guess } = state, p = here();
  const at = `latitude=${p.lat.toFixed(2)}&longitude=${p.lon.toFixed(2)}`;
  const span = '&forecast_days=3&timeformat=unixtime';
  const [w, m, k] = await Promise.allSettled([
    getJson(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat.toFixed(2)},${TROMSO.lat}&longitude=${p.lon.toFixed(2)},${TROMSO.lon}${span}&wind_speed_unit=kn&current=temperature_2m,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,wind_gusts_10m&hourly=temperature_2m,wind_speed_10m,wind_gusts_10m,wind_direction_10m`),
    getJson(`https://marine-api.open-meteo.com/v1/marine?${at}${span}&current=wave_height,sea_surface_temperature&hourly=wave_height`),
    getJson('https://services.swpc.noaa.gov/json/planetary_k_index_1m.json'),
  ]);
  $('weather-where').textContent = guess ? 'En ce moment, là où le navire devrait être.'
    : now() - last.t > SILENCE_S && !isStill(last) ? 'En ce moment, au dernier point connu. Le navire a avancé depuis.' : 'En ce moment, à la position du navire.';
  if (w.status === 'rejected') {
    $('weather').replaceChildren(el('p', 'La météo ne répond pas. Recharge la page dans quelques minutes.'));
    return false;
  }
  const [ship, tromso] = w.value;
  const c = ship.current, h = ship.hourly;
  const sea = m.status === 'fulfilled' ? m.value : null;
  const wave = sea?.current.wave_height;
  state.kp = k.status === 'fulfilled' ? k.value.at(-1)?.estimated_kp ?? null : null;
  state.weather = { current: c, wave: isNum(wave) ? wave : undefined };

  const course = isStill(last) ? null : guess?.cog ?? last.cog;
  const force = beaufort(c.wind_speed_10m);
  const row = el('div', null, 'wind'), text = el('div');
  text.append(el('strong', `${nf(c.wind_speed_10m)} nœuds`));
  text.append(el('span', `${force.name[0].toUpperCase()}${force.name.slice(1)}, force ${force.force}. Vent ${windFrom(c.wind_direction_10m)}${course !== null ? `, ${pointOfSail(c.wind_direction_10m, course)}` : ''}.`));
  row.append(windRose(c.wind_direction_10m, course), text);
  const facts = el('p', `${nf(c.temperature_2m)} °C, ${sky(c.weather_code)}.` +
    (isNum(wave) ? ` Vagues de ${nf(wave, 1)} m.` : '') +
    (isNum(sea?.current.sea_surface_temperature) ? ` Eau à ${nf(sea.current.sea_surface_temperature)} °C.` : ''));

  const first = Math.max(0, h.time.findIndex((t) => t > now() - 3600));
  const cut = (list) => list.slice(first, first + 49);
  const times = cut(h.time);
  const waves = times.map((t) => sea?.hourly.wave_height[sea.hourly.time.indexOf(t)] ?? null);
  const dark = (t) => sunAltitude(t, p) < -0.8;
  const parts = [row, facts, timeChart({
    title: 'Vent, prochaines 48 h', unit: 'nœuds', times, night: dark, floor: 15, height: 168, arrows: cut(h.wind_direction_10m),
    lines: [{ label: 'Vent', values: cut(h.wind_speed_10m), className: 'main' }, { label: 'Rafales', values: cut(h.wind_gusts_10m), className: 'second' }],
  })];
  if (waves.some(isNum)) {
    parts.push(timeChart({ title: 'Vagues, prochaines 48 h', unit: 'm', digits: 1, times, night: dark, floor: 2, height: 112, lines: [{ label: 'Vagues', values: waves, className: 'main' }] }));
  }
  const details = el('details');
  details.append(el('summary', 'Voir les chiffres'));
  const table = el('table'), head = table.createTHead().insertRow(), body = table.createTBody();
  for (const label of ['', 'Vent', 'Rafales', 'Vagues', 'Air']) {
    const th = el('th', label);
    th.scope = 'col';
    head.append(th);
  }
  const temps = cut(h.temperature_2m), speeds = cut(h.wind_speed_10m), gusts = cut(h.wind_gusts_10m);
  for (let i = 0; i < times.length; i += 6) {
    const tr = body.insertRow();
    [date(times[i], { weekday: 'short', hour: '2-digit' }), `${nf(speeds[i])} nd`, `${nf(gusts[i])} nd`, isNum(waves[i]) ? `${nf(waves[i], 1)} m` : '–', `${nf(temps[i])} °C`]
      .forEach((v) => tr.insertCell().append(v));
  }
  details.append(table);
  parts.push(details);
  $('weather').replaceChildren(...parts);

  const cold = tromso?.current;
  $('arctic-weather').hidden = !cold;
  if (cold) {
    const alt = sunAltitude(now(), TROMSO), noon = Math.max(...Array.from({ length: 48 }, (_, i) => sunAltitude(now() + i * 1800, TROMSO)));
    const ambiance = noon < -0.8 ? 'en pleine nuit polaire' : alt > -0.8 ? 'il y fait jour' : 'il y fait nuit';
    $('arctic-weather').textContent = `À Tromsø en ce moment : ${nf(cold.temperature_2m)} °C, ${sky(cold.weather_code)}, ${ambiance}. À bord : ${nf(c.temperature_2m)} °C.`;
  }

  // Northern lights only make sense near the auroral oval.
  $('aurora').hidden = !(p.lat > 60 && isNum(state.kp));
  if (!$('aurora').hidden) {
    const verdict = sunAltitude(now(), p) >= -8 ? 'il fait trop clair pour en voir' : c.cloud_cover > 70 ? 'le ciel est trop couvert'
      : state.kp >= 2 ? 'elles sont possibles en ce moment' : 'l’activité est faible en ce moment';
    $('aurora').textContent = `Aurores boréales : ${verdict} (indice Kp ${nf(state.kp, 1)} sur 9).`;
  }
  return true;
}

/* ---------- Logbook ---------- */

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
function routeGeoJson(list) {
  const features = [];
  for (let i = 1; i < list.length; i++) {
    const gap = list[i].t - list[i - 1].t > SILENCE_S;
    const prev = features.at(-1);
    if (prev?.properties.gap === gap) prev.geometry.coordinates.push(lngLat(list[i]));
    else features.push(line([lngLat(list[i - 1]), lngLat(list[i])], { gap }));
  }
  return collection(features);
}

const parallels = [[66.56, 'Cercle polaire'], [23.44, 'Tropique du Cancer'], [0, 'Équateur'], [-23.44, 'Tropique du Capricorne']];
const parallelLines = collection(parallels.map(([lat]) => line(Array.from({ length: 181 }, (_, i) => [i * 2 - 180, lat]))));

const depthColor = (c) => ['match', ['get', 'd'], ...DEPTHS.flatMap((d, i) => [d, c.sea[i + 1]]), c.sea[0]];

function paint() {
  const c = MAP_COLORS[light];
  document.documentElement.style.setProperty('--map-ink', c.ink);
  document.documentElement.style.setProperty('--map-halo', light === 'day' ? '#ffffff' : c.space);
  document.documentElement.style.setProperty('--map-route', c.route);
  $('map').style.background = c.space;
  if (wind) wind.color = c.wind;
  if (!map?.getLayer('sea')) return;
  const set = (layer, property, value) => map.setPaintProperty(layer, property, value);
  set('sea', 'background-color', c.sea[0]);
  set('depth', 'fill-color', depthColor(c));
  set('land', 'fill-color', c.land);
  set('ice', 'fill-color', c.ice);
  set('shore', 'line-color', c.shore);
  set('parallels', 'line-color', c.ink);
  set('night', 'fill-color', c.night);
  for (const id of ['route', 'gaps', 'guess', 'ahead']) set(id, 'line-color', c.route);
}

/** Exact position: a dot with a pointer showing the course. */
function dot(className) {
  const e = el('div', null, className);
  e.append(svgEl('svg', { viewBox: '-12 -12 24 24', width: 24, height: 24 },
    svgEl('path', { d: 'M0 -11L3.6 -5.4H-3.6z', class: 'pointer' }), svgEl('circle', { r: 4.2, class: 'spot' })));
  return e;
}

/** Tiny side view of the ship, floating above its position. Drawn bow to the right. */
function miniShip() {
  const e = el('div', null, 'mini-ship');
  const wings = [2, 11.6, 21.2, 30.8, 40.4].map((x) => `M${x} -10V-37Q${x + 0.8} -42 ${x + 5.4} -42V-10z`).join('');
  const shape = `${wings}M50 -10L51 -18H58L61 -10zM0 -9H57L70 -12L64 0H4z`;
  e.append(svgEl('svg', { viewBox: '-4 -46 78 50', width: 36, height: 23 },
    svgEl('path', { d: shape, class: 'halo' }), svgEl('path', { d: shape, class: 'shape' }), svgEl('path', { d: 'M2.4 -4H66L64 0H4z', class: 'stripe' })));
  return e;
}
function face(cog) {
  logo.getElement().classList.toggle('west', cog !== null && cog > 180);
  logo.setOffset([0, Math.cos(((cog ?? 0) * Math.PI) / 180) > 0.6 ? -16 : -10]); // leave room for a pointer aimed north
}

const marker = (element, options) => new maplibregl.Marker({ element, opacityWhenCovered: 0, ...options });

function createMap() {
  const { last, voyage } = state, goal = findPort(voyage?.destination);
  const c = MAP_COLORS[light];
  const source = (data) => ({ type: 'geojson', data });
  const dashed = (id, src, dash, width, opacity, filter) => ({ id, type: 'line', source: src, ...(filter && { filter }), paint: { 'line-color': c.route, 'line-width': width, 'line-opacity': opacity, 'line-dasharray': dash } });
  map = new maplibregl.Map({
    container: 'map', attributionControl: false, minZoom: 0.4, maxZoom: 12, center: lngLat(last), zoom: 3,
    cooperativeGestures: small.matches,
    locale: {
      'CooperativeGesturesHandler.MobileHelpText': 'Utilise deux doigts pour déplacer la carte',
      'NavigationControl.ZoomIn': 'Zoomer', 'NavigationControl.ZoomOut': 'Dézoomer',
    },
    style: {
      version: 8,
      projection: { type: 'globe' },
      sources: {
        depth: source(collection([])), land: source('data/land-50m.json'), ice: source('data/ice.json'), parallels: source(parallelLines),
        night: source(nightPolygon(now())), route: source(collection([])), guess: source(collection([])), ahead: source(collection([])),
      },
      layers: [
        { id: 'sea', type: 'background', paint: { 'background-color': c.sea[0] } },
        { id: 'depth', type: 'fill', source: 'depth', layout: { 'fill-sort-key': ['get', 'd'] }, paint: { 'fill-color': depthColor(c) } },
        { id: 'land', type: 'fill', source: 'land', paint: { 'fill-color': c.land } },
        { id: 'ice', type: 'fill', source: 'ice', paint: { 'fill-color': c.ice } },
        { id: 'shore', type: 'line', source: 'land', paint: { 'line-color': c.shore, 'line-width': 0.8 } },
        { id: 'parallels', type: 'line', source: 'parallels', paint: { 'line-color': c.ink, 'line-width': 0.8, 'line-opacity': 0.35, 'line-dasharray': [6, 5] } },
        { id: 'night', type: 'fill', source: 'night', paint: { 'fill-color': c.night, 'fill-opacity': c.shade, 'fill-antialias': false } },
        dashed('ahead', 'ahead', [0.8, 3], 2.2, 0.9),
        dashed('guess', 'guess', [1, 2], 2.5, 0.95),
        dashed('gaps', 'route', [3, 2], 2, 0.85, ['==', ['get', 'gap'], true]),
        { id: 'route', type: 'line', source: 'route', filter: ['==', ['get', 'gap'], false], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': c.route, 'line-width': 3 } },
      ],
    },
  });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

  for (const [name, lat, lon] of PLACES) {
    if (goal?.name !== name) marker(el('div', name, 'place'), { anchor: 'left', offset: [-3, 0] }).setLngLat([lon, lat]).addTo(map);
  }
  if (goal) marker(el('div', goal.name, 'place goal'), { anchor: 'left', offset: [-5, 0] }).setLngLat(lngLat(goal)).addTo(map);
  for (const [lat, name] of parallels) {
    for (const lon of lat > 60 ? [-5] : [-30, 72]) marker(el('div', name, 'place line-name'), { anchor: 'bottom', offset: [0, -4] }).setLngLat([lon, lat]).addTo(map);
  }
  ghost = marker(dot('vessel ghost'), { rotationAlignment: 'map' }).setLngLat(lngLat(last));
  ghostLabel = marker(el('div', 'Position estimée', 'ghost-label'), { anchor: 'top', offset: [0, 11] }).setLngLat(lngLat(last));
  vessel = marker(dot('vessel'), { rotationAlignment: 'map' }).setLngLat(lngLat(last)).addTo(map);
  logo = marker(miniShip(), { anchor: 'bottom', offset: [0, -10] }).setLngLat(lngLat(last)).addTo(map);

  // Fjords need the detailed coastline, which is heavy: load it only when zooming in.
  const detail = () => {
    if (map.getZoom() < 5.5) return;
    map.off('zoomend', detail);
    map.getSource('land').setData('data/land-10m.json');
  };
  map.on('zoomend', detail);
  map.once('load', () => {
    paint();
    updateMap();
    getJson('data/depth.json').then((d) => {
      state.depth = d;
      map.getSource('depth').setData(d);
      renderNow(state.checked);
    }).catch(console.error);
    startWind();
  });
  view('trip', false);
}

/** Redraws everything that depends on the position. Needs a loaded style. */
function updateMap() {
  if (!map?.getSource('ahead')) return;
  const { last, guess } = state;
  const j = journey(last);
  map.getSource('night').setData(nightPolygon(now()));
  map.getSource('ahead').setData(collection(j ? [line(chainBetween(j.along + (guess?.sailed ?? 0), j.total).map(lngLat))] : []));
  showAt(+$('time').value);
}

function view(name, animate = true) {
  const { points, last, voyage, guess } = state;
  for (const b of $('views').querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', b.dataset.view === name);
  const smooth = animate && !calm.matches;
  if (name === 'globe') {
    const size = Math.min($('map').clientWidth, $('map').clientHeight);
    const p = here();
    map[smooth ? 'flyTo' : 'jumpTo']({ center: [p.lon - 12, Math.max(-35, Math.min(55, p.lat + 20))], zoom: Math.log2(size / 215) });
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
    wind = new WindLayer(map, await loadWind(here()));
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

function showAt(index) {
  const { points, guess } = state;
  const end = index >= points.length - 1;
  const i = Math.max(0, Math.min(Math.floor(index), points.length - 1));
  const a = points[i], b = points[Math.min(i + 1, points.length - 1)], f = end ? 0 : index - i;
  const p = { t: a.t + (b.t - a.t) * f, lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f };
  const tip = f > 0 ? [{ ...p, t: b.t - a.t > SILENCE_S ? a.t + SILENCE_S + 1 : p.t }] : [];
  map.getSource('route')?.setData(routeGeoJson([...points.slice(0, i + 1), ...tip]));
  map.getSource('guess')?.setData(collection(end && guess ? [line(guess.path.map(lngLat))] : []));
  vessel.setLngLat(lngLat(p)).setRotation(a.cog ?? 0);
  logo.setLngLat(lngLat(p));
  face(a.cog);
  for (const m of [ghost, ghostLabel]) {
    if (end && guess) m.setLngLat(lngLat(guess)).addTo(map);
    else m.remove();
  }
  if (guess) ghost.setRotation(guess.cog);
  $('when').textContent = date(p.t, DAY_TIME);
  return p;
}

function stop() {
  cancelAnimationFrame(frame);
  frame = null;
  $('play').textContent = 'Rejouer';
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
    const end = () => state.points.length - 1;
    if (+slider.value >= end()) slider.value = voyageStart(state.points) || 0;
    $('play').textContent = 'Pause';
    const speed = Math.max(4, (end() - +slider.value) / 14); // points per second
    let at = +slider.value, before = performance.now();
    const step = (t) => {
      at = Math.min(end(), at + (Math.max(0, t - before) / 1000) * speed);
      before = t;
      slider.value = at;
      showAt(at);
      if (at >= end()) stop();
      else frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  });
  for (const b of $('views').querySelectorAll('[data-view]')) b.addEventListener('click', () => view(b.dataset.view));
  $('views').hidden = false;
  $('replay').hidden = state.points.length < 2;
}

$('share').addEventListener('click', async () => {
  const data = { title: 'Où est Captain Arctic ?', text: `Captain Arctic : ${$('headline').textContent.toLowerCase().replace(/(^|\s)(durban|tromsø|le cap|longyearbyen)/g, (s) => s.replace(/\p{L}/u, (l) => l.toUpperCase()))}.`, url: location.href.split('#')[0] };
  try {
    if (navigator.share) return await navigator.share(data);
    await navigator.clipboard.writeText(`${data.text} ${data.url}`);
    $('share').textContent = 'Lien copié';
  } catch (e) {
    if (e.name === 'AbortError') return; // the person closed the share sheet
    $('share').textContent = 'Copie impossible';
  }
  setTimeout(() => { $('share').textContent = 'Partager la position'; }, 2500);
});

/* ---------- Expeditions ---------- */

async function renderExpeditions() {
  const data = await getJson('data/expeditions.json');
  const today = new Date().toISOString().slice(0, 10);
  const day = (iso, options) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC', ...options });
  const items = data.items.filter(([, end]) => end >= today).map(([start, end, title, place]) => {
    const li = el('li');
    const when = `du ${day(start, { day: 'numeric', month: 'long' })} au ${day(end, { day: 'numeric', month: 'long', year: 'numeric' })}`;
    li.append(el('strong', title), el('span', `${start <= today ? 'En ce moment, ' : ''}${place}, ${when}`));
    return li;
  });
  $('expeditions').replaceChildren(...items.slice(0, 4));
  $('expeditions-later').replaceChildren(...items.slice(4));
  $('later').hidden = items.length <= 4;
  $('exp-date').textContent = day(data.checked, { day: 'numeric', month: 'long', year: 'numeric' });
}

/* ---------- Start ---------- */

async function refresh() {
  const data = await getJson(TRACK_URL);
  if (!data.last) throw new Error('no position yet');
  const unpack = ([t, lat, lon, sog, cog]) => ({ t, lat, lon, sog, cog });
  const last = unpack(data.last), points = data.points.map(unpack);
  if (!points.length || last.t > points.at(-1).t) points.push(last);
  const slider = $('time');
  const atEnd = !state.points.length || +slider.value >= state.points.length - 1;
  Object.assign(state, { last, points, voyage: data.voyage, checked: Date.parse(data.checked) / 1000, guess: estimate(last, data.voyage?.destination, now()) });
  document.body.classList.remove('no-position');
  slider.max = points.length - 1;
  if (atEnd && !frame) slider.value = points.length - 1;

  renderNow(state.checked);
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
      $('map').textContent = 'La carte ne peut pas s’afficher sur ce navigateur.';
    }
  } else if (!frame) {
    updateMap();
  }

  const key = `${last.t}/${Math.floor(now() / 1800)}`; // weather: at most every 30 minutes per position
  if (state.weatherKey !== key) {
    state.weatherKey = key;
    if (await renderWeather()) renderLight();
    else state.weatherKey = null;
  }
}

const update = () => refresh().catch((e) => {
  console.error(e);
  if (state.points.length) return; // keep showing the last good data
  $('headline').textContent = 'Position indisponible';
  $('seen').textContent = 'Les données ne répondent pas. Recharge la page dans quelques minutes.';
  document.body.classList.add('no-position');
});

drawBlueprint($('blueprint'));
update();
setInterval(update, 5 * 60 * 1000);
renderExpeditions().catch(() => $('expeditions').replaceChildren(el('li', 'Le calendrier ne se charge pas.')));
