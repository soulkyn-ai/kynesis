// Kynesis: an expression's strength. A package's expressions are whole redrawn faces. Shown at half opacity over the
// neutral face they do not read as half an expression: both mouths and both pairs of eyes show at once. So strength
// is not opacity. Below MOOD_FULL the face stays the neutral drawing and only the pose says the mood (the brows, the
// lids, the head: a hint); from MOOD_FULL up the redrawn face shows whole. Either way it eases in and out.
import type { Params } from './runtime/params'

/** from this strength up the redrawn face shows; below it, only the hint */
export const MOOD_FULL = 0.5

/** what a strength asks for: `face` 0 or 1 (the redrawn face), `hint` 0..1 (how far the pose goes). The hint grows to
 *  the switch and stays, at 40 %, under the redrawn face, which already carries the mood */
export function moodPlan(strength: number): { face: 0 | 1; hint: number } {
  const s = Number.isFinite(strength) ? Math.max(0, Math.min(1, strength)) : 1
  return s >= MOOD_FULL ? { face: 1, hint: 0.4 } : { face: 0, hint: s / MOOD_FULL }
}

/** the pose that hints at each common mood, at full hint: brows (−1..1), lids (added to the opening), the head (degrees)
 *  and, for shy, the eyes aside. A mood not listed has no hint: below MOOD_FULL it shows nothing */
export const MOOD_HINTS: Record<string, Partial<Params>> = {
  smile: { browLY: 0.22, browRY: 0.22, eyeLOpen: -0.14, eyeROpen: -0.14, angleZ: 1.5 },
  happy: { browLY: 0.3, browRY: 0.3, eyeLOpen: -0.16, eyeROpen: -0.16, angleY: 1.5 },
  angry: { browLY: -0.65, browRY: -0.65, eyeLOpen: -0.12, eyeROpen: -0.12, angleY: -2.5 },
  sad: { browLY: -0.3, browRY: -0.3, eyeLOpen: -0.2, eyeROpen: -0.2, angleY: -4.5, angleZ: -1.5 },
  surprised: { browLY: 0.75, browRY: 0.75, angleY: 2.5 },
  shy: { browLY: -0.12, browRY: -0.12, eyeLOpen: -0.1, eyeROpen: -0.1, angleY: -5, angleX: 5, eyeBallX: 0.35, eyeBallY: -0.3 },
}

/** the hint as it shows: it follows its target over about 0.2 s, and one mood's hint fades as the next one's comes */
export class MoodHint {
  private shown: Record<string, number> = {}
  private want: { id: string; w: number } | null = null
  private out: Partial<Params> = {}
  set(id: string | null, hint: number) { this.want = id && MOOD_HINTS[id] && hint > 0 ? { id, w: Math.min(1, hint) } : null }
  update(dt: number): Partial<Params> {
    const o = this.out, S = this.shown
    for (const k of Object.keys(o) as (keyof Params)[]) delete o[k]
    if (this.want && !(this.want.id in S)) S[this.want.id] = 0
    const k = dt > 0 ? Math.min(1, dt / 0.2) : 0
    for (const id of Object.keys(S)) {
      S[id] += ((this.want?.id === id ? this.want.w : 0) - S[id]) * k
      if (S[id] < 0.003 && this.want?.id !== id) { delete S[id]; continue }
      for (const [p, v] of Object.entries(MOOD_HINTS[id]) as [keyof Params, number][]) o[p] = (o[p] ?? 0) + v * S[id]
    }
    return o
  }
}
