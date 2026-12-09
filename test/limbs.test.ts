// Limbs (rig["x-limbs"]): what the loader takes and leaves out, where a posed arm and wing put their points, and the
// actions' springs. Pure maths: no canvas.
import test from 'node:test'
import assert from 'node:assert/strict'
import { ARM_ACTIONS, FALLBACK_TURN, LEAD_TURN, POSE_LEAD, LimbRig, actionPose, armOffset, poseAt, poseLength, readLimbs, readPoses, wingOffset,
  type Limb, type PoseFrame, type Pt } from '../src/runtime/limbs'

const layers = [{ id: 'body', group: 'body' }, { id: 'arm_L', group: 'body' }, { id: 'arm_R', group: 'body' },
  { id: 'wing_L', group: 'body' }, { id: 'face', group: 'head' }]
const armL = { id: 'arm_L', kind: 'arm', layer: 'arm_L', shoulder: [400, 500], elbow: [380, 800], wrist: [360, 1100] }
const armR = { id: 'arm_R', kind: 'arm', layer: 'arm_R', shoulder: [600, 500], elbow: [620, 800], wrist: [640, 1100] }
const wingL = { id: 'wing_L', kind: 'wing', layer: 'wing_L', root: [450, 600], tip: [100, 900] }
const read = (raw: unknown) => readLimbs(raw, layers, 500)

test('readLimbs: valid limbs are read, each on its side', () => {
  const { limbs, skipped } = read([armL, armR, wingL])
  assert.deepEqual(skipped, [])
  assert.deepEqual(limbs.map((l) => [l.id, l.kind, l.side]), [['arm_L', 'arm', -1], ['arm_R', 'arm', 1], ['wing_L', 'wing', -1]])
  assert.ok(Math.abs(limbs[0].len - (Math.hypot(20, 300) * 2)) < 1e-6)
})

test('readLimbs: nothing listed is no limbs, and a field that is not a list is said', () => {
  assert.deepEqual(read(undefined), { limbs: [], skipped: [] })
  assert.equal(read({}).skipped.length, 1)
})

test('readLimbs: a limb that is not valid is left out alone, with its reason', () => {
  const bad = [
    { ...armL, id: '9x' },                                   // not an id
    armR,                                                    // a good one among them
    { ...armL, kind: 'tail' },                               // a kind this player does not know
    { ...armL, layer: 'nope' },                              // no such layer
    { ...armL, id: 'h', layer: 'face' },                     // not a body layer
    { ...armL, id: 'e', elbow: undefined },                  // a joint missing
    { ...armL, id: 'z', elbow: [400, 502] },                 // joints on top of each other
    { ...wingL, id: 'w', tip: ['a', 2] },                    // not numbers
  ]
  const { limbs, skipped } = read(bad)
  assert.deepEqual(limbs.map((l) => l.id), ['arm_R'])
  assert.equal(skipped.length, 7)
  assert.ok(skipped.every((s) => s.startsWith('x-limbs[')))
  const more = read([null, armR, { ...armR, id: 'again' }, { ...armL, id: 'arm_R' }])   // not an object; a layer taken; an id taken
  assert.deepEqual(more.limbs.map((l) => l.id), ['arm_R'])
  assert.equal(more.skipped.length, 3)
})

test('readLimbs: only the first eight are played', () => {
  const many = Array.from({ length: 10 }, (_, i) => ({ ...armL, id: `a${i}` }))
  const { limbs, skipped } = read(many)
  assert.equal(limbs.length, 1)   // one layer, one limb: the rest name a layer that is taken
  assert.ok(skipped.some((s) => s.includes('first 8')))
})

const L = read([armL, armR, wingL]).limbs as Limb[]
const o: Pt = [0, 0]
const at = (l: Limb, a: number, b: number, p: Pt): Pt => { armOffset(l, a, b, p[0], p[1], o); return [p[0] + o[0], p[1] + o[1]] }

test('armOffset: at rest nothing moves', () => {
  for (const p of [[400, 500], [380, 800], [360, 1100], [300, 700]] as Pt[]) assert.deepEqual(at(L[0], 0, 0, p), p)
})

test('armOffset: the shoulder stays, the cap above it stays, the wrist goes round', () => {
  const a = Math.PI / 2
  assert.deepEqual(at(L[0], a, 0, [400, 500]).map(Math.round), [400, 500])       // the pivot
  const cap = at(L[0], a, 0, [401, 440])                                        // above the shoulder: under the body, it stays
  assert.ok(Math.hypot(cap[0] - 401, cap[1] - 440) < 1e-9)
  const w = at(L[0], a, 0, [360, 1100])                                         // a quarter turn: the hanging arm lies level
  assert.ok(Math.abs(w[1] - (500 - 40)) < 1e-6 && Math.abs(w[0] - (400 - 600)) < 1e-6, `${w}`)
})

test('armOffset: a positive turn takes a hanging arm toward -x and up (outward for an arm on the left)', () => {
  const w = at(L[0], 0.5, 0, [360, 1100])
  assert.ok(w[0] < 360 && w[1] < 1100)
})

test('armOffset: the elbow bends the forearm only, the same way round', () => {
  const up = at(L[0], 0, 1, [390, 650])           // on the upper arm, clear of the elbow's band
  assert.deepEqual(up, [390, 650])
  const w0 = at(L[0], 0, 0, [360, 1100]), w1 = at(L[0], 0, 1, [360, 1100])
  assert.ok(w1[0] < w0[0] && w1[1] < w0[1])      // the hand goes out and up
  // ... and keeps its distance to the elbow
  assert.ok(Math.abs(Math.hypot(w1[0] - 380, w1[1] - 800) - Math.hypot(360 - 380, 1100 - 800)) < 1e-6)
})

test('LimbRig: outward is away from the body on both sides', () => {
  const rig = new LimbRig(L)
  rig.act('raise')
  for (let i = 0; i < 60; i++) rig.step(1 / 60, i / 60, 0.5, (_l, out) => { out[0] = 0; out[1] = 0 })
  const p: Pt = [0, 0]
  rig.offset(0, 360, 1100, p); assert.ok(p[0] < 0 && p[1] < 0, 'the arm on the left goes left and up')
  rig.offset(1, 640, 1100, p); assert.ok(p[0] > 0 && p[1] < 0, 'the arm on the right goes right and up')
  assert.ok(rig.poseOf(0).raise > 0.4 && rig.poseOf(0).raise <= FALLBACK_TURN + 0.1, 'without a pose the arm only hints at the gesture')
})

test('LimbRig: an action ends, and the limbs come back to rest', () => {
  const rig = new LimbRig(L)
  assert.equal(rig.act('wave'), true)
  let peak = 0
  for (let i = 0; i < 60 * 5; i++) {
    rig.step(1 / 60, i / 60, 0.5, (_l, out) => { out[0] = 0; out[1] = 0 })
    peak = Math.max(peak, rig.poseOf(1).bend)
    assert.ok(rig.poseOf(1).raise <= FALLBACK_TURN + 0.1 && rig.poseOf(1).bend <= FALLBACK_TURN + 0.1)
  }
  assert.ok(peak > 0.4, 'the waving arm (the one on the right) folds its forearm a little')
  assert.equal(rig.busy, false)
  assert.ok(Math.abs(rig.poseOf(1).raise) < 0.05 && Math.abs(rig.poseOf(1).bend) < 0.05)
})

test('LimbRig: only the actions its limbs can play', () => {
  const arms = new LimbRig(L.filter((l) => l.kind === 'arm')), wings = new LimbRig(L.filter((l) => l.kind === 'wing'))
  assert.deepEqual(arms.actions, [...ARM_ACTIONS])
  assert.deepEqual(wings.actions, ['flap'])
  assert.equal(arms.act('flap'), false)
  assert.equal(wings.act('wave'), false)
  assert.equal(wings.act('flap'), true)
})

test('LimbRig: a jolt of the pivot does not throw the limb past its limits, and it settles', () => {
  const rig = new LimbRig(L)
  for (let i = 0; i < 240; i++) rig.step(1 / 60, i / 60, 0.5, (_l, out) => { out[0] = i === 30 ? 5000 : 0; out[1] = i === 31 ? -5000 : 0 })
  for (let i = 0; i < 3; i++) {
    const q = rig.poseOf(i)
    assert.ok(Number.isFinite(q.raise) && Number.isFinite(q.bend))
    assert.ok(Math.abs(q.raise) < 0.2 && Math.abs(q.bend) < 0.2, `limb ${i} settled: ${q.raise}, ${q.bend}`)
  }
})

test('wingOffset: the root stays, the tip moves most, and the same turn lifts the tip of a wing on the left', () => {
  const w = L[2]
  wingOffset(w, 0.3, 0, 450, 600, o); assert.deepEqual(o, [0, 0])
  wingOffset(w, 0.3, 0, 100, 900, o)
  const tip = Math.hypot(o[0], o[1])
  assert.ok(o[1] < 0, 'the tip goes up')
  wingOffset(w, 0.3, 0, 300, 730, o)
  assert.ok(Math.hypot(o[0], o[1]) < tip)
  wingOffset(w, 0, 0.3, 100, 900, o); assert.ok(o[1] < 0, 'the curl lifts the tip too')
})

test('actionPose: every action starts and ends at rest', () => {
  const q = { raise: 1, bend: 1, lift: 1 }
  for (const id of ['wave', 'raise', 'shrug', 'flap', 'flare'] as const) for (const kind of ['arm', 'wing'] as const) {
    actionPose(id, 0, kind, true, q); assert.deepEqual(q, { raise: 0, bend: 0, lift: 0 }, `${id} ${kind} at 0`)
    actionPose(id, 10, kind, true, q); assert.ok(Math.abs(q.raise) < 1e-9 && Math.abs(q.bend) < 1e-9 && Math.abs(q.lift) < 1e-9, `${id} ${kind} at the end`)
  }
})

// ── poses (rig["x-poses"]) ──
const poseLayers = [...layers, { id: 'pose_wave_a', group: 'body' }, { id: 'pose_wave_b', group: 'body' }, { id: 'pose_raise', group: 'body' },
  { id: 'pose_raise_over', group: 'body' }]
const wave = { id: 'wave', frames: ['pose_wave_a', 'pose_wave_b'], hz: 3, hold: 1.2, hides: ['body', 'arm_L', 'arm_R'], arms: ['arm_R'] }
const raise = { id: 'raise', frames: [['pose_raise', 'pose_raise_over']], hides: ['body', 'arm_L', 'arm_R'] }
const still = (_l: Limb, out: Pt) => { out[0] = 0; out[1] = 0 }

test('readPoses: valid poses are read, a frame being one layer or several', () => {
  const { poses, skipped } = readPoses([wave, raise], poseLayers)
  assert.deepEqual(skipped, [])
  assert.deepEqual(poses[0].frames, [['pose_wave_a'], ['pose_wave_b']])
  assert.deepEqual(poses[1].frames, [['pose_raise', 'pose_raise_over']])
  assert.deepEqual([poses[1].hz, poses[1].hold], [1.6, 1.6])   // the defaults
  assert.deepEqual(poses[1].arms, ['body', 'arm_L', 'arm_R'], 'no arms listed: every hidden layer that is an arm lifts')
})

test('readPoses: nothing listed is no poses; a pose that is not valid is left out alone, with its reason', () => {
  assert.deepEqual(readPoses(undefined, poseLayers), { poses: [], skipped: [] })
  assert.equal(readPoses({}, poseLayers).skipped.length, 1)
  const bad = [
    { ...wave, id: 'dance' },                        // not an action a pose plays
    raise,                                           // a good one among them
    { ...raise },                                    // the same action twice
    { ...wave, frames: [] },                         // no drawing
    { ...wave, frames: ['nope'] },                   // no such layer
    { ...wave, id: 'shrug', frames: ['face'] },      // not a body layer
    { ...wave, id: 'shrug', hides: ['pose_wave_a'] },  // hides its own drawing
    { ...wave, id: 'shrug', hz: 0 },
  ]
  const { poses, skipped } = readPoses(bad, poseLayers)
  assert.deepEqual(poses.map((p) => p.id), ['raise'])
  assert.equal(skipped.length, 7)
  assert.equal(readPoses([{ ...wave, hold: 60 }, null], poseLayers).skipped.length, 2)
  assert.ok(skipped.every((s) => s.startsWith('x-poses[')))
})

test('poseAt: fades in over the body, holds with its drawings alternating, and goes out the same way', () => {
  const p = readPoses([wave], poseLayers).poses[0], f = {} as PoseFrame, end = poseLength(p)
  assert.ok(Math.abs(end - (1.2 + 2 * POSE_LEAD)) < 1e-9)
  poseAt(p, 0, f); assert.deepEqual([f.frame, f.show, f.arms, f.rest, f.done], [0, 0, 1, true, false])
  poseAt(p, POSE_LEAD / 2, f)
  assert.ok(Math.abs(f.show - 0.5) < 1e-9 && Math.abs(f.arms - 0.5) < 1e-9 && f.rest, 'half way in: the body is still drawn under the drawing')
  assert.equal(f.frame, 0)
  poseAt(p, POSE_LEAD, f); assert.deepEqual([f.frame, f.show, f.arms, f.rest, f.lift], [0, 1, 0, false, 1])
  // 3 cycles a second, two drawings: a new drawing every sixth of a second
  const seen: number[] = []
  for (let k = 0; k < 7; k++) { poseAt(p, POSE_LEAD + (k + 0.5) / 6, f); seen.push(f.frame); assert.equal(f.show, 1) }
  assert.deepEqual(seen, [0, 1, 0, 1, 0, 1, 0])
  // between two drawings: the next comes in over the first, then the first goes out; one of them is always whole
  poseAt(p, POSE_LEAD + 0.55 / 6, f); assert.ok(f.w[0] === 1 && f.w[1] > 0 && f.w[1] < 1, 'the second drawing is coming in over the first')
  poseAt(p, POSE_LEAD + 0.9 / 6, f); assert.ok(f.w[1] === 1 && f.w[0] > 0 && f.w[0] < 1 && f.frame === 1, 'the first is going out from under the second')
  for (let k = 0; k < 200; k++) { poseAt(p, POSE_LEAD + (k / 200) * 1.2, f); assert.ok(Math.max(f.w[0], f.w[1]) === 1, 'never two half-shown bodies') }
  poseAt(p, end - POSE_LEAD - 0.01, f); assert.equal(f.frame, 0, 'it ends on its first drawing')
  poseAt(p, end - POSE_LEAD / 2, f); assert.ok(f.rest && Math.abs(f.show - 0.5) < 1e-6 && f.frame === 0)
  poseAt(p, end, f); assert.deepEqual([f.frame, f.show, f.arms, f.rest, f.done], [-1, 0, 1, true, true])
  poseAt(p, -1, f); assert.equal(f.done, false)
})

test('LimbRig: with a pose the gesture is a swap, and the arm turns no further than the lead-in', () => {
  const rig = new LimbRig(L, readPoses([wave, raise], poseLayers).poses)
  assert.equal(rig.layerAlpha('pose_wave_a'), 0)
  assert.equal(rig.layerAlpha('body'), 1)
  assert.equal(rig.act('wave'), true)
  let most = 0, other = 0, sawB = false
  const steps = Math.ceil((1.2 + 2 * POSE_LEAD) * 240) + 2
  for (let i = 0; i < steps; i++) {
    rig.step(1 / 240, i / 240, 0.5, still)
    most = Math.max(most, rig.poseOf(1).raise); other = Math.max(other, Math.abs(rig.poseOf(0).raise))
    const a = rig.layerAlpha('pose_wave_a'), b = rig.layerAlpha('pose_wave_b')
    assert.ok(a === 0 || b === 0 || Math.max(a, b) === 1, 'one drawing at a time, or one dissolving over a whole one')
    if (b === 1) { sawB = true; assert.equal(rig.layerAlpha('body'), 0); assert.equal(rig.layerAlpha('arm_R'), 0) }
    if (a > 0 && a < 1 && b < 1) assert.equal(rig.layerAlpha('body'), 1, 'the body stays under a drawing that is not whole yet')
    assert.equal(rig.layerAlpha('wing_L'), 1)
    assert.equal(rig.layerAlpha('pose_raise'), 0)
  }
  assert.ok(sawB)
  assert.ok(most > 0.05 && most <= LEAD_TURN + 0.05, `the waving arm starts to lift, no more: ${most}`)
  assert.ok(other < 0.05, 'the other arm, which the picture leaves hanging, stays')
  assert.equal(rig.pose, null)
  assert.equal(rig.layerAlpha('body'), 1); assert.equal(rig.layerAlpha('arm_R'), 1); assert.equal(rig.layerAlpha('pose_wave_a'), 0)
})

test('LimbRig: a frame of several layers shows them together, and reset drops the pose', () => {
  const rig = new LimbRig(L, readPoses([raise], poseLayers).poses)
  rig.act('raise')
  for (let i = 0; i < 60; i++) rig.step(1 / 120, i / 120, 0.5, still)
  assert.equal(rig.layerAlpha('pose_raise'), 1); assert.equal(rig.layerAlpha('pose_raise_over'), 1)
  assert.equal(rig.pose, 'raise')
  rig.reset()
  assert.equal(rig.layerAlpha('pose_raise'), 0); assert.equal(rig.layerAlpha('body'), 1)
})

test('LimbRig: poses alone (no limb listed) still play', () => {
  const rig = new LimbRig([], readPoses([raise], poseLayers).poses)
  assert.deepEqual(rig.actions, ['raise'])
  assert.equal(rig.act('wave'), false)
  assert.equal(rig.act('raise'), true)
  rig.step(POSE_LEAD + 0.01, 0, 0.5, still)
  assert.equal(rig.layerAlpha('pose_raise'), 1)
})
