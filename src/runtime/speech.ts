// Modified for Kynesis, 2026: lip shapes from the words (lips.ts), voices that arrive in pieces (openPcm / openElement,
// driven by stream.ts), the PCM reader shared by both, the envelope of a long clip worked out over its last seconds.
// The character's own voice in chat. Sentences arrive one by one as URLs; they download in parallel and play back to
// back with no gap (Web Audio, each piece scheduled at the end of the one before). A sentence still being made comes
// as a WAV stream (16-bit PCM) and starts playing with its first piece, while the rest is still being made; one made
// before is an MP3 (or an older WAV), decoded whole. The mouth follows a loudness envelope worked out from the sound as
// it comes in, read at the moment the sound leaves the speakers.
//  - speech band only (150-1500 Hz): vowels open the mouth, hiss (s, sh, f) hardly does
//  - normalized per clip: a loud or quiet voice opens the mouth the same amount
//  - local contrast: the mouth closes a little between syllables instead of hanging open through a phrase
//  - leads the sound by 30 ms, as lips do
//  - with it, the vowel (vowel.ts): which mouth shape the sound makes, o / u round or i / e wide
// A sentence may come with hooks (a stage running several characters): told when it starts being heard and when it has been
// heard to the end, by the same clock as the mouth. Chat passes none and plays exactly as before.

import { VowelCue, vowelTrack } from './vowel'
import { LipPlan } from './lips'
import type { Timings, VisemeWord } from '../visemes'

const FPS = 100 // envelope frames per second
const LEAD = 3  // frames (30 ms) the mouth leads the sound
const SETTLE = 10 + LEAD + 2 // last frames of what has arrived that the next piece may still change (local contrast)
const RATE = 24000 // the voices' sample rate: the context runs at it (not on WebKit), so the pieces of a sentence join sample-exact
const WINDOW = 600 // frames: a long clip's envelope is worked out again over its last 6 s only, not from its start each piece

type Piece = { at: number; from: number; n: number; src: AudioBufferSourceNode; over?: boolean } // context time, samples
type Clip = {
  pieces: Piece[]; rate: number; x: Grow; env: Float32Array; vowel: Float32Array; envDone: number; vowelDone: number; complete?: boolean; hooks?: ClipHooks; started?: boolean
  /** its words, and the mouth they give (open / shape: mouthOpen and vowel per frame), when it has any */
  lips?: LipPlan; open?: Float32Array; shape?: Float32Array; starts?: Float32Array
}
/** one queued sentence, as its caller hears about it: onStart when its first sound reaches the listener, then exactly
 *  one of onEnd (heard to the end) or onFail (no sound came, its download broke off, or stop() dropped it) */
export type ClipHooks = {
  onStart?: () => void; onEnd?: () => void; onFail?: () => void
  /** while it is heard (every 25 ms, and once at its end): how far, in seconds of its own audio (a stall in a stream
   *  does not count), and its words with when each starts */
  onProgress?: (heard: number, words: HeardWords) => void
}
/** a clip's words as the mouth places them: `starts[i]` is when `words[i]` starts, seconds of the clip's audio (NaN for
 *  a pause or a word not placed yet) */
export interface HeardWords { text: string; words: VisemeWord[]; starts: ArrayLike<number> }
/** what is said in a clip: its text (the mouth takes the words' shapes) and / or timings from a speech server */
export interface SpeechWords { text?: string; timings?: Timings | null }
const NO_WORDS: HeardWords = { text: '', words: [], starts: [] }
const planOf = (w?: SpeechWords) => {
  if (!w || (!w.text && !w.timings)) return undefined
  const p = new LipPlan({ text: w.text, timings: w.timings })
  return p.empty && !p.text ? undefined : p
}

/** a voice arriving as samples (stream.ts schedules them): the clock, and where each piece goes */
export interface PcmSink {
  /** the clip's sample rate */
  readonly rate: number
  /** the audio clock now, and the earliest a new run of pieces may start (after what already plays), seconds */
  now(): number
  earliest(): number
  /** plays samples at a time of the clock; returns how to stop them */
  play(x: Float32Array, at: number): { stop(): void } | void
  /** more words for the mouth */
  text(more: string): void
  /** no more pieces: the clip ends after the last one */
  finish(): void
  /** silence now, with a short fade (no click); its hooks hear onFail */
  cut(): void
  /** still playing or to play (not finished, cut or stopped) */
  readonly alive: boolean
  /** called once when the player's stop() ends it */
  onKill?: () => void
}

/** encoded audio played by a media element fed through MediaSource as it arrives */
export interface ElementSink {
  append(bytes: Uint8Array): void
  text(more: string): void
  finish(): void
  cut(): void
  readonly alive: boolean
  onKill?: () => void
}
type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext }
type AudioNav = Navigator & { audioSession?: { type: string } }

export class SpeechPlayer {
  private ctx: AudioContext | null = null
  private gen = 0                                  // bumped by stop(): clips of an interrupted reply are dropped
  private loads = new AbortController()            // their downloads too
  private order: Promise<void> = Promise.resolve() // clips play in the order they were queued
  private clips: Clip[] = []
  private tail = 0                                 // context time the last scheduled piece ends
  private pending = 0                              // clips still coming in
  private watchdog = 0
  private cue = new VowelCue() // the voice's own balance, carried from one sentence to the next
  private out: GainNode | null = null              // every piece plays through it: the volume
  private volume = 1
  private capture: MediaStreamAudioDestinationNode | null = null
  private owed = new Set<ClipHooks>()              // sentences with hooks whose onEnd / onFail is still to come
  private ticker = 0                               // watches them start and end while there are any
  private feeds = new Set<() => void>()            // voices arriving in pieces: stop() ends them
  private live: LiveVoice | null = null            // one played by a media element (MediaSource)
  /** 'text': a clip with words (or timings) shapes the mouth by them; 'loudness': loudness and spectral vowel only */
  lipSync: 'text' | 'loudness' = 'text'
  /** called when the voice goes quiet: nothing playing and nothing left to load */
  onIdle?: () => void
  /** called when the audio context starts or stops running (a browser's autoplay rule keeps it suspended until a tap) */
  onState?: () => void

  /** the sound can be heard: the audio context is running */
  get running() { return this.ctx?.state === 'running' }

  /** Post-volume voice for calls or recording. Owned here; available after unlock(), made on first use (a page that
   *  never asks for it runs no extra audio node) */
  get stream() {
    if (!this.capture && this.ctx && this.out) {
      try { this.capture = this.ctx.createMediaStreamDestination(); this.out.connect(this.capture) } catch { /* not supported */ }
    }
    return this.capture?.stream ?? null
  }

  /** 0 (silent, still playing on time: a muted preview) .. 1 */
  setVolume(v: number) { this.volume = v; if (this.out) this.out.gain.value = v }

  /** Create / resume the audio context. Call it inside a user gesture (tap, key press), or playback stays blocked. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as AudioWindow).webkitAudioContext
      if (!AC) return
      // WebKit (Safari, every iOS browser) keeps the device's own rate: a chosen one has played distorted there (WebKit
      // bugs 219201, 274507), and its pieces are resampled one by one instead
      const own = !!(window as AudioWindow).webkitAudioContext
      try { this.ctx = own ? new AC() : new AC({ sampleRate: RATE }) } catch { this.ctx = new AC() }
      try { const s = (navigator as AudioNav).audioSession; if (s) s.type = 'playback' } catch { /* not supported */ } // iOS: not muted by the silent switch
      this.out = this.ctx.createGain(); this.out.gain.value = this.volume; this.out.connect(this.ctx.destination)
      this.ctx.onstatechange = () => this.onState?.()
    }
    if (this.ctx.state !== 'running') {
      this.ctx.resume().catch(() => {})
      // iOS unlocks only once something actually starts inside the gesture
      const b = this.ctx.createBuffer(1, 1, 22050), s = this.ctx.createBufferSource()
      s.buffer = b; s.connect(this.ctx.destination); s.start()
    }
  }

  get busy() { return this.pending > 0 || this.clips.length > 0 }

  /** queue one sentence; it plays right after the ones before it, from its first piece on. `words`: what it says, for
   *  the mouth's shapes */
  enqueue(url: string | Response, hooks?: ClipHooks, words?: SpeechWords) {
    this.unlock()
    const ctx = this.ctx
    if (!ctx) { hooks?.onFail?.(); return }
    const h = hooks && { ...hooks } // its own: the same hooks queued twice are two sentences
    if (h) this.owed.add(h)
    const gen = this.gen, coming = new Incoming(url, ctx, this.loads.signal), lips = planOf(words)
    this.pending++
    this.order = this.order.then(async () => {
      let clip: Clip | null = null
      for (let x; (x = await coming.next()) && gen === this.gen;) clip = this.play(clip, x, coming.rate, h, lips)
      if (gen !== this.gen) return // stop() has told its hooks
      this.pending--
      if (clip) { clip.complete = true; if (coming.failed) this.settle(h, false); this.update(clip); this.retire(clip) }
      else this.settle(h, false) // no sound came
      this.check()
    })
  }

  /** silence now: stop what plays, drop what is still loading */
  stop() {
    for (const kill of [...this.feeds]) kill()
    this.gen++
    this.loads.abort(); this.loads = new AbortController()
    this.pending = 0
    for (const c of this.clips) for (const p of c.pieces) { p.src.onended = null; try { p.src.stop() } catch { /* not started */ } }
    this.clips = []
    this.tail = 0
    clearTimeout(this.watchdog)
    clearInterval(this.ticker); this.ticker = 0
    const owed = [...this.owed]
    this.owed.clear()
    for (const h of owed) h.onFail?.()
  }

  /** mouth openness 0..1 for the frame being drawn: the words' shapes scaled by loudness when the clip has words (and
   *  lipSync is 'text'), else the loudness */
  read(): number {
    if (this.live) return this.live.read(this.lipSync === 'text').open
    return this.at((c) => (this.lipSync === 'text' && c.open) || c.env)
  }

  /** the vowel for the frame being drawn: -1 round (o, u) .. +1 wide (i, e), 0 neither (vowel.ts, or the words) */
  vowel(): number {
    if (this.live) return this.live.read(this.lipSync === 'text').vowel
    return this.at((c) => (this.lipSync === 'text' && c.shape) || c.vowel)
  }

  /** the loudness alone, 0..1 (what moves the head while talking) */
  level(): number {
    if (this.live) return this.live.read(false).open
    return this.at((c) => c.env)
  }

  private at(track: (c: Clip) => Float32Array): number {
    const ctx = this.ctx
    if (!ctx || !this.clips.length) return 0
    const t = this.heardTime(ctx)
    for (const c of this.clips) {
      for (const p of c.pieces) {
        if (t >= p.at && t < p.at + p.n / c.rate) {
          const f = (p.from / c.rate + t - p.at) * FPS, i = Math.floor(f), k = f - i, x = track(c)
          const a = x[i] ?? 0, b = x[i + 1] ?? 0
          return a + (b - a) * k
        }
      }
    }
    return 0
  }

  /** how far into a clip's own audio the listener is at context time t (seconds; a gap between pieces holds still) */
  private clipTime(c: Clip, t: number) {
    let heard = 0
    for (const p of c.pieces) {
      if (t < p.at) break
      heard = (p.from + Math.min(p.n, (t - p.at) * c.rate)) / c.rate
    }
    return heard
  }

  private progress(c: Clip, heard: number) {
    const f = c.hooks?.onProgress
    if (f) f(heard, c.lips ? { text: c.lips.text, words: c.lips.words, starts: c.starts ?? [] } : NO_WORDS)
  }

  dispose() { this.stop(); this.onIdle = undefined; this.capture?.stream.getTracks().forEach((track) => track.stop()); this.capture = null; this.ctx?.close().catch(() => {}); this.ctx = null; this.out = null }

  /** context time of the sound reaching the listener now (output latency included: Bluetooth adds 100-250 ms) */
  private heardTime(ctx: AudioContext) {
    const ts = ctx.getOutputTimestamp?.()
    if (ts && ts.contextTime && ts.performanceTime) return ts.contextTime + Math.max(0, performance.now() - ts.performanceTime) / 1000
    return ctx.currentTime - (ctx.outputLatency || 0) - (ctx.baseLatency || 0)
  }

  /** schedule the next piece of a sentence (the first one starts its clip) */
  private play(clip: Clip | null, x: Float32Array, rate: number, hooks?: ClipHooks, lips?: LipPlan): Clip {
    const ctx = this.ctx!
    const c = clip ?? newClip(rate, hooks, lips)
    if (!clip) this.clips.push(c)
    const at = Math.max(ctx.currentTime + 0.04, this.tail) // later than the tail only when the sound came too slowly
    this.schedule(c, x, at, this.out ?? ctx.destination)
    // a context the browser keeps suspended never ends its pieces: give up on them so the face can rest
    clearTimeout(this.watchdog)
    const t0 = ctx.currentTime
    this.watchdog = window.setTimeout(() => { if (ctx.currentTime - t0 < 0.1 && this.clips.length) { this.stop(); this.check() } }, (this.tail - t0 + 2) * 1000)
    return c
  }

  /** one piece of a clip at context time `at`, through `dest` */
  private schedule(c: Clip, x: Float32Array, at: number, dest: AudioNode): AudioBufferSourceNode {
    const ctx = this.ctx!
    const buf = ctx.createBuffer(1, x.length, c.rate), src = ctx.createBufferSource()
    buf.getChannelData(0).set(x)
    src.buffer = buf; src.connect(dest); src.start(at)
    const p: Piece = { at, from: c.x.n, n: x.length, src }
    c.pieces.push(p)
    c.x.push(x)
    this.tail = Math.max(this.tail, at + x.length / c.rate)
    this.update(c)
    // ended = the context played it; it is heard a little later, so the clip stays readable until then (retire)
    src.onended = () => { p.over = true; this.retire(c) }
    if (c.hooks && !this.ticker) this.ticker = window.setInterval(() => this.tick(), 25)
    return src
  }

  /** A voice that arrives as samples (a stream): stream.ts decides when each piece plays. Its pieces play through their
   *  own gain, so cut() fades them out instead of clicking. null when there is no audio context */
  openPcm(rate: number, hooks?: ClipHooks, words?: SpeechWords): PcmSink | null {
    this.unlock()
    const ctx = this.ctx, out = this.out
    if (!ctx || !out) { hooks?.onFail?.(); return null }
    const h = hooks && { ...hooks }
    if (h) this.owed.add(h)
    const gen = this.gen, gain = ctx.createGain(), c = newClip(rate, h, planOf(words))
    gain.connect(out)
    this.clips.push(c)
    this.pending++
    let open = true
    const close = () => {
      if (!open) return false
      open = false; this.feeds.delete(kill); this.pending = Math.max(0, this.pending - 1)
      return true
    }
    const drop = () => { this.clips = this.clips.filter((x) => x !== c); this.settle(h, false); this.check() }
    const cut = () => {
      if (!close()) return
      const t = ctx.currentTime
      gain.gain.cancelScheduledValues(t); gain.gain.setValueAtTime(gain.gain.value, t); gain.gain.linearRampToValueAtTime(0, t + 0.012)
      for (const p of c.pieces) { p.src.onended = null; try { p.src.stop(t + 0.015) } catch { /* not started */ } }
      window.setTimeout(() => gain.disconnect(), 80)
      drop()
    }
    const kill = () => { cut(); sink.onKill?.() }
    this.feeds.add(kill)
    const live = () => open && gen === this.gen
    const sink: PcmSink = {
      rate,
      now: () => ctx.currentTime,
      // on the context's own sample grid, so the pieces after it join sample-exact
      earliest: () => Math.ceil(Math.max(ctx.currentTime + 0.04, this.tail) * ctx.sampleRate) / ctx.sampleRate,
      play: (x, at) => {
        if (!open || gen !== this.gen || !x.length) return
        const src = this.schedule(c, x, at, gain)
        return { stop: () => { src.onended = null; try { src.stop() } catch { /* not started */ } } }
      },
      text: (more) => {
        if (!open || !more) return
        if (!c.lips) c.lips = new LipPlan()
        c.lips.append(more)
        this.relip(c)
      },
      finish: () => {
        if (!close()) return
        c.complete = true
        if (!c.pieces.length) { drop(); return }
        this.update(c); this.retire(c)
      },
      cut,
      get alive() { return live() },
    }
    return sink
  }

  /** Encoded audio (MP3, WebM / Opus...) played as it arrives by a media element fed through MediaSource, routed
   *  through the volume. Starts once `jitter` seconds are buffered; `onUnderrun` when it runs dry. null when the
   *  browser has no MediaSource for this type (or no audio context) */
  openElement(mime: string, jitter: number, hooks?: ClipHooks, words?: SpeechWords, onUnderrun?: () => void): ElementSink | null {
    if (typeof MediaSource === 'undefined' || !MediaSource.isTypeSupported(mime)) return null
    this.unlock()
    const ctx = this.ctx, out = this.out
    if (!ctx || !out) return null
    this.live?.cut()
    const h = hooks && { ...hooks }
    if (h) this.owed.add(h)
    this.pending++
    const done = (heard: boolean) => {
      this.feeds.delete(kill)
      if (this.live === v) this.live = null
      this.pending = Math.max(0, this.pending - 1)
      if (heard) this.settle(h, true); else this.settle(h, false)
      this.check()
    }
    const v = new LiveVoice(ctx, out, mime, jitter, planOf(words), h, done, onUnderrun)
    const kill = () => { v.cut(); sink.onKill?.() }
    this.feeds.add(kill)
    this.live = v
    const sink: ElementSink = {
      append: (b) => v.append(b),
      text: (more) => v.text(more),
      finish: () => v.finish(),
      cut: () => v.cut(),
      get alive() { return v.alive },
    }
    return sink
  }

  /** the hooked sentences that have started or ended being heard since the last look (every 25 ms while any is owed) */
  private tick() {
    const ctx = this.ctx
    if (ctx) {
      const t = this.heardTime(ctx)
      for (const c of this.clips) {
        const first = c.pieces[0], last = c.pieces[c.pieces.length - 1]
        if (!c.hooks || !first) continue
        if (!c.started && t >= first.at) this.begin(c)
        if (!c.started || !this.owed.has(c.hooks)) continue
        const over = c.complete && t >= last.at + last.n / c.rate
        this.progress(c, over ? c.x.n / c.rate : this.clipTime(c, t))
        if (over) this.settle(c.hooks, true)
      }
    }
    if (!this.owed.size) { clearInterval(this.ticker); this.ticker = 0 }
  }

  private begin(c: Clip) { c.started = true; c.hooks?.onStart?.() }

  /** a hooked sentence is over: heard to the end, or not to be heard; told once */
  private settle(h: ClipHooks | undefined, heard: boolean) {
    if (!h || !this.owed.delete(h)) return
    if (heard) h.onEnd?.(); else h.onFail?.()
  }

  /** the clip's envelope and vowel for what has arrived: frames far enough from the end are final (the vowel's cue sees
   *  each once, in order), the last few are redone with the next piece. Only the last WINDOW frames are worked out
   *  again (those before are final), so a long stream costs the same per piece at its end as at its start */
  private update(c: Clip) {
    const x = c.x.view(), hop = Math.max(1, Math.round(c.rate / FPS))
    const skip = Math.max(0, c.envDone - WINDOW), e = envelope(x.subarray(skip * hop), c.rate), n = skip + e.length
    const done = c.complete ? n : Math.max(c.envDone, n - SETTLE)
    const env = new Float32Array(n), vowel = new Float32Array(n)
    env.set(c.env.subarray(0, c.envDone)); env.set(e.subarray(c.envDone - skip), c.envDone)
    vowel.set(c.vowel.subarray(0, c.vowelDone))
    vowelTrack(x, c.rate, env, FPS, LEAD, this.cue, c.vowelDone, done, vowel)
    c.env = env; c.vowel = vowel; c.envDone = c.vowelDone = done
    this.relip(c)
  }

  /** the mouth the clip's words give, for its envelope so far */
  private relip(c: Clip) {
    if (!c.lips || c.lips.empty) { c.open = c.shape = c.starts = undefined; return }
    const t = c.lips.track(c.env, c.vowel, !!c.complete)
    c.open = t.open; c.shape = t.vowel; c.starts = t.starts
  }

  /** a clip that is complete and has been played leaves once it has been heard */
  private retire(c: Clip) {
    const ctx = this.ctx
    if (!ctx || !c.complete || c.pieces.some((p) => !p.over)) return
    const lag = Math.max(0, ctx.currentTime - this.heardTime(ctx))
    window.setTimeout(() => {
      this.clips = this.clips.filter((x) => x !== c)
      if (c.hooks && this.owed.has(c.hooks)) { if (!c.started) this.begin(c); this.progress(c, c.x.n / c.rate); this.settle(c.hooks, true) } // heard, even if the ticker looked away
      this.check()
    }, Math.min(400, lag * 1000))
  }

  private check() { if (!this.busy) this.onIdle?.() }
}

/** one sentence coming in: its samples as they arrive (a WAV stream), or all at once (an MP3) */
class Incoming {
  rate = RATE
  failed = false
  private got: Float32Array[] = []
  private ended = false
  private wake: (() => void) | null = null

  constructor(url: string | Response, ctx: BaseAudioContext, signal: AbortSignal) {
    this.load(url, ctx, signal)
      .catch(() => { this.failed = true })
      .finally(() => { this.ended = true; this.poke() })
  }

  /** what came since the last call; null when there is no more */
  async next(): Promise<Float32Array | null> {
    for (;;) {
      if (this.got.length) { const x = join(this.got); this.got = []; return x }
      if (this.ended) return null
      await new Promise<void>((r) => { this.wake = r })
    }
  }

  private poke() { const w = this.wake; this.wake = null; w?.() }
  private push(x: Float32Array) { if (x.length) { this.got.push(x); this.poke() } }

  private async load(url: string | Response, ctx: BaseAudioContext, signal: AbortSignal) {
    const r = typeof url === 'string' ? await fetch(url, { signal }) : url
    if (!r.ok) throw new Error(String(r.status))
    if (!r.body) { await this.decode(await r.arrayBuffer(), ctx); return }
    const reader = r.body.getReader(), cancel = () => { void reader.cancel(signal.reason).catch(() => {}) }
    if (signal.aborted) { cancel(); return }
    signal.addEventListener('abort', cancel, { once: true })
    try {
      if (/wav/.test(r.headers.get('content-type') || '')) await this.pcm(reader, ctx)
      else {
        const parts: Uint8Array[] = []
        for (;;) { const { value, done } = await reader.read(); if (done) break; parts.push(value) }
        const bytes = new Uint8Array(parts.reduce((size, part) => size + part.length, 0))
        let at = 0
        for (const part of parts) { bytes.set(part, at); at += part.length }
        if (!signal.aborted) await this.decode(bytes.buffer, ctx)
      }
    } finally { signal.removeEventListener('abort', cancel); reader.releaseLock() }
  }

  private async decode(b: ArrayBuffer, ctx: BaseAudioContext) {
    const buf = await ctx.decodeAudioData(b)
    this.rate = buf.sampleRate
    if (buf.duration > 0.05) this.push(buf.getChannelData(0))
  }

  /** a WAV read as it arrives: 16-bit PCM goes out a piece at a time (anything else is decoded whole at the end) */
  private async pcm(reader: ReadableStreamDefaultReader<Uint8Array>, ctx: BaseAudioContext) {
    const r = new PcmReader('wav')
    for (;;) {
      const { value, done } = await reader.read()
      const x = r.push(value ?? null, !!done)
      if (x.length) { this.rate = r.rate; this.push(x) } // the file's own rate, not the voices' 24000
      if (done) break
    }
    if (r.other) await this.decode(r.held.slice().buffer as ArrayBuffer, ctx)
  }
}

const NONE = new Float32Array(0)

/** PCM bytes as they arrive -> samples (the first channel). 16-bit or 32-bit float little-endian, or a WAV of 16-bit
 *  PCM (its header read first, its own rate and channels kept). A sample frame split between two chunks waits for its
 *  other bytes, so a chunk of any length (an odd one too) never shifts the samples */
export class PcmReader {
  /** the bytes are not what this reads (a WAV of another encoding, or not a WAV): they are all kept, see `held` */
  other = false
  format: 'pcm16' | 'float32' | 'wav'
  rate: number
  channels: number
  private b: Uint8Array = new Uint8Array(0)
  private start = 0
  private ready: boolean

  constructor(format: 'pcm16' | 'float32' | 'wav', rate = RATE, channels = 1) {
    this.format = format; this.rate = rate
    this.ready = format !== 'wav'
    this.channels = Math.max(1, Math.floor(channels) || 1)
  }

  /** the samples of the whole frames so far; `done`: no more bytes are coming (a WAV header still short is not one) */
  push(bytes: Uint8Array | null, done = false): Float32Array {
    if (bytes?.length) this.b = this.b.length ? cat(this.b, bytes) : bytes
    if (this.other) return NONE
    if (!this.ready) {
      const f = wavFmt(this.b, done)
      if (f === undefined) return NONE
      if (f === null) { this.other = true; return NONE }
      this.ready = true; this.format = 'pcm16'; this.start = f.data
      this.channels = Math.max(1, f.channels)
      if (f.rate >= 3000 && f.rate <= 384000) this.rate = f.rate
    }
    const step = (this.format === 'float32' ? 4 : 2) * this.channels, n = Math.floor((this.b.length - this.start) / step)
    if (n <= 0) return NONE
    const x = this.format === 'float32' ? f32(this.b, this.start, n, step) : pcm16(this.b, this.start, n, step)
    this.b = this.b.slice(this.start + n * step); this.start = 0
    return x
  }

  /** the bytes held: a partial sample frame, or all of them when `other` */
  get held() { return this.b }
}

function newClip(rate: number, hooks?: ClipHooks, lips?: LipPlan): Clip {
  return { pieces: [], rate, x: new Grow(), env: new Float32Array(0), vowel: new Float32Array(0), envDone: 0, vowelDone: 0, hooks, lips }
}

/** encoded audio arriving into a media element through MediaSource; the mouth follows an analyser on its output (the
 *  envelope is built as it is heard, so the words' shapes follow it a frame late) */
class LiveVoice {
  alive = true
  private el: HTMLAudioElement
  private ms: MediaSource
  private url: string
  private sb: SourceBuffer | null = null
  private queue: Uint8Array[] = []
  private ended = false
  private started = false
  private node: MediaElementAudioSourceNode
  private gain: GainNode
  private an: AnalyserNode
  private buf = new Float32Array(512)
  private env = new Float32Array(1 << 12)
  private n = 0
  private peak = 0.05
  private last = 0
  private value = { open: 0, vowel: 0 }
  private loud = { open: 0, vowel: 0 }
  private track: { open: Float32Array; vowel: Float32Array; starts: Float32Array } | null = null
  private tracked = 0
  private timer = 0
  private ctx: AudioContext
  private jitter: number
  private lips: LipPlan | undefined
  private hooks: ClipHooks | undefined
  private done: (heard: boolean) => void
  private onUnderrun?: () => void

  constructor(ctx: AudioContext, out: AudioNode, mime: string, jitter: number, lips: LipPlan | undefined,
    hooks: ClipHooks | undefined, done: (heard: boolean) => void, onUnderrun?: () => void) {
    this.ctx = ctx; this.jitter = jitter; this.lips = lips; this.hooks = hooks; this.done = done; this.onUnderrun = onUnderrun
    this.ms = new MediaSource()
    this.el = new Audio()
    this.url = URL.createObjectURL(this.ms)
    this.el.src = this.url
    this.node = ctx.createMediaElementSource(this.el)
    this.gain = ctx.createGain(); this.an = ctx.createAnalyser(); this.an.fftSize = 512
    this.node.connect(this.gain); this.gain.connect(out); this.node.connect(this.an)
    this.ms.addEventListener('sourceopen', () => {
      try {
        this.sb = this.ms.addSourceBuffer(mime)
        if (/mpeg|aac/.test(mime)) this.sb.mode = 'sequence'
        this.sb.addEventListener('updateend', () => this.pump())
        this.pump()
      } catch { this.fail() }
    }, { once: true })
    this.el.addEventListener('playing', () => { if (!this.started) { this.started = true; this.hooks?.onStart?.() } })
    this.el.addEventListener('waiting', () => { if (this.started && !this.ended) this.onUnderrun?.() })
    this.el.addEventListener('ended', () => this.close(true))
    this.el.addEventListener('error', () => this.fail())
    if (hooks?.onProgress) this.timer = window.setInterval(() => this.progress(), 25)
  }

  append(b: Uint8Array) { if (this.alive && !this.ended && b.length) { this.queue.push(b); this.pump() } }
  text(more: string) { if (this.alive && more) { if (!this.lips) this.lips = new LipPlan(); this.lips.append(more); this.tracked = 0 } }
  finish() { if (this.alive) { this.ended = true; this.pump() } }

  cut() {
    if (!this.alive) return
    const t = this.ctx.currentTime
    this.gain.gain.setValueAtTime(this.gain.gain.value, t); this.gain.gain.linearRampToValueAtTime(0, t + 0.012)
    window.setTimeout(() => this.el.pause(), 20)
    this.close(false)
  }

  /** mouthOpen and vowel now (`words`: from the words' shapes when there are any) */
  read(words: boolean): { open: number; vowel: number } {
    const now = performance.now()
    if (now - this.last > 8) {   // once a frame
      const dt = Math.min(0.1, this.last ? (now - this.last) / 1000 : 1 / 60)
      this.last = now
      this.an.getFloatTimeDomainData(this.buf)
      let s = 0
      for (let i = 0; i < this.buf.length; i++) s += this.buf[i] * this.buf[i]
      const rms = Math.sqrt(s / this.buf.length)
      this.peak = Math.max(rms, 0.02, this.peak * Math.exp(-dt / 3))
      const level = this.el.paused ? 0 : Math.pow(Math.min(1, Math.max(0, (rms - 0.004) / (this.peak - 0.004))), 0.8)
      this.loud = { open: level, vowel: 0 }
      const f = Math.floor(this.el.currentTime * FPS)
      if (f >= this.env.length) { const e = new Float32Array(Math.max(2 * this.env.length, f + 1)); e.set(this.env); this.env = e }
      if (!this.el.paused) { this.env[f] = level; this.n = Math.max(this.n, f + 1) }
      if (this.lips && !this.lips.empty && (now - this.tracked > 80)) {
        this.tracked = now
        const env = this.env.subarray(0, this.n)
        this.track = this.lips.track(env, new Float32Array(this.n), this.ended && this.el.ended)
      }
      const t = this.track
      this.value = t && f < t.open.length ? { open: t.open[f], vowel: t.vowel[f] } : this.loud
    }
    return words && this.lips && !this.lips.empty ? this.value : this.loud
  }

  private progress() {
    const t = this.track, l = this.lips
    this.hooks?.onProgress?.(this.el.currentTime, l ? { text: l.text, words: l.words, starts: t?.starts ?? [] } : NO_WORDS)
  }

  private pump() {
    const sb = this.sb
    if (!this.alive || !sb || sb.updating) return
    try {
      if (this.queue.length) { sb.appendBuffer(this.queue.shift()! as Uint8Array<ArrayBuffer>); return }
      if (this.ended && this.ms.readyState === 'open') this.ms.endOfStream()
    } catch { this.fail(); return }
    // start once the buffer holds `jitter` seconds (or everything has come)
    const b = sb.buffered, ahead = b.length ? b.end(b.length - 1) - this.el.currentTime : 0
    if (this.el.paused && !this.el.ended && (ahead >= this.jitter || (this.ended && ahead > 0))) this.el.play().catch(() => this.fail())
  }

  private fail() { if (this.alive) { this.el.pause(); this.close(false) } }

  private close(heard: boolean) {
    if (!this.alive) return
    this.alive = false
    clearInterval(this.timer)
    if (heard) this.progress()
    window.setTimeout(() => { this.node.disconnect(); this.gain.disconnect(); URL.revokeObjectURL(this.url) }, 60)
    this.done(heard)
  }
}

type WavFmt = { rate: number; channels: number; data: number }

/** where a WAV's samples start and how to read them; undefined while its header is still incomplete, null when it is
 *  not 16-bit PCM (or not a WAV). The data size is not read: a WAV written as a stream says ~2 GB */
function wavFmt(b: Uint8Array, done: boolean): WavFmt | null | undefined {
  const tag = (o: number) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3])
  if (b.length >= 12 && (tag(0) !== 'RIFF' || tag(8) !== 'WAVE')) return null
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  let o = 12, rate = 0, channels = 0, ok = false
  while (b.length >= 12 && o + 8 <= b.length) {
    const id = tag(o), size = v.getUint32(o + 4, true)
    if (id === 'data') return ok ? { rate, channels, data: o + 8 } : null
    if (id === 'fmt ') {
      if (o + 24 > b.length) break
      ok = v.getUint16(o + 8, true) === 1 && v.getUint16(o + 22, true) === 16
      channels = v.getUint16(o + 10, true); rate = v.getUint32(o + 12, true)
    }
    o += 8 + size + (size & 1) // other chunks are skipped
  }
  return done ? null : undefined
}

/** the first channel of n 32-bit float frames from byte `at` */
function f32(b: Uint8Array, at: number, n: number, step: number): Float32Array {
  const v = new DataView(b.buffer, b.byteOffset + at), out = new Float32Array(n)
  for (let i = 0; i < n; i++) out[i] = v.getFloat32(i * step, true)
  return out
}

/** the first channel of n 16-bit frames from byte `at` */
function pcm16(b: Uint8Array, at: number, n: number, step: number): Float32Array {
  const v = new DataView(b.buffer, b.byteOffset + at), out = new Float32Array(n)
  for (let i = 0; i < n; i++) out[i] = v.getInt16(i * step, true) / 32768
  return out
}

function cat(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length)
  out.set(a); out.set(b, a.length)
  return out
}

function join(xs: Float32Array[]): Float32Array {
  if (xs.length === 1) return xs[0]
  const out = new Float32Array(xs.reduce((s, x) => s + x.length, 0))
  let o = 0
  for (const x of xs) { out.set(x, o); o += x.length }
  return out
}

/** samples that grow as a sentence comes in */
class Grow {
  private a = new Float32Array(1 << 14)
  n = 0
  push(x: Float32Array) {
    if (this.n + x.length > this.a.length) { const b = new Float32Array(Math.max(2 * this.a.length, this.n + x.length)); b.set(this.a.subarray(0, this.n)); this.a = b }
    this.a.set(x, this.n); this.n += x.length
  }
  view() { return this.a.subarray(0, this.n) }
}

/** mouth openness per 1/FPS s for the samples `x` (one clip, or what has arrived of it) */
export function envelope(x: Float32Array, sr: number): Float32Array {
  const hop = Math.max(1, Math.round(sr / FPS)), n = Math.ceil(x.length / hop)
  // speech band: one-pole low-pass at 1500 Hz minus its own low-pass at 150 Hz
  const lp = 1 - Math.exp((-2 * Math.PI * 1500) / sr), hp = 1 - Math.exp((-2 * Math.PI * 150) / sr)
  const sum = new Float32Array(n)
  let a = 0, b = 0
  for (let i = 0; i < x.length; i++) {
    a += (x[i] - a) * lp; b += (a - b) * hp
    const v = a - b
    sum[Math.floor(i / hop)] += v * v
  }
  const e = new Float32Array(n)
  let max = 0
  for (let i = 0; i < n; i++) { e[i] = Math.sqrt((sum[i] + (sum[i + 1] ?? 0)) / (2 * hop)); max = Math.max(max, e[i]) } // 20 ms windows
  if (!max) return new Float32Array(n)
  const voiced = Array.from(e).filter((v) => v > max * 0.05).sort((p, q) => p - q)
  const ref = voiced[Math.floor(voiced.length * 0.9)] || max, gate = ref * 0.1
  const lv = e.map((v) => Math.pow(Math.min(1, Math.max(0, (v - gate) / Math.max(ref - gate, 1e-6))), 0.75))
  // local contrast: level against its own 210 ms average
  const K = 10, out = new Float32Array(n)
  let s = 0
  for (let i = 0; i < n; i++) {
    let avg = 0
    for (let j = i - K; j <= i + K; j++) avg += lv[Math.min(n - 1, Math.max(0, j))]
    avg /= 2 * K + 1
    const o = Math.min(1, Math.max(0, lv[i] * 0.6 + (lv[i] - avg) * 1.2))
    s += (o - s) * (o > s ? 0.6 : 0.45) // opens fast, closes a little slower
    out[i] = s
  }
  return Float32Array.from({ length: n }, (_, i) => out[i + LEAD] ?? 0)
}
