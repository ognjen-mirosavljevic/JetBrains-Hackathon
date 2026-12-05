import { GAME_CONFIG } from '../config/GameConfig.ts'
import type { GameSystem } from '../shared/GameSystem.ts'

export function applyFuelChange(fuel: number, amount: number): number {
  return Math.min(GAME_CONFIG.fuel.max, Math.max(0, fuel + amount))
}

export class FuelSystem implements GameSystem {
  private readonly consumeFuel: (amount: number) => void
  private readonly getDrainMultiplier: () => number
  private readonly shouldDrainFuel: () => boolean

  constructor(
    consumeFuel: (amount: number) => void,
    getDrainMultiplier: () => number = () => 1,
    shouldDrainFuel: () => boolean = () => true,
  ) {
    this.consumeFuel = consumeFuel
    this.getDrainMultiplier = getDrainMultiplier
    this.shouldDrainFuel = shouldDrainFuel
  }

  get drainPerSecond(): number {
    return this.shouldDrainFuel() ? GAME_CONFIG.fuel.drainPerSecond * this.getDrainMultiplier() : 0
  }

  update(deltaTime: number): void {
    const drainPerSecond = this.drainPerSecond
    if (deltaTime > 0 && drainPerSecond > 0) this.consumeFuel(drainPerSecond * deltaTime)
  }

  reset(): void {}

  dispose(): void {}
}
