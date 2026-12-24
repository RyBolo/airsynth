import test from 'node:test';
import assert from 'node:assert/strict';
import { Beat, BPM, fit } from '../public/beat.js';
import { Looper } from '../public/looper.js';

const close = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} should be ${b}`);
// 120 bpm: a beat is 0.5 s, a bar 2 s. The beat starts at 10.
function rig({ snap = 2, style = 'Rock' } = {}) {
  let t = 9.95; const hits = [], now = () => t, beat = new Beat(now, (d, at) => hits.push([d, at])); beat.bpm = 120;
  const loop = new Looper(now, () => ({ play() {}, off() {}, setVolume() {}, setTone() {}, close() {} }), beat); loop.snap = snap; beat.start(style);
  const to = at => { while (t < at - 1e-9) { t = Math.min(at, t + 0.025); loop.tick(); if (loop.state !== 'paused') beat.tick(); } };
  const note = (midi, from, until) => { to(from); loop.heard({ midi, sound: 0 }); to(until); loop.heard({ midi: null, sound: 0 }); };
  const ons = (i = 0) => loop.layers[i].events.filter(e => e.midi != null).map(e => [Math.round(e.at * 1000) / 1000, e.midi]);
  return { beat, loop, hits, to, note, ons };
}
test('drums land on the beat, each once', () => {
  const { hits, to } = rig(); to(13.8); const kicks = hits.filter(h => h[0] === 'kick').map(h => Math.round(h[1] * 1000) / 1000);
  assert.deepEqual(kicks, [10, 11, 11.25, 12, 13, 13.25]);
});
test('a loop lasts whole bars and sloppy notes land on the grid', () => {
  const { loop, to, note, ons } = rig(); loop.record(); note(60, 10.04, 10.3); note(62, 10.46, 10.7); note(64, 11.29, 11.4); to(11.7); loop.record();
  assert.ok(loop.closing); to(12.1); assert.equal(loop.state, 'playing'); close(loop.length, 2); close(loop.origin, 10); assert.deepEqual(ons(), [[0, 60], [0.5, 62], [1.25, 64]]);
});
test('finishing just after the bar trims back to it', () => { const { loop, to, note } = rig(); loop.record(); note(60, 10, 10.3); to(12.3); loop.record(); assert.equal(loop.state, 'playing'); close(loop.length, 2); });
test('snap off keeps the timing you played, still in whole bars', () => { const { loop, to, note, ons } = rig({ snap: 0 }); loop.record(); note(60, 10.04, 10.3); note(62, 10.46, 10.7); to(12.05); loop.record(); to(12.2); close(loop.length, 2); assert.deepEqual(ons(), [[0, 60], [0.42, 62]]); });
test('camera delay is allowed for', () => { const { loop, to, note, ons } = rig({ snap: 4 }); loop.lag = 0.08; loop.record(); note(60, 10.08, 10.2); note(62, 10.58, 10.7); to(12.1); loop.record(); to(12.2); assert.deepEqual(ons(), [[0, 60], [0.5, 62]]); });
test('a note played early for the next lap does not replace the first one', () => { const { loop, to, note, ons } = rig(); loop.record(); note(60, 10, 10.3); note(72, 11.95, 11.99); to(12.02); loop.record(); assert.deepEqual(ons(), [[0, 60]]); });
test('a quick slide keeps the note it ends on', () => { const { loop, to, ons } = rig(); loop.record(); to(10); for (const m of [60, 62, 64]) { loop.heard({ midi: m, sound: 0 }); to(10 + (m - 59) * 0.015); } to(10.3); loop.heard({ midi: null, sound: 0 }); to(12.02); loop.record(); assert.deepEqual(ons(), [[0, 64]]); });
test('every snapped note also stops', () => {
  const { loop, to, note } = rig(); loop.record(); note(60, 10, 10.24); note(62, 10.27, 10.5); note(64, 11.8, 11.98); to(12.02); loop.record();
  const e = loop.layers[0].events.filter(e => 'midi' in e); assert.equal(e.length, 6); e.forEach((x, i) => assert.equal(x.midi === null, i % 2 === 1));
});
test('layers snap to the same grid', () => { const { loop, to, note, ons } = rig(); loop.record(); note(60, 10, 10.3); to(12.02); loop.record(); to(12.6); loop.record(); note(70, 13.22, 13.4); to(14.8); assert.equal(loop.layers.length, 2); assert.deepEqual(ons(1), [[1.25, 70]]); });
test('changing tempo keeps the loop and beat together', () => {
  const { loop, beat, to, note } = rig(); loop.record(); note(60, 10, 10.3); to(12.5); loop.record(); to(12.9);
  beat.stretch(90, 13.02); loop.stretch(120 / 90, 13.02); close(loop.length, beat.bar); const p = (loop.origin - beat.origin) / beat.length; close(p, Math.round(p));
});
test('pause and resume stay in step', () => { const { loop, beat, to, note } = rig(); loop.record(); note(60, 10.5, 10.8); to(12.5); loop.record(); to(13); loop.pause(); to(14.33); loop.pause(); const p = (loop.origin - beat.origin) / beat.length; close(p, Math.round(p)); });
test('the beat fits a loop made without one', () => { for (const L of [0.5, 0.7, 1.05, 2, 3.3, 7.9, 60]) { const b = fit(L, 100), n = L * b / 60; assert.ok(b >= BPM[0] - 1e-6 && b <= BPM[1] + 1e-6); close(n, Math.round(n)); } close(fit(2, 100), 120); });
test('a saved loop comes back in step with its beat', () => {
  const { loop, to, note, ons } = rig(); loop.record(); note(60, 10.5, 10.8); to(12.6); loop.record(); to(12.8);
  const saved = JSON.parse(JSON.stringify(loop.save())), other = rig(); assert.ok(other.loop.load(saved)); other.beat.restore(saved, other.loop.origin);
  assert.equal(other.loop.state, 'paused'); other.to(11.37); other.loop.pause(); assert.equal(other.loop.state, 'playing'); assert.deepEqual(other.ons(), ons());
  const p = other.loop.origin - other.beat.origin; close(p % 2, 0.5); assert.equal(other.beat.style, 'Rock');
});
test('damaged saves are refused and leave the current loop alone', () => {
  const { loop, to, note } = rig(); loop.record(); note(60, 10, 10.3); to(12.05); loop.record(); const ok = loop.save(), layer = ok.layers[0];
  for (const bad of [null, {}, 'x', { ...ok, length: 0 }, { ...ok, length: NaN }, { ...ok, layers: [] }, { ...ok, layers: [[]] }, { ...ok, layers: [null] }, { ...ok, layers: Array(9).fill(layer) }, { ...ok, layers: [[...layer, { at: 1, midi: 60, sound: 9 }]] }, { ...ok, layers: [[...layer, { at: 99, volume: 1 }]] }]) assert.equal(loop.load(bad), false);
  assert.equal(loop.layers.length, 1); assert.equal(loop.state, 'playing');
});
