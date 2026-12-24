// Records what is played as timed notes and repeats it. No audio or DOM here: `now` is a clock in seconds and
// `makePart` returns something with play(midi, t, sound), off(t), setVolume(v, t), setTone(v, t) and close().
import { AHEAD } from './beat.js';
import { SOUNDS } from './sounds.js';
export const MAX_LAYERS = 8, MAX_LENGTH = 60, MIN_LENGTH = 0.5;
const GAP = 0.005; // end takes just before the loop point

export class Looper {
  // With a beat on, loops last whole bars. snap = grid slots per beat (0 = off), lag = how late playing is heard, in seconds.
  constructor(now, makePart, beat = null) { Object.assign(this, { now, makePart, beat, snap: 0, lag: 0 }); this.live = { midi: null, sound: 0, volume: 0.6, tone: 0.5 }; this.clear(); }
  clear() { this.layers?.forEach(l => l.part?.close()); this.layers = []; this.take = null; this.length = 0; this.origin = 0; this.cursor = 0; this.state = 'empty'; }
  // empty > armed > recording > playing <> overdub, and playing <> paused
  get position() { const p = (this.now() - this.origin) % this.length; return this.length ? (p < 0 ? p + this.length : p) : 0; }
  get closing() { return this.take?.stopAt !== undefined; } // finishing at the end of the bar
  get snapping() { return this.beat?.on && this.snap > 0; }
  get full() { return this.layers.length >= MAX_LAYERS; }

  // The one button. `back` = how many seconds ago the player asked to finish.
  record(back = 0) {
    const t = this.now();
    if (this.state === 'empty') { this.state = 'armed'; if (this.live.midi !== null) this.begin(t, 'recording'); }
    else if (this.state === 'armed') this.state = 'empty';
    else if (this.state === 'recording') this.closeLoop(t - back);
    else if (this.state === 'overdub') this.closeLayer(t - back);
    else if (!this.full) { if (this.state === 'paused') this.pause(); this.begin(t, 'overdub'); }
  }
  begin(t, state) {
    this.state = state; this.take = { start: t, events: [{ t, volume: this.live.volume }, { t, tone: this.live.tone }] };
    if (this.live.midi !== null) this.take.events.push({ t, midi: this.live.midi, sound: this.live.sound });
  }
  // Called for everything played live: { midi, sound } (midi null = note off), { volume } or { tone }.
  heard(event) {
    const t = this.now(), start = this.state === 'armed' && event.midi != null;
    Object.assign(this.live, event);
    if (start) this.begin(t, 'recording'); // the loop starts on the first note, not on the button press
    else if (this.take) this.take.events.push({ t, ...event });
  }
  finish(end) { // the take as events placed around the loop, or null if nothing was played
    const { events } = this.take, kept = events.filter(e => e.t < end - GAP); this.take = null;
    if (!kept.some(e => e.midi != null)) return null;
    kept.push({ t: end - GAP, midi: null, sound: 0 });
    const at = t => { const p = (t - this.origin + 1e-6) % this.length; return Math.max(0, (p < 0 ? p + this.length : p) - 1e-6); };
    const events2 = this.snapping ? [...kept.filter(e => !('midi' in e)).map(({ t, ...e }) => ({ ...e, at: at(t) })), ...this.snapped(kept, end, at)] : kept.map(({ t, ...e }) => ({ ...e, at: at(t) }));
    return events2.sort((a, b) => a.at - b.at);
  }
  // Moves each note to its nearest slot, keeping its length unless the next note needs the room.
  snapped(kept, end, at) {
    const notes = kept.filter(e => 'midi' in e), slots = new Map(); let first = null;
    notes.forEach((e, i) => {
      if (e.midi === null) return;
      const next = notes[i + 1], to = this.beat.nearest(e.t - this.lag, this.snap), key = Math.round(at(to) * 1000); first ??= to;
      if (to >= first + this.length - 1e-6 && slots.has(key)) return; // early for the next lap, where a note already starts
      slots.set(key, { at: at(to), midi: e.midi, sound: e.sound, lasts: Math.max(0.08, (next?.t ?? end) - e.t), tied: next?.midi != null }); // quick slides keep the last note
    });
    const list = [...slots.values()].sort((a, b) => a.at - b.at), out = [];
    list.forEach((n, i) => {
      const last = i === list.length - 1, room = last ? this.length - n.at + list[0].at : list[i + 1].at - n.at;
      out.push({ at: n.at, midi: n.midi, sound: n.sound });
      if (n.tied && !last) return; // slides into the next note
      out.push({ at: (n.at + Math.min(n.lasts, room - GAP)) % this.length, midi: null, sound: n.sound });
    });
    return out;
  }
  closeLoop(end) {
    if (this.closing) return;
    let { start } = this.take;
    if (end - start < MIN_LENGTH) { this.clear(); return; }
    if (this.beat?.on) { // nearest whole bar: trim back to it, or keep recording until it
      if (this.snapping) start = this.beat.nearest(start - this.lag, this.snap);
      end = start + Math.max(1, Math.round((end - start) / this.beat.bar)) * this.beat.bar;
      if (end > this.now()) { this.take.stopAt = end; this.take.origin = start; return; }
    }
    this.setLoop(start, end);
  }
  setLoop(start, end) {
    this.origin = start; this.length = end - start; this.cursor = this.now(); this.state = 'playing';
    this.add(this.finish(end));
  }
  closeLayer(end) { this.state = 'playing'; this.add(this.finish(Math.min(end, this.take.start + this.length))); }
  add(events) { if (events) { const layer = { events, part: null }; this.layers.push(layer); this.join(layer); } }
  join(layer) { // start a layer partway through, with whatever it should be sounding at this point
    const at = this.cursor, pos = (at - this.origin) % this.length;
    const last = test => layer.events.findLast(e => test(e) && e.at <= pos) ?? layer.events.findLast(test);
    layer.part = this.makePart();
    layer.part.setVolume(last(e => 'volume' in e).volume, at); layer.part.setTone(last(e => 'tone' in e)?.tone ?? 0.5, at);
    const note = last(e => 'midi' in e); if (note.midi !== null) layer.part.play(note.midi, at, note.sound);
  }
  pause() {
    if (this.state === 'paused') { this.beat?.resume(this.now() - this.origin); this.origin = this.cursor = this.now(); this.state = 'playing'; this.layers.forEach(l => this.join(l)); return; }
    if (this.state === 'overdub') this.closeLayer(this.now());
    if (this.state !== 'playing') return;
    this.layers.forEach(l => { l.part.close(); l.part = null; }); this.state = 'paused';
  }
  save() { // plain data, or null with no loop
    return this.layers.length ? { length: this.length, layers: this.layers.map(l => l.events.map(e => ({ ...e }))), bpm: this.beat?.bpm, style: this.beat?.style, phase: this.beat?.on ? this.origin - this.beat.origin : 0 } : null;
  }
  load(saved) { // brings a saved loop back, paused. Returns false and changes nothing if the data is damaged.
    const { length, layers } = saved ?? {}, within = (v, lo, hi) => typeof v === 'number' && v >= lo && v <= hi;
    const good = e => within(e?.at, 0, length) && ('volume' in e ? within(e.volume, 0, 1) : 'tone' in e ? within(e.tone, 0, 1) : within(e.sound, 0, SOUNDS.length - 1) && Number.isInteger(e.sound) && (e.midi === null || within(e.midi, 0, 127)));
    if (!within(length, MIN_LENGTH, 200) || !Array.isArray(layers) || !layers.length || layers.length > MAX_LAYERS) return false;
    if (!layers.every(l => Array.isArray(l) && l.every(good) && l.some(e => 'volume' in e) && l.some(e => 'midi' in e))) return false;
    this.clear(); this.length = length; this.origin = this.cursor = this.now(); this.state = 'paused';
    this.layers = layers.map(l => ({ events: l.map(e => ({ ...e })), part: null })); return true;
  }
  undo() { // drops the take in progress, or the newest layer
    if (this.state === 'overdub') { this.take = null; this.state = 'playing'; return; }
    if (this.layers.length < 2) { this.clear(); return; }
    this.layers.pop().part?.close();
  }
  stretch(ratio, pivot) { // change speed without losing the place
    this.layers.forEach(l => l.events.forEach(e => { e.at *= ratio; })); this.length *= ratio; this.origin = pivot - (pivot - this.origin) * ratio;
  }
  tick() { // call often
    const t = this.now();
    if (this.closing && t >= this.take.stopAt) this.setLoop(this.take.origin, this.take.stopAt);
    if (this.state === 'recording' && t - this.take.start >= MAX_LENGTH) this.closeLoop(this.take.start + MAX_LENGTH);
    if (this.state === 'overdub' && t - this.take.start >= this.length) this.closeLayer(this.take.start + this.length);
    if (this.state !== 'playing' && this.state !== 'overdub') return;
    const from = this.cursor, to = t + AHEAD; if (to <= from) return;
    for (let lap = Math.floor((from - this.origin) / this.length); this.origin + lap * this.length <= to; lap++)
      for (const { events, part } of this.layers) for (const e of events) {
        const when = this.origin + lap * this.length + e.at;
        if (when <= from || when > to) continue;
        const at = Math.max(when, t); // if the tab was held up, catch up now
        if ('volume' in e) part.setVolume(e.volume, at); else if ('tone' in e) part.setTone(e.tone, at); else if (e.midi === null) part.off(at); else part.play(e.midi, at, e.sound);
      }
    this.cursor = to;
  }
}
