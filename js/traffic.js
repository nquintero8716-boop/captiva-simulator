// Traffic that obeys the law: speed limits, lights, stop signs, right of way, safe distance. It never drives into the player.
import { ground, lightState, clamp, rng, lerp } from './map.js';
import { REGIONS } from './signs.js';
import { segs, locate, nearestLane } from './roads.js';
const ACC = 1.7, BRK = 1.6, HEAD = 1.5, GAP = 2.6, PW = 0.96, PF = 2.11, PR = 2.53;      // comfortable gas and brake, seconds of distance, standing gap, the Captiva's size
const P = {}, Q = {}, R = {};
const KINDS = [{ L: 4.36, W: 1.75, sc: [0.94, 0.86, 0.91], suv: 0 }, { L: 4.56, W: 1.82, sc: [0.98, 0.98, 0.95], suv: 1 }, { L: 4.1, W: 1.7, sc: [0.92, 0.9, 0.855], suv: 0 }];

export class Traffic {
  constructor(n, seed = 5) { this.rnd = rng(seed); this.max = n; this.cars = []; this.near = []; this.blocks = []; this.region('co'); this.spots = []; for (const s of segs) if (!s.conn && !s.turn && !s.merge && !s.exit) for (let q = 14; q < s.len - (s.next[0].vlen ? 80 : 24); q += 19) { if (s.bumps.some((b) => b > q - 5 && b < q + 24)) continue; s.at(q, P); this.spots.push({ s, q, x: P.x, z: P.z, w: s.lim === 'spdRes' ? 1 : s.hwy ? 1.2 : 2.6 }); } }
  region(r) { this.co = r === 'co'; const R = REGIONS[r]; this.lim = {}; for (const k in R.lim) this.lim[k] = R.lim[k] / R.k; }
  limit(s) { return s.conn ? Math.min(s.vmax, this.lim[s.to.lim], this.lim[s.from.lim]) : this.lim[s.lim]; }

  // ---------- who is on the road: a bubble of traffic that stays around you ----------
  fill(p, fwd, all) {
    let tries = 0; while (this.cars.length < this.max && tries++ < (all ? 900 : 2)) { const c = this.spawn(p, fwd, all); if (c) this.cars.push(c); else if (!all) break; }
  }
  spawn(p, fwd, all) {
    const r = this.rnd; let pick = null, sum = 0;
    for (let i = 0; i < 60; i++) {
      const t = this.spots[(r() * this.spots.length) | 0], dx = t.x - p[0], dz = t.z - p[2], d = Math.hypot(dx, dz), ahead = (dx * fwd[0] + dz * fwd[1]) / (d || 1); if (d > 470 || d < (all ? 34 : ahead > 0.2 ? 300 : 130)) continue; if (t.s.cars.some((o) => Math.abs(o.s - t.q) < 26)) continue;
      const pl = this.pl; if (pl && pl.seg === t.s && Math.abs(pl.s - t.q) < 40) continue; sum += t.w; if (r() < t.w / sum) pick = t;
    }
    if (!pick) return null; const k = KINDS[r() < 0.42 ? 1 : r() < 0.6 ? 0 : 2], c = { id: this.ids = (this.ids || 0) + 1, seg: pick.s, s: pick.q, prev: pick.s.prev[0] || pick.s, route: [], v: 0, a: 0, k, L: k.L, W: k.W, pace: (0.90 + r() * 0.08) * (pick.s.pace || 1), head: HEAD + r() * 0.5, col: (r() * 1000) | 0, sig: 0, brake: 0, halt: 0, wait: 0, t: r() * 0.07, roll: 0, x: pick.x, z: pick.z, yaw: 0, pitch: 0, y: 0, steer: 0, hit: 0, grant: null, ox: 0, oz: 0, oy: 0 };
    pick.s.cars.push(c); this.plan(c); c.v = this.limit(c.seg) * c.pace * (all ? 0.6 : 0.95); if (c.seg.end && c.seg.len - c.s < 60) c.v *= 0.4; for (const o of c.seg.cars) if (o !== c && o.s > c.s) c.v = Math.min(c.v, o.v + Math.sqrt(Math.max(0, o.s - c.s - 12))); this.pose(c, 0); return c;
  }
  drop(c) { const L = c.seg.cars, i = L.indexOf(c); if (i >= 0) L.splice(i, 1); for (const s of segs) if (s.users) s.users.delete(c); }
  clear() { for (const s of segs) { s.cars.length = 0; s.users?.clear(); } this.cars.length = 0; this.near.length = 0; }
  seed(p, fwd) { this.clear(); this.pl = null; this.locatePlayer({ p, vel: [0, 0, 0], yaw: Math.atan2(-fwd[0], -fwd[1]), om: [0, 0, 0] }); this.fill(p, fwd, true); }
  plan(c) {                                                                       // always know the next turns
    let len = c.route.reduce((a, s) => a + s.len, 0), s = c.route[c.route.length - 1] || c.seg; while (len < 170 || c.route.length < 2) {
      const n = s.next; let q = n[0]; if (n.length > 1) { const w = n.map((k) => (k.conn ? (k.turn ? 0.8 : 1.5) : k.exit ? 0.7 : 1.4)), t = w.reduce((a, b) => a + b, 0); let u = this.rnd() * t; q = n.find((_, i) => (u -= w[i]) <= 0) || n[0]; } c.route.push(q); len += q.len; s = q;
    }
  }

  // ---------- the player, as the other drivers see them ----------
  locatePlayer(car) {
    const f = [-Math.sin(car.yaw), -Math.cos(car.yaw)], v = car.vel[0] * f[0] + car.vel[2] * f[1], sp = Math.hypot(car.vel[0], car.vel[2]), mid = (PF - PR) / 2, x = car.p[0] + f[0] * mid, z = car.p[2] + f[1] * mid, w = car.om[1] || 0;
    const o = this.me = { x, z, f, v, sp, vx: car.vel[0], vz: car.vel[2], w, hl: (PF + PR) / 2, hw: PW, still: sp < 0.3 ? (this.me?.still || 0) + (this.dt || 0) : 0 }, d = v < -0.3 ? [-f[0], -f[1]] : f; this.pl = v < -0.5 ? null : locate(x, z, d[0], d[1], 2.0);
    // where will they be in the next seconds?
    o.fut = []; let px = x, pz = z, a = 0; for (let t = 0; t < 3.4; t += 0.3) { o.fut.push([px, pz, f[0] * Math.cos(a) - f[1] * -Math.sin(a), f[1] * Math.cos(a) - f[0] * Math.sin(a)]); a += w * 0.3 * 0.8; const c = Math.cos(a), s = Math.sin(a); px += (car.vel[0] * c + car.vel[2] * s) * 0.3; pz += (car.vel[2] * c - car.vel[0] * s) * 0.3; }
    let lane = !!this.pl && Math.abs(this.pl.off) < 1.3 && this.pl.al > 0.965 && Math.abs(w) < 0.22; if (lane && this.pl.seg.end) { const s = this.pl.seg, d = s.len - this.pl.s - o.hl, e = s.end, go = e.type === 'light' && lightState(e.grp, this.time || 0, e.jx, this.co) === 'g'; if (!go && sp > 2 && sp * sp / (2 * Math.max(0.3, d)) > 3.6) lane = false; }      // they are not going to stop
    o.lane = lane;
  }
  // does the player's body, now or soon, lie across my way? returns the distance to it and its speed along my way
  playerAhead(c, look, out) {
    const o = this.me; out.gap = 1e9; if (!o) return false; const dx = o.x - c.x, dz = o.z - c.z, far = Math.hypot(dx, dz); if (far > look + 14 + o.sp * 3) return false;
    let seg = c.seg, i = -1, s = c.s, best = 1e9, bv = 0; const v = Math.max(c.v, 3); let tin = 1e9, tout = -1, near = 1e9, cut = 1e9, cv = 0;
    for (let d = 0; d < look + 4; d += 1.6, s += 1.6) {
      while (s > seg.len) { s -= seg.len; seg = c.route[++i]; if (!seg) return false; } seg.at(s, P);
      const test = (x, z, fx, fz, pad) => { const rx = x - P.x, rz = z - P.z, al = rx * P.dx + rz * P.dz; if (Math.abs(al) > 0.85) return -1; const lat = Math.abs(-rx * P.dz + rz * P.dx), co = Math.abs(fx * P.dx + fz * P.dz), si = Math.sqrt(Math.max(0, 1 - co * co)); if (lat > c.W / 2 + co * o.hw + si * o.hl + pad) return -1; return co * o.hl + si * o.hw; };
      const h = test(o.x, o.z, o.f[0], o.f[1], 0.28); if (h >= 0 && d > 0.4 && d - h - c.L / 2 < best) { best = d - h - c.L / 2; bv = o.vx * P.dx + o.vz * P.dz; }
      if (!o.lane && o.sp > 0.25) for (let k = 1; k < o.fut.length; k++) { const F = o.fut[k], e = test(F[0], F[1], F[2], F[3], 0.35); if (e >= 0 && d > 0.4) { const t = k * 0.3; if (F[2] * P.dx + F[3] * P.dz > 0.75 && o.v > 1) { const va = o.v * (F[2] * P.dx + F[3] * P.dz), g = d - va * t - e - c.L / 2; if (g < cut) { cut = g; cv = va; } continue; } tin = Math.min(tin, t); tout = Math.max(tout, t); near = Math.min(near, d - e - c.L / 2); } }
    }
    if (tout > 0 && near < best) { const ta = Math.max(0, near) / v, tl = (near + 5 + c.L) / v; if (ta < tout + 0.7 && tl > tin - 0.7 && near > -c.L * 0.6) { best = near - 0.8; bv = 0; } }
    out.cut = cut; out.cv = cv; out.gap = best; out.v = bv; return best < 1e8 || cut < 1e8;
  }
  blockAhead(c, look) {                                                           // people lying on the road, knocked-over cones
    let best = 1e9; for (const b of this.blocks) { if (Math.hypot(b.x - c.x, b.z - c.z) > look + 6) continue; let seg = c.seg, i = -1, s = c.s; for (let d = 0; d < look; d += 1.6, s += 1.6) { while (s > seg.len) { s -= seg.len; seg = c.route[++i]; if (!seg) break; } if (!seg) break; seg.at(s, P); const x = b.x - P.x, z = b.z - P.z; if (Math.abs(x * P.dx + z * P.dz) < 0.85 && Math.abs(z * P.dx - x * P.dz) < c.W / 2 + b.r + 0.25 && d > 1) { best = Math.min(best, d - b.r - c.L / 2); break; } } } return best;
  }

  // ---------- may I enter the junction? ----------
  green(e) { return lightState(e.grp, this.time, e.jx, this.co); }
  along(u, k) { return u.seg === k ? u.s : u.seg === k.to ? k.len + u.s : u.seg === k.from ? u.s - k.from.len : null; }
  clearTime(c, dist, k) { const vm = Math.max(2.5, k.turn ? this.limit(k) : this.limit(k.to) * 0.9); let v = Math.min(c.v, vm), t = 0, d = 0; while (d < dist && t < 12) { t += 0.2; v = Math.min(vm, v + 0.42); d += v * 0.2; } return t; }
  mayGo(c, k, ds, firm) {
    const me = this.me;
    for (const f of k.conf) {
      if (f.o.users) for (const u of f.o.users) { if (u === c) continue; const a = this.along(u, f.o); if (a === null) continue; if (f.sib ? false : a - u.L / 2 < f.ob + 0.6) return false; }
      if (f.sib || firm) continue; const r = f.o.rank, from = f.o.from, need = () => this.clearTime(c, Math.max(0, ds) + 0.7 + f.b + c.L, k) + 1.2;
      for (const u of from.cars) { if (u.route[0] !== f.o || u === c) continue; const tie = r === k.rank && u.grant === f.o && c.grant !== k; if (!(r < k.rank || tie)) continue; if (from.end?.type === 'light' && !'gy'.includes(this.green(from.end))) continue; if (from.end?.type === 'light' && u.grant !== f.o && this.green(from.end) === 'y') continue; const du = from.len - u.s + f.oa - u.L / 2; if (tie || du / Math.max(u.v + 1.5, 4.5) < need()) return false; }
      if (me && this.pl && this.pl.seg === from && me.still < 2.5 && (r < k.rank || (r === k.rank && me.v > 1 && from.len - this.pl.s < 14))) { if (from.end?.type === 'light' && !'gy'.includes(this.green(from.end)) && me.lane) continue; const du = from.len - this.pl.s + f.oa - me.hl; if (du / Math.max(me.v + 1, 3) < need() + 0.5) return false; }
    }
    if (me && !me.lane) { const j = k.j; if (Math.abs(me.x - j.x) < 17 && Math.abs(me.z - j.z) < 19) for (let q = 0; q < me.fut.length; q += 2) { const F = me.fut[q]; for (let i = 2; i < k.smp.length; i += 3) { const x = F[0] - k.smp[i][0], z = F[1] - k.smp[i][1], al = Math.abs(x * F[2] + z * F[3]), la = Math.abs(x * F[3] - z * F[2]); if (al < me.hl + 1.1 && la < me.hw + 1.1) return false; } if (me.sp < 0.25) break; } }
    // room to leave the junction on the far side
    let tail = 1e9, tv = 9; for (const o of k.to.cars) if (o.s - o.L / 2 < tail) { tail = o.s - o.L / 2; tv = o.v; } if (this.pl && this.pl.seg === k.to && this.pl.s - me.hl < tail) { tail = this.pl.s - me.hl; tv = me.v; } for (const p of k.to.prev) if (p.users) for (const u of p.users) if (u !== c && u.seg !== k.to && this.along(u, p) !== null) tail = Math.min(tail, 5 + (u.v > 3 ? 5 : 0));
    return tail > c.L + 2.2 || tv > 4.5;
  }

  think(c) {
    const T = this.lim; let vt = 1e9, dec = 0, a = 9; const v = c.v, look = Math.max(26, v * 3.2 + v * v / 5 + 12); this.plan(c); c.cause = '';
    const cap = (vl, d, b = BRK) => { const w = Math.sqrt(vl * vl + 2 * b * Math.max(0, d)); vt = Math.min(vt, w); if (v > w) dec = Math.min(dec, d > 0.3 ? -Math.max((v * v - vl * vl) / (2 * d), 0) - (v - w) * 0.25 : (vl - v) / 0.5); }, follow = (gap, vo, s0 = GAP, why = 'car', most = 9.5) => { const ss = s0 + Math.max(0, v * c.head + v * (v - Math.max(0, vo)) / (2 * Math.sqrt(ACC * 2.2))), q = gap <= 0.15 ? -9 : ACC * (1 - (ss / gap) ** 2) * (v < 0.4 && gap < s0 + 0.6 ? 0 : 1); let z = q; if (gap > 0.15 && v > vo) { const rq = (v - Math.max(0, vo)) ** 2 / (2 * Math.max(0.3, gap - 0.8)); if (rq > 3) z = Math.min(z, -rq * 1.15); } if (v < 0.4 && gap < s0 + 0.6 && vo < 0.5) z = Math.min(z, -2); if (z < a) { a = Math.max(-most, z); if (z < 0.3) { c.cause = why; } } };
    const seg0 = c.seg; let d0 = -c.s, seg = c.seg, i = -1, led = false; c.want = 0; c.stopAt = 1e9;
    while (d0 < look) {
      const vl = seg === c.seg && c.seg.conn && c.route[0] ? this.limit(seg) : this.limit(seg); cap(vl * (seg.conn && seg.turn ? 1 : c.pace), d0 - c.L / 2);
      if (seg.vlen) { if (seg !== c.seg || c.s < seg.vlen) cap(seg.vmax, d0 - 1); } if (seg.vtail && (seg !== c.seg || c.s < seg.len + 1)) cap(seg.vmax, d0 + seg.len - seg.vtail);
      for (const b of seg.bumps) { const q = d0 + b; if (q > -2.4 && q < look) cap(4.3, q - 2.2, 1.3); }
      if (seg !== c.seg && (seg.turn || seg.sig)) { const far = this.limit(c.seg) > 17 ? 90 : 42; if (!c.want && d0 < far) c.want = seg.sig || seg.turn; }
      if (!led) {
        let L = null; for (const o of seg.cars) if (o !== c && (seg !== c.seg || o.s > c.s || (o.s === c.s && o.id < c.id)) && (!L || o.s < L.s)) L = o;
        if (seg.conn) for (const f of seg.conf) if (f.sib) for (const o of f.o.cars) if (o !== c && d0 + o.s > 0 && o.s - o.L / 2 < f.ob + 0.4 && (!L || o.s < L.s)) L = o;
        if (L) { follow(d0 + L.s - L.L / 2 - c.L / 2, L.v); led = true; }
      }
      if (seg.end) {
        const ds = d0 + seg.len - c.L / 2 - 0.7, k = c.route[i + 1];
        if (ds > -1.6 || seg !== c.seg) {
          let stop = false; const need = v * v / (2 * Math.max(0.05, ds)); let ok = false; const firm = c.grant === k && need > 3.4;
          if (k && ds < v * v / 3 + 16 && seg === c.seg) {
            if (seg.end.type === 'give') ok = this.mayGo(c, k, ds, firm); else if (seg.end.type === 'light') { const st = this.green(seg.end); ok = (st === 'g' || (st === 'y' && need > 3.3 && c.grant === k)) && this.mayGo(c, k, ds, firm); }
            else { if (ds < 0.9 && v < 0.12) c.halt += c.dtk; ok = c.halt > 1.1 && this.mayGo(c, k, ds, firm); }
          }
          if (seg === c.seg) c.grant = ok ? k : null; stop = !ok; if (stop && ds < 0 && c.crossed) stop = false; if (stop) { cap(0, ds - 0.05, 1.5); c.stopAt = ds; if (ds < 0.35) { a = Math.min(a, v > 0.05 ? -3 : -0.5); } if (ds < 30) c.cause ||= seg.end.type; if (ds > 0.1 && need > 2.4) a = Math.min(a, -Math.min(9, need * 1.1)); }
          if (stop) { d0 += seg.len; break; }
        }
      }
      if (seg.merge) this.merge(c, seg, d0, cap, follow); if (seg.ramp) this.letIn(c, seg, d0, follow);
      d0 += seg.len; seg = c.route[++i]; if (!seg) break;
    }
    if (this.playerAhead(c, look, Q)) { if (Q.gap < 1e8) follow(Q.gap, Q.v, GAP + 0.3, 'you'); if (Q.cut < 1e8 && Q.cut > -c.L * 0.8) follow(Math.max(Q.cut, 1.2), Q.cv, GAP, 'you', 6); } if (this.blocks.length) { const g = this.blockAhead(c, look); if (g < 1e8) follow(g, 0, 2.5, 'block'); }
    if (c.stopAt > 1e8 || c.seg.end?.type !== 'stop') { if (c.seg.end?.type !== 'stop') c.halt = 0; }
    const free = v < vt ? (seg0.conn && seg0.turn ? 2.2 : ACC) * (1 - (v / Math.max(0.3, vt)) ** 4) : Math.max(-8, dec); c.a = Math.min(a, free); if (c.hit) c.a = -7;
    if (c.seg.turn && !c.want) c.want = c.seg.turn; if (c.seg.sig && c.s > 20) c.want = c.seg.sig; if (c.seg.exit && c.s > 120) c.want = c.seg.turn; c.sig = c.hit ? 2 : c.want;
  }
  // joining the highway: match speed, pick a gap, never push in
  merge(c, seg, d0, cap, follow) {
    const D = d0 + seg.len, main = seg.main; if (D > 230) return; let ok = true;
    const judge = (dm, vm, L) => {
      const g = D - dm, gap = Math.abs(g) - L / 2 - c.L / 2; if (g >= 0) { follow(Math.max(gap, c.join ? 0.5 : 4), vm, 2, 'merge', c.join ? 7 : 2.6); if (gap < 2 + c.v * 0.6) ok = false; return; }      // they are ahead: follow them
      if (!c.join && gap < 3 + vm * 0.9 + Math.max(0, vm - c.v) * 3) { ok = false; if (D < 150) cap(Math.max(3, vm - 4), 20); }                                                  // they are behind and close: let them pass
    };
    for (const s of [main, main.next[0]]) for (const o of s.cars) { const dm = s === main ? main.len - o.s : -o.s; if (Math.abs(dm - D) < 110) judge(dm, o.v, o.L); } if (this.pl && (this.pl.seg === main || this.pl.seg === main.next[0])) { const dm = this.pl.seg === main ? main.len - this.pl.s : -this.pl.s; if (Math.abs(dm - D) < 110) judge(dm, this.me.v, 4.7); }
    if (D < 78 && ok) c.join = true; if (!c.join) { cap(0, D - 62, 1.4); }
  }
  letIn(c, seg, d0, follow) {                                                     // on the highway: leave room for a car that is already moving over
    const D = d0 + seg.len; if (D > 170 || D < 0) return; for (const o of seg.ramp.cars) { const dm = seg.ramp.len - o.s; if (o.join && dm < D) follow(D - dm - o.L / 2 - c.L / 2, o.v, 2); } if (this.pl && this.pl.seg === seg.ramp) { const dm = seg.ramp.len - this.pl.s; if (dm < D && dm < 130) follow(Math.max(6, D - dm - 2.4 - c.L / 2), Math.max(this.me.v, c.v - 5), 2, 'you'); }
  }

  // ---------- moving ----------
  point(c, off, out) { let s = c.s + off, g = c.seg; if (s < 0) { g = c.prev; s += g.len; } else if (s > g.len) { s -= g.len; g = c.route[0]; if (s > g.len) { s -= g.len; g = c.route[1]; } } return g.at(s, out); }
  pose(c, dt) {
    const e = c.L * 0.297; this.point(c, e, P); this.point(c, -e, Q); const dx = P.x - Q.x, dz = P.z - Q.z, l = Math.hypot(dx, dz) || 1, y1 = ground(P.x, P.z).y, y0 = ground(Q.x, Q.z).y; c.x = (P.x + Q.x) / 2 + c.ox; c.z = (P.z + Q.z) / 2 + c.oz; const yaw = Math.atan2(-dx, -dz) + c.oy; let w = dt > 0 ? Math.atan2(Math.sin(yaw - c.yaw), Math.cos(yaw - c.yaw)) / dt : 0; c.w = clamp(w, -1.5, 1.5); c.yaw = yaw;
    const k = dt > 0 ? 1 - Math.exp(-9 * dt) : 1; c.yf = lerp(c.yf ?? y1, y1, k > 0.6 ? 1 : Math.min(1, k * 2.2)); c.yb = lerp(c.yb ?? y0, y0, k > 0.6 ? 1 : Math.min(1, k * 2.2)); c.y = (c.yf + c.yb) / 2; c.lean = lerp(c.lean || 0, clamp(c.w * c.v * 0.0065, -0.03, 0.03), k); c.dive = lerp(c.dive || 0, clamp((c.am || 0) * -0.0045, -0.02, 0.028), k); c.pitch = Math.atan2(c.yf - c.yb, l) - c.dive; c.steer = lerp(c.steer, clamp(c.v > 0.4 ? Math.atan(2.7 * c.w / c.v) : c.steer, -0.6, 0.6), k); c.roll += c.v * dt / 0.34; c.c = Math.cos(c.yaw); c.sn = Math.sin(c.yaw);
  }
  overlaps(c, x, z, yaw, pad) {                                                   // two rectangles, separating axes
    const o = this.me; if (!o) return false; const dx = o.x - x, dz = o.z - z; if (dx * dx + dz * dz > 40) return false; const f = [-Math.sin(yaw), -Math.cos(yaw)], g = o.f, hl = c.L / 2 + pad, hw = c.W / 2 + pad, D = Math.abs(f[0] * g[0] + f[1] * g[1]), X = Math.abs(f[0] * g[1] - f[1] * g[0]);
    return Math.abs(dx * f[0] + dz * f[1]) < hl + o.hl * D + o.hw * X && Math.abs(dx * f[1] - dz * f[0]) < hw + o.hw * D + o.hl * X && Math.abs(dx * g[0] + dz * g[1]) < o.hl + hl * D + hw * X && Math.abs(dx * g[1] - dz * g[0]) < o.hw + hw * D + hl * X;
  }
  update(dt, time, player, blocks = []) {
    if (dt <= 0) return; this.dt = dt; this.time = time; this.blocks = blocks; this.locatePlayer(player);
    for (const c of this.cars) {
      c.t -= dt; c.dtk = (c.dtk || 0) + dt; if (c.t <= 0) { this.think(c); c.t = 0.06 + (c.id % 5) * 0.004; c.dtk = 0; }
      const v0 = c.v; c.v = Math.max(0, c.v + c.a * dt); if (c.a < 0 && c.v < 0.04) c.v = 0; let ds = (v0 + c.v) / 2 * dt; c.am = lerp(c.am || 0, (c.v - v0) / dt, Math.min(1, dt * 6));
      if (c.hit) { c.hit += dt; const q = Math.max(0, 1 - 2.6 * dt); c.ox += c.kx * dt; c.oz += c.kz * dt; c.oy += c.ky * dt; c.kx *= q; c.kz *= q; c.ky *= q; }
      else if (ds > 0 && this.me && Math.abs(this.me.x - c.x) + Math.abs(this.me.z - c.z) < 13) { this.point(c, ds + 0.02, P); const yaw = Math.atan2(-P.dx, -P.dz), o = this.me; if (this.overlaps(c, P.x, P.z, yaw, 0.22) && (o.x - c.x) * P.dx + (o.z - c.z) * P.dz > -0.5) { ds = 0; c.v = 0; } }      // last resort: never touch them
      c.brake = c.hit || c.am < -0.35 || (c.v < 0.3 && c.a < 0.2) ? 1 : 0; c.wait = c.v < 0.1 ? c.wait + dt : 0; this.advance(c, ds); this.pose(c, dt);
    }
    const p = player.p; this.sweep = (this.sweep || 0) + 1; if (this.sweep % 12 === 0) { for (let i = this.cars.length - 1; i >= 0; i--) { const c = this.cars[i], d = Math.hypot(c.x - p[0], c.z - p[2]); if (d > 560 || (c.wait > 75 && d > 150) || (c.hit > 12 && d > 60)) { this.drop(c); this.cars.splice(i, 1); } } this.fill(p, this.me.f); }
    // solid boxes for the physics and the close-object display
    this.near.length = 0; for (const c of this.cars) if (Math.abs(c.x - p[0]) < 16 && Math.abs(c.z - p[2]) < 16) { const b = c.boxed ||= { box: true, car: c }; b.x = c.x; b.z = c.z; b.hx = c.W / 2; b.hz = c.L / 2; b.c = c.c; b.s = c.sn; b.vx = -c.sn * c.v; b.vz = -c.c * c.v; this.near.push(b); }
  }
  advance(c, ds) {
    c.s += ds; const g = c.seg; if (g.end && !c.crossed && c.s + c.L / 2 > g.len - 0.35 && c.route[0]?.conn) { c.crossed = true; const k = c.route[0]; (k.users ||= new Set()).add(c); c.on = k; } if (!g.end && !g.conn && c.route[0]?.conn && !c.crossed && c.s + c.L / 2 > g.len) { c.crossed = true; const k = c.route[0]; (k.users ||= new Set()).add(c); c.on = k; }
    while (c.s > c.seg.len) { c.s -= c.seg.len; const L = c.seg.cars, i = L.indexOf(c); L.splice(i, 1); c.prev = c.seg; c.seg = c.route.shift(); c.seg.cars.push(c); if (!c.seg.conn) { c.crossed = false; c.grant = null; c.halt = 0; c.join = false; c.pace = Math.min(0.98, c.pace); } this.plan(c); }
    if (c.on && c.seg === c.on.to && c.s > c.L / 2 + 0.8) { c.on.users.delete(c); c.on = null; }
  }
  knock(c, nx, nz, j, x, z) { if (c.hit) return; c.hit = 0.01; c.kx = -nx * j; c.kz = -nz * j; c.ky = clamp(((z - c.z) * nx - (x - c.x) * nz) * -j * 0.25, -1.6, 1.6); }
  // a safe place to put the player back: in their lane, a little before (x, z), with the road around it cleared
  place(x, z, fwd) {
    const n = nearestLane(x, z, fwd[0], fwd[1]); let s = clamp(n.s - 14, 10, Math.max(10, n.seg.len - 22)); n.seg.at(s, R); const r = { x: R.x, z: R.z, yaw: Math.atan2(-R.dx, -R.dz), seg: n.seg, s }; return r;
  }
}
