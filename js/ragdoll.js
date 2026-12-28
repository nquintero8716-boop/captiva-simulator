// A person hit by the car: thirteen joints held together by stiff links, falling, tumbling and sliding under real gravity.
import { clamp } from './map.js';
//                   head        shoulders L R                 hips L R                       elbows L R                   hands L R                   knees L R                     ankles L R
export const JOINT = [[0, 1.66, 0], [-0.235, 1.40, 0], [0.235, 1.40, 0], [-0.085, 0.89, 0], [0.085, 0.89, 0], [-0.26, 1.11, 0], [0.26, 1.11, 0], [-0.27, 0.80, -0.04], [0.27, 0.80, -0.04], [-0.085, 0.46, 0], [0.085, 0.46, 0], [-0.085, 0.06, 0], [0.085, 0.06, 0]];
const LINK = [[0, 1], [0, 2], [1, 2], [3, 4], [1, 3], [2, 4], [1, 4], [2, 3], [1, 5], [5, 7], [2, 6], [6, 8], [3, 9], [9, 11], [4, 10], [10, 12]];
const APART = [[0, 3, 0.62], [0, 4, 0.62], [1, 7, 0.26], [2, 8, 0.26], [3, 11, 0.36], [4, 12, 0.36], [9, 10, 0.13], [11, 12, 0.12], [1, 9, 0.38], [2, 10, 0.38]];      // joints only fold so far
const R = [0.12, 0.11, 0.11, 0.12, 0.12, 0.05, 0.05, 0.05, 0.05, 0.07, 0.07, 0.06, 0.06], G = 9.81, STEP = 1 / 120;
const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export class Ragdoll {
  // toWorld turns a joint of the standing body into a place in the world
  constructor(toWorld, h, car, rnd = Math.random) {
    this.p = JOINT.map((j) => toWorld(j)); this.h = h; this.rest = LINK.map(([a, b]) => len(JOINT[a], JOINT[b]) * h); this.acc = 0; this.still = 0; this.age = 0; this.air = 0; this.r2 = rnd() - 0.5;
    const v = Math.hypot(car.vel[0], car.vel[2]), up = Math.min(9, 0.8 + 0.34 * v), side = (rnd() - 0.5) * 0.35 * v, nx = car.vel[0] / v, nz = car.vel[2] / v, twist = (rnd() - 0.5) * 6;
    // the bumper takes the legs first, so the body folds over the hood and spins
    const c = this.p[3]; this.q = this.p.map((p, i) => { const low = i > 8 ? 1.25 : i === 3 || i === 4 ? 1.12 : i === 0 ? 0.78 : 0.92, k = low * (1 + (rnd() - 0.5) * 0.12) * v * 1.08, vx = nx * k - nz * side - (p[2] - c[2]) * twist, vz = nz * k + nx * side + (p[0] - c[0]) * twist, vy = up * (i > 8 ? 1.3 : 0.95) + rnd() * 0.5; return [p[0] - vx * STEP, p[1] - vy * STEP, p[2] - vz * STEP]; });
  }
  update(dt, map, car) {
    this.age += dt; this.acc = Math.min(this.acc + dt, 0.07); const near = map.near(this.p[3][0], this.p[3][2]); let n = 0; while (this.acc >= STEP && n++ < 9) { this.acc -= STEP; if (this.still < 1.2) this.step(map, car, near); }
    if (this.still >= 1.2 && Math.hypot(this.p[3][0] - car.p[0], this.p[3][2] - car.p[2]) < 4 && Math.hypot(car.vel[0], car.vel[2]) > 0.4) this.still = 0;      // driven into again
  }
  step(map, car, near) {
    const P = this.p, Q = this.q, top = 28 * STEP; let fast = 0;
    for (let i = 0; i < 13; i++) { const p = P[i], q = Q[i]; for (let k = 0; k < 3; k++) { const v = clamp((p[k] - q[k]) * 0.9994, -top, top); q[k] = p[k]; p[k] += v; } p[1] -= G * STEP * STEP; }
    for (let n = 0; n < 8; n++) {
      LINK.forEach(([a, b], i) => this.pull(P[a], P[b], this.rest[i])); for (const [a, b, d] of APART) if (len(P[a], P[b]) < d * this.h) this.pull(P[a], P[b], d * this.h);
    }
    const s = Math.sin(car.yaw), c = Math.cos(car.yaw); let ground = false;
    for (let i = 0; i < 13; i++) {
      const p = P[i], q = Q[i], r = R[i];
      // the car: a low box for the hood and a taller one for the cabin
      const dx = p[0] - car.p[0], dz = p[2] - car.p[2], x = dx * c - dz * s, f = -dx * s - dz * c, y = p[1] - (car.p[1] - 0.66);
      if (Math.abs(x) < 0.93 + r && f < 2.11 + r && f > -2.53 - r) { const roof = (f > 1 ? 0.98 : f > 0.35 ? 0.98 + (1 - f) * 1.03 : 1.66) + r; if (y < roof && y > 0.05) { const a = roof - y, b = 0.93 + r - Math.abs(x), e = f > 0 ? 2.11 + r - f : f + 2.53 + r, m = Math.min(a, b, e); if (m === a) this.push(p, q, 0, 1, 0, a, car, 0.25); else if (m === b) { const g = Math.sign(x) || 1; this.push(p, q, c * g, 0, -s * g, b, car, 0.1); } else { const g = f > 0 ? 1 : -1; this.push(p, q, -s * g, 0, -c * g, e, car, 0.1); } } }
      // walls, posts and parked cars
      if (p[1] < 9) for (const o of near) {
        const ex = p[0] - o.x, ez = p[2] - o.z; if (!o.box) { const l = Math.hypot(ex, ez), d = o.r + r - l; if (d > 0 && l > 0.001) this.push(p, q, ex / l, 0, ez / l, d, null, 0.25); continue; }
        const lx = ex * o.c - ez * o.s, lz = ex * o.s + ez * o.c, a = o.hx + r - Math.abs(lx), b = o.hz + r - Math.abs(lz); if (a <= 0 || b <= 0) continue; const low = o.hx < 1.2 && o.hz < 3; if (low && p[1] - map.ground(o.x, o.z).y > 1.5) continue;      // over a parked car
        if (a < b) { const g = Math.sign(lx) || 1; this.push(p, q, g * o.c, 0, -g * o.s, a, null, 0.25); } else { const g = Math.sign(lz) || 1; this.push(p, q, g * o.s, 0, g * o.c, b, null, 0.25); }
      }
      const y0 = map.ground(p[0], p[2]).y + r; if (p[1] < y0) { ground = true; const vy = p[1] - q[1]; p[1] = y0; q[1] = y0 + (vy < -0.02 ? vy * 0.22 : 0); const vx = p[0] - q[0], vz = p[2] - q[2], v = Math.hypot(vx, vz), k = v > 1e-9 ? Math.max(0, 1 - 0.75 * G * STEP * STEP * 6 / v) : 0; q[0] = p[0] - vx * k; q[2] = p[2] - vz * k; }
      fast = Math.max(fast, len(p, q) / STEP);
    }
    this.down = ground; this.still = ground && fast < 0.35 ? this.still + STEP : 0;
  }
  pull(a, b, d) { const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], l = Math.hypot(x, y, z) || 1e-6, k = (l - d) / l * 0.5; a[0] += x * k; a[1] += y * k; a[2] += z * k; b[0] -= x * k; b[1] -= y * k; b[2] -= z * k; }
  // out of something solid along (nx, ny, nz); a moving car passes its speed on
  push(p, q, nx, ny, nz, d, car, bounce) {
    const V = car ? [car.vel[0] * STEP, car.vel[1] * STEP, car.vel[2] * STEP] : [0, 0, 0], v = [p[0] - q[0], p[1] - q[1], p[2] - q[2]], rel = (v[0] - V[0]) * nx + (v[1] - V[1]) * ny + (v[2] - V[2]) * nz; d = Math.min(d, 0.06); p[0] += nx * d; p[1] += ny * d; p[2] += nz * d;
    const j = rel < 0 ? -rel * (1 + bounce) : 0, f = 0.985; const w = [v[0] + nx * j, v[1] + ny * j, v[2] + nz * j]; for (let k = 0; k < 3; k++) { const n = [nx, ny, nz][k]; if (!n) w[k] = V[k] + (w[k] - V[k]) * f; q[k] = p[k] - w[k]; }
  }
}
// is this person touched by the car, and fast enough to be knocked over?
export function struck(x, z, car) { const dx = x - car.p[0], dz = z - car.p[2], s = Math.sin(car.yaw), c = Math.cos(car.yaw), r = dx * c - dz * s, f = -dx * s - dz * c; return Math.abs(r) < 1.12 && f < 2.33 && f > -2.73 && Math.hypot(car.vel[0], car.vel[2]) > 1.2; }
