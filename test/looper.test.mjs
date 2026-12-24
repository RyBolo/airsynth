import test from 'node:test';
import assert from 'node:assert/strict';
import { Looper, MAX_LAYERS } from '../public/looper.js';

function rig() {
  let t = 10; const parts = [], near = v => Math.round(v * 1000) / 1000;
  const loop = new Looper(() => t, () => { const p = { log: [], tones: [], open: true, play: (m, at, s) => p.log.push([near(at), m, s]), off: at => p.log.push([near(at), null]), setVolume: (v, at) => { p.volume = v; }, setTone: (v, at) => p.tones.push([near(at), v]), close: () => { p.open = false; } }; parts.push(p); return p; });
  const run = s => { const end = t + s; while (t < end - 1e-9) { t = Math.min(end, t + 0.025); loop.tick(); } };
  const note = (midi, s, sound = 0) => { loop.heard({ midi, sound }); run(s); loop.heard({ midi: null, sound }); };
  return { loop, parts, run, note, on: p => p.log.filter(e => e[1] !== null).map(e => e.slice(0, 2)) };
}
// Two-second loop starting at 11: note 60 at 0 for 0.5, note 62 at 1 for 0.5.
function looped() { const r = rig(); r.loop.record(); r.run(1); r.note(60, 0.5); r.run(0.5); r.note(62, 0.5); r.run(0.5); r.loop.record(); return r; }

test('the loop starts on the first note and repeats exactly', () => {
  const { loop, parts, run, on } = looped(); assert.ok(Math.abs(loop.length - 2) < 1e-6); run(4.5);
  assert.deepEqual(on(parts[0]), [[13, 60], [14, 62], [15, 60], [16, 62], [17, 60]]);
});
test('notes stop as well as start', () => { const { parts, run } = looped(); run(1.9); assert.deepEqual(parts[0].log.map(e => e.slice(0, 2)), [[13, 60], [13.5, null], [14, 62], [14.5, null], [14.995, null], [15, 60]]); });
test('finishing late trims back and picks up the note that should be sounding', () => {
  const r = rig(); r.loop.record(); r.note(60, 1); r.run(1); r.run(0.6); r.loop.record(0.6);
  assert.ok(Math.abs(r.loop.length - 2) < 1e-6); assert.deepEqual(r.on(r.parts[0]), [[12.6, 60]]); r.run(2); assert.deepEqual(r.on(r.parts[0])[1], [14, 60]);
});
test('a note held across the loop point is cut there, not stuck', () => {
  const r = rig(); r.loop.record(); r.loop.heard({ midi: 60, sound: 0 }); r.run(2); r.loop.record(); r.run(2.2);
  assert.ok(r.parts[0].log.some(e => e[1] === null && e[0] === 13.995));
});
test('a layer finishes by itself after one loop and lands where it was played', () => {
  const { loop, parts, run, note, on } = looped(); run(1.5); loop.record(); run(1); note(72, 0.2, 2); assert.equal(loop.state, 'overdub'); run(0.9);
  assert.equal(loop.state, 'playing'); assert.equal(loop.layers.length, 2); run(2); assert.deepEqual(on(parts[1]), [[17.5, 72]]); assert.equal(parts[1].log.find(e => e[1])[2], 2);
});
test('an empty layer is dropped', () => { const { loop, run } = looped(); loop.record(); run(2.1); assert.equal(loop.layers.length, 1); assert.equal(loop.state, 'playing'); });
test('undo removes the take, then the newest layer, then the loop', () => {
  const { loop, parts, note } = looped(); loop.record(); note(70, 0.2); loop.record(); assert.equal(loop.layers.length, 2);
  loop.record(); loop.undo(); assert.equal(loop.layers.length, 2); loop.undo(); assert.equal(loop.layers.length, 1); assert.ok(!parts[1].open && parts[0].open);
  loop.undo(); assert.equal(loop.state, 'empty'); assert.ok(!parts[0].open);
});
test('pause silences the loop and resume starts from the top', () => {
  const { loop, parts, run, on } = looped(); run(0.7); loop.pause(); assert.ok(!parts[0].open); run(3); loop.pause(); run(1.1);
  assert.equal(on(parts[1])[0][1], 60); assert.equal(on(parts[1])[1][1], 62);
});
test('a slip of the button does not make a tiny loop', () => { const r = rig(); r.loop.record(); r.note(60, 0.2); r.loop.record(); assert.equal(r.loop.state, 'empty'); });
test('layers stop at the limit', () => { const { loop, note } = looped(); for (let i = 0; i < 12; i++) { loop.record(); note(70, 0.1); if (loop.state === 'overdub') loop.record(); } assert.equal(loop.layers.length, MAX_LAYERS); });
test('tone moves are recorded and replayed in place', () => {
  const r = rig(); r.loop.heard({ tone: 0.2 }); r.loop.record(); r.loop.heard({ midi: 60, sound: 7 }); r.run(1); r.loop.heard({ tone: 0.9 }); r.run(1); r.loop.record(); r.run(3.5);
  assert.deepEqual(r.parts[0].tones, [[12, 0.2], [13, 0.9], [14, 0.2], [15, 0.9]]);
});
test('loops saved before tone existed still load', () => { const { loop } = looped(), old = loop.save(); old.layers = old.layers.map(l => l.filter(e => !('tone' in e))); const r = rig(); assert.ok(r.loop.load(old)); r.loop.pause(); assert.equal(r.parts[0].tones[0][1], 0.5); });
