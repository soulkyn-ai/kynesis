// Lip shapes laid on a clip. The words' shapes (visemes.ts) are spread over the stretches of the clip where the voice is
// actually heard, read from its loudness envelope (speech.ts, 100 frames a second): the mouth is closed in every real
// silence whatever the text says, and the words are shared out between the voiced stretches so that each stretch gets
// about as much text as its length asks for, a stretch preferably ending where the text has punctuation.
//  - a whole clip: one best split of the words over the stretches (dynamic programming), at the clip's own speed
//  - a clip still arriving (a stream, its length unknown): stretch by stretch as they close, at an average speed; the
//    stretch still going gets the next words at that speed
//  - timings from a speech server: their shapes at their times, nothing estimated
// Loudness still scales the shape (a quiet syllable opens less), and voiced frames the text does not cover (a laugh
// after the last word) fall back to the loudness and the spectral vowel, as without text.
import { ENGLISH, shapeParams, textToVisemes, timedShapes, type MouthShape, type TimedShape, type Timings, type VisemeLanguage, type VisemeWord } from '../visemes'

/** frames a second (the envelope's) */
export const LIP_FPS = 100
/** envelope level under which a frame is silent */
export const SILENT = 0.04
/** a silence of at least this many frames separates two voiced stretches; shorter ones (a stop consonant) do not */
export const GAP = 12
/** seconds of voiced sound per unit of target weight, for a clip whose length is not known yet: 0.075-0.097 over nine
 *  recorded lines of three voices, median 0.084 */
export const PACE = 0.084
/** cost of a stretch ending where the text has no punctuation, and of a voiced stretch given no word (per second) */
const MID_WORD = 0.25, EMPTY = 2.5

/** a voiced stretch, frames [start, end); `open`: it reaches the end of what has arrived and may go on */
export interface Run { start: number; end: number; open?: boolean }

/** the voiced stretches of an envelope: frames at or over SILENT, silences shorter than GAP bridged */
export function voicedRuns(env: ArrayLike<number>, n = env.length, complete = true): Run[] {
  const runs: Run[] = []
  let cur: Run | null = null
  for (let i = 0; i < n; i++) {
    if (env[i] < SILENT) continue
    if (cur && i - cur.end < GAP) cur.end = i + 1
    else { cur = { start: i, end: i + 1 }; runs.push(cur) }
  }
  if (!complete && cur && n - cur.end < GAP) cur.open = true
  return runs
}

export interface LipTrack {
  /** per frame: mouthOpen and vowel for the renderer */
  open: Float32Array
  vowel: Float32Array
  /** per entry of `words`: when it starts, seconds from the clip's start (NaN: a pause, or not placed yet) */
  starts: Float32Array
  /** per frame: the shape the text gives there (-1: none) */
  shape: Int8Array
}

const SHAPES: MouthShape[] = ['closed', 'half', 'open', 'round', 'wide']

/** what is known of a clip's words: a text (estimated shapes), timings (exact ones), or both */
export class LipPlan {
  text = ''
  words: VisemeWord[] = []
  private timed: TimedShape[] | null = null
  private timedStarts: number[] | null = null
  private lang: VisemeLanguage

  constructor(o: { text?: string; timings?: Timings | null; lang?: VisemeLanguage } = {}) {
    this.lang = o.lang ?? ENGLISH
    const t = o.timings ? timedShapes(o.timings, this.lang) : null
    if (t) this.timed = t.shapes
    if (o.text) this.setText(o.text)
    else if (t?.text && t.words) { this.text = t.text; this.words = t.words; this.timedStarts = t.starts ?? null }
  }

  /** nothing to go on: the mouth follows the loudness alone */
  get empty() { return !this.timed && !this.words.some((w) => !w.pause) }

  /** more words (a reply still being written) */
  append(more: string) { if (more) { this.timedStarts = null; this.setText(this.text + more) } }

  private setText(text: string) { this.text = text; this.words = textToVisemes(text, this.lang) }

  /** the track for an envelope of `n` frames (all of it, or what has arrived when `complete` is false); `vowel` is the
   *  spectral vowel (used where the text says nothing) */
  track(env: Float32Array, vowel: Float32Array, complete: boolean): LipTrack {
    const n = env.length, shape = new Int8Array(n).fill(-1)
    const runs = voicedRuns(env, n, complete)
    const mark = (s: MouthShape, a: number, b: number) => {
      const k = SHAPES.indexOf(s)
      for (let i = Math.max(0, Math.round(a)); i < Math.min(n, Math.round(b)); i++) shape[i] = k
    }
    let starts = new Float32Array(this.words.length).fill(NaN)
    if (this.timed) for (const t of this.timed) mark(t.shape, t.start * LIP_FPS, t.end * LIP_FPS)
    if (this.timedStarts) starts = Float32Array.from(this.words, (_, i) => this.timedStarts![i] ?? NaN)
    else if (this.words.length) {
      const placed = complete ? fitWhole(this.words, runs) : fitGrowing(this.words, runs)
      for (const p of placed) {
        starts[p.word] = p.start / LIP_FPS
        if (!this.timed) for (const t of p.targets) mark(t.shape, t.start, t.end)
      }
    }
    // frames in no voiced stretch are silences: closed
    const voiced = new Uint8Array(n)
    for (const r of runs) voiced.fill(1, r.start, Math.min(n, r.end))
    const open = new Float32Array(n), vow = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      if (!voiced[i]) continue
      const e = env[i]
      if (shape[i] < 0) { open[i] = e; vow[i] = vowel[i] ?? 0; continue }
      const p = shapeParams(SHAPES[shape[i]])
      open[i] = p.mouthOpen * loud(e); vow[i] = p.vowel
    }
    return { open, vowel: vow, starts, shape }
  }
}

/** how far a shape opens at loudness e: from nothing at silence to a little past its own size on the loudest frames */
const loud = (e: number) => (e < SILENT ? (e / SILENT) * 0.45 : Math.min(1.15, 0.45 + 0.75 * e))

type Placed = { word: number; start: number; targets: { shape: MouthShape; start: number; end: number }[] }

/** the said words (no pauses), their weights, and whether punctuation comes before each */
function said(words: VisemeWord[]) {
  const idx: number[] = [], w: number[] = [], punct: boolean[] = []
  let pending = false
  words.forEach((x, i) => {
    if (x.pause) { pending = true; return }
    const weight = x.targets.reduce((s, t) => s + t.weight, 0)
    if (!weight) return
    idx.push(i); w.push(weight); punct.push(pending); pending = false
  })
  const cum = [0]
  for (const x of w) cum.push(cum[cum.length - 1] + x)
  return { idx, w, punct, cum }
}

/** words [a, b) laid over frames [from, to) by weight */
function lay(words: VisemeWord[], S: ReturnType<typeof said>, a: number, b: number, from: number, to: number, out: Placed[]) {
  const total = S.cum[b] - S.cum[a]
  if (!total) return
  const per = (to - from) / total
  let t = from
  for (let j = a; j < b; j++) {
    const p: Placed = { word: S.idx[j], start: t, targets: [] }
    for (const x of words[S.idx[j]].targets) { p.targets.push({ shape: x.shape, start: t, end: t + x.weight * per }); t += x.weight * per }
    out.push(p)
  }
}

/** a whole clip: the split of the words over the voiced stretches that best fits their lengths */
function fitWhole(words: VisemeWord[], runs: Run[]): Placed[] {
  const S = said(words), N = S.w.length, K = runs.length, out: Placed[] = []
  if (!N || !K) return out
  const d = runs.map((r) => (r.end - r.start) / LIP_FPS), V = d.reduce((a, b) => a + b, 0), rate = V / S.cum[N]
  const cost = (k: number, w: number) => {
    if (!w) return d[k] * EMPTY + 0.05
    const r = (w * rate) / d[k], l = Math.log(r)
    return l * l * (d[k] + w * rate)
  }
  const cut = (j: number) => (j === 0 || j === N || S.punct[j] ? 0 : MID_WORD)
  // f[k][j]: best cost of the first k stretches saying the first j words
  const W = N + 1, f = new Float64Array((K + 1) * W).fill(Infinity), from = new Int32Array((K + 1) * W).fill(-1)
  f[0] = 0
  for (let k = 0; k < K; k++) {
    // a stretch says at most a few times what its length asks for (keeps long texts fast)
    const most = Math.ceil((3 * d[k]) / (rate * (S.cum[N] / N))) + 3
    for (let j = 0; j <= N; j++) {
      const base = f[k * W + j]
      if (base === Infinity) continue
      for (let j2 = j; j2 <= Math.min(N, j + most); j2++) {
        const c = base + cost(k, S.cum[j2] - S.cum[j]) + (k + 1 < K ? cut(j2) : 0)
        if (c < f[(k + 1) * W + j2]) { f[(k + 1) * W + j2] = c; from[(k + 1) * W + j2] = j }
      }
    }
  }
  if (f[K * W + N] === Infinity) { lay(words, S, 0, N, runs[0].start, runs[K - 1].end, out); return out }
  const bounds: number[] = new Array(K + 1)
  bounds[K] = N
  for (let k = K; k > 0; k--) bounds[k - 1] = from[k * W + bounds[k]]
  for (let k = 0; k < K; k++) lay(words, S, bounds[k], bounds[k + 1], runs[k].start, runs[k].end, out)
  return out
}

/** a clip still arriving: each closed stretch takes about as much text as its length at PACE, ending at punctuation
 *  when some is near; the stretch still going says the next words at PACE */
function fitGrowing(words: VisemeWord[], runs: Run[]): Placed[] {
  const S = said(words), N = S.w.length, out: Placed[] = []
  let j = 0
  for (const r of runs) {
    if (j >= N) break
    const dur = (r.end - r.start) / LIP_FPS
    if (r.open) {
      let t = r.start, j2 = j
      while (j2 < N && t < r.end) t += (S.w[j2++] * PACE) * LIP_FPS
      lay(words, S, j, j2, r.start, r.start + ((S.cum[j2] - S.cum[j]) * PACE) * LIP_FPS, out)
      break
    }
    const want = S.cum[j] + dur / PACE, scale = Math.max(1, dur / PACE)
    let best = j, bestCost = Infinity
    for (let j2 = j; j2 <= N; j2++) {
      const c = Math.abs(S.cum[j2] - want) / scale + (j2 === N || S.punct[j2] ? 0 : 0.3)
      if (c < bestCost) { bestCost = c; best = j2 }
      if (S.cum[j2] > want + 2 * scale) break
    }
    lay(words, S, j, best, r.start, r.end, out)
    j = best
  }
  return out
}
