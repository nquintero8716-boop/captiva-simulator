// The outside of a 2011 Chevrolet Captiva, built from curves: a lofted lower body, a lofted cabin and a crowned hood and roof.
// Our own model, shaped from the car's published size and photographs. x = right, y = up from the road, -z = forward (metres).
import * as THREE from 'three';
import { clamp, lerp, smooth } from './map.js';

// ---------- small geometry toolkit (rounded shapes, lofts) shared with the interior ----------
export const spline = (pts) => (v) => {                     // smooth curve through [key, value] points
  let i = 0; while (i < pts.length - 2 && v > pts[i + 1][0]) i++;
  const [x1, y1] = pts[i], [x2, y2] = pts[i + 1], a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 2)], h = x2 - x1, t = clamp((v - x1) / h, 0, 1);
  const m1 = i ? (y2 - a[1]) / (x2 - a[0]) * h : y2 - y1, m2 = i < pts.length - 2 ? (b[1] - y1) / (b[0] - x1) * h : y2 - y1, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y1 + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * y2 + (t3 - t2) * m2;
};
let detail = 1; export const setDetail = (k) => { detail = k; }; const cut = (n) => (n > 9 ? Math.max(8, Math.round(n * detail)) : n);   // fewer triangles on phones
export function grid(nu, nv, f, uvf) { nu = cut(nu); nv = cut(nv);                      // surface from a function of (u, v)
  const p = [], uv = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv; p.push(...f(u, v)); uv.push(...(uvf ? uvf(u, v) : [u, v])); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, b, d, a, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
export function rbox(w, h, d, r = 0.02, n = 2) {            // box with truly rounded edges
  r = Math.min(r, w / 2, h / 2, d / 2); const g = new THREE.BoxGeometry(1, 1, 1, 2 * n + 1, 2 * n + 1, 2 * n + 1), p = g.attributes.position, q = g.attributes.normal, s = [w / 2 - r, h / 2 - r, d / 2 - r], v = new THREE.Vector3(), N = 2 * n + 1;
  const ax = (t, inner) => { const k = Math.round((t + 0.5) * N); if (k <= n) return [-inner, Math.tan((k / n - 1) * Math.PI / 4)]; return [inner, Math.tan(((k - n - 1) / n) * Math.PI / 4)]; };
  for (let i = 0; i < p.count; i++) { const a = [p.getX(i), p.getY(i), p.getZ(i)].map((t, k) => ax(t, s[k])); v.set(...a.map((t, k) => (Math.abs([p.getX(i), p.getY(i), p.getZ(i)][k]) === 0.5 ? Math.sign([p.getX(i), p.getY(i), p.getZ(i)][k]) : t[1]))).normalize(); p.setXYZ(i, a[0][0] + v.x * r, a[1][0] + v.y * r, a[2][0] + v.z * r); q.setXYZ(i, v.x, v.y, v.z); }
  return g;
}
export function plate(pts, depth, bevel = 0.004, round = 0) {   // flat outline with rounded corners, given thickness and a soft edge
  const s = new THREE.Shape(), n = pts.length;
  if (!round) pts.forEach((p, i) => (i ? s.lineTo(...p) : s.moveTo(...p)));
  else pts.forEach((p, i) => { const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], k = (q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]), t = Math.min(0.5, (p[2] ?? round) / l); return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; }, A = k(a), B = k(b); i ? s.lineTo(...A) : s.moveTo(...A); s.quadraticCurveTo(p[0], p[1], ...B); });
  s.closePath(); return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 8 });
}
export const tube = (pts, r, n = 40, m = 10, closed = false) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed, 'centripetal'), cut(n), r, m, closed);
export function puff(w, h, d, e = 0.5, fn, nu = 28, nv = 16) {      // soft cushion shape: a sphere pushed towards a box, then sculpted by fn
  const q = (c, k) => Math.sign(c) * Math.abs(c) ** k;
  return grid(nu, nv, (u, v) => { const a = -u * Math.PI * 2, b = (v - 0.5) * Math.PI, c = Math.cos(b), p = [w / 2 * q(c * Math.cos(a), e), h / 2 * q(Math.sin(b), e), d / 2 * q(c * Math.sin(a), e)]; return fn ? fn(p) : p; });
}
export const flip = (g) => { const h = g.clone(), p = h.attributes.position, q = h.attributes.normal; for (let i = 0; i < p.count; i++) { p.setX(i, -p.getX(i)); q.setX(i, -q.getX(i)); } if (!h.index) h.setIndex([...Array(p.count).keys()]); const x = h.index.array; for (let i = 0; i < x.length; i += 3) { const t = x[i]; x[i] = x[i + 1]; x[i + 1] = t; } return h; };
export class Merger {                                       // joins many small parts into one mesh per material
  constructor() { this.m = new Map(); }
  add(mat, g, pos, rot, scl) { const M = new THREE.Matrix4().compose(new THREE.Vector3(...(pos || [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot || [0, 0, 0]))), new THREE.Vector3(...(scl || [1, 1, 1]))); const h = (g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(M); if (M.determinant() < 0) { const p = h.attributes; for (const k of ['position', 'normal', 'uv']) { const a = p[k], s = a.itemSize; for (let i = 0; i < a.count; i += 3) for (let c = 0; c < s; c++) { const j = i * s + c, t = a.array[j]; a.array[j] = a.array[j + s]; a.array[j + s] = t; } } } if (!this.m.has(mat)) this.m.set(mat, []); this.m.get(mat).push(h); return this; }
  build(parent) { const out = []; for (const [mat, gs] of this.m) { const n = gs.reduce((a, g) => a + g.attributes.position.count, 0), G = new THREE.BufferGeometry(); for (const [k, s] of [['position', 3], ['normal', 3], ['uv', 2]]) { const A = new Float32Array(n * s); let o = 0; for (const g of gs) { A.set(g.attributes[k].array, o); o += g.attributes[k].array.length; } G.setAttribute(k, new THREE.BufferAttribute(A, s)); } const m = new THREE.Mesh(G, mat); parent.add(m); out.push(m); } return out; }
}

// ---------- shape of the body ----------
export const AXF = -1.164, AXR = 1.543, UA = 0.208, UB = 0.808;
const NF = 2.7, NR = 3.3, LF = 0.60, LR = 0.44;
const zF = spline([[0.2, -1.95], [0.3, -2.02], [0.45, -2.095], [0.6, -2.115], [0.75, -2.108], [0.86, -2.075], [0.94, -2.01], [1.1, -1.88]]);
const zR = spline([[0.2, 2.36], [0.32, 2.46], [0.45, 2.52], [0.6, 2.53], [0.68, 2.5], [0.74, 2.475], [0.9, 2.485], [1.05, 2.475], [1.16, 2.45]]);
const wid = spline([[0.2, 0.85], [0.3, 0.892], [0.45, 0.908], [0.6, 0.905], [0.75, 0.92], [0.86, 0.926], [0.97, 0.913], [1.06, 0.892], [1.2, 0.868]]);
export const top = spline([[-2.1, 0.925], [-1.95, 0.955], [-1.8, 0.978], [-1.5, 1.012], [-1.0, 1.045], [-0.7, 1.055], [0.4, 1.083], [1.3, 1.115], [2.0, 1.14], [2.5, 1.15]]);
function outline(u, w, f, Lf, nf, r, Lr, nr) {
  if (u < UA) { const a = u / UA * Math.PI / 2; return [w * Math.sin(a) ** (2 / nf), f + Lf * (1 - Math.max(0, Math.cos(a)) ** (2 / nf))]; }
  if (u <= UB) return [w, lerp(f + Lf, r - Lr, (u - UA) / (UB - UA))];
  const a = (1 - u) / (1 - UB) * Math.PI / 2; return [w * Math.sin(a) ** (2 / nr), r - Lr * (1 - Math.max(0, Math.cos(a)) ** (2 / nr))];
}
const zNom = (u) => outline(u, 0.92, -2.02, LF, NF, 2.49, LR, NR)[1];
export function lower(u, t, off = 0) {
  const yt = top(zNom(u)), y = lerp(0.235, yt, t), e = yt - y, side = smooth(0.12, 0.24, u) * (1 - smooth(0.80, 0.92, u));
  let w = wid(y) + off, [x, z] = outline(u, w, zF(y) - off, LF, NF, zR(y) + off, LR, NR);
  const k = e < 0.075 ? 0.05 * (1 - Math.sqrt(Math.max(0, 1 - (1 - e / 0.075) ** 2))) : 0, nx = Math.min(1, x / 0.9);           // rounded shoulder
  x -= k * nx; z += u < 0.5 ? k * (1 - nx) * 1.4 : -k * (1 - nx);
  if (side > 0) {
    let b = -0.022 * ((z - 0.25) / 2.1) ** 2;                                                                                  // the sides bow gently
    b += 0.010 * Math.exp(-(((y - 0.885 - 0.02 * z) / 0.045) ** 2)) - 0.020 * Math.exp(-(((y - 0.63) / 0.1) ** 2)) * smooth(-0.9, -0.5, z) * (1 - smooth(0.8, 1.2, z));   // crease and door hollow
    for (const c of [AXF, AXR]) { const d = Math.hypot(z - c, (y - 0.37) * 0.98); b += 0.030 * smooth(0.60, 0.47, d); }        // wheel arch flares
    if (y < 0.47) b += 0.008; x += b * side;
  }
  return [x, y, z];
}
const gF = spline([[0, -1.035], [0.3, -0.80], [0.6, -0.52], [0.85, -0.255], [1, -0.075]]), gR = spline([[0, 2.44], [0.3, 2.41], [0.65, 2.345], [0.9, 2.275], [1, 2.2]]);
const gW = spline([[0, 0.862], [0.3, 0.822], [0.6, 0.762], [0.85, 0.70], [1, 0.655]]);
export const roofY = spline([[-0.1, 1.585], [0.2, 1.635], [0.7, 1.665], [1.3, 1.655], [1.9, 1.615], [2.25, 1.575]]);
const gzNom = (u, t) => outline(u, 1, gF(t), 0.27, 2.5, gR(t), 0.2, 2.6)[1];
export const cabinT = (u, y) => { let t = 0.5; for (let i = 0; i < 6; i++) { const z = gzNom(u, t); t = (y - top(z) + 0.004) / (roofY(clamp(z, -0.1, 2.25)) - top(z)); t = clamp(t, 0, 1); } return t; };
export function cabin(u, t, s = 0, off = 0) { s = Math.min(1, s);               // t: belt line to roof edge, s: roof edge to the middle of the roof
  let [x, z] = outline(u, gW(t) + off, gF(t) - off, 0.27, 2.5, gR(t) + off, 0.2, 2.6);
  const y0 = top(z) - 0.004, y1 = roofY(clamp(z, -0.1, 2.25)); let y = lerp(y0, y1, t);
  if (s > 0) { const X = x, m = 1 - s; x = X * m; const zc = clamp(z, 0.05, 2.12); z = lerp(z, zc, 1 - m ** 1.5); y = roofY(clamp(z, -0.1, 2.25)) + 0.052 * (1 - m * m) + 0.012 * Math.sin(Math.PI * Math.min(1, s * 3) / 2) + off; }
  else { const e = 1 - t; if (e < 0.13) { const k = 0.030 * (1 - Math.sqrt(Math.max(0, 1 - (1 - e / 0.13) ** 2))); y += 0.006 * (1 - e / 0.13); x -= k * Math.min(1, x / 0.6); } }
  return [x, y, z];
}
// inverse maps, used to paint features at real positions on the unrolled surface
const inv = (z, lo, hi, f) => { let a = lo, b = hi; for (let i = 0; i < 22; i++) { const m = (a + b) / 2; if (f(m) < z) a = m; else b = m; } return (a + b) / 2; };
const lowU = { S: (z, y) => inv(z, 0, 1, (u) => outline(u, wid(y), zF(y), LF, NF, zR(y), LR, NR)[1]), F: (x, y) => inv(Math.max(0, x), 0, UA, (u) => outline(u, wid(y), 0, LF, NF, 9, LR, NR)[0]), R: (x, y) => 1 - inv(Math.max(0, x), 0, 1 - UB, (q) => outline(1 - q, wid(y), 0, LF, NF, 9, LR, NR)[0]) };
const cabT = (z, y) => clamp((y - top(z) + 0.004) / (roofY(clamp(z, -0.1, 2.25)) - top(z)), 0, 1);
const cabU = { S: (z, y) => { const t = cabT(z, y); return inv(z, 0, 1, (u) => gzNom(u, t)); }, F: (x, y) => { const t = (y - 1.05) / 0.54; return inv(Math.max(0, x), 0, UA, (u) => outline(u, gW(clamp(t, 0, 1)), 0, 0.27, 2.5, 9, 0.2, 2.6)[0]); }, R: (x, y) => { const t = clamp((y - 1.14) / 0.44, 0, 1); return 1 - inv(Math.max(0, x), 0, 1 - UB, (q) => outline(1 - q, gW(t), 0, 0.27, 2.5, 9, 0.2, 2.6)[0]); } };
export const LOW = { u: lowU, y0: 0.215, y1: 1.165 }, CAB = { u: cabU, y0: 1.02, y1: 1.7 };

// ---------- painting on the unrolled body ----------
class Painter {
  constructor(part, W, H) { this.p = part; this.W = W; this.H = H; const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c.getContext('2d'); }; this.c = mk(); this.r = mk(); }     // colour, and roughness/metalness
  xy(f, a, y) { return [(f !== 'S' && a < 0 ? (f === 'F' ? a : 1 - a) : this.p.u[f](a, y)) * this.W, (1 - (y - this.p.y0) / (this.p.y1 - this.p.y0)) * this.H]; }
  path(f, pts, { round = 1, open = false, rad } = {}) {
    let q = pts; const R = rad ?? (open ? 9 : 0.035);
    if (round) { q = []; const N = pts.length; pts.forEach((b, i) => { if (open && (!i || i === N - 1)) { q.push(b); return; } const a = pts[(i + N - 1) % N], c = pts[(i + 1) % N], cut = (e) => { const l = Math.hypot(e[0] - b[0], e[1] - b[1]) || 1, t = Math.min(0.5, R / l); return [b[0] + (e[0] - b[0]) * t, b[1] + (e[1] - b[1]) * t]; }, A = cut(a), C = cut(c); for (let k = 0; k <= 6; k++) { const t = k / 6, m = 1 - t; q.push([m * m * A[0] + 2 * m * t * b[0] + t * t * C[0], m * m * A[1] + 2 * m * t * b[1] + t * t * C[1]]); } }); }
    const P = new Path2D(), n = q.length; let first = true; for (let i = 0; i < (open ? n - 1 : n); i++) { const a = q[i], b = q[(i + 1) % n], m = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.03)); for (let j = 0; j < m; j++) { const s = this.xy(f, lerp(a[0], b[0], j / m), lerp(a[1], b[1], j / m)); first ? P.moveTo(...s) : P.lineTo(...s); first = false; } } if (open) P.lineTo(...this.xy(f, ...q[n - 1])); else P.closePath(); return P;
  }
  fill(f, pts, col, rough = 0.3, metal = 0, o = {}) { const P = pts instanceof Path2D ? pts : this.path(f, pts, o); this.c.fillStyle = col; this.c.fill(P); this.r.fillStyle = `rgb(255,${rough * 255 | 0},${metal * 255 | 0})`; this.r.fill(P); return P; }
  line(f, pts, w = 3, col = 'rgba(12,13,15,.9)', o = {}) { const P = pts instanceof Path2D ? pts : this.path(f, pts, { open: true, ...o }); this.c.strokeStyle = col; this.c.lineWidth = w * this.W / 4096; this.c.lineJoin = this.c.lineCap = 'round'; this.c.stroke(P); if (o.metal !== undefined) { this.r.strokeStyle = `rgb(255,${(o.rough ?? .15) * 255 | 0},${o.metal * 255 | 0})`; this.r.lineWidth = w * this.W / 4096; this.r.stroke(P); } }
  gap(f, pts) { this.line(f, pts, 9, 'rgba(0,0,0,.10)'); this.line(f, pts, 3.4, 'rgba(10,11,13,.92)'); }
  tex(srgb = true) { const t = [this.c, this.r].map((c, i) => { const x = new THREE.CanvasTexture(c.canvas); x.anisotropy = 8; if (!i && srgb) x.colorSpace = THREE.SRGBColorSpace; return x; }); return t; }
}
const PLASTIC = '#202225', GLASS = '#0b0e11';
// window outlines in side view [z, y]; the interior uses the same ones as real openings
export const WINDOWS = {
  front: [[-0.60, 1.085], [0.345, 1.108], [0.345, 1.585], [0.20, 1.578], [0.02, 1.515], [-0.28, 1.335]],
  rear: [[0.455, 1.112], [1.205, 1.135], [1.205, 1.590], [0.455, 1.592]],
  quarter: [[1.315, 1.142], [2.04, 1.165], [1.98, 1.24], [1.80, 1.42], [1.58, 1.535], [1.315, 1.575]],
};
const circle = (cz, cy, r, a0 = 0, a1 = 360, n = 40) => Array.from({ length: n + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; return [cz + r * Math.cos(a), cy + r * Math.sin(a)]; });

function paintLower(paint, W, H) {
  const P = new Painter(LOW, W, H), c = P.c, hex = P;
  c.fillStyle = paint; c.fillRect(0, 0, W, H); P.r.fillStyle = 'rgb(255,58,0)'; P.r.fillRect(0, 0, W, H);
  const g = c.createLinearGradient(0, H * 0.45, 0, H); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.28)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  // black lower cladding, bumpers and wheel arches
  P.fill('S', [[-1.8, 0.2], [2.2, 0.2], [2.2, 0.50], [1.0, 0.47], [-0.65, 0.435], [-1.8, 0.47]], PLASTIC, 0.72, 0, { round: 0 });
  P.fill('F', [[0, 0.2], [0.97, 0.2], [0.97, 0.50], [0.62, 0.46], [0.5, 0.52], [0, 0.52]], PLASTIC, 0.72, 0, { round: 0 }); P.fill('R', [[0, 0.2], [0.97, 0.2], [0.97, 0.50], [0.6, 0.475], [0, 0.475]], PLASTIC, 0.72, 0, { round: 0 });
  for (const z of [AXF, AXR]) { P.fill('S', circle(z, 0.37, 0.497), PLASTIC, 0.7, 0, { round: 0 }); P.line('S', P.path('S', circle(z, 0.37, 0.499, -10, 190), { round: 0, open: true }), 4, 'rgba(0,0,0,.45)'); P.line('S', P.path('S', circle(z, 0.37, 0.43, -10, 190), { round: 0, open: true }), 5, 'rgba(255,255,255,.07)'); }
  P.line('S', [[-0.66, 0.437], [1.02, 0.472]], 4, 'rgba(0,0,0,.55)', { round: 0 }); P.line('S', [[-0.6, 0.33], [1.0, 0.345]], 7, 'rgba(255,255,255,.05)', { round: 0 });
  // panel gaps
  P.gap('S', [[-0.655, 1.06], [-0.715, 0.93], [-0.705, 0.75], [-0.655, 0.56], [-0.645, 0.30]]); P.gap('S', [[0.405, 1.09], [0.40, 0.8], [0.395, 0.30]]); P.gap('S', [[1.265, 1.12], [1.25, 0.99], [1.14, 0.88], [1.035, 0.68], [1.005, 0.50], [1.0, 0.30]]);
  P.gap('S', [[-1.47, 0.89], [-1.54, 0.80], [-1.55, 0.68]]); P.gap('S', [[2.19, 0.80], [2.10, 0.70], [2.02, 0.64], [1.96, 0.63]]); P.line('S', [[-0.60, 0.905], [0.4, 0.918], [1.25, 0.95], [2.1, 0.965]], 5, 'rgba(0,0,0,.07)', { round: 1 });
  P.gap('S', [...circle(1.74, 0.955, 0.075, 0, 360, 4).map(([a, b]) => [a, b])].concat([[1.815, 0.955]]));
  // fender vent
  P.fill('S', [[-0.92, 0.968], [-0.735, 0.985], [-0.755, 0.90], [-0.80, 0.868]], '#0c0d0e', 0.6, 0, { round: 2 }); P.line('S', [[-0.925, 0.965], [-0.80, 0.872], [-0.745, 0.905]], 9, '#d7dbde', { metal: 1, rough: 0.12 });
  // ---- front ----
  const mesh = (f, pts) => { const Q = P.fill(f, pts, '#0b0c0d', 0.55); c.save(); c.clip(Q); c.strokeStyle = 'rgba(120,125,130,.45)'; c.lineWidth = 2.2 * W / 4096; const s = 15 * W / 4096; for (let j = 0; j < 40; j++) for (let i = 0; i < 80; i++) { const x = i * s * 1.73 + (j % 2) * s * .866, y = H * 0.3 + j * s * 1.5 * (H / 1024) / (W / 4096) * 1; c.beginPath(); for (let k = 0; k < 7; k++) { const a = Math.PI / 6 + k * Math.PI / 3; c.lineTo(x + s * .93 * Math.cos(a), y + s * .93 * Math.sin(a) * (H / 1024) / (W / 4096)); } c.stroke(); } c.restore(); P.line(f, Q, 13, '#d9dde0', { metal: 1, rough: 0.1 }); };
  mesh('F', [[-0.3, 0.832], [0.50, 0.836], [0.535, 0.868], [0.53, 0.893], [-0.3, 0.898]]); mesh('F', [[-0.3, 0.55], [0.36, 0.555], [0.43, 0.59], [0.53, 0.745], [0.515, 0.768], [-0.3, 0.77]]); for (const y of [0.62, 0.69]) P.line('F', [[-0.2, y], [0.47, y]], 6, 'rgba(150,155,160,.35)', { round: 0 });
  P.fill('F', [[-0.3, 0.27], [0.42, 0.28], [0.54, 0.38], [0.52, 0.395], [-0.3, 0.385]], '#b9bec2', 0.35, 0.8); for (const y of [0.42, 0.45, 0.48]) P.line('F', [[0, y], [0.5, y]], 5, 'rgba(0,0,0,.6)', { round: 0 });
  P.fill('F', [[0.60, 0.47], [0.86, 0.48], [0.86, 0.60], [0.68, 0.61], [0.58, 0.56]], '#101113', 0.6); const fog = P.fill('F', circle(0.735, 0.54, 0.045), '#dfe6ea', 0.08, 0.3, { round: 0 }); P.line('F', fog, 6, '#c9ced2', { metal: 1, rough: 0.15 });
  P.gap('S', [[-1.86, 0.775], [-1.62, 0.79], [-1.52, 0.76]]);
  // headlights: clear lens, chrome bowl, projector, amber corner
  const lamp = (f, pts) => { const Q = P.fill(f, pts, '#30363b', 0.05, 0.35); c.save(); c.clip(Q); const G = c.createLinearGradient(0, 0, 0, H * 0.45); G.addColorStop(0.35, '#aeb8bf'); G.addColorStop(0.75, '#596169'); G.addColorStop(1, '#22272b'); c.fillStyle = G; c.fillRect(0, 0, W * 0.4, H); c.restore(); P.line(f, Q, 5, 'rgba(8,9,10,.95)'); return Q; };
  const HL = [[-2.045, 0.80], [-2.02, 0.912], [-1.85, 0.945], [-1.60, 0.980], [-1.36, 1.0], [-1.45, 0.915], [-1.62, 0.835], [-1.85, 0.785]];
  const A = lamp('S', HL); c.save(); c.clip(A); for (const [z, y, r, k] of [[-1.885, 0.862, 0.052, 0], [-1.735, 0.888, 0.044, 0], [-1.60, 0.922, 0.026, 1]]) { const q = P.fill('S', circle(z, y, r), k ? '#c97a18' : '#c3ced4', 0.05, 0.4, { round: 0 }); P.line('S', q, 7, '#c4ccd1'); P.fill('S', circle(z, y, r * 0.55), k ? '#f0a040' : '#5f707b', 0.05, 0.1, { round: 0 }); } c.restore(); P.line('S', A, 5, 'rgba(8,9,10,.95)');
  // ---- rear ----
  P.gap('R', [[0, 0.625], [0.60, 0.63], [0.70, 0.66], [0.735, 0.78]]); P.line('R', [[0, 0.655], [0.6, 0.66]], 4, 'rgba(0,0,0,.12)');
  const rec = P.fill('R', [[-0.3, 0.785], [0.31, 0.79], [0.335, 0.83], [0.325, 0.955], [0.30, 0.985], [-0.3, 0.99]], paint, 0.25); c.save(); c.clip(rec); const Gr = c.createLinearGradient(0, H * 0.18, 0, H * 0.4); Gr.addColorStop(0, 'rgba(0,0,0,.42)'); Gr.addColorStop(0.35, 'rgba(0,0,0,.14)'); Gr.addColorStop(1, 'rgba(0,0,0,.05)'); c.fillStyle = Gr; c.fillRect(W * 0.8, 0, W * 0.2, H); c.restore(); P.line('R', rec, 4, 'rgba(0,0,0,.35)');
  const TL = [[2.075, 1.128], [2.20, 1.142], [2.47, 1.142], [2.50, 1.142]]; // the lamp wraps the corner: draw it in unrolled space so both faces join
  const uvp = (list) => { const p = new Path2D(), y = (v) => (1 - (v - LOW.y0) / (LOW.y1 - LOW.y0)) * H; let q = list; for (let k = 0; k < 2; k++) { const o = []; q.forEach((a, i) => { const b = q[(i + 1) % q.length]; o.push([a[0] * .78 + b[0] * .22, a[1] * .78 + b[1] * .22], [a[0] * .22 + b[0] * .78, a[1] * .22 + b[1] * .78]); }); q = o; } q.forEach((a, i) => (i ? p.lineTo(a[0] * W, y(a[1])) : p.moveTo(a[0] * W, y(a[1])))); p.closePath(); return p; };
  const uS = (z, y) => lowU.S(z, y), uR = (x, y) => lowU.R(x, y), T0 = [[uS(2.03, 1.135), 1.137], [uR(0.60, 1.14), 1.147], [uR(0.655, 0.95), 0.95], [uR(0.70, 0.79), 0.785], [uS(2.20, 0.80), 0.80], [uS(2.11, 0.94), 0.95]];
  const Q = P.fill('', uvp(T0), '#7d0b0d', 0.06, 0.05); c.save(); c.clip(Q); const u0 = uS(2.03, 1.1) * W, u1 = uR(0.6, 1.1) * W, Gt = c.createLinearGradient(u0, 0, u1, 0); Gt.addColorStop(0, '#8f0d11'); Gt.addColorStop(0.45, '#c4181d'); Gt.addColorStop(1, '#7a090c'); c.fillStyle = Gt; c.fillRect(u0, 0, u1 - u0, H); const Gd = c.createLinearGradient(0, 0, 0, H * 0.42); Gd.addColorStop(0, 'rgba(20,2,3,.75)'); Gd.addColorStop(0.42, 'rgba(20,2,3,.12)'); Gd.addColorStop(1, 'rgba(20,2,3,.45)'); c.fillStyle = Gd; c.fillRect(u0, 0, u1 - u0, H); c.strokeStyle = 'rgba(255,120,110,.32)'; c.lineWidth = 4 * W / 4096; for (let i = 0; i < 9; i++) { const y = H * (0.03 + i * 0.043); c.beginPath(); c.moveTo(u0, y); c.lineTo(u1, y + 5); c.stroke(); } c.restore();
  const um = (u0 / W) * 0.42 + (u1 / W) * 0.58, el = (y, ry, rx, col, col2) => { const Y = (1 - (y - LOW.y0) / (LOW.y1 - LOW.y0)) * H; const p = new Path2D(); p.ellipse(um * W, Y, rx * W / 6, ry * H / 0.95, 0, 0, 7); P.fill('', p, col, 0.05, 0.1); P.line('', p, 6, 'rgba(255,190,185,.6)'); const i = new Path2D(); i.ellipse(um * W, Y, rx * W / 12, ry * H / 1.9, 0, 0, 7); P.fill('', i, col2, 0.05); };
  el(1.062, 0.046, 0.066, '#a3171b', '#d8383a'); el(0.955, 0.046, 0.066, '#c9c4c2', '#ffffff'); el(0.862, 0.030, 0.046, '#b9632a', '#f0a050'); P.line('', Q, 5, 'rgba(15,5,5,.9)');
  P.fill('R', [[0.60, 0.545], [0.78, 0.55], [0.78, 0.585], [0.60, 0.58]], '#a3171b', 0.15); P.fill('R', [[-0.3, 0.27], [0.50, 0.275], [0.66, 0.36], [0.70, 0.435], [0.62, 0.43], [0.52, 0.40], [-0.3, 0.40]], '#b3b8bc', 0.33, 0.8); for (const x of [0.10, 0.22, 0.34]) P.fill('R', [[x, 0.30], [x + 0.05, 0.30], [x + 0.05, 0.375], [x, 0.375]], '#3b3e41', 0.6);
  for (const x of [0.32, 0.62]) P.line('R', P.path('R', circle(x, 0.555, 0.012), { round: 0 }), 3, 'rgba(0,0,0,.35)');
  // real openings for the wheels
  c.globalCompositeOperation = 'destination-out'; for (const z of [AXF, AXR]) c.fill(P.path('S', [...circle(z, 0.365, 0.405, 0, 180), [z - 0.40, 0.1], [z + 0.40, 0.1]], { round: 0 })); c.globalCompositeOperation = 'source-over';
  return P;
}
export function paintCabin(paint, W, H, inside) {
  const P = new Painter(CAB, W, H), c = P.c; c.fillStyle = paint; c.fillRect(0, 0, W, H); P.r.fillStyle = inside ? 'rgb(255,215,0)' : 'rgb(255,58,0)'; P.r.fillRect(0, 0, W, H);
  const Y = (y) => (1 - (y - CAB.y0) / (CAB.y1 - CAB.y0)) * H;
  // windshield and rear glass are drawn in unrolled space so they bend round the corners
  const front = (m, a, b) => { const p = new Path2D(), n = 24; for (let i = 0; i <= n; i++) { const u = UA * m * i / n; i ? p.lineTo(u * W, Y(b - 0.012 * (i / n) ** 4)) : p.moveTo(0, Y(b)); } for (let i = n; i >= 0; i--) p.lineTo(UA * (m + 0.03) * i / n * W, Y(a - 0.02 * (i / n) ** 2)); p.closePath(); return p; };
  const back = (m, a, b) => { const p = new Path2D(), n = 24; for (let i = 0; i <= n; i++) { const u = 1 - (1 - UB) * m * (i / n); i ? p.lineTo(u * W, Y(b - 0.02 * (i / n) ** 4)) : p.moveTo(W, Y(b)); } for (let i = n; i >= 0; i--) p.lineTo((1 - (1 - UB) * (m + 0.05) * i / n) * W, Y(a + 0.035 * (i / n) ** 3)); p.closePath(); return p; };
  const cut = (Q) => { c.globalCompositeOperation = 'destination-out'; c.fill(Q); c.globalCompositeOperation = 'source-over'; };
  if (inside) {
    P.fill('S', [[-0.8, 1.0], [2.5, 1.0], [2.5, 1.085], [-0.8, 1.06]], '#2a2c2f', 0.8, 0, { round: 0 });
    P.fill('', front(0.88, 1.0, 1.566), '#0a0b0c', 0.6); cut(front(0.850, 1.0, 1.556)); P.fill('', back(0.80, 1.165, 1.535), '#0a0b0c', 0.6); cut(back(0.74, 1.18, 1.52)); P.line('S', [[-0.78, 1.06], [-0.36, 1.33], [0.02, 1.555], [0.3, 1.625], [1.3, 1.63], [1.75, 1.50], [2.1, 1.18]], 4, 'rgba(0,0,0,.25)');
    for (const k in WINDOWS) { const Q = P.fill('S', WINDOWS[k], '#111214', 0.7); P.line('S', Q, 22, '#17181a'); } for (const k in WINDOWS) cut(P.path('S', WINDOWS[k]));
    P.line('S', [[0.40, 1.1], [0.40, 1.6]], 3, 'rgba(0,0,0,.3)', { round: 0 });
  } else {
    P.fill('', front(0.93, 1.0, 1.578), '#050607', 0.25); P.fill('', front(0.88, 1.0, 1.556), GLASS, 0.03, 0.2); P.fill('', back(0.985, 1.15, 1.55), '#050607', 0.2); P.fill('', back(0.86, 1.165, 1.53), GLASS, 0.03, 0.2);
    for (let i = 0; i < 9; i++) P.line('', (() => { const p = new Path2D(); p.moveTo(W, Y(1.21 + i * 0.034)); p.lineTo((1 - (1 - UB) * 0.72) * W, Y(1.21 + i * 0.034)); return p; })(), 1.4, 'rgba(120,70,40,.35)');
    P.fill('S', [[-0.68, 1.072], [2.10, 1.150], [2.0, 1.255], [1.82, 1.437], [1.58, 1.556], [1.3, 1.604], [0.3, 1.606], [0.17, 1.596], [0.0, 1.532], [-0.3, 1.348]], '#08090a', 0.22); for (const k in WINDOWS) { P.fill('S', WINDOWS[k], GLASS, 0.03, 0.2); P.line('S', P.path('S', WINDOWS[k]), 3, 'rgba(60,64,68,.8)'); }
    P.line('S', [[-0.70, 1.072], [0.4, 1.098], [1.3, 1.127], [2.10, 1.150]], 12, '#d9dde0', { metal: 1, rough: 0.12 });
    P.gap('F', [[0.02, 1.6], [0.02, 1.61]]);
  }
  return P;
}

// ---------- assembly ----------
const half = (f, nu, nv, uvf, u0 = 0, u1 = 1) => { const g = grid(nu, nv, (u, v) => f(lerp(u0, u1, u), v), (u, v) => uvf(lerp(u0, u1, u), v)); const x = g.index.array; for (let i = 0; i < x.length; i += 3) { const t = x[i]; x[i] = x[i + 1]; x[i + 1] = t; } g.computeVertexNormals(); const p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < 1e-4) { n.setX(i, 0); const l = Math.hypot(n.getY(i), n.getZ(i)) || 1; n.setY(i, n.getY(i) / l); n.setZ(i, n.getZ(i) / l); } return g; };
const vy = (P, y) => (y - P.y0) / (P.y1 - P.y0);
export const cabinShell = (off, nu = 110) => half((u, v) => (v < 0.6 ? cabin(u, v / 0.6, 0, off) : cabin(u, 1, (v - 0.6) / 0.4, off)), nu, 30, (u, v) => { const p = cabin(u, Math.min(1, v / 0.6)); return [u, v < 0.6 ? vy(CAB, p[1]) : 0.985]; });

const inside = (g) => { const x = g.index.array; for (let i = 0; i < x.length; i += 3) { const t = x[i]; x[i] = x[i + 1]; x[i + 1] = t; } g.computeVertexNormals(); return g; };
export class Captiva {
  constructor({ paint = '#e6e8e8', env = null, hi = true } = {}) {
    this.g = new THREE.Group(); this.hi = hi; const S = (o) => new THREE.MeshStandardMaterial({ envMap: env, envMapIntensity: 1, ...o });
    this.mLow = S({ roughness: 1, metalness: 1, alphaTest: 0.5 }); this.mCab = S({ roughness: 1, metalness: 1 }); this.mPaint = S({ roughness: 0.23, metalness: 0 });
    const chrome = this.chrome = S({ color: '#dfe3e6', roughness: 0.1, metalness: 1 }), silver = S({ color: '#b9bfc4', roughness: 0.3, metalness: 0.9 }), black = S({ color: '#1b1d1f', roughness: 0.65 }), gloss = S({ color: '#0c0d0f', roughness: 0.12 }), dark = new THREE.MeshBasicMaterial({ color: '#060607' }), liner = new THREE.MeshBasicMaterial({ color: '#0a0a0b', side: THREE.DoubleSide }), gold = this.gold = S({ color: '#e8b02a', roughness: 0.3, metalness: 0.45 }), alloy = S({ color: '#c6cace', roughness: 0.26, metalness: 0.85 }), rubber = S({ color: '#17181a', roughness: 0.9 });
    const U = new Merger(), M = new Merger(), both = (m, g, p, r) => { M.add(m, g, p, r); M.add(m, flip(g), p ? [-p[0], p[1], p[2]] : null, r ? [r[0], -r[1], -r[2]] : null); };
    // skin
    both(this.mLow, half(lower, 150, 34, (u, v) => [u, vy(LOW, lower(u, v)[1])])); both(this.mCab, cabinShell(0));
    const uh = inv(-0.985, 0, UB, zNom), hood = half((u, s) => { const b = lower(u, 1), k = u / uh, zs = lerp(b[2], lerp(-1.955, -1.06, k ** 1.25), 1 - (1 - s) ** 1.6), x = b[0] * (1 - s), e = 1 - (1 - s) ** 2.4; const rid = 0.013 * Math.exp(-(((x - lerp(0.36, 0.60, k)) / 0.055) ** 2)) * smooth(0.0, 0.25, k) + 0.006 * smooth(0.5, 0.3, x) * k; return [x, b[1] + e * lerp(0.018, 0.052, k) + rid * Math.min(1, s * 8), zs]; }, 40, 26, (u, v) => [u, v], 0.0, uh); both(this.mPaint, hood);
    M.add(black, grid(20, 3, (u, v) => { const x = (u - 0.5) * 1.66; return [x, 1.063 - 0.012 * (x / 0.8) ** 2 + 0.006 * v, lerp(-1.075, -0.93, v) + 0.10 * (x / 0.83) ** 2]; }));
    { const mg = plate([[-0.1, -0.067], [0.1, -0.067], [0.1, 0.067], [-0.1, 0.067]], 0.002, 0, 0.042); for (const s of [-1, 1]) U.add(S({ color: '#aeb9c0', roughness: 0.02, metalness: 1 }), mg, [s * 1.005, 1.155, -0.492], [0, s * 0.12, 0]); }
    // underbody, wheel wells
    U.add(dark, rbox(1.5, 0.12, 4.1, 0.05), [0, 0.30, 0.2]); U.add(dark, rbox(1.0, 0.45, 4.0, 0.1), [0, 0.55, 0.2]); for (const z of [AXF, AXR]) { const ln = grid(20, 1, (u, v) => { const a = lerp(-0.5, Math.PI + 0.5, u), q = 0.425; return [lerp(0.55, 0.875, v), 0.365 + q * Math.sin(a), z + q * Math.cos(a)]; }); const ci = new THREE.CircleGeometry(0.44, 24); U.add(liner, ln); U.add(liner, flip(ln)); U.add(liner, ci, [0.56, 0.42, z], [0, Math.PI / 2, 0]); U.add(liner, ci, [-0.56, 0.42, z], [0, Math.PI / 2, 0]); }
    // roof rails: raised silver arches like the real car
    const rail = [[0.625, 1.632, -0.02], [0.622, 1.700, 0.22], [0.615, 1.742, 0.75], [0.605, 1.735, 1.35], [0.59, 1.688, 1.86], [0.58, 1.625, 2.06]]; both(silver, tube(rail, 0.017, 60, 10)); for (const [z, y, x] of [[0.42, 1.69, 0.612], [1.52, 1.69, 0.598]]) both(silver, rbox(0.034, 0.075, 0.10, 0.015), [x, y, z]);
    // spoiler with the third brake light, wiper, antenna
    M.add(this.mPaint, grid(30, 10, (u, v) => { const x = (u - 0.5) * 1.22, a = v * Math.PI * 2, e = 1 - (Math.abs(x) / 0.63) ** 6; return [x, 1.622 - 0.03 * (x / 0.6) ** 2 + 0.016 * Math.sin(a) * e, 2.235 - 0.05 * (x / 0.6) ** 2 + 0.085 * Math.cos(a)]; })); this.brake3 = S({ color: '#6d0c0e', roughness: 0.1, emissive: '#ff1a10', emissiveIntensity: 0 }); M.add(this.brake3, rbox(0.30, 0.016, 0.012, 0.005), [0, 1.612, 2.318]);
    M.add(gloss, tube([[0.02, 1.155, 2.462], [0.16, 1.175, 2.46], [0.34, 1.20, 2.445]], 0.008, 20, 8)); M.add(gloss, rbox(0.07, 0.05, 0.04, 0.018), [0.01, 1.15, 2.462]); M.add(black, tube([[0, 1.70, 1.95], [0, 1.80, 2.08], [0, 1.86, 2.16]], 0.004, 12, 6)); M.add(black, rbox(0.05, 0.03, 0.08, 0.014), [0, 1.70, 1.95]);
    // handles, side trims, exhausts, badges
    for (const z of [0.21, 1.055]) { const y = 0.955 + 0.02 * z; both(chrome, tube([[0.918, y, z - 0.105], [0.947, y + 0.003, z - 0.075], [0.955, y + 0.005, z], [0.947, y + 0.003, z + 0.075], [0.918, y, z + 0.105]], 0.0125, 24, 10)); }
    both(chrome, new THREE.TorusGeometry(0.036, 0.007, 10, 24), [0.56, 0.305, 2.475]); both(dark, new THREE.CircleGeometry(0.034, 20), [0.56, 0.305, 2.47]);
    const bow = plate([[-0.075, -0.012], [-0.028, -0.012], [-0.022, -0.024], [0.040, -0.024], [0.034, -0.012], [0.075, -0.012], [0.063, 0.012], [0.028, 0.012], [0.022, 0.024], [-0.040, 0.024], [-0.034, 0.012], [-0.063, 0.012]], 0.004, 0.003); M.add(chrome, bow, [0, 0.801, -2.092], [0, Math.PI, 0], [1.45, 1.5, 1]); M.add(gold, bow, [0, 0.801, -2.098], [0, Math.PI, 0], [1.32, 1.27, 1]); M.add(chrome, rbox(0.62, 0.028, 0.02, 0.009), [0, 0.995, 2.486]); M.add(gold, bow, [0, 1.055, 2.476], null, [0.8, 0.8, 1]);
    // number plates
    this.plateCv = document.createElement('canvas'); this.plateCv.width = 512; this.plateCv.height = 256; this.plateTex = new THREE.CanvasTexture(this.plateCv); this.plateTex.colorSpace = THREE.SRGBColorSpace; const pm = S({ map: this.plateTex, roughness: 0.45 }), pg = new THREE.PlaneGeometry(0.33, 0.16); M.add(black, rbox(0.35, 0.18, 0.014, 0.006), [0, 0.885, 2.492]); M.add(pm, pg, [0, 0.885, 2.5005]); M.add(black, rbox(0.35, 0.18, 0.014, 0.006), [0, 0.475, -2.112]); M.add(pm, pg, [0, 0.475, -2.1205], [0, Math.PI, 0]);
    // door mirrors
    const mir = grid(28, 16, (u, v) => { const a = u * Math.PI * 2, b = v * Math.PI / 2, n = (q, e) => Math.sign(q) * Math.abs(q) ** e, r = Math.cos(b) ** 0.55; return [0.128 * n(Math.cos(a), 0.62) * r, 0.088 * n(Math.sin(a), 0.62) * r, -0.135 * Math.sin(b) ** 0.9]; }); both(this.mPaint, inside(mir), [1.005, 1.155, -0.50], [0, 0.12, 0]); both(gloss, grid(28, 2, (u, v) => { const a = u * Math.PI * 2, n = (q, e) => Math.sign(q) * Math.abs(q) ** e, k = 1 - v * 0.12; return [0.128 * n(Math.cos(a), 0.62) * k, 0.088 * n(Math.sin(a), 0.62) * k, 0.012 * v]; }), [1.005, 1.155, -0.50], [0, 0.12, 0]); both(gloss, tube([[0.80, 1.06, -0.56], [0.88, 1.085, -0.54], [0.96, 1.105, -0.52]], 0.027, 14, 10));
    both(gloss, rbox(0.02, 0.09, 0.13, 0.008), [0.835, 1.095, -0.555]);
    this.meshes = M.build(this.g); this.under = new THREE.Group(); this.g.add(this.under); U.build(this.under); this.skins = this.meshes.filter((m) => m.material === this.mLow || m.material === this.mCab); this.wheels = [0, 1, 2, 3].map((i) => { const w = this.wheel(i % 2 ? 1 : -1, { alloy, rubber, dark, chrome, gold, silver }); this.under.add(w); return w; });
    // light glow, laid on the skin
    const gc = document.createElement('canvas'); gc.width = gc.height = 64; const gx = gc.getContext('2d'), gr = gx.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, '#fff'); gr.addColorStop(0.45, 'rgba(255,255,255,.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); gx.fillStyle = gr; gx.fillRect(0, 0, 64, 64); const gt = new THREE.CanvasTexture(gc);
    const glow = (col, f, pts) => { const m = new THREE.MeshBasicMaterial({ color: col, map: gt, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), G = new Merger(); for (const [u0, u1, y0, y1] of pts) { const g = grid(8, 6, (u, v) => { const U = lerp(u0, u1, u), y = lerp(y0, y1, v), t = (y - 0.235) / (top(zNom(U)) - 0.235); return lower(U, clamp(t, 0, 1), 0.004); }); if (f) { inside(g); G.add(m, g); G.add(m, flip(g)); } } G.build(this.g).forEach((x) => { x.renderOrder = 3; }); return m; };
    const uR = (x, y) => lowU.R(x, y), uS = (z, y) => lowU.S(z, y), a = uS(2.14, 1.06), b = uR(0.66, 1.06), t = (k) => lerp(a, b, k);
    this.glow = { tail: glow('#ff1208', 1, [[t(0.05), t(1.1), 0.99, 1.14]]), brake: glow('#ff2a18', 1, [[t(-0.05), t(1.2), 0.955, 1.155], [t(0.05), t(1.1), 0.99, 1.14]]), rev: glow('#ffffff', 1, [[t(0.3), t(0.9), 0.905, 1.005]]), head: glow('#fff6e0', 1, [[uS(-1.96, 0.86), uS(-1.80, 0.86), 0.795, 0.93], [uS(-1.81, 0.88), uS(-1.66, 0.88), 0.825, 0.95]]) };
    const one = (s) => { const m = new THREE.MeshBasicMaterial({ color: '#ff9a1c', map: gt, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }); for (const [u0, u1, y0, y1] of [[t(0.4), t(0.8), 0.84, 0.905], [uS(-1.645, 0.92), uS(-1.54, 0.93), 0.895, 0.95]]) { let g = grid(6, 5, (u, v) => { const U = lerp(u0, u1, u), y = lerp(y0, y1, v); return lower(U, clamp((y - 0.235) / (top(zNom(U)) - 0.235), 0, 1), 0.004); }); g = inside(g); if (s < 0) g = flip(g); const q = new THREE.Mesh(g, m); q.renderOrder = 3; this.g.add(q); } return m; }; this.glow.left = one(-1); this.glow.right = one(1);
    this.setPaint(paint); this.setPlate('co');
  }
  wheel(s, m) {
    const w = new THREE.Group(), M = new Merger(), L = (pts, n = 44) => { const g = new THREE.LatheGeometry(pts.map(([r, x]) => new THREE.Vector2(r, x)), n); g.rotateZ(-Math.PI / 2); return g; };
    M.add(m.rubber, L([[0.222, -0.098], [0.25, -0.112], [0.30, -0.116], [0.335, -0.108], [0.351, -0.092], [0.357, -0.06], [0.357, -0.02], [0.352, -0.017], [0.352, -0.011], [0.357, -0.008], [0.357, 0.03], [0.352, 0.033], [0.352, 0.039], [0.357, 0.042], [0.357, 0.062], [0.351, 0.092], [0.335, 0.108], [0.30, 0.116], [0.25, 0.112], [0.222, 0.098]])); M.add(m.dark, L([[0.0, -0.03], [0.21, -0.03]])); M.add(m.alloy, L([[0.232, 0.103], [0.232, 0.094], [0.222, 0.086], [0.208, 0.074], [0.202, 0.02], [0.20, -0.06]])); M.add(m.silver, L([[0.08, 0.012], [0.155, 0.012], [0.158, 0.004]]));
    for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2, g = grid(8, 10, (u, v) => { const r = lerp(0.045, 0.216, v), h = lerp(0.027, 0.046, v) * (1 + 0.5 * Math.max(0, v - 0.8)), k = (u - 0.5) * 2, x = 0.082 - 0.030 * Math.sin(Math.PI * Math.min(1, v * 1.02)) * 0.55 - 0.024 * k ** 4 - (Math.abs(k) > 0.99 ? 0.022 : 0); const y = r, z = h * k; return [x, y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)]; }); g.scale(-1, 1, 1); g.computeVertexNormals(); g.scale(-1, 1, 1); const q = g.index.array; for (let j = 0; j < q.length; j += 3) { const t = q[j]; q[j] = q[j + 1]; q[j + 1] = t; } g.computeVertexNormals(); M.add(m.alloy, g); }
    M.add(m.alloy, L([[0, 0.092], [0.03, 0.091], [0.038, 0.086], [0.056, 0.078], [0.062, 0.05]], 28)); M.add(m.silver, L([[0, 0.0945], [0.027, 0.094], [0.029, 0.09]], 24)); M.add(m.gold, rbox(0.004, 0.010, 0.036, 0.002, 2), [0.096, 0, 0]); for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283 + 0.3; M.add(m.dark, new THREE.CylinderGeometry(0.0075, 0.0075, 0.01, 8), [0.0835, 0.048 * Math.cos(a), 0.048 * Math.sin(a)], [0, 0, Math.PI / 2]); }
    const spin = w.spin = new THREE.Group(); M.build(spin); spin.children.forEach((c) => { c.material.side = c.material === m.rubber || c.material === m.dark || c.material === m.alloy ? THREE.DoubleSide : c.material.side; }); if (s < 0) spin.rotation.y = Math.PI; w.side = s; const yaw = w.yaw = new THREE.Group(); yaw.add(spin); w.add(yaw); return w;
  }
  setPaint(col) {
    if (col === this.col) return; this.col = col; const W = this.hi ? 4096 : 2048, H = this.hi ? 1024 : 512; for (const k of ['mLow', 'mCab']) { const m = this[k]; for (const t of ['map', 'roughnessMap']) m[t]?.dispose(); const [a, b] = (k === 'mLow' ? paintLower : paintCabin)(col, W, H).tex(); m.map = a; m.roughnessMap = m.metalnessMap = b; m.needsUpdate = true; } this.mPaint.color.set(col); this.mPaint.needsUpdate = true;
  }
  setPlate(region) {
    const c = this.plateCv.getContext('2d'), co = region === 'co'; c.fillStyle = co ? '#f3c21b' : '#f6f7f8'; c.fillRect(0, 0, 512, 256); c.lineWidth = 8; c.strokeStyle = co ? '#141414' : '#1d3f77'; c.beginPath(); c.roundRect(10, 10, 492, 236, 26); c.stroke(); c.fillStyle = co ? '#141414' : '#1d3f77'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '800 138px Overpass, "Arial Narrow", sans-serif'; c.fillText(co ? 'CPT 011' : 'CPT 2011', 256, 122, 450); c.font = '700 38px Overpass, sans-serif'; c.fillText(co ? 'BOGOTÁ D.C.' : 'DRIVE SAFELY', 256, 214); this.plateTex.needsUpdate = true;
  }
  // follow the physics: wheels steer, spin and move with the suspension; lamps light up
  update(car, l) {
    this.g.position.y = -0.66;
    car.w.forEach((w, i) => { const q = this.wheels[i]; q.position.set(w.x * 0.992, 0.66 + w.y0 + w.t, w.z); q.yaw.rotation.y = w.front ? -car.steer / 530 * 0.5236 : 0; q.spin.rotation.x = q.side > 0 ? -w.rot : w.rot; });
    const s = (m, v) => { m.opacity = v; m.visible = v > 0; }; s(this.glow.brake, l.brake ? 0.95 : 0); s(this.glow.tail, l.lights ? 0.7 : 0); s(this.glow.rev, l.rev ? 0.8 : 0); s(this.glow.head, l.lights ? 1 : 0); s(this.glow.left, l.left ? 1 : 0); s(this.glow.right, l.right ? 1 : 0); this.brake3.emissiveIntensity = l.brake ? 2 : 0;
  }
}
