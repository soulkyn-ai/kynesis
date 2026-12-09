// A persona: one small JSON file that says which character package plays, in which room, with which recorded lines,
// and how it reacts when touched. This file holds its shape and the parts of the stage that are pure arithmetic
// (when a beat falls, which zone a point is in), so they can be tested without a browser. See docs/PERSONA.md.

/** something that happens while a line is spoken */
export interface Beat {
  /** when: seconds from the first sound, a share of the clip (`pos`, below, wins when both are there), or
   *  "word:<word>" / "word:<word>+<seconds>": the moment that word is said, estimated from its place in the text */
  at?: number | string
  /** when, as a share of the clip, 0..1 */
  pos?: number
  /** an expression of the package to show; null or "" for neutral. One the package lacks is shown as neutral */
  mood?: string | null
  /** how long the mood stays, seconds (0 or missing: until the next one) */
  hold?: number
  /** how strongly the mood shows, 0..1 (missing: fully). See Stage.mood */
  strength?: number
  /** an action: nod, shake, tilt, shy, hop, or jump (a hop with real height) */
  do?: string
  /** the action's strength, 0..1 */
  power?: number
  /** where to look, -1..1 each way (y up); null to look ahead again */
  look?: [number, number] | null
}

export interface Clip {
  /** what a page may show on its button */
  label?: string
  /** the words; also the key of the recording in the audio table */
  text: string
  beats?: Beat[]
  /** the clip a page puts forward */
  main?: boolean
}

export interface Zone {
  /** a word for a page's help text */
  hint?: string
  mood?: string | null
  hold?: number
  do?: string
  power?: number
  /** one is said, never the same twice running */
  lines?: string[]
}

export type ZoneName = 'head' | 'body' | 'legs' | 'skirt' | 'wings'

export interface Persona {
  id: string
  name: string
  /** the character: a folder holding model.json and its textures (LivLiv package format 4.x), or one .livliv file */
  package: string
  /** the room's name: the folder `rooms/<scene>/`, unless `room` gives the folder itself */
  scene?: string
  room?: string
  /** the audio table's URL; default `audio/<id>/audio.json` */
  audio?: string
  /** the first shot: frame (head and chest), knee, whole */
  fit?: 'frame' | 'knee' | 'whole'
  /** the room's own lamps flicker (candles) */
  flicker?: boolean
  /** how the character holds itself between lines: calm, lively, shy or stern (default calm). See Stage.idle */
  idle?: 'calm' | 'lively' | 'shy' | 'stern'
  /** colours for a page, as it likes; `light` is the colour of the light that follows the pointer in the room */
  theme?: Record<string, string>
  clips?: Record<string, Clip>
  zones?: Partial<Record<ZoneName, Zone>>
  /** lines for a jump */
  jump?: string[]
  [key: string]: unknown
}

/** the audio table: each line's words -> its recording (a URL relative to the data base) and its length in seconds */
export type AudioTable = Record<string, { file: string; seconds: number }>

/** the part of a package's `anchors` the zones are computed from */
export interface ZoneAnchors {
  head: { cx: number; cy: number; rx: number; ry: number }
  chest?: { cx: number; cy: number; rx: number; ry: number }
  neck_y?: number
  bottom_y?: number
  body?: { hip_r?: number[]; ground_y?: number; hem_y?: number; hem_x?: number[] }
}

/** When a beat falls, in seconds from the first sound of a clip `seconds` long whose words are `text`.
 *  A word that is not in the text falls at 0 (plus its offset); the estimate places a word by its share of the letters */
export function beatTime(beat: Pick<Beat, 'at' | 'pos'>, text: string, seconds: number): number {
  if (typeof beat.pos === 'number' && Number.isFinite(beat.pos)) return Math.max(0, Math.min(1, beat.pos)) * seconds * 0.95
  const at = beat.at
  if (typeof at === 'number') return Number.isFinite(at) ? Math.max(0, at) : 0
  if (typeof at !== 'string') return 0
  const m = /^word:([^+]+)(?:\+(\d+(?:\.\d+)?))?$/.exec(at)
  if (!m) return 0
  const i = text.toLowerCase().indexOf(m[1].trim().toLowerCase())
  const base = i < 0 || !text.length ? 0 : (i / text.length) * seconds * 0.95
  return base + Number(m[2] || 0)
}

/** Which zone a point of the character is in (the point in the model's own pixels, as Player.canvasToModel gives it),
 *  among the zones the persona defines; null outside all of them. The shapes are rough ones built from the package's
 *  anchors: an ellipse for the head, a column from the neck to the hips for the body and from there to the ground for
 *  the legs, the skirt between the waist and the hem, and a wide band beside the body for wings. A point on the legs
 *  of a persona without a `legs` zone counts as `body`. */
export function zoneAt(p: { x: number; y: number }, A: ZoneAnchors, zones: Partial<Record<ZoneName, unknown>>): ZoneName | null {
  const h = A.head
  if (((p.x - h.cx) / (h.rx * 1.25)) ** 2 + ((p.y - h.cy) / (h.ry * 1.2)) ** 2 <= 1) return zones.head ? 'head' : null
  const c = A.chest ?? { cx: h.cx, cy: h.cy + h.ry * 2.5, rx: h.rx * 1.6, ry: h.ry * 0.7 }
  const b = A.body ?? {}
  const neck = A.neck_y ?? h.cy + h.ry
  const hipY = b.hip_r ? b.hip_r[1] : c.cy + c.ry * 4, ground = b.ground_y ?? A.bottom_y ?? hipY + h.ry * 7
  const half = c.rx * 1.15, dx = Math.abs(p.x - c.cx)
  if (zones.skirt && b.hem_y && b.hem_x && p.y > c.cy + c.ry * 1.6 && p.y < b.hem_y && p.x > b.hem_x[0] && p.x < b.hem_x[1]) return 'skirt'
  if (p.y > neck && p.y < hipY && dx < half) return zones.body ? 'body' : null
  if (p.y >= hipY && p.y < ground && dx < half) return zones.legs ? 'legs' : zones.body ? 'body' : null
  if (zones.wings && p.y > h.cy - h.ry * 1.4 && p.y < (b.hem_y ?? hipY) + h.ry * 2.2 && Math.abs(p.x - h.cx) < h.rx * 6.4) return 'wings'
  return null
}

/** one of `lines`, not the one at `last` when there is a choice; `random` 0..1 */
export function pickLine(lines: string[], last: number | undefined, random = Math.random()): number {
  let i = Math.min(lines.length - 1, Math.floor(random * lines.length))
  if (lines.length > 1 && i === last) i = (i + 1) % lines.length
  return i
}
