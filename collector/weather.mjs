// Fetches the weather where the ship is, or should be, and writes it to <dir>/weather.json for every visitor.
// Usage: node collector/weather.mjs <dir>. Never fails the run: the page can ask for the weather itself.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fetchForecast, fetchWindGrid } from '../docs/js/forecast.js';
import { estimate } from '../docs/js/voyage.js';
import { unpack } from './lib.mjs';
import { requestJson } from './request.mjs';

const dir = process.argv[2] ?? 'data';

// The free API counts calls per address, and the runner shares its address: requestJson insists a little.
async function getJson(url) {
  const data = await requestJson(url, {}, { timeout: 20000 });
  if (!data) throw new Error(`HTTP 404 from ${new URL(url).host}`);
  return data;
}

try {
  const track = JSON.parse(await readFile(join(dir, 'track.json'), 'utf8'));
  const last = unpack(track.last);
  const p = estimate(last, track.voyage?.destination, Date.now() / 1000) ?? last;
  const [forecast, wind] = await Promise.allSettled([fetchForecast(p, getJson), fetchWindGrid(p, getJson)]);
  if (forecast.status === 'rejected') throw forecast.reason;
  if (wind.status === 'rejected') console.log(`wind grid: ${wind.reason.message}`);
  await writeFile(join(dir, 'weather.json'), `${JSON.stringify({ ...forecast.value, wind: wind.value ?? null })}\n`);
  console.log(`weather: ok, sea ${forecast.value.sea ? 'ok' : 'missing'}, wind grid ${wind.value ? 'ok' : 'missing'}`);
} catch (e) {
  console.log(`weather: ${e.message}`);
}
