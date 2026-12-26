// Pure functions of the collector: parsing, filtering and merging. No network here.

// A fix is { t: unix seconds, lat, lon, sog: knots|null, cog: degrees|null, src: 'bw'|'ow' }.

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Returns a clean fix, or null when the position is unusable. */
export function makeFix(time, lat, lon, sog, cog, src) {
  const t = Math.floor(new Date(time).getTime() / 1000);
  lat = num(lat);
  lon = num(lon);
  if (!Number.isFinite(t) || lat === null || lon === null) return null;
  // AIS sends 91/181 for "not available"; 0,0 is a GPS that has no fix yet.
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) return null;
  sog = num(sog);
  cog = num(cog);
  return {
    t,
    lat: +lat.toFixed(5),
    lon: +lon.toFixed(5),
    sog: sog !== null && sog >= 0 && sog < 102 ? +sog.toFixed(1) : null,
    cog: cog !== null && cog >= 0 && cog < 360 ? Math.round(cog) % 360 : null,
    src,
  };
}

/** BarentsWatch historic tracks: an array of flat AIS position objects. */
export function parseBarentsWatch(rows) {
  if (!Array.isArray(rows)) throw new Error('BarentsWatch: expected an array');
  return rows
    .map((r) => makeFix(r.msgtime, r.latitude, r.longitude, r.speedOverGround, r.courseOverGround, 'bw'))
    .filter(Boolean);
}

/** Open Waters track: a GeoJSON Feature with arrays aligned on the coordinates. */
export function parseOpenWaters(feature) {
  const g = feature?.geometry;
  if (!g?.coordinates?.length) return [];
  const coords = g.type === 'Point' ? [g.coordinates] : g.coordinates;
  const p = feature.properties ?? {};
  return coords
    .map(([lon, lat], i) => makeFix(p.times?.[i], lat, lon, p.sog?.[i], p.cog?.[i], 'ow'))
    .filter(Boolean);
}

/** Great-circle distance in nautical miles. */
export function distanceNm(a, b) {
  const r = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 2 * 3440.065 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const MAX_KNOTS = 35; // far above what the ship can do: only catches corrupt positions
const plausible = (a, b) => distanceNm(a, b) <= 1 + (MAX_KNOTS * Math.abs(b.t - a.t)) / 3600;

/** Drops isolated jumps: a point its neighbours cannot reach, while they can reach each other. */
export function despike(fixes) {
  return fixes.filter((f, i) => {
    const prev = fixes[i - 1];
    const next = fixes[i + 1];
    if (!prev || !next) return true;
    return plausible(prev, f) || plausible(f, next) || !plausible(prev, next);
  });
}

const STEP_S = 10 * 60; // under way: one point per 10 minutes
const STILL_S = 6 * 3600; // moored: one point per 6 hours
const STILL_NM = 0.1;

/**
 * Merges new fixes into the stored track. Stored points are never moved or dropped, so a late
 * satellite position fills a gap without rewriting history. The very latest fix is not stored
 * when it is redundant: it is returned as `last`.
 */
export function mergeTrack(stored, incoming) {
  const fresh = despike([...incoming].sort((a, b) => a.t - b.t || a.src.localeCompare(b.src)));
  const track = [...stored].sort((a, b) => a.t - b.t);
  for (const f of fresh) {
    let i = track.length;
    while (i > 0 && track[i - 1].t > f.t) i--;
    const near = [track[i - 1], track[i]].filter(Boolean);
    const redundant = near.some((n) => {
      const dt = Math.abs(n.t - f.t);
      return dt < STEP_S || (dt < STILL_S && distanceNm(n, f) < STILL_NM);
    });
    if (redundant || near.some((n) => !plausible(n, f))) continue;
    track.splice(i, 0, f);
  }
  return track;
}

/** Newest fix that is consistent with the track. */
export function latestFix(track, incoming, previous) {
  const end = track.at(-1);
  const all = [...track, ...incoming, ...(previous ? [previous] : [])].filter((f) => !end || plausible(end, f));
  return all.reduce((best, f) => (!best || f.t > best.t ? f : best), null);
}

// Compact storage: [t, lat, lon, sog, cog, src]
export const pack = (f) => [f.t, f.lat, f.lon, f.sog, f.cog, f.src];
export const unpack = ([t, lat, lon, sog, cog, src]) => ({ t, lat, lon, sog, cog, src });
