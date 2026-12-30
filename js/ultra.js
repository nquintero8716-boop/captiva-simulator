// The optional high-end look: PBR surfaces, planar reflections on the road, glow around lamps, light shafts in the air and colour grading.
// Loaded only when it is switched on; switching it off puts the light materials back, so it costs nothing then.
import * as THREE from 'three';
import * as M from './map.js';
import { grounds, facade, shop, FRONTS } from './pbr.js';
const HF = THREE.HalfFloatType, chunk = THREE.ShaderChunk, V3 = THREE.Vector3, V4 = THREE.Vector4;
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
// the sky's light already comes from the hemisphere light: take only the reflection from the sky picture
const noSky = (s, keep = '1.') => s.replace('#include <lights_fragment_maps>', chunk.lights_fragment_maps.replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '').replace('radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );', `radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ) * ${keep};`));

const GROUND = { //       tile m, relief, roughness, tone, shine when dry
  asphalt: { tile: 1.15, bump: 0.36, rough: 0.86, tone: 0.60, dry: 0.30, tex: 'asphalt' }, mark: { tile: 1.15, bump: 0.22, rough: 0.55, tone: 0.18, dry: 0.30, tex: 'asphalt', paint: 1 }, concrete: { tile: 1.4, bump: 0.26, rough: 0.82, tone: 0.30, dry: 0.16, tex: 'concrete' }, grass: { tile: 0.9, bump: 0.95, rough: 0.9, tone: 0.95, dry: 0, tex: 'grass', lawn: 1 },
};

export class Ultra {
  constructor(gl, world) {
    this.gl = gl; this.w = world; this.scene = world.scene; this.T = grounds(); this.U = { tNoise: { value: this.T.noise }, tRef: { value: null }, uRefM: { value: new THREE.Matrix4() }, uRefP: { value: new V4() }, uRefK: { value: 0 }, uWet: { value: 0 }, uTime: { value: 0 } };
    this.swap = new Map(); for (const [k, o] of Object.entries(GROUND)) this.swap.set(world.mats[k].m, this.ground(world.mats[k].m, o)); for (const k in FRONTS) this.swap.set(world.mats[k].m, this.solid(world.mats[k].m, { ...facade(FRONTS[k]), roughness: 1, normalScale: new THREE.Vector2(1, 1) })); this.swap.set(world.mats.shop.m, this.solid(world.mats.shop.m, { ...shop(), roughness: 1 })); this.swap.set(world.mats.plain.m, this.solid(world.mats.plain.m, { roughness: 0.62 }));
    for (const [i, m] of world.life.carMats.entries()) this.swap.set(m, this.solid(m, { roughness: [0.30, 0.30, 0.26, 0.7, 0.35][i], metalness: i === 4 ? 0.7 : 0 }, i < 3));
    // ---------- full-screen steps ----------
    this.q = new THREE.Mesh(new THREE.BufferGeometry(), null); this.q.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); this.q.geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2)); this.q.frustumCulled = false; this.qs = new THREE.Scene(); this.qs.add(this.q); this.qc = new THREE.Camera(); this.rc = new THREE.PerspectiveCamera(); this.rc.matrixAutoUpdate = this.rc.matrixWorldAutoUpdate = false;
    const P = (fs, u, o = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 vUv;\n' + fs, uniforms: Object.fromEntries(Object.entries(u).map(([k, value]) => [k, { value }])), depthTest: false, depthWrite: false, toneMapped: false, ...o });
    this.pre = P('uniform sampler2D t; uniform vec2 px; uniform float th; vec3 s(vec2 o){ vec3 c = min(texture2D(t, vUv + o * px).rgb, 40.); float l = max(c.r, max(c.g, c.b)); c *= smoothstep(th, th * 1.8, l) * max(l - th * .6, 0.) / max(l, 1e-4); return c / (1. + max(c.r, max(c.g, c.b)) * .25); } void main(){ gl_FragColor = vec4((s(vec2(-.5)) + s(vec2(.5)) + s(vec2(-.5, .5)) + s(vec2(.5, -.5))) * .25, 1.); }', { t: null, px: new THREE.Vector2(), th: 1 });
    this.down = P('uniform sampler2D t; uniform vec2 px; vec3 s(float x, float y){ return texture2D(t, vUv + vec2(x, y) * px).rgb; } void main(){ gl_FragColor = vec4(s(0., 0.) * .25 + (s(-1., -1.) + s(1., -1.) + s(-1., 1.) + s(1., 1.)) * .125 + (s(-2., 0.) + s(2., 0.) + s(0., -2.) + s(0., 2.)) * .0625, 1.); }', { t: null, px: new THREE.Vector2() });
    this.up = P('uniform sampler2D t; uniform vec2 px; uniform float k; vec3 s(float x, float y){ return texture2D(t, vUv + vec2(x, y) * px).rgb; } void main(){ gl_FragColor = vec4((s(0., 0.) * 4. + (s(-1., 0.) + s(1., 0.) + s(0., -1.) + s(0., 1.)) * 2. + s(-1., -1.) + s(1., -1.) + s(-1., 1.) + s(1., 1.)) / 16. * k, 1.); }', { t: null, px: new THREE.Vector2(), k: 1 }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
    this.blur = P('uniform sampler2D t; uniform vec2 px; void main(){ gl_FragColor = texture2D(t, vUv) * .30 + (texture2D(t, vUv + px * 1.3) + texture2D(t, vUv - px * 1.3)) * .23 + (texture2D(t, vUv + px * 3.1) + texture2D(t, vUv - px * 3.1)) * .12; }', { t: null, px: new THREE.Vector2() });
    // light in the air: walk along the line of sight and ask at every step whether the sun, a street lamp or the headlights reach it
    this.air = P(`#include <packing>
      uniform sampler2D tD, tS; uniform mat4 iPV, uS; uniform vec3 eye, sunD, sunC; uniform float dens, frame, night; uniform vec4 lamp[10]; uniform vec3 hp, hd; uniform float hk;
      float lit(vec3 p){ vec4 s = uS * vec4(p, 1.); s.xyz /= s.w; if (s.x < 0. || s.x > 1. || s.y < 0. || s.y > 1. || s.z > 1.) return 1.; return step(s.z - .002, unpackRGBAToDepth(texture2D(tS, s.xy))); }
      void main(){
        vec4 h = iPV * vec4(vUv * 2. - 1., texture2D(tD, vUv).r * 2. - 1., 1.); vec3 d = h.xyz / h.w - eye; float L = length(d); d /= L; float far = min(L, night > .5 ? 70. : 170.), n = fract(52.9829189 * fract(dot(gl_FragCoord.xy + frame * 5.588, vec2(.06711056, .00583715)))); vec3 sum = vec3(0.);
        float c = dot(d, sunD), g = .76, ph = .05 + .30 * (1. - g * g) / pow(1. + g * g - 2. * g * c, 1.5); float a = 0.;
        for (int i = 0; i < 26; i++) { float u = (float(i) + n) / 26., t = far * u * u, w = far * 2. * u / 26.; vec3 p = eye + d * t; a += lit(p) * w * exp(-t * .006) * exp(-max(p.y, 0.) * .03); } sum += sunC * ph * a * dens;
        if (night > .5) { for (int k = 0; k < 10; k++) { if (lamp[k].w <= 0.) continue; vec3 o = lamp[k].xyz - eye; float m = dot(o, d), r = 5.; if (m < -r || length(o - d * m) > 7.5) continue; float a0 = max(0., m - r), a1 = min(L, m + r); if (a1 <= a0) continue; float w = (a1 - a0) / 9.; for (int i = 0; i < 9; i++) { vec3 q = eye + d * (a0 + (float(i) + n) * w) - lamp[k].xyz; float e = dot(q, q), co = -q.y / sqrt(e + .01); sum += vec3(1., .72, .42) * smoothstep(.45, .92, co) * exp(-sqrt(e) * .16) / (e + 1.6) * w * lamp[k].w * .30; } }
          if (hk > 0.) { float f = min(L, 34.); for (int i = 0; i < 14; i++) { vec3 q = eye + d * f * (float(i) + n) / 14. - hp; float e = dot(q, q), co = dot(q, hd) / sqrt(e + .01); sum += vec3(1., .93, .8) * smoothstep(.93, .995, co) / (e * .35 + 6.) * f / 14. * hk; } } }
        gl_FragColor = vec4(sum, 1.);
      }`, { tD: null, tS: null, iPV: new THREE.Matrix4(), uS: null, eye: new V3(), sunD: world.sunDir, sunC: new THREE.Color(), dens: 0, frame: 0, night: 0, lamp: Array.from({ length: 10 }, () => new V4()), hp: new V3(), hd: new V3(), hk: 0 });
    // put everything together, then film-like tones and colour grading
    this.end = P(`uniform sampler2D tW, tC, tB, tB2, tA; uniform float cab, bloom, ex, sat, con, vig, time; uniform vec3 lift, gain; 
      vec3 aces(vec3 c){ c *= ex / .6; c = mat3(.59719, .076, .0284, .35458, .90834, .13383, .04823, .01566, .83777) * c; c = (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .4329510) + .238081); return clamp(mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602) * c, 0., 1.); }
      void main(){
        vec3 c = texture2D(tW, vUv).rgb + texture2D(tA, vUv).rgb, b = texture2D(tB, vUv).rgb; vec4 k = cab > .5 ? texture2D(tC, vUv) : vec4(0.); c = c * (1. - k.a) + k.rgb + mix(b, texture2D(tB2, vUv).rgb * .5, k.a) * bloom;
        c = aces(max(c, 0.)); c = pow(c, vec3(1. / 2.2)); float l = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(l), c, sat); c = mix(c, c * c * (3. - 2. * c), con); c = c * gain + lift * (1. - c) * (1. - l); vec2 q = vUv - .5; c *= 1. - vig * smoothstep(.25, .85, length(q)); 
        c += (fract(sin(dot(gl_FragCoord.xy + time, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.; gl_FragColor = vec4(c, 1.);
      }`, { tW: null, tC: null, tB: null, tB2: null, tA: null, cab: 0, bloom: 0.6, ex: 1, sat: 1, con: 0, vig: 0.12, time: 0, lift: new THREE.Color(), gain: new THREE.Color(1, 1, 1) });
    this.plane = new THREE.Plane(); this.a = new V3(); this.b = new V3(); this.m = new THREE.Matrix4(); this.on(true); this.sky(); this.ready = true;
  }
  static able(gl) { return gl.extensions.has('EXT_color_buffer_float') || gl.extensions.has('EXT_color_buffer_half_float'); }

  // ---------- materials ----------
  base(m, o) { const s = new THREE.MeshStandardMaterial({ map: m.map, color: m.color, vertexColors: m.vertexColors, side: m.side, alphaTest: m.alphaTest, transparent: m.transparent, polygonOffset: m.polygonOffset, polygonOffsetFactor: m.polygonOffsetFactor, polygonOffsetUnits: m.polygonOffsetUnits, metalness: 0, ...o }); if (m.emissiveMap) { s.emissive.copy(m.emissive); s.emissiveMap = m.emissiveMap; s.emissiveIntensity = m.emissiveIntensity; } return s; }
  solid(m, o, car) {
    const s = this.base(m, o); s.onBeforeCompile = (x) => { x.fragmentShader = noSky(x.fragmentShader); if (car) x.fragmentShader = x.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n#ifdef USE_MAP\n roughnessFactor = mix(.05, roughnessFactor, smoothstep(.02, .10, dot(sampledDiffuseColor.rgb, vec3(.33))));\n#endif'); }; s.customProgramCacheKey = () => 'solid' + !!car; return s;
  }
  ground(m, o) {
    const s = this.base(m, { roughness: 1 }), U = this.U, f = (v) => v.toFixed(3); s.customProgramCacheKey = () => 'ground' + o.tile + o.tex + !!o.paint; s.onBeforeCompile = (x) => {
      Object.assign(x.uniforms, U, { tMic: { value: this.T[o.tex] } }); x.vertexShader = x.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <project_vertex>', '#include <project_vertex>\nvW = (modelMatrix * vec4(transformed, 1.)).xyz;');
      x.fragmentShader = noSky(x.fragmentShader, '(1. - uRefK)').replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform sampler2D tMic, tNoise, tRef; uniform mat4 uRefM; uniform vec4 uRefP; uniform float uRefK, uWet, uTime;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          vec4 mic = texture2D(tMic, vW.xz / ${f(o.tile)}), mac = texture2D(tMic, vW.zx / ${f(o.tile * 7.3)} + .31); vec2 nz = texture2D(tNoise, vW.xz / 41.).rg; float hgt = mic.b * .62 + mac.b * .38;
          diffuseColor.rgb *= 1. + ${f(o.tone)} * ((hgt - .5) * 1.5 + (mic.a - .5) * .35 + (nz.x - .5) * .28);
          ${o.lawn ? 'diffuseColor.rgb *= mix(vec3(.80, .92, .62), vec3(1.10, 1.02, .86), nz.y);' : ''} ${o.paint ? 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.10), .55 * smoothstep(.60, .80, mac.a * .5 + nz.y * .3 + (1. - mic.b) * .35));' : ''}
          float pud = ${o.lawn ? '0.' : `uWet * smoothstep(.55, .64, nz.x * .8 + nz.y * .2 + (.5 - hgt) * .12)`}; diffuseColor.rgb *= 1. - pud * .45;`)
        .replace('#include <roughnessmap_fragment>', `float roughnessFactor = clamp(${f(o.rough)} + (mic.a - .5) * .22 - (nz.y - .5) * .16, .05, 1.); roughnessFactor = mix(roughnessFactor, ${o.lawn ? '.6' : '.30'}, uWet * .85); roughnessFactor = mix(roughnessFactor, .04, pud);`)
        .replace('#include <normal_fragment_maps>', `vec3 gN = normal; vec2 slo = ((mic.xy - .5) + (mac.xy - .5) * .16) * 2. * ${f(o.bump)} * (1. - pud * .97) * (1. - uWet * .35);
          if (pud > .2) { vec2 c = floor(vW.xz * 2.2), r = fract(vW.xz * 2.2) - .5; float h = fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5), t = fract(uTime * .9 + h), e = length(r + (vec2(h, fract(h * 7.3)) - .5) * .4); slo += normalize(r + 1e-4) * sin((e - t * .45) * 60.) * smoothstep(.07, 0., abs(e - t * .45)) * (1. - t) * .10; }
          normal = normalize(normal + mat3(viewMatrix) * vec3(slo.x, 0., slo.y));`)
        .replace('#include <opaque_fragment>', `${o.dry ? `if (uRefK > 0.) {
            vec4 rc = uRefM * vec4(vW, 1.); vec2 ru = rc.xy / rc.w + vec2(slo.x * .018, slo.y * .04); float nv = clamp(dot(gN, normalize(vViewPosition)), 0., 1.), F = .02 + .98 * pow(1. - nv, 5.), lod = roughnessFactor * 6.2, sp = roughnessFactor * .035;
            vec3 R = textureLod(tRef, ru, lod).rgb * .4 + textureLod(tRef, ru + vec2(0., sp), lod).rgb * .3 + textureLod(tRef, ru - vec2(0., sp), lod).rgb * .3; float k = F * exp(-abs(dot(uRefP, vec4(vW, 1.))) * 2.2) * mix(mix(${f(o.dry)}, .62, uWet), 1., pud) * uRefK; outgoingLight = mix(outgoingLight, R, clamp(k, 0., .96)); }` : ''}\n#include <opaque_fragment>`);
    }; return s;
  }
  on(v) {
    const w = this.w, map = v ? this.swap : new Map([...this.swap].map(([a, b]) => [b, a])); this.scene.traverse((o) => { if (o.material && map.has(o.material)) o.material = map.get(o.material); }); for (const k in w.mats) if (map.has(w.mats[k].m)) w.mats[k].m = map.get(w.mats[k].m);
    w.lamp.material.color.setScalar(v ? 5 : 1); w.fleet.lampMat.uniforms.gain.value = v ? 3.2 : 1; w.fleet.beam.material.color.setScalar(v ? 0.3 : 1); w.life.halo.material.color.setScalar(v ? 1.5 : 1); const D = w.dome.material; D.onBeforeCompile = v ? (x) => { x.uniforms.sunD = { value: w.sunDir }; x.uniforms.sunK = this.sunK ||= { value: 0 }; x.vertexShader = x.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vD;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvD = position;'); x.fragmentShader = x.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vD; uniform vec3 sunD; uniform float sunK;').replace('#include <opaque_fragment>', 'float sd = dot(normalize(vD), sunD); outgoingLight *= 1. + sunK * (smoothstep(.9994, .9998, sd) * 22. + pow(max(sd, 0.), 380.) * 1.4);\n#include <opaque_fragment>'); } : () => {}; D.customProgramCacheKey = () => 'dome' + v; D.needsUpdate = true;
    if (!v) { this.free(); for (const m of this.swap.values()) { m.normalMap?.dispose(); m.roughnessMap?.dispose(); m.dispose(); } for (const t of Object.values(this.T)) t.dispose(); for (const m of [this.pre, this.down, this.up, this.blur, this.air, this.end]) m.dispose(); this.q.geometry.dispose(); w.setSky(w.time, w.rain); }
  }
  // called after the time of day or the weather changes
  sky() {
    const w = this.w, n = w.time === 'night', s = w.time === 'sunset', r = w.rain, E = this.end.uniforms; for (const m of this.swap.values()) { m.envMap = w.env; m.envMapIntensity = n ? 0.9 : 1; m.needsUpdate = true; } this.U.uWet.value = r ? 1 : 0; for (const k of ['asphalt', 'concrete', 'mark', 'grass']) w.mats[k].m.color.setScalar(r ? 0.62 : 1);
    const e = n ? 2.1 : s ? 0.7 : r ? 0.3 : 0; for (const k of ['f0', 'f1', 'f2', 'f3', 'shop']) w.mats[k].m.emissiveIntensity = k === 'shop' ? e * 0.42 : e; (this.sunK ||= { value: 0 }).value = r || n ? (n && !r ? 0.12 : 0) : 1;
    this.pre.uniforms.th.value = n ? 0.95 : s ? 2.4 : 2.9; this.dens = r ? (n ? 0.0006 : 0.0010) : n ? 0.0010 : s ? 0.0050 : 0.0014; E.bloom.value = n ? 0.16 : 0.15;
    const [sat, con, lift, gain] = r ? [0.90, 0.10, [0.010, 0.018, 0.026], [0.985, 1, 1.02]] : n ? [1.02, 0.14, [0.004, 0.012, 0.030], [1.03, 1.0, 0.97]] : s ? [1.10, 0.16, [0.022, 0.006, 0.030], [1.045, 1.0, 0.95]] : [1.08, 0.20, [0.000, 0.012, 0.022], [1.025, 1.005, 0.975]]; E.sat.value = sat; E.con.value = con; E.lift.value.setRGB(...lift); E.gain.value.setRGB(...gain); E.ex.value = w.look.exp;
  }
  // ---------- picture buffers ----------
  free() { for (const t of this.rt || []) t.dispose(); this.rt = null; }
  size(W, H) {
    if (this.rt && this.W === W && this.H === H) return; this.free(); this.W = W; this.H = H; const t = (w, h, o = {}) => { const q = new THREE.WebGLRenderTarget(Math.max(2, w | 0), Math.max(2, h | 0), { type: HF, depthBuffer: false, ...o }); this.rt.push(q); return q; }; this.rt = []; const d = new THREE.DepthTexture(W, H, THREE.UnsignedIntType);
    this.hdr = t(W, H, { depthBuffer: true, samples: 4, depthTexture: d }); this.cab = t(W, H, { depthBuffer: true, samples: 4 }); this.ref = t(W / 2, H / 2, { depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.vol = [t(W / 2, H / 2), t(W / 2, H / 2)]; this.mips = []; for (let i = 1; i < 7; i++) this.mips.push(t(W / 2 ** i, H / 2 ** i)); this.U.tRef.value = this.ref.texture;
  }
  pass(m, target) { this.q.material = m; this.gl.setRenderTarget(target); this.gl.render(this.qs, this.qc); }
  // draw the world as seen in the wet or worn road: the same view, turned upside down at the road surface
  reflect(cam, car) {
    const p = car.p, fx = -Math.sin(car.yaw), fz = -Math.cos(car.yaw), c = M.ground(p[0], p[2]).y, a = M.ground(p[0] + fx * 7, p[2] + fz * 7).y, b = M.ground(p[0] - fx * 5, p[2] - fz * 5).y, N = this.a.set(-(a - b) / 12 * fx, 1, -(a - b) / 12 * fz).normalize(), y = (a + b + c) / 3 + 0.0; this.plane.setFromNormalAndCoplanarPoint(N, this.b.set(p[0] + fx, y, p[2] + fz)); const { normal: n, constant: k } = this.plane, r = this.rc, m = this.m;
    m.set(1 - 2 * n.x * n.x, -2 * n.x * n.y, -2 * n.x * n.z, -2 * n.x * k, -2 * n.x * n.y, 1 - 2 * n.y * n.y, -2 * n.y * n.z, -2 * n.y * k, -2 * n.x * n.z, -2 * n.y * n.z, 1 - 2 * n.z * n.z, -2 * n.z * k, 0, 0, 0, 1); r.matrixWorld.multiplyMatrices(m, cam.matrixWorld).multiply(this.flip ||= new THREE.Matrix4().makeScale(-1, 1, 1)); r.matrixWorldInverse.copy(r.matrixWorld).invert(); r.projectionMatrix.copy(cam.projectionMatrix); r.near = cam.near; r.far = cam.far;
    this.U.uRefM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(r.projectionMatrix).multiply(r.matrixWorldInverse); this.U.uRefP.value.set(n.x, n.y, n.z, k);
    const pl = (this.pl ||= new THREE.Plane()).copy(this.plane).applyMatrix4(r.matrixWorldInverse), P = r.projectionMatrix.elements, C = new V4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant + 0.02), Q = new V4((Math.sign(C.x) + P[8]) / P[0], (Math.sign(C.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]); C.multiplyScalar(2 / C.dot(Q)); P[2] = C.x; P[6] = C.y; P[10] = C.z + 1; P[14] = C.w; r.projectionMatrixInverse.copy(r.projectionMatrix).invert();
    this.gl.setRenderTarget(this.ref); this.gl.clear(); this.gl.render(this.scene, r);
  }
  render(cam, icam, inside, out, car, lit, sunShadow) {
    const gl = this.gl, w = this.w, s = gl.getDrawingBufferSize(this.sz ||= new THREE.Vector2()), A = this.air.uniforms, E = this.end.uniforms, n = w.time === 'night'; this.size(s.x, s.y); this.f = (this.f || 0) + 1; this.U.uTime.value = w.t % 1000;
    w.life.glow(0.26); this.U.uRefK.value = 0; const ru = this.U.tRef; ru.value = this.T.noise; this.reflect(cam, car); ru.value = this.ref.texture; this.U.uRefK.value = 1;
    gl.setRenderTarget(this.hdr); gl.clear(); gl.render(this.scene, cam); if (out) gl.render(inside, icam); this.U.uRefK.value = 0;
    if (!out) { gl.setClearAlpha(0); gl.setRenderTarget(this.cab); gl.clear(); gl.setClearAlpha(1); sunShadow(); gl.render(inside, icam); }
    // air
    const sun = w.sun; if (sun.shadow.map) {
      A.tD.value = this.hdr.depthTexture; A.tS.value = sun.shadow.map.texture; A.uS.value = sun.shadow.matrix; A.iPV.value.copy(cam.matrixWorld).multiply(cam.projectionMatrixInverse); A.eye.value.setFromMatrixPosition(cam.matrixWorld); A.sunC.value.copy(sun.color).multiplyScalar(sun.intensity); A.dens.value = this.dens; A.frame.value = this.f % 8; A.night.value = n ? 1 : 0;
      if (n) { if (this.f % 12 === 1) { const e = A.eye.value; this.near = M.lamps.map((l) => { const x = l.x + l.ax * 1.9, z = l.z + l.az * 1.9; return [Math.hypot(x - e.x, z - e.z), x, z, l]; }).filter((l) => l[0] < 95).sort((a, b) => a[0] - b[0]).slice(0, 10); } A.lamp.value.forEach((v, i) => { const l = this.near?.[i]; l ? v.set(l[1], M.ground(l[3].x, l[3].z).y + 7.7, l[2], (w.rain ? 1.7 : 1) * Math.min(1, (95 - l[0]) / 30)) : v.set(0, 0, 0, 0); }); const S = w.life.spot; A.hk.value = lit ? (w.rain ? 0.16 : 0.06) : 0; A.hp.value.copy(S.position); A.hd.value.copy(S.target.position).sub(S.position).normalize(); }
      this.pass(this.air, this.vol[0]); const B = this.blur.uniforms; B.t.value = this.vol[0].texture; B.px.value.set(1 / this.vol[0].width, 0); this.pass(this.blur, this.vol[1]); B.t.value = this.vol[1].texture; B.px.value.set(0, 1 / this.vol[0].height); this.pass(this.blur, this.vol[0]);
    }
    // glow
    const m = this.mips, S = (p, t) => { p.uniforms.t.value = t.texture; p.uniforms.px.value.set(1 / t.width, 1 / t.height); }; S(this.pre, this.hdr); this.pass(this.pre, m[0]); for (let i = 1; i < m.length; i++) { S(this.down, m[i - 1]); this.pass(this.down, m[i]); } for (let i = m.length - 1; i > 0; i--) { S(this.up, m[i]); this.up.uniforms.k.value = 0.85; this.pass(this.up, m[i - 1]); }
    E.tW.value = this.hdr.texture; E.tC.value = this.cab.texture; E.tB.value = m[0].texture; E.tB2.value = m[4].texture; E.tA.value = this.vol[0].texture; E.cab.value = out ? 0 : 1; E.time.value = this.f % 64; E.ex.value = gl.toneMappingExposure; this.pass(this.end, null); w.life.glow(2.4);
  }
}
