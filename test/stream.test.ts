import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Jitter, StreamBeats, sniff, type JitterSink } from '../src/stream'
import { PcmReader } from '../src/runtime/speech'
import { textToVisemes } from '../src/visemes'
import type { Beat } from '../src/persona'

const RATE = 24000

/** a clock that moves only when told, and a sink that records what is scheduled */
class FakeSink implements JitterSink {
  t = 0
  rate = RATE
  played: { at: number; x: Float32Array; stopped: boolean; end: number }[] = []
  now() { return this.t }
  earliest() { return this.t + 0.04 }
  play(x: Float32Array, at: number) {
    const e = { at, x, stopped: false, end: at + x.length / this.rate }
    this.played.push(e)
    return { stop: () => { e.stopped = true } }
  }
  /** pieces scheduled, not stopped, not yet over */
  get scheduled() { return this.played.filter((p) => !p.stopped && p.end > this.t).length }
}
const piece = (seconds: number, v = 0.5) => new Float32Array(Math.round(seconds * RATE)).fill(v)

test('jitter: the pieces are scheduled back to back, each where the one before ends', () => {
  const sink = new FakeSink(), j = new Jitter(sink, { jitter: 0.12 })
  const sizes = [480, 517, 1, 2399, 960, 1201, 333, 4800, 7, 1000]
  for (const n of sizes) j.push(new Float32Array(n).fill(0.1))
  sink.t = 0.3; j.tick()
  for (const n of [700, 13, 2400]) { j.push(new Float32Array(n).fill(0.1)); sink.t += 0.01; j.tick() }
  assert.equal(sink.played.length, sizes.length + 3)
  let frames = 0
  const t0 = sink.played[0].at
  for (const p of sink.played) {
    assert.equal(p.at, t0 + frames / RATE)   // exact: computed from the sample count, no drift
    frames += p.x.length
  }
  assert.equal(j.underruns, 0)
})

test('jitter: playing starts only once the jitter buffer holds enough', () => {
  const sink = new FakeSink(), j = new Jitter(sink, { jitter: 0.12 })
  j.push(piece(0.05)); j.tick()
  assert.equal(sink.played.length, 0)
  sink.t = 0.5; j.push(piece(0.05)); j.tick()   // time passing does not start it: only sound does
  assert.equal(sink.played.length, 0)
  assert.ok(Math.abs(j.buffered - 0.1) < 1e-9)
  j.push(piece(0.03))
  assert.equal(sink.played.length, 3)
  assert.ok(sink.played[0].at >= sink.t)
  assert.ok(j.started)
})

test('jitter: end() plays what is held even when it is less than the jitter', () => {
  const sink = new FakeSink(), j = new Jitter(sink, { jitter: 0.12 })
  j.push(piece(0.05))
  j.end()
  assert.equal(sink.played.length, 1)
  sink.t = 1; assert.ok(j.drained)
})

test('jitter: running dry is reported once, and playing resumes after the buffer fills again', () => {
  const sink = new FakeSink()
  let under = 0
  const j = new Jitter(sink, { jitter: 0.12, onUnderrun: () => under++ })
  j.push(piece(0.2))
  const tail = j.tail
  sink.t = tail - 0.01; j.tick()
  assert.equal(under, 0)
  sink.t = tail + 0.4; j.tick(); j.tick()   // a 400 ms stall
  assert.equal(under, 1); assert.equal(j.underruns, 1)
  j.push(piece(0.05))
  assert.equal(sink.played.length, 1, 'refilling: not played yet')
  j.push(piece(0.1))
  assert.equal(sink.played.length, 3)
  assert.ok(sink.played[1].at >= sink.t, 'the new run starts now, not in the past')
  assert.equal(sink.played[2].at, sink.played[1].at + sink.played[1].x.length / RATE)
  // the first piece of the new run fades in over ~2 ms, the rest is untouched
  const first = sink.played[1].x
  assert.equal(first[0], 0)
  assert.ok(first[10] < 0.5 && first[10] > 0)
  assert.equal(first[100], 0.5)
  assert.equal(first.length, Math.round(0.05 * RATE))
  // after end() a quiet clock is the end, not an underrun
  j.end(); sink.t += 5; j.tick()
  assert.equal(under, 1)
})

test('jitter: stop() leaves nothing scheduled, and nothing more plays', () => {
  const sink = new FakeSink(), j = new Jitter(sink, { jitter: 0.05 })
  for (let i = 0; i < 6; i++) j.push(piece(0.04))
  assert.ok(sink.scheduled > 0)
  j.stop()
  assert.equal(sink.scheduled, 0)
  assert.equal(j.buffered, 0)
  j.push(piece(0.5)); j.end(); j.tick()
  assert.equal(sink.played.filter((p) => !p.stopped).length, 0)
})

// 16-bit little-endian bytes of these samples
function int16Bytes(xs: number[]) {
  const b = new Uint8Array(xs.length * 2), v = new DataView(b.buffer)
  xs.forEach((x, i) => v.setInt16(i * 2, x, true))
  return b
}
function wavHeader(rate: number, channels: number) {
  const b = new Uint8Array(44), v = new DataView(b.buffer), w = (o: number, s: string) => [...s].forEach((c, i) => (b[o + i] = c.charCodeAt(0)))
  w(0, 'RIFF'); v.setUint32(4, 0xffffffff, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true)
  v.setUint16(20, 1, true); v.setUint16(22, channels, true); v.setUint32(24, rate, true); v.setUint32(28, rate * channels * 2, true)
  v.setUint16(32, channels * 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, 0xffffffff, true)
  return b
}
/** split bytes at these lengths (the rest in one last chunk) */
function split(b: Uint8Array, sizes: number[]) {
  const out: Uint8Array[] = []
  let at = 0
  for (const n of sizes) { out.push(b.slice(at, at + n)); at += n }
  if (at < b.length) out.push(b.slice(at))
  return out
}
const samples = Array.from({ length: 64 }, (_, i) => Math.round(Math.sin(i / 3) * 20000) - (i % 7) * 300)

test('pcm16: a chunk of odd length does not shift the samples', () => {
  const bytes = int16Bytes(samples)
  for (const sizes of [[1, 3, 5, 7], [3], [1, 1, 1, 1, 1], [127], [2, 3, 2, 3, 11]]) {
    const r = new PcmReader('pcm16')
    const got: number[] = []
    for (const c of split(bytes, sizes)) got.push(...r.push(c))
    assert.deepEqual(got, samples.map((s) => s / 32768), String(sizes))
    assert.equal(r.held.length, 0)
  }
})

test('pcm16: stereo takes the first channel; float32 bytes split anywhere', () => {
  const stereo = int16Bytes(samples.flatMap((s) => [s, -1]))
  const r = new PcmReader('pcm16', 24000, 2)
  const got: number[] = []
  for (const c of split(stereo, [3, 1, 6, 5])) got.push(...r.push(c))
  assert.deepEqual(got, samples.map((s) => s / 32768))
  const f = new Float32Array(samples.map((s) => s / 40000)), fb = new Uint8Array(f.buffer)
  const r2 = new PcmReader('float32')
  const got2: number[] = []
  for (const c of split(fb, [3, 6, 1, 9])) got2.push(...r2.push(c))
  assert.deepEqual(got2, [...f])
})

test('wav: the header may arrive in pieces; its rate and channels are read', () => {
  const all = new Uint8Array([...wavHeader(16000, 1), ...int16Bytes(samples)])
  const r = new PcmReader('wav')
  const got: number[] = []
  for (const c of split(all, [5, 10, 20, 10, 3])) got.push(...r.push(c))
  assert.equal(r.rate, 16000)
  assert.deepEqual(got, samples.map((s) => s / 32768))
  const notPcm = new PcmReader('wav')
  notPcm.push(new TextEncoder().encode('OggS and the rest of it'))
  assert.ok(notPcm.other)
})

test('the format is told by the first bytes', () => {
  const enc = new TextEncoder()
  assert.equal(sniff(wavHeader(24000, 1)), 'wav')
  assert.equal(sniff(enc.encode('OggS\0\x02....OpusHead')), 'audio/ogg; codecs=opus')
  assert.equal(sniff(enc.encode('ID3\x04')), 'audio/mpeg')
  assert.equal(sniff(new Uint8Array([0xff, 0xfb, 0x90, 0])), 'audio/mpeg')
  assert.equal(sniff(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])), 'audio/webm; codecs=opus')
  assert.equal(sniff(int16Bytes([12, -400, 3000, 7])), '')
})

test('beats on a stream: a word fires when it is reached, a number at that second of sound', () => {
  const text = 'Rolling the dice. Natural twenty! Ha! Roll again!'
  const words = textToVisemes(text)
  const starts = new Float32Array(words.length).fill(NaN)
  const fired: string[] = []
  const beats: Beat[] = [
    { at: 0, mood: 'smile' }, { at: 'word:twenty', do: 'jump' }, { at: 'word:twenty+0.5', mood: 'surprised' },
    { at: 1.0, do: 'nod' }, { at: 'word:again', do: 'hop' }, { at: 'word:nowhere+0.2', do: 'tilt' },
  ]
  const run = new StreamBeats(beats, (b) => fired.push(String(b.do ?? b.mood)), text)
  const w = () => ({ text, words, starts })
  run.progress(0, w())
  assert.deepEqual(fired, ['smile'])
  // the words are placed as the voice arrives; "twenty" at 1.4 s
  words.forEach((x, i) => { if (!x.pause && x.at < 30) starts[i] = x.at * 0.05 })
  run.progress(0.3, w())
  assert.deepEqual(fired, ['smile', 'tilt'])   // not in the text: at its offset from the first sound
  run.progress(1.2, w())
  assert.deepEqual(fired, ['smile', 'tilt', 'nod'])
  run.progress(1.45, w())
  assert.deepEqual(fired, ['smile', 'tilt', 'nod', 'jump'])
  run.progress(1.9, w())
  assert.deepEqual(fired, ['smile', 'tilt', 'nod', 'jump', 'surprised'])
  run.progress(9, w())
  assert.equal(fired.length, 5, '"again" has not been placed yet: it waits')
  words.forEach((x, i) => { if (!x.pause) starts[i] = x.at * 0.05 })
  run.progress(9, w())
  assert.equal(fired[5], 'hop')
  assert.equal(run.pending, 0)
})

test('beats on a stream: pos (as parseTags gives) fires at the word at that place', () => {
  const text = 'Hi. Look at that! Not bad.'
  const words = textToVisemes(text), starts = Float32Array.from(words, (x) => (x.pause ? NaN : x.at * 0.1))
  const fired: number[] = []
  const run = new StreamBeats([{ pos: 0, mood: 'smile' }, { pos: 4 / text.length, do: 'jump' }], (b) => fired.push(b.pos!), text)
  run.progress(0, { text, words, starts })
  assert.equal(fired.length, 1)
  run.progress(0.35, { text, words, starts })
  assert.equal(fired.length, 1)
  run.progress(0.4, { text, words, starts })   // "Look" starts at character 4
  assert.equal(fired.length, 2)
})
