// A voice that plays while it arrives. In a live chat the speech is made on the fly and comes in pieces; the character
// starts talking on the first piece instead of waiting for a whole file.
//  - raw PCM (16-bit or float) and WAV: decoded as it comes (a piece may end in the middle of a sample), held back until
//    `jitterMs` of sound is buffered, then scheduled back to back on Web Audio, each piece exactly where the one
//    before ends. When the buffer runs dry, onUnderrun; playing resumes once it has filled again
//  - encoded audio (MP3, WebM / Opus, Ogg): MediaSource when the browser takes that type, otherwise kept until it has
//    all come and then played like a recorded clip. onPath says which way it went
//  - the mouth follows the loudness from the first piece, and the words when there is a text; text(more) adds words
//    while the reply is still being written
//  - beats (stage.openStream / speakStream, perform) fire when their word is reached, or at their second of sound
// Jitter and StreamBeats are pure (no browser), so they are tested with a fake clock.
import type { Beat } from './persona'
import { PcmReader, type ClipHooks, type ElementSink, type HeardWords, type PcmSink, type SpeechPlayer } from './runtime/speech'
import type { Timings } from './visemes'

export type { HeardWords }
export type StreamFormat = 'pcm16' | 'float32' | 'wav' | 'encoded'
/** how a stream is played: 'pcm' (Web Audio, piece by piece), 'mediasource' (a media element fed as it arrives) or
 *  'buffered' (encoded audio the browser cannot play in pieces, played once it has all come) */
export type StreamPath = 'pcm' | 'mediasource' | 'buffered'
/** a piece of a stream: bytes, or samples (Float32Array, interleaved when there are several channels) */
export type StreamChunk = Uint8Array | ArrayBuffer | ArrayBufferView | Float32Array
/** where a stream's pieces come from */
export type StreamSource = ReadableStream<StreamChunk> | AsyncIterable<StreamChunk> | Response

export interface StreamOptions {
  /** what the bytes are. Default: a WAV when they start with a RIFF header, MP3 / Ogg / WebM / FLAC ('encoded') when
   *  they start like one, else 16-bit PCM. Float32Array pieces are samples whatever this says */
  format?: StreamFormat
  /** raw PCM's sample rate (default 24000); a WAV says its own */
  sampleRate?: number
  /** raw PCM's channels, interleaved (default 1); the first one is played */
  channels?: number
  /** how much sound is buffered before playing starts, and again after running dry, in ms (default 120) */
  jitterMs?: number
  /** encoded audio's type for MediaSource (e.g. 'audio/mpeg'); default: read from its first bytes */
  mimeType?: string
  /** what is said, for the mouth's shapes (more can follow with text()) */
  text?: string
  /** exact timings, when the speech server gives them (see Timings) */
  timings?: Timings | null
  /** the first sound is heard */
  onStart?: () => void
  /** it is over: heard to the end, stopped, or it failed. Once */
  onEnd?: () => void
  /** the buffer ran dry while playing: the voice pauses until enough has come again */
  onUnderrun?: () => void
  /** which way it plays, once the first bytes have told */
  onPath?: (path: StreamPath) => void
  /** while it is heard: seconds of its sound heard so far (a stall does not count), and its words with their starts */
  onProgress?: (heard: number, words: HeardWords) => void
}

export interface VoiceStream {
  /** the next piece */
  push(chunk: StreamChunk): void
  /** more of the text being said (a reply still being written) */
  text(more: string): void
  /** no more pieces: what is buffered plays out */
  end(): void
  /** silence now (a short fade, no click); nothing more plays */
  stop(): void
  /** which way it plays (null until the first bytes have come) */
  readonly path: StreamPath | null
  /** end() or stop() was called */
  readonly ended: boolean
  /** how many times the buffer ran dry */
  readonly underruns: number
}

// ── the jitter buffer ──

/** where the jitter buffer sends its pieces (the speech player; a fake in tests) */
export interface JitterSink {
  readonly rate: number
  /** the clock now, seconds */
  now(): number
  /** the earliest a run of pieces may start */
  earliest(): number
  /** play samples at a time of the clock */
  play(x: Float32Array, at: number): { stop(): void } | void
}

/** Holds samples back until `jitter` seconds are buffered, then schedules them back to back: each piece at the exact
 *  sample the one before ends. Call tick() every ~20 ms: it notices the buffer running dry (underrun), after which it
 *  buffers `jitter` seconds again and goes on. The first piece of each run fades in over ~2 ms (the run before it
 *  stopped wherever its last sample was) */
export class Jitter {
  underruns = 0
  started = false
  private sink: JitterSink
  private jitter: number
  private onUnderrun?: () => void
  private queue: Float32Array[] = []
  private queued = 0
  private t0 = 0
  private frames = 0
  private playing = false
  private ended = false
  private stopped = false
  private live: { h: { stop(): void }; end: number }[] = []

  constructor(sink: JitterSink, o: { jitter: number; onUnderrun?: () => void }) {
    this.sink = sink; this.jitter = Math.max(0, o.jitter); this.onUnderrun = o.onUnderrun
  }

  push(x: Float32Array) {
    if (this.stopped || this.ended || !x.length) return
    this.queue.push(x); this.queued += x.length
    this.pump()
  }

  /** no more samples: what is held plays now, even if less than the jitter */
  end() { if (!this.stopped) { this.ended = true; this.pump() } }

  tick() { this.pump() }

  /** stops what is scheduled and drops what is held */
  stop() {
    if (this.stopped) return
    this.stopped = true; this.playing = false
    for (const l of this.live) l.h.stop()
    this.live = []; this.queue = []; this.queued = 0
  }

  /** the clock time the last scheduled piece ends */
  get tail() { return this.t0 + this.frames / this.sink.rate }
  /** seconds of sound held or scheduled ahead of the clock */
  get buffered() { return (this.playing ? Math.max(0, this.tail - this.sink.now()) : 0) + this.queued / this.sink.rate }
  /** pieces scheduled and not yet played */
  get pending() { const now = this.sink.now(); return this.live.filter((l) => l.end > now).length }
  /** everything has come and played */
  get drained() { return this.ended && !this.queued && (!this.playing || this.sink.now() >= this.tail) }

  private pump() {
    if (this.stopped) return
    const now = this.sink.now(), rate = this.sink.rate
    if (this.playing && !this.ended && now >= this.tail) {   // what was scheduled has all played: ran dry
      this.playing = false; this.underruns++
      this.onUnderrun?.()
    }
    let fresh = false
    if (!this.playing) {
      if (!this.queued || (!this.ended && this.queued / rate < this.jitter)) return
      this.playing = true; this.started = true; fresh = true
      this.t0 = Math.max(this.sink.earliest(), now); this.frames = 0
    }
    for (const x of this.queue) {
      const at = this.tail
      const h = this.sink.play(fresh ? fadeIn(x, Math.round(rate * 0.002)) : x, at)
      fresh = false
      this.frames += x.length
      if (h) this.live.push({ h, end: this.tail })
    }
    this.queue = []; this.queued = 0
    if (this.live.length > 64) this.live = this.live.filter((l) => l.end > now)
  }
}

function fadeIn(x: Float32Array, n: number): Float32Array {
  if (n <= 0) return x
  const y = x.slice(), m = Math.min(n, y.length)
  for (let i = 0; i < m; i++) y[i] *= i / m
  return y
}

// ── the stream ──

/** the encoded type the first bytes say, '' when they do not look encoded */
export function sniff(b: Uint8Array): '' | 'wav' | string {
  const s = (o: number, n: number) => String.fromCharCode(...b.subarray(o, o + n))
  if (b.length >= 4 && s(0, 4) === 'RIFF') return 'wav'
  if (b.length >= 4 && s(0, 4) === 'OggS') return /OpusHead/.test(s(0, Math.min(b.length, 80))) ? 'audio/ogg; codecs=opus' : 'audio/ogg; codecs=vorbis'
  if (b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'audio/webm; codecs=opus'
  if (b.length >= 4 && s(0, 4) === 'fLaC') return 'audio/flac'
  if (b.length >= 3 && s(0, 3) === 'ID3') return 'audio/mpeg'
  if (b.length >= 2 && b[0] === 0xff && (b[1] & 0xe0) === 0xe0) return 'audio/mpeg'
  return ''
}

const bytesOf = (c: StreamChunk): Uint8Array =>
  c instanceof Uint8Array ? c : c instanceof ArrayBuffer ? new Uint8Array(c) : new Uint8Array(c.buffer, c.byteOffset, c.byteLength)

/** Opens a voice stream on a speech player (createSpeech and the stage use this; see StreamOptions) */
export function openVoiceStream(player: SpeechPlayer, o: StreamOptions = {}): VoiceStream {
  const jitter = (o.jitterMs ?? 120) / 1000, channels = Math.max(1, Math.floor(o.channels ?? 1) || 1)
  let path: StreamPath | null = null, ended = false, over = false, text = o.text ?? ''
  let head: Uint8Array | null = null   // the first bytes, while they are too few to tell the format
  let reader: PcmReader | null = null, pcm: PcmSink | null = null, jit: Jitter | null = null, timer = 0
  let element: ElementSink | null = null, parts: Uint8Array[] | null = null, mime = o.mimeType ?? ''
  const finish = () => { if (!over) { over = true; clearInterval(timer); o.onEnd?.() } }
  const hooks: ClipHooks = { onStart: () => o.onStart?.(), onEnd: finish, onFail: finish, onProgress: o.onProgress }
  const words = () => ({ text, timings: o.timings })
  const choose = (p: StreamPath) => { path = p; o.onPath?.(p) }

  const startPcm = (rate: number) => {
    choose('pcm')
    pcm = player.openPcm(rate, hooks, words())
    if (!pcm) { finish(); return }
    pcm.onKill = () => { jit?.stop(); clearInterval(timer); ended = true }
    jit = new Jitter(pcm, { jitter, onUnderrun: () => o.onUnderrun?.() })
    timer = window.setInterval(() => jit?.tick(), 20)
  }
  const samples = (x: Float32Array) => {
    if (!pcm && !over) startPcm(reader?.rate ?? o.sampleRate ?? 24000)
    if (pcm?.alive) jit!.push(x)
  }
  const startEncoded = () => {
    element = player.openElement(mime, jitter, hooks, words(), () => o.onUnderrun?.())
    if (element) { choose('mediasource'); element.onKill = () => { ended = true } }
    else { choose('buffered'); parts = [] }
  }
  const bytes = (b: Uint8Array) => {
    if (element) { element.append(b.slice()); return }
    if (parts) { parts.push(b.slice()); return }
    if (!reader) {
      // the format: given, or told by the first 12 bytes
      head = head ? cat(head, b) : b.slice()
      if (head.length < 12 && !ended) return
      b = head; head = null
      const kind = o.format ?? (sniff(b) === 'wav' ? 'wav' : sniff(b) ? 'encoded' : 'pcm16')
      if (kind === 'encoded') { mime ||= sniff(b) || 'audio/mpeg'; startEncoded(); bytes(b); return }
      reader = new PcmReader(kind, o.sampleRate ?? 24000, channels)
    }
    const x = reader.push(b, ended)
    if (reader.other) { mime ||= sniff(reader.held) || 'audio/mpeg'; const all = reader.held; reader = null; choose('buffered'); parts = [all]; return }
    if (x.length) samples(x)
  }

  return {
    push(chunk) {
      if (ended || over || !chunk) return
      if (chunk instanceof Float32Array) {
        samples(channels > 1 ? chunk.filter((_, i) => i % channels === 0) : chunk)
        return
      }
      const b = bytesOf(chunk)
      if (b.length) bytes(b)
    },
    text(more) {
      if (!more || over) return
      text += more
      pcm?.text(more); element?.text(more)
    },
    end() {
      if (ended || over) return
      if (head) { const h = head; head = null; ended = true; bytes(h) }
      ended = true
      if (jit && pcm) { jit.end(); pcm.finish(); clearInterval(timer); return }
      if (element) { element.finish(); return }
      if (parts) {
        if (!parts.length) { finish(); return }
        player.enqueue(new Response(new Blob(parts as BlobPart[], mime ? { type: mime } : undefined)), hooks, words())
        parts = null
        return
      }
      finish()   // nothing came
    },
    stop() {
      if (over) return
      ended = true
      jit?.stop(); clearInterval(timer)
      if (pcm) pcm.cut()
      else if (element) element.cut()
      else if (path === 'buffered' && !parts) player.stop()   // already handed over as one clip
      finish()
    },
    get path() { return path },
    get ended() { return ended || over },
    get underruns() { return jit?.underruns ?? 0 },
  }
}

function cat(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length)
  out.set(a); out.set(b, a.length)
  return out
}

/** a ReadableStream or an async iterable (what speakStream takes besides a Response) */
export function isStreamSource(x: unknown): x is ReadableStream<StreamChunk> | AsyncIterable<StreamChunk> {
  return !!x && typeof x === 'object' && (typeof (x as ReadableStream).getReader === 'function' || Symbol.asyncIterator in x)
}

/** Feeds a source into a stream to its end (then end()); stops reading when the stream is stopped */
export async function feedStream(source: StreamSource, s: VoiceStream): Promise<void> {
  try {
    const body = source instanceof Response ? source.body : source
    if (!body) return
    if (typeof (body as ReadableStream).getReader === 'function') {
      const r = (body as ReadableStream<StreamChunk>).getReader()
      try {
        for (;;) {
          if (s.ended) { void r.cancel().catch(() => {}); break }
          const { value, done } = await r.read()
          if (done) break
          if (value) s.push(value)
        }
      } finally { r.releaseLock() }
    } else {
      for await (const x of body as AsyncIterable<StreamChunk>) { if (s.ended) break; s.push(x) }
    }
  } catch { /* a broken source ends the stream with what came */ } finally { s.end() }
}

// ── beats on a stream ──

/** Beats on a voice whose length is not known: `word:<w>` (and `word:<w>+<s>`) fire when that word is reached, a number
 *  at that many seconds of sound, `pos` (a share of the text, as parseTags gives) when the word at that place is
 *  reached. A word not in the text falls at the first sound (plus its offset), as for a recorded line */
export class StreamBeats {
  private left: Beat[]
  private fire: (b: Beat) => void
  private size: number

  constructor(beats: Beat[], fire: (b: Beat) => void, text = '') {
    this.left = [...beats]; this.fire = fire; this.size = text.length
  }

  get pending() { return this.left.length }

  /** the voice has been heard `heard` seconds; `w` its words and their starts */
  progress(heard: number, w: HeardWords) {
    if (!this.left.length) return
    if (!this.size) this.size = w.text.length
    const due = this.left.filter((b) => { const t = this.due(b, w); return t !== null && heard + 1e-6 >= t })
    if (!due.length) return
    this.left = this.left.filter((b) => !due.includes(b))
    for (const b of due) this.fire(b)
  }

  private due(b: Beat, w: HeardWords): number | null {
    if (typeof b.pos === 'number' && Number.isFinite(b.pos)) {
      if (!w.words.length || !this.size) return 0
      return startAt(w, Math.max(0, Math.min(1, b.pos)) * this.size)
    }
    if (typeof b.at === 'number') return Number.isFinite(b.at) ? Math.max(0, b.at) : 0
    if (typeof b.at !== 'string') return 0
    const m = /^word:([^+]+)(?:\+(\d+(?:\.\d+)?))?$/.exec(b.at)
    if (!m) return 0
    const off = Number(m[2] || 0), i = w.text.toLowerCase().indexOf(m[1].trim().toLowerCase())
    if (i < 0) return off
    const s = startAt(w, i)
    return s === null ? null : s + off
  }
}

/** when the word at character `ch` of the text starts (the first word ending after it); null while not placed */
function startAt(w: HeardWords, ch: number): number | null {
  for (let i = 0; i < w.words.length; i++) {
    const x = w.words[i]
    if (x.pause || x.end <= ch) continue
    const s = w.starts[i]
    return Number.isFinite(s) ? s : null
  }
  return null
}
