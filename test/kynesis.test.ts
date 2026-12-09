// What is Kynesis's own and pure: when a beat falls, which zone a point is in, the tags and the tool calls of the
// control layer, and the light a room gives. No browser, no data folder: synthetic anchors and a fake stage.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { beatTime, pickLine, zoneAt, type Beat, type ZoneAnchors } from '../src/persona'
import { LOOKS, fromToolCall, parseTags, perform, runBeats, systemPrompt, toolSchema, type ControlStage } from '../src/control'
import { roomTint } from '../src/room'

const near = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} is not ${b}`)

describe('beats', () => {
  const text = 'Rolling the dice. Natural twenty! Ha! Roll again!'
  it('seconds stay seconds, never negative', () => {
    assert.equal(beatTime({ at: 1.5 }, text, 7), 1.5)
    assert.equal(beatTime({ at: -2 }, text, 7), 0)
    assert.equal(beatTime({}, text, 7), 0)
    assert.equal(beatTime({ at: NaN }, text, 7), 0)
  })
  it('word: falls where the word stands in the text, case aside, plus its offset', () => {
    const i = text.indexOf('twenty')
    near(beatTime({ at: 'word:twenty' }, text, 7), (i / text.length) * 7 * 0.95)
    near(beatTime({ at: 'word:TWENTY+0.2' }, text, 7), (i / text.length) * 7 * 0.95 + 0.2)
    assert.ok(beatTime({ at: 'word:again' }, text, 7) > beatTime({ at: 'word:Ha' }, text, 7))
  })
  it('a word that is not said, and text that is not a word:, fall at the start', () => {
    assert.equal(beatTime({ at: 'word:unicorn' }, text, 7), 0)
    assert.equal(beatTime({ at: 'word:unicorn+0.5' }, text, 7), 0.5)
    assert.equal(beatTime({ at: 'soon' }, text, 7), 0)
    assert.equal(beatTime({ at: 'word:x' }, '', 7), 0)
  })
  it('pos is a share of the clip and wins over at', () => {
    near(beatTime({ pos: 0.5, at: 6 }, text, 4), 0.5 * 4 * 0.95)
    assert.equal(beatTime({ pos: 7 }, text, 4), 4 * 0.95)
    assert.equal(beatTime({ pos: -1 }, text, 4), 0)
  })
  it('lines are not repeated twice running', () => {
    assert.equal(pickLine(['a', 'b', 'c'], undefined, 0), 0)
    assert.equal(pickLine(['a', 'b', 'c'], 0, 0), 1)
    assert.equal(pickLine(['a', 'b', 'c'], 2, 0.99), 0)
    assert.equal(pickLine(['a'], 0, 0.5), 0)
  })
})

describe('touch zones', () => {
  // a standing figure on a 1000 x 2000 canvas: head at the top, hips at 1000, hem at 1150, ground at 1950
  const A: ZoneAnchors = {
    head: { cx: 500, cy: 300, rx: 100, ry: 130 }, chest: { cx: 500, cy: 650, rx: 180, ry: 90 }, neck_y: 440, bottom_y: 2000,
    body: { hip_r: [420, 1000], ground_y: 1950, hem_y: 1150, hem_x: [330, 670] },
  }
  const all = { head: {}, body: {}, legs: {}, skirt: {}, wings: {} }
  it('head, body, skirt, legs, wings, nothing', () => {
    assert.equal(zoneAt({ x: 500, y: 300 }, A, all), 'head')
    assert.equal(zoneAt({ x: 500, y: 600 }, A, all), 'body')
    assert.equal(zoneAt({ x: 500, y: 1050 }, A, all), 'skirt')
    assert.equal(zoneAt({ x: 450, y: 1500 }, A, all), 'legs')
    assert.equal(zoneAt({ x: 900, y: 700 }, A, all), 'wings')
    assert.equal(zoneAt({ x: 990, y: 1990 }, A, all), null)
    assert.equal(zoneAt({ x: 5, y: 5 }, A, all), null)
  })
  it('only the zones a persona defines answer; legs fall back to body', () => {
    assert.equal(zoneAt({ x: 500, y: 300 }, A, { body: {} }), null)
    assert.equal(zoneAt({ x: 450, y: 1500 }, A, { body: {} }), 'body')
    assert.equal(zoneAt({ x: 450, y: 1500 }, A, { head: {} }), null)
    assert.equal(zoneAt({ x: 500, y: 1050 }, A, { body: {}, legs: {} }), 'legs', 'no skirt zone: the hem area is legs')
    assert.equal(zoneAt({ x: 900, y: 700 }, A, { head: {}, body: {} }), null)
  })
  it('a package with a head only still has a body column', () => {
    const bare: ZoneAnchors = { head: { cx: 500, cy: 300, rx: 100, ry: 130 } }
    assert.equal(zoneAt({ x: 500, y: 300 }, bare, all), 'head')
    assert.equal(zoneAt({ x: 500, y: 520 }, bare, all), 'body')
  })
})

/** a stage as the control layer sees it, recording what it is told */
function fake(): ControlStage & { did: Beat[]; spoke: unknown[] } {
  const s = {
    expressions: ['smile', 'shy', 'angry'], actions: ['nod', 'shake', 'tilt', 'shy', 'hop', 'jump'], persona: { name: 'Vera' },
    did: [] as Beat[], spoke: [] as unknown[],
    beat(b: Beat) { s.did.push(b) },
    async speak(audio: unknown, o?: unknown) { s.spoke.push([audio, o]) },
  }
  return s
}

describe('control: tags', () => {
  it('tags become beats at their place, and the text comes out clean', () => {
    const p = parseTags('[smile] Hi there! [jump] Look at that. [look left]', fake())
    assert.equal(p.text, 'Hi there! Look at that.')
    assert.deepEqual(p.unknown, [])
    assert.equal(p.beats.length, 3)
    assert.equal(p.beats[0].mood, 'smile'); assert.equal(p.beats[0].pos, 0)
    assert.equal(p.beats[1].do, 'jump'); assert.ok(p.beats[1].pos! > 0.3 && p.beats[1].pos! < 0.6)
    assert.deepEqual(p.beats[2].look, LOOKS.left); assert.ok(p.beats[2].pos! > 0.9)
  })
  it('only this persona\'s expressions are tags; the rest are removed and listed', () => {
    const p = parseTags('[cry] Oh. [Smile] [dance] Fine. [neutral]', fake())
    assert.equal(p.text, 'Oh. Fine.')
    assert.deepEqual(p.unknown, ['cry', 'dance'])
    assert.equal(p.beats[0].mood, 'smile')
    assert.equal(p.beats[1].mood, null)
  })
  it('a word that is both an expression and an action is the expression', () => {
    assert.equal(parseTags('[shy] um', fake()).beats[0].mood, 'shy')
    assert.equal(parseTags('[shy] um', { expressions: [], actions: ['shy'] }).beats[0].do, 'shy')
  })
  it('text with no tags, brackets that are not tags', () => {
    const p = parseTags('Array[3] is [x] and [ 12 ] stays.', fake())
    assert.equal(p.beats.length, 0)
    assert.deepEqual(p.unknown, [])
    assert.equal(p.text, 'Array[3] is [x] and [ 12 ] stays.')
  })
  it('the prompt names exactly what the stage has', () => {
    const s = systemPrompt(fake())
    for (const t of ['[smile]', '[angry]', '[jump]', '[look left]', '[neutral]']) assert.ok(s.includes(t), t)
    assert.ok(!s.includes('[cry]'))
  })
})

describe('control: tool calls', () => {
  it('the schema carries the persona\'s own lists', () => {
    const t = toolSchema(fake())
    const item = t.function.parameters.properties.actions.items.properties
    assert.equal(t.function.name, 'avatar')
    assert.ok(t.function.description.includes('Vera'))
    assert.deepEqual(item.emote.enum, ['smile', 'shy', 'angry', 'neutral'])
    assert.deepEqual(item.do.enum, ['nod', 'shake', 'tilt', 'shy', 'hop', 'jump'])
    assert.ok(item.look.enum.includes('left'))
  })
  it('a call becomes beats; JSON text too; nonsense is skipped', () => {
    const beats = fromToolCall({ actions: [{ emote: 'smile', hold: 3 }, { do: 'jump', at: 0.4, power: 0.5 }, { look: 'up' }, { emote: 'neutral' }, { nothing: 1 }, null] })
    assert.deepEqual(beats, [{ mood: 'smile', hold: 3 }, { at: 0.4, do: 'jump', power: 0.5 }, { look: LOOKS.up }, { mood: null }])
    assert.deepEqual(fromToolCall('{"actions":[{"do":"nod"}]}'), [{ do: 'nod' }])
    assert.deepEqual(fromToolCall({}), [])
    assert.deepEqual(fromToolCall(null), [])
    assert.throws(() => fromToolCall('not json'))
  })
})

describe('control: acting', () => {
  it('without audio the beats are spread over the given time', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const s = fake()
    const p = parseTags('[smile] One two three four. [nod] Five.', s)
    perform(s, p, null, 2)
    assert.equal(s.did.length, 0)
    t.mock.timers.tick(0); assert.equal(s.did.length, 1, 'the tag at the start acts at once')
    t.mock.timers.tick(1000); assert.equal(s.did.length, 1)
    t.mock.timers.tick(1000); assert.equal(s.did.length, 2)
    assert.equal(s.did[1].do, 'nod')
  })
  it('its cancel drops what has not happened', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const s = fake()
    const cancel = perform(s, parseTags('Wait. [jump]', s), null, 2)
    cancel(); t.mock.timers.tick(5000)
    assert.equal(s.did.length, 0)
  })
  it('with audio the stage speaks it, with the text and the beats', () => {
    const s = fake(), p = parseTags('[smile] Hi.', s)
    perform(s, p, 'https://voice.example/a.ogg')
    assert.equal(s.spoke.length, 1)
    assert.deepEqual(s.spoke[0], ['https://voice.example/a.ogg', { text: 'Hi.', beats: p.beats, seconds: undefined }])
    assert.equal(s.did.length, 0)
  })
  it('a tool call\'s beats run at their seconds', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const s = fake()
    runBeats(s, fromToolCall({ actions: [{ emote: 'angry' }, { do: 'shake', at: 1 }] }))
    t.mock.timers.tick(0); assert.equal(s.did.length, 1)
    t.mock.timers.tick(1000); assert.equal(s.did.length, 2)
  })
})

describe('the light a room gives', () => {
  it('as painted: the light\'s own colour at full level', () => {
    const [r, g, b] = roomTint([0.2, 0.15, 0.1], [0.2, 0.15, 0.1], 1, 1)
    near(r, 1); assert.ok(g < r && b < g, 'a warm room tints warm')
  })
  it('lamps out: darker, and the colour is the unlit room\'s', () => {
    const lit = roomTint([0.1, 0.1, 0.2], [0.4, 0.3, 0.1], 1, 1), out = roomTint([0.1, 0.1, 0.2], [0.4, 0.3, 0.1], 1, 0)
    assert.ok(Math.max(...out) < Math.max(...lit))
    assert.ok(out[2] > out[0], 'blue without its warm lamps')
  })
  it('never brighter than a quarter over as painted, never negative, no division by nothing', () => {
    assert.ok(Math.max(...roomTint([0.2, 0.2, 0.2], [0.2, 0.2, 0.2], 1.5, 1.5)) <= 1.25 + 1e-9)
    assert.deepEqual(roomTint([0, 0, 0], [0, 0, 0], 1, 1).map((v) => Number.isFinite(v)), [true, true, true])
    assert.ok(roomTint([0.2, 0.2, 0.2], [-0.1, -0.1, -0.1], 0, 1).every((v) => v >= 0))
  })
})
