import assert from 'node:assert/strict'
import { test } from 'node:test'
import { GAME_CONFIG } from '../src/config/GameConfig.ts'
import { applyFuelChange, FuelSystem } from '../src/gameplay/FuelSystem.ts'

test('fuel drains proportionally to elapsed time', () => {
  const amounts = []
  const fuelSystem = new FuelSystem((amount) => amounts.push(amount))

  fuelSystem.update(2.5)
  fuelSystem.update(0)

  assert.deepEqual(amounts, [GAME_CONFIG.fuel.drainPerSecond * 2.5])
})

test('fuel changes are clamped between empty and maximum capacity', () => {
  assert.equal(applyFuelChange(20, -8), 12)
  assert.equal(applyFuelChange(98, GAME_CONFIG.fuel.ringRestore), GAME_CONFIG.fuel.max)
  assert.equal(applyFuelChange(2, -10), 0)
})