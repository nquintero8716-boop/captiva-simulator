// Surfaces for the high-end look: colour, relief and roughness of real materials, all generated here (no photos to download).
import * as THREE from 'three';
import { rng, clamp } from './map.js';

// ---------- height fields that repeat without a seam ----------
const noise = (n, cells, R) => { const g = Float32Array.from({ length: cells * cells }, R), o = new Float32Array(n * n), f = (t) => t * t * (3 - 2 * t); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n * cells, v = y / n * cells, i = u | 0, j = v | 0, a = f(u - i), b = f(v - j), i1 = (i + 1) % cells, j1 = (j + 1) % cells; o[y * n + x] = (g[j * cells + i] * (1 - a) + g[j * cells + i1] * a) * (1 - b) + (g[j1 * cells + i] * (1 - a) + g[j1 * cells + i1] * a) * b; } return o; };
const fbm = (n, c, oct, R) => { const o = new Float32Array(n * n); let s = 0; for (let k = 0, a = 1; k < oct; k++, a *= 0.5, c *= 2) { const q = noise(n, c, R); s += a; for (let i = 0; i < o.length; i++) o[i] += q[i] * a; } for (let i = 0; i < o.length; i++) o[i] /= s; return o; };
// stones pressed into tar: rounded tops at slightly different heights
const stones = (n, cells, R) => {
  const p = Array.from({ length: cells * cells }, () => [R(), R(), 0.45 + 0.55 * R(), R()]), h = new Float32Array(n * n), id = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n * cells, v = y / n * cells, i = u | 0, j = v | 0; let b = 9, q = null; for (let dj = -1; dj < 2; dj++) for (let di = -1; di < 2; di++) { const c = p[((j + dj + cells) % cells) * cells + (i + di + cells) % cells], d = Math.hypot(i + di + c[0] - u, j + dj + c[1] - v) / (0.75 + 0.5 * c[3]); if (d < b) { b = d; q = c; } } h[y * n + x] = Math.sqrt(Math.max(0, 1 - b * b * 1.5)) * q[2]; id[y * n + x] = q[3]; }
  return [h, id];
};
const texture = (d, w, h) => { const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; };
// r, g: slope of the surface. b: height. a: roughness or tone
const relief = (h, a, w, H, k) => { const d = new Uint8Array(w * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) { const i = y * w + x, l = h[y * w + (x + w - 1) % w], r = h[y * w + (x + 1) % w], u = h[((y + H - 1) % H) * w + x], v = h[((y + 1) % H) * w + x]; d[i * 4] = clamp(128 + (l - r) * k, 0, 255); d[i * 4 + 1] = clamp(128 + (u - v) * k, 0, 255); d[i * 4 + 2] = clamp(h[i] * 255, 0, 255); d[i * 4 + 3] = clamp(a[i] * 255, 0, 255); } return texture(d, w, H); };

export function grounds() {
  const R = rng(91), N = 512, mix = (f) => Float32Array.from({ length: N * N }, (_, i) => f(i));
  const [st, id] = stones(N, 74, R), soft = fbm(N, 8, 4, R), fine = fbm(N, 64, 3, R), asphalt = relief(mix((i) => st[i] * 0.72 + soft[i] * 0.28), mix((i) => 0.25 + 0.5 * id[i] + 0.25 * fine[i]), N, N, 300);
  const pores = mix((i) => (fine[i] > 0.71 ? (fine[i] - 0.71) * 5 : 0)), concrete = relief(mix((i) => clamp(0.35 + soft[i] * 0.4 + fine[i] * 0.22 - pores[i], 0, 1)), soft, N, N, 420);
  const b = new Float32Array(N * N); for (let k = 0; k < 15000; k++) { let x = R() * N, y = R() * N; const a = R() * 6.283, l = 10 + R() * 22, z = 0.35 + 0.65 * R(); for (let s = 0; s < l; s++) { const q = z * (0.35 + 0.65 * s / l), i = ((y | 0) + N) % N * N + ((x | 0) + N) % N; if (q > b[i]) b[i] = q; x += Math.cos(a + s * 0.02); y += Math.sin(a + s * 0.02); } } const grass = relief(b, fbm(N, 6, 3, R), N, N, 190);
  const big = fbm(256, 5, 4, R), mid = fbm(256, 16, 3, R), D = new Uint8Array(256 * 256 * 4); for (let i = 0; i < big.length; i++) { D[i * 4] = clamp((big[i] - 0.5) * 2.1 + 0.5, 0, 1) * 255; D[i * 4 + 1] = clamp((mid[i] - 0.5) * 2.2 + 0.5, 0, 1) * 255; D[i * 4 + 3] = 255; } return { asphalt, concrete, grass, noise: texture(D, 256, 256) };
}
// relief and roughness that line up with a painted front: grey canvases, white = high or rough
export function front(w, h, height, rough, k) {
  const C = (f, bg) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = bg; x.fillRect(0, 0, w, h); f(x); return x.getImageData(0, 0, w, h).data; }, a = C(height, '#8c8c8c'), b = C(rough, '#e2e2e2'), n = w * h, H = new Float32Array(n), N = new Uint8Array(n * 4), Q = new Uint8Array(n * 4), R = rng(5); for (let i = 0; i < n; i++) H[i] = a[i * 4] + (a[i * 4] > 100 ? (R() - 0.5) * 10 : 0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, j = ((h - 1 - y) * w + x) * 4, dx = (H[y * w + (x + w - 1) % w] - H[y * w + (x + 1) % w]) * k, dy = (H[((y + 1) % h) * w + x] - H[((y + h - 1) % h) * w + x]) * k, l = 127 / Math.hypot(dx, dy, 1); N[j] = 128 + dx * l; N[j + 1] = 128 + dy * l; N[j + 2] = 128 + l; N[j + 3] = 255; Q[j + 1] = b[i * 4]; Q[j + 3] = 255; }   // canvas rows run down, texture rows up
  return { normalMap: texture(N, w, h), roughnessMap: texture(Q, w, h) };
}
export const FRONTS = {
  f0: { w: 62, h: 74, t: 28, brick: 1, sill: 1, tr: 1 }, f1: { w: 104, h: 66, t: 30, band: 1 }, f2: { w: 118, h: 108, t: 8 }, f3: { w: 54, h: 66, t: 34, sill: 1, tr: 1 },
};
export function facade(o) {
  const S = 1024, q = (c, x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); }, each = (c, f) => { c.scale(S / 512, S / 512); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) f(i * 128 + (128 - o.w) / 2, j * 128 + o.t); };
  return front(S, S, (c) => {
    c.save(); c.scale(S / 512, S / 512); if (o.brick) { c.fillStyle = '#6a6a6a'; for (let y = 0; y < 512; y += 8) { c.fillRect(0, y, 512, 1.2); for (let x = (y / 8 % 2) * 9; x < 512; x += 18) c.fillRect(x, y, 1.2, 8); } } if (o.band) { c.fillStyle = '#c4c4c4'; for (let j = 0; j < 4; j++) c.fillRect(0, j * 128 + 120, 512, 8); } c.restore();
    each(c, (x, y) => { c.fillStyle = '#b4b4b4'; q(c, x - 5, y - 5, o.w + 10, o.h + 10, 4); c.fillStyle = '#404040'; q(c, x, y, o.w, o.h, 2); c.fillStyle = '#8a8a8a'; c.fillRect(x + o.w / 2 - 2, y, 4, o.h); if (o.tr) c.fillRect(x, y + o.h * 0.3, o.w, 3.5); if (o.sill) { c.fillStyle = '#eeeeee'; q(c, x - 9, y + o.h + 5, o.w + 18, 7, 2); } });
  }, (c) => { each(c, (x, y) => { c.fillStyle = '#7a7a7a'; q(c, x - 5, y - 5, o.w + 10, o.h + 10, 4); c.fillStyle = '#0a0a0a'; q(c, x, y, o.w, o.h, 2); c.fillStyle = '#7a7a7a'; c.fillRect(x + o.w / 2 - 2, y, 4, o.h); if (o.tr) c.fillRect(x, y + o.h * 0.3, o.w, 3.5); }); }, 0.028);
}
export const shop = () => { const q = (c, X, Y, W, H, r) => { c.beginPath(); c.roundRect(X, Y, W, H, r); c.fill(); }; return front(2048, 512, (c) => { for (let i = 0; i < 8; i++) { const x = i * 256; c.fillStyle = '#d8d8d8'; q(c, x + 9, 40, 238, 92, 14); c.fillStyle = '#b0b0b0'; q(c, x + 12, 142, 232, 356, 8); c.fillStyle = '#505050'; q(c, x + 20, 150, 138, 300, 5); q(c, x + 168, 150, 68, 344, 5); c.fillStyle = '#cccccc'; q(c, x + 174, 310, 6, 56, 3); } }, (c) => { for (let i = 0; i < 8; i++) { const x = i * 256; c.fillStyle = '#686868'; q(c, x + 9, 40, 238, 92, 14); c.fillStyle = '#5a5a5a'; q(c, x + 12, 142, 232, 356, 8); c.fillStyle = '#0c0c0c'; q(c, x + 20, 150, 138, 300, 5); q(c, x + 168, 150, 68, 344, 5); } }, 0.02); };
