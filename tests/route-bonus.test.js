import assert from 'node:assert/strict'
import { test } from 'node:test'
import { GAME_CONFIG } from '../src/config/GameConfig.ts'
import { applyHealthChange } from '../src/gameplay/HealthSystem.ts'
import { applyFuelChange } from '../src/gameplay/FuelSystem.ts'
import {
  applyRouteBonusScore,
  getRouteBonusFuelRestore,
  getRouteBonusHealthRestore,
} from '../src/gameplay/RouteBonus.ts'
import { setActiveRouteBonus, shuffleRouteBonuses } from '../src/shared/RouteBonus.ts'
import { BranchingFlightPath, forkSpread } from '../src/world/FlightPath.ts'

test('every intersection gets one shuffled instance of each route bonus', () => {
  const firstAssignment = shuffleRouteBonuses(() => 0)
  const secondAssignment = shuffleRouteBonuses(() => 0.99)
  const expectedBonuses = ['code-completion', 'quick-fix', 'refactor']

  assert.deepEqual([...Object.values(firstAssignment)].sort(), expectedBonuses)
  assert.deepEqual([...Object.values(secondAssignment)].sort(), expectedBonuses)
  assert.notDeepEqual(firstAssignment, secondAssignment)
})

test('route bonuses scale ring rewards and all score awards exactly once', () => {
  const normalFuel = GAME_CONFIG.fuel.ringRestore

  assert.equal(getRouteBonusFuelRestore(normalFuel, null), normalFuel)
  assert.equal(getRouteBonusFuelRestore(normalFuel, 'code-completion'), normalFuel * 2)
  assert.equal(getRouteBonusHealthRestore('quick-fix'), 10)
  assert.equal(getRouteBonusHealthRestore('code-completion'), 0)
  assert.equal(applyRouteBonusScore(50, null), 50)
  assert.equal(applyRouteBonusScore(50, 'refactor'), 100)
  assert.equal(applyRouteBonusScore(350, 'refactor'), 700)
  assert.equal(applyRouteBonusScore(350, 'quick-fix'), 350)
})

test('health restoration is clamped at both resource boundaries', () => {
  assert.equal(applyHealthChange(95, 10, GAME_CONFIG.combat.playerMaxHealth), GAME_CONFIG.combat.playerMaxHealth)
  assert.equal(applyHealthChange(5, -10, GAME_CONFIG.combat.playerMaxHealth), 0)
  assert.equal(applyHealthChange(95, getRouteBonusHealthRestore('quick-fix')), GAME_CONFIG.combat.playerMaxHealth)
  assert.equal(applyFuelChange(95, getRouteBonusFuelRestore(GAME_CONFIG.fuel.ringRestore, 'code-completion')), GAME_CONFIG.fuel.max)
  assert.equal(applyFuelChange(5, -10), 0)
})

test('active route bonus replacement and game reset clear the previous bonus', () => {
  const state = { routeBonus: null }
  setActiveRouteBonus(state, 'code-completion')
  assert.equal(state.routeBonus, 'code-completion')
  setActiveRouteBonus(state, 'refactor')
  assert.equal(state.routeBonus, 'refactor')
  setActiveRouteBonus(state, null)
  assert.equal(state.routeBonus, null)
})

test('steering into a physical route commits its stable assigned bonus once', () => {
  const path = new BranchingFlightPath(() => 0.25)
  const fork = path.forkAt(300)
  assert.ok(fork)
  const bonusBeforeSelection = fork.bonuses.left
  const selectionDistance = fork.start + 40
  const expectedOffset = -GAME_CONFIG.flight.horizontalMovementLimit + forkSpread(fork, selectionDistance)

  assert.equal(path.steer(selectionDistance, -20), expectedOffset)
  assert.deepEqual(path.consumeRouteSelection(), {
    routeId: `fork-${fork.start}`,
    position: 'left',
    bonusId: bonusBeforeSelection,
  })
  assert.equal(path.consumeRouteSelection(), undefined)
  assert.equal(path.forkAt(selectionDistance).bonuses.left, bonusBeforeSelection)
})

test('left, middle, and right corridors each activate their assigned bonus', () => {
  for (const { position, lateral } of [
    { position: 'left', lateral: -20 },
    { position: 'middle', lateral: 0 },
    { position: 'right', lateral: 20 },
  ]) {
    const path = new BranchingFlightPath(() => 0.4)
    const fork = path.forkAt(300)
    assert.ok(fork)
    path.steer(fork.start + 40, lateral)

    assert.deepEqual(path.consumeRouteSelection(), {
      routeId: `fork-${fork.start}`,
      position,
      bonusId: fork.bonuses[position],
    })
  }
})

test('consecutive intersections can replace the selected route bonus', () => {
  const path = new BranchingFlightPath(() => 0.7)
  const firstFork = path.forkAt(300)
  assert.ok(firstFork)
  path.steer(firstFork.start + 40, 0)
  const firstSelection = path.consumeRouteSelection()
  assert.ok(firstSelection)

  const nextFork = path.getUpcomingFork(firstFork.end + 1, 600)
  assert.ok(nextFork)
  path.steer(nextFork.start + 40, 20)
  const nextSelection = path.consumeRouteSelection()

  assert.ok(nextSelection)
  assert.equal(nextSelection.position, 'right')
  assert.equal(nextSelection.bonusId, nextFork.bonuses.right)
})
