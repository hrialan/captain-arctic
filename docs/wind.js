// Animated wind on the map: particles carried by a small grid of current winds.
import { distanceNm } from './geo.js';

const KEY = 'wind-v1';
const HOURS = 3;

/** Loads a cols x rows grid of wind vectors around a point, cached for a few hours to spare the free API. */
export async function loadWind(center) {
  const cols = 7, rows = 5, dLon = 7, dLat = 6;
  const lon0 = Math.round(center.lon) - (dLon * (cols - 1)) / 2;
  const lat0 = Math.max(-84, Math.min(84 - dLat * (rows - 1), Math.round(center.lat) - (dLat * (rows - 1)) / 2));
  const id = `${lon0}/${lat0}/${Math.floor(Date.now() / (HOURS * 3600e3))}`;
  try {
    const cached = JSON.parse(localStorage.getItem(KEY));
    if (cached?.id === id) return cached.grid;
  } catch { /* storage unavailable: just fetch */ }
  const lats = [], lons = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    lats.push(lat0 + r * dLat);
    lons.push(((lon0 + c * dLon + 540) % 360) - 180);
  }
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}&current=wind_speed_10m,wind_direction_10m&wind_speed_unit=kn`, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`wind: HTTP ${res.status}`);
  const list = await res.json();
  const uv = list.map(({ current: c }) => {
    const a = (c.wind_direction_10m * Math.PI) / 180; // where it comes from
    return [-Math.sin(a) * c.wind_speed_10m, -Math.cos(a) * c.wind_speed_10m];
  });
  const grid = { cols, rows, dLon, dLat, lon0, lat0, uv };
  try { localStorage.setItem(KEY, JSON.stringify({ id, grid })); } catch { /* ignore */ }
  return grid;
}

export function sample(g, lon, lat) {
  const x = (lon - g.lon0) / g.dLon, y = (lat - g.lat0) / g.dLat;
  if (x < 0 || y < 0 || x >= g.cols - 1 || y >= g.rows - 1) return null;
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
  const at = (c, r) => g.uv[r * g.cols + c];
  return [0, 1].map((k) => (at(i, j)[k] * (1 - fx) + at(i + 1, j)[k] * fx) * (1 - fy) + (at(i, j + 1)[k] * (1 - fx) + at(i + 1, j + 1)[k] * fx) * fy);
}

export class WindLayer {
  constructor(map, grid) {
    this.map = map;
    this.grid = grid;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'wind-canvas';
    map.getCanvas().after(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.particles = [];
    this.on = false;
    this.visible = true;
    this.color = '#fff';
    map.on('move', () => this.clear());
    map.on('resize', () => this.resize());
    new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; this.run(); }).observe(this.canvas);
    document.addEventListener('visibilitychange', () => this.run());
    this.resize();
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.map.getContainer();
    const r = Math.min(2, devicePixelRatio || 1);
    Object.assign(this.canvas, { width: w * r, height: h * r });
    this.ctx.setTransform(r, 0, 0, r, 0, 0);
    this.w = w;
    this.h = h;
    this.count = Math.round(Math.min(650, (w * h) / 1500));
    this.clear();
  }

  clear() {
    this.ctx.clearRect(0, 0, this.w, this.h);
    this.particles = [];
    this.coverage = null;
  }

  spawn() {
    const g = this.grid;
    const { lng, lat } = this.map.unproject([Math.random() * this.w, Math.random() * this.h]);
    const lon = g.lon0 + ((((lng - g.lon0) % 360) + 360) % 360);
    if (!sample(g, lon, lat)) return null;
    // Thin out towards the edge of the grid, so that it does not end in a hard line.
    const x = (lon - g.lon0) / g.dLon, y = (lat - g.lat0) / g.dLat;
    if (Math.min(x, g.cols - 1 - x, y, g.rows - 1 - y) < Math.random()) return null;
    return { lon, lat, age: Math.random() * 90, xy: null };
  }

  set(on) {
    this.on = on;
    this.canvas.style.display = on ? '' : 'none';
    this.clear();
    this.run();
  }

  run() {
    const go = this.on && this.visible && !document.hidden;
    if (!go) { cancelAnimationFrame(this.frame); this.frame = null; return; }
    this.frame ??= requestAnimationFrame(() => this.step());
  }

  step() {
    const { ctx, map } = this;
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = 'rgba(0,0,0,.94)';
    ctx.fillRect(0, 0, this.w, this.h);
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = this.color;
    ctx.lineWidth = 1.5;
    const scale = 0.055 / 2 ** (map.getZoom() - 2); // same speed on screen at every zoom
    if (!map.isMoving()) {
      const { lng, lat } = map.getCenter();
      const center = { lon: lng, lat };
      // Same density whatever part of the screen the grid covers.
      this.coverage ??= Array.from({ length: 200 }, () => this.spawn()).filter(Boolean).length / 200;
      ctx.beginPath();
      for (let i = 0; i < this.count * this.coverage; i++) {
        let p = this.particles[i];
        const wind = p && p.age < 100 ? sample(this.grid, p.lon, p.lat) : null;
        if (!wind) { this.particles[i] = this.spawn(); continue; }
        p.lat += (wind[1] * scale) / 5;
        p.lon += (wind[0] * scale) / 5 / Math.max(0.15, Math.cos((p.lat * Math.PI) / 180));
        p.age++;
        if (distanceNm(p, center) > 4200) { p.age = 100; continue; } // over the horizon of the globe
        const q = map.project([p.lon, p.lat]);
        if (p.xy && Math.hypot(q.x - p.xy.x, q.y - p.xy.y) < 30) { ctx.moveTo(p.xy.x, p.xy.y); ctx.lineTo(q.x, q.y); }
        p.xy = q;
      }
      ctx.stroke();
    }
    this.frame = null;
    this.run();
  }
}
