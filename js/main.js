import * as THREE from 'three';
import * as map from './map.js';
import { Car, SPEC } from './car.js';
import { World } from './world.js';
import { Cockpit, EYE } from './cockpit.js';
import { Controls } from './controls.js';
import { Sound } from './audio.js';
import { Around } from './around.js';
import { REGIONS } from './signs.js';
import { judge, hint, targets, startPose } from './exam.js';
const $ = (s) => document.querySelector(s), touch = matchMedia('(pointer: coarse)').matches, { clamp, lerp } = map;

// ---------- settings ----------
const DEF = { trans: 'auto', region: 'co', time: 'day', rain: false, weight: 'normal', abs: true, esc: true, gfx: 'auto', ultra: false, vsync: true, vol: 70, sens: 100, stay: false, read: true, around: true, fps: false, paint: '#e6e8e8' };
let set = { ...DEF }; try { set = { ...DEF, ...JSON.parse(localStorage.getItem('captiva') || '{}') }; } catch {}
if (set.paint === '#c3c7ca') set.paint = DEF.paint;                                   // the old default colour
const save = () => { try { localStorage.setItem('captiva', JSON.stringify(set)); } catch {} };

const boot = async (hot) => {
  try { await Promise.race([Promise.all([document.fonts.load('800 40px Overpass'), document.fonts.load('700 40px Overpass')]), new Promise((r) => setTimeout(r, 2500))]); } catch {}
  const canvas = $('#view'); let gl;
  try { gl = new THREE.WebGLRenderer({ canvas, antialias: !touch || devicePixelRatio < 2, powerPreference: 'high-performance' }); } catch { $('#load').textContent = 'This browser has 3D graphics (WebGL) switched off, so the simulator cannot start.'; return; }
  gl.autoClear = false; gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap; gl.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(), inside = new THREE.Scene(), world = new World(scene, !touch, gl), land = { ...map, wet: 0, near: (x, z) => { const a = map.near(x, z), t = world.traffic.near; if (!t.length) return a; if (land.a !== a || land.f !== n) { land.a = a; land.f = n; land.b = a.concat(t); } return land.b; } }, cockpit = new Cockpit(inside, world.env, !touch), sound = new Sound(), car = new Car(land);
  const cam = new THREE.PerspectiveCamera(60, 1, 0.35, 1900), icam = new THREE.PerspectiveCamera(60, 1, 0.03, 8), ocam = new THREE.PerspectiveCamera(42, 1, 0.35, 1900); cockpit.root.add(cam, icam);
  car.trans = set.trans; const home = () => { if (exam.on) return startTest(); car.reset(map.START.x, map.START.z, map.START.yaw); ctl.inp.hand = 1; ctl.cruise = 0; ctl.sig = 0; world.resetCones(); };
  const around = new Around($('#around')), v3 = new THREE.Vector3(), frustum = new THREE.Frustum(), m4 = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 0.14), wheel = { x: 0, y: 0, rx: 1, ry: 1 }, orb = { yaw: 0, x: 0, y: 0, z: 0, first: true };
  const exam = { on: false, t: 0, wait: 0 }; let still = null, msgT = 0; const say = (t, s = 2.6) => { $('#msg').textContent = t; msgT = s; };
  const camera = () => { sound.wake(); const o = ctl.out = !cockpit.outside; ctl.grabs.clear(); ctl.looks.clear(); ctl.look.x = o ? 0.55 : 0; ctl.look.y = 0; ctl.view = { x: ctl.look.x, y: 0 }; orb.first = true; cockpit.view(o); document.body.classList.toggle('out', o); $('#cam').setAttribute('aria-pressed', o); };
  let lamp = null; const lightsOn = () => (lamp === null ? set.time !== 'day' || set.rain : lamp);
  const ctl = new Controls(car, { wake: () => sound.wake(), wheel: () => (cockpit.outside && still) || wheel, horn: (on) => sound.horn(on), say, sound: (n) => sound.play(n), settings: () => panel(), upright: () => upright(), camera, lights: () => { lamp = !lightsOn(); sound.play('tick'); } });
  home();
  // ---------- crash: watch it, then a reverse-parking test in the training yard, then back to the road ----------
  const fade = $('#fade'), KEEP = 'captiva-test', keep = (v) => { try { v ? localStorage.setItem(KEEP, JSON.stringify(v)) : localStorage.removeItem(KEEP); } catch {} };
  const ready = (x, z, yaw) => { car.reset(x, z, yaw); car.running = true; car.we = 75; car.what = ''; car.impact = 0; ctl.inp.hand = 1; ctl.cruise = 0; ctl.sig = 0; ctl.ped.gas = 0; ctl.grabs.clear(); ctl.hand = 0; ctl.look.y = 0; orb.first = true; acc = 0; step = 0; };
  const curtain = (fn) => { exam.wait = 1; fade.classList.add('on'); setTimeout(() => { try { fn(); } catch (e) { console.error(e); } setTimeout(() => { fade.classList.remove('on'); exam.wait = 0; }, 180); }, 420); };
  const crash = (what) => {
    if (exam.wait || exam.t > 0) return; if (exam.on) { exam.t = 1.1; exam.next = startTest; say('You touched something. The test starts again', 4); return; }
    const p = car.p, lot = p[0] > map.LOT.x0 - 4 && p[0] < map.LOT.x1 + 4 && p[2] > 7 && p[2] < map.LOT.z1 + 4; exam.back = lot ? 0 : [p[0], p[2], -Math.sin(car.yaw), -Math.cos(car.yaw)]; keep({ back: exam.back }); exam.t = what === 'person' ? 3.4 : 2; exam.next = startTest; say('Crash. Now a reverse-parking test', 6);
  };
  const startTest = () => curtain(() => { exam.on = true; exam.bay = targets[(exam.n = (exam.n ?? Math.random() * targets.length | 0) + (exam.tries ? 0 : 1)) % targets.length]; exam.tries = 1; exam.far = false; const s = startPose(exam.bay); ready(s.x, s.z, s.yaw); world.shadowOver(true); world.life.calm(); world.life.sortCars(car.p); world.resetCones(); world.mark(exam.bay, false); exam.ok = false; step = 4; msgT = 0; });
  const endTest = () => curtain(() => {
    exam.on = false; exam.tries = 0; keep(null); world.shadowOver(false); world.mark(null); world.traffic.clear(); if (!exam.back) { ready(map.START.x, map.START.z, map.START.yaw); } else { const [x, z, fx, fz] = exam.back, r = world.traffic.place(x, z, [fx, fz]); ready(r.x, r.z, r.yaw); } world.life.sortCars(car.p); say('Back on the road. Drive carefully', 3);
  });
  const examine = (dt) => {
    if (exam.t > 0) { exam.t -= dt; ctl.inp.gas = 0; ctl.inp.brake = 1; if (exam.t <= 0) exam.next(); return; } if (!exam.on || exam.wait) return; car.hand = ctl.inp.hand; if (Math.abs(car.speed) > 0.5) exam.far = true; car.moved = exam.far;
    const r = judge(car, exam.bay); if (r.ok !== exam.ok) { exam.ok = r.ok; world.mark(exam.bay, r.ok); } exam.tip = hint(car, exam.bay, r); exam.hold = r.pass ? (exam.hold || 0) + dt : 0; if (exam.hold > 0.7) { exam.hold = 0; sound.play('pass'); say('Passed. Well parked', 3); exam.t = 1.3; exam.next = endTest; }
  };
  const upright = () => { if (exam.on) return startTest(); const y = Math.atan2(car.M[2], car.M[8]), [x, , z] = car.p; car.reset(x, z, Number.isFinite(y) ? y : 0); ctl.inp.hand = 1; say('Car set upright. Start the engine again'); };
  if (hot?.pose) { try { car.reset(hot.pose[0], hot.pose[1], hot.pose[2]); } catch {} }

  // ---------- settings panel ----------
  const form = $('#settings form'); let open = false, sky = '';
  const panel = (v = !open) => { open = v; $('#settings').hidden = !v; $('#gear').setAttribute('aria-expanded', v); if (v) { ctl.keys.clear(); $('#close').focus(); } };
  // the high-end look is a separate file that is only fetched when someone switches it on
  let ultra = null, busy = false; const highEnd = async () => {
    if (busy || set.ultra === !!ultra) return; if (!set.ultra) { ultra.on(false); sim.ultra = ultra = null; gl.setRenderTarget(null); size(); return; }
    busy = true; say('Loading the high-end look', 9); try { const { Ultra } = await import('./ultra.js'); if (!Ultra.able(gl)) throw 0; await new Promise((r) => setTimeout(r, 60)); sim.ultra = ultra = new Ultra(gl, world); msgT = 0; } catch (e) { if (e) console.error(e); set.ultra = false; save(); form.elements.ultra.checked = false; say('This device cannot show the high-end look', 5); } busy = false; highEnd();
  };
  const apply = (first) => {
    for (const e of form.elements) if (e.name) { if (e.type === 'radio') e.checked = set[e.name] === e.value; else if (e.type === 'checkbox') e.checked = set[e.name]; else e.value = set[e.name]; }
    if (car.trans !== set.trans || first) { if (!first) { car.setTransmission(set.trans); ctl.cruise = 0; say(set.trans === 'auto' ? 'Automatic transmission' : 'Manual transmission: hold the clutch to pick a gear'); } ctl.buildShifter(); }
    const k = set.time + set.rain; if (k !== sky) { sky = k; lamp = null; world.setSky(set.time, set.rain); land.wet = set.rain ? 1 : 0; cockpit.setEnv(world.env); gl.toneMappingExposure = world.look.exp; ultra?.sky(); } highEnd();
    if (cockpit.region !== set.region) { cockpit.drawDials(set.region); cockpit.body.setPlate(set.region); } clearTimeout(apply.t); if (first) cockpit.setPaint(set.paint); else apply.t = setTimeout(() => cockpit.setPaint(set.paint), 160);
    car.abs = set.abs; car.esc = set.esc; sound.vol = set.vol / 100; ctl.sens = set.sens / 100; ctl.weight = { light: 0.3, normal: 0.5, heavy: 1 }[set.weight] || 1; ctl.stay = set.stay; if (!set.stay) ctl.ped.gas = 0; world.setRegion(set.region);
    $('#read').hidden = !set.read; $('#fps').hidden = !set.fps; $('#around').hidden = !set.around; $('#unit').textContent = REGIONS[set.region].unit; quality(true);
  };
  form.addEventListener('input', (e) => { const t = e.target; set[t.name] = t.type === 'checkbox' ? t.checked : t.type === 'range' ? +t.value : t.value; save(); apply(); }); form.addEventListener('submit', (e) => e.preventDefault());
  $('#gear').onclick = () => { sound.wake(); panel(); }; $('#close').onclick = () => panel(false); $('#home').onclick = () => { home(); panel(false); }; $('#flip').onclick = () => { upright(); panel(false); };

  // ---------- size and automatic quality ----------
  let W = 0, H = 0, scale = 1, ceil = 1, port = false; const cap = () => Math.min(devicePixelRatio || 1, 2);
  const fixed = { low: 0.55, med: 0.8, high: 1 };
  const quality = (reset) => { if (set.gfx !== 'auto') scale = fixed[set.gfx]; else if (reset === true && !quality.done) { quality.done = true; scale = touch ? 0.8 : 1; ceil = 1; } size(); };
  const size = () => {
    W = innerWidth; port = innerHeight > innerWidth; H = port ? Math.round(innerHeight * 0.62) : innerHeight; document.body.classList.toggle('port', port); gl.setPixelRatio(cap() * scale); gl.setSize(W, H, true);
    const a = W / H, f = port ? 78 : a > 1.9 ? 62 : 60; for (const c of [cam, icam, ocam]) { c.aspect = a; c.fov = c === ocam ? (port ? 62 : 42) : f; c.updateProjectionMatrix(); } ocam.setViewOffset(W, H, 0, H * (port ? 0.15 : 0.2), W, H);
    cockpit.fit(port ? 1.16 : W < 740 ? 1.15 : a > 1.9 ? 1.36 : 1.28, port, a > 1.9); cockpit.sizeMirrors(H * cap(), f);
  };
  // the turn signals sit on top of the steering wheel and stay put while it turns. The outside view gets a see-through wheel in the same place
  const L = $('#left'), RR = $('#right'), ow = $('#owheel'), rim = ow.querySelector('g'); let wk = '', wa = '';
  const placeWheel = (vx, vy) => {
    const { x, y, rx, ry } = wheel, k = [x, y, rx, ry, W].map((v) => v.toFixed(1)).join(); if (k !== wk && Math.abs(vx) < 0.02 && Math.abs(vy) < 0.02) { if (wk && Math.abs(x - placeWheel.x) < 5 && Math.abs(y - placeWheel.y) < 5 && wk.endsWith(W.toFixed(1))) { /* the head only sways: leave the buttons still */ } else { placeWheel.x = x; placeWheel.y = y; wk = k; const w = L.offsetWidth, h = L.offsetHeight, dx = w / 2 + 5, rise = Math.sqrt(Math.max(0, 1 - (dx / (rx * 1.08)) ** 2)) * ry * 1.08; for (const [b, s] of [[L, -1], [RR, 1]]) { b.style.left = x + s * dx - w / 2 + 'px'; b.style.top = y - rise - h + 6 + 'px'; } Object.assign(ow.style, { left: x - rx * 1.1 + 'px', top: y - ry * 1.1 + 'px', width: rx * 2.2 + 'px', height: ry * 2.2 + 'px' }); still = { x, y, rx, ry }; } }
    if (cockpit.outside) { const a = car.steer.toFixed(1); if (a !== wa) { wa = a; rim.setAttribute('transform', `rotate(${a})`); } }
  };
  addEventListener('resize', size); apply(true);

  // ---------- main loop: 1000 physics steps a second, as many pictures as the screen can show ----------
  let last = performance.now(), acc = 0, avg = 16.7, n = 0, sinceDrop = 0, mi = 0, sway = [0, 0, 0], blink = 0, lit = false, thump = 0, step = 0, shown = '', gust = 0, vyF = 0, secs = 0;
  // VSync on: one picture for every refresh of the screen. Off: the next picture starts at once, with at most two waiting on the graphics card
  const pipe = new MessageChannel(), G = gl.getContext(), waits = []; pipe.port1.onmessage = () => { while (waits.length) { const s = G.clientWaitSync(waits[0], 0, 0); if (s === G.TIMEOUT_EXPIRED) break; G.deleteSync(waits.shift()); } waits.length > 1 ? pipe.port2.postMessage(0) : frame(performance.now()); };
  const next = () => { if (set.vsync || document.hidden) requestAnimationFrame(frame); else { const f = G.fenceSync(G.SYNC_GPU_COMMANDS_COMPLETE, 0); if (f) waits.push(f); G.flush(); pipe.port2.postMessage(0); } };
  const frame = (now) => {
    next(); let dt = (now - last) / 1000; last = now; if (dt <= 0) return; const real = dt; dt = Math.min(dt, 0.06);
    if (document.hidden) return;
    ctl.update(dt); secs += dt; if (!open) examine(dt);
    if (!open) { acc += dt; const v0 = car.vel[1]; while (acc >= 0.001) { car.step(0.001, ctl.inp); acc -= 0.001; } const j = Math.abs(car.vel[1] - v0); if (j > 0.22 && thump <= 0) { sound.play('thump', j * 1.6); thump = 0.12; } }
    thump -= dt; if (car.impact > 0.25) sound.play('crash', car.impact); if (car.impact > 0.1) { if (car.what === 'car') { const [a, b, j, x, z] = car.shove; world.traffic.knock(car.other, a, b, j, x, z); } crash(car.what); } car.impact = 0; if (!Number.isFinite(car.p[0] + car.p[1] + car.q[0])) home();
    if (car.stalled) { car.stalled = false; if (!(exam.t > 0)) say(car.trans === 'manual' ? 'Engine stalled. Hold the clutch and press Start' : 'Engine stopped. Shift to P, hold the brake, press Start', 5); step = 0; }
    car.yaw = Math.atan2(car.M[2], car.M[8]); car.frame = dt; const ch = open ? 0 : world.hitCones(car); if (ch) { sound.play('cone', ch); crash('cone'); }
    blink = ctl.sig ? blink + dt : 0; const on = ctl.sig && blink % 0.72 < 0.36; if (!!on !== lit) { lit = !!on; if (ctl.sig || lit) sound.play(lit ? 'tick' : 'tock'); }
    sound.vol = open ? 0 : set.vol / 100; sound.update(car, { rain: set.rain, night: set.time === 'night', out: cockpit.outside, city: world.city, wipe: cockpit.wipe });

    // the driver's head moves with the forces, and settles like a real neck
    const k = 1 - Math.exp(-5 * dt); sway[0] += (-car.aLat * 0.0042 - sway[0]) * k; sway[1] += (car.aLon * 0.005 - sway[1]) * k; vyF += (car.vel[1] - vyF) * (1 - Math.exp(-3 * dt)); sway[2] += (clamp((vyF - car.vel[1]) * 0.035, -0.02, 0.02) - sway[2]) * (1 - Math.exp(-14 * dt)); const out = cockpit.outside, vx = out ? 0 : ctl.view.x, vy = out ? 0 : ctl.view.y;
    for (const c of [cam, icam]) { c.position.set(EYE.x + sway[0] + Math.min(0, -Math.abs(vx) + 1.4) * -0.1, EYE.y - SPEC.cgH + sway[2], EYE.z + sway[1]); c.rotation.set((port ? -0.2 : W / H > 1.9 ? -0.215 : -0.18) * Math.max(0, 1 - Math.abs(vx)) - 0.05 * Math.min(1, Math.abs(vx)) + vy, vx, -sway[0] * 0.35, 'YXZ'); }
    world.update(open ? 0 : dt, car, out ? ocam.position : cockpit.root.position, lightsOn()); if (world.life.knock) { sound.play('thump', 0.5 + world.life.knock * 0.09); sound.play('crash', world.life.knock * 0.25); world.life.knock = 0; crash('person'); } cockpit.sunDir.copy(world.sunDir); cockpit.sun.color.copy(world.sun.color); cockpit.sun.intensity = world.sun.intensity * world.shade; cockpit.hemi.intensity = world.hemi.intensity * (0.95 + 0.3 * world.shade) + (set.time === 'night' && !out ? 1.9 : 0); cockpit.hemi.color.copy(world.hemi.color); cockpit.hemi.groundColor.copy(world.hemi.groundColor).lerp(world.hemi.color, 0.45);
    const mins = { day: 632, sunset: 1072, night: 1265 }[set.time] + secs / 60 | 0, clock = `${mins / 60 | 0}:${String(mins % 60).padStart(2, '0')}`;
    cockpit.update(car, { hand: ctl.inp.hand, sig: ctl.sig, brake: ctl.inp.brake > 0.03, lights: lightsOn(), rain: set.rain, l: on && ctl.sig < 0, r: on && ctl.sig > 0, cruise: ctl.cruise, clock, temp: set.rain ? 14 : set.time === 'day' ? 22 : 17 }, dt); cockpit.root.updateMatrixWorld(true);
    { const g = cockpit.column, P = (x, y) => { v3.set(x, y, 0).applyMatrix4(g.matrixWorld).project(icam); return [(v3.x + 1) / 2 * W, (1 - v3.y) / 2 * H]; }, c = P(0, 0), a = P(cockpit.rimR, 0), b = P(0, cockpit.rimR); wheel.x = c[0]; wheel.y = c[1]; wheel.rx = Math.max(20, Math.abs(a[0] - c[0])); wheel.ry = Math.max(20, Math.abs(b[1] - c[1])); placeWheel(vx, vy); }

    n++;
    if (out) {                                                                       // walk around the car
      const p = car.p, q = 1 - Math.exp(-(orb.first ? 1e3 : 6) * dt), dy = Math.atan2(Math.sin(car.yaw - orb.yaw), Math.cos(car.yaw - orb.yaw)); orb.yaw += dy * (orb.first ? 1 : 1 - Math.exp(-3 * dt)); orb.first = false; const a = orb.yaw + ctl.look.x, e = clamp(0.20 - ctl.look.y, 0.03, 1.3), r = port ? 8.4 : 8;
      ocam.position.set(p[0] + Math.sin(a) * Math.cos(e) * r, p[1] + 0.35 + Math.sin(e) * r, p[2] + Math.cos(a) * Math.cos(e) * r); ocam.position.y = Math.max(ocam.position.y, map.ground(ocam.position.x, ocam.position.z).y + 0.3); ocam.lookAt(p[0], p[1] + 0.12, p[2]); if (sim.free) { const f = sim.free; ocam.position.set(f[0], f[1], f[2]); ocam.lookAt(f[3], f[4], f[5]); } ocam.updateMatrixWorld();
      if (ultra) ultra.render(ocam, ocam, inside, true, car, lightsOn()); else { gl.clear(); gl.render(scene, ocam); gl.render(inside, ocam); }
    } else {
      // only the mirrors you can see are drawn, in turn, so they cost little; the door mirrors also show the side of the car
      frustum.setFromProjectionMatrix(m4.multiplyMatrices(icam.projectionMatrix, m4.copy(icam.matrixWorld).invert())); const seen = cockpit.mirrors.filter((m) => { ball.center.setFromMatrixPosition(m.g.matrixWorld); return frustum.intersectsSphere(ball); });
      if (seen.length && (avg < 22 || n % 2)) { world.life.glow(0.45); for (let i = Math.min(seen.length, touch || avg > 19 ? 1 : 2); i > 0; i--) { const m = seen[mi++ % seen.length]; gl.setRenderTarget(m.t); gl.clear(); m.c.layers.set(0); gl.render(scene, m.c); if (m.body) { m.c.layers.set(3); gl.render(inside, m.c); } } gl.setRenderTarget(null); world.life.glow(2.4); }
      if (ultra) ultra.render(cam, icam, inside, false, car, lightsOn(), () => { cockpit.sun.shadow.needsUpdate = true; }); else { gl.clear(); gl.render(scene, cam); gl.clearDepth(); cockpit.sun.shadow.needsUpdate = true; gl.render(inside, icam); }          // the cabin shadow is drawn here only: a mirror sees just the bodywork and would wipe it out
    }

    // ---------- on-screen controls ----------
    if (set.around) around.update(car, land, world, dt);
    for (const p of ['gas', 'brake', 'clutch']) $('#' + p).style.setProperty('--p', ctl.inp[p].toFixed(2));
    const r = REGIONS[set.region], sp = Math.round(Math.abs(car.speed) * r.k), sig = [sp, car.sel, car.gear, car.running, ctl.inp.hand, ctl.cruise > 0, on, ctl.sig, W, H].join();
    if (sig !== shown) { shown = sig; $('#num').textContent = sp; $('#gr').textContent = car.trans === 'auto' && car.sel === 'D' ? 'D' + car.gear : car.sel; for (const b of document.querySelectorAll('#shift button')) { const s = b.dataset.g === car.sel; b.setAttribute('aria-pressed', s); if (s) { const i = $('#shift i'); i.style.left = b.offsetLeft + 'px'; i.style.top = b.offsetTop + 'px'; i.style.width = b.offsetWidth + 'px'; i.style.height = b.offsetHeight + 'px'; } } $('#start').textContent = car.running ? 'Engine off' : 'Start'; $('#start').classList.toggle('go', !car.running); $('#hand').setAttribute('aria-pressed', !!ctl.inp.hand); $('#cruise').setAttribute('aria-pressed', !!ctl.cruise); $('#left').classList.toggle('lit', !!on && ctl.sig < 0); $('#right').classList.toggle('lit', !!on && ctl.sig > 0); }
    // short prompts until the car is moving
    msgT -= dt; if (msgT <= 0) {
      let t = exam.on ? exam.tip || '' : ''; const A = car.trans === 'auto'; if (step < 4) { if (!car.running) { step = 0; t = A ? (car.sel === 'P' || car.sel === 'N' ? 'Hold the brake and press Start' : 'Hold the brake and move the shifter to P') : 'Hold the clutch and press Start'; } else if (A ? car.sel !== 'D' && car.sel !== 'R' : car.gear === 0) t = A ? 'Hold the brake and move the shifter to D' : 'Hold the clutch and select 1'; else if (ctl.inp.hand) t = 'Release the handbrake'; else if (Math.abs(car.speed) < 0.8) t = A ? 'Ease off the brake. The car creeps on its own' : 'Give it a little gas and lift the clutch slowly'; if (Math.abs(car.speed) > 3) step = 4; }
      if (car.M[4] < 0.4) t = 'Rolled over. Press Backspace, or Settings, then Set upright'; if ($('#msg').textContent !== t) $('#msg').textContent = t;
    }
    avg += (real * 1000 - avg) * 0.05; sinceDrop += real; if (n % 30 === 0) { if (set.fps) $('#fps').textContent = `${Math.round(1000 / avg)} FPS, ${Math.round(scale * 100)}% resolution`; }
    if (set.gfx === 'auto' && n > 60 && n % 45 === 0 && real < 0.5) { if (avg > 19.5 && scale > 0.46) { ceil = scale * 0.95; scale = Math.max(0.45, scale * 0.86); sinceDrop = 0; size(); } else if (avg < 17.4 && scale < ceil - 0.02 && sinceDrop > 12) { scale = Math.min(ceil, scale * 1.07); sinceDrop = 6; size(); } }
  };
  document.addEventListener('visibilitychange', () => { last = performance.now(); if (sound.ctx) document.hidden ? sound.ctx.suspend() : sound.ctx.resume(); });
  window.claude?.hot?.snapshot?.(() => ({ pose: [car.p[0], car.p[2], car.yaw] }));
  window.sim = { around, car, ctl, world, cockpit, gl, set, apply, map, camera, exam };
  try { const k = JSON.parse(localStorage.getItem(KEEP)); if (k) { exam.back = k.back; exam.tries = 0; startTest(); } } catch {}
  $('#load').remove(); document.body.classList.add('ready'); requestAnimationFrame((t) => { last = t - 16; frame(t); });
};
window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot(window.claude?.hot?.data);
