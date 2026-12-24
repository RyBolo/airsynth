// level evens out how loud each sound seems to the ear.
// osc = [wave, pitch ratio, detune in cents, level]. env = attack, decay, sustain, release in seconds (sustain is 0..1).
// tone = octaves the filter moves when the hand is fully left and fully right. Saved loops refer to sounds by position, so add new ones at the end.
export const SOUNDS = [
  { name: 'Glass', level: 0.5, colour: '#a8cbd1', osc: [['sine', 1, 0, 0.6], ['sine', 2, 3, 0.24], ['triangle', 3, -4, 0.13], ['sine', 5, 2, 0.24], ['sine', 7, -3, 0.18]], cutoff: 560, sweep: 900, tone: [-1.3, 3], env: [0.015, 0.5, 0.65, 0.9], glide: 0.03 },
  { name: 'Strings', level: 1.35, colour: '#e6a23c', osc: [['sawtooth', 1, -9, 0.22], ['sawtooth', 1, 8, 0.22], ['sawtooth', 0.5, 2, 0.16]], cutoff: 1500, sweep: 700, tone: [-1.8, 2.2], env: [0.1, 0.4, 0.85, 0.6], glide: 0.05 },
  { name: 'Buzz', level: 1.25, colour: '#e2603a', osc: [['square', 1, 0, 0.2], ['sawtooth', 1, 7, 0.2], ['square', 0.5, 0, 0.2]], cutoff: 900, sweep: 2600, tone: [-1.4, 2.5], env: [0.008, 0.25, 0.7, 0.15], glide: 0.025 },
  { name: 'Pluck', level: 1.4, colour: '#bccb86', osc: [['triangle', 1, 0, 0.6], ['sawtooth', 1, 5, 0.18]], cutoff: 700, sweep: 4200, tone: [-2, 2], env: [0.004, 0.7, 0, 0.3], glide: 0 },
  { name: 'Bell', level: 0.52, colour: '#6fb894', osc: [['sine', 1, 0, 0.5], ['sine', 2.76, 0, 0.26], ['sine', 5.4, 0, 0.26], ['sine', 8.9, 0, 0.2]], cutoff: 600, sweep: 400, tone: [-1.3, 3], env: [0.003, 1.6, 0, 1.2], glide: 0 },
  { name: 'Organ', level: 0.68, colour: '#8ea2e0', osc: [['sine', 0.5, 0, 0.26], ['sine', 1, 0, 0.36], ['sine', 2, 0, 0.22], ['sine', 3, 0, 0.13], ['sine', 4, 0, 0.11], ['sine', 6, 0, 0.12], ['sine', 8, 0, 0.16]], cutoff: 600, sweep: 0, tone: [-1.3, 3], env: [0.01, 0.1, 0.95, 0.12], glide: 0, vibrato: [6.2, 5] },
  { name: 'Bass', level: 1.25, colour: '#c58ab0', osc: [['sine', 0.5, 0, 0.55], ['sawtooth', 0.5, 4, 0.3], ['square', 1, -3, 0.08]], cutoff: 380, sweep: 1300, tone: [-1, 3], env: [0.006, 0.35, 0.75, 0.18], glide: 0.03 },
  { name: 'Choir', level: 1.5, colour: '#e3d3b4', osc: [['sawtooth', 1, -12, 0.13], ['sawtooth', 1, 11, 0.13], ['triangle', 1, 0, 0.22], ['sawtooth', 2, 6, 0.04]], cutoff: 1500, sweep: 0, tone: [-1.6, 2], env: [0.16, 0.5, 0.9, 0.8], glide: 0.07, vibrato: [5, 11], vowel: [[750, 9], [1150, 7]] },
];
// Filter shift for a tone (0 dark, 0.5 as designed, 1 bright). It also follows the note part of the way, so high notes don't go dull.
export const toneCents = (sound, v, midi = 57) => { const [dark, bright] = SOUNDS[sound].tone, x = v * 2 - 1; return 1200 * (x < 0 ? -x * dark : x * bright) + (midi - 57) * 60; };
