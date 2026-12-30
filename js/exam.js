// The penalty for a crash: reverse into a marked space in the training yard. Only the rules live here, so they can be tested on their own.
import { YARD } from './map.js';
const FRONT = 2.11, REAR = 2.53, HW = 0.925, HALF = YARD.bw / 2, LEN = YARD.bl / 2, DEG = 180 / Math.PI;

export const targets = YARD.targets;
// where the car starts: in the lane, a little before the space, so you drive past it and then reverse
export const startPose = (t) => ({ x: t.x - t.go * 12.5, z: YARD.z, yaw: t.go > 0 ? -Math.PI / 2 : Math.PI / 2 });

// how well is the car parked? open = -1: the space opens to the north, +1: to the south
export function judge(car, t) {
  const s = Math.sin(car.yaw), c = Math.cos(car.yaw), nose = -c * t.open, off = Math.abs(Math.asin(Math.max(-1, Math.min(1, s)))) * DEG; let left = 9, right = 9, front = 9, back = 9;
  for (const [r, f] of [[-HW, FRONT], [HW, FRONT], [-HW, -REAR], [HW, -REAR]]) { const x = car.p[0] + r * c - f * s - t.x, z = (car.p[2] - r * s - f * c - t.z) * t.open; const side = x * -t.open; left = Math.min(left, HALF + side); right = Math.min(right, HALF - side); front = Math.min(front, LEN + 0.12 - z); back = Math.min(back, LEN + 0.12 + z); }
  const near = Math.abs(car.p[0] - t.x) < 2.2 && Math.abs(car.p[2] - t.z) < 3.4, stopped = Math.abs(car.speed) < 0.06, safe = car.trans === 'auto' ? car.sel === 'P' : car.hand > 0.5;
  // left and right as the driver sees them, sitting with the nose towards the lane
  let why = ''; if (!near) why = 'far'; else if (nose < 0) why = 'nose'; else if (front < 0) why = 'out'; else if (back < 0) why = 'deep'; else if (left < 0) why = 'left'; else if (right < 0) why = 'right'; else if (off > 6) why = 'angle';
  return { ok: !why, why, stopped, safe, pass: !why && stopped && safe, left, right, front, back, off };
}
export const TEXT = {
  go: 'Drive past the blue space, then reverse into it. Do not touch anything', far: 'Not in the space yet. Reverse into the blue space', nose: 'Reverse in: the front must point out', out: 'Go further back. The front is still out of the space', deep: 'Too far back. Pull forward a little', left: 'Your left side is over the line. Pull out a little and try again', right: 'Your right side is over the line. Pull out a little and try again', angle: 'Straighten the car', park: { auto: 'Well placed. Shift to P', manual: 'Well placed. Pull the handbrake' },
};
// what to tell the driver: first the task, then (once the car stands still) what is still wrong
export function hint(car, t, r) {
  if (!car.moved) return TEXT.go; if (!r.stopped) return ''; if (r.pass) return ''; if (r.ok) return TEXT.park[car.trans]; return TEXT[r.why];
}
