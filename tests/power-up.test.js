import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AUTOPILOT_POWER_UP, PowerUpInventory, RING_REFACTOR_POWER_UP, selectPowerUpDrop } from '../src/gameplay/PowerUpInventory.ts'
import { GAME_CONFIG } from '../src/config/GameConfig.ts'

test('power-up inventory holds one item and replaces an unused pickup', () => {
  const inventory = new PowerUpInventory()
  const previous = { ...RING_REFACTOR_POWER_UP, id: 'previous' }
  inventory.pickup(previous)

  assert.equal(inventory.pickup(RING_REFACTOR_POWER_UP), previous)
  assert.equal(inventory.current, RING_REFACTOR_POWER_UP)
})

test('Ring Refactor has no duration and straightens exactly four rings when activated', () => {
  const inventory = new PowerUpInventory()
  let ringsToStraighten = 0
  inventory.pickup(RING_REFACTOR_POWER_UP)

  const activated = inventory.activate({
    straightenNextRings: (count) => { ringsToStraighten = count },
  })

  assert.equal(activated, RING_REFACTOR_POWER_UP)
  assert.equal(ringsToStraighten, 4)
  assert.equal(RING_REFACTOR_POWER_UP.durationSeconds, 0)
  assert.equal(RING_REFACTOR_POWER_UP.shortcut, 'Space')
  assert.equal(inventory.current, null)
  assert.equal(inventory.activate({ straightenNextRings: () => assert.fail('empty inventory should not activate') }), null)
})

test('Autopilot displays PyCharm, lasts five seconds, and steers through rings for four seconds', () => {
  const inventory = new PowerUpInventory()
  let steeringDuration = 0
  inventory.pickup(AUTOPILOT_POWER_UP)

  const activated = inventory.activate({
    straightenNextRings: () => assert.fail('Autopilot should not straighten rings'),
    startAutopilot: (seconds) => { steeringDuration = seconds },
  })

  assert.equal(activated, AUTOPILOT_POWER_UP)
  assert.equal(AUTOPILOT_POWER_UP.icon, '/icons/pycharm.svg')
  assert.equal(AUTOPILOT_POWER_UP.durationSeconds, 5)
  assert.equal(steeringDuration, GAME_CONFIG.powerUps.autopilotSteeringSeconds)
  assert.equal(steeringDuration, 4)
  assert.equal(inventory.current, null)
})

test('enemy drops distribute both power-ups with equal probability', () => {
  assert.equal(selectPowerUpDrop(0), RING_REFACTOR_POWER_UP)
  assert.equal(selectPowerUpDrop(0.49), RING_REFACTOR_POWER_UP)
  assert.equal(selectPowerUpDrop(0.5), AUTOPILOT_POWER_UP)
  assert.equal(selectPowerUpDrop(0.99), AUTOPILOT_POWER_UP)
})