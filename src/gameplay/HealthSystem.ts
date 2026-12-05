import { GAME_CONFIG } from '../config/GameConfig.ts'

export function applyHealthChange(health: number, amount: number, maximum = GAME_CONFIG.combat.playerMaxHealth): number {
  return Math.min(maximum, Math.max(0, health + amount))
}