import * as maplibregl from './vendor/maplibre-gl.mjs';
import {
  ago, compassShort, distanceNm, findPort, formatPosition, isStill, lightAt, nightPolygon,
  pointOfSail, sailedNm, sunAltitude, voyageStart, windFrom,
} from './geo.js';

const TRACK_URL = 'https://raw.githubusercontent.com/hrialan/captain-arctic/data/track.json';
const SILENCE_S = 3 * 3600; // beyond this gap, the route between two points is a guess
const $ = (id) => document.getElementById(id);
const now = () => Date.now() / 1000;
const nf = (v, digits = 0) => v.toLocaleString('fr-FR', { maximumFractionDigits: digits });
const date = (t, options) => new Date(t * 1000).toLocaleString('fr-FR', options);
const DAY_TIME = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };

const MAP_COLORS = {
  day: { sea: '#a9cdd6', land: '#f3efe4', shore: '#7ba5b1', night: '#1c4a63', shade: 0.28, route: '#c23c12', ink: '#12313f', space: '#dceae9' },
  twilight: { sea: '#4d5189', land: '#8d83a8', shore: '#a99ac0', night: '#15183a', shade: 0.4, route: '#ffb08c', ink: '#fff3ea', space: '#24264a' },
  night: { sea: '#17405a', land: '#37606e', shore: '#5b8894', night: '#04101b', shade: 0.45, route: '#ff8a5c', ink: '#eef7f6', space: '#081723' },
};
const PLACES = [
  ['Port-Louis', -20.15, 57.49], ['Durban', -29.87, 31.05], ['Le Cap', -33.9, 18.43], ['Brest', 48.38, -4.49],
  ['Tromsø', 69.65, 18.96], ['Longyearbyen', 78.23, 15.6], ['Constable Point', 70.75, -22.65],
];

let map, vessel, points = [], weatherFor = null;

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const svgEl = (name, attrs, text) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (text) el.textContent = text;
  return el;
};
const el = (name, text, className) => {
  const e = document.createElement(name);
  if (text !== undefined) e.textContent = text;
  if (className) e.className = className;
  return e;
};

/* ---------- Position ---------- */

function renderNow(last, voyage, checked) {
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
    : 'Il est sans doute hors de portée des antennes à terre. C’est normal au large : sa position reviendra près des côtes.';

  const start = voyageStart(points);
  const leg = [...points.slice(start), last];
  const figures = [];
  if (!still && last.sog !== null) figures.push([age < SILENCE_S ? 'Vitesse' : 'Dernière vitesse', `${nf(last.sog, 1)} nœuds`]);
  if (!still && last.cog !== null) figures.push([age < SILENCE_S ? 'Cap' : 'Dernier cap', `${last.cog}° ${compassShort(last.cog)}`]);
  if (!still) figures.push([`Parcourus depuis le ${date(points[start].t, { day: 'numeric', month: 'long' })}`, `${nf(sailedNm(leg))} milles`]);
  if (port && !arrived) figures.push([`${port.name} à vol d’oiseau`, `${nf(distanceNm(last, port))} milles`]);
  figures.push(['Position', formatPosition(last), 'wide']);
  $('figures').replaceChildren(...figures.map(([k, v, c]) => {
    const div = el('div', undefined, c);
    div.append(el('dt', k), el('dd', v));
    return div;
  }));
}

/* ---------- Light ---------- */

function renderLight(p) {
  const t = now();
  const alt = sunAltitude(t, p);
  const light = lightAt(alt);
  document.documentElement.dataset.light = light;

  const start = t - 12 * 3600;
  const curve = Array.from({ length: 145 }, (_, i) => sunAltitude(start + i * 600, p));
  const max = Math.max(...curve), min = Math.min(...curve);
  const cross = (up) => {
    for (let i = 72; i < 144; i++) {
      if (up ? curve[i] < -0.8 && curve[i + 1] >= -0.8 : curve[i] >= -0.8 && curve[i + 1] < -0.8) {
        return date(start + i * 600 + 300, { hour: '2-digit', minute: '2-digit' });
      }
    }
    return null;
  };
  let text;
  if (min > -0.8) text = 'Le soleil de minuit : il ne se couche pas.';
  else if (max < -0.8) text = 'La nuit polaire : le soleil ne se lève pas.';
  else if (light === 'day') text = `Il fait jour. Le soleil se couche vers ${cross(false)}, à ton heure.`;
  else text = `${light === 'night' ? 'Il fait nuit' : 'C’est le crépuscule'}. Le soleil se lève vers ${cross(true)}, à ton heure.`;
  $('light-text').textContent = text;

  const y = (a) => 105 - a * (a > 0 ? 0.95 : 0.6);
  const x = (i) => (i / 144) * 360;
  const svg = $('sun');
  const defs = svgEl('defs', {});
  const grad = svgEl('linearGradient', { id: 'sky', x1: 0, y1: 0, x2: 0, y2: 1 });
  grad.append(svgEl('stop', { offset: 0, 'stop-color': 'var(--sky-top)' }), svgEl('stop', { offset: 1, 'stop-color': 'var(--sky-low)' }));
  defs.append(grad);
  const path = curve.map((a, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(a).toFixed(1)}`).join('');
  const ship = svgEl('g', { transform: 'translate(262 105)', fill: 'var(--ink)' });
  for (let i = 0; i < 5; i++) ship.append(svgEl('path', { d: `M${10 + i * 11} -7c0 -12 1 -21 5 -27c2 8 3 16 3 27z` }));
  ship.append(svgEl('path', { d: 'M0 -6H72L66 3H5z' }));
  svg.replaceChildren(
    defs,
    svgEl('rect', { width: 360, height: 105, fill: 'url(#sky)' }),
    svgEl('rect', { y: 105, width: 360, height: 65, fill: 'var(--sea)' }),
    svgEl('path', { d: path, fill: 'none', stroke: '#fff', 'stroke-opacity': 0.65, 'stroke-width': 1.5, 'stroke-dasharray': '2 4' }),
    ship,
    svgEl('circle', { cx: 180, cy: y(alt), r: 9, fill: alt > -0.8 ? '#fff6d6' : 'none', stroke: alt > -0.8 ? '#f2a93b' : '#fff', 'stroke-width': 2 }),
    svgEl('text', { x: 10, y: 160, fill: '#fff' }, 'il y a 12 h'),
    svgEl('text', { x: 180, y: 160, fill: '#fff', 'text-anchor': 'middle' }, 'maintenant'),
    svgEl('text', { x: 350, y: 160, fill: '#fff', 'text-anchor': 'end' }, 'dans 12 h'),
  );
  return light;
}

/* ---------- Weather ---------- */

const SKY = [
  [0, 'ciel clair'], [2, 'quelques nuages'], [3, 'ciel couvert'], [48, 'brouillard'], [57, 'bruine'], [67, 'pluie'],
  [77, 'neige'], [82, 'averses'], [86, 'averses de neige'], [99, 'orage'],
];
const sky = (code) => SKY.find(([max]) => code <= max)?.[1] ?? '';

function windRose(windDir, course) {
  const svg = svgEl('svg', { viewBox: '-58 -58 116 116', role: 'img', 'aria-label': 'Direction du vent par rapport au navire, nord en haut' });
  svg.append(svgEl('circle', { r: 44, fill: 'none', stroke: 'var(--line)', 'stroke-width': 1.5 }));
  svg.append(svgEl('text', { y: -48, 'text-anchor': 'middle', fill: 'var(--soft)', 'font-size': 11 }, 'N'));
  if (course !== null) {
    const hull = svgEl('g', { transform: `rotate(${course})` });
    hull.append(svgEl('path', { d: 'M0 -27C6 -18 7 -8 7 2V24H-7V2C-7 -8 -6 -18 0 -27z', fill: 'var(--ink)' }));
    svg.append(hull);
  }
  svg.append(svgEl('path', { d: 'M0 -31L-6 -44H-1.5V-57H1.5V-44H6z', fill: 'var(--accent)', transform: `rotate(${windDir})` }));
  return svg;
}

async function renderWeather(last) {
  const at = `latitude=${last.lat.toFixed(3)}&longitude=${last.lon.toFixed(3)}&forecast_days=3&timeformat=unixtime`;
  const [w, m, k] = await Promise.allSettled([
    getJson(`https://api.open-meteo.com/v1/forecast?${at}&wind_speed_unit=kn&current=temperature_2m,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,wind_gusts_10m&hourly=temperature_2m,wind_speed_10m,wind_gusts_10m,wind_direction_10m`),
    getJson(`https://marine-api.open-meteo.com/v1/marine?${at}&current=wave_height,sea_surface_temperature&hourly=wave_height`),
    getJson('https://services.swpc.noaa.gov/json/planetary_k_index_1m.json'),
  ]);
  $('weather-where').textContent = now() - last.t > SILENCE_S
    ? 'Météo actuelle au dernier point connu. Le navire a avancé depuis.' : 'Météo actuelle à la position du navire.';
  if (w.status === 'rejected') {
    $('weather').replaceChildren(el('p', 'La météo ne répond pas. Recharge la page dans quelques minutes.'));
    return false;
  }
  const c = w.value.current, h = w.value.hourly;
  const sea = m.status === 'fulfilled' ? m.value : null;
  const has = (v) => typeof v === 'number';

  const wind = el('div', undefined, 'wind');
  const text = el('div');
  const course = isStill(last) ? null : last.cog;
  text.append(el('strong', `${nf(c.wind_speed_10m)} nœuds`));
  text.append(el('span', `Vent ${windFrom(c.wind_direction_10m)}${course !== null ? `, ${pointOfSail(c.wind_direction_10m, course)}` : ''}. Rafales à ${nf(c.wind_gusts_10m)} nœuds.`));
  wind.append(windRose(c.wind_direction_10m, course), text);

  const facts = el('p', `${nf(c.temperature_2m)} °C, ${sky(c.weather_code)}.` +
    (has(sea?.current.wave_height) ? ` Vagues de ${nf(sea.current.wave_height, 1)} m.` : '') +
    (has(sea?.current.sea_surface_temperature) ? ` Eau à ${nf(sea.current.sea_surface_temperature)} °C.` : ''));

  const table = el('table');
  table.append(el('caption', 'Prévisions à cet endroit, à ton heure'));
  const head = table.createTHead().insertRow();
  for (const label of ['', 'Vent', 'Rafales', 'Vagues', 'Air']) {
    const th = el('th', label);
    th.scope = 'col';
    head.append(th);
  }
  const body = table.createTBody();
  const first = h.time.findIndex((t) => t > now());
  for (let i = first + 5; first >= 0 && i < Math.min(first + 48, h.time.length); i += 6) {
    const row = body.insertRow();
    const wave = sea?.hourly.wave_height[sea.hourly.time.indexOf(h.time[i])];
    [
      date(h.time[i], { weekday: 'short', hour: '2-digit' }),
      `${nf(h.wind_speed_10m[i])} nd`, `${nf(h.wind_gusts_10m[i])} nd`,
      has(wave) ? `${nf(wave, 1)} m` : '–', `${nf(h.temperature_2m[i])} °C`,
    ].forEach((v) => row.insertCell().append(v));
  }
  $('weather').replaceChildren(wind, facts, table);

  // Northern lights only make sense near the auroral oval.
  const kp = k.status === 'fulfilled' ? k.value.at(-1)?.estimated_kp : null;
  const show = last.lat > 60 && has(kp);
  $('aurora').hidden = !show;
  if (show) {
    const dark = sunAltitude(now(), last) < -8;
    const verdict = !dark ? 'il fait trop clair pour en voir' : c.cloud_cover > 70 ? 'le ciel est trop couvert' :
      kp >= 2 ? 'elles sont possibles en ce moment' : 'l’activité est faible en ce moment';
    $('aurora').textContent = `Aurores boréales : ${verdict} (indice Kp ${nf(kp, 1)} sur 9).`;
  }
  return true;
}

/* ---------- Map ---------- */

// Consecutive points joined by a solid line when the ship was followed, a dashed one across silences.
function routeGeoJson(list) {
  const features = [];
  for (let i = 1; i < list.length; i++) {
    const a = list[i - 1], b = list[i];
    const gap = b.t - a.t > SILENCE_S;
    const prev = features.at(-1);
    if (prev && prev.properties.gap === gap) prev.geometry.coordinates.push([b.lon, b.lat]);
    else features.push({ type: 'Feature', properties: { gap }, geometry: { type: 'LineString', coordinates: [[a.lon, a.lat], [b.lon, b.lat]] } });
  }
  return { type: 'FeatureCollection', features };
}

function paint(light) {
  const c = MAP_COLORS[light];
  document.documentElement.style.setProperty('--map-ink', c.ink);
  document.documentElement.style.setProperty('--map-route', c.route);
  $('map').style.background = c.space;
  if (!map) return;
  map.setPaintProperty('sea', 'background-color', c.sea);
  map.setPaintProperty('land', 'fill-color', c.land);
  map.setPaintProperty('shore', 'line-color', c.shore);
  map.setPaintProperty('night', 'fill-color', c.night);
  map.setPaintProperty('night', 'fill-opacity', c.shade);
  map.setPaintProperty('route', 'line-color', c.route);
  map.setPaintProperty('gaps', 'line-color', c.route);
}

function createMap(last, goal, light) {
  const c = MAP_COLORS[light];
  const empty = { type: 'FeatureCollection', features: [] };
  const m = new maplibregl.Map({
    container: 'map',
    attributionControl: false,
    minZoom: 0.8,
    maxZoom: 12,
    center: [last.lon, last.lat],
    zoom: 3,
    cooperativeGestures: matchMedia('(max-width: 860px)').matches,
    locale: {
      'CooperativeGesturesHandler.MobileHelpText': 'Utilise deux doigts pour déplacer la carte',
      'NavigationControl.ZoomIn': 'Zoomer', 'NavigationControl.ZoomOut': 'Dézoomer',
    },
    style: {
      version: 8,
      projection: { type: 'globe' },
      sources: {
        land: { type: 'geojson', data: 'data/land-50m.json' },
        night: { type: 'geojson', data: nightPolygon(now()) },
        route: { type: 'geojson', data: empty },
      },
      layers: [
        { id: 'sea', type: 'background', paint: { 'background-color': c.sea } },
        { id: 'land', type: 'fill', source: 'land', paint: { 'fill-color': c.land } },
        { id: 'shore', type: 'line', source: 'land', paint: { 'line-color': c.shore, 'line-width': 0.8 } },
        { id: 'night', type: 'fill', source: 'night', paint: { 'fill-color': c.night, 'fill-opacity': c.shade, 'fill-antialias': false } },
        { id: 'gaps', type: 'line', source: 'route', filter: ['==', ['get', 'gap'], true], paint: { 'line-color': c.route, 'line-width': 2, 'line-dasharray': [1, 2.5] } },
        { id: 'route', type: 'line', source: 'route', filter: ['==', ['get', 'gap'], false], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': c.route, 'line-width': 3 } },
      ],
    },
  });
  m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

  for (const [name, lat, lon] of PLACES) {
    if (goal?.name === name) continue;
    new maplibregl.Marker({ element: el('div', name, 'place'), anchor: 'left', offset: [-3, 0], opacityWhenCovered: 0 }).setLngLat([lon, lat]).addTo(m);
  }
  if (goal) {
    new maplibregl.Marker({ element: el('div', goal.name, 'place goal'), anchor: 'left', offset: [-5, 0], opacityWhenCovered: 0 }).setLngLat([goal.lon, goal.lat]).addTo(m);
  }

  const hull = el('div', undefined, 'vessel');
  const svg = svgEl('svg', { viewBox: '-13 -27 26 54', width: 26, height: 54 });
  svg.append(svgEl('path', { d: 'M0 -25C8 -14 10 -5 10 4V24H-10V4C-10 -5 -8 -14 0 -25z', fill: 'var(--map-route)', stroke: '#fff', 'stroke-width': 2 }));
  for (let i = 0; i < 5; i++) svg.append(svgEl('path', { d: `M-5 ${-9 + i * 7}H5`, stroke: '#fff', 'stroke-width': 2 }));
  hull.append(svg);
  vessel = new maplibregl.Marker({ element: hull, rotationAlignment: 'map', opacityWhenCovered: 0 }).setLngLat([last.lon, last.lat]).addTo(m);

  const bounds = new maplibregl.LngLatBounds();
  for (const p of [...points.slice(voyageStart(points)), last, ...(goal ? [goal] : [])]) bounds.extend([p.lon, p.lat]);
  m.fitBounds(bounds, { padding: { top: 70, bottom: 110, left: 60, right: 90 }, maxZoom: 6, animate: false });

  // Fjords need the detailed coastline, which is heavy: load it only when zooming in.
  const detail = () => {
    if (m.getZoom() < 5.5) return;
    m.off('zoomend', detail);
    m.getSource('land').setData('data/land-10m.json');
  };
  m.on('zoomend', detail);
  m.once('load', detail);
  return m;
}

/* ---------- Replay ---------- */

let frame = null;

function showAt(index) {
  const i = Math.min(Math.floor(index), points.length - 1);
  const a = points[i], b = points[Math.min(i + 1, points.length - 1)], f = index - i;
  const p = { t: a.t + (b.t - a.t) * f, lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f, cog: a.cog };
  map.getSource('route')?.setData(routeGeoJson([...points.slice(0, i + 1), ...(f > 0 ? [{ ...p, t: b.t - a.t > SILENCE_S ? b.t : p.t }] : [])]));
  vessel.setLngLat([p.lon, p.lat]).setRotation((index >= points.length - 1 ? points.at(-1) : a).cog ?? 0);
  $('when').textContent = date(p.t, DAY_TIME);
}

function stop() {
  cancelAnimationFrame(frame);
  frame = null;
  $('play').textContent = 'Rejouer';
}

function setupReplay() {
  const slider = $('time');
  $('replay').hidden = points.length < 2;
  slider.addEventListener('input', () => { stop(); showAt(+slider.value); });
  $('play').addEventListener('click', () => {
    if (frame) return stop();
    if (+slider.value >= points.length - 1) slider.value = 0;
    $('play').textContent = 'Pause';
    const speed = Math.max(4, (points.length - +slider.value) / 25); // points per second
    let before = performance.now();
    const step = (t) => {
      const next = Math.min(points.length - 1, +slider.value + (Math.max(0, t - before) / 1000) * speed);
      before = t;
      slider.value = next;
      showAt(next);
      if (next >= points.length - 1) stop();
      else frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  });
}

/* ---------- Expeditions ---------- */

async function renderExpeditions() {
  const data = await getJson('data/expeditions.json');
  const today = new Date().toISOString().slice(0, 10);
  const day = (iso, options) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC', ...options });
  const next = data.items.filter(([, end]) => end >= today).slice(0, 5);
  $('expeditions').replaceChildren(...next.map(([start, end, title, place]) => {
    const li = el('li');
    const when = `du ${day(start, { day: 'numeric', month: 'long' })} au ${day(end, { day: 'numeric', month: 'long', year: 'numeric' })}`;
    li.append(el('strong', title), el('span', `${start <= today ? 'En ce moment, ' : ''}${place}, ${when}`));
    return li;
  }));
  $('exp-date').textContent = day(data.checked, { day: 'numeric', month: 'long', year: 'numeric' });
}

/* ---------- Start ---------- */

async function refresh() {
  const data = await getJson(TRACK_URL);
  if (!data.last) throw new Error('no position yet');
  const unpack = ([t, lat, lon, sog, cog]) => ({ t, lat, lon, sog, cog });
  const last = unpack(data.last);
  const atEnd = !map || +$('time').value >= points.length - 1;
  const list = data.points.map(unpack);
  if (!list.length || last.t > list.at(-1).t) list.push(last);
  points = list;
  document.body.classList.remove('no-position');

  renderNow(last, data.voyage, Date.parse(data.checked) / 1000);
  const light = renderLight(last);
  if (!map) {
    try {
      map = createMap(last, findPort(data.voyage?.destination), light);
      map.once('load', () => { paint(document.documentElement.dataset.light); showAt(+$('time').value); });
      setupReplay();
    } catch (e) {
      console.error(e);
      map = null;
      $('map').textContent = 'La carte ne peut pas s’afficher sur ce navigateur.';
    }
  } else if (map.loaded()) {
    map.getSource('night').setData(nightPolygon(now()));
  }
  $('time').max = points.length - 1;
  if (map && atEnd && !frame) {
    $('time').value = points.length - 1;
    showAt(points.length - 1);
  }
  if (!map || map.isStyleLoaded()) paint(light);
  else paintWhenReady(light);

  const key = `${last.t}/${Math.floor(now() / 1800)}`; // weather: at most every 30 minutes per position
  if (weatherFor !== key) {
    weatherFor = key;
    if (!(await renderWeather(last))) weatherFor = null;
  }
}

function paintWhenReady(light) {
  const c = MAP_COLORS[light];
  document.documentElement.style.setProperty('--map-ink', c.ink);
  document.documentElement.style.setProperty('--map-route', c.route);
  $('map').style.background = c.space;
}

const update = () => refresh().catch((e) => {
  console.error(e);
  if (points.length) return; // keep showing the last good data
  $('headline').textContent = 'Position indisponible';
  $('seen').textContent = 'Les données ne répondent pas. Recharge la page dans quelques minutes.';
  document.body.classList.add('no-position');
});

update();
setInterval(update, 5 * 60 * 1000);
renderExpeditions().catch(() => $('expeditions').replaceChildren(el('li', 'Le calendrier ne se charge pas.')));
