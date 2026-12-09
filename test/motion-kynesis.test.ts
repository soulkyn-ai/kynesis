// Kynesis's motion work, the parts that are pure: the jump's curve, how far a body's acceleration throws a soft mass,
// the idle life's scheduler (the same seed gives the same life), a tag's strength, and the lamp's gain on a character.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { JUMP, jumpY, ActionPlayer } from '../src/runtime/actions'
import { Life, LIFE_STYLES, seeded } from '../src/runtime/life'
import { LIGHT_MAX, SHADE_MAX, lampStrength, lightGain, lightShade } from '../src/light'
import { parseTags } from '../src/control'
import { MOOD_FULL, MOOD_HINTS, MoodHint, moodPlan } from '../src/mood'
import { THROW_REACH } from '../src/runtime/parts'

describe('the jump', () => {
  it('crouches, flies on a parabola to its height, lands and gives', () => {
    assert.ok(Math.abs(jumpY(0)) < 1e-12)
    assert.ok(jumpY(JUMP.up / 2) < -JUMP.crouch * 0.99)                       // the deepest crouch, half way to takeoff
    const top = (JUMP.up + JUMP.land) / 2
    assert.ok(Math.abs(jumpY(top) - JUMP.height) < 1e-9)
    assert.ok(Math.abs(jumpY(top - 0.1) - jumpY(top + 0.1)) < 1e-9)           // symmetric about the top
    assert.ok(jumpY(JUMP.land + 0.05) < 0)                                    // the landing dips below the ground line
    assert.ok(Math.abs(jumpY(JUMP.land + 0.9)) < 1e-3)                        // and comes to rest
  })
  it('leaves and lands at speed: that is what the springs feel', () => {
    const v = (t: number) => (jumpY(t + 1e-4) - jumpY(t - 1e-4)) / 2e-4
    assert.ok(v(JUMP.up + 0.01) > 0.9 && v(JUMP.land - 0.01) < -0.9)          // shares of the picture's height a second
  })
  it('a half-body picture gets a third of the height and no landing dip', () => {
    const top = (JUMP.up + JUMP.land) / 2
    assert.ok(Math.abs(jumpY(top, false) - JUMP.height / 3) < 1e-9)
    assert.equal(jumpY(JUMP.land + 0.05, false), 0)
  })
  it('plays as an action, scaled by its strength up to 1.5, and ends', () => {
    const A = new ActionPlayer()
    A.grounded = true
    A.play('jump', 9)
    let hi = 0
    for (let i = 0; i < 90; i++) { A.update(1 / 60); hi = Math.max(hi, A.y) }
    assert.ok(Math.abs(hi - JUMP.height * 1.5) < 0.004)
    assert.equal(A.busy, false)
  })
})

describe('a soft mass under a jump', () => {
  it('the throw is bounded: a mass is held within THROW_REACH of its reach however hard the body accelerates', () => {
    // the mass's spring: x'' = -w²x - 2zw x' + drive * softLimit(a, cap), cap = THROW_REACH * max * w² / drive
    const hz = 2.3, damp = 0.26, drive = 1.7, max = 26, w = 2 * Math.PI * hz, cap = (THROW_REACH * max * w * w) / drive
    const soft = (v: number, m: number) => m * Math.tanh(v / m)
    for (const a of [500, 5000, 50000, 5e6]) {
      let x = 0, u = 0
      for (let i = 0; i < 2400; i++) { const h = 1 / 1200; u += (-w * w * x - 2 * damp * w * u + drive * soft(a, cap)) * h; x += u * h }
      assert.ok(x <= THROW_REACH * max + 0.05, `held at ${x} for ${a}`)   // settled, two seconds on
    }
    // and a small acceleration passes as it is (within 2 %)
    assert.ok(Math.abs(soft(cap * 0.2, cap) / (cap * 0.2) - 1) < 0.02)
  })
})

describe('idle life', () => {
  const run = (seed: number, style: keyof typeof LIFE_STYLES, seconds = 120, quiet = false) => {
    const L = new Life(style, seed), out: number[] = []
    let peak = { bodyZ: 0, angleZ: 0, breath: 0, brow: 0, lid: 0, eye: 0 }
    for (let i = 0; i < seconds * 60; i++) {
      const o = L.update(1 / 60, quiet)
      out.push(o.bodyZ ?? 0, o.angleZ ?? 0, o.breath ?? 0, o.browLY ?? 0)
      peak = { bodyZ: Math.max(peak.bodyZ, Math.abs(o.bodyZ ?? 0)), angleZ: Math.max(peak.angleZ, Math.abs(o.angleZ ?? 0)), breath: Math.max(peak.breath, o.breath ?? 0),
        brow: Math.max(peak.brow, Math.abs(o.browLY ?? 0), Math.abs(o.browRY ?? 0)), lid: Math.max(peak.lid, -(o.eyeLOpen ?? 0)),
        eye: Math.max(peak.eye, Math.abs((o as Record<string, number>).eyeBallX ?? 0), Math.abs((o as Record<string, number>).eyeBallY ?? 0)) }
    }
    return { L, out, peak }
  }
  it('the same seed gives the same life, another seed another', () => {
    assert.deepEqual(run(7, 'calm').out, run(7, 'calm').out)
    assert.notDeepEqual(run(7, 'calm').out, run(8, 'calm').out)
    assert.deepEqual(run(7, 'calm').L.log, run(7, 'calm').L.log)
  })
  it('everything happens within two minutes, and nothing at fixed intervals', () => {
    const { L } = run(3, 'lively')
    for (const k of ['shift', 'tilt', 'breath', 'brow', 'lid']) assert.ok(L.log.some(([n]) => n === k), `no ${k}`)
    const shifts = L.log.filter(([n]) => n === 'shift').map(([, t]) => t), gaps = shifts.slice(1).map((t, i) => t - shifts[i])
    assert.ok(gaps.length >= 4 && Math.max(...gaps) - Math.min(...gaps) > 2 && new Set(gaps.map((g) => g.toFixed(1))).size >= gaps.length / 2)
  })
  it('stays within its style, and never touches the gaze', () => {
    for (const name of ['calm', 'lively', 'shy', 'stern'] as const) {
      const S = LIFE_STYLES[name], { peak } = run(11, name, 240)
      assert.ok(peak.bodyZ <= S.shift * 1.15 + 1e-6, `${name} leans ${peak.bodyZ}`)   // the spring overshoots a little
      assert.ok(peak.angleZ <= S.tilt + S.shift * 0.6 + 1e-6 && peak.breath <= S.breath + 1e-6 && peak.brow <= S.brow + 1e-6 && peak.lid <= S.lid + 1e-6)
      assert.equal(peak.eye, 0)
    }
    assert.ok(run(5, 'lively', 240).L.log.length > run(5, 'stern', 240).L.log.length * 2)
  })
  it('while the character is busy no event starts and what shows fades; reduced motion adds nothing', () => {
    const q = run(9, 'lively', 60, true)
    assert.equal(q.L.log.length, 0)
    assert.equal(q.peak.brow, 0)
    const L = new Life('lively', 9)
    L.reduced = true
    for (let i = 0; i < 600; i++) assert.deepEqual(L.update(1 / 60), {})
  })
  it('the generator is the same everywhere', () => {
    const r = seeded(1)
    assert.deepEqual([r(), r(), r()].map((v) => v.toFixed(6)), ['0.627074', '0.002736', '0.527447'])
  })
})

describe('a tag with a strength', () => {
  const stage = { expressions: ['smile', 'angry'], actions: ['nod', 'jump'] }
  it('[smile 0.5] shows the smile at half strength; without a number, fully', () => {
    const p = parseTags('[smile 0.5] Hi. [angry] No. [jump .8] Up!', stage)
    assert.equal(p.text, 'Hi. No. Up!')
    assert.equal(p.beats[0].mood, 'smile'); assert.equal(p.beats[0].strength, 0.5)
    assert.equal(p.beats[1].mood, 'angry'); assert.equal(p.beats[1].strength, undefined)
    assert.equal(p.beats[2].do, 'jump'); assert.equal(p.beats[2].power, 0.8)
    assert.deepEqual(p.unknown, [])
  })
  it('a number that is not a strength leaves the tag unknown, and the text clean', () => {
    const p = parseTags('[smile 7] Hi.', stage)
    assert.equal(p.text, '[smile 7] Hi.')
    assert.equal(p.beats.length, 0)
  })
})

describe('the lamp on a character', () => {
  it('is strongest at the lamp, falls off across the figure, and never burns', () => {
    assert.ok(Math.abs(lightGain(0, 1) - LIGHT_MAX) < 1e-9)
    assert.ok(lightGain(0.3, 1) > lightGain(0.6, 1) && lightGain(0.6, 1) > lightGain(1.2, 1))
    assert.ok(lightGain(0, 99) <= LIGHT_MAX && lightGain(0, -1) === 0)
    assert.ok(lightGain(1.2, 1) < 0.01)
  })
  it('shades the far side a little, the near side not at all', () => {
    assert.equal(lightShade(0.2, 1), 0)
    assert.ok(Math.abs(lightShade(1.5, 1) - SHADE_MAX) < 1e-9)
  })
  it('a room slider at 4 is not four times a slider at 1', () => {
    assert.equal(lampStrength(0), 0)
    assert.ok(lampStrength(4) < 1 && lampStrength(4) / lampStrength(1) < 2.3)
  })
})

describe("an expression's strength", () => {
  it('is a hint below the switch and the whole redrawn face from it up, never a half-shown face', () => {
    assert.deepEqual(moodPlan(0), { face: 0, hint: 0 })
    assert.deepEqual(moodPlan(0.25), { face: 0, hint: 0.5 })
    assert.equal(moodPlan(MOOD_FULL - 1e-9).face, 0)
    assert.deepEqual(moodPlan(MOOD_FULL), { face: 1, hint: 0.4 })
    assert.deepEqual(moodPlan(1), { face: 1, hint: 0.4 })
    assert.deepEqual(moodPlan(NaN), { face: 1, hint: 0.4 })
    let was = -1
    for (let s = 0; s < MOOD_FULL; s += 0.05) { const h = moodPlan(s).hint; assert.ok(h > was); was = h }
  })
  it('the hint eases in over a few frames and out again, and one mood hands over to the next', () => {
    const H = new MoodHint(), brow = MOOD_HINTS.angry.browLY!
    H.set('angry', 1)
    const first = H.update(1 / 60).browLY!
    assert.ok(first < 0 && first > brow * 0.2)
    for (let i = 0; i < 90; i++) H.update(1 / 60)
    assert.ok(Math.abs(H.update(1 / 60).browLY! - brow) < 0.01)
    H.set('surprised', 1)
    const mid = H.update(1 / 60).browLY!
    assert.ok(mid > brow && mid < MOOD_HINTS.surprised.browLY!)
    H.set(null, 0)
    for (let i = 0; i < 120; i++) H.update(1 / 60)
    assert.deepEqual(H.update(1 / 60), {})
  })
  it('a mood without a hint shows nothing below the switch', () => {
    const H = new MoodHint()
    H.set('smug', 1)
    assert.deepEqual(H.update(1 / 60), {})
  })
})
