// Turns hand landmarks into two players: `notes` (right) and `shape` (left). No camera or DOM here.
// Pinch and fist maths come from No Hands Chess.
export class OneEuro { // smooth when slow, responsive when fast
  constructor(minCutoff = 3, beta = 20) { Object.assign(this, { minCutoff, beta }); this.reset(); }
  reset() { this.x = null; this.dx = 0; this.t = 0; }
  filter(x, t) {
    if (this.x === null) { this.x = x; this.t = t; return x; }
    const dt = Math.max((t - this.t) / 1000, 1e-3); this.t = t;
    const a = c => 1 / (1 + 1 / (2 * Math.PI * c * dt));
    this.dx += a(8) * /* notice a moving hand quickly */ ((x - this.x) / dt - this.dx);
    this.x += a(this.minCutoff + this.beta * Math.abs(this.dx)) * (x - this.x);
    return this.x;
  }
}
const dist = (a, b, k = 1) => Math.hypot((a.x - b.x) * k, a.y - b.y, a.z === undefined ? 0 : a.z - b.z);
const flat = lm => lm.map(p => ({ x: p.x, y: p.y }));
const gap = (p, k) => dist(p[4], p[8], k) / Math.max(dist(p[0], p[9], k), 1.2 * dist(p[5], p[17], k), 1e-6);
export function pinchRatio(lm, aspect, world) {
  const seen = gap(flat(lm), aspect);
  return world ? (seen + gap(world, 1)) / 2 : seen;
}
// How straight each finger is, index to little: well over 1 when up, under 1 when folded in.
export function fingers(lm, aspect, world) {
  const reach = (p, k) => [[8, 6], [12, 10], [16, 14], [20, 18]].map(([tip, joint]) => dist(p[0], p[tip], k) / Math.max(dist(p[0], p[joint], k), 1e-6));
  const seen = reach(flat(lm), aspect);
  return world ? reach(world, 1).map((v, i) => (v + seen[i]) / 2) : seen;
}
const SIGNS = { 1100: 'two', 1110: 'three', 1001: 'horns' };
// Half-folded fingers match nothing, so a relaxed hand isn't mistaken for a sign.
export const signOf = (lm, aspect, world) => SIGNS[fingers(lm, aspect, world).map(v => (v > 1.12 ? 1 : v < 0.95 ? 0 : '?')).join('')] ?? null;
export function isFist(lm, aspect, world) {
  const c = fingers(lm, aspect, world);
  return c[0] < 0.87 && (c[0] + c[1] + c[2] + c[3]) / 4 < 0.87;
}
const CLOSE = 0.3, OPEN = 0.42, LOST_MS = 250;
export const FIST_MS = 600, SIGN_MS = 650;

export class Hand {
  constructor(pinchMs = 0) { this.pinchMs = pinchMs; this.fx = new OneEuro(); this.fy = new OneEuro(); this.reset(); }
  reset() { this.fx.reset(); this.fy.reset(); Object.assign(this, { live: false, x: 0.5, y: 0.5, raw: null, pinched: false, armed: false, count: 0, since: 0, ratio: 1, lm: null, seen: 0, fistAt: null, fistMiss: 0, fistUsed: false, sign: null, signAt: 0, signMiss: 0, signUsed: false }); }
  // h = { lm, world, x, y } with x, y the palm on screen (0..1). Returns true when a pinch starts.
  update(h, t, aspect) {
    if (!h) { this.lm = null; if (this.live && t - this.seen > LOST_MS) this.reset(); return false; }
    this.live = true; this.seen = t; this.raw = { x: h.x, y: h.y }; this.lm = h.lm;
    this.x = this.fx.filter(h.x, t); this.y = this.fy.filter(h.y, t);
    this.ratio = pinchRatio(h.lm, aspect, h.world);
    const fist = !this.pinched && isFist(h.lm, aspect, h.world);
    if (fist) this.armed = false; else if (this.ratio > OPEN) this.armed = true; // must open before the first pinch
    if (fist && this.ratio < 0.65) { // a thumbs up is not a fist
      this.fistAt ??= t; this.fistMiss = 0; } else if (++this.fistMiss > 2) { this.fistAt = null; this.fistUsed = false; }
    const sign = this.pinched || fist || this.ratio < OPEN ? null : signOf(h.lm, aspect, h.world);
    if (sign === this.sign) this.signMiss = 0;
    else if (this.sign === null || ++this.signMiss > 2) { this.sign = sign; this.signAt = t; this.signMiss = 0; this.signUsed = false; }
    const flip = this.pinched ? this.ratio > OPEN : this.armed && this.ratio < CLOSE;
    if (flip) { if (!this.count++) this.since = t; } else this.count = 0;
    if (this.count < 2 || (!this.pinched && t - this.since < this.pinchMs)) return false; // two frames, so one bad frame can't play or cut a note
    this.pinched = !this.pinched; this.count = 0;
    return this.pinched;
  }
  get fistHeld() { return this.fistAt === null || this.fistUsed ? 0 : Math.min(1, (this.seen - this.fistAt) / FIST_MS); } // 0..1
  get signHeld() { return this.sign === null || this.signUsed ? 0 : Math.min(1, (this.seen - this.signAt) / SIGN_MS); }
  takeSign() { if (this.signHeld < 1) return null; this.signUsed = true; return this.sign; } // once per sign
  takeFist() { return this.fistHeld === 1 && (this.fistUsed = true); } // true once per fist
}

export class Duo {
  // A closing fist passes through a pinch, so the left hand must hold its pinch a moment. Notes stay instant.
  constructor() { this.notes = new Hand(); this.shape = new Hand(100); }
  reset() { this.notes.reset(); this.shape.reset(); }
  // Each hand keeps its role once it has one, even if hands cross. New hands get a role from their side of the screen.
  update(found, t, aspect) {
    const { notes, shape } = this;
    // The detector sometimes reports one hand twice.
    const hands = found.filter((h, i) => !found.slice(0, i).some(o => Math.hypot(o.x - h.x, o.y - h.y) < 0.05)).slice(0, 2);
    const cost = (hand, h) => Math.hypot(hand.raw.x - h.x, hand.raw.y - h.y);
    let n = null, s = null;
    if (hands.length === 2) {
      const [a, b] = hands;
      let first; // is `a` the notes hand?
      if (notes.live && shape.live) first = cost(notes, a) + cost(shape, b) <= cost(notes, b) + cost(shape, a);
      else if (notes.pinched) first = cost(notes, a) <= cost(notes, b);
      else if (shape.pinched) first = cost(shape, b) <= cost(shape, a);
      else first = a.x >= b.x;
      [n, s] = first ? [a, b] : [b, a];
      // Second hand arrived on the other side: swap roles cleanly instead of sliding across the screen.
      if (notes.live !== shape.live) {
        if (notes.live && cost(notes, n) > cost(notes, s)) notes.reset();
        if (shape.live && cost(shape, s) > cost(shape, n)) shape.reset();
      }
    } else if (hands.length) {
      const [h] = hands;
      const right = notes.live && shape.live ? cost(notes, h) <= cost(shape, h) : notes.live || (!shape.live && h.x >= 0.5);
      if (right) n = h; else s = h;
    }
    return { play: notes.update(n, t, aspect), change: shape.update(s, t, aspect), loop: shape.takeFist(), left: shape.takeSign(), right: notes.takeSign() };
  }
}
