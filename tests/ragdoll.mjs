// A person hit at several speeds: how high, how far, and does the body stay in one piece and come to rest on the ground?
import { Ragdoll, JOINT, struck } from '../js/ragdoll.js'; import { rng } from '../js/map.js';
const flat = { near: () => [], ground: () => ({ y: 0 }) }; let bad = 0;
for (const [kmh, far0, far1, high] of [[12, 0.5, 9, 2.6], [30, 5, 24, 4], [50, 11, 42, 6], [90, 22, 85, 9]]) for (const seed of [1, 2, 3]) {
  const v = kmh / 3.6, car = { p: [0, 0.66, 2.3], vel: [0, 0, -v], yaw: 0 }; const hit = struck(0.2, 0, car), d = new Ragdoll(([x, y, z]) => [x + 0.2, y, z], 1, car, rng(seed)); let top = 0, stretch = 0, low = 9, t = 0;
  while (t < 14 && d.still < 1.2) { t += 1 / 60; if (t > 0.35) car.vel[2] = Math.min(0, car.vel[2] + 7.5 / 60); car.p[2] += car.vel[2] / 60; d.update(1 / 60, flat, car); top = Math.max(top, d.p[3][1]); low = Math.min(low, ...d.p.map((p) => p[1])); for (const [a, b] of [[3, 9], [9, 11], [1, 5], [1, 3], [0, 1]]) { const l = Math.hypot(...[0, 1, 2].map((k) => d.p[a][k] - d.p[b][k])), l0 = Math.hypot(...[0, 1, 2].map((k) => JOINT[a][k] - JOINT[b][k])); stretch = Math.max(stretch, Math.abs(l / l0 - 1)); } }
  const far = Math.hypot(d.p[3][0] - 0.2, d.p[3][2]), ok = hit && far > far0 && far < far1 && top < high && stretch < 0.35 && low > -0.01 && t < 12 && d.p.flat().every(Number.isFinite); if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} hit at ${kmh} km/h (${seed}): flew ${far.toFixed(1)} m, hips up to ${top.toFixed(1)} m, lies still after ${t.toFixed(1)} s, longest joint stretch ${(stretch * 100).toFixed(0)} %, lowest ${low.toFixed(2)}`);
}
if (struck(3, 0, { p: [0, 0, 0], vel: [0, 0, -10], yaw: 0 })) { bad++; console.log('FAIL someone 3 m to the side is not hit'); } else console.log('ok   someone 3 m to the side is not hit');
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); process.exit(bad ? 1 : 0);
