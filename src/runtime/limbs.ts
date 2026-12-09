// Limbs: arms and wings that are their own layers and move on their own, on top of whatever the body does.
//
// A Kynesis addition to the package (docs/LIMBS.md). A package lists them in `rig["x-limbs"]`; each names one layer of
// group `body` and the points it turns about. A reader that does not know the field draws those layers as plain body
// layers, at rest, so the picture is the same. Here they are posed:
//
//   arm   two rigid pieces and two joints: the whole arm turns about the shoulder, the forearm about the elbow. The
//         joints are soft (a band of the mesh shares the turn), so a sleeve bends instead of tearing.
//   wing  one piece that turns about its root and curls toward its tip, the tip lagging behind the root.
//
// Angles are radians. For an arm, `raise` > 0 lifts it outward and up, and `bend` > 0 folds the forearm further the
// same way (hand toward the head), which is the way an elbow goes when the arm is out to the side. For a wing,
// `raise` > 0 lifts the tip. The side (-1: the limb is on the image's left, +1: right) turns those into screen turns.
//
// Gestures (wave, raise, shrug) are not made by turning the picture of a hanging arm: turned that far, a flat arm
// shows its hand from the wrong side and its shoulder comes apart. A package that has them lists POSES in
// `rig["x-poses"]`: layers on which the body is drawn again with its arms in the gesture. A pose is played by
// swapping pictures: the hanging arms start to lift and fade out while the pose layer fades in, the pose holds (its
// drawings alternating when it has several), and it goes back the same way. Without poses the same actions turn the
// arms, by no more than FALLBACK_TURN: a hint of the gesture, not the gesture.
//
// Nothing here touches WebGL: pose maths and springs only, so it is tested without a browser.
import { smooth } from './params'

export type Pt = [number, number]
export interface LimbDef {
  /** unique among the limbs */
  id: string
  kind: 'arm' | 'wing'
  /** the id of the layer it moves (group `body`) */
  layer: string
  /** arm: the three joints at rest, canvas px */
  shoulder?: Pt; elbow?: Pt; wrist?: Pt
  /** wing: where it is attached, and its far end at rest, canvas px */
  root?: Pt; tip?: Pt
}

/** a limb as the engine uses it */
export interface Limb {
  id: string; kind: 'arm' | 'wing'; layer: string
  /** -1: on the image's left, +1: on its right */
  side: -1 | 1
  /** the pivot (shoulder or root), the second joint (elbow; a wing's is its tip), and the end (wrist or tip) */
  a: Pt; b: Pt; c: Pt
  /** the limb's length: shoulder to wrist along the joints, or root to tip */
  len: number
  /** unit vectors of the upper piece and of the whole limb, and the soft joints' half widths (px) */
  ux: number; uy: number; wx: number; wy: number; ra: number; rb: number
}

/** one gesture drawn as pictures: `rig["x-poses"][i]` */
export interface PoseDef {
  /** the action it plays for: wave, raise or shrug */
  id: string
  /** its drawings, shown in turn: each is one layer id, or several drawn together (a part under the head, a part over it) */
  frames: (string | string[])[]
  /** with several drawings: full cycles a second (default 3) */
  hz?: number
  /** seconds the pose is held (default 1.2) */
  hold?: number
  /** the layers that are not drawn while the pose shows: the body it replaces, and the arms */
  hides?: string[]
  /** the arm limbs that start to lift while the pose comes in (default: every arm among `hides`) */
  arms?: string[]
}
/** a pose as the engine uses it */
export interface Pose { id: string; frames: string[][]; hz: number; hold: number; hides: string[]; arms: string[] }
/** what a pose shows at one moment */
export interface PoseFrame {
  /** which drawing leads (the one most shown), -1 when the pose is over */
  frame: number
  /** how much of each drawing shows, 0..1 (times `show`): one drawing dissolves into the next instead of cutting */
  w: number[]
  /** the drawing's opacity, 0..1 */
  show: number
  /** the opacity of the hidden arms, 1..0, and whether the other hidden layers are still drawn */
  arms: number; rest: boolean
  /** how far the arms have started to lift, 0..1 (of LEAD_TURN) */
  lift: number
  done: boolean
}

export const LIMB_LIMIT = 8
export const POSE_LIMIT = 8
/** seconds a pose takes to come in, and to go out */
export const POSE_LEAD = 0.26   // 0.12 read as a pop (Flo, 2026-12-09: "a bit too fast")
/** the share of each drawing's turn spent dissolving into the next one */
export const POSE_BLEND = 0.62
/** the most a hanging arm turns while its pose comes in, and the most an action turns it when there is no pose (rad) */
export const LEAD_TURN = 0.31
export const FALLBACK_TURN = 0.61
export const ARM_ACTIONS = ['wave', 'raise', 'shrug'] as const
export const WING_ACTIONS = ['flap'] as const
export type LimbAction = (typeof ARM_ACTIONS)[number] | (typeof WING_ACTIONS)[number] | 'flare'

const pt = (v: unknown): v is Pt => Array.isArray(v) && v.length >= 2 && Number.isFinite(v[0]) && Number.isFinite(v[1])
const ID = /^[A-Za-z][A-Za-z0-9_]{0,63}$/

/** Reads `rig["x-limbs"]`: the limbs that are valid, and why each of the others was left out. A limb is left out, never
 *  the whole model: its layer is then drawn as a plain body layer. `layers`: the model's layers (id, group); `cx`: the
 *  body's middle (the head's centre), to tell which side a limb is on */
export function readLimbs(raw: unknown, layers: { id: string; group: string }[], cx: number): { limbs: Limb[]; skipped: string[] } {
  const limbs: Limb[] = [], skipped: string[] = []
  if (raw == null) return { limbs, skipped }
  if (!Array.isArray(raw)) return { limbs, skipped: ['x-limbs is not a list'] }
  const seen = new Set<string>(), used = new Set<string>()
  raw.slice(0, LIMB_LIMIT).forEach((d: LimbDef | null, i) => {
    const say = (why: string) => { skipped.push(`x-limbs[${i}]${d && typeof d.id === 'string' ? ` (${d.id})` : ''}: ${why}`) }
    if (!d || typeof d !== 'object') return say('not an object')
    if (typeof d.id !== 'string' || !ID.test(d.id) || seen.has(d.id)) return say('id missing, not a valid id, or used twice')
    if (d.kind !== 'arm' && d.kind !== 'wing') return say(`kind "${String(d.kind)}" is not one this player knows`)
    const L = layers.find((l) => l.id === d.layer)
    if (!L) return say(`layer "${String(d.layer)}" is not in the model`)
    if (L.group !== 'body') return say(`layer "${d.layer}" is not in group body`)
    if (used.has(L.id)) return say(`layer "${d.layer}" already belongs to a limb`)
    let a: Pt, b: Pt, c: Pt
    if (d.kind === 'arm') {
      if (!pt(d.shoulder) || !pt(d.elbow) || !pt(d.wrist)) return say('an arm needs shoulder, elbow and wrist, each [x, y]')
      a = [d.shoulder[0], d.shoulder[1]]; b = [d.elbow[0], d.elbow[1]]; c = [d.wrist[0], d.wrist[1]]
    } else {
      if (!pt(d.root) || !pt(d.tip)) return say('a wing needs root and tip, each [x, y]')
      a = [d.root[0], d.root[1]]; c = [d.tip[0], d.tip[1]]; b = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2]
    }
    const up = Math.hypot(b[0] - a[0], b[1] - a[1]), lo = Math.hypot(c[0] - b[0], c[1] - b[1]), len = up + lo
    if (!(up >= 8) || !(lo >= 8)) return say('its joints are less than 8 px apart')
    const whole = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1
    seen.add(d.id); used.add(L.id)
    limbs.push({
      id: d.id, kind: d.kind, layer: L.id, side: (d.kind === 'wing' ? c[0] : a[0]) < cx ? -1 : 1, a, b, c, len,
      ux: (b[0] - a[0]) / up, uy: (b[1] - a[1]) / up, wx: (c[0] - a[0]) / whole, wy: (c[1] - a[1]) / whole,
      ra: 0.16 * up, rb: 0.2 * Math.min(up, lo),
    })
  })
  if (raw.length > LIMB_LIMIT) skipped.push(`x-limbs: only the first ${LIMB_LIMIT} are played`)
  return { limbs, skipped }
}

/** Reads `rig["x-poses"]`: the poses that are valid, and why each of the others was left out (its action then falls
 *  back to turning the arms). Every layer a pose names must be in the model and in group `body` */
export function readPoses(raw: unknown, layers: { id: string; group: string }[]): { poses: Pose[]; skipped: string[] } {
  const poses: Pose[] = [], skipped: string[] = []
  if (raw == null) return { poses, skipped }
  if (!Array.isArray(raw)) return { poses, skipped: ['x-poses is not a list'] }
  const body = new Set(layers.filter((l) => l.group === 'body').map((l) => l.id))
  const seen = new Set<string>()
  raw.slice(0, POSE_LIMIT).forEach((d: PoseDef | null, i) => {
    const say = (why: string) => { skipped.push(`x-poses[${i}]${d && typeof d.id === 'string' ? ` (${d.id})` : ''}: ${why}`) }
    if (!d || typeof d !== 'object') return say('not an object')
    if (typeof d.id !== 'string' || !(ARM_ACTIONS as readonly string[]).includes(d.id)) return say('id is not an action a pose can play (wave, raise, shrug)')
    if (seen.has(d.id)) return say('a pose for this action is already listed')
    if (!Array.isArray(d.frames) || !d.frames.length || d.frames.length > 8) return say('frames must list 1 to 8 drawings')
    const frames: string[][] = []
    for (const f of d.frames) {
      const ids = typeof f === 'string' ? [f] : f
      if (!Array.isArray(ids) || !ids.length || ids.length > 4 || !ids.every((x) => typeof x === 'string')) return say('a frame is a layer id or a short list of them')
      const off = ids.find((x) => !body.has(x))
      if (off !== undefined) return say(`layer "${off}" is not a body layer of the model`)
      frames.push([...ids])
    }
    const shown = new Set(frames.flat())
    const list = (v: unknown, what: string): string[] | null => {
      if (v == null) return []
      if (!Array.isArray(v) || v.length > 16 || !v.every((x) => typeof x === 'string')) { say(`${what} is not a list of layer ids`); return null }
      return v as string[]
    }
    const hides = list(d.hides, 'hides'); if (!hides) return
    const arms = list(d.arms, 'arms'); if (!arms) return
    const off = hides.find((x) => !body.has(x) || shown.has(x))
    if (off !== undefined) return say(`hides: "${off}" is not a body layer, or is one of the pose's own drawings`)
    const hz = d.hz == null ? 1.6 : d.hz, hold = d.hold == null ? 1.6 : d.hold
    if (!(hz > 0 && hz <= 12)) return say('hz must be above 0 and at most 12')
    if (!(hold >= 0.1 && hold <= 10)) return say('hold must be between 0.1 and 10 seconds')
    seen.add(d.id)
    poses.push({ id: d.id, frames, hz, hold, hides: [...hides], arms: d.arms == null ? [...hides] : arms })
  })
  if (raw.length > POSE_LIMIT) skipped.push(`x-poses: only the first ${POSE_LIMIT} are played`)
  return { poses, skipped }
}

/** how long a pose plays, in and out included */
export const poseLength = (p: Pose) => p.hold + 2 * POSE_LEAD

/** What pose `p` shows `t` seconds after it started. While it comes in, its drawing fades in OVER the body, which stays
 *  drawn until the drawing is whole (two half-faded bodies would let the background through); the arms, which the
 *  drawing does not cover, fade out as it comes. Going out is the same, backwards. The pose starts and ends on its
 *  first drawing, the one nearest the arms' rest */
export function poseAt(p: Pose, t: number, out: PoseFrame): PoseFrame {
  const end = poseLength(p)
  const n = p.frames.length
  if (!out.w || out.w.length !== n) out.w = new Array(n).fill(0)
  out.w.fill(0)
  if (!(t >= 0) || t >= end) { out.frame = -1; out.show = 0; out.arms = 1; out.rest = true; out.lift = 0; out.done = t >= end; return out }
  const k = t < POSE_LEAD ? t / POSE_LEAD : t > end - POSE_LEAD ? (end - t) / POSE_LEAD : 1
  const e = k * k * (3 - 2 * k)
  out.show = e; out.arms = 1 - e; out.rest = k < 1; out.lift = e; out.done = false
  const h = t - POSE_LEAD
  out.frame = 0
  if (!(n > 1 && k >= 1 && h < p.hold - 0.5 / (p.hz * n))) { out.w[0] = 1; return out }
  // Each drawing has a turn of 1 / (hz * n) seconds. It holds, then dissolves into the next in two steps so that one
  // whole drawing is always there (two half-shown bodies would let the room through): the next comes in over it,
  // then it goes out from under. A hard cut between two drawings read as jerky.
  const turn = h * p.hz * n, i = Math.floor(turn) % n, j = (i + 1) % n, u = turn - Math.floor(turn)
  const b = u <= 1 - POSE_BLEND ? 0 : (u - (1 - POSE_BLEND)) / POSE_BLEND
  const ease = (x: number) => x * x * (3 - 2 * x)
  out.w[i] = b <= 0.5 ? 1 : 1 - ease((b - 0.5) * 2)
  out.w[j] = b <= 0.5 ? ease(b * 2) : 1
  out.frame = b > 0.5 ? j : i
  return out
}

/** Where the rest point (x, y) of an arm's layer goes when the arm is turned `a` about the shoulder and the forearm
 *  `b` more about the elbow (screen radians: positive turns the hanging arm toward -x). Into `out`, as an offset from
 *  the rest point. A point above the shoulder (the cap of the sleeve) keeps its place, the band around each joint
 *  shares the turn, so the two ends of the mesh stay attached */
export function armOffset(L: Limb, a: number, b: number, x: number, y: number, out: Pt) {
  // how far past the elbow, along the arm
  const we = b !== 0 ? smooth(-L.rb, L.rb, (x - L.b[0]) * L.wx + (y - L.b[1]) * L.wy) : 0
  let px = x, py = y
  if (we > 0) {
    const t = b * we, c = Math.cos(t), s = Math.sin(t), dx = x - L.b[0], dy = y - L.b[1]
    px = L.b[0] + dx * c - dy * s; py = L.b[1] + dx * s + dy * c
  }
  // ... and past the shoulder, along the upper arm (measured on the rest point: the weight must not change with the pose)
  const ws = a !== 0 ? smooth(-0.35 * L.ra, L.ra, (x - L.a[0]) * L.ux + (y - L.a[1]) * L.uy) : 0
  if (ws > 0) {
    const t = a * ws, c = Math.cos(t), s = Math.sin(t), dx = px - L.a[0], dy = py - L.a[1]
    px = L.a[0] + dx * c - dy * s; py = L.a[1] + dx * s + dy * c
  }
  out[0] = px - x; out[1] = py - y
}

/** ... and of a wing's layer: turned `a` about its root, curling `b` more toward the tip (the far half does most of it) */
export function wingOffset(L: Limb, a: number, b: number, x: number, y: number, out: Pt) {
  const dx = x - L.a[0], dy = y - L.a[1]
  const t = Math.min(1.25, Math.hypot(dx, dy) / L.len)
  const ang = a * smooth(0.02, 0.3, t) + b * t * t
  if (ang === 0) { out[0] = 0; out[1] = 0; return }
  const c = Math.cos(ang), s = Math.sin(ang)
  out[0] = dx * c - dy * s - dx; out[1] = dx * s + dy * c - dy
}

const DUR: Record<LimbAction, number> = { wave: 2.7, raise: 1.9, shrug: 1.25, flap: 1.8, flare: 0.75 }
const env = (t: number, d: number, i = 0.32, o = 0.45) => smooth(0, i, t) * (1 - smooth(d - o, d, t))

/** what an action asks of one limb at t seconds: raise and bend (rad, outward / up positive), and a lift (share of the
 *  limb's length, up). `lead`: this arm is the one that waves */
export function actionPose(id: LimbAction, t: number, kind: 'arm' | 'wing', lead: boolean, out: { raise: number; bend: number; lift: number }) {
  const d = DUR[id], e = env(t, d)
  let raise = 0, bend = 0, lift = 0
  if (kind === 'arm') {
    if (id === 'wave' && lead) {
      // out to the side, the forearm up, then the forearm swings from the elbow
      raise = 1.2 * e
      bend = (1.42 + (t > 0.4 ? 0.36 * Math.sin(2 * Math.PI * 2.3 * (t - 0.4)) * (1 - smooth(d - 0.7, d - 0.35, t)) : 0)) * e
    } else if (id === 'wave') { raise = 0.06 * e }  // the other arm gives a little
    else if (id === 'raise') { raise = 2.45 * e; bend = 0.3 * e }
    else if (id === 'shrug') { const s = env(t, d, 0.2, 0.5); raise = 0.06 * s; bend = 0.36 * s; lift = 0.07 * s }
    else if (id === 'flare') { const s = env(t, d, 0.16, 0.4); raise = 0.1 * s; bend = 0.06 * s }
  } else {
    if (id === 'flap') raise = (0.1 + 0.3 * Math.sin(2 * Math.PI * 1.9 * t)) * e
    else if (id === 'flare') raise = 0.22 * env(t, d, 0.16, 0.4)
    else if (id === 'raise') raise = 0.12 * e
    else if (id === 'shrug') raise = 0.05 * e
  }
  out.raise = raise; out.bend = bend; out.lift = lift
}

const noPose = (): PoseFrame => ({ frame: -1, w: [], show: 0, arms: 1, rest: true, lift: 0, done: false })

interface Run { raise: number; vr: number; bend: number; vb: number; lift: number; px: number; py: number; ppx: number; ppy: number; seen: boolean; twitchAt: number }

/** The limbs of one character: their springs, the actions playing, and where each of their layers' points goes */
export class LimbRig {
  readonly limbs: Limb[]
  private run: Run[]
  private playing: { id: LimbAction; t: number; strength: number; out: number }[] = []
  private want = { raise: 0, bend: 0, lift: 0 }
  private byLayer = new Map<string, number>()
  /** the gestures drawn as pictures, the one showing, and what it shows now */
  readonly poses: Pose[]
  private posing: { p: Pose; t: number } | null = null
  private frame: PoseFrame = noPose()
  private poseLayers = new Set<string>()
  /** 0..2: how far the limbs move by themselves (idle, the body's pull); actions are not scaled */
  gain = 1

  constructor(limbs: Limb[], poses: Pose[] = []) {
    this.limbs = limbs
    this.poses = poses
    for (const p of poses) for (const f of p.frames) for (const id of f) this.poseLayers.add(id)
    this.run = limbs.map((_, i) => ({ raise: 0, vr: 0, bend: 0, vb: 0, lift: 0, px: 0, py: 0, ppx: 0, ppy: 0, seen: false, twitchAt: 3 + 2.3 * i }))
    limbs.forEach((l, i) => this.byLayer.set(l.layer, i))
  }

  get hasArms() { return this.limbs.some((l) => l.kind === 'arm') }
  get hasWings() { return this.limbs.some((l) => l.kind === 'wing') }
  /** the actions these limbs can play */
  get actions(): string[] {
    return [...ARM_ACTIONS.filter((a) => this.hasArms || this.poses.some((p) => p.id === a)), ...(this.hasWings ? WING_ACTIONS : [])]
  }
  indexOf(layer: string) { return this.byLayer.get(layer) ?? -1 }
  get busy() { return this.playing.length > 0 || this.posing !== null }
  /** whether the layer is one of a pose's drawings */
  isPoseLayer(layer: string) { return this.poseLayers.has(layer) }
  /** the pose showing now (its action's id), or null */
  get pose(): string | null { return this.posing ? this.posing.p.id : null }

  /** The opacity a pose gives the layer this frame: a pose's drawing (0 unless it is the one showing), a layer the
   *  showing pose hides (an arm fades, the rest is dropped once the drawing covers it), or 1 */
  layerAlpha(layer: string): number {
    const q = this.posing, f = this.frame
    if (this.poseLayers.has(layer)) {
      if (!q || f.frame < 0) return 0
      let a = 0
      for (let i = 0; i < q.p.frames.length; i++) if (q.p.frames[i].includes(layer)) a = Math.max(a, f.w[i] || 0)
      return a * f.show
    }
    if (!q || f.frame < 0 || !q.p.hides.includes(layer)) return 1
    const i = this.byLayer.get(layer)
    return i !== undefined && this.limbs[i].kind === 'arm' ? f.arms : f.rest ? 1 : 0
  }

  /** Starts an action; false when these limbs cannot play it. Pressed again, the running one fades out under the new */
  act(id: LimbAction, strength = 1): boolean {
    if (id !== 'flare' && !this.actions.includes(id)) return false
    const pose = this.poses.find((p) => p.id === id)
    if (pose) {
      // a pose showing: the same one starts its hold again, another one takes its place from where this one is
      const q = this.posing
      if (q && q.p === pose) q.t = Math.min(q.t, POSE_LEAD)
      else this.posing = { p: pose, t: q ? Math.min(POSE_LEAD, Math.max(0, this.frame.show) * POSE_LEAD) : 0 }
      poseAt(this.posing!.p, this.posing!.t, this.frame)
      if (!this.hasWings) return true        // wings still answer the action below; the arms are the picture's
    }
    for (const p of this.playing) if (p.id === id && p.out < 0) p.out = 0
    this.playing.push({ id, t: 0, strength: Number.isFinite(strength) ? Math.max(0, Math.min(1.5, strength)) : 1, out: -1 })
    return true
  }

  reset() {
    this.playing = []
    this.posing = null; this.frame = noPose()
    for (const r of this.run) { r.raise = r.vr = r.bend = r.vb = r.lift = 0; r.seen = false }
  }

  /** One frame. `time`: the character's clock; `breath`: 0..1; `at(i)`: where the body puts limb i's pivot right now
   *  (model px, into the pair it is given), from which the pivot's own acceleration throws the limb */
  step(dt: number, time: number, breath: number, at: (limb: Limb, out: Pt) => void) {
    if (!(dt > 0)) return
    const h = Math.min(dt, 1 / 30)
    for (const p of this.playing) { p.t += dt; if (p.out >= 0) p.out += dt }
    if (this.posing) {
      this.posing.t += dt
      if (poseAt(this.posing.p, this.posing.t, this.frame).done) { this.posing = null; this.frame = noPose() }
    }
    const posed = this.posing
    // the arm that waves: the one on the image's right when there is one
    const lead = this.limbs.findIndex((l) => l.kind === 'arm' && l.side > 0)
    const leadI = lead >= 0 ? lead : this.limbs.findIndex((l) => l.kind === 'arm')
    const o: Pt = [0, 0], q = this.want
    this.limbs.forEach((L, i) => {
      const r = this.run[i]
      let tr = 0, tb = 0, tl = 0
      for (const p of this.playing) {
        actionPose(p.id, Math.min(p.t, DUR[p.id]), L.kind, i === leadI, q)
        const f = p.strength * (p.out < 0 ? 1 : 1 - smooth(0, 0.2, p.out))
        // an arm whose gesture is a picture takes nothing from the action: the picture is the gesture
        if (L.kind === 'arm' && this.poses.some((x) => x.id === p.id)) continue
        tr += q.raise * f; tb += q.bend * f; tl += q.lift * f
      }
      if (L.kind === 'arm') {
        // without a pose an action only hints at the gesture: a flat arm turned further shows its hand from the wrong side
        tr = Math.min(tr, FALLBACK_TURN); tb = Math.min(tb, FALLBACK_TURN)
        // with one, the arm starts to lift while it fades out under the picture coming in
        if (posed && posed.p.arms.includes(L.layer)) tr = LEAD_TURN * this.frame.lift
      }
      // idle: arms breathe a little, wings settle slowly and now and then twitch
      const g = this.gain
      if (L.kind === 'arm') tr += g * (0.012 * Math.sin(time * 0.9 + i * 1.7) + 0.014 * (breath - 0.5))
      else {
        tr += g * (0.022 * Math.sin(time * 0.55 + i * 2.1) + 0.012 * (breath - 0.5))
        if (time > r.twitchAt) { r.vr += g * 0.9; r.twitchAt = time + 4.5 + 5 * (0.5 + 0.5 * Math.sin(time * 12.9898 + i * 78.233)) }
      }
      // the pivot's own acceleration: a limb hanging from a body that moves lags behind it, and floats when it falls
      at(L, o)
      let ax = 0, ay = 0
      if (r.seen) { ax = (o[0] - 2 * r.px + r.ppx) / (h * h); ay = (o[1] - 2 * r.py + r.ppy) / (h * h) }
      r.ppx = r.seen ? r.px : o[0]; r.ppy = r.seen ? r.py : o[1]; r.px = o[0]; r.py = o[1]; r.seen = true
      const lim = 60 * L.len  // one frame's glitch (a load, a tab coming back) must not throw the limb
      ax = Math.max(-lim, Math.min(lim, ax)); ay = Math.max(-lim, Math.min(lim, ay))
      // sideways: the limb swings against the move; down (the body falling away under it): it lifts
      // (wings only: an arm is a flat picture, it keeps to its breathing, the hop's small float and a pose's lead-in)
      const drive = L.kind === 'arm' ? 0 : g * 0.3 * (L.side * ax * -1 + 0.6 * ay) / L.len
      // springs: the raise underdamped (it overshoots and settles), the bend following with its own lag
      const f = L.kind === 'arm' ? 2.6 : 1.9, k = (2 * Math.PI * f) ** 2, c = 2 * (L.kind === 'arm' ? 0.62 : 0.5) * Math.sqrt(k)
      r.vr += (k * (tr - r.raise) - c * r.vr + drive) * h; r.raise += r.vr * h
      const tb2 = L.kind === 'arm' ? tb : tb - 0.085 * r.vr   // a wing's tip trails its root
      const kb = (2 * Math.PI * (L.kind === 'arm' ? 3.1 : 2.4)) ** 2, cb = 2 * 0.6 * Math.sqrt(kb)
      r.vb += (kb * (tb2 - r.bend) - cb * r.vb) * h; r.bend += r.vb * h
      r.lift += (tl - r.lift) * Math.min(1, h * 14)
      // an arm cannot go through the body, nor a wing fold over itself
      r.raise = Math.max(L.kind === 'arm' ? -0.12 : -0.5, Math.min(L.kind === 'arm' ? FALLBACK_TURN + 0.1 : 0.75, r.raise))
      r.bend = Math.max(L.kind === 'arm' ? -0.1 : -0.6, Math.min(L.kind === 'arm' ? FALLBACK_TURN + 0.1 : 0.6, r.bend))
    })
    this.playing = this.playing.filter((p) => p.t < DUR[p.id] && p.out < 0.2)
  }

  /** the pose of limb i (rad, outward positive; lift: share of its length) */
  poseOf(i: number) { const r = this.run[i]; return { raise: r.raise, bend: r.bend, lift: r.lift } }

  /** where the rest point (x, y) of limb i's layer goes, as an offset, into `out` */
  offset(i: number, x: number, y: number, out: Pt) {
    const L = this.limbs[i], r = this.run[i]
    // outward is toward -x for a limb on the left (a positive screen turn of a hanging arm), toward +x on the right
    const s = -L.side
    if (L.kind === 'arm') {
      armOffset(L, s * r.raise, s * r.bend, x, y, out)
      if (r.lift !== 0) out[1] -= r.lift * L.len * smooth(-0.35 * L.ra, L.ra, (x - L.a[0]) * L.ux + (y - L.a[1]) * L.uy)
    } else {
      // the same turn lifts a wing's tip, whether it lies beside its root or below it
      wingOffset(L, s * r.raise, s * r.bend, x, y, out)
    }
  }
}
