import test from 'node:test';
import assert from 'node:assert/strict';
import { SOUNDS, toneCents } from '../public/sounds.js';
import { toneOf } from '../public/music.js';
test('sounds have their own names and colours, and saved positions never move', () => {
  for (const k of ['name', 'colour']) assert.equal(new Set(SOUNDS.map(s => s[k])).size, SOUNDS.length);
  assert.deepEqual(SOUNDS.slice(0, 4).map(s => s.name), ['Glass', 'Strings', 'Buzz', 'Pluck']);
});
test('tone is neutral in the middle and gets brighter to the right', () => SOUNDS.forEach((_, i) => { assert.ok(Math.abs(toneCents(i, 0.5)) < 1e-9); assert.ok(toneCents(i, 0) < -900 && toneCents(i, 1) > 900); }));
test('tone covers the note side of the screen', () => { assert.equal(toneOf(0.5), 0); assert.equal(toneOf(1), 1); assert.ok(Math.abs(toneOf(0.735) - 0.5) < 1e-6); });
