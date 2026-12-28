// How long the keyboard and a hand on the wheel need to turn it, at several speeds. usage: node tests/steer.mjs
import * as map from '../js/map.js'; import { clamp, lerp } from '../js/map.js';
const flat = { ...map, sample: (x, z, o) => Object.assign(o, { y: 0, nx: 0, ny: 1, nz: 0, mat: 0, mu: 1, crr: 0.011 }), near: () => [], wall: () => false };
const file = process.argv[2] || '../js/car.js', old = process.argv[3] === 'old', { Car } = await import(file); let bad = 0;
const run = (kmh, mode, deg) => {
  const v = kmh / 3.6, c = new Car(flat); c.reset(0, 0, 0); c.running = true; c.we = 80; c.sel = 'D'; c.gear = 1; c.vel[2] = -v; for (const w of c.w) w.om = v / 0.357; const i = { gas: 0, brake: 0, clutch: 0, hand: 0, steerMode: 'angle', steerTarget: 0, steerRate: 0, weight: old ? 1 : 0.5, grip: old ? 10 : 18 }; let kt = old ? 0.25 : 0.5, hand = 0;
  for (let k = 0; k < 6000; k++) { if (mode === 'keys') { kt = Math.min(1, kt + 0.001 * (old ? 1.8 : 3)); i.steerMode = 'free'; i.steerRate = (old ? lerp(285, 58, clamp(c.speed / 26, 0, 1) ** 0.7) : lerp(430, 120, clamp(c.speed / 26, 0, 1) ** 0.7)) * kt / Math.sqrt(i.weight); } else { hand = clamp(hand + 0.36 * (old ? 1 : lerp(1.8, 1, clamp(Math.abs(c.speed) / 14, 0, 1))), c.steer - (old ? 80 : 140), c.steer + (old ? 80 : 140)); i.steerTarget = hand; } c.step(0.001, i); if (c.steer >= deg) return (k + 1) / 1000; } return 9.99;
};
for (const [kmh, deg, max] of [[0, 360, 1.3], [15, 180, 0.6], [40, 90, 0.45], [80, 45, 0.45]]) { const k = run(kmh, 'keys', deg), h = run(kmh, 'hand', deg), ok = old || (k < max && h < max); if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${kmh} km/h, wheel to ${deg}°: keyboard ${k.toFixed(2)} s, hand ${h.toFixed(2)} s`); }
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); process.exit(bad ? 1 : 0);
