import { FilesetResolver, HandLandmarker } from './vendor/vision_bundle.mjs';
import { Duo } from './hands.js';
import { KEYS, LEFTMOST, RIGHTMOST, SCALES, area, heightOf, ladder, laneY, nameOf, noteAt, toneOf } from './music.js';
import { Synth } from './synth.js';
import { SOUNDS } from './sounds.js';
import { Looper } from './looper.js';
import { AHEAD, Beat, STYLES } from './beat.js';
import { renderLoop } from './export.js';
import { FIST_MS } from './hands.js';

const $ = id => document.getElementById(id);
const video = $('video'), stage = $('stage'), g = stage.getContext('2d'), duo = new Duo();
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let synth = null, live = null, looper = null, beat = null, notes = ladder(0, 'Minor pentatonic'), lane = -1, volume = 0.6, pointer = null, camera = false;

/* ---------- playing ---------- */
function setSound(i) {
  live.setSound(i);
  document.documentElement.style.setProperty('--accent', SOUNDS[i].colour);
  [...$('sounds').children].forEach((b, n) => b.setAttribute('aria-pressed', n === i));
}
let sentVolume = -1, picking = null;
function setVolume(v) { volume = v; $('volume').value = v; if (Math.abs(v - sentVolume) > 0.005) live.setVolume(sentVolume = v); }
function player() { // the mouse wins while its button is down
  if (pointer?.down) return { x: pointer.x, y: pointer.y, on: true };
  if (duo.notes.live) return { x: duo.notes.x, y: duo.notes.y, on: duo.notes.pinched };
  return pointer && !camera ? { ...pointer, on: false } : null;
}
function perform() {
  const p = player();
  lane = p ? noteAt(p.y, notes.length, lane) : -1;
  if (p) { const tone = toneOf(p.x); if (Math.abs(tone - live.tone) > 0.015) live.setTone(tone); }
  if (!p?.on) { live.off(); return; }
  if (live.midi !== notes[lane]) { live.play(notes[lane]); burst(p.x, p.y); }
}
function silence() { duo.reset(); if (pointer) pointer.down = false; lane = -1; live?.off(); }
function onHands(found, t, aspect) {
  const { change, loop, left, right } = duo.update(found, t, aspect);
  if (duo.shape.live && !duo.shape.pinched && !duo.shape.sign && duo.shape.fistAt === null) setVolume(heightOf(duo.shape.y));
  // A left pinch moves to the next sound. Keep pinching and slide sideways to go through the rest.
  if (change) picking = { x: duo.shape.x, from: live.sound + 1, step: 0 };
  if (!duo.shape.pinched) picking = null;
  if (picking) {
    const slid = (duo.shape.x - picking.x) / 0.05; if (Math.abs(slid - picking.step) > 0.65) picking.step = Math.round(slid);
    const n = SOUNDS.length; setSound((((picking.from + picking.step) % n) + n) % n);
  }
  looper.lag = pointer?.down ? 0.02 : 0.08; // a pinch is heard a little after it is made
  perform();
  if (loop) looper.record(FIST_MS / 1000); // the loop ends where the fist began
  LEFT[left]?.run(); RIGHT[right]?.run();
}

/* ---------- commands: hand signs and keys share these ---------- */
let flash = { text: '', until: 0 };
const tell = text => { flash = { text, until: performance.now() + 1600 }; };
const ACTIONS = {
  undo: { name: 'Undo', run() {
    if (looper.state === 'empty') { if (!restoreLoop(cleared)) return tell('Nothing to undo'); cleared = null; looper.pause(); return tell('Loop is back'); } if (looper.layers.length === 1 && looper.state !== 'overdub') cleared = looper.save();
    looper.undo(); tell('Undone');
  } },
  clear: { run() { if (looper.layers.length) { cleared = looper.save(); tell('Cleared. Undo brings it back'); } looper.clear(); } },
  pause: { name: () => (looper.state === 'paused' ? 'Resume' : 'Pause'), run() { if (!looper.layers.length) return tell('No loop to pause yet'); looper.pause(); tell(looper.state === 'paused' ? 'Paused' : 'Playing'); } },
  beat: { name: 'Next beat', run() {
    if (looper.take) return tell('Finish recording first');
    const all = Object.keys(STYLES); beat.start(all[(all.indexOf(beat.style) + 1) % all.length], looper.length ? looper : null); tell(`Beat: ${beat.style}`);
  } },
  up: { name: 'Octave up', run: () => shiftOctave(1) }, down: { name: 'Octave down', run: () => shiftOctave(-1) },
};
/* ---------- keeping your work ---------- */
let cleared = null; // the last loop removed
function restoreLoop(saved) { if (!saved || !looper.load(saved)) return false; beat.restore(saved, looper.origin); return true; }
const KEPT = ['key', 'scale', 'octave', 'snap', 'drums'], STORE = 'airsynth';
function remember() {
  if (!synth) return;
  try { localStorage.setItem(STORE, JSON.stringify({ ...Object.fromEntries(KEPT.map(id => [id, $(id).value])), sound: live.sound, volume, bpm: beat.bpm, loop: looper.save() })); } catch { /* storage is off or full: playing still works */ }
}
function recall() {
  let old; try { old = JSON.parse(localStorage.getItem(STORE)); } catch { /* damaged: start fresh */ }
  if (!old || typeof old !== 'object') return;
  for (const id of KEPT) { const was = $(id).value; if (typeof old[id] !== 'string') continue; $(id).value = old[id]; if ($(id).value === '') $(id).value = was; }
  if (SOUNDS[old.sound]) setSound(old.sound); if (old.volume >= 0 && old.volume <= 1) setVolume(old.volume);
  beat.restore({ style: 'Off', bpm: old.bpm }, 0); restoreLoop(old.loop);
}
addEventListener('pagehide', remember);
async function saveFile() {
  const loop = looper.save(); if (!loop) return;
  $('save').disabled = true; $('save').textContent = 'Saving…';
  try {
    const link = document.createElement('a'); link.href = URL.createObjectURL(await renderLoop(loop, Number($('drums').value)));
    link.download = `airsynth-${new Date().toLocaleString('sv').replace(/[ :]/g, '-')}.wav`; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 10000); tell('Saved to your downloads');
  } catch (e) { console.error(e); tell('The file could not be saved'); }
  $('save').textContent = 'Save WAV'; shown = '';
}
function shiftOctave(by) {
  const to = Number($('octave').value) + by; if (Math.abs(to) > 1) return tell(`Already at the ${by > 0 ? 'highest' : 'lowest'} octave`);
  $('octave').value = to; $('octave').onchange(); tell(by > 0 ? 'Octave up' : 'Octave down');
}
const LEFT = { two: ACTIONS.undo, three: ACTIONS.pause, horns: ACTIONS.beat }, RIGHT = { two: ACTIONS.up, three: ACTIONS.down };

/* ---------- drawing ---------- */
let W = 0, H = 0, sparks = [];
const trails = { notes: [], shape: [] };
function resize() { const d = Math.min(devicePixelRatio, 2); W = innerWidth; H = innerHeight; stage.width = W * d; stage.height = H * d; g.setTransform(d, 0, 0, d, 0, 0); }
addEventListener('resize', resize); resize();
// Keep the notes clear of the controls, however many rows those take.
const fitArea = () => { if (!synth) return; area.top = Math.min(0.3, Math.max(0.1, ($('top').getBoundingClientRect().bottom + 34) / H)); area.bottom = Math.max(0.55, Math.min(0.88, ($('bar').getBoundingClientRect().top - 44) / H)); };
const fitter = new ResizeObserver(fitArea); fitter.observe($('top')); fitter.observe($('bar')); addEventListener('resize', fitArea);
// Camera position to mirrored screen position (0..1), allowing for the crop that fills the window.
function toScreen(p) {
  const vw = video.videoWidth || 16, vh = video.videoHeight || 9, k = Math.max(W / vw, H / vh);
  return { x: 0.5 - (p.x - 0.5) * vw * k / W, y: 0.5 + (p.y - 0.5) * vh * k / H };
}
function burst(x, y) {
  if (calm.matches) return;
  for (let i = 0; i < 14; i++) { const a = Math.random() * 6.283, v = 1 + Math.random() * 4; sparks.push({ x: x * W, y: y * H, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1 }); }
}
function trail(list, p, colour, glow, t) {
  if (p && t - (list.at(-1)?.t ?? 0) >= 8) list.push({ x: p.x * W, y: p.y * H, t, on: p.on });
  while (list.length && t - list[0].t > 900) list.shift();
  g.strokeStyle = colour;
  for (let i = 1; i < list.length; i++) {
    const a = list[i - 1], b = list[i], fresh = 1 - (t - b.t) / 900;
    if (b.t - a.t > 200) continue; // the hand left and came back
    for (const [width, alpha] of [[26 + glow * 50, 0.07], [10 + glow * 12, 0.16], [3, 0.8]]) {
      g.globalAlpha = Math.max(0, fresh) * alpha * (b.on ? 1 : 0.4); g.lineWidth = width * fresh + 0.5;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    }
  }
  g.globalAlpha = 1;
}
const BONES = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12], [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [0, 17]];
function skeleton(lm) {
  if (!lm) return;
  const at = lm.map(toScreen); g.strokeStyle = '#ffffff66'; g.lineWidth = 1.5; g.beginPath();
  for (const bone of BONES) bone.forEach((k, n) => g[n ? 'lineTo' : 'moveTo'](at[k].x * W, at[k].y * H));
  g.stroke();
}
const FONT = 'Bahnschrift, "DIN Alternate", "Segoe UI", system-ui, sans-serif';
const grip = hand => (hand.pinched ? 1 : Math.min(1, Math.max(0, (1 - hand.ratio) / 0.7))); // 0 open, 1 pinched
// Lock-on brackets close in as the fingers do, so you can see a note coming.
function reticle(p, colour, closed, level) {
  const x = p.x * W, y = p.y * H, r = 34 - 16 * closed + level * 14, c = r * 0.45;
  g.strokeStyle = g.fillStyle = colour; g.lineWidth = p.on ? 3 : 2; g.lineCap = 'butt'; g.beginPath();
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { g.moveTo(x + sx * (r - c), y + sy * r); g.lineTo(x + sx * r, y + sy * r); g.lineTo(x + sx * r, y + sy * (r - c)); }
  g.stroke();
  const d = p.on ? 7 : 3; g.beginPath(); g.moveTo(x, y - d); g.lineTo(x + d, y); g.lineTo(x, y + d); g.lineTo(x - d, y); g.fill();
}
function holding(hand, share, name) { // a bar that fills while a sign is held, with what it will do
  if (share < 0.15) return;
  const x = hand.x * W, y = hand.y * H + 46;
  g.fillStyle = '#0b0d0ecc'; g.fillRect(x - 62, y - 6, 124, 38); g.fillStyle = '#ffffff33'; g.fillRect(x - 54, y, 108, 4); g.fillStyle = '#e6a23c'; g.fillRect(x - 54, y, 108 * share, 4);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = `600 16px ${FONT}`; g.fillText(typeof name === 'function' ? name() : name, x, y + 18);
}
function toneScale(p, colour) { // where the right hand is between dark and bright
  const x0 = LEFTMOST * W, wide = (RIGHTMOST - LEFTMOST) * W, y = area.bottom * H + 12, at = x0 + wide * live.tone;
  g.fillStyle = '#ffffff55'; for (let i = 0; i <= 20; i++) g.fillRect(x0 + wide * i / 20 - 1, y, 2, i % 5 ? 5 : 10);
  g.fillStyle = p ? colour : '#ffffffa6'; g.beginPath(); g.moveTo(at, y + 12); g.lineTo(at - 6, y + 21); g.lineTo(at + 6, y + 21); g.fill();
  g.fillStyle = '#ffffffa6'; g.font = `15px ${FONT}`; g.textAlign = 'right'; g.fillText('Dark', x0 - 10, y + 6); g.textAlign = 'left'; g.fillText('Bright', x0 + wide + 10, y + 6);
}
function gauge(x, top, tall, colour) { // volume, marked every 10%
  const at = top + tall * (1 - volume);
  for (let i = 0; i <= 20; i++) { const v = i / 20; g.fillStyle = v <= volume + 0.001 ? colour : '#ffffff33'; g.fillRect(x, top + tall * (1 - v) - 1, i % 2 ? 9 : 18, 2); }
  g.fillStyle = colour; g.beginPath(); g.moveTo(x + 24, at); g.lineTo(x + 33, at - 6); g.lineTo(x + 33, at + 6); g.fill();
  g.textAlign = 'left'; g.font = `600 17px ${FONT}`; g.fillText(Math.round(volume * 100), x + 40, at + 1);
}
function beatLights() { // four markers, one per beat of the bar
  if (!beat.on) return;
  for (let i = 0; i < 4; i++) {
    const x = 126 + i * 22, y = area.bottom * H + 13, now = looper.state !== 'paused' && i === beat.count, d = now ? 7 : 4;
    g.fillStyle = now ? (i ? '#fff' : '#e6a23c') : '#ffffff55'; g.beginPath(); g.moveTo(x, y - d); g.lineTo(x + d, y); g.lineTo(x, y + d); g.lineTo(x - d, y); g.fill();
  }
}
function loopView() { // each layer's notes as blocks, with the playhead sweeping across
  const recording = looper.state === 'recording' || looper.state === 'overdub', rows = looper.layers.length + (looper.take ? 1 : 0);
  if (!rows) return;
  const x0 = 118, wide = W * 0.5 - 36 - x0, y0 = area.bottom * H - rows * 14, now = looper.now();
  const span = looper.length || Math.max(4, now - looper.take.start), fold = v => ((v % span) + span) % span;
  if (beat.on) { g.fillStyle = '#ffffff40'; for (let v = 0; v < span - 0.01; v += beat.length) g.fillRect(x0 + v / span * wide, y0 - 6, 1, rows * 14 + 4); }
  const block = (from, to, sound, y) => { g.fillStyle = SOUNDS[sound].colour; g.fillRect(x0 + from / span * wide, y, Math.max(2, (to - from) / span * wide - 1), 8); };
  const row = (events, y, end) => { // events in order; end = where a note still sounding stops
    g.globalAlpha = 0.14; g.fillStyle = '#fff'; g.fillRect(x0, y, wide, 8); g.globalAlpha = looper.state === 'paused' ? 0.4 : 0.9;
    const list = events.filter(e => 'midi' in e);
    list.forEach((e, i) => {
      if (e.midi === null) return;
      const from = e.at, to = list[i + 1]?.at ?? end;
      if (to >= from) block(from, to, e.sound, y); else { block(from, span, e.sound, y); block(0, to, e.sound, y); }
    });
  };
  looper.layers.forEach((l, i) => row(l.events, y0 + i * 14, l.events.find(e => 'midi' in e).at));
  const origin = looper.length ? looper.origin : looper.take?.start, head = looper.state === 'paused' ? 0 : fold(now - origin);
  if (looper.take) row(looper.take.events.map(e => ({ ...e, at: fold(e.t - origin) })), y0 + (rows - 1) * 14, head);
  g.globalAlpha = 1; g.fillStyle = recording ? '#e2603a' : '#fff'; g.fillRect(x0 + (looper.length ? head / span : Math.min(1, (now - origin) / span)) * wide - 1, y0 - 6, 2, rows * 14 + 6);
}
const LABELS = { empty: 'Record loop', armed: 'Cancel', recording: 'Finish loop', playing: 'Add layer', overdub: 'Finish layer', paused: 'Add layer' };
const HINTS = { armed: 'Ready. Recording starts on your first note', recording: 'Recording. Left fist or R to finish the loop', overdub: 'Recording a layer. It finishes after one loop', paused: 'Loop paused. Three fingers or P to resume' };
let shown = '';
function loopButtons() {
  const { state, layers, full } = looper, key = [state, layers.length, looper.closing, beat.style, Math.round(beat.bpm), cleared !== null].join(), busy = looper.take !== null;
  if (key === shown) return; shown = key;
  if (['armed', 'recording', 'overdub'].includes(state)) flash.until = 0; // recording messages come first
  synth.balance(state === 'paused' ? 0 : layers.length);
  $('record').querySelector('span').textContent = looper.closing ? 'Finishing bar' : full && state !== 'overdub' ? 'Layers full' : LABELS[state];
  $('record').classList.toggle('on', ['armed', 'recording', 'overdub'].includes(state)); $('record').disabled = looper.closing || (full && state !== 'overdub');
  $('beat').disabled = busy; $('tempo').disabled = busy || !beat.on; $('snap').disabled = busy || !beat.on;
  $('beat').value = beat.style; $('tempo').value = beat.bpm; $('bpm').textContent = Math.round(beat.bpm);
  $('pause').textContent = state === 'paused' ? 'Resume' : 'Pause'; $('pause').disabled = !layers.length;
  $('undo').disabled = state === 'empty' && !cleared; $('clear').disabled = state === 'empty';
  if ($('save').textContent === 'Save WAV') $('save').disabled = !layers.length;
  if (!busy) remember();
}
let drawnAt = 0, lastFrame = 0, watching = false;
function render(t) {
  requestAnimationFrame(render);
  if (watching && t - lastFrame > 600 && duo.notes.live) silence(); // camera stalled: don't leave a note stuck on
  g.clearRect(0, 0, W, H);
  if (!synth) return;
  loopButtons(); showMessage();
  const level = synth.level(), colour = SOUNDS[live.sound].colour, p = player(), shape = duo.shape;
  const x0 = W * 0.5, step = (area.bottom - area.top) * H / notes.length;
  g.lineCap = 'round'; g.textBaseline = 'middle'; g.textAlign = 'right';
  notes.forEach((midi, i) => {
    const y = laneY(i, notes.length) * H, now = i === lane, root = (midi - notes[0]) % 12 === 0;
    if (now) { g.globalAlpha = p?.on ? 0.22 + level * 0.3 : 0.12; g.fillStyle = colour; g.fillRect(x0, y - step / 2, W - x0, step); }
    g.globalAlpha = root ? 0.4 : 0.16; g.strokeStyle = '#fff'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x0, y + step / 2); g.lineTo(W, y + step / 2); g.stroke();
    g.globalAlpha = now ? 1 : root ? 0.85 : 0.55; g.fillStyle = now ? colour : '#fff';
    g.font = `${now ? 600 : 400} ${Math.min(now ? 22 : 15, step * 0.8)}px ${FONT}`;
    g.fillText(nameOf(midi), W - 18, y);
  });
  g.globalAlpha = 1;
  gauge(28, area.top * H, (area.bottom - area.top) * H, shape.live ? '#fff' : '#ffffffa6');
  loopView(); beatLights(); toneScale(p, colour);

  g.globalCompositeOperation = 'lighter';
  trail(trails.notes, p, colour, p?.on ? level : 0, t);
  trail(trails.shape, shape.live ? { x: shape.x, y: shape.y, on: shape.pinched } : null, '#ffffff', 0, t);
  g.strokeStyle = colour; g.lineWidth = 2;
  const pace = Math.min(3, (t - drawnAt) / 16.7); drawnAt = t; // same speed on any screen
  sparks = sparks.filter(s => (s.life -= 0.025 * pace) > 0);
  for (const s of sparks) { s.x += s.vx * pace; s.y += s.vy * pace; g.globalAlpha = s.life; g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(s.x - s.vx * 4 * s.life, s.y - s.vy * 4 * s.life); g.stroke(); }
  g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  skeleton(duo.notes.lm); skeleton(shape.lm);
  if (p) reticle(p, colour, pointer?.down || !duo.notes.live ? (p.on ? 1 : 0) : grip(duo.notes), p.on ? level : 0);
  if (shape.live) reticle({ x: shape.x, y: shape.y, on: shape.pinched }, '#fff', grip(shape), 0);
  if (shape.fistHeld > 0.15) holding(shape, shape.fistHeld, looper.closing ? 'Finishing bar' : LABELS[looper.state]);
  else if (LEFT[shape.sign]) holding(shape, shape.signHeld, LEFT[shape.sign].name);
  if (picking) holding(shape, 1, SOUNDS[live.sound].name);
  if (RIGHT[duo.notes.sign]) holding(duo.notes, duo.notes.signHeld, RIGHT[duo.notes.sign].name);
}

/* ---------- camera ---------- */
let hands = null, run = 0;
let said = '', failed = false;
function say(text, error = false) { said = text; failed = error; showMessage(); }
function showMessage() { const text = (performance.now() < flash.until && flash.text) || (looper && !failed && (looper.closing ? 'Keep playing to the end of the bar' : HINTS[looper.state])) || said, error = failed && text === said; if ($('message').textContent !== text) $('message').textContent = text; $('message').className = error ? 'error' : ''; }
// Without the graphics card, tracking and drawing are far too slow to play.
const slow = (() => {
  const gl = document.createElement('canvas').getContext('webgl2'), info = gl?.getExtension('WEBGL_debug_renderer_info');
  return !gl || /swiftshader|software|basic render|llvmpipe/i.test(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '');
})();
async function loadHands() {
  const files = await FilesetResolver.forVisionTasks(new URL('vendor/wasm', import.meta.url).href);
  const make = delegate => HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: new URL('vendor/hand_landmarker.task', import.meta.url).href, delegate }, runningMode: 'VIDEO', numHands: 2,
    minHandDetectionConfidence: 0.4, minHandPresenceConfidence: 0.4, minTrackingConfidence: 0.4 });
  return make('GPU').catch(() => make('CPU'));
}
function stopCamera() { watching = false; run++; video.srcObject?.getTracks().forEach(t => t.stop()); video.srcObject = null; video.classList.remove('on'); silence(); }
function cameraFailed(text) { stopCamera(); camera = false; say(`${text} You can still play with the mouse, or reload to try again.`, true); }
async function startCamera() {
  const id = ++run; camera = true;
  say('Waiting for the camera…');
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } } });
    video.srcObject = stream;
    stream.getVideoTracks()[0].addEventListener('ended', () => { if (id === run) cameraFailed('The camera disconnected.'); });
    await video.play(); video.classList.add('on');
  } catch (e) {
    cameraFailed({ NotAllowedError: 'Camera access is blocked. Allow it from the icon in the address bar.', NotFoundError: 'No camera found.', NotReadableError: 'Another app may be using the camera.' }[e.name] ?? `Camera error: ${e.message}`); return;
  }
  say('Loading hand tracking. The first time can take a moment…');
  try { hands ??= await loadHands(); } catch (e) { console.error(e); cameraFailed('Hand tracking failed to load.'); return; }
  if (id !== run) return;
  watching = true;
  const frame = () => {
    if (id !== run) return;
    const t = lastFrame = performance.now();
    try {
      const seen = hands.detectForVideo(video, t), palm = (lm, a) => (lm[5][a] + lm[9][a] + lm[13][a] + lm[17][a]) / 4;
      onHands(seen.landmarks.map((lm, i) => ({ lm, world: seen.worldLandmarks[i], ...toScreen({ x: palm(lm, 'x'), y: palm(lm, 'y') }) })), t, video.videoWidth / video.videoHeight);
    } catch (e) { console.error(e); cameraFailed('Hand tracking stopped working.'); return; }
    if (slow) say('This will lag: turn on graphics acceleration in your browser\'s System settings, then relaunch it', true);
    else say(duo.notes.live ? '' : duo.shape.live ? 'Raise your right hand to play notes' : 'Show your hands to the camera');
    video.requestVideoFrameCallback(frame);
  };
  video.requestVideoFrameCallback(frame);
}

/* ---------- controls ---------- */
function begin() {
  if (!synth) {
    synth = new Synth(); const now = () => synth.ctx.currentTime;
    beat = new Beat(now, (...hit) => synth.hit(...hit)); looper = new Looper(now, () => synth.part(), beat); looper.snap = Number($('snap').value);
    live = synth.part(e => looper.heard(e)); setInterval(() => { looper.tick(); if (looper.state !== 'paused') beat.tick(); }, 25);
  }
  synth.ctx.resume(); $('top').hidden = false;
  $('intro').hidden = true; $('bar').hidden = false; setSound(0); setVolume(volume); recall();
  $('drums').oninput(); $('key').onchange(); looper.snap = Number($('snap').value);
}
$('camera').onclick = () => { begin(); startCamera(); };
$('mouse').onclick = () => { begin(); say('Hold the mouse button to play. Scroll to change volume.'); };
SOUNDS.forEach((s, i) => { const b = document.createElement('button'); b.textContent = s.name; b.title = `Press ${i + 1}`; b.onclick = () => setSound(i); $('sounds').append(b); });
KEYS.forEach((k, i) => $('key').add(new Option(k, i)));
Object.keys(SCALES).forEach(s => $('scale').add(new Option(s)));
$('key').onchange = $('scale').onchange = $('octave').onchange = () => { live.off(); notes = ladder(Number($('key').value), $('scale').value, Number($('octave').value)); lane = -1; };
// The moves list. Icons show index to little finger, then the thumb: tall is up, short is folded.
const icon = (up, pinch) => `<svg viewBox="0 0 34 32" aria-hidden="true">${[...up].map((f, i) => { const h = f === '1' ? 17 : 5; return `<rect x="${9 + i * 6}" y="${19 - h}" width="4" height="${h}"/>`; }).join('')}<rect x="9" y="20" width="22" height="11"/><path d="${pinch ? 'M8 24 2 13 6 11 9 17z' : up === '0000' ? 'M8 22h-3v6h3z' : 'M8 28 1 19 4 16 8 21z'}"/></svg>`;
const list = rows => `<ul>${rows.map(([up, text, key = '', pinch]) => `<li>${icon(up, pinch)}<span>${text}</span><kbd>${key}</kbd></li>`).join('')}</ul>`;
$('moves').innerHTML = `<h2>Left hand</h2>${list([['1111', 'Raise or lower: volume'], ['0111', 'Pinch: next sound. Slide to scroll', '1 to 8', true], ['0000', 'Hold a fist: record or finish', 'R'], ['1100', 'Hold two fingers: undo', 'U'], ['1110', 'Hold three fingers: pause or resume', 'P'], ['1001', 'Hold rock horns: next beat', 'B']])}<h2>Right hand</h2>${list([['0111', 'Pinch: play', '', true], ['1111', 'Raise or lower: change note'], ['1111', 'Move left or right: dark to bright'], ['1100', 'Hold two fingers: octave up', '↑'], ['1110', 'Hold three fingers: octave down', '↓']])}`;
// The strip under the controls: just the hand signs, always in view.
const strip = (hand, rows) => `<div role="group" aria-label="${hand} hand signs"><b>${hand}</b>${rows.map(([up, text, pinch]) => `<span>${icon(up, pinch)}${text}</span>`).join('')}</div>`;
$('signs').innerHTML = strip('Left', [['0111', 'Next sound', true], ['0000', 'Record'], ['1100', 'Undo'], ['1110', 'Pause'], ['1001', 'Next beat']]) + strip('Right', [['0111', 'Play', true], ['1100', 'Octave up'], ['1110', 'Octave down']]);
$('volume').oninput = () => setVolume(Number($('volume').value));
Object.keys(STYLES).forEach(s => $('beat').add(new Option(s)));
$('beat').onchange = () => beat.start($('beat').value, looper.length ? looper : null);
$('snap').onchange = () => { looper.snap = Number($('snap').value); };
$('tempo').oninput = () => { // the loop changes speed with the beat
  if (looper.take || !beat.on) return;
  looper.tick(); beat.tick();
  const pivot = synth.ctx.currentTime + AHEAD, bpm = Number($('tempo').value), ratio = beat.bpm / bpm;
  beat.stretch(bpm, pivot); if (looper.length) looper.stretch(ratio, pivot);
};
$('record').onclick = () => looper.record(); $('pause').onclick = () => looper.pause(); $('undo').onclick = ACTIONS.undo.run; $('clear').onclick = ACTIONS.clear.run; $('save').onclick = saveFile;
$('drums').oninput = () => synth.setDrums(Number($('drums').value));
addEventListener('keydown', e => {
  if (!synth || e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.target.tagName === 'SELECT') return;
  const key = e.key.toLowerCase();
  if (SOUNDS[key - 1]) setSound(key - 1); else if (key === 'r') looper.record();
  else if (e.target.type !== 'range') ({ u: ACTIONS.undo, p: ACTIONS.pause, b: ACTIONS.beat, arrowup: ACTIONS.up, arrowdown: ACTIONS.down })[key]?.run();
});
const point = (e, down) => { if (!synth) return; if (down) looper.lag = 0.02; pointer = { x: e.clientX / W, y: e.clientY / H, down }; perform(); };
stage.onpointerdown = e => { if (e.button === 0) { stage.setPointerCapture(e.pointerId); point(e, true); } };
stage.onpointermove = e => point(e, pointer?.down ?? false);
stage.onpointerup = stage.onpointercancel = e => point(e, false);
stage.onpointerleave = () => { if (!pointer?.down) { pointer = null; if (synth) perform(); } };
stage.onwheel = e => { if (synth) setVolume(Math.min(1, Math.max(0, volume - Math.sign(e.deltaY) * 0.05))); };
document.addEventListener('visibilitychange', () => { if (document.hidden) silence(); });
globalThis.airsynth = { onHands, duo, get synth() { return synth; }, get live() { return live; }, get looper() { return looper; }, get beat() { return beat; }, get volume() { return volume; } }; // lets tests feed in hands
requestAnimationFrame(render);
