// 2011 Chevrolet Captiva 2.4 physics. Runs 1000 steps a second, separate from the graphics.
// Body axes: x = right, y = up, -z = forward. SI units.
import { clamp, lerp, smooth } from './map.js';

export const SPEC = {
  mass: 1768 + 75,                       // published kerb weight + driver
  unsprung: 46, cgH: 0.66, a: 1.164, b: 1.543,           // wheelbase 2.707 m, 57 % of the weight in front
  trackF: 1.569, trackR: 1.576,
  Ix: 2750, Iy: 3150, Iz: 760,           // pitch, yaw, roll inertia
  R: 0.357, Re: 0.349, Iw: 1.35,         // 235/60 R17 tyres
  kt: 240000, ct: 700,
  kF: 33900, kR: 31500, cF: 2400, cR: 2050, arbF: 15000, arbR: 6500,
  CdA: 1.09, rho: 1.2,
  maxSteer: 30 * Math.PI / 180, lock: 530,               // road-wheel angle and steering-wheel degrees
  brakeF: 3500, brakeR: 990, hand: 950,
  auto: { ratios: [4.584, 2.964, 1.912, 1.446, 1.0, 0.746], rev: 2.943, final: 3.23, idle: 680, Je: 0.24 },
  manual: { ratios: [3.82, 2.16, 1.48, 1.07, 0.83, 0.68], rev: 3.54, final: 4.24, idle: 780, Je: 0.2 },
  redline: 6500, eff: 0.9,
};
const TQ = [[0, 60], [500, 130], [1000, 172], [1500, 188], [2000, 199], [3000, 213], [4000, 226], [4600, 230], [5000, 227], [5600, 212], [6200, 186], [6600, 160], [7500, 90]];
export function wot(rpm) {
  for (let i = 1; i < TQ.length; i++) if (rpm < TQ[i][0]) return lerp(TQ[i - 1][1], TQ[i][1], (rpm - TQ[i - 1][0]) / (TQ[i][0] - TQ[i - 1][0]));
  return 0;
}
const RPM = 30 / Math.PI, G = 9.81;
// ---- Tyre: PAC2002 Magic Formula ----
// Shape coefficients come from the measured passenger tyre in Project Chrono (BSD-3, see README), scaled to a
// 235/60 R17 all-season tyre: less peak grip and a softer sidewall than the sporty tyre they were measured on.
const T = { Fz0: 5000, pCx: 1.6411, pDx1: 1.1739, pDx2: -0.16395, pEx1: 0.46403, pEx2: 0.25022, pKx1: 22.303, pKx2: 0.48896, pKx3: 0.21253,
  pCy: 1.3507, pDy1: 1.0489, pDy2: -0.18033, pDy3: -2.8821, pKy1: 21.92, pKy2: 2.0012, pTy1: 2.1439, pTy2: 1.9829,
  qB: 10.904, qC: 1.2136, qD1: 0.093509, qD2: -0.0092183, qE: -1.5697, lMux: 0.815, lMuy: 0.80, lKx: 0.9, lKy: 0.66 };
// normalised force curve: slope 1 at the origin, peak 1, then falling as the tyre slides
const curve = (k, C, E) => { const x = k / C; return Math.sin(C * Math.atan(x - E * (x - Math.atan(x)))); };

export class Car {
  constructor(map) {
    this.map = map; this.trans = 'auto'; this.abs = true; this.esc = true;
    const S = SPEC, st = (S.mass - 4 * S.unsprung) * G;
    this.ms = S.mass - 4 * S.unsprung;
    this.w = [0, 1, 2, 3].map((i) => {
      const f = i < 2, F0 = st * (f ? S.b : S.a) / (S.a + S.b) / 2, def = (F0 + S.unsprung * G) / S.kt;
      return { x: (i % 2 ? 1 : -1) * (f ? S.trackF : S.trackR) / 2, z: f ? -S.a : S.b, y0: S.R - def - S.cgH, F0,
        k: f ? S.kF : S.kR, c: f ? S.cF : S.cR, arb: f ? S.arbF : S.arbR, front: f, sgn: i % 2 ? 1 : -1, rc: f ? 0.07 : 0.12, temp: 30,
        t: 0, td: 0, om: 0, rot: 0, u: 0, v: 0, am: 1, Fn: F0, Fs: F0, Fx: 0, Fy: 0, sx: 0, sy: 0, Vx: 0, Vsx: 0, Vy: 0, brk: 0, g: { mat: 0 }, r: [0, 0, 0], T: [0, 0, 0] };
    });
    this.M = new Float64Array(9); this.hits = 0; this.reset(0, 0, 0);
  }
  reset(x, z, yaw) {
    const g = {}; this.map.sample(x, z, g);
    this.p = [x, g.y + SPEC.cgH, z]; this.q = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
    this.coolant ??= 24; this.fuel ??= 0; this.vel = [0, 0, 0]; this.om = [0, 0, 0]; this.acc = [0, 0, 0]; this.aLat = 0; this.aLon = 0;
    for (const w of this.w) { w.t = w.td = w.om = w.u = w.v = 0; w.am = 1; }
    this.running = false; this.we = 0; this.crank = 0; this.idleI = 0.12; this.thr = 0;
    this.sel = this.trans === 'auto' ? 'P' : 'N'; this.gear = this.trans === 'auto' ? 1 : 0; this.G = 0; this.shiftT = 1; this.gFrom = 0; this.sinceShift = 9; this.engage = 0;
    this.th = 0; this.lth = 0; this.pawl = null; this.lockup = 0; this.steer = 0; this.sv = 0; this.roll = 0; this.vac = 1; this.hsa = 0; this.cut = 0; for (const w of this.w) w.temp = 30; this.escOn = 0; this.absOn = 0; this.gasF = 0; this.stalled = false; this.speed = 0; this.impact = 0; this.odo = this.odo || 0;
  }
  setTransmission(t) {
    this.trans = t; this.sel = t === 'auto' ? (Math.abs(this.speed) < 0.5 ? 'P' : 'N') : 'N'; this.gear = t === 'auto' ? 1 : 0; this.G = 0; this.th = this.lth = 0; this.engage = 0; this.pawl = null; this.shiftT = 1;
  }
  // Selector. Returns null when accepted, or the reason the real car would refuse.
  select(s, inp) {
    if (s === this.sel) return null;
    if (this.trans === 'auto') {
      if (this.sel === 'P' && inp.brake < 0.1) return 'brake';
      if (s === 'R' && this.speed > 1.5) return 'moving';
      if (s === 'D' && this.speed < -1.5) return 'moving';
      if (s === 'P' && Math.abs(this.speed) > 1) return 'moving';
      this.sel = s; this.engage = 0; if (s === 'D') this.gear = this.gearForSpeed(); this.pawl = null; this.shiftT = 1; this.lockup = 0;
      return null;
    }
    if (s !== 'N' && inp.clutch < 0.55) return 'clutch';
    if (s === 'R' && this.speed > 1) return 'moving';
    this.sel = s; this.gear = s === 'N' ? 0 : s === 'R' ? -1 : +s; this.th = 0; return null;
  }
  gearForSpeed() { const R = SPEC.auto; let g = 1; while (g < 6 && this.speed / SPEC.Re * R.ratios[g - 1] * R.final * RPM > 2600) g++; return g; }
  get rpm() { return this.we * RPM; }

  step(dt, inp) {
    const S = SPEC, M = this.M, q = this.q, p = this.p, v = this.vel, om = this.om;
    { const [x, y, z, w] = q;
      M[0] = 1 - 2 * (y * y + z * z); M[1] = 2 * (x * y - z * w); M[2] = 2 * (x * z + y * w);
      M[3] = 2 * (x * y + z * w); M[4] = 1 - 2 * (x * x + z * z); M[5] = 2 * (y * z - x * w);
      M[6] = 2 * (x * z - y * w); M[7] = 2 * (y * z + x * w); M[8] = 1 - 2 * (x * x + y * y); }
    const ux = M[1], uy = M[4], uz = M[7];
    const wx = M[0] * om[0] + M[1] * om[1] + M[2] * om[2], wy = M[3] * om[0] + M[4] * om[1] + M[5] * om[2], wz = M[6] * om[0] + M[7] * om[1] + M[8] * om[2];
    this.speed = -(M[2] * v[0] + M[5] * v[1] + M[8] * v[2]);
    const vs = Math.abs(this.speed);
    this.roll = -(M[3] - 0);                    // small-angle body roll, positive = right side down
    this.grade = -M[5];                         // nose-up slope
    this.steering(dt, inp);

    const mid = this.steer / S.lock * S.maxSteer, L = S.a + S.b;
    let fx = 0, fy = 0, fz = 0, tx = 0, ty = 0, tz = 0, align = 0;
    for (let i = 0; i < 4; i++) {
      const w = this.w[i];
      let d = 0;
      if (w.front && Math.abs(mid) > 1e-5) { const Rr = L / Math.tan(mid); d = Math.atan(L / (Rr - w.x)); }
      d += w.sgn * (w.front ? 0.06 : -0.045) * w.t - (w.front ? 1.1e-6 : -0.35e-6) * w.Fy;      // toe change with travel, rubber bushes giving way (adds safe understeer)
        // the inner wheel turns more
      const by = w.y0 + w.t;
      const hx = M[0] * w.x + M[1] * by + M[2] * w.z, hy = M[3] * w.x + M[4] * by + M[5] * w.z, hzz = M[6] * w.x + M[7] * by + M[8] * w.z;
      const gr = this.map.sample(p[0] + hx, p[2] + hzz, w.g), nx = gr.nx, ny = gr.ny, nz = gr.nz;
      const dist = (p[1] + hy - gr.y) * ny, def = S.R - dist;
      const vhx = v[0] + wy * hzz - wz * hy, vhy = v[1] + wz * hx - wx * hzz, vhz = v[2] + wx * hy - wy * hx;
      const vn = (vhx + ux * w.td) * nx + (vhy + uy * w.td) * ny + (vhz + uz * w.td) * nz;
      let Fn = def > 0 ? S.kt * def - S.ct * vn : 0; if (Fn < 0) Fn = 0; if (Fn > 60000) Fn = 60000;
      w.Fn = Fn; w.nup = nx * ux + ny * uy + nz * uz;
      // wheel heading on the ground plane
      const sn = Math.sin(d), cs = Math.cos(d);
      const ax = M[0] * sn - M[2] * cs, ay = M[3] * sn - M[5] * cs, az = M[6] * sn - M[8] * cs;
      let rx = ay * nz - az * ny, ry = az * nx - ax * nz, rz = ax * ny - ay * nx; const rl = 1 / Math.hypot(rx, ry, rz); rx *= rl; ry *= rl; rz *= rl;
      const lx = ny * rz - nz * ry, ly = nz * rx - nx * rz, lz = nx * ry - ny * rx;
      const cx = hx - nx * dist, cy = hy - ny * dist, cz = hzz - nz * dist;
      const vcx = v[0] + wy * cz - wz * cy, vcy = v[1] + wz * cx - wx * cz, vcz = v[2] + wx * cy - wy * cx;
      const Vx = vcx * lx + vcy * ly + vcz * lz, Vy = vcx * rx + vcy * ry + vcz * rz, Vs = w.om * S.Re - Vx;
      w.Vx = Vx; w.Vsx = Vs; w.Vy = Vy;
      // camber: the body rolls, the suspension geometry corrects part of it
      const cam = (this.roll * w.sgn - 0.26 * w.t) , dfz = (Fn - T.Fz0) / T.Fz0;
      // rubber deflection builds up over a short rolling distance, and holds the car like a spring when it stands still
      const RX = 0.42, RY = clamp(T.pTy1 * Math.sin(2 * Math.atan(Fn / (T.pTy2 * T.Fz0))) * S.R, 0.15, 0.8);
      const Vr = Math.max(Math.abs(Vx), Math.abs(w.om * S.Re), Math.abs(Vy));
      w.u += dt * (Vs - Vr * w.u / RX); w.v += dt * (-Vy - Vr * w.v / RY);
      w.u = clamp(w.u, -RX, RX); w.v = clamp(w.v, -RY, RY);
      if (Fn <= 0) { w.u = w.v = 0; }
      const low = 0.045 * clamp(1 - Vr / 4, 0, 1), kx = w.u / RX + low * Vs, ky = w.v / RY - low * Vy + 0.055 * cam * w.sgn;
      const sv = Math.hypot(Vs, Vy), wet = this.map.wet || 0;
      let mu = gr.mu / (1 + 0.0020 * sv);                                       // sliding rubber heats up and loses grip
      if (wet && gr.mat < 2) mu *= 1 - wet * (0.27 + 0.2 * smooth(19, 36, Math.abs(Vx)));   // water, and aquaplaning at speed
      const mx = Math.max(0.3, T.pDx1 + T.pDx2 * dfz) * T.lMux * mu, my = Math.max(0.3, (T.pDy1 + T.pDy2 * dfz) * (1 + T.pDy3 * cam * cam)) * T.lMuy * mu;
      const Kx = Fn * (T.pKx1 + T.pKx2 * dfz) * Math.exp(T.pKx3 * dfz) * T.lKx, Ky = T.pKy1 * T.Fz0 * Math.sin(2 * Math.atan(Fn / (T.pKy2 * T.Fz0))) * T.lKy;
      let Fx = 0, Fy = 0; w.rho = 0;
      if (Fn > 1) {
        const nxk = kx * Kx / (mx * Fn), nyk = ky * Ky / (my * Fn), k = Math.hypot(nxk, nyk);
        if (k > 1e-7) { Fx = mx * Fn * curve(k, T.pCx, Math.min(0.9, T.pEx1 + T.pEx2 * dfz)) * nxk / k; Fy = my * Fn * curve(k, T.pCy, -0.05) * nyk / k; }
        w.rho = k / 2.6;                                                         // 1 = at the limit of grip
      }
      w.Fx = Fx; w.Fy = Fy; w.sx = kx; w.sy = ky;
      if (w.front) {                                                             // self-aligning: the trail shrinks as the tyre nears its limit
        const b = T.qB * ky, tr = Fn * (T.qD1 + T.qD2 * dfz) * (S.R / T.Fz0) * Math.cos(T.qC * Math.atan(b - T.qE * (b - Math.atan(b))));
        align += Fy * (0.022 * Math.sign(Vx || 1) * clamp(Math.abs(Vx), 0, 1) + tr) + 0.012 * Fx * w.sgn;
      }
      const Tx = lx * Fx + rx * Fy, Ty = ly * Fx + ry * Fy, Tz = lz * Fx + rz * Fy;
      const o = this.w[i ^ 1];
      let Fs = w.F0 + w.k * w.t + (w.td > 0 ? 0.75 : 1.3) * w.c * w.td + w.arb * (w.t - o.t);
      const jack = -Fy * w.sgn * w.rc / Math.abs(w.x) + (w.front ? -0.07 : 0.10) * (w.brk > 60 ? Fx : 0) * 1;   // suspension links carry part of the load directly
      Fs += jack; if (w.t > 0.085) Fs += 180000 * (w.t - 0.085); if (w.t < -0.1) Fs += 180000 * (w.t + 0.1);
      w.Fs = Fs;
      const Qx = Fn * nx, Qy = Fs * uy, Qz = Fn * nz;
      fx += Tx + Qx; fy += Ty + Qy; fz += Tz + Qz;
      tx += cy * Tz - cz * Ty + hy * Qz - hzz * Qy; ty += cz * Tx - cx * Tz + hzz * Qx - hx * Qz; tz += cx * Ty - cy * Tx + hx * Qy - hy * Qx;
    }
    this.align = align;
    this.assist(dt, inp, mid, wy, L);
    this.drivetrain(dt, inp);

    const va = Math.hypot(v[0], v[1], v[2]), drag = 0.5 * S.rho * S.CdA * va;
    fx -= drag * v[0]; fy -= drag * v[1]; fz -= drag * v[2];
    // underbody, bumper and roof touching the ground
    if (uy < 0.93 || vs < 40) for (const c of BODY) {
      const hx = M[0] * c[0] + M[1] * c[1] + M[2] * c[2], hy = M[3] * c[0] + M[4] * c[1] + M[5] * c[2], hzz = M[6] * c[0] + M[7] * c[1] + M[8] * c[2];
      if (p[1] + hy > 9) continue;
      const y = this.map.ground(p[0] + hx, p[2] + hzz).y - (p[1] + hy);
      if (y <= 0) continue;
      const vx = v[0] + wy * hzz - wz * hy, vy = v[1] + wz * hx - wx * hzz, vz = v[2] + wx * hy - wy * hx;
      const N = Math.max(0, 160000 * y - 9000 * vy), vt = Math.hypot(vx, vz) + 0.05, X = -0.5 * N * vx / vt, Z = -0.5 * N * vz / vt;
      fx += X; fy += N; fz += Z; tx += hy * Z - hzz * N; ty += hzz * X - hx * Z; tz += hx * N - hy * X; this.scrape = 1;
    }
    const A0 = fx / S.mass, A1 = fy / this.ms - G, A2 = fz / S.mass;
    // rotation in the body frame
    const bx = M[0] * tx + M[3] * ty + M[6] * tz, byy = M[1] * tx + M[4] * ty + M[7] * tz, bz = M[2] * tx + M[5] * ty + M[8] * tz;
    const ex = (bx - (S.Iz - S.Iy) * om[1] * om[2]) / S.Ix, ey = (byy - (S.Ix - S.Iz) * om[2] * om[0]) / S.Iy, ez = (bz - (S.Iy - S.Ix) * om[0] * om[1]) / S.Iz;
    const up = A0 * ux + A1 * uy + A2 * uz;
    for (const w of this.w) {                         // each wheel moves up and down on its own
      const pa = up + ez * w.x - ex * w.z;
      w.td += dt * ((w.Fn * w.nup - w.Fs) / S.unsprung - G * uy - pa);
      w.t = clamp(w.t + dt * w.td, -0.16, 0.14); w.rot = (w.rot + w.om * dt) % 6.283185307;
    }
    v[0] += A0 * dt; v[1] += A1 * dt; v[2] += A2 * dt; om[0] += ex * dt; om[1] += ey * dt; om[2] += ez * dt;
    p[0] += v[0] * dt; p[1] += v[1] * dt; p[2] += v[2] * dt;
    { const [x, y, z, w] = q, h = dt / 2, a = om[0] * h, b = om[1] * h, c = om[2] * h;
      let nx = x + w * a + y * c - z * b, ny = y + w * b + z * a - x * c, nz = z + w * c + x * b - y * a, nw = w - x * a - y * b - z * c;
      const l = 1 / Math.hypot(nx, ny, nz, nw); q[0] = nx * l; q[1] = ny * l; q[2] = nz * l; q[3] = nw * l; }
    const k = Math.min(1, dt * 12);
    this.aLat += k * (A0 * M[0] + A2 * M[6] - this.aLat); this.aLon += k * (-(A0 * M[2] + A2 * M[8]) - this.aLon);
    this.yawRate = wy; this.odo += vs * dt;
    this.tick = (this.tick | 0) + 1; if (this.tick % 4 === 0) this.collide();
  }

  // Steering column with real weight: hands, power assist, friction and the tyres all pull on it
  steering(dt, inp) {
    const S = SPEC;
    const D = Math.PI / 180, v = Math.abs(this.speed), wt = inp.weight ?? 1, th = this.steer * D;
    // tyres push back through the rack; the power steering takes most of it, less so at speed
    const back = (this.align || 0) / (S.lock * D / S.maxSteer) * lerp(0.42, 0.62, clamp(v / 30, 0, 1))
      + Math.sin(th / (S.lock * D) * S.maxSteer) * (this.w[0].Fn + this.w[1].Fn) * 0.0024 * smooth(0.3, 2, v);                   // the tilted steering axis lifts the nose, so its weight pushes the wheel straight
   
    const scrub = 4.2 * (1 - smooth(0.1, 1.5, v)) * (this.running ? 1 : 3.2);         // turning the tyres on the spot is hard work
    const fr = (0.42 + scrub) * wt, c = (1.05 + 0.75 * clamp(v / 30, 0, 1)) * wt;
    let Td = 0;
    if (inp.steerMode === 'angle') { const g = inp.grip ?? 40; Td = clamp((clamp(inp.steerTarget, -S.lock, S.lock) - this.steer) * D * 26 - this.sv * 0.5 + back, -g, g); }
    else if (inp.steerRate) Td = clamp((inp.steerRate * D - this.sv) * 6 + Math.sign(inp.steerRate) * 1.5 + back, -11, 11);
    let a = Td - back - c * this.sv; const J = 0.07;
    if (Math.abs(this.sv) < 0.02 && Math.abs(a) < fr) this.sv = 0;
    else { this.sv += dt * a / J; const f = dt * fr / J; this.sv = Math.abs(this.sv) <= f ? 0 : this.sv - Math.sign(this.sv) * f; }
    this.steer = (th + this.sv * dt) / D; if (Math.abs(this.steer) >= S.lock) { this.steer = Math.sign(this.steer) * S.lock; if (this.steer * this.sv > 0) this.sv = 0; }
    this.handTorque = Td;
  }

  // ABS, traction control and stability control, working the way the real modules do: through brakes and throttle
  assist(dt, inp, mid, yaw, L) {
    const S = SPEC, v = Math.abs(this.speed), pedal = clamp(inp.brake, 0, 1) ** 1.25;
    let absOn = 0;
    // brake booster: works from engine vacuum, with about two assisted presses left once the engine is off
    if (this.running) this.vac = Math.min(1, this.vac + dt * 0.8); else if (pedal > this.lastPedal) this.vac = Math.max(0, this.vac - (pedal - this.lastPedal) * 0.45); this.lastPedal = pedal;
    const boost = lerp(0.32, 1, smooth(0, 0.3, this.vac));
    // hill-start assist: keeps the brakes on for a moment while your foot moves to the gas
    if (this.esc && this.running && v < 0.3 && inp.brake > 0.15 && Math.abs(this.grade) > 0.035 && (this.sel === 'D' || this.gear > 0 ? this.grade > 0 : this.sel === 'R' && this.grade < 0) && this.sel !== 'P' && this.sel !== 'N') this.hsa = 1.6;
    else if (this.hsa > 0) { this.hsa -= dt * (inp.gas > 0.12 ? 4 : 1); if (v > 1) this.hsa = 0; }
    for (const w of this.w) {
      const fade = 1 - 0.35 * smooth(330, 650, w.temp); let T = Math.max(pedal * boost, this.hsa > 0 ? 0.35 : 0) * (w.front ? S.brakeF : S.brakeR) * fade;
      w.temp += dt * (Math.abs(w.brk * w.om) / (w.front ? 4600 : 3000) - (w.temp - 28) * (0.004 + 0.0011 * v));
      if (this.abs && v > 1.6 && T > 0) {
        const slip = -w.Vsx * Math.sign(w.Vx) / Math.max(1, Math.abs(w.Vx));
        if (slip > 0.135) { w.am -= 11 * dt * (0.25 + w.am); absOn = 1; } else if (slip < 0.095) w.am += 4.5 * dt;
        w.am = clamp(w.am, 0.04, 1); T *= w.am;
      } else w.am = 1;
      if (!w.front) T += inp.hand * S.hand;
      w.brk = T;
    }
    this.absOn = Math.max(absOn, this.absOn - dt * 4);
    let act = 0;
    if (this.esc) {
      const sl = Math.max(this.w[0].Vsx, this.w[1].Vsx) * Math.sign(this.G || 1), lim = 0.45 + 0.1 * v;
      if (sl > lim && inp.gas > 0.02) { this.cut = Math.min(0.95, this.cut + 7 * dt); act = 1; } else this.cut = Math.max(0, this.cut - 1.8 * dt);
      const dw = this.w[0].om - this.w[1].om;
      if (v < 14 && Math.abs(dw) > 4 && inp.gas > 0.05 && Math.abs(this.steer) < 200) this.w[dw * Math.sign(this.G || 1) > 0 ? 0 : 1].brk += Math.min(900, Math.abs(dw) * 60);
      if (this.speed > 6) {
        const des = clamp(-this.speed * Math.tan(mid) / (L + 0.0045 * v * v), -7.4 / v, 7.4 / v), e = yaw - des, m = Math.abs(e);
        if (m > 0.09) {
          const over = Math.abs(yaw) > Math.abs(des) || yaw * des < 0, F = Math.min(2600, (m - 0.09) * 16000); act = 1;
          if (over) this.w[yaw > 0 ? 1 : 0].brk += F;                       // brake the outer front wheel
          else { this.w[des > 0 ? 2 : 3].brk += F * 0.35; this.cut = Math.min(0.8, this.cut + 4 * dt); }
        }
      }
    } else this.cut = 0;
    this.escOn = Math.max(act, this.escOn - dt * 3);
  }

  drivetrain(dt, inp) {
    const S = SPEC, auto = this.trans === 'auto', T = auto ? S.auto : S.manual, W = this.w, f = (W[0].om + W[1].om) / 2;
    const gas = clamp(inp.gas, 0, 1);
    this.cut = Math.min(this.cut, clamp((this.we * RPM - 1100) / 1500, 0, 1));      // never chokes the engine near stalling speed
    this.gasF += (gas - this.gasF) * Math.min(1, dt * 14);
    // ---- engine ----
    const rpm = this.we * RPM, fric = 19 + 0.0052 * rpm;
    let Te = 0;
    if (this.crank > 0) {
      this.crank -= dt; if (rpm < 260) Te = 95 - 0.2 * rpm; else Te = -fric * 0.2;
      if (this.crank <= 0) { this.running = true; this.stalled = false; this.idleI = 0.3; this.grace = 0.7; }
    } else if (this.running) {
      this.coolant = Math.min(91, this.coolant + dt * (0.10 + 0.5 * (this.load || 0))); const err = T.idle + 430 * (1 - smooth(20, 70, this.coolant)) * (auto && this.sel !== 'P' && this.sel !== 'N' ? 0.35 : 1) - rpm; let idle = 0;
      if (rpm < T.idle * 1.7) { this.idleI = clamp(this.idleI + err * dt * 0.0011, 0.03, 0.42); idle = clamp(this.idleI + err * 0.0011, 0, 0.5); } else this.idleI = 0.13;
      let th = Math.max(this.gasF * (1 - this.cut), idle * (1 - this.gasF)); if (this.gasF > 0) th = Math.min(1, this.gasF * (1 - this.cut) + idle * (1 - this.gasF));
      // at low revs an engine reaches most of its torque with a small throttle opening
      if (this.gasF > 0) th = Math.max(th, 1 - (1 - this.gasF * (1 - this.cut)) ** lerp(2.7, 1.25, clamp((rpm - 900) / 4600, 0, 1)));
      if (rpm > S.redline) th = 0;
      if (this.shiftT < 1 && this.up) th *= 0.65;
      Te = th * (wot(rpm) + fric) - fric; this.load = th; if (th > 0) this.fuel += dt * (Math.max(0, Te + fric) * this.we / (0.36 * 32e6) + 0.00006);                 // litres
      this.grace -= dt;
      if (rpm < 380 && this.grace < 0) { this.running = false; this.stalled = true; }
    } else { Te = -Math.min(fric + 14, this.we * T.Je / dt); this.load = 0; }

    let Tin = 0, GR = 0, Jin = 0.02;
    if (auto) {
      if (this.sel === 'D') this.autoShift(dt, gas, f);
      const tgt = this.sel === 'D' ? T.ratios[this.gear - 1] : this.sel === 'R' ? -T.rev : 0;
      if (this.shiftT < 1) { this.shiftT = Math.min(1, this.shiftT + dt / 0.38); this.G = lerp(this.gFrom, tgt * T.final, smooth(0, 1, this.shiftT)); } else this.G = tgt * T.final;
      GR = this.G; Jin = 0.05;
      this.engage = Math.min(1, this.engage + dt / 0.45);
      if (GR) {
        const wt = f * GR, we = Math.max(this.we, 0.1); let Tp, TR = 1;
        const K = 0.0039;
        if (wt < we) { const sr = clamp(wt / we, -0.5, 1), s = Math.max(sr, 0); Tp = K * we * we * (1 - s ** 4.5) * (1 + 0.1 * (s - sr)); TR = Math.max(1, 2.0 - sr * 1.15); }
        else { const sr = we / wt; Tp = -K * 0.8 * wt * wt * (1 - sr ** 4.5); }
        Tp = clamp(Tp, -250, 420) * this.engage;
        const want = this.sel === 'D' && this.gear >= 3 && this.shiftT >= 1 && this.sinceShift > 0.7 && gas < 0.8 && wt * RPM > 1150 ? 1 : 0;
        this.lockup = clamp(this.lockup + (want ? 1.4 : -6) * dt, 0, 1);
        const lk = this.clutch('lth', this.we - wt, 300 * this.lockup ** 2, dt);
        this.we += dt * (Te - Tp - lk) / T.Je; Tin = Tp * TR + lk;
      } else { this.we += dt * (Te - 6 * this.engage) / T.Je; this.lth = 0; }
    } else {
      GR = this.G = this.gear === 0 ? 0 : (this.gear < 0 ? -T.rev : T.ratios[this.gear - 1]) * T.final;
      const grip = 1 - smooth(0.12, 0.8, inp.clutch);
      if (GR) { Tin = this.clutch('th', this.we - f * GR, 310 * grip ** 2.2, dt); } else this.th = 0;
      this.we += dt * (Te - Tin) / T.Je;
    }
    if (this.we < 0) this.we = 0;
    // ---- open differential to the front wheels ----
    const eff = Tin * GR * f > 0 ? S.eff : 1 / S.eff;
    let Tc = Tin * GR * (Math.abs(f) > 0.5 ? eff : S.eff);
    if (auto && this.sel === 'P') {                       // parking pawl: the car rocks onto it like the real one
      if (this.pawl === null && Math.abs(f) < 1.5) this.pawl = 0;
      if (this.pawl !== null) { this.pawl += f * dt; Tc = -9000 * this.pawl - 110 * f; }
    }
    const Jc = Jin * GR * GR, tl = -W[0].Fx * S.Re, tr = -W[1].Fx * S.Re;
    const sum = (tl + tr + Tc) / (S.Iw + Jc / 2), Td = Tc - Jc * sum / 2;
    W[0].om += dt * (tl + Td / 2) / S.Iw; W[1].om += dt * (tr + Td / 2) / S.Iw;
    W[2].om -= dt * W[2].Fx * S.Re / S.Iw; W[3].om -= dt * W[3].Fx * S.Re / S.Iw;
    for (const w of W) {                                  // brakes and rolling resistance can stop a wheel but never reverse it
      const J = S.Iw + (w.front ? Jc / 4 : 0), d = dt * (w.brk + w.g.crr * w.Fn * S.Re) / J;
      w.om = Math.abs(w.om) <= d ? 0 : w.om - Math.sign(w.om) * d;
    }
  }
  // Friction clutch with a springy hub: slips above its limit, otherwise locks solid
  clutch(key, dw, cap, dt) {
    if (cap < 0.5) { this[key] = 0; return 0; }
    const k = 700, c = 5; this[key] += dw * dt; let T = k * this[key] + c * dw;
    if (Math.abs(T) > cap) { T = Math.sign(T) * cap; this[key] = clamp((T - c * dw) / k, -cap / k, cap / k); }
    return T;
  }
  autoShift(dt, gas, f) {
    const T = SPEC.auto; this.sinceShift += dt;
    if (this.shiftT < 1 || this.sinceShift < 0.55) return;
    const r = (g) => f * T.ratios[g - 1] * T.final * RPM, g = this.gear;
    const up = gas < 0.03 && this.grade < -0.045 ? 4200 : gas > 0.92 ? 6150 : lerp(1750, 5200, gas ** 1.35), slip = this.w[0].Vsx + this.w[1].Vsx > 3;
    let to = g;
    if (g < 6 && r(g) > up && !slip && r(g + 1) > 1050) to = g + 1;
    else if (g > 1) {
      const hold = gas < 0.03 && this.grade < -0.045 && this.speed > 5; let down = hold ? 2700 : gas > 0.92 ? 5500 : lerp(1450, 3900, gas ** 1.5); if (g === 2) down = Math.min(down, gas > 0.92 ? 5300 : lerp(900, 3300, gas));
      let n = g; while (n > 1 && r(n - 1) < down) { n--; if (gas < 0.6) break; } to = n;
    }
    if (to !== g) { this.up = to > g; this.gear = to; this.gFrom = this.G; this.shiftT = 0; this.sinceShift = 0; this.lockup = 0; this.shifted = 1; }
  }
  startEngine(inp) {
    if (this.running || this.crank > 0) return null;
    if (this.trans === 'auto' && this.sel !== 'P' && this.sel !== 'N') return 'park';
    if (this.trans === 'auto' && inp.brake < 0.05) return 'brakeStart';
    if (this.trans === 'manual' && this.gear !== 0 && inp.clutch < 0.55) return 'clutchStart';
    this.crank = 0.85; return null;
  }
  stopEngine() { this.running = false; this.stalled = false; }

  // ---- collisions with buildings, poles, parked cars and barriers ----
  collide() {
    const M = this.M, p = this.p;
    if (p[1] > 14) return;
    const list = this.map.near(p[0], p[2]);
    const fx = -M[2], fz = -M[8], fl = 1 / Math.hypot(fx, fz), sx = fx * fl, sz = fz * fl;   // forward; right = (-sz, sx)
    for (const o of list) {
      const dx = o.x - p[0], dz = o.z - p[2];
      if (!o.box) {
        const f = dx * sx + dz * sz + MIDZ, r = -dx * sz + dz * sx, px = HL + o.r - Math.abs(f), py = HWID + o.r - Math.abs(r);
        if (px > 0 && py > 0) {
          if (px < py) { const s = Math.sign(f); this.hit(o.x, o.z, -sx * s, -sz * s, px); } else { const s = Math.sign(r); this.hit(o.x, o.z, sz * s, -sx * s, py); }
        }
        continue;
      }
      OV.o = o.car ? o : null;
      if (Math.abs(dx) + Math.abs(dz) > o.hx + o.hz + 5 && Math.hypot(dx, dz) > Math.hypot(o.hx, o.hz) + 3) continue;
      for (const c of RING) {
        const wx = p[0] + c[1] * sx - c[0] * sz, wz = p[2] + c[1] * sz + c[0] * sx, ex = wx - o.x, ez = wz - o.z;
        const lx = ex * o.c - ez * o.s, lz = ex * o.s + ez * o.c, a = o.hx - Math.abs(lx), b = o.hz - Math.abs(lz);
        if (a > 0 && b > 0) { let nx = 0, nz = 0, d; if (a < b) { nx = Math.sign(lx); d = a; } else { nz = Math.sign(lz); d = b; } if (d < 1.2) this.hit(wx, wz, nx * o.c + nz * o.s, -nx * o.s + nz * o.c, d); }
      }
      for (let i = 0; i < 4; i++) {
        const ex = i & 1 ? o.hx : -o.hx, ez = i & 2 ? o.hz : -o.hz, wx = o.x + ex * o.c + ez * o.s, wz = o.z - ex * o.s + ez * o.c, qx = wx - p[0], qz = wz - p[2];
        const f = qx * sx + qz * sz + MIDZ, r = -qx * sz + qz * sx, a = HL - Math.abs(f), b = HWID - Math.abs(r);
        if (a > 0 && b > 0) { if (a < b) { const s = Math.sign(f); this.hit(wx, wz, -sx * s, -sz * s, a); } else { const s = Math.sign(r); this.hit(wx, wz, sz * s, -sx * s, b); } }
      }
    }
    OV.o = null; for (const c of RING) { const wx = p[0] + c[1] * sx - c[0] * sz, wz = p[2] + c[1] * sz + c[0] * sx; if (this.map.wall(wx, wz, hitOut)) this.hit(wx, wz, hitOut.nx, hitOut.nz, hitOut.pen); }
  }
  hit(x, z, nx, nz, pen) {
    const p = this.p, v = this.vel, M = this.M, S = SPEC, om = this.om;
    p[0] += nx * pen * 0.5; p[2] += nz * pen * 0.5;
    const rx = x - p[0], ry = -0.12, rz = z - p[2];
    const wx = M[0] * om[0] + M[1] * om[1] + M[2] * om[2], wy = M[3] * om[0] + M[4] * om[1] + M[5] * om[2], wz = M[6] * om[0] + M[7] * om[1] + M[8] * om[2];
    const o = OV.o, vx = v[0] + wy * rz - wz * ry - (o ? o.vx : 0), vz = v[2] + wx * ry - wy * rx - (o ? o.vz : 0), vn = vx * nx + vz * nz;
    if (vn >= 0) return;
    const push = (dx, dz, j) => {
      v[0] += dx * j / S.mass; v[2] += dz * j / S.mass;
      const tx = ry * dz * j, ty = (rz * dx - rx * dz) * j, tz = -ry * dx * j;
      om[0] += (M[0] * tx + M[3] * ty + M[6] * tz) / S.Ix; om[1] += (M[1] * tx + M[4] * ty + M[7] * tz) / S.Iy; om[2] += (M[2] * tx + M[5] * ty + M[8] * tz) / S.Iz;
    };
    const c = rz * nx - rx * nz, eff = 1 / (1 / S.mass + c * c / S.Iy + ry * ry / S.Ix + (o ? 1 / 1300 : 0)), j = -(1 + (vn < -2 ? 0.12 : 0)) * vn * eff;
    push(nx, nz, j);
    const t = vx * -nz + vz * nx; push(-nz, nx, -Math.sign(t) * Math.min(0.35 * j, Math.abs(t) * eff * 0.5));
    this.impact = Math.max(this.impact, -vn); this.what = o ? 'car' : 'object'; if (o) { this.other = o.car; this.shove = [nx, nz, j / 1300, x, z]; o.vx -= nx * j / 1300; o.vz -= nz * j / 1300; }
    if (vn < -9) { this.running = false; this.stalled = true; }          // a hard crash cuts the engine
  }
}
const hitOut = {}, OV = { o: null };
const FRONT = -2.11, REAR = 2.53, HL = (REAR - FRONT) / 2, HWID = 0.925, MIDZ = (REAR + FRONT) / 2;
const RING = []; for (const x of [-1, -0.5, 0, 0.5, 1]) RING.push([x * HWID, -FRONT], [x * HWID, -REAR]); for (const z of [-1.2, -0.4, 0.5, 1.3]) RING.push([-HWID, z], [HWID, z]);
const BODY = [[-0.8, -0.42, FRONT + 0.1], [0.8, -0.42, FRONT + 0.1], [-0.8, -0.4, REAR - 0.1], [0.8, -0.4, REAR - 0.1], [0, -0.45, 0.2], [-0.92, -0.35, 0.2], [0.92, -0.35, 0.2], [-0.62, 1.06, -0.2], [0.62, 1.06, -0.2], [-0.62, 1.04, 1.9], [0.62, 1.04, 1.9], [-0.9, 0.3, -1.6], [0.9, 0.3, -1.6]];
