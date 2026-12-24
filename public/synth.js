import { freq } from './music.js';

import { SOUNDS, toneCents } from './sounds.js';

export class Synth {
  constructor(c = new AudioContext({ latencyHint: 'interactive' })) { // or an offline one, to save a file
    this.ctx = c;
    this.master = c.createGain(); this.master.gain.value = 0.9;
    const mix = c.createGain(), echo = c.createDelay(1), feedback = c.createGain(), echoOut = c.createGain(), room = c.createConvolver(), roomOut = c.createGain(), limit = c.createDynamicsCompressor();
    this.meter = c.createAnalyser(); this.meter.fftSize = 512; this.wave = new Float32Array(512);
    echo.delayTime.value = 0.31; feedback.gain.value = 0.32; echoOut.gain.value = 0.22; roomOut.gain.value = 0.35;
    room.buffer = this.makeRoom(2.2);
    limit.threshold.value = -10; limit.ratio.value = 12; limit.attack.value = 0.003;
    this.input = mix; this.drums = c.createGain(); this.drums.connect(this.master);
    mix.connect(this.master); mix.connect(echo); echo.connect(feedback).connect(echo); echo.connect(echoOut).connect(this.master);
    mix.connect(room); room.connect(roomOut).connect(this.master);
    // Last guard against crackle: untouched up to 0.7, then rounded off so it never passes 1.
    const quarter = c.createGain(), soft = c.createWaveShaper(); quarter.gain.value = 1 / 4;
    soft.curve = Float32Array.from({ length: 8193 }, (_, i) => { const x = (i / 4096 - 1) * 4, a = Math.abs(x); return a < 0.7 ? x : Math.sign(x) * (0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28)); });
    this.master.connect(limit).connect(quarter).connect(soft).connect(this.meter).connect(c.destination);
  }
  hit(drum, t, level) {
    const c = this.ctx, g = c.createGain(), tone = (type, from, to, slide, length) => {
      const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + slide); o.connect(g); o.start(t); o.stop(t + length); return o;
    }, fade = (peak, length) => { g.gain.setValueAtTime(peak * level, t); g.gain.exponentialRampToValueAtTime(0.001, t + length); }, noise = (kind, freq, length) => {
      this.hiss ??= this.makeHiss(); const n = c.createBufferSource(), f = c.createBiquadFilter(); n.buffer = this.hiss; f.type = kind; f.frequency.value = freq; n.connect(f).connect(g); n.start(t, Math.random() * 0.5, length); return n;
    };
    let last;
    if (drum === 'kick') { last = tone('sine', 150, 46, 0.09, 0.32); fade(0.75, 0.3); }
    else if (drum === 'snare') { tone('triangle', 210, 150, 0.05, 0.09); last = noise('bandpass', 1900, 0.18); fade(0.5, 0.17); }
    else if (drum === 'hat') { last = noise('highpass', 7500, 0.06); fade(0.3, 0.05); }
    else { last = tone('square', drum === 'tick' ? 1500 : 1000, drum === 'tick' ? 1500 : 1000, 0.01, 0.05); fade(0.2, 0.045); }
    g.connect(this.drums); last.onended = () => g.disconnect();
  }
  makeHiss() { const b = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; }
  setDrums(v) { this.drums.gain.setTargetAtTime(v * v * 2, this.ctx.currentTime, 0.02); } // 0.7 is the normal level
  balance(layers) { this.master.gain.setTargetAtTime(0.9 / Math.sqrt(1 + 0.4 * layers), this.ctx.currentTime, 0.15); } // room for more layers
  makeRoom(seconds) { // fading noise makes a simple reverb
    const n = this.ctx.sampleRate * seconds, b = this.ctx.createBuffer(2, n, this.ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3; }
    return b;
  }
  part(heard) { return new Part(this, heard); }
  level() { // 0..1 loudness right now, for the visuals
    this.meter.getFloatTimeDomainData(this.wave);
    let sum = 0; for (const v of this.wave) sum += v * v;
    return Math.min(1, Math.sqrt(sum / this.wave.length) * 4);
  }
}

// One player: you, or one loop layer. Times are in seconds on the audio clock and may be slightly ahead.
export class Part {
  constructor(synth, heard = () => {}) {
    Object.assign(this, { synth, ctx: synth.ctx, heard, sound: 0, voice: null, midi: null, tone: 0.5 });
    this.out = this.ctx.createGain(); this.out.gain.value = 0; this.out.connect(synth.input);
  }
  setVolume(v, t = this.ctx.currentTime) { this.out.gain.setTargetAtTime(v * v, t, 0.04); this.heard({ volume: v }); } // squared sounds even to the ear
  setTone(v, t = this.ctx.currentTime) { this.tone = v; this.voice?.filter.detune.setTargetAtTime(toneCents(this.sound, v, this.midi ?? 57), t, 0.025); this.heard({ tone: v }); }
  setSound(i) {
    if (i === this.sound) return;
    const held = this.midi; this.off(); this.sound = i;
    if (held !== null) this.play(held);
  }
  play(midi, t = this.ctx.currentTime, sound = this.sound) { // starts a note, or moves the held one
    if (midi === this.midi && sound === this.sound) return;
    if (sound !== this.sound) { this.stop(t); this.sound = sound; }
    const s = SOUNDS[sound]; this.midi = midi; this.heard({ midi, sound });
    if (this.voice && s.glide) { this.voice.filter.detune.setTargetAtTime(toneCents(sound, this.tone, midi), t, s.glide); s.osc.forEach(([, ratio], i) => this.voice.osc[i].frequency.setTargetAtTime(freq(midi) * ratio, t, s.glide)); return; }
    this.stop(t);
    const amp = this.ctx.createGain(), filter = this.ctx.createBiquadFilter(), [attack, decay, sustain] = s.env;
    filter.type = 'lowpass'; filter.Q.value = 1.5; filter.detune.setValueAtTime(toneCents(sound, this.tone, midi), t);
    filter.frequency.setValueAtTime(s.cutoff + s.sweep, t); filter.frequency.setTargetAtTime(s.cutoff, t + attack, decay / 2);
    amp.gain.setValueAtTime(0, t); amp.gain.linearRampToValueAtTime(s.level ?? 1, t + attack); amp.gain.setTargetAtTime(sustain * (s.level ?? 1), t + attack, decay / 2);
    const osc = s.osc.map(([type, ratio, detune, level]) => {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type; o.frequency.value = freq(midi) * ratio; o.detune.value = detune; g.gain.value = level;
      o.connect(g).connect(filter); o.start(t); return o;
    });
    let end = filter;
    for (const [f, gain] of s.vowel ?? []) { const v = this.ctx.createBiquadFilter(); v.type = 'peaking'; v.frequency.value = f; v.Q.value = 3; v.gain.value = gain; end = end.connect(v); }
    if (s.vibrato) { // fades in, as a player's would
      const lfo = this.ctx.createOscillator(), depth = this.ctx.createGain(); lfo.frequency.value = s.vibrato[0];
      depth.gain.setValueAtTime(0, t); depth.gain.setTargetAtTime(s.vibrato[1], t + 0.15, 0.25);
      lfo.connect(depth); osc.forEach(o => depth.connect(o.detune)); lfo.start(t); osc.push(lfo);
    }
    end.connect(amp).connect(this.out);
    this.voice = { osc, amp, filter, release: s.env[3] };
  }
  stop(t) {
    if (!this.voice) return;
    const { osc, amp, release } = this.voice; this.voice = null;
    amp.gain.cancelAndHoldAtTime?.(t); amp.gain.setTargetAtTime(0, t, release / 4);
    osc.forEach(o => o.stop(t + release * 2)); osc[0].onended = () => amp.disconnect();
  }
  off(t = this.ctx.currentTime) { if (this.midi === null) return; this.stop(t); this.midi = null; this.heard({ midi: null, sound: this.sound }); }
  close() { // quick fade, then gone, including anything already scheduled
    const t = this.ctx.currentTime; this.stop(t);
    this.out.gain.cancelScheduledValues(t); this.out.gain.setTargetAtTime(0, t, 0.02); setTimeout(() => this.out.disconnect(), 200);
  }
}
