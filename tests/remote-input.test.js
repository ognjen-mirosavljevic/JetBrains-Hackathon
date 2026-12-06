import assert from 'node:assert/strict'
import { test } from 'node:test'
import { GAME_CONFIG } from '../src/config/GameConfig.ts'
import { RemoteInput } from '../src/multiplayer/RemoteInput.ts'

test('remote input isolates players, favors latest packets and times out held controls', () => {
  const first = new RemoteInput()
  const second = new RemoteInput()
  first.accept({ sequence: 6, x: 7, y: 1, fire: true }, 100)
  first.accept({ sequence: 5, x: 0, y: 0, fire: false }, 101)
  assert.ok(Math.abs(first.movement.length() - 1) < 1e-8)
  assert.ok(first.movement.x > 0 && first.movement.y > 0)
  assert.equal(first.isHeld(), true)
  assert.deepEqual([...second.movement], [0, 0])
  assert.equal(second.isHeld(), false)
  first.expire(100 + GAME_CONFIG.multiplayer.inputTimeoutMs)
  assert.deepEqual([...first.movement], [0, 0])
  assert.equal(first.isHeld(), false)
  first.reset()
  first.accept({ sequence: 1, x: -0.5, y: -0.6, fire: true }, 500)
  first.accept({ sequence: 2, x: -0.5, y: -0.6, fire: false }, 501)
  assert.deepEqual([...first.movement], [-0.5, -0.6])
  assert.equal(first.isHeld(), false)
})

test('activation is consumed once and pending commands clear on disconnect', () => {
  const input = new RemoteInput()
  input.requestActivation(4)
  input.requestActivation(4)
  assert.equal(input.consumePowerUpActivation(), true)
  input.requestActivation(4)
  assert.equal(input.consumePowerUpActivation(), false)
  input.requestActivation(5)
  input.clear()
  assert.equal(input.consumePowerUpActivation(), false)
})
