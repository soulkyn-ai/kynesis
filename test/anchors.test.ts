// Modified for Kynesis, 2026: the PNGTuber test is gone with that body.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { projectedAnchor } from '../src/anchors'

test('projected anchors use canvas aspect for clockwise rotation and width', () => {
  const a = projectedAnchor([.5, .3], [.6, .4], 2)
  assert.ok(Math.abs(a.rotation - Math.atan2(.2, .1)) < 1e-12)
  assert.ok(Math.abs(a.scale - Math.sqrt(.05) * 2) < 1e-12)
})
