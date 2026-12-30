// The lanes the traffic drives on: every lane, every turn at every junction, who gives way to whom, and the speed limits on the signs.
import { SX, bumps, hwPos, HW, rampD, clamp } from './map.js';
const LO = 1.75, AI = 1.85, AO = 5.4, H = HW.len / 2;                        // lane centres: streets, avenue inside and outside lane
export const segs = [], juncs = [];

class Seg {
  constructor(pts, o) {
    Object.assign(this, { id: segs.length, next: [], prev: [], conf: [], turn: 0, rank: 0, end: null, bumps: [], cars: [] }, o); this.pts = pts; const c = this.cum = [0]; for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); this.len = c[c.length - 1]; segs.push(this);
  }
  at(s, out) {                                                                  // place and direction at a distance along the lane
    const c = this.cum, p = this.pts; let a = 0, b = c.length - 1; s = clamp(s, 0, this.len); while (b - a > 1) { const m = (a + b) >> 1; if (c[m] <= s) a = m; else b = m; }
    const l = c[b] - c[a] || 1, k = (s - c[a]) / l; out.x = p[a][0] + (p[b][0] - p[a][0]) * k; out.z = p[a][1] + (p[b][1] - p[a][1]) * k; out.dx = (p[b][0] - p[a][0]) / l; out.dz = (p[b][1] - p[a][1]) / l; return out;
  }
  // nearest point on the lane: distance along, and distance to the right of it
  project(x, z, out) {
    let best = 1e9; const p = this.pts, c = this.cum; for (let i = 0; i < p.length - 1; i++) { const ax = p[i][0], az = p[i][1], ux = p[i + 1][0] - ax, uz = p[i + 1][1] - az, l2 = ux * ux + uz * uz || 1, k = clamp(((x - ax) * ux + (z - az) * uz) / l2, 0, 1), ex = x - ax - ux * k, ez = z - az - uz * k, d = ex * ex + ez * ez; if (d < best) { best = d; const l = Math.sqrt(l2); out.s = c[i] + k * l; out.dx = ux / l; out.dz = uz / l; out.off = ez * ux / l - ex * uz / l; } }
    out.d = Math.sqrt(best); return out;
  }
}
const line = (a, b, step = 1e9) => { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); return Array.from({ length: n + 1 }, (_, i) => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]); };
const join = (a, b) => { a.next.push(b); b.prev.push(a); };
// a turn: straight on, then one clean arc, then straight on
function bend(p, h, q, g, max = 99) {
  const k = h[0] * g[1] - h[1] * g[0]; if (Math.abs(k) < 0.1) return { pts: line(p, q), r: 1e3 };
  const t0 = (q[0] - p[0]) * h[0] + (q[1] - p[1]) * h[1], t1 = (q[0] - p[0]) * g[0] + (q[1] - p[1]) * g[1], r = Math.min(t0, t1, max), a = [p[0] + h[0] * (t0 - r), p[1] + h[1] * (t0 - r)], pts = [p]; for (let i = 0; i <= 14; i++) { const u = i / 14 * Math.PI / 2; pts.push([a[0] + h[0] * r * Math.sin(u) + g[0] * r * (1 - Math.cos(u)), a[1] + h[1] * r * Math.sin(u) + g[1] * r * (1 - Math.cos(u))]); } pts.push(q);
  return { pts: pts.filter((v, i) => !i || Math.hypot(v[0] - pts[i - 1][0], v[1] - pts[i - 1][1]) > 0.01), r };
}
const E = [1, 0], W = [-1, 0], N = [0, -1], S = [0, 1];
const seg = (pts, lim, o = {}) => new Seg(pts, { lim, ...o });
const turnOf = (h, g) => Math.sign(Math.round(h[0] * g[1] - h[1] * g[0]));       // +1 right, -1 left (z points south)
// connect an arriving lane to a leaving lane through junction j
function link(j, a, b, rank) { const t = turnOf(a.h, b.h), { pts, r } = bend(a.pts[a.pts.length - 1], a.h, b.pts[0], b.h, t > 0 && j.light && Math.abs(j.x) > 200 ? 5.8 : 99), c = seg(pts, null, { conn: true, turn: t, rank, r, j, vmax: Math.sqrt(2.3 * r), from: a, to: b }); j.conns.push(c); join(a, c); join(c, b); return c; }

// ---------- city: streets between the junctions ----------
const J = {}; for (const x of SX) for (const z of [-160, 0, 160]) { const j = J[x + ',' + z] = { x, z, conns: [], arr: {}, dep: {}, light: z === 0 }; juncs.push(j); }
const lane = (from, to, h, a, b, lim, key = '') => { const s = seg(line(a, b), lim, { h, key }); if (from) (from.dep[key + h] = s); if (to) { to.arr[key + h] = s; s.jend = to; s.end = to.light ? { type: 'light', grp: h[0] ? 0 : 1, jx: to.x } : h[1] ? { type: 'stop' } : { type: 'give' }; } return s; };
for (const x of SX) {
  const n = J[x + ',-160'], m = J[x + ',0'], s = J[x + ',160'], B = (sg, d) => { for (const b of bumps) if (b.x === x && Math.min(sg.pts[0][1], sg.pts[1][1]) < b.z && Math.max(sg.pts[0][1], sg.pts[1][1]) > b.z) sg.bumps.push((b.z - sg.pts[0][1]) * d); };
  B(lane(m, s, S, [x - LO, 14], [x - LO, 153.2], 'spdRes'), 1); B(lane(s, m, N, [x + LO, 151], [x + LO, 12.2], 'spdRes'), -1); B(lane(n, m, S, [x - LO, -151], [x - LO, -12.2], 'spdRes'), 1); B(lane(m, n, N, [x + LO, -14], [x + LO, -153.2], 'spdRes'), -1);
}
for (let i = 0; i < 3; i++) {
  const a = SX[i], b = SX[i + 1];
  for (const z of [-160, 160]) { lane(J[a + ',' + z], J[b + ',' + z], E, [a + 11, z + LO], [b - 11, z + LO], 'spdRes'); lane(J[b + ',' + z], J[a + ',' + z], W, [b - 11, z - LO], [a + 11, z - LO], 'spdRes'); }
  for (const [k, o] of [['i', AI], ['o', AO]]) { lane(J[a + ',0'], J[b + ',0'], E, [a + 13, o], [b - 10.1, o], 'spdCity', k); lane(J[b + ',0'], J[a + ',0'], W, [b - 13, -o], [a + 10.1, -o], 'spdCity', k); }
}
// ---------- avenue out to the highway and back ----------
const ramps = [];
for (const m of [1, -1]) {
  const j = J[240 * m + ',0'], out = m > 0 ? E : W, inn = m > 0 ? W : E, P = (x, z) => [x * m, z * m], k = m > 0 ? 0 : H;
  const a = lane(j, null, out, P(253, AO), P(300, AO), 'spdCity', 'o'), b = seg(line(P(300, AO), P(590.5, AO)), 'spdAve', { h: out }); join(a, b);
  const c = seg(line(P(590.5, -AO), P(430, -AO)), 'spdAve', { h: inn }), d = seg(line(P(430, -AO), P(250.1, -AO)), 'spdCity', { h: inn }); join(c, d); j.arr['o' + inn] = d; d.jend = j; d.end = { type: 'light', grp: 0, jx: j.x };
  const arc = (cz, a0, a1) => Array.from({ length: 13 }, (_, i) => { const t = (a0 + (a1 - a0) * i / 12) * Math.PI / 180; return P(590.5 + 11.1 * Math.cos(t), cz + 11.1 * Math.sin(t)); });
  const hw = (s0, s1, f, st = 6) => { const n = Math.ceil((s1 - s0) / st), q = []; for (let i = 1; i <= n; i++) { const s = s0 + (s1 - s0) * i / n, p = hwPos(k + s, f(s)); q.push([p.x, p.z]); } return q; };
  const on = seg([...arc(16.5, -90, 0), ...hw(17, 150, rampD)], 'spdRamp', { turn: 1, vmax: 4.6, vlen: 18 }), acc = seg([on.pts[on.pts.length - 1], ...hw(150, 390, rampD)], 'spdHwy', { merge: true, sig: -1 }); join(b, on); join(on, acc);
  const p0 = hwPos(k - 390, -10.35), off = seg([[p0.x, p0.z], ...hw(-390, -200, rampD)], 'spdHwy', { turn: 1, exit: true }), off2 = seg([off.pts[off.pts.length - 1], ...hw(-200, -17, rampD), ...arc(-16.5, 0, 90)], 'spdRamp', { turn: 1, vmax: 4.6, vtail: 19, yield: true }); join(off, off2); join(off2, c); ramps.push({ k, acc, off });
}
// ---------- highway: three lanes each way, cut where the ramps join and leave ----------
const cuts = [390, H - 390, H + 390, HW.len - 390], ring = (d) => cuts.map((s0, i) => { const s1 = i === 3 ? cuts[0] + HW.len : cuts[i + 1], n = Math.ceil((s1 - s0) / 7); return Array.from({ length: n + 1 }, (_, q) => { const p = hwPos(s0 + (s1 - s0) * q / n, d); return [p.x, p.z]; }); });
for (const d of [-3.4, -6.85, -10.35, 3.4, 6.85, 10.35]) {
  let r = ring(d); if (d > 0) r = r.map((p) => p.reverse()).reverse(); const q = r.map((p) => seg(p, 'spdHwy', { hwy: true, pace: Math.abs(d) < 4 ? 1 : Math.abs(d) < 8 ? 0.95 : 0.89 })); q.forEach((s, i) => join(s, q[(i + 1) % 4]));
  if (d === -10.35) for (const t of ramps) { const on = t.k === 0 ? 0 : 2, last = q[(on + 3) % 4]; join(t.acc, q[on]); t.acc.main = last; last.ramp = t.acc; join(q[on === 0 ? 2 : 0], t.off); }
}
// ---------- turns ----------
for (const j of juncs) {
  const L = (h) => [h[1], -h[0]], R = (h) => [-h[1], h[0]];
  if (j.light) {
    for (const h of [E, W]) { const i = j.arr['i' + h], o = j.arr['o' + h], edge = !j.dep['i' + h]; if (i) { if (!edge) link(j, i, j.dep['i' + h], 0); link(j, i, j.dep['' + L(h)], 1); } if (o) { if (j.dep['o' + h]) link(j, o, j.dep['o' + h], 0); link(j, o, j.dep['' + R(h)], 0); } }
    for (const h of [N, S]) { const a = j.arr['' + h]; link(j, a, j.dep['' + h], 0); if (j.dep['o' + R(h)]) link(j, a, j.dep['o' + R(h)], 0); if (j.dep['i' + L(h)]) link(j, a, j.dep['i' + L(h)], 1); }
  } else for (const h of [E, W, N, S]) { const a = j.arr['' + h]; if (!a) continue; const st = h[1] !== 0; for (const [g, r] of [[h, st ? 2 : 0], [R(h), st ? 2 : 0], [L(h), st ? 2 : 1]]) if (j.dep['' + g]) link(j, a, j.dep['' + g], r); }
  // which turns get in each other's way, and where
  const A = {}, B = {};
  for (const c of j.conns) { c.smp = []; for (let s = 0; s <= c.len; s += 0.5) { c.at(s, A); c.smp.push([A.x, A.z, s]); } }
  for (const c of j.conns) for (const o of j.conns) if (c !== o) { let a = 1e9, b = -1, oa = 1e9, ob = -1; for (const [x, z, s] of c.smp) for (const [u, v, t] of o.smp) if ((x - u) ** 2 + (z - v) ** 2 < 2.35 ** 2) { a = Math.min(a, s); b = Math.max(b, s); oa = Math.min(oa, t); ob = Math.max(ob, t); } if (b >= 0) c.conf.push({ o, a, b, oa, ob, sib: c.from === o.from }); }
}
for (const s of segs) { s.tight = s.conn && s.turn !== 0; if (!s.next.length) throw new Error('dead end in lane ' + s.id); }

// ---------- find the lane at a place ----------
const CELL = 24, grid = new Map(), tmp = {}; for (const s of segs) if (!s.conn) { const seen = new Set(); for (let q = 0; q <= s.len + 5; q += 6) { s.at(q, tmp); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) seen.add((Math.floor(tmp.x / CELL) + i) * 4096 + Math.floor(tmp.z / CELL) + j); } for (const k of seen) { if (!grid.has(k)) grid.set(k, []); grid.get(k).push(s); } }
const pr = {};
export function locate(x, z, dx, dz, reach = 2.2) {                              // the lane that runs the way you are pointing
  let best = null, bd = reach; for (const s of grid.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL)) || []) { s.project(x, z, pr); const al = pr.dx * dx + pr.dz * dz; if (al > 0.8 && pr.d < bd) { bd = pr.d; best = { seg: s, s: pr.s, off: pr.off, al }; } } return best;
}
export function nearestLane(x, z, dx = 0, dz = 0) {
  let best = null, bd = 1e9; for (const s of segs) { if (s.conn || s.merge || s.exit || s.turn) continue; s.project(x, z, pr); const d = pr.d + 14 * (1 - (pr.dx * dx + pr.dz * dz)); if (d < bd) { bd = d; best = { seg: s, s: pr.s }; } } return best;
}
