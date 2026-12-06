import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PerspectiveCamera, Vector2 } from 'three'
import { Game } from '../src/core/Game.ts'
import { renderSessionFrame } from '../src/multiplayer/MultiplayerSession.ts'
import { viewportForSlot } from '../src/multiplayer/SplitScreenRenderer.ts'

test('external games own independent scenes, cameras, state and forward projectiles', () => {
  const entries = Array.from({ length: 4 }, (_, index) => {
    const camera = new PerspectiveCamera()
    let scene
    const view = { camera, resize() {}, dispose() {}, render(value) { scene = value } }
    const input = { movement: new Vector2(), reset() {}, consumePowerUpActivation: () => false, isHeld: () => index === 0 }
    const game = new Game(null, ...Array(11).fill(undefined), { renderView: view, input })
    game.reset()
    return { game, camera, input, get scene() { return scene } }
  })
  try {
    entries[0].game.setFlightPath({
      id: 'turned-path',
      sample(distance, frame) {
        frame.position.set(distance, 0, 0)
        frame.tangent.set(1, 0, 0)
        frame.right.set(0, 0, 1)
        frame.up.set(0, 1, 0)
        return frame
      },
    })
    entries[0].input.movement.x = 1
    entries[0].game.step(0.05)
    entries.forEach(({ game }) => game.render())
    assert.equal(new Set(entries.map(({ scene }) => scene)).size, 4)
    assert.equal(new Set(entries.map(({ camera }) => camera)).size, 4)
    assert.deepEqual(entries.map(({ game }) => game.getSnapshot().elapsedTime), [0.05, 0, 0, 0])
    const [pilot, other] = entries
    const shot = pilot.game.combat.projectiles[0]
    assert.ok(shot)
    assert.ok(shot.velocity.clone().normalize().distanceTo(pilot.game.player.forwardDirection) < 1e-8)
    assert.ok(shot.velocity.x > 0 && Math.abs(shot.velocity.z) < 1e-8)
    assert.equal(other.game.combat.projectiles.length, 0)
    pilot.game.endGame('fuel')
    pilot.game.step(0.05)
    other.game.step(0.05)
    assert.equal(pilot.game.getSnapshot().elapsedTime, 0.05)
    assert.equal(other.game.isPlaying(), true)
  } finally {
    entries.forEach(({ game }) => game.dispose())
  }
})

test('the baseline round clock counts down without ending a surviving pilot', () => {
  const view = { camera: new PerspectiveCamera(), resize() {}, dispose() {}, render() {} }
  const input = { movement: new Vector2(), reset() {}, consumePowerUpActivation: () => false, isHeld: () => false }
  const game = new Game(null, ...Array(11).fill(undefined), { renderView: view, input })
  try {
    game.reset()
    game.state.elapsedTime = 119.99
    game.step(0.05)
    assert.equal(game.getSnapshot().remainingRoundTime, 0)
    assert.equal(game.isPlaying(), true)
  } finally {
    game.dispose()
  }
})

test('quadrants cover odd-sized canvases without overlaps or gaps', () => {
  assert.deepEqual([1, 2, 3, 4].map((slot) => viewportForSlot(slot, 101, 51)), [
    { x: 0, y: 25, width: 50, height: 26 },
    { x: 50, y: 25, width: 51, height: 26 },
    { x: 0, y: 0, width: 50, height: 25 },
    { x: 50, y: 0, width: 51, height: 25 },
  ])
})

test('one coordinated frame steps active pilots before rendering all four', () => {
  const calls = []
  const views = [1, 2, 3, 4].map((slot) => ({
    input: { expire(now) { calls.push(['expire', slot, now]) } },
    game: {
      isPlaying: () => slot !== 2,
      step(dt) { calls.push(['step', slot, dt]) },
      render() { calls.push(['render', slot]) },
    },
  }))
  renderSessionFrame(views, 0.017, 10)
  assert.deepEqual(calls, [
    ['expire', 1, 10], ['step', 1, 0.017],
    ['expire', 3, 10], ['step', 3, 0.017],
    ['expire', 4, 10], ['step', 4, 0.017],
    ['render', 1], ['render', 2], ['render', 3], ['render', 4],
  ])
})
