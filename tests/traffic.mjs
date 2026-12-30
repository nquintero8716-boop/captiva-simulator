// Watches the traffic for traffic offences and crashes, with the player parked, driving slowly, driving badly. Run: node tests/traffic.mjs [name]
import { Traffic } from '../js/traffic.js'; import { nearestLane } from '../js/roads.js'; import * as M from '../js/map.js';
const only = process.argv[2]; let bad = 0; const say = (ok, t) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + t); };
const box = (c) => ({ x: c.x, z: c.z, f: [-Math.sin(c.yaw), -Math.cos(c.yaw)], hl: c.L / 2, hw: c.W / 2 });
const hit = (a, b, pad = 0) => { const dx = b.x - a.x, dz = b.z - a.z; if (dx * dx + dz * dz > 40) return false; const f = a.f, g = b.f, D = Math.abs(f[0] * g[0] + f[1] * g[1]), X = Math.abs(f[0] * g[1] - f[1] * g[0]); return Math.abs(dx * f[0] + dz * f[1]) < a.hl + pad + b.hl * D + b.hw * X && Math.abs(dx * f[1] - dz * f[0]) < a.hw + pad + b.hw * D + b.hl * X && Math.abs(dx * g[0] + dz * g[1]) < b.hl + a.hl * D + a.hw * X && Math.abs(dx * g[1] - dz * g[0]) < b.hw + a.hw * D + a.hl * X; };
export function watch(name, start, drive, secs, o = {}) {
  if (only && !name.includes(only)) return; const T = new Traffic(o.n || 52, +process.env.SEED || o.seed || 5); T.region(o.region || 'co'); const me = { p: [start[0], 0, start[1]], yaw: start[2], vel: [0, 0, 0], om: [0, 0, 0], v: start[3] || 0 }, f = () => [-Math.sin(me.yaw), -Math.cos(me.yaw)]; T.time = 0; T.seed(me.p, f());
  const st = { mine: 0, fast: 0, red: 0, roll: 0, npc: 0, you: 0, hard: 0, off: 0, stops: 0, reds: 0, km: 0, min: 9, stuck: 0, turns: 0, tail: 0 }, log = [], dt = 1 / 60, cool = new Map(); const once = (k, c, m) => { const q = k + c.id; if ((cool.get(q) || -9) < t - 3) { st[k]++; if (log.length < 12) log.push(`${k} t=${t.toFixed(1)} car ${c.id} seg ${c.seg.id}${c.seg.conn ? 'c' + c.seg.turn : c.seg.lim} s ${c.s.toFixed(1)}/${c.seg.len.toFixed(0)} v ${c.v.toFixed(1)} a ${c.a.toFixed(1)} at ${c.x.toFixed(0)},${c.z.toFixed(0)} ${m || ''}`); } cool.set(q, t); };
  let t = 0, cost = 0, n = 0; for (; t < secs; t += dt) {
    drive?.(me, t, T, dt); const F = f(); me.vel = [F[0] * me.v, 0, F[1] * me.v]; me.p[0] += me.vel[0] * dt; me.p[2] += me.vel[2] * dt; const before = new Map(T.cars.map((c) => [c, [c.seg, c.s, c.v, c.halt, c.crossed]])), t0 = performance.now(); T.update(dt, t, me, o.blocks || []); cost += performance.now() - t0; n++;
    const mb = { x: me.p[0] + F[0] * -0.21, z: me.p[2] + F[1] * -0.21, f: F, hl: 2.32, hw: 0.925 }, B = T.cars.map(box);
    T.cars.forEach((c, i) => {
      const b = before.get(c); st.km += c.v * dt / 1000; if (!b) return; if (c.v > T.limit(c.seg) * 1.02 + 0.15 && c.s > c.L / 2 && !(c.seg.conn && c.s < 5)) once('fast', c, `limit ${T.limit(c.seg).toFixed(1)}`); if (c.a < -4.5 && c.v > 1) once('hard', c, c.cause + ' ' + (c.dbg || []).map((q) => q.toFixed(1)));
      if (c.crossed && !b[4] && b[0].end) { const e = b[0].end; if (e.type === 'light') { st.reds++; const s = M.lightState(e.grp, t, e.jx, T.co); if (s === 'r' || s === 'ry') once('red', c); } else if (e.type === 'stop') { st.stops++; if (b[3] < 1) once('roll', c, 'halt ' + b[3].toFixed(2)); } } if (c.seg.conn && b[0] !== c.seg) st.turns++;
      for (let j = 0; j < i; j++) if (Math.abs(c.x - T.cars[j].x) + Math.abs(c.z - T.cars[j].z) < 8 && hit(B[i], B[j], -0.02)) once('npc', c, `with ${T.cars[j].id} seg ${T.cars[j].seg.id}${T.cars[j].seg.conn ? 'c' + T.cars[j].seg.turn : ''} s ${T.cars[j].s.toFixed(1)} v ${T.cars[j].v.toFixed(1)}`);
      if (hit(B[i], mb)) once(c.v > 0.1 || me.v < 0.1 ? 'you' : 'mine', c, `my speed ${me.v.toFixed(1)}`);   // 'mine': the player drove into a car that stood still
      if (M.ground(c.x, c.z).m === 2) once('off', c); if (Math.abs(me.v) > 0.3) st.moved = t; else if (drive && t - (st.moved || 0) > 25) st.park = t; if (c.wait > 95 && !o.jam && c.cause !== 'you' && !(t - (st.park ?? -999) < 90)) once('stuck', c, c.cause);
    }); if (o.each) o.each(T, me, t, st);
  }
  const ok = !st.fast && !st.red && !st.roll && !st.npc && !(o.mayHit ? 0 : st.you) && !st.off && !st.stuck; say(ok, `${name}: ${T.cars.length} cars, ${st.km.toFixed(1)} km, ${st.reds} lights, ${st.stops} stop signs, ${st.turns} turns | speeding ${st.fast}, red light ${st.red}, no full stop ${st.roll}, cars touching ${st.npc}, drove into you ${st.you}, you drove into a stopped car ${st.mine}, stuck ${st.stuck}, hard braking ${st.hard} | ${(cost / n).toFixed(2)} ms per picture`); if (!ok || only) for (const l of log) console.log('       ' + l); return { T, st };
}
if (process.argv[1].endsWith('traffic.mjs')) {
  const PI = Math.PI;
  watch('parked in the car park', [158.5, 45.4, 0], null, 240);
  watch('US rules, night of driving', [158.5, 45.4, 0], null, 200, { region: 'us', seed: 9 });
  watch('highway', [600, 300, 0], null, 150, { seed: 3 });
  // the player drives along the lanes with a simple driver of their own
  const cruise = (vmax, opt = {}) => { let seg, s, route = [], r = M.rng(opt.seed || 4), v = 0; return (me, t, T, dt) => {
    if (!seg) { const n = nearestLane(me.p[0], me.p[2], -Math.sin(me.yaw), -Math.cos(me.yaw)); seg = n.seg; s = n.s; } if (!route.length) route.push(seg.next[(r() * seg.next.length) | 0]); const left = seg.len - s, k = route[0]; let want = Math.min(vmax(t), seg.conn && seg.turn ? 4.5 : 99, seg.turn ? 8 : 99);
    if (k.conn && k.turn) want = Math.min(want, Math.sqrt(16 + 5 * Math.max(0, left)));
    if (seg.end && !opt.rude) {
      const e = seg.end; let go = e.type === 'light' ? M.lightState(e.grp, t, e.jx, T.co) === 'g' : e.type === 'give' || !!me.free; if (go && k.rank) for (const f of k.conf) for (const c of [...f.o.from.cars, ...f.o.cars]) if (!f.sib && f.o.rank < k.rank && (c.route[0] === f.o || c.seg === f.o) && c.seg.len - c.s < 60) go = false;
      if (e.type === 'light' && !go && v * v / 2 / Math.max(0.1, left - 3) > 5) go = true; if (!go) want = Math.min(want, Math.sqrt(5 * Math.max(0, left - 3))); if (v < 0.1 && left < 4) me.free = 1;
    }
    const F = [-Math.sin(me.yaw), -Math.cos(me.yaw)]; for (const c of T.cars) { const dx = c.x - me.p[0], dz = c.z - me.p[2], a = dx * F[0] + dz * F[1], b = Math.abs(dx * F[1] - dz * F[0]); if (a > 0 && a < 11 + v * v / 4 && b < 2.1) want = Math.min(want, a < 6.5 ? 0 : Math.sqrt(6 * Math.max(0, a - 8) + (c.v * 0.9) ** 2)); }
    v = Math.max(0, v + M.clamp(want - v, -7 * dt, 2.2 * dt)); s += v * dt; while (s > seg.len) { s -= seg.len; seg = route.shift() || seg.next[0]; me.free = 0; }
    const o = {}; seg.at(s, o); const y = Math.atan2(-o.dx, -o.dz), d = Math.atan2(Math.sin(y - me.yaw), Math.cos(y - me.yaw)); me.om[1] += (d / dt - me.om[1]) * 0.06; me.yaw += d; me.v = v; me.p[0] = o.x + Math.sin(me.yaw) * v * dt; me.p[2] = o.z + Math.cos(me.yaw) * v * dt;
  }; };
  watch('player keeps to the rules', [0, 1.85, -PI / 2], cruise(() => 13), 240, { seed: 2 });
  const slow = []; let close = 99; watch('player crawls at 20 km/h', [-60, 5.4, -PI / 2], cruise(() => 5.5, { seed: 8 }), 200, { seed: 6, each: (T, me) => { for (const c of T.cars) if (T.pl && c.seg === T.pl.seg && T.pl.s > c.s && T.pl.s - c.s < 22 && c.cause === 'you') { slow.push(c.v - me.v); close = Math.min(close, T.pl.s - c.s - 2.3 - c.L / 2); } } });
  if (slow.length) say(slow.length > 200 && close > 1.5, `cars behind a slow player keep their pace: ${slow.length} moments, average ${(slow.reduce((a, b) => a + b, 0) / slow.length * 3.6).toFixed(1)} km/h faster, closest ${close.toFixed(1)} m`);
  watch('player brakes to a stop again and again', [-60, 5.4, -PI / 2], cruise((t) => (t % 14 < 9 ? 14 : 0), { seed: 3 }), 200, { seed: 7 });
  watch('player ignores lights and signs', [0, 5.4, -PI / 2], cruise(() => 12, { rude: 1, seed: 5 }), 240, { seed: 8 });
  watch('player stopped across the avenue', [20, 3.6, 0], null, 90, { seed: 4 });
  watch('player stopped in the middle of a junction', [80, 0, 0.6], null, 90, { seed: 4, jam: 1 });
  watch('player drives on the highway', [640, 200, PI], cruise((t) => (t % 30 < 22 ? 21 : 9), { seed: 6 }), 200, { seed: 12 });
  watch('player on the wrong side', [0, -5.4, -PI / 2], (me, t) => { me.v = t < 9 ? 6 : Math.max(0, 6 - (t - 9) * 6); }, 40, { seed: 4 });
  watch('person and cone on the road', [158, 45, 0], null, 60, { seed: 4, blocks: [{ x: 120, z: 5.4, r: 0.5 }, { x: 0, z: -1.9, r: 0.2 }] });
  console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); process.exit(bad ? 1 : 0);
}
