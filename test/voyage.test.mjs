import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { distanceNm } from '../docs/js/geo.js';
import { setLang } from '../docs/js/i18n.js';
import { beaufort, chainPoint, depthBand, estimate, inPolygon, journey, leftPort, logbook, parseEta, partOf, sailedNm, wayBetween } from '../docs/js/voyage.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../docs/data/${f}`, import.meta.url)));
const T = Date.parse('2026-12-25T02:20:00Z') / 1000;
const last = { t: T, lat: -20.93, lon: 54.78, sog: 9.6, cog: 239 };

test('the expected route never crosses land', () => {
  const land = read('land-50m.json').features;
  const { total } = journey(last);
  const hits = [];
  for (let nm = 10; nm < total - 25; nm += 10) {
    const p = chainPoint(nm);
    if (land.some((f) => inPolygon(p, f.geometry.coordinates))) hits.push([nm, p.lat.toFixed(2), p.lon.toFixed(2)]);
  }
  assert.deepEqual(hits, []);
});

test('estimate: sails at the last speed, stops at the port, and refuses wild guesses', () => {
  const day = estimate(last, 'DURBAN', T + 86400);
  assert.ok(Math.abs(day.sailed - 230.4) < 6);
  assert.ok(day.lat < last.lat && day.lon < last.lon);
  assert.ok(day.cog > 180 && day.cog < 270);
  const late = estimate(last, 'DURBAN', T + 11 * 86400);
  assert.ok(late.arrived && distanceNm(late, { lat: -29.87, lon: 31.05 }) < 10);
  assert.equal(estimate(last, 'DURBAN', T + 600), null);
  assert.equal(estimate(last, 'DURBAN', T + 30 * 86400), null);
  assert.equal(estimate(last, 'FOR ORDERS', T + 86400), null);
  assert.equal(estimate({ ...last, sog: 0 }, 'DURBAN', T + 86400), null);
  assert.equal(estimate({ ...last, lat: 10, lon: 80 }, 'DURBAN', T + 86400), null);
});

test('journey ends in the north', () => {
  assert.ok(journey(last).left > 8000);
  assert.equal(journey({ lat: 69.65, lon: 18.96 }), null);
  assert.equal(journey({ lat: 78, lon: 13 }), null);
});

test('arrival time: next occurrence, never a stale one', () => {
  assert.equal(new Date(parseEta('01-01 12:00', T) * 1000).toISOString(), '2027-01-01T12:00:00.000Z');
  assert.equal(parseEta('12-20 12:00', T), null);
  assert.equal(parseEta('00-00 24:60', T), null);
  assert.equal(parseEta(null, T), null);
});

test('logbook: outing, departure and passages', () => {
  const p = (h, lat, lon, sog) => ({ t: T + h * 3600, lat, lon, sog, cog: 0 });
  const home = [-20.148, 57.488];
  const log = logbook([p(0, ...home, 0), p(2, -20, 57.3, 9), p(4, ...home, 0), p(20, ...home, 0), p(28, -20.7, 55.5, 10), p(60, -24, 50, 10)]);
  assert.deepEqual(log.map((e) => e.title), ['Franchit le tropique du Capricorne', 'Passe près de La Réunion', 'Quitte Port-Louis', 'Au large de Port-Louis']);
  setLang('en');
  assert.deepEqual(logbook([p(0, ...home, 0), p(28, -20.7, 55.5, 10)]).map((e) => e.title), ['Passes Réunion', 'Leaves Port Louis']);
  setLang('fr');
  assert.equal(logbook([]).length, 0);
});

test('depth bands and Beaufort', () => {
  const contours = read('depth.json');
  assert.ok(depthBand({ lat: -24, lon: 50 }, contours)[0] >= 3000);
  assert.ok(depthBand({ lat: 54, lon: 3 }, contours)[0] <= 200); // North Sea
  assert.deepEqual([0, 1, 3, 4, 8, 16, 17, 40, 64].map((k) => beaufort(k).force), [0, 1, 1, 2, 3, 4, 5, 8, 12]);
});

test('part of a path', () => {
  const path = [{ lat: 0, lon: 0 }, { lat: 0, lon: 1 }, { lat: 1, lon: 1 }];
  const half = partOf(path, 0.75);
  assert.equal(half.path.length, 3);
  assert.ok(Math.abs(half.path.at(-1).lat - 0.5) < 0.01);
  assert.equal(Math.round(half.cog), 0);
  assert.equal(Math.round(partOf(path, 0.25).cog), 90);
  assert.deepEqual(partOf(path, 1).path.at(-1), path[2]);
});

test('the ship has left the port it still announces', () => {
  const durban = { lat: -29.87, lon: 31.05 };
  const at = (hours, lat, lon) => ({ t: T + hours * 3600, lat, lon, sog: 7, cog: 200 });
  const call = [at(0, -29.78, 31.36), at(5, -29.874, 31.048), at(15, -30.145, 31.128)];
  assert.equal(leftPort(call, durban, '12-25 04:30'), true);
  assert.equal(leftPort(call.slice(0, 2), durban, '12-25 04:30'), false, 'still in port');
  assert.equal(leftPort(call.slice(0, 1), durban, '12-25 04:30'), false, 'not there yet');
  assert.equal(leftPort(call, durban, '12-30 08:00'), false, 'round trip: bound for it again');
  assert.equal(leftPort(call, null, null), false);
});

test('logbook: a short call is an arrival, then a departure; a line crossed in silence is dated in between', () => {
  const p = (h, lat, lon, sog) => ({ t: T + h * 3600, lat, lon, sog, cog: 0 });
  const log = logbook([p(0, -20.148, 57.488, 0), p(10, -21, 55, 9), p(110, -29.7, 31.3, 7), p(112, -29.87, 31.05, 0), p(120, -30.2, 31.1, 7)]);
  assert.deepEqual(log.map((e) => e.title), ['Quitte Durban', 'Arrive à Durban', 'Franchit le tropique du Capricorne', 'Passe près de La Réunion', 'Quitte Port-Louis']);
  const line = log[2];
  assert.ok(line.t > T + 20 * 3600 && line.t < T + 50 * 3600);
  assert.match(line.detail, /date estimée/);
});

test('after a long silence, the route goes round Madagascar', () => {
  const a = { t: T, lat: -20.916, lon: 54.796, sog: 9.6, cog: 235 }, b = { t: T + 6 * 86400, lat: -29.78, lon: 31.364, sog: 6.8, cog: 255 };
  const land = read('land-50m.json').features;
  for (const way of [wayBetween(a, b), wayBetween({ ...b, t: T }, { ...a, t: T + 6 * 86400 })]) {
    for (let f = 0; f <= 1; f += 0.01) {
      const p = partOf(way, f).path.at(-1);
      assert.ok(!land.some((g) => inPolygon(p, g.geometry.coordinates)), `on land at ${p.lat}, ${p.lon}`);
    }
  }
  assert.ok(sailedNm([a, b]) > distanceNm(a, b) + 5);
  assert.equal(wayBetween(a, { ...b, t: T + 600 }).length, 2);
});
