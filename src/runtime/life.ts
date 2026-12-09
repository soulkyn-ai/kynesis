// Kynesis: idle life. The engine's idle (idle.ts) breathes, blinks, wanders and plays a move now and then. This adds the
// small things a standing person does between lines, on top of it: the weight going from one leg to the other, a head
// tilt that stays a while, a deeper breath, a brow or a lid that moves by itself. Each is an event with a random gap, a
// random side and a random size, so nothing loops; all of it comes from one seeded generator, so a seed gives the same
// life again (tests, recordings). It never touches the gaze: the eyes belong to the pointer and to the idle.
//
// A style says how much of each: calm, lively, shy, stern. While the character talks or plays an action the events
// fade out and none starts; with `reduced` (the visitor asked for less motion) nothing is added at all.
import type { Params } from './params'

export type LifeStyleName = 'calm' | 'lively' | 'shy' | 'stern'

export interface LifeStyle {
  /** how often things happen (1: the gaps below as written; 2: twice as often) */
  rate: number
  /** the weight shift's lean (bodyZ, degrees) and how much the head tilts with it */
  shift: number
  /** the head tilts that stay a while (angleZ, degrees) */
  tilt: number
  /** how much deeper the deep breath is (added to the breath, 0..1) */
  breath: number
  /** the brows' own moves (share of their travel) and the lids' soft squint (share of the opening) */
  brow: number
  lid: number
  /** where the head rests: a bow (angleY, degrees, negative = down) and a turn aside (angleX, degrees), held as a posture */
  bow: number
  aside: number
  /** what the engine's own idle should do under it: its wander and its idle moves (IdleStyle.wander, .moves) */
  wander: number
  moves: number
}

export const LIFE_STYLES: Record<LifeStyleName, LifeStyle> = {
  calm: { rate: 0.8, shift: 1.6, tilt: 2.0, breath: 0.35, brow: 0.10, lid: 0.06, bow: 0, aside: 0, wander: 0.8, moves: 0.8 },
  lively: { rate: 1.6, shift: 2.6, tilt: 3.5, breath: 0.3, brow: 0.18, lid: 0.05, bow: 1, aside: 0, wander: 1.25, moves: 1.2 },
  shy: { rate: 1.0, shift: 1.2, tilt: 3.0, breath: 0.25, brow: 0.12, lid: 0.10, bow: -4, aside: 3, wander: 0.7, moves: 0.6 },
  stern: { rate: 0.5, shift: 0.8, tilt: 0.8, breath: 0.45, brow: 0.07, lid: 0.03, bow: 1.5, aside: 0, wander: 0.45, moves: 0.35 },
}

/** a small seeded generator (mulberry32): the same seed gives the same numbers */
export function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
/** up over `a`, held `h`, down over `d`, s seconds after the start */
const bell = (s: number, a: number, h: number, d: number) => (s <= 0 || s >= a + h + d ? 0 : s < a ? smooth(0, a, s) : 1 - smooth(a + h, a + h + d, s))

type Kind = 'tilt' | 'breath' | 'brow' | 'lid'
/** [shortest gap, longest gap] seconds at rate 1, and [rise, shortest hold, longest hold, fall] */
const WHEN: Record<Kind | 'shift', [number, number]> = { shift: [6, 14], tilt: [9, 20], breath: [16, 34], brow: [4, 9], lid: [6, 13] }
const SHAPE: Record<Kind, [number, number, number, number]> = { tilt: [0.9, 1.6, 3.6, 1.2], breath: [1.3, 0.3, 0.6, 1.9], brow: [0.25, 0.3, 0.9, 0.45], lid: [0.35, 0.6, 1.8, 0.6] }

interface Event { kind: Kind; t: number; hold: number; side: number; size: number; which: number }

export class Life {
  style: LifeStyle
  /** the visitor asked for less motion: nothing is added */
  reduced = false
  /** seconds lived (events are timed on it; it stands still while quiet) */
  time = 0
  /** every event started so far, for tests and for a page that wants to show them: [kind, at second] */
  readonly log: [string, number][] = []
  private rnd: () => number
  private next: Record<Kind | 'shift', number>
  private events: Event[] = []
  /** the weight: where it leans (−1..1 times style.shift) and where it is now, on a slow follow */
  private lean = { want: 0, x: 0, v: 0 }
  /** how much of it shows: 1 at rest, eased to 0 while quiet */
  private w = 1
  private out: Partial<Params> = {}

  constructor(style: LifeStyle | LifeStyleName = 'calm', seed: number = (Math.random() * 2 ** 32) >>> 0) {
    this.style = typeof style === 'string' ? LIFE_STYLES[style] : style
    this.rnd = seeded(seed)
    const first = (k: Kind | 'shift') => this.gap(k) * (0.3 + 0.7 * this.rnd())
    this.next = { shift: first('shift'), tilt: first('tilt'), breath: first('breath'), brow: first('brow'), lid: first('lid') }
  }

  private gap(k: Kind | 'shift') {
    const [a, b] = WHEN[k]
    return (a + (b - a) * this.rnd()) / Math.max(0.05, this.style.rate)
  }

  /** one frame. `quiet`: the character talks or plays an action. Returns what to add to the pose (the same object each
   *  time; empty when nothing shows) */
  update(dt: number, quiet = false): Partial<Params> {
    const o = this.out, S = this.style
    for (const k of Object.keys(o) as (keyof Params)[]) delete o[k]
    if (this.reduced || !(dt > 0)) return o
    dt = Math.min(dt, 0.1)
    this.w += ((quiet ? 0 : 1) - this.w) * Math.min(1, dt / 0.3)
    if (!quiet) {
      this.time += dt
      if (this.time >= this.next.shift) {
        // the weight goes to the other leg, or settles in the middle now and then
        const r = this.rnd()
        this.lean.want = r < 0.2 ? 0 : (this.lean.want > 0 ? -1 : this.lean.want < 0 ? 1 : this.rnd() < 0.5 ? -1 : 1) * (0.55 + 0.45 * this.rnd())
        this.next.shift = this.time + this.gap('shift')
        this.log.push(['shift', this.time])
      }
      for (const k of ['tilt', 'breath', 'brow', 'lid'] as Kind[]) {
        if (this.time < this.next[k]) continue
        const [, h0, h1] = SHAPE[k]
        this.events.push({ kind: k, t: 0, hold: h0 + (h1 - h0) * this.rnd(), side: this.rnd() < 0.5 ? -1 : 1, size: 0.6 + 0.4 * this.rnd(), which: this.rnd() })
        this.next[k] = this.time + this.gap(k)
        this.log.push([k, this.time])
      }
    }
    // the weight follows on a slow, well damped spring (about 1.6 s to settle): a posture, not a move
    const L = this.lean, K = 6, C = 4.4
    L.v += (-K * (L.x - L.want) - C * L.v) * dt
    L.x += L.v * dt
    const keep = 0.5 + 0.5 * this.w   // a posture stays while talking, half as far
    let bodyZ = L.x * S.shift * keep, bodyX = L.x * S.shift * 0.35 * keep, angleZ = -L.x * S.shift * 0.5 * keep
    let angleY = S.bow * keep, angleX = S.aside * keep, breath = 0, browL = 0, browR = 0, lid = 0
    for (const e of this.events) {
      e.t += dt
      const [a, , , d] = SHAPE[e.kind], v = bell(e.t, a, e.hold, d) * e.size * this.w
      if (e.kind === 'tilt') { angleZ += e.side * S.tilt * v; angleX += e.side * S.tilt * 0.3 * v }
      else if (e.kind === 'breath') { breath += S.breath * v; angleY += 1.2 * v }
      else if (e.kind === 'brow') { if (e.which < 0.3) browL += e.side * S.brow * v; else if (e.which < 0.6) browR += e.side * S.brow * v; else { browL += e.side * S.brow * v; browR += e.side * S.brow * v } }
      else lid -= S.lid * v
    }
    this.events = this.events.filter((e) => e.t < SHAPE[e.kind][0] + e.hold + SHAPE[e.kind][3])
    const put = (k: keyof Params, v: number) => { if (Math.abs(v) > 1e-5) o[k] = v }
    put('bodyZ', bodyZ); put('bodyX', bodyX); put('angleZ', angleZ); put('angleY', angleY); put('angleX', angleX)
    put('breath', breath); put('browLY', browL); put('browRY', browR); put('eyeLOpen', lid); put('eyeROpen', lid)
    return o
  }
}
