// The house band. Every track is written and synthesised here, sample by
// sample, in a worker: no recordings, no samples, no libraries. Notes wrap
// around the end of the buffer, so each piece loops without a seam.

const TAU = Math.PI * 2;
const hz = m => 440 * 2 ** ((m - 69) / 12);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const random = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// rounds the corner off a saw or square so it doesn't alias
const blep = (p, f) => { if (p < f) { p /= f; return p + p - p * p - 1; } if (p > 1 - f) { p = (p - 1) / f; return p * p + p + p + 1; } return 0; };

const MAJOR = [0, 2, 4, 5, 7, 9, 11], MINOR = [0, 2, 3, 5, 7, 8, 10], PENTA = [0, 3, 5, 7, 10], DORIAN = [0, 2, 3, 5, 7, 9, 10], MIXO = [0, 2, 4, 5, 7, 9, 10];

class Session {
  constructor({ bpm, bars = 16, root, scale = MAJOR, seed = 1, swing = 0, steps = 16, div = 4 }, sr) {
    Object.assign(this, { bpm, bars, root, scale, sr, swing, steps });
    this.step = 60 / bpm / div * sr;               // one grid step, in samples (a sixteenth unless div says otherwise)
    this.n = Math.round(this.step * steps * bars);
    this.rnd = random(seed);
    this.bus = {};
  }
  on(name) { return this.bus[name] ??= [new Float32Array(this.n), new Float32Array(this.n)]; }
  at(bar, step) { return (bar * this.steps + step + (step % 2 ? this.swing : 0)) * this.step; }
  // a scale degree (0 is the root) as a MIDI note
  deg(d, oct = 0) { const k = this.scale.length; return this.root + 12 * (oct + Math.floor(d / k)) + this.scale[((d % k) + k) % k]; }
  chord(d, size = 3) { return Array.from({ length: size }, (_, i) => d + i * 2); }

  put(bus, t, len, vel, pan, fn) {
    const [L, R] = this.on(bus), n = this.n, a = vel * Math.cos((pan + 1) * Math.PI / 4), b = vel * Math.sin((pan + 1) * Math.PI / 4);
    let i = Math.round(t + (this.rnd() - 0.5) * 0.004 * this.sr); // nobody plays exactly on the grid
    i = ((i % n) + n) % n;
    len = Math.min(Math.floor(len), n);
    for (let k = 0; k < len; k++) { const s = fn(k); L[i] += s * a; R[i] += s * b; if (++i >= n) i = 0; }
  }

  // ---------- Strings: Karplus-Strong ----------
  pluck(bus, t, midi, sec, vel, pan = 0, { bright = 0.6, ring = 0.995, pick = 0.18, mute = 0 } = {}) {
    const { sr } = this, period = sr / hz(midi) - 0.5, size = Math.floor(period), frac = period - size;
    const d = new Float32Array(size + 1); let y = 0;
    for (let i = 0; i <= size; i++) { y += (this.rnd() * 2 - 1 - y) * clamp(bright, 0.05, 1); d[i] = y; }
    const e = d.slice(), p = Math.max(1, Math.floor(size * pick)); let dc = 0;
    for (let i = 0; i <= size; i++) { d[i] = e[i] - e[(i + p) % (size + 1)]; dc += d[i]; }
    dc /= size + 1; for (let i = 0; i <= size; i++) d[i] -= dc;
    const g = ring ** (hz(midi) > 300 ? 0.7 : 1) * (1 - mute * 0.04), len = sec * sr, rel = 0.03 * sr;
    let w = 0, last = 0, ap = 0, apx = 0;
    this.put(bus, t, len + rel, vel * 1.5, pan, k => {
      const x = d[w], lp = g * ((1 - 0.5 * (1 - bright * 0.55)) * x + 0.5 * (1 - bright * 0.55) * last);
      last = x; const c = (1 - frac) / (1 + frac); const o = c * lp + apx - c * ap; apx = lp; ap = o;
      d[w] = o; if (++w > size) w = 0;
      return x * (k > len ? 1 - (k - len) / rel : 1);
    });
  }

  // ---------- Keys: band-limited waves, a filter with its own envelope ----------
  synth(bus, t, midi, sec, vel, pan = 0, o = {}) {
    const { sr } = this, { wave = 'saw', voices = 1, detune = 0.08, a = 0.005, d = 0.2, s = 0.6, r = 0.08, cut = 2000, env = 0, fd = 0.2, q = 0.3, glide = 0, from = midi, vib = 0, spread = 0 } = o;
    const len = sec * sr, rel = r * sr, A = a * sr, Dk = Math.exp(-1 / (d * sr)), Fk = Math.exp(-1 / (fd * sr));
    for (let v = 0; v < voices; v++) {
      const off = voices > 1 ? (v / (voices - 1) * 2 - 1) : 0;
      let ph = this.rnd(), amp = 1, fe = 1, lo = 0, bp = 0, m = glide ? from : midi;
      const G = glide ? 1 - Math.exp(-1 / (glide * sr)) : 1, target = midi + off * detune;
      let f = hz(m + off * detune) / sr, c = 0;
      this.put(bus, t, len + rel, vel / Math.sqrt(voices), clamp(pan + off * spread, -1, 1), k => {
        if (!(k & 15)) {
          m += (target - m) * (1 - (1 - G) ** 16);
          f = hz((glide ? m : target) + (vib ? vib * Math.sin(TAU * 5.2 * k / sr) * Math.min(1, k / sr / 0.35) : 0)) / sr;
          c = 2 * Math.sin(Math.PI * clamp((cut + env * fe) / sr, 0.001, 0.16));
          fe *= Fk ** 16;
        }
        ph += f; if (ph >= 1) ph--;
        let x;
        if (wave === 'saw') x = 2 * ph - 1 - blep(ph, f);
        else if (wave === 'square') { const h = (ph + 0.5) % 1; x = (ph < 0.5 ? 1 : -1) + blep(ph, f) - blep(h, f); x *= 0.7; }
        else if (wave === 'tri') x = 1 - 4 * Math.abs(ph - 0.5);
        else x = Math.sin(TAU * ph);
        for (let u = 0; u < 2; u++) { lo += c * bp; bp += c * (x - lo - (1.6 - q * 1.5) * bp); }
        amp = s + (amp - s) * Dk;
        return lo * amp * Math.min(1, k / A) * (k > len ? (1 - (k - len) / rel) ** 2 : 1);
      });
    }
  }
  // Two-operator FM: electric piano, bells, kalimba
  fm(bus, t, midi, sec, vel, pan = 0, { ratio = 1, index = 1.2, d = 0.9, tine = 0.25, id = 0.35 } = {}) {
    const { sr } = this, w = TAU * hz(midi) / sr, len = sec * sr, rel = 0.12 * sr;
    this.put(bus, t, len + rel, vel, pan, k => {
      const e = Math.exp(-k / (d * sr)), i = index * Math.exp(-k / (id * sr));
      return (Math.sin(w * k + i * Math.sin(w * ratio * k)) + tine * Math.sin(w * 7.02 * k) * Math.exp(-k / (0.05 * sr))) * e * Math.min(1, k / 60) * (k > len ? 1 - (k - len) / rel : 1);
    });
  }
  // A wordless voice: a buzz through three formants
  voice(bus, t, midi, sec, vel, pan = 0, { vowel = 'a', from = midi, breath = 0.05 } = {}) {
    const { sr, rnd } = this, F = { a: [760, 1250, 2700], o: [450, 850, 2600], e: [480, 1900, 2650], u: [330, 780, 2400] }[vowel], g = [1, 0.55, 0.22];
    const st = F.map(f => { const r = Math.exp(-Math.PI * (70 + f * 0.05) / sr); return [2 * r * Math.cos(TAU * f / sr), -r * r, (1 - r) * 2 * Math.sin(TAU * f / sr), 0, 0]; });
    let ph = 0, m = from; const len = sec * sr, rel = 0.09 * sr;
    this.put(bus, t, len + rel, vel * 2.2, pan, k => {
      m += (midi - m) * 0.0009;
      const f = hz(m + 0.18 * Math.sin(TAU * 5.4 * k / sr) * Math.min(1, k / sr / 0.3)) / sr;
      ph += f; if (ph >= 1) ph--;
      const x = (2 * ph - 1) * 0.6 + (rnd() * 2 - 1) * breath; let y = 0;
      st.forEach((z, i) => { const o = z[2] * x + z[0] * z[3] + z[1] * z[4]; z[4] = z[3]; z[3] = o; y += o * g[i] * 3; });
      return y * Math.min(1, k / (0.02 * sr)) * (k > len ? 1 - (k - len) / rel : 1);
    });
  }

  // ---------- Drums ----------
  kick(t, vel = 1, { f = 48, punch = 130, d = 0.28 } = {}) {
    const { sr } = this; let ph = 0;
    this.put('drums', t, d * 3 * sr, vel, 0, k => { ph += (f + punch * Math.exp(-k / (0.022 * sr))) / sr; return (Math.sin(TAU * ph) * Math.exp(-k / (d * sr)) + (k < 90 ? (1 - k / 90) * 0.25 : 0)) * 0.95; });
  }
  snare(t, vel = 1, { f = 190, d = 0.13, tone = 0.5, air = 0.55 } = {}) {
    const { sr, rnd } = this; let lp = 0, hp = 0;
    this.put('drums', t, d * 5 * sr, vel, 0.05, k => { const n = rnd() * 2 - 1; lp += (n - lp) * air; hp += (lp - hp) * 0.09; return (lp - hp) * 0.75 * Math.exp(-k / (d * sr)) + tone * Math.sin(TAU * f * k / sr * (1 + 0.4 * Math.exp(-k / 300))) * Math.exp(-k / (0.06 * sr)); });
  }
  clap(t, vel = 1, d = 0.12) {
    const { sr, rnd } = this; let b1 = 0, b2 = 0;
    this.put('drums', t, d * 5 * sr, vel, -0.08, k => { const n = rnd() * 2 - 1; b1 += (n - b1) * 0.32; b2 += (b1 - b2) * 0.10; const s = k / sr; const e = s < 0.03 ? Math.exp(-(s % 0.01) / 0.004) : Math.exp(-(s - 0.03) / d); return (b1 - b2) * e * 1.5; });
  }
  hat(t, vel = 1, d = 0.03, pan = 0.25) {
    const { sr, rnd } = this; let x1 = 0, y = 0;
    this.put('drums', t, d * 5 * sr, vel * 0.5, pan, k => { const n = rnd() * 2 - 1; y = 0.62 * (y + n - x1); x1 = n; return y * Math.exp(-k / (d * sr)); });
  }
  tom(t, midi, vel = 1, pan = 0) {
    const { sr } = this; let ph = 0; const f = hz(midi);
    this.put('drums', t, 0.7 * sr, vel, pan, k => { ph += f * (1 + 0.5 * Math.exp(-k / (0.03 * sr))) / sr; return Math.sin(TAU * ph) * Math.exp(-k / (0.17 * sr)); });
  }

  // ---------- The desk ----------
  drive(bus, amount, tone = 0.35) {
    for (const c of this.on(bus)) { let lp = 0, l2 = 0, dc = 0; for (let p = 0; p < 2; p++) for (let i = 0; i < c.length; i++) { const x = p ? null : c[i]; if (p) break; dc += (x - dc) * 0.002; const y = Math.tanh((x - dc) * amount + 0.12) - 0.119; lp += (y - lp) * tone; l2 += (lp - l2) * tone; c[i] = l2; } }
  }
  chorus(bus, depth = 0.0025, rate = 0.8, mix = 0.5) {
    const n = this.n, w = TAU * Math.max(1, Math.round(rate * n / this.sr)) / n; // whole cycles, so it still loops
    this.on(bus).forEach((c, ch) => { const d = c.slice(); for (let i = 0; i < n; i++) { const p = i - (0.012 + depth * Math.sin(w * i + ch * 1.7)) * this.sr, j = Math.floor(p), f = p - j; c[i] = d[i] * (1 - mix * 0.5) + mix * (d[(j + n) % n] * (1 - f) + d[(j + 1 + n) % n] * f); } });
  }
  echo(bus, steps, fb = 0.35, mix = 0.3) {
    const n = this.n, d = Math.round(steps * this.step), [L, R] = this.on(bus), wl = L.slice(), wr = R.slice();
    for (let p = 0; p < 3; p++) for (let i = 0; i < n; i++) { const j = (i - d + n) % n, a = L[i] + fb * wr[j], b = R[i] + fb * wl[j]; wl[i] = a; wr[i] = b; }
    for (let i = 0; i < n; i++) { L[i] += mix * (wr[(i - d + n) % n]); R[i] += mix * (wl[(i - d + n) % n]); }
  }
  duck(bus, hits, depth = 0.7, sec = 0.22) {
    const n = this.n, g = new Float32Array(n).fill(1);
    for (const h of hits) for (let k = 0; k < sec * this.sr * 3; k++) { const i = (Math.round(h) + k) % n; g[i] = Math.min(g[i], 1 - depth * Math.exp(-k / (sec * this.sr))); }
    for (const c of this.on(bus)) for (let i = 0; i < n; i++) c[i] *= g[i];
  }
  room(sends, size = 0.8, damp = 0.35) {
    const n = this.n, k = this.sr / 44100, out = [new Float32Array(n), new Float32Array(n)], src = new Float32Array(n);
    for (const [b, g] of Object.entries(sends)) { const [L, R] = this.on(b); for (let i = 0; i < n; i++) src[i] += (L[i] + R[i]) * g * 0.5; }
    out.forEach((o, ch) => {
      for (const c of [1557, 1617, 1491, 1422, 1277, 1356]) {
        const d = new Float32Array(Math.round((c + ch * 23) * k)); let w = 0, lp = 0;
        for (let p = 0; p < 2; p++) for (let i = 0; i < n; i++) { const y = d[w]; lp += (y - lp) * (1 - damp); d[w] = src[i] * 0.16 + lp * (0.7 + size * 0.27); if (++w >= d.length) w = 0; if (p) o[i] += y; }
      }
      for (const a of [225, 556, 441]) { const d = new Float32Array(Math.round((a + ch * 23) * k)); let w = 0; for (let p = 0; p < 2; p++) for (let i = 0; i < n; i++) { const x = o[i], y = d[w]; d[w] = x + y * 0.5; if (++w >= d.length) w = 0; if (p) o[i] = y - x; } }
    });
    this.bus.room = out;
  }
  mix(levels) {
    const n = this.n, out = [new Float32Array(n), new Float32Array(n)];
    for (const [b, g] of Object.entries(levels)) if (this.bus[b]) this.bus[b].forEach((c, ch) => { for (let i = 0; i < n; i++) out[ch][i] += c[i] * g; });
    let e = 0; for (const c of out) { let hp = 0; for (let i = 0; i < n; i++) { hp += (c[i] - hp) * 0.0035; c[i] -= hp; e += c[i] * c[i]; } }
    const g = 0.15 / Math.sqrt(e / (2 * n)); // every record at the same loudness
    for (const c of out) for (let i = 0; i < n; i++) c[i] = Math.tanh(c[i] * g * 1.15) * 0.92;
    return out;
  }

  // Wood on wood: rim clicks, and the planks of a txalaparta
  wood(t, midi, vel = 1, pan = 0, d = 0.05) {
    const { sr, rnd } = this, w = TAU * hz(midi) / sr;
    this.put('drums', t, d * 7 * sr, vel, pan, k => (Math.sin(w * k) + 0.5 * Math.sin(w * 2.76 * k) * Math.exp(-k / (0.012 * sr)) + (k < 60 ? (rnd() - 0.5) * 0.8 : 0)) * Math.exp(-k / (d * sr)));
  }
}

// ---------- Instruments ----------
// Each one: (session, bus, time, midi, seconds, velocity, pan)
const INST = {
  nylon:   (o, b, t, m, l, v, p) => o.pluck(b, t, m, l * 1.6, v * 1.3, p, { bright: 0.42, ring: 0.9955, pick: 0.32 }),
  clean:   (o, b, t, m, l, v, p) => o.pluck(b, t, m, l, v * 1.2, p, { bright: 0.8, ring: 0.993, pick: 0.12 }),
  jangle:  (o, b, t, m, l, v, p) => { o.pluck(b, t, m, l * 1.3, v, p, { bright: 0.86, ring: 0.996, pick: 0.09 }); o.pluck(b, t + 0.004 * o.sr, m + 12.04, l * 1.3, v * 0.55, p, { bright: 0.9, ring: 0.995, pick: 0.09 }); },
  mute:    (o, b, t, m, l, v, p) => o.pluck(b, t, m, Math.min(l, 0.09), v * 1.4, p, { bright: 0.85, ring: 0.98, mute: 0.7, pick: 0.1 }),
  fuzz:    (o, b, t, m, l, v, p) => { for (const [x, c] of [[-0.75, 0], [0.75, 0.07]]) o.pluck(b, t, m + c, l, v * 1.6, x, { bright: 0.55, ring: 0.9985, pick: 0.22 }); },
  power:   (o, b, t, m, l, v, p) => { for (const [x, c] of [[-0.8, 0], [0.8, 0.08]]) for (const i of [0, 7, 12]) o.pluck(b, t, m + i + c, l, v * 1.1, x, { bright: 0.6, ring: 0.998, pick: 0.15 }); },
  tremolo: (o, b, t, m, l, v, p) => o.pluck(b, t, m, l * 1.4, v * 1.2, p, { bright: 0.6, ring: 0.9975, pick: 0.2 }),
  harpsi:  (o, b, t, m, l, v, p) => { o.pluck(b, t, m, l * 1.2, v * 0.9, p, { bright: 1, ring: 0.994, pick: 0.06 }); o.pluck(b, t, m + 12, l, v * 0.6, p, { bright: 1, ring: 0.992, pick: 0.06 }); },
  koto:    (o, b, t, m, l, v, p) => o.pluck(b, t, m, l * 1.8, v * 1.3, p, { bright: 0.75, ring: 0.9965, pick: 0.05 }),
  upright: (o, b, t, m, l, v, p) => o.pluck(b, t, m, l, v * 1.7, p, { bright: 0.28, ring: 0.9965, pick: 0.35 }),
  picked:  (o, b, t, m, l, v, p) => o.pluck(b, t, m, l, v * 1.6, p, { bright: 0.5, ring: 0.9975, pick: 0.16 }),
  slap:    (o, b, t, m, l, v, p) => { o.pluck(b, t, m, l * 0.8, v * 1.6, p, { bright: 0.95, ring: 0.9965, pick: 0.07 }); o.synth(b, t, m, l * 0.8, v * 0.5, p, { wave: 'sine', s: 0.7, cut: 900 }); },
  sub:     (o, b, t, m, l, v, p) => o.synth(b, t, m, l, v, p, { wave: 'sine', a: 0.01, s: 0.95, r: 0.12, cut: 900 }),
  rubber:  (o, b, t, m, l, v, p) => o.synth(b, t, m, l, v, p, { wave: 'square', cut: 260, env: 1700, fd: 0.07, s: 0.6, q: 0.6 }),
  growl:   (o, b, t, m, l, v, p) => o.synth(b, t, m, l, v, p, { voices: 2, detune: 0.07, s: 0.9, cut: 420, env: 700, fd: 0.14 }),
  round:   (o, b, t, m, l, v, p) => o.synth(b, t, m, l, v, p, { wave: 'tri', cut: 700, env: 600, fd: 0.08, s: 0.75 }),
  ep:      (o, b, t, m, l, v, p) => o.fm(b, t, m, l, v, p, { ratio: 1, index: 1.0, d: 1.5, tine: 0.16 }),
  piano:   (o, b, t, m, l, v, p) => { o.pluck(b, t, m, l * 1.5, v * 0.9, p, { bright: 0.33, ring: 0.9965, pick: 0.12 }); o.fm(b, t, m, l * 1.3, v * 0.55, p, { ratio: 2, index: 0.5, d: 0.9, tine: 0.03 }); },
  marimba: (o, b, t, m, l, v, p) => o.fm(b, t, m, 0.4, v * 1.2, p, { ratio: 3.93, index: 0.7, d: 0.17, id: 0.03, tine: 0.02 }),
  kalimba: (o, b, t, m, l, v, p) => o.fm(b, t, m, 1.1, v, p, { ratio: 5.4, index: 0.5, d: 0.45, id: 0.05, tine: 0.05 }),
  box:     (o, b, t, m, l, v, p) => o.fm(b, t, m, 1.6, v * 0.8, p, { ratio: 6.27, index: 0.55, d: 0.7, id: 0.2, tine: 0.08 }),
  bell:    (o, b, t, m, l, v, p) => o.fm(b, t, m, 1.6, v * 0.7, p, { ratio: 3.01, index: 1.4, d: 0.8, id: 0.5, tine: 0.05 }),
  organ:   (o, b, t, m, l, v, p) => { for (const [h, g] of [[0, 1], [12, 0.5], [19, 0.35], [24, 0.2]]) o.synth(b, t, m + h, l, v * g * 0.8, p, { wave: 'sine', a: 0.02, s: 1, r: 0.08, cut: 6000 }); },
  squeeze: (o, b, t, m, l, v, p) => { for (const [c, w] of [[-0.09, 'square'], [0.09, 'saw']]) o.synth(b, t, m + c, l, v * 0.6, p, { wave: w, a: 0.025, s: 0.9, r: 0.04, cut: 2700, q: 0.35 }); },
  strings: (o, b, t, m, l, v, p) => o.synth(b, t, m, l, v, p, { voices: 4, detune: 0.10, spread: 0.7, a: Math.min(0.25, l * 0.4), s: 1, r: 0.3, cut: 2100, vib: 0.06 }),
  stab:    (o, b, t, m, l, v, p) => o.synth(b, t, m, Math.min(l, 0.22), v, p, { voices: 3, detune: 0.08, spread: 0.5, a: 0.006, s: 0.7, r: 0.06, cut: 1500, env: 2600, fd: 0.1 }),
  brass:   (o, b, t, m, l, v, p) => o.synth(b, t, m, l, v, p, { voices: 3, detune: 0.09, spread: 0.5, a: 0.06, s: 0.85, r: 0.14, cut: 700, env: 1500, fd: 0.5 }),
  pad:     (o, b, t, m, l, v, p) => o.synth(b, t, m, l, v, p, { voices: 3, detune: 0.12, spread: 0.9, a: 0.7, s: 1, r: 1.0, cut: 900, env: 500, fd: 2 }),
  wall:    (o, b, t, m, l, v, p) => o.synth(b, t, m, l, v, p, { voices: 5, detune: 0.18, spread: 1, a: 0.015, s: 0.95, r: 0.12, cut: 4200, env: 1500, fd: 0.4 }),
  hollow:  (o, b, t, m, l, v, p) => o.synth(b, t, m, l, v, p, { wave: 'square', voices: 2, detune: 0.06, spread: 0.3, cut: 1500, env: 2000, fd: 0.12, s: 0.6 }),
  chip:    (o, b, t, m, l, v, p) => o.synth(b, t, m, l * 0.8, v * 0.8, p, { wave: 'square', cut: 7000, s: 0.75, a: 0.002, r: 0.01, d: 0.06 }),
  tri:     (o, b, t, m, l, v, p) => o.synth(b, t, m, l * 0.9, v, p, { wave: 'tri', cut: 5000, s: 1, a: 0.002, r: 0.01 }),
  blip:    (o, b, t, m, l, v, p) => o.synth(b, t, m, 0.05, v, p, { wave: 'saw', cut: 500, env: 3600, fd: 0.05, s: 0.3, q: 0.75, r: 0.05 }),
  whistle: (o, b, t, m, l, v, p) => o.synth(b, t, m, l, v, p, { wave: 'sine', glide: 0.03, from: m - 1.5, vib: 0.2, a: 0.03, r: 0.12, cut: 6000 }),
  flute:   (o, b, t, m, l, v, p) => { o.synth(b, t, m, l, v, p, { wave: 'tri', a: 0.06, r: 0.14, s: 0.9, cut: 1900, vib: 0.14, glide: 0.02, from: m - 0.6 }); let y = 0; o.put(b, t, l * o.sr, v * 0.09, p, k => { y += (o.rnd() * 2 - 1 - y) * 0.35; return y * Math.min(1, k / 900); }); },
  bend:    (o, b, t, m, l, v, p) => o.synth(b, t, m, l * 1.15, v, p, { voices: 2, detune: 0.05, a: 0.06, r: 0.3, s: 0.85, cut: 1200, env: 1000, fd: 0.5, glide: 0.07, from: m - 2, vib: 0.17 }),
  ahh:     (o, b, t, m, l, v, p) => o.voice(b, t, m, l, v, p, { vowel: 'a', from: m - 1 }),
  ooh:     (o, b, t, m, l, v, p) => o.voice(b, t, m, l, v, p, { vowel: 'u', breath: 0.12 }),
  felt:    (o, b, t, m, l, v, p) => { o.pluck(b, t, m, l * 1.4, v * 0.9, p, { bright: 0.2, ring: 0.9962, pick: 0.2 }); o.fm(b, t, m, l * 1.2, v * 0.4, p, { ratio: 1, index: 0.35, d: 0.8, tine: 0.02 }); },
  horn:    (o, b, t, m, l, v, p) => o.synth(b, t, m, l, v, p, { voices: 2, detune: 0.03, a: 0.05, s: 0.8, r: 0.12, cut: 900, env: 900, fd: 0.3, q: 0.45, glide: 0.03, from: m - 1, vib: 0.10 }),
  vibes:   (o, b, t, m, l, v, p) => o.fm(b, t, m, 1.8, v * 0.9, p, { ratio: 4, index: 0.45, d: 1.1, id: 0.25, tine: 0.03 }),
  chop:    (o, b, t, m, l, v, p) => o.voice(b, t, m, Math.min(l, 0.2), v, p, { vowel: ['a', 'o', 'e'][m % 3], from: m - (m % 2 ? 5 : 0) }),
};
const DRUM = {
  k: (o, t, v) => o.kick(t, v, { f: 50, d: 0.2 }),            K: (o, t, v) => o.kick(t, v, { f: 43, d: 0.34 }),   // tight, deep
  s: (o, t, v) => o.snare(t, v, { f: 200, d: 0.10 }),         S: (o, t, v) => o.snare(t, v, { f: 170, d: 0.2, tone: 0.65 }),
  b: (o, t, v) => o.snare(t, v * 0.55, { f: 230, d: 0.12, tone: 0.1, air: 0.3 }),                                  // brushes
  c: (o, t, v) => o.clap(t, v),                               h: (o, t, v) => o.hat(t, v * 0.7, 0.025),
  H: (o, t, v) => o.hat(t, v * 0.7, 0.12, -0.2),              z: (o, t, v) => o.hat(t, v * 0.42, 0.055, -0.35),   // open hat, shaker
  r: (o, t, v) => o.wood(t, 86, v * 0.6, 0.2, 0.02),          T: (o, t, v) => o.tom(t, 41, v, -0.4),
  t: (o, t, v) => o.tom(t, 48, v, 0.4),                       w: (o, t, v) => o.wood(t, 62, v, -0.45, 0.06),     W: (o, t, v) => o.wood(t, 69, v, 0.45, 0.05),
  n: (o, t, v) => o.hat(t, v * 0.8, 0.045, 0),                                                                    // console noise channel
};

// ---------- Weather ----------
// What is going on outside the room while the record plays
const WEATHER = {
  rain: (o, L) => { const { rnd, n } = o; for (const x of L) { let a = 0, b = 0; for (let i = -4000; i < n; i++) { const w = rnd() * 2 - 1; a += (w - a) * 0.55; b += (a - b) * 0.08; if (i >= 0) x[i] += (a - b) * 0.16; } for (let k = 0; k < n / 1500; k++) { const at = Math.floor(rnd() * n), v = rnd() ** 3 * 0.5, f = 0.12 + rnd() * 0.3; for (let i = 0; i < 260; i++) x[(at + i) % n] += v * Math.sin(i * f) * Math.exp(-i / 45); } } },
  waves: (o, L) => { const { rnd, n, sr } = o, c = Math.max(2, Math.round(n / sr / 8)); L.forEach((x, s) => { let a = 0, b = 0; for (let i = -8000; i < n; i++) { a += (rnd() * 2 - 1 - a) * 0.11; b += (a - b) * 0.012; if (i >= 0) { const u = (i / n * c + s * 0.06) % 1; x[i] += (a - b) * 1.5 * (0.18 + 0.82 * Math.sin(Math.PI * u) ** 3); } } }); },
  fire: (o, L) => { const { rnd, n } = o; for (const x of L) { let a = 0; for (let i = -4000; i < n; i++) { a += (rnd() * 2 - 1 - a) * 0.02; if (i >= 0) x[i] += a * 0.7; } for (let k = 0; k < n / 5200; k++) { const at = Math.floor(rnd() * n), v = rnd() ** 4 * 0.42, d = 8 + rnd() * 50; for (let i = 0; i < 300; i++) x[(at + i) % n] += v * (rnd() * 2 - 1) * Math.exp(-i / d); } } },
  birds: (o, L) => { const { rnd, n, sr } = o; for (let k = 0; k < n / sr / 1.7; k++) { let at = rnd() * n; const f0 = 2300 + rnd() * 1900, pan = rnd(), v = 0.03 + rnd() * 0.10; for (let c = 0, m = 2 + Math.floor(rnd() * 4); c < m; c++) { const len = (0.05 + rnd() * 0.08) * sr, up = rnd() < 0.5 ? 900 : -700; let ph = 0; for (let i = 0; i < len; i++) { ph += 6.283 * (f0 + up * i / len + 160 * Math.sin(i / 90)) / sr; const w = v * Math.sin(ph) * Math.sin(Math.PI * i / len), q = Math.floor(at + i) % n; L[0][q] += w * (1 - pan); L[1][q] += w * pan; } at += len * (1.4 + rnd()); } } },
  crickets: (o, L) => { const { n, sr } = o; L.forEach((x, s) => { const c = Math.round(n / sr * (1.35 + s * 0.22)); for (let i = 0; i < n; i++) { const u = (i / n * c) % 1, g = u < 0.42 ? Math.max(0, Math.sin(u * 95)) : 0; x[i] += 0.055 * g * Math.sin(i * 6.283 * (4300 + s * 260) / sr); } }); },
  rails: (o, L) => { const { rnd, n, sr } = o, c = Math.round(n / sr / 1.5); L.forEach(x => { let a = 0; for (let i = -4000; i < n; i++) { a += (rnd() * 2 - 1 - a) * 0.025; if (i >= 0) x[i] += a * 1.0; } for (let k = 0; k < c; k++) for (const d of [0, 0.14, 0.5, 0.64]) { const at = Math.floor((k + d) / c * n); for (let i = 0; i < 2600; i++) x[(at + i) % n] += 0.16 * (Math.sin(i * 0.035) + (rnd() - 0.5) * 0.8) * Math.exp(-i / 420); } }); },
  room: (o, L) => { const { rnd, n } = o; for (const x of L) { let a = 0, b = 0; for (let i = -4000; i < n; i++) { a += (rnd() * 2 - 1 - a) * 0.09; b += (a - b) * 0.015; if (i >= 0) x[i] += (a - b) * 0.28; } } },
};
// An old cassette: pitch that wanders, a dull top, a little squash. Runs round the
// loop so there is no seam.
function tape(o, [l, r], { wow = 0.4, cut = 9000 } = {}) {
  const { n, sr } = o, a = Math.max(1, Math.round(n / sr * 0.42)), b = Math.max(2, Math.round(n / sr * 4.1)), k = 1 - Math.exp(-6.283 * cut / sr);
  return [l, r].map(x => { const y = new Float32Array(n); let p = 0, q = 0;
    for (let i = -6000; i < n; i++) { const t = (i + n) % n, d = wow * (62 + 52 * Math.sin(6.283 * a * t / n) + 5 * Math.sin(6.283 * b * t / n)), at = t - d + 2 * n, j = Math.floor(at), f = at - j, v = x[j % n] * (1 - f) + x[(j + 1) % n] * f; p += (Math.tanh(v * 1.35) / 1.2 - p) * k; q += (p - q) * k; if (i >= 0) y[i] = q; } return y; });
}

// ---------- Reading the charts ----------
// prog   one chord per bar, as scale degrees
// drums  { voice: 'steps' }  digits are how hard, dots are rests
// parts  each { i: instrument, on: which quarters of the piece it plays in } plus one of
//        arp  [chord tones], every `d` steps      hit  'x---x---' strummed chords
//        bass [[step, degree above the chord, length]]
//        tune 'step:degree:length ...' with bars split by |
// air    what the weather is doing, and how loud
const bars = t => typeof t === 'string' ? t.split('|').map(b => b.trim().split(/\s+/).filter(Boolean).map(n => n.split(':').map(Number))) : t;
function perform(o, p) {
  const { prog, parts, drums = {}, dOn = '1111' } = p, on = (m, b) => !m || m[Math.floor(b / o.bars * m.length)] !== '0', sec = l => l * o.step / o.sr, soft = () => 0.9 + o.rnd() * 0.2;
  for (let b = 0; b < o.bars; b++) {
    const c = prog[b % prog.length];
    for (const [d, line] of Object.entries(drums)) { const [pat, when] = Array.isArray(line) ? line : [line, dOn]; if (!on(when, b)) continue; const at = (b * o.steps) % pat.length; for (let s = 0; s < o.steps; s++) { const v = +pat[(at + s) % pat.length]; if (v) DRUM[d](o, o.at(b, s), v / 9 * soft()); } }
    for (const L of parts) {
      if (!on(L.on, b)) continue;
      const play = INST[L.i], bus = L.bus ?? L.i, v = L.v ?? 0.3, pan = L.p ?? 0, oct = L.o ?? 0, tones = L.t ?? [0, 2, 4, 7];
      if (L.arp) { const d = L.d ?? 2, per = o.steps / d; for (let k = 0; k < per; k++) { const a = L.arp[(b * per + k) % L.arp.length]; if (a !== null) play(o, bus, o.at(b, k * d), o.deg(c + (tones[a] ?? a), oct), sec((L.l ?? d)), v * (k % (per / 2) ? 0.85 : 1) * soft(), pan); } }
      if (L.hit) { const pat = L.hit, at = (b * o.steps) % pat.length; for (let s = 0; s < o.steps; s++) if (pat[at + s] === 'x') { let l = 1; while (pat[at + s + l] === '-') l++; tones.forEach((x, k) => play(o, bus, o.at(b, s) + k * (L.strum ?? 0) * o.sr, o.deg(c + x, oct), sec(l), v * soft(), pan + (k / (tones.length - 1 || 1) - 0.5) * (L.wide ?? 0.3))); } }
      if (L.bass) for (const [s, d, l] of L.bass) play(o, bus, o.at(b, s), o.deg(c + d, oct - 1), sec(l), v * soft(), pan);
      if (L.tune) for (const [s, d, l] of (L.notes ??= bars(L.tune))[b % L.notes.length]) play(o, bus, o.at(b, s), o.deg(d, oct), sec(l), v * soft(), pan);
    }
  }
  const fx = p.fx ?? {};
  for (const [b, a] of Object.entries(fx.drive ?? {})) o.drive(b, a);
  for (const [b, a] of Object.entries(fx.chorus ?? {})) o.chorus(b, a, 0.8, 0.5);
  for (const [b, a] of Object.entries(fx.trem ?? {})) { const w = TAU * Math.round(a * o.n / o.sr) / o.n; o.on(b).forEach(ch => { for (let i = 0; i < o.n; i++) ch[i] *= 0.62 + 0.38 * Math.sin(w * i); }); }
  for (const [b, [st, fb, m]] of Object.entries(fx.echo ?? {})) o.echo(b, st, fb, m);
  if (fx.duck) { const kick = drums.k ?? drums.K, pat = Array.isArray(kick) ? kick[0] : kick, hits = []; for (let s = 0; s < o.bars * o.steps; s++) if (+pat[s % pat.length] && on(Array.isArray(kick) ? kick[1] : dOn, Math.floor(s / o.steps))) hits.push(s * o.step); for (const [b, d] of Object.entries(fx.duck)) o.duck(b, hits, d, 0.14); }
  o.room(fx.room ?? {}, fx.size ?? 0.6, fx.damp ?? 0.35);
  const out = tape(o, o.mix({ ...Object.fromEntries(Object.keys(o.bus).map(b => [b, 1])), drums: 0.85, room: 0.7, ...p.mix }), p.tape);
  for (const [w, v] of Object.entries(p.air ?? {})) { const L = [new Float32Array(o.n), new Float32Array(o.n)]; WEATHER[w](o, L); out.forEach((x, s) => { for (let i = 0; i < o.n; i++) x[i] += L[s][i] * v * 0.12; }); }
  out.forEach(x => { for (let i = 0; i < o.n; i++) x[i] = Math.tanh(x[i] * 1.1) * 0.92; }); // never harsh
  return out;
}

// ---------- The set list ----------
// Twenty beats to work to. Same dusty tape and lazy drums, but each has its own
// chords, its own lead, and its own weather.
const NINE = [0, 2, 4, 6, 8], SEVEN = [0, 2, 4, 6], OPEN = [0, 4, 6, 9];
export const tracks = {
  // ===== Worth Building =====
  'small-teams': { bpm: 74, root: 55, swing: 0.22, prog: [3, 0, 1, 4], air: { birds: 0.5 }, // porch guitar, early
    drums: { K: ['8.....5...7.....', '0111'], s: ['....6.......6...', '0111'], h: ['4.3.4.3.4.3.4.32', '0011'] },
    parts: [{ i: 'nylon', arp: [0, 2, 3, 4, 2, 3, 1, 2], t: NINE, v: 0.34, p: -0.2 }, { i: 'upright', on: '0111', bass: [[0, 0, 6], [7, 4, 2], [10, 0, 4]], v: 0.44 }, { i: 'whistle', on: '0101', o: 1, v: 0.16, p: 0.25, tune: '0:4:6 8:5:3 12:7:4|0:4:10|0:3:4 4:4:4 8:5:6|2:4:4 8:1:7' }],
    fx: { room: { nylon: 0.3, whistle: 0.7, drums: 0.15 }, size: 0.7 } },
  'agents': { bpm: 78, root: 53, swing: 0.24, prog: [3, 4, 2, 5, 1, 4, 0, 0], air: { rain: 0.42 }, // city lights through a wet window
    drums: { K: '8..5....7.8.....', S: ['....6.......6...', '0111'], h: ['5.354.355.354.35', '0111'] },
    parts: [{ i: 'ep', hit: 'x-----x---......', t: NINE, v: 0.12, wide: 0.7, strum: 0.014 }, { i: 'sub', bass: [[0, 0, 5], [6, 4, 2], [10, 0, 5]], v: 0.5 }, { i: 'koto', on: '0111', o: 1, v: 0.26, p: 0.25, tune: '2:9:2 4:8:2 6:6:6|0:7:3 6:9:6|2:8:2 4:6:2 6:4:6||2:5:2 4:6:2 6:8:4 12:9:4|0:11:4 6:8:8|0:9:3 3:8:3 6:7:8|' }],
    fx: { chorus: { ep: 0.0025 }, room: { koto: 0.55, ep: 0.25 }, echo: { koto: [6, 0.4, 0.3] }, size: 0.7 } },
  'foundations': { bpm: 82, root: 50, scale: MINOR, swing: 0.14, prog: [0, 5, 3, 6], tape: { wow: 1.7, cut: 5200 }, // a patch left running
    drums: { K: ['9.....6.7.......', '0111'], c: ['....6.......6...', '0111'], h: ['3535353535353535', '0011'] },
    parts: [{ i: 'blip', arp: [0, 3, 1, 4, 2, 5, 3], t: [0, 2, 4, 7, 9, 11], d: 1, v: 0.18, p: -0.35 }, { i: 'bend', on: '0111', o: 0, v: 0.24, p: 0.15, tune: '0:7:12|2:8:4 8:6:8|0:5:10|2:4:4 8:8:7' }, { i: 'sub', bass: [[0, 0, 14]], v: 0.5 }, { i: 'pad', on: '0011', hit: 'x---------------', t: OPEN, v: 0.12 }],
    fx: { echo: { blip: [3, 0.5, 0.4] }, room: { bend: 0.5, blip: 0.25 }, duck: { pad: 0.5, blip: 0.3 }, size: 0.85 } },
  'first-versions': { bpm: 76, steps: 12, div: 3, root: 52, scale: MIXO, bars: 12, prog: [0, 0, 3, 0, 4, 0], air: { fire: 0.9 }, // slow blues by the smoker
    drums: { K: '8.....7..4..', S: '...6.....6..', h: ['5.45.45.45.4', '0111'] },
    parts: [{ i: 'upright', bass: [[0, 0, 2], [3, 2, 2], [6, 4, 2], [9, 5, 2]], v: 0.44 }, { i: 'organ', hit: '..x-..x-..x-', t: [2, 4, 6], v: 0.06, p: -0.4 }, { i: 'clean', on: '0111', o: 1, v: 0.3, p: 0.25, tune: '0:0:2 2:2:1 3:4:5|6:6:2 8:4:1 9:2:3|0:3:2 2:5:1 3:7:5|6:4:3 9:2:3|0:8:3 3:6:3 6:4:5|3:2:2 5:0:6' }],
    fx: { drive: { clean: 1.3 }, room: { clean: 0.4, organ: 0.3 }, size: 0.55 } },
  // ===== Strong Signal ===== sunny ones
  'wifi-security': { bpm: 90, root: 50, swing: 0.18, prog: [0, 3, 1, 4], air: { birds: 0.25 },
    drums: { k: '8....5..7..5....', r: '....7..4....7...', z: '4.6.4.6.4.6.4.6.' },
    parts: [{ i: 'clean', bus: 'g1', arp: [0, 2, 1, 3, 2, 4, 3, 1], t: NINE, o: 1, v: 0.24, p: -0.5 }, { i: 'marimba', on: '0111', o: 1, v: 0.2, p: 0.5, tune: '2:9:2 5:8:2 8:7:3|2:7:2 5:5:2 8:3:3|2:8:2 5:10:2 8:8:4|2:6:2 5:8:2 8:4:5' }, { i: 'picked', bass: [[0, 0, 3], [5, 4, 2], [8, 7, 2], [11, 4, 3]], v: 0.4 }],
    fx: { room: { g1: 0.3, marimba: 0.4 }, chorus: { g1: 0.002 } } },
  'every-layer': { bpm: 83, root: 55, swing: 0.22, prog: [5, 1, 4, 0], air: { room: 0.3 },
    drums: { K: '8.....4.8..5....', S: '....7.......7...', h: ['..5...5...5...5.', '0111'] },
    parts: [{ i: 'harpsi', on: '0111', hit: 'x..x..x...x.....', t: SEVEN, v: 0.08, p: -0.3 }, { i: 'strings', on: '0101', o: 1, v: 0.16, p: 0.3, tune: '0:9:8 8:7:8|0:8:14|0:6:8 8:8:8|0:7:14' }, { i: 'felt', hit: 'x-------........', t: NINE, v: 0.2 }, { i: 'upright', bass: [[0, 0, 5], [6, 2, 2], [8, 4, 5], [14, 6, 2]], v: 0.42 }],
    fx: { room: { strings: 0.5, harpsi: 0.35 }, size: 0.72 } },

  // ===== Heavy Traffic ===== after dark, low end
  'licensing': { bpm: 70, root: 45, scale: MINOR, swing: 0.26, prog: [0, 0, 5, 4], tape: { cut: 3600 }, air: { rain: 0.3 },
    drums: { K: '9..6......8.....', S: '....8.......8..3', h: ['5.4.5.4.5.4.5.44', '0111'] },
    parts: [{ i: 'tremolo', v: 0.32, p: -0.2, tune: '0:7:3 3:9:3 6:7:6|0:4:3 3:5:3 6:4:6|0:5:3 3:7:3 6:9:6|0:8:4 6:4:8' }, { i: 'growl', bass: [[0, 0, 3], [3, 0, 2], [10, 4, 4]], v: 0.34 }, { i: 'ep', on: '0111', hit: '..x---..........', t: SEVEN, o: 1, v: 0.11, p: 0.3 }],
    fx: { trem: { tremolo: 4.4 }, room: { tremolo: 0.55, drums: 0.25 }, size: 0.8 } },
  'boise-office': { bpm: 66, steps: 12, div: 3, root: 52, bars: 12, prog: [0, 5, 3, 4], air: { crickets: 0.35 },
    drums: { K: ['7.....5.....', '0111'], b: '...6.....6..', h: ['4.34.34.34.3', '0011'] },
    parts: [{ i: 'tremolo', arp: [0, 1, 2, 3, 2, 1], d: 1, l: 4, t: SEVEN, v: 0.2, p: -0.35 }, { i: 'upright', bass: [[0, 0, 5], [6, 4, 5]], v: 0.42 }, { i: 'horn', on: '0101', v: 0.2, p: 0.25, tune: '0:9:5 6:8:3 9:7:3|0:7:9|0:5:3 3:7:3 6:8:6|0:6:10' }],
    fx: { trem: { tremolo: 5 }, room: { tremolo: 0.5, horn: 0.6 }, size: 0.85 } },

  // ===== Cloud Cover ===== machine room
  'back-on-the-tools': { bpm: 80, root: 57, scale: MINOR, swing: 0.2, prog: [5, 3, 0, 6], air: { room: 0.8 },
    drums: { K: '8...5...7..5....', c: '....6.......6...', r: ['3.3..3.3.3..3.33', '0111'] },
    parts: [{ i: 'kalimba', arp: [0, 2, 4, 1, 3, null, 2, 4], t: NINE, v: 0.2, p: 0.3 }, { i: 'round', bass: [[0, 0, 4], [6, 0, 2], [8, 4, 4]], v: 0.46 }, { i: 'whistle', on: '0011', o: 1, v: 0.13, tune: '0:7:3 3:9:3 6:7:8|0:5:10|0:4:3 3:7:3 6:9:8|0:8:10' }, { i: 'pad', on: '0111', hit: 'x---------------', t: SEVEN, v: 0.08 }],
    fx: { room: { kalimba: 0.5, whistle: 0.6 }, echo: { kalimba: [3, 0.35, 0.25] } } },
  'control-plane': { bpm: 73, root: 48, scale: DORIAN, swing: 0.27, prog: [0, 2, 5, 3], tape: { wow: 1.4, cut: 5000 },
    drums: { K: '9.........6.....', c: '........7.......', z: '..5..5..5..5..5.' },
    parts: [{ i: 'hollow', arp: [0, 3, 2, null, 4, 2, null, 3], t: NINE, v: 0.11, p: -0.4 }, { i: 'sub', bass: [[0, 0, 3], [6, 0, 3], [11, 4, 4]], v: 0.52 }, { i: 'ep', on: '0111', hit: 'x-----..x-----..', t: SEVEN, v: 0.12, p: 0.2 }, { i: 'bend', on: '0011', o: 1, v: 0.11, tune: '0:4:8 10:5:5|0:4:14|0:7:6 8:5:7|0:3:14' }],
    fx: { duck: { ep: 0.55, hollow: 0.3 }, room: { hollow: 0.35, bend: 0.5 }, echo: { hollow: [3, 0.35, 0.3] } } },

  // ===== Big Feelings ===== quiet ones
  'daily-check-in': { bpm: 64, root: 58, bars: 8, prog: [0, 3, 0, 4], tape: { cut: 4000 }, air: { rain: 0.55 },
    parts: [{ i: 'vibes', v: 0.28, o: 0, p: 0.15, tune: '0:4:6 8:7:7|0:5:6 8:3:7|0:4:6 8:9:7|0:8:14' }, { i: 'pad', hit: 'x---------------', t: [0, 4, 9], v: 0.13, o: -1 }, { i: 'felt', on: '0111', arp: [0, null, 2, null, 3, null, 2, null], t: NINE, v: 0.17, p: -0.3 }],
    fx: { room: { vibes: 0.65, pad: 0.4, felt: 0.4 }, size: 0.92 } },
  'childrens-privacy': { bpm: 77, root: 51, swing: 0.28, prog: [3, 2, 1, 4], air: { birds: 0.15 },
    drums: { K: '8......4..7.....', b: '....7.......7...', h: '5.435.345.435.34' },
    parts: [{ i: 'ep', hit: 'x-----.x--......', t: NINE, v: 0.13, wide: 0.6, strum: 0.012 }, { i: 'upright', bass: [[0, 0, 5], [7, 4, 2], [10, 0, 3], [14, 2, 2]], v: 0.44 }, { i: 'kalimba', on: '0111', o: 1, v: 0.2, p: 0.35, tune: '2:7:2 4:9:2 7:8:3|2:6:2 4:7:6|2:5:2 4:7:2 7:8:3 12:9:2|4:8:6' }],
    fx: { chorus: { ep: 0.002 }, room: { kalimba: 0.5, ep: 0.25 }, echo: { kalimba: [6, 0.35, 0.3] } } },
  'acquisition': { bpm: 72, root: 53, swing: 0.18, prog: [5, 4, 3, 2], air: { rails: 0.3, rain: 0.15 },
    drums: { K: ['8.........7.....', '0111'], S: ['....6.......6...', '0111'], h: ['..4...4...4...4.', '0011'] },
    parts: [{ i: 'felt', hit: 'x-------x-------', t: SEVEN, v: 0.17 }, { i: 'strings', on: '0111', o: 0, v: 0.13, p: 0.2, tune: '0:9:15|0:8:15|0:7:8 8:10:8|0:9:15' }, { i: 'ooh', on: '0011', o: 0, v: 0.16, tune: '4:12:10|0:11:12|4:9:10|0:8:12' }, { i: 'sub', bass: [[0, 0, 9], [10, 4, 5]], v: 0.46 }],
    fx: { room: { strings: 0.55, ooh: 0.8, felt: 0.3 }, size: 0.88 } },

  // ===== Fine Print ===== chopped voices, wide sky
  'drop-off': { bpm: 75, root: 52, scale: MINOR, swing: 0.2, prog: [0, 5, 3, 4], tape: { wow: 1.6, cut: 3900 }, air: { room: 0.5 },
    drums: { K: ['8..........5....', '0011'], c: ['....5.......5...', '0011'], h: ['..3...3...3...33', '0111'] },
    parts: [{ i: 'bell', arp: [0, null, 3, null, 2, null, 4, null], t: NINE, v: 0.13, p: 0.35 }, { i: 'chop', on: '0111', v: 0.24, tune: '6:7:2 10:9:2|4:5:2|6:7:2 10:5:2 13:7:2|' }, { i: 'sub', on: '0111', bass: [[0, 0, 13]], v: 0.48 }, { i: 'pad', hit: 'x---------------', t: SEVEN, v: 0.10 }],
    fx: { echo: { bell: [3, 0.5, 0.4], chop: [6, 0.5, 0.45] }, room: { bell: 0.6, chop: 0.7 }, size: 0.93 } },
  'state-machines': { bpm: 85, root: 57, swing: 0.15, prog: [5, 3, 0, 4], air: { room: 0.3 },
    drums: { K: '8.....7...8.....', S: ['....7.......7...', '0111'], T: ['..........4..5.6', '0101'], h: ['5353535353535353', '0011'] },
    parts: [{ i: 'chop', v: 0.24, tune: '0:9:2 3:9:2 6:11:2 10:9:2 12:7:2|0:7:2 3:9:2 6:7:2|0:9:2 3:11:2 6:14:2 10:11:2|0:8:2 6:6:3 12:8:2' }, { i: 'pad', on: '0111', hit: 'x---------------', t: [0, 4, 7, 9], v: 0.14 }, { i: 'sub', bass: [[0, 0, 5], [6, 0, 3], [10, 4, 5]], v: 0.5 }],
    fx: { duck: { pad: 0.7, sub: 0.3 }, echo: { chop: [3, 0.45, 0.35] }, room: { chop: 0.5 }, size: 0.85 } },
  'conversion': { bpm: 91, root: 55, swing: 0.14, prog: [3, 4, 5, 2], tape: { cut: 5600 }, air: { birds: 0.2 },
    drums: { K: '8..5....8..5....', c: '....6.......6...', z: '4.6.4.6.4.6.4.6.' },
    parts: [{ i: 'ep', hit: 'x--x--x---x--x--', t: NINE, v: 0.10, wide: 0.7 }, { i: 'round', bass: [[0, 0, 3], [3, 0, 2], [6, 4, 3], [10, 7, 2], [13, 4, 2]], v: 0.44 }, { i: 'ahh', on: '0101', v: 0.15, tune: '0:7:3 3:9:3 6:10:8|0:11:12|0:9:3 3:11:3 6:12:8|0:11:4 4:9:10' }, { i: 'vibes', on: '0011', arp: [4, null, 3, null, 2, 3, null, 1], t: NINE, o: 1, v: 0.11, p: 0.4 }],
    fx: { duck: { ep: 0.6 }, echo: { ahh: [3, 0.4, 0.3] }, room: { ahh: 0.6, vibes: 0.4 }, size: 0.8 } },

  // ===== Press Record ===== daylight, loose
  'group-recording': { bpm: 81, root: 58, swing: 0.25, prog: [3, 4, 2, 5, 1, 4, 0, 0], air: { room: 0.55 },
    drums: { K: ['8......5..7.....', '0111'], b: ['....7.......7...', '0111'], z: '4.5.4.5.4.5.4.5.' },
    parts: [{ i: 'jangle', bus: 'g1', v: 0.18, p: -0.7, tune: '0:9:2 2:7:2 4:5:4||0:8:2 2:6:2 4:4:4||0:7:2 2:8:2 4:10:4||0:9:2 2:7:2 4:4:4|' }, { i: 'clean', bus: 'g2', on: '0111', v: 0.26, p: 0.7, tune: '8:5:2 10:7:2 12:9:4|0:8:6|8:4:2 10:6:2 12:8:4|0:7:6|8:10:2 10:8:2 12:7:4|0:8:6|8:4:2 10:5:2 12:7:4|0:7:8' }, { i: 'upright', bass: [[0, 0, 6], [7, 0, 1], [8, 2, 3], [12, 4, 3]], v: 0.42 }, { i: 'ep', on: '0011', hit: 'x-------........', t: NINE, v: 0.08 }],
    fx: { chorus: { g1: 0.003 }, room: { g1: 0.35, g2: 0.35 } } },
  'webinars': { bpm: 87, root: 52, swing: 0.18, prog: [1, 4, 0, 5], air: { room: 0.3 },
    drums: { K: '8..5......8.....', S: '....7.......7...', h: '6.4.6.4.6.4.6.43' },
    parts: [{ i: 'organ', hit: 'x-----..x---....', t: SEVEN, v: 0.055, p: -0.2 }, { i: 'horn', on: '0101', o: 0, v: 0.22, p: 0.2, tune: '0:8:3 3:9:3 6:10:6|0:9:3 3:8:3 6:6:8|0:7:3 3:9:3 6:11:8|0:9:12' }, { i: 'slap', bass: [[0, 0, 3], [4, 4, 1], [6, 6, 2], [10, 4, 2], [12, 2, 3]], v: 0.34 }],
    fx: { room: { horn: 0.45, organ: 0.25 }, size: 0.65 } },
  'mochine': { bpm: 89, root: 48, scale: DORIAN, swing: 0.2, prog: [0, 3, 0, 4], tape: { wow: 1.3, cut: 5200 }, // the cuts are the hook
    drums: { k: '8..5....7..5..8.........8..5....', s: '....7..3.3..7...........7..3.6..', h: '5.4.5.4.5.4.5...........5.4.5.4.' },
    parts: [{ i: 'ep', hit: 'x--x--..x-......x--x--..........', t: NINE, v: 0.12 }, { i: 'picked', bass: [[0, 0, 2], [3, 7, 1], [6, 4, 2], [10, 0, 2], [13, 4, 1]], v: 0.42 }, { i: 'mute', on: '0111', arp: [1, null, 2, 1, null, 3, 2, null, 1, 2, null, 2, 3, null, null, null], d: 1, o: 1, t: NINE, v: 0.2, p: -0.5 }, { i: 'flute', on: '0011', o: 1, v: 0.14, p: 0.3, tune: '0:4:3 3:6:3 6:7:4||0:7:3 3:9:3 6:7:4|8:4:2 10:5:2 12:6:4' }],
    fx: { room: { flute: 0.5, ep: 0.2 }, size: 0.5 } },
  'mac-app': { bpm: 94, root: 55, swing: 0.12, prog: [0, 5, 1, 4], air: { birds: 0.35 }, // window down
    drums: { K: '8.....5.8.......', s: '....7.......7..3', H: ['......4.......4.', '0011'], h: '5.4.5.4.5.4.5.4.' },
    parts: [{ i: 'jangle', arp: [0, 2, 3, 2, 4, 2, 3, 1], t: NINE, v: 0.16, p: -0.4 }, { i: 'picked', bass: [[0, 0, 4], [6, 0, 2], [8, 4, 3], [12, 2, 3]], v: 0.4 }, { i: 'whistle', on: '0101', o: 1, v: 0.16, p: 0.15, tune: '0:4:4 4:5:2 6:7:8|0:5:10|0:3:4 4:4:2 6:5:8|0:4:4 6:1:8' }, { i: 'felt', on: '0011', hit: 'x-------x-------', t: SEVEN, v: 0.12 }],
    fx: { chorus: { jangle: 0.003 }, room: { jangle: 0.3, whistle: 0.55 } } },
};

export function render(id, sr = 44100) {
  const p = tracks[id];
  return perform(new Session({ seed: [...id].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7), ...p }, sr), p);
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = ({ data: { id, sr } }) => {
    const [l, r] = render(id, sr);
    self.postMessage({ id, l, r, bpm: tracks[id].bpm }, [l.buffer, r.buffer]);
  };
}
