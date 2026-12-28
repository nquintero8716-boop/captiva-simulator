// Keyboard, mouse, touch and gamepad, all turned into the same inputs a real driver has.
import { SPEC } from './car.js';
import { clamp, lerp } from './map.js';
const $ = (s) => document.querySelector(s);
const MSG = { brake: 'Hold the brake to move out of P', moving: 'Stop the car first', clutch: 'Press the clutch to change gear', park: 'Shift to P or N to start the engine', brakeStart: 'Hold the brake, then press Start', clutchStart: 'Press the clutch or select N to start' };

export class Controls {
  constructor(car, api) {
    this.car = car; this.api = api; this.keys = new Set(); this.inp = { gas: 0, brake: 0, clutch: 0, hand: 1, steerMode: 'free', steerTarget: 0, steerRate: 0 };
    this.ped = { gas: 0, brake: 0, clutch: 0 }; this.kb = { gas: 0, brake: 0, clutch: 0 }; this.pad = { gas: 0, brake: 0, clutch: 0 }; this.look = { x: 0, y: 0 }; this.grabs = new Map(); this.looks = new Map(); this.sens = 1; this.stay = false; this.cruise = 0; this.sig = 0; this.sigMax = 0; this.weight = 1; this.lights = 0; this.out = false;
    addEventListener('keydown', (e) => { if (e.target.closest?.('#settings') && e.key !== 'Escape') return; this.api.wake(); const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Backspace'].includes(k)) e.preventDefault(); if (!e.repeat) { this.keys.add(k); this.press(k); } });
    addEventListener('keyup', (e) => { const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; this.keys.delete(k); if (k === 'h') this.api.horn(false); });
    addEventListener('blur', () => { this.keys.clear(); this.api.horn(false); });
    for (const k of ['gas', 'brake', 'clutch']) this.pedal(k);
    const view = $('#view'); view.addEventListener('contextmenu', (e) => e.preventDefault());
    view.addEventListener('pointerdown', (e) => {
      this.api.wake(); document.activeElement?.blur?.(); try { view.setPointerCapture(e.pointerId); } catch {} const h = this.polar(e); this.touched ||= e.pointerType === 'touch';
      if (this.out && h.r > 1.3) { this.looks.set(e.pointerId, [e.clientX, e.clientY]); return; } if (h.r < 0.3) { this.api.horn(true); this.hornId = e.pointerId; } else if (h.r < (e.pointerType === 'touch' ? 1.75 : 1.3)) { if (!this.grabs.size) this.hand = car.steer; this.grabs.set(e.pointerId, h.a); } else this.looks.set(e.pointerId, [e.clientX, e.clientY]);
    });
    view.addEventListener('pointermove', (e) => {
      if (this.grabs.has(e.pointerId)) { const h = this.polar(e), car = this.car; let d = h.a - this.grabs.get(e.pointerId); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; if (h.r > 0.2) { this.grabs.set(e.pointerId, h.a); this.hand = clamp(clamp(this.hand + d * 180 / Math.PI / this.grabs.size * this.gear(), car.steer - 140, car.steer + 140), -SPEC.lock, SPEC.lock);   // pull faster than the wheel can follow and your hands slip
        } }
      else if (this.looks.has(e.pointerId)) { const p = this.looks.get(e.pointerId); const m = this.out ? 9e9 : 2.7; this.look.x = clamp(this.look.x - (e.clientX - p[0]) * 0.006, -m, m); this.look.y = clamp(this.look.y - (e.clientY - p[1]) * 0.004, this.out ? -1.1 : -0.7, this.out ? 0.12 : 0.4); this.looks.set(e.pointerId, [e.clientX, e.clientY]); }
    });
    const end = (e) => { this.grabs.delete(e.pointerId); this.looks.delete(e.pointerId); if (this.hornId === e.pointerId) { this.hornId = null; this.api.horn(false); } }; for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) view.addEventListener(t, end);
    // react on touch-down: phones send no click while another finger holds a pedal
    const tap = (s, fn) => { const b = $(s); b.addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); fn(); }); b.addEventListener('click', (e) => { if (e.detail === 0) fn(); }); b.addEventListener('contextmenu', (e) => e.preventDefault()); };
    tap('#start', () => this.ignition()); tap('#hand', () => this.toggleHand()); tap('#left', () => this.signal(-1)); tap('#right', () => this.signal(1)); tap('#cruise', () => this.toggleCruise()); tap('#cam', () => this.api.camera());
    for (const t of ['pointerup', 'touchend', 'click']) addEventListener(t, () => this.api.wake(), { passive: true });
    this.buildShifter(); this.noZoom();
  }
  // Safari ignores "no zoom" in the page header: stop its double tap and pinch here, and leave a way out if it ever zooms anyway
  noZoom() {
    const free = (e) => e.target.closest?.('#settings, #zoomed'), vv = window.visualViewport, zoomed = () => !!vv && vv.scale > 1.02, off = { passive: false };
    document.addEventListener('dblclick', (e) => { if (!free(e)) e.preventDefault(); }); for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, (e) => { if (!zoomed()) e.preventDefault(); }, off);
    document.addEventListener('touchend', (e) => { if (e.cancelable && !e.target.closest?.('#settings, #zoomed, #gear')) e.preventDefault(); }, off);
    document.addEventListener('touchmove', (e) => { if (!zoomed() && e.touches.length > 1 && e.cancelable) e.preventDefault(); }, off); addEventListener('wheel', (e) => { if (e.ctrlKey && !zoomed()) e.preventDefault(); }, off);
    const reset = () => { const m = $('meta[name=viewport]'), t = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no'; m.content = t + ', minimum-scale=1.001'; requestAnimationFrame(() => { m.content = t; scrollTo(0, 0); }); }, b = $('#zoomed');
    b.onclick = reset; vv?.addEventListener('resize', () => { const z = zoomed(); document.documentElement.style.touchAction = document.body.style.touchAction = z ? 'auto' : ''; b.hidden = !z; if (z) { b.style.left = vv.offsetLeft + vv.width / 2 + 'px'; b.style.top = vv.offsetTop + vv.height / 2 + 'px'; b.style.transform = `translate(-50%, -50%) scale(${1 / vv.scale})`; clearTimeout(this.zt); this.zt = setTimeout(reset, 250); } });
  }
  gear() { return lerp(1.8, 1, clamp(Math.abs(this.car.speed) / 14, 0, 1)); }          // slow: less turning of your hand for the same steering. From 50 km/h: one to one
  polar(e) { const w = this.api.wheel(), x = (e.clientX - w.x) / w.rx, y = (e.clientY - w.y) / w.ry; return { r: Math.hypot(x, y), a: Math.atan2(y, x) }; }
  pedal(k) {
    const el = $('#' + k); let id = null;
    const set = (e) => { const r = el.getBoundingClientRect(); this.ped[k] = clamp(0.06 + 1.06 * (r.bottom - 6 - e.clientY) / (r.height - 12), 0.05, 1); };
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); this.api.wake(); id = e.pointerId; try { el.setPointerCapture(id); } catch {} set(e); if (k !== 'gas') this.cruise = 0; if (k === 'brake') this.ped.gas = 0; });
    el.addEventListener('pointermove', (e) => { if (e.pointerId === id) set(e); });
    const up = (e) => { if (e.pointerId !== id) return; id = null; if (!(k === 'gas' && this.stay)) this.ped[k] = 0; }; for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  buildShifter() {
    const box = $('#shift'), auto = this.car.trans === 'auto'; box.className = auto ? 'auto' : 'manual'; const list = auto ? ['P', 'R', 'N', 'D'] : ['R', '1', '3', '5', 'N', '2', '4', '6'];
    box.innerHTML = '<i></i>' + list.map((g) => `<button type="button" data-g="${g}" aria-label="Gear ${g}">${g}</button>`).join(''); document.body.classList.toggle('manual', !auto);
    let id = null; const pick = (e) => { let best = null, bd = 1e9; for (const b of box.querySelectorAll('button')) { const r = b.getBoundingClientRect(), d = Math.hypot(e.clientX - r.x - r.width / 2, e.clientY - r.y - r.height / 2); if (d < bd) { bd = d; best = b.dataset.g; } } this.shift(best); };
    box.onpointerdown = (e) => { this.api.wake(); id = e.pointerId; this.last = null; try { box.setPointerCapture(id); } catch {} pick(e); }; box.onpointermove = (e) => { if (e.pointerId === id && auto) pick(e); }; box.onpointerup = box.onpointercancel = () => { id = null; this.last = null; };
    box.onclick = (e) => { if (e.detail === 0 && e.target.dataset.g) this.shift(e.target.dataset.g); };
  }
  shift(g) { if (!g || g === this.car.sel || g === this.last) return; const why = this.car.select(g, this.inp); this.last = why ? g : null; if (why) { this.api.say(MSG[why]); this.api.sound(this.car.trans === 'manual' && why === 'clutch' ? 'grind' : 'deny'); } else { this.api.sound('shift'); this.cruise = 0; } }
  ignition() { this.api.wake(); const c = this.car; if (c.running) { if (Math.abs(c.speed) > 1) return this.api.say('Stop the car before switching off'); c.stopEngine(); this.cruise = 0; return; } const why = c.startEngine(this.inp); if (why) this.api.say(MSG[why]); else this.api.sound('starter'); }
  toggleHand() { this.api.wake(); this.inp.hand = this.inp.hand ? 0 : 1; this.cruise = 0; this.api.sound('hand'); }
  signal(d) { this.api.wake(); this.sig = this.sig === d ? 0 : d; this.sigMax = 0; }
  toggleCruise() { this.api.wake(); const c = this.car; if (this.cruise) { this.cruise = 0; return; } if (c.speed < 11 || (c.trans === 'auto' ? c.sel !== 'D' : c.gear < 3)) return this.api.say('Cruise control works above 40 km/h (25 mph)'); this.cruise = c.speed; this.ci = this.inp.gas; this.ped.gas = 0; }
  press(k) {
    const c = this.car, seq = c.trans === 'auto' ? ['P', 'R', 'N', 'D'] : ['R', 'N', '1', '2', '3', '4', '5', '6'], i = seq.indexOf(c.sel); this.last = null;
    if (k === 'q' && i > 0) this.shift(seq[i - 1]); if (k === 'e' && i < seq.length - 1) this.shift(seq[i + 1]);
    if (c.trans === 'manual') { if (k >= '1' && k <= '6') this.shift(k); if (k === '0' || k === 'n') this.shift('N'); if (k === 'r') this.shift('R'); }
    if (k === 'i' || k === 'Enter') { if (!(k === 'Enter' && document.activeElement?.tagName === 'BUTTON')) this.ignition(); }
    if (k === ' ') this.toggleHand(); if (k === 'z') this.signal(-1); if (k === 'x') this.signal(1); if (k === 'h') this.api.horn(true); if (k === 'k') this.toggleCruise(); if (k === 'v') this.api.camera(); if (k === 'l') this.api.lights(); if (k === 'Escape') this.api.settings(); if (k === 'Backspace') this.api.upright();
  }
  gamepad() {
    let g = null; try { g = [...navigator.getGamepads()].find((p) => p && p.connected); } catch {} this.pad = { gas: 0, brake: 0, clutch: 0 }; this.padSteer = null; if (!g) return;
    const b = (i) => g.buttons[i]?.value || 0, hit = (i) => { const on = b(i) > 0.5, was = this['b' + i]; this['b' + i] = on; return on && !was; };
    if (g.mapping === 'standard') { this.pad.gas = b(7); this.pad.brake = b(6); this.pad.clutch = b(4); const a = Math.abs(g.axes[0]) < 0.07 ? 0 : g.axes[0]; if (a || this.padOn) { this.padOn = Math.abs(a) > 0; this.padSteer = Math.sign(a) * Math.abs(a) ** 1.7 * this.maxSteer(1.5); } if (hit(12) || hit(3)) this.press('q'); if (hit(13) || hit(0)) this.press('e'); if (hit(9)) this.ignition(); if (hit(1)) this.toggleHand(); if (hit(14)) this.signal(-1); if (hit(15)) this.signal(1); }
    else { const ax = (i) => (g.axes[i] === undefined || (g.axes[i] === 0 && !this['m' + i]) ? 0 : (this['m' + i] = 1, clamp((1 - g.axes[i]) / 2, 0, 1))); this.padSteer = g.axes[0] * 450; this.pad.gas = ax(2); this.pad.brake = ax(5); this.pad.clutch = ax(1); }
    for (const k of ['gas', 'brake', 'clutch']) if (this.pad[k] < 0.03) this.pad[k] = 0;
  }
  maxSteer(m) { const v = Math.max(3, Math.abs(this.car.speed)), L = SPEC.a + SPEC.b; return Math.min(SPEC.lock, Math.atan(7.5 * m * (L + 0.0045 * v * v) / (v * v)) / SPEC.maxSteer * SPEC.lock); }
  update(dt) {
    const K = (...a) => a.some((k) => this.keys.has(k)), i = this.inp, c = this.car, r = (n, on, up, down) => { this.kb[n] = clamp(this.kb[n] + (on ? up : -down) * dt, 0, 1); };
    this.gamepad();
    r('gas', K('w', 'ArrowUp'), this.kb.gas < 0.4 ? 1.5 : 0.65, 5); r('brake', K('s', 'ArrowDown'), this.kb.brake < 0.3 ? 2 : 0.9, 6);       // a held key presses the pedal gradually
    r('clutch', K('c', 'Shift'), 6, this.kb.clutch > 0.72 ? 5 : 0.42);                                                                       // the clutch comes up slowly through the bite point
    for (const k of ['gas', 'brake', 'clutch']) i[k] = Math.max(this.kb[k], this.ped[k], this.pad[k]);
    if (i.brake > 0.03 || i.clutch > 0.1 || !c.running) this.cruise = 0;
    if (this.cruise) { const e = this.cruise - c.speed; this.ci = clamp(this.ci + e * dt * 0.05, 0, 0.8); i.gas = Math.max(i.gas, clamp(this.ci + e * 0.12, 0, 0.8)); }
    const dir = (K('d', 'ArrowRight') ? 1 : 0) - (K('a', 'ArrowLeft') ? 1 : 0); i.steerRate = 0;
    i.weight = this.weight; i.grip = this.grabs.size > 1 ? 22 : 18;
    if (this.grabs.size) { i.steerMode = 'angle'; i.steerTarget = this.hand; }
    else if (this.padSteer !== null && this.padSteer !== undefined) { i.steerMode = 'angle'; i.steerTarget = this.padSteer; i.grip = 18; }
    else { i.steerMode = 'free'; if (dir) { this.kt = Math.min(1, (this.kt || 0.5) + dt * 3); const rate = lerp(430, 120, clamp(Math.abs(c.speed) / 26, 0, 1) ** 0.7) * this.sens * this.kt / Math.sqrt(this.weight), back = dir * c.steer < 0 ? 1.7 : 1, m = this.maxSteer(1.25); if (dir * c.steer < m) i.steerRate = dir * rate * back; else i.steerRate = -dir * 30; } else this.kt = 0; }
    if (this.sig) { const s = c.steer * this.sig; this.sigMax = Math.max(this.sigMax, s); if (this.sigMax > 110 && s < 35) this.sig = 0; }
    const lk = (K(',') ? 1 : 0) - (K('.') ? 1 : 0), back = K('b'), q = 1 - Math.exp(-9 * dt); this.view ||= { x: 0, y: 0 };
    if (!this.looks.size && !this.out) { this.look.x *= Math.exp(-5 * dt); this.look.y *= Math.exp(-5 * dt); }
    const tx = back ? 2.75 : lk ? lk * 1.15 : this.look.x; this.view.x += (tx - this.view.x) * q; this.view.y += (this.look.y - this.view.y) * q;
  }
}
