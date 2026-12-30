// Map layout and ground surface. No graphics here, so the physics can be tested on its own.
// Axes: x = east, y = up, z = south. Units are metres. Traffic drives on the right.

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;
export function rng(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }

// ---------- City grid ----------
export const SX = [-240, -80, 80, 240];      // north-south streets
export const SZ = [-160, 0, 160];            // east-west streets, z = 0 is the avenue
export const HALF = 5, AVE = 7.2;            // half widths
export const hz = (z) => (z === 0 ? AVE : HALF);
export const CITY = { x0: -245, x1: 245, z0: -165, z1: 165 };
const CURB = 0.15, WALK = 3;

// The north half of the city sits on a hill of up to 10 %
export function hill(x, z) {
  if (z > -12 || z < -330) return 0;
  const ax = Math.abs(x);
  if (ax > 420) return 0;
  return 8 * smooth(-12, -145, z) * (1 - smooth(-175, -330, z)) * (1 - smooth(255, 420, ax));
}

// Raised blocks and sidewalks, as rounded rectangles
export const slabs = [];
const slab = (x0, x1, z0, z1, r, kind) => { const s = { x0, x1, z0, z1, r, kind }; slabs.push(s); return s; };
const kinds = [['apartments', 'mixed', 'houses'], ['park', 'towers', 'lot']];
export const blocks = [];
for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) {
  const s = slab(SX[i] + HALF, SX[i + 1] - HALF, SZ[j] + hz(SZ[j]), SZ[j + 1] - hz(SZ[j + 1]), 7, 'block');
  s.use = kinds[j][i]; blocks.push(s);
}
slab(-248, 248, -168, -165, 1.4, 'walk');
slab(-248, 248, 165, 168, 1.4, 'walk');
for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
  const ord = (a, b) => [Math.min(a, b), Math.max(a, b)];
  slab(...ord(sx * 245, sx * 248), ...ord(sz * 7.2, sz * 168), 1.4, 'walk');
  slab(...ord(sx * 245, sx * 580), ...ord(sz * 7.2, sz * 10.2), 1.4, 'walk');
}
export const AVE_END = 605;

// Shopping centre car park, cut into the south-east block
export const LOT = { x0: 88, x1: 232, z0: 10.2, z1: 152 };
export const ramps = [                        // driveways over the sidewalk
  { x0: 155, x1: 165, z0: 7.2, z1: 10.2, axis: 'z' },
  { x0: 85, x1: 88, z0: 52, z1: 62, axis: 'x' },
  { x0: 232, x1: 235, z0: 52, z1: 62, axis: 'x' },
];
export const bumps = [                        // speed bumps
  { x: 80, z: 100, hw: 4.8 }, { x: -80, z: 85, hw: 4.8 }, { x: 240, z: 100, hw: 4.8 }, { x: -240, z: 85, hw: 4.8 },
];
export const BUMP_L = 0.9, BUMP_H = 0.075;

// ---------- Highway: a closed loop, addressed by s (along) and d (across, + is outwards) ----------
const CX = 260, CZ = 40, R = 380, ARC = R * Math.PI / 2;
export const HW = { len: 4 * CX + 4 * CZ + 4 * ARC, yellow: 1.6, lane: 3.5, edge: 12.1, shoulder: 14.6, rail: 15.4 };
export const GAPS = [CZ + ARC + CX, CZ + ARC + CX + HW.len / 2];   // median U-turns
export const GAP_HALF = 15;
export function hwPos(s, d, out = {}) {
  s = ((s % HW.len) + HW.len) % HW.len;
  let flip = 1;
  if (s >= HW.len / 2) { s -= HW.len / 2; flip = -1; }
  let x, z, nx, nz;
  if (s < CZ) { x = CX; z = s; nx = 1; nz = 0; }
  else if (s < CZ + ARC) { const a = (s - CZ) / R; x = CX; z = CZ; nx = Math.cos(a); nz = Math.sin(a); }
  else if (s < CZ + ARC + 2 * CX) { x = CX - (s - CZ - ARC); z = CZ; nx = 0; nz = 1; }
  else if (s < CZ + 2 * ARC + 2 * CX) { const a = Math.PI / 2 + (s - CZ - ARC - 2 * CX) / R; x = -CX; z = CZ; nx = Math.cos(a); nz = Math.sin(a); }
  else { x = -CX; z = CZ - (s - CZ - 2 * ARC - 2 * CX); nx = -1; nz = 0; }
  out.x = flip * (x + nx * (R + d)); out.z = flip * (z + nz * (R + d));
  out.nx = flip * nx; out.nz = flip * nz;          // outward
  out.tx = -out.nz; out.tz = out.nx;               // direction of travel on the city side
  return out;
}
const inv = { s: 0, d: 0, nx: 0, nz: 0 };
export function hwInv(x, z) {
  const cx = clamp(x, -CX, CX), cz = clamp(z, -CZ, CZ), ox = x - cx, oz = z - cz, l = Math.hypot(ox, oz);
  if (l < 100) { inv.d = -999; inv.s = 0; return inv; }
  inv.d = l - R; inv.nx = ox / l; inv.nz = oz / l;
  let a = Math.atan2(oz, ox), s;
  if (a < 0) a += 2 * Math.PI;
  const q = Math.PI / 2;
  if (oz === 0) s = ox > 0 ? cz : HW.len / 2 - cz;
  else if (ox === 0) s = oz > 0 ? CZ + ARC + CX - cx : HW.len / 2 + CZ + ARC + CX + cx;
  else if (a < q) s = CZ + a * R;
  else if (a < 2 * q) s = CZ + 2 * CX + a * R;
  else if (a < 3 * q) s = HW.len / 2 + CZ + (a - 2 * q) * R;
  else s = HW.len / 2 + CZ + 2 * CX + (a - 2 * q) * R;
  inv.s = ((s % HW.len) + HW.len) % HW.len;
  return inv;
}
// Exit and entrance ramps: distance along the highway from the avenue junction gives the ramp centre
export const RAMP = { d0: -38, lane: -13.85, half: 3.2, a: 14, b: 175, c: 330, end: 390 };
export function rampD(a) {
  a = Math.abs(a);
  if (a < RAMP.c) return lerp(RAMP.d0, RAMP.lane, smooth(RAMP.a, RAMP.b, a));
  return lerp(RAMP.lane, RAMP.lane + 3.5, smooth(RAMP.c, RAMP.end, a));
}
export const rampS = (s) => { const h = HW.len / 2; let r = s % h; if (r > h / 2) r -= h; return r; };

// ---------- Ground ----------
export const MAT = [
  { name: 'asphalt', mu: 1, crr: 0.011 },
  { name: 'concrete', mu: 0.95, crr: 0.012 },
  { name: 'grass', mu: 0.5, crr: 0.055 },
  { name: 'paint', mu: 0.9, crr: 0.011 },
];
// Training yard for the reverse-parking test, far away from the city: a lane with a row of spaces on each side
export const YARD = { x: 0, z: 2600, hx: 33, hz: 11.6, bw: 2.9, bl: 5.4, lane: 4.4, bays: [], targets: [] };
for (const open of [-1, 1]) for (let i = 0; i < 15; i++) YARD.bays.push({ x: -20.3 + i * YARD.bw, z: YARD.z - open * (YARD.lane + YARD.bl / 2), open });
for (const [i, go] of [[7, 1], [9, 1], [21, -1], [23, -1], [22, 1], [6, -1]]) YARD.targets.push({ ...YARD.bays[i], i, go });
const g = { y: 0, m: 0 };
function sd(s, x, z) {
  const qx = Math.abs(x - (s.x0 + s.x1) / 2) - (s.x1 - s.x0) / 2 + s.r, qz = Math.abs(z - (s.z0 + s.z1) / 2) - (s.z1 - s.z0) / 2 + s.r;
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - s.r;
}
export function driveway(x, z) {              // 0..1 height of the driveway profile, or -1 when not on one
  for (const r of ramps) {
    const al = r.axis === 'x' ? z : x, ac = r.axis === 'x' ? x : z;
    const l0 = r.axis === 'x' ? r.z0 : r.x0, l1 = r.axis === 'x' ? r.z1 : r.x1;
    const a0 = r.axis === 'x' ? r.x0 : r.z0, a1 = r.axis === 'x' ? r.x1 : r.z1;
    if (al < l0 || al > l1 || ac < a0 - 1 || ac > a1 + 1) continue;
    return Math.min(smooth(a0 - 1, a0 + 0.8, ac), 1 - smooth(a1 - 0.8, a1 + 1, ac));
  }
  return -1;
}
export function ground(x, z) {
  const h = hill(x, z), ax = Math.abs(x), az = Math.abs(z);
  g.m = 2; g.y = h - 0.02; if (z > 2000) { if (ax < YARD.hx && Math.abs(z - YARD.z) < YARD.hz) { g.m = 0; g.y = rough(x, z); } return g; }
  const near = ax < 600 && az < 172;
  if (near) {
    const dw = driveway(x, z);
    if (dw >= 0) { g.m = 1; g.y = h + dw * CURB; return g; }
    let up = 0, block = null;
    for (const s of slabs) {
      if (x < s.x0 - 0.3 || x > s.x1 + 0.3 || z < s.z0 - 0.3 || z > s.z1 + 0.3) continue;
      const d = sd(s, x, z);
      if (d < 0.05) { const u = smooth(0.05, -0.2, d); if (u > up) { up = u; block = s; } }
    }
    if (block && block.use === 'lot') {
      const m = Math.min(x - LOT.x0, LOT.x1 - x, z - LOT.z0, LOT.z1 - z);
      if (m > 0) { g.m = 0; g.y = h + CURB * smooth(0.25, 0, m) + rough(x, z); return g; }
    }
    if (block) {
      const inner = block.kind === 'block' && sd(block, x, z) < -WALK && (block.use === 'park' || block.use === 'houses');
      g.m = inner ? 2 : 1; g.y = h + up * CURB; return g;
    }
    if ((x >= CITY.x0 && x <= CITY.x1 && z >= CITY.z0 && z <= CITY.z1) || (az < AVE && ax < AVE_END)) {
      g.m = 0; g.y = h + rough(x, z);
      for (const b of bumps) if (Math.abs(x - b.x) < b.hw && Math.abs(z - b.z) < BUMP_L) g.y += BUMP_H * 0.5 * (1 + Math.cos(Math.PI * (z - b.z) / BUMP_L));
      return g;
    }
  }
  const p = hwInv(x, z);
  if (p.d > -60) {
    if (Math.abs(p.d) < HW.shoulder) { g.m = 0; g.y = rough(x, z) * 0.7; return g; }
    const rs = rampS(p.s);
    if (Math.abs(rs) < RAMP.end && Math.abs(p.d - rampD(rs)) < RAMP.half) { g.m = 0; g.y = rough(x, z); return g; }
  }
  if (az < 17.2 && ax > 588 && ax < AVE_END && az >= AVE) {      // corner flare at the ramps
    if (Math.hypot(ax - 588.8, az - 17.2) > 10) { g.m = 0; g.y = 0; return g; }
  }
  g.y += 0.012 * (Math.sin(x * 1.9 + z * 0.7) + Math.sin(z * 2.3 - x * 0.6));
  return g;
}
// Small road unevenness so the car never feels like it is on glass
function rough(x, z) {
  return 0.0016 * (Math.sin(x * 0.83 + z * 0.31) + Math.sin(z * 0.91 - x * 0.27) + 0.6 * Math.sin((x + z) * 2.7) + 0.5 * Math.sin((x - z) * 4.1));
}
export function sample(x, z, out) {
  const e = 0.13;
  const a = ground(x - e, z).y, m = g.m, b = ground(x + e, z).y, c = ground(x, z - e).y, d = ground(x, z + e).y;
  const gx = (a - b) / (2 * e), gz = (c - d) / (2 * e), l = 1 / Math.sqrt(gx * gx + gz * gz + 1);
  out.y = (a + b + c + d) / 4; out.nx = gx * l; out.ny = l; out.nz = gz * l; out.mat = m; out.mu = MAT[m].mu; out.crr = MAT[m].crr;
  return out;
}

// Guard rails and the median barrier. Returns penetration depth and the push-out direction.
export function wall(x, z, out) {
  if (Math.abs(x) < 500 && Math.abs(z) < 330) return false;
  const p = hwInv(x, z);
  if (p.d < -40) return false;
  const ad = Math.abs(p.d);
  if (ad < 0.32) {
    for (const c of GAPS) if (Math.abs(p.s - c) < GAP_HALF) return false;
    const s = p.d < 0 ? -1 : 1;
    out.pen = 0.32 - ad; out.nx = p.nx * s; out.nz = p.nz * s; return true;
  }
  if (p.d > HW.rail - 0.1 && p.d < HW.rail + 6) { out.pen = p.d - HW.rail + 0.1; out.nx = -p.nx; out.nz = -p.nz; return true; }
  if (p.d < -HW.rail + 0.1 && p.d > -HW.rail - 0.3 && Math.abs(rampS(p.s)) > RAMP.end + 20) {
    const inside = p.d > -HW.rail - 0.1;
    out.pen = inside ? -HW.rail + 0.1 - p.d : p.d + HW.rail + 0.3; const s = inside ? 1 : -1;
    out.nx = p.nx * s; out.nz = p.nz * s; return true;
  }
  return false;
}

// ---------- Objects ----------
export const obstacles = [], buildings = [], trees = [], lamps = [], parked = [], cones = [], signs = [], signals = [], bays = [];
const rnd = rng(20110);
const pole = (x, z, r) => obstacles.push({ x, z, r });
const solid = (x, z, hx, hzz, yaw = 0) => obstacles.push({ x, z, hx, hz: hzz, c: Math.cos(yaw), s: Math.sin(yaw), box: true });
function building(x0, x1, z0, z1, h, kind) {
  const base = Math.min(hill(x0, z0), hill(x1, z0), hill(x0, z1), hill(x1, z1)), top = Math.max(hill(x0, z0), hill(x1, z0), hill(x0, z1), hill(x1, z1));
  buildings.push({ x0, x1, z0, z1, y: base, top: top + 0.15, h, kind, tint: rnd() });
  solid((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2);
}
function rowX(x0, x1, z0, z1, o) { let x = x0; while (x < x1 - 7) { let w = lerp(o.w[0], o.w[1], rnd()); if (x1 - x - w < 8) w = x1 - x; building(x, x + w - (o.gap || 0), z0, z1, lerp(o.h[0], o.h[1], rnd() ** 1.6), o.k[(rnd() * o.k.length) | 0]); x += w; } }
function rowZ(x0, x1, z0, z1, o) { let z = z0; while (z < z1 - 7) { let w = lerp(o.w[0], o.w[1], rnd()); if (z1 - z - w < 8) w = z1 - z; building(x0, x1, z, z + w - (o.gap || 0), lerp(o.h[0], o.h[1], rnd() ** 1.6), o.k[(rnd() * o.k.length) | 0]); z += w; } }
const styles = {
  apartments: { w: [16, 26], h: [10, 26], k: [0, 0, 3], dep: 16 }, mixed: { w: [12, 20], h: [7, 20], k: [0, 1, 3], dep: 16 },
  houses: { w: [11, 15], h: [5.5, 8], k: [3], dep: 11, gap: 2.5 }, towers: { w: [22, 34], h: [18, 58], k: [1, 2, 2], dep: 22 },
};
function tree(x, z, s = 1) { trees.push({ x, z, s: s * lerp(0.8, 1.3, rnd()), t: rnd() }); pole(x, z, 0.22); }
for (const b of blocks) {
  const o = styles[b.use], i = 3.4;
  if (o) {
    rowX(b.x0 + i, b.x1 - i, b.z0 + i, b.z0 + i + o.dep, o); rowX(b.x0 + i, b.x1 - i, b.z1 - i - o.dep, b.z1 - i, o);
    rowZ(b.x0 + i, b.x0 + i + o.dep, b.z0 + i + o.dep, b.z1 - i - o.dep, o); rowZ(b.x1 - i - o.dep, b.x1 - i, b.z0 + i + o.dep, b.z1 - i - o.dep, o);
  }
  if (b.use === 'park') for (let k = 0; k < 60; k++) tree(lerp(b.x0 + 8, b.x1 - 8, rnd()), lerp(b.z0 + 8, b.z1 - 8, rnd()), 1.2);
  for (let x = b.x0 + 16; x < b.x1 - 12; x += 22) for (const z of [b.z0 + 0.9, b.z1 - 0.9]) if (!(b.use === 'lot' && z < 20 && Math.abs(x - 160) < 9)) tree(x, z, 0.74);
}
rowX(-236, 236, -190, -172, { w: [14, 24], h: [6, 16], k: [0, 3, 3], gap: 1 });
rowX(-236, 236, 172, 190, { w: [16, 28], h: [7, 22], k: [0, 1, 3], gap: 1 });
for (const s of [-1, 1]) {
  for (const zz of [[-150, -20], [20, 150]]) rowZ(...(s < 0 ? [-268, -252] : [252, 268]), ...zz, { w: [16, 24], h: [6, 14], k: [0, 3], gap: 2 });
  for (let x = 290; x < 560; x += 27) for (const sz of [-1, 1]) {
    if (rnd() < 0.42) { const a = s * x, w = 9; building(a - w, a + w, sz > 0 ? 15 : -31, sz > 0 ? 31 : -15, lerp(5, 10, rnd()), rnd() < 0.5 ? 1 : 3); }
    else { tree(s * x + 4, sz * 14, 0.9); tree(s * x - 7, sz * 19, 1.1); }
  }
}
building(92, 228, 118, 150, 9, 4);           // supermarket
for (let k = 0; k < 330; k++) {
  const s = rnd() * HW.len, inside = rnd() < 0.5, d = inside ? -lerp(50, 110, rnd()) : lerp(20, 120, rnd()), p = hwPos(s, d);
  if (Math.abs(p.z) < 24 || (Math.abs(p.x) < 285 && Math.abs(p.z) < 200)) continue;
  tree(p.x, p.z, 1.4);
}

// Car park: bays, parked cars, cones for practice
export const START = { x: 158.5, z: 45.4, yaw: 0 };
for (const r of [{ z: 12, dir: 1 }, { z: 24.7, dir: -1 }, { z: 29.9, dir: 1 }, { z: 42.6, dir: -1 }, { z: 47.8, dir: 1 }])
  for (let i = 0; i < 46; i++) {
    const x = 100.2 + i * 2.6;
    if (r.z === 12 && Math.abs(x + 1.3 - 160) < 8) continue;
    bays.push({ x: x + 1.3, z: r.z + 2.6, open: r.dir });
    const mine = r.z === 42.6 && Math.abs(x + 1.3 - START.x) < 1.5;
    const next = r.z === 42.6 && Math.abs(x + 1.3 - START.x) < 3;
    const behind = r.z === 47.8 && Math.abs(x + 1.3 - START.x) < 1.5;
    if (!mine && !behind && (next || rnd() < 0.4)) parkCar(x + 1.3, r.z + 2.6 + (rnd() - 0.5) * 0.3, (rnd() < 0.5 ? 0 : Math.PI) + (rnd() - 0.5) * 0.04);
  }
function parkCar(x, z, yaw) { parked.push({ x, z, yaw, c: (rnd() * 7) | 0, suv: rnd() < 0.4 }); solid(x, z, 0.88, 2.15, yaw); }
parked.forEach((p) => { if (Math.abs(p.z - START.z) < 2 && Math.abs(p.x - START.x) < 3) { p.c = p.x < START.x ? 0 : 4; p.suv = p.x > START.x; } });
for (const x of [-80, 80]) for (const s of [-1, 1]) for (let z = -130; z < 130; z += 7.5) if (Math.abs(z) > 28 && rnd() < 0.16 && !bumps.some((b) => b.x === x && Math.abs(b.z - z) < 9) && Math.abs(z - 57) > 14) parkCar(x + s * 4.05, z, s > 0 ? 0 : Math.PI);
for (let i = 0; i < 7; i++) cones.push([112 + i * 14, 82]);
for (const [x, z] of [[196, 104], [196, 101.6], [202.8, 104], [202.8, 101.6], [199.4, 104.2]]) cones.push([x, z]);   // parallel parking box
for (const x of [125, 128.4]) for (let i = 0; i < 4; i++) cones.push([x, 96 + i * 4.5]);                                // reverse-in lane

// Street lights
for (const x of SX) for (let z = -135; z <= 135; z += 30) if (Math.abs(z) > 18 && Math.abs(z - 57) > 9) lamp(x + 5.7, z, -1, 0);
for (let x = -570; x <= 570; x += 32) if (!SX.some((s) => Math.abs(s - x) < 14)) { if (Math.abs(x - 160) > 8) lamp(x, 7.9, 0, -1); lamp(x, -7.9, 0, 1); }
for (const z of [28, 46]) for (const x of [97, 223]) lamp(x, z, x < 160 ? 1 : -1, 0);
function lamp(x, z, ax, az) { lamps.push({ x, z, ax, az }); pole(x, z, 0.11); }

// ---------- Traffic lights on the avenue ----------
for (const x of SX) {
  signals.push({ x: x + 7.6, z: 9.8, dx: 1, dz: 0, arm: 6.2, grp: 0, jx: x });   // for traffic heading east (far right corner)
  signals.push({ x: x - 7.6, z: -9.8, dx: -1, dz: 0, arm: 6.2, grp: 0, jx: x });
  signals.push({ x: x + 7.6, z: -9.8, dx: 0, dz: -1, arm: 5.1, grp: 1, jx: x });
  signals.push({ x: x - 7.6, z: 9.8, dx: 0, dz: 1, arm: 5.1, grp: 1, jx: x });
}
for (const s of signals) pole(s.x, s.z, 0.14);
// Seconds: avenue green 18, yellow 3, all red 2, streets green 14, yellow 3, all red 2
export function lightState(grp, t, jx, colombia) {
  t = (t + (jx + 240) * 0.05) % 42; if (grp) t = (t - 23 + 42) % 42;
  const go = grp ? 14 : 18;
  if (t < go) return 'g'; if (t < go + 3) return 'y';
  return colombia && t > 40.5 ? 'ry' : 'r';
}

// ---------- Street furniture, all solid ----------
export const props = [], power = [];
const free = (x, z, r) => !obstacles.some((o) => (o.box ? Math.abs(x - o.x) < o.hx + r && Math.abs(z - o.z) < o.hz + r : Math.hypot(x - o.x, z - o.z) < o.r + r));
const prop = (type, x, z, yaw, hx, hzz) => { if (!free(x, z, Math.max(hx, hzz) + 0.7)) return; props.push({ type, x, z, yaw, t: rnd() }); solid(x, z, hx, hzz, yaw); };
for (const b of blocks) for (const [z, yaw] of [[b.z0 + 1.0, 0], [b.z1 - 1.0, Math.PI]]) for (let x = b.x0 + 27, k = 0; x < b.x1 - 20; x += 11, k++) {
  if (b.use === 'lot' && z < 20 && Math.abs(x - 160) < 12) continue; const q = (k * 7 + ((b.x0 + 300) / 160 | 0) * 3 + (yaw ? 2 : 0)) % 6, a = Math.abs(z) < 12;
  if (a && k === 4) prop('shelter', x, z + (yaw ? -0.35 : 0.35), yaw, 2.0, 0.65); else if (q === 0 || q === 3) prop('bench', x, z, yaw, 0.85, 0.28); else if (q === 1) prop('bin', x, z, yaw, 0.26, 0.26); else if (q === 2) prop('planter', x, z, yaw, 0.6, 0.6); else if (q === 4) prop('hydrant', x, z, yaw, 0.16, 0.16); else prop('mail', x, z, yaw, 0.28, 0.24);
}
for (const z of [-166.9, 166.9]) for (let x = -225; x <= 226; x += 30) { power.push({ x, z }); pole(x, z, 0.16); }

// ---------- Signs. (px,pz) on the road, (dx,dz) travel direction, off = metres to the driver's right ----------
function sign(type, px, pz, dx, dz, off, o = {}) {
  const x = px - dz * off, z = pz + dx * off;
  signs.push({ type, x, z, dx, dz, h: o.h ?? 2.3, w: o.w ?? 0.75, big: o.big, legs: o.legs ?? 1 });
  if (!o.over) pole(x, z, 0.05);
}
for (const x of SX) {                                            // stop signs where streets meet the outer roads
  sign('stop', x, -160 + 11, 0, -1, 5.7); sign('stop', x, 160 - 11, 0, 1, 5.7);
  sign('signal', x, 52, 0, -1, 5.7); sign('signal', x, -52, 0, 1, 5.7);
  sign('spdRes', x, -26, 0, -1, 5.7); sign('spdRes', x, 26, 0, 1, 5.7);
  sign('street' + SX.indexOf(x), x, 6.6 + 6, 0, -1, 5.9, { h: 2.9, w: 1.3 });
  sign('grade', x, -138, 0, 1, 5.7);
}
for (const b of bumps) { sign('bump', b.x, b.z + 24, 0, -1, 5.7); sign('bump', b.x, b.z - 24, 0, 1, 5.7); }
for (const x of [-160, 0, 160 + 26]) { sign('spdCity', x, 0, 1, 0, 7.9); sign('spdCity', x - 30, 0, -1, 0, 7.9); }
for (const x of [-105, 55, 215]) sign('ped', x - 20, 0, 1, 0, 7.9);
for (const x of [-55, 105, 265]) sign('ped', x + 14, 0, -1, 0, 7.9);
sign('noPark', -160, -160, 1, 0, 5.7); sign('noPark', 20, 160, -1, 0, 5.7);
sign('parking', 148, 0, 1, 0, 8.1, { h: 2.4, w: 0.9 });
sign('spdLot', 86.6, 65, 1, 0, 0, { h: 2 });
sign('stop', 160, 14, 0, -1, 6); sign('stop', 90.5, 57, -1, 0, 6.2); sign('stop', 229.5, 57, 1, 0, 6.2);
for (const k of [0, 1]) {
  const m = k ? -1 : 1, s0 = k ? HW.len / 2 : 0;
  sign('spdAve', m * 300, 0, m, 0, 7.9); sign('spdCity', m * 430, 0, -m, 0, 7.9);
  sign('gEnter', m * 520, 0, m, 0, 11, { big: 1, w: 4.2, h: 3.4, legs: 2 });
  const at = (type, s, d, o) => { const p = hwPos(s0 + s, d); sign(type, p.x, p.z, p.tx, p.tz, 0, o); };
  const against = (type, s, d, o) => { const p = hwPos(s0 + s, d); sign(type, p.x, p.z, -p.tx, -p.tz, 0, o); };
  at('noEntryBack', 0, 0, { over: 1, h: -20 });                 // keeps numbering stable
  against('noEntry', -24, -33, { w: 0.9 }); against('noEntry', -24, -43, { w: 0.9 });
  at('yield', -14, -43.5); at('oneWay', 22, -43, { w: 1.1 }); at('spdRamp', -120, rampD(120) - 4.6);
  at('merge', 120, rampD(120) - 4.6, { w: 0.9 });
  at('spdHwy', 430, -16.3, { w: 1 }); at('spdHwy', 1200, -16.3, { w: 1 }); against('spdHwy', 700, 16.2, { w: 1 }); against('spdHwy', -500, 16.2, { w: 1 });
  at('curve', 480, -16.3, { w: 1 });
  at('gExit1', -640, -6.8, { over: 1, big: 1, w: 6, h: 6.4 }); at('gExit2', -395, -10.4, { over: 1, big: 1, w: 6, h: 6.4 });
  at('gUturn', GAPS[0] - 200, -17.5, { big: 1, w: 3.6, h: 3, legs: 2 }); against('gUturn', GAPS[0] + 200, 17.5, { big: 1, w: 3.6, h: 3, legs: 2 });
  at('uturn', GAPS[0] - GAP_HALF - 3, 0, { w: 0.8, h: 2.2 }); against('uturn', GAPS[0] + GAP_HALF + 3, 0, { w: 0.8, h: 2.2 });
}
export const gantries = [0, 1].flatMap((k) => [-640, -395].map((s) => ({ s: s + k * HW.len / 2 })));
for (const q of gantries) { const p = hwPos(q.s, -15.9); pole(p.x, p.z, 0.2); }

// ---------- training yard: parked cars, a hedge all round, lamps, trees and the school building ----------
export const hedges = [];
for (const b of YARD.bays) { const i = YARD.bays.indexOf(b); if (YARD.targets.some((t) => t.i === i)) continue; const by = YARD.targets.some((t) => Math.abs(t.i - i) === 1); if (by || rnd() < 0.62) parkCar(b.x + (rnd() - 0.5) * 0.12, b.z + (rnd() - 0.5) * 0.3, (rnd() < 0.5 ? 0 : Math.PI) + (rnd() - 0.5) * 0.03); }
for (const [x, z, hx, hzz] of [[0, -1, YARD.hx + 0.5, 0.35], [0, 1, YARD.hx + 0.5, 0.35], [-1, 0, 0.35, YARD.hz], [1, 0, 0.35, YARD.hz]]) { const h = { x: YARD.x + x * (YARD.hx + 0.4), z: YARD.z + z * (YARD.hz + 0.4), hx, hz: hzz }; hedges.push(h); solid(h.x, h.z, hx, hzz); }
for (const x of [-27.5, 27.5]) for (const s of [-1, 1]) lamp(x, YARD.z + s * 10.4, 0, -s);
building(-14, 14, YARD.z - 32, YARD.z - 20, 7.2, 1);
for (let k = 0; k < 46; k++) { const a = k / 46 * 2 * Math.PI, r = 1 + rnd() * 0.5; tree(YARD.x + Math.cos(a) * 52 * r, YARD.z + (Math.sin(a) < 0 ? -10 : 0) + Math.sin(a) * 32 * r, 1.3); }

// Lookup grid so the physics only checks nearby objects
const CELL = 16, grid = new Map(), none = [];
for (const o of obstacles) {
  const e = o.box ? Math.abs(o.hx * o.c) + Math.abs(o.hz * o.s) : o.r, f = o.box ? Math.abs(o.hz * o.c) + Math.abs(o.hx * o.s) : o.r;
  for (let i = Math.floor((o.x - e - 4) / CELL); i <= Math.floor((o.x + e + 4) / CELL); i++)
    for (let j = Math.floor((o.z - f - 4) / CELL); j <= Math.floor((o.z + f + 4) / CELL); j++) { const k = i * 4096 + j; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(o); }
}
export const near = (x, z) => grid.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL)) || none;
