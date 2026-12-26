// Weather requests, shared by the collector (once for everyone) and the page (only as a fallback).
// getJson(url) must return the parsed body or throw.
export const TROMSO = { lat: 69.65, lon: 18.96 };

const HOURLY = 'temperature_2m,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,wind_gusts_10m';

/** Hourly forecasts at a point and in Tromsø, sea state, and geomagnetic activity. */
export async function fetchForecast(p, getJson) {
  const lat = p.lat.toFixed(2), lon = p.lon.toFixed(2), span = '&forecast_days=4&timeformat=unixtime';
  const [air, sea, kp] = await Promise.allSettled([
    getJson(`https://api.open-meteo.com/v1/forecast?latitude=${lat},${TROMSO.lat}&longitude=${lon},${TROMSO.lon}${span}&wind_speed_unit=kn&hourly=${HOURLY}`),
    getJson(`https://marine-api.open-meteo.com/v1/marine?latitude=${lat}&longitude=${lon}${span}&hourly=wave_height,sea_surface_temperature`),
    getJson('https://services.swpc.noaa.gov/json/planetary_k_index_1m.json'),
  ]);
  if (air.status === 'rejected') throw air.reason;
  return {
    at: Math.round(Date.now() / 1000), lat: +lat, lon: +lon,
    ship: air.value[0].hourly, tromso: air.value[1].hourly,
    sea: sea.status === 'fulfilled' ? sea.value.hourly : null,
    kp: kp.status === 'fulfilled' ? kp.value.at(-1)?.estimated_kp ?? null : null,
  };
}

/** Grid of current wind vectors (knots, east and north) around a point. */
export async function fetchWindGrid(center, getJson) {
  const cols = 7, rows = 5, dLon = 7, dLat = 6;
  const lon0 = Math.round(center.lon) - (dLon * (cols - 1)) / 2;
  const lat0 = Math.max(-84, Math.min(84 - dLat * (rows - 1), Math.round(center.lat) - (dLat * (rows - 1)) / 2));
  const lats = [], lons = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    lats.push(lat0 + r * dLat);
    lons.push(((lon0 + c * dLon + 540) % 360) - 180);
  }
  const list = await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}&current=wind_speed_10m,wind_direction_10m&wind_speed_unit=kn`);
  const uv = list.map(({ current: c }) => {
    const a = (c.wind_direction_10m * Math.PI) / 180; // where it comes from
    return [-Math.sin(a) * c.wind_speed_10m, -Math.cos(a) * c.wind_speed_10m].map((v) => +v.toFixed(1));
  });
  return { cols, rows, dLon, dLat, lon0, lat0, uv };
}

/** Values of every series at the hour closest to t (seconds). */
export function atHour(hourly, t) {
  const i = Math.max(0, Math.min(hourly.time.length - 1, Math.round((t - hourly.time[0]) / 3600)));
  return Object.fromEntries(Object.entries(hourly).map(([k, list]) => [k, list[i]]));
}
