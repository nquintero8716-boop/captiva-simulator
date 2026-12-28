// The small see-through car on the screen: which way the wheels point, and what is too close to the car.
import { clamp } from './map.js';
const FRONT = 2.11, REAR = 2.53, W = 0.925, REACH = 1.6;          // metres from the middle of the car
// ten zones: three in front, three behind, two on each side. Every zone feels from a few points on the bodywork
const Z = []; const zone = (id, pts, nr, nf, reach) => Z.push({ id, pts, nr, nf, reach, d: 9, a: 0 });
zone('fl', [[-0.9, FRONT - 0.12], [-0.62, FRONT]], -0.35, 0.94, REACH); zone('fm', [[-0.35, FRONT], [0, FRONT], [0.35, FRONT]], 0, 1, REACH); zone('fr', [[0.62, FRONT], [0.9, FRONT - 0.12]], 0.35, 0.94, REACH);
zone('rl', [[-0.9, -REAR + 0.1], [-0.62, -REAR]], -0.35, -0.94, REACH); zone('rm', [[-0.35, -REAR], [0, -REAR], [0.35, -REAR]], 0, -1, REACH); zone('rr', [[0.62, -REAR], [0.9, -REAR + 0.1]], 0.35, -0.94, REACH);
for (const s of [-1, 1]) { zone(s < 0 ? 'lf' : 'gf', [1.7, 1.2, 0.7, 0.2].map((f) => [s * W, f]), s, 0, 0.95); zone(s < 0 ? 'lb' : 'gb', [-0.3, -0.85, -1.4, -1.95].map((f) => [s * W, f]), s, 0, 0.95); }

const LINES = {
  fl: 'M14 38 Q19 20 36 13', fm: 'M43 11 Q60 7 77 11', fr: 'M84 13 Q101 20 106 38', rl: 'M14 186 Q19 204 36 210', rm: 'M43 212 Q60 215 77 212', rr: 'M84 210 Q101 204 106 186',
  lf: 'M11 50 Q9 78 9 107', lb: 'M9 116 Q9 146 11 175', gf: 'M109 50 Q111 78 111 107', gb: 'M111 116 Q111 146 109 175',
};
export class Around {
  constructor(el) {
    this.el = el; this.t = 0; this.out = {}; const wheel = (id, x, y) => `<g transform="translate(${x} ${y})"><g id="${id}"><rect x="-7.5" y="-17" width="15" height="34" rx="5" class="tire"/><path d="M-3-9H3M-3-3H3M-3 3H3M-3 9H3" class="tread"/></g></g>`;
    el.innerHTML = `<svg viewBox="0 0 120 222" aria-hidden="true">${Object.entries(LINES).map(([k, d]) => `<path d="${d}" class="zone" data-z="${k}"/>`).join('')}
      <path class="shell" d="M60 22C74 22 87 25 91 33C95 42 96 54 96 68L96 170C96 184 94 193 89 198C82 202 72 203 60 203C48 203 38 202 31 198C26 193 24 184 24 170L24 68C24 54 25 42 29 33C33 25 46 22 60 22Z"/>
      <path class="shell in" d="M32 84Q60 70 88 84L83 102Q60 95 37 102ZM39 180Q60 185 81 180L85 192Q60 197 35 192Z"/>
      ${wheel('wfl', 29, 58)}${wheel('wfr', 91, 58)}${wheel('wrl', 29, 163)}${wheel('wrr', 91, 163)}</svg>`;
    this.zones = Object.fromEntries([...el.querySelectorAll('.zone')].map((e) => [e.dataset.z, e])); this.front = [el.querySelector('#wfl'), el.querySelector('#wfr')];
  }
  // distance from every zone to the nearest solid thing
  sense(car, map, world) {
    const p = car.p, s = Math.sin(car.yaw), c = Math.cos(car.yaw), things = [];
    for (const o of map.near(p[0], p[2])) things.push(o); for (const k of world.cd) if (Math.abs(k.x - p[0]) < 5 && Math.abs(k.z - p[2]) < 5) things.push({ x: k.x, z: k.z, r: 0.17 }); for (const k of world.life.ppl) if (k.x !== undefined && Math.abs(k.x - p[0]) < 5 && Math.abs(k.z - p[2]) < 5) things.push({ x: k.x, z: k.z, r: 0.25 });
    const hit = {};
    for (const z of Z) {
      let best = 9; const nx = z.nr * c - z.nf * s, nz = -z.nr * s - z.nf * c;
      for (const [r, f] of z.pts) {
        const x = p[0] + r * c - f * s, y = p[2] - r * s - f * c;
        for (const o of things) {
          let dx = o.x - x, dz = o.z - y, d;
          if (o.box) { const lx = -dx * o.c + dz * o.s, lz = -dx * o.s - dz * o.c, qx = clamp(lx, -o.hx, o.hx), qz = clamp(lz, -o.hz, o.hz), ex = qx - lx, ez = qz - lz; d = Math.hypot(ex, ez); dx = ex * o.c + ez * o.s; dz = -ex * o.s + ez * o.c; if (d > z.reach) continue; }
          else { const l = Math.hypot(dx, dz); d = l - o.r; if (d > z.reach) continue; }
          const l = Math.hypot(dx, dz); if (l > 0.12 && (dx * nx + dz * nz) / l < 0.5) continue; best = Math.min(best, Math.max(0, d));
        }
        for (let d = 0.1; d <= z.reach && d < best; d += 0.25) if (map.wall(x + nx * d, y + nz * d, hit)) { best = Math.max(0, d - Math.min(hit.pen, 0.25)); break; }
      }
      z.d = best;
    }
  }
  update(car, map, world, dt) {
    this.t -= dt; if (this.t > 0) return; this.t = 0.066; this.sense(car, map, world);
    const turn = (car.steer / 530 * 30).toFixed(1); if (turn !== this.turn) { this.turn = turn; for (const w of this.front) w.setAttribute('transform', `rotate(${turn})`); }
    let near = 0; for (const z of Z) { const k = clamp(1 - z.d / z.reach, 0, 1); z.a += (k - z.a) * 0.45; near = Math.max(near, z.a); const show = z.a < 0.02 ? '0' : (0.25 + 0.75 * z.a).toFixed(2), col = z.d < 0.35 ? '#ff4030' : z.d < 0.75 ? '#ff9a1f' : '#ffd84a', key = show + col; if (this.out[z.id] !== key) { this.out[z.id] = key; const e = this.zones[z.id]; e.style.opacity = show; e.style.stroke = col; e.style.strokeWidth = (4 + 5 * z.a).toFixed(1); } }
    const o = (0.68 + 0.32 * Math.min(1, near * 1.6)).toFixed(2); if (o !== this.o) { this.o = o; this.el.style.opacity = o; }
  }
  get zonesNow() { return Object.fromEntries(Z.map((z) => [z.id, +z.d.toFixed(2)])); }
}
