import { GAME_CONFIG } from '../config/GameConfig.ts'
import type { RouteBonusId } from '../shared/RouteBonus.ts'

export type RouteBonusDefinition = (typeof GAME_CONFIG.routeBonuses)[RouteBonusId]

export function getRouteBonusDefinition(id: RouteBonusId | null): RouteBonusDefinition | null {
  return id === null ? null : GAME_CONFIG.routeBonuses[id]
}

export function getRouteBonusFuelRestore(amount: number, id: RouteBonusId | null): number {
  return amount * (id === null ? 1 : GAME_CONFIG.routeBonuses[id].fuelMultiplier)
}

export function getRouteBonusHealthRestore(id: RouteBonusId | null): number {
  return id === null ? 0 : GAME_CONFIG.routeBonuses[id].ringHealthRestore
}

export function applyRouteBonusScore(amount: number, id: RouteBonusId | null): number {
  return amount * (id === null ? 1 : GAME_CONFIG.routeBonuses[id].scoreMultiplier)
}