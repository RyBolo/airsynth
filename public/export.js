import { Beat } from './beat.js';
import { Looper } from './looper.js';
import { Synth } from './synth.js';

// Renders the loop faster than real time. It repeats for at least 20 seconds and joins up seamlessly end to start.
export async function renderLoop(saved, drums, rate = 48000) {
  const { length } = saved, warm = Math.ceil(3 / length) * length, laps = Math.ceil(20 / length), total = warm + laps * length;
  const synth = new Synth(new OfflineAudioContext(2, Math.ceil(total * rate), rate)); let clock = 0;
  const now = () => clock, beat = new Beat(now, (...hit) => synth.hit(...hit)), looper = new Looper(now, () => synth.part(), beat);
  synth.setDrums(drums); looper.load(saved); beat.restore(saved, 0); synth.balance(looper.layers.length); looper.pause();
  for (; clock < total; clock += 0.05) { looper.tick(); beat.tick(); }
  const audio = await synth.ctx.startRendering(), from = Math.round(warm * rate), size = Math.round(laps * length * rate); // skip the warm-up, keep its echoes
  return wav([0, 1].map(c => audio.getChannelData(c).subarray(from, from + size)), rate);
}
export function wav([left, right], rate) { // 16-bit stereo
  const bytes = left.length * 4, v = new DataView(new ArrayBuffer(44 + bytes)), text = (at, s) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); text(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); text(36, 'data'); v.setUint32(40, bytes, true);
  const put = (at, x) => v.setInt16(at, Math.round(Math.min(1, Math.max(-1, x)) * 32767), true);
  for (let i = 0; i < left.length; i++) { put(44 + i * 4, left[i]); put(46 + i * 4, right[i]); }
  return new Blob([v], { type: 'audio/wav' });
}
