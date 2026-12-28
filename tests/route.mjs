// An automatic driver takes the whole route, and every object is checked for standing on a road. Run: node tests/route.mjs
import { Car, SPEC } from '../js/car.js';
import * as m from '../js/map.js';
let bad = 0; const say = (ok, t) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + t); };
const onRoad = m.obstacles.filter((o) => { const g = m.ground(o.x, o.z); return g.m === 0 && !m.parked.some((p) => p.x === o.x && p.z === o.z) && !(o.box && o.hx > 5); });
const inLot = (o) => (Math.abs(o.x) < 30 && Math.abs(o.z) > 400) /* median signs stand on the barrier */ || o.x > 88 && o.x < 232 && o.z > 10 && o.z < 152;
for (const o of onRoad.filter((o) => !inLot(o))) console.log('  on road:', o.x.toFixed(1), o.z.toFixed(1), o.r); say(onRoad.every(inLot), `${m.obstacles.length} objects, none standing on a road`);
function drive(name, pts, vmax, tmax, region) {
  const c = new Car(m), i = { gas: 0, brake: 1, clutch: 0, hand: 0, steerMode: 'angle', steerTarget: 0 }; const [a, b] = pts;
  c.reset(a[0], a[1], Math.atan2(-(b[0] - a[0]), -(b[1] - a[1]))); c.startEngine(i); let t = 0, k = 1, off = 0, hits = [], top = 0, lat = 0; for (; t < 1.5; t += .001) c.step(.001, i); c.select('D', i); i.brake = 0;
  for (; t < tmax && k < pts.length; t += .001) {
    if (Math.round(t * 1000) % 10 === 0) {
      const v = Math.max(1, c.speed), look = 3.5 + v * .55, P = c.p; while (k < pts.length && Math.hypot(pts[k][0] - P[0], pts[k][1] - P[2]) < look) k++; if (k >= pts.length) break;
      const q = pts[k], fx = -c.M[2], fz = -c.M[8], dx = q[0] - P[0], dz = q[1] - P[2], f = dx * fx + dz * fz, r = -dx * fz + dz * fx, d2 = dx * dx + dz * dz, kap = 2 * r / d2;
      i.steerTarget = m.clamp(Math.atan((SPEC.a + SPEC.b + .0045 * v * v) * kap) / SPEC.maxSteer * SPEC.lock, -530, 530);
      const lim = Math.min(q[2] ?? vmax, Math.sqrt(2.6 / Math.max(1e-4, Math.abs(kap)))) , e = lim - v; i.gas = m.clamp(e * .22 + .05, 0, .8); i.brake = m.clamp(-e * .14 - .1, 0, .7);
    }
    c.step(.001, i); if (c.impact > .05) { hits.push([c.p[0].toFixed(0), c.p[2].toFixed(0), c.impact.toFixed(1)]); c.impact = 0; } if (c.w.some((w) => w.g.mat === 2)) { if (off % 500 === 0) console.log('    grass at', c.p[0].toFixed(1), c.p[2].toFixed(1)); off++; } top = Math.max(top, c.speed); lat = Math.max(lat, Math.abs(c.aLat));
  }
  say(k >= pts.length && !hits.length && off < 50, `${name}: ${k >= pts.length ? 'finished' : 'STUCK at ' + c.p[0].toFixed(0) + ',' + c.p[2].toFixed(0)} in ${t.toFixed(0)} s, top ${(top * 3.6).toFixed(0)} km/h, side force ${(lat / 9.81).toFixed(2)} g, contacts ${JSON.stringify(hits.slice(0, 4))}, wheels off road ${off} ms`);
}
const arc = (cx, cz, r, a0, a1, n = 8, v) => Array.from({ length: n + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; return [cx + r * Math.cos(a), cz + r * Math.sin(a), v]; });
const line = (a, b, v) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4); return Array.from({ length: n + 1 }, (_, i) => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, v]); };
const S = (s0, s1, d, v) => { const o = []; for (let s = s0; s <= s1; s += 5) { const p = m.hwPos(s, typeof d === 'function' ? d(s) : d); o.push([p.x, p.z, v]); } return o; };
const H = m.HW.len / 2, C = 50 / 3.6, F = 22.2;
drive('car park to avenue', [...line([158.5, 45.4], [158.5, 44], 3), ...arc(165, 44, 6.5, 180, 270, 6, 3), ...line([166, 38.8], [215, 38.8], 4), ...arc(218, 33.8, 6, 90, 0, 6, 3), ...line([225, 32], [225, 27], 3), ...arc(219, 26, 5.6, 0, -90, 6, 3), ...line([216, 20.6], [167, 20.6], 4), ...arc(167, 15, 5.6, 90, 180, 5, 3), ...line([161.8, 14], [162.5, 10], 3), ...arc(168.5, 11.5, 6.1, 185, 268, 6, 3), ...line([172, 5.3], [230, 5.3], 9)], 5, 120);
drive('avenue, ramp, highway, exit', [...line([100, 5.3], [588, 5.3], C), ...arc(590.5, 16.5, 11.2, -90, 0, 8, 5), ...S(22, 175, m.rampD, 14), ...S(180, 325, -13.85, F), ...S(330, 420, (s) => m.lerp(-13.85, -10.35, m.smooth(330, 400, s)), F), ...S(425, H - 330, -10.35, F), ...S(H - 325, H - 250, (s) => m.lerp(-10.35, -13.85, m.smooth(H - 325, H - 260, s)), 19), ...S(H - 245, H - 25, (s) => m.rampD(s - H), 13), ...arc(-590.5, 16.5, 11.2, 180, 270, 8, 5), ...line([-588, 5.3], [-262, 5.3], C)].filter(Boolean), F, 260);
drive('median U-turn', [...S(500, m.GAPS[0] - 14, -3.4, 14), ...(() => { const o = []; for (let i = 0; i <= 12; i++) { const a = i / 12 * Math.PI, p = m.hwPos(m.GAPS[0] - 9 + 7.2 * Math.sin(a), 3.6 - 7.2 * Math.cos(a) + 0); o.push([p.x, p.z, 3.2]); } return o; })(), ...S(500, m.GAPS[0] - 14, 10.35, 14).reverse()], 14, 120);
drive('up and down the hill', [...line([81.75, 140], [81.75, -145], 11)], 11, 90);
drive('left side streets', [...line([-81.75, -140], [-81.75, 148], 11)], 11, 90);
process.exit(bad ? 1 : 0);
