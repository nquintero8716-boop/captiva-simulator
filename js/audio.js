// All sound is generated live from the physics: engine speed, load, tyre slip, road and wind.
export class Sound {
  constructor() { this.vol = 0.7; }
  wake() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return; let x; try { x = this.ctx = new A(); } catch { return; }
    const G = (v, to) => { const g = x.createGain(); g.gain.value = v; g.connect(to); return g; }, Fl = (t, f, q, to) => { const b = x.createBiquadFilter(); b.type = t; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
    this.master = G(this.vol, x.destination); const buf = x.createBuffer(1, x.sampleRate * 2, x.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.buf = buf;
    const N = (to) => { const s = x.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(to); s.start(); return s; };
    this.eg = G(0, this.master); this.lp = Fl('lowpass', 500, 0.6, this.eg);
    // four-cylinder harmonics: two firing pulses per turn, with weaker half orders
    const n = 14, re = new Float32Array(n), im = new Float32Array(n); [0, .16, .10, .12, 1, .10, .16, .07, .55, .05, .08, .03, .26, .03].forEach((v, i) => { im[i] = v; }); this.osc = x.createOscillator(); this.osc.setPeriodicWave(x.createPeriodicWave(re, im)); this.osc.connect(this.lp); this.osc.start();
    this.ing = G(0, this.lp); N(Fl('bandpass', 320, 0.8, this.ing));
    this.road = G(0, this.master); N(Fl('lowpass', 190, 0.5, this.road)); this.wind = G(0, this.master); N(this.wf = Fl('bandpass', 600, 0.4, this.wind)); this.sq = G(0, this.master); N(this.sf = Fl('bandpass', 900, 7, this.sq)); this.grass = G(0, this.master); N(Fl('bandpass', 420, 0.7, this.grass));
    this.rainG = G(0, this.master); N(Fl('highpass', 1700, 0.3, this.rainG)); this.rainL = G(0, this.master); N(Fl('bandpass', 420, 0.5, this.rainL)); this.town = G(0, this.master); N(Fl('lowpass', 260, 0.4, this.town)); this.brk = G(0, this.master); N(Fl('bandpass', 2600, 14, this.brk));
    this.whine = x.createOscillator(); this.whine.type = 'triangle'; this.wg = G(0, this.master); this.whine.connect(this.wg); this.whine.start(); this.fan = G(0, this.master); N(Fl('bandpass', 900, 0.4, this.fan));
    this.hn = G(0, this.master); for (const f of [415, 523]) { const o = x.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(Fl('lowpass', 1900, 1, this.hn)); o.start(); }
  }
  burst(f, q, v, t, type = 'bandpass') { const x = this.ctx; if (!x) return; const s = x.createBufferSource(), b = x.createBiquadFilter(), g = x.createGain(); s.buffer = this.buf; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.setValueAtTime(v, x.currentTime); g.gain.exponentialRampToValueAtTime(0.0008, x.currentTime + t); s.connect(b); b.connect(g); g.connect(this.master); s.start(x.currentTime, Math.random()); s.stop(x.currentTime + t); }
  play(n, v = 1) {
    if (!this.ctx) return;
    if (n === 'shift') this.burst(700, 2, 0.35, 0.07); if (n === 'hand') { for (let i = 0; i < 4; i++) setTimeout(() => this.burst(1500, 4, 0.25, 0.03), i * 45); } if (n === 'deny') this.burst(260, 3, 0.4, 0.09); if (n === 'grind') for (let i = 0; i < 9; i++) setTimeout(() => this.burst(1100 + Math.random() * 600, 3, 0.35, 0.05), i * 28);
    if (n === 'tick') this.burst(2300, 6, 0.22, 0.025); if (n === 'tock') this.burst(1500, 6, 0.2, 0.025); if (n === 'starter') for (let i = 0; i < 8; i++) setTimeout(() => this.burst(480 + (i % 2) * 90, 2.5, 0.5, 0.11), i * 100);
    if (n === 'pass') [523, 659, 784].forEach((f, i) => { const x = this.ctx, t = x.currentTime + i * 0.13, o = x.createOscillator(), g = x.createGain(); o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.55); });
    if (n === 'thump') this.burst(85, 0.7, Math.min(1.4, v), 0.16, 'lowpass'); if (n === 'crash') { this.burst(140, 0.5, Math.min(2.5, 0.4 + v * 0.25), 0.4, 'lowpass'); this.burst(1500, 0.6, Math.min(1, v * 0.09), 0.5); } if (n === 'cone') this.burst(500, 1.5, Math.min(0.9, 0.2 + v * 0.06), 0.12);
  }
  chirp() { const x = this.ctx, t = x.currentTime, f0 = 2600 + Math.random() * 1500, p = x.createStereoPanner?.() || x.createGain(); if (p.pan) p.pan.value = Math.random() * 1.6 - 0.8; p.connect(this.master); for (let i = 0, n = 2 + Math.random() * 4 | 0; i < n; i++) { const o = x.createOscillator(), g = x.createGain(), a = t + i * 0.13; o.frequency.setValueAtTime(f0, a); o.frequency.exponentialRampToValueAtTime(f0 * (1.25 - Math.random() * 0.5), a + 0.08); g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(0.012, a + 0.015); g.gain.linearRampToValueAtTime(0, a + 0.09); o.connect(g); g.connect(p); o.start(a); o.stop(a + 0.1); } }
  horn(on) { if (this.ctx) this.hn.gain.setTargetAtTime(on ? 0.11 : 0, this.ctx.currentTime, 0.012); }
  update(car, e = {}) {
    const x = this.ctx; if (!x) return; const t = x.currentTime, S = (p, v, k = 0.035) => p.setTargetAtTime(v, t, k), r = car.rpm, L = car.running ? car.load || 0 : 0, v = Math.abs(car.speed); this.master.gain.setTargetAtTime(this.vol, t, 0.05);
    S(this.osc.frequency, Math.max(4, r / 120)); S(this.lp.frequency, 190 + r * 0.13 + L * (300 + r * 0.22)); S(this.eg.gain, r < 60 ? 0 : (e.out ? 1.35 : 1) * (0.09 + 0.10 * r / 6500 + L * 0.17)); S(this.ing.gain, L * 0.5 * r / 6500 + 0.02);
    S(this.road.gain, Math.min(0.5, v * 0.013)); S(this.wind.gain, Math.min(0.42, (v / 50) ** 2 * 0.55)); S(this.wf.frequency, 380 + v * 13); const o = e.out ? 1.5 : 1;
    S(this.rainG.gain, e.rain ? 0.035 * o + v * 0.0012 : 0, 0.3); S(this.rainL.gain, e.rain ? 0.12 : 0, 0.3); S(this.town.gain, 0.07 * (e.city || 0) * o, 0.5); S(this.fan.gain, L >= 0 && car.running && !e.out ? 0.010 : 0, 0.3);
    S(this.whine.frequency, 60 + v * 31); S(this.wg.gain, Math.min(0.010, v * 0.0007) * (car.gear < 0 ? 5 : 1)); S(this.brk.gain, car.w[0].brk > 150 && v > 0.4 && v < 5 ? 0.03 : 0, 0.08);
    if (!e.night && !e.rain && e.city > 0.4 && Math.random() < 0.006) this.chirp(); if (e.wipe > 0 && (e.wipe > 0.5) !== this.wp) { this.wp = e.wipe > 0.5; this.burst(240, 1.2, 0.16, 0.22); }
    let sl = 0, gr = 0; for (const w of car.w) { if (w.g.mat === 2) gr = 1; else sl = Math.max(sl, Math.max(0, w.rho - 0.85) * Math.min(1, w.Fn / 3500) * Math.min(1, (Math.abs(w.Vsx) + Math.abs(w.Vy)) / 2.5)); }
    S(this.sq.gain, Math.min(0.5, sl * 0.45), 0.05); S(this.sf.frequency, 760 + v * 9 + sl * 90, 0.06); S(this.grass.gain, gr * Math.min(0.5, v * 0.04));
  }
}
