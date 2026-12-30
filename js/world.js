// Everything you see outside the car. Nearly all of it never moves, so it is merged into a few big pieces to keep the FPS up.
import * as THREE from 'three';
import * as M from './map.js';
import { drawSigns, uvOf } from './signs.js';
import { Life } from './life.js';
import { Traffic } from './traffic.js';
import { Fleet } from './fleet.js';
import { rbox } from './captiva.js';
const { hill, hwPos, HW, lerp, smooth } = M;
const canvas = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); return c; };
const tex = (c, rep = true) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 6; return t; };

// ---------- mesh builder ----------
class Builder {
  constructor() { this.b = new Map(); this.xf = null; }
  at(x, y, z, yaw) { this.xf = [x, y, z, Math.cos(yaw), Math.sin(yaw)]; }
  bucket(mat, x, z) { const k = mat + '|' + Math.floor(x / 250) + '|' + Math.floor(z / 250); let b = this.b.get(k); if (!b) this.b.set(k, b = { mat, p: [], n: [], u: [], c: [] }); return b; }
  tri(mat, pts, uv, col, key) {
    if (this.xf) { const [X, Y, Z, c, s] = this.xf; pts = pts.map(([x, y, z]) => [X + x * c + z * s, Y + y, Z - x * s + z * c]); }
    const [a, b, c] = pts, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
    const B = this.bucket(mat, (key || a)[0], (key || a)[2]);
    const idx = pts.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2];
    for (const i of idx) { B.p.push(...pts[i]); B.n.push(nx / l, ny / l, nz / l); const t = uv ? uv[i] : [pts[i][0] / 6, pts[i][2] / 6]; B.u.push(t[0], t[1]); const k = Array.isArray(col[0]) ? col[i] : col; B.c.push(k[0], k[1], k[2]); }
  }
  box(mat, x0, x1, y0, y1, z0, z1, col, bottom) {
    const q = (...p) => this.tri(mat, p, null, col);
    q([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); q([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
    q([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]); q([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    q([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]); if (bottom) q([x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1]);
  }
  tube(mat, x, z, y0, y1, r0, r1, n, col) { for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b); this.tri(mat, [[x + ca * r0, y0, z + sa * r0], [x + ca * r1, y1, z + sa * r1], [x + cb * r1, y1, z + sb * r1], [x + cb * r0, y0, z + sb * r0]], null, col); } }
  // any three.js geometry, coloured and merged with the rest
  geo(mat, g, [x, y, z], yaw, c, key, rx = 0) {
    const e = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, yaw || 0, 0, 'YXZ')).setPosition(x, y, z), n = new THREE.Matrix3().getNormalMatrix(e), h = g.index ? g.toNonIndexed() : g, p = h.attributes.position, q = h.attributes.normal, u = h.attributes.uv, B = this.bucket(mat, (key || [x, 0, z])[0], (key || [x, 0, z])[2]), v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(e); B.p.push(v.x, v.y, v.z); v.fromBufferAttribute(q, i).applyMatrix3(n).normalize(); B.n.push(v.x, v.y, v.z); B.u.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0); B.c.push(c[0], c[1], c[2]); }
  }
  build(mats, scene) {
    for (const b of this.b.values()) {
      const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.BufferAttribute(new Float32Array(a), n);
      g.setAttribute('position', f(b.p, 3)); g.setAttribute('normal', f(b.n, 3)); g.setAttribute('uv', f(b.u, 2)); g.setAttribute('color', f(b.c, 3)); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mats[b.mat].m); m.castShadow = !!mats[b.mat].cast; m.receiveShadow = !!mats[b.mat].recv; m.matrixAutoUpdate = false; m.renderOrder = mats[b.mat].order || 0; scene.add(m); (this.out ||= {})[b.mat] = [...(this.out[b.mat] || []), m];
    }
  }
}
const col = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const W3 = [1, 1, 1], WHITE = col('#e9e9e2'), YELLOW = col('#e5ab1c'), CONC = col('#b9b6ad'), CURB = col('#cfccc2'), STEEL = col('#9aa0a4'), DARK = col('#2b2e31');

export class World {
  constructor(scene, hq, gl) {
    this.scene = scene; this.gl = gl; this.hq = hq; this.t = 0; this.shade = 1; this.sunDir = new THREE.Vector3(-250, 270, 70).normalize();
    const R = M.rng(7), noise = (base, amp, n, spots) => tex(canvas(256, 256, (c, w, h) => {
      c.fillStyle = base; c.fillRect(0, 0, w, h); const d = c.getImageData(0, 0, w, h); for (let i = 0; i < d.data.length; i += 4) { const k = (R() - 0.5) * amp; d.data[i] += k; d.data[i + 1] += k; d.data[i + 2] += k; } c.putImageData(d, 0, 0);
      for (let i = 0; i < n; i++) { c.fillStyle = spots[(R() * spots.length) | 0]; c.beginPath(); c.ellipse(R() * w, R() * h, 4 + R() * 26, 3 + R() * 12, R() * 3, 0, 7); c.fill(); }
    }));
    // road surface: 24 m of asphalt with patches, cracks and stains before it repeats
    const N = hq ? 2048 : 1024, road = tex(canvas(N, N, (c) => {
      const k = N / 1024; c.fillStyle = '#66686a'; c.fillRect(0, 0, N, N); for (let i = 0; i < 70; i++) { const x = R() * N, y = R() * N, r = (40 + R() * 150) * k, g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, R() < 0.5 ? 'rgba(40,41,43,.13)' : 'rgba(140,140,136,.12)'); g.addColorStop(1, 'rgba(90,90,90,0)'); c.fillStyle = g; for (const u of [-N, 0, N]) for (const v of [-N, 0, N]) { c.setTransform(1, 0, 0, 1, u, v); c.fillRect(x - r, y - r, 2 * r, 2 * r); } c.setTransform(1, 0, 0, 1, 0, 0); }
      for (let i = 0; i < 5; i++) { c.fillStyle = `rgba(54,55,58,${0.20 + R() * 0.16})`; c.beginPath(); c.roundRect(R() * N * 0.8, R() * N * 0.8, (50 + R() * 120) * k, (40 + R() * 90) * k, 9 * k); c.fill(); }
      const d = c.getImageData(0, 0, N, N); for (let i = 0; i < d.data.length; i += 4) { const v = (R() - 0.5) * 44 + (R() < 0.02 ? 34 : 0); d.data[i] += v; d.data[i + 1] += v; d.data[i + 2] += v; } c.putImageData(d, 0, 0);
      for (let i = 0; i < 9; i++) { let x = R() * N, y = R() * N; const a = R() * 6.28; for (let j = 0; j < 46; j++) { const b = a + (R() - 0.5) * 2.1, l = (2 + R() * 5) * k; c.beginPath(); c.moveTo(x, y); x += Math.cos(b) * l; y += Math.sin(b) * l; c.lineTo(x, y); c.strokeStyle = `rgba(34,35,37,${0.25 + R() * 0.4})`; c.lineWidth = (0.6 + R() * 1.1) * k; c.stroke(); } }
      for (let i = 0; i < 26; i++) { const x = R() * N, y = R() * N, r = (3 + R() * 7) * k; c.fillStyle = 'rgba(24,25,27,.14)'; c.beginPath(); c.ellipse(x, y, r, r * (0.5 + R() * 0.5), R() * 3, 0, 7); c.fill(); }
    })); road.repeat.set(0.25, 0.25);
    const leafT = tex(canvas(256, 256, (c) => { for (let i = 0; i < 210; i++) { const a = R() * 6.283, q = Math.sqrt(R()) * 108, x = 128 + Math.cos(a) * q, y = 128 + Math.sin(a) * q * 0.92, l = 0.5 + 0.5 * R() - (y - 128) / 520; c.save(); c.translate(x, y); c.rotate(R() * 6.28); c.fillStyle = `rgb(${128 * l + 50 | 0},${150 * l + 50 | 0},${72 * l + 34 | 0})`; c.beginPath(); c.ellipse(0, 0, 13 + R() * 6, 5.5 + R() * 2.5, 0, 0, 7); c.fill(); c.strokeStyle = 'rgba(30,50,20,.3)'; c.lineWidth = 1; c.beginPath(); c.moveTo(-11, 0); c.lineTo(11, 0); c.stroke(); c.restore(); } }), false);
    const wearT = tex(canvas(128, 8, (c) => { for (let x = 0; x < 128; x++) { const u = x / 128 * 3.5, d = Math.min(Math.abs(u - 0.97), Math.abs(u - 2.53)); c.fillStyle = `rgba(18,18,20,${0.34 * Math.exp(-((d / 0.28) ** 2)) + 0.12 * Math.exp(-(((u - 1.75) / 0.35) ** 2))})`; c.fillRect(x, 0, 1, 8); } }), false);
    const Wn = hq ? 1024 : 512, facade = (wall, glass, frame, o) => { const lit = canvas(Wn, Wn, (c, w) => { c.fillStyle = '#000'; c.fillRect(0, 0, w, w); }).getContext('2d'); lit.scale(Wn / 512, Wn / 512); const map = tex(canvas(Wn, Wn, (c) => {
      c.scale(Wn / 512, Wn / 512); c.fillStyle = wall; c.fillRect(0, 0, 512, 512); if (o.brick) { for (let y = 0; y < 512; y += 8) { for (let x = (y / 8 % 2) * 9 - 9; x < 512; x += 18) { c.fillStyle = `rgba(${R() < 0.5 ? '0,0,0' : '255,225,200'},${R() * 0.12})`; c.fillRect(x, y, 18, 8); } } c.fillStyle = 'rgba(225,215,200,.16)'; for (let y = 0; y < 512; y += 8) { c.fillRect(0, y, 512, 1.2); for (let x = (y / 8 % 2) * 9; x < 512; x += 18) c.fillRect(x, y, 1.2, 8); } }
      for (let i = 0; i < 60; i++) { const x = R() * 512, g = c.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, 'rgba(0,0,0,.07)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(x, R() * 300, 2 + R() * 9, 200); }   // rain streaks on the wall
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        const x = i * 128 + (128 - o.w) / 2, y = j * 128 + o.t, q = (a, X, Y, W, H, r) => { a.beginPath(); a.roundRect(X, Y, W, H, r); a.fill(); }; c.fillStyle = 'rgba(0,0,0,.22)'; q(c, x - 5, y - 3, o.w + 12, o.h + 12, 5); c.fillStyle = frame; q(c, x - 5, y - 5, o.w + 10, o.h + 10, 4);
        const g = c.createLinearGradient(x, y, x + o.w * 0.7, y + o.h), l = R() * 0.3; g.addColorStop(0, glass[0]); g.addColorStop(0.35 + l, glass[1]); g.addColorStop(0.42 + l, glass[0]); g.addColorStop(1, glass[2]); c.fillStyle = g; q(c, x, y, o.w, o.h, 2);
        const cur = R() < 0.5, on = R() < 0.42, W = o.w * (0.28 + R() * 0.4), warm = ['#ffcf8a', '#ffe2b0', '#f6d9a0', '#cfe4ff'][(R() * 4) | 0]; if (on) { lit.fillStyle = warm; lit.globalAlpha = 0.5 + R() * 0.5; q(lit, x, y, o.w, o.h, 2); lit.globalAlpha = 1; } if (cur) { c.fillStyle = `rgba(238,232,216,${0.35 + R() * 0.35})`; if (o.blind) c.fillRect(x, y, o.w, o.h * (0.25 + R() * 0.4)); else c.fillRect(R() < 0.5 ? x : x + o.w - W, y, W, o.h); }
        c.fillStyle = 'rgba(0,0,0,.28)'; c.fillRect(x, y, o.w, 5); c.fillRect(x, y, 3, o.h); c.fillStyle = lit.fillStyle = frame; c.fillRect(x + o.w / 2 - 2, y, 4, o.h); lit.fillStyle = '#000'; lit.fillRect(x + o.w / 2 - 2, y, 4, o.h); if (o.tr) { c.fillRect(x, y + o.h * 0.3, o.w, 3.5); lit.fillRect(x, y + o.h * 0.3, o.w, 3.5); }
        if (o.sill) { c.fillStyle = '#d8d2c6'; q(c, x - 9, y + o.h + 5, o.w + 18, 7, 2); c.fillStyle = 'rgba(0,0,0,.3)'; c.fillRect(x - 7, y + o.h + 12, o.w + 14, 4); }
      }
      if (o.band) { c.fillStyle = o.band; for (let j = 0; j < 4; j++) { c.fillRect(0, j * 128 + 120, 512, 8); c.fillStyle = 'rgba(0,0,0,.2)'; c.fillRect(0, j * 128 - 1, 512, 3); c.fillStyle = o.band; } }
    })); return { map, emissiveMap: tex(lit.canvas), emissive: '#ffffff', emissiveIntensity: 0 }; };
    this.shopCv = canvas(2048, 512, () => {}); this.shopLit = canvas(1024, 256, () => {}); this.shopTex = tex(this.shopCv); this.shopEm = tex(this.shopLit);
    const signCv = document.createElement('canvas'); signCv.width = signCv.height = 2048; this.signCv = signCv; this.signTex = tex(signCv, false); this.backCv = document.createElement('canvas'); this.backCv.width = this.backCv.height = 1024; this.backTex = tex(this.backCv, false);
    const L = (o) => new THREE.MeshLambertMaterial({ vertexColors: true, ...o }), off = (n) => ({ polygonOffset: true, polygonOffsetFactor: n, polygonOffsetUnits: n * 2 });
    this.mats = {
      grass: { m: L({ map: (() => { const t = tex(canvas(512, 512, (c) => { c.fillStyle = '#7f9350'; c.fillRect(0, 0, 512, 512); for (let i = 0; i < 90; i++) { c.fillStyle = R() < 0.5 ? 'rgba(84,112,48,.20)' : 'rgba(158,156,92,.16)'; c.beginPath(); c.ellipse(R() * 512, R() * 512, 8 + R() * 50, 6 + R() * 30, R() * 3, 0, 7); c.fill(); } for (let i = 0; i < 9000; i++) { const x = R() * 512, y = R() * 512, l = R(); c.strokeStyle = `rgba(${70 + l * 110 | 0},${96 + l * 100 | 0},${36 + l * 60 | 0},.55)`; c.lineWidth = 1; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (R() - 0.5) * 5, y - 3 - R() * 5); c.stroke(); } })); t.repeat.set(0.8, 0.8); return t; })(), ...off(4) }), recv: 1 },
      asphalt: { m: L({ map: road, ...off(2) }), recv: 1 },
      concrete: { m: L({ map: tex(canvas(512, 512, (c) => { c.fillStyle = '#d6d3cb'; c.fillRect(0, 0, 512, 512); for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(${R() < 0.5 ? '90,88,82' : '250,248,240'},.07)`; c.beginPath(); c.ellipse(R() * 512, R() * 512, 10 + R() * 60, 8 + R() * 40, R() * 3, 0, 7); c.fill(); } const d = c.getImageData(0, 0, 512, 512); for (let i = 0; i < d.data.length; i += 4) { const v = (R() - 0.5) * 22; d.data[i] += v; d.data[i + 1] += v; d.data[i + 2] += v; } c.putImageData(d, 0, 0); c.strokeStyle = 'rgba(70,68,62,.42)'; c.lineWidth = 2.5; for (let i = 0; i <= 512; i += 128) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, 512); c.moveTo(0, i); c.lineTo(512, i); c.stroke(); } })), ...off(1) }), recv: 1 },
      mark: { m: L({ ...off(-2) }), recv: 1, order: 1 },
      wear: { m: L({ map: wearT, transparent: true, depthWrite: false, ...off(-1) }), recv: 1, order: 1 },
      plain: { m: L({}), cast: 1, recv: 1 },
      leaf: { m: L({ map: leafT, alphaTest: 0.42, side: THREE.DoubleSide }), cast: 1 },
      f0: { m: L(facade('#a5583f', ['#3b4a58', '#9bb4c6', '#232e38'], '#ece6da', { w: 62, h: 74, t: 28, brick: 1, sill: 1, blind: 1, tr: 1 })), cast: 1, recv: 1 },
      f1: { m: L(facade('#b9b4a8', ['#2c3f4e', '#8fabbd', '#1f2c38'], '#6e7172', { w: 104, h: 66, t: 30, band: '#8f8b80' })), cast: 1, recv: 1 },
      f2: { m: L(facade('#4e5d69', ['#456c87', '#b9d8ea', '#2c4a5c'], '#34404a', { w: 118, h: 108, t: 8 })), cast: 1, recv: 1 },
      f3: { m: L(facade('#e9e2d3', ['#33424d', '#8da3b1', '#222c34'], '#6a4a33', { w: 54, h: 66, t: 34, sill: 1, blind: 1, tr: 1 })), cast: 1, recv: 1 },
      shop: { m: L({ map: this.shopTex, emissive: '#ffffff', emissiveMap: this.shopEm, emissiveIntensity: 0 }), cast: 1, recv: 1 },
      sign: { m: L({ map: this.signTex, alphaTest: 0.5, emissive: '#ffffff', emissiveMap: this.signTex, emissiveIntensity: 0.28 }) },
      signback: { m: L({ map: this.backTex, alphaTest: 0.5 }) },
    };
    this.region = null;
    const B = this.B = new Builder();
    this.terrain(B); this.yard(B); this.streets(B); this.highway(B); this.buildings(B); this.furniture(B); this.wear(B);
    this.life = new Life(this, B); B.build(this.mats, scene); this.B = null;
    this.lights(hq); this.lamps(); this.cones(); this.life.start(); this.traffic = new Traffic(hq ? 52 : 30, 1 + (Math.random() * 1e5 | 0)); this.fleet = new Fleet(this, this.traffic); this.setSky('day', false);
  }
  setRegion(r) { if (r === this.region) return; this.region = r; this.traffic.region(r); this.shops(r); drawSigns(this.signCv, r); this.signTex.needsUpdate = true; const c = this.backCv.getContext('2d'); c.globalCompositeOperation = 'copy'; c.drawImage(this.signCv, 0, 0, 1024, 1024); c.globalCompositeOperation = 'source-in'; c.fillStyle = '#8d9397'; c.fillRect(0, 0, 1024, 1024); this.backTex.needsUpdate = true; }

  rect(B, mat, x0, x1, z0, z1, y, c, sx = 4, sz = 4, uv) {
    const nx = Math.max(1, Math.ceil((x1 - x0) / sx)), nz = Math.max(1, Math.ceil((z1 - z0) / sz));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const a = lerp(x0, x1, i / nx), b = lerp(x0, x1, (i + 1) / nx), e = lerp(z0, z1, j / nz), f = lerp(z0, z1, (j + 1) / nz), P = (x, z) => [x, hill(x, z) + y, z];
      B.tri(mat, [P(a, e), P(a, f), P(b, f), P(b, e)], uv, c);
    }
  }
  terrain(B) {
    const xs = [-1500, -1200, -1000, -900, -800, -720, -660, -600, -540, -480], zs = [-1300, -1000, -850, -750, -650, -580, -520, -460, -420, -380];
    for (let x = -430; x < -245; x += 12) xs.push(x); for (let x = -245; x <= 245; x += 35) xs.push(x); for (let x = 257; x <= 430; x += 12) xs.push(x); xs.push(480, 540, 600, 660, 720, 800, 900, 1000, 1200, 1500);
    for (let z = -345; z < -165; z += 10) zs.push(z); for (let z = -165; z < 0; z += 7.5) zs.push(z); for (let z = 0; z <= 165; z += 33) zs.push(z); zs.push(210, 270, 330, 380, 420, 460, 520, 580, 650, 750, 850, 1000, 1300);
    const y = (x, z) => { const d = M.hwInv(x, z).d, out = d > 25 ? smooth(25, 420, d) : 0; return hill(x, z) - 0.1 + out * (24 + 34 * Math.sin(x * 0.006 + 1) * Math.cos(z * 0.007) + 22 * Math.sin((x - z) * 0.011)); };
    const c = (x, z) => { const k = 0.82 + 0.2 * Math.sin(x * 0.03 + 2 * Math.sin(z * 0.021)) * Math.cos(z * 0.037); return [k * 0.90, k * 0.90, k * 0.80]; };
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
      const a = xs[i], b = xs[i + 1], e = zs[j], f = zs[j + 1];
      if (a >= -245 && b <= 245 && e >= -165 && f <= 165) continue;
      const q = [[a, e], [a, f], [b, f], [b, e]]; B.tri('grass', q.map(([x, z]) => [x, y(x, z), z]), null, q.map(([x, z]) => c(x, z)));
    }
  }
  yard(B) {
    const Y = M.YARD, y = (x, z) => { const d = Math.hypot(x - Y.x, z - Y.z); return -0.1 + smooth(90, 620, d) * (30 + 26 * Math.sin(x * 0.008 + 2) * Math.cos(z * 0.006)); }, xs = [-1500, -1000, -700, -500, -380, -280, -200, -140, -90, -60, -34, 34, 60, 90, 140, 200, 280, 380, 500, 700, 1000, 1500], zs = [-1250, -1000, -700, -500, -380, -280, -200, -140, -90, -60, -30, -12, 12, 30, 60, 90, 140, 200, 280, 380, 500, 700, 1000, 1500].map((v) => v + Y.z);
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) { const a = xs[i], b = xs[i + 1], e = zs[j], f = zs[j + 1]; B.tri('grass', [[a, y(a, e), e], [a, y(a, f), f], [b, y(b, f), f], [b, y(b, e), e]], null, [0.86, 0.88, 0.78]); }
    this.rect(B, 'asphalt', Y.x - Y.hx, Y.x + Y.hx, Y.z - Y.hz, Y.z + Y.hz, 0, W3, 11, 8); for (const b of Y.bays) { for (const s of [-1, 1]) this.rect(B, 'mark', b.x + s * Y.bw / 2 - 0.05, b.x + s * Y.bw / 2 + 0.05, b.z - Y.bl / 2, b.z + Y.bl / 2, 0.02, WHITE); const k = b.z - b.open * Y.bl / 2; this.rect(B, 'mark', b.x - Y.bw / 2, b.x + Y.bw / 2, k - 0.05, k + 0.05, 0.02, WHITE); }
    for (const h of M.hedges) for (let k = Math.max(1, Math.round(Math.max(h.hx, h.hz) / 1.1)), i = 0; i < k; i++) { const t = (i + 0.5) / k * 2 - 1, X = h.hx > h.hz, q = this.hq ? 1 : 0; B.geo('plain', (this.hedge ||= rbox(1, 1, 1, 0.3, 2)).clone().scale(X ? h.hx * 2 / k + 0.12 : 0.8, 1.15, X ? 0.8 : h.hz * 2 / k + 0.12), [h.x + (X ? t * h.hx : 0), 0.52 + 0.04 * Math.sin(i * 2.4), h.z + (X ? 0 : t * h.hz)], 0, [0.10 + 0.02 * Math.sin(i * 1.7), 0.21 + 0.03 * Math.sin(i * 2.9), 0.06]); }
  }
  // the marked space of the parking test
  mark(t, ok) {
    if (!this.spot) {
      const r = (w, h, q, S = new THREE.Shape()) => { S.moveTo(-w + q, -h); S.lineTo(w - q, -h); S.quadraticCurveTo(w, -h, w, -h + q); S.lineTo(w, h - q); S.quadraticCurveTo(w, h, w - q, h); S.lineTo(-w + q, h); S.quadraticCurveTo(-w, h, -w, h - q); S.lineTo(-w, -h + q); S.quadraticCurveTo(-w, -h, -w + q, -h); return S; }, a = r(1.38, 2.62, 0.35); a.holes.push(r(1.2, 2.44, 0.26, new THREE.Path()));
      const P = canvas(256, 256, (c) => { c.fillStyle = '#fff'; c.beginPath(); c.roundRect(28, 28, 200, 200, 44); c.fill(); c.globalCompositeOperation = 'destination-out'; c.font = '900 170px Overpass, Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('P', 128, 140); }), o = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 };
      this.spotM = [new THREE.MeshBasicMaterial({ ...o, opacity: 0.95 }), new THREE.MeshBasicMaterial({ ...o, opacity: 0.8, map: tex(P, false) }), new THREE.MeshBasicMaterial({ ...o, opacity: 0.3 })]; const g = this.spot = new THREE.Group(), fr = new THREE.Mesh(new THREE.ShapeGeometry(a, 6).rotateX(-Math.PI / 2), this.spotM[0]), pl = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2), this.spotM[1]); const fi = new THREE.Mesh(new THREE.ShapeGeometry(r(1.2, 2.44, 0.26), 6).rotateX(-Math.PI / 2), this.spotM[2]); fr.renderOrder = pl.renderOrder = fi.renderOrder = 3; g.add(fi, fr, pl); this.scene.add(g);
    }
    this.spot.visible = !!t; if (!t) return; this.spot.position.set(t.x, 0.035, t.z); this.spot.rotation.y = t.open < 0 ? Math.PI : 0; for (const m of this.spotM) m.color.set(ok ? '#25c46a' : '#2f86ff');
  }
  // the sun's shadows are drawn once for a whole area: the city, or the training yard
  shadowOver(yard) { const s = this.sun, x = yard ? M.YARD.x : 0, z = yard ? M.YARD.z : 0; this.inYard = !!yard; s.target.position.set(x, 0, z); s.target.updateMatrixWorld(); s.position.copy(this.sunDir).multiplyScalar(420); s.position.x += x; s.position.z += z; const c = s.shadow.camera, k = yard ? 0.28 : 1; c.left = -300 * k; c.right = 300 * k; c.top = 230 * k; c.bottom = -230 * k; c.updateProjectionMatrix(); s.shadow.needsUpdate = true; }
  streets(B) {
    this.rect(B, 'asphalt', -245, 245, -165, 165, 0, W3, 35, 5);
    for (const s of [-1, 1]) this.rect(B, 'asphalt', s < 0 ? -M.AVE_END : 245, s < 0 ? -245 : M.AVE_END, -M.AVE, M.AVE, 0, W3, 24, 14.4);
    // sidewalks and blocks
    const contour = (s, inset, step) => {
      const r = Math.max(0.01, s.r - inset), x0 = s.x0 + inset, x1 = s.x1 - inset, z0 = s.z0 + inset, z1 = s.z1 - inset, out = [], side = (a, b, n) => { for (let i = 0; i < n; i++) out.push([lerp(a[0], b[0], i / n), lerp(a[1], b[1], i / n)]); };
      const nx = Math.ceil((s.x1 - s.x0 - 2 * s.r) / step), nz = Math.ceil((s.z1 - s.z0 - 2 * s.r) / step), arc = (cx, cz, a) => { for (let i = 0; i < 6; i++) { const t = a + i / 6 * Math.PI / 2; out.push([cx + r * Math.cos(t), cz + r * Math.sin(t)]); } };
      arc(x1 - r, z0 + r, -Math.PI / 2); side([x1, z0 + r], [x1, z1 - r], nz); arc(x1 - r, z1 - r, 0); side([x1 - r, z1], [x0 + r, z1], nx); arc(x0 + r, z1 - r, Math.PI / 2); side([x0, z1 - r], [x0, z0 + r], nz); arc(x0 + r, z0 + r, Math.PI); side([x0 + r, z0], [x1 - r, z0], nx);
      return out;
    };
    const P = (p, y) => [p[0], hill(p[0], p[1]) + y, p[1]];
    for (const s of M.slabs) {
      const lot = s.use === 'lot', step = lot ? 1 : 4, w = s.kind === 'block' ? 3 : (Math.min(s.x1 - s.x0, s.z1 - s.z0) / 2 - 0.02);
      const o = contour(s, 0, step), k = contour(s, 0.18, step), i = contour(s, w, step), n = o.length;
      const cut = (p) => lot && M.ramps.some((r) => p[0] > r.x0 - 0.3 && p[0] < r.x1 + 0.3 && p[1] > r.z0 - 0.3 && p[1] < r.z1 + 0.3);
      for (let a = 0; a < n; a++) {
        const b = (a + 1) % n, mid = [(o[a][0] + o[b][0]) / 2, (o[a][1] + o[b][1]) / 2]; if (cut(mid)) continue;
        B.tri('concrete', [P(o[b], -0.02), P(o[a], -0.02), P(o[a], 0.15), P(o[b], 0.15)], [[0, 0], [1, 0], [1, .1], [0, .1]], CURB);
        B.tri('concrete', [P(o[b], 0.15), P(o[a], 0.15), P(k[a], 0.15), P(k[b], 0.15)], null, CURB);
        B.tri('concrete', [P(k[b], 0.15), P(k[a], 0.15), P(i[a], 0.15), P(i[b], 0.15)], null, CONC);
        if (lot) B.tri('concrete', [P(i[a], 0), P(i[b], 0), P(i[b], 0.15), P(i[a], 0.15)], [[0, 0], [1, 0], [1, .1], [0, .1]], CURB);
      }
      if (s.kind === 'block' && !lot) { const g = s.use === 'park' || s.use === 'houses'; this.rect(B, g ? 'grass' : 'concrete', s.x0 + 2.9, s.x1 - 2.9, s.z0 + 2.9, s.z1 - 2.9, 0.13, g ? W3 : col('#a5a198'), 40, 6); }
    }
    for (const r of M.ramps) for (let i = 0; i < 12; i++) {
      const x = r.axis === 'x', a0 = (x ? r.x0 : r.z0) - 1, a1 = (x ? r.x1 : r.z1) + 1, a = lerp(a0, a1, i / 12), b = lerp(a0, a1, (i + 1) / 12), mx = (r.x0 + r.x1) / 2, mz = (r.z0 + r.z1) / 2;
      const h = (q) => Math.max(0, x ? M.driveway(q, mz) : M.driveway(mx, q)) * 0.15 + 0.012;
      B.tri('concrete', x ? [[a, h(a), r.z0], [a, h(a), r.z1], [b, h(b), r.z1], [b, h(b), r.z0]] : [[r.x0, h(a), a], [r.x0, h(b), b], [r.x1, h(b), b], [r.x1, h(a), a]], null, col('#a9a69d'));
    }
    // markings
    const m = (x0, x1, z0, z1, c = WHITE) => this.rect(B, 'mark', x0, x1, z0, z1, 0.02, c, 60, 4);
    const X = M.SX, gapX = X.map((x) => [x - 9.5, x + 9.5]);
    const runX = (z0, z1, c, dash, from, to, pad = 0) => { let segs = [[from, to]]; for (const [a, b] of gapX) segs = segs.flatMap(([p, q]) => (b <= p || a >= q ? [[p, q]] : [[p, a - pad], [b + pad, q]])).filter(([p, q]) => q - p > 0.5); for (const [p, q] of segs) if (!dash) m(p, q, z0, z1, c); else for (let x = p; x + 3 < q; x += 9) m(x, x + 3, z0, z1, c); };
    runX(-0.21, -0.08, YELLOW, 0, -590, 590); runX(0.08, 0.21, YELLOW, 0, -590, 590); runX(3.55, 3.67, WHITE, 1, -590, 590); runX(-3.67, -3.55, WHITE, 1, -590, 590);
    for (const z of [-160, 160]) runX(z - 0.07, z + 0.07, YELLOW, 1, -236, 236);
    for (const x of X) {
      for (const [a, b] of [[-152, -12.5], [12.5, 152]]) for (let z = a; z + 3 < b; z += 7) if (!M.bumps.some((q) => q.x === x && Math.abs(q.z - z - 1.5) < 3)) m(x - 0.07, x + 0.07, z, z + 3, YELLOW);
      for (const s of [-1, 1]) {
        for (let z = -6.4; z < 6.6; z += 1.1) m(x + s * 7.6 - 1.3, x + s * 7.6 + 1.3, z, z + 0.55);            // crosswalks
        for (let q = -4.3; q < 4.4; q += 1.1) m(x + q, x + q + 0.55, s * 9.8 - 1.3, s * 9.8 + 1.3);
        m(x + (s < 0 ? -10.1 : 9.7), x + (s < 0 ? -9.7 : 10.1), s < 0 ? 0.4 : -7, s < 0 ? 7 : -0.4);        // stop lines
        m(x + (s > 0 ? 0.3 : -4.8), x + (s > 0 ? 4.8 : -0.3), s * 12 - 0.2, s * 12 + 0.2);
        m(x + (s > 0 ? -4.8 : 0.3), x + (s > 0 ? -0.3 : 4.8), s * 153.4 - 0.2, s * 153.4 + 0.2);
      }
    }
    for (const b of M.bumps) for (let i = 0; i < 8; i++) for (let k = 0; k < 12; k++) {
      const z = (q) => b.z - 0.9 + 1.8 * q / 8, h = (q) => M.hill(b.x, z(q)) + 0.0375 * (1 + Math.cos(Math.PI * (z(q) - b.z) / 0.9)) + 0.015, x = (q) => b.x - 4.8 + 9.6 * q / 12;
      B.tri('mark', [[x(k), h(i), z(i)], [x(k), h(i + 1), z(i + 1)], [x(k + 1), h(i + 1), z(i + 1)], [x(k + 1), h(i), z(i)]], null, (k % 2) ? YELLOW : DARK);
    }
    // car park lines
    for (const b of M.bays) { for (const s of [-1, 1]) m(b.x + s * 1.3 - 0.05, b.x + s * 1.3 + 0.05, b.z - 2.5, b.z + 2.5); }
    for (const z of [29.9, 47.8]) m(100.2, 219.8, z - 0.05, z + 0.05);
    for (const [x, z] of [[94, 40], [226, 40], [94, 26], [226, 26]]) this.arrow(B, x, z);
  }
  // names over the shop windows, in the language of the region
  shops(r) {
    const co = r === 'co', R = M.rng(3), names = co ? ['Café Luna', 'Panadería', 'Farmacia', 'Librería', 'Flores', 'Ferretería', 'Óptica Sol', 'Heladería'] : ['Luna Coffee', 'Bakery', 'Pharmacy', 'Books', 'Flowers', 'Hardware', 'Sun Optics', 'Ice Cream'], A = ['#5b2f22', '#b9812a', '#1d7a4d', '#27466b', '#a33f63', '#c1541f', '#2b5f78', '#e6dcc6'], FN = ['italic 700', '800', '700', '600', 'italic 600', '900', '600', '800'], c = this.shopCv.getContext('2d'), e = this.shopLit.getContext('2d'); c.fillStyle = '#847d72'; c.fillRect(0, 0, 2048, 512); e.setTransform(0.5, 0, 0, 0.5, 0, 0); e.fillStyle = '#000'; e.fillRect(0, 0, 2048, 512);
    for (let i = 0; i < 8; i++) { const x = i * 256, q = (a, X, Y, W, H, r) => { a.beginPath(); a.roundRect(X, Y, W, H, r); a.fill(); }; c.fillStyle = i % 2 ? '#6f685e' : '#93897b'; c.fillRect(x, 0, 256, 512); c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(x, 0, 3, 512); c.fillStyle = A[i]; q(c, x + 9, 40, 238, 92, 14); c.fillStyle = 'rgba(255,255,255,.12)'; q(c, x + 9, 40, 238, 34, 14); c.fillStyle = i === 7 ? '#8c2f3f' : '#fff7e6'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `${FN[i]} 52px Overpass, Arial, sans-serif`; c.fillText(names[i], x + 128, 91, 214); e.fillStyle = '#ffe9c4'; e.textAlign = 'center'; e.textBaseline = 'middle'; e.font = c.font; e.fillText(names[i], x + 128, 91, 214);
      c.fillStyle = '#2a2c2e'; q(c, x + 12, 142, 232, 356, 8); const g = c.createLinearGradient(x, 150, x + 200, 500); g.addColorStop(0, '#5f7078'); g.addColorStop(0.4, '#b2c2c8'); g.addColorStop(0.47, '#6b6a5e'); g.addColorStop(1, '#4b463c'); c.fillStyle = g; q(c, x + 20, 150, 138, 300, 5); q(c, x + 168, 150, 68, 344, 5);
      for (let k = 0; k < 7; k++) { c.fillStyle = `hsla(${20 + R() * 40 + (i * 47) % 200},${20 + R() * 25}%,${40 + R() * 30}%,.6)`; const u = 16 + R() * 36; q(c, x + 26 + k * 18.5, 446 - u, 16, u, 5); } c.fillStyle = 'rgba(255,255,255,.10)'; c.beginPath(); c.moveTo(x + 40, 150); c.lineTo(x + 90, 150); c.lineTo(x + 40, 450); c.lineTo(x + 20, 450); c.fill(); c.fillStyle = '#d9d4c8'; q(c, x + 174, 310, 6, 56, 3); e.fillStyle = `rgba(255,${205 + R() * 40 | 0},${140 + R() * 80 | 0},${R() < 0.75 ? 0.75 : 0.15})`; q(e, x + 20, 150, 138, 300, 5); q(e, x + 168, 150, 68, 344, 5); }
    this.shopTex.needsUpdate = this.shopEm.needsUpdate = true;
  }
  // darker wheel tracks in the lanes, and manhole covers
  wear(B) {
    const lane = (P0, P1) => { const d = Math.hypot(P1[0] - P0[0], P1[2] - P0[2]) || 1, nx = -(P1[2] - P0[2]) / d * 1.75, nz = (P1[0] - P0[0]) / d * 1.75, q = [[P0[0] - nx, P0[1], P0[2] - nz], [P1[0] - nx, P1[1], P1[2] - nz], [P1[0] + nx, P1[1], P1[2] + nz], [P0[0] + nx, P0[1], P0[2] + nz]]; B.tri('wear', [q[0], q[3], q[2], q[1]], [[0, 0], [1, 0], [1, 1], [0, 1]], W3); };
    for (const z of [-5.4, -1.85, 1.85, 5.4]) for (let x = -588; x < 588; x += 42) lane([x, 0.006, z], [x + 42, 0.006, z]);
    for (const x of M.SX) for (const s of [-1, 1]) for (let z = -152; z < 152; z += 8) if (Math.abs(z + 4) > 8) lane([x + s * 2, hill(x, z) + 0.008, z], [x + s * 2, hill(x, z + 8) + 0.008, z + 8]);
    for (const d of [-10.3, -6.8, -3.3, 3.3, 6.8, 10.3]) for (let k = 0; k < HW.len; k += 14) { const a = hwPos(k, d), b = hwPos(k + 14, d); lane([a.x, 0.006, a.z], [b.x, 0.006, b.z]); }
    const R = M.rng(77), g = new THREE.CircleGeometry(0.36, 20), g2 = new THREE.RingGeometry(0.30, 0.33, 20); for (let i = 0; i < 46; i++) { const a = i % 2, x = a ? M.SX[i % 4] + (R() < 0.5 ? -1 : 1) * 2.1 : (R() - 0.5) * 460, z = a ? (R() - 0.5) * 280 : (R() < 0.5 ? -1.9 : 5.3); if (a && Math.abs(z) < 14) continue; B.geo('mark', g, [x, hill(x, z) + 0.014, z], 0, [0.09, 0.09, 0.095], null, -Math.PI / 2 - (a ? Math.atan((hill(x, z - 0.5) - hill(x, z + 0.5))) * -1 : 0)); B.geo('mark', g2, [x, hill(x, z) + 0.017, z], 0, [0.2, 0.2, 0.2], null, -Math.PI / 2); }
  }
  arrow(B, x, z) { const y = hill(x, z) + 0.02; B.tri('mark', [[x - 0.09, y, z - 1], [x - 0.09, y, z + 1.4], [x + 0.09, y, z + 1.4], [x + 0.09, y, z - 1]], null, WHITE); B.tri('mark', [[x, y, z - 2], [x - 0.35, y, z - 0.9], [x + 0.35, y, z - 0.9]], null, WHITE); }

  strip(B, mat, s0, s1, a, b, y, c, step = 12) {
    const n = Math.max(1, Math.ceil((s1 - s0) / step)), f = (v, s) => (typeof v === 'function' ? v(s) : v);
    for (let i = 0; i < n; i++) { const p = lerp(s0, s1, i / n), q = lerp(s0, s1, (i + 1) / n), P = (s, d) => { const o = hwPos(s, d); return [o.x, y, o.z]; }; B.tri(mat, [P(p, f(a, p)), P(q, f(a, q)), P(q, f(b, q)), P(p, f(b, p))], null, c); }
  }
  highway(B) {
    const L = HW.len, h = L / 2, E = M.RAMP.end;
    this.strip(B, 'asphalt', 0, L, -HW.shoulder, HW.shoulder, 0, W3);
    for (const k of [0, h]) {
      const D = (s) => M.rampD(s - k);
      this.strip(B, 'asphalt', k - E, k + E, (s) => D(s) - 3.2, (s) => D(s) + 3.2, -0.008, W3, 6);
      const sg = k ? -1 : 1;                                                         // corner flares at the avenue
      for (const q of [-1, 1]) for (let i = 0; i < 8; i++) { const a = (t) => t / 8 * Math.PI / 2, pt = (t) => [sg * (588.8 + 10 * Math.cos(a(t) - Math.PI / 2) * 1), 0, q * (17.2 + 10 * Math.sin(a(t) - Math.PI / 2))]; const A = pt(i), C = pt(i + 1), O = [sg * 598.8, 0, q * 7.2]; const T = [A, C, O]; const cr = (C[0] - A[0]) * (O[2] - A[2]) - (C[2] - A[2]) * (O[0] - A[0]); B.tri('asphalt', cr < 0 ? T : [A, O, C], null, W3); }
      for (const [a, b] of [[k - 330, k - 14], [k + 14, k + 330]]) { this.strip(B, 'mark', a, b, (s) => D(s) - 2.75, (s) => D(s) - 2.6, 0.012, WHITE, 6); }
      for (const [a, b] of [[k - 155, k - 14], [k + 14, k + 155]]) this.strip(B, 'mark', a, b, (s) => D(s) + 2.6, (s) => D(s) + 2.75, 0.012, YELLOW, 6);
      for (let s = 160; s < 330; s += 6) for (const g of [-1, 1]) this.strip(B, 'mark', k + g * s, k + g * s + 1.5, -12.18, -11.98, 0.012, WHITE);
      this.strip(B, 'mark', k - 12.6, k - 12.1, -40.8, -35.4, 0.012, WHITE);           // stop line on the exit ramp
    }
    for (const s of [-1, 1]) {
      this.strip(B, 'mark', 0, L, s < 0 ? -1.68 : 1.52, s < 0 ? -1.52 : 1.68, 0.012, YELLOW);
      for (const d of [5.1, 8.6]) for (let q = 0; q < L; q += 12) this.strip(B, 'mark', q, q + 4, s * d - 0.07, s * d + 0.07, 0.012, WHITE);
    }
    this.strip(B, 'mark', 0, L, 12.03, 12.18, 0.012, WHITE);
    for (const k of [0, h]) this.strip(B, 'mark', k + 335, k + h - 335, -12.18, -12.03, 0.012, WHITE), this.strip(B, 'mark', k - 155, k + 155, -12.18, -12.03, 0.012, WHITE);
    // barriers
    const face = (mat, s0, s1, prof, c, step) => { const n = Math.ceil((s1 - s0) / step); for (let i = 0; i < n; i++) { const a = lerp(s0, s1, i / n), b = lerp(s0, s1, (i + 1) / n); for (let j = 0; j < prof.length - 1; j++) { const P = (s, [d, y]) => { const o = hwPos(s, d); return [o.x, y, o.z]; }; B.tri(mat, [P(a, prof[j]), P(b, prof[j]), P(b, prof[j + 1]), P(a, prof[j + 1])], null, c); } } };
    const nj = [[-0.31, 0], [-0.13, 0.32], [-0.08, 0.86], [0.08, 0.86], [0.13, 0.32], [0.31, 0]], G = M.GAPS;
    for (const [a, b] of [[G[0] + 15, G[1] - 15], [G[1] + 15, G[0] + L - 15]]) face('plain', a, b, nj, col('#bdbab1'), 10);
    const rail = (a, b, d) => { const w = [[d, 0.42], [d - 0.05, 0.5], [d, 0.58], [d - 0.05, 0.68], [d, 0.76]]; face('plain', a, b, w, STEEL, 12); face('plain', a, b, [...w].reverse(), STEEL, 12); for (let s = a; s < b; s += 8) { const o = hwPos(s, d + (d > 0 ? 0.12 : -0.12)); B.box('plain', o.x - 0.06, o.x + 0.06, 0, 0.74, o.z - 0.06, o.z + 0.06, STEEL); } };
    rail(0, L, HW.rail); rail(E + 20, h - E - 20, -HW.rail); rail(h + E + 20, L - E - 20, -HW.rail);
  }
  buildings(B) {
    const roof = col('#77736b');
    for (const b of M.buildings) {
      const k = b.kind, shop = k < 3 || k === 4, y1 = b.top + (shop ? 4 : 0), fl = Math.max(1, Math.round((b.h - (shop ? 4 : 0)) / 3.2)), y2 = k === 4 ? b.top + b.h : y1 + fl * 3.2;
      const v = 0.82 + b.tint * 0.3, tint = k === 3 ? [[1, .90, .72], [.97, .74, .58], [.70, .84, .93], [1, 1, .97], [.80, .88, .72]][(b.tint * 5) | 0] : [v, v * (0.96 + 0.06 * b.tint), v * 0.97];
      const side = (ax, az, bx, bz) => {
        const len = Math.hypot(bx - ax, bz - az), nb = Math.max(1, Math.round(len / 3.5)), q = (m, a, c, u, w, co) => B.tri(m, [[ax, a, az], [bx, a, bz], [bx, c, bz], [ax, c, az]], [[0, 0], [u, 0], [u, w], [0, w]], co, [b.x0, 0, b.z0]);
        q('plain', b.y - 0.4, b.top, 1, 1, col('#6f6a62')); const o = ((b.x0 * 7) | 0) % 8 / 8;
        if (shop) B.tri('shop', [[ax, b.top, az], [bx, b.top, bz], [bx, y1, bz], [ax, y1, az]], [[o, 0], [o + nb / 8, 0], [o + nb / 8, 1], [o, 1]], W3, [b.x0, 0, b.z0]);
        if (k === 4) q('plain', y1, y2, 1, 1, col('#d9d4c8')); else q('f' + k, y1, y2, nb / 4, fl / 4, tint);
      };
      b.y2 = y2; this.dress?.(B, b, { shop, y1, y2, fl, k });
      side(b.x0, b.z1, b.x1, b.z1); side(b.x1, b.z1, b.x1, b.z0); side(b.x1, b.z0, b.x0, b.z0); side(b.x0, b.z0, b.x0, b.z1);
      if (k === 3 && b.h < 9) {                                                        // tiled pitched roof
        const e = 0.5, t = y2 + Math.min(b.x1 - b.x0, b.z1 - b.z0) * 0.2, zm = (b.z0 + b.z1) / 2, x0 = b.x0 - e, x1 = b.x1 + e, z0 = b.z0 - e, z1 = b.z1 + e, rc = col(b.tint > 0.5 ? '#94492f' : '#7f4534');
        B.tri('plain', [[x0, y2, z1], [x1, y2, z1], [x1, t, zm], [x0, t, zm]], null, rc); B.tri('plain', [[x1, y2, z0], [x0, y2, z0], [x0, t, zm], [x1, t, zm]], null, rc);
        B.tri('plain', [[x1, y2, z1], [x1, y2, z0], [x1, t, zm]], null, col('#d9cdb8')); B.tri('plain', [[x0, y2, z0], [x0, y2, z1], [x0, t, zm]], null, col('#d9cdb8'));
      } else {
        B.box('plain', b.x0 - 0.12, b.x1 + 0.12, y2 - 0.05, y2 + 0.75, b.z0 - 0.12, b.z1 + 0.12, k === 4 ? col('#9d2b25') : roof);
        if (k < 3) B.box('plain', b.x0 + 3, b.x0 + 7, y2 + 0.7, y2 + 3, b.z0 + 3, b.z0 + 6.5, col('#8d8a84'));
      }
    }
  }
  furniture(B) {
    const bark = col('#6b5846'), R = M.rng(31), v = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (const t of M.trees) {                                                         // leaf clusters on cards, lit as one round crown
      const y = hill(t.x, t.z) + (Math.abs(t.x) < 250 && Math.abs(t.z) < 170 ? 0.1 : -0.1), s = t.s, g = lerp(0.62, 1.0, t.t), city = Math.abs(t.x) < 300 && Math.abs(t.z) < 200, H = 3.4 * s; t.cy = y + 5.0 * s; t.cr = 2.0 * s;
      B.tube('plain', t.x, t.z, y - 0.2, y + H, 0.21 * s, 0.11 * s, city ? 8 : 5, bark); if (city) for (let k = 0; k < 3; k++) { const a = t.t * 6 + k * 2.1, e = [t.x + Math.cos(a) * 1.1 * s, y + H + 1.1 * s, t.z + Math.sin(a) * 1.1 * s]; for (let j = 0; j < 3; j++) { const p = j * 2.09, q = p + 2.09, w = 0.06 * s; B.tri('plain', [[t.x + Math.cos(p) * w, y + H - 0.3 * s, t.z + Math.sin(p) * w], e, [t.x + Math.cos(q) * w, y + H - 0.3 * s, t.z + Math.sin(q) * w]], null, bark); } }
      const n = city ? 24 : 14, b = B.bucket('leaf', t.x, t.z); for (let k = 0; k < n; k++) {
        const q = 1 - 2 * (k + 0.5) / n, a = k * 2.39996 + t.t * 9, h = Math.sqrt(1 - q * q); v.set(h * Math.cos(a), q, h * Math.sin(a)); const rr = 0.60 + 0.25 * R(), lo = (k % 3) * 2.094 + t.t * 6.28, cx = t.x + (v.x * 1.75 * rr + 0.62 * Math.cos(lo)) * s, cy = t.cy + (v.y * 1.55 * rr + 0.45 * Math.sin(lo * 2 + 1)) * s, cz = t.z + (v.z * 1.75 * rr + 0.62 * Math.sin(lo)) * s, z = (1.15 + 0.5 * R()) * s * (city ? 1 : 1.2);
        X.set(R() - 0.5, (R() - 0.5) * 0.7, R() - 0.5).cross(v).normalize(); Y.copy(v).cross(X).normalize().addScaledVector(v, (R() - 0.5) * 0.8).normalize(); v.addScaledVector(up, 0.55).normalize(); const c = 0.80 * g * (0.62 + 0.48 * (q * 0.5 + 0.5) + 0.15 * R()), C = [c * (0.62 + 0.22 * t.t), c * 0.70, c * 0.50];
        for (const [e, f] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { b.p.push(cx + (X.x * e + Y.x * f) * z, cy + (X.y * e + Y.y * f) * z, cz + (X.z * e + Y.z * f) * z); b.n.push(v.x, v.y, v.z); b.u.push((e + 1) / 2, (f + 1) / 2); b.c.push(...C); }
      }
    }
    for (const l of M.lamps) {
      const y = hill(l.x, l.z); B.tube('plain', l.x, l.z, y, y + 8, 0.09, 0.06, 5, STEEL); const x = l.x + l.ax * 1.9, z = l.z + l.az * 1.9;
      B.box('plain', Math.min(l.x, x) - 0.05, Math.max(l.x, x) + 0.05, y + 7.9, y + 8, Math.min(l.z, z) - 0.05, Math.max(l.z, z) + 0.05, STEEL, 1); B.box('plain', x - 0.32, x + 0.32, y + 7.84, y + 7.98, z - 0.32, z + 0.32, col('#d4d6d6'), 1);
    }
    for (const s of M.signs) {
      const uv = uvOf(s.type); if (!uv || s.h < 0) continue; const y = hill(s.x, s.z) + s.h, rx = -s.dz, rz = s.dx, hw = s.w / 2, hh = s.big ? s.w / 4 : s.w / 2;
      const P = (a, b, f) => [s.x + rx * a - s.dx * f, y + b, s.z + rz * a - s.dz * f];
      const [u0, v0, u1, v1] = uv; B.tri('sign', [P(-hw, -hh, .06), P(hw, -hh, .06), P(hw, hh, .06), P(-hw, hh, .06)], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], W3);
      if (s.big) B.tri('plain', [P(hw, -hh, .02), P(-hw, -hh, .02), P(-hw, hh, .02), P(hw, hh, .02)], null, STEEL); else B.tri('signback', [P(hw, -hh, .05), P(-hw, -hh, .05), P(-hw, hh, .05), P(hw, hh, .05)], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, v]) => [u0 + u1 - u, v]), W3);
      if (!(s.big && s.h > 5)) for (const a of s.legs === 2 ? [-hw * .6, hw * .6] : [0]) B.tube('plain', s.x + rx * a, s.z + rz * a, y - s.h, s.type.startsWith('street') ? y - .2 : y + (s.big ? hh : hh * .5), .035, .035, 4, STEEL);
    }
    for (const g of M.gantries) {
      const a = hwPos(g.s, -15.9); B.tube('plain', a.x, a.z, 0, 7.6, .17, .14, 8, STEEL);
      for (const y of [5.6, 7.3]) for (let i = 0; i < 6; i++) { const p = hwPos(g.s, -15.9 + i * 2), q = hwPos(g.s, -13.9 + i * 2), n = p.tx * .14, m = p.tz * .14; for (const f of [1, -1]) B.tri('plain', f < 0 ? [[p.x + n, y, p.z + m], [q.x + n, y, q.z + m], [q.x + n, y + .16, q.z + m], [p.x + n, y + .16, p.z + m]] : [[q.x + n, y, q.z + m], [p.x + n, y, p.z + m], [p.x + n, y + .16, p.z + m], [q.x + n, y + .16, q.z + m]], null, STEEL); }
    }
    // traffic light masts
    this.heads = []; const hc = col('#d79a12');
    for (const s of M.signals) {
      const rx = -s.dz, rz = s.dx, y = hill(s.x, s.z); B.tube('plain', s.x, s.z, y, y + 6.3, .11, .08, 6, STEEL);
      const ex = s.x - rx * s.arm, ez = s.z - rz * s.arm; B.box('plain', Math.min(s.x, ex) - .05, Math.max(s.x, ex) + .05, y + 6.1, y + 6.22, Math.min(s.z, ez) - .05, Math.max(s.z, ez) + .05, STEEL, 1);
      for (const [k, hy] of [[s.arm, 5.7], [0, 3.1]]) {
        const cx = s.x - rx * k - s.dx * (k ? 0 : .3), cz = s.z - rz * k - s.dz * (k ? 0 : .3), w = .19, d = .13, X = Math.abs(rx) * w + Math.abs(s.dx) * d, Z = Math.abs(rz) * w + Math.abs(s.dz) * d; B.box('plain', cx - X, cx + X, y + hy - .56, y + hy + .56, cz - Z, cz + Z, hc, 1);
        this.heads.push({ x: cx - s.dx * .145, y: y + hy, z: cz - s.dz * .145, yaw: Math.atan2(-s.dx, -s.dz), grp: s.grp, jx: s.jx });
      }
    }
  }
  lamps() {
    this.lamp = new THREE.InstancedMesh(new THREE.CircleGeometry(0.15, 14), new THREE.MeshBasicMaterial({ fog: false }), this.heads.length * 3);
    const o = new THREE.Object3D(); this.heads.forEach((h, i) => { for (let k = 0; k < 3; k++) { o.position.set(h.x, h.y + (1 - k) * 0.36, h.z); o.rotation.set(0, h.yaw, 0); o.updateMatrix(); this.lamp.setMatrixAt(i * 3 + k, o.matrix); } });
    this.lamp.frustumCulled = false; this.scene.add(this.lamp); this.state = '';
  }
  cones() {
    const g = new THREE.CylinderGeometry(0.03, 0.15, 0.68, 12, 3), p = g.attributes.position, c = []; for (let i = 0; i < p.count; i++) { const y = p.getY(i); c.push(...col(y > 0.05 && y < 0.2 ? '#f2f2ec' : '#e2521b')); } g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    this.cone = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }), M.cones.length); this.cone.frustumCulled = false; this.scene.add(this.cone); this.resetCones();
  }
  resetCones() { this.cd = M.cones.map(([x, z]) => ({ x, z, y: 0.34, vx: 0, vz: 0, vy: 0, tilt: 0, dir: 0, spin: 0 })); this.coneDirty = true; }
  hitCones(car) {
    let hit = 0; const c = Math.cos(car.yaw), s = Math.sin(car.yaw), dt = car.frame;
    for (const k of this.cd) {
      const dx = k.x - car.p[0], dz = k.z - car.p[2], r = dx * c - dz * s, f = -dx * s - dz * c;
      if (Math.abs(r) < 1.03 && f < 2.25 && f > -2.65) { const v = Math.hypot(car.vel[0], car.vel[2]); if (v > 0.15) { k.vx = car.vel[0] * 1.15 + r * c * 0.8; k.vz = car.vel[2] * 1.15 - r * s * 0.8; k.dir = Math.atan2(k.vx, k.vz); if (v > 1 && k.y < 0.5) k.vy = Math.min(2.4, v * 0.25); if (!k.on) hit = Math.max(hit, v); k.on = 1; if (v > 1.2) k.fall = 1; } }
      if (k.on) {
        const vy0 = k.vy; k.vy -= 9.81 * dt; k.x += k.vx * dt; k.z += k.vz * dt; k.y += k.vy * dt; const fl = k.fall ? 0.16 : 0.34; if (k.fall) k.tilt = Math.min(1.5, k.tilt + 6 * dt);
        if (k.y < fl) { k.y = fl; k.vy = vy0 < -1 ? -vy0 * 0.25 : 0; const q = Math.exp(-3.5 * dt); k.vx *= q; k.vz *= q; } if (Math.hypot(k.vx, k.vz) < 0.05 && k.y <= fl + 0.01) k.on = 0; this.coneDirty = true;
      }
    }
    if (this.coneDirty) { this.coneDirty = false; const o = new THREE.Object3D(); o.rotation.order = 'YXZ'; this.cd.forEach((k, i) => { o.position.set(k.x, k.y + hill(k.x, k.z), k.z); o.rotation.set(k.tilt, k.dir, 0); o.updateMatrix(); this.cone.setMatrixAt(i, o.matrix); }); this.cone.instanceMatrix.needsUpdate = true; }
    return hit;
  }
  drawSky(time, rain) {
    const N = this.hq ? 2048 : 1024, L = this.look, d = this.sunDir, R = M.rng(5); this.skyCv ||= canvas(N, N / 2, () => {}); const c = this.skyCv.getContext('2d'); c.setTransform(N / 1024, 0, 0, N / 1024, 0, 0);
    const g = c.createLinearGradient(0, 0, 0, 260); L.sky.forEach((k, i) => g.addColorStop(i / (L.sky.length - 1), k)); c.fillStyle = g; c.fillRect(0, 0, 1024, 262); c.fillStyle = L.fog; c.fillRect(0, 256, 1024, 30); const h = c.createLinearGradient(0, 270, 0, 340); h.addColorStop(0, L.fog); h.addColorStop(1, L.earth); c.fillStyle = h; c.fillRect(0, 270, 1024, 242);
    const sx = ((Math.atan2(d.z, -d.x) / (2 * Math.PI)) % 1 + 1) % 1 * 1024, sy = 256 - Math.asin(d.y) / Math.PI * 512, wrap = (f) => { for (const w of [-1024, 0, 1024]) { c.save(); c.translate(w, 0); f(); c.restore(); } };
    if (!rain) wrap(() => { const q = c.createRadialGradient(sx, sy, 0, sx, sy, L.halo); q.addColorStop(0, L.glow); q.addColorStop(0.12, L.glow2); q.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = q; c.fillRect(sx - L.halo, sy - L.halo, 2 * L.halo, 2 * L.halo); });
    if (time === 'night' && !rain) for (let i = 0; i < 520; i++) { const y = R() ** 1.2 * 235; c.fillStyle = `rgba(230,238,255,${(0.15 + 0.85 * R() ** 3) * (1 - y / 260)})`; const z = 0.4 + 0.7 * R() ** 4; c.beginPath(); c.arc(R() * 1024, y, z, 0, 7); c.fill(); }
    const n = rain ? 90 : time === 'night' ? 12 : 34; for (let i = 0; i < n; i++) { const x = R() * 1024, y = rain ? 40 + R() * 210 : 96 + R() ** 0.8 * 138, s = (rain ? 1.4 : 0.35) + (240 - y) / 170, w = (55 + R() * 85) * s; for (let k = 0; k < 26; k++) { const e = R() * 2 - 1, r = (7 + R() * 15) * s * (1 - 0.55 * Math.abs(e)), px = x + e * w * 0.5, py = y - R() * 15 * s * (1 - e * e), low = (py - y) / (15 * s) + 1; wrap(() => { const q = c.createRadialGradient(px, py - r * 0.2, 0, px, py, r); const C = low > 0.62 ? L.cloud2 : L.cloud; q.addColorStop(0, `rgba(${C},${L.ca})`); q.addColorStop(0.6, `rgba(${C},${L.ca * 0.5})`); q.addColorStop(1, `rgba(${C},0)`); c.fillStyle = q; c.beginPath(); c.ellipse(px, py, r * 1.25, r * 0.72, 0, 0, 7); c.fill(); }); } }
    for (const [b, a, k] of [[258, 30, L.hill1], [262, 17, L.hill2]]) { c.fillStyle = k; c.beginPath(); c.moveTo(0, 300); for (let x = 0; x <= 1024; x += 3) { const t = x / 1024 * 2 * Math.PI; c.lineTo(x, b - a * (0.55 + 0.25 * Math.sin(t * 3 + a) + 0.16 * Math.sin(t * 7 + 1) + 0.08 * Math.sin(t * 17 + a) + 0.04 * Math.sin(t * 41 + a))); } c.lineTo(1024, 290); c.fill(); }
  }
  setSky(time, rain) {
    const day = { sky: ['#1a5cb0', '#3a84d4', '#79b6ea', '#cfe6f4'], fog: '#cbdbe4', earth: '#6d6b5c', halo: 210, glow: 'rgba(255,255,250,1)', glow2: 'rgba(255,248,225,.55)', cloud: '255,255,255', cloud2: '186,200,214', ca: 0.30, hill1: '#a5bccb', hill2: '#87a19f', sun: '#fff0d6', si: 3.5, hs: '#dcebfa', hg: '#a39b86', hi: 2.25, dir: [-250, 270, 70], exp: 1.16, far: 1500, near: 260 };
    const sunset = { sky: ['#2a3f74', '#5f6a9c', '#d98d72', '#ffc98a'], fog: '#eab98d', earth: '#5a4a3e', halo: 330, glow: 'rgba(255,250,225,1)', glow2: 'rgba(255,196,110,.75)', cloud: '255,190,150', cloud2: '150,100,120', ca: 0.26, hill1: '#a9808a', hill2: '#7a6068', sun: '#ffb469', si: 3.6, hs: '#c4bcd8', hg: '#8c7562', hi: 1.75, dir: [-250, 82, 96], exp: 1.08, far: 1250, near: 160 };
    const night = { sky: ['#04070f', '#081022', '#101d36', '#23324a'], fog: '#1a2637', earth: '#0c0e12', halo: 60, glow: 'rgba(240,246,255,1)', glow2: 'rgba(170,195,235,.28)', cloud: '60,74,98', cloud2: '30,38,54', ca: 0.12, hill1: '#0d1524', hill2: '#0a101a', sun: '#a9c1ea', si: 0.38, hs: '#59647f', hg: '#4a4642', hi: 0.62, dir: [-210, 250, 120], exp: 1.35, far: 1000, near: 60 };
    const L = this.look = { ...({ day, sunset, night }[time] || day) }; if (rain) { const n = time === 'night'; Object.assign(L, { sky: n ? ['#07090d', '#0c1016', '#141a22', '#1c232c'] : ['#6b7680', '#7f8a93', '#98a2a9', '#adb6bb'], fog: n ? '#171d25' : '#a9b2b7', earth: n ? '#0a0c0e' : '#5d5e5a', cloud: n ? '26,32,40' : '176,185,192', cloud2: n ? '16,20,26' : '112,122,131', ca: 0.16, hill1: n ? '#0f141a' : '#98a3a9', hill2: n ? '#0c1014' : '#87928f', si: L.si * 0.10, hi: n ? 0.42 : 2.1, hs: n ? '#4a5870' : '#d3dbe1', hg: n ? '#33343a' : '#85857e', far: n ? 420 : 620, near: n ? 20 : 40, exp: n ? 1.35 : 1.05 }); }
    this.sunDir.set(...L.dir).normalize(); this.drawSky(time, rain); this.dome?.material.map.dispose(); const t = tex(this.skyCv, false); t.wrapS = THREE.RepeatWrapping;
    if (!this.dome) { this.dome = new THREE.Mesh(new THREE.SphereGeometry(1700, 48, 24), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, depthWrite: false })); this.dome.renderOrder = -5; this.dome.frustumCulled = false; this.scene.add(this.dome); } this.dome.material.map = t; this.dome.material.needsUpdate = true;
    this.scene.fog = new THREE.Fog(L.fog, L.near, L.far); this.eq?.dispose(); const eq = this.eq = tex(this.skyCv, false); eq.mapping = THREE.EquirectangularReflectionMapping; const old = this.envT; this.pm ||= new THREE.PMREMGenerator(this.gl); this.envT = this.pm.fromEquirectangular(eq); this.env = this.envT.texture; setTimeout(() => old?.dispose(), 500);
    this.sun.color.set(L.sun); this.sun.intensity = L.si; this.shadowOver(this.inYard); this.hemi.color.set(L.hs); this.hemi.groundColor.set(L.hg); this.hemi.intensity = L.hi;
    const n = time === 'night', e = n ? 0.9 : time === 'sunset' ? 0.35 : rain ? 0.18 : 0; for (const k of ['f0', 'f1', 'f2', 'f3', 'shop']) this.mats[k].m.emissiveIntensity = e; this.mats.sign.m.emissiveIntensity = n ? 0.12 : 0.22;
    for (const [k, w, r] of [['asphalt', 0.50, 0.26], ['concrete', 0.72, 0.07], ['mark', 0.85, 0.10]]) { const m = this.mats[k].m; m.color.setScalar(rain ? w : 1); m.envMap = rain ? eq : null; m.reflectivity = rain ? r : 0; m.combine = THREE.MixOperation; m.needsUpdate = true; }
    this.time = time; this.rain = rain; this.life.setSky(time, rain, L);
  }
  lights(hq) {
    this.hemi = new THREE.HemisphereLight('#e4edf5', '#9c9683', 2); this.scene.add(this.hemi);
    const s = this.sun = new THREE.DirectionalLight('#fff1d8', 2.7); s.target.position.set(0, 0, 0); s.castShadow = true; s.shadow.autoUpdate = false;
    s.shadow.mapSize.set(hq ? 4096 : 2048, hq ? 4096 : 2048); const c = s.shadow.camera; c.left = -300; c.right = 300; c.top = 230; c.bottom = -230; c.near = 20; c.far = 900; s.shadow.bias = -0.0008; s.shadow.normalBias = 0.25; this.scene.add(s, s.target);
  }
  // the other cars. People lying on the road and knocked-over cones are obstacles for them
  drive(dt, car, cam) {
    if (this.inYard) { if (this.traffic.cars.length) { this.traffic.clear(); this.fleet.show(false); } return; }
    const T = this.traffic, B = this.blocks ||= []; B.length = 0; for (const p of this.life.ppl) if (p.rag) B.push({ x: p.x, z: p.z, r: 0.6 }); for (const k of this.cd) if (k.fall) B.push({ x: k.x, z: k.z, r: 0.2 });
    if (!T.cars.length) { this.fleet.show(true); T.seed(car.p, [-Math.sin(car.yaw), -Math.cos(car.yaw)]); } T.update(dt, this.t, car, B); this.fleet.update(cam, false, this.t);
  }
  // is the car in the shadow of a building? lets the light inside the car change as you drive
  sunlight(p) {
    const d = this.sunDir, x = p[0], y = p[1] + 0.6, z = p[2]; let k = 1; for (const b of M.buildings) { if (Math.abs(x - (b.x0 + b.x1) / 2) > 190 || Math.abs(z - (b.z0 + b.z1) / 2) > 190) continue; const tx = [(b.x0 - x) / d.x, (b.x1 - x) / d.x], tz = [(b.z0 - z) / d.z, (b.z1 - z) / d.z], a = Math.max(0, Math.min(...tx), Math.min(...tz)), e = Math.min(Math.max(...tx), Math.max(...tz), ((b.y2 ?? b.top + b.h) - y) / d.y); if (e > a) return 0.06; }
    return k;
  }
  update(dt, car, cam, lit) {
    this.t += dt; this.dome.position.copy(cam); const k = this.sunlight(car.p); this.shade += (k - this.shade) * (1 - Math.exp(-2.5 * Math.max(dt, 0.001))); this.city = (1 - smooth(230, 420, Math.abs(car.p[0]))) * (1 - smooth(170, 300, Math.abs(car.p[2]))); this.life.update(dt, car, cam, lit); this.drive(dt, car, cam);
    let st = ''; for (const x of M.SX) st += M.lightState(0, this.t, x, this.region === 'co') + M.lightState(1, this.t, x, this.region === 'co') + ' ';
    if (st !== this.state) {
      this.state = st; const on = ['#ff2a1c', '#ffb010', '#22e07a'].map((c) => new THREE.Color(c)), no = ['#3a0f0c', '#3a2a08', '#0a2f1c'].map((c) => new THREE.Color(c));
      this.heads.forEach((h, i) => { const s = M.lightState(h.grp, this.t, h.jx, this.region === 'co'); ['r', 'y', 'g'].forEach((k, j) => this.lamp.setColorAt(i * 3 + j, s.includes(k) ? on[j] : no[j])); }); this.lamp.instanceColor.needsUpdate = true;
    }
  }
}
