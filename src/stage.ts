// The stage: one persona alive on a page in a few lines. It puts together what a page would otherwise wire by hand:
// the character (Player), its voice with lip sync (createSpeech), the room behind it (createRoom), the persona file's
// recorded lines with their beats, moods that end by themselves, a jump with real height, and touch zones.
//
//   const stage = createStage({ canvas, roomCanvas, base: '/data/' })
//   await stage.load('personas/sharp.json')
//   stage.say('hello')                              // a clip of the persona, or any line it has a recording for
//   stage.speak(urlFromYourServer, { text })        // audio made at run time
//   canvas.onclick = (e) => stage.touch(e.clientX, e.clientY)
//
// Everything a persona names (its package, room and audio table) is a URL relative to `base`.
import { Player, type ModelInfo } from './index'
import { createSpeech, type Speech } from './voice'
import { createRoom, type Room, type RoomLight } from './room'
import { beatTime, pickLine, zoneAt, type AudioTable, type Beat, type Persona, type ZoneAnchors, type ZoneName } from './persona'
import type { ActionId, Fit } from './base'

export type { AudioTable, Beat, Clip, Persona, Zone, ZoneAnchors, ZoneName } from './persona'
export { beatTime, zoneAt } from './persona'

export interface StageOptions {
  /** where the character is drawn */
  canvas: HTMLCanvasElement
  /** a second canvas, under the first and of the same size, for the room. Without it the stage has no room */
  roomCanvas?: HTMLCanvasElement
  /** what the persona's relative URLs resolve against (default: the page's URL) */
  base?: string
  /** 0..1; 0 keeps the mouth and the beats going with no sound */
  volume?: number
  /** tint the character with the room's light and lay its shadow on the room's floor (default true; needs roomCanvas) */
  lit?: boolean
  /** the character's eyes follow the pointer: 'page', 'canvas' or false (default 'page') */
  followPointer?: 'page' | 'canvas' | false
}

/** the actions act() takes: the player's own, and `jump` (a hop with real height) */
export const STAGE_ACTIONS = ['nod', 'shake', 'tilt', 'shy', 'hop', 'jump'] as const
export type StageAction = (typeof STAGE_ACTIONS)[number]

export interface TouchResult { zone: ZoneName; line: string | null }

export interface Stage {
  readonly player: Player
  readonly speech: Speech
  /** null when the stage has no room canvas or the browser gave it no WebGL2 context */
  readonly room: Room | null
  /** the persona on stage and its package, null before the first load */
  readonly persona: Persona | null
  readonly model: ModelInfo | null
  /** the expressions mood() takes, and the actions act() takes */
  readonly expressions: string[]
  readonly actions: readonly string[]
  /** true while the persona on stage has a room showing */
  readonly hasRoom: boolean
  volume: number
  /** the shot: frame (head and chest), knee, whole */
  fit: Fit

  /** puts a persona on stage: a persona object, or the URL of its JSON file (relative to `base`). The one before stays
   *  until the new one has arrived. Rejects when the package cannot be loaded; a missing room or audio table is not an error */
  load(persona: Persona | string): Promise<ModelInfo>
  /** fetches a persona's files ahead of time, so that load() is immediate later */
  preload(persona: Persona | string): Promise<void>
  /** says a clip of the persona (by its id) or any line (by its words). With a recording in the audio table it is
   *  spoken with lip sync and its beats; without one, only onLine fires and the beats at 0 happen. Returns whether it was spoken */
  say(what: string, options?: { beats?: Beat[]; hold?: number }): boolean
  /** speaks audio that is not in the table (a URL, bytes, or a fetch Response from a voice server), with beats.
   *  `seconds` is the clip's length when known; without it a URL's length is read from its header before it plays */
  speak(audio: string | Blob | ArrayBuffer | Response, options?: { text?: string; beats?: Beat[]; seconds?: number }): Promise<void>
  /** silence, and the pending beats are dropped */
  stop(): void
  /** shows an expression (null: neutral) for `seconds` (0: until the next one). An expression the package lacks is neutral */
  mood(id: string | null, seconds?: number): void
  act(name: string, power?: number): void
  /** does one beat now */
  beat(b: Beat): void
  /** a click on the character, in client coordinates (a MouseEvent's clientX, clientY): the zone hit reacts (mood,
   *  action, a line). null when the point is in no zone */
  touch(clientX: number, clientY: number): TouchResult | null
  /** which zone a point is in, without reacting */
  zoneAt(clientX: number, clientY: number): ZoneName | null
  /** a jump and one of the persona's jump lines */
  jump(power?: number): void
  /** where the character looks, -1..1 each way (y up); null gives the eyes back to the pointer / the idle */
  lookAt(x: number | null, y?: number): void
  /** the room's light (see RoomLight); the character's tint follows */
  setRoomLight(changes: Partial<RoomLight>): void
  /** the pointer over the stage, in client coordinates: the room's moving light goes there */
  pointer(clientX: number, clientY: number): void

  /** a line starts: its words and how long they take (for a caption) */
  onLine?: (text: string, seconds: number) => void
  /** the voice went quiet */
  onQuiet?: () => void
  onZone?: (zone: ZoneName) => void
  /** the mood showing changed (null: neutral) */
  onMood?: (id: string | null) => void
  /** a persona is on stage */
  onReady?: (persona: Persona, model: ModelInfo) => void
  dispose(): void
}

const json = async <T>(url: string): Promise<T> => {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`Kynesis: cannot load ${url} (HTTP ${r.status})`)
  return r.json() as Promise<T>
}
let filters = 0

export function createStage(options: StageOptions): Stage {
  const canvas = options.canvas
  const base = new URL(options.base ?? '.', document.baseURI).href
  const at = (rel: string) => new URL(rel, base).href
  const player = new Player(canvas, { followPointer: options.followPointer ?? 'page' })
  const speech = createSpeech(player)
  speech.volume = options.volume ?? 1
  let room: Room | null = null
  if (options.roomCanvas) { try { room = createRoom(options.roomCanvas) } catch { room = null } }
  const lit = options.lit !== false && !!room

  let persona: Persona | null = null, model: ModelInfo | null = null, audio: AudioTable = {}, anchors: ZoneAnchors | null = null
  let hasRoom = false, showing = 0, spoken = 0, disposed = false
  let timers: ReturnType<typeof setTimeout>[] = [], moodTimer: ReturnType<typeof setTimeout> | undefined
  let lift = 0, liftRaf = 0
  const lastLine: Record<string, number> = {}
  const known = new Map<string, Promise<{ persona: Persona; audio: AudioTable }>>()

  // ── the light the room gives the character: a colour matrix on its canvas, and its shadow on the room's floor ──
  let matrix: SVGFEColorMatrixElement | null = null, holder: SVGSVGElement | null = null, tint = ''
  if (lit) {
    const NS = 'http://www.w3.org/2000/svg', id = `kynesis-light-${++filters}`
    holder = document.createElementNS(NS, 'svg')
    holder.setAttribute('width', '0'); holder.setAttribute('height', '0'); holder.setAttribute('aria-hidden', 'true')
    holder.style.position = 'absolute'
    const f = document.createElementNS(NS, 'filter')
    f.setAttribute('id', id); f.setAttribute('color-interpolation-filters', 'sRGB')
    matrix = document.createElementNS(NS, 'feColorMatrix')
    matrix.setAttribute('type', 'matrix')
    f.append(matrix); holder.append(f); document.body.append(holder)
    canvas.style.filter = `url(#${id})`
  }
  function relight() {
    if (!matrix || !room) return
    const [r, g, b] = hasRoom ? room.light() : [1, 1, 1]
    // half way between the room's light and plain white: the character belongs to the room without losing its colours
    const k = (v: number) => (0.5 + 0.5 * v).toFixed(3)
    const next = `${k(r)} 0 0 0 0  0 ${k(g)} 0 0 0  0 0 ${k(b)} 0 0  0 0 0 1 0`
    if (next !== tint) { tint = next; matrix.setAttribute('values', next) }
  }
  function shadow() {
    if (!lit || !room) return
    const ground = anchors?.body?.ground_y, w = canvas.clientWidth, h = canvas.clientHeight
    if (!hasRoom || !anchors || !ground || !w || !h) { room.feet(null); return }
    // the model's pixels on the canvas: two points give the scale and the offset (the picture is not rotated as a whole)
    const [x0, y0] = player.canvasToModel(0, 0), [x1, y1] = player.canvasToModel(w, h)
    if (!(x1 - x0) || !(y1 - y0)) { room.feet(null); return }
    const cx = (anchors.head.cx - x0) / (x1 - x0), gy = (ground - y0) / (y1 - y0) + lift   // the shadow stays down while she is up
    const half = ((anchors.chest?.rx ?? anchors.head.rx * 1.6) * 1.25) / (x1 - x0)
    room.feet({ x: cx, y: gy, width: half, strength: 0.5 * Math.max(0.35, 1 - lift * 6) })
  }
  player.onFrame = () => { shadow() }

  const stopBeats = () => { timers.forEach(clearTimeout); timers = [] }
  function stop() { speech.stop(); stopBeats(); spoken++ }

  function mood(id: string | null, seconds = 0) {
    const has = !!id && !!model?.expressions.some((e) => e.id === id)
    player.setExpression(has ? id : null)
    clearTimeout(moodTimer)
    if (has && seconds > 0) moodTimer = setTimeout(() => mood(null), seconds * 1000)
    stage.onMood?.(has ? id : null)
  }
  // a hop (crouch, flight, landing) plus height on the whole figure: the hop alone lifts a standing character very little
  function leap(power = 1) {
    const p = Math.max(0, Math.min(1.5, power))
    player.act('hop', Math.min(1, p))
    cancelAnimationFrame(liftRaf)
    const t0 = performance.now(), up = 0.075 * p
    const step = (now: number) => {
      const t = (now - t0) / 1000
      lift = t < 0.16 || t > 0.56 ? 0 : up * Math.sin(((t - 0.16) / 0.4) * Math.PI)
      player.view.y = lift
      if (t < 0.6) liftRaf = requestAnimationFrame(step); else { lift = 0; player.view.y = 0 }
    }
    liftRaf = requestAnimationFrame(step)
  }
  function act(name: string, power = 1) {
    if (name === 'jump') leap(power)
    else if ((['nod', 'shake', 'tilt', 'shy', 'hop'] as string[]).includes(name)) player.act(name as ActionId, Math.max(0, Math.min(1, power)))
  }
  function beat(b: Beat) {
    if ('mood' in b) mood(b.mood || null, b.hold ?? 0)
    if (b.do) act(b.do, b.power ?? 1)
    if ('look' in b) player.lookAt(b.look ? b.look[0] : null, b.look ? b.look[1] : 0)
  }
  const schedule = (beats: Beat[], text: string, seconds: number) => {
    timers = beats.map((b) => setTimeout(() => beat(b), beatTime(b, text, seconds) * 1000))
  }
  const timed = (b: Beat) => typeof b.pos === 'number' || typeof b.at === 'string'

  function play(clip: string | Blob | ArrayBuffer | Response, text: string, beats: Beat[], seconds: number, hold?: number) {
    speech.unlock()
    stop()
    const mine = spoken
    speech.say(clip, {
      onStart: () => {                              // beats count from the moment the voice is heard
        if (mine !== spoken) return
        if (text) stage.onLine?.(text, hold ?? Math.max(1.6, seconds + 0.8))
        schedule(beats, text, seconds)
      },
      onEnd: () => { if (mine === spoken) stage.onQuiet?.() },
      onFail: () => { if (mine === spoken) stage.onQuiet?.() },
    })
  }

  function say(what: string, o: { beats?: Beat[]; hold?: number } = {}): boolean {
    const clip = persona?.clips?.[what]
    const text = clip ? clip.text : what, beats = o.beats ?? clip?.beats ?? []
    const rec = audio[text]
    if (!rec) {                                     // no recording: the words, and what happens at the start
      stop()
      stage.onLine?.(text, o.hold ?? Math.max(2, text.length / 15))
      for (const b of beats) if (!timed(b) && !(typeof b.at === 'number' && b.at > 0)) beat(b)
      return false
    }
    play(at(rec.file), text, beats, rec.seconds, o.hold)
    return true
  }

  async function speak(clip: string | Blob | ArrayBuffer | Response, o: { text?: string; beats?: Beat[]; seconds?: number } = {}) {
    const beats = o.beats ?? [], text = o.text ?? ''
    let seconds = o.seconds ?? 0
    if (!seconds && typeof clip === 'string' && beats.some(timed)) {
      seconds = await new Promise<number>((ok) => {   // the clip's length, from its header
        const a = new Audio()
        const done = () => ok(Number.isFinite(a.duration) && a.duration > 0 ? a.duration : 0)
        a.addEventListener('loadedmetadata', done, { once: true }); a.addEventListener('error', done, { once: true })
        a.preload = 'metadata'; a.src = new URL(clip, base).href
      })
    }
    if (!seconds) seconds = Math.max(1.5, text.length / 15)
    play(typeof clip === 'string' ? new URL(clip, base).href : clip, text, beats, seconds)
  }

  const point = (clientX: number, clientY: number) => {
    const r = canvas.getBoundingClientRect()
    const m = player.canvasToModel(clientX - r.left, clientY - r.top)
    return { x: m[0], y: m[1] }
  }
  const zone = (clientX: number, clientY: number) => (persona?.zones && anchors ? zoneAt(point(clientX, clientY), anchors, persona.zones) : null)
  function line(kind: string, lines: string[] | undefined): string | null {
    if (!lines?.length) return null
    const i = lastLine[kind] = pickLine(lines, lastLine[kind])
    say(lines[i])
    return lines[i]
  }
  function touch(clientX: number, clientY: number): TouchResult | null {
    const z = zone(clientX, clientY)
    if (!z) return null
    const d = persona!.zones![z]!
    if ('mood' in d) mood(d.mood || null, d.hold ?? 2)
    if (d.do) act(d.do, d.power ?? 0.8)
    stage.onZone?.(z)
    return { zone: z, line: line(z, d.lines) }
  }

  const resolve = (p: Persona | string) => {
    const key = typeof p === 'string' ? at(p) : `#${p.id}`
    let hit = known.get(key)
    if (!hit) {
      hit = (async () => {
        const per = typeof p === 'string' ? await json<Persona>(key) : p
        const table = await json<AudioTable>(at(per.audio ?? `audio/${per.id}/audio.json`)).catch(() => ({} as AudioTable))
        return { persona: per, audio: table }
      })()
      known.set(key, hit)
      hit.catch(() => known.delete(key))
    }
    return hit
  }
  const roomOf = (p: Persona) => (p.room ? at(p.room.endsWith('/') ? p.room : p.room + '/') : p.scene ? at(`rooms/${p.scene}/`) : null)
  const packageOf = (p: Persona) => at(p.package)

  async function preload(p: Persona | string) {
    const { persona: per } = await resolve(p)
    const img = (u: string) => new Promise<void>((ok) => { const i = new Image(); i.onload = i.onerror = () => ok(); i.src = u })
    const jobs: Promise<unknown>[] = []
    const pkg = packageOf(per)
    if (pkg.endsWith('/')) {
      jobs.push(json<{ layers?: { texture?: string; frames?: string[]; mask?: string; talk?: string }[] }>(pkg + 'model.json').then((m) => {
        const files = new Set<string>()
        for (const l of m.layers ?? []) for (const f of [l.texture, l.mask, l.talk, ...(l.frames ?? [])]) if (typeof f === 'string') files.add(f)
        return Promise.all([...files].map((f) => img(pkg + f)))
      }).catch(() => undefined))
    } else jobs.push(fetch(pkg).then((r) => r.blob()).catch(() => undefined))
    const r = roomOf(per)
    if (r) jobs.push(json<{ files: Record<string, string> }>(r + 'scene.json').then((s) => Promise.all(Object.values(s.files).map((f) => img(r + f)))).catch(() => undefined))
    await Promise.all(jobs)
  }

  async function load(p: Persona | string): Promise<ModelInfo> {
    const mine = ++showing
    const { persona: per, audio: table } = await resolve(p)
    const pkg = packageOf(per)
    const info = await player.load(pkg)
    if (mine !== showing || disposed) return info
    stop()
    clearTimeout(moodTimer)
    persona = per; model = info; audio = table
    anchors = player.anchors as ZoneAnchors | null
    player.view.fit = per.fit ?? 'knee'
    player.view.y = 0
    hasRoom = false
    const folder = roomOf(per)
    if (room && folder) hasRoom = await room.load(folder).then((ok) => ok, () => false)
    if (mine !== showing || disposed) return info
    if (room) room.set({ flicker: !!per.flicker, ...(per.theme?.light ? { col: per.theme.light } : {}) })
    relight()
    stage.onMood?.(null)
    stage.onReady?.(per, info)
    return info
  }

  const stage: Stage = {
    player, speech, room,
    get persona() { return persona },
    get model() { return model },
    get expressions() { return model ? model.expressions.map((e) => e.id) : [] },
    actions: STAGE_ACTIONS,
    get hasRoom() { return hasRoom },
    get volume() { return speech.volume },
    set volume(v: number) { speech.volume = v },
    get fit() { return player.view.fit ?? 'frame' },
    set fit(f: Fit) { player.view.fit = f },
    load, preload, say, speak, stop, mood, act, beat, touch,
    zoneAt: zone,
    jump(power = 1) { leap(power); line('jump', persona?.jump) },
    lookAt(x, y = 0) { player.lookAt(x, y) },
    setRoomLight(changes) { room?.set(changes); relight() },
    pointer(clientX, clientY) {
      if (!room) return
      const r = canvas.getBoundingClientRect()
      if (r.width && r.height) room.set({ px: (clientX - r.left) / r.width - 0.5, py: 0.5 - (clientY - r.top) / r.height })
    },
    dispose() {
      if (disposed) return
      disposed = true
      stop(); clearTimeout(moodTimer); cancelAnimationFrame(liftRaf)
      speech.dispose(); player.dispose(); room?.dispose()
      holder?.remove(); canvas.style.filter = ''
    },
  }
  return stage
}
