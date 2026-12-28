// Checks the car view on the screen: the right zone lights up, at the right distance, whatever way the car points
import { Around } from '../js/around.js';
let bad = 0; const ok = (c, t) => { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + t); };
const A = Object.create(Around.prototype), world = { cd: [], life: { ppl: [] } };
for (const yaw of [0, 0.7, -2.1]) {
  const s = Math.sin(yaw), c = Math.cos(yaw), P = (r, f) => ({ x: 50 + r * c - f * s, z: -30 - r * s - f * c }), car = { p: [50, 0, -30], yaw };
  const see = (list, w = world) => { A.sense(car, { near: () => list, wall: () => false }, w); return A.zonesNow; }, box = (r, f, hx, hz) => ({ ...P(r, f), hx, hz, c, s, box: true }), is = (v, d) => Math.abs(v - d) < 0.03;
  let z = see([box(0, 2.11 + 0.6 + 2, 1, 2)]); ok(is(z.fm, 0.6) && z.rm === 9 && z.lf === 9 && z.gf === 9, `yaw ${yaw}: car 0.60 m in front reads ${z.fm} m in front only`);
  z = see([box(0, -2.53 - 0.4 - 2, 1, 2)]); ok(is(z.rm, 0.4) && z.fm === 9, `yaw ${yaw}: car 0.40 m behind reads ${z.rm} m behind only`);
  z = see([box(-0.925 - 0.5 - 0.9, 0, 0.9, 2.3)]); ok(is(z.lf, 0.5) && is(z.lb, 0.5) && z.gf === 9 && z.fm === 9, `yaw ${yaw}: car 0.50 m to the left reads ${z.lf} m left only`);
  z = see([box(0.925 + 0.3 + 0.9, 0, 0.9, 2.3)]); ok(is(z.gf, 0.3) && z.lf === 9, `yaw ${yaw}: car 0.30 m to the right reads ${z.gf} m right only`);
  z = see([{ ...P(0.95, 2.9), r: 0.1 }]); ok(z.fr < 0.9 && z.fl === 9 && z.rm === 9, `yaw ${yaw}: pole at the front right corner reads ${z.fr} m there`);
  z = see([], { cd: [{ ...P(0, -3.2) }], life: { ppl: [{ ...P(-1.6, 0.7) }] } }); ok(is(z.rm, 0.5) && z.lf < 0.5, `yaw ${yaw}: cone behind reads ${z.rm} m, person on the left ${z.lf} m`);
  z = see([box(0, 9, 1, 2)]); ok(Object.values(z).every((v) => v === 9), `yaw ${yaw}: nothing lights up when everything is far away`);
}
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); process.exit(bad ? 1 : 0);
