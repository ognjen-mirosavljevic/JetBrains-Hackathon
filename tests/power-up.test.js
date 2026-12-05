import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AUTO_AIM_POWER_UP, AUTOPILOT_POWER_UP, PowerUpInventory, QUICK_FIX_POWER_UP, RING_REFACTOR_POWER_UP, selectPowerUpDrop } from '../src/gameplay/PowerUpInventory.ts'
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
  let immunityDuration = 0
  inventory.pickup(AUTOPILOT_POWER_UP)

  const activated = inventory.activate({
    straightenNextRings: () => assert.fail('Autopilot should not straighten rings'),
    startAutopilot: (steeringSeconds, immunitySeconds) => {
      steeringDuration = steeringSeconds
      immunityDuration = immunitySeconds
    },
    startAutoAim: () => assert.fail('Autopilot should not start auto aim'),
  })

  assert.equal(activated, AUTOPILOT_POWER_UP)
  assert.equal(AUTOPILOT_POWER_UP.icon, '/icons/pycharm.svg')
  assert.equal(AUTOPILOT_POWER_UP.durationSeconds, 5)
  assert.equal(steeringDuration, GAME_CONFIG.powerUps.autopilotSteeringSeconds)
  assert.equal(steeringDuration, 4)
  assert.equal(immunityDuration, AUTOPILOT_POWER_UP.durationSeconds)
  assert.equal(immunityDuration, GAME_CONFIG.powerUps.autopilotDurationSeconds)
  assert.equal(inventory.current, null)
})

test('enemy drops distribute all power-ups with equal probability', () => {
  assert.equal(selectPowerUpDrop(0), RING_REFACTOR_POWER_UP)
  assert.equal(selectPowerUpDrop(0.24), RING_REFACTOR_POWER_UP)
  assert.equal(selectPowerUpDrop(0.25), AUTOPILOT_POWER_UP)
  assert.equal(selectPowerUpDrop(0.49), AUTOPILOT_POWER_UP)
  assert.equal(selectPowerUpDrop(0.5), AUTO_AIM_POWER_UP)
  assert.equal(selectPowerUpDrop(0.74), AUTO_AIM_POWER_UP)
  assert.equal(selectPowerUpDrop(0.75), QUICK_FIX_POWER_UP)
  assert.equal(selectPowerUpDrop(0.99), QUICK_FIX_POWER_UP)
})

test('Auto Aim uses the Junie icon and directly targets enemies for five seconds', () => {
  const inventory = new PowerUpInventory()
  let autoAimDuration = 0
  inventory.pickup(AUTO_AIM_POWER_UP)

  const activated = inventory.activate({
    straightenNextRings: () => assert.fail('Auto Aim should not straighten rings'),
    startAutopilot: () => assert.fail('Auto Aim should not start autopilot'),
    startAutoAim: (seconds) => { autoAimDuration = seconds },
  })

  assert.equal(activated, AUTO_AIM_POWER_UP)
  assert.equal(AUTO_AIM_POWER_UP.icon, '/icons/junie.svg')
  assert.equal(AUTO_AIM_POWER_UP.durationSeconds, 5)
  assert.equal(autoAimDuration, GAME_CONFIG.powerUps.autoAimDurationSeconds)
  assert.equal(autoAimDuration, 5)
  assert.equal(inventory.current, null)
})