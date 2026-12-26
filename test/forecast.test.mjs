import assert from 'node:assert/strict';
import { test } from 'node:test';
import { atHour, fetchForecast, fetchWindGrid } from '../docs/js/forecast.js';

const hourly = { time: [0, 3600, 7200], temperature_2m: [1, 2, 3] };
const answers = (url) => {
  if (url.includes('marine')) throw new Error('down');
  if (url.includes('noaa')) return [{ estimated_kp: 1 }, { estimated_kp: 4 }];
  return [{ hourly }, { hourly }];
};

test('takes the closest hour and stays within the series', () => {
  assert.equal(atHour(hourly, 3000).temperature_2m, 2);
  assert.equal(atHour(hourly, -9000).temperature_2m, 1);
  assert.equal(atHour(hourly, 1e6).temperature_2m, 3);
});

test('a forecast survives without the sea state, not without the air', async () => {
  const f = await fetchForecast({ lat: -24, lon: 48 }, async (u) => answers(u));
  assert.equal(f.sea, null);
  assert.equal(f.kp, 4);
  await assert.rejects(fetchForecast({ lat: 0, lon: 0 }, async () => { throw new Error('429'); }));
});

test('wind vectors point where the wind goes, on valid coordinates', async () => {
  let asked;
  const g = await fetchWindGrid({ lat: 80, lon: 175 }, async (u) => {
    asked = new URL(u).searchParams;
    return Array.from({ length: 35 }, () => ({ current: { wind_speed_10m: 10, wind_direction_10m: 90 } }));
  });
  assert.deepEqual(g.uv[0].map((v) => v + 0), [-10, 0]);
  assert.ok(asked.get('longitude').split(',').every((v) => Math.abs(v) <= 180));
  assert.ok(asked.get('latitude').split(',').every((v) => Math.abs(v) <= 84));
});
