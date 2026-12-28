// The inside of the car, seen from the driver's seat. Everything is lofted or rounded. Heights are metres above the road.
import * as THREE from 'three';
import { SPEC } from './car.js';
import { REGIONS } from './signs.js';
import { clamp, lerp, smooth } from './map.js';
import { Captiva, Merger, setDetail, grid, rbox, puff, plate, tube, flip, spline, cabin, cabinShell, paintCabin, top, UA } from './captiva.js';
const F = '"Overpass", Arial, sans-serif', PI = Math.PI;
export const EYE = { x: -0.37, y: 1.49, z: 0.32 };
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const ctex = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const bump = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));

// texture coordinates in real centimetres, so grain and cloth have the right size everywhere
const metric = (g, s) => { g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position, n = g.attributes.normal, u = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i += 3) { const a = [0, 1, 2].map((k) => Math.abs(n.getX(i + k))).reduce((x, y) => x + y), b = [0, 1, 2].map((k) => Math.abs(n.getY(i + k))).reduce((x, y) => x + y), c = [0, 1, 2].map((k) => Math.abs(n.getZ(i + k))).reduce((x, y) => x + y); for (let k = i; k < i + 3; k++) { const X = p.getX(k) / s, Y = p.getY(k) / s, Z = p.getZ(k) / s; if (a > b && a > c) u.set([Z, Y], k * 2); else if (b > c) u.set([X, Z], k * 2); else u.set([X, Y], k * 2); } } g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); return g; };
const pattern = (fn) => { const c = cv(128, 128), x = c.getContext('2d'), d = x.createImageData(128, 128); for (let i = 0; i < 128 * 128; i++) { const v = clamp(fn(i % 128, i >> 7), 0, 1) * 255; d.data.set([v, v, v, 255], i * 4); } x.putImageData(d, 0, 0); const t = ctex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };

// ---------- dashboard surface ----------
const DZ = spline([[0, -1.0], [0.12, -0.93], [0.35, -0.70], [0.50, -0.555], [0.58, -0.505], [0.66, -0.482], [0.76, -0.492], [0.88, -0.52], [1, -0.60]]), DY = spline([[0, 1.045], [0.12, 1.085], [0.35, 1.110], [0.50, 1.095], [0.58, 1.065], [0.66, 1.0], [0.76, 0.89], [0.88, 0.75], [1, 0.60]]);
const dash = (u, v) => {
  const x = (u - 0.5) * 1.60, a = Math.abs(x); let z = DZ(v), y = DY(v);
  const hump = bump(x, -0.37, 0.235) ** 0.7 * smooth(0.12, 0.38, v) * (1 - smooth(0.56, 0.64, v)); y += 0.028 * hump;       // rises over the gauges
  y += 0.016 * bump(x, 0.40, 0.3) * smooth(0.1, 0.35, v) * (1 - smooth(0.6, 0.7, v)); z += 0.02 * bump(x, 0.40, 0.33) * smooth(0.5, 0.65, v) * (1 - smooth(0.7, 0.85, v));
  z += 0.13 * smooth(0.45, 0.80, a) ** 1.6 * smooth(0.05, 0.4, v); y -= 0.02 * smooth(0.55, 0.8, a);                       // wraps round into the doors
  z += 0.035 * smooth(0.21, 0.12, Math.abs(x - 0.03)) * smooth(0.52, 0.68, v);                                             // centre stack stands out
  return [x, y, z];
};

export class Cockpit {
  constructor(scene, env, hi) {
    this.scene = scene; this.hi = hi; setDetail(hi ? 0.8 : 0.58); const g = this.g = new THREE.Group(); this.root = new THREE.Group(); g.position.y = -SPEC.cgH; this.root.add(g); scene.add(this.root);
    this.body = new Captiva({ env, hi }); this.root.add(this.body.g); for (const m of this.body.skins) m.layers.enable(3);
    // materials
    const grain = pattern((x, y) => 0.86 + 0.10 * Math.sin(x * 1.37 + 3 * Math.sin(y * 0.49)) * Math.sin(y * 1.21 + 2 * Math.sin(x * 0.39)) + (Math.random() - 0.5) * 0.12), weave = pattern((x, y) => 0.80 + 0.14 * (((x >> 2) + (y >> 2)) % 2) + 0.05 * Math.sin(y * PI / 32) + (Math.random() - 0.5) * 0.1);
    const L = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, ...o }), S = (c, r, m) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, envMap: env });
    const dark = L('#5b5f63', { map: grain }), soft = L('#777b7e', { map: grain }), leather = L('#3f4245', { map: grain }), cloth = L('#8f8a82', { map: weave }), seatD = L('#5a5c5f', { map: weave }), beige = L('#d2ccbf'), black = L('#232528'), hole = new THREE.MeshBasicMaterial({ color: '#070808' });
    const silver = S('#a9afb3', 0.36, 0.75), chrome = S('#e3e6e8', 0.1, 1), piano = S('#0d0e10', 0.12, 0); this.std = [silver, chrome, piano];
    const scale = new Map([[dark, 0.10], [soft, 0.10], [leather, 0.08], [cloth, 0.09], [seatD, 0.09]]);
    const M = this.M = new Merger(), T = new THREE.Matrix4(), put = (B, m, q, pos, rot, scl) => B.add(m, scale.has(m) ? metric(q, scale.get(m)) : q, pos, rot, scl), add = (m, q, p, r, s) => put(M, m, q, p, r, s), both = (m, q, p, r) => { add(m, q, p, r); add(m, flip(q), p && [-p[0], p[1], p[2]], r && [r[0], -r[1], -r[2]]); };
    const mesh = (q, m, p, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(q, m); o.position.set(x, y, z); p.add(o); return o; };

    // ---------- shell: pillars, roof lining and real window openings ----------
    const P = paintCabin('#d2ccbf', hi ? 2048 : 1024, hi ? 1024 : 512, true), [shellT] = P.tex(), sh = this.shellMat = L('#ffffff', { map: shellT, alphaTest: 0.5, side: THREE.DoubleSide }); this.shell = new THREE.Group(); g.add(this.shell);
    const S0 = cabinShell(-0.045, 90), sn = S0.attributes.normal; for (let i = 0; i < sn.count * 3; i++) sn.array[i] *= -1; const S1 = flip(S0); for (const q of [S0, S1]) { const o = mesh(q, sh, this.shell); o.castShadow = true; }
    // rounded trim over the pillars gives them real thickness
    const post = (m, pts, a, b, n = 24) => { const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), q = (t, e) => Math.sign(t) * Math.abs(t) ** e; both(m, grid(14, n, (u, v) => { const p = c.getPoint(v), t = -u * 2 * PI; return [p.x + b * q(Math.cos(t), 0.7), p.y, p.z + a * q(Math.sin(t), 0.7)]; })); };
    const along = (u, off, t0, t1, n = 7) => Array.from({ length: n }, (_, i) => cabin(u, lerp(t0, t1, i / (n - 1)), 0, off)); post(beige, along(UA * 0.985, -0.052, 0.0, 0.965), 0.036, 0.020);
    const bp = (z, x0, x1, y0, y1) => [[x0, y0, z], [lerp(x0, x1, 0.45) + 0.012, lerp(y0, y1, 0.5), z], [x1, y1, z]]; post(beige, bp(0.40, 0.795, 0.640, 1.05, 1.60), 0.058, 0.022); post(beige, bp(1.26, 0.795, 0.635, 1.08, 1.60), 0.058, 0.022); post(dark, bp(0.42, 0.80, 0.797, 0.42, 1.06), 0.075, 0.03);
    both(black, tube([[0.755, 1.22, 0.38], [0.79, 0.98, 0.37], [0.76, 0.62, 0.40]], 0.006, 16, 6)); both(silver, rbox(0.02, 0.09, 0.05, 0.009), [0.690, 1.42, 0.40], [0, 0, 0.28]);
    // overhead: visors, light console, grab handles
    const ry = 1.605; for (const x of [-0.36, 0.36]) { add(beige, rbox(0.42, 0.022, 0.17, 0.011), [x, ry - 0.026, 0.045], [-0.17, 0, 0]); add(black, tube([[x - 0.2, ry - 0.036, -0.036], [x + 0.2, ry - 0.036, -0.036]], 0.005, 4, 6)); }
    add(beige, puff(0.20, 0.05, 0.20, 0.45), [0, ry + 0.02, 0.10]); for (const x of [-0.045, 0.045]) add(L('#e9e4d6', { emissive: '#5a5648' }), rbox(0.065, 0.012, 0.045, 0.006), [x, ry - 0.006, 0.10]); both(beige, tube([[0.60, 1.60, 0.62], [0.575, 1.565, 0.65], [0.572, 1.558, 0.74], [0.575, 1.565, 0.83], [0.60, 1.60, 0.86]], 0.011, 20, 8));

    // ---------- dashboard ----------
    add(dark, inward(grid(96, 40, dash))); add(leather, inward(grid(60, 6, (u, v) => { const p = dash(lerp(0.02, 0.98, u), lerp(0.615, 0.665, v)); p[2] += 0.004 * Math.sin(v * PI); return p; }))); 
    for (const [a, b] of [[0.62, 0.97], [0.025, 0.095]]) add(silver, inward(grid(40, 6, (u, v) => { const p = dash(lerp(a, b, u), lerp(0.672, 0.694, v)); p[2] += 0.007 * Math.sin(v * PI) ** 0.5; p[1] -= 0.004 * Math.sin(u * PI); return p; })));
    add(black, inward(grid(30, 3, (u, v) => { const x = (u - 0.5) * 1.2, p = dash(x / 1.6 + 0.5, lerp(0.08, 0.13, v)); p[1] += 0.003; return p; })));             // defroster slot
    { const gl = inward(grid(24, 10, (u, v) => { const p = dash(lerp(0.665, 0.925, u), lerp(0.755, 0.895, v)), e = Math.min(u, 1 - u) * 5, f = Math.min(v, 1 - v) * 3; p[2] += 0.012 * Math.min(1, e) ** 0.5 * Math.min(1, f) ** 0.5; return p; })); add(soft, gl); add(silver, rbox(0.07, 0.018, 0.016, 0.008), [0.47, 0.862, -0.462]); }   // glove box
    const vent = (x, y, z, w, h, ry = 0, tilt = -0.14) => { const o = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], R = [tilt, ry, 0]; add(silver, plate(o, 0.010, 0.004, h * 0.38), [x, y, z], R); const k = o.map(([a, b]) => [a * 0.88, b * 0.84]); const G = (m, q, dx, dy, dz) => { const v = new THREE.Vector3(dx, dy, dz).applyEuler(new THREE.Euler(...R)); add(m, q, [x + v.x, y + v.y, z + v.z], R); }; G(hole, plate(k, 0.002, 0, h * 0.32), 0, 0, 0.0145); for (let i = -2; i <= 2; i++) G(soft, rbox(w * 0.8, 0.0035, 0.012, 0.0017, 2), 0, i * h * 0.145, 0.016); G(silver, rbox(0.012, 0.018, 0.012, 0.005), 0, 0, 0.024); };
    vent(-0.675, 1.015, -0.430, 0.115, 0.080, 0.42); vent(0.675, 1.015, -0.430, 0.115, 0.080, -0.42); vent(-0.044, 1.022, -0.452, 0.115, 0.066); vent(0.104, 1.022, -0.452, 0.115, 0.066);
    // centre stack: one rounded panel with a silver frame, screen, buttons and three climate knobs
    const st = new THREE.Group(); const SB = new Merger(), sp = (m, q, x, y, z, r) => put(SB, m, q, [x, y, z], r); st.position.set(0.03, 0.845, -0.474); st.rotation.x = -0.17; g.add(st);
    const fr = [[-0.142, 0.125], [0.142, 0.125], [0.122, -0.155], [-0.122, -0.155]].reverse(); sp(silver, plate(fr, 0.022, 0.006, 0.034), 0, 0, 0); sp(piano, plate(fr.map(([x, y]) => [x * 0.93, (y + 0.015) * 0.935 - 0.015]), 0.008, 0.003, 0.030), 0, 0, 0.022);
    this.scv = cv(512, 256); this.stex = ctex(this.scv); const scr = mesh(new THREE.PlaneGeometry(0.200, 0.082), new THREE.MeshBasicMaterial({ map: this.stex }), st, 0, 0.066, 0.0345); this.screen = scr;
    const knob = (x, y, R, d = 0.02) => { const l = new THREE.LatheGeometry([[0, d], [R * 0.72, d], [R * 0.82, d * 0.9], [R * 0.88, d * 0.6], [R * 0.95, 0.002], [R, 0]].map(([a, b]) => new THREE.Vector2(a, b)), 28); l.rotateX(PI / 2); sp(leather, l, x, y, 0.033); sp(chrome, new THREE.TorusGeometry(R, 0.0022, 8, 32), x, y, 0.035); sp(silver, rbox(0.003, R * 0.42, 0.002, 0.001, 1), x, y + R * 0.45, 0.033 + d); };
    for (const x of [-0.105, 0.105]) knob(x, 0.005, 0.0165, 0.016); for (let i = 0; i < 6; i++) sp(soft, rbox(0.0235, 0.015, 0.008, 0.004), -0.0675 + i * 0.027, 0.012, 0.035); for (let i = 0; i < 5; i++) sp(soft, rbox(0.028, 0.013, 0.008, 0.004), -0.066 + i * 0.033, -0.012, 0.035);
    for (const x of [-0.079, 0, 0.079]) knob(x, -0.078, 0.029, 0.021); for (let i = 0; i < 4; i++) sp(soft, rbox(0.036, 0.014, 0.008, 0.005), -0.066 + i * 0.044, -0.132, 0.034); sp(L('#c4201a', { emissive: '#4a0b08' }), plate([[-0.011, -0.008], [0.011, -0.008], [0, 0.011]], 0.004, 0.001, 0.003), 0, 0.0085 + 0.018, 0.036); SB.build(st);

    // ---------- gauges ----------
    const arch = (m, r0, r1, z0, z1, k = 1) => inward2(grid(48, 5, (u, v) => { const a = PI * u, q = (c, e) => Math.sign(c) * Math.abs(c) ** e, R = lerp(r0, r1, v); return [-0.37 - 0.212 * R * q(Math.cos(a), 0.86), 1.062 + 0.166 * R * q(Math.sin(a), 0.80) * k, lerp(z0, z1, v) - 0.03 * Math.sin(a)]; }));
    add(leather, arch(0, 1.10, 1.03, -0.72, -0.435)); add(leather, arch(0, 1.03, 0.985, -0.435, -0.43)); add(black, arch(0, 0.985, 0.96, -0.43, -0.56)); add(black, inward(grid(20, 3, (u, v) => [-0.37 + (u - 0.5) * 0.42, 1.078 - 0.01 * v, lerp(-0.56, -0.42, v)])));
    const cl = this.cluster = new THREE.Group(); cl.position.set(-0.37, 1.146, -0.485); cl.rotation.x = -0.36; cl.scale.setScalar(0.94); g.add(cl);
    this.gcv = cv(1024, 512); this.gtex = ctex(this.gcv); this.dialMat = new THREE.MeshBasicMaterial({ map: this.gtex }); mesh(plate([[-0.185, -0.09], [0.185, -0.09], [0.185, 0.09], [-0.185, 0.09]], 0.001, 0, 0.075), new THREE.MeshBasicMaterial({ color: '#08090b' }), cl, 0, 0, -0.004); mesh(new THREE.PlaneGeometry(0.34, 0.17), this.dialMat, cl);
    const CB = new Merger(); for (const x of [-0.085, 0.085]) { const l = new THREE.LatheGeometry([[0.0785, 0], [0.080, 0.012], [0.083, 0.014], [0.086, 0.010], [0.087, 0]].map(([a, b]) => new THREE.Vector2(a, b)), 56); l.rotateX(PI / 2); CB.add(chrome, l, [x, 0, 0]); } CB.build(cl);
    const nm = this.needleMat = new THREE.MeshBasicMaterial({ color: '#ff4a2e' }), cap = L('#1d1f21'), needle = (x, y, len, w) => { const p = new THREE.Group(); p.position.set(x, y, 0.005); mesh(plate([[-w, -len * 0.18], [w, -len * 0.18], [w * 0.35, len], [-w * 0.35, len]], 0.001, 0, w * 0.5), nm, p); mesh(puff(w * 7, w * 7, 0.007, 1, null, 18, 8), cap, p, 0, 0, 0.001); cl.add(p); return p; };
    this.needles = [needle(-0.085, 0, 0.058, 0.0017), needle(0.085, 0, 0.058, 0.0017), needle(-0.085, -0.052, 0.015, 0.0009), needle(0.085, -0.052, 0.015, 0.0009)];
    this.lcv = cv(256, 512); this.ltex = ctex(this.lcv); this.lcdMat = new THREE.MeshBasicMaterial({ map: this.ltex }); mesh(new THREE.PlaneGeometry(0.050, 0.100), this.lcdMat, cl, 0, 0.010, 0.0145);

    // ---------- centre console ----------
    const con = (x, y, z, w, h, d, r, m = dark) => add(m, rbox(w, h, d, r, 3), [x, y, z]); con(0.03, 0.52, 0.16, 0.25, 0.36, 1.35, 0.05); add(dark, inward(grid(14, 14, (u, v) => { const x = (u - 0.5) * 0.24, k = v * v * (3 - 2 * v); return [0.03 + x * lerp(0.98, 1.0, v), lerp(0.752, 0.702, k) - 0.012 * (x / 0.12) ** 4, lerp(-0.50, -0.26, v)]; })));
    add(silver, plate([[-0.082, -0.17], [0.082, -0.17], [0.075, 0.15], [-0.075, 0.15]], 0.008, 0.005, 0.045), [0.03, 0.700, -0.12], [-PI / 2, 0, 0]); add(piano, plate([[-0.066, -0.075], [0.066, -0.075], [0.061, 0.135], [-0.061, 0.135]], 0.004, 0.003, 0.034), [0.03, 0.7085, -0.12], [-PI / 2, 0, 0]);
    for (const x of [-0.012, 0.072]) { add(chrome, new THREE.TorusGeometry(0.037, 0.0035, 8, 32), [x, 0.7135, 0.20 + (x > 0.03 ? 0.03 : -0.045)], [PI / 2, 0, 0]); add(hole, new THREE.CircleGeometry(0.036, 28), [x, 0.7125, 0.20 + (x > 0.03 ? 0.03 : -0.045)], [-PI / 2, 0, 0]); }
    add(leather, puff(0.23, 0.13, 0.36, 0.34), [0.03, 0.735, 0.66]);
    this.lever = new THREE.Group(); this.lever.position.set(0.03, 0.705, -0.165); g.add(this.lever); const LB = new Merger(); put(LB, leather, new THREE.LatheGeometry([[0.046, 0], [0.040, 0.018], [0.030, 0.030], [0.022, 0.050], [0.014, 0.062]].map(([a, b]) => new THREE.Vector2(a, b)), 24)); LB.add(chrome, new THREE.CylinderGeometry(0.0085, 0.0095, 0.08, 14), [0, 0.09, 0]); put(LB, leather, puff(0.050, 0.092, 0.060, 0.72, (p) => [p[0] * (1 - 0.25 * smooth(0.0, -0.05, p[1])), p[1], p[2] * (1 - 0.3 * smooth(0.0, -0.05, p[1])) - 0.10 * Math.max(0, p[1])]), [0, 0.158, 0]); LB.add(silver, puff(0.030, 0.012, 0.036, 0.8), [0, 0.202, -0.004]); LB.add(chrome, new THREE.TorusGeometry(0.0145, 0.003, 8, 24), [0, 0.116, 0], [PI / 2, 0, 0]); LB.build(this.lever);
    this.hbrake = new THREE.Group(); this.hbrake.position.set(0.105, 0.70, 0.46); g.add(this.hbrake); const HB = new Merger(); put(HB, leather, puff(0.034, 0.038, 0.17, 0.6), [0, 0.030, -0.20]); HB.add(silver, rbox(0.02, 0.022, 0.16, 0.009), [0, 0.018, -0.07]); HB.add(chrome, new THREE.CylinderGeometry(0.007, 0.007, 0.02, 12), [0, 0.032, -0.29], [PI / 2, 0, 0]); HB.build(this.hbrake);

    // ---------- doors ----------
    const arm = (z) => Math.max(smooth(-0.42, -0.24, z) * (1 - smooth(0.26, 0.36, z)), smooth(0.72, 0.84, z) * (1 - smooth(1.24, 1.36, z))), dy = [1.075, 1.070, 1.05, 1.0, 0.93, 0.87, 0.835, 0.815, 0.79, 0.74, 0.62, 0.45, 0.36], dx = [0.835, 0.812, 0.795, 0.785, 0.783, 0.780, 0.775, 0.770, 0.768, 0.768, 0.770, 0.775, 0.79], ax = [0, 0, 0, 0, 0.002, 0.012, 0.045, 0.070, 0.074, 0.055, 0.012, 0, 0];
    const door = (u, v) => { const z = lerp(-0.78, 1.95, u), k = v * 12, i = Math.min(11, k | 0), t = k - i, q = t * t * (3 - 2 * t), f = (a) => lerp(a[i], a[i + 1], q); let x = f(dx) - f(ax) * arm(z) - 0.05 * smooth(-0.45, -0.8, z) + 0.012 * smooth(1.3, 1.9, z); return [x, f(dy) + 0.03 * smooth(0.2, 2.0, z) * (1 - v) + 0.018 * smooth(-0.2, -0.7, z) * (1 - v), z]; };
    const dg = grid(64, 36, door); both(dark, inward3(dg)); for (const [a, b] of [[-0.50, 0.33], [0.62, 1.30]]) both(cloth, inward3(grid(40, 12, (u, v) => { const U = (lerp(a, b, u) + 0.78) / 2.73, p = door(U, lerp(0.30, 0.45, v)); p[0] -= 0.007 * Math.min(1, Math.min(u, 1 - u) * 12) ** 0.5 * Math.min(1, Math.min(v, 1 - v) * 5) ** 0.5; return p; })));
    for (const z of [-0.33, 0.72]) both(chrome, tube([[0.778, 0.955, z - 0.055], [0.762, 0.953, z - 0.03], [0.758, 0.950, z + 0.02], [0.778, 0.948, z + 0.055]], 0.0075, 16, 8)); for (const z of [-0.62, 0.62]) { both(black, puff(0.022, 0.17, 0.17, 0.9), [0.768, 0.56, z + 0.12]); both(silver, new THREE.TorusGeometry(0.084, 0.004, 8, 32), [0.759, 0.56, z + 0.12], [0, PI / 2, 0]); }
    add(piano, rbox(0.055, 0.012, 0.17, 0.006), [-0.728, 0.838, -0.10], [0, 0, 0.10]); for (let i = 0; i < 4; i++) add(soft, rbox(0.018, 0.010, 0.026, 0.005), [-0.728 + (i % 2 ? 0.012 : -0.012), 0.846, -0.13 + (i >> 1) * 0.045]);
    add(L('#4a4c4f'), rbox(1.6, 0.05, 3.2, 0.02), [0, 0.36, 0.6]); add(dark, puff(1.55, 0.5, 0.3, 0.3), [0, 0.8, 2.22]);
    // pedals
    for (const [x, w, h] of [[-0.50, 0.06, 0.05], [-0.36, 0.085, 0.052], [-0.22, 0.05, 0.13]]) { add(black, rbox(w, h, 0.016, 0.007), [x, 0.52, -0.66], [-0.6, 0, 0]); add(black, tube([[x, 0.53, -0.67], [x, 0.66, -0.76]], 0.008, 6, 6)); }

    // ---------- seats ----------
    const seat = (x, z, w = 0.52) => { const h = w / 2, K = (p) => Math.min(1, Math.abs(p) / h);
      add(seatD, puff(w, 0.17, 0.52, 0.42, (p) => [p[0], p[1] + (p[1] > 0 ? 0.042 * K(p[0]) ** 3 - 0.012 : 0) + (p[2] < -0.2 ? -0.02 * (-p[2] - 0.2) / 0.06 : 0), p[2]]), [x, 0.60, z - 0.06], [0.12, 0, 0]); add(cloth, puff(w * 0.62, 0.16, 0.47, 0.42), [x, 0.608, z - 0.065], [0.12, 0, 0]);
      const back = (W, D, e) => puff(W, 0.68, D, e, (p) => { const t = (p[1] + 0.34) / 0.68; return [p[0] * (1 - 0.16 * smooth(0.55, 1, t)), p[1], p[2] + (p[2] < 0 ? -0.05 * K(p[0]) ** 3 * (1 - 0.5 * t) + 0.016 : 0) - 0.03 * Math.sin(PI * t * 0.9)]; }); add(seatD, back(w, 0.15, 0.42), [x, 0.99, z + 0.27], [0.22, 0, 0]); add(cloth, back(w * 0.60, 0.158, 0.42), [x, 0.985, z + 0.2665], [0.22, 0, 0]);
      add(seatD, puff(0.27, 0.19, 0.115, 0.55, (p) => [p[0], p[1], p[2] + 0.03 * (p[0] / 0.13) ** 2 * -1]), [x, 1.445, z + 0.365], [0.16, 0, 0]); for (const s of [-1, 1]) add(chrome, tube([[x + s * 0.06, 1.28, z + 0.335], [x + s * 0.06, 1.38, z + 0.352]], 0.0055, 4, 8)); };
    seat(0.38, 0.58); seat(-0.38, 0.66); setDetail(hi ? 0.5 : 0.4); seat(-0.46, 1.50, 0.46); seat(0.46, 1.50, 0.46); seat(0, 1.52, 0.42); setDetail(hi ? 0.8 : 0.58);

    // ---------- steering wheel ----------
    const col = this.column = new THREE.Group(); col.position.set(-0.37, 1.135, -0.235); col.rotation.x = -0.42; g.add(col); const sw = this.sw = new THREE.Group(); col.add(sw); this.rimR = 0.187; const W = new Merger(), w = (m, q, p, r, s) => put(W, m, q, p, r, s);
    w(leather, grid(96, 14, (u, v) => { const a = u * 2 * PI, b = v * 2 * PI, deg = a * 180 / PI, gr = [38, 142].reduce((t, c) => t + Math.exp(-(((deg - c) / 11) ** 2)), 0), t = 0.0148 + 0.0032 * gr, R = this.rimR - 0.0035 * gr, r = R + t * Math.cos(b); return [r * Math.cos(a), r * Math.sin(a), t * 1.12 * Math.sin(b)]; }));
    const face = (pts, r) => plate(pts, 0.010, 0.006, r); // hub, spokes and their silver inserts
    w(leather, puff(0.152, 0.118, 0.052, 0.62, (p) => [p[0] * (1 - 0.18 * smooth(0.01, -0.06, p[1])), p[1] - 0.004, p[2]]), [0, -0.002, -0.020]); w(dark, puff(0.126, 0.094, 0.058, 0.66, (p) => [p[0] * (1 - 0.18 * smooth(0.01, -0.05, p[1])), p[1] - 0.003, p[2]]), [0, 0, -0.018]);
    for (const s of [-1, 1]) { const f = (l) => (s > 0 ? l : l.map(([x, y]) => [-x, y]).reverse()); w(leather, face(f([[0.055, -0.034], [0.178, -0.016], [0.180, 0.030], [0.055, 0.032]]), 0.016), [0, 0, -0.026]); w(silver, plate(f([[0.080, -0.024], [0.158, -0.010], [0.160, 0.022], [0.080, 0.024]]), 0.004, 0.003, 0.012), [0, 0, -0.010]); w(piano, plate(f([[0.090, -0.014], [0.146, -0.004], [0.146, 0.015], [0.090, 0.016]]), 0.003, 0.002, 0.009), [0, 0, -0.0045]); for (let i = 0; i < 3; i++) w(soft, rbox(0.0135, 0.0155, 0.006, 0.003, 2), [s * (0.100 + i * 0.018), 0.003 + i * 0.0015, 0.0015]); w(silver, plate(f([[0.018, -0.052], [0.046, -0.046], [0.066, -0.176], [0.040, -0.183]]), 0.008, 0.005, 0.012), [0, 0, -0.024]); }
    const bow = plate([[-0.075, -0.012], [-0.028, -0.012], [-0.022, -0.024], [0.040, -0.024], [0.034, -0.012], [0.075, -0.012], [0.063, 0.012], [0.028, 0.012], [0.022, 0.024], [-0.040, 0.024], [-0.034, 0.012], [-0.063, 0.012]], 0.004, 0.003); w(chrome, bow, [0, 0.004, 0.0072], null, [0.33, 0.35, 0.5]); w(this.body.gold, bow, [0, 0.004, 0.0085], null, [0.29, 0.29, 0.5]); for (const m of W.build(sw)) m.castShadow = true;
    add(leather, puff(0.13, 0.12, 0.24, 0.5), [-0.37, 1.045, -0.385], [-0.3, 0, 0]);
    // stalks: the left one is the turn signal and really moves
    const stalk = (s) => { const q = new THREE.Group(); q.position.set(-0.37 + s * 0.045, 1.088, -0.315); g.add(q); const B = new Merger(); put(B, leather, tube([[0, 0, 0], [s * 0.05, 0.004, 0.004], [s * 0.10, 0.008, 0.010]], 0.0065, 10, 8)); put(B, leather, puff(0.066, 0.019, 0.016, 0.6), [s * 0.128, 0.010, 0.013]); B.add(silver, new THREE.CylinderGeometry(0.0088, 0.0088, 0.004, 14), [s * 0.103, 0.009, 0.0105], [0, 0, PI / 2]); B.build(q); return q; }; this.stalk = stalk(-1); this.wstalk = stalk(1);

    // ---------- mirrors with rounded glass ----------
    const rtg = (a, b) => { const t = new THREE.WebGLRenderTarget(a, b, { depthBuffer: true, samples: 4, colorSpace: THREE.SRGBColorSpace }); t.texture.wrapS = THREE.RepeatWrapping; t.texture.repeat.x = -1; t.texture.offset.x = 1; return t; };
    const cam = (fov, asp, x, y, z, yaw, pitch) => { const c = new THREE.PerspectiveCamera(fov, asp, 0.12, 1900); c.position.set(x, y - SPEC.cgH, z); c.rotation.set(pitch, PI + yaw, 0, 'YXZ'); this.root.add(c); return c; };
    this.mirrors = [{ t: rtg(640, 176), c: cam(9.6, 3.6, 0, 1.45, 2.6, 0, -0.022), w: 0.252, dist: 0.52, min: 640 }, { t: rtg(384, 256), c: cam(20, 1.5, -1.03, 1.15, -0.45, -0.13, -0.05), w: 0.205, dist: 1.08, min: 384, body: 1 }, { t: rtg(384, 256), c: cam(23, 1.5, 1.03, 1.15, -0.45, 0.15, -0.05), w: 0.205, dist: 1.5, min: 384, body: 1 }];
    const glass = (i, W, H, r, x, y, z, ry, rx = -0.05) => { const p = new THREE.Group(); p.position.set(x, y, z); p.rotation.set(rx, ry, 0, 'YXZ'); g.add(p); const s = new THREE.Shape(), a = W / 2, b = H / 2; s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.quadraticCurveTo(a, -b, a, -b + r); s.lineTo(a, b - r); s.quadraticCurveTo(a, b, a - r, b); s.lineTo(-a + r, b); s.quadraticCurveTo(-a, b, -a, b - r); s.lineTo(-a, -b + r); s.quadraticCurveTo(-a, -b, -a + r, -b); const q = new THREE.ShapeGeometry(s, 8), P = q.attributes.position, U = q.attributes.uv; for (let k = 0; k < P.count; k++) U.setXY(k, P.getX(k) / W + 0.5, P.getY(k) / H + 0.5); mesh(q, new THREE.MeshBasicMaterial({ map: this.mirrors[i].t.texture }), p, 0, 0, 0.004); this.mirrors[i].g = p; return p; };
    const im = this.im = glass(0, 0.252, 0.070, 0.026, -0.09, 1.545, -0.12, -0.36, 0.06); const IB = new Merger(); put(IB, leather, puff(0.276, 0.090, 0.046, 0.40), [0, 0, -0.0205]); IB.add(black, tube([[0, 0.02, -0.03], [0, 0.045, -0.04], [0, 0.07, -0.03]], 0.008, 10, 8)); IB.build(im);
    // the door mirrors sit inside the outside mirror housings of the body
    for (const p of [glass(1, 0.205, 0.140, 0.042, -1.005, 1.155, -0.482, 0.24), glass(2, 0.205, 0.140, 0.042, 1.005, 1.155, -0.482, -0.42)]) mesh(puff(0.226, 0.161, 0.050, 0.42), black, p, 0, 0, -0.0225);
    both(black, puff(0.03, 0.10, 0.17, 0.5), [0.795, 1.115, -0.60], [0, 0.1, 0]);

    // ---------- windshield: tint band, raindrops, wipers ----------
    this.rcv = cv(hi ? 1024 : 512, hi ? 512 : 256); this.rtex = ctex(this.rcv); this.rtex.generateMipmaps = false; this.rtex.minFilter = THREE.LinearFilter; this.wetMat = new THREE.MeshBasicMaterial({ map: this.rtex, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const slope = 1.10, gl = grid(40, 14, (u, v) => { const s = u * 2 - 1, p = cabin(Math.abs(s) * UA * 0.93, v, 0, -0.012); return [Math.sign(s || 1) * p[0], p[1], p[2]]; }, (u, v) => [0, 0]); { const P = gl.attributes.position, U = gl.attributes.uv; for (let i = 0; i < P.count; i++) U.setXY(i, P.getX(i) / 1.8 + 0.5, (P.getY(i) - 1.04) / 0.565); } this.glass = mesh(gl, this.wetMat, g); this.glass.renderOrder = 9;
    const n = new THREE.Vector3(0, 0.96, -0.56).normalize(); this.wipers = [[-0.62, 0.60], [0.10, 0.53]].map(([x, len]) => { const q = new THREE.Group(); q.position.set(x, 1.082 - 0.02 * Math.abs(x), -1.045 + 0.14 * x * x); q.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n); const r = new THREE.Group(); q.add(r); const B = new Merger(); put(B, black, tube([[0, 0.012, 0], [len * 0.35, 0.030, 0], [len * 0.62, 0.022, 0]], 0.007, 12, 6)); put(B, black, rbox(len * 0.86, 0.014, 0.012, 0.005), [len * 0.60, 0.012, 0]); put(B, black, puff(0.05, 0.03, 0.05, 0.7), [0, 0.01, 0]); B.build(r); g.add(q); r.len = len; r.px = x; return r; });

    const built = M.build(g); for (const m of built) if (m.material === dark || (hi && m.material === seatD)) m.castShadow = true; for (const m of [dark, soft, leather, cloth, seatD, beige, silver, piano, black, sh]) m.shadowSide = THREE.DoubleSide; g.traverse((o) => { if (o.isMesh && !o.material.isMeshBasicMaterial) o.receiveShadow = true; }); for (const o of this.shell.children) o.receiveShadow = false; for (const o of built) if (o.material === beige) o.receiveShadow = false; this.M = null;
    // light: sky from every side, and the sun, which really comes in through the windows
    this.hemi = new THREE.HemisphereLight('#dfeaf4', '#6d675c', 1.9); this.sun = new THREE.DirectionalLight('#fff1d8', 2.6); this.sun.castShadow = true; const sc = this.sun.shadow; sc.mapSize.set(hi ? 1024 : 512, hi ? 1024 : 512); Object.assign(sc.camera, { left: -1.95, right: 1.95, top: 1.95, bottom: -1.95, near: 1, far: 14 }); sc.bias = -0.006; sc.normalBias = 0.022; sc.autoUpdate = false; sc.radius = 3; scene.add(this.hemi, this.sun, this.sun.target); for (const l of [this.hemi, this.sun]) l.layers.enable(3);
    this.rel = new THREE.Matrix4(); this.at = new THREE.Matrix4(); this.inv = new THREE.Matrix4(); this.sunDir = new THREE.Vector3(-250, 270, 70).normalize(); this.shade = 1; this.drops = []; this.lcd = ''; this.scrKey = ''; this.wipe = 0; this.outside = false; this.view(false); this.paintGlass(0, 0, true); setDetail(1);
  }
  // The shadow picture is redrawn every few frames. In between it has to travel with the car, or it jumps back and forth on the dashboard
  glueShadow() {
    const s = this.sun.shadow, R = this.root; R.updateMatrixWorld(true); this.sun.updateMatrixWorld(); this.sun.target.updateMatrixWorld(); s.camera.up.set(0, 1, 0).applyQuaternion(R.quaternion);
    if (this.stale) { this.rel.multiplyMatrices(s.matrix, this.at); this.stale = false; }
    if (this.fr % (this.hi ? 2 : 3) === 1) { s.needsUpdate = true; this.at.copy(R.matrixWorld); this.stale = true; } else s.matrix.multiplyMatrices(this.rel, this.inv.copy(R.matrixWorld).invert());
  }
  // mirrors get as many pixels as they cover on the screen, whatever the quality of the rest
  sizeMirrors(px, fov) {
    const f = px / 2 / Math.tan(fov * PI / 360); this.mirrors.forEach((m) => { const w = clamp(Math.ceil(m.w / m.dist * f * 1.35 / 16) * 16, m.min, this.hi ? 1024 : 768), h = Math.round(w / m.c.aspect); if (m.t.width !== w || m.t.height !== h) m.t.setSize(w, h); });
  }
  // how big the steering wheel is, and where the inside mirror hangs, for this shape of screen
  fit(k, port, wide) { this.column.scale.setScalar(k); this.column.position.y = 1.135 - (k - 1) * 0.07; this.im.position.x = port ? -0.17 : wide ? -0.09 : -0.125; }
  setPaint(c) { this.body.setPaint(c); }
  setEnv(t) { this.g.traverse((o) => { if (o.material?.isMeshStandardMaterial) o.material.envMap = t; }); this.body.g.traverse((o) => { if (o.material?.isMeshStandardMaterial) o.material.envMap = t; }); }
  view(out) { this.outside = out; this.g.visible = !out; this.body.under.visible = out; }

  drawDials(region) {
    const R = this.R = REGIONS[region], c = this.gcv.getContext('2d'); this.region = region; c.fillStyle = '#08090b'; c.fillRect(0, 0, 1024, 512);
    const dial = (cx, max, step, minor, red, label, fmt, lo, hi) => {
      const A = (v) => (225 - 270 * v / max) * PI / 180, P = (v, r) => [cx + r * Math.cos(A(v)), 256 - r * Math.sin(A(v))], bg = c.createRadialGradient(cx, 256, 20, cx, 256, 240); bg.addColorStop(0, '#1b2126'); bg.addColorStop(0.62, '#12161a'); bg.addColorStop(0.64, '#0c0f12'); bg.addColorStop(1, '#0a0c0e'); c.fillStyle = bg; c.beginPath(); c.arc(cx, 256, 238, 0, 7); c.fill();
      c.beginPath(); c.arc(cx, 256, 118, 0, 7); c.lineWidth = 3; c.strokeStyle = 'rgba(120,200,240,.35)'; c.stroke(); if (red) { c.beginPath(); c.arc(cx, 256, 220, -A(red), -A(max)); c.lineWidth = 14; c.strokeStyle = '#d12a20'; c.stroke(); } c.lineCap = 'round';
      for (let v = 0; v <= max + 1e-6; v += minor) { const M = Math.abs(v / step - Math.round(v / step)) < 1e-6; c.beginPath(); c.moveTo(...P(v, 226)); c.lineTo(...P(v, M ? 194 : 210)); c.lineWidth = M ? 7 : 3.5; c.strokeStyle = M ? '#f3f8fb' : '#a9c3d0'; c.stroke(); if (M) { c.fillStyle = '#f3f8fb'; c.font = `700 ${max > 100 ? 31 : 50}px ${F}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(fmt(v), ...P(v, 156)); } }
      c.font = `600 26px ${F}`; c.fillStyle = '#9fd6f2'; c.fillText(label, cx, 326);
      const X = cx, Y = 412; c.lineWidth = 5; c.strokeStyle = '#dfe9ee'; c.beginPath(); c.arc(X, Y, 52, PI * 1.2, PI * 1.8); c.stroke(); c.strokeStyle = '#d12a20'; c.beginPath(); if (red) c.arc(X, Y, 52, PI * 1.72, PI * 1.8); else c.arc(X, Y, 52, PI * 1.2, PI * 1.28); c.stroke(); c.font = `700 24px ${F}`; c.fillStyle = '#cfe3ec'; c.fillText(lo, X - 56, Y - 2); c.fillText(hi, X + 56, Y - 2);
    };
    dial(256, 7, 1, 0.5, 6.5, 'x1000 rpm', (v) => v | 0, 'C', 'H'); dial(768, R.max, R.major, R.major / 2, 0, R.unit, (v) => v | 0, 'E', 'F'); this.gtex.needsUpdate = true; this.lcd = this.scrKey = '';
  }
  drawLcd(s) {
    const k = JSON.stringify(s); if (k === this.lcd) return; this.lcd = k; const c = this.lcv.getContext('2d'); c.fillStyle = '#08090b'; c.fillRect(0, 0, 256, 512); c.fillStyle = s.on ? '#0f2430' : '#0c1013'; c.beginPath(); c.roundRect(14, 168, 228, 224, 26); c.fill(); c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = s.on ? '#eaf4fa' : '#39434a'; c.font = `800 120px ${F}`; c.fillText(s.gear, 128, 242); c.font = `600 32px ${F}`; c.fillText(s.odo, 128, 318); c.font = `500 28px ${F}`; c.fillStyle = s.on ? '#9fd6f2' : '#2c363c'; c.fillText(s.use, 128, 360);
    const tri = (x, d, on) => { c.fillStyle = on ? '#25e07a' : '#141c18'; c.beginPath(); c.moveTo(x + d * 42, 58); c.lineTo(x, 22); c.lineTo(x, 94); c.fill(); }; tri(84, -1, s.l); tri(172, 1, s.r);
    const tag = (t, y, on, col, x = 128, f = 30) => { c.fillStyle = on ? col : '#16191c'; c.font = `800 ${f}px ${F}`; c.fillText(t, x, y); }; tag('BRAKE', 124, s.hb, '#ff4133', 70, 28); tag('ENG', 124, s.eng, '#ffb21a', 186, 28); tag('LIGHTS', 424, s.lights, '#37d67e', 128, 28); tag('ABS', 466, s.abs, '#ffb21a', 60, 28); tag(s.cruise || 'ESC', 466, s.cruise || s.esc, s.cruise ? '#25e07a' : '#ffb21a', 170, 28); this.ltex.needsUpdate = true;
  }
  drawScreen(on, clock, temp) {
    const k = [on, clock, temp].join(); if (k === this.scrKey) return; this.scrKey = k; const c = this.scv.getContext('2d'); c.fillStyle = '#05070a'; c.fillRect(0, 0, 512, 256); if (on) { const g = c.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#0d3550'); g.addColorStop(1, '#071a28'); c.fillStyle = g; c.beginPath(); c.roundRect(8, 8, 496, 240, 34); c.fill(); c.fillStyle = '#d9f1ff'; c.textBaseline = 'middle'; c.textAlign = 'left'; c.font = `700 84px ${F}`; c.fillText(clock, 36, 82); c.textAlign = 'right'; c.font = `600 46px ${F}`; c.fillText(temp, 476, 80); c.textAlign = 'left'; c.fillStyle = '#7fc6ea'; c.font = `600 40px ${F}`; c.fillText('FM 97.9', 38, 178); c.textAlign = 'right'; c.fillText('AUTO  A/C', 476, 178); c.strokeStyle = 'rgba(127,198,234,.4)'; c.lineWidth = 3; c.beginPath(); c.moveTo(36, 132); c.lineTo(476, 132); c.stroke(); } this.stex.needsUpdate = true;
  }
  // drops collect on the glass, run with the wind, and the wipers clear their arcs
  paintGlass(rain, dt, first) {
    const c = this.rcv.getContext('2d'), W = this.rcv.width, H = this.rcv.height, D = this.drops, px = (x) => (x / 1.8 + 0.5) * W, py = (s) => (1 - s) * H;
    if (first || !rain) { if (!first && this.dry) return; D.length = 0; this.dry = true; c.clearRect(0, 0, W, H); const g = c.createLinearGradient(0, 0, 0, H * 0.24); g.addColorStop(0, 'rgba(28,58,66,.42)'); g.addColorStop(1, 'rgba(28,58,66,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H * 0.24); this.rtex.needsUpdate = true; return; }
    this.dry = false; const v = this.v || 0, cap = this.hi ? 420 : 240; for (let i = 0; i < 3 && D.length < cap; i++) if (Math.random() < dt * 130) D.push({ x: (Math.random() - 0.5) * 1.75, s: Math.random(), r: 0.003 + Math.random() ** 2 * 0.007, w: Math.random() });
    const A = this.wipeA ?? 0, dA = A - (this.lastA ?? 0); this.lastA = A;
    if (Math.abs(dA) > 1e-4) for (let i = D.length - 1; i >= 0; i--) for (const q of this.wipers) { const d = D[i], X = d.x - q.px, Y = d.s * 1.10, R = Math.hypot(X, Y), a = Math.atan2(Y, X); if (R < q.len * 1.04 && R > q.len * 0.16 && a > Math.min(A, A - dA) - 0.03 && a < Math.max(A, A - dA) + 0.03) { D[i] = D[D.length - 1]; D.pop(); break; } }
    c.clearRect(0, 0, W, H); for (let i = D.length - 1; i >= 0; i--) { const d = D[i]; d.r += dt * 0.0009; const run = d.r > 0.0078 ? (d.r - 0.0078) * 60 : 0, sp = v > 14 ? (v - 14) * 0.012 * (0.4 + d.w) : -run; d.s += sp * dt; d.x += d.x * Math.max(0, v - 14) * 0.006 * dt; if (d.s > 1 || d.s < 0) { D[i] = D[D.length - 1]; D.pop(); continue; } const x = px(d.x), y = py(d.s), r = d.r / 1.8 * W, l = 1 + Math.min(3, Math.abs(sp) * 9); c.fillStyle = 'rgba(16,22,28,.26)'; c.beginPath(); c.ellipse(x, y, r, r * l, 0, 0, 7); c.fill(); c.fillStyle = 'rgba(235,243,250,.52)'; c.beginPath(); c.ellipse(x - r * 0.1, y + r * 0.42 * l, r * 0.62, r * 0.36, 0, 0, 7); c.fill(); } this.rtex.needsUpdate = true;
  }
  update(car, st, dt) {
    const p = car.p, q = car.q; this.root.position.set(p[0], p[1], p[2]); this.root.quaternion.set(...q); const d = this.sunDir; const T = this.sun.target.position.set(0, 0.35, 0.45).applyQuaternion(this.root.quaternion).add(this.root.position); this.sun.position.copy(T).addScaledVector(d, 7); this.fr = (this.fr || 0) + 1; this.v = Math.abs(car.speed);
    this.body.update(car, { brake: car.w[2].brkIn || st.brake, lights: st.lights, rev: car.running && (car.sel === 'R'), left: st.l, right: st.r }); this.glueShadow(); if (this.outside) return;
    this.sw.rotation.z = -car.steer * PI / 180; const e = car.running || car.crank > 0, k = Math.min(1, dt * 12), go = (o, a, v) => { o.rotation[a] += (v - o.rotation[a]) * k; };
    this.n0 = (this.n0 || 0) + (Math.min(7, car.rpm / 1000) - (this.n0 || 0)) * Math.min(1, dt * 14); const v = Math.abs((car.w[0].om + car.w[1].om) / 2 * SPEC.Re) * this.R.k; this.n1 = (this.n1 || 0) + (Math.min(this.R.max, v) - (this.n1 || 0)) * Math.min(1, dt * 10); const slow = Math.min(1, dt * 2); this.n2 = (this.n2 || 0) + ((e ? clamp((car.coolant - 20) / 140, 0, 1) : 0) - (this.n2 || 0)) * slow; this.n3 = (this.n3 || 0) + ((e ? clamp(0.78 - car.fuel / 65, 0, 1) : 0) - (this.n3 || 0)) * slow;
    const A = (f) => (135 - 270 * f) * PI / 180, B = (f) => (54 - 108 * f) * PI / 180; this.needles[0].rotation.z = A(this.n0 / 7); this.needles[1].rotation.z = A(this.n1 / this.R.max); this.needles[2].rotation.z = B(this.n2); this.needles[3].rotation.z = B(this.n3);
    const i = 'PRND'.indexOf(car.sel); let rx = 0, rz = 0; if (car.trans === 'auto') rx = -(0.30 - i * 0.2); else if (car.gear) { const c = car.gear < 0 ? -1 : (car.gear - 1) >> 1; rz = 0.2 - (c + 1) * 0.13; rx = car.gear < 0 || car.gear % 2 ? -0.25 : 0.25; }
    go(this.lever, 'x', rx); go(this.lever, 'z', rz); go(this.hbrake, 'x', st.hand ? 0.42 : 0.04); go(this.stalk, 'z', -st.sig * 0.13); go(this.wstalk, 'z', st.rain ? 0.12 : 0);
    const lp = car.odo > 300 ? car.fuel / car.odo * 1e5 : 0; this.drawLcd({ gear: car.sel, on: e, odo: `${(car.odo * this.R.k / 3600).toFixed(1)} ${this.R.unit === 'mph' ? 'mi' : 'km'}`, use: !lp ? '--' : this.R.unit === 'mph' ? `${(235.2 / lp).toFixed(0)} mpg` : `${(100 / lp).toFixed(1)} km/L`, l: st.l, r: st.r, hb: st.hand, eng: !car.running, lights: st.lights, abs: car.absOn > 0.05, esc: car.escOn > 0.05 || !car.esc, cruise: st.cruise ? 'CRUISE' : '' }); this.drawScreen(e, st.clock, this.R.unit === 'mph' ? `${Math.round(st.temp * 1.8 + 32)}°F` : `${st.temp}°C`);
    // wipers: one sweep and back in 1.4 s, always finishing in the parked position
    if (st.rain && e || this.wipe > 0) { this.wipe += dt / 1.4; if (this.wipe >= 1) this.wipe = st.rain && e ? this.wipe - 1 : 0; } this.wipeA = 0.06 + 1.62 * (0.5 - 0.5 * Math.cos(this.wipe * 2 * PI)); for (const w of this.wipers) w.rotation.y = this.wipeA; if (this.fr % 2 || !st.rain) this.paintGlass(st.rain && 1, dt * 2);
  }
}
function turn(g) { const x = g.index.array; for (let i = 0; i < x.length; i += 3) { const t = x[i]; x[i] = x[i + 1]; x[i + 1] = t; } g.computeVertexNormals(); return g; }
// make a surface face the driver, whatever way it was generated
function toward(g, x, y, z) { const p = g.attributes.position, n = g.attributes.normal; let s = 0; for (let i = 0; i < p.count; i++) s += n.getX(i) * (x - p.getX(i)) + n.getY(i) * (y - p.getY(i)) + n.getZ(i) * (z - p.getZ(i)); return s < 0 ? turn(g) : g; }
function inward(g) { return toward(g, 0, 2.2, 0.6); }
function inward2(g) { return toward(g, -0.37, 1.49, 0.3); }
function inward3(g) { return toward(g, 0, 0.9, 0.5); }
