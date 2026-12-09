import assert from 'node:assert/strict'
import { test } from 'node:test'
import { englishNumber, shapeParams, soundShape, textToVisemes, timedShapes, type MouthShape } from '../src/visemes'
import { LipPlan, voicedRuns } from '../src/runtime/lips'

// one letter per shape: M closed, h half, A open, O round, E wide; words joined by spaces, a pause as |
const CODE: Record<MouthShape, string> = { closed: 'M', half: 'h', open: 'A', round: 'O', wide: 'E' }
const seq = (text: string) => textToVisemes(text).map((w) => (w.pause ? '|' : w.targets.map((t) => CODE[t.shape]).join(''))).join(' ')

test('words: closed on m / b / p, round on oo / o / w, wide on ee / i / s, open on ah / a', () => {
  const cases: [string, string][] = [
    ['mom', 'MOM'], ['pop', 'MOM'], ['baby', 'MAME'], ['moon', 'MOh'], ['food', 'hOh'], ['go', 'hO'], ['we', 'OE'],
    ['see', 'EE'], ['sea', 'EE'], ['ah', 'Ah'], ['father', 'hAhh'], ['cat', 'hAh'], ['jump', 'OhMM'], ['lamb', 'hAM'],
    // digraphs and vowel teams
    ['the', 'hh'], ['she', 'OE'], ['church', 'OhO'], ['phone', 'hOh'], ['through', 'hOO'], ['thought', 'hOh'],
    ['out', 'AOh'], ['now', 'hAO'], ['boy', 'MOE'], ['coin', 'hOEh'], ['rain', 'OAEh'], ['day', 'hAE'], ['queen', 'hOEh'],
    ['night', 'hAEh'], ['light', 'hAEh'],
    // silent final e makes the vowel long
    ['make', 'MAEh'], ['time', 'hAEM'], ['home', 'hOM'], ['use', 'OE'], ['these', 'hEE'],
    // silent letters, doubled letters
    ['knee', 'hE'], ['write', 'OAEh'], ['hello', 'hEhO'], ['happy', 'hAME'], ['mmm', 'M'],
    // y
    ['my', 'MAE'], ['why', 'OAE'], ['you', 'EO'], ["I'm", 'AEM'],
    // endings
    ['nation', 'hAOhh'], ['picture', 'MEhOh'], ['box', 'MOhE'],
  ]
  for (const [word, want] of cases) assert.equal(seq(word), want, word)
})

test('sentences: a closed pause at commas and full stops, none at plain spaces', () => {
  assert.equal(seq('Hey there, Tom. Hi!'), 'hE hEh | hOM | hE |')
  assert.equal(seq('Holy shit, wait! Did you see that?'), 'hOhE OEh | OAEh | hEh EO EE hAh |')
  assert.equal(seq('One... two'), 'OAh | hO')
  // the pause is closed, and long enough to be seen
  const p = textToVisemes('a, b').find((w) => w.pause)!
  assert.deepEqual(p.targets.map((t) => t.shape), ['closed'])
  assert.ok(p.targets[0].weight >= 1)
})

test('numbers and symbols are read as words', () => {
  assert.equal(englishNumber('20'), 'twenty')
  assert.equal(englishNumber('1,500'), 'one thousand five hundred')
  assert.equal(englishNumber('3.14'), 'three point one four')
  assert.equal(englishNumber('21st'), 'twenty first')
  assert.equal(englishNumber('12th'), 'twelfth')
  assert.equal(englishNumber('2026'), 'two thousand twenty six')
  assert.equal(englishNumber('0'), 'zero')
  const words = (t: string) => textToVisemes(t).filter((w) => !w.pause).map((w) => w.word).join(' ')
  assert.equal(words('20%'), 'twenty percent')
  assert.equal(words('$5 & more'), 'five dollars and more')
  assert.equal(words('Natural 20!'), 'natural twenty')
  assert.equal(words('3D'), 'three d')
  // each spoken word says where it stands in the text
  const t = 'I scored 20 points'
  const twenty = textToVisemes(t).find((w) => w.word === 'twenty')!
  assert.equal(t.slice(twenty.at, twenty.end), '20')
})

test('words keep their place in the text, and letter groups their own letters', () => {
  const t = 'Look, a moon!'
  const ws = textToVisemes(t)
  for (const w of ws) if (!w.pause) assert.equal(t.slice(w.at, w.end).toLowerCase(), w.word)
  const moon = ws.find((w) => w.word === 'moon')!
  assert.deepEqual(moon.targets.map((x) => t.slice(x.span![0], x.span![1])), ['m', 'oo', 'n'])
})

test("each shape lands on the renderer's intended drawing (closed < 0.08, half 0.16..0.46, open > 0.54, |vowel| > 0.65)", () => {
  const c = shapeParams('closed'), h = shapeParams('half'), o = shapeParams('open'), r = shapeParams('round'), w = shapeParams('wide')
  assert.ok(c.mouthOpen < 0.08 && c.vowel === 0)
  assert.ok(h.mouthOpen > 0.16 && h.mouthOpen < 0.46 && h.vowel === 0)
  assert.ok(o.mouthOpen > 0.54 && o.vowel === 0)
  assert.ok(r.mouthOpen > 0.16 && r.vowel < -0.65)
  assert.ok(w.mouthOpen > 0.16 && w.vowel > 0.65)
})

test('phoneme and viseme names map to the five shapes', () => {
  const cases: [string | number, MouthShape][] = [
    ['M', 'closed'], ['B', 'closed'], ['P', 'closed'], ['AA1', 'open'], ['AE', 'open'], ['UW1', 'round'], ['OW0', 'round'], ['W', 'round'],
    ['IY1', 'wide'], ['S', 'wide'], ['F', 'half'], ['SH', 'round'],
    ['sil', 'closed'], ['PP', 'closed'], ['FF', 'half'], ['aa', 'open'], ['O', 'round'], ['U', 'round'], ['I', 'wide'], ['SS', 'wide'], ['viseme_PP', 'closed'],
    [0, 'closed'], [21, 'closed'], [2, 'open'], [7, 'round'], [6, 'wide'], ['21', 'closed'],
    ['m', 'closed'], ['ɑ', 'open'], ['u', 'round'], ['i', 'wide'], ['ʃ', 'round'], ['ə', 'half'], ['aɪ', 'open'],
    ['round', 'round'], ['wide', 'wide'], ['', 'closed'],
  ]
  for (const [name, want] of cases) assert.equal(soundShape(name), want, String(name))
})

// a synthetic envelope: speech in frames [10, 110) and [160, 260), silence between and around
function twoStretches(n = 280) {
  const env = new Float32Array(n)
  for (let i = 0; i < n; i++) if ((i >= 10 && i < 110) || (i >= 160 && i < 260)) env[i] = 0.5 + 0.3 * Math.sin(i / 3)
  return env
}

test('voiced stretches: a silence of 120 ms or more separates them, a shorter one does not', () => {
  const env = twoStretches()
  assert.deepEqual(voicedRuns(env).map((r) => [r.start, r.end]), [[10, 110], [160, 260]])
  env.fill(0, 50, 58)   // an 80 ms stop inside a word
  assert.equal(voicedRuns(env).length, 2)
  // still arriving: the last stretch may go on
  const runs = voicedRuns(env.subarray(0, 200), 200, false)
  assert.equal(runs.length, 2)
  assert.ok(runs[1].open)
})

test('the fit: words share the voiced stretches, the mouth is closed in the silence between them', () => {
  const env = twoStretches(), vowel = new Float32Array(env.length)
  const plan = new LipPlan({ text: 'Hello there, my friend.' })
  const t = plan.track(env, vowel, true)
  for (let i = 110; i < 160; i++) assert.equal(t.open[i], 0, `frame ${i}`)
  for (let i = 0; i < 10; i++) assert.equal(t.open[i], 0)
  // the comma falls in the silence: "my" starts the second stretch, its m closed there
  const my = plan.words.findIndex((w) => w.word === 'my')
  assert.ok(Math.abs(t.starts[my] - 1.6) < 0.011, `my starts at ${t.starts[my]}`)
  assert.equal(t.shape[160], 0)  // closed
  assert.equal(t.open[161], 0)
  // and the words before the comma fill the first stretch
  assert.ok(Math.abs(t.starts[0] - 0.1) < 0.011)
  // somewhere in "hello" / "there" the mouth is open past the half drawing's threshold, and rounds on the o
  assert.ok([...t.open.subarray(10, 110)].some((v) => v > 0.12))
  assert.ok([...t.vowel.subarray(10, 110)].some((v) => v < -0.65))
})

test('the fit: loudness scales the shape, a quiet stretch opens less', () => {
  const env = twoStretches(), quiet = env.map((v, i) => (i >= 160 ? v * 0.15 : v))
  const a = new LipPlan({ text: 'Ah ah, ah ah.' }).track(env, new Float32Array(env.length), true)
  const b = new LipPlan({ text: 'Ah ah, ah ah.' }).track(quiet, new Float32Array(env.length), true)
  const max = (x: Float32Array) => Math.max(...x.subarray(160, 260))
  assert.ok(max(b.open) < max(a.open) * 0.8)
})

test('the fit while the clip is still arriving: words go out at an average pace into the open stretch', () => {
  const env = twoStretches().subarray(0, 200)
  const plan = new LipPlan({ text: 'Hello there, how are you doing, my friend? I missed you today.' })
  const t = plan.track(env, new Float32Array(env.length), false)
  const my = plan.words.findIndex((w) => w.word === 'my'), today = plan.words.findIndex((w) => w.word === 'today')
  assert.ok(Math.abs(t.starts[my] - 1.6) < 0.011, `my at ${t.starts[my]}`)
  assert.ok(Number.isNaN(t.starts[today]), 'a word past what has arrived is not placed yet')
  for (let i = 110; i < 160; i++) assert.equal(t.open[i], 0)
})

test('voiced frames past the last word fall back to the loudness', () => {
  const env = twoStretches(), vowel = new Float32Array(env.length).fill(0.3)
  const t = new LipPlan({ text: 'Ah.' }).track(env, vowel, true)
  const empty = [...t.shape.subarray(160, 260)].every((s) => s < 0) || [...t.shape.subarray(10, 110)].every((s) => s < 0)
  assert.ok(empty, 'one stretch has no word')
  const i = t.shape[200] < 0 ? 200 : 60
  assert.equal(t.open[i], env[i]); assert.ok(Math.abs(t.vowel[i] - 0.3) < 1e-6)
})

test('timings: word timings place each word where they say', () => {
  const env = new Float32Array(150).fill(0.6)
  const plan = new LipPlan({ timings: [{ word: 'hello', start: 0.1, end: 0.5 }, { word: 'mom', start: 0.6, end: 1.0 }] })
  assert.equal(plan.text, 'hello mom')
  const t = plan.track(env, new Float32Array(150), true)
  assert.deepEqual([...t.starts].map((x) => Math.round(x * 100) / 100), [0.1, 0.6])
  assert.equal(t.shape[62], 0)       // m: closed
  assert.equal(t.shape[80], 3)       // o: round
  assert.equal(t.shape[55], -1)      // between the words: nothing said (loudness)
  // with a text as well, the words' starts still come from the timings
  const withText = new LipPlan({ text: 'hello mom', timings: [{ word: 'hello', start: 0.1, end: 0.5 }, { word: 'mom', start: 0.6, end: 1.0 }] })
  assert.equal(withText.track(env, new Float32Array(150), true).shape[62], 0)
})

test('timings: viseme and phoneme timings give their shapes at their times', () => {
  const env = new Float32Array(100).fill(0.6)
  const t = new LipPlan({ timings: [{ viseme: 'PP', start: 0, end: 0.1 }, { viseme: 'aa', start: 0.1, end: 0.3 }, { phoneme: 'UW1', start: 0.3, end: 0.5 },
    { viseme: 21, start: 0.5, end: 0.6 }, { phoneme: 'IY', start: 0.6, end: 0.8 }] }).track(env, new Float32Array(100), true)
  assert.deepEqual([5, 20, 40, 55, 70].map((i) => t.shape[i]), [0, 2, 3, 0, 4])
  assert.equal(t.open[5], 0)
  assert.ok(t.open[20] > 0.54)
  assert.ok(t.vowel[40] < -0.65 && t.vowel[70] > 0.65)
})

test('timings: a character alignment gives each letter group its own letters\' times', () => {
  const text = 'Hi mom'
  const timings = { characters: [...text], character_start_times_seconds: [...text].map((_, i) => 0.1 * i), character_end_times_seconds: [...text].map((_, i) => 0.1 * i + 0.1) }
  const plan = new LipPlan({ timings })
  assert.equal(plan.text, text)
  const t = plan.track(new Float32Array(80).fill(0.6), new Float32Array(80), true)
  assert.equal(t.shape[35], 0)   // the first m (0.3-0.4)
  assert.equal(t.shape[45], 3)   // o (0.4-0.5)
  assert.equal(t.shape[55], 0)   // the last m
  assert.ok(Math.abs(t.starts[1] - 0.3) < 1e-6)
  const shapes = timedShapes(timings)!.shapes
  assert.ok(shapes.every((s) => s.end > s.start))
})

test('nothing to go on: an empty plan', () => {
  assert.ok(new LipPlan({}).empty)
  assert.ok(new LipPlan({ text: '...' }).empty)
  assert.ok(!new LipPlan({ text: 'hi' }).empty)
  assert.equal(timedShapes([]), null)
  const p = new LipPlan({ text: 'Hello' })
  p.append(' there')
  assert.equal(p.words.length, 2)
})
