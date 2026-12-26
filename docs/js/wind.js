// Animated wind on the map: particles carried by a small grid of current winds.
import { distanceNm } from './geo.js';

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
    const r = Math.min(1.5, devicePixelRatio || 1);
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
    return { lon, lat, age: Math.random() * 45, xy: null };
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
    this.frame ??= requestAnimationFrame((t) => {
      this.frame = null;
      if (t - (this.last ?? 0) > 30) { // 30 pictures a second are enough, and half the work
        this.last = t;
        this.step();
      }
      this.run();
    });
  }

  step() {
    const { ctx, map } = this;
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = 'rgba(0,0,0,.88)';
    ctx.fillRect(0, 0, this.w, this.h);
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = this.color;
    ctx.lineWidth = 1.5;
    const scale = 0.11 / 2 ** (map.getZoom() - 2); // same speed on screen at every zoom
    if (!map.isMoving()) {
      const { lng, lat } = map.getCenter();
      const center = { lon: lng, lat };
      // Same density whatever part of the screen the grid covers.
      this.coverage ??= Array.from({ length: 200 }, () => this.spawn()).filter(Boolean).length / 200;
      ctx.beginPath();
      for (let i = 0; i < this.count * this.coverage; i++) {
        let p = this.particles[i];
        const wind = p && p.age < 50 ? sample(this.grid, p.lon, p.lat) : null;
        if (!wind) { this.particles[i] = this.spawn(); continue; }
        p.lat += (wind[1] * scale) / 5;
        p.lon += (wind[0] * scale) / 5 / Math.max(0.15, Math.cos((p.lat * Math.PI) / 180));
        p.age++;
        if (distanceNm(p, center) > 4200) { p.age = 50; continue; } // over the horizon of the globe
        const q = map.project([p.lon, p.lat]);
        if (p.xy && Math.hypot(q.x - p.xy.x, q.y - p.xy.y) < 60) { ctx.moveTo(p.xy.x, p.xy.y); ctx.lineTo(q.x, q.y); }
        p.xy = q;
      }
      ctx.stroke();
    }
  }
}
