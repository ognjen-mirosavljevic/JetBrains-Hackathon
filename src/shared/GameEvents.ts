import type { Vector3 } from 'three'
import type { Difficulty } from './Difficulty.ts'
import type { RouteBonusId, RoutePosition } from './RouteBonus.ts'

export interface GameEventMap {
  'player-fired': undefined
  'enemy-destroyed': { readonly enemyId: string; readonly score: number; readonly position: Vector3; readonly distance: number }
  'player-damaged': { readonly amount: number; readonly sourceId?: string }
  'ring-collected': { readonly ringId: string; readonly position: Vector3 }
  'power-up-collected': { readonly powerUpId: string; readonly position: Vector3 }
  'power-up-activated': { readonly powerUpId: string }
  'fuel-restored': { readonly amount: number }
  'score-awarded': { readonly amount: number; readonly reason: string }
  'difficulty-changed': { readonly difficulty: Difficulty }
  'route-selected': { readonly routeId: string; readonly difficulty: Difficulty; readonly position: RoutePosition; readonly bonusId: RouteBonusId }
  'game-over': { readonly reason: 'health' | 'fuel' | 'time' }
}

export type GameEventName = keyof GameEventMap
export type GameEventListener<T extends GameEventName> = (payload: GameEventMap[T]) => void

export interface GameEventBus {
  emit<T extends GameEventName>(name: T, payload: GameEventMap[T]): void
  on<T extends GameEventName>(name: T, listener: GameEventListener<T>): () => void
  clear(): void
}

export class TypedGameEventBus implements GameEventBus {
  private readonly listeners = new Map<GameEventName, Set<(payload: never) => void>>()

  emit<T extends GameEventName>(name: T, payload: GameEventMap[T]): void {
    this.listeners.get(name)?.forEach((listener) => listener(payload as never))
  }

  on<T extends GameEventName>(name: T, listener: GameEventListener<T>): () => void {
    const listeners = this.listeners.get(name) ?? new Set<(payload: never) => void>()
    listeners.add(listener as (payload: never) => void)
    this.listeners.set(name, listeners)
    return () => listeners.delete(listener as (payload: never) => void)
  }

  clear(): void { this.listeners.clear() }
}
