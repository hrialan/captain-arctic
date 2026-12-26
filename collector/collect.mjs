// Fetches the public AIS positions of the ship and merges them into <dir>/track.json.
// Usage: node collector/collect.mjs <dir>
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { latestFix, mergeTrack, pack, parseBarentsWatch, parseOpenWaters, unpack } from './lib.mjs';

const SHIP = { name: 'Captain Arctic', imo: 1108134, mmsi: 228483900 };
const TRACK_START = Date.UTC(2026, 8, 1); // the ship was floated out in September 2026
const DAY = 86400e3;

const dir = process.argv[2] ?? 'data';
const file = join(dir, 'track.json');
const now = Date.now();
const iso = (ms) => new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z');

async function request(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: { 'User-Agent': 'ais-track-collector', Accept: 'application/json', ...options.headers },
    signal: AbortSignal.timeout(45000),
  });
  if (res.status === 404) return null;
  // Never print the body: an authentication error may echo what was sent.
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
  return res.json();
}

async function readStored() {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (e) {
    // Only a missing file means "start from scratch". A corrupt one must not be overwritten.
    if (e.code === 'ENOENT') return { points: [] };
    throw e;
  }
}

// Satellite positions can arrive hours late, so every run reads the last two days again.
function windowStart(points, src, oldest) {
  const own = points.filter((p) => p.src === src).at(-1);
  return Math.max(oldest, own ? Math.min(own.t * 1000, now - 2 * DAY) : oldest);
}

async function barentsWatch(points) {
  const { BARENTSWATCH_CLIENT_ID: id, BARENTSWATCH_CLIENT_SECRET: secret } = process.env;
  if (!id || !secret) return { state: 'not configured', fixes: [] };
  const token = await request('https://id.barentswatch.no/connect/token', {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret, scope: 'ais' }),
  });
  if (!token?.access_token) throw new Error('BarentsWatch: no access token');
  const from = iso(windowStart(points, 'bw', now - 14 * DAY + 3600e3)); // it keeps 14 days
  const rows = await request(
    `https://historic.ais.barentswatch.no/v1/historic/tracks/${SHIP.mmsi}/${from}/${iso(now)}`,
    { headers: { Authorization: `Bearer ${token.access_token}` } },
  );
  return { state: 'ok', fixes: parseBarentsWatch(rows ?? []) };
}

async function openWaters(points) {
  const base = `https://ais.openwaters.io/v1/vessels/${SHIP.mmsi}`;
  const vessel = await request(base);
  if (!vessel) return { state: 'ship never heard', fixes: [] };
  const v = vessel.properties ?? {};
  // The MMSI comes from a public ship list: refuse to follow another ship.
  if (v.imo && v.imo !== SHIP.imo) throw new Error(`MMSI ${SHIP.mmsi} belongs to IMO ${v.imo}`);
  const from = iso(windowStart(points, 'ow', TRACK_START));
  const track = await request(`${base}/track?${new URLSearchParams({ from, to: iso(now), limit: '1000' })}`);
  const fixes = parseOpenWaters(track);
  if (vessel.geometry) {
    fixes.push(...parseOpenWaters({
      geometry: vessel.geometry,
      properties: { times: [v.seen], sog: [v.sog], cog: [v.cog] },
    }));
  }
  return {
    state: 'ok',
    fixes,
    attribution: { ...track?.attribution, ...vessel.attribution },
    voyage: { destination: v.destination ?? null, eta: v.eta ?? null, navStatus: v.nav_status ?? null, seen: v.seen ?? null },
  };
}

const stored = await readStored();
const points = stored.points.map(unpack);
const names = ['barentswatch', 'openwaters'];
const results = await Promise.allSettled([barentsWatch(points), openWaters(points)]);

const incoming = [];
const sources = {};
results.forEach((r, i) => {
  const ok = r.status === 'fulfilled';
  if (ok) incoming.push(...r.value.fixes);
  sources[names[i]] = ok ? r.value.state : 'error';
  console.log(`${names[i]}: ${ok ? `${r.value.state}, ${r.value.fixes.length} positions` : r.reason.message}`);
});

const track = mergeTrack(points, incoming);
const last = latestFix(track, incoming, stored.last ? unpack(stored.last) : null);
const ow = results[1].value;
const out = {
  ship: SHIP,
  checked: iso(now),
  sources,
  attribution: { ...stored.attribution, ...ow?.attribution },
  voyage: ow?.voyage ?? stored.voyage ?? null,
  last: last && pack(last),
  points: track.map(pack),
};

await mkdir(dir, { recursive: true });
const head = JSON.stringify({ ...out, points: undefined }, null, 1).slice(0, -2);
await writeFile(file, `${head},\n "points": [\n${out.points.map((p) => JSON.stringify(p)).join(',\n')}\n]\n}\n`);
console.log(`track: ${points.length} -> ${track.length} points, last ${last ? iso(last.t * 1000) : 'none'}`);

// Red run only when no source answered: that is the case worth an e-mail.
if (Object.values(sources).every((s) => s === 'error' || s === 'not configured')) process.exitCode = 1;
