import test from 'node:test';
import assert from 'node:assert/strict';
import { SCALES, freq, heightOf, ladder, laneY, nameOf, noteAt } from '../public/music.js';
import { Duo } from '../public/hands.js';

// A simple upright hand; gap = thumb-to-index distance, hand size is 0.2.
export function hand(x, y, gap = 0.12) {
  const lm = Array.from({ length: 21 }, () => ({ x, y }));
  lm[0] = { x, y: y + 0.2 };
  [5, 9, 13, 17].forEach((k, i) => { lm[k] = { x: x - 0.045 + i * 0.03, y }; for (let j = 1; j < 4; j++) lm[k + j] = { x: lm[k].x, y: y - 0.05 * j }; });
  lm[4] = { x: lm[8].x - gap, y: lm[8].y };
  return { lm, x, y };
}
const runner = () => { const duo = new Duo(); let t = 0; return { duo, step: (hands, n = 1) => { const got = []; for (let i = 0; i < n; i++) got.push(duo.update(hands, t += 16, 1)); return { play: got.some(g => g.play), change: got.some(g => g.change) }; }, wait: ms => { t += ms; } }; };

test('notes are tuned and named', () => { assert.equal(freq(69), 440); assert.equal(nameOf(60), 'C4'); assert.equal(nameOf(ladder(9, 'Major')[0]), 'A3'); });
test('every ladder only holds notes from its scale, going up', () => {
  for (const s in SCALES) for (let k = 0; k < 12; k++) { const l = ladder(k, s); l.forEach((m, i) => { assert.ok(SCALES[s].includes((m - 48 - k) % 12)); if (i) assert.ok(m > l[i - 1]); }); }
});
test('the lane drawn is the lane played', () => { for (const n of [11, 13, 15]) for (let i = 0; i < n; i++) assert.equal(noteAt(laneY(i, n), n), i); });
test('off-screen heights stay on the ladder', () => { assert.equal(noteAt(-1, 11), 10); assert.equal(noteAt(2, 11), 0); assert.equal(heightOf(-1), 1); });
test('a hand on a line does not flutter between notes', () => {
  const edge = (laneY(4, 11) + laneY(5, 11)) / 2; let n = noteAt(laneY(4, 11), 11);
  for (const d of [-0.005, 0.005, -0.005]) { n = noteAt(edge + d, 11, n); assert.equal(n, 4); }
  assert.equal(noteAt(laneY(5, 11), 11, n), 5);
});
test('right hand plays notes, left hand shapes sound, in either list order', () => {
  for (const flip of [false, true]) { const { duo, step } = runner(), h = [hand(0.2, 0.5), hand(0.8, 0.4)]; step(flip ? h.reverse() : h, 3); assert.ok(duo.notes.x > 0.7 && duo.shape.x < 0.3); }
});
test('pinch starts once, holds, and stops', () => {
  const { duo, step } = runner(); step([hand(0.8, 0.5)], 3);
  assert.ok(step([hand(0.8, 0.5, 0.02)], 3).play); assert.ok(!step([hand(0.8, 0.5, 0.02)], 20).play); assert.ok(duo.notes.pinched);
  step([hand(0.8, 0.5)], 3); assert.ok(!duo.notes.pinched);
});
test('one bad frame does not cut a note', () => { const { duo, step } = runner(); step([hand(0.8, 0.5)], 3); step([hand(0.8, 0.5, 0.02)], 3); step([hand(0.8, 0.5)]); step([hand(0.8, 0.5, 0.02)]); assert.ok(duo.notes.pinched); });
test('a hand that arrives pinched waits until it opens', () => { const { step } = runner(); assert.ok(!step([hand(0.8, 0.5, 0.02)], 10).play); });
test('left pinch changes the sound without playing a note', () => {
  const { step } = runner(), r = hand(0.8, 0.5); step([hand(0.2, 0.5), r], 3); const got = step([hand(0.2, 0.5, 0.02), r], 10); assert.ok(got.change && !got.play);
});
test('hands keep their roles when they cross', () => {
  const { duo, step } = runner(); for (let i = 0; i <= 30; i++) step([hand(0.2 + i * 0.02, 0.3), hand(0.8 - i * 0.02, 0.6)]);
  assert.ok(duo.notes.x < 0.4 && duo.shape.x > 0.6);
});
test('a held note survives a second hand arriving', () => {
  const { duo, step } = runner(), held = hand(0.4, 0.5, 0.02); step([hand(0.6, 0.5)], 3); step([hand(0.6, 0.5, 0.02)], 3); for (let x = 0.6; x > 0.4; x -= 0.02) step([hand(x, 0.5, 0.02)]);
  step([held, hand(0.8, 0.5)], 5); assert.ok(duo.notes.pinched && duo.notes.x < 0.5);
});
test('a note stops soon after the hand disappears', () => { const { duo, step, wait } = runner(); step([hand(0.8, 0.5)], 3); step([hand(0.8, 0.5, 0.02)], 3); step([]); assert.ok(duo.notes.pinched); wait(300); step([]); assert.ok(!duo.notes.live && !duo.notes.pinched); });
function fist(x, y) { const h = hand(x, y, 0.02); for (const k of [8, 12, 16, 20]) h.lm[k] = { x: h.lm[k].x, y: y + 0.06 }; h.lm[4] = { x: h.lm[8].x - 0.02, y: y + 0.06 }; return h; }
test('holding a left fist triggers the looper once, and never the sound', () => {
  const { step, duo } = runner(), r = hand(0.8, 0.5); let loops = 0, changes = 0;
  const go = (h, n) => { for (let i = 0; i < n; i++) { const d = duo.update([h, r], go.t = (go.t ?? 0) + 16, 1); loops += d.loop; changes += d.change; } };
  go(hand(0.2, 0.5), 5); go(hand(0.2, 0.5, 0.04), 3); go(fist(0.2, 0.5), 20); assert.equal(loops, 0);
  go(fist(0.2, 0.5), 60); assert.equal(loops, 1); go(hand(0.2, 0.5), 5); go(fist(0.2, 0.5), 45); assert.equal(loops, 2); assert.equal(changes, 0);
});
function signed(x, y, up) { const h = hand(x, y); [8, 12, 16, 20].forEach((k, i) => { if (up[i] === '0') h.lm[k] = { x: h.lm[k].x, y: y + 0.06 }; }); h.lm[4] = { x: x + 0.03, y: y + 0.05 }; return h; }
const count = (duo, hands, n, clock) => { const got = { left: [], right: [], play: 0, change: 0, loop: 0 }; for (let i = 0; i < n; i++) { const d = duo.update(hands, clock.t += 16, 1); if (d.left) got.left.push(d.left); if (d.right) got.right.push(d.right); for (const k of ['play', 'change', 'loop']) got[k] += d[k]; } return got; };
test('each held sign fires once, on the hand that made it, and nothing else', () => {
  for (const [up, name] of [['1100', 'two'], ['1110', 'three'], ['1001', 'horns']]) for (const side of ['left', 'right']) {
    const duo = new Duo(), clock = { t: 0 }, L = hand(0.2, 0.5), R = hand(0.8, 0.5); count(duo, [L, R], 5, clock);
    const hands = side === 'left' ? [signed(0.2, 0.5, up), R] : [L, signed(0.8, 0.5, up)];
    assert.equal(count(duo, hands, 25, clock)[side].length, 0, 'too soon'); const got = count(duo, hands, 100, clock);
    assert.deepEqual(got, { left: [], right: [], play: 0, change: 0, loop: 0, [side]: [name] });
    count(duo, [L, R], 5, clock); assert.deepEqual(count(duo, hands, 60, clock)[side], [name]);
  }
});
test('open, pointing and folded hands are not signs', () => { for (const up of ['1111', '1000', '0000', '0111']) { const duo = new Duo(), clock = { t: 0 }; count(duo, [hand(0.8, 0.5)], 5, clock); assert.deepEqual(count(duo, [signed(0.8, 0.5, up)], 100, clock).right, []); } });
test('a sign interrupted by one bad frame still counts', () => { const duo = new Duo(), clock = { t: 0 }; count(duo, [hand(0.8, 0.5)], 5, clock); const s = [signed(0.8, 0.5, '1100')]; count(duo, s, 20, clock); count(duo, [hand(0.8, 0.5)], 1, clock); assert.deepEqual(count(duo, s, 25, clock).right, ['two']); });
test('octaves shift the whole ladder', () => assert.deepEqual(ladder(0, 'Major', 1), ladder(0, 'Major').map(m => m + 12)));
test('a left thumbs up does not start the looper', () => { const duo = new Duo(), clock = { t: 0 }, h = fist(0.2, 0.5); h.lm[4] = { x: 0.2, y: 0.35 }; count(duo, [hand(0.2, 0.5)], 5, clock); assert.equal(count(duo, [h], 100, clock).loop, 0); });
