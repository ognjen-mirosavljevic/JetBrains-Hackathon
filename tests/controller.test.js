import assert from 'node:assert/strict'
import { test } from 'node:test'
import { joystickAxes, TouchControls } from '../src/controller/TouchControls.ts'

test('joystick dead zone remaps continuously and clamps diagonals', () => {
  assert.deepEqual(joystickAxes(0.1, 0), { x: 0, y: 0 })
  const near = joystickAxes(0.121, 0)
  assert.ok(near.x > 0 && near.x < 0.002)
  const diagonal = joystickAxes(1.4, -1.4)
  assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.y) - 1) < 1e-8)
  assert.ok(diagonal.x > 0 && diagonal.y < 0)
})

test('joystick and fire use independent pointer IDs and clear on release or reconnect', () => {
  const controls = new TouchControls()
  assert.equal(controls.fire, false)
  assert.equal(controls.claimJoystick(1), true)
  assert.equal(controls.claimFire(1), false)
  assert.equal(controls.claimFire(2), true)
  controls.aim(1, 0, 1)
  controls.releaseFire(2)
  assert.equal(controls.fire, false)
  assert.equal(controls.y, 1)
  controls.claimFire(2)
  controls.releaseJoystick(1)
  assert.equal(controls.fire, true)
  assert.equal(controls.y, 0)
  controls.reset()
  assert.deepEqual([controls.x, controls.y, controls.fire], [0, 0, false])
})
