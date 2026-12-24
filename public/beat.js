// The drum beat and the time grid that loops lock to. No audio or DOM here: hit(drum, t, level) makes the sound.
export const AHEAD = 0.12; // seconds scheduled in advance, for exact timing
export const BPM = [60, 180];
const every = (n, from = 0) => Array.from({ length: Math.ceil((16 - from) / n) }, (_, i) => from + i * n);
export const STYLES = { // one bar in 16 steps: [drum, steps, level]
  Off: [],
  Click: [['tick', [0], 1], ['tock', [4, 8, 12], 0.7]],
  Rock: [['kick', [0, 8, 10], 1], ['snare', [4, 12], 0.8], ['hat', every(2), 0.4]],
  House: [['kick', every(4), 1], ['snare', [4, 12], 0.45], ['hat', every(4, 2), 0.6]],
  'Half-time': [['kick', [0, 6, 10], 1], ['snare', [8], 0.9], ['hat', every(2), 0.35]],
};

export class Beat {
  constructor(now, hit) { Object.assign(this, { now, hit, style: 'Off', bpm: 100, origin: 0, cursor: 0 }); }
  get on() { return this.style !== 'Off'; }
  get length() { return 60 / this.bpm; }
  get bar() { return this.length * 4; }
  get count() { return ((Math.floor((this.now() - this.origin) / this.length) % 4) + 4) % 4; } // 0..3
  // loop = { origin, length } of a loop recorded without a beat: the tempo then bends to fit it.
  start(style, loop) {
    if (!this.on && style !== 'Off') {
      if (loop) this.bpm = fit(loop.length, this.bpm);
      this.origin = loop ? loop.origin : this.now() + 0.05;
      this.cursor = Math.min(this.now(), this.origin) - (loop ? 0 : 0.001);
      if (loop) this.cursor = this.now();
    }
    this.style = style;
  }
  nearest(t, perBeat) { const g = this.length / perBeat; return this.origin + Math.round((t - this.origin) / g) * g; }
  stretch(bpm, pivot) { this.origin = pivot - (pivot - this.origin) * this.bpm / bpm; this.bpm = bpm; }
  restore({ style, bpm, phase }, loopOrigin) { // phase = how far into the beat the loop began
    this.style = Object.hasOwn(STYLES, style) ? style : 'Off'; this.bpm = bpm >= BPM[0] && bpm <= BPM[1] ? bpm : 100;
    this.origin = loopOrigin - (Number.isFinite(phase) ? phase : 0); this.cursor = this.now();
  }
  resume(shift) { this.origin += shift; this.cursor = this.now() - 0.001; }
  tick() {
    if (!this.on) return;
    const t = this.now(), step = this.length / 4, from = Math.max(this.cursor, t - 0.05), to = t + AHEAD; if (to <= from) return;
    for (let i = Math.floor((from - this.origin) / step); this.origin + i * step <= to; i++) {
      const when = this.origin + i * step; if (when <= from || i < 0) continue;
      for (const [drum, steps, level] of STYLES[this.style]) if (steps.includes(i % 16)) this.hit(drum, Math.max(when, t), level);
    }
    this.cursor = to;
  }
}
// Tempo nearest `bpm` that divides the loop evenly, in whole bars if possible.
export function fit(length, bpm) {
  for (const group of [4, 2, 1]) {
    let best = null;
    for (let beats = group; beats <= length * BPM[1] / 60 + 1e-6; beats += group) { const b = 60 * beats / length; if (b >= BPM[0] - 1e-6 && (!best || Math.abs(b - bpm) < Math.abs(best - bpm))) best = b; }
    if (best) return best;
  }
  return bpm;
}
