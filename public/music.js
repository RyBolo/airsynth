// Which note a height plays. No audio or DOM here.
export const KEYS = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
export const SCALES = {
  'Minor pentatonic': [0, 3, 5, 7, 10], 'Major pentatonic': [0, 2, 4, 7, 9],
  Minor: [0, 2, 3, 5, 7, 8, 10], Major: [0, 2, 4, 5, 7, 9, 11], Blues: [0, 3, 5, 6, 7, 10],
};
export const area = { top: 0.14, bottom: 0.84 }; // playable part of the screen, fitted around the controls

// Two octaves plus the top root, low to high, as MIDI numbers.
export function ladder(key, scale, octave = 0) {
  const root = 48 + key + 12 * octave, steps = SCALES[scale];
  return [...steps.map(s => root + s), ...steps.map(s => root + 12 + s), root + 24];
}
export const freq = midi => 440 * 2 ** ((midi - 69) / 12);
export const nameOf = midi => KEYS[midi % 12] + (Math.floor(midi / 12) - 1);
const clamp = v => Math.min(1, Math.max(0, v));
export const heightOf = y => clamp((area.bottom - y) / (area.bottom - area.top)); // 0 low, 1 high

// Index into the ladder. A note holds on slightly past its edge, so a hand on a line doesn't flutter.
export function noteAt(y, count, current = -1) {
  const pos = heightOf(y) * count;
  if (current >= 0 && current < count && pos > current - 0.2 && pos < current + 1.2) return current;
  return Math.min(count - 1, Math.floor(pos));
}
export const laneY = (i, count) => area.bottom - (i + 0.5) / count * (area.bottom - area.top);
export const LEFTMOST = 0.55, RIGHTMOST = 0.92;
export const toneOf = x => clamp((x - LEFTMOST) / (RIGHTMOST - LEFTMOST)); // 0 dark, 1 bright
