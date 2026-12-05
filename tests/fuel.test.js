import assert from 'node:assert/strict'
import { test } from 'node:test'
import { GAME_CONFIG } from '../src/config/GameConfig.ts'
import { applyFuelChange, FuelSystem } from '../src/gameplay/FuelSystem.ts'
import { advanceSpeedProgressionTime, getEnemyAttackInterval, getEnemyMaxCount, getEnemySpawnInterval, getProgressionMultiplier } from '../src/gameplay/Progression.ts'
import { BranchingFlightPath } from '../src/world/FlightPath.ts'

test('fuel drains proportionally to elapsed time', () => {
  const amounts = []
  const fuelSystem = new FuelSystem((amount) => amounts.push(amount))

  fuelSystem.update(2.5)
  fuelSystem.update(0)

  assert.deepEqual(amounts, [GAME_CONFIG.fuel.drainPerSecond * 2.5])
})

test('fuel drain pauses while choosing a route and resumes after the branch is selected', () => {
  const path = new BranchingFlightPath()
  const fork = path.forkAt(200)
  assert.ok(fork)

  let progress = fork.start + 1
  const amounts = []
  const fuelSystem = new FuelSystem(
    (amount) => amounts.push(amount),
    () => 1,
    () => !path.isRouteSelectionPending(progress),
  )

  fuelSystem.update(1)
  assert.equal(fuelSystem.drainPerSecond, 0)
  assert.deepEqual(amounts, [])

  progress = fork.start + 40
  path.steer(progress, 0)
  fuelSystem.update(1)

  assert.equal(fuelSystem.drainPerSecond, GAME_CONFIG.fuel.drainPerSecond)
  assert.deepEqual(amounts, [GAME_CONFIG.fuel.drainPerSecond])
})

test('fuel drain pauses during Breakpoint and resumes after its one-second effect', () => {
  const amounts = []
  let breakpointActive = true
  const fuelSystem = new FuelSystem((amount) => amounts.push(amount), () => 1, () => !breakpointActive)

  fuelSystem.update(1)
  assert.equal(fuelSystem.drainPerSecond, 0)
  assert.deepEqual(amounts, [])

  breakpointActive = false
  fuelSystem.update(1)
  assert.deepEqual(amounts, [GAME_CONFIG.fuel.drainPerSecond])
})

test('progression multiplier increases by one percent per completed second', () => {
  assert.equal(getProgressionMultiplier(0), 1)
  assert.equal(getProgressionMultiplier(0.99), 1)
  assert.equal(getProgressionMultiplier(1), 1.01)
  assert.equal(getProgressionMultiplier(2), 1.01 ** 2)
  assert.equal(getProgressionMultiplier(-1), 1)
})

test('speed progression time pauses for Breakpoint, including only the active part of a crossing frame', () => {
  assert.equal(advanceSpeedProgressionTime(4, 0.5, 1), 4)
  assert.equal(advanceSpeedProgressionTime(4, 0.5, 0.2), 4.3)
  assert.equal(advanceSpeedProgressionTime(4, 0.5, 0), 4.5)
})

test('fuel drain follows the current progression multiplier', () => {
  const amounts = []
  let multiplier = 1
  const fuelSystem = new FuelSystem((amount) => amounts.push(amount), () => multiplier)

  fuelSystem.update(1)
  multiplier = 1.01
  fuelSystem.update(1)

  assert.deepEqual(amounts, [GAME_CONFIG.fuel.drainPerSecond, GAME_CONFIG.fuel.drainPerSecond * 1.01])
})

test('enemy spawn interval shortens with elapsed time and difficulty', () => {
  const easyInterval = getEnemySpawnInterval(0, 'easy')
  const progressedEasyInterval = getEnemySpawnInterval(10, 'easy')
  const progressedHardInterval = getEnemySpawnInterval(10, 'hard')

  assert.equal(easyInterval, GAME_CONFIG.combat.enemySpawnInterval)
  assert.equal(progressedEasyInterval, GAME_CONFIG.combat.enemySpawnInterval / 1.01 ** 10)
  assert.equal(progressedHardInterval, progressedEasyInterval / 2)
})

test('enemy fire interval is proportional to the player fire rate and difficulty', () => {
  assert.equal(getEnemyAttackInterval('easy'), 1 / (GAME_CONFIG.combat.playerFireRate * 0.2))
  assert.equal(getEnemyAttackInterval('medium'), 1 / (GAME_CONFIG.combat.playerFireRate * 0.3))
  assert.equal(getEnemyAttackInterval('hard'), 1 / (GAME_CONFIG.combat.playerFireRate * 0.4))
})

test('enemy spawn cadence starts early with an opening wave and sustained pressure', () => {
  assert.equal(GAME_CONFIG.combat.enemySpawnInterval, 0.8)
  assert.equal(GAME_CONFIG.combat.enemyFirstSpawnDelay, 0.2)
  assert.equal(GAME_CONFIG.combat.enemyInitialSpawnCount, 4)
  assert.equal(GAME_CONFIG.combat.enemyInitialSpawnSpacing, 12)
  assert.equal(getEnemySpawnInterval(0, 'hard'), 0.4)
  assert.equal(GAME_CONFIG.combat.enemyMaxCount, 15)
  assert.equal(GAME_CONFIG.combat.enemyMaxCountCap, 50)
})

test('enemy limit grows with elapsed time and remains capped', () => {
  const { enemyMaxCount, enemyMaxCountIncreaseInterval, enemyMaxCountCap } = GAME_CONFIG.combat

  assert.equal(getEnemyMaxCount(0), enemyMaxCount)
  assert.equal(getEnemyMaxCount(enemyMaxCountIncreaseInterval - 0.01), enemyMaxCount)
  assert.equal(getEnemyMaxCount(enemyMaxCountIncreaseInterval), enemyMaxCount + 1)
  assert.equal(getEnemyMaxCount(10000), enemyMaxCountCap)
})

test('easy enemy hits deal 20 damage', () => {
  assert.equal(GAME_CONFIG.combat.difficulty.easy.attackDamage, 20)
})

test('fuel changes are clamped between empty and maximum capacity', () => {
  assert.equal(applyFuelChange(20, -8), 12)
  assert.equal(applyFuelChange(98, GAME_CONFIG.fuel.ringRestore), GAME_CONFIG.fuel.max)
  assert.equal(applyFuelChange(2, -10), 0)
})