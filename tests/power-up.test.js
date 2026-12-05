import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AUTO_AIM_POWER_UP, AUTOPILOT_POWER_UP, BREAKPOINT_POWER_UP, DEBUGGER_POWER_UP, PowerUpInventory, QUICK_FIX_POWER_UP, RING_REFACTOR_POWER_UP, selectEnemyPowerUpDrop, selectPowerUpDrop } from '../src/gameplay/PowerUpInventory.ts'
import { GAME_CONFIG } from '../src/config/GameConfig.ts'
import { getBreakpointSpeedMultiplier } from '../src/gameplay/Progression.ts'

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

test('Air Pilot displays PyCharm, lasts five seconds, and steers through rings for four seconds', () => {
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
  assert.equal(AUTOPILOT_POWER_UP.name, 'Air Pilot')
  assert.equal(AUTOPILOT_POWER_UP.icon, '/icons/pycharm.svg')
  assert.equal(AUTOPILOT_POWER_UP.durationSeconds, 5)
  assert.equal(steeringDuration, GAME_CONFIG.powerUps.autopilotSteeringSeconds)
  assert.equal(steeringDuration, 4)
  assert.equal(immunityDuration, AUTOPILOT_POWER_UP.durationSeconds)
  assert.equal(immunityDuration, GAME_CONFIG.powerUps.autopilotDurationSeconds)
  assert.equal(inventory.current, null)
})

test('enemy power-up drops have equal probability across all five standard power-ups', () => {
  assert.equal(GAME_CONFIG.powerUps.debuggerDropProbability, 0.2)
  assert.deepEqual(
    [0.1, 0.3, 0.5, 0.7, 0.9].map((randomValue) => selectPowerUpDrop(randomValue).id),
    ['debugger', 'ring-refactor', 'autopilot', 'auto-aim', 'quick-fix'],
  )
})

test('enemy power-up drops are suppressed while Debugger is active', () => {
  assert.equal(selectEnemyPowerUpDrop(0.99, true), null)
  assert.equal(selectEnemyPowerUpDrop(0, false), DEBUGGER_POWER_UP)
})

test('Debugger lasts five seconds without converting enemy drops into Breakpoints', () => {
  const inventory = new PowerUpInventory()
  let debuggerDuration = 0
  inventory.pickup(DEBUGGER_POWER_UP)

  const activated = inventory.activate({
    straightenNextRings() {},
    startAutopilot() {},
    startAutoAim() {},
    quickFix() {},
    startDebugger: (seconds) => { debuggerDuration = seconds },
    startBreakpoint() {},
  })

  assert.equal(activated, DEBUGGER_POWER_UP)
  assert.equal(DEBUGGER_POWER_UP.icon, '/icons/debugger.svg')
  assert.equal(DEBUGGER_POWER_UP.shortcut, 'Space')
  assert.equal(DEBUGGER_POWER_UP.durationSeconds, 5)
  assert.equal(debuggerDuration, GAME_CONFIG.powerUps.debuggerDurationSeconds)
  assert.equal(selectPowerUpDrop(0), DEBUGGER_POWER_UP)
  assert.equal(selectEnemyPowerUpDrop(0.99, true), null)
  assert.equal(inventory.current, null)
})

test('Breakpoint auto-activates on pickup and exponentially slows the aircraft for one second', () => {
  const inventory = new PowerUpInventory()
  let breakpointDuration = 0
  assert.equal(BREAKPOINT_POWER_UP.icon, '/icons/breakpoint.svg')
  assert.equal(BREAKPOINT_POWER_UP.autoActivateOnPickup, true)
  assert.equal(BREAKPOINT_POWER_UP.durationSeconds, 1)
  assert.equal(BREAKPOINT_POWER_UP.shortcut, undefined)

  inventory.pickup(BREAKPOINT_POWER_UP)
  inventory.activate({
    straightenNextRings() {},
    startAutopilot() {},
    startAutoAim() {},
    quickFix() {},
    startDebugger() {},
    startBreakpoint: (seconds) => { breakpointDuration = seconds },
  })

  assert.equal(breakpointDuration, GAME_CONFIG.powerUps.breakpointDurationSeconds)
  assert.equal(getBreakpointSpeedMultiplier(0), 1)
  assert.ok(getBreakpointSpeedMultiplier(0.5) < getBreakpointSpeedMultiplier(0.1))
  assert.ok(getBreakpointSpeedMultiplier(0.5) < 1)
  assert.equal(getBreakpointSpeedMultiplier(1), 1)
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