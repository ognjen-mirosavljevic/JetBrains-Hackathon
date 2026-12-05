import { GAME_CONFIG } from '../config/GameConfig.ts'
import type { GameSystem } from '../shared/GameSystem.ts'

export function applyFuelChange(fuel: number, amount: number): number {
  return Math.min(GAME_CONFIG.fuel.max, Math.max(0, fuel + amount))
}

export class FuelSystem implements GameSystem {
  private readonly consumeFuel: (amount: number) => void

  constructor(consumeFuel: (amount: number) => void) {
    this.consumeFuel = consumeFuel
  }

  update(deltaTime: number): void {
    if (deltaTime > 0) this.consumeFuel(GAME_CONFIG.fuel.drainPerSecond * deltaTime)
  }

  reset(): void {}

  dispose(): void {}
}