import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PerspectiveCamera } from 'three'
import { Game } from '../src/core/Game.ts'
import { PreviewPilot } from '../src/core/IdlePreview.ts'

test('idle demo flies through rings, hits enemies, and uses collected power-ups', (t) => {
  let seed = 42
  t.mock.method(Math, 'random', () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  })
  const input = new PreviewPilot()
  const renderView = {
    camera: new PerspectiveCamera(65, 16 / 9, 0.1, 900),
    render() {},
    resize() {},
    dispose() {},
  }
  const game = new Game(null, ...Array(11).fill(undefined), { input, renderView, sound: false, aimAtEnemies: true })
  t.after(() => game.dispose())
  game.reset()

  let enemiesDestroyed = 0
  const collected = new Set()
  const activated = new Set()
  game.events.on('enemy-destroyed', () => { enemiesDestroyed++ })
  game.events.on('power-up-collected', ({ powerUpId }) => collected.add(powerUpId))
  game.events.on('power-up-activated', ({ powerUpId }) => {
    if (powerUpId !== 'breakpoint' && collected.has(powerUpId)) activated.add(powerUpId)
  })

  for (let frame = 0; frame < 400 && game.isPlaying(); frame++) {
    input.update(game.getPreviewMovement(), game.getSnapshot(), game.getStoredPowerUp())
    game.step(0.05)
  }

  assert.ok(game.getSnapshot().ringsPassed >= 5, 'the demo steers through several rings')
  assert.ok(enemiesDestroyed > 0, 'aimed shots destroy an enemy')
  assert.ok(activated.size > 0, 'the demo collects and manually activates a power-up')
})
